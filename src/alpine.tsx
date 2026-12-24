import * as T from "three";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { rocks } from "./game";
import { useUI } from "./client";

type V = [number, number, number];
const tau = Math.PI * 2;
function rng(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
class Batch {
  positions: number[] = [];
  rgb: number[] = [];
  uv: number[] = [];
  tri(a: V, b: V, c: V, color: T.Color, side = false) {
    const normal = new T.Vector3(...b)
      .sub(new T.Vector3(...a))
      .cross(new T.Vector3(...c).sub(new T.Vector3(...a)));
    const axis =
      Math.abs(normal.y) > Math.max(Math.abs(normal.x), Math.abs(normal.z))
        ? 1
        : Math.abs(normal.x) > Math.abs(normal.z)
          ? 0
          : 2;
    for (const [x, y, z] of [a, b, c]) {
      this.positions.push(x, y, z);
      this.rgb.push(color.r, color.g, color.b);
      this.uv.push((axis === 0 ? z : x) / 3, (axis === 1 ? z : y) / 3);
    }
  }
  quad(a: V, b: V, c: V, d: V, col: T.Color, side = false) {
    this.tri(a, b, c, col, side);
    this.tri(a, c, d, col, side);
  }
  geo() {
    const g = new T.BufferGeometry();
    for (const [name, data, n] of [
      ["position", this.positions, 3],
      ["color", this.rgb, 3],
      ["uv", this.uv, 2],
    ] as const)
      g.setAttribute(name, new T.Float32BufferAttribute(data, n));
    g.computeVertexNormals();
    return g;
  }
}
function grain(size: number) {
  const r = rng(839),
    data = new Uint8Array(size * size * 4);
  for (let n = 4; n <= size; n *= 2) {
    const a = Array.from({ length: n * n }, () => r() - 0.5);
    const at = (x: number, y: number) => a[(y % n) * n + (x % n)];
    for (let i = 0; i < size * size; i++) {
      const u = ((i % size) * n) / size,
        v = (Math.floor(i / size) * n) / size,
        x = u | 0,
        y = v | 0;
      const value = T.MathUtils.lerp(
        T.MathUtils.lerp(at(x, y), at(x + 1, y), u - x),
        T.MathUtils.lerp(at(x, y + 1), at(x + 1, y + 1), u - x),
        v - y,
      );
      const h = T.MathUtils.clamp(
        (n === 4 ? 185 : data[i * 4]) + value * (n === size ? 65 : 39),
        60,
        255,
      );
      data.set([h, h, h, 255], 4 * i);
    }
  }
  const t = new T.DataTexture(data, size, size);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.generateMipmaps = true;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
function foliage(pine: boolean, detail: number) {
  const r = rng(329),
    g = new Batch();
  if (pine) {
    for (let i = 0; i < 8; i++) {
      const point = (j: number, h: number): V => [
        Math.cos((j * tau) / 8) * (0.034 - 0.025 * h),
        h,
        Math.sin((j * tau) / 8) * (0.034 - 0.025 * h),
      ];
      g.quad(
        point(i, 0),
        point(i, 0.95),
        point(i + 1, 0.95),
        point(i + 1, 0),
        new T.Color("#654538"),
        true,
      );
    }
    for (let j = 0; j < 7 + detail * 2; j++) {
      const f = j / (6 + detail * 2),
        y = 0.19 + f * 0.75;
      for (let k = 0; k < 8; k++) {
        const a = (k * tau) / 8 + j * 1.9 + r() * 0.34,
          l = (0.26 - 0.215 * f) * (0.66 + r() * 0.54);
        const pt = (u: number, h: number, w: number): V => [
          l * (u * Math.cos(a) - w * Math.sin(a)),
          y + h * (1 - 0.52 * f),
          l * (u * Math.sin(a) + w * Math.cos(a)),
        ];
        const c = new T.Color("#124444").lerp(
          new T.Color("#659648"),
          f * 0.6 + r() * 0.23,
        );
        for (let m = -1; m <= 1; m++) {
          const tip = pt(0.82 + r() * 0.26, -0.04 + r() * 0.09, m * 0.24);
          g.tri(pt(0, 0.085, 0), pt(0.54, 0.072, m * 0.22), tip, c);
          g.tri(
            pt(0, 0.085, 0),
            tip,
            pt(0.42, -0.045, m * 0.28 + 0.2),
            c.clone().multiplyScalar(0.63),
          );
        }
      }
    }
  } else
    for (let i = 0; i < 11; i++) {
      const x = (r() - 0.5) * 0.17,
        z = (r() - 0.5) * 0.17,
        a = r() * tau;
      g.tri(
        [x, 0, z],
        [x + 0.039, 0, z + 0.026],
        [x + Math.cos(a) * 0.11, 0.08 + r() * 0.23, z + Math.sin(a) * 0.12],
        new T.Color(r() < 0.5 ? "#a7bd43" : "#58833b"),
      );
    }
  return g.geo();
}
function build(menu: boolean, quality: string) {
  const r = rng(187),
    detail = quality === "Low" ? 0 : quality === "High" ? 2 : 1;
  const g = new Batch(),
    trees: T.Matrix4[] = [],
    grass: T.Matrix4[] = [];
  function plant(arr: T.Matrix4[], x: number, y: number, z: number, s: number) {
    arr.push(
      new T.Matrix4()
        .makeRotationY(r() * tau)
        .scale(new T.Vector3(s, s, s))
        .setPosition(x, y, z),
    );
  }
  function stone(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
  ) {
    const col = new T.Color(c),
      n = 7,
      angle = r() * tau;
    const ring = (level: number, size: number) =>
      Array.from({ length: n }, (_, i): V => {
        const a = (i * tau) / n + angle,
          rad = size * (0.78 + r() * 0.33);
        return [
          x + Math.cos(a) * rad * w,
          y + (level + r() * 0.15) * h,
          z + Math.sin(a) * rad * d,
        ];
      });
    let prev = ring(-0.97, 0.66);
    for (const next of [ring(-0.35, 1), ring(0.48, 0.88), ring(0.84, 0.55)]) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        g.quad(
          prev[i],
          next[i],
          next[j],
          prev[j],
          col.clone().multiplyScalar(0.7 + r() * 0.48),
          true,
        );
      }
      prev = next;
    }
    for (let i = 0; i < n; i++)
      g.tri(prev[i], [x, y + h, z], prev[(i + 1) % n], col);
  }
  function shelf(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    kind: string,
  ) {
    const front = z + d / 2,
      left = x - w / 2;
    const nx = Math.ceil(w * 3),
      nz = Math.ceil(d * 3);
    const path = (u: number, v: number) =>
      Math.abs(u - (menu ? 1.9 : w > 10 ? -4 : x) - 0.36 * Math.sin(v * 1.5));
    const field = (i: number, j: number): V => {
      const a = left + (w * i) / nx,
        b = front - (d * j) / nz;
      return [
        a,
        y + 0.023 * Math.sin(a * 7 + b * 5),
        b + (j === 0 ? 0.09 * Math.sin(4 * a) : 0),
      ];
    };
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = field(i, j),
          b = field(i + 1, j),
          c = field(i + 1, j + 1),
          e = field(i, j + 1);
        const f = T.MathUtils.clamp(
          (path(a[0], a[2]) - 0.34) * 1.6 + r() * 0.54,
          0,
          1,
        );
        const col =
          kind === "ice"
            ? new T.Color("#99deec")
            : new T.Color("#d7ab75").lerp(new T.Color("#8aaf42"), f);
        g.quad(a, b, c, e, col.multiplyScalar(0.87 + r() * 0.27));
        if (kind !== "ice" && r() < f * (0.25 + 0.3 * detail)) {
          const u = a[0] + 0.15,
            v = a[2] - 0.15;
          plant(grass, u, y - 0.022, v, 0.46 + r() * 0.69);
          if (r() < 0.11) {
            const flower =
              r() < 0.5 ? "#fff6e8" : r() < 0.5 ? "#f8b336" : "#9674dd";
            for (let l = 0; l < 3; l++)
              g.tri(
                [u - 0.035, y + 0.16, v],
                [u + 0.04, y + 0.16, v],
                [u + r() * 0.08, y + 0.24, v + 0.04 * l],
                new T.Color(flower),
              );
          }
        } else if (r() < 0.055)
          stone(a[0], y, a[2], 0.09, 0.044, 0.065, "#94836a");
      }
    // Split each face into offset, dipping strata. Only the top few metres have hand-scale detail.
    for (let side = 0; side < 4; side++) {
      const length = side % 2 ? d : w;
      const point = (u: number, h: number, depth: number): V => {
        const wave =
          Math.min(1, h * 2) *
          (0.26 * Math.sin(u * 1.3 + y) + 0.12 * Math.sin(4 * u - h * 0.3));
        const yy = y - h + wave + 0.14 * Math.sin(2 * u + h) * Math.min(1, h);
        const bevel = 0.36 * Math.max(0, 1 - Math.min(u, length - u) / 0.47);
        u +=
          Math.min(u, length - u, 1) *
          (0.19 * Math.sin(h * 1.92 + u * 0.5) + 0.13 * Math.sin(h * 4 + u));
        const v = depth - bevel;
        return side === 0
          ? [left + u, yy, front + v]
          : side === 1
            ? [left + w + v, yy, front - u]
            : side === 2
              ? [left + w - u, yy, front - d - v]
              : [left - v, yy, front - d + u];
      };
      let h = 0;
      while (h < y + 31) {
        const next = h === 0 ? 0.23 : h > 9 ? h + 9 : h + 0.34 + r() * 1.54;
        let u = 0;
        while (u < length) {
          const end = Math.min(length, u + 0.47 + r() * (h > 9 ? 4 : 2.4));
          const col = new T.Color(
            h === 0
              ? "#688438"
              : r() < 0.22
                ? "#675b59"
                : r() < 0.4
                  ? "#89786b"
                  : "#766b68",
          ).multiplyScalar(0.81 + r() * 0.32);
          const mid = (h + next) / 2;
          const ring = [
            [u, h],
            [u, mid],
            [u, next],
            [end, next],
            [end, mid],
            [end, h],
          ];
          const center = point((u + end) / 2, mid, 0.025 + r() * 0.125);
          const inner = ring.map(([a, b]) =>
            point(
              T.MathUtils.lerp(a, (u + end) / 2, r() * 0.14),
              T.MathUtils.lerp(b, mid, 0.09 + r() * 0.18),
              0.02 + r() * 0.082,
            ),
          );
          for (let t = 0; t < 6; t++) {
            const q = (t + 1) % 6;
            g.tri(
              inner[t],
              inner[q],
              center,
              col.clone().multiplyScalar(0.87 + 0.23 * r()),
              true,
            );
            g.quad(
              point(ring[t][0], ring[t][1], -0.061),
              point(ring[q][0], ring[q][1], -0.061),
              inner[q],
              inner[t],
              col.clone().multiplyScalar(t === 5 ? 1.36 : 0.62),
              true,
            );
          }
          if (side === 0 && h < 7) {
            const a = left + u + r() * (end - u);
            stone(
              a,
              y - h - 0.06,
              front + 0.05,
              0.15 + r() * 0.33,
              0.055 + r() * 0.12,
              0.105,
              h === 0 || r() < 0.24 ? "#80953e" : "#b8a088",
            );
          }
          u = end;
        }
        h = next;
      }
    }
    if (w >= 6 && !menu) {
      for (let i = 0; i < 6; i++)
        stone(
          left + 0.15 + r() * 0.32,
          y,
          z + r() * d * 0.38,
          0.18 + r() * 0.42,
          0.11 + r() * 0.33,
          0.32,
          "#7d7964",
        );
      if (w > 10 || r() < 0.45)
        plant(trees, left + 0.21, y, z - 0.71, 2.1 + r() * 1.82);
    }
  }
  if (!menu) {
    // Stitched bivouac at the trailhead, facing camp.
    for (const [x, z] of [
      [-7.35, -1.35],
      [6.9, 1.2],
    ]) {
      const peak: V = [x, 1.55, z + 1],
        back: V = [x, 1.55, z - 1.32];
      for (const n of [-1, 1]) {
        const foot: V = [x + n * 1.27, 0, z + 1];
        g.quad(
          peak,
          foot,
          [x + n * 1.27, 0, z - 1.32],
          back,
          new T.Color(n < 0 ? "#ef6e21" : "#ffae31"),
        );
        g.tri(peak, foot, [x + n * 0.58, 0, z + 1], new T.Color("#ffa52a"));
        g.tri(
          peak,
          [x + n * 0.58, 0, z + 1],
          [x, 0, z + 1],
          new T.Color("#402c2b"),
        );
      }
      for (let j = 0; j < 10; j++)
        stone(
          x + Math.cos(j * 0.628) * 0.49,
          0.07,
          z + 2.27 + Math.sin(j * 0.628) * 0.39,
          0.18,
          0.13,
          0.156,
          "#716452",
        );
    }
    for (let i = 0; i < 20; i++) {
      const z = -5 * i - 4;
      for (const side of [-1, 1])
        stone(
          side * (10 + r() * 2),
          -z * 0.86 - 7,
          z,
          2 + r(),
          5 + r() * 5,
          4,
          "#675e58",
        );
    }
    for (let i = 0; i < 13; i++) {
      const a = (i * Math.PI) / 12;
      stone(
        13 + 4 * Math.cos(a),
        31 + 5 * Math.sin(a),
        -37,
        1.4,
        1.8,
        1.5,
        "#74685d",
      );
    }
  }
  if (menu) shelf(0, 0, 0, 14, 8, "stone");
  else for (const b of rocks) shelf(b.x, b.y, b.z, b.w, b.d, b.kind);
  // Craggy snow line on ridged massifs.
  for (let i = 0; i < 52; i++) {
    const x = menu
        ? r() * 156 - 78
        : i < 14
          ? r() * 60 - 30
          : (i % 2 ? -1 : 1) * (28 + r() * 53),
      z = menu ? -26 - r() * 58 : i < 14 ? -117 - r() * 28 : 32 - r() * 195;
    const peak = menu ? 2 + r() * 12 : i < 14 ? 80 + r() * 16 : r() * 102,
      w = 11 + r() * 19;
    const n = 24,
      phase = r() * tau;
    const at = (j: number, k: number): V => {
      const a = (j * tau) / n,
        f = k / 11,
        rad =
          (0.023 + Math.pow(f, 0.79)) *
          w *
          (1 + 0.24 * Math.sin(5 * a + phase) + 0.12 * Math.cos(9 * a));
      return [
        x + (k === 0 ? 0 : rad * Math.cos(a)) + f * 7,
        peak -
          f * 49 +
          Math.min(f * 12, 1) * Math.sin(a * 3 + k * 0.4) * 2.92 +
          (k === 0 ? 0 : Math.sin(a * 8 + phase) * 1.15),
        z + (k === 0 ? 0 : rad * Math.sin(a)),
      ];
    };
    for (let j = 0; j < n; j++)
      for (let k = 0; k < 11; k++) {
        const c =
          k < 1.4 + Math.sin(j * 5) * 0.83
            ? "#fffcf2"
            : k < 5
              ? "#52627a"
              : "#254c53";
        g.quad(
          at(j, k),
          at(j + 1, k),
          at(j + 1, k + 1),
          at(j, k + 1),
          new T.Color(c).multiplyScalar(0.7 + 0.55 * r()),
          true,
        );
      }
  }
  for (let i = 0; i < (menu ? 22 : 70); i++) {
    const x = menu ? r() * 34 - 17 : (i % 2 ? -1 : 1) * (14 + r() * 8),
      z = menu ? -6 - r() * 12 : 9 - r() * 119;
    const y = menu ? -5 - r() * 5 : -z * 0.8 - 6 - r() * 10;
    stone(x, y - 13, z, menu ? 5 : 5.6, 14, 7, "#475955");
    for (let k = 0; k < 4 + detail * 3; k++)
      plant(
        trees,
        x + (r() - 0.5) * 5,
        y - 2,
        z + (r() - 0.5) * 5,
        3 + r() * 5,
      );
  }
  if (menu)
    for (const n of [-1, 1]) {
      plant(trees, n * 5.4, 0, -1.9, 5.7);
      for (let j = 0; j < 10; j++)
        stone(
          n * (3.8 + r() * 2),
          0,
          -1 + r() * 2,
          0.35 + r() * 0.5,
          r() * 0.66,
          0.53,
          "#646868",
        );
    }
  return { land: g.geo(), trees, grass, detail, texture: grain(128 << detail) };
}
function Grove({
  matrices,
  pine,
  distant = false,
  detail,
}: {
  matrices: T.Matrix4[];
  pine: boolean;
  distant?: boolean;
  detail: number;
}) {
  const ref = useRef<T.InstancedMesh>(null!);
  const geometry = useMemo(
    () => foliage(pine, distant ? -2 : detail),
    [pine, detail, distant],
  );
  const wind = useMemo(() => ({ value: 0 }), []);
  useEffect(() => {
    const m = ref.current;
    matrices.forEach((v, i) => m.setMatrixAt(i, v));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    return () => geometry.dispose();
  }, [matrices, geometry]);
  const anchor = useMemo(
    () => new T.Vector3(Infinity, 0, 0),
    [matrices, detail],
  );
  useFrame(({ clock, camera }) => {
    wind.value = clock.elapsedTime;
    if (camera.position.distanceToSquared(anchor) < 2.25) return;
    anchor.copy(camera.position);
    const m = ref.current,
      center = new T.Vector3();
    let count = 0;
    const radius = 16 + detail * 8;
    for (const transform of matrices) {
      const distance = center
        .setFromMatrixPosition(transform)
        .distanceTo(anchor);
      if (
        (distance <= radius && !distant) ||
        (distance > radius && distant && distance < 78)
      )
        m.setMatrixAt(count++, transform);
    }
    m.count = count;
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined, matrices.length]}
      castShadow={pine && detail > 0 && !distant}
      receiveShadow
    >
      <meshStandardMaterial
        side={T.DoubleSide}
        vertexColors
        onBeforeCompile={(shader) => {
          shader.uniforms.wind = wind;
          shader.vertexShader =
            "uniform float wind;\n" +
            shader.vertexShader.replace(
              "#include <begin_vertex>",
              "#include <begin_vertex>\n transformed.x+=position.y*.045*sin(wind*1.6+instanceMatrix[3].x+instanceMatrix[3].z);",
            );
        }}
      />
    </instancedMesh>
  );
}
export function Alpine({ menu }: { menu: boolean }) {
  const q = useUI((s) => s.quality);
  const m = useMemo(() => build(menu, q), [menu, q]);
  useEffect(
    () => () => {
      m.land.dispose();
      m.texture.dispose();
    },
    [m],
  );
  return (
    <>
      <mesh geometry={m.land} receiveShadow>
        <meshStandardMaterial
          side={T.DoubleSide}
          vertexColors
          map={m.texture}
          roughnessMap={m.texture}
          bumpMap={m.texture}
          bumpScale={0.028}
        />
      </mesh>
      <Grove matrices={m.trees} pine detail={m.detail} />
      <Grove matrices={m.trees} pine distant detail={m.detail} />
      <Grove matrices={m.grass} pine={false} detail={m.detail} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -17, -50]}>
        <planeGeometry args={[350, 350]} />
        <meshStandardMaterial color="#358f98" />
      </mesh>
    </>
  );
}
