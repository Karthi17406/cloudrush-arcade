import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { at, danger, type Boulder } from "./rockfall";
import { drinks } from "./game";
import { sim, useUI } from "./client";
import { Glow } from "./feedback";

function Falling({ b }: { b: Boulder }) {
  const ref = useRef<Group>(null!);
  useFrame(() => {
    const a = at(sim.stream, sim.t).find((x) => x.id === b.id) ?? b;
    ref.current.position.set(a.x, a.y, a.z);
    ref.current.rotation.set(a.spin, 0.35, a.id);
  });
  return (
    <group ref={ref} scale={b.r}>
      <mesh castShadow>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial flatShading color="#57453d" roughness={0.94} />
      </mesh>
      <mesh position={[0.38, 0.11, 0.1]} scale={[0.68, 0.79, 0.72]}>
        <dodecahedronGeometry />
        <meshStandardMaterial flatShading color="#855f48" />
      </mesh>
    </group>
  );
}
export function Hazards() {
  const { mode, t } = useUI(),
    time = mode === "practice" ? t % 60 : t;
  const p = sim.focus,
    warning = danger(p, sim.stream, time);
  return (
    <>
      {at(sim.stream, time).map(
        (b) =>
          Math.abs(b.z - p.z) < 29 && (
            <group key={b.id}>
              <Falling b={b} />
              {b.floor > -30 && (
                <group
                  position={[b.x, b.floor + 0.055, b.z]}
                  rotation={[-Math.PI / 2, 0, 0]}
                >
                  <mesh>
                    <circleGeometry args={[b.r * 1.28, 24]} />
                    <meshBasicMaterial
                      color="#190c07"
                      transparent
                      opacity={0.58}
                    />
                  </mesh>
                  <mesh>
                    <ringGeometry args={[b.r * 1.32, b.r * 1.47, 28]} />
                    <meshBasicMaterial color="#ff5528" />
                  </mesh>
                </group>
              )}
            </group>
          ),
      )}
      {warning && (
        <mesh
          position={[warning.x, p.y + 0.1, p.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={2}
        >
          <ringGeometry args={[warning.r + 0.18, warning.r + 0.26, 32]} />
          <meshBasicMaterial
            depthTest={false}
            transparent
            opacity={0.8}
            color="#ff6038"
          />
        </mesh>
      )}
      {drinks.map(
        (d, i) =>
          !(p.drinks & (1 << i)) &&
          Math.abs(p.z - d.z) < 28 && (
            <group
              key={"drink" + i}
              position={[d.x, d.y + 0.49 + 0.055 * Math.sin(time * 3), d.z]}
            >
              <group scale={[0.31, 0.58, 0.31]}>
                <Glow color="#86ff5b" />
              </group>
              <mesh castShadow>
                <cylinderGeometry args={[0.148, 0.141, 0.48, 18]} />
                <meshStandardMaterial color="#a8fb35" roughness={0.24} />
              </mesh>
              <mesh position={[0, 0.29, 0]}>
                <cylinderGeometry args={[0.077, 0.15, 0.11, 18]} />
                <meshStandardMaterial color="#96cb31" />
              </mesh>
              <mesh position={[0, 0.38, 0]}>
                <cylinderGeometry args={[0.084, 0.084, 0.09, 18]} />
                <meshStandardMaterial color="#ff7626" />
              </mesh>
              <mesh>
                <cylinderGeometry args={[0.151, 0.151, 0.24, 18]} />
                <meshStandardMaterial color="#104a39" />
              </mesh>
              {[0, Math.PI / 2].map((r) => (
                <mesh key={r} position={[0, 0, 0.153]} rotation={[0, 0, r]}>
                  <boxGeometry args={[0.048, 0.167, 0.013]} />
                  <meshBasicMaterial color="#edff91" />
                </mesh>
              ))}
            </group>
          ),
      )}
    </>
  );
}
