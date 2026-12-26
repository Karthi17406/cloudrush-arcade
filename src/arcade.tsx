import { WireField } from "./WireField";
import { useEffect, useRef, useState } from "react";
import {
  MountainSnow,
  Crosshair,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";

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

function Signal() {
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
              : "Tap as many glowing targets as you can in 15 seconds."}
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
  const [playing, setPlaying] = useState(false);
  const games = useRef<HTMLDivElement>(null);
  const [paused, pause] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const bg = video.current!;
    if (paused) bg.pause();
    else bg.play().catch(() => pause(true));
  }, [paused]);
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
          <h1>
            CLOUDRUSH<span>ARCADE</span>
          </h1>
          <p>Every second counts.</p>
          <div className="scroll-hint">Games ↓</div>
        </div>
        <div className="arcade-games" ref={games}>
          {!playing ? (
            <>
              <h2>Choose a game</h2>
              <div className="choices">
                <button onClick={launch}>
                  <MountainSnow />
                  Skybound<span>60s climb · Solo or team</span>
                </button>
                <button
                  onClick={() => {
                    setPlaying(true);
                    games.current?.scrollIntoView();
                  }}
                >
                  <Crosshair />
                  Signal Rush<span>15s reflex test · Solo</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <Signal />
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
