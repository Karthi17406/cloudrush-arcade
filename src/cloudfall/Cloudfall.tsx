import { useEffect, useMemo, useRef, useState } from "react";
import {
  Flag,
  ArrowLeft,
  Maximize,
  Volume2,
  VolumeX,
  Pause,
  Music,
  RotateCcw,
  ChevronRight,
} from "lucide-react";
import { get, set } from "../client";
import { makeScene } from "./scene";
import { foley } from "./foley";
import { upload } from "./submit";
import {
  profile as progress,
  save,
  reward,
  levels,
  themes,
  skins,
} from "./rewards";
import {
  multiplier,
  dailySeed,
  HZ,
  createRun,
  step,
  pilot,
  keySpeed,
  type Mode,
  type Run,
} from "./engine";
import { arcadePoints } from "./points";
import "./cloudfall.css";

type Page =
  | "menu"
  | "help"
  | "board"
  | "settings"
  | "locker"
  | "run"
  | "paused"
  | "ending"
  | "results";
type Row = { name: string; score: number; points: number; mode?: string };
const labels = {
  daily: "Daily descent",
  endless: "Endless mode",
  practice: "Practice",
};
const profile = (name: string, mode: Mode) => "cloudfall:" + mode + ":" + name;
function best(name: string, mode: Mode) {
  return Number(localStorage.getItem(profile(name, mode)) || 0);
}
function controller() {
  return {
    page: "menu" as Page,
    run: createRun("practice"),
    keys: new Set<string>(),
    retire: false,
    drag: 0,
    origin: 0,
    pauseAt: 0,
    finishAt: 0,
    net: null as ReturnType<typeof upload> | null,
    skin: 0,
    theme: -1,
    record: false,
    personalBest: 0,
    name: "",
    sound: foley(),
    volume: 0,

    auto: false,
    idle: performance.now(),
    lastCue: "",
    messageAt: 0,
    points: 0,
  };
}
function Total({ score }: { score: number }) {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let frame = 0;
    function draw(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / 480));
      setTotal(Math.round(score * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [score]);
  return <div className="cf-total">{total}</div>;
}
function Scores({ initial }: { initial: Mode }) {
  const [tab, choose] = useState<string>(
      initial === "daily" ? "daily" : "endless",
    ),
    [rows, show] = useState<Row[]>([]),
    [status, note] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    show([]);
    note("Loading…");
    fetch(
      tab === "arcade" ? "/arcade/points" : "/cloudfall/board?mode=" + tab,
      { signal: abort.signal },
    )
      .then((r) => r.json())
      .then((data: Row[]) => {
        show(data);
        note(data.length ? "" : "No runs yet.");
      })
      .catch(() => {
        if (!abort.signal.aborted) note("Leaderboard offline");
      });
    return () => abort.abort();
  }, [tab]);
  return (
    <>
      <h2>Leaderboard</h2>
      <div className="cf-tabs">
        {["endless", "daily", "arcade"].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => choose(t)}>
            {t}
          </button>
        ))}
      </div>
      {status}
      <ol>
        {rows.map((r, i) => (
          <li key={i}>
            {r.name} {r.mode && "· " + r.mode}{" "}
            <strong>{tab === "arcade" ? r.points + " AP" : r.score}</strong>
          </li>
        ))}
      </ol>
    </>
  );
}
export default function Cloudfall({ back }: { back: () => void }) {
  const [c] = useState(controller),
    canvas = useRef<HTMLCanvasElement>(null),
    audio = useRef<HTMLAudioElement>(null);
  const [page, show] = useState<Page>("menu"),
    [, refresh] = useState(0);
  const [name, rename] = useState(
    get().name === "Scout" && !localStorage.name ? "" : get().name,
  );
  const [muted, mute] = useState(localStorage.cfMute === "true"),
    [vol, volume] = useState(Number(localStorage.cfVolume ?? 0.54)),
    [music, playMusic] = useState(localStorage.cfMusic === "true"),
    [fx, setFx] = useState(Number(localStorage.cfFx ?? 0.75)),
    [bg, setBg] = useState(Number(localStorage.cfBg ?? 0.25)),
    [enabled, enable] = useState(false);
  const pilot = name.trim() || "Guest";
  const [lockerVersion, changed] = useState(0);
  const inventory = useMemo(() => progress(pilot), [pilot, lockerVersion]);
  c.skin = inventory.skin;
  c.theme = inventory.theme;
  const [leaders, load] = useState<Row[]>([]);
  const [rank, place] = useState(""),
    [badges, unlock] = useState<string[]>([]);
  const [failure, fail] = useState(false);

  const pointer = useRef<{ id: number; x: number } | null>(null);
  function go(next: Page) {
    surfaceTop();
    c.page = next;
    c.idle = performance.now();
    c.keys.clear();
    c.drag = 0;
    pointer.current = null;
    show(next);
  }
  function surfaceTop() {
    canvas.current?.parentElement?.scrollTo(0, 0);
  }
  function begin(mode: Mode) {
    c.sound.unlock();
    const guest = name.trim() || "Guest";
    c.name = guest;
    c.personalBest = best(guest, mode);
    if (name.trim()) {
      set({ name: guest });
      localStorage.name = guest;
    }
    c.net?.close();
    c.retire = false;
    c.record = false;
    c.messageAt = 0;
    c.auto = false;
    c.run = createRun(
      mode,
      mode === "daily" ? dailySeed() : Math.floor(Math.random() * 2147483647),
    );
    c.net = mode === "practice" ? null : upload(c.run, guest, place);
    c.sound.play("restart");
    c.origin = performance.now();
    place("Submitting…");
    load([]);
    unlock([]);
    go("run");
  }
  useEffect(() => {
    if (page !== "run" || c.run.mode === "practice") return;
    const cancel = new AbortController();
    fetch("/cloudfall/board?mode=" + c.run.mode, { signal: cancel.signal })
      .then((r) => r.json())
      .then(load)
      .catch(() => {});
    return () => cancel.abort();
  }, [page, c]);
  function pause() {
    if (c.page === "run") {
      c.pauseAt = performance.now();
      go("paused");
    } else if (c.page === "paused") {
      c.origin += performance.now() - c.pauseAt;
      go("run");
    }
  }
  useEffect(() => {
    c.volume = muted ? 0 : vol;
    c.sound.volume(c.volume * fx);
    localStorage.cfMusic = String(music);
    localStorage.cfFx = String(fx);
    localStorage.cfBg = String(bg);
    if (page === "paused") c.sound.sleep();
    localStorage.cfMute = String(muted);
    localStorage.cfVolume = String(vol);
    const a = audio.current!;
    a.volume = c.volume * bg;
    if (enabled && music && !muted && page !== "paused" && !document.hidden)
      a.play().catch(() => {});
    else a.pause();
  }, [enabled, music, muted, vol, page, c, fx, bg]);
  useEffect(() => {
    const surface = canvas.current!;
    const soundtrack = audio.current!;
    let view: ReturnType<typeof makeScene>;
    try {
      view = makeScene(surface);
    } catch (e) {
      console.error(e);
      fail(true);
      return;
    }
    const abort = new AbortController();
    let frame = 0,
      last = performance.now(),
      rendered = 0;
    function finish(s: Run, now: number) {
      c.finishAt = now;
      go("ending");
      const key = profile(c.name, s.mode),
        record = s.score > best(c.name, s.mode);
      if (record) localStorage.setItem(key, String(s.score));
      c.record = record;
      if (record) c.sound.play("record");
      if (s.mode === "practice") return;
      const data = progress(c.name);
      unlock(reward(data, s, record));
      save(c.name, data);
      changed((v) => v + 1);
    }
    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      const dt = Math.max(0, Math.min(0.06, (now - last) / 1000));
      last = now;
      if (c.page === "results" && now - c.idle > 45000) {
        rename("");
        menu();
        c.idle = now - 18001;
      }
      const intro = ["menu", "board", "help", "locker", "settings"].includes(
        c.page,
      );
      if (c.page === "menu" && now - c.idle > 18000 && !c.auto) {
        c.auto = true;
        c.run = createRun("practice");
        refresh((v) => v + 1);
      }
      if (intro && c.auto) {
        const s = c.run;
        for (let i = 0; i < Math.round(dt * HZ); i++) {
          step(s, pilot(s));
        }
        if (s.end) c.run = createRun("practice");
      } else if (intro) {
        c.run.angle += dt * 0.32;
        c.run.depth = -0.08 - 1.35 * Math.abs(Math.sin(now * 0.0024));
      }
      const s = c.run;
      if (c.page === "run") {
        let awarded = 0;
        s.cue = (event, amount) => {
          view.effect(event, s);
          c.sound.play(event, s.combo);
          awarded += amount;
          if (amount) {
            c.lastCue =
              event === "pass"
                ? ""
                : event === "combo"
                  ? s.combo + " drops"
                  : event;
            c.points = awarded;
            c.messageAt = now;
          }
        };
        const right = c.keys.has("KeyD") || c.keys.has("ArrowRight"),
          left = c.keys.has("KeyA") || c.keys.has("ArrowLeft");
        const until = Math.floor(((now - c.origin) * HZ) / 1000);
        while (s.tick < until && !s.end) {
          const drag = Math.max(-127, Math.min(127, Math.round(c.drag)));
          c.drag -= drag;
          const turn =
            c.retire && s.tick > 0
              ? -128
              : Math.max(
                  -127,
                  Math.min(
                    127,
                    drag + keySpeed(s) * (Number(right) - Number(left)),
                  ),
                );
          step(s, turn);
          c.net?.push(turn);
        }
        if (s.end) finish(s, now);
        if (now - rendered > 50 || awarded) {
          refresh((v) => v + 1);
          rendered = now;
        }
      }
      if (c.page === "ending" && now - c.finishAt > 320) go("results");
      if (c.page !== "paused" && c.page !== "results")
        view.draw(c.run, dt, intro, skins[c.skin][1], c.theme);
    }
    function activity() {
      c.idle = performance.now();
      if (c.auto) {
        c.auto = false;
        c.run = createRun("practice");
        refresh((v) => v + 1);
      }
    }
    function keyboard(e: KeyboardEvent) {
      activity();
      if (e.code === "Escape" && !e.repeat) {
        c.sound.unlock();
        pause();
        return;
      }
      if (
        c.page === "run" &&
        ["KeyA", "KeyD", "ArrowLeft", "ArrowRight"].includes(e.code)
      ) {
        e.preventDefault();
        c.keys.add(e.code);
      }
    }
    function clear() {
      c.keys.clear();
      c.drag = 0;
      pointer.current = null;
    }
    const opts = { signal: abort.signal };
    window.addEventListener("keydown", keyboard, opts);
    window.addEventListener("keyup", (e) => c.keys.delete(e.code), opts);
    window.addEventListener("blur", clear, opts);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) {
          clear();
          if (c.page === "run") pause();
          soundtrack.pause();
          c.sound.sleep();
        } else if (
          c.page !== "paused" &&
          localStorage.cfMusic === "true" &&
          c.volume
        )
          void soundtrack.play().catch(() => {});
      },
      opts,
    );
    window.addEventListener("pointerdown", activity, opts);
    frame = requestAnimationFrame(draw);
    return () => {
      abort.abort();
      cancelAnimationFrame(frame);
      view.dispose();
      soundtrack.pause();
      soundtrack.removeAttribute("src");
      soundtrack.load();
      c.net?.close();
      c.sound.dispose();
    };
  }, [c]);
  const s = c.run,
    practice = s.mode === "practice",
    active = page === "run" || page === "ending";
  const finishLabel = s.end === "retired" ? "Run banked" : "Game over";
  function menu() {
    c.net?.close();
    c.net = null;
    c.auto = false;
    c.run = createRun("practice");
    go("menu");
  }
  return (
    <div
      className="cf"
      data-page={page}
      onClickCapture={(e) => {
        if ((e.target as Element).closest("button")) {
          enable(true);
          c.sound.unlock();
          if (c.page !== "run" && c.page !== "paused") c.sound.play("button");
        }
      }}
    >
      <div className="cf-cloud" aria-hidden="true" />
      <canvas
        ref={canvas}
        aria-label="Cloudfall tower"
        onPointerDown={(e) => {
          if (c.page !== "run" || c.run.end) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointer.current = { id: e.pointerId, x: e.clientX };
        }}
        onPointerMove={(e) => {
          const p = pointer.current;
          if (!p || p.id !== e.pointerId || c.page !== "run" || c.run.end)
            return;
          c.drag +=
            ((e.clientX - p.x) * 2000 * Math.PI) /
            Math.min(420, innerWidth * 0.83);
          p.x = e.clientX;
        }}
        onLostPointerCapture={() => (pointer.current = null)}
      />
      <audio ref={audio} src="/retro-game.mp3" preload="none" loop />
      <div className="cf-tools">
        <button
          aria-label={muted ? "Unmute" : "Mute"}
          onClick={() => mute(!muted)}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        {!active && page !== "paused" && (
          <button aria-label="Audio settings" onClick={() => go("settings")}>
            <Music />
          </button>
        )}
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
        {page === "run" && (
          <button
            aria-label="Finish run"
            title="Finish run"
            onClick={() => (c.retire = true)}
          >
            <Flag />
          </button>
        )}
        {page === "run" && (
          <button aria-label="Pause" onClick={pause}>
            <Pause />
          </button>
        )}
      </div>
      {failure ? (
        <div className="cf-panel">
          WebGL is unavailable. Enable hardware acceleration to play.
          <button onClick={back}>Back to arcade</button>
        </div>
      ) : page === "menu" ? (
        <div className="cf-intro">
          <div className="cf-kicker">Cloud9 × JetBrains · Fan arcade</div>
          <h1>Cloudfall</h1>
          <div className="cf-tag">Endless descent</div>
          <p>
            Drag or press A / D to turn. Drop through gaps. Avoid striped red.
          </p>
          <input
            type="text"
            aria-label="Nickname"
            placeholder="Guest nickname"
            maxLength={14}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
          <button className="primary" onClick={() => begin("endless")}>
            Play endless <ChevronRight />
          </button>
          <div className="cf-pair">
            <button onClick={() => begin("daily")}>Daily descent</button>
            <button onClick={() => begin("practice")}>Practice</button>
          </div>
          <div className="cf-pair">
            <button onClick={() => go("board")}>Leaderboard</button>
            <button onClick={() => go("help")}>How to play</button>
          </div>
          <button onClick={() => go("locker")}>
            Locker · {inventory.coins} coins
          </button>
          <button className="cf-link" onClick={back}>
            <ArrowLeft />
            Back to arcade
          </button>
          {c.auto && <div className="cf-demo">Demo · Tap to play</div>}
        </div>
      ) : active ? (
        <>
          <div className="cf-hud">
            <div>
              Score
              <strong key={s.score} className="cf-points">
                {s.score}
              </strong>
              {leaders.length > 0 &&
                s.score > leaders[leaders.length - 1].score &&
                "Live #" +
                  (1 + leaders.filter((r) => r.score >= s.score).length)}
            </div>
            <div>
              Cleared<strong>{s.cleared}</strong>
            </div>
            <div>
              Best<strong>{Math.max(s.score, c.personalBest)}</strong>
            </div>
          </div>
          <div className="cf-status">
            <div>
              {themes[c.theme < 0 ? Math.floor(s.cleared / 10) % 5 : c.theme]}
            </div>
            <div key={s.score} className="cf-points">
              {s.coins} coins · {multiplier(s.combo)}× combo{" "}
            </div>
          </div>
          {page === "run" &&
            c.messageAt > c.origin &&
            performance.now() - c.messageAt < 650 && (
              <div className="cf-pop" key={c.messageAt}>
                {c.lastCue} {c.points > 0 && "+" + c.points}
              </div>
            )}
          {page === "ending" && <div className="cf-center">{finishLabel}</div>}
        </>
      ) : (
        <div className="cf-panel">
          {page === "paused" ? (
            <>
              <h2>Paused</h2>
              <button className="primary" onClick={pause}>
                Resume
              </button>
              <button onClick={() => begin(s.mode)}>
                <RotateCcw />
                Restart
              </button>
              <button
                onClick={() => {
                  c.retire = true;
                  pause();
                }}
              >
                Finish run
              </button>
            </>
          ) : page === "help" ? (
            <>
              <h2>How to play</h2>
              <p>
                Drag or hold A / D or ← / → to rotate. Every ring is broken into
                islands with several openings. Any contact with striped red ends
                your run, even its edge and even during a combo.
              </p>
              <p>
                Chain drops to multiply 10 points up to 8×. Three drops add 50
                points and five add 100.
              </p>
              <p>
                Gold tiles pay three coins once. Rings pay one. Press Esc to
                pause.
              </p>
              <p>
                Daily descent shares one course per UTC day. Practice is
                unranked.
              </p>
            </>
          ) : page === "settings" ? (
            <>
              <h2>Audio</h2>
              <button aria-pressed={music} onClick={() => playMusic(!music)}>
                Music {music ? "on" : "off"}
              </button>
              {(
                [
                  ["Master", vol, volume],
                  ["Sound effects", fx, setFx],
                  ["Music volume", bg, setBg],
                ] as const
              ).map(([title, val, change]) => (
                <label className="cf-slider" key={title}>
                  {title}
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step=".01"
                    value={val}
                    onChange={(e) => change(Number(e.target.value))}
                  />
                  {Math.round(val * 100)}%
                </label>
              ))}
            </>
          ) : page === "locker" ? (
            <>
              <h2>Locker</h2>
              <div>
                {inventory.coins} coins · Best chain {inventory.combo} ·{" "}
                {inventory.depth} decks
              </div>
              <div className="cf-pair">
                {skins.map(([title, color], i) => (
                  <button
                    key={title}
                    aria-pressed={inventory.skin === i}
                    style={{ color }}
                    disabled={inventory.coins < i * 20}
                    onClick={() => {
                      save(pilot, { ...inventory, skin: i });
                      changed((v) => v + 1);
                    }}
                  >
                    {title}
                    {inventory.coins < i * 20 ? " " + 20 * i : ""}
                  </button>
                ))}
              </div>
              <div className="cf-themes">
                {["Auto", ...themes].map((title, i) => (
                  <button
                    key={title}
                    aria-pressed={inventory.theme === i - 1}
                    disabled={i > 0 && inventory.depth < levels[i - 1]}
                    onClick={() => {
                      save(pilot, { ...inventory, theme: i - 1 });
                      changed((v) => v + 1);
                    }}
                  >
                    {title}
                    {i && inventory.depth < levels[i - 1]
                      ? " · " + levels[i - 1] + " decks"
                      : ""}
                  </button>
                ))}
              </div>
              <div>
                {inventory.awards.join(" · ") ||
                  "Earn coins to unlock orbs. Clear decks to unlock themes."}
              </div>
            </>
          ) : page === "board" ? (
            <Scores initial={s.mode} />
          ) : (
            <>
              <div className="cf-kicker">
                {labels[s.mode]} · {c.name}
              </div>
              <h2>{finishLabel}</h2>
              {c.record && <div className="cf-record">New personal best</div>}
              <Total score={s.score} />
              <div>
                {practice
                  ? "Practice · unranked"
                  : rank +
                    " · " +
                    arcadePoints("cloudfall-" + s.mode, s.score) +
                    " AP"}
              </div>
              <div className="cf-stats">
                <span>Best {best(c.name, s.mode)}</span>
                <span>{s.cleared} cleared</span>
                <span>{s.highest}× combo</span>
                <span>{s.coins} coins</span>
              </div>
              {badges.length > 0 && (
                <div className="cf-kicker">New · {badges.join(" · ")}</div>
              )}
              <button
                className="primary"
                autoFocus
                onClick={() => begin(s.mode)}
              >
                Play again
              </button>
              <button onClick={() => go("board")}>Leaderboard</button>
            </>
          )}
          <button onClick={menu}>Main menu</button>
          <button className="cf-link" onClick={back}>
            Back to arcade
          </button>
        </div>
      )}
    </div>
  );
}
