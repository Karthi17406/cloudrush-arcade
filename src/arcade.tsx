import { useMusic } from "./music";
import { SoloReturn } from "./SoloReturn";
import { solo } from "./client";
import { Launcher, type SoloGame } from "./Launcher";
import { beginCasual, type Casual } from "./platform/casual";
import { cue } from "./audio";
import { endlessBest } from "./platform/casual";
import { reactionWindow } from "./platform/arcadeRules";
import { adapters } from "./platform/adapters";
import { RunSummary } from "./platform/Results";
import { lazy, Suspense } from "react";
import { GamePicker } from "./GamePicker";
import { backgroundPaused, WireField } from "./WireField";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Ellipsis,
  Award,
  Crosshair,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";

import { guest } from "./platform/guest";
const Cup = lazy(() => import("./platform/Cup"));
const Arena = lazy(() => import("./platform/Arena"));
const Leaderboard = lazy(() => import("./platform/Leaderboard"));
const CloudPulse = lazy(() => import("./pulse/CloudPulse"));
const Cloudfall = lazy(() => import("./cloudfall/Cloudfall"));
const CloudSlice = lazy(() => import("./slice/CloudSlice"));
function MenuMusic() {
  const [audible, setMusic] = useMusic();
  const label = audible ? "Mute music" : "Play music";
  return (
    <button
      className="motion music"
      aria-label={label}
      title={label}
      onClick={() => setMusic(!audible)}
    >
      {audible ? <Volume2 /> : <VolumeX />}
    </button>
  );
}

function Signal({
  unlock,
  quick,
  direct,
}: {
  direct: boolean;
  unlock: () => void;
  quick: boolean;
}) {
  const [timeLeft, setTimeLeft] = useState(0);
  const best = useRef(0);
  const grid = useRef<HTMLDivElement>(null);
  const [hits, score] = useState(0);
  const [target, move] = useState(4);
  const [remaining, tick] = useState(15);
  const [end, start] = useState(0),
    [endless, survival] = useState(false);
  const run = useRef<Casual | null>(null);
  const state = useRef({ start: 0, end: 0, hits: 0, misses: 0 });
  function begin(infinite: boolean) {
    run.current?.dispose();
    run.current = beginCasual(
      "signal-rush",
      infinite ? "endless-arcade" : "challenge",
    );
    run.current.start();
    const now = performance.now(),
      limit = infinite ? reactionWindow(0) : 15000;
    state.current = { start: now, end: now + limit, hits: 0, misses: 0 };
    best.current = endlessBest("signal-rush");
    score(0);
    move(4);
    survival(infinite);
    setTimeLeft(limit);
    tick(limit / 1000);
    start(now + limit);
  }
  useEffect(() => {
    if (quick) begin(direct);
  }, []);
  function sample(now: number) {
    const s = state.current;
    return adapters["signal-rush"](
      Math.min(now, s.end) - s.start,
      s.hits,
      s.misses,
    );
  }
  function finish(now: number) {
    if (endless && run.current?.phase === "running") cue("rumble");
    run.current?.finish(sample(now), endless ? "eliminated" : "deadline");
    tick(0);
  }
  useEffect(() => () => run.current?.dispose(), []);
  useEffect(() => {
    if (!end || !remaining) return;
    function key(e: KeyboardEvent) {
      if (
        !e.repeat &&
        !e.metaKey &&
        !e.altKey &&
        !e.ctrlKey &&
        /^[1-9]$/.test(e.key)
      )
        grid.current?.querySelectorAll("button")[Number(e.key) - 1]?.click();
    }
    if (endless) window.addEventListener("keydown", key);
    const timer = setInterval(
      () => {
        const now = performance.now(),
          left = state.current.end - now;
        if (left <= 0) {
          finish(now);
          return;
        }
        run.current?.advance(sample(now));
        if (endless) setTimeLeft(left);
        tick(endless ? Math.ceil(left / 100) / 10 : Math.ceil(left / 1000));
      },
      endless ? 40 : 100,
    );
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", key);
    };
  }, [end, endless, !!remaining]);
  return (
    <>
      <h2>Signal Rush</h2>
      <div className="road-nine" role="status">
        <Award size={19} />
        {hits >= 9 ? "Cloud9 fan badge earned" : "Road to 9 · " + hits + " / 9"}
        <div aria-hidden>
          {Array.from({ length: 9 }, (_, i) => (
            <i key={i} className={i < hits ? "lit" : ""} />
          ))}
        </div>
      </div>
      {end && remaining ? (
        <>
          <p>
            {remaining}s　 /　 {hits} {hits === 1 ? "hit" : "hits"}
          </p>
          {endless && (
            <div className="signal-pace">
              Best {best.current} · Tap or press 1–9
              <progress
                aria-label="Reaction time left"
                max={reactionWindow(hits)}
                value={timeLeft}
              />
            </div>
          )}
          <div className="signals" ref={grid}>
            {Array.from({ length: 9 }, (_, i) => (
              <button
                key={i}
                aria-label={i === target ? "Hit signal" : "Empty"}
                className={i === target ? "active" : ""}
                onClick={() => {
                  const s = state.current,
                    now = performance.now();
                  if (run.current?.phase !== "running") return;
                  if (now >= s.end) return finish(now);
                  if (i !== target) {
                    s.misses++;
                    if (endless) finish(now);
                    return;
                  }
                  s.hits++;
                  if (endless) {
                    s.end = now + reactionWindow(s.hits);
                    setTimeLeft(reactionWindow(s.hits));
                    start(s.end);
                    tick(Math.ceil(reactionWindow(s.hits) / 100) / 10);
                    cue(s.hits % 10 === 0 ? "take" : "tick");
                  }
                  run.current.advance(sample(now));
                  if (s.hits === 9) unlock();
                  score((h) => h + 1);
                  const choices = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(
                    (n) =>
                      n !== i &&
                      (!endless ||
                        reactionWindow(s.hits) > 550 ||
                        Math.hypot(
                          (n % 3) - (i % 3),
                          Math.floor(n / 3) - Math.floor(i / 3),
                        ) <= 2),
                  );
                  move(choices[Math.floor(Math.random() * choices.length)]);
                }}
              >
                {i === target && <Crosshair />}
                {endless && <span>{i + 1}</span>}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p>
            {end
              ? endless
                ? hits + (hits === 1 ? " hit" : " hits") + " · Signal lost"
                : hits + (hits === 1 ? " hit" : " hits") + " in 15 seconds"
              : "Tap 9 glowing targets in 15 seconds to earn the Cloud9 fan badge. Keep going for a higher score."}
          </p>
          {!!end && (
            <RunSummary game="signal-rush" retry={() => begin(endless)} />
          )}
          <button onClick={() => begin(end ? endless : false)}>
            {end ? "Play again" : "Start round"}
          </button>
          <button className="return" onClick={() => begin(!endless)}>
            {endless ? "15-second challenge" : "Endless"}
          </button>
          <p>
            Endless · Each hit shortens the next window. A miss or a late tap
            ends your run.
          </p>
        </>
      )}
    </>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <div className="glass-loading" role="status">
      {label}
    </div>
  );
}

export function Arcade({ launch }: { launch: (fromSolo?: boolean) => void }) {
  const direct = useRef(false);
  const quick = useRef<SoloGame | null>(null);
  const [cup, route] = useState(location.hash);
  const inCup =
    cup === "#arena" ||
    /^#(join|championship|organizer|spectator)(\/|$)/.test(cup);
  const [arena, openArena] = useState(location.hash.startsWith("#arena"));
  const [slice, openSlice] = useState(location.hash === "#cloudslice");
  const [pulse, openPulse] = useState(location.hash === "#cloudpulse");
  const [fall, openFall] = useState(location.hash === "#cloudfall");
  useEffect(() => {
    const sync = () => {
      if (location.hash === "#arena")
        history.replaceState(history.state, "", "#championship/online");
      route(location.hash);
      if (
        location.hash !== "#" + quick.current &&
        !(quick.current === "signal-rush" && location.hash === "#games")
      )
        quick.current = null;
      if (location.hash !== "#games") setPlaying(false);
      openArena(location.hash.startsWith("#arena"));
      earn(sessionStorage.getItem("road-nine") === "yes");
      const active = location.hash === "#cloudfall";
      openFall(active);
      openSlice(location.hash === "#cloudslice");
      openPulse(location.hash === "#cloudpulse");
      if (!active && location.hash === "#games")
        requestAnimationFrame(() => games.current?.scrollIntoView());
    };
    window.addEventListener("hashchange", sync);
    sync();
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [playing, setPlaying] = useState(false);
  const [earned, earn] = useState(
    () => sessionStorage.getItem("road-nine") === "yes",
  );
  const games = useRef<HTMLDivElement>(null);
  const [paused, pause] = useState(backgroundPaused);
  const launcher =
    !inCup &&
    !arena &&
    !fall &&
    !pulse &&
    !slice &&
    !["#games", "#leaderboard"].includes(cup);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!launcher) return;
    const bg = video.current!;
    bg.defaultPlaybackRate = bg.playbackRate = 0.95;
    if (paused) bg.pause();
    else bg.play().catch(() => pause(true));
  }, [paused, launcher]);
  if (inCup)
    return (
      <Suspense fallback={<Loading label="Loading championship…" />}>
        <Cup key={cup} route={cup} />
      </Suspense>
    );
  if (arena)
    return (
      <Suspense fallback={<Loading label="Entering arena…" />}>
        <Arena />
      </Suspense>
    );
  if (cup === "#leaderboard")
    return (
      <Suspense fallback={<Loading label="Loading leaderboard…" />}>
        <Leaderboard />
      </Suspense>
    );
  const fromSolo = !!quick.current && !direct.current;
  if (slice)
    return (
      <Suspense fallback={<Loading label="Loading CloudSlice…" />}>
        <SoloReturn enabled={fromSolo}>
          <CloudSlice quick={quick.current === "cloudslice"} />
        </SoloReturn>
      </Suspense>
    );
  if (pulse)
    return (
      <Suspense fallback={<Loading label="Loading CloudPulse…" />}>
        <SoloReturn enabled={fromSolo}>
          <CloudPulse
            quick={quick.current === "cloudpulse"}
            back={() => {
              location.hash = "games";
            }}
          />
        </SoloReturn>
      </Suspense>
    );
  if (fall)
    return (
      <Suspense fallback={<Loading label="Loading Cloudfall…" />}>
        <SoloReturn enabled={fromSolo}>
          <Cloudfall
            quick={
              quick.current === "cloudfall" &&
              (direct.current ? "endless" : true)
            }
            back={() => {
              location.hash = "games";
            }}
          />
        </SoloReturn>
      </Suspense>
    );
  const controls = (
    <div className="arcade-media">
      {!playing && <MenuMusic />}
      <button
        className="motion"
        aria-label={paused ? "Resume background" : "Pause background"}
        onClick={() => {
          sessionStorage.setItem("rush-paused", paused ? "no" : "yes");
          pause(!paused);
        }}
      >
        {paused ? <Play /> : <Pause />}
      </button>
    </div>
  );
  return (
    <main className="cloudrush-landing">
      {launcher && (
        <video
          ref={video}
          muted
          playsInline
          loop
          src="/cloudrush.mp4"
          aria-hidden
        />
      )}
      <WireField paused={paused} launcher={launcher} />
      {cup !== "#games" ? (
        <Launcher
          controls={controls}
          play={(game) => {
            direct.current = false;
            if (game === "skybound") {
              launch(true);
              solo();
              return;
            }
            quick.current = game;
            if (game === "signal-rush") {
              location.hash = "games";
              setPlaying(true);
            } else location.hash = game;
          }}
        />
      ) : (
        <>
          <div role="navigation" className="game-strip" aria-label="Arcade">
            {fromSolo && playing ? (
              <a
                href="#solo"
                style={{
                  display: "flex",
                  gap: 4,
                  paddingInline: 8,
                  fontSize: 14,
                }}
              >
                <ArrowLeft size={17} /> Back Home
              </a>
            ) : (
              <a
                href="#competition"
                aria-label="Home"
                title="Arcade & Competition"
              >
                <ArrowLeft />
              </a>
            )}
            <strong>{fromSolo && playing ? "" : "Endless Arcade"}</strong>
            {controls}
            {!playing && (
              <>
                <button
                  className="motion"
                  popoverTarget="arcade-links"
                  aria-label="More navigation"
                >
                  <Ellipsis />
                </button>
                <div popover="auto" id="arcade-links">
                  <button onClick={() => (location.hash = "championship")}>
                    Cloud9 Championship
                  </button>
                  <button onClick={() => (location.hash = "arena")}>
                    {guest ? "Arena" : "Enter the Arena"}
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="arcade-content">
            <div className="arcade-games" id="games" ref={games}>
              {!playing ? (
                <GamePicker
                  startEndless={(game) => {
                    if (game === "skybound") {
                      launch();
                      solo(false, true);
                      return;
                    }
                    direct.current = true;
                    quick.current = game;
                    if (game === "signal-rush") {
                      setPlaying(true);
                      games.current?.scrollIntoView();
                    } else location.hash = game;
                  }}
                  fall={() => {
                    location.hash = "cloudfall";
                  }}
                  launch={() => launch()}
                  earned={earned}
                  paused={paused}
                  signal={() => {
                    quick.current = null;
                    setPlaying(true);
                    games.current?.scrollIntoView();
                  }}
                />
              ) : (
                <>
                  <SoloReturn enabled={fromSolo} inline>
                    <Signal
                      direct={direct.current}
                      quick={quick.current === "signal-rush"}
                      unlock={() => {
                        earn(true);
                        sessionStorage.setItem("road-nine", "yes");
                      }}
                    />
                  </SoloReturn>
                  {!fromSolo && (
                    <button
                      className="return"
                      onClick={() => setPlaying(false)}
                    >
                      ← Back to games
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </>
      )}{" "}
    </main>
  );
}
