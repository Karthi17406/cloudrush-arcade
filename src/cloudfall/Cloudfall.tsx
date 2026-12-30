import { apiFetch } from "../backend";
import { useContext } from "react";
import { FromSolo } from "../SoloReturn";
import { WireField } from "../WireField";
import {
  beginCasual,
  endlessBest,
  casualPlayerId,
  track,
  type Casual,
} from "../platform/casual";
import { adapters } from "../platform/adapters";
import { RunSummary } from "../platform/Results";
import type { Config } from "../platform/lifecycle";
import { guest as profileGuest, records } from "../platform/guest";
import { useEffect, useRef, useState } from "react";
import {
  Flag,
  ArrowLeft,
  Maximize,
  Volume2,
  VolumeX,
  Pause,
  Music,
  RotateCcw,
  Shield,
  ChevronRight,
} from "lucide-react";
import { get, set } from "../client";
import { makeScene } from "./scene";
import { effects } from "./audio";
import {
  CORE,
  HZ,
  SEED,
  createRun,
  step,
  wrap,
  rotation,
  type Mode,
  type Run,
  REPLAY_LIMIT,
} from "./engine";
import type { Listener } from "../platform/lifecycle";
import {
  challengeConfig,
  initializeChallenge,
  type CloudfallMetrics,
} from "./adapter";
import { arcadePoints } from "./points";
import "./cloudfall.css";

type Page =
  "menu" | "help" | "board" | "count" | "run" | "paused" | "ending" | "results";
type Row = { name: string; score: number; points: number; mode?: string };
const labels = {
  challenge: "60-second challenge",
  endless: "Endless mode",
  practice: "Practice",
};
const profile = (name: string, mode: Mode) => "cloudfall:" + mode + ":" + name;
function best(name: string, mode: Mode) {
  return Number(records().getItem(profile(name, mode)) || 0);
}
// Casual replay identifiers only. Also works over plain HTTP on a LAN.
function attemptId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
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
    personalBest: 0,
    inputs: [] as number[],
    name: "",
    sound: effects(),
    volume: 0,
    casual: null as Casual | null,
    challenge: null as ReturnType<typeof initializeChallenge> | null,
    upload: null as AbortController | null,
    clock: 0,
    auto: false,
    idle: performance.now(),
    lastCue: "",
    messageAt: 0,
    points: 0,
  };
}
function Scores() {
  const [tab, choose] = useState("challenge"),
    [rows, show] = useState<Row[]>([]),
    [status, note] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    show([]);
    note("Loading…");
    apiFetch(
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
        {["challenge", "endless", "arcade"].map((t) => (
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
type Props = {
  quick?: boolean | "endless";
  back: () => void;
  playerId?: string;
  competition?: {
    local?: boolean;
    config: Config;
    origin: number;
    submit: (inputs: Int8Array) => void;
  };
  onChallengeEvent?: Listener<CloudfallMetrics>;
};
export default function Cloudfall({
  quick,
  back,
  playerId,
  onChallengeEvent,
  competition,
}: Props) {
  const [c] = useState(controller),
    canvas = useRef<HTMLCanvasElement>(null),
    audio = useRef<HTMLAudioElement>(null);
  const [page, show] = useState<Page>("menu"),
    [, refresh] = useState(0);
  const [name, rename] = useState(
    get().name === "Scout" && !records().getItem("name") ? "" : get().name,
  );
  const [muted, mute] = useState(localStorage.cfMute === "true"),
    [vol, volume] = useState(Number(localStorage.cfVolume ?? 0.54)),
    [music, playMusic] = useState(false);
  const [leaders, load] = useState<Row[]>([]);
  const [rank, place] = useState(""),
    [badges, unlock] = useState<string[]>([]);
  const [failure, fail] = useState(false);
  const [count, countdown] = useState(3);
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
  function releaseAttempt() {
    c.casual?.dispose();
    c.casual = null;
    c.challenge?.dispose();
    c.challenge = null;
    c.upload?.abort();
    c.upload = null;
    c.inputs = [];
  }
  function begin(mode: Mode) {
    c.sound.unlock();
    const guest = name.trim() || "Guest";
    c.name = guest;
    c.personalBest = Math.max(
      best(guest, mode),
      mode === "endless" ? endlessBest("cloudfall") : 0,
    );
    if (!competition && name.trim()) {
      set({ name: guest });
      records().setItem("name", guest);
    }
    const retry =
      mode === "challenge" ? c.challenge?.restart(attemptId()) : null;
    releaseAttempt();
    c.retire = false;
    c.lastCue = "";
    c.points = 0;
    c.auto = false;
    if (mode === "challenge") {
      c.challenge =
        retry ??
        initializeChallenge(
          competition?.config ??
            challengeConfig({
              playerId: playerId ?? casualPlayerId(),
              sessionId: attemptId(),
              attemptId: attemptId(),
            }),
          competition
            ? onChallengeEvent
            : (event) => {
                track(event);
                onChallengeEvent?.(event);
              },
        );
    }
    c.run =
      c.challenge?.run ??
      createRun(
        mode,
        mode === "endless" ? Math.floor(Math.random() * 2147483647) : SEED,
      );
    if (mode !== "challenge")
      c.casual = beginCasual(
        "cloudfall",
        mode === "practice" ? "practice" : "endless-arcade",
        c.run.seed,
      );
    c.origin = competition?.origin ?? performance.now() + 3000;
    c.clock = 4;
    place("");
    load([]);
    unlock([]);
    countdown(3);
    go("count");
  }
  useEffect(() => {
    if (competition || page !== "count" || c.run.mode === "practice") return;
    const cancel = new AbortController();
    apiFetch("/cloudfall/board?mode=" + c.run.mode, { signal: cancel.signal })
      .then((r) => r.json())
      .then(load)
      .catch(() => {});
    return () => cancel.abort();
  }, [page, c]);
  function pause() {
    if (c.run.mode !== "practice") return;
    if (c.page === "run") {
      c.casual?.pause();
      c.pauseAt = performance.now();
      go("paused");
    } else if (c.page === "paused") {
      c.casual?.resume();
      c.origin += performance.now() - c.pauseAt;
      go("run");
    }
  }
  useEffect(() => {
    c.volume = muted ? 0 : vol;
    localStorage.cfMute = String(muted);
    localStorage.cfVolume = String(vol);
    const a = audio.current!;
    a.volume = c.volume * 0.35;
    if (music && !muted && page !== "paused")
      a.play().catch(() => playMusic(false));
    else a.pause();
  }, [music, muted, vol, page, c]);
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
    if (competition) begin("challenge");
    const abort = new AbortController();
    let frame = 0,
      last = performance.now(),
      rendered = 0;
    function finish(s: Run, now: number) {
      if (c.page !== "run") return;
      c.finishAt = now;
      go("ending");
      if (competition && c.challenge) {
        competition.submit(c.challenge.replayInputs());
        return;
      }
      c.casual?.finish(
        adapters.cloudfall(s),
        s.end === "fatal"
          ? "eliminated"
          : s.end === "win"
            ? "completed"
            : "retired",
      );
      const key = profile(c.name, s.mode),
        record = s.score > c.personalBest;
      if (record) records().setItem(key, String(s.score));
      const achievements = [
        s.highest >= 3 && "Cloud Burst",
        s.highest >= 5 && "Chain five",
        s.rings >= 3 && "Fully charged",
        s.end === "win" && "Core runner",
      ].filter((v): v is string => !!v);
      const badgeKey = "cfBadges:" + c.name,
        prior: string[] = JSON.parse(records().getItem(badgeKey) || "[]");
      unlock([
        ...(record ? ["Personal best"] : []),
        ...achievements.filter((a) => !prior.includes(a)),
      ]);
      records().setItem(
        badgeKey,
        JSON.stringify([...new Set([...prior, ...achievements])]),
      );
      if (s.mode === "practice") return;
      if (c.inputs.length > REPLAY_LIMIT) {
        place("Replay too long for leaderboard");
        return;
      }
      const upload = (c.upload = new AbortController());
      const params = new URLSearchParams({
        mode: s.mode,
        name: c.name,
        seed: String(s.seed),
        id: c.challenge?.result?.config.attemptId ?? attemptId(),
      });
      place("Submitting…");
      apiFetch("/cloudfall/run?" + params, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: c.challenge?.replayInputs() ?? new Int8Array(c.inputs),
        signal: upload.signal,
      })
        .then(async (r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .then((data) => {
          if (!upload.signal.aborted) place("Rank #" + data.rank);
        })
        .catch(() => {
          if (!upload.signal.aborted) place("Local only · rank unavailable");
        });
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
      const intro = ["menu", "board", "help"].includes(c.page);
      if (c.page === "menu" && now - c.idle > 18000 && !c.auto) {
        c.auto = true;
        c.run = createRun("practice");
        refresh((v) => v + 1);
      }
      if (intro && c.auto) {
        const s = c.run;
        for (let i = 0; i < Math.round(dt * HZ); i++) {
          const p = s.decks[0];
          step(s, p ? Math.round(-wrap(rotation(s, p)) * 360) : 0);
        }
        if (s.end) c.run = createRun("practice");
      } else if (intro) {
        c.run.angle += dt * 0.32;
        c.run.depth = -0.08 - 1.35 * Math.abs(Math.sin(now * 0.0024));
      }
      if (c.page === "count") {
        const n = Math.max(0, Math.ceil((c.origin - now) / 1000));
        if (n !== c.clock) {
          countdown(n);
          c.clock = n;
          c.sound.play("tick", c.volume);
        }
        if (!n) {
          c.casual?.start();
          c.challenge?.start();
          go("run");
        }
      }
      const s = c.run;
      if (c.page === "run") {
        let awarded = 0;
        s.cue = (event, amount) => {
          view.effect(event);
          c.sound.play(event, c.volume);
          awarded += amount;
          if (
            amount ||
            ["block", "unstable", "shield", "burst"].includes(event)
          ) {
            c.lastCue =
              event === "pass"
                ? ""
                : event === "break"
                  ? "Smash"
                  : event === "block"
                    ? "Blocked"
                    : event === "unstable"
                      ? "Unstable!"
                      : event === "burst"
                        ? "Cloud Burst"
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
                  Math.min(127, drag + 63 * (Number(right) - Number(left))),
                );
          if (c.challenge) c.challenge.advance(turn);
          else {
            // Retain one overflow marker so a truncated replay is never submitted.
            if (s.mode === "endless" && c.inputs.length <= REPLAY_LIMIT)
              c.inputs.push(turn);
            step(s, turn);
          }
        }
        c.casual?.advance(adapters.cloudfall(s));
        if (c.challenge ? c.challenge.result : s.end) finish(s, now);
        if (now - rendered > 50 || awarded) {
          refresh((v) => v + 1);
          rendered = now;
        }
      }
      if (
        !competition &&
        c.page === "ending" &&
        now - c.finishAt > (s.end === "win" ? 1650 : 650)
      )
        go("results");
      if (c.page !== "paused" && c.page !== "results")
        view.draw(c.run, dt, intro);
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
    window.addEventListener("pointerdown", activity, opts);
    frame = requestAnimationFrame(draw);
    return () => {
      releaseAttempt();
      abort.abort();
      cancelAnimationFrame(frame);
      view.dispose();
      soundtrack.pause();
      soundtrack.removeAttribute("src");
      soundtrack.load();
      c.sound.dispose();
    };
  }, [c]);
  useEffect(() => {
    if (quick) begin(quick === "endless" ? "endless" : "challenge");
  }, []);
  const s = c.run,
    practice = s.mode === "practice",
    active = page === "run" || page === "count" || page === "ending";
  const fromSolo = useContext(FromSolo);
  const seconds = s.tick / HZ;
  const finishLabel =
    s.end === "retired"
      ? "Run banked"
      : s.end === "win"
        ? "Core reached"
        : s.end === "timeout"
          ? "Time’s up"
          : "Signal lost";
  function menu() {
    releaseAttempt();
    c.auto = false;
    c.run = createRun("practice");
    go("menu");
  }
  return (
    <div className="cf" data-page={page}>
      <canvas
        ref={canvas}
        aria-label="Cloudfall tower"
        onPointerDown={(e) => {
          if (c.page !== "run") return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointer.current = { id: e.pointerId, x: e.clientX };
        }}
        onPointerMove={(e) => {
          const p = pointer.current;
          if (!p || p.id !== e.pointerId) return;
          c.drag +=
            ((e.clientX - p.x) * 2000 * Math.PI) /
            Math.min(420, innerWidth * 0.83);
          p.x = e.clientX;
        }}
        onLostPointerCapture={() => (pointer.current = null)}
      />
      {!active && <WireField />}
      <audio ref={audio} src="/retro-game.mp3" preload="none" loop />
      <div className="cf-tools">
        <button
          aria-label={muted ? "Unmute" : "Mute"}
          onClick={() => mute(!muted)}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        {!active && (
          <>
            <input
              aria-label="Volume"
              type="range"
              min="0"
              max="1"
              step=".01"
              value={vol}
              onChange={(e) => volume(Number(e.target.value))}
            />
            <button
              aria-pressed={music}
              aria-label="Music"
              onClick={() => playMusic(!music)}
            >
              <Music />
            </button>
          </>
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
        {page === "run" && s.mode === "endless" && (
          <button
            aria-label="Finish endless run"
            title="Finish endless run"
            onClick={() => (c.retire = true)}
          >
            <Flag />
          </button>
        )}
        {page === "run" && practice && (
          <button aria-label="Pause practice" onClick={pause}>
            <Pause />
          </button>
        )}
      </div>
      {failure ? (
        <div className="cf-panel">
          WebGL is unavailable. Enable hardware acceleration to play.
          {!fromSolo && <button onClick={back}>Back to arcade</button>}
        </div>
      ) : page === "menu" ? (
        <div className="cf-intro">
          <div className="cf-kicker">Cloud9 × JetBrains · Fan arcade</div>
          <h1>Cloudfall</h1>
          <div className="cf-tag">60 seconds to core</div>
          <p>Drag or press A / D to turn. Drop through gaps. Avoid red.</p>
          <input
            type="text"
            aria-label="Nickname"
            readOnly={!!profileGuest}
            title={
              profileGuest ? "Edit your nickname in Fan Passport" : undefined
            }
            placeholder="Guest nickname"
            maxLength={14}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
          <button className="primary" onClick={() => begin("challenge")}>
            Play challenge <ChevronRight />
          </button>
          <div className="cf-pair">
            <button onClick={() => begin("endless")}>Endless mode</button>
            <button onClick={() => begin("practice")}>Practice</button>
          </div>
          <div className="cf-pair">
            <button onClick={() => go("board")}>Leaderboard</button>
            <button onClick={() => go("help")}>How to play</button>
          </div>
          {!fromSolo && (
            <button className="cf-link" onClick={back}>
              <ArrowLeft />
              Back to arcade
            </button>
          )}
          {c.auto && <div className="cf-demo">Demo · Tap to play</div>}
        </div>
      ) : active ? (
        <>
          <div className="cf-hud">
            <div>
              Score<strong>{s.score}</strong>
              {leaders.length > 0 &&
                s.score > leaders[leaders.length - 1].score &&
                "Live #" +
                  (1 + leaders.filter((r) => r.score >= s.score).length)}
            </div>
            <div>
              {s.mode === "challenge" ? "Remaining" : labels[s.mode]}
              <strong>
                {s.mode === "challenge"
                  ? Math.ceil(60 - seconds)
                  : Math.floor(seconds)}
                s
              </strong>
            </div>
            <div>
              {competition ? (
                competition.local ? (
                  "Local"
                ) : (
                  "Provisional"
                )
              ) : (
                <>
                  Best<strong>{Math.max(s.score, c.personalBest)}</strong>
                </>
              )}
            </div>
          </div>
          <div className="cf-rail">
            <div
              style={{
                height:
                  ((s.mode === "endless" ? s.cleared % CORE : s.cleared) *
                    100) /
                    CORE +
                  "%",
              }}
            />
          </div>
          <div className="cf-status">
            <div>
              {s.cleared}
              {s.mode !== "endless" && " / " + CORE} cleared · {s.rings} rings
            </div>
            <div>
              {s.combo}× combo {s.shield && <Shield size={18} />}
            </div>
            <div className="cf-energy">
              {s.burst ? "Burst · " + s.burst + " smashes" : "Cloud burst"}
              <meter min={0} max={3} value={s.burst ? 3 : s.charge} />
            </div>
          </div>
          {page === "count" && (
            <div className="cf-center">
              <strong key={count}>{count}</strong>Drag ↔ or use A / D
            </div>
          )}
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
              <h2>Practice paused</h2>
              <button className="primary" onClick={pause}>
                Resume
              </button>
              <button onClick={() => begin("practice")}>
                <RotateCcw />
                Restart
              </button>
            </>
          ) : page === "help" ? (
            <>
              <h2>How to play</h2>
              <p>
                Drag sideways or hold A / D or ← / →. Turn gaps under the orb.
                Silver bounces, red ends your run. Purple decks flash before
                collapsing.
              </p>
              <p>
                Clear 48 decks in 60 seconds. Each is worth 10. Chain 3 drops
                for +50 and two automatic smashes worth +30 each. Chain 5 for
                +100.
              </p>
              <p>
                Gold rings give +25. Three charge a smash. A violet shield
                blocks one hit. The core gives +500 and 10 per full second left.
              </p>
              <p>
                Challenge and Endless are ranked. Use the flag to finish
                Endless. Practice is untimed and unranked. Press Esc to pause
                practice.
              </p>
            </>
          ) : page === "board" ? (
            <Scores />
          ) : (
            <>
              <div className="cf-kicker">
                {labels[s.mode]} · {c.name}
              </div>
              <h2>{finishLabel}</h2>
              <div className="cf-total">{s.score}</div>
              <div>
                {practice
                  ? "Practice · unranked"
                  : rank +
                    " · " +
                    arcadePoints("cloudfall-" + s.mode, s.score) +
                    " legacy AP"}
              </div>
              <div className="cf-stats">
                <span>{s.cleared} cleared</span>
                <span>{s.highest}× combo</span>
                <span>{s.rings} rings</span>
                <span>{seconds.toFixed(2)}s</span>
              </div>
              {badges.length > 0 && (
                <div className="cf-kicker">New · {badges.join(" · ")}</div>
              )}
              <RunSummary
                game="cloudfall"
                rank={rank}
                retry={() => begin(s.mode)}
              />
              <button className="primary" onClick={() => begin(s.mode)}>
                Play again
              </button>
            </>
          )}
          <button onClick={menu}>Main menu</button>
          {!fromSolo && (
            <button className="cf-link" onClick={back}>
              Back to arcade
            </button>
          )}
        </div>
      )}
    </div>
  );
}
