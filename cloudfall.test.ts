import { makeWedge } from "./src/cloudfall/wedge";
import { Mesh, MeshBasicMaterial, Vector3, Raycaster } from "three";
import { test, expect } from "vitest";
import {
  createRun,
  step,
  deck,
  surface,
  rotation,
  wrap,
  HZ,
  EDGE,
  aim,
  aligned,
  contact,
  course,
  flaw,
  keySpeed,
  pilot,
  STEP,
  SEED,
  tier,
  TAU,
  UNIT,
  multiplier,
  type Deck,
  type Run,
} from "./src/cloudfall/engine";
import { reward, type Profile } from "./src/cloudfall/rewards";
function land(s: Run, local: number) {
  const p = s.decks[0];
  s.angle += -local - rotation(s, p);
  s.depth = p.index * STEP - 0.001;
  s.velocity = 30;
  step(s);
}
const share = (p: Deck, ...kinds: string[]) =>
  p.segments
    .filter((a) => kinds.includes(a.kind))
    .reduce((t, a) => t + a.end - a.start, 0) / TAU;
const count = (p: Deck, ...kinds: string[]) =>
  p.segments.filter((a) => kinds.includes(a.kind)).length;
function target(s: Run, kind: string) {
  const seg = s.decks[0].segments.find((a) => a.kind === kind)!;
  return (seg.start + seg.end) / 2;
}
test("every piece responds across its whole arc, and every opening passes the ball", () => {
  const decks = course(1002, SEED);
  for (const i of [
    0, 1, 9, 10, 17, 24, 25, 38, 49, 50, 74, 75, 81, 99, 100, 1001,
  ]) {
    const p = decks[i],
      n = p.segments.length;
    p.segments.forEach((a, j) => {
      function hit(local: number) {
        const s = createRun("endless");
        s.decks[0] = { ...p };
        s.cleared = i;
        land(s, local);
        return s.end || (s.velocity < 0 ? "bounce" : "pass");
      }
      const inside = [a.start + 0.001, (a.start + a.end) / 2, a.end - 0.001];
      for (const local of inside) expect(surface(-local, p)).toBe(a.kind);
      if (a.kind !== "gap") {
        for (const local of inside)
          expect(hit(local)).toBe(a.kind === "danger" ? "fatal" : "bounce");
        return;
      }
      for (const local of [
        a.start + EDGE + 0.002,
        inside[1],
        a.end - EDGE - 0.002,
      ])
        expect(hit(local)).toBe("pass");
      // Clipping a lip counts as touching the piece that owns it.
      for (const [local, owner] of [
        [a.start + EDGE - 0.002, p.segments[(j + n - 1) % n]],
        [a.end - EDGE + 0.002, p.segments[(j + 1) % n]],
      ] as const)
        expect(hit(local)).toBe(owner.kind === "danger" ? "fatal" : "bounce");
    });
  }
});
test("9000 decks across 30 courses are fair, fragmented and never repeat", () => {
  const kinds = [
    // tier: safe pieces, red pieces, openings (min and max)
    [2, 3, 2, 2, 2, 2],
    [2, 3, 3, 3, 2, 3],
    [3, 4, 4, 4, 3, 3],
    [4, 5, 5, 5, 3, 4],
    [4, 4, 6, 6, 4, 4],
  ];
  for (let seed = 0; seed < 30; seed++) {
    const decks = course(300, seed * 7919);
    decks.forEach((p, i) => {
      const problem = flaw(p, decks[i - 1]);
      if (problem) throw Error(problem + " " + seed + ":" + i);
      const [s0, s1, r0, r1, g0, g1] = kinds[tier(i)],
        s = count(p, "safe", "gold"),
        r = count(p, "danger"),
        g = count(p, "gap");
      if (s < s0 || s > s1 || r < r0 || r > r1 || g < g0 || g > g1)
        throw Error("Fragmentation " + seed + ":" + i);
      for (const a of p.segments) {
        const units = (a.end - a.start) / UNIT;
        if (Math.abs(units - Math.round(units)) > 1e-7)
          throw Error("Mesh span " + i);
        if (a.y !== i * STEP || a.outer <= a.inner) throw Error("Shape " + i);
      }
    });
  }
  expect([9, 10, 24, 25, 49, 50, 74, 75].map(tier)).toEqual([
    0, 1, 1, 2, 2, 3, 3, 4,
  ]);
});
test("safe area shrinks and red area grows from stage to stage", () => {
  const decks = course(130, SEED);
  const mean = (from: number, to: number, ...k: string[]) =>
    decks.slice(from, to).reduce((t, p) => t + share(p, ...k), 0) / (to - from);
  const stages = [0, 10, 25, 50, 75, 100, 130];
  for (let i = 1; i < stages.length - 1; i++) {
    const [a, b, c] = stages.slice(i - 1);
    expect(mean(b, c, "safe", "gold")).toBeLessThan(mean(a, b, "safe", "gold"));
    expect(mean(b, c, "danger")).toBeGreaterThan(mean(a, b, "danger"));
  }
});
test("a seed reproduces its course, whether built at once or deck by deck", () => {
  const decks = course(40, 77);
  expect(deck(39, 77)).toEqual(decks[39]);
  expect(course(40, 77)).toEqual(decks);
  expect(course(40, 78)).not.toEqual(decks);
});
test("free falls shrink from five decks to one with no forced stops", () => {
  for (let seed = 0; seed < 100; seed++) {
    const decks = course(116, seed);
    for (const [n, expected] of [
      [0, 5],
      [5, 5],
      [10, 3],
      [25, 2],
      [50, 2],
      [75, 1],
      [110, 1],
    ]) {
      const s = createRun("endless", seed);
      s.cleared = n;
      s.depth = n * STEP - 1.5;
      s.decks = decks.slice(n, n + 5);
      s.angle = -rotation(s, s.decks[0]);
      while (!s.end && s.tick < HZ * 5 && s.velocity >= 0) step(s);
      if (n >= 25) {
        expect(s.cleared - n).toBeGreaterThan(0);
        expect(s.cleared - n).toBeLessThanOrEqual(expected);
      } else expect(s.cleared - n).toBe(expected);
      if (n < 10) expect(s.end).toBe("");
    }
  }
});
test("no angle falls straight through two consecutive decks after deck 75", () => {
  const decks = course(3000, 445);
  for (let i = 75; i < decks.length - 1; i++)
    if (aligned(decks[i], decks[i + 1])) throw Error("Straight route " + i);
});
// Reacts late and aims with error, like a person. Fixed noise keeps it stable.
test("each stage is deadlier than the opening for an imperfect player", () => {
  let noise = 1;
  const next = () => (noise = (noise * 48271) % 2147483647) / 2147483647;
  const gauss = () => Math.sqrt(-2 * Math.log(next())) * Math.cos(TAU * next());
  const survival = [0, 12, 30, 60, 100].map((n) => {
    let alive = 0;
    for (let seed = 0; seed < 400; seed++) {
      const s = createRun("endless", seed);
      s.cleared = n;
      s.decks = course(n + 5, seed).slice(n);
      s.depth = n * STEP - 1.3;
      s.angle = -s.decks[0].gap - target(s, "safe");
      let wait = 14,
        goal: number | undefined;
      s.cue = (e) => {
        if (e !== "bounce" && e !== "pass") return;
        wait = 14;
        goal = undefined;
      };
      while (!s.end && s.cleared < n + 10 && s.tick < HZ * 60) {
        if (wait-- > 0) {
          step(s);
          continue;
        }
        goal ??= s.angle + aim(s) + (gauss() * 5 * Math.PI) / 180;
        const max = keySpeed(s);
        step(
          s,
          Math.max(
            -max,
            Math.min(max, Math.round(wrap(goal - s.angle) / 0.0005)),
          ),
        );
      }
      alive += Number(s.end !== "fatal");
    }
    return alive / 400;
  });
  expect(survival[0]).toBeGreaterThan(0.9);
  expect(survival[1]).toBeLessThan(0.75);
  expect(survival[2]).toBeLessThan(survival[1]);
  expect(survival[4]).toBeLessThan(survival[2]);
  expect(survival[4]).toBeLessThan(0.35);
});
test("every red contact is fatal even after a high speed ten-deck combo", () => {
  for (const mode of ["daily", "practice", "endless"] as const) {
    const s = createRun(mode);
    for (let i = 0; i < 10; i++) land(s, 0);
    expect(s.highest).toBe(10);
    const before = s.score;
    const events: string[] = [];
    s.cue = (e) => events.push(e);
    land(s, target(s, "danger"));
    expect(s.end).toBe("fatal");
    expect(s.velocity).toBe(0);
    expect(s.cleared).toBe(10);
    expect(s.score).toBe(before);
    const frozen = { ...s };
    step(s, 127);
    step(s, -128);
    expect(s).toEqual(frozen);
    expect(events).toEqual(["fatal"]);
  }
});
test("combo, bonus, once-only gold, and clean restart", () => {
  const s = createRun("endless");
  for (const score of [10, 30, 110, 150, 300]) {
    land(s, 0);
    expect(s.score).toBe(score);
  }
  land(s, target(s, "safe"));
  expect(s.combo).toBe(0);
  expect(s.cleared).toBe(5);
  expect(multiplier(10)).toBe(8);
  land(s, 0);
  land(s, 0);
  expect(count(s.decks[0], "gold")).toBe(1);
  const prev = s.score;
  land(s, target(s, "gold"));
  land(s, target(s, "gold"));
  expect(s.coins).toBe(3);
  expect(s.score).toBe(prev + 45);
  const fresh = createRun("endless");
  expect([
    fresh.tick,
    fresh.score,
    fresh.combo,
    fresh.coins,
    fresh.end,
  ]).toEqual([0, 0, 0, 0, ""]);
});
test("a partial overlap with the lip bounces, and safe decks never collapse", () => {
  const s = createRun("practice");
  step(s);
  expect(s.velocity).toBeGreaterThan(0);
  land(s, s.decks[0].width / 2 - EDGE / 2);
  expect(s.velocity).toBeLessThan(0);
  let highest = 0;
  for (let i = 0; i < HZ * 4; i++) {
    step(s);
    highest = Math.max(highest, -s.depth);
  }
  expect(highest).toBeCloseTo(1.29, 1);
  expect(s.cleared).toBe(0);
  land(s, s.decks[0].width / 2 - EDGE - 0.01);
  expect(s.cleared).toBe(1);
});
test("a keyboard-speed pilot survives ten minutes, so no layout is impossible", () => {
  for (let seed = 1; seed <= 5; seed++) {
    const s = createRun("daily", seed),
      other = createRun("endless", seed);
    while (!s.end && s.tick < HZ * 600) {
      const turn = pilot(s);
      step(s, turn);
      step(other, turn);
    }
    expect(s.end).toBe("");
    expect(s.decks.length).toBe(5);
    expect(s.cleared).toBeGreaterThan(1500);
    expect(s.score).toBe(other.score);
  }
});
test("coins, progress and achievements survive runs without repeating unlocks", () => {
  const p: Profile = {
    coins: 0,
    depth: 0,
    combo: 0,
    skin: 0,
    theme: -1,
    awards: [],
  };
  const s = createRun("endless");
  Object.assign(s, { score: 1000, cleared: 101, highest: 7, coins: 61 });
  expect(reward(p, s, true)).toContain("Record breaker");
  expect(p.awards.length).toBe(6);
  expect(reward(p, createRun("endless"), false)).toEqual([]);
  expect(p.coins).toBe(61);
  expect(p.combo).toBe(7);
});
test("midair rings collect only once", () => {
  const s = createRun("practice");
  land(s, 0);
  for (let i = 0; i < 36; i++) step(s);
  expect(s.coins).toBe(1);
  expect(s.score).toBe(35);
});

test("ray intersections agree with the collision sectors at either side of every seam", () => {
  const ray = new Raycaster(),
    down = new Vector3(0, -1, 0),
    material = new MeshBasicMaterial();
  const decks = course(111, SEED);
  for (const index of [0, 10, 25, 50, 89, 110]) {
    const p = decks[index];
    const objects = p.segments
      .filter((seg) => seg.kind !== "gap")
      .map((seg) => {
        const obj = new Mesh(
          makeWedge(Math.round((seg.end - seg.start) / UNIT)),
          material,
        );
        obj.rotation.y = seg.start;
        obj.name = seg.kind;
        obj.updateMatrixWorld();
        return obj;
      });
    for (const seg of p.segments)
      for (const edge of [seg.start, seg.end])
        for (const a of [edge - 0.0001, edge + 0.0001]) {
          ray.set(new Vector3(Math.sin(a) * 2.33, 3, Math.cos(a) * 2.33), down);
          const hits = ray.intersectObjects(objects);
          expect(hits[0]?.object.name ?? "gap").toBe(surface(-a, p));
          // The chamfer dips the rim by at most 0.04 without changing the arc.
          if (hits.length) expect(hits[0].point.y).toBeCloseTo(0, 1);
        }
    objects.forEach((o) => o.geometry.dispose());
  }
  material.dispose();
});
