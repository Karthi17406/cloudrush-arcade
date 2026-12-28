import { test, expect } from "vitest";
import {
  createRun,
  settle,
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
  } while (!s.dead && !s.grounded && !s.receipt);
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
    receipt: null,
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
test("all eight physical bands award once and freeze the simulation", () => {
  for (const [zone, a, b] of [
    [0, 0, 0],
    [1, 2, 0],
    [2, 8, 0],
    [3, 12, 0],
    [4, 18, 0],
    [5, 28, 0],
    [6, 4, 38],
    [7, 26, 54],
  ]) {
    const s = createRun(1);
    for (const p of s.sections.slice(1, 7)) jump(s, p.second);
    s.score = 207;
    s.sections.forEach((p) => (p.items = []));
    let hits = 0;
    s.cue = (c) => {
      if (c === "tower") hits++;
    };
    jump(s, a, b);
    const { tick } = s;
    for (let k = 0; k < 100; k++) step(s, true);
    expect(s.tick).toBe(tick);
    expect(hits).toBe(1);
    expect(s.receipt).toEqual({
      zone,
      base: 207,
      result: [103, 157, 257, 307, 414, 621, 1035, 207][zone],
      delta: s.score - 207,
    });
  }
  expect(settle(32, 1).result).toBe(0);
});
test("failed attempt loses only unclaimed rewards and regenerates the same platforms", () => {
  for (const fail of [3, 5]) {
    const s = createRun(1);
    for (let k = 1; k <= fail; k++)
      jump(s, k === fail ? 0 : s.sections[k].second);
    expect(s.dead).toBe(fail === 3 ? "hit" : "fall");
    expect(s.score + s.coins).toBe(0);
    expect(s.receipt).toBeNull();
    expect(s.sections.map((p) => p.anchor)).toEqual(
      createRun(s.level).sections.map((p) => p.anchor),
    );
  }
});
test("playable paths through 500 levels and one-shot bonus courses", () => {
  for (let level = 1; level <= 500; level++) {
    for (const bonus of [true, false]) {
      const s = createRun(level, bonus);
      for (const p of s.sections.slice(1)) jump(s, p.second);
      if (!s.receipt || s.dead) throw Error("failed level " + level);
    }
  }
});
import { claim, complete, type Profile } from "./src/slice/progress";
test("settle and claim once, never chain bonus tickets", () => {
  const profile: Profile = {
    level: 1,
    bonus: false,
    coins: 82,
    skin: 1,
    owned: 3,
    best: 49,
    pending: null,
  };
  const s = createRun(1);
  for (const p of s.sections.slice(1, 7)) jump(s, p.second);
  jump(s, 26, 54);
  const pending = complete(profile, s);
  expect(pending.coins).toBe(82);
  const paid = claim(pending);
  expect(paid).toMatchObject({
    level: 2,
    bonus: true,
    coins: 82 + s.score + s.coins,
    skin: 1,
    owned: 3,
  });
  expect(claim(paid)).toEqual(paid);
  const stage = createRun(2, true);
  for (const p of stage.sections.slice(1, 7)) jump(stage, p.second);
  jump(stage, 26, 54);
  const after = claim(complete({ ...paid, bonus: false }, stage));
  expect(after.level).toBe(2);
  expect(after.bonus).toBe(false);
  expect(after.coins).toBeGreaterThan(paid.coins);
});
