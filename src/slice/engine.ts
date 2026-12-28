// CloudSlice rules. World units are metres: x runs forward, y is up. The same
// fixed-step code runs in the browser and in the server's score verification.
export const RATE = 120,
  GRAVITY = 27,
  JUMP = 10.5,
  REST = -0.5, // blade forward, tip on the deck
  STAND = 0.45, // height of the knife's pivot while at rest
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
  anchor: number;
  second: number;
  tower?: { x: number; zone: number };
  narrow: boolean;
  hazards: Hazard[];
  items: Item[];
};
export type Cue =
  | "tower"
  | "jump"
  | "land"
  | "slice"
  | "coin"
  | "miss"
  | "combo"
  | "rush"
  | "rushEnd"
  | "hit"
  | "fall";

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
export const zoneLabels = ["+10", "+25", "+50", "×2", "×3", "×5"];
export const zoneColors = [
  0x087acb, 0x00b8dc, 0x14c583, 0xff9b15, 0xef489b, 0x8245e6,
];
export const BAND = 1.06,
  TOWER_HEIGHT = CEILING + TIP;
const drag = Math.exp(-0.21 / RATE);
const launchSpeed = 6.55;
// Use exactly the same discrete ballistic arc for placing landing pads and play.
// A long crossing has a solution with a second press near the apex.
function distance(dy: number, second: number) {
  let y = 0,
    x = 0,
    vx = 0,
    vy = 0;
  for (let n = 0; n < 260; n++) {
    if (n === 0 || n === second) {
      vy = JUMP;
      vx = launchSpeed;
    }
    x += vx / RATE;
    vx *= drag;
    vy -= GRAVITY / RATE;
    y += vy / RATE;
    if (n >= second && vy <= 0 && y <= dy + 1e-8) return x;
  }
  throw Error("Unreachable height");
}
export function generate(
  source: { seed: number },
  hard: number,
  before?: Section,
): Section {
  const roll = () => dice(source);
  const index = before ? before.index + 1 : 0,
    slot = index % 7;
  const last = before?.top ?? 0;
  const top =
    !index || slot === 0
      ? 0
      : index < 7
        ? [0, 0, 0.96, 0.96, 0.22, 0.22, 0][index]
        : slot === 6
          ? 0
          : Math.max(-0.55, Math.min(1.25, last + (roll() - 0.47) * 2.25));
  const long =
    slot === 3 ||
    slot === 5 ||
    (index > 7 && slot === 2 && roll() < hard * 0.6);
  const second = long ? 40 + Math.round((roll() - 0.5) * hard * 26) : 0;
  const start = before?.anchor ?? 0;
  const anchor = before ? start + distance(top - last, second) : 0;
  const half = !index
    ? 1.72
    : slot === 0
      ? 1.95
      : long
        ? 1.51 - hard * 0.42
        : 1.58 - hard * 0.54 - roll() * 0.27;
  const p: Section = {
    index,
    anchor,
    second,
    from: anchor - half,
    to: anchor + half,
    top,
    narrow: half < 1.24,
    items: [],
    hazards: [],
  };
  if (!index) return p;
  if (slot === 0) {
    p.tower = { x: anchor + 0.56, zone: -1 };
    return p;
  }
  function item(
    kind: Item["kind"],
    x: number,
    y: number,
    tier: Tier = kind === "coin"
      ? "coin"
      : (rares as readonly string[]).includes(kind)
        ? "rare"
        : roll() < 0.055
          ? "golden"
          : "normal",
  ) {
    p.items.push({
      kind,
      tier,
      x,
      y,
      r: kind === "coin" ? 0.38 : 0.5,
      done: false,
    });
  }
  if (long) {
    const middle = start + (anchor - start) * 0.56;
    if (slot === 3 || slot === 2) {
      const kind: HazardKind =
        index === 3
          ? "spikes"
          : (["spikes", "barrier", "block", "rotor"] as const)[
              Math.floor(roll() * 4)
            ];
      p.hazards.push({
        kind,
        x: middle,
        w: kind === "rotor" ? 2 : kind === "spikes" ? 1.9 : 1.02,
        h: kind === "block" ? 2.05 : kind === "spikes" ? 0.62 : 1.9,
        phase: roll() * TAU,
      });
    }
    item("coin", start + 2.65, last + 2.44);
    item("crystal", middle + 0.68, last + 3.77);
  } else if (slot !== 6) {
    item(
      index === 1 ? "orange" : normals[Math.floor(roll() * normals.length)],
      start + 2.35,
      last + 2.27,
    );
  }
  const stack: Food =
    slot === 1
      ? "jelly"
      : slot === 2
        ? "watermelon"
        : slot === 3
          ? "chocolate"
          : slot === 4
            ? "apple"
            : slot === 5
              ? "cake"
              : "pineapple";
  const count = slot === 1 || slot === 3 ? 3 : slot === 4 ? 2 : 1;
  for (let j = 0; j < count; j++)
    item(
      slot === 4 && j === 1 ? "orange" : stack,
      anchor - 0.2,
      top + 0.49 + j * 0.94,
    );
  if (slot === 4) item("apple", anchor + 0.85, top + 0.5);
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
  if (b.grounded && !tap) return "";
  const before = b.y;
  let event: "" | "jump" | "land" = "";
  if (tap && !b.blocked) {
    b.vx = launchSpeed;
    b.vy = JUMP;
    b.spin = -TAU / ((2 * JUMP) / GRAVITY);
    b.grounded = false;
    event = "jump";
  }
  b.x += b.vx / RATE;
  b.vx *= drag;
  b.vy -= GRAVITY / RATE;
  b.y += b.vy / RATE;
  b.angle += b.spin / RATE;
  if (b.y > CEILING) {
    b.y = CEILING;
    b.vy = 0;
  }
  if (b.blocked) return event;
  const deck = sections.find((p) => b.x >= p.from && b.x < p.to);
  if (!deck) return event;
  const floor = deck.top + STAND;
  if (b.y < floor - 1e-8 && before < floor - 1e-8) {
    // The leading wall stops horizontal travel. Never lift a missed jump onto a pad.
    b.blocked = true;
    b.vx = 0;
    b.x = deck.from - 0.001;
  } else if (b.vy <= 0) {
    const remaining = b.y - floor;
    if (remaining < 0.85) {
      // Ease the last part of the rotation into the resting pose.
      const time = remaining / Math.max(1, -b.vy);
      b.angle +=
        wrap(REST - b.angle - b.spin * time) *
        Math.min(1, (1 / (1 + time * RATE)) * 2);
    }
    if (remaining <= 1e-8) {
      b.y = floor;
      b.vx = b.vy = b.spin = 0;
      b.angle = REST;
      b.grounded = true;
      return "land";
    }
  }
  return event;
}
export function strikes(b: Body, sections: Section[]) {
  const cos = Math.cos(b.angle),
    sin = Math.sin(b.angle);
  for (const p of sections) {
    if (p.from > b.x + 12) break;
    if (p.to < b.x - 2) continue;
    const top = p.top;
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
    vx: 0,
    courses: 0,
    lastZone: -1,
    sectionStart: 0,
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
    const x = s.x + 3 + k * launchSpeed * 0.42,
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
// Local profile matches the straight heel, curved belly and tip of the mesh.
const bevel = [
  [TIP, 0.04],
  [0.73, -0.063],
  [0.52, -0.105],
  [0.05, -0.105],
];
function intersectsBlade(s: Run, i: Item) {
  const cos = Math.cos(s.angle),
    sin = Math.sin(s.angle);
  const dx = i.x - s.x,
    dy = i.y - s.y;
  const x = dx * cos + dy * sin,
    y = dy * cos - dx * sin;
  const r = i.r * 0.9;
  for (let j = 1; j < bevel.length; j++) {
    const [a, b] = bevel[j - 1],
      u = bevel[j][0] - a,
      v = bevel[j][1] - b;
    const t = Math.max(
      0,
      Math.min(1, ((x - a) * u + (y - b) * v) / (u * u + v * v)),
    );
    if ((x - a - t * u) ** 2 + (y - b - t * v) ** 2 <= r * r) return true;
  }
  return false;
}
// Clip the cutting edge against the front plane of each coloured band.
// Check the segments from tip to heel so boundary hits pay only once.
function towerHit(s: Run, p: Section) {
  const tower = p.tower!;
  if (tower.zone !== -1 || Math.abs(s.x - tower.x) > 1.4) return;
  const cos = Math.cos(s.angle),
    sin = Math.sin(s.angle);
  let px = 0,
    py = 0;
  for (let n = 0; n < bevel.length; n++) {
    const [k, h] = bevel[n];
    const x = s.x + cos * k - sin * h - tower.x,
      y = s.y + sin * k + cos * h - p.top;
    if (n && Math.max(px, x) >= 0 && Math.min(px, x) <= 0.52) {
      const t =
        px < 0 ? -px / (x - px) : px > 0.52 ? (0.52 - px) / (x - px) : 0;
      const height = py + (y - py) * t;
      const zone = Math.min(5, Math.floor(height / BAND));
      if (zone >= 0 && height <= TOWER_HEIGHT) {
        tower.zone = zone;
        s.lastZone = zone;
        const gain =
          zone < 3
            ? [10, 25, 50][zone]
            : [1, 2, 4][zone - 3] * (s.score - s.sectionStart);
        s.score += gain;
        s.sectionStart = s.score;
        s.courses++;
        s.cue(
          "tower",
          {
            kind: "crystal",
            tier: "bonus",
            x: tower.x,
            y: p.top + (zone + 0.5) * BAND,
            r: 0.5,
            done: true,
          },
          gain,
        );
        return;
      }
    }
    px = x;
    py = y;
  }
}
export function step(s: Run, tap: boolean) {
  if (s.dead) return;
  const resting = s.grounded && !tap;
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
  if (resting || s.blocked) return;
  for (const p of s.sections) {
    if (p.from > s.x + 12) break;
    if (p.tower) towerHit(s, p);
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
      if (!intersectsBlade(s, i)) continue;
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
