import { Sky } from "./sky";
import { useUI, sim } from "./client";
import * as T from "three";
import { Alpine } from "./alpine";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { rocks, type P } from "./game";
export { Explorer, colors } from "./explorer";
const bounds = rocks.map(
  (b) =>
    new T.Box3(
      new T.Vector3(b.x - b.w / 2 - 0.15, -30, b.z - b.d / 2 - 0.15),
      new T.Vector3(b.x + b.w / 2 + 0.15, b.y + 0.14, b.z + b.d / 2 + 0.15),
    ),
);
export function World({
  menu,
  follow,
  view,
}: {
  menu: boolean;
  follow: P;
  view: number[];
}) {
  const focus = useRef(new T.Vector3()),
    last = useRef(""),
    impact = useRef(0),
    victory = useRef(0);
  useFrame(({ camera, clock }, dt) => {
    const t = clock.elapsedTime;
    if (menu) {
      camera.position.set(
        0.19 * Math.sin(t * 0.4),
        1.58,
        Math.max(6, 10.6 / (camera as T.PerspectiveCamera).aspect),
      );
      camera.lookAt(0, 1.26, 0);
      last.current = "";
      victory.current = 0;
      return;
    }
    const [yaw, h, zoom] = view;
    const end = follow.state === "win";
    victory.current = T.MathUtils.damp(victory.current, end ? 1 : 0, 1.65, dt);
    const v = victory.current;
    const a = yaw * (1 - v) + v * -0.19;
    const target = focus.current;
    const to = new T.Vector3(
      follow.x - v * 1.38,
      follow.y + 1.66 + (follow.grip ? 0.34 : 0) - v * 0.58,
      follow.z,
    );
    if (!last.current || target.distanceTo(to) > 11) target.copy(to);
    else target.lerp(to, 1 - Math.exp(-14 * dt));
    if (last.current === "fall" && follow.ground && useUI.getState().shake)
      impact.current = 0.085;
    if (sim.shake && useUI.getState().shake)
      impact.current = Math.max(impact.current, sim.shake);
    sim.shake = 0;
    last.current = follow.state;
    impact.current *= Math.exp(-12 * dt);
    const offset = new T.Vector3(
      Math.sin(a),
      h * (1 - v) + 0.083 * v,
      Math.cos(a),
    )
      .normalize()
      .multiplyScalar(zoom * (1 - v) + 6.5 * v);
    // Keep a shoulder-width buffer around the sight line. Near a wall, sweep
    // toward its tangent instead of pushing the camera inside the helmet.
    const dir = new T.Vector3(),
      hit = new T.Vector3(),
      ray = new T.Ray(target, dir);
    function clearance(angle: number) {
      dir
        .set(Math.sin(angle), h * (1 - v) + 0.083 * v, Math.cos(angle))
        .normalize();
      let distance = offset.length();
      for (const box of bounds) {
        if (ray.intersectBox(box, hit))
          distance = Math.min(distance, hit.distanceTo(target) - 0.25);
      }
      return distance;
    }
    let distance = clearance(a),
      adjusted = a;
    if (distance < 4 && v < 0.01) {
      const sign = Math.sin(a) < 0 ? -1 : 1;
      for (let i = 1; i <= 36; i++) {
        const candidate = a - (sign * i * Math.PI) / 36,
          d = clearance(candidate);
        if (d > distance) {
          adjusted = candidate;
          distance = d;
        }
        if (distance >= 4) break;
      }
      view[0] = adjusted;
    }
    offset
      .set(Math.sin(adjusted), h * (1 - v) + 0.083 * v, Math.cos(adjusted))
      .setLength(Math.max(0.33, distance));
    camera.position.copy(target).add(offset);
    camera.position.y += Math.sin(t * 78) * impact.current;
    camera.lookAt(target);
  });
  return (
    <>
      <Sky menu={menu} p={follow} />
      <Alpine menu={menu} />
    </>
  );
}
