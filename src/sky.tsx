import * as T from "three";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useUI } from "./client";
import type { P } from "./game";
export function hazeMap() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!,
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "white");
  g.addColorStop(0.38, "#ffffff88");
  g.addColorStop(1, "#ffffff00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(c);
}
export function Sky({ menu, p }: { menu: boolean; p: P }) {
  const quality = useUI((s) => s.quality);
  const sun = useRef<T.DirectionalLight>(null!),
    sky = useRef<T.Mesh>(null!),
    birds = useRef<T.Group>(null!),
    mist = useRef<T.Group>(null!);
  const map = useMemo(hazeMap, []);
  useEffect(() => () => map.dispose(), [map]);
  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime;
    sky.current.position.copy(camera.position);
    const s = sun.current;
    s.target.position.set(menu ? 0 : p.x, menu ? 0 : p.y, menu ? 0 : p.z);
    s.target.updateMatrixWorld();
    s.position.copy(s.target.position).add(new T.Vector3(13, 18, 7));
    mist.current.position.x = 5 * Math.sin(t * 0.065);
    birds.current.position.set(
      18 * Math.sin(0.1 * t),
      menu ? 5 : p.y + 8,
      menu ? -24 : p.z - 21,
    );
    birds.current.children.forEach(
      (a, i) => (a.rotation.x = Math.sin(t * 3 + i) * 0.55),
    );
  });
  const resolution = quality === "High" ? 2048 : 1024;
  return (
    <>
      <fogExp2 attach="fog" args={["#c6d8df", menu ? 0.017 : 0.021]} />
      <hemisphereLight args={["#dcefff", "#c19c8a", 1.44]} />
      <directionalLight
        key={resolution}
        ref={sun}
        color="#ffe1ab"
        intensity={2.62}
        castShadow={quality !== "Low"}
        shadow-mapSize={[resolution, resolution]}
        shadow-camera-left={-13}
        shadow-camera-right={13}
        shadow-camera-bottom={-13}
        shadow-camera-top={13}
        shadow-camera-far={56}
        shadow-normalBias={0.035}
        shadow-bias={-0.0003}
      />
      <mesh ref={sky} renderOrder={-5}>
        <sphereGeometry args={[165, 36, 20]} />
        <shaderMaterial
          side={T.BackSide}
          depthWrite={false}
          vertexShader={`varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
          fragmentShader={`varying vec3 dir;void main(){vec3 d=normalize(dir);float a=max(dot(d,normalize(vec3(.43,.23,-1.))),0.);vec3 c=mix(vec3(.93,.81,.64),vec3(.065,.31,.61),smoothstep(-.1,.46,d.y));c+=vec3(1.,.66,.36)*(.62*pow(a,24.)+2.*pow(a,650.)+smoothstep(.9993,.9995,a));gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`}
        />
      </mesh>
      <group ref={mist}>
        {Array.from({ length: quality === "Low" ? 24 : 64 }, (_, i) => (
          <sprite
            key={i}
            position={[
              menu
                ? Math.sin(i * 17) * 47
                : (i % 2 ? -1 : 1) * (20 + 14 * Math.sin(i) ** 2),
              menu ? Math.sin(i * 3) * 3 + 1 : i * 1.32 - 7,
              menu ? -22 - (i % 9) * 3 : -i * 1.47 - 6,
            ]}
            scale={[17 + (i % 6) * 3, 2 + (i % 6), 1]}
          >
            <spriteMaterial
              map={map}
              color="#fff7e6"
              fog={false}
              transparent
              opacity={0.48}
              depthWrite={false}
            />
          </sprite>
        ))}
      </group>
      <group ref={birds}>
        {Array.from({ length: 6 }, (_, i) => (
          <group key={i} position={[i * 1.3, Math.sin(i) * 0.8, i % 3]}>
            {[-1, 1].map((n) => (
              <mesh
                key={n}
                position={[n * 0.175, 0, 0]}
                rotation={[0, n * 0.26, n * 0.32]}
              >
                <boxGeometry args={[0.38, 0.036, 0.08]} />
                <meshBasicMaterial color="#314452" />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    </>
  );
}
