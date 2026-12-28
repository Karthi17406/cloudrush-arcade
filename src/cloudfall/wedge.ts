import { BufferGeometry, Float32BufferAttribute } from "three";
import { INNER_RADIUS, OUTER_RADIUS, UNIT } from "./engine";

// Sweep a beveled profile exactly from 0 to span, so the footprint equals the
// collision arc. The end caps are chamfered inward and never enter an opening.
export function makeWedge(units: number) {
  const r0 = INNER_RADIUS,
    r1 = OUTER_RADIUS;
  const profile = [
    [r0 + 0.06, 0],
    [r1 - 0.09, 0],
    [r1 - 0.045, -0.012],
    [r1 - 0.01, -0.05],
    [r1, -0.09],
    [r1, -0.35],
    [r1 - 0.04, -0.4],
    [r1 - 0.09, -0.415],
    [r0 + 0.06, -0.415],
    [r0, -0.36],
    [r0, -0.055],
  ];
  const verts: number[] = [],
    uvs: number[] = [],
    triangles: number[] = [];
  const span = units * UNIT,
    m = profile.length;
  // [angle, inset]: rounded shoulders at both ends, even slices in between.
  const rows = [
    [0, 0.04],
    [0.006, 0.018],
    [0.018, 0],
  ];
  for (let j = 1; j < units * 2; j++) rows.push([(j * UNIT) / 2, 0]);
  rows.push([span - 0.018, 0], [span - 0.006, 0.018], [span, 0.04]);
  rows.forEach(([a, inset], j) => {
    for (let i = 0; i < m; i++) {
      const y = profile[i][1] + (profile[i][1] > -0.2 ? -inset : inset),
        r = Math.max(r0, profile[i][0] - (profile[i][0] > 2 ? inset : 0));
      verts.push(r * Math.sin(a), y, r * Math.cos(a));
      uvs.push(r * Math.sin(a) * 0.6, (r * Math.cos(a) + y) * 0.6);
      if (j === 0) continue;
      const a0 = (j - 1) * m + i,
        b0 = (j - 1) * m + ((i + 1) % m);
      triangles.push(a0, b0, b0 + m, a0, b0 + m, a0 + m);
    }
  });
  for (const end of [0, rows.length - 1]) {
    const start = verts.length / 3;
    for (let i = 0; i < m; i++) {
      const offset = (end * m + i) * 3;
      verts.push(verts[offset], verts[offset + 1], verts[offset + 2]);
      uvs.push(verts[offset] * 0.6, verts[offset + 1] * 0.6);
    }
    for (let i = 1; i < m - 1; i++) {
      if (end === 0) triangles.push(start, start + i + 1, start + i);
      else triangles.push(start, start + i, start + i + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(verts, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  g.setIndex(triangles);
  g.computeVertexNormals();
  return g;
}
