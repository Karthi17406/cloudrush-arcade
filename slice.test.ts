import { test, expect } from "vitest";
import {
  createRun,
  step,
  RATE,
  RUSH_TICKS,
  rushing,
  multiplier,
  normals,
  rares,
  touches,
  REST,
  type Item,
  type Run,
} from "./src/slice/engine.ts";
import { fruit } from "./src/slice/art.ts";
function clear() {
  const s = createRun(12);
  s.sections.length = 1;
  Object.assign(s.sections[0], { items: [], to: 10000, hazards: [] });
  return s;
}
function target(s: Run, tier: Item["tier"] = "normal", offset = 0.22) {
  const i: Item = {
    kind: "apple",
    x: s.x + offset,
    y: s.y,
    r: 0.5,
    tier,
    done: false,
  };
  s.sections[0].items.push(i);
  return i;
}
test("handle cannot cut, edge scores once, missed fruit breaks streak", () => {
  const s = clear();
  step(s, true);
  target(s, "normal", -0.58);
  step(s, false);
  expect(s.score).toBe(0);
  for (const t of ["normal", "rare", "golden"] as const) {
    target(s, t);
    step(s, false);
  }
  expect(s.score).toBe(160);
  for (let j = 0; j < 25; j++) step(s, false);
  expect(s.score).toBe(160);
  expect(s.combo).toBe(0);
});
test("multipliers and exact five second rush with bonus clouds", () => {
  const s = clear();
  s.grounded = false;
  s.vx = 6;
  s.vy = 6;
  for (let i = 1; i <= 20; i++) {
    const prev = s.score;
    target(s);
    step(s, false);
    expect(s.score - prev).toBe(
      10 * (i >= 20 ? 5 : i >= 10 ? 3 : i >= 5 ? 2 : 1) * (i > 15 ? 2 : 1),
    );
  }
  expect(s.sections[0].items.some((i) => i.tier === "bonus")).toBe(true);
  expect(s.rush).toBe(15 + RUSH_TICKS);
  while (s.tick < s.rush - 1) step(s, false);
  expect(rushing(s)).toBe(true);
  step(s, false);
  expect(rushing(s)).toBe(false);
  expect(multiplier(21)).toBe(5);
});
test("all hazards have active contact zones and death freezes a run", () => {
  for (const kind of [
    "block",
    "spikes",
    "laser",
    "rotor",
    "barrier",
    "gate",
  ] as const) {
    const h = { kind, x: 0, w: 1, h: 1, phase: 0 };
    expect(
      touches(
        h,
        0,
        0,
        kind === "laser" ? 2.45 : kind === "barrier" ? 1 : 0.3,
        0,
      ),
    ).toBe(true);
    const s = clear();
    s.sections[0].hazards.push(h);
    if (kind === "laser" || kind === "barrier") {
      s.grounded = false;
      s.y = kind === "laser" ? 2.5 : 1;
    }
    step(s, false);
    expect(s.dead).toBe("hit");
    step(s, true);
    expect(s.tick).toBe(1);
  }
  const s = clear();
  s.grounded = false;
  s.sections[0].to = 0;
  s.sections.push({ ...s.sections[0], from: 30, to: 300 });
  for (let k = 0; k < 150; k++) step(s, false);
  expect(s.dead).toBe("fall");
});
test("each model splits into complementary, nonempty halves", () => {
  for (const kind of [...normals, ...rares])
    for (const side of [-1, 1]) {
      const g = fruit(kind, false, side);
      g.computeBoundingBox();
      expect(g.boundingBox!.max.z - g.boundingBox!.min.z).toBeGreaterThan(0.1);
      expect(
        Math.abs(side === 1 ? g.boundingBox!.min.z : g.boundingBox!.max.z),
      ).toBeLessThan(0.0001);
      g.dispose();
    }
});
function jump(s: Run, second = 0, third = 0) {
  let t = 0;
  do {
    step(s, t === 0 || t === second || t === third);
    if (++t > 300) throw Error("Flight failed to settle");
  } while (!s.dead && !s.grounded);
}
test("idle never launches or slices, including after a landing", () => {
  const s = createRun(7);
  target(s);
  for (let t = 0; t < RATE * 30; t++) step(s, false);
  expect(s).toMatchObject({
    x: 0,
    vx: 0,
    vy: 0,
    angle: REST,
    score: 0,
    sliced: 0,
  });
  jump(s);
  expect(s.sliced).toBeGreaterThan(0);
  const { score, x } = s;
  for (let t = 0; t < RATE * 30; t++) step(s, false);
  expect(s).toMatchObject({
    x,
    score,
    angle: REST,
    vx: 0,
    vy: 0,
    grounded: true,
  });
  expect(createRun(7)).toMatchObject({
    score: 0,
    combo: 0,
    energy: 0,
    tick: 0,
    courses: 0,
  });
});
test("one impulse gives a full flip, another press gives fresh height", () => {
  const s = clear();
  let angle = REST;
  step(s, true);
  while (!s.grounded) {
    angle = Math.min(angle, s.angle);
    step(s, false);
  }
  expect(angle).toBeLessThan(REST - 6);
  const initial = s.x;
  step(s, true);
  for (let t = 0; t < 45; t++) step(s, false);
  expect(s.vy).toBeLessThan(1);
  step(s, true);
  expect(s.vy).toBeGreaterThan(10);
  while (!s.grounded) step(s, false);
  expect(s.x - initial).toBeGreaterThan(initial);
});
test("all six physical bands award only their own section reward once", () => {
  for (const [zone, taps] of [
    [0, [0]],
    [1, [3]],
    [2, [9]],
    [3, [18]],
    [4, [48]],
    [5, [12, 48]],
  ] as const) {
    const s = createRun(7);
    for (let k = 1; k <= 6; k++)
      jump(s, s.sections.find((p) => p.index === k)!.second);
    s.rush = 0;
    s.score = 240;
    s.sectionStart = 40;
    s.sections.forEach((p) => (p.items = []));
    jump(s, taps[0], taps[1]);
    expect(s.lastZone).toBe(zone);
    expect(s.courses).toBe(1);
    for (let t = 0; t < 60; t++) step(s, false);
    expect(s.score).toBe(240 + [10, 25, 50, 200, 400, 800][zone]);
  }
});
test("missing the second impulse hits spikes or falls through a gap", () => {
  for (const fail of [3, 5]) {
    const s = createRun(7);
    for (let j = 1; j <= fail; j++)
      jump(s, j === fail ? 0 : s.sections.find((p) => p.index === j)!.second);
    expect(s.dead).toBe(fail === 3 ? "hit" : "fall");
  }
});
test("seeded courses remain traversable with bounded active platforms", () => {
  const kinds = new Set();
  for (let seed = 0; seed < 16; seed++) {
    const s = createRun(seed);
    for (let j = 1; j <= 140; j++) {
      const pad = s.sections.find((p) => p.index === j)!;
      for (const h of pad.hazards) kinds.add(h.kind);
      jump(s, pad.second);
      if (
        s.dead ||
        s.sections.length > 18 ||
        Math.abs(s.x - pad.anchor) > 0.001
      )
        throw Error(JSON.stringify([seed, j, s.x, pad.anchor, s.dead]));
    }
    expect(s.courses).toBe(20);
  }
  expect(kinds.size).toBe(4);
});
