import { expect, test } from "vitest";
import {
  milestones,
  achievements,
  stormLine,
  reactionWindow,
} from "./src/platform/arcadeRules";
import type { GameId } from "./src/platform/lifecycle";
import { empty, physics, player, score, step } from "./src/game";
import {
  createRun,
  step as fall,
  REPLAY_LIMIT,
  deck,
} from "./src/cloudfall/engine";
import { reversedAt, section } from "./src/pulse/wave";

for (const game of Object.keys(milestones) as GameId[]) {
  test(game + " unlocks each milestone only at its endless threshold", () => {
    for (const [key, value, title] of milestones[game]) {
      const check = (n: number, endless = true) =>
        achievements(
          false,
          false,
          1,
          endless ? "endless-arcade" : "challenge",
          20,
          game,
          { [key]: n },
        );
      expect(check(value - 1)).not.toContain(title);
      expect(check(value)).toContain(title);
      expect(check(value, false)).not.toContain(title);
    }
  });
}
test("Skybound continues past 60 without negative summit bonus", () => {
  const p = player(),
    env = physics(),
    input = { ...empty, z: -1 };
  const start = p.z;
  step(p, input, 1 / 60, env, 61, []);
  expect(p.z).toBe(start);
  step(p, input, 1 / 60, env, 61, [], undefined, true);
  expect(p.z).toBeLessThan(start);
  expect(score({ ...p, finish: 61 })).toBe(score({ ...p, finish: 60 }));
  expect(stormLine(0, 61)).toBeLessThan(84);
});
test("Cloudfall can bounce beyond the upload limit and keeps a fixed deck queue", () => {
  const s = createRun("endless");
  s.angle = Math.PI - s.decks[0].gap;
  const size = s.decks.length;
  for (let i = 0; i <= REPLAY_LIMIT; i++) fall(s);
  expect(s.tick).toBe(REPLAY_LIMIT + 1);
  expect(s.end).toBeFalsy();
  expect(s.decks).toHaveLength(size);
  fall(s, -128);
  expect(s.end).toBe("retired");
  expect(deck(31, 1, 2.5).speed).toBeCloseTo(0.65);
});
test("Signal accelerates with a bounded change per hit", () => {
  for (let n = 1; n <= 250; n++) {
    const delta = reactionWindow(n - 1) - reactionWindow(n);
    expect(delta).toBeGreaterThanOrEqual(0);
    expect(delta).toBeLessThan(80);
  }
  expect(reactionWindow(60)).toBeLessThan(500);
});
test("Pulse inversion preview agrees with the following section", () => {
  for (let i = 0; i < 600; i++) expect(reversedAt(i)).toBe(section(i).reversed);
  expect(reversedAt(28)).toBe(true);
});

import {
  casualRecord,
  saveDeviceRun,
  deviceStats,
} from "./src/platform/runRecord";
test("milestones persist once per game and casual results stay outside verified history", () => {
  const data = new Map<string, string>();
  const store = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  };
  for (const game of Object.keys(milestones) as GameId[]) {
    const goals = milestones[game],
      metrics = Object.fromEntries(goals.map(([key, value]) => [key, value]));
    const titles = goals.map(([, , title]) => title);
    for (const [i, score] of [50, 50, 60, 25].entries()) {
      const run = casualRecord(
        {
          playerId: "local",
          sessionId: "session",
          attemptId: game + i,
          game,
          mode: "endless-arcade",
          seconds: 40,
          score,
          reason: "eliminated",
          metrics,
          created: i,
        },
        [0, 50, 50, 60][i],
      );
      expect(run.newRecord).toBe(i === 0 || i === 2);
      const unlocked = saveDeviceRun(store, run);
      for (const title of titles)
        expect(unlocked.includes(title)).toBe(i === 0);
    }
  }
  const stats = deviceStats(store);
  expect(stats.totals.played).toBe(20);
  expect(
    stats.records.every((row) => row.best === 60 && row.played === 4),
  ).toBe(true);
  expect(stats.verified).toEqual([]);
  expect(stats.history).toHaveLength(15);
});
