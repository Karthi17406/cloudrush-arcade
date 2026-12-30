import { at, contact, type Stream } from "./rockfall.ts";
import R from "@dimforge/rapier3d-compat";
await R.init();
export const top = 84;
export type Rock = {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  kind: string;
};
export const rocks: Rock[] = [];
function block(
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  kind = "stone",
) {
  rocks.push({ x, y, z, w, d, kind });
}
block(0, 0, 1, 19, 12);
for (let i = 1; i <= 12; i++) {
  const z = -1 - i * 8,
    y = i * 7;
  if (i % 3 === 0) block(0, y, z, 16, 8);
  else {
    const x = i % 2 ? -5 : -3;
    block(x, y - 3.5, z + 2, 6, 4);
    block(x, y, z - 2, 6, 4, i === 4 ? "ice" : "stone");
    block(i % 2 ? 4 : 5, y, z + 1, 2.8, 6, "steep");
  }
}
export function physics() {
  const world = new R.World({ x: 0, y: -22, z: 0 });
  const surfaces = new Map<number, Rock>();
  for (const b of rocks) {
    const c = world.createCollider(
      R.ColliderDesc.cuboid(b.w / 2, (b.y + 30) / 2, b.d / 2).setTranslation(
        b.x,
        (b.y - 30) / 2,
        b.z,
      ),
    );
    surfaces.set(c.handle, b);
  }
  world.step();
  return { world, surfaces };
}
export const stamina = { walk: 0.5, run: 3, climb: 4, jump: 5, drink: 40 };
export const drinks = [
  [-4.5, 21, -27],
  [4.5, 21, -26],
  [-5.9, 35, -43],
  [4.4, 35, -41],
  [-6.4, 49, -59],
  [4.7, 56, -64],
  [-6.8, 63, -74],
  [3, 63, -75],
  [-1.52, 70, -83],
].map(([x, y, z]) => ({ x, y, z }));
export function player(id = "solo", name = "Scout", color = 0) {
  return {
    id,
    name,
    color,
    x: -4,
    y: 0,
    z: 2,
    vx: 0,
    vy: 0,
    vz: 0,
    angle: Math.PI,
    state: "idle",
    ground: true,
    energy: 100,
    buffer: 0,
    grip: false,
    prompt: "",
    peak: 0,
    recoveryPeak: 0,
    cp: 0,
    falls: 0,
    delay: 0,
    boost: 0,
    glove: 0,
    crystals: 0,
    rescues: 0,
    finish: 0,
    out: 0,
    drinks: 0,
    drankAt: -10,
    pull: 0,
  };
}
export type P = ReturnType<typeof player>;
export const empty = {
  x: 0,
  z: 0,
  e: false,
  j: false,
  s: false,
  r: false,
  f: false,
};
export type Input = typeof empty;
export const clamp = (n: number, a: number, b: number) =>
  Math.max(a, Math.min(n, b));
export function move(
  p: P,
  k: Input,
  dt: number,
  env: ReturnType<typeof physics>,
  time: number,
) {
  const len = Math.max(1, Math.hypot(k.x, k.z)),
    dx = k.x / len,
    dz = k.z / len;
  const sprint = k.s && p.energy > 0;
  const speed =
    p.energy <= 0 ? 1.85 : (sprint ? 7 : 4.7) * (p.boost > time ? 1.35 : 1);
  if (p.delay > time) return;
  if (p.pull > time) {
    p.state = "pull";
    return;
  }
  p.prompt = "";
  const wall = env.world.castRay(
    new R.Ray({ x: p.x, y: p.y + 0.06, z: p.z }, { x: 0, y: 0, z: -1 }),
    0.78,
    false,
  );
  const b = wall && env.surfaces.get(wall.collider.handle);
  if (b && b.y > p.y)
    p.prompt = p.energy
      ? "Hold ↑ or E + W to climb"
      : "Find a drink or crystal";
  if (!k.e) p.grip = false;
  if (k.e && b && b.y > p.y && p.energy > 0) {
    p.grip = true;
    p.angle = Math.PI;
    p.vx = p.vy = p.vz = 0;
    p.ground = false;
    p.z = b.z + b.d / 2 + 0.36;
    p.x = clamp(p.x + dx * dt * 2, b.x - b.w / 2 + 0.26, b.x + b.w / 2 - 0.26);
    const previous = p.y;
    p.y -= dz * dt * (b.kind === "steep" ? 3.9 : 3.12);
    for (const base of rocks)
      if (
        base.y <= previous &&
        base.y > p.y &&
        Math.abs(p.x - base.x) < base.w / 2 + 0.24 &&
        Math.abs(p.z - base.z) < base.d / 2 + 0.24
      )
        p.y = base.y;
    p.energy = Math.max(
      0,
      p.energy - dt * stamina.climb * (time < p.glove ? 0.4 : 1),
    );
    p.state = dx || dz ? "climb" : "hang";
    p.prompt = "Hold ↑ to climb · Release to drop";
    if (p.energy > 0 && p.y >= b.y - 0.08) {
      p.y = b.y;
      p.z -= 0.78;
      p.grip = false;
      p.ground = true;
      p.cp = p.y % 21 === 0 ? Math.max(p.cp, p.y) : p.cp;
    }
    if (!p.energy) {
      p.grip = false;
      p.state = "fall";
      p.vy = -0.5;
    }
    if (p.y > p.cp - 6 && p.y > -5) return;
  }
  p.grip = false;
  if (p.ground)
    for (const deck of decks(time))
      if (
        deck.y === p.y &&
        deck.kind === "lift" &&
        Math.abs(deck.x - p.x) < 1.22 &&
        Math.abs(deck.z - p.z) < 1.22
      )
        p.x += 1.6 * Math.cos(time) * dt;
  if (p.ground && (dx || dz))
    p.energy = Math.max(
      0,
      p.energy - dt * (sprint ? stamina.run : stamina.walk),
    );
  const floor = rocks.find(
    (b) =>
      b.y === p.y &&
      Math.abs(b.x - p.x) < b.w / 2 &&
      Math.abs(b.z - p.z) < b.d / 2,
  );
  const wind = p.y >= 49 && p.y < 63 ? Math.sin(time * 2) * 2.3 : 0;
  if (wind) p.prompt = "Crosswind • steer into the gust";
  if (floor?.kind === "ice") p.prompt = "Slick rock";
  if (p.y < Math.max(p.recoveryPeak - 9, p.cp - 5)) {
    Object.assign(p, {
      x: -4,
      y: p.cp,
      recoveryPeak: p.cp,
      ground: true,
      z: p.cp ? -1 - (p.cp / 7) * 8 : 2,
      state: "fall",
      delay: time + 0.65,
      falls: p.falls + 1,
      vx: 0,
      vy: 0,
      vz: 0,
    });
    return;
  }
  const accel = 1 - Math.exp(-dt * (floor?.kind === "ice" ? 2 : 15));
  p.vx += (dx * speed + wind - p.vx) * accel;
  p.vz += (dz * speed - p.vz) * accel;
  p.buffer = k.j ? 0.15 : p.buffer - dt;
  if (p.buffer > 0 && p.ground && p.energy >= stamina.jump) {
    p.energy -= stamina.jump;
    p.vy = 8;
    p.buffer = 0;
  }
  p.vy -= 22 * dt;
  const inside = (b: Rock, x: number, z: number, r = 0.24) =>
    Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r;
  const blocked = (x: number, z: number) =>
    rocks.some((b) => b.y > p.y + 0.001 && inside(b, x, z));
  if (!blocked(p.x + p.vx * dt, p.z)) p.x += p.vx * dt;
  if (!blocked(p.x, p.z + p.vz * dt)) p.z += p.vz * dt;
  const prev = p.y;
  p.y += p.vy * dt;
  p.ground = false;
  for (const b of rocks)
    if (inside(b, p.x, p.z, 0.24) && prev >= b.y && p.y <= b.y) {
      p.y = b.y;
      p.vy = 0;
      p.ground = true;
    }
  if (dx || dz) p.angle = Math.atan2(dx, dz);
  for (const b of decks(time))
    if (inside(b, p.x, p.z) && prev >= b.y && p.y <= b.y) {
      p.y = b.y;
      p.vy = 0;
      p.ground = true;
    }
  if (p.ground && p.y % 21 === 0 && p.y > p.cp) p.cp = p.y;
  p.state = p.ground
    ? dx || dz
      ? sprint
        ? "run"
        : "walk"
      : "idle"
    : p.vy > 0
      ? "jump"
      : "fall";
}
export function decks(t: number) {
  return [0, 3, 6, 9]
    .flatMap((i, j) => [
      {
        x: i % 2 ? 1.8 : 0.35,
        y: i * 7 + 7,
        z: -10.1 - i * 8,
        w: t % 8 < 6 ? (i % 2 ? 3.7 : 4.85) : 0,
        d: t % 8 < 6 ? 1.6 : 0,
        kind: "bridge",
      },
      {
        x: 2 + Math.sin(t) * 1.6,
        y: i * 7 + 10,
        z: -16 - i * 8,
        w: 2,
        d: 2,
        kind: "lift",
      },
    ])
    .filter((b) => b.w);
}
export const items = rocks
  .filter((b) => b.y > 0 && b.y < top && b.y % 7 === 0)
  .map((b, i) => ({
    x: b.w > 10 ? -4 : b.x,
    y: b.y,
    z: b.z,
    type: i % 5 === 2 ? "Speed" : i % 5 === 4 ? "Grip" : "Crystal",
  }));
export function step(
  p: P,
  k: Input,
  dt: number,
  env: ReturnType<typeof physics>,
  t: number,
  taken: number[],
  stream?: Stream,
  endless = false,
) {
  if (p.out || p.finish || t < 0 || (!endless && t > 60)) return;
  move(p, k, dt, env, t);
  p.recoveryPeak = Math.max(p.recoveryPeak, p.y);
  p.peak = Math.max(p.peak, Math.min(top, p.y));
  if (
    stream &&
    (p.delay <= t || p.state === "saved") &&
    at(stream, t).some((b) => contact(p, b))
  ) {
    p.out = t || 0.001;
    p.state = "hit";
    p.grip = false;
    p.prompt = "";
    p.vx = p.vy = p.vz = 0;
    return;
  }
  drinks.forEach((d, i) => {
    if (
      !(p.drinks & (1 << i)) &&
      Math.hypot(p.x - d.x, p.y - d.y, p.z - d.z) < 0.88
    ) {
      p.drinks |= 1 << i;
      p.energy = Math.min(100, p.energy + stamina.drink);
      p.drankAt = t;
    }
  });
  items.forEach((b, i) => {
    if (
      !taken.includes(i) &&
      Math.hypot(p.x - b.x, p.z - b.z, p.y - b.y) < 1.8
    ) {
      p.prompt = "F · " + b.type;
      if (k.f) {
        taken.push(i);
        if (b.type === "Crystal") {
          p.crystals++;
          p.energy = Math.min(100, p.energy + 50);
        } else if (b.type === "Grip") p.glove = t + 7;
        else p.boost = t + 5;
      }
    }
  });
  if (p.ground && p.y === top) {
    p.finish = t || 0.01;
    p.state = "win";
  }
}
export function eligible(a: P, b: P) {
  return (
    a !== b &&
    !a.out &&
    !b.out &&
    a.state !== "saved" &&
    a.state !== "pull" &&
    !a.finish &&
    !b.finish &&
    a.ground &&
    a.energy >= 20 &&
    ["hang", "climb", "fall"].includes(b.state) &&
    a.y > b.y + 0.2 &&
    Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 4.3
  );
}
export function rescue(a: P, b: P, t: number, used: string[]) {
  const id = b.id + "@" + a.y;
  if (!eligible(a, b) || used.includes(id) || a.pull > t) return false;
  used.push(id);
  a.energy -= 20;
  a.rescues++;
  a.pull = t + 0.8;
  a.state = "pull";
  Object.assign(b, {
    x: a.x,
    y: a.y,
    z: a.z,
    vy: 0,
    grip: false,
    energy: 60,
    ground: true,
    state: "saved",
    delay: t + 0.8,
  });
  return true;
}
export const points = {
  height: 10,
  crystal: 50,
  rescue: 100,
  summit: 500,
  second: 20,
};
export function score(p: P) {
  return (
    Math.floor((p.peak / top) * 100) * points.height +
    p.crystals * points.crystal +
    p.rescues * points.rescue +
    (p.finish ? points.summit + Math.max(0, Math.floor(60 - p.finish)) * points.second : 0)
  );
}
export function awards(p: P) {
  return [
    p.finish && "Summit King",
    p.finish && p.finish <= 45 && "Speed Climber",
    p.rescues && "Rescue Hero",
    p.crystals >= 5 && "Crystal Hunter",
    p.finish && (p.falls ? "Never Give Up" : "Perfect Climb"),
  ].filter(Boolean);
}
