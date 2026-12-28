import { expect, test } from "vitest";
import {
  advance,
  bounds,
  clock,
  distance,
  guide,
  LENGTH,
  milestones,
  MINE,
  mineY,
  RADIUS,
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
  expect(speed(s)).toBeLessThanOrEqual(430);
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
    for (let i = 1; i < p.knots.length; i++) {
      const [a, b] = [p.knots[i - 1], p.knots[i]];
      if (Math.abs(b[1] - a[1]) / (b[0] - a[0]) > 0.75)
        throw Error("Too steep " + n);
    }
    for (let u = 0; u <= 360; u += 6) {
      const y = guide(p, u);
      bounds(p, u, n + u / 60, edge);
      min = Math.min(min, y - edge.top, edge.bottom - y);
      for (const { shape } of p.spikes)
        min = Math.min(
          min,
          distance(u, y, shape[0], shape[1]),
          distance(u, y, shape[1], shape[2]),
        );
      for (const m of p.mines)
        min = Math.min(
          min,
          Math.hypot(u - m.u, y - mineY(p, m, n + u / 60)) - MINE,
        );
    }
  }
  expect(min).toBeGreaterThan(RADIUS + 22);
  expect(types.size).toBe(7);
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
test("hazards pile up while the open route narrows", () => {
  const mean = (from: number, to: number) => {
    let total = 0;
    for (let n = from; n < to; n++)
      total += section(n).spikes.length + section(n).mines.length;
    return total / (to - from);
  };
  expect(mean(0, 2)).toBe(0);
  expect(mean(2, 12)).toBeGreaterThan(2);
  expect(mean(12, 40)).toBeGreaterThan(mean(2, 12));
  expect(mean(40, 200)).toBeGreaterThan(mean(12, 40));
  for (let n = 1; n < 300; n++) {
    expect(section(n).clear).toBeLessThan(section(n - 1).clear);
    if (n > 2 && n % 2) {
      expect(section(n).kind).toBe("zigzag");
      expect(section(n).spikes.length).toBeGreaterThan(0);
    }
  }
});
test("every spike tip and mine crashes an unprotected ship", () => {
  for (let n = 3; n < 60; n++) {
    const p = section(n);
    const crash = (x: number, y: number) => {
      const s = newWave();
      s.part = p;
      s.x = n * LENGTH + x - 2;
      s.y = y;
      advance(s, false);
      return s.dead;
    };
    for (const { shape } of p.spikes)
      expect(crash(shape[1][0], shape[1][1])).toBe(true);
    for (const m of p.mines) expect(crash(m.u, mineY(p, m, 0))).toBe(true);
  }
});
