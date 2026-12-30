import { expect, test } from "vitest";
import {
  deviceStats,
  historyKey,
  bestKey,
  casualRecord,
  saveDeviceRun as save,
  type RunRecord,
} from "./src/platform/runRecord";
import { modes } from "./src/platform/arcadeRules";
function storage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}
function saveDeviceRun(
  store: ReturnType<typeof storage>,
  input: Parameters<typeof casualRecord>[0],
) {
  const record = casualRecord(
    input,
    Number(store.getItem(bestKey(input.game, input.mode))) || 0,
  );
  return save(store, record);
}
const run = {
  game: "signal-rush",
  mode: "challenge",
  sessionId: "session",
  attemptId: "first",
  playerId: "device-one",
  score: 10,
  seconds: 15,
  reason: "deadline",
  metrics: { hits: 10, misses: 0, accuracy: 100 },
  created: 1,
} as const;
test("device records retain legacy bests, separate modes, reject ties and duplicate attempts", () => {
  const store = storage();
  store.setItem(bestKey(run.game, run.mode), "12");
  saveDeviceRun(store, run);
  saveDeviceRun(store, run);
  saveDeviceRun(store, { ...run, attemptId: "second", score: 12 });
  saveDeviceRun(store, { ...run, attemptId: "third", mode: "endless-arcade" });
  const stats = deviceStats(store);
  expect(stats.totals.played).toBe(3);
  expect(stats.history.map((r) => r.newRecord)).toEqual([true, false, false]);
  expect(stats.records.map((r) => [r.played, r.best])).toEqual([
    [2, 12],
    [1, 10],
  ]);
  expect(stats.awards).toEqual([
    "First Game",
    "Precision Master",
    "Personal Record",
  ]);
  expect(stats.verified).toEqual([]);
});
test("recent history stays bounded without losing totals, game metrics or awards", () => {
  const store = storage();
  store.setItem(historyKey, "broken");
  for (let i = 0; i < 21; i++) {
    const game = (Object.keys(modes) as RunRecord["game"][])[i % 5];
    saveDeviceRun(store, {
      ...run,
      game,
      mode: "endless-arcade",
      attemptId: String(i),
      seconds: 60,
    });
  }
  const stats = deviceStats(store);
  expect(stats.totals.played).toBe(21);
  expect(stats.totals.seconds).toBe(1260);
  expect(stats.history).toHaveLength(15);
  expect(stats.history[0]).toMatchObject({
    attemptId: "20",
    metrics: run.metrics,
    verification: "unverified",
  });
  expect(stats.awards.filter((a) => a === "Five-Game Explorer")).toHaveLength(
    1,
  );
  expect(stats.awards).toContain("Survival Specialist");
});

import { events, publish, type PlatformEvent } from "./src/platform/gameEvents";
import { observe } from "./src/platform/adapters";
test("competitive sessions publish their platform mode without altering replay configuration", () => {
  const log: PlatformEvent[] = [];
  const collect = (event: Event) =>
    log.push((event as CustomEvent<PlatformEvent>).detail);
  events.addEventListener("game", collect);
  try {
    for (const mode of ["rival-arena", "championship", "exhibition"] as const) {
      const game = observe(
        "cloudfall",
        "challenge",
        { playerId: "player", sessionId: mode, attemptId: "round-" + mode },
        1,
        (event) => publish(event, mode),
      );
      game.start();
      game.finish({ tick: 120, score: 35, metrics: { rings: 1 } }, "completed");
      expect(game.config.mode).toBe("challenge");
      game.dispose();
      const entries = log.filter((item) => item.mode === mode);
      expect(
        entries.map(({ event }) =>
          event.type === "phase" ? event.phase : event.type,
        ),
      ).toEqual(["ready", "running", "terminal", "result", "disposed"]);
      expect(
        entries.every(
          (item) =>
            item.sessionId === mode &&
            item.playerId === "player" &&
            item.attemptId === "round-" + mode,
        ),
      ).toBe(true);
    }
  } finally {
    events.removeEventListener("game", collect);
  }
});
