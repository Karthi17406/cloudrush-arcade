export const REPLAY_LIMIT = 256 * 1024;
// Positive depth points down. Angles are measured from the camera-facing radius.
export const HZ = 120,
  LIMIT = 60 * HZ,
  CORE = 48,
  STEP = 3.5,
  TAU = Math.PI * 2,
  SEED = 9017;
export type Mode = "challenge" | "endless" | "practice";
export type Cue =
  | "bounce"
  | "break"
  | "ring"
  | "shield"
  | "block"
  | "burst"
  | "combo"
  | "pass"
  | "fatal"
  | "win"
  | "timeout"
  | "tick"
  | "unstable";
export type Deck = {
  index: number;
  gap: number;
  width: number;
  danger: number;
  speed: number;
  unstable: boolean;
  expires: number;
  item: "ring" | "shield" | null;
};
export type Run = {
  mode: Mode;
  seed: number;
  tick: number;
  depth: number;
  velocity: number;
  angle: number;
  score: number;
  cleared: number;
  combo: number;
  highest: number;
  rings: number;
  charge: number;
  burst: number;
  shield: boolean;
  end: "" | "retired" | "fatal" | "timeout" | "win";
  pickup?: Deck;
  decks: Deck[];
  cue: (event: Cue, points: number) => void;
};
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
function random(seed: number, i: number) {
  let x = Math.imul(seed + i * 31337, 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
export function deck(index: number, seed: number, stage: number): Deck {
  const d = Math.min(3, Math.max(0, stage));
  const group = Math.floor(index / 4),
    offset = index % 4;
  const gap = wrap(
    1.12 +
      group * 1.85 +
      (random(seed, group) - 0.5) * 1.6 +
      (offset === 3 ? 1.32 : offset * (0.19 + d * 0.19)) *
        (random(seed, index + 903) > 0.5 ? 1 : -1),
  );
  return {
    index,
    gap,
    width: 1.74 - d * 0.29,
    danger: index < 3 ? 0 : 0.43 + d * 0.31,
    speed:
      d >= 2 && index % 3 === 1
        ? (d >= 3 ? 0.82 : 0.48 + (d - 2) * 0.34) * (index % 2 ? 1 : -1)
        : 0,
    unstable: d >= 2 && index % 5 === 3,
    expires: 0,
    item: index % 11 === 5 ? "shield" : index % 2 === 0 ? "ring" : null,
  };
}
export function createRun(mode: Mode, seed = SEED): Run {
  return {
    mode,
    seed: mode === "challenge" ? SEED : seed,
    tick: 0,
    depth: -1.5,
    velocity: 0,
    angle: 0,
    score: 0,
    cleared: 0,
    combo: 0,
    highest: 0,
    rings: 0,
    charge: 0,
    burst: 0,
    shield: false,
    end: "",
    decks: Array.from({ length: 5 }, (_, i) =>
      deck(i, mode === "challenge" ? SEED : seed, 0),
    ),
    cue: () => {},
  };
}
export const rotation = (s: Run, p: Deck) =>
  s.angle + p.gap + (p.speed * s.tick) / HZ;
export function surface(angle: number, p: Deck) {
  // Account for the orb's radius at the gap edges.
  if (Math.abs(wrap(angle)) < p.width / 2 - 0.105) return "gap";
  return p.danger > 0 && Math.abs(wrap(angle + 1.95)) <= p.danger / 2
    ? "danger"
    : "safe";
}
function award(s: Run, c: Cue, n = 0) {
  s.score += n;
  s.cue(c, n);
}
function clear(s: Run, p: Deck, smash: boolean) {
  s.decks.shift();
  s.cleared++;
  s.combo++;
  s.highest = Math.max(s.highest, s.combo);
  award(s, "pass", 10);
  if (smash) {
    s.burst--;
    award(s, "break", 30);
  }
  if (s.combo === 3) {
    s.burst = 2;
    award(s, "burst", 50);
  }
  if (s.combo === 5) award(s, "combo", 100);
  const index = p.index + 5;
  if (s.mode === "endless" || index < CORE) {
    const stage =
      s.mode === "challenge"
        ? Math.floor(s.tick / (15 * HZ))
        : s.mode === "endless"
          ? (index - 6) / 12
          : Math.floor(index / 12);
    s.decks.push(deck(index, s.seed, stage));
  }
}
// One signed, quantized rotation sample per tick is also the server replay format.
export function step(s: Run, turn = 0) {
  if (s.end) return;
  if (turn === -128 && s.mode === "endless" && s.tick > 0) {
    s.end = "retired";
    award(s, "timeout");
    return;
  }
  s.tick++;
  s.angle = wrap(
    s.angle + Math.max(-127, Math.min(127, Math.round(turn))) * 0.0005,
  );
  const old = s.depth;
  s.velocity = Math.min(30, s.velocity + 27 / HZ);
  s.depth += s.velocity / HZ;
  while (s.decks.length) {
    const p = s.decks[0],
      floor = p.index * STEP;
    if (s.depth < floor) break;
    const type = surface(rotation(s, p), p);
    const gone = p.expires > 0 && s.tick >= p.expires;
    if (type === "gap" || gone || s.burst) {
      const smash = !!s.burst && !gone && type !== "gap";
      clear(s, p, smash);
      if (p.item) s.pickup = p;
      continue;
    }
    if (type === "danger") {
      if (!s.shield) {
        s.depth = floor;
        s.end = "fatal";
        award(s, "fatal");
        return;
      }
      s.shield = false;
      award(s, "block");
    }
    s.depth = floor;
    s.velocity = -8.35;
    s.combo = 0;
    if (p.unstable && !p.expires) {
      p.expires = s.tick + HZ;
      award(s, "unstable");
    } else award(s, "bounce");
    break;
  }
  if (
    s.pickup &&
    old < s.pickup.index * STEP + STEP / 2 &&
    s.depth >= s.pickup.index * STEP + STEP / 2
  ) {
    const p = s.pickup;
    s.pickup = undefined;
    if (Math.abs(wrap(rotation(s, p))) < 0.59) {
      if (p.item === "shield") {
        s.shield = true;
        award(s, "shield");
      } else {
        s.rings++;
        award(s, "ring", 25);
        if (++s.charge === 3) {
          s.charge = 0;
          s.burst = Math.max(1, s.burst);
          award(s, "burst");
        }
      }
    }
  }
  if (!s.decks.length && s.depth >= CORE * STEP) {
    s.end = "win";
    award(
      s,
      "win",
      500 +
        (s.mode === "challenge" ? 10 * Math.floor((LIMIT - s.tick) / HZ) : 0),
    );
  } else if (s.mode === "challenge" && s.tick >= LIMIT) {
    s.end = "timeout";
    award(s, "timeout");
  }
}
export function replay(mode: Mode, seed: number, inputs: Iterable<number>) {
  const s = createRun(mode, seed);
  for (const v of inputs) {
    if (s.end) return null;
    step(s, v);
  }
  return s.end ? s : null;
}
