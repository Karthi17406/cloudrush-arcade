import { test, expect } from "vitest";
import {
  player,
  physics,
  step,
  empty,
  score,
  awards,
  items,
  rescue,
  eligible,
} from "./src/game";
const env = physics();
function run(p = player(), frames = 60, k = {}, taken: number[] = []) {
  for (let i = 0; i < frames; i++)
    step(p, { ...empty, ...k }, 1 / 60, env, (i + 1) / 60, taken);
  return p;
}
test("acceleration, jump, collision and wall eligibility", () => {
  const p = run(player(), 60, { z: -1, e: true });
  expect(p.z).toBeLessThan(0);
  expect(p.y).toBe(0);
  run(p, 60, { z: -1 });
  expect(p.z).toBeGreaterThan(-5);
  run(p, 1, { j: true });
  expect(p.vy).toBeGreaterThan(0);
});
test("climb, hang, drop and rest", () => {
  const p = run(player(), 125, { z: -1, e: true });
  expect(p.state).toBe("climb");
  expect(p.energy).toBeLessThan(100);
  run(p, 5, { e: true });
  expect(p.state).toBe("hang");
  run(p, 3);
  expect(p.state).toBe("fall");
  run(p, 180);
  expect(p.energy).toBe(100);
});
test("checkpoint recovery", () => {
  const p = run(player(), 900, { z: -1, e: true });
  expect(p.cp).toBe(21);
  p.y = 10;
  p.x = 20;
  run(p, 1);
  expect(p.y).toBe(21);
  expect(p.falls).toBe(1);
});
test("one claim per item across players", () => {
  const a: number[] = [];
  for (let i = 0; i < 2; i++) {
    const p = Object.assign(player(), items[0]);
    run(p, 1, { f: true }, a);
    expect(p.crystals).toBe(1 - i);
  }
});
test("rescue needs a teammate below and cannot repeat", () => {
  const p = player(),
    b = player("b"),
    used: string[] = [];
  expect(eligible(p, b)).toBe(false);
  b.state = "hang";
  b.y = -1;
  expect(rescue(p, b, 1, used)).toBe(true);
  b.state = "fall";
  b.y = -1;
  expect(rescue(p, b, 4, used)).toBe(false);
  expect(score(p)).toBe(100);
});
test("round boundary, score and replay", () => {
  for (let n = 0; n < 2; n++) {
    const p = run(player(), 3600, { e: true, z: -1 });
    expect(p.finish).toBeGreaterThan(40);
    expect(p.finish).toBeLessThan(50);
    expect(score(p)).toBe(1500 + Math.floor(60 - p.finish) * 20);
    expect(awards(p)).toContain("Perfect Climb");
    const before = { ...p };
    step(p, empty, 1 / 60, env, 61, []);
    expect(p).toEqual(before);
  }
});
test("deep fall keeps high score and permits leaving checkpoint", () => {
  const p = Object.assign(player(), {
    cp: 21,
    peak: 38,
    recoveryPeak: 38,
    y: 24,
  });
  run(p, 120, { z: -1, e: true });
  expect(p.falls).toBe(1);
  expect(p.peak).toBe(38);
  expect(p.y).toBeGreaterThan(21);
});
test("countdown and timeout freeze an unfinished climb", () => {
  const p = player();
  for (const t of [-2, -1, 60.01, 65])
    step(p, { ...empty, z: -1, j: true }, 1 / 60, env, t, []);
  expect(p).toEqual(player());
});
test("an exhausted hanging player falls", () => {
  const p = run(player(), 125, { z: -1, e: true });
  p.energy = 0.1;
  run(p, 3, { e: true });
  expect(p.energy).toBe(0);
  expect(p.state).toBe("fall");
});
test("right route crosses steep gaps with timed jumps and crosswind steering", () => {
  const p = player(),
    claimed: number[] = [];
  p.x = 4.45;
  for (let i = 1; i <= 3600; i++) {
    const t = i / 60;
    const j = p.ground && p.y % 21 !== 0 && p.z < -2 - (p.y * 8) / 7;
    const x = p.grip
      ? 0
      : Math.max(
          -0.8,
          Math.min(
            0.8,
            (4.45 - p.x) * 0.9 -
              (p.y >= 49 && p.y < 63 ? (Math.sin(2 * t) * 2.3) / 4.7 : 0),
          ),
        );
    step(
      p,
      { ...empty, z: -1, x, j, e: true, f: true },
      1 / 60,
      env,
      t,
      claimed,
    );
  }
  expect(p.falls).toBe(0);
  expect(p.finish).toBeGreaterThan(0);
  expect(p.finish).toBeLessThan(43.6);
});
