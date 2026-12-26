import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useMemo, useRef, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { useUI } from "./client";
import { rocks, type P } from "./game";
import { hazeMap } from "./sky";
export const colors = ["#ed4923", "#139b92", "#ffac19", "#7961d9"];
type Vec = [number, number, number];
const ink = "#182539",
  cream = "#ffefca",
  leather = "#703e2d",
  gold = "#ffb936";
function outfit(id: number) {
  const jacket = colors[id],
    trim = [gold, "#e9dfbf", "#357581", "#f09398"][id],
    hair = ["#522b23", "#251928", "#952f1f", "#302243"][id];
  const skin = ["#ffb282", "#aa6043", "#ffcc9a", "#de9169"][id];
  const parts: T.BufferGeometry[] = [];
  function paint(g: T.BufferGeometry, color: string) {
    const a = g.index ? g.toNonIndexed() : g;
    a.deleteAttribute("uv");
    const arr = new Float32Array(a.attributes.position.count * 3),
      c = new T.Color(color);
    for (let i = 0; i < arr.length; i += 3) c.toArray(arr, i);
    a.setAttribute("color", new T.BufferAttribute(arr, 3));
    parts.push(a);
  }
  function shape(c: string, p: Vec, s: Vec, power = 0.58, tilt = 0) {
    const g = new T.SphereGeometry(1, 18, 12),
      a = g.attributes.position;
    const round = (v: number) =>
      Math.sign(v) * Math.pow(Math.abs(v) < 1e-6 ? 0 : Math.abs(v), power);
    for (let i = 0; i < a.count; i++)
      a.setXYZ(i, round(a.getX(i)), round(a.getY(i)), round(a.getZ(i)));
    g.scale(...s)
      .rotateZ(tilt)
      .translate(...p);
    g.computeVertexNormals();
    paint(g, c);
  }
  function cord(c: string, pts: Vec[], thickness = 0.012) {
    paint(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(pts.map((a) => new T.Vector3(...a))),
        pts.length * 3,
        thickness,
        6,
      ),
      c,
    );
  }
  function done() {
    const g = mergeGeometries(parts);
    parts.length = 0;
    return g;
  }
  // Quilted jacket, zip, storm flap and harness
  shape(ink, [0, 0.51, 0], [0.314, 0.111, 0.21]);
  for (let i = 0; i < 3; i++)
    shape(jacket, [0, 0.61 + i * 0.147, 0], [0.32 - i * 0.009, 0.122, 0.242]);
  shape(trim, [0, 1.027, 0], [0.36, 0.091, 0.306]);
  shape(ink, [0, 0.78, 0.245], [0.013, 0.216, 0.012]);
  shape(cream, [0, 0.89, 0.27], [0.024, 0.045, 0.012]);
  for (const n of [-1, 1]) {
    cord(
      ink,
      [
        [n * 0.21, 0.49, 0.21],
        [n * 0.24, 0.85, 0.228],
        [n * 0.261, 1.022, 0],
        [n * 0.23, 0.83, -0.22],
      ],
      0.042,
    );
    shape("#aebcc2", [n * 0.235, 0.73, 0.265], [0.055, 0.049, 0.012]);
    shape(ink, [n * 0.235, 0.73, 0.278], [0.032, 0.024, 0.009]);
    cord(leather, [
      [n * 0.07, 0.58, 0.246],
      [n * 0.16, 0.632, 0.248],
      [n * 0.202, 0.676, 0.237],
    ]);
  }
  const torso = done();
  shape("#233448", [0, 0.78, -0.335], [0.347, 0.362, 0.181], 0.39);
  shape(
    id === 2 ? "#2e7477" : "#92543b",
    [0, 0.75, -0.398],
    [0.31, 0.302, 0.163],
    0.38,
  );
  shape("#b77043", [0, 0.684, -0.568], [0.242, 0.142, 0.049], 0.35);
  shape(leather, [0, 0.79, -0.604], [0.24, 0.046, 0.024]);
  shape(gold, [0, 0.75, -0.628], [0.046, 0.055, 0.017]);
  shape(trim, [0, 1.084, -0.412], [0.431, 0.113, 0.123], 0.68);
  for (const n of [-1, 1]) {
    shape(ink, [n * 0.238, 1.084, -0.413], [0.036, 0.121, 0.131]);
    shape(leather, [n * 0.21, 0.894, -0.56], [0.038, 0.11, 0.018]);
    shape(cream, [n * 0.21, 0.862, -0.584], [0.043, 0.035, 0.009]);
  }
  for (let i = 0; i < 4; i++)
    cord(
      i % 2 ? "#ffc455" : "#e78220",
      Array.from({ length: 21 }, (_, j) => [
        0.3 + i * 0.016 + 0.088 * Math.cos(j * 0.314),
        0.768 + 0.21 * Math.sin(j * 0.314),
        -0.52 + 0.044 * Math.cos(j * 0.314),
      ]),
      0.018,
    );
  shape("#4e8a97", [-0.362, 0.76, -0.397], [0.074, 0.191, 0.087]);
  shape(ink, [-0.362, 0.971, -0.397], [0.058, 0.04, 0.061]);
  const pack = done();
  shape(hair, [0, 0.313, -0.047], [0.477, 0.424, 0.424], 0.83);
  shape(skin, [0, 0.28, 0.121], [0.422, 0.363, 0.357], 0.79);
  for (const n of [-1, 1]) {
    shape(skin, [n * 0.43, 0.24, 0.07], [0.075, 0.099, 0.066]);
    shape(
      hair,
      [n * 0.387, 0.422, 0.252],
      [0.077, 0.141, 0.065],
      0.8,
      n * 0.18,
    );
    shape("#331b24", [n * 0.163, 0.275, 0.47], [0.047, 0.073, 0.022], 0.83);
    shape("#fffaf3", [n * 0.163 - 0.009, 0.301, 0.49], [0.015, 0.019, 0.007]);
    shape("#ee826c", [n * 0.258, 0.184, 0.424], [0.064, 0.028, 0.024], 0.92);
    shape(
      hair,
      [n * 0.164, 0.389, 0.456],
      [0.067, 0.016, 0.012],
      0.71,
      n * (id === 1 ? -0.19 : 0.12),
    );
    for (let k = 0; k < 3; k++)
      shape(
        "#ae5744",
        [n * (0.232 + 0.029 * k), 0.198 + 0.014 * (k % 2), 0.454 - 0.011 * k],
        [0.007, 0.008, 0.008],
      );
  }
  shape("#ee9065", [0, 0.212, 0.476], [0.031, 0.023, 0.026]);
  cord(
    "#662f2d",
    [
      [-0.069, 0.154, 0.461],
      [0, 0.126, 0.46],
      [0.075, 0.164, 0.461],
    ],
    0.012,
  );
  for (let j = 0; j < 5; j++)
    shape(
      hair,
      [(j - 2) * 0.139, 0.506 + 0.035 * Math.sin(j), 0.376],
      [0.121, 0.081, 0.067],
      0.86,
      -0.37,
    );
  if (id === 0) {
    shape(jacket, [0, 0.654, -0.014], [0.53, 0.274, 0.482], 0.77);
    shape("#bf391f", [0, 0.551, 0], [0.553, 0.054, 0.51]);
    shape(ink, [0, 0.669, 0], [0.538, 0.066, 0.49]);
    shape("#e4ae5b", [0, 0.66, 0.488], [0.155, 0.124, 0.064]);
    shape(ink, [0, 0.66, 0.53], [0.123, 0.103, 0.041]);
    shape("#fff6c6", [0, 0.66, 0.565], [0.085, 0.075, 0.027]);
    for (const n of [-1, 1])
      for (let j = 0; j < 3; j++)
        shape(
          "#862b21",
          [n * (0.287 + j * 0.054), 0.765, 0.39 - 0.052 * j],
          [0.018, 0.039, 0.017],
          0.48,
          n * 0.42,
        );
  } else if (id === 1) {
    shape("#256061", [0, 0.638, 0], [0.485, 0.229, 0.433]);
    shape("#199c94", [0, 0.547, 0.059], [0.644, 0.057, 0.642]);
    shape("#e7ab53", [0, 0.631, 0], [0.492, 0.048, 0.449]);
    cord(cream, [
      [-0.5, 0.532, 0.01],
      [-0.435, 0.088, 0.24],
      [0, -0.047, 0.31],
      [0.435, 0.088, 0.24],
      [0.5, 0.532, 0.01],
    ]);
  } else if (id === 2) {
    shape(jacket, [0, 0.657, 0], [0.489, 0.312, 0.457], 0.74);
    shape(trim, [0, 0.541, 0], [0.53, 0.095, 0.477]);
    shape(cream, [0, 1.005, 0], [0.132, 0.127, 0.124], 0.95);
    for (let k = -9; k <= 9; k++)
      shape(
        "#518c93",
        [Math.sin(k * 0.16) * 0.536, 0.54, Math.cos(k * 0.16) * 0.499],
        [0.012, 0.072, 0.01],
      );
    for (const n of [-1, 1])
      for (let j = 0; j < 5; j++)
        shape(
          hair,
          [n * (0.41 + 0.036 * (j % 2)), 0.188 - j * 0.083, 0.177],
          [0.071, 0.082, 0.059],
        );
  } else {
    shape(jacket, [0, 0.621, 0], [0.524, 0.25, 0.476]);
    for (const n of [-1, 1]) {
      shape(trim, [n * 0.197, 0.592, 0.438], [0.206, 0.129, 0.07]);
      shape("#20304b", [n * 0.197, 0.592, 0.466], [0.175, 0.101, 0.061]);
      shape(
        "#73d7dd",
        [n * 0.197, 0.601, 0.517],
        [0.119, 0.042, 0.018],
        0.66,
        -0.27,
      );
      shape(hair, [n * 0.457, 0.31, -0.205], [0.155, 0.215, 0.151]);
    }
  }
  const head = done();
  shape(jacket, [0, -0.174, 0], [0.111, 0.208, 0.117]);
  shape(trim, [0, -0.288, 0], [0.114, 0.038, 0.12]);
  shape(ink, [0, -0.416, 0.014], [0.116, 0.129, 0.129]);
  shape("#475065", [0, -0.441, 0.115], [0.091, 0.067, 0.038]);
  shape(leather, [0, -0.393, 0.125], [0.065, 0.073, 0.051]);
  const arm = done();
  shape("#253550", [0, -0.168, 0], [0.136, 0.205, 0.149]);
  shape("#a56841", [0, -0.323, 0.02], [0.139, 0.092, 0.15]);
  shape("#673924", [0, -0.405, 0.045], [0.144, 0.092, 0.194]);
  shape(ink, [0, -0.479, 0.051], [0.15, 0.039, 0.215], 0.35);
  shape("#483134", [0, -0.411, 0.179], [0.141, 0.069, 0.076]);
  for (let j = 0; j < 2; j++)
    shape(
      cream,
      [0, -0.32 - j * 0.041, 0.174 + j * 0.024],
      [0.085, 0.011, 0.013],
    );
  return [torso, pack, head, arm, done()];
}
function Name({ p }: { p: P }) {
  const ref = useRef<T.Sprite>(null!),
    help = ["fall", "hang"].includes(p.state);
  const map = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 384;
    c.height = 72;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#10223be0";
    ctx.roundRect(0, 0, 384, 72, 20);
    ctx.fill();
    ctx.fillStyle = colors[p.color];
    ctx.fillRect(8, 12, 8, 48);
    ctx.font = "bold 42px sans-serif";
    ctx.fillStyle = help ? "#ffd056" : "white";
    ctx.textAlign = "center";
    ctx.fillText((help ? "⚑ " : "") + p.name, 196, 51, 345);
    const m = new T.CanvasTexture(c);
    m.colorSpace = T.SRGBColorSpace;
    return m;
  }, [p.name, p.color, help]);
  useEffect(() => () => map.dispose(), [map]);
  useFrame(({ camera }) => {
    ref.current.material.opacity = T.MathUtils.clamp(
      (28 - camera.position.distanceTo(p)) / 12,
      0,
      1,
    );
  });
  return (
    <sprite
      ref={ref}
      position={[
        0,
        2.4 + sim.players.findIndex((q) => q.id === p.id) * 0.25,
        0,
      ]}
      scale={[1.39, 0.26, 1]}
    >
      <spriteMaterial map={map} transparent depthWrite={false} />
    </sprite>
  );
}
import { sim } from "./client";
export function Explorer({ p, menu = false }: { p: P; menu?: boolean }) {
  const me = useUI((s) => s.id);
  const model = useMemo(() => outfit(p.color), [p.color]);
  const shade = useMemo(hazeMap, []),
    material = useMemo(
      () => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }),
      [],
    );
  useEffect(() => () => model.forEach((g) => g.dispose()), [model]);
  useEffect(
    () => () => {
      shade.dispose();
      material.dispose();
    },
    [shade, material],
  );
  const root = useRef<T.Group>(null!),
    body = useRef<T.Group>(null!),
    phase = useRef(0),
    squash = useRef(0),
    last = useRef("");
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime + p.color,
      st = p.state;
    const a = root.current,
      b = body.current;
    const dist = a.position.distanceTo(p);
    if (menu || dist > 4.4 || !last.current) a.position.copy(p);
    else a.position.lerp(p, 1 - Math.exp(-(st === "saved" ? 5 : 29) * dt));
    // The rendered helmet projects beyond the physics radius.
    let gap = 1;
    if (!menu)
      for (const b of rocks) {
        const d = p.z - b.z - b.d / 2;
        if (d >= 0 && p.y + 1.14 < b.y && Math.abs(p.x - b.x) < b.w / 2 + 0.25)
          gap = Math.min(gap, d);
      }
    a.position.z = Math.max(
      a.position.z,
      p.z + Math.max(0, (p.grip ? 0.57 : 0.65) - gap),
    );
    const angle = st === "win" ? 0 : p.angle;
    a.rotation.y +=
      Math.atan2(
        Math.sin(angle - a.rotation.y),
        Math.cos(angle - a.rotation.y),
      ) * Math.min(1, dt * 17);
    const climbing = st === "climb" || st === "hang",
      walk = st === "walk" || st === "run";
    if (last.current === "fall" && p.ground) squash.current = 0.105;
    if (last.current === "climb" && p.ground) squash.current = 0.074;
    last.current = st;
    squash.current *= Math.exp(-9 * dt);
    phase.current += dt * (climbing ? 9 : st === "run" ? 16 : 11.5);
    const swing = Math.sin(phase.current),
      damp = (a: number, v: number) => T.MathUtils.damp(a, v, 19, dt);
    b.position.y = damp(
      b.position.y,
      0.012 * Math.sin(t * 3) +
        (walk
          ? 0.064 * Math.abs(swing)
          : st === "win"
            ? 0.31 * Math.abs(Math.sin(t * 5))
            : 0) -
        squash.current,
    );
    b.rotation.z = damp(b.rotation.z, st === "hit" ? 1.35 : 0);
    b.rotation.x = damp(
      b.rotation.x,
      climbing ? -0.079 : st === "run" ? 0.116 : st === "pull" ? 0.31 : 0,
    );
    b.children[1].rotation.x = damp(
      b.children[1].rotation.x,
      walk ? 0.042 * swing : 0,
    );
    b.children[2].rotation.y = damp(
      b.children[2].rotation.y,
      menu || st === "idle" ? 0.19 * Math.sin(t * 1.67) : 0,
    );
    b.children[2].rotation.x = damp(
      b.children[2].rotation.x,
      climbing ? -0.13 : menu ? 0.07 * Math.sin(t) : 0,
    );
    b.children.slice(3).forEach((limb, i) => {
      const n = i % 2 ? 1 : -1,
        arm = i < 2;
      let pitch = walk
          ? (arm ? 1 : -1) * swing * n * 0.81
          : 0.06 * Math.sin(t * 3) * n,
        roll = arm ? n * 0.13 : 0;
      if (climbing) {
        pitch = arm ? -2.45 : -0.41;
        limb.position.y = damp(
          limb.position.y,
          arm
            ? 1.11 + (st === "hang" ? 0 : n * swing * 0.22)
            : 0.64 - n * swing * 0.135,
        );
        limb.position.z = damp(limb.position.z, arm ? 0.29 : 0.115);
        roll = arm ? n * 0.69 : 0;
      } else {
        limb.position.y = damp(limb.position.y, arm ? 0.94 : 0.515);
        limb.position.z = damp(limb.position.z, 0);
        if (
          arm &&
          (["jump", "fall", "win", "saved"].includes(st) ||
            (menu && i === 0 && p.color === 0))
        )
          roll = n * (2.22 + 0.25 * Math.sin(6 * t));
        if (arm && st === "pull") pitch = -1.1 + 0.52 * Math.cos(t * 7);
        if (!arm && st === "jump") pitch = n * 0.55;
      }
      limb.rotation.x = damp(limb.rotation.x, pitch);
      limb.rotation.z = damp(limb.rotation.z, roll);
    });
  });
  return (
    <group ref={root}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.035, 0]}
        visible={menu || p.ground}
      >
        <planeGeometry args={[1.67, 1.13]} />
        <meshBasicMaterial
          map={shade}
          transparent
          depthWrite={false}
          opacity={0.72}
          color="#231b29"
        />
      </mesh>
      {!menu && p.id !== me && <Name p={p} />}
      <group ref={body}>
        {[0, 1, 2, 3, 3, 4, 4].map((j, i) => (
          <mesh
            key={i}
            geometry={model[j]}
            material={material}
            castShadow
            position={
              i === 2
                ? [0, 1.1, 0]
                : i >= 3
                  ? [
                      (i % 2 ? -1 : 1) * (i < 5 ? 0.35 : 0.158),
                      i < 5 ? 0.94 : 0.515,
                      0,
                    ]
                  : [0, 0, 0]
            }
          />
        ))}
      </group>
    </group>
  );
}
