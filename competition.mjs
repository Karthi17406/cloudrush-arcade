import { randomInt } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { replay, SEED, HZ, LIMIT } from "./src/cloudfall/engine.ts";
import {
  simulation,
  signalScore,
  legalSample,
} from "./src/platform/competition.ts";

import { v1, scored } from "./championship-scoring.mjs";

// Store both the seed and the exact sequence so historic heats remain replayable.
export function targetSequence(seed) {
  let state = seed;
  const draw = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state * n) / 4294967296);
  };
  const cells = [draw(9)];
  while (cells.length < 15) cells.push((cells.at(-1) + 1 + draw(8)) % 9);
  return cells;
}
export function competitionRules(game = "cloudfall") {
  if (typeof game !== "string" || !Object.hasOwn(v1, game)) return null;
  const [benchmark, tickRate, inputFormat] = v1[game];
  const seed =
    game === "cloudfall"
      ? SEED
      : game === "cloudpulse"
        ? 0
        : randomInt(1, 2147483647);
  const config = {
    game,
    mode: "challenge",
    seed,
    tickRate,
    durationTicks:
      game === "cloudfall"
        ? LIMIT
        : tickRate * (game === "signal-rush" ? 15 : 60),
    rulesVersion: "1",
    engineVersion: "1",
    inputFormat,
    allowPause: false,
    allowRetirement: false,
    scoring: { version: 1, benchmark, maximum: 1000 },
  };
  if (game === "signal-rush") config.targets = targetSequence(seed);
  return config;
}
export const deadline = (config) =>
  (config.durationTicks * 1000) / config.tickRate;
export function verification(db, clock) {
  db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS heat_streams(attempt TEXT PRIMARY KEY REFERENCES heat_entries(id), samples TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS heat_details(attempt TEXT PRIMARY KEY REFERENCES heat_results(attempt), metrics TEXT NOT NULL, points INTEGER NOT NULL, tie INTEGER NOT NULL);
 INSERT OR IGNORE INTO arena_migrations VALUES(3);
 COMMIT;`);
  return replayVerifier(db, clock, false);
}
export function replayVerifier(db, clock, tournament) {
  const table = tournament ? "cup_streams" : "heat_streams";
  const cache = new Map();
  const load = db.prepare(`SELECT samples FROM ${table} WHERE attempt=?`);
  const save = db.prepare(`INSERT OR REPLACE INTO ${table} VALUES(?,?)`);
  const remove = db.prepare(`DELETE FROM ${table} WHERE attempt=?`);
  function clear(id) {
    cache.delete(id);
    remove.run(id);
  }
  function check(id, config, body, elapsed, final) {
    if (
      !isDeepStrictEqual(body.config, config) ||
      Object.keys(body).some(
        (k) => !["attemptId", "config", "inputs", "at"].includes(k),
      )
    )
      return;
    const { inputs, at } = body;
    if (!Array.isArray(inputs)) return;
    if (config.game === "cloudfall") {
      if (
        !final ||
        config.seed !== SEED ||
        !inputs.length ||
        inputs.length > LIMIT ||
        inputs.some((t) => !Number.isInteger(t) || Math.abs(t) > 127)
      )
        return;
      const s = replay("challenge", SEED, inputs);
      if (!s || s.tick * 1000 > (elapsed + 100) * HZ) return;
      return {
        ...scored(config, {
          score: s.score,
          tick: s.tick,
          reason: s.end,
          metrics: { decks: s.cleared, rings: s.rings, chain: s.highest },
        }),
        data: Buffer.from(inputs),
      };
    }
    const previous = JSON.parse(load.get(id)?.samples ?? "[]");
    if (at !== previous.length) return;
    const samples = previous.concat(inputs);
    let outcome;
    if (config.game === "signal-rush") {
      if (final) {
        if (inputs.length || elapsed < deadline(config)) return;
      } else {
        if (inputs.length !== 1) return;
        const tap = inputs[0];
        if (
          !tap ||
          !Number.isInteger(tap.ms) ||
          !Number.isInteger(tap.cell) ||
          tap.cell < 0 ||
          tap.cell > 8 ||
          Object.keys(tap).length !== 2
        )
          return;
        const { ms } = tap,
          prev = previous.at(-1)?.ms ?? -1000;
        if (
          ms < 0 ||
          ms >= deadline(config) ||
          ms % 1000 < 100 ||
          ms - prev < 100 ||
          Math.floor(ms / 1000) <= Math.floor(prev / 1000) ||
          elapsed - ms < -75 ||
          elapsed - ms > 350
        )
          return;
      }
      outcome = signalScore(config.targets, samples);
    } else {
      const rate = config.tickRate,
        age = elapsed - (samples.length * 1000) / rate;
      if (
        !inputs.length ||
        inputs.length > rate ||
        samples.length > config.durationTicks ||
        age < -100 ||
        age > 2500 ||
        inputs.some((v) => !legalSample(config.game, v))
      )
        return;
      // Rebuild from the last accepted prefix on restart or after a rejected batch.
      for (const [key, row] of cache)
        if (row.expiry < clock()) cache.delete(key);
      let sim = cache.get(id)?.sim;
      if (!sim || sim.tick !== at) {
        sim = simulation(config);
        for (const v of previous) sim.apply(v);
      }
      cache.delete(id);
      for (const v of inputs) {
        if (sim.done) return;
        sim.apply(v);
      }
      if (final !== sim.done) return;
      outcome = sim.snapshot();
      if (!final) cache.set(id, { sim, expiry: clock() + 5000 });
    }
    if (!final) {
      save.run(id, JSON.stringify(samples));
      return { score: outcome.score };
    }
    return {
      ...scored(config, outcome),
      data: Buffer.from(JSON.stringify(samples)),
    };
  }
  return { check, clear };
}
