// Positions are in world units. The ship can climb 0.8 units per horizontal unit.
// Every section shares endpoints with its neighbors and the guide slope stays below 0.75.
export const RATE = 120,
  LENGTH = 360,
  HEIGHT = 480,
  PER_ZONE = 12,
  RADIUS = 8,
  MINE = 13;
export const milestones = [30, 60, 120, 300, 600, 1200];
export const names = [
  "Sky Zone",
  "Neon Grid",
  "Gravity Rift",
  "Critical Dimension",
  "Infinite Dimension",
];
export function zone(n: number) {
  return Math.floor(n / PER_ZONE) + 1;
}
export const zoneName = (d: number) => names[Math.min(4, d - 1)];
export const theme = (d: number) => (d - 1) % 4;
export type Obstacle =
  "spike" | "slide" | "rotor" | "laser" | "gate" | "collapse" | "zigzag";
type Point = [x: number, y: number];
// A triangle standing on the tunnel wall: base corner, tip, base corner.
export type Spike = { u: number; side: number; shape: [Point, Point, Point] };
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
  clear: number; // open distance kept on both sides of the guide
  knots: Point[];
  spikes: Spike[];
  mines: { u: number; side: number; phase: number }[];
};
const patterns: Obstacle[][] = [
  ["spike", "slide", "spike", "rotor"],
  ["slide", "gate", "rotor", "laser"],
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
// The reachable route through one section, as corners joined by straight lines.
function route(n: number) {
  const left = anchor(n),
    right = anchor(n + 1),
    middle = (left + right) / 2;
  if (n < 3 || n % 2 === 0) {
    const mid =
      middle +
      (noise(n * 17 + 4) > 0.5 ? 1 : -1) *
        Math.min(98 - Math.abs(left - right) / 2, Math.min(88, 16 + n * 4));
    return [
      [0, left],
      [180, mid],
      [LENGTH, right],
    ] as Point[];
  }
  // Zigzag: four steep legs. Lean toward the screen center when near an edge.
  const lean =
    Math.abs(middle - 240) > 35
      ? Math.sign(240 - middle)
      : noise(n * 13 + 6) > 0.5
        ? 1
        : -1;
  const rise =
    lean * (90 * Math.min(0.74, 0.58 + n * 0.01) - Math.abs(left - right) / 4);
  return [
    [0, left],
    [90, (left + middle) / 2 + rise],
    [180, middle],
    [270, (middle + right) / 2 + rise],
    [LENGTH, right],
  ] as Point[];
}
function along(knots: Point[], u: number) {
  let i = 1;
  while (i < knots.length - 1 && u > knots[i][0]) i++;
  const [ax, ay] = knots[i - 1],
    [bx, by] = knots[i];
  return ay + ((by - ay) * (u - ax)) / (bx - ax);
}
export function distance(x: number, y: number, a: Point, b: Point) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    k = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy),
    t = Math.max(0, Math.min(1, k));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}
const wall = (c: number, radius: number) =>
  Math.max(18, Math.min(HEIGHT - 18, c + radius));
// Rows of spikes stand square on the slopes. Each is shortened, or left out,
// when its tip would come closer to the route than the section allows.
function plant(p: Omit<Section, "spikes">) {
  const shift = (n: number, by: number) =>
    route(n).map(([x, y]): Point => [x + by, y]);
  const path = [
    ...(p.n ? shift(p.n - 1, -LENGTH) : []),
    ...p.knots,
    ...shift(p.n + 1, LENGTH),
  ];
  const zigzag = p.kind === "zigzag",
    rows = zigzag
      ? [
          [29, 62],
          [119, 152],
          [208, 241],
          [298, 331],
        ]
      : [
          [30, 64],
          [296, 330],
        ];
  const chance =
    p.n < 2 ? 0 : Math.min(0.85, (zigzag ? 0.45 : 0.3) + p.n * 0.02);
  const spikes: Spike[] = [];
  rows.forEach((row, i) => {
    for (const side of [-1, 1]) {
      // Zigzags always carry at least their first row.
      const always = zigzag && i === 1 && side === p.side;
      if (!always && noise(p.n * 31 + i * 2 + side + 5000) > chance) continue;
      for (const u of row) {
        if (p.mines.some((m) => m.side === side && Math.abs(m.u - u) < 36))
          continue;
        const foot = (x: number): Point => [
          x,
          wall(along(p.knots, x), side * p.radius),
        ];
        const a = foot(u - 12),
          b = foot(u + 12),
          size = Math.hypot(b[0] - a[0], b[1] - a[1]),
          // Unit normal pointing into the tunnel.
          nx = (side * (b[1] - a[1])) / size,
          ny = (-side * (b[0] - a[0])) / size;
        for (let height = 32; height >= 14; height -= 3) {
          const tip: Point = [
            (a[0] + b[0]) / 2 + nx * height,
            (a[1] + b[1]) / 2 + ny * height,
          ];
          let room = Infinity;
          for (let k = 1; k < path.length; k++)
            if (path[k][0] > path[k - 1][0])
              room = Math.min(
                room,
                distance(tip[0], tip[1], path[k - 1], path[k]),
              );
          if (room < p.clear) continue;
          spikes.push({ u, side, shape: [a, tip, b] });
          break;
        }
      }
    }
  });
  return spikes;
}
export function section(n: number): Section {
  const z = zone(n),
    knots = route(n),
    zigzag = knots.length > 3;
  const index =
    z < 5 ? z - 1 : 2 + Math.floor(noise(Math.floor(n / 4) + 17) * 4);
  const side = noise(n + 541) > 0.5 ? 1 : -1;
  const clear = 36 + 38 / (1 + n / 14);
  // Two calm sections teach the controls, then hazards pile up quickly.
  const floating = zigzag || n < 4 ? 0 : n < 14 ? 1 : 2;
  const p = {
    n,
    left: knots[0][1],
    mid: along(knots, 180),
    right: knots[knots.length - 1][1],
    knots,
    radius: Math.max(84, 142 - 14 * Math.log2(1 + n / 4)),
    kind: zigzag ? ("zigzag" as const) : patterns[index][(n >> 1) % 4],
    side,
    offset: side * Math.min(clear - RADIUS - 8, 18 + noise(n * 21) * 9),
    reversed:
      z >= 2 && (n % 12 === 4 || n % 12 === 5 || (z >= 5 && n % 12 === 9)),
    gate: n % 3 === 2,
    phase: noise(n + 417) * 6.28,
    clear,
    mines: [270, 90].slice(0, floating).map((u, i) => ({
      u,
      side: noise(n * 7 + i + 1900) > 0.5 ? 1 : -1,
      phase: noise(n * 5 + i) * 6.28,
    })),
  };
  return { ...p, spikes: plant(p) };
}
export const guide = (p: Section, u: number) => along(p.knots, u);
export type Bounds = { top: number; bottom: number };
// Mines bob outward from their closest point, so the guide always stays open.
// The factor covers the steepest guide slope, measured along the perpendicular.
export function mineY(p: Section, m: Section["mines"][number], t: number) {
  return (
    guide(p, m.u) +
    m.side * ((p.clear + MINE) * 1.14 + 7 * (1 + Math.sin(t * 2.6 + m.phase)))
  );
}
// Mechanisms project inward from the outer walls. Even at maximum
// extension they stop short of the clear band around the reachable guide.
export function bounds(p: Section, u: number, t: number, out: Bounds) {
  const c = guide(p, u),
    dist = Math.abs(u - 180),
    phase = t * 3 + p.phase,
    depth = p.radius - p.clear;
  const point = Math.max(0, 1 - dist / 75);
  let cut = point * 0.9,
    both = false;
  switch (p.kind) {
    case "zigzag":
      cut = 0;
      break;
    case "slide":
      cut = point * (0.65 + 0.35 * Math.sin(phase));
      break;
    case "rotor":
      cut = point * (0.72 + 0.28 * Math.cos(phase * 2));
      break;
    case "gate":
      both = true;
      cut = Math.max(0, 1 - dist / 58) * (0.6 + 0.4 * Math.sin(phase));
      break;
    case "laser":
      both = true;
      cut =
        Math.max(0, 1 - Math.abs(u - 180 - 48 * Math.sin(phase)) / 22) * 0.95;
      break;
    case "collapse":
      cut =
        Math.max(0, 1 - dist / 100) * (0.6 + 0.4 * Math.sin(phase + u * 0.009));
      break;
  }
  out.top = wall(c, -p.radius + (p.side < 0 || both ? cut * depth : 0));
  out.bottom = wall(c, p.radius - (p.side > 0 || both ? cut * depth : 0));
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
  Math.min(430, 235 + 46 * Math.log2(1 + s.x / 3000));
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
  // Maximum displacement is 3.6 units, below the ship radius and narrowest beam.
  const edge = bounds(p, Math.min(u, LENGTH), s.ticks / RATE, s.edge);
  let margin = Math.min(s.y - edge.top, edge.bottom - s.y) - RADIUS;
  for (const m of p.mines) {
    const away = Math.abs(u - m.u);
    if (away < 60)
      margin = Math.min(
        margin,
        Math.hypot(away, s.y - mineY(p, m, s.ticks / RATE)) - MINE - RADIUS,
      );
  }
  for (const { u: at, shape } of p.spikes)
    if (Math.abs(u - at) < 55)
      margin = Math.min(
        margin,
        distance(u, s.y, shape[0], shape[1]) - RADIUS,
        distance(u, s.y, shape[1], shape[2]) - RADIUS,
      );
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
