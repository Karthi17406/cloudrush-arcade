import { test, expect } from "vitest";
import {
  createRun,
  step,
  deck,
  replay,
  surface,
  rotation,
  wrap,
  LIMIT,
  CORE,
  HZ,
  STEP,
  SEED,
  type Run,
} from "./src/cloudfall/engine";
function land(s: Run, angle: number) {
  const p = s.decks[0];
  s.angle = angle - p.gap - (p.speed * (s.tick + 1)) / HZ;
  s.depth = STEP * p.index - 0.001;
  s.velocity = 30;
  step(s);
}
test("gravity, safe bounce, lethal collision and terminal state", () => {
  const s = createRun("challenge");
  step(s);
  expect(s.velocity).toBeGreaterThan(0);
  land(s, Math.PI);
  expect(s.velocity).toBeLessThan(0);
  expect(s.score).toBe(0);
  s.decks[0].danger = 0.6;
  land(s, -1.95);
  expect(s.end).toBe("fatal");
  const t = s.tick;
  step(s);
  expect(s.tick).toBe(t);
});
test("swept high-speed gaps and exact three and five drop bonuses", () => {
  const s = createRun("challenge");
  for (let i = 0; i < 3; i++) land(s, 0);
  expect([s.combo, s.score, s.burst]).toEqual([3, 80, 2]);
  land(s, -1.95);
  expect(s.score).toBe(120);
  expect(s.burst).toBe(1);
  land(s, Math.PI);
  expect([s.score, s.burst, s.highest]).toEqual([260, 0, 5]);
  land(s, Math.PI);
  expect(s.combo).toBe(0);
  expect(s.cleared).toBe(5);
});
test("three rings count once and charge a smash", () => {
  const s = createRun("practice");
  for (let i = 0; i < 3; i++) {
    s.decks[0].item = "ring";
    land(s, 0);
    for (let j = 0; j < 8; j++) step(s);
    expect(s.rings).toBe(i + 1);
    if (i < 2) land(s, Math.PI);
  }
  expect(s.score).toBe(105);
  expect(s.burst).toBe(1);
  expect(s.charge).toBe(0);
});
test("shield protects exactly one dangerous impact", () => {
  const s = createRun("challenge");
  s.decks[0].item = "shield";
  land(s, 0);
  for (let j = 0; j < 8; j++) step(s);
  expect(s.shield).toBe(true);
  s.decks[0].danger = 0.8;
  land(s, -1.95);
  expect(s.shield).toBe(false);
  expect(s.end).toBe("");
  land(s, -1.95);
  expect(s.end).toBe("fatal");
});
test("unstable decks warn then collapse", () => {
  const s = createRun("practice");
  s.decks[0].unstable = true;
  land(s, Math.PI);
  expect(s.decks[0].expires).toBe(s.tick + HZ);
  for (let i = 0; i < HZ * 1.4; i++) step(s);
  expect(s.cleared).toBe(1);
});
test("ranked timer stops at exactly 60 seconds and practice never times out", () => {
  for (const mode of ["practice", "challenge", "endless"] as const) {
    const s = createRun(mode);
    for (let i = 0; i < LIMIT - 1; i++) step(s);
    expect(s.end).toBe("");
    step(s);
    expect(s.end).toBe(mode === "challenge" ? "timeout" : "");
  }
});
test("fixed seeds, traversable gaps, safe landing zones and rotating hazards", () => {
  expect(createRun("challenge", 123).decks).toEqual(
    createRun("challenge", 555).decks,
  );
  for (let i = 0; i < 300; i++) {
    const p = deck(i, i + 21, i % 4);
    expect(surface(0, p)).toBe("gap");
    expect(surface(Math.PI, p)).toBe("safe");
    expect(p.width).toBeGreaterThan(0.8);
    expect(Math.abs(p.speed)).toBeLessThan(1);
    if (i > 2) expect(surface(-1.95, p)).toBe("danger");
  }
  expect(deck(10, SEED, 3).speed).not.toBe(0);
});
test("a full challenge reaches the core, grants completion bonus and replays exactly", () => {
  const s = createRun("challenge"),
    inputs: number[] = [];
  let reward = 0;
  s.cue = (cue, n) => {
    if (cue === "win") reward = n;
  };
  while (!s.end) {
    const p = s.decks[0];
    const v = p
      ? Math.min(127, Math.max(-127, Math.round(-wrap(rotation(s, p)) * 360)))
      : 0;
    inputs.push(v);
    step(s, v);
  }
  expect(s.end).toBe("win");
  expect(s.cleared).toBe(CORE);
  expect(reward).toBe(500 + 10 * Math.floor((LIMIT - s.tick) / HZ));
  expect(replay("challenge", SEED, inputs)?.score).toBe(s.score);
  expect(replay("challenge", SEED, inputs.slice(1))).toBeNull();
  expect(replay("challenge", SEED, [...inputs, 0])).toBeNull();
});
