import { expect, test } from "vitest";
import { adapters, observe } from "./src/platform/adapters";
import {
  modes,
  points,
  rate,
  reactionWindow,
  stormLine,
} from "./src/platform/arcadeRules";
import type { GameId, GameEvent, Metrics } from "./src/platform/lifecycle";
import { createRun as fall } from "./src/cloudfall/engine";
import { createRun as slice } from "./src/slice/engine";
import { newWave } from "./src/pulse/wave";
import { player } from "./src/game";

const ids = { playerId: "guest", sessionId: "session", attemptId: "one" };
for (const game of Object.keys(modes) as GameId[]) {
  for (const mode of modes[game])
    test(game + " " + mode + " progress, result, restart and isolation", () => {
      const events: GameEvent<Metrics>[] = [];
      const run = observe(game, mode, ids, 42, (event) => events.push(event));
      expect(run.config).toMatchObject({ ...ids, game, mode, seed: 42 });
      const shot = {
        score: 42,
        metrics: { objects: 5 },
        tick: rate(game) * (mode === "endless-arcade" ? 150 : 5),
      };
      if (mode === "endless-arcade")
        expect(run.config.durationTicks).toBeNull();
      run.start();
      if (run.config.allowPause) {
        run.pause();
        run.advance(shot);
        run.resume();
      }
      run.advance(shot);
      const result = run.finish(shot, "eliminated");
      expect(result).toMatchObject({ ...shot, verification: "unverified" });
      expect(run.finish(shot, "completed")).toBe(result);
      expect(events.filter((e) => e.type === "progress")).toHaveLength(1);
      expect(events.filter((e) => e.type === "result")).toHaveLength(1);
      const next = run.restart("two");
      expect(run.phase).toBe("disposed");
      expect(next.result).toBeUndefined();
      expect(() => next.restart("one")).toThrow();
      next.start();
      next.dispose();
      next.advance(shot);
      expect(next.finish(shot, "deadline")).toBeUndefined();
    });
}
test("native samples keep their score, time and game metrics", () => {
  expect(
    adapters.cloudfall({ ...fall("endless"), tick: 8, score: 9, rings: 3 }),
  ).toMatchObject({ tick: 8, score: 9, metrics: { rings: 3 } });
  expect(
    adapters.cloudpulse({ ...newWave(), gates: 5, ticks: 700 }),
  ).toMatchObject({ tick: 700, metrics: { gates: 5 } });
  expect(
    adapters.cloudslice({ ...slice(9), sliced: 8, x: 120.2 }),
  ).toMatchObject({ metrics: { slices: 8, metres: 120 } });
  expect(
    adapters.skybound({ ...player(), peak: 32 }, 80, 1600, 1),
  ).toMatchObject({ tick: 4800, metrics: { metres: 116 } });
  expect(adapters["signal-rush"](80000, 80, 20)).toMatchObject({
    tick: 80000,
    score: 80,
    metrics: { accuracy: 80 },
  });
});
test("endless difficulty ramps with a playable lower bound", () => {
  expect(reactionWindow(0)).toBeGreaterThan(reactionWindow(20));
  expect(reactionWindow(2000)).toBe(350);
  expect(stormLine(1, 30)).toBeGreaterThan(stormLine(0, 30));
  expect(stormLine(0, 6)).toBe(0);
  expect(stormLine(100, 43.5)).toBeLessThan(84);
});
test("normalized awards respond to time, accuracy, distance, collectibles and finish", () => {
  expect(
    points("cloudpulse", "endless-arcade", 3000, 120, { fragments: 20 }, false),
  ).toBe(1000);
  expect(points("cloudfall", "challenge", 1500, 60, { rings: 12 }, true)).toBe(
    1100,
  );
  expect(points("skybound", "challenge", 2000, 60, { metres: 84 }, false)).toBe(
    1000,
  );
  expect(
    points(
      "cloudslice",
      "endless-arcade",
      2500,
      90,
      { slices: 35, metres: 120 },
      false,
    ),
  ).toBe(1000);
  expect(
    points("signal-rush", "challenge", 25, 15, { accuracy: 100 }, false),
  ).toBe(1000);
  expect(
    points("signal-rush", "challenge", 25, 15, { accuracy: 50 }, false),
  ).toBe(900);
  expect(points("cloudfall", "practice", 1500, 60, { rings: 12 }, true)).toBe(
    0,
  );
  expect(
    points(
      "cloudslice",
      "endless-arcade",
      2500,
      15,
      { slices: 12, metres: 5 },
      false,
    ),
  ).toBeLessThan(200);
  expect(() => observe("cloudpulse", "championship", ids, 1)).toThrow();
});
