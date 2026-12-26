import type { P, Rock } from "./game.ts";
export type Boulder = {
  id: number;
  x: number;
  y: number;
  z: number;
  r: number;
  floor: number;
  spin: number;
  impact: boolean;
  rolling: boolean;
};
export type Stream = ReturnType<typeof rockfall>;
export function rockfall(seed: number, ledges: Rock[]) {
  let state = seed >>> 0;
  const rand = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Shared 60 Hz ballistic paths. No player inputs or wall-clock randomness during playback.
  const frames: Boulder[][] = Array.from({ length: 3601 }, () => []);
  let id = 0;
  for (let band = 0; band < 4; band++) {
    const origin = -21 - 24 * band;
    for (
      let start = (band === 0 ? 90 : 0) + Math.floor(rand() * 65);
      start < 3600;
      start += Math.floor((4.85 - band * 0.67 + rand() * 1.35) * 60)
    ) {
      for (const right of [false, true]) {
        const tick = start + (right ? Math.floor(rand() * 58) : 0);
        const r = 0.31 + rand() * 0.23 + band * 0.026;
        let x = right ? 3.68 + rand() * 1.65 : -5.85 + rand() * 3.7;
        let z = origin + 0.7 + rand() * 1.35,
          y = band * 21 + 28 + rand() * 3;
        let vz = 4.3 + rand() * 1.2 + band * 0.23,
          vx = (rand() - 0.5) * (right ? 0.23 : 0.62),
          vy = -rand() * 2,
          spin = 0;
        id++;
        for (
          let i = tick;
          i <= 3600 && z < origin + 25 && y > band * 21 - 3;
          i++
        ) {
          x += vx / 60;
          z += vz / 60;
          vy -= 19.6 / 60;
          y += vy / 60;
          spin += vz / (60 * r);
          let floor = -40;
          for (const b of ledges)
            if (
              b.y > floor &&
              Math.abs(x - b.x) < b.w / 2 &&
              Math.abs(z - b.z) < b.d / 2
            )
              floor = b.y;
          let impact = false,
            rolling = false;
          if (y - r <= floor && vy < 0) {
            // Divert into the ravine if lateral drift would enter a solid wall.
            if (floor > y + r) break;
            y = floor + r;
            impact = vy < -2.4;
            vy = impact ? -vy * (0.23 + rand() * 0.16) : 0;
            if (impact) {
              vx += 0.23 * (rand() - 0.5);
              vz *= 0.978;
            } else {
              rolling = true;
              vz *= 0.999;
            }
          }
          frames[i].push({ x, y, z, r, id, floor, spin, impact, rolling });
        }
      }
    }
  }
  return { seed, frames };
}
export function at(stream: Stream, t: number) {
  return stream.frames[Math.round(t * 60)] ?? [];
}
export function contact(p: P, b: Boulder) {
  const dy = b.y - Math.max(p.y + 0.29, Math.min(b.y, p.y + 1.7));
  return (p.x - b.x) ** 2 + (p.z - b.z) ** 2 + dy * dy <= (b.r + 0.29) ** 2;
}
export function danger(p: P, stream: Stream, t: number) {
  for (const b of at(stream, t)) {
    const ahead = p.z - b.z;
    if (ahead < -0.6 || ahead > 15 || Math.abs(b.x - p.x) > 3.25) continue;
    for (let n = 0; n <= 120; n += 6) {
      const f = at(stream, t + n / 60).find((v) => v.id === b.id);
      if (
        f &&
        Math.abs(p.z - f.z) < 1.5 + n * 0.062 &&
        Math.abs(f.y - p.y) < 3.5 + n * 0.064
      )
        return b;
    }
  }
}
