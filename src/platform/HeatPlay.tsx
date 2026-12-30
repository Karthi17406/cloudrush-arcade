import { makeScene } from "../cloudfall/scene";
import { publish } from "./gameEvents";
import { useEffect, useRef, useState } from "react";
import { scene } from "../slice/scene";
import { sound } from "../slice/sound";
import { painter } from "../pulse/render";
import { effects } from "../cloudfall/audio";
import { sim, set, input, clearControls } from "../client";
import { Scene, Hud } from "../main";
import { titles } from "./arcadeRules";
import {
  encodeMove,
  simulation,
  signalScore,
  officialRules,
  type OfficialConfig,
  type Outcome,
  type Tap,
} from "./competition";
import { createSession } from "./session";
import type { Config } from "./lifecycle";
import { request } from "./guest";
// Both lazy routes need the viewport constraints before the first canvas resize.
import "./arena.css";

type Props = {
  onSpectatorScore?: (score: number) => void;
  recover?: () => Promise<void>;
  watching?: boolean;
  samples?: (number | Tap)[];
  rival?: boolean;
  origin: number;
  config: Config;
  rules: OfficialConfig;
} & (
  | {
      local: (outcome: Outcome) => void;
      code?: never;
      channel?: never;
      complete?: never;
      exhibition?: never;
    }
  | {
      local?: never;
      code: string;
      exhibition?: boolean;
      channel?: "cup" | "heat";
      complete: (body: object) => Promise<void>;
    }
);
export function HeatPlay({
  onSpectatorScore,
  watching,
  recover,
  samples,
  origin,
  config,
  rules,
  code,
  complete,
  channel = "heat",
  exhibition,
  rival,
  local,
}: Props) {
  const locked = useRef(watching);
  locked.current = watching;
  const feed = useRef(samples);
  feed.current = samples;
  const [combo, setCombo] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [count, show] = useState(5),
    [time, clock] = useState(0),
    [score, points] = useState(0);
  const [message, note] = useState(""),
    [ready, mounted] = useState(false);
  const signal = rules.game === "signal-rush",
    sky = rules.game === "skybound";
  const press = useRef<(cell: number, visible: number) => void>(() => {});
  const [used, mark] = useState(-1);
  useEffect(() => {
    const session = createSession(
      config,
      (event) =>
        !watching &&
        !local &&
        publish(
          event,
          exhibition
            ? "exhibition"
            : channel === "cup" && !rival
              ? "championship"
              : "rival-arena",
        ),
    );
    const runner = signal ? null : simulation(rules);
    const wave = runner?.pulse ? painter(canvas.current!) : null;
    const board = runner?.slice ? scene(canvas.current!) : null;
    const tower = runner?.fall ? makeScene(canvas.current!) : null;
    const audio = wave || tower ? effects() : null,
      fx = board ? sound() : null;
    const ac = new AbortController(),
      options = { signal: ac.signal };
    const taps: Tap[] =
      signal && !watching ? [...((samples ?? []) as Tap[])] : [];
    let drag = 0,
      prevX = 0,
      left = false,
      right = false;
    if (tower && runner?.fall) {
      runner.fall.cue = (event) => {
        tower.effect(event);
        if (!watching && localStorage.cfMute !== "true")
          audio?.play(event, Number(localStorage.cfVolume ?? 0.54));
      };
      if (!watching) {
        canvas.current!.addEventListener(
          "pointerdown",
          (e) => {
            prevX = e.clientX;
            canvas.current!.setPointerCapture(e.pointerId);
          },
          options,
        );
        canvas.current!.addEventListener(
          "pointermove",
          (e) => {
            if (held) {
              drag +=
                ((e.clientX - prevX) * 2000 * Math.PI) /
                Math.min(420, innerWidth * 0.83);
              prevX = e.clientX;
            }
          },
          options,
        );
        const key = (e: KeyboardEvent) => {
          if (["KeyA", "ArrowLeft"].includes(e.code))
            left = e.type === "keydown";
          if (["KeyD", "ArrowRight"].includes(e.code))
            right = e.type === "keydown";
        };
        window.addEventListener("keydown", key, options);
        window.addEventListener("keyup", key, options);
      }
    }
    let offset = watching ? 0 : (samples?.length ?? 0),
      failed = false,
      frame = 0,
      held = false,
      tap = false,
      last = performance.now(),
      lastPaint = -1000;
    let queue = Promise.resolve();
    // Ordered, attempt-bound input delivery. A failed prefix must never be skipped.
    function send(inputs: (number | Tap)[], final = false) {
      if (local || watching) return;
      const body = {
        attemptId: config.attemptId,
        config: rules,
        at: offset,
        inputs,
      };
      offset += inputs.length;
      queue = queue
        .then(async () => {
          if (failed || ac.signal.aborted || locked.current) return;
          if (final) {
            note("Verifying replay…");
            await complete(body);
          } else await request(channel + "/" + code + "/input", body);
        })
        .catch((e) => {
          if (recover && !ac.signal.aborted && !locked.current) {
            // Resume only from the server-accepted prefix after a broken upload.
            failed = true;
            note("Reconnecting…");
            const reconnect = async () => {
              if (ac.signal.aborted || locked.current) return;
              try {
                await recover();
              } catch {
                setTimeout(reconnect, 1000);
              }
            };
            setTimeout(reconnect, 900);
            return;
          }
          failed = true;
          note(
            "Verification interrupted · " +
              e.message +
              (channel === "cup" ? " · Contact host" : " · Withdraw to exit"),
          );
        });
    }
    if (runner?.sky) {
      clearControls();
      const { p, stream, taken } = runner.sky;
      Object.assign(sim, {
        players: [p],
        focus: p,
        taken,
        stream,
        camera: [0, 0.36, 9.4],
        t: -5,
        watch: 0,
      });
      set({ mode: "official", id: p.id, t: -5, paused: false, page: "" });
    }
    if (runner?.pulse) {
      const pulse = runner.pulse;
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
      pulse.emit = (e) => {
        if (localStorage.pulseMuted !== "yes")
          audio?.play(sounds[e], e === "clear" ? 0.08 : 0.38);
        if (e !== "clear") wave?.burst(pulse, e === "crash");
      };
    }
    if (runner?.slice) {
      const slice = runner.slice;
      slice.cue = (cue, item) => {
        fx?.event(cue, item, slice.combo, slice.lastZone);
        if (item && cue === "tower") board?.burst(item);
        if (item && (cue === "slice" || cue === "coin")) board?.cut(item);
      };
    }
    function down() {
      audio?.unlock();
      fx?.unlock();
      if (performance.now() < origin) return;
      held = true;
      tap = true;
    }
    const up = () => {
      held = false;
      tap = false;
    };
    if (!watching && !sky && !signal) {
      canvas.current!.addEventListener("pointerdown", down, options);
      window.addEventListener("pointerup", () => (held = false), options);
      window.addEventListener("pointercancel", up, options);
      window.addEventListener("blur", up, options);
      window.addEventListener(
        "keydown",
        (e) => {
          if (
            (e.code === "Space" || (wave && e.code === "ArrowUp")) &&
            !e.repeat
          ) {
            e.preventDefault();
            down();
          }
        },
        options,
      );
      window.addEventListener(
        "keyup",
        (e) => {
          if (e.code === "Space" || e.code === "ArrowUp") held = false;
        },
        options,
      );
    }
    press.current = (cell, visible) => {
      const ms = Math.floor(performance.now() - origin),
        slot = Math.floor(ms / 1000);
      if (
        slot !== visible ||
        ms < 0 ||
        ms >= rules.durationTicks ||
        ms % 1000 < 100 ||
        slot === Math.floor((taps.at(-1)?.ms ?? -1000) / 1000) ||
        ms - (taps.at(-1)?.ms ?? -1000) < 100
      )
        return;
      const event = { ms, cell };
      taps.push(event);
      mark(slot);
      send([event]);
    };
    let batch: number[] = [];
    if (!watching && runner && samples)
      for (const v of samples) runner.apply(v as number);
    if (taps.length) mark(Math.floor(taps.at(-1)!.ms / 1000));
    mounted(true);
    function draw(now: number) {
      if (failed || (!watching && locked.current)) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const elapsed = now - origin - (watching ? 650 : 0);
      if (watching && signal) {
        const stream = feed.current as Tap[];
        while (
          taps.length < stream.length &&
          stream[taps.length].ms <= elapsed
        ) {
          const item = stream[taps.length];
          taps.push(item);
          mark(Math.floor(item.ms / 1000));
        }
      }
      show(Math.max(0, Math.ceil(-elapsed / 1000)));
      const until = Math.max(
        0,
        Math.min(
          rules.durationTicks,
          Math.floor((elapsed * rules.tickRate) / 1000),
        ),
      );
      if (elapsed >= 0 && session.phase === "ready") {
        clearControls();
        session.start();
      }
      if (runner) {
        while (
          runner.tick < until &&
          !runner.done &&
          (!watching || runner.tick < (feed.current?.length ?? 0))
        ) {
          const delta = Math.max(-127, Math.min(127, Math.round(drag)));
          drag -= delta;
          const sample = watching
            ? (feed.current![runner.tick] as number)
            : tower
              ? Math.max(
                  -127,
                  Math.min(127, delta + 63 * (Number(right) - Number(left))),
                )
              : sky
                ? encodeMove(input())
                : Number(wave ? held : tap);
          tap = false;
          runner.apply(sample);
          if (!watching) batch.push(sample);
          if (runner.pulse) wave?.push(runner.pulse);
          if (
            runner.done ||
            batch.length === Math.ceil(rules.tickRate / (samples ? 5 : 2))
          ) {
            send(batch, runner.done);
            batch = [];
          }
        }
        if (runner.fall) tower?.draw(runner.fall, dt, false);
        if (runner.pulse)
          wave?.draw(runner.pulse, dt, held !== runner.pulse.part.reversed);
        if (runner.slice) {
          fx?.update();
          board?.render(runner.slice, dt, false, 0);
        }
        if (sky) {
          sim.t = elapsed < 0 ? elapsed / 1000 : runner.tick / 60;
          if (now - lastPaint > 40) set({ t: sim.t });
        }
      }
      const end = runner ? runner.done : elapsed >= rules.durationTicks + 60;
      if ((signal && !watching) || now - lastPaint > 40 || end) {
        const snap = runner
          ? runner.snapshot()
          : signalScore(rules.targets!, taps);
        if (elapsed >= 0)
          session.progress(
            runner?.tick ?? until,
            snap.score,
            () => snap.metrics,
          );
        setCombo(runner?.slice?.combo ?? runner?.fall?.combo ?? 0);
        if (watching) onSpectatorScore?.(snap.score);
        points(snap.score);
        clock(Math.max(0, Math.floor(elapsed)));
        lastPaint = now;
        if (end) {
          session.finish(
            !runner || snap.reason === "summit"
              ? "completed"
              : snap.reason === "deadline"
                ? "deadline"
                : "eliminated",
            snap.tick,
            snap.score,
            snap.metrics,
            runner ? snap.tick : taps.length,
          );
          if (watching) {
            note(
              snap.reason === "deadline"
                ? "Time’s up"
                : snap.reason === "summit" || snap.reason === "win"
                  ? "Completed"
                  : "Game over",
            );
            return;
          }
          if (local) local(snap);
          else if (!runner) send([], true);
          return;
        }
      }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => {
      ac.abort();
      cancelAnimationFrame(frame);
      session.dispose();
      tower?.dispose();
      board?.dispose();
      fx?.close();
      audio?.dispose();
      if (sky) {
        clearControls();
        set({ mode: "menu", t: 0, id: "solo", page: "" });
      }
    };
  }, [config.attemptId]);
  const slot = Math.floor(time / 1000);
  return (
    <div
      className="heat-play"
      data-game={rules.game}
      data-state={count ? "count" : message ? "ending" : "run"}
    >
      {sky ? (
        ready && (
          <>
            <Scene menu={false} />
            <Hud limit={rules.durationTicks / rules.tickRate} />
          </>
        )
      ) : signal ? (
        <div className="heat-targets" data-slot={slot}>
          {Array.from({ length: 9 }, (_, cell) => (
            <button
              key={cell}
              aria-label={
                !count && used !== slot && cell === rules.targets![slot]
                  ? "Hit signal"
                  : "Empty"
              }
              disabled={watching || !!count || used === slot || !!message}
              onPointerDown={(e) => {
                if (e.button === 0) press.current(cell, slot);
              }}
              onClick={(e) => {
                if (!e.detail) press.current(cell, slot);
              }}
            >
              {!count && used !== slot && cell === rules.targets![slot]
                ? "◎"
                : ""}
            </button>
          ))}
          <progress max={1000} value={1000 - (time % 1000)} />
        </div>
      ) : (
        <canvas ref={canvas} aria-label={titles[rules.game]} />
      )}
      {!sky && (
        <div className="heat-hud">
          {titles[rules.game]} ·{" "}
          {Math.max(
            0,
            Math.ceil(rules.durationTicks / rules.tickRate - time / 1000),
          )}
          s · {score} {combo > 1 && " ×" + combo}{" "}
          {watching ? "pts" : local ? "pts · Local" : "provisional"}
        </div>
      )}
      {(!!count || message) && (
        <div className="heat-count">
          {message || (
            <>
              <div>{count}</div>
              {officialRules[rules.game]}
            </>
          )}
        </div>
      )}
    </div>
  );
}
