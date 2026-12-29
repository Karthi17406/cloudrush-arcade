import { expect, test } from "vitest";
import { challengeConfig, initializeChallenge } from "./src/cloudfall/adapter";
import {
  createRun,
  step,
  rotation,
  wrap,
  replay,
  SEED,
  LIMIT,
} from "./src/cloudfall/engine";

const config = challengeConfig({
  sessionId: "session",
  attemptId: "first",
  playerId: "guest",
});
test("only the verified v1 challenge configuration can start", () => {
  for (const change of [
    { seed: 1 },
    { durationTicks: 1 },
    { mode: "championship" as const },
    { allowPause: true },
    { tickRate: 60 },
    { rulesVersion: "2" },
  ])
    expect(() => initializeChallenge({ ...config, ...change })).toThrow();
  const game = initializeChallenge(config);
  game.advance(1);
  expect(game.run.tick).toBe(0);
  game.start();
  expect(() => game.pause()).toThrow();
  expect(() => game.advance(-128)).toThrow();
  game.advance(10);
  const retry = game.restart("retry");
  expect(game.phase).toBe("disposed");
  game.advance(10);
  expect(game.run.tick).toBe(1);
  expect(retry.run.decks).toEqual(createRun("challenge", SEED).decks);
  expect(retry.replayInputs()).toHaveLength(0);
  retry.start();
  retry.advance(10);
  expect(retry.run.angle).toBe(game.run.angle);
  retry.dispose();
  retry.advance(1);
  expect(retry.run.tick).toBe(1);
});
for (const [end, reason, ticks, score] of [
  ["fatal", "eliminated", 649, 80],
  ["timeout", "deadline", 7200, 0],
  ["win", "completed", 1179, 2700],
] as const)
  test("raw engine, adapter, cues and signed replay agree at " + end, () => {
    const raw = createRun("challenge", SEED);
    const cues: string[] = [],
      observed: string[] = [],
      progress: number[] = [],
      inputs: number[] = [];
    let results = 0;
    const game = initializeChallenge(config, (event) => {
      if (event.type === "progress") {
        expect(event.snapshot.tick).toBe(raw.tick);
        expect(event.snapshot.score).toBe(raw.score);
        expect(event.snapshot.metrics.decks).toBe(raw.cleared);
        progress.push(raw.score);
      }
      if (event.type === "result") results++;
    });
    raw.cue = (cue, n) => cues.push(cue + ":" + n);
    game.run.cue = (cue, n) => observed.push(cue + ":" + n);
    game.start();
    while (!raw.end && raw.tick < LIMIT) {
      const p = raw.decks[0];
      const turn =
        end === "fatal"
          ? 63
          : end === "timeout" || !p
            ? 0
            : Math.min(
                127,
                Math.max(-127, Math.round(-wrap(rotation(raw, p)) * 360)),
              );
      inputs.push(turn);
      step(raw, turn);
      game.advance(turn);
    }
    game.advance(1);
    expect(results).toBe(1);
    expect(progress.length).toBeGreaterThan(0);
    if (score) expect(Math.max(...progress)).toBeGreaterThan(0);
    expect(observed).toEqual(cues);
    expect(game.replayInputs()).toEqual(new Int8Array(inputs));
    expect(replay("challenge", SEED, game.replayInputs())).toMatchObject({
      end,
      tick: ticks,
      score,
    });
    expect(game.result).toEqual({
      config,
      reason,
      tick: ticks,
      score,
      verification: "unverified",
      replay: { format: "int8-turn-v1", attemptId: "first", samples: ticks },
      metrics: {
        decks: raw.cleared,
        rings: raw.rings,
        maxChain: raw.highest,
        bounces: cues.filter((c) => c.startsWith("bounce:")).length,
        shieldSaves: cues.filter((c) => c.startsWith("block:")).length,
      },
    });
  });
test("endless survives the deadline and still permits a later fatal collision", () => {
  const run = createRun("endless", SEED);
  for (let i = 0; i < 2 * LIMIT; i++) step(run);
  expect(run.tick).toBe(2 * LIMIT);
  expect(run.end).toBe("");
  for (let i = 0; i < LIMIT && !run.end; i++) step(run, 63);
  expect(run.end).toBe("fatal");
});
