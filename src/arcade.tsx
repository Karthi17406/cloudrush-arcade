import { lazy, Suspense } from "react";
import { GamePicker } from "./GamePicker";
import { WireField } from "./WireField";
import { useEffect, useRef, useState } from "react";
import { Award, Crosshair, Pause, Play, Volume2, VolumeX } from "lucide-react";

import { guest } from "./platform/guest";
const Arena = lazy(() => import("./platform/Arena"));
const CloudPulse = lazy(() => import("./pulse/CloudPulse"));
const Cloudfall = lazy(() => import("./cloudfall/Cloudfall"));
const CloudSlice = lazy(() => import("./slice/CloudSlice"));
function MenuMusic() {
  const track = useRef<HTMLAudioElement>(null);
  const [audible, setAudible] = useState(false);
  useEffect(() => {
    const audio = track.current!;
    audio.volume = 0.3;
    return () => audio.pause();
  }, []);

  const label = audible ? "Mute music" : "Play music";
  return (
    <>
      <audio
        ref={track}
        src="/retro-game.mp3"
        loop
        preload="metadata"
        onPlaying={() => setAudible(true)}
        onPause={() => setAudible(false)}
      />
      <button
        className="motion music"
        aria-label={label}
        title={label}
        onClick={() => {
          const audio = track.current!;
          if (audio.paused) audio.play().catch(() => setAudible(false));
          else audio.pause();
        }}
      >
        {audible ? <Volume2 /> : <VolumeX />}
      </button>
    </>
  );
}

function Signal({ unlock }: { unlock: () => void }) {
  const [hits, score] = useState(0);
  const [target, move] = useState(4);
  const [remaining, tick] = useState(15);
  const [end, start] = useState(0);
  useEffect(() => {
    if (!end || !remaining) return;
    const timer = setInterval(
      () => tick(Math.max(0, Math.ceil((end - performance.now()) / 1000))),
      100,
    );
    return () => clearInterval(timer);
  }, [end, remaining]);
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
          <div className="signals">
            {Array.from({ length: 9 }, (_, i) => (
              <button
                key={i}
                aria-label={i === target ? "Hit signal" : "Empty"}
                className={i === target ? "active" : ""}
                onClick={() => {
                  if (i !== target || performance.now() >= end) return;
                  if (hits === 8) unlock();
                  score((h) => h + 1);
                  move((target + 1 + Math.floor(Math.random() * 8)) % 9);
                }}
              >
                {i === target && <Crosshair />}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p>
            {end
              ? hits + (hits === 1 ? " hit" : " hits") + " in 15 seconds"
              : "Tap 9 glowing targets in 15 seconds to earn the Cloud9 fan badge. Keep going for a higher score."}
          </p>
          <button
            onClick={() => {
              score(0);
              tick(15);
              start(performance.now() + 15000);
            }}
          >
            {end ? "Play again" : "Start round"}
          </button>
        </>
      )}
    </>
  );
}

export function Arcade({ launch }: { launch: () => void }) {
  const [arena, openArena] = useState(location.hash.startsWith("#arena"));
  const [slice, openSlice] = useState(location.hash === "#cloudslice");
  const [pulse, openPulse] = useState(location.hash === "#cloudpulse");
  const [fall, openFall] = useState(location.hash === "#cloudfall");
  useEffect(() => {
    const sync = () => {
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
  const [paused, pause] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (arena || fall || pulse || slice) return;
    const bg = video.current!;
    bg.defaultPlaybackRate = bg.playbackRate = 0.95;
    if (paused) bg.pause();
    else bg.play().catch(() => pause(true));
  }, [paused, fall, pulse, slice, arena]);
  if (arena)
    return (
      <Suspense fallback={<div>Entering arena…</div>}>
        <Arena />
      </Suspense>
    );
  if (slice)
    return (
      <Suspense fallback={<div>Loading CloudSlice…</div>}>
        <CloudSlice />
      </Suspense>
    );
  if (pulse)
    return (
      <Suspense fallback={<div className="cp">Loading CloudPulse…</div>}>
        <CloudPulse
          back={() => {
            location.hash = "games";
          }}
        />
      </Suspense>
    );
  if (fall)
    return (
      <Suspense fallback={<div className="cf">Loading Cloudfall…</div>}>
        <Cloudfall
          back={() => {
            location.hash = "games";
          }}
        />
      </Suspense>
    );
  return (
    <main className="cloudrush-landing">
      <video
        ref={video}
        muted
        playsInline
        loop
        src="/cloudrush.mp4"
        aria-hidden
      />
      {!playing && (
        <button
          className="arena-open"
          onClick={() => (location.hash = "arena")}
        >
          {guest ? guest.name + " · Arena" : "Enter the Arena"}
        </button>
      )}
      <WireField paused={paused} />
      {!playing && <MenuMusic />}
      <button
        className="motion"
        aria-label={paused ? "Resume background" : "Pause background"}
        onClick={() => pause(!paused)}
      >
        {paused ? <Play /> : <Pause />}
      </button>
      <div className="arcade-content">
        <div className="arcade-hero">
          <div className="arcade-bar">
            <div
              className="arcade-brands"
              role="img"
              aria-label="Cloud9 × JetBrains"
            >
              <span className="cloud9-mark" />
              <span aria-hidden>×</span>
              <span className="jetbrains-mark" />
            </div>
            <div className="fan-links" role="navigation" aria-label="Arcade">
              <a href="#games">Games ↓</a>
              <a
                href="https://cloud9.gg/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Cloud9 ↗
              </a>
            </div>
          </div>
          <div className="fan-label">Cloud9 fan arcade</div>
          <h1>
            CLOUDRUSH<span>ARCADE</span>
          </h1>
          <p>Every second counts.</p>
          <a href="#games" className="scroll-hint">
            Games ↓
          </a>
        </div>
        <div className="arcade-games" id="games" ref={games}>
          {!playing ? (
            <GamePicker
              fall={() => {
                location.hash = "cloudfall";
              }}
              launch={launch}
              earned={earned}
              paused={paused}
              signal={() => {
                setPlaying(true);
                games.current?.scrollIntoView();
              }}
            />
          ) : (
            <>
              <Signal
                unlock={() => {
                  earn(true);
                  sessionStorage.setItem("road-nine", "yes");
                }}
              />
              <button className="return" onClick={() => setPlaying(false)}>
                ← Back to games
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
