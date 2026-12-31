import { apiFetch } from "./backend";
import { SoloReturn } from "./SoloReturn";
import { WireField } from "./WireField";
import { ascent } from "./client";
import { RunSummary } from "./platform/Results";
import { stormLine } from "./platform/arcadeRules";
import { guest as profileGuest, records } from "./platform/guest";
import { Arcade } from "./arcade";
import { Hazards } from "./hazards";
import { danger } from "./rockfall";
import { Cascade, Feedback, Banner, Glow, Rope } from "./feedback";
import { volumes, volume } from "./audio";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame } from "@react-three/fiber";
import { AdaptiveDpr } from "@react-three/drei";
import { World, Explorer, colors } from "./world";
import { score, awards, items, decks, eligible } from "./game";
import {
  steer,
  orbitControls,
  useUI,
  sim,
  frame,
  set,
  notice,
  page,
  solo,
  home,
  replay,
  enter,
  send,
} from "./client";
import { useState, useEffect, memo } from "react";
import {
  Play,
  Users,
  Ticket,
  BookOpen,
  Trophy,
  Settings,
  Maximize,
  X,
  MountainSnow,
  Copy,
  Flag,
  Timer,
} from "lucide-react";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/nunito/800.css";
import "./style.css";
import "./arcade.css";
import "./glass.css";
const crew = [1.74, 3.23, 0.55].map((x, i) => ({
  ...sim.players[0],
  color: i,
  x,
  z: i ? -0.64 : 0.47,
  angle: i === 1 ? -0.46 : -0.16,
}));
function Loop() {
  useFrame(frame, -1);
  return null;
}
const Terrain = memo(World);
function Effects() {
  const { t, id } = useUI();
  const me = sim.players.find((p) => p.id === id);
  if (!me) return null;
  return (
    <>
      <Cascade x={10} />
      <Cascade x={-10} />
      <Feedback />
      {[0, 21, 42, 63, 84].map((y) => (
        <Banner y={y} key={y} />
      ))}
      {me.y >= 49 &&
        me.y <= 63 &&
        Array.from({ length: 16 }, (_, i) => (
          <mesh
            key={i}
            position={[
              me.x + Math.sin(t * 2 + i) * 6,
              me.y + Math.cos(i * 8) * 3,
              me.z + (i % 4),
            ]}
          >
            <boxGeometry args={[0.55, 0.016, 0.016]} />
            <meshBasicMaterial color="white" />
          </mesh>
        ))}
    </>
  );
}
function Props({ t }: { t: number }) {
  return (
    <>
      {items.map(
        (b, i) =>
          !sim.taken.includes(i) && (
            <mesh
              key={i}
              position={[b.x, b.y + 0.93 + 0.14 * Math.sin(4 * t), b.z]}
              rotation={[0, t, 0]}
              scale={[0.25, 0.46, 0.25]}
            >
              <Glow
                color={
                  b.type === "Grip"
                    ? "#be83ff"
                    : b.type === "Speed"
                      ? "#ffcd58"
                      : "#47ffee"
                }
              />
              <octahedronGeometry />
              <meshStandardMaterial
                color="#333344"
                emissive={
                  b.type === "Grip"
                    ? "#ad21ff"
                    : b.type === "Speed"
                      ? "orange"
                      : "cyan"
                }
                emissiveIntensity={0.8}
              />
            </mesh>
          ),
      )}
      {decks(t).map((b, i) => (
        <group key={i} position={[b.x, b.y - 0.11, b.z]}>
          {b.kind === "bridge" && <Rope width={b.w} />}
          {Array.from({ length: 9 }, (_, n) => (
            <mesh key={n} position={[((n - 4) * b.w) / 9, 0, 0]}>
              <boxGeometry args={[b.w / 10, 0.22, b.d]} />
              <meshStandardMaterial
                color={
                  b.kind === "lift"
                    ? "#eba931"
                    : t % 8 > 5
                      ? "tomato"
                      : ["#8f5434", "#a66e43", "#915d34", "#b6754a"][n % 4]
                }
              />
            </mesh>
          ))}
        </group>
      ))}
      <Hazards />
    </>
  );
}
export function Scene({ menu }: { menu: boolean }) {
  const { quality, t, color } = useUI();
  return (
    <Canvas
      camera={{ fov: menu ? 40 : 51, near: 0.055, far: 220 }}
      shadows={quality !== "Low"}
      dpr={quality === "High" ? 1.6 : quality === "Low" ? 0.7 : 1}
      className={menu ? undefined : "orbit"}
      {...(menu ? {} : orbitControls)}
    >
      <AdaptiveDpr />
      <Loop />
      <Terrain
        menu={menu}
        follow={menu ? crew[0] : sim.focus}
        view={sim.camera}
      />
      {menu ? (
        crew.map((p, i) => (
          <Explorer menu key={i} p={{ ...p, color: (color + i) % 4 }} />
        ))
      ) : (
        <>
          <Props t={Math.max(0, t)} />
          <Effects />
          {sim.players.map((p) => (
            <Explorer key={p.id} p={p} />
          ))}
        </>
      )}
    </Canvas>
  );
}
function Outfit() {
  const { color, name } = useUI();
  return (
    <>
      <input
        maxLength={14}
        aria-label="Display name"
        readOnly={!!profileGuest}
        title={profileGuest ? "Edit your nickname in Fan Passport" : undefined}
        value={name}
        placeholder="Display name"
        onChange={(e) => {
          records().setItem("name", e.target.value);
          set({ name: e.target.value });
        }}
      />
      <div className="row">
        {colors.map((c, i) => (
          <button
            key={c}
            aria-label={"Outfit " + (i + 1)}
            style={{ background: c }}
            onClick={() => set({ color: i })}
          >
            {i === color ? "✓" : "　"}
          </button>
        ))}
      </div>
    </>
  );
}
function Board() {
  const [team, T] = useState(!!useUI().host),
    [fast, F] = useState(false),
    [daily, D] = useState(false),
    [rows, R] = useState<any[]>([]),
    [error, E] = useState(false);
  useEffect(() => {
    let ok = true;
    apiFetch(
      "/board?mode=" +
        (team ? "team" : "solo") +
        "&fast=" +
        fast +
        "&daily=" +
        daily,
    )
      .then((r) => r.json())
      .then((a) => {
        if (ok) R(a);
      })
      .catch(() => E(true));
    return () => {
      ok = false;
    };
  }, [team, fast, daily]);
  return (
    <>
      <div className="row">
        <button onClick={() => T(!team)}>
          {team ? "Multiplayer" : "Solo"}
        </button>
        <button onClick={() => F(!fast)}>{fast ? "Fastest" : "Score"}</button>
        <button onClick={() => D(!daily)}>
          {daily ? "Today" : "All time"}
        </button>
      </div>
      {error
        ? "Offline"
        : !rows.length
          ? "No climbs recorded yet."
          : rows.map((p, i) => (
              <div className="line" key={i}>
                {i + 1} · {p.name}
                <strong>
                  {p.score} pts　{p.finish ? p.finish.toFixed(2) + "s" : "—"}
                </strong>
              </div>
            ))}
    </>
  );
}
function Dialog() {
  const { page: title, code, quality, sense, shake, mode } = useUI();
  return (
    <section>
      <article>
        <button className="close" aria-label="Close" onClick={() => page("")}>
          <X />
        </button>
        <h2>{title}</h2>
        {title === "Leaderboard" ? (
          <Board />
        ) : title === "Settings" ? (
          <>
            {mode === "menu" && <Outfit />}
            <label>
              Graphics
              <select
                value={quality}
                onChange={(e) => {
                  localStorage.quality = e.target.value;
                  set({ quality: e.target.value });
                }}
              >
                {["Low", "Medium", "High"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {(["effects", "ambience"] as const).map((k) => (
              <label key={k}>
                {k === "effects" ? "Sound effects" : "Wind & water"}
                <input
                  type="range"
                  min="0"
                  max="1"
                  step=".01"
                  defaultValue={volumes[k]}
                  onChange={(e) => volume(k, +e.target.value)}
                />
              </label>
            ))}
            <label>
              Impact shake
              <input
                type="checkbox"
                checked={shake}
                onChange={(e) => set({ shake: e.target.checked })}
              />
            </label>
            <label>
              Mouse sensitivity
              <input
                type="range"
                min=".25"
                max="2"
                step=".05"
                value={sense}
                onChange={(e) => set({ sense: +e.target.value })}
              />
            </label>
            {mode === "endless" && (
              <button onClick={() => solo(false, true)}>Restart</button>
            )}
            {mode === "solo" && <button onClick={() => solo()}>Restart</button>}
            {mode !== "menu" && <button onClick={home}>Leave climb</button>}
            <button className="gold" onClick={() => page("")}>
              Done
            </button>
          </>
        ) : title === "How to Play" ? (
          <>
            <p>
              Reach the red flag in 60 seconds. Follow the wide left trail or
              jump across gaps on the right.
            </p>
            <div className="line">
              Arrows or WASD · Move <span>Drag · Look</span>
            </div>
            <div className="line">Double-click scene · Reset view</div>
            <div className="line">
              Shift · Sprint <span>Space · Jump</span>
            </div>
            <div className="line">
              Hold ↑ or E + W · Climb <span>Release grip · Drop</span>
            </div>
            <div className="line">
              F · Take gem <span>R · Rescue from above</span>
            </div>
            <p>
              Dodge rockfalls. A hit ends your attempt. Walk into green bottles
              for +40 stamina. Cyan restores energy, purple saves grip and gold
              boosts speed.
            </p>
            <button className="gold" onClick={() => solo(true)}>
              Try untimed
            </button>
          </>
        ) : (
          <>
            <Outfit />
            {title === "Join Room" && (
              <input
                placeholder="Room code"
                value={code}
                onChange={(e) => set({ code: e.target.value })}
              />
            )}
            <button
              className="gold"
              onClick={() => enter(title === "Join Room")}
            >
              {title}
            </button>
          </>
        )}
      </article>
    </section>
  );
}
function Lobby() {
  const { code, id, host } = useUI();
  const me: any = sim.players.find((p) => p.id === id);
  return (
    <section className="lobby">
      <article>
        <h2>Room {code}</h2>
        <button
          onClick={() =>
            navigator.clipboard
              .writeText(location.origin + "/?room=" + code)
              .then(() => notice("Invite copied"))
              .catch(() => notice("Share room " + code))
          }
        >
          <Copy /> Copy invite
        </button>
        {sim.players.map((p: any) => (
          <div key={p.id} className="line">
            <span style={{ color: colors[p.color] }}>●</span> {p.name}{" "}
            {host === p.id ? "★" : ""}
            <span>
              {!p.connected ? "Offline" : p.ready ? "Ready" : "Waiting"}
            </span>
          </div>
        ))}
        <button onClick={() => send("ready")}>
          {me?.ready ? "Unready" : "Ready"}
        </button>
        {id === host && (
          <button className="gold" onClick={() => send("start")}>
            Start climb
          </button>
        )}
        <button onClick={home}>Leave</button>
      </article>
    </section>
  );
}
const rank = () => [...sim.players].sort((a, b) => score(b) - score(a));
function Results() {
  const { id, host, mode } = useUI();
  const [celebrate, show] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => show(false), 3100);
    return () => clearTimeout(timer);
  }, []);
  const list = rank(),
    me = list.find((p) => p.id === id)!;
  useEffect(() => {
    if (!host) {
      const timer = setTimeout(home, 60000);
      return () => clearTimeout(timer);
    }
  }, [host]);
  if (mode === "endlessOver")
    return (
      <section className="results">
        <article>
          <h2>{ascent.storm ? "Storm caught you" : "Rock impact"}</h2>
          <p>
            {ascent.summits} summits · {(ascent.elapsed + me.out).toFixed(1)}s ·{" "}
            {ascent.bank + score(me)} pts
          </p>
          <RunSummary game="skybound" retry={() => solo(false, true)} />
          <button onClick={() => solo(false, true)}>Play Again</button>
          <button onClick={home}>Main menu</button>
        </article>
      </section>
    );
  if (me.finish && celebrate)
    return (
      <div className="victory">
        <Trophy /> Summit reached　{me.finish.toFixed(2)} s
      </div>
    );
  return (
    <section className="results">
      <article>
        <h2>
          {me.out
            ? "Game Over"
            : host
              ? list[0].name + " wins!"
              : me.finish
                ? "Summit reached!"
                : "Time’s up!"}
        </h2>
        {!!me.out && (
          <div className="fatal">
            Hit by a falling rock.
            <br />
            Survived {me.out.toFixed(2)} s · {me.peak.toFixed(1)} m ·{" "}
            {score(me)} pts
          </div>
        )}
        {list.map((p, i) => (
          <div key={p.id} className="result">
            <div className="line">
              #{i + 1} {p.name}
              <strong>{score(p)} pts</strong>
            </div>
            {p.peak.toFixed(1)} m ·{" "}
            {p.finish
              ? p.finish.toFixed(2) + " s"
              : p.out
                ? "Out at " + p.out.toFixed(2) + " s"
                : "No summit"}{" "}
            · {p.crystals} crystals · {p.rescues} rescues
            <div>{awards(p).join(" • ")}</div>
          </div>
        ))}
        {!host && mode !== "practiceOver" && (
          <button onClick={replay}>Watch replay · 2×</button>
        )}
        <RunSummary
          game="skybound"
          retry={host ? undefined : () => solo(mode === "practiceOver")}
          rank={host ? "Room #" + (list.indexOf(me) + 1) : undefined}
        />
        {!host ? (
          <button
            className="gold"
            onClick={() => solo(mode === "practiceOver")}
          >
            Play Again
          </button>
        ) : host === id ? (
          <button className="gold" onClick={() => send("again")}>
            Rematch in lobby
          </button>
        ) : (
          "Waiting for host"
        )}
        <button onClick={() => page("Leaderboard")}>Leaderboard</button>
        <button onClick={home}>Main menu</button>
      </article>
    </section>
  );
}
export function Hud({ limit = 60 }: { limit?: number } = {}) {
  const { id, t, mode } = useUI(),
    p = sim.players.find((p) => p.id === id)!;
  if (!p) return null;
  const practice = mode === "practice",
    endless = mode === "endless";
  const time = practice ? t % 60 : t;
  const rock = danger(p, sim.stream, time);
  if (p.out && mode === "race")
    return (
      <div className="hud">
        <header>{Math.ceil(60 - t)}s</header>
        <footer>
          Game Over · Hit by a falling rock. · {score(p)} pts ·{" "}
          {p.peak.toFixed(1)} m · {p.out.toFixed(2)} s<br />
          Spectating {sim.focus.name} · Tab to switch
        </footer>
      </div>
    );
  return (
    <div className="hud">
      {mode !== "replay" && !p.finish && (
        <div className="pad">
          {["Up", "Left", "Down", "Right"].map((direction, i) => (
            <button
              key={direction}
              aria-label={
                [
                  "Move forward and climb",
                  "Move left",
                  "Move back",
                  "Move right",
                ][i]
              }
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                steer(e.pointerId, direction);
              }}
              onLostPointerCapture={(e) => steer(e.pointerId)}
              onPointerCancel={(e) => steer(e.pointerId)}
              onPointerUp={(e) => steer(e.pointerId)}
              onContextMenu={(e) => e.preventDefault()}
            >
              {["↑", "←", "↓", "→"][i]}
            </button>
          ))}
        </div>
      )}
      <aside>
        <strong>
          <span>
            {endless
              ? "Best " + ascent.best
              : mode === "official"
                ? "Live"
                : "#" + (rank().indexOf(p) + 1)}
          </span>{" "}
          {score(p) + (endless ? ascent.bank : 0)} <em>PTS</em>
        </strong>
        <Flag size={16} /> {Math.max(0, p.y).toFixed(1)} / 84 m
        <progress max={84} value={p.peak} />
        {sim.players
          .filter((q) => q !== p)
          .map((q) => (
            <div key={q.id}>
              <span style={{ color: colors[q.color] }}>● </span>
              {q.name} · {q.state} · {Math.round(q.energy)}%
            </div>
          ))}
      </aside>
      <header
        className={endless ? "storm-clock" : t >= 50 && !practice ? "low" : ""}
      >
        <Timer size={19} />
        <i
          style={{
            width:
              (endless
                ? Math.min(
                    100,
                    Math.max(
                      0,
                      100 - (stormLine(ascent.summits, t) * 100) / 84,
                    ),
                  )
                : practice
                  ? 100
                  : (Math.max(0, limit - Math.max(0, t)) * 100) / limit) + "%",
          }}
        />
        {endless
          ? "Lap " +
            (ascent.summits + 1) +
            " · Storm " +
            Math.max(0, stormLine(ascent.summits, t)).toFixed(1) +
            "m"
          : practice
            ? "Practice"
            : Math.ceil(limit - Math.max(t, 0)) + "s"}
      </header>
      {mode === "replay" && (
        <button className="start" onClick={() => solo()}>
          Replay · Play Again
        </button>
      )}
      {practice && (
        <button className="start" onClick={() => solo()}>
          Start 60s run
        </button>
      )}
      {!practice && mode !== "official" && t < 0.8 && (
        <h1>{t < 0 ? Math.ceil(-t) : "CLIMB!"}</h1>
      )}
      {rock && !p.finish && (
        <div className="hazard">
          ⚠ ROCKFALL ·
          {rock.x < p.x - 0.65
            ? "ON LEFT"
            : rock.x > p.x + 0.65
              ? "ON RIGHT"
              : "DODGE!"}
        </div>
      )}
      {p.drankAt >= 0 && time >= p.drankAt && time - p.drankAt < 1.4 && (
        <div className="refill" key={p.drankAt}>
          +40 Stamina
        </div>
      )}
      {p.energy < 15 && <div className="exhaustion" />}
      <footer>
        {sim.players.some((q) => eligible(p, q))
          ? "R · Rescue"
          : p.finish
            ? "Summit! Tab to spectate"
            : p.delay > t
              ? "Recovering…"
              : p.prompt ||
                (p.peak < 2 ? "Hold ↑ to move & climb　Space · Jump" : "")}
        <div className={p.energy < 15 ? "low" : p.energy < 30 ? "tired" : ""}>
          <span>
            {!p.energy
              ? "EXHAUSTED"
              : p.energy < 15
                ? "CRITICAL"
                : p.energy < 30
                  ? "LOW STAMINA"
                  : "STAMINA"}
          </span>{" "}
          {Math.ceil(p.energy)}%　
          {p.boost > time && "Speed ↑"} {p.glove > time && "Grip ↑"}
          <progress max={100} value={p.energy} />
        </div>
      </footer>
    </div>
  );
}
function App() {
  const [fromSolo, setFromSolo] = useState(false);
  const { mode, page: title, msg } = useUI();
  const [showLanding, setShowLanding] = useState(
    () => !new URLSearchParams(location.search).get("room"),
  );
  const menu = ["menu", "lobby"].includes(mode);
  if (showLanding)
    return (
      <Arcade
        launch={(solo = false) => {
          setFromSolo(solo);
          setShowLanding(false);
        }}
      />
    );
  return (
    <SoloReturn
      enabled={fromSolo}
      leave={() => {
        home();
        setShowLanding(true);
      }}
    >
      <Scene menu={menu} />
      {(menu || ["results", "practiceOver", "endlessOver"].includes(mode)) && (
        <WireField />
      )}
      {mode === "menu" ? (
        <>
          <main>
            <div className="crest">
              <MountainSnow size={36} /> EMERALD PEAKS
            </div>
            <h1>SKYBOUND</h1>
            <b>60 SECONDS TO SUMMIT</b>
            <p>Endless · Stay above the storm. Dodge the rocks.</p>
            <div className="actions">
              <button className="gold" onClick={() => solo()}>
                <Play fill="currentColor" />
                Play Solo
              </button>
              <div className="row">
                <button onClick={() => solo(false, true)}>Endless</button>
                <button onClick={() => solo(true)}>Practice</button>
              </div>
              <div className="row">
                <button onClick={() => page("Create Room")}>
                  <Users />
                  Create Room
                </button>
                <button onClick={() => page("Join Room")}>
                  <Ticket />
                  Join Room
                </button>
              </div>
              {!fromSolo && (
                <button onClick={() => setShowLanding(true)}>
                  Back to arcade
                </button>
              )}
              <div className="row links">
                <button onClick={() => page("How to Play")}>
                  <BookOpen />
                  How to Play
                </button>
                <button onClick={() => page("Leaderboard")}>
                  <Trophy />
                  Leaderboard
                </button>
              </div>
            </div>
          </main>
          <div className="place">
            <Flag size={16} /> SUMMIT　84 M
          </div>
        </>
      ) : mode === "lobby" ? (
        <Lobby />
      ) : mode === "results" ||
        mode === "practiceOver" ||
        mode === "endlessOver" ? (
        <Results />
      ) : (
        <Hud />
      )}
      <nav>
        <button aria-label="Settings" onClick={() => page("Settings")}>
          <Settings />
        </button>
        <button
          aria-label="Fullscreen"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen()
          }
        >
          <Maximize />
        </button>
      </nav>
      {title && <Dialog />}
      {msg && <output>{msg}</output>}
    </SoloReturn>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
