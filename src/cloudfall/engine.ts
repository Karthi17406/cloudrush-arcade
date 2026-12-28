// Angles increase from the camera-facing radius toward the right of the screen.
export const HZ = 120,
  STEP = 3.5,
  TAU = 2 * Math.PI,
  UNIT = TAU / 72,
  SEED = 9017;
export type Mode = "daily" | "endless" | "practice";
export type Cue =
  | "bounce"
  | "ring"
  | "combo"
  | "pass"
  | "fatal"
  | "coin"
  | "button"
  | "restart"
  | "record";
// Rendering and collision both read these arcs. Angles are local to the deck.
export type Segment = {
  start: number;
  end: number;
  kind: "safe" | "danger" | "gold" | "gap";
  y: number;
  inner: number;
  outer: number;
  color: number;
};
export type Deck = {
  index: number;
  pattern: string;
  gap: number; // heading of the main opening, centered on local angle zero
  width: number;
  speed: number;
  segments: Segment[];
  item: "ring" | null;
  paid: boolean;
};
export const dailySeed = () => Math.floor(Date.now() / 86400000);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const BALL_RADIUS = 0.32,
  TRACK_RADIUS = 2.33,
  INNER_RADIUS = 0.88,
  OUTER_RADIUS = 3.15;
export const EDGE = Math.asin(BALL_RADIUS / TRACK_RADIUS);
export const tier = (i: number) =>
  i < 10 ? 0 : i < 25 ? 1 : i < 50 ? 2 : i < 75 ? 3 : 4;
export const terminalSpeed = (index: number) =>
  Math.min(14, 8.5 + index * 0.065);
function random(seed: number, i: number) {
  let x = Math.imul(seed + i * 31337, 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
// G = opening (the first is the main one), S = safe island, R = red zone.
// Neighbors always differ, so every letter is a separate piece of the ring.
const patterns = [
  ["GSRGRS", "GSRSGRS", "GSRGSRS"],
  ["GRSRGSR", "GSRSGRSR", "GSRGSRGSR", "GSRSRGSGR"],
  ["GRSRGSRGSRS", "GSRSGRSRGSR", "GRSRGRSGRS", "GRSGSRSRGRS", "GSRGRSRGRS"],
  ["GRSRGSRSGRSR", "GSRGRSRGSRGRS", "GRSRSGRSGSRGSR", "GRSGRSRGSRSGRS"],
  [
    "GRSRGRSRGRSGSR",
    "GRSRGSRGRSRGRS",
    "GSRGRSRGRSGRSR",
    "GRSRSGRGSRGRSR",
    "GRSGRSRSRGRGSR",
  ],
];
// Target arc in five-degree units: [deck, safe, danger, main opening].
// Red climbs steeply right after the first ten decks.
const balance = [
  [0, 44, 6, 15],
  [9, 41, 9, 12],
  [14, 34, 18, 9],
  [25, 31, 20, 8],
  [49, 25, 28, 7],
  [50, 22, 27, 8],
  [75, 18, 29, 7],
  [100, 17, 31, 7],
];
const smallest = { S: 4, R: 3, G: 5 },
  LARGEST_RED = 8;
function targets(index: number) {
  const at = balance.findIndex((row) => row[0] > index);
  if (at < 0) return balance[balance.length - 1].slice(1);
  const a = balance[at - 1],
    b = balance[at],
    t = (index - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map((k) => Math.round(a[k] + (b[k] - a[k]) * t));
}
// Aligned runs shrink from five decks to three, two, then none after deck 75.
const linked = (i: number) =>
  i < 10
    ? i % 5 > 0
    : i < 25
      ? (i - 10) % 3 > 0
      : i < 50
        ? (i - 25) % 2 > 0
        : i < 75 && (i - 50) % 3 === 1;
const sway = (p: Deck) => (p.speed ? (p.index < 50 ? 0.05 : 0.06) : 0);

// Can one tower angle drop the ball through both decks without steering?
export function aligned(p: Deck, q: Deck) {
  const slack = sway(p) + sway(q) - 2 * EDGE;
  return p.segments.some(
    (a) =>
      a.kind === "gap" &&
      q.segments.some(
        (b) =>
          b.kind === "gap" &&
          Math.abs(
            wrap(p.gap + (a.start + a.end) / 2 - q.gap - (b.start + b.end) / 2),
          ) <
            (a.end - a.start + b.end - b.start) / 2 + slack,
      ),
  );
}
// Returns the reason a deck is unfair, or an empty string when it may be played.
export function flaw(p: Deck, above?: Deck) {
  const parts = p.segments,
    n = parts.length;
  if (parts.filter((a) => a.kind === "danger").length < 2) return "hazards";
  if (parts.filter((a) => a.kind === "gap").length < 2) return "openings";
  for (let i = 0; i < n; i++) {
    const a = parts[i],
      units = Math.round((a.end - a.start) / UNIT),
      next = parts[(i + 1) % n];
    if (a.kind === next.kind) return "merged";
    if (Math.abs(a.end - next.start - (i === n - 1 ? TAU : 0)) > 1e-7)
      return "seam";
    if (a.kind === "gap" && units < smallest.G) return "narrow opening";
    if (a.kind === "danger" && (units < smallest.R || units > LARGEST_RED))
      return "red width";
    if ((a.kind === "safe" || a.kind === "gold") && units < smallest.S)
      return "small landing";
  }
  if (!above)
    return p.index || contact(p.gap, p)?.kind === "safe" ? "" : "start";
  if (p.pattern === above.pattern) return "repeat";
  if (linked(p.index)) return "";
  if (aligned(above, p)) return "straight fall";
  // The two opening rushes always finish on a harmless surface.
  if (p.index <= 10)
    for (let i = -4; i <= 4; i++) {
      const world = above.gap + (i / 4) * (above.width / 2 - EDGE);
      const hit = contact(p.gap - world, p);
      if (!hit || hit.kind === "danger") return "hard landing";
    }
  return "";
}
function generate(index: number, seed: number, above?: Deck): Deck {
  const d = tier(index),
    [safeTarget, danger, main] = targets(index);
  let n = 0;
  const rand = () => random(seed, index * 4096 + n++),
    pick = (k: number) => Math.min(k - 1, Math.floor(rand() * k));
  const speed =
    index >= 50 || (index >= 25 && index % 3 !== 0)
      ? (0.66 + rand() * 0.48) * (index % 2 ? 1 : -1)
      : 0;
  let best: Deck | undefined;
  for (let attempt = 0; attempt < 60; attempt++) {
    const pattern = patterns[d][pick(patterns[d].length)];
    if (pattern === above?.pattern) continue;
    const mirrored = pick(2) === 1,
      letters = [
        "G",
        ...(mirrored ? [...pattern.slice(1)].reverse() : pattern.slice(1)),
      ] as ("S" | "R" | "G")[];
    const count = (k: string) => letters.filter((x) => x === k).length;
    const safe = Math.max(safeTarget, count("S") * smallest.S);
    const budget = { S: safe, R: danger, G: 72 - safe - danger };
    const spans = letters.map((k) => smallest[k]);
    spans[0] = main;
    for (const kind of ["S", "R", "G"] as const) {
      const slots = letters.flatMap((k, i) => (k === kind && i ? [i] : []));
      let left =
        budget[kind] -
        letters.reduce((t, k, i) => t + (k === kind ? spans[i] : 0), 0);
      // Uneven weights give each island and opening its own size.
      const weights = slots.map(() => 0.25 + rand());
      while (left-- > 0) {
        let roll = rand() * weights.reduce((a, b) => a + b, 0),
          k = 0;
        while (k < slots.length - 1 && (roll -= weights[k]) > 0) k++;
        if (kind === "R" && spans[slots[k]] >= LARGEST_RED)
          k = slots.findIndex((i) => spans[i] < LARGEST_RED);
        spans[slots[k]]++;
      }
    }
    const golden =
      index % 3 === 1
        ? letters.reduce(
            (b, k, i) => (k === "S" && (b < 0 || spans[i] < spans[b]) ? i : b),
            -1,
          )
        : -1;
    let cursor = -main / 2;
    const segments = letters.map((k, i): Segment => {
      const start = cursor * UNIT;
      cursor += spans[i];
      return {
        start,
        end: cursor * UNIT,
        kind:
          k === "G"
            ? "gap"
            : k === "R"
              ? "danger"
              : i === golden
                ? "gold"
                : "safe",
        y: index * STEP,
        inner: INNER_RADIUS,
        outer: OUTER_RADIUS,
        color: i % 3,
      };
    });
    const p: Deck = {
      index,
      pattern,
      gap: 0,
      width: main * UNIT,
      segments,
      paid: false,
      speed,
      item: index % 3 === 0 ? "ring" : null,
    };
    best ??= p;
    if (!above) {
      p.gap = 16.5 * UNIT;
      if (!flaw(p)) return p;
    } else if (linked(index)) {
      p.gap = wrap(above.gap + ((pick(3) - 1) * UNIT) / 2);
      if (!flaw(p, above)) return p;
    } else {
      const first = pick(144);
      // 89 is coprime to 144: visit every half-unit heading in scattered order.
      for (let i = 0; i < 144; i++) {
        p.gap = wrap((((first + i * 89) % 144) * UNIT) / 2);
        if (!flaw(p, above)) return p;
      }
    }
  }
  return best!;
}
// Each deck is fitted to the one above. Without it, rebuild the course so far.
export function deck(index: number, seed: number, above?: Deck): Deck {
  if (!above) for (let i = 0; i < index; i++) above = generate(i, seed, above);
  return generate(index, seed, above);
}
export function course(length: number, seed: number) {
  const decks: Deck[] = [];
  for (let i = 0; i < length; i++) decks.push(generate(i, seed, decks[i - 1]));
  return decks;
}
export function createRun(mode: Mode, seed = SEED) {
  return {
    mode,
    seed,
    tick: 0,
    depth: -1.5,
    velocity: 0,
    angle: 0,
    score: 0,
    cleared: 0,
    combo: 0,
    highest: 0,
    coins: 0,
    end: "" as "" | "fatal" | "retired",
    pickup: undefined as Deck | undefined,
    decks: course(5, seed),
    cue: (_c: Cue, _points: number) => {},
  };
}
export type Run = ReturnType<typeof createRun>;
export function rotation(s: Run, p: Deck) {
  const t = s.tick / HZ;
  return (
    s.angle +
    p.gap +
    (p.speed
      ? sway(p) *
        Math.sin(
          p.speed * t +
            p.index +
            (p.index >= 50 ? 0.52 * Math.sin(t * 0.83) : 0),
        )
      : 0)
  );
}
function locate(angle: number, p: Deck) {
  const local = ((-angle % TAU) + TAU) % TAU;
  // Segment zero spans the 0/360 seam, so it also owns the end of the circle.
  const i = p.segments.findIndex((a) => local < a.end);
  return i < 0 ? { i: 0, local: local - TAU } : { i, local };
}
export const segmentAt = (angle: number, p: Deck) =>
  p.segments[locate(angle, p).i];
export const surface = (angle: number, p: Deck) => segmentAt(angle, p).kind;
// The piece the ball strikes, or null when it fits through an opening. Over an
// opening the sphere can still catch a lip, and a red lip is as deadly as its top.
export function contact(angle: number, p: Deck) {
  const { i, local } = locate(angle, p),
    n = p.segments.length,
    here = p.segments[i];
  if (here.kind !== "gap") return here;
  const before = local - here.start < EDGE ? p.segments[(i + n - 1) % n] : null,
    after = here.end - local < EDGE ? p.segments[(i + 1) % n] : null;
  return after?.kind === "danger" ? after : (before ?? after);
}
export const multiplier = (combo: number) => Math.max(1, Math.min(8, combo));
function award(s: Run, c: Cue, n = 0) {
  s.score += n;
  s.cue(c, n);
}
function clear(s: Run, p: Deck) {
  s.decks.shift();
  s.cleared++;
  s.combo++;
  s.highest = Math.max(s.highest, s.combo);
  award(s, "pass", 10 * multiplier(s.combo));
  if (s.combo === 3) award(s, "combo", 50);
  if (s.combo === 5) award(s, "combo", 100);
  s.decks.push(deck(p.index + 5, s.seed, s.decks[s.decks.length - 1]));
  if (p.item) s.pickup = p;
}
// Signed rotation samples are replayed by the server at the same fixed step.
export function step(s: Run, turn = 0) {
  if (s.end) return;
  if (turn === -128) {
    s.end = "retired";
    return;
  }
  const p = s.decks[0],
    before = rotation(s, p);
  s.tick++;
  s.angle = wrap(
    s.angle + Math.max(-127, Math.min(127, Math.round(turn))) * 0.0005,
  );
  const old = s.depth,
    gravity = 24 + Math.min(8, s.cleared * 0.1);
  s.velocity = Math.min(terminalSpeed(s.cleared), s.velocity + gravity / HZ);
  s.depth += s.velocity / HZ;
  const floor = p.segments[0].y;
  // Max travel per tick is under 0.12, so at most one deck is crossed. Sweep the
  // rotation too: judge the angle at the instant the ball meets the surface.
  if (old <= floor && s.depth >= floor && s.velocity > 0) {
    const at = (floor - old) / (s.depth - old),
      hit = contact(before + wrap(rotation(s, p) - before) * at, p);
    if (hit?.kind === "danger") {
      s.depth = floor;
      s.velocity = 0;
      s.end = "fatal";
      award(s, "fatal");
      return;
    }
    if (!hit) {
      clear(s, p);
    } else {
      s.depth = floor;
      if (hit.kind === "gold" && !p.paid) {
        p.paid = true;
        s.coins += 3;
        award(s, "coin", 45);
      }
      s.velocity = -Math.sqrt(2 * gravity * 1.32);
      s.combo = 0;
      award(s, "bounce");
    }
  }
  if (
    s.pickup &&
    old < s.pickup.index * STEP + STEP / 2 &&
    s.depth >= s.pickup.index * STEP + STEP / 2
  ) {
    const item = s.pickup;
    s.pickup = undefined;
    if (Math.abs(wrap(rotation(s, item))) < 0.49) {
      s.coins++;
      award(s, "ring", 25);
    }
  }
}

// Steers for the attract demo and the tests at keyboard speed: take the nearest
// opening that can be reached in time, otherwise the nearest safe island.
export const keySpeed = (s: Run) => 80 + Math.min(18, s.cleared);
export function aim(s: Run, limit = keySpeed(s)) {
  const p = s.decks[0],
    g = 24 + Math.min(8, s.cleared * 0.1),
    drop = Math.max(0, p.segments[0].y - s.depth),
    time = (Math.sqrt(s.velocity ** 2 + 2 * g * drop) - s.velocity) / g,
    reach = limit * 0.0005 * HZ * time,
    angle = rotation(s, p);
  let go = 0,
    cost = Infinity;
  for (const a of p.segments) {
    if (a.kind === "danger") continue;
    const open = a.kind === "gap",
      half = (a.end - a.start) / 2 - (open ? EDGE : 0),
      turn = wrap(-(a.start + a.end) / 2 - angle),
      late = Math.abs(turn) - half * 0.6 > reach;
    const price = Math.abs(turn) + (late ? 100 : 0) + (open ? 0 : 10);
    if (price < cost) {
      cost = price;
      go = turn;
    }
  }
  return go;
}
export function pilot(s: Run, limit = keySpeed(s)) {
  return Math.max(-limit, Math.min(limit, Math.round(aim(s, limit) / 0.0005)));
}
