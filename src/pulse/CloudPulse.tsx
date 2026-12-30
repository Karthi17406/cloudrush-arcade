import { apiFetch } from "../backend";
import { useContext } from "react";
import { FromSolo } from "../SoloReturn";
import { WireField } from "../WireField";
import { endlessBest, beginCasual, type Casual } from "../platform/casual";
import { adapters } from "../platform/adapters";
import { RunSummary } from "../platform/Results";
import { guest as profileGuest, records } from "../platform/guest";
import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Maximize,
  Play,
  Shield,
  Volume2,
  VolumeX,
  Flag,
} from "lucide-react";
import { get, set } from "../client";
import { effects } from "../cloudfall/audio";
import {
  advance,
  clock,
  guide,
  LENGTH,
  speed,
  reversedAt,
  newWave,
  RATE,
  zoneName,
  type Wave,
  type Event,
} from "./wave";
import { painter } from "./render";
import { submission } from "./submit";
import "./pulse.css";

type Page = "menu" | "fly" | "impact" | "result" | "board";
type Row = {
  name: string;
  score: number;
  ticks: number;
  distance: number;
  combo: number;
};
const key = (name: string) => "pulse-best:" + name;
const sounds = {
  fragment: "ring",
  shield: "block",
  near: "pass",
  precision: "combo",
  dimension: "burst",
  milestone: "win",
  clear: "pass",
  crash: "fatal",
} as const;
function controller() {
  return {
    run: newWave(),
    casual: null as Casual | null,
    elapsed: 0,
    checkpoint: newWave(),
    page: "menu" as Page,
    keys: new Set<string>(),
    touch: false,
    audio: effects(),
    mute: localStorage.pulseMuted === "yes",
    net: null as ReturnType<typeof submission> | null,
    art: null as ReturnType<typeof painter> | null,
    slow: false,
    player: "Guest",
    best: 0,
    record: false,
    message: "",
    until: 0,
    impact: 0,
    rank: "",
    achievements: [] as number[],
    last: 0,
  };
}
function Board() {
  const [rows, show] = useState<Row[]>([]),
    [message, setMessage] = useState("Loading…");
  useEffect(() => {
    const a = new AbortController();
    apiFetch("/pulse/board", { signal: a.signal })
      .then((r) => r.json())
      .then((data) => {
        show(data);
        setMessage(data.length ? "" : "Be the first to fly.");
      })
      .catch(() => {
        if (!a.signal.aborted) setMessage("Board offline");
      });
    return () => a.abort();
  }, []);
  return (
    <>
      <h2>Endless rankings</h2>
      {message}
      <table>
        <thead>
          <tr>
            {["Pilot", "Score", "Time", "Best ×", "Metres"].map((v) => (
              <th key={v}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>
                {i + 1}. {r.name}
              </td>
              <td>{r.score}</td>
              <td>{clock(r.ticks)}</td>
              <td>{r.combo}×</td>
              <td>{r.distance}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
export default function CloudPulse({
  back,
  quick,
}: {
  back: () => void;
  quick?: boolean;
}) {
  const [c] = useState(controller),
    [, update] = useState(0),
    canvas = useRef<HTMLCanvasElement>(null);
  const [name, rename] = useState(
    get().name === "Scout" && !records().getItem("name") ? "" : get().name,
  );
  function refresh() {
    update((v) => v + 1);
  }
  function go(page: Page) {
    canvas.current?.parentElement?.scrollTo(0, 0);
    if (page === "board" || page === "menu") c.art?.reset();
    c.page = page;
    c.keys.clear();
    c.touch = false;
    refresh();
  }
  function emit(event: Event, points: number) {
    const s = c.run;
    if (!c.mute) c.audio.play(sounds[event], event === "clear" ? 0.08 : 0.38);
    if (event !== "clear") c.art?.burst(s, event === "crash");
    if (event === "milestone") c.achievements.push(s.ticks / RATE);
    if (event === "clear" && c.until > s.ticks) return;
    c.message =
      event === "milestone"
        ? clock(s.ticks) + " milestone"
        : event === "shield"
          ? "Pulse saved you"
          : event === "dimension"
            ? zoneName(s.dimension) + " +100"
            : event === "near"
              ? "Near miss +" + points
              : event === "precision"
                ? "Precision +" + points
                : event === "fragment" && s.shield
                  ? "Pulse ready +25"
                  : "+" + points;
    c.until = s.ticks + (event === "milestone" ? 190 : 85);
  }
  function start(practice: boolean) {
    c.audio.unlock();
    c.net?.stop();
    c.net = null;
    c.art?.reset();
    c.player = name.trim() || "Guest";
    if (name.trim()) {
      set({ name: c.player });
      records().setItem("name", c.player);
    }
    c.casual?.dispose();
    c.casual = beginCasual(
      "cloudpulse",
      practice ? "practice" : "endless-arcade",
    );
    c.elapsed = 0;
    c.casual.start();
    c.run = newWave(practice);
    c.run.emit = emit;
    c.checkpoint = { ...c.run };
    c.best = Math.max(
      endlessBest("cloudpulse"),
      Number(records().getItem(key(c.player)) || 0),
    );
    c.record = false;
    c.achievements = [];
    c.until = 0;
    c.rank = practice ? "Practice · unranked" : "Submitting…";
    if (!practice)
      c.net = submission(c.player, (text) => {
        c.rank = text;
        refresh();
      });
    c.last = performance.now();
    go("fly");
  }
  function finish() {
    const s = c.run;
    c.casual?.finish(
      { ...adapters.cloudpulse(s), tick: c.elapsed },
      s.dead ? "eliminated" : "retired",
    );
    if (!s.practice) {
      c.record = s.score > c.best;
      if (c.record) {
        c.best = s.score;
        records().setItem(key(c.player), String(c.best));
      }
      if (s.ticks) c.net?.finish();
      else {
        c.net?.stop();
        c.rank = "No flight recorded";
      }
    }
    go("result");
  }
  useEffect(() => {
    const art = painter(canvas.current!);
    c.art = art;
    let demo = newWave(),
      last = performance.now(),
      acc = 0,
      frame = 0,
      painted = 0;
    const abort = new AbortController(),
      opts = { signal: abort.signal };
    window.addEventListener(
      "keydown",
      (e) => {
        if (c.page === "fly" && (e.code === "Space" || e.code === "ArrowUp")) {
          e.preventDefault();
          c.keys.add(e.code);
        }
      },
      opts,
    );
    window.addEventListener(
      "keyup",
      (e) => {
        c.keys.delete(e.code);
      },
      opts,
    );
    window.addEventListener(
      "blur",
      () => {
        c.keys.clear();
        c.touch = false;
      },
      opts,
    );
    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      const dt = Math.max(0, Math.min(0.08, (now - last) / 1000));
      last = now;
      if (c.page === "menu" || c.page === "board") {
        for (let i = 0; i < Math.round(dt * RATE); i++) {
          const target =
            guide(demo.part, demo.x % LENGTH) + Math.sin(demo.x / 54) * 36;
          advance(demo, demo.y > target !== demo.part.reversed);
          art.push(demo);
        }
        if (demo.dead || demo.dimension > 2) {
          demo = newWave();
          art.reset();
        }
        art.draw(demo, dt, demo.y > guide(demo.part, demo.x % LENGTH));
        acc = 0;
        return;
      }
      if (c.page === "result") {
        acc = 0;
        return;
      }
      if (c.page === "impact") {
        art.draw(c.run, dt, false);
        if (now - c.impact > 530) {
          if (c.run.practice) {
            c.run = { ...c.checkpoint, edge: { top: 0, bottom: 0 } };
            c.achievements = c.achievements.filter(
              (v) => v * RATE <= c.run.ticks,
            );
            c.until = c.run.ticks + 90;
            c.message = "Checkpoint";
            c.last = now;
            acc = 0;
            art.reset();
            go("fly");
          } else finish();
        }
        return;
      }
      const s = c.run,
        held = c.keys.size > 0 || c.touch;
      acc +=
        ((Math.max(0, now - c.last) * RATE) / 1000) *
        (s.practice && c.slow ? 0.67 : 1);
      c.last = now;
      const score = s.score;
      while (acc >= 1 && !s.dead) {
        acc--;
        const n = s.cleared;
        advance(s, held);
        c.elapsed++;
        c.net?.input(held);
        art.push(s);
        if (s.practice && n !== s.cleared)
          c.checkpoint = {
            ...s,
            y: s.part.left,
            immune: s.ticks + Math.floor(RATE * 0.55),
          };
      }
      c.casual?.advance({ ...adapters.cloudpulse(s), tick: c.elapsed });
      if (s.dead) {
        c.impact = now;
        acc = 0;
        go("impact");
      }
      if (now - painted > 65 || s.score !== score) {
        refresh();
        painted = now;
      }
      art.draw(s, dt, held !== s.part.reversed);
    }
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      abort.abort();
      c.net?.stop();
      c.casual?.dispose();
      c.audio.dispose();
      c.art = null;
    };
  }, [c]);
  useEffect(() => {
    if (quick) start(false);
  }, []);
  const fromSolo = useContext(FromSolo);
  const s = c.run,
    active = c.page === "fly" || c.page === "impact";
  return (
    <div
      className={"cp cp-" + c.page}
      onPointerDown={(e) => {
        if (c.page === "fly" && !(e.target as Element).closest("button")) {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          c.touch = true;
        }
      }}
      onLostPointerCapture={() => (c.touch = false)}
      onPointerUp={() => (c.touch = false)}
      onPointerCancel={() => (c.touch = false)}
    >
      <canvas aria-label="Wave flight" ref={canvas} />
      {!active && <WireField />}
      <div className="cp-tools">
        <button
          aria-label={c.mute ? "Unmute" : "Mute"}
          onClick={() => {
            c.mute = !c.mute;
            localStorage.pulseMuted = c.mute ? "yes" : "no";
            refresh();
          }}
        >
          {c.mute ? <VolumeX /> : <Volume2 />}
        </button>
        <button
          aria-label="Fullscreen"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : document.documentElement.requestFullscreen?.()
          }
        >
          <Maximize />
        </button>
        {c.page === "fly" && (
          <button aria-label="End run" title="End run" onClick={finish}>
            <Flag />
          </button>
        )}
      </div>
      {active ? (
        <>
          <div className="cp-top">
            <div>
              Score <strong>{s.score}</strong>
            </div>
            <div>
              {clock(s.ticks)} <strong>{Math.floor(s.x / 10)} m</strong>
            </div>
            <div>
              Best <strong>{Math.max(c.best, s.practice ? 0 : s.score)}</strong>
            </div>
          </div>
          <div className="cp-status">
            <div>
              {s.practice ? "Practice · " : ""}D{s.dimension} ·{" "}
              {zoneName(s.dimension)}
            </div>
            <div>{s.combo}× combo</div>
            <div className="cp-energy">
              {s.shield ? (
                <>
                  <Shield /> Shield
                </>
              ) : s.immune > s.ticks ? (
                "Protected"
              ) : (
                "Pulse"
              )}{" "}
              {[0, 1, 2].map((i) => (
                <i
                  key={i}
                  className={s.shield || i < s.charge ? "charged" : ""}
                />
              ))}
            </div>
          </div>
          <div className="cp-notice">
            {(s.part.n + 1) * LENGTH - s.x < speed(s) * 0.65 &&
            reversedAt(s.part.n + 1) !== s.part.reversed
              ? s.part.reversed
                ? "↑ Normal controls ahead"
                : "⇅ Inversion ahead"
              : s.part.reversed
                ? "⇅ Inverted · Hold to dive"
                : s.ticks < c.until
                  ? c.message
                  : s.ticks < 3 * RATE
                    ? "Hold to rise · Release to dive"
                    : ""}
          </div>
        </>
      ) : (
        <div className="cp-panel">
          {c.page === "menu" ? (
            <>
              <div className="cp-eyebrow">Cloud9 × JetBrains · Fan arcade</div>
              <h1>CloudPulse</h1>
              <h2>Endless Wave</h2>
              <p>
                Hold ↑, Space, the mouse button or the touchscreen to rise.
                Release to dive. Fly through gold gates and collect three shards
                for a shield.
              </p>
              <input
                type="text"
                aria-label="Nickname"
                readOnly={!!profileGuest}
                title={
                  profileGuest
                    ? "Edit your nickname in Fan Passport"
                    : undefined
                }
                placeholder="Guest nickname"
                maxLength={14}
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
              <button className="cp-primary" onClick={() => start(false)}>
                <Play /> Play Endless Wave
              </button>
              <div className="cp-row">
                <button onClick={() => start(true)}>Practice</button>
                <button onClick={() => go("board")}>Leaderboard</button>
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={c.slow}
                  onChange={() => {
                    c.slow = !c.slow;
                    refresh();
                  }}
                />{" "}
                Slower practice · Auto retry at checkpoints
              </label>
            </>
          ) : c.page === "board" ? (
            <>
              <Board />
              <button onClick={() => go("menu")}>Main menu</button>
            </>
          ) : (
            <>
              <div className="cp-eyebrow">
                {c.player} · {s.dead ? "Signal lost" : "Run ended"}
              </div>
              <h2>{s.score} pts</h2>
              <div>{c.rank}</div>
              <div className="cp-stats">
                {[
                  clock(s.ticks) + " survived",
                  Math.floor(s.x / 10) + " m",
                  s.highest + "× best combo",
                  s.cleared + " cleared",
                  s.gates + " gates",
                  s.near + " near misses",
                  s.fragments + " shards",
                  s.dimension + " dimensions",
                ].map((v) => (
                  <span key={v}>{v}</span>
                ))}
              </div>
              {c.achievements.length > 0 && (
                <div>
                  Milestones ·{" "}
                  {c.achievements.map((n) => clock(n * RATE)).join(" · ")}
                </div>
              )}
              <RunSummary
                game="cloudpulse"
                rank={c.rank}
                retry={() => start(s.practice)}
              />
              <button className="cp-primary" onClick={() => start(s.practice)}>
                Play again
              </button>
              <div className="cp-row">
                <button onClick={() => go("board")}>View leaderboard</button>
                <button onClick={() => go("menu")}>Main menu</button>
              </div>
            </>
          )}
          {!fromSolo && (
            <button className="cp-back" onClick={back}>
              <ArrowLeft /> Back to arcade
            </button>
          )}
        </div>
      )}
    </div>
  );
}
