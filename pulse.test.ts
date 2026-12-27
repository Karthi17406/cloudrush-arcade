import { expect, test } from "vitest";
import {
  advance,
  bounds,
  clock,
  guide,
  LENGTH,
  milestones,
  newWave,
  RATE,
  section,
  speed,
  type Wave,
} from "./src/pulse/wave";
function follow(s: Wave) {
  const aim = guide(s.part, s.x % LENGTH);
  advance(s, s.y > aim !== s.part.reversed);
}
test("endless guide survives past all milestones including twenty minutes without protection", () => {
  const s = newWave(),
    awards: number[] = [];
  let sections = 0;
  s.emit = (event) => {
    if (event === "milestone") awards.push(s.ticks / RATE);
    if (event === "clear") sections++;
  };
  for (let i = 0; i < 1205 * RATE; i++) {
    s.shield = false;
    follow(s);
  }
  expect(s.dead).toBe(false);
  expect(s.ticks).toBe(1205 * RATE);
  expect(clock(s.ticks)).toBe("20:05");
  expect(awards).toEqual(milestones);
  expect(sections).toBeGreaterThan(1000);
  expect(s.cleared).toBe(sections);
  expect(s.dimension).toBeGreaterThan(90);
  expect(speed(s)).toBeLessThanOrEqual(362);
});
test("thousands of joined sections retain a reachable centerline at every difficulty", () => {
  const edge = { top: 0, bottom: 0 },
    types = new Set();
  let min = Infinity;
  for (let n = 0; n < 5000; n++) {
    const p = section(n);
    types.add(p.kind);
    if (
      p.right !== section(n + 1).left ||
      Math.max(Math.abs(p.mid - p.left), Math.abs(p.right - p.mid)) > 98.001
    )
      throw Error("Invalid connection " + n);
    for (let u = 0; u <= 360; u += 6) {
      const y = guide(p, u);
      bounds(p, u, n + u / 60, edge);
      min = Math.min(min, y - edge.top, edge.bottom - y);
    }
  }
  expect(min).toBeGreaterThan(40);
  expect(types.size).toBe(6);
  expect(section(0).radius).toBeGreaterThan(section(20).radius);
});
test("hold, release, inverted input and unprotected crash", () => {
  const s = newWave();
  advance(s, true);
  expect(s.y).toBeLessThan(240);
  advance(s, false);
  expect(s.y).toBeCloseTo(240, 1);
  s.part.reversed = true;
  advance(s, true);
  expect(s.y).toBeGreaterThan(240);
  s.y = 0;
  advance(s, true);
  expect(s.dead).toBe(true);
  const score = s.score;
  advance(s, true);
  expect(s.score).toBe(score);
});
test("shards award once, charge pulse, and shield absorbs one encounter", () => {
  const s = newWave();
  for (let i = 0; i < 3; i++) {
    s.part = section(i);
    s.part.gate = false;
    s.x = i * LENGTH + 179;
    s.y = s.part.mid + s.part.offset;
    advance(s, false);
    advance(s, false);
  }
  expect([s.score, s.fragments, s.shield]).toEqual([75, 3, true]);
  s.y = 0;
  advance(s, true);
  expect(s.shield).toBe(false);
  expect(s.dead).toBe(false);
  s.ticks = s.immune;
  s.y = 0;
  advance(s, true);
  expect(s.dead).toBe(true);
});
test("precision multiplier caps, near misses, clear, time and dimension bonuses", () => {
  const s = newWave();
  for (let i = 0; i < 6; i++) {
    s.part = section(i);
    s.part.gate = true;
    s.x = i * LENGTH + 179;
    s.y = s.part.mid + s.part.offset;
    advance(s, false);
  }
  expect(s.score).toBe(50 * (1 + 2 + 3 + 4 + 5 + 5));
  expect(s.highest).toBe(5);
  s.ticks = RATE * 6 - 1;
  s.part = section(11);
  s.cleared = 11;
  s.x = LENGTH * 12 - 1;
  s.y = s.part.right;
  s.minimum = 4;
  advance(s, false);
  expect(s.score).toBe(1000 + 15 + 20 + 10 + 100);
  expect(s.dimension).toBe(2);
  expect(s.near).toBe(1);
});
