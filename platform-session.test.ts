import { test, expect, vi } from "vitest";
import { createSession } from "./src/platform/session";
import type { Config } from "./src/platform/lifecycle";
const config: Config = {
  game: "cloudpulse",
  mode: "practice",
  sessionId: "session",
  attemptId: "first",
  playerId: "guest",
  seed: 12,
  tickRate: 120,
  durationTicks: null,
  rulesVersion: "1",
  engineVersion: "1",
  inputFormat: "bits",
  allowPause: true,
  allowRetirement: false,
};

test("invalid config, transitions and retirement are rejected", () => {
  for (const change of [
    { seed: NaN },
    { tickRate: 0 },
    { durationTicks: -1 },
    { sessionId: "" },
    { attemptId: "" },
  ])
    expect(() => createSession({ ...config, ...change })).toThrow();
  const s = createSession(config);
  expect(() => s.resume()).toThrow();
  expect(() => s.finish("completed", 1, 0, {}, 1)).toThrow();
  s.start();
  expect(() => s.start()).toThrow();
  expect(() => s.finish("retired", 1, 0, {}, 1)).toThrow();
  s.pause();
  expect(() => s.pause()).toThrow();
  s.resume();
  expect(s.phase).toBe("running");
});

test("progress is throttled and paused, final snapshot is immutable and emitted once", () => {
  const listen = vi.fn();
  const s = createSession(config, listen);
  s.start();
  const stats = { gates: 2 };
  for (let tick = 1; tick <= 120; tick++) s.progress(tick, 10, () => stats);
  s.pause();
  s.progress(130, 15, () => stats);
  s.resume();
  const result = s.finish("eliminated", 131, 20, stats, 131);
  stats.gates = 9;
  expect(s.finish("completed", 132, 30, stats, 132)).toBe(result);
  expect(result?.metrics.gates).toBe(2);
  expect(
    [result, result?.metrics, result?.config, result?.replay].every(
      Object.isFrozen,
    ),
  ).toBe(true);
  const events = listen.mock.calls.map(([e]) => e);
  expect(events.filter((e) => e.type === "progress")).toHaveLength(10);
  expect(events.filter((e) => e.type === "result")).toHaveLength(1);
  expect(() => s.resume()).toThrow();
});

test("restart isolates callbacks, identity and disposal across attempts", () => {
  const listen = vi.fn();
  const s = createSession(config, listen);
  s.start();
  expect(() => s.restart("first")).toThrow();
  const next = s.restart("second");
  expect(next.config).toEqual({ ...config, attemptId: "second" });
  expect(next.phase).toBe("ready");
  listen.mockClear();
  s.progress(1, 2, () => ({}));
  expect(s.finish("deadline", 1, 2, {}, 1)).toBeUndefined();
  s.dispose();
  expect(listen).not.toHaveBeenCalled();
  expect(() => s.start()).toThrow();
  next.start();
  expect(() => next.restart("first")).toThrow();
  next.dispose();
  expect(() => next.restart("third")).toThrow();
});
