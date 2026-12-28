import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Item } from "./engine";
export const skins = [
  "Classic Blade",
  "Cloud Blade",
  "Neon Blade",
  "Golden Blade",
  "Ice Blade",
  "Cyber Blade",
  "Rainbow Blade",
  "Jet Blade",
];
const colors = [
  0xafdcf8, 0x19baff, 0x8cff40, 0xffb20a, 0xa2f7ff, 0xff3460, 0xb462ff,
  0x263653,
];
const gold = 0xffba06,
  leaf = 0x47bd35;
// Bake the primitives into one vertex-coloured mesh. Split convex components
// against the knife plane once, closing each exposed cross-section.
type V = { p: T.Vector3; n: T.Vector3 };
class Batch {
  xyz: number[] = [];
  norm: number[] = [];
  rgb: number[] = [];
  vertex(v: V, c: T.Color) {
    this.xyz.push(...v.p);
    this.norm.push(...v.n);
    this.rgb.push(...c);
  }
  add(
    g: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    a = 0,
    side = 0,
    inside = color,
  ) {
    const mesh = g.index ? g.toNonIndexed() : g;
    mesh.scale(w, h, d).rotateZ(a).translate(x, y, z);
    const { position, normal } = mesh.attributes,
      c = new T.Color(color),
      flesh = new T.Color(inside);
    const edge: V[] = [];
    for (let i = 0; i < position.count; i += 3) {
      const tri = [0, 1, 2].map((k) => ({
        p: new T.Vector3().fromBufferAttribute(position, i + k),
        n: new T.Vector3().fromBufferAttribute(normal, i + k),
      }));
      const poly: V[] = [];
      for (let j = 0; j < 3; j++) {
        const u = tri[j],
          v = tri[(j + 1) % 3],
          on = u.p.z * side >= 0;
        if (on) poly.push(u);
        if (on !== v.p.z * side >= 0) {
          const t = u.p.z / (u.p.z - v.p.z),
            cut = { p: u.p.clone().lerp(v.p, t), n: u.n.clone().lerp(v.n, t) };
          edge.push(cut);
          poly.push(cut);
        }
      }
      for (let j = 2; j < poly.length; j++)
        for (const v of [poly[0], poly[j - 1], poly[j]]) this.vertex(v, c);
    }
    if (edge.length) {
      const n = new T.Vector3(0, 0, -side),
        p = new T.Vector3();
      for (const v of edge) p.add(v.p);
      p.divideScalar(edge.length);
      edge.sort(
        (a, b) =>
          side *
          (Math.atan2(b.p.y - p.y, b.p.x - p.x) -
            Math.atan2(a.p.y - p.y, a.p.x - p.x)),
      );
      for (let i = 0; i < edge.length; i++)
        for (const point of [p, edge[i].p, edge[(i + 1) % edge.length].p])
          this.vertex({ p: point, n }, flesh);
    }
    mesh.dispose();
    g.dispose();
  }
  bake() {
    const g = new T.BufferGeometry();
    for (const [name, list] of Object.entries({
      position: this.xyz,
      normal: this.norm,
      color: this.rgb,
    }))
      g.setAttribute(name, new T.Float32BufferAttribute(list, 3));
    return g;
  }
}
export const box = () => new RoundedBoxGeometry(1, 1, 1, 1, 0.09);
const ball = () => new T.SphereGeometry(0.5, 16, 12);
export function fruit(kind: Item["kind"], golden: boolean, side: number) {
  const b = new Batch();
  function part(
    c: number,
    x: number,
    y: number,
    w: number,
    h: number,
    d = w,
    a = 0,
    inside = c,
    z = 0,
    g: T.BufferGeometry = ball(),
  ) {
    b.add(
      g,
      golden ? gold : c,
      x,
      y,
      z,
      w,
      h,
      d,
      a,
      side,
      golden ? 0xffef7b : inside,
    );
  }
  const stem = () => {
    part(0x75341c, 0, 0.48, 0.08, 0.27, 0.08, -0.24);
    part(leaf, 0.16, 0.55, 0.38, 0.15, 0.15, 0.48);
  };
  switch (kind) {
    case "apple":
      for (const s of [-1, 1])
        part(0xf52b37, s * 0.14, 0, 0.69, 0.87, 0.92, s * -0.19, 0xfff2bd);
      stem();
      break;
    case "orange":
      part(0xff8106, 0, 0, 0.97, 0.94, 0.97, 0, 0xffc941);
      stem();
      break;
    case "watermelon":
      part(0x38b541, 0, 0, 1.22, 0.99, 1, 0, 0xff3654);
      for (let j = -2; j <= 2; j++)
        part(
          0x087c4d,
          j * 0.21,
          0,
          0.09,
          0.99 * Math.sqrt(1 - j * j * 0.119),
          1.025 * Math.sqrt(1 - j * j * 0.119),
          0,
          0xff3654,
        );
      for (let j = -2; j <= 2; j++)
        part(
          0x481829,
          j * 0.175,
          0.13 - 0.033 * j * j,
          0.04,
          0.08,
          0.038,
          j * 0.27,
        );
      break;
    case "banana":
      for (let j = -3; j <= 3; j++)
        part(
          Math.abs(j) === 3 ? 0x794719 : 0xffdf11,
          j * 0.175,
          -0.22 + j * j * 0.06,
          0.35 - Math.abs(j) * 0.06,
          0.43 - Math.abs(j) * 0.07,
          0.32,
          j * 0.55,
          0xfff3af,
        );
      break;
    case "pineapple":
      part(0xff9900, 0, 0, 0.86, 1, 0.86, 0, 0xffe050);
      for (let j = -2; j <= 2; j++)
        part(leaf, j * 0.105, 0.58, 0.15, 0.64, 0.16, -j * 0.42);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          part(
            0xffdf42,
            i * 0.21,
            j * 0.24,
            0.12,
            0.15,
            0.09,
            0,
            0xffd544,
            0.42 - 0.055 * (i * i + j * j),
          );
      break;
    case "strawberry":
      part(
        0xff1749,
        0,
        0,
        1,
        1,
        1,
        0,
        0xff8985,
        0,
        new T.CylinderGeometry(0.46, 0.11, 0.87, 18),
      );
      for (let j = -2; j <= 2; j++)
        part(leaf, j * 0.14, 0.44, 0.44, 0.14, 0.28, j * 0.5);
      for (let j = 0; j < 9; j++)
        part(
          0xffde67,
          ((j % 3) - 1) * 0.18,
          0.27 - Math.floor(j / 3) * 0.19,
          0.05,
          0.09,
          0.05,
          0,
          0xffaa55,
          0.38 - 0.07 * Math.floor(j / 3) - 0.05 * Math.abs((j % 3) - 1),
        );
      break;
    case "cake":
      for (let j = 0; j < 5; j++)
        part(
          [0xffc55e, 0xfff8eb, 0xff457d, 0xffbd56, 0xfff5ee][j],
          0,
          -0.4 + j * 0.18,
          1,
          0.19,
          1,
          0,
          undefined,
          0,
          new T.CylinderGeometry(0.5, 0.5, 1, 24),
        );
      part(0xff2244, 0, 0.51, 0.29, 0.29);
      break;
    case "cloud":
      for (let j = -1; j <= 1; j++)
        part(
          0xffffff,
          j * 0.39,
          j === 0 ? 0.14 : 0,
          0.69,
          0.68,
          0.65,
          0,
          0x66eeff,
        );
      for (const x of [-0.14, 0.14])
        part(0x0553a9, x, 0.11, 0.075, 0.135, 0.08, 0, undefined, 0.32);
      break;
    case "crystal":
      part(
        0x009cff,
        0,
        0,
        0.48,
        0.74,
        0.48,
        0,
        0x88ffff,
        0,
        new T.OctahedronGeometry(1),
      );
      part(
        0xffffff,
        0,
        0,
        0.5,
        0.08,
        0.5,
        0,
        undefined,
        0,
        new T.OctahedronGeometry(1),
      );
      break;
    case "coin":
      part(gold, 0, 0, 0.72, 0.72, 0.18);
      part(0xfff491, 0, 0, 0.18, 0.45, 0.08, 0, undefined, 0.08);
      break;
    case "wood":
      for (let j = -1; j <= 1; j++) {
        part(
          j === 0 ? 0xae5623 : 0xd47e37,
          0,
          j * 0.31,
          1.12,
          0.3,
          0.88,
          0,
          0xffca7c,
          0,
          box(),
        );
        part(
          0x85361b,
          0,
          j * 0.31 + 0.05,
          1,
          0.028,
          0.02,
          0,
          undefined,
          0.44,
          box(),
        );
      }
      break;
    case "chocolate":
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++)
          part(
            0x6a291e,
            j * 0.35,
            k * 0.29,
            0.34,
            0.28,
            0.47,
            0,
            0xd48c44,
            0,
            box(),
          );
      break;
    default: {
      const c =
        kind === "soap" ? 0x52def3 : kind === "jelly" ? 0xb138ff : 0xffc210;
      part(
        c,
        0,
        0,
        1,
        0.9,
        0.9,
        0,
        kind === "jelly" ? 0xff77ed : 0xffedac,
        0,
        box(),
      );
      for (const x of [-0.23, 0.2])
        part(
          kind === "cheese" ? 0xe58000 : 0xffffff,
          x,
          x * 0.7,
          0.21,
          0.2,
          0.05,
          0,
          undefined,
          0.45,
        );
    }
  }
  return b.bake();
}
export function blade(id: number) {
  const b = new Batch(),
    c = colors[id];
  const shape = new T.Shape();
  shape.moveTo(0, 0.146);
  shape.lineTo(0.85, 0.04);
  shape.quadraticCurveTo(0.7, -0.13, 0.42, -0.13);
  shape.lineTo(0, -0.13);
  shape.closePath();
  b.add(
    new T.ExtrudeGeometry(shape, {
      depth: 0.064,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 2,
    }),
    c,
    0,
    0,
    -0.032,
    1,
    1,
    1,
  );
  b.add(box(), 0xfaffff, 0.26, -0.106, 0, 0.54, 0.045, 0.106);
  b.add(box(), id === 7 ? 0xff5041 : 0x143461, -0.32, 0, 0, 0.55, 0.215, 0.19);
  for (let j = 0; j < 5; j++)
    b.add(
      box(),
      id === 6
        ? [0xff4568, 0xffcb00, 0x18ffab, 0x00cdff, 0xfa71ff][j]
        : id === 0
          ? 0x16bfff
          : c,
      -0.52 + j * 0.096,
      0,
      0,
      0.042,
      0.221,
      0.2,
      -0.19,
    );
  for (const x of [-0.59, 0])
    b.add(
      box(),
      id === 3 ? 0xffffff : gold,
      x,
      0,
      0,
      0.075,
      x === 0 ? 0.35 : 0.25,
      0.24,
    );
  b.add(box(), 0x019aff, 0.27, 0.035, 0, 0.42, 0.038, 0.107, -0.1);
  return b.bake();
}
export function island() {
  const b = new Batch();
  b.add(ball(), 0x5fc94a, 0, 0, 0, 10, 3, 8);
  b.add(new T.ConeGeometry(0.5, 1, 9), 0x716598, 0, -2.65, 0, 9, 5, 7, Math.PI);
  for (let j = -1; j <= 1; j++) {
    b.add(box(), 0x924737, j * 2, 1.65, 0, 0.39, 1.65, 0.39);
    for (let k = 0; k < 3; k++)
      b.add(
        new T.ConeGeometry(0.5, 1, 10),
        [0x077d62, 0x11ac65, 0x67d95a][k],
        j * 2,
        2.53 + k * 0.69 + (j === 0 ? 0.68 : 0),
        0,
        2 - k * 0.35,
        2.2,
        2 - k * 0.35,
      );
  }
  return b.bake();
}
export function mountain() {
  const b = new Batch();
  for (const j of [-1, 0, 1]) {
    const height = 20 + Math.cos(j * 2 + 1) * 4;
    b.add(
      new T.CapsuleGeometry(0.5, 0.54, 8, 22),
      0x669aba,
      j * 11,
      -2,
      0,
      13,
      height * 0.74,
      13,
    );
    b.add(
      ball(),
      0xe5f9ff,
      j * 11,
      height * 0.46 - 2,
      0,
      12.6,
      height * 0.31,
      12.6,
    );
  }
  return b.bake();
}
