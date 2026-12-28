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
  "wood",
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
  onPad?: boolean;
};
export type HazardKind =
  "block" | "spikes" | "barrier" | "rotor" | "laser" | "gate";
export type Hazard = {
  kind: HazardKind;
  x: number;
  w: number;
  h: number; // highest point it ever reaches above the deck
  phase: number;
  moving?: boolean;
};
export type Section = {
  index: number;
  from: number;
  to: number;
  top: number;
  anchor: number;
  second: number;
  third: number;
  offset: number;
  amplitude: number;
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
function dice(s: { seed: number }) {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const drag = Math.exp(-0.21 / RATE);
const launchSpeed = 6.55;
export const MAX_FLIPS = 3;
export function difficulty(x: number) {
  return x < 100 ? 1 : x < 250 ? 2 : x < 500 ? 3 : x < 1000 ? 4 : 5;
}
export const zoneLabels = [
  "+10",
  "+25",
  "+50",
  "+100",
  "×2",
  "×3",
  "×5",
  "BONUS",
];
export const zoneColors = [
  0xba3974, 0xf14b7e, 0x238bcc, 0x16c5dc, 0x17bc85, 0x7559df, 0xe75aae,
  0xffae10,
];
export const BAND = 0.77,
  TOWER_HEIGHT = CEILING + TIP;
export function reward(earned: number, zone: number) {
  return [10, 25, 50, 100, earned, earned * 2, earned * 4, 250][zone];
}

// Generation and play share the same integrator, including air drag and the
// ceiling. The generator never changes the player's input or landing position.
function travel(b: Body, tap: boolean) {
  if (tap) {
    b.flips++;
    b.vx = launchSpeed;
    b.vy = JUMP;
    b.spin = -TAU / ((2 * JUMP) / GRAVITY);
    b.grounded = false;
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
}
function body(): Body {
  return {
    tick: 0,
    x: 0,
    y: STAND,
    vx: 0,
    vy: 0,
    angle: REST,
    spin: 0,
    flips: 0,
    grounded: true,
    blocked: false,
  };
}
// Trace a witness flight from the previous pad's centre to the next.
// The trace is temporary. Each new chunk stores only the timing and geometry.
function trace(before: Section, p: Section) {
  const b = body();
  b.x = before.anchor;
  b.y += before.top;
  const arc: { x: number; y: number }[] = [];
  for (let t = 0; t < 300; t++) {
    travel(b, t === 0 || t === p.second || t === p.third);
    arc.push({ x: b.x, y: b.y });
    if (
      t >= Math.max(p.second, p.third) &&
      b.vy <= 0 &&
      b.y <= p.top + STAND + 1e-8
    )
      return arc;
  }
  throw Error("Invalid jump arc");
}

function generate(source: { seed: number }, before?: Section, reuse?: Section) {
  const roll = () => dice(source);
  const index = before ? before.index + 1 : 0,
    slot = index % 7,
    start = before?.anchor ?? 0,
    last = before?.top ?? 0;
  const tier = difficulty(start);
  // Step up at each distance boundary, then tighten gradually between towers.
  const hard = Math.min(
    1,
    [0, 0.1, 0.3, 0.43, 0.57, 0.68][tier] +
      start / 5200 +
      Math.floor(index / 7) * 0.003,
  );
  const intro = index < 7;
  const top =
    !index || slot === 0 || slot === 6
      ? 0
      : intro
        ? [0, 0, 0.96, 0.96, 0.22, 0.22, 0][index]
        : Math.max(
            -0.65,
            Math.min(
              1.32,
              last +
                (last > 0.35 ? -1 : 1) * (0.32 + roll() * (0.68 + hard * 0.7)),
            ),
          );
  const long =
    slot !== 0 &&
    (intro
      ? slot === 3 || slot === 5
      : slot === 3 || roll() < 0.28 + 0.51 * hard + (tier === 2 ? 0.1 : 0));
  const triple =
    long &&
    tier >= 3 &&
    ((slot === 3 && tier >= 4) || roll() < 0.17 + 0.42 * hard);
  const second = long
    ? intro
      ? 40
      : Math.round(40 + (roll() - 0.5) * (16 + hard * 28))
    : 0;
  const third = triple ? second + Math.round(29 + roll() * 24) : 0;
  const half = !index
    ? 1.62
    : slot === 0
      ? 1.72
      : (long ? 1.43 : 1.29) - hard * 0.54 - roll() * 0.16;
  const p: Section = reuse ?? {
    index: 0,
    from: 0,
    to: 0,
    top: 0,
    anchor: 0,
    second: 0,
    third: 0,
    amplitude: 0,
    offset: 0,
    narrow: false,
    hazards: [],
    items: [],
  };
  p.items.length = 0;
  p.hazards.length = 0;
  Object.assign(p, {
    index,
    second,
    third,
    top,
    offset: 0,
    amplitude: 0,
    tower: undefined,
    narrow: half < 1.1,
  });
  const arc = before ? trace(before, p) : [];
  const anchor = arc.at(-1)?.x ?? 0;
  p.anchor = anchor;
  p.from = anchor - half;
  p.to = anchor + half;
  if (!before) return p;
  // Horizontal travel leaves a guaranteed stationary centre strip at every phase.
  if (tier >= 3 && slot !== 0 && roll() < 0.24 + hard * 0.45)
    p.amplitude = Math.min(0.55, half - 0.38);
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
    onPad = false,
  ) {
    p.items.push({
      kind,
      tier,
      x,
      y,
      r: kind === "coin" ? 0.38 : 0.5,
      done: false,
      onPad,
    });
  }
  function obstacle(fraction: number, kind: HazardKind) {
    const x = start + (anchor - start) * fraction;
    const w =
      kind === "gate"
        ? 0.55
        : kind === "rotor"
          ? 2
          : kind === "spikes"
            ? 1.45 + roll() * 0.67
            : 1.06;
    // Worst-case envelope, including the entire rotating blade and the
    // highest point of moving spikes. Reject anything intruding on the arc.
    let limit = Infinity;
    for (const point of arc)
      if (Math.abs(point.x - x) < w / 2 + TIP + 0.11)
        limit = Math.min(limit, point.y - TIP - top - 0.12);
    if (
      (kind === "rotor" && limit < 2.1) ||
      (kind === "barrier" && limit < 1.9)
    )
      kind = "spikes";
    const h = Math.min(
      limit,
      kind === "spikes"
        ? 0.75 + hard * 1.4
        : kind === "block"
          ? 2 + hard * 1.5
          : kind === "rotor"
            ? 2.1
            : 1.9,
    );
    if (h < 0.42) return;
    p.hazards.push({
      x,
      w,
      kind,
      h,
      phase: roll() * TAU,
      moving: kind === "spikes" && tier >= 2 && roll() < 0.45 + hard * 0.45,
    });
    if (tier >= 2) item("strawberry", x, top + h + 0.56);
  }
  if (long) {
    if (
      intro
        ? slot === 3
        : slot === 3 || tier === 2 || roll() < 0.64 + hard * 0.36
    ) {
      const kind: HazardKind =
        intro || roll() < (tier === 2 ? 0.82 : 0.55)
          ? "spikes"
          : (["block", "rotor", "barrier"] as const)[Math.floor(roll() * 3)];
      if (triple && tier >= 4 && roll() < 0.5 + hard * 0.43) {
        obstacle(0.36, kind);
        obstacle(0.68, "spikes");
      } else obstacle(0.54, kind);
    }
    // Coins mark good locations for midair presses.
    for (const t of [second, third])
      if (t) item("coin", arc[t - 1].x, arc[t - 1].y);
    const high = arc[Math.floor(arc.length * 0.6)];
    item("crystal", high.x, high.y - 0.12);
  } else {
    // On short hops a low gate punishes an unnecessary extra flip. Leave
    // clearance for the whole rotating knife even on a descending route.
    if (tier >= 3 && roll() < 0.2 + hard * 0.6) {
      const x = (start + anchor) / 2;
      const clear = arc.every(
        (point) =>
          Math.abs(point.x - x) > TIP + 0.12 ||
          point.y + TIP + 0.15 < top + GATE,
      );
      if (clear) obstacle(0.5, "gate");
    }
    if (slot !== 6)
      item(
        index === 1 ? "orange" : normals[Math.floor(roll() * normals.length)],
        start + 2.35,
        last + 2.27,
      );
  }
  const stack: Food = intro
    ? (
        [
          "apple",
          "jelly",
          "watermelon",
          "chocolate",
          "apple",
          "cake",
          "pineapple",
        ] as const
      )[slot]
    : roll() < 0.18
      ? rares[Math.floor(roll() * rares.length)]
      : normals[Math.floor(roll() * normals.length)];
  const count = intro
    ? slot === 1 || slot === 3
      ? 3
      : slot === 4
        ? 2
        : 1
    : 1 + Math.floor(roll() * (3 + hard * 1.8));
  for (let j = 0; j < count; j++)
    item(
      slot === 4 && j === 1 ? "orange" : stack,
      anchor - 0.2,
      top + 0.49 + j * 0.94,
      undefined,
      true,
    );
  return p;
}

function extend(s: Run) {
  // Build complete seven-pad stretches ahead and recycle discarded sections.
  while (!s.sections.length || s.sections.at(-1)!.to < s.x + 44) {
    for (let k = 0; k < 7; k++) {
      const first = s.sections[0];
      const reuse =
        first && first.to < s.x - 13 ? s.sections.shift() : undefined;
      s.sections.push(generate(s, s.sections.at(-1), reuse));
    }
  }
}
function movePads(s: Run) {
  for (const p of s.sections) {
    if (!p.amplitude) continue;
    const offset = p.amplitude * Math.sin((s.tick / RATE) * 2.45 + p.index);
    const dx = offset - p.offset;
    p.from += dx;
    p.to += dx;
    p.offset = offset;
    for (const item of p.items) if (item.onPad) item.x += dx;
  }
}
export function spikeHeight(h: Hazard, tick: number) {
  return h.moving
    ? h.h * (0.72 + 0.28 * Math.sin((tick / RATE) * 3.4 + h.phase))
    : h.h;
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
      return Math.abs(dx) < side - 0.08 && dy < spikeHeight(h, tick) - 0.04;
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
  flips: number;
};
// Moves the knife one tick. Shared by play, verification and the test planner.
export function fly(b: Body, sections: Section[], tap: boolean) {
  b.tick++;
  if (b.grounded && !tap) return "";
  const before = b.y;
  const launch = tap && !b.blocked && b.flips < MAX_FLIPS;
  const event = launch ? "jump" : "";
  travel(b, launch);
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
      b.flips = 0;
      deck.amplitude = 0;
      return "land";
    }
  }
  return event;
}
export function strikes(b: Body, sections: Section[]) {
  const cos = Math.cos(b.angle),
    sin = Math.sin(b.angle);
  for (const p of sections) {
    if (p.from > b.x + 15) break;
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
    ...body(),
    seed,
    initialSeed: seed,
    bonus: false,
    checkpoint: 0,
    checkpointScore: 0,
    lastZone: -1,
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
      const zone = Math.min(zoneLabels.length - 1, Math.floor(height / BAND));
      if (zone >= 0 && height <= TOWER_HEIGHT) {
        tower.zone = zone;
        const gain = reward(s.score - s.checkpointScore, zone);
        s.score += gain;
        s.checkpointScore = s.score;
        s.checkpoint++;
        s.lastZone = zone;
        s.bonus = zone === 7;
        if (s.bonus) {
          for (const next of s.sections)
            if (next.index > p.index && next.index < p.index + 7)
              for (const item of next.items)
                if (item.kind !== "coin") item.tier = "golden";
        }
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
  movePads(s);
  const event = fly(s, s.sections, tap);
  if (event) s.cue(event);
  if (strikes(s, s.sections)) {
    s.vx = s.vy = s.spin = 0;
    s.dead = "hit";
    s.cue("hit");
    return;
  }
  if (s.blocked || s.y < -1.25) {
    s.vx = s.vy = s.spin = 0;
    s.dead = "fall";
    s.cue("fall");
    return;
  }
  if (s.rush && s.tick === s.rush) {
    s.rush = 0;
    s.cue("rushEnd");
  }
  if (resting) return;
  extend(s);
  for (const p of s.sections) {
    if (p.from > s.x + 12) break;
    if (p.tower) {
      towerHit(s, p);
    }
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
      const points =
        worth[i.tier] *
        (s.bonus ? 2 : 1) *
        multiplier(s.combo) *
        (rushing(s) ? 2 : 1);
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
}
