import { useEffect, useReducer, useRef, useState } from "react";
import {
  ArrowLeft,
  Play,
  Pause,
  Trophy,
  Volume2,
  VolumeX,
  Coins,
} from "lucide-react";
import {
  createRun,
  zoneLabels,
  step,
  multiplier,
  rushing,
  RATE,
  RUSH_TICKS,
} from "./engine";
import { scene } from "./scene";
import { skins } from "./art";
import { sound } from "./sound";
import { upload } from "./submit";
import "./slice.css";
type Mode = "menu" | "ready" | "play" | "pause" | "over" | "shop" | "board";
export default function CloudSlice() {
  const canvas = useRef<HTMLCanvasElement>(null),
    pop = useRef<HTMLDivElement>(null);
  const [, refresh] = useReducer((x) => x + 1, 0);
  const [g] = useState(() => ({
    s: createRun(7),
    mode: "menu" as Mode,
    skin: Number(localStorage.sliceSkin) || 0,
    preview: 0,
    owned: Number(localStorage.sliceOwned) || 1,
    coins: Number(localStorage.sliceCoins) || 0,
    best: Number(localStorage.sliceBest) || 0,
    fx: sound(),
    tap: 0,
    rank: "",
    name: localStorage.sliceName || "",
    board: [] as { name: string; score: number }[],
    message: "",
    upload: null as ReturnType<typeof upload> | null,
    from: "menu" as Mode,
  }));
  const mode = (m: Mode) => {
    g.mode = m;
    refresh();
  };
  function start() {
    g.upload?.close();
    g.upload = null;
    g.tap = 0;
    g.rank = "";
    pop.current?.replaceChildren();
    g.s = createRun(Math.floor(Math.random() * 2147483647));
    g.fx.unlock();
    mode("ready");
  }
  function flip() {
    if (g.mode === "ready") {
      g.fx.unlock();
      g.upload = upload(g.s, g.name.trim() || "Guest", (msg) => {
        g.rank = msg;
        refresh();
      });
      mode("play");
    }
    if (g.mode === "play") g.tap++;
  }
  function pause() {
    if (g.mode === "ready") return mode("menu");
    if (g.mode === "play") {
      g.fx.pause();
      mode("pause");
    } else if (g.mode === "pause") {
      g.fx.unlock();
      mode("play");
    }
  }
  function board() {
    g.from = g.mode;
    g.board = [];
    g.message = "Loading…";
    mode("board");
    fetch("/cloudslice/board")
      .then((r) => r.json())
      .then((rows) => {
        g.board = rows;
        g.message = rows.length ? "" : "Be the first to play.";
      })
      .catch(() => (g.message = "Scores unavailable"))
      .finally(refresh);
  }
  useEffect(() => {
    const view = scene(canvas.current!);
    let frame = 0,
      last = performance.now(),
      debt = 0,
      dirty = true;
    function flash(text: string, big = false) {
      const el = document.createElement("div");
      el.textContent = text;
      el.className = big ? "cs-call" : "cs-plus";
      el.onanimationend = () => el.remove();
      pop.current?.append(el);
    }
    function animate(time: number) {
      const dt = Math.min(0.1, (time - last) / 1000);
      last = time;
      const s = g.s;
      if (g.mode === "play") {
        const previousTick = s.tick;
        debt += dt;
        s.cue = (cue, i, pts) => {
          if (cue === "slice" && i) g.fx.cut(i, s.combo);
          if (cue === "tower" && i) {
            view.burst(i);
            flash("CLOUD " + zoneLabels[s.lastZone] + "  ·  +" + pts, true);
          }
          if (i && (cue === "slice" || cue === "coin")) {
            view.cut(i);
            flash(pts ? "+" + pts : "+1 COIN");
          }
          if (i || cue === "miss" || cue === "rushEnd") refresh();
          if (cue === "combo")
            flash(
              s.combo === 5
                ? "NICE!"
                : s.combo === 10
                  ? "PERFECT!"
                  : s.combo === 20
                    ? "AMAZING!"
                    : "UNSTOPPABLE!",
              true,
            );
          if (cue === "rush") flash("CLOUD COMBO!", true);
        };
        while (debt >= 1 / RATE && !s.dead) {
          const tap = g.tap > 0;
          if (tap) g.tap--;
          step(s, tap);
          g.upload?.push(+tap);
          debt -= 1 / RATE;
        }
        if (s.score > g.best) {
          g.best = s.score;
          localStorage.sliceBest = g.best;
        }
        if (s.dead) {
          g.coins += s.coins;
          localStorage.sliceCoins = g.coins;
          mode("over");
          dirty = true;
        }
        if (Math.floor(previousTick / 4) !== Math.floor(s.tick / 4)) refresh();
      } else debt = 0;
      if (canvas.current) {
        canvas.current.dataset.state = [
          s.tick,
          s.x.toFixed(3),
          s.y.toFixed(3),
          s.angle.toFixed(3),
          Number(s.grounded),
          s.sliced,
          s.courses,
          s.lastZone,
          s.score,
          s.dead,
        ].join(",");
      }
      if (dirty || !["pause", "over", "board"].includes(g.mode)) {
        view.render(
          s,
          dt,
          ["menu", "shop"].includes(g.mode),
          g.mode === "shop" ? g.preview : g.skin,
        );
        dirty = false;
      }
      frame = requestAnimationFrame(animate);
    }
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === "Space" && ["ready", "play"].includes(g.mode)) {
        e.preventDefault();
        if (!e.repeat) flip();
      }
      if (e.code === "Escape" && !e.repeat) pause();
    };
    const hide = () => {
      if (document.hidden && g.mode === "play") pause();
    };
    const resize = () => {
      dirty = true;
    };
    window.addEventListener("keydown", key);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", hide);
    frame = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", hide);
      g.upload?.close();
      g.fx.close();
      view.dispose();
    };
  }, [g]);
  const { s, fx } = g,
    live = g.mode === "play" || g.mode === "ready",
    rush = rushing(s),
    cost = g.preview * 5,
    owned = g.owned & (1 << g.preview);
  const back = (
    <button onClick={() => (location.hash = "games")}>
      <ArrowLeft size={18} />
      Back to Arcade
    </button>
  );
  const rank = (
    <button onClick={board}>
      <Trophy size={18} />
      Leaderboard
    </button>
  );
  return (
    <div className={"cs " + (rush ? "cs-rush" : "")}>
      <canvas
        aria-label="CloudSlice course"
        ref={canvas}
        onPointerDown={(e) => {
          if (e.button === 0) {
            e.preventDefault();
            flip();
          }
        }}
      />
      <div className="cs-pop" ref={pop} />
      <div className="cs-tools">
        {g.mode === "ready" && (
          <button aria-label="Back to menu" onClick={pause}>
            <ArrowLeft />
          </button>
        )}
        {g.mode === "play" && (
          <button aria-label="Pause" onClick={pause}>
            <Pause />
          </button>
        )}
        <button
          aria-label="Sound effects"
          aria-pressed={fx.effects}
          onClick={() => {
            if (g.mode !== "pause") fx.unlock();
            fx.effects = !fx.effects;
            localStorage.sliceFX = fx.effects ? "on" : "off";
            refresh();
          }}
        >
          {fx.effects ? <Volume2 /> : <VolumeX />}
        </button>
      </div>
      {live ? (
        <>
          <div className="cs-hud">
            COURSE {s.courses + 1}
            <strong>{s.score.toLocaleString()}</strong> BEST {g.best} · ×
            {multiplier(s.combo)}
            <div className="cs-meter">
              <div
                style={{
                  width:
                    (rush ? (100 * (s.rush - s.tick)) / RUSH_TICKS : s.energy) +
                    "%",
                }}
              />
            </div>
            CLOUD RUSH {rush ? "×2" : s.energy + "%"}
          </div>
          {g.mode === "ready" && (
            <div className="cs-tip">TAP ANYWHERE TO JUMP AND FLIP!</div>
          )}
        </>
      ) : (
        <div className={"cs-panel cs-" + g.mode}>
          {g.mode === "menu" && (
            <>
              <img
                width="146"
                src="/arcade-brands.png"
                alt="Cloud9 × JetBrains"
              />
              <div className="cs-title">
                Cloud<span>Slice</span>
              </div>
              <div className="cs-sub">SLICE, FLIP &amp; SURVIVE</div>
              <div>
                Best {g.best}　·　{g.coins} coins
              </div>
              <input
                aria-label="Nickname"
                placeholder="Guest nickname"
                maxLength={14}
                defaultValue={g.name}
                onChange={(e) => {
                  g.name = e.target.value;
                  localStorage.sliceName = g.name;
                }}
              />
              <button className="cs-primary" onClick={start}>
                <Play fill="currentColor" />
                Play
              </button>
              <div className="cs-row">
                <button
                  onClick={() => {
                    g.preview = g.skin;
                    mode("shop");
                  }}
                >
                  Blades
                </button>
                {rank}
              </div>
              {back}
            </>
          )}
          {g.mode === "shop" && (
            <>
              <div className="cs-sub">
                <Coins />
                {g.coins} coins
              </div>
              <strong>{skins[g.preview]}</strong>
              <div className="cs-row">
                {[-1, 1].map((d) => (
                  <button
                    key={d}
                    aria-label={d < 0 ? "Previous blade" : "Next blade"}
                    onClick={() => {
                      g.preview = (g.preview + d + skins.length) % skins.length;
                      refresh();
                    }}
                  >
                    {d < 0 ? "‹" : "›"}
                  </button>
                ))}
              </div>
              <button
                className="cs-primary"
                disabled={!owned && g.coins < cost}
                onClick={() => {
                  if (!owned) {
                    g.coins -= cost;
                    g.owned |= 1 << g.preview;
                    localStorage.sliceCoins = g.coins;
                    localStorage.sliceOwned = g.owned;
                  }
                  g.skin = g.preview;
                  localStorage.sliceSkin = g.skin;
                  mode("menu");
                }}
              >
                {owned ? "Equip" : "Unlock · " + cost + " coins"}
              </button>
              <button onClick={() => mode("menu")}>Back</button>
            </>
          )}
          {g.mode === "pause" && (
            <>
              <strong>Paused</strong>
              <button className="cs-primary" onClick={pause}>
                Resume
              </button>
              <button onClick={start}>Restart</button>
              {back}
            </>
          )}
          {g.mode === "over" && (
            <>
              <div className="cs-sub">
                {s.dead === "fall" ? "OFF THE EDGE" : "BLADE DOWN"}
              </div>
              <strong>{s.score.toLocaleString()} pts</strong>
              <div>
                Best {g.best}　{g.rank}
              </div>
              <div className="cs-stats">
                {s.sliced} sliced · {s.best} streak
                <br />
                {Math.floor(s.x)} m · +{s.coins} coins
              </div>
              <button className="cs-primary" onClick={start}>
                Play Again
              </button>
              {rank}
              {back}
            </>
          )}
          {g.mode === "board" && (
            <>
              <strong>Top slices</strong>
              {g.message}
              {g.board.map((r, i) => (
                <div key={i} className="cs-rank">
                  {i + 1}. {r.name}
                  <span>{r.score}</span>
                </div>
              ))}
              <button onClick={() => mode(g.from)}>Back</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
