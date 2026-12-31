import { ConfirmButton } from "./ConfirmButton";
import { useState, useEffect, useRef, type ComponentType } from "react";
import { Monitor, Globe2, Trophy, ArrowRight } from "lucide-react";
import { Avatar, names } from "./Avatar";
import { WireField } from "../WireField";
import { HeatPlay } from "./HeatPlay";
import Cloudfall from "../cloudfall/Cloudfall";
import { replay } from "../cloudfall/engine";
import { titles } from "./arcadeRules";
import { officialRules, type Outcome } from "./competition";
import {
  createCup,
  readBooth,
  saveBooth,
  drawRound,
  currentId,
  ranking,
  recordTurn,
  stage,
  uid,
  boothKey,
  type State,
  type Cup,
  type Seat,
  type Round,
} from "./boothState";
import type { GameId } from "./lifecycle";
import "./booth.css";

export function Formats() {
  return (
    <div className="cup booth">
      <WireField />
      <div className="cup-wrap">
        <div className="cup-bar">
          <a href="#competition">← Home</a>
          <b>CLOUD9 × JETBRAINS</b>
        </div>
        <div className="format-intro">
          <div className="booth-tag">CloudRush</div>
          <h1>Championship</h1>
          <div className="format-grid">
            {(
              [
                [
                  "booth",
                  "Booth Mode",
                  "One device. Take turns. Become champion.",
                  Monitor,
                ],
                [
                  "online",
                  "Online Mode",
                  "Multiple devices. Compete live.",
                  Globe2,
                ],
              ] as const
            ).map(([path, title, copy, Icon]) => (
              <button
                key={path}
                aria-label={title}
                className="format-card"
                onClick={() => (location.hash = "championship/" + path)}
              >
                <Icon size={60} strokeWidth={1.6} />
                <strong>{title}</strong>
                <span>{copy}</span>
                <ArrowRight size={26} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
function Setup({ start }: { start: (seats: Seat[]) => void }) {
  const [size, setSize] = useState(4);
  const [seats, edit] = useState<Seat[]>(() =>
    Array.from({ length: 8 }, (_, i) => ({ name: "", avatar: i % 4 })),
  );
  function update(i: number, change: Partial<Seat>) {
    edit(seats.map((p, j) => (i === j ? { ...p, ...change } : p)));
  }
  return (
    <>
      <h1>Set the bracket</h1>
      <div className="seat-count">
        {[2, 4, 8].map((n) => (
          <button
            className="secondary9"
            key={n}
            aria-pressed={n === size}
            onClick={() => setSize(n)}
          >
            {n} players
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(seats.slice(0, size));
        }}
      >
        <div className="roster">
          {seats.slice(0, size).map((p, i) => (
            <div key={i}>
              <Avatar avatar={p.avatar} color={i % 6} />
              <input
                aria-label={"Player " + (i + 1)}
                placeholder={"Player " + (i + 1)}
                required
                maxLength={16}
                autoComplete="off"
                value={p.name}
                onChange={(e) => update(i, { name: e.target.value })}
              />
              <select
                aria-label={"Avatar " + (i + 1)}
                value={p.avatar}
                onChange={(e) => update(i, { avatar: Number(e.target.value) })}
              >
                {names.map((n, j) => (
                  <option key={n} value={j}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
        <p>
          Single elimination · Random draw · Exact ties favor the earlier
          bracket seed.
        </p>
        <button className="primary9">Create bracket</button>
      </form>
    </>
  );
}
function Person({ cup, id }: { cup: Cup; id: string }) {
  const p = cup.players.find((x) => x.id === id)!;
  return (
    <span className="booth-person">
      <Avatar {...p} />
      {p.name}
    </span>
  );
}
function tieNote(round: Round, index: number) {
  const [a, b] = round.ids
    .slice(index * 2, index * 2 + 2)
    .map((id) => round.results[id]);
  if (!a || !b || a.score !== b.score) return "";
  if (a.tie === b.tie) return "Bracket seed";
  switch (round.rules.game) {
    case "signal-rush":
      return a.metrics.wrong === b.metrics.wrong
        ? "Faster reactions"
        : "Fewer errors";
    case "cloudfall":
      return "Fewer ticks";
    case "skybound":
      if (a.reason === "summit" || b.reason === "summit") return "Summit time";
  }
  return "Longer survival";
}
function Matches({ cup, round }: { cup: Cup; round?: Round }) {
  const ids = round?.ids ?? cup.players.map((p) => p.id);
  return (
    <div className="booth-matches">
      {ids.map((id, i) => (
        <div key={id} className={round?.winners.includes(id) ? "advanced" : ""}>
          <small>
            Match {Math.floor(i / 2) + 1} · #
            {cup.players.findIndex((p) => p.id === id) + 1}
          </small>
          <Person cup={cup} id={id} />
          <b>{round?.results[id]?.score ?? "—"}</b>
          {round?.winners.includes(id) && (
            <span className="booth-winner">
              <Trophy size={17} aria-label="Winner" />
              {tieNote(round, Math.floor(i / 2))}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
function Podium({ cup }: { cup: Cup }) {
  const places = ranking(cup);
  const final = cup.rounds.at(-1)!;
  const place = (id: string, i: number) => (
    <div key={id} className="placing">
      #{i + 1} <Person cup={cup} id={id} />
    </div>
  );
  return (
    <>
      <div className="booth-podium">
        <div className="sparks" aria-hidden>
          {Array.from({ length: 48 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 37) % 100) + "%",
                animationDelay: (i % 11) * 0.13 + "s",
              }}
            />
          ))}
        </div>
        <Trophy size={55} />
        <h1>Champion</h1>
        <div className="medals">{places.slice(0, 3).map(place)}</div>
        <p>
          Final · {titles[final.rules.game]} · {final.results[places[0]].score}{" "}
          – {final.results[places[1]].score}
          {tieNote(final, 0) && " · " + tieNote(final, 0)}
        </p>
        {places.slice(3).map((id, i) => place(id, i + 3))}
      </div>
      {cup.rounds.map((r, i) => (
        <details key={i}>
          <summary>
            {stage(r.ids.length)} · {titles[r.rules.game]}
          </summary>
          <Matches cup={cup} round={r} />
        </details>
      ))}
    </>
  );
}
type Turn = { id: string; player: string; origin: number };
function Play({
  turn,
  r,
  cup,
  finish,
}: {
  turn: Turn;
  r: Round;
  cup: Cup;
  finish: (turn: Turn, run: Outcome | null) => void;
}) {
  const config = {
    ...r.rules,
    sessionId: cup.id,
    attemptId: turn.id,
    playerId: turn.player,
  };
  if (config.game === "cloudfall")
    return (
      <Cloudfall
        back={() => {}}
        competition={{
          config,
          origin: turn.origin,
          local: true,
          submit: (inputs) => {
            const s = replay("challenge", config.seed, inputs);
            finish(
              turn,
              s
                ? {
                    score: s.score,
                    tick: s.tick,
                    reason: s.end,
                    metrics: {
                      decks: s.cleared,
                      rings: s.rings,
                      chain: s.highest,
                    },
                  }
                : null,
            );
          },
        }}
      />
    );
  return (
    <HeatPlay
      origin={turn.origin}
      config={config}
      rules={r.rules}
      local={(run) => finish(turn, run)}
    />
  );
}
export function Booth({
  Wheel,
}: {
  Wheel: ComponentType<{ selected?: GameId }>;
}) {
  const [data, set] = useState<State | null>(() => {
    try {
      return readBooth(localStorage);
    } catch {
      return null;
    }
  });
  const [error, warn] = useState("");
  const [stale, block] = useState(false);
  const [turn, play] = useState<Turn>();
  const [spinning, spin] = useState(false);
  const [summary, show] = useState<Cup | undefined>(() =>
    data?.podium ? data.history[0] : undefined,
  );
  const live = useRef("");
  const screen = useRef<HTMLDivElement>(null);
  const cup = data?.active,
    r = cup?.rounds.at(-1),
    next = r && currentId(r);
  useEffect(() => {
    const onChange = (e: StorageEvent) => {
      if (e.key === boothKey || !e.key) {
        live.current = "";
        play(undefined);
        block(true);
        warn("Tournament changed in another tab. Reload to resume.");
      }
    };
    window.addEventListener("storage", onChange);
    return () => window.removeEventListener("storage", onChange);
  }, []);
  useEffect(() => {
    if (spinning) {
      const t = setTimeout(() => spin(false), 3900);
      return () => clearTimeout(t);
    }
  }, [spinning]);
  useEffect(() => {
    screen.current?.scrollTo(0, 0);
  }, [data, summary, spinning]);
  function commit(make: () => Cup | undefined) {
    if (!data) return false;
    try {
      const value = make();
      const saved = saveBooth(localStorage, data, value);
      set(saved);
      warn("");
      if (value?.finished) show(value);
      return true;
    } catch (e) {
      warn(e instanceof Error ? e.message : "Could not save. Check storage.");
      return false;
    }
  }
  function finish(token: Turn, run: Outcome | null) {
    if (!cup || live.current !== token.id) return;
    live.current = "";
    play(undefined);
    if (!run) {
      warn("Replay incomplete. Please restart this turn.");
      return;
    }
    commit(() => recordTurn(cup, token.player, run));
  }
  if (turn && cup && r)
    return <Play key={turn.id} turn={turn} cup={cup} r={r} finish={finish} />;
  const last = r && r.ids[Object.keys(r.results).length - 1];
  return (
    <div className="cup booth" ref={screen}>
      <WireField />
      <div className="cup-wrap">
        <div className="cup-bar">
          <a href="#championship">← Championship</a>
          <b>LOCAL · UNVERIFIED</b>
        </div>
        <div className="booth-tag">
          Booth Mode {cup && " / " + stage(r?.ids.length ?? cup.players.length)}
        </div>
        {error && <p role="alert">{error}</p>}
        {stale ? (
          <button onClick={() => location.reload()}>Reload tournament</button>
        ) : !data ? (
          <p>
            Local history unavailable. Check browser storage before starting.
          </p>
        ) : summary ? (
          <>
            <Podium cup={summary} />
            <button
              onClick={() => {
                if (commit(() => undefined)) show(undefined);
              }}
            >
              New tournament
            </button>
          </>
        ) : !cup ? (
          <>
            <Setup start={(seats) => commit(() => createCup(seats))} />
            {!!data.history.length && (
              <details>
                <summary>Tournament history ({data.history.length})</summary>
                {data.history.map((c) => (
                  <button
                    className="secondary9"
                    key={c.id}
                    onClick={() => show(c)}
                  >
                    {new Date(c.finished!).toLocaleString()} ·{" "}
                    {c.players.length} players ·{" "}
                    {c.players.find((p) => p.id === ranking(c)[0])?.name}
                  </button>
                ))}
              </details>
            )}
          </>
        ) : spinning ? (
          <>
            <h1>Mystery Challenge Wheel</h1>
            <Wheel selected={r?.rules.game} />
          </>
        ) : r && next ? (
          <>
            <h1>Pass the device</h1>
            <div className="handoff">
              <Person cup={cup} id={next} />
              <div>
                Match {1 + Math.floor(r.ids.indexOf(next) / 2)} · Turn{" "}
                {r.ids.indexOf(next) + 1} of {r.ids.length} ·{" "}
                {titles[r.rules.game]} ·{" "}
                {r.rules.durationTicks / r.rules.tickRate}s
              </div>
              <p>{officialRules[r.rules.game]}</p>
              <button
                className="primary9"
                onClick={() => {
                  if (live.current) return;
                  const id = uid();
                  live.current = id;
                  play({ id, player: next, origin: performance.now() + 3000 });
                }}
              >
                Start turn
              </button>
            </div>
            {last && (
              <p>
                Saved · {cup.players.find((p) => p.id === last)?.name} ·{" "}
                {r.results[last].score} pts
              </p>
            )}
            <Matches cup={cup} round={r} />
          </>
        ) : (
          <>
            <h1>
              {r ? stage(r.ids.length) + " results" : "Mystery Challenge Wheel"}
            </h1>
            <div className="draw-layout">
              <Wheel />
              <div>
                {r && (
                  <p>
                    {titles[r.rules.game]} · Winners advance to the{" "}
                    {stage(r.winners.length).toLowerCase()}
                  </p>
                )}
                <Matches cup={cup} round={r} />
                {r && (
                  <p>
                    Next ·{" "}
                    {r.winners
                      .map((id) => cup.players.find((p) => p.id === id)?.name)
                      .join(" / ")}
                  </p>
                )}
                <button
                  className="primary9"
                  onClick={() => {
                    if (commit(() => drawRound(cup))) spin(true);
                  }}
                >
                  Spin the Wheel
                </button>
              </div>
            </div>
          </>
        )}
        {cup && !stale && !spinning && (
          <ConfirmButton
            className="secondary9"
            question="Discard this local bracket and its scores?"
            action="Discard bracket"
            onConfirm={() => commit(() => undefined)}
          >
            Discard tournament
          </ConfirmButton>
        )}
      </div>
    </div>
  );
}
