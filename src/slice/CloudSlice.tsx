import { useEffect, useReducer, useRef, useState } from "react";
import {
  ArrowLeft,
  Play,
  Pause,
  Trophy,
  Volume2,
  VolumeX,
  Coins,
  Settings2,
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
import { profile, save, complete, claim } from "./progress";
import "./slice.css";
type Mode =
  | "menu"
  | "ready"
  | "play"
  | "pause"
  | "over"
  | "shop"
  | "board"
  | "complete"
  | "impact";
export default function CloudSlice() {
  const canvas = useRef<HTMLCanvasElement>(null),
    pop = useRef<HTMLDivElement>(null);
  const [, refresh] = useReducer((x) => x + 1, 0);
  const [g] = useState(() => {
    const account = profile();
    return {
      account,
      settings: false,
      elapsed: 0,
      count: 0,
      played: false,
      s: createRun(account.level, account.bonus),
      mode: (account.pending ? "complete" : "menu") as Mode,
      preview: 0,
      fx: sound(),
      tap: 0,
      rank: "",
      name: localStorage.sliceName || "",
      board: [] as { name: string; score: number }[],
      message: "",
      upload: null as ReturnType<typeof upload> | null,
      from: "menu" as Mode,
    };
  });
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
    g.account = profile();
    if (g.account.pending) {
      mode("complete");
      return;
    }
    g.s = createRun(g.account.level, g.account.bonus);
    g.settings = false;
    g.elapsed = 0;
    g.count = 0;
    g.played = false;
    if (g.s.bonus) g.fx.play("bonus");

    g.fx.unlock();
    mode("ready");
  }
  function collect() {
    if (g.mode !== "complete" || !g.played || !g.account.pending) return;
    const current = profile();
    if (
      current.pending?.level !== g.account.pending.level ||
      current.pending.bonus !== g.account.pending.bonus
    ) {
      start();
      return;
    }
    g.account = save(claim(current));
    g.fx.play("claim");
    start();
  }
  function flip() {
    if (g.mode === "ready") {
      g.fx.unlock();
      if (g.s.bonus) {
        const active = profile();
        if (!active.bonus || active.level !== g.s.level) {
          start();
          return;
        }
        g.account = save({ ...active, bonus: false });
      } else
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
      g.tap = 0;
      g.fx.pause();
      mode("pause");
    } else if (g.mode === "pause") {
      g.fx.unlock();
      g.settings = false;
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
          g.fx.event(cue, i, s.combo, s.receipt?.zone ?? -1);
          if (cue === "tower" && i) {
            view.burst(i);
            flash(
              s.bonus && s.receipt!.zone === 7
                ? "×5"
                : zoneLabels[s.receipt!.zone],
              true,
            );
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
        while (debt >= 1 / RATE && !s.dead && !s.receipt) {
          const tap = g.tap > 0;
          if (tap) g.tap--;
          step(s, tap);
          g.upload?.push(+tap);
          debt -= 1 / RATE;
        }
        g.fx.update();
        if (s.receipt) {
          const active = profile();
          g.account = save(complete(active, s));
          g.elapsed = 0;
          g.tap = 0;
          mode(g.account.pending ? "impact" : "menu");
        } else if (s.dead) {
          pop.current?.replaceChildren();
          g.tap = 0;
          mode("over");
          dirty = true;
        }
        if (Math.floor(previousTick / 4) !== Math.floor(s.tick / 4)) refresh();
      } else debt = 0;
      if (g.mode === "impact" && (g.elapsed += dt) > 0.62) {
        g.elapsed = 0;
        pop.current?.replaceChildren();
        mode("complete");
      }
      if (g.mode === "complete" && !g.played) {
        const old = Math.floor(g.elapsed * 15);
        g.elapsed += dt;
        if (g.elapsed >= 1.03) {
          g.played = true;
          g.count = 1;
          g.fx.play("victory");
        } else {
          g.count = 1 - (1 - g.elapsed / 1.03) ** 2;
          if (Math.floor(g.elapsed * 15) !== old)
            g.fx.play("count", 0.91, 0, 1 + g.count * 0.38);
        }
        refresh();
      }
      if (canvas.current) {
        canvas.current.dataset.state = [
          s.tick,
          s.x.toFixed(3),
          s.y.toFixed(3),
          s.angle.toFixed(3),
          Number(s.grounded),
          s.sliced,
          s.level,
          s.receipt?.zone ?? -1,
          s.score,
          s.dead,
        ].join(",");
      }
      if (dirty || !["pause", "over", "board", "complete"].includes(g.mode)) {
        view.render(
          s,
          dt,
          ["menu", "shop"].includes(g.mode),
          g.mode === "shop" ? g.preview : g.account.skin,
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
  const { s, fx, account } = g,
    r = account.pending,
    live = g.mode === "play" || g.mode === "ready",
    rush = rushing(s),
    cost = [0, 250, 650, 1100, 1800, 2700, 3900, 5500][g.preview],
    owned = g.account.owned & (1 << g.preview);
  const back = (
    <button data-exit onClick={() => (location.hash = "games")}>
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
    <div
      className={"cs " + (s.bonus ? "cs-bonus " : "") + (rush ? "cs-rush" : "")}
      onClickCapture={(e) => {
        if (
          (e.target as Element).closest("button") &&
          !(e.target as Element).closest("[data-exit]")
        ) {
          fx.unlock();
          fx.play("click");
        }
      }}
    >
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
        {["menu", "pause"].includes(g.mode) && (
          <button
            aria-label="Audio settings"
            aria-expanded={g.settings}
            onClick={() => {
              g.settings = !g.settings;
              refresh();
            }}
          >
            <Settings2 />
          </button>
        )}
        <button
          aria-label="Mute"
          aria-pressed={fx.settings.muted}
          onClick={() => {
            fx.set("muted", Number(!fx.settings.muted));
            refresh();
          }}
        >
          {fx.settings.muted ? <VolumeX /> : <Volume2 />}
        </button>
        {g.settings && ["menu", "pause"].includes(g.mode) && (
          <div className="cs-mix">
            {(["master", "effects", "music"] as const).map((k) => (
              <label key={k}>
                {k === "effects" ? "Sound effects" : k}{" "}
                <span>{Math.round(fx.settings[k] * 100)}%</span>
                <input
                  aria-label={k}
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(fx.settings[k] * 100)}
                  onChange={(e) => {
                    fx.unlock();
                    fx.set(k, +e.target.value / 100);
                    refresh();
                  }}
                  onPointerUp={() => fx.play("click")}
                />
              </label>
            ))}
            <button
              onClick={() => {
                g.settings = false;
                refresh();
              }}
            >
              Done
            </button>
          </div>
        )}
      </div>
      {live ? (
        <>
          <div className="cs-hud">
            {s.bonus ? "CLOUD RUSH • BONUS" : "LEVEL " + s.level}
            <strong>{s.score.toLocaleString()}</strong> BEST {g.account.best} ·
            ×{multiplier(s.combo)}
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
            <div className="cs-tip">
              {s.bonus
                ? "BONUS • ONE ATTEMPT"
                : s.level === 1
                  ? "TAP TO FLIP • TAP AGAIN IN THE AIR"
                  : "TAP TO FLIP"}
            </div>
          )}
        </>
      ) : g.mode === "impact" ? null : g.mode === "complete" && r ? (
        <div className="cs-veil">
          <div className="cs-result" role="dialog" aria-label="Level completed">
            <Trophy size={38} />
            <h2>{r.bonus ? "BONUS STAGE" : "LEVEL " + r.level} COMPLETED!</h2>
            <div className="cs-target">
              {r.bonus && r.zone === 7 ? "×5" : zoneLabels[r.zone]}{" "}
              {r.zone === 7 && !r.bonus
                ? " • CLOUD RUSH UNLOCKED"
                : " • TOWER HIT"}
            </div>
            <div className="cs-amount">
              Score{" "}
              <strong>{Math.round(r.base * g.count).toLocaleString()}</strong>
            </div>
            <div className="cs-amount">
              Bonus{" "}
              <strong>
                {r.delta > 0 ? "+" : ""}
                {Math.round(r.delta * g.count).toLocaleString()}
              </strong>
            </div>
            <div className="cs-amount cs-total">
              Result{" "}
              <strong>{Math.round(r.result * g.count).toLocaleString()}</strong>
            </div>
            <div>
              Personal best {account.best.toLocaleString()} {g.rank}
            </div>
            <button
              disabled={!g.played}
              className="cs-primary"
              onClick={collect}
            >
              Claim &amp; Continue
            </button>
            <div className="cs-payout">
              <Coins size={16} /> {r.result.toLocaleString()} + {r.coins}{" "}
              collected coins
            </div>
            {back}
          </div>
        </div>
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
                Best {g.account.best}　·　{g.account.coins} coins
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
                {account.bonus ? "Play bonus" : "Play level " + account.level}
              </button>
              <div className="cs-row">
                <button
                  onClick={() => {
                    g.preview = g.account.skin;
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
                {g.account.coins} coins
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
                disabled={!owned && g.account.coins < cost}
                onClick={() => {
                  const latest = profile();
                  if (
                    latest.pending ||
                    latest.coins !== account.coins ||
                    latest.owned !== account.owned
                  ) {
                    g.account = latest;
                    refresh();
                    return;
                  }
                  if (!owned) {
                    g.account.coins -= cost;
                    g.account.owned |= 1 << g.preview;
                    fx.play("unlock");
                  }
                  g.account.skin = g.preview;
                  save(g.account);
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
              {!s.bonus && <button onClick={start}>Restart</button>}
              {back}
            </>
          )}
          {g.mode === "over" && (
            <>
              <div className="cs-sub">
                {s.dead === "fall" ? "OFF THE EDGE" : "BLADE DOWN"}
              </div>
              <strong>{s.bonus ? "Bonus ended" : "Level " + s.level}</strong>
              <div>
                {s.sliced} sliced · {s.best} streak
              </div>
              <div>
                <Coins size={16} /> {account.coins} saved · Best {account.best}
              </div>
              <button className="cs-primary" onClick={start}>
                {s.bonus
                  ? "Continue to level " + account.level
                  : "Retry level " + s.level}
              </button>
              <button onClick={() => mode("menu")}>Menu</button>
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
