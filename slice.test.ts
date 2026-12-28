import { test, expect } from "vitest";
import {
  createRun,
  plan,
  step,
  RATE,
  RUSH_TICKS,
  rushing,
  multiplier,
  normals,
  rares,
  generate,
  level,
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
test("takeoff, midair impulse, landing and reset", () => {
  const s = createRun(7);
  step(s, true);
  for (let i = 0; i < 33; i++) step(s, false);
  expect(s.angle).toBeLessThan(REST);
  expect(s.y).toBeGreaterThan(2);
  step(s, true);
  expect(s.vy).toBeGreaterThan(10);
  for (let i = 0; i < 200; i++) step(s, false);
  expect(s.grounded).toBe(true);
  expect(createRun(7)).toMatchObject({
    sliced: 0,
    score: 0,
    combo: 0,
    energy: 0,
    dead: "",
    tick: 0,
  });
});
test("handle cannot cut, edge scores once, missed fruit breaks streak", () => {
  const s = clear();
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
test("opening flip reliably cuts all thirteen introductory items", () => {
  const s = createRun(81);
  for (let t = 0; t < 450; t++) step(s, t === 0);
  expect(s.sliced).toBe(13);
  expect(s.score).toBe(660);
  expect(rushing(s)).toBe(true);
});
test("endless high route stays reachable across generated courses with bounded section count", () => {
  for (let seed = 0; seed < 6; seed++) {
    const s = createRun(seed);
    for (let t = 0; t < RATE * 180; t++) {
      step(s, t % 24 === 0);
      if (s.dead || s.sections.length > 12)
        throw Error(JSON.stringify([seed, t, s.dead, s.sections.length]));
    }
    expect(s.x).toBeGreaterThan(1300);
  }
  const source = { seed: 47 };
  let p = generate(source, 0);
  for (let i = 1; i < 3000; i++) {
    const prev = p;
    p = generate(source, level(prev.to, 15000), prev);
    expect(p.from).toBeGreaterThanOrEqual(prev.to);
    expect(p.speed).toBeLessThanOrEqual(11.4);
  }
});

test("a low route can combine scoring, jumps and platform landings", () => {
  const s = createRun(7);
  let landings = 0;
  s.cue = (cue) => {
    if (cue === "land") landings++;
  };
  for (let i = 0; i < 360; i++) {
    const path = plan(s, 1.5, 12);
    if (!path) throw Error("No route at " + s.x);
    for (let j = 0; j < 12; j++) step(s, j === 0 && (i === 0 || path[0]));
  }
  expect(s.dead).toBe("");
  expect(s.sliced).toBeGreaterThan(40);
  expect(landings).toBeGreaterThan(4);
});
