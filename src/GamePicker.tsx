import { RecordLine, useStats } from "./platform/Results";
import { Award, Clock3, User, Users, Play, Crosshair } from "lucide-react";
import summit from "../shots/after-menu.jpg";
import "./picker.css";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export function SignalArt() {
  return (
    <svg
      className="arena-art"
      viewBox="0 0 640 360"
      role="img"
      aria-label="A pulsing electric target in a neon three by three grid"
    >
      <defs>
        <radialGradient id="arena">
          <stop stopColor="#008bff" />
          <stop offset=".48" stopColor="#002381" />
          <stop offset="1" stopColor="#030824" />
        </radialGradient>
        <radialGradient id="charge">
          <stop stopColor="white" />
          <stop offset=".16" stopColor="#ceffff" />
          <stop offset=".42" stopColor="#00eaff" />
          <stop offset=".8" stopColor="#085cff" />
          <stop offset="1" stopColor="#6affff" />
        </radialGradient>
        <linearGradient id="beam">
          <stop stopColor="#0656ff" stopOpacity="0" />
          <stop offset=".5" stopColor="#acffff" />
          <stop offset="1" stopColor="#0656ff" stopOpacity="0" />
        </linearGradient>
        <g id="bank">
          {range(8).map((i) => (
            <path
              key={i}
              d={`M${i * 27 - 45} 0 L${170 + i * 9} 94 V222 L${i * 27 - 45} 360`}
              stroke={i % 3 ? "#0845ad" : "#17bfff"}
              strokeWidth={i % 3 ? 1 : 3}
              opacity=".7"
              fill="none"
            />
          ))}
          {range(5).map((i) => (
            <path
              key={i}
              d={`M0 ${60 + i * 48} L165 ${106 + i * 26}`}
              stroke="#1d65ff"
              strokeWidth="3"
            />
          ))}
        </g>
      </defs>
      <rect width="640" height="360" fill="url(#arena)" />
      <use href="#bank" />
      <use href="#bank" transform="translate(640 0) scale(-1 1)" />
      <g stroke="#2b91ff" opacity=".46">
        {range(23).map((i) => (
          <path key={i} d={`M320 192 L${i * 57 - 310} 361`} />
        ))}
        {[230, 238, 250, 268, 294, 332].map((y) => (
          <path key={y} d={`M0 ${y}H640`} />
        ))}
      </g>
      <g fill="none" stroke="#12ddff">
        {[85, 140, 154, 246, 298].map((r) => (
          <ellipse
            key={r}
            cx="320"
            cy="269"
            rx={r}
            ry={r * 0.22}
            strokeWidth={r === 140 ? 4 : 1}
            opacity={r === 140 ? 1 : 0.55}
          />
        ))}
      </g>
      <g className="spark-field">
        {range(86).map((i) => (
          <circle
            key={i}
            cx={(i * 137) % 640}
            cy={(i * i * 77 + 11 * i) % 331}
            r={i % 5 === 0 ? 2 : 1}
            fill={i % 3 ? "#49cbff" : "white"}
          />
        ))}
      </g>
      <rect y="151" width="640" height="8" fill="url(#beam)" />
      {range(6).map((i) => (
        <path
          key={i}
          fill="none"
          stroke={i === 0 ? "white" : "#27eaff"}
          opacity={1 - i * 0.14}
          strokeWidth={i === 0 ? 2 : 1}
          d={range(161)
            .map((j) => {
              const x = j * 4;
              const y =
                155 +
                Math.sin(j * 0.28 + i * 0.45) *
                  Math.sin(j * 0.11) *
                  (12 + 38 * Math.sin(j * 0.06) ** 2) +
                Math.sin(j * 2) * 4;
              return (j ? "L" : "M") + x + " " + y.toFixed(1);
            })
            .join(" ")}
        />
      ))}
      <g transform="translate(320 155)">
        {range(9).map((i) => (
          <rect
            key={i}
            x={((i % 3) - 1) * 78 - 34}
            y={(Math.floor(i / 3) - 1) * 78 - 34}
            width="68"
            height="68"
            rx="9"
            fill="#041747"
            fillOpacity=".46"
            stroke="#59dfff"
            strokeOpacity=".65"
          />
        ))}
        <g className="orb-spin" fill="none" stroke="#79fbff">
          <circle r="61" strokeWidth="4" strokeDasharray="63 33" />
          <circle r="69" strokeWidth="6" strokeDasharray="1 5" />
          <circle r="126" strokeDasharray="52 80" />
        </g>
        <g className="orb-glow">
          <circle r="46" fill="url(#charge)" stroke="white" strokeWidth="2" />
          <Crosshair
            x="-32"
            y="-32"
            width="64"
            height="64"
            color="#fff"
            strokeWidth="1.3"
          />
        </g>
      </g>
    </svg>
  );
}

export function GamePicker({
  fall,
  launch,
  signal,
  earned,
  paused,
}: {
  fall: () => void;
  launch: () => void;
  signal: () => void;
  earned: boolean;
  paused: boolean;
}) {
  const { data } = useStats();
  return (
    <div className="picker" data-paused={paused}>
      <div className="picker-kicker">
        Cloud9 × JetBrains <span>Five games</span>
      </div>
      <h2>Endless Arcade</h2>
      <div className="record-caption">
        Personal bests by mode · Casual scores are unverified
      </div>
      <div className="game-deck">
        {[true, false].map((sky) => {
          const title = sky ? "Skybound" : "Signal Rush";
          return (
            <div
              key={title}
              className={
                sky ? "game-tile alpine-tile" : "game-tile signal-tile"
              }
            >
              <div className="game-preview">
                {sky ? (
                  <img
                    src={summit}
                    width="1280"
                    height="720"
                    alt="Skybound menu with three climbers in the Emerald Peaks"
                  />
                ) : (
                  <SignalArt />
                )}
              </div>
              <div className="game-info">
                <h3>{title}</h3>
                <div className="game-subtitle">
                  {sky
                    ? "60 Seconds to Summit"
                    : "15 Seconds. Instant Reflexes."}
                </div>
                <p>
                  {sky
                    ? "Race to the summit or outrun the rising storm on successive climbs."
                    : "Chase the fan badge or survive increasingly fast signals."}
                </p>
                <p>
                  {sky
                    ? "Arrows / WASD to climb · Space to jump"
                    : "Tap the glowing tile before time runs out"}
                </p>
                <RecordLine
                  data={data}
                  game={sky ? "skybound" : "signal-rush"}
                />
                <div className="game-tags">
                  <span>
                    <User /> Solo
                  </span>
                  {sky && (
                    <span>
                      <Users /> Team
                    </span>
                  )}
                  <span>
                    <Clock3 /> {sky ? 60 : 15} Seconds
                  </span>
                  {!sky && (
                    <span>
                      <Award /> Cloud9 fan badge{earned ? " earned" : ""}
                    </span>
                  )}
                </div>
                <button
                  className="launch-game"
                  onClick={sky ? launch : signal}
                  aria-label={`Play now — ${title}`}
                >
                  <Play size={18} fill="currentColor" />
                  Play now
                </button>
              </div>
            </div>
          );
        })}
        <div className="game-tile fall-tile">
          <div className="game-preview">
            <img
              src="/cloudfall.jpg"
              alt="Glowing orb above the Cloudfall energy tower"
            />
          </div>
          <div className="game-info">
            <h3>Cloudfall</h3>
            <div className="game-subtitle">60 Seconds to Core</div>
            <p>Spin the tower. Chain drops. Break through to the core.</p>
            <p>Drag or use A / D to rotate</p>
            <RecordLine data={data} game="cloudfall" />
            <div className="game-tags">
              <span>
                <User /> Solo
              </span>
              <span>
                <Clock3 /> 60 Seconds
              </span>
              <span>
                <Award /> Ranked
              </span>
            </div>
            <button
              className="launch-game"
              onClick={fall}
              aria-label="Play now — Cloudfall"
            >
              <Play size={18} fill="currentColor" />
              Play now
            </button>
          </div>
        </div>
        <div className="game-tile pulse-tile">
          <div className="game-preview">
            <img
              src="/cloudpulse.jpg"
              alt="A wave ship zigzags between luminous canyon walls"
            />
          </div>
          <div className="game-info">
            <h3>CloudPulse</h3>
            <div className="game-subtitle">Endless Wave</div>
            <p>Ride the signal. Thread precision gates. Survive the rift.</p>
            <p>Hold Space or touch to rise · Release to dive</p>
            <RecordLine data={data} game="cloudpulse" />
            <div className="game-tags">
              <span>
                <User /> Solo
              </span>
              <span>∞ Endless</span>
              <span>
                <Award /> Ranked
              </span>
            </div>
            <button
              className="launch-game"
              onClick={() => {
                location.hash = "cloudpulse";
              }}
              aria-label="Play now — CloudPulse"
            >
              <Play size={18} fill="currentColor" />
              Play now
            </button>
          </div>
        </div>
        <div className="game-tile slice-tile">
          <div className="game-preview">
            <img
              src="/cloudslice.jpg"
              alt="Cloud Blade flipping over fruit in the sky"
            />
          </div>
          <div className="game-info">
            <h3>CloudSlice</h3>
            <div className="game-subtitle">Slice, Flip &amp; Survive</div>
            <p>Flip over traps, slice fruit and unleash Cloud Rush.</p>
            <p>Tap or press Space to flip · Three impulses per flight</p>
            <RecordLine data={data} game="cloudslice" />
            <div className="game-tags">
              <span>
                <User /> Solo
              </span>
              <span>∞ Survival</span>
              <span>
                <Award /> Ranked
              </span>
            </div>
            <button
              className="launch-game"
              onClick={() => {
                location.hash = "cloudslice";
              }}
              aria-label="Play now — CloudSlice"
            >
              <Play size={18} fill="currentColor" />
              Play now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
