import { test, expect } from "vitest";
import {
  createRun,
  difficulty,
  reward,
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
    checkpoint: 0,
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

test("checkpoints reward the section once and never erase the run", () => {
  expect(reward(207, 5)).toBe(414);
  const s = createRun(99);
  let towers = 0;
  s.cue = (cue) => {
    if (cue === "tower") towers++;
  };
  for (let i = 1; i <= 14; i++) {
    const pad = s.sections.find((p) => p.index === i)!;
    const score = s.score;
    jump(s, pad.second, pad.third);
    expect(s.score).toBeGreaterThanOrEqual(score);
  }
  expect(towers).toBe(2);
  const score = s.score;
  for (let i = 0; i < 8000; i++) step(s, false);
  expect(s).toMatchObject({ checkpoint: 2, score, dead: "", grounded: true });
});
test("missing the second flip hits spikes or drops into the next gap", () => {
  for (const spikes of [true, false]) {
    const s = createRun(11);
    jump(s);
    jump(s);
    if (!spikes) {
      jump(s, 40);
      jump(s);
    }
    jump(s);
    expect(s.dead).toBe(spikes ? "hit" : "fall");
    expect(s.score).toBeGreaterThan(0);
    const { score, tick } = s;
    step(s, true);
    expect(s).toMatchObject({ score, tick });
    expect(createRun(11)).toMatchObject({
      score: 0,
      tick: 0,
      flips: 0,
      checkpoint: 0,
      dead: "",
      coins: 0,
      sliced: 0,
    });
  }
});
test("input spam cannot stay airborne", () => {
  for (const every of [1, 2, 4, 8, 12, 20, 40]) {
    const s = createRun(1);
    let flips = 0;
    s.cue = (c) => {
      if (c === "land") flips = 0;
      if (c === "jump" && ++flips > 3) throw Error("extra jump");
    };
    for (let t = 0; t < 3000 && !s.dead; t++) step(s, t % every === 0);
    expect(s.dead).toBeTruthy();
  }
});
test("reachable seeded routes at every tier, bounded recycling for over an hour", () => {
  expect([0, 100, 250, 500, 1000].map(difficulty)).toEqual([1, 2, 3, 4, 5]);
  let moving = 0,
    spikes = 0,
    triples = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const s = createRun(seed);
    const pool = new Set();
    for (let i = 1; i <= (seed === 1 ? 4000 : 320); i++) {
      const pad = s.sections.find((p) => p.index === i)!;
      pool.add(pad);
      if (pad.amplitude) moving++;
      if (pad.third) triples++;
      if (pad.hazards.some((h) => h.moving)) spikes++;
      for (let t = 0; t < i % 13; t++) step(s, false);
      jump(s, pad.second, pad.third);
      if (
        s.dead ||
        Math.abs(s.x - pad.anchor) > 0.001 ||
        s.sections.at(-1)!.to < s.x + 44
      )
        throw Error("Invalid route " + seed + "/" + i);
    }
    expect(pool.size).toBeLessThan(26);
    if (seed === 1) expect(s.tick).toBeGreaterThan(RATE * 3600);
  }
  expect(Math.min(moving, spikes, triples)).toBeGreaterThan(100);
});

test("distance bands widen gaps, narrow decks and introduce precision obstacles", () => {
  const bands = Array.from({ length: 5 }, () => ({
    pads: 0,
    width: 0,
    gap: 0,
    spikes: 0,
    moving: 0,
    gates: 0,
    triples: 0,
  }));
  for (let seed = 1; seed <= 12; seed++) {
    const s = createRun(seed);
    for (let index = 1; index <= 240; index++) {
      const band = bands[difficulty(s.x) - 1];
      const pad = s.sections.find((p) => p.index === index)!;
      const previous = s.sections.find((p) => p.index === index - 1)!;
      band.pads++;
      band.width += pad.to - pad.from;
      band.gap += pad.from - previous.to;
      band.spikes += pad.hazards.filter((h) => h.kind === "spikes").length;
      band.gates += pad.hazards.filter((h) => h.kind === "gate").length;
      band.moving += Number(!!pad.amplitude);
      band.triples += Number(!!pad.third);
      jump(s, pad.second, pad.third);
      if (s.dead) throw Error("Unreachable pad " + seed + "/" + index);
    }
  }
  for (let i = 1; i < bands.length; i++) {
    const prev = bands[i - 1],
      next = bands[i];
    expect(next.width / next.pads).toBeLessThan(prev.width / prev.pads);
    expect(next.gap / next.pads).toBeGreaterThan(prev.gap / prev.pads);
    if (i >= 2)
      expect(Math.min(next.moving, next.gates, next.triples)).toBeGreaterThan(
        0,
      );
  }
  expect(bands[1].spikes / bands[1].pads).toBeGreaterThan(
    (1.4 * bands[0].spikes) / bands[0].pads,
  );
});
