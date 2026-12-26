import { at, danger } from "./rockfall";
import * as T from "three";
import { useFrame } from "@react-three/fiber";
import { useRef, useMemo, useEffect } from "react";
import { get, sim, useUI } from "./client";
import { ambience, cue } from "./audio";
import { hazeMap } from "./sky";
import { decks } from "./game";
export function Feedback() {
  const ref = useRef<T.Points>(null!);
  const q = useUI((s) => s.quality);
  const buf = useMemo(() => {
    const count = q === "Low" ? 50 : q === "High" ? 240 : 130;
    const g = new T.BufferGeometry();
    const xyz = new T.BufferAttribute(
      new Float32Array(count * 3).fill(-500),
      3,
    );
    const colors = new T.BufferAttribute(new Float32Array(count * 3), 3);
    g.setAttribute("position", xyz);
    g.setAttribute("color", colors);
    const motion = Array.from({ length: count }, () => ({
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
    }));
    return {
      g,
      xyz,
      colors,
      motion,
      count,
      index: 0,
      prev: "",
      beat: 0,
      sec: -100,
      claims: 0,
      cp: 0,
      rock: -1,
      breath: 0,
      roll: 0,
    };
  }, [q]);
  useEffect(
    () => () => {
      buf.g.dispose();
      ambience(0, 0, 0, false);
    },
    [buf],
  );
  useFrame(({ clock }, dt) => {
    const { id, mode, paused } = get(),
      p = sim.players.find((a) => a.id === id)!;
    if (!p) return;
    const t = mode === "practice" ? sim.t % 60 : sim.t,
      now = clock.elapsedTime,
      st = p.state;
    const { xyz, colors, motion, count } = buf;
    function burst(n: number, c: string, h = 0, up = 1, x = p.x, z = p.z) {
      for (let j = 0; j < n; j++) {
        const i = buf.index++ % count;
        xyz.setXYZ(
          i,
          x + Math.random() - 0.5,
          p.y + h,
          z + Math.random() - 0.5,
        );
        const col = new T.Color(c);
        colors.setXYZ(i, col.r, col.g, col.b);
        motion[i] = {
          vx: (Math.random() - 0.5) * 2.8,
          vy: Math.random() * up,
          vz: (Math.random() - 0.5) * 2.8,
          life: 0.26 + Math.random() * 0.46,
        };
      }
    }
    ambience(now, p.y, p.z, !paused && mode !== "results");
    if (paused) return;
    if (t < 0) {
      buf.claims = 0;
      buf.cp = 0;
    }
    if (st !== buf.prev) {
      if (st === "hit") {
        cue("rock");
        burst(38, "#cc9362", 1, 4);
      }
      if (st === "jump") {
        cue("jump");
        burst(7, "#ffd5a5");
      }
      if (st === "saved" || st === "pull") {
        cue("rescue");
        burst(32, "#68ffcb", 1, 3);
      }
      if (st === "win") cue("win");
      if (p.ground && buf.prev === "fall") {
        cue("land");
        burst(18, "#f3d0a2", 0.12, 2);
      }
      buf.prev = st;
    }
    const sec = Math.floor(t);
    if (buf.sec !== sec) {
      if (
        mode !== "practice" &&
        mode !== "results" &&
        (sec <= 0 || (sec >= 50 && sec < 60))
      )
        cue("tick");
      buf.sec = sec;
    }
    if (st === "win")
      burst(
        3,
        ["#ffca48", "#ff6542", "#60e9ff"][Math.floor(Math.random() * 3)],
        2.8,
        3,
      );
    if (["walk", "run", "climb"].includes(st) && now > buf.beat) {
      const grip = st === "climb";
      cue(
        grip
          ? "climb"
          : decks(t).some(
                (b) =>
                  b.y === p.y &&
                  Math.abs(b.x - p.x) < b.w / 2 &&
                  Math.abs(b.z - p.z) < 1,
              )
            ? "wood"
            : "step",
      );
      burst(4, "#c9a982", grip ? 1 : 0);
      buf.beat = now + (st === "run" ? 0.19 : 0.31);
    }
    const claims = p.crystals + p.boost + p.glove + p.drinks;
    if (claims > buf.claims) {
      cue("take");
      burst(32, "#5fffee", 0.76, 3);
    }
    buf.claims = claims;
    if (p.cp > buf.cp && st !== "win") {
      burst(40, "#ffcc55", 0.1, 4);
      cue("take");
    }
    buf.cp = p.cp;
    if (!p.out && !p.finish && mode !== "results") {
      if (p.energy < 15 && now > buf.breath) {
        cue("breath");
        buf.breath = now + 1.23;
      }
      const rock = danger(p, sim.stream, t);
      const pan = (x: number, z: number) =>
        ((x - p.x) * Math.cos(sim.camera[0]) -
          (z - p.z) * Math.sin(sim.camera[0])) /
        3;
      if (rock && now > buf.roll) {
        cue("rumble", pan(rock.x, rock.z));
        buf.roll = now + (rock.rolling ? 0.18 : 0.42);
      }
      const frame = Math.round(t * 60);
      for (let j = Math.max(buf.rock + 1, frame - 8); j <= frame; j++) {
        for (const b of at(sim.stream, j / 60)) {
          const distance = Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z);
          if (b.impact && distance < 10) {
            cue("rock", pan(b.x, b.z));
            burst(18, "#dfa779", b.floor - p.y, 2.6, b.x, b.z);
            sim.shake = 0.08 * (1 - distance / 10);
          }
        }
      }
      buf.rock = frame;
    }
    motion.forEach((m, i) => {
      if (m.life <= 0) return;
      m.life -= dt;
      m.vy -= dt * 5;
      xyz.setXYZ(
        i,
        xyz.getX(i) + m.vx * dt,
        m.life <= 0 ? -500 : xyz.getY(i) + m.vy * dt,
        xyz.getZ(i) + m.vz * dt,
      );
    });
    xyz.needsUpdate = colors.needsUpdate = true;
  });
  return (
    <points ref={ref} geometry={buf.g} frustumCulled={false}>
      <pointsMaterial
        vertexColors
        size={0.074}
        transparent
        opacity={0.82}
        depthWrite={false}
      />
    </points>
  );
}
export function Glow({ color }: { color: string }) {
  const map = useMemo(hazeMap, []);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <sprite scale={[5, 3, 5]}>
      <spriteMaterial
        map={map}
        color={color}
        transparent
        opacity={0.63}
        depthWrite={false}
        blending={T.AdditiveBlending}
      />
    </sprite>
  );
}
export function Banner({ y }: { y: number }) {
  const flag = useRef<T.Mesh>(null!);
  const map = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 384;
    c.height = 220;
    const a = c.getContext("2d")!;
    a.fillStyle = "#df4625";
    a.fillRect(0, 0, 384, 220);
    a.strokeStyle = "#fff6d5";
    a.lineWidth = 12;
    a.beginPath();
    a.moveTo(88, 125);
    a.lineTo(170, 34);
    a.lineTo(247, 125);
    a.moveTo(219, 92);
    a.lineTo(256, 55);
    a.lineTo(314, 125);
    a.stroke();
    a.fillStyle = "#fff6d5";
    a.textAlign = "center";
    a.font = "bold 42px sans-serif";
    a.fillText("SKYBOUND", 192, 185);
    const m = new T.CanvasTexture(c);
    m.colorSpace = T.SRGBColorSpace;
    return m;
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  useFrame(({ clock }) => {
    const a = flag.current.geometry.attributes.position;
    for (let i = 0; i < a.count; i++)
      a.setZ(
        i,
        0.12 *
          (a.getX(i) + 0.87) *
          Math.sin(a.getX(i) * 5 - clock.elapsedTime * 4),
      );
    a.needsUpdate = true;
  });
  return (
    <group
      position={[
        y === 84 ? -6.7 : 1,
        y,
        y === 84 ? -94.4 : y ? -1 - (y / 7) * 8 : -2,
      ]}
    >
      <mesh position={[0, 1.72, 0]}>
        <cylinderGeometry args={[0.041, 0.065, 3.44, 9]} />
        <meshStandardMaterial color="#473129" />
      </mesh>
      <mesh ref={flag} position={[0.866, 2.87, 0]}>
        <planeGeometry args={[1.73, 0.99, 20, 2]} />
        <meshStandardMaterial side={T.DoubleSide} map={map} />
      </mesh>
    </group>
  );
}
export function Rope({ width }: { width: number }) {
  const g = useMemo(
    () =>
      new T.TubeGeometry(
        new T.CatmullRomCurve3([
          new T.Vector3(-width / 2, 0.95, 0),
          new T.Vector3(0, 0.73, 0),
          new T.Vector3(width / 2, 0.95, 0),
        ]),
        18,
        0.031,
        6,
      ),
    [width],
  );
  useEffect(() => () => g.dispose(), [g]);
  return (
    <>
      {[-0.77, 0.77].map((z) => (
        <group key={z} position={[0, 0, z]}>
          <mesh geometry={g}>
            <meshStandardMaterial color="#ca9c5b" />
          </mesh>
          {[-0.49, 0, 0.49].map((x) => (
            <mesh key={x} position={[x * width, 0.46, 0]}>
              <cylinderGeometry args={[0.041, 0.058, x === 0 ? 0.68 : 1, 7]} />
              <meshStandardMaterial color="#674633" />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}
export function Cascade({ x }: { x: number }) {
  const mist = useRef<T.Group>(null!);
  const map = useMemo(hazeMap, []);
  useEffect(() => () => map.dispose(), [map]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    mist.current.children.forEach((p, i) => {
      p.position.set(
        Math.sin(i * 7) * 1.3,
        52 - ((t * 13 + i * 2.42) % 68),
        Math.sin(i * 3) * 0.45,
      );
    });
  });
  return (
    <group position={[x, 0, -46]}>
      <mesh position={[0, 18, 0]}>
        <planeGeometry args={[2.5, 68]} />
        <meshStandardMaterial
          color="#58b7c8"
          side={T.DoubleSide}
          transparent
          opacity={0.6}
        />
      </mesh>
      <group ref={mist}>
        {Array.from({ length: 28 }, (_, i) => (
          <sprite key={i} scale={[0.5 + (i % 4) * 0.24, 8 + (i % 3) * 4, 1]}>
            <spriteMaterial
              map={map}
              color="#ceffff"
              transparent
              depthWrite={false}
              opacity={0.68}
            />
          </sprite>
        ))}
      </group>
      <sprite scale={[13, 7, 1]} position={[0, -14, 0]}>
        <spriteMaterial map={map} transparent depthWrite={false} />
      </sprite>
    </group>
  );
}
