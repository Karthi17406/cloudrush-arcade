// Positions are in world units. The ship can climb 0.8 units per horizontal unit.
// Every section shares endpoints with its neighbors and the guide slope stays below 0.56.
export const RATE = 120,
  LENGTH = 360,
  HEIGHT = 480,
  PER_ZONE = 12,
  RADIUS = 8;
export const milestones = [30, 60, 120, 300, 600, 1200];
export const names = [
  "Sky Zone",
  "Neon Grid",
  "Gravity Rift",
  "Critical Dimension",
  "Infinite Dimension",
];
export function reversedAt(n: number) {
  const z = zone(n);
  return z >= 3 && (n % 12 === 4 || n % 12 === 5 || (z >= 5 && n % 12 === 9));
}
export function zone(n: number) {
  return Math.floor(n / PER_ZONE) + 1;
}
export const zoneName = (d: number) => names[Math.min(4, d - 1)];
export const theme = (d: number) => (d - 1) % 4;
export type Obstacle =
  "spike" | "slide" | "rotor" | "laser" | "gate" | "collapse";
export type Section = {
  n: number;
  left: number;
  mid: number;
  right: number;
  radius: number;
  kind: Obstacle;
  side: number;
  offset: number;
  reversed: boolean;
  gate: boolean;
  phase: number;
};
const patterns: Obstacle[][] = [
  ["spike", "spike", "spike", "spike"],
  ["slide", "spike", "slide", "spike"],
  ["rotor", "slide", "spike", "rotor"],
  ["laser", "gate", "collapse", "rotor"],
  ["collapse", "slide", "laser", "gate"],
  ["rotor", "gate", "spike", "laser"],
];
function noise(i: number) {
  let v = Math.imul(i + 967, 0x45d9f3b);
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
}
function anchor(n: number) {
  return n <= 1 ? 240 : 240 + (noise(n * 43) - 0.5) * Math.min(168, 75 + n * 3);
}
export function section(n: number): Section {
  const z = zone(n),
    left = anchor(n),
    right = anchor(n + 1);
  const index =
    z < 5 ? z - 1 : 2 + Math.floor(noise(Math.floor(n / 4) + 17) * 4);
  const kind = patterns[index][n % 4];
  const mid =
    (left + right) / 2 +
    (noise(n * 17 + 4) > 0.5 ? 1 : -1) *
      Math.min(98 - Math.abs(left - right) / 2, z >= 3 ? 65 : 19);
  const side = noise(n + 541) > 0.5 ? 1 : -1;
  return {
    n,
    left,
    right,
    mid,
    radius: Math.max(89, 150 - 12 * Math.log2(1 + n / 6)),
    kind,
    side,
    offset: side * (18 + noise(n * 21) * 9),
    reversed: reversedAt(n),
    gate: n % 3 === 2,
    phase: noise(n + 417) * 6.28,
  };
}
export function guide(p: Section, u: number) {
  return u < 180
    ? p.left + ((p.mid - p.left) * u) / 180
    : p.mid + ((p.right - p.mid) * (u - 180)) / 180;
}
export type Bounds = { top: number; bottom: number };
// Moving mechanisms project inward only from the outer walls. Even at maximum
// extension, a clear band surrounds the reachable guide in every phase.
export function bounds(p: Section, u: number, t: number, out: Bounds) {
  const c = guide(p, u),
    dist = Math.abs(u - 180),
    phase = t * 3 + p.phase;
  const point = Math.max(0, 1 - dist / 75);
  let cut = point * 32,
    both = false;
  switch (p.kind) {
    case "slide":
      cut = point * (22 + 15 * Math.sin(phase));
      break;
    case "rotor":
      cut = point * (27 + 11 * Math.cos(phase * 2));
      break;
    case "gate":
      both = true;
      cut = Math.max(0, 1 - dist / 58) * (20 + 18 * Math.sin(phase));
      break;
    case "laser":
      both = true;
      cut = Math.max(0, 1 - Math.abs(u - 180 - 48 * Math.sin(phase)) / 22) * 36;
      break;
    case "collapse":
      cut =
        Math.max(0, 1 - dist / 100) * (18 + 20 * Math.sin(phase + u * 0.009));
      break;
  }
  const width =
    p.radius -
    (p.n >= 12 ? Math.max(0, 1 - Math.abs(dist - 113) / 32) * 14 : 0);
  out.top = Math.max(18, c - width + (p.side < 0 || both ? cut : 0));
  out.bottom = Math.min(
    HEIGHT - 18,
    c + width - (p.side > 0 || both ? cut : 0),
  );
  return out;
}
export type Event =
  | "fragment"
  | "precision"
  | "near"
  | "shield"
  | "crash"
  | "dimension"
  | "milestone"
  | "clear";
export function newWave(practice = false) {
  return {
    practice,
    x: 0,
    y: 240,
    ticks: 0,
    score: 0,
    combo: 1,
    highest: 1,
    fragments: 0,
    charge: 0,
    shield: false,
    immune: 0,
    near: 0,
    gates: 0,
    cleared: 0,
    dimension: 1,
    lastSkill: -1000,
    minimum: Infinity,
    hit: false,
    dead: false,
    part: section(0),
    edge: { top: 0, bottom: 0 },
    emit: (_event: Event, _points: number) => {},
  };
}
export type Wave = ReturnType<typeof newWave>;
export const speed = (s: Wave) =>
  Math.min(362, 204 + 34 * Math.log2(1 + s.x / 3700));
function skill(s: Wave, event: Event, amount: number) {
  s.combo = s.ticks - s.lastSkill < 4 * RATE ? Math.min(5, s.combo + 1) : 1;
  s.highest = Math.max(s.highest, s.combo);
  s.lastSkill = s.ticks;
  s.score += amount * s.combo;
  s.emit(event, amount * s.combo);
}
export function advance(s: Wave, held: boolean) {
  if (s.dead) return;
  const dx = speed(s) / RATE,
    p = s.part,
    from = s.x - p.n * LENGTH;
  s.x += dx;
  s.ticks++;
  s.y += (held !== p.reversed ? -1 : 1) * dx * 0.8;
  const u = from + dx;
  // Maximum displacement is 3.02 units, below the ship radius and narrowest beam.
  const edge = bounds(p, Math.min(u, LENGTH), s.ticks / RATE, s.edge);
  const margin = Math.min(s.y - edge.top, edge.bottom - s.y) - RADIUS;
  if (margin <= 0) {
    if (s.shield || s.ticks < s.immune) {
      if (s.ticks >= s.immune) {
        s.shield = false;
        s.immune = s.ticks + RATE;
        s.combo = 1;
        s.lastSkill = -1000;
        s.emit("shield", 0);
      }
      s.hit = true;
      s.y = Math.max(
        edge.top + RADIUS + 1,
        Math.min(edge.bottom - RADIUS - 1, s.y),
      );
    } else {
      s.dead = true;
      s.emit("crash", 0);
      return;
    }
  }
  s.minimum = Math.min(s.minimum, margin);
  if (s.ticks - s.lastSkill >= 4 * RATE) s.combo = 1;
  if (s.ticks % RATE === 0) {
    s.score += 10;
    if (milestones.includes(s.ticks / RATE)) s.emit("milestone", 0);
  }
  if (
    from < 180 &&
    u >= 180 &&
    Math.abs(s.y - p.mid - p.offset) < (p.gate ? 16 : 21)
  ) {
    if (p.gate) {
      s.gates++;
      skill(s, "precision", 50);
    } else {
      s.fragments++;
      if (!s.shield && ++s.charge === 3) {
        s.shield = true;
        s.charge = 0;
      }
      s.score += 25;
      s.emit("fragment", 25);
    }
  }
  if (u >= LENGTH) {
    if (!s.hit && s.minimum > 0 && s.minimum <= 10) {
      s.near++;
      skill(s, "near", 15);
    }
    s.minimum = Infinity;
    s.hit = false;
    s.score += 20;
    s.cleared++;
    s.emit("clear", 20);
    s.part = section(s.cleared);
    if (zone(s.cleared) > s.dimension) {
      s.dimension++;
      s.score += 100;
      s.emit("dimension", 100);
    }
  }
}
export function clock(ticks: number) {
  const seconds = Math.floor(ticks / RATE);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
