import { test, expect } from "vitest";
import {
  createCup,
  drawRound,
  recordTurn,
  ranking,
  saveBooth,
  readBooth,
  currentId,
  boothKey,
} from "./src/platform/boothState";
import {
  roundRules,
  scored,
  knockout,
  recordGame,
  newSeries,
  seriesWinner,
  rematch,
  order,
} from "./src/platform/tournament";
import { titles } from "./src/platform/arcadeRules";
import {
  signalScore,
  simulation,
  type Outcome,
} from "./src/platform/competition";
import { replay } from "./src/cloudfall/engine";
import type { GameId } from "./src/platform/lifecycle";
const roster = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    name: "Seat " + i,
    avatar: i % 4,
  }));
function result(score: number, tick = 100): Outcome {
  return {
    score,
    tick,
    reason: "deadline",
    metrics: { wrong: 0, reactionMs: 240 },
  };
}
function memory() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, v: string) => map.set(key, v),
  } as Storage;
}
test("player identities cannot collide by case or whitespace", () => {
  expect(() => createCup(roster(3))).toThrow();
  expect(() =>
    createCup([
      { name: "Sky", avatar: 1 },
      { name: " SKY ", avatar: 2 },
    ]),
  ).toThrow();
  expect(() => createCup([{ name: "", avatar: 0 }, roster(1)[0]])).toThrow();
  expect(() => createCup([{ name: "x", avatar: 4 }, roster(1)[0]])).toThrow();
});
for (const size of [2, 4, 8])
  test(
    size + " seats recover after each turn and eliminate only match losers",
    () => {
      const store = memory();
      let state = saveBooth(store, readBooth(store), createCup(roster(size)));
      const ids = state.active!.players.map((p) => p.id);
      let entrants = ids,
        turns = 0;
      while (state.active) {
        const active = drawRound(state.active);
        state = saveBooth(store, state, active);
        const r = active.rounds.at(-1)!;
        expect(r.ids).toEqual(entrants);
        expect(() => drawRound(active)).toThrow();
        expect(() => recordTurn(active, r.ids[1], result(100))).toThrow();
        for (const [i, id] of r.ids.entries()) {
          const before = readBooth(store);
          expect(currentId(before.active!.rounds.at(-1)!)).toBe(id);
          const after = recordTurn(before.active!, id, result(i));
          expect(after.rounds.at(-1)!.rules).toEqual(r.rules);
          expect(() => recordTurn(after, id, result(i))).toThrow();
          state = saveBooth(store, before, after);
          expect(() => saveBooth(store, before, after)).toThrow();
          turns++;
        }
        entrants = entrants.filter((_, i) => i % 2 === 1);
      }
      expect(turns).toBe(size * 2 - 2);
      const final = readBooth(store).history[0];
      expect(final.rounds).toHaveLength(Math.log2(size));
      expect(new Set(final.rounds.map((r) => r.rules.game)).size).toBe(
        final.rounds.length,
      );
      expect(ranking(final)[0]).toBe(ids.at(-1));
      expect(new Set(ranking(final))).toEqual(new Set(ids));
      expect(store.getItem("cloudrush.device.v1")).toBeNull();
    },
  );
test("perfect ties use bracket priority only after the game tie break", () => {
  const rules = roundRules("cloudfall", 4);
  const x = scored(rules, result(10, 300)),
    y = scored(rules, result(10, 200));
  expect(knockout(["a", "b"], { a: x, b: y }, ["a", "b"])).toEqual(["b"]);
  expect(knockout(["a", "b"], { a: x, b: x }, ["b", "a"])).toEqual(["b"]);
  const signal = roundRules("signal-rush", 42);
  const tap = (ms: number) =>
    scored(
      signal,
      signalScore(signal.targets!, [{ ms, cell: signal.targets![0] }]),
    );
  expect(order(tap(125), tap(800))).toBeLessThan(0);
  const sky = roundRules("skybound", 42);
  expect(
    order(
      scored(sky, { ...result(100), reason: "summit" }),
      scored(sky, result(100, 3600)),
    ),
  ).toBeLessThan(0);
});
for (const game of Object.keys(titles) as GameId[])
  test(game + " has deterministic conditions and independent engines", () => {
    const rules = roundRules(game, 295);
    const play = () => {
      if (game === "signal-rush")
        return signalScore(
          rules.targets!,
          rules.targets!.map((cell, i) => ({ cell, ms: i * 1000 + 200 })),
        );
      if (game === "cloudfall") {
        const run = replay(
          "challenge",
          rules.seed,
          new Int8Array(rules.durationTicks),
        )!;
        return {
          score: run.score,
          tick: run.tick,
          reason: run.end,
          metrics: { decks: run.cleared },
        };
      }
      const runner = simulation(rules);
      expect(runner.tick).toBe(0);
      while (!runner.done)
        runner.apply(
          game === "skybound"
            ? 360
            : game === "cloudslice" && runner.tick === 0
              ? 1
              : 0,
        );
      return runner.snapshot();
    };
    const first = play(),
      second = play();
    expect(first).toEqual(second);
    expect(first.tick).toBeLessThanOrEqual(rules.durationTicks);
    const score = scored(rules, first);
    expect(score.points).toBe(
      Math.round(Math.min(first.score / rules.scoring.benchmark, 1) * 1000),
    );
    if (game === "signal-rush") expect(score.score).toBe(30);
  });
test("bounded local history, no overwrite on unavailable or corrupt storage", () => {
  const storage = memory();
  let state = readBooth(storage);
  for (let i = 0; i < 22; i++) {
    let cup = drawRound(createCup(roster(2)));
    for (const id of cup.rounds[0].ids) cup = recordTurn(cup, id, result(1));
    state = saveBooth(storage, state, cup);
  }
  expect(state.history.length).toBe(20);
  storage.setItem(
    boothKey,
    JSON.stringify({ revision: "bad", history: [], active: { players: [] } }),
  );
  expect(() => readBooth(storage)).toThrow();
  storage.setItem(boothKey, "bad");
  expect(() => saveBooth(storage, state)).toThrow();
  expect(storage.getItem(boothKey)).toBe("bad");
});
for (const mode of ["online", "booth"] as const)
  test(mode + " best of three and rematches", () => {
    const first = newSeries(mode, ["p1", "p2"], 3);
    expect(() => recordGame(first, "p3")).toThrow();
    const tied = recordGame(recordGame(first, "p1"), "p2");
    expect(seriesWinner(tied)).toBeUndefined();
    expect(() => rematch(tied)).toThrow();
    const final = recordGame(tied, "p2");
    expect(seriesWinner(final)).toBe("p2");
    expect(() => recordGame(final, "p1")).toThrow();
    expect(rematch(final)).toEqual(newSeries(mode, ["p2", "p1"], 3));
    expect(
      seriesWinner(recordGame(newSeries(mode, ["p1", "p2"], 1), "p1")),
    ).toBe("p1");
  });
