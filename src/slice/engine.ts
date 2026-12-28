// CloudSlice rules. World units are metres: x runs forward, y is up. The same
// fixed-step code runs in the browser and in the server's score verification.
export const RATE = 120,
  GRAVITY = 27,
  JUMP = 10.5,
  REST = -0.5, // blade forward, tip on the deck
  STAND = 0.45, // height of the knife's pivot while it slides
  TIP = 0.85,
  BUTT = -0.6,
  CEILING = 6.8,
  RUSH_TICKS = 5 * RATE;
const TAU = Math.PI * 2;

export const normals = [
  "apple",
  "watermelon",
  "orange",
  "banana",
  "strawberry",
  "cheese",
  "chocolate",
  "soap",
  "jelly",
] as const;
export const rares = ["pineapple", "cake", "cloud", "crystal"] as const;
export type Food = (typeof normals)[number] | (typeof rares)[number];
export type Tier = "normal" | "rare" | "golden" | "bonus" | "coin";
export const worth = { normal: 10, rare: 50, golden: 100, bonus: 25, coin: 0 };
export type Item = {
  kind: Food | "coin";
  tier: Tier;
  x: number;
  y: number;
  r: number;
  done: boolean;
};
export type HazardKind =
  "block" | "spikes" | "barrier" | "rotor" | "laser" | "gate";
export type Hazard = {
  kind: HazardKind;
  x: number;
  w: number;
  h: number; // highest point it ever reaches above the deck
  phase: number;
};
export type Section = {
  index: number;
  from: number;
  to: number;
  top: number;
  sway: number;
  phase: number;
  speed: number;
  narrow: boolean;
  hazards: Hazard[];
  items: Item[];
};
export type Cue =
  | "jump"
  | "land"
  | "bounce"
  | "slice"
  | "coin"
  | "miss"
  | "combo"
  | "rush"
  | "rushEnd"
  | "hit"
  | "fall";

export const topAt = (p: Section, tick: number) =>
  p.top + p.sway * Math.sin((tick / RATE) * 1.5 + p.phase);
export const wrap = (a: number) => a - TAU * Math.round(a / TAU);
export const multiplier = (combo: number) =>
  combo >= 20 ? 5 : combo >= 10 ? 3 : combo >= 5 ? 2 : 1;
// Difficulty from 0 to 1. A strong score brings it on a little sooner.
export const level = (x: number, score: number) =>
  1 - Math.exp(-(x + Math.min(score * 0.04, x * 0.4)) / 750);

function dice(s: { seed: number }) {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
// Everything is spaced in seconds of travel, so faster sections stay playable.
export function generate(
  source: { seed: number },
  hard: number,
  before?: Section,
): Section {
  const roll = () => dice(source),
    index = before ? before.index + 1 : 0,
    speed = 6.4 + 5 * hard;
  const gap =
    index < 2 ? 0 : speed * (0.26 + 0.2 * hard + roll() * (0.08 + 0.2 * hard));
  const from = before ? before.to + gap : -8;
  const short = index > 3 && roll() < 0.16 + 0.24 * hard,
    moving = short && roll() < 0.25 + 0.45 * hard;
  const seconds =
    index === 0 ? 5 : short ? 1.05 - 0.35 * hard : 3 + roll() * 2.2;
  const to = from + seconds * speed;
  const top =
    index < 2
      ? 0
      : Math.max(-1, Math.min(1.2, before!.top + (roll() - 0.5) * 1.6));
  const p: Section = {
    index,
    from,
    to,
    top,
    speed,
    sway: moving ? 0.35 + 0.35 * hard : 0,
    phase: roll() * TAU,
    narrow: short,
    hazards: [],
    items: [],
  };
  function item(x: number, y: number) {
    const luck = roll(),
      tier: Tier = luck < 0.05 ? "golden" : luck < 0.19 ? "rare" : "normal",
      pool: readonly Food[] = tier === "rare" ? rares : normals,
      r = 0.5;
    p.items.push({
      kind: pool[Math.min(pool.length - 1, Math.floor(roll() * pool.length))],
      tier,
      x,
      y: top + y,
      r,
      done: false,
    });
  }
  const coin = (x: number, y: number) =>
    p.items.push({ kind: "coin", tier: "coin", x, y, r: 0.42, done: false });
  if (gap > 1.5 && roll() < 0.75) {
    // A prize over the gap sits on the arc of one well-timed jump.
    const middle = (before!.to + from) / 2,
      base = Math.max(before!.top, top);
    if (roll() < 0.5)
      for (const k of [-1, 0, 1])
        coin(middle + k * 0.95, base + 2.35 - Math.abs(k) * 0.25);
    else item(middle, base - top + 2.2);
  }
  if (short) {
    if (!moving) item((from + to) / 2 + 0.4, 0.5);
    return p;
  }
  const kinds: HazardKind[] = ["block", "spikes"];
  if (index > 4) kinds.push("barrier");
  if (index > 6) kinds.push("laser");
  if (index > 8) kinds.push("rotor");
  if (index > 11) kinds.push("gate", "barrier", "rotor");
  let open = index ? from + 0.5 * speed : 3;
  const spacing = (1.5 - 0.5 * hard) * speed;
  let x = from + (index ? 1.05 : 9) * speed + roll() * speed * 0.4;
  // Fill one stretch of clear deck with something worth slicing.
  function fill(a: number, b: number) {
    if (b - a < 1) return;
    const count = Math.min(5, 1 + Math.floor((b - a) / 1.5));
    if (b - a > speed * 0.62 && roll() < 0.4) {
      const middle = (a + b) / 2;
      item(middle, 2.35);
      if (roll() < 0.5) coin(middle + 1.1, top + 2.1);
      return;
    }
    const step = (b - a) / count;
    for (let i = 0; i < count; i++) item(a + step * (i + 0.5), 0.5);
  }
  while (x < to - 0.55 * speed) {
    const kind =
      kinds[Math.min(kinds.length - 1, Math.floor(roll() * kinds.length))];
    const w = {
        block: 0.9 + roll() * 0.5,
        spikes: 1.2 + roll() * (0.5 + 1.2 * hard),
        barrier: 0.7,
        rotor: 2,
        laser: 0.24,
        gate: 0.8,
      }[kind],
      h = {
        block: 0.9 + roll() * (0.2 + 0.4 * hard),
        spikes: 0.62,
        barrier: 1.9,
        rotor: 2.1,
        laser: 0,
        gate: 0.8,
      }[kind];
    p.hazards.push({ kind, x, w, h, phase: roll() * TAU });
    const low = kind !== "laser";
    fill(open, x - w / 2 - (low ? 0.34 : 0.05) * speed);
    if (low && kind !== "gate" && roll() < 0.45) item(x, h + 1.35);
    open = x + w / 2 + (low ? 0.42 : 0.1) * speed;
    x += w + spacing * (1 + roll() * 0.35);
  }
  if (!index) {
    // Give the first flip a consistent arc of targets, then a ground streak.
    for (const [n, kind] of (
      [
        "watermelon",
        "orange",
        "apple",
        "strawberry",
        "cake",
        "banana",
        "jelly",
        "pineapple",
        "cheese",
        "chocolate",
        "soap",
        "cloud",
        "crystal",
      ] as const
    ).entries()) {
      p.items.push({
        kind,
        tier:
          kind === "cake" ||
          kind === "pineapple" ||
          kind === "cloud" ||
          kind === "crystal"
            ? "rare"
            : "normal",
        x: 2.1 + n * 1.88,
        y: n === 0 ? 2.25 : n === 1 ? 1.7 : 0.5,
        r: 0.5,
        done: false,
      });
    }
  } else fill(open, to - 0.3 * speed);
  return p;
}
// Solid parts of a hazard right now, relative to nothing: world boxes and arms.
export const LASER = 2.35,
  GATE = 4.5,
  ARM = 0.95;
export const lift = (h: Hazard, tick: number) =>
  0.55 + 0.55 * Math.sin((tick / RATE) * 2.4 + h.phase);
export const swing = (h: Hazard, tick: number) => (tick / RATE) * 2.6 + h.phase;
export function touches(
  h: Hazard,
  top: number,
  x: number,
  y: number,
  tick: number,
) {
  const dx = x - h.x,
    dy = y - top,
    side = h.w / 2;
  switch (h.kind) {
    case "block":
      return Math.abs(dx) < side && dy < h.h;
    case "spikes":
      // Teeth taper, so the box is a little narrower than the drawing.
      return Math.abs(dx) < side - 0.08 && dy < h.h - 0.08;
    case "barrier": {
      const bottom = lift(h, tick);
      return Math.abs(dx) < side && dy > bottom - 0.05 && dy < bottom + 0.8;
    }
    case "rotor": {
      const a = swing(h, tick),
        py = dy - 1.1,
        along = dx * Math.cos(a) + py * Math.sin(a),
        off = -dx * Math.sin(a) + py * Math.cos(a);
      return (
        (Math.abs(along) < ARM && Math.abs(off) < 0.15) ||
        (Math.abs(dx) < 0.13 && dy < 1.1)
      );
    }
    case "laser":
      return Math.abs(dx) < side && dy > LASER && dy < LASER + 0.24;
    case "gate":
      return (
        (Math.abs(dx) < side && dy < h.h) ||
        (Math.abs(dx) < 0.12 && dy > GATE && dy < GATE + 0.24)
      );
  }
}
export type Body = {
  tick: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  grounded: boolean;
  blocked: boolean;
};
// Moves the knife one tick. Shared by play, verification and the test planner.
export function fly(b: Body, sections: Section[], tap: boolean) {
  b.tick++;
  const dt = 1 / RATE,
    before = b.y,
    home = sections.find((p) => b.x < p.to) ?? sections[sections.length - 1];
  let event = "" as "" | "jump" | "land" | "bounce";
  if (!b.blocked) b.vx += Math.max(-dt, Math.min(dt, home.speed - b.vx));
  if (tap && !b.blocked) {
    b.vy = JUMP;
    b.spin = -10.7;
    b.grounded = false;
    event = "jump";
  }
  b.x += b.vx * dt;
  const deck = sections.find((p) => b.x >= p.from && b.x < p.to);
  if (b.grounded) {
    if (deck) {
      b.y = topAt(deck, b.tick) + STAND;
      b.angle += wrap(REST - b.angle) * 0.16;
      return event;
    }
    b.grounded = false;
    b.vy = 0;
    b.spin = -1.4;
  }
  b.vy -= GRAVITY * dt;
  b.y += b.vy * dt;
  if (b.y > CEILING) {
    b.y = CEILING;
    b.vy = Math.min(0, b.vy);
  }
  if (event !== "jump" && b.spin < -7.2) b.spin += (-7.2 - b.spin) * 5 * dt;
  b.angle += b.spin * dt;
  if (!deck || b.blocked) return event;
  const floor = topAt(deck, b.tick) + STAND,
    previous = topAt(deck, b.tick - 1) + STAND;
  // Clipping the leading edge within 0.35 m still counts as a landing.
  const arriving = b.x - b.vx * dt < deck.from;
  if (arriving && b.y < floor - 0.35) {
    b.blocked = true;
    b.vx = 0;
    b.x = deck.from - 0.05;
    return event;
  }
  if (b.y <= floor && b.vy <= 0) {
    if (before >= previous - 0.001 || (arriving && b.y > floor - 0.35)) {
      b.y = floor;
      if (Math.abs(wrap(b.angle - REST)) > 1.95) {
        // Landed on the handle: hop and keep turning until the blade is down.
        b.vy = 5;
        return "bounce";
      }
      b.vy = 0;
      b.spin = 0;
      b.grounded = true;
      return "land";
    }
    b.blocked = true;
    b.vx = 0;
    b.x = deck.from - 0.05;
  }
  return event;
}
export function strikes(b: Body, sections: Section[]) {
  const cos = Math.cos(b.angle),
    sin = Math.sin(b.angle);
  for (const p of sections) {
    if (p.from > b.x + 4) break;
    if (p.to < b.x - 2) continue;
    const top = topAt(p, b.tick);
    for (const h of p.hazards) {
      if (Math.abs(h.x - b.x) > h.w / 2 + 1.2) continue;
      for (let k = BUTT + 0.05; k <= TIP; k += 0.16)
        if (touches(h, top, b.x + cos * k, b.y + sin * k, b.tick)) return h;
    }
  }
}
// Distance from an item's center to part of the knife, measured along its length.
function reach(b: Body, i: Item, from: number, to: number, edge = 0) {
  const cos = Math.cos(b.angle),
    sin = Math.sin(b.angle),
    dx = i.x - b.x + sin * edge,
    dy = i.y - b.y - cos * edge,
    k = Math.max(from, Math.min(to, dx * cos + dy * sin));
  return Math.hypot(dx - cos * k, dy - sin * k);
}
export function createRun(seed: number) {
  const s = {
    seed,
    initialSeed: seed,
    tick: 0,
    x: 0,
    y: STAND,
    vx: 6.4,
    vy: 0,
    angle: REST,
    spin: 0,
    grounded: true,
    blocked: false,
    score: 0,
    combo: 0,
    best: 0,
    sliced: 0,
    coins: 0,
    energy: 0,
    rush: 0, // tick at which Cloud Rush ends
    dead: "" as "" | "hit" | "fall",
    sections: [] as Section[],
    cue: (_c: Cue, _i?: Item, _points?: number) => {},
  };
  extend(s);
  return s;
}
export type Run = ReturnType<typeof createRun>;
export const rushing = (s: Run) => s.tick < s.rush;
function extend(s: Run) {
  let last = s.sections[s.sections.length - 1];
  while (!last || last.to < s.x + 48) {
    last = generate(s, last ? level(last.to, s.score) : 0, last);
    s.sections.push(last);
  }
  while (s.sections[0].to < s.x - 14) s.sections.shift();
}
// Bonus clouds appear along the next five seconds of the course.
function shower(s: Run) {
  for (let k = 0; k < 11; k++) {
    const x = s.x + 6 + k * s.vx * 0.42,
      p = s.sections.find((q) => x < q.to);
    if (!p || p.hazards.some((h) => Math.abs(h.x - x) < h.w / 2 + 1.1))
      continue;
    p.items.push({
      kind: "cloud",
      tier: "bonus",
      x,
      y: p.top + 1.5 + 0.9 * Math.sin(k * 1.1),
      r: 0.5,
      done: false,
    });
  }
}
export function step(s: Run, tap: boolean) {
  if (s.dead) return;
  const event = fly(s, s.sections, tap);
  if (event) s.cue(event);
  if (strikes(s, s.sections)) {
    s.dead = "hit";
    s.cue("hit");
    return;
  }
  if (s.y < -5) {
    s.dead = "fall";
    s.cue("fall");
    return;
  }
  if (s.rush && s.tick === s.rush) {
    s.rush = 0;
    s.cue("rushEnd");
  }
  for (const p of s.sections) {
    if (p.from > s.x + 8) break;
    for (const i of p.items) {
      if (i.done || i.x > s.x + 2) continue;
      if (i.x < s.x - 1.7) {
        i.done = true;
        if (i.tier !== "coin" && i.tier !== "bonus") {
          if (s.combo) s.cue("miss", i);
          s.combo = 0;
        }
        continue;
      }
      if (i.tier === "coin") {
        if (reach(s, i, BUTT, TIP) < i.r) {
          i.done = true;
          s.coins++;
          s.cue("coin", i);
        }
        continue;
      }
      // Only the blade cuts. The handle passes by without scoring.
      // Match the straight bevel and the upswept tip in blade-local space.
      const radius = i.r * 0.9;
      if (
        reach(s, i, 0.05, 0.52, -0.105) >= radius &&
        reach(s, i, 0.52, 0.73, -0.063) >= radius &&
        reach(s, i, 0.73, TIP) >= radius
      )
        continue;
      i.done = true;
      s.sliced++;
      s.combo++;
      s.best = Math.max(s.best, s.combo);
      const points = worth[i.tier] * multiplier(s.combo) * (rushing(s) ? 2 : 1);
      s.score += points;
      if (i.tier === "golden") s.coins += 3;
      if (s.sliced % 5 === 0) s.coins++;
      s.cue("slice", i, points);
      if ([5, 10, 20].includes(s.combo) || (s.combo > 20 && s.combo % 10 === 0))
        s.cue("combo");
      if (!rushing(s)) {
        s.energy = Math.min(100, s.energy + (i.tier === "normal" ? 7 : 12));
        if (s.energy === 100) {
          s.energy = 0;
          s.rush = s.tick + RUSH_TICKS;
          shower(s);
          s.cue("rush");
        }
      }
    }
  }
  extend(s);
}
// Looks ahead for a survivable series of taps. Returns null when none exists.
export function plan(s: Run, seconds = 1.5, every = 10) {
  const depth = Math.ceil((seconds * RATE) / every),
    failed = new Set<string>();
  function search(b: Body, n: number): boolean[] | null {
    if (n === depth) return b.y > 0 || b.grounded ? [] : null;
    const key = `${n}:${Math.round(b.y * 12)}:${Math.round(b.vy * 3)}:${Math.round(wrap(b.angle) * 5)}`;
    if (failed.has(key)) return null;
    for (const tap of [false, true]) {
      const c = { ...b };
      let ok = true;
      for (let k = 0; k < every && ok; k++) {
        fly(c, s.sections, tap && k === 0);
        ok = !strikes(c, s.sections) && !c.blocked && c.y > -1.5;
      }
      const rest = ok ? search(c, n + 1) : null;
      if (rest) return [tap, ...rest];
    }
    failed.add(key);
    return null;
  }
  const { tick, x, y, vx, vy, angle, spin, grounded, blocked } = s;
  return search({ tick, x, y, vx, vy, angle, spin, grounded, blocked }, 0);
}
