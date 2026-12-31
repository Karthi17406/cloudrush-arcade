import { ConfirmButton } from "./ConfirmButton";
import { normalizedPoints } from "./tournament";
import { SoundButton } from "../SoundButton";
import { useMusic } from "../music";
import {
  shareLink,
  Invitations,
  LinkActions,
  invite,
  type Format,
} from "./Invitations";
import { backend } from "../backend";
import { Booth, Formats } from "./Booth";
import { publish } from "./gameEvents";
import { WireField } from "../WireField";
import { useState, useRef, useEffect } from "react";
import { io } from "socket.io-client";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Trophy } from "lucide-react";
import { Avatar, names, colors } from "./Avatar";
import { switchProfile } from "../client";
import { guest, request, type Guest } from "./guest";
import { titles } from "./arcadeRules";
import type { Config, GameId } from "./lifecycle";
import { officialRules, type OfficialConfig } from "./competition";
import Cloudfall from "../cloudfall/Cloudfall";
import { HeatPlay } from "./HeatPlay";
import { FinalResults, GameResult, GameWaiting } from "./MatchResults";
import { effects } from "../cloudfall/audio";
import "./cup.css";

type Player = Guest & {
  ready?: boolean;
  online: boolean;
  bot?: boolean;
  lot?: number;
};
export type Result = {
  reason?: string;
  score: number;
  points: number;
  simulated?: boolean;
  tick: number;
};
export type Round = {
  tie?: boolean;
  sampleOffset?: number;
  samples?: (number | import("./competition").Tap)[];
  id: string;
  ids: string[];
  ready: string[];
  attempt?: string;
  config: OfficialConfig &
    Config & {
      scoring: { maximum: number; benchmark: number };
      turnBased?: boolean;
    };
  start: number;
  reveal: number;
  game: GameId;
  results: Record<string, Result>;
  live: Record<string, number>;
  winners?: string[];
};
export type EventState = {
  nextAt?: number;
  resultsAt?: number;
  turn?: {
    count: number;
    level: number;
    active: string;
    next?: string;
    field: string[];
    safe?: string[];
    eliminated: string[];
    rows: Round[];
    game: number;
    tie: boolean;
  };
  livePoints?: Record<string, number>;
  format?: Format;
  hostId?: string;
  series?: { winners: string[] };
  seriesChampion?: string;

  private?: boolean;
  name: string;
  host: boolean;
  readyCount: number;
  phase: string;
  rev: number;
  now: number;
  code: string;
  display: string;
  id: string;
  admin: boolean;
  demo: boolean;
  size: number;
  lineup?: GameId[];
  spinUntil?: number;
  games: GameId[];
  players: Player[];
  current: Round | null;
  rounds: Round[];
  standing: { id: string; points: number[]; total: number }[];
  isDraw?: boolean;
  champion?: string;
  nextRoom?: string;
  opponent?: "online" | "missing" | "reconnecting";
  destination?: string;
  archived?: boolean;
  rematchLobby?: boolean;
  issue?: string;
  log?: { reason: string; action: string }[];
};
const games = Object.keys(officialRules) as GameId[];
const stages = [
  "Gauntlet 01",
  "Gauntlet 02",
  "Gauntlet 03",
  "Semifinals",
  "Grand final",
  "Champion",
];
const controls: Record<GameId, string> = {
  cloudfall: "Drag or press A / D to slip through gaps.",
  cloudpulse: "Hold to rise. Release to dive.",
  cloudslice: "Tap or press Space to flip and slice.",
  skybound: "Hold ↑ to climb. Dodge falling rocks.",
  "signal-rush": "Tap the glowing tile once per second.",
};
const scoring: Record<GameId, string> = {
  cloudfall: "Pass decks, smash and collect rings. Finish early for a bonus.",
  cloudpulse: "Earn points for survival, gates, fragments and precision.",
  cloudslice: "Cut fruit and chain combos for multipliers.",
  skybound: "Height, crystals and a fast summit earn points.",
  "signal-rush": "15 targets • One second each.",
};
function Wheel({
  selected,
  delay = 0,
  picks,
}: {
  picks?: GameId[];
  selected?: GameId;
  delay?: number;
}) {
  return (
    <div className="wheel" aria-label="Mystery Challenge Wheel">
      <svg
        viewBox="0 0 400 400"
        style={{
          transition: picks
            ? "transform 2.4s cubic-bezier(.16,.65,.18,1)"
            : undefined,
          transform: picks
            ? "rotate(" +
              (picks.length
                ? picks.length * 1440 -
                  games.indexOf(picks[picks.length - 1]) * 72
                : 0) +
              "deg)"
            : "rotate(" +
              (selected ? 1800 - games.indexOf(selected) * 72 : 0) +
              "deg)",
          animationDelay: delay + "ms",
        }}
        className={selected ? "spin" : ""}
      >
        <circle
          cx="200"
          cy="200"
          r="198"
          fill="#04142d"
          stroke="#71e5ff"
          strokeWidth="3"
        />
        {games.map((g, i) => (
          <g key={g} transform={"rotate(" + 72 * i + " 200 200)"}>
            <path
              d="M200 200L91 50A185 185 0 0 1 309 50Z"
              fill={["#0667ae", "#264098", "#006c84", "#064379", "#34367d"][i]}
              stroke="#61dfff"
              strokeWidth="2"
            />
            <path d="M165 33L200 25L235 33L200 37Z" fill="#65e9ff" />
            <text
              x="200"
              y="83"
              textAnchor="middle"
              fill="white"
              fontFamily="Barlow Condensed"
              fontSize="25"
              fontWeight="800"
            >
              {titles[g].toUpperCase()}
            </text>
            <text x="200" y="115" fill="#90edff" textAnchor="middle">
              0{i + 1}
            </text>
          </g>
        ))}
        {Array.from({ length: 50 }, (_, i) => (
          <circle
            key={i}
            cx="200"
            cy="8"
            r="2.4"
            fill="#cdf7ff"
            transform={"rotate(" + i * 7.2 + " 200 200)"}
          />
        ))}
      </svg>
      <div className="hub">
        <Trophy size={38} />
      </div>
      <div className="pointer" />
    </div>
  );
}
function Face({ p }: { p?: Player }) {
  return p ? (
    <div className="face">
      <Avatar {...p} />
      <b>
        {p.name}
        {p.bot && " · BOT"}
      </b>
    </div>
  ) : (
    <>TBD</>
  );
}
function Board({ e }: { e: EventState }) {
  const r = e.current,
    n = e.rounds.length;
  const player = (id: string) => e.players.find((p) => p.id === id);
  const semi = e.rounds[3] ?? (n === 3 ? r : null),
    final = e.rounds[4] ?? (n === 4 ? r : null);
  const seeds = e.standing.map((x) => x.id);
  const pair = (title: string, match: Round | null, ids: string[]) => (
    <div className="duel">
      <small>
        {title}　{match?.game ? titles[match.game] : match ? e.phase : ""}
      </small>
      {ids.map((id, i) => (
        <div key={i} className={match?.winners?.includes(id) ? "won" : ""}>
          <Face p={player(id)} />
          <b>
            {match?.results[id]
              ? "✓ " + match.results[id].score
              : match?.live[id] != null
                ? "Live " + match.live[id]
                : "—"}
          </b>
        </div>
      ))}
    </div>
  );
  if (e.size === 2)
    return (
      <div className="board">
        {pair(
          "Grand final",
          e.rounds[0] ?? r,
          e.players.map((p) => p.id),
        )}
      </div>
    );
  return (
    <>
      <div className="board">
        <div className="caption">
          Qualification <small>Max 3,000</small>
        </div>
        <div className="cupRow labels">
          <b>#</b>
          <b>Player</b>
          <b>Q1</b>
          <b>Q2</b>
          <b>Q3</b>
          <b>Total</b>
          <b>Status</b>
        </div>
        {(e.standing.length
          ? e.standing
          : e.players.map((p) => ({ id: p.id, total: 0, points: [] }))
        ).map(({ id, points, total }, i) => {
          const p = player(id)!,
            result = r?.results[id],
            playing = r?.ids.includes(id);
          const status =
            e.champion === id
              ? e.lineup
                ? "Match Results"
                : "Champion"
              : n >= 5
                ? final?.ids.includes(id)
                  ? "Runner-up"
                  : "Out"
                : (n >= 4 && !semi?.winners?.includes(id)) || (n >= 3 && i >= 4)
                  ? "Out"
                  : result
                    ? (p.bot ? "Sim " : "✓ ") + result.score
                    : playing && e.phase === "live"
                      ? "Live " + (r?.live[id] ?? 0)
                      : r?.ready.includes(id)
                        ? "Ready"
                        : n >= 4
                          ? "Finalist"
                          : n >= 3
                            ? "Qualified"
                            : e.phase === "lobby"
                              ? "Joined"
                              : "Waiting";
          return (
            <div
              key={id}
              className={"cupRow " + (n >= 3 && i === 3 ? "cut" : "")}
            >
              <b>{i + 1}</b>
              <div>
                <Face p={p} />
                <small className={p.online ? "online" : ""}>
                  {p.online ? "● Online" : "○ Offline"}{" "}
                  {p.lot ? " · Seed " + p.lot : ""}
                </small>
              </div>
              {[0, 1, 2].map((j) => (
                <span key={j}>{points[j] ?? "–"}</span>
              ))}
              <strong>{total}</strong>
              <b>{status}</b>
            </div>
          );
        })}
        <p>✓ Verified　·　Live scores are provisional</p>
        {n > 0 && (
          <details>
            <summary>Round scores</summary>
            {e.rounds.slice(0, 3).map((round, i) => (
              <div key={round.id}>
                <small>
                  Q{i + 1} • {titles[round.game]}
                </small>
                {e.standing.map(({ id }) => (
                  <div className="round9" key={id}>
                    <Face p={player(id)} />
                    <b>
                      {round.results[id].score} → {round.results[id].points} pts
                    </b>
                  </div>
                ))}
              </div>
            ))}
          </details>
        )}
      </div>
      <div className="board">
        <div className="caption">Bracket</div>
        <div className="tree">
          <div>
            {pair(
              "SF 1 • 1 vs 4",
              semi,
              n >= 3 ? [seeds[0], seeds[3]] : ["", ""],
            )}
            {pair(
              "SF 2 • 2 vs 3",
              semi,
              n >= 3 ? [seeds[1], seeds[2]] : ["", ""],
            )}
          </div>
          {pair("Grand final", final, semi?.winners ?? ["", ""])}
          <div className="goldcup">
            <Trophy />
            {e.champion ? <Face p={player(e.champion)} /> : "Champion"}
          </div>
        </div>
      </div>
    </>
  );
}

function CopyCode({ code }: { code: string }) {
  const [message, set] = useState("");
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => set(""), 3000);
      return () => clearTimeout(t);
    }
  }, [message]);
  return (
    <button
      className="copy9"
      type="button"
      aria-live="polite"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(code);
          set("Copied!");
        } catch {
          set("Select code manually");
        }
      }}
    >
      <Copy size={15} />
      {message || "Copy code"}
    </button>
  );
}
type SavedEvent = Pick<
  EventState,
  | "id"
  | "name"
  | "code"
  | "rev"
  | "host"
  | "admin"
  | "phase"
  | "demo"
  | "size"
  | "format"
  | "private"
  | "readyCount"
> & { created: number; joined: number };
const phases: Record<string, string> = {
  lobby: "Ready room",
  wheel: "Wheel ready",
  reveal: "Spinning",
  ready: "Ready",
  break: "Intermission",
  live: "Live",
  review: "Review",
  void: "On hold",
  podium: "Results",
  ended: "Ended",
};
function QR({ code }: { code: string }) {
  const href = code.length === 32 ? invite(code) : "#championship/" + code;
  return (
    <div className="invite9">
      <QRCodeSVG marginSize={4} size={142} value={invite(code)} />
      <a href={href}>Player invite</a>
    </div>
  );
}
function Preview() {
  const [pick, setPick] = useState<GameId>(),
    [busy, spin] = useState(false);
  const [run, reset] = useState(0);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(
      () => spin(false),
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 100 : 3700,
    );
    return () => clearTimeout(timer);
  }, [busy]);
  return (
    <div className="spin9">
      <Wheel key={run} selected={pick} />
      <button
        disabled={busy}
        onClick={() => {
          setPick(games[Math.floor(Math.random() * games.length)]);
          reset((x) => x + 1);
          spin(true);
        }}
      >
        {busy ? "Spinning…" : "Preview spin"}
      </button>
      <small role="status">
        Preview only{!busy && pick ? " · " + titles[pick] : ""}
      </small>
    </div>
  );
}
function Regenerate({
  event,
  onChange,
}: {
  event: Pick<
    SavedEvent,
    "rev" | "code" | "phase" | "demo" | "admin" | "private" | "format"
  > & { joined?: number; players?: Player[] };
  onChange: (data: EventState) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, warn] = useState("");
  if (event.format) return null;
  if (
    event.private &&
    (event.phase !== "lobby" || (event.joined ?? event.players?.length) !== 1)
  )
    return null;
  if (!event.admin || event.demo || !["lobby", "break"].includes(event.phase))
    return null;
  return (
    <>
      <ConfirmButton
        className="copy9"
        disabled={busy}
        question="Replace this event code? Old invitations will stop working. Joined players and scores stay in place."
        action="Replace code"
        onConfirm={async () => {
          setBusy(true);
          warn("");
          try {
            onChange(
              await request<EventState>("cup/" + event.code + "/regenerate", {
                rev: event.rev,
              }),
            );
          } catch (err) {
            warn((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Updating…" : "Regenerate code"}
      </ConfirmButton>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
function MyEvents() {
  const [list, save] = useState<SavedEvent[]>(),
    [qr, show] = useState(""),
    [updated, confirm] = useState("");
  const [error, warn] = useState(false);
  return (
    <details
      className="my-events"
      onToggle={(ev) => {
        if (!ev.currentTarget.open) return;
        warn(false);
        save(undefined);
        confirm("");
        request<SavedEvent[]>("cups")
          .then(save)
          .catch(() => warn(true));
      }}
    >
      <summary>My events</summary>
      {error ? (
        <p role="alert">Couldn’t load events. Reopen to retry.</p>
      ) : !list ? (
        <p>Loading…</p>
      ) : !list.length ? (
        <p>No saved events yet.</p>
      ) : (
        list.map((item) => (
          <div className="saved9" key={item.id}>
            <b>{item.name}</b>
            <time>
              {new Date(item.created).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </time>
            <small>
              {item.demo ? "Demo" : item.host ? "Hosting" : "Joined"} ·{" "}
              {phases[item.phase]} · {item.joined}
              {item.format !== "flexible" && "/" + item.size} joined ·{" "}
              {item.readyCount} ready
            </small>
            <div>
              {item.format ? (
                item.phase === "lobby" && <LinkActions code={item.code} />
              ) : (
                <>
                  <strong>{item.code}</strong>
                  <CopyCode key={item.code} code={item.code} />
                </>
              )}
              <a
                href={
                  (item.host && !item.demo && !item.private
                    ? "#organizer/"
                    : "#championship/") + item.code
                }
              >
                Resume event →
              </a>
            </div>
            {(!item.format || item.phase === "lobby") && (
              <button
                className="copy9"
                aria-expanded={qr === item.id}
                onClick={() => show(qr === item.id ? "" : item.id)}
              >
                {qr === item.id ? "Hide QR code" : "Show QR code"}
              </button>
            )}
            <Regenerate
              event={item}
              onChange={(data) => {
                save((old) =>
                  old?.map((x) =>
                    x.id === data.id
                      ? { ...x, code: data.code, rev: data.rev }
                      : x,
                  ),
                );
                confirm(data.id);
              }}
            />
            {updated === item.id && <p role="status">New code ready</p>}
            {qr === item.id && <QR code={item.code} />}
          </div>
        ))
      )}
    </details>
  );
}
export default function Cup({ route }: { route: string }) {
  if (route === "#championship") return <Formats />;
  if (route === "#championship/booth") return <Booth Wheel={Wheel} />;
  if (
    route === "#championship/online" ||
    route === "#arena" ||
    route === "#join" ||
    route.startsWith("#join/")
  )
    return <Invitations route={route} />;
  return <OnlineCup route={route} />;
}
function PlayerFields() {
  return (
    <>
      <label>
        Nickname
        <input
          name="name"

          required
          maxLength={14}
        />
      </label>
      <div className="links9">
        <label>
          Avatar
          <select name="avatar">
            {names.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Colour
          <select name="color">
            {colors.map((c, i) => (
              <option key={c} value={i}>
                {["Sky", "Mint", "Gold", "Rose", "Violet", "Snow"][i]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}
function Share({ code }: { code: string }) {
  const [message, set] = useState("");
  useEffect(() => {
    if (message === "Invitation link copied") {
      const timer = setTimeout(() => set(""), 3000);
      return () => clearTimeout(timer);
    }
  }, [message]);
  const url = invite(code);
  return (
    <>
      <button
        className="copy9"
        onClick={async () => {
          try {
            if (await shareLink(code)) set("Invitation link copied");
          } catch (err) {
            if ((err as Error).name !== "AbortError") set(url);
          }
        }}
      >
        Share invitation
      </button>
      {message && <small role="status">{message}</small>}
    </>
  );
}
function OnlineCup({ route }: { route: string }) {
  // Some share sheets copied the old invitation caption after the URL.
  const legacy =
    /^#championship\/([a-f0-9]{10})%20Join%20my%20championship%20(?:%C2%B7|·)%20\1$/i.exec(
      route,
    );
  const [mode, key] = legacy
      ? ["#championship", legacy[1].toUpperCase()]
      : route.split("/"),
    spectator = mode === "#spectator",
    org = mode === "#organizer";
  useEffect(() => {
    if (legacy) location.replace("#championship/" + key);
  }, [route]);
  const [person, identify] = useState(guest),
    [secret, reveal] = useState(""),
    [error, warn] = useState(""),
    [offline, disconnect] = useState(false);
  const [e, setEvent] = useState<EventState>(),
    [size, setSize] = useState(8),
    [pool, choose] = useState(games);
  const [pending, wait] = useState(""),
    [name, rename] = useState("");
  const [sound] = useState(effects);
  const [audible] = useMusic();
  const mute = !audible;
  const [reason, record] = useState(""),
    [origin, start] = useState(0),
    [delay, lag] = useState(0);
  const [rendered, showScore] = useState({ id: "", score: 0 });
  const [connection, resetStream] = useState(0);
  const stream = useRef<{ id: string; inputs: NonNullable<Round["samples"]> }>({
    id: "",
    inputs: [],
  });
  const revision = useRef({ id: "", rev: 0 }),
    latest = useRef(0),
    progress = useRef(0),
    activeWheel = useRef("");
  const id = person?.id ?? "",
    r = e?.current,
    n = e?.rounds.length ?? 0;
  const mine = !spectator && e?.players.find((p) => p.id === id);
  function update(data: EventState, before: number) {
    if (
      data.now < latest.current ||
      (data.id === revision.current.id && data.rev < revision.current.rev)
    )
      return;
    if (!spectator && data.code !== key) {
      sessionStorage.setItem("cup:newCode", data.code);
      location.replace(mode + "/" + data.code);
      return;
    }
    if (spectator && data.display !== key) {
      location.replace("#spectator/" + data.display);
      return;
    }
    if (data.destination && sessionStorage.getItem("rematch:" + key)) {
      sessionStorage.removeItem("rematch:" + key);
      location.replace("#championship/" + data.destination);
      return;
    }
    if (!latest.current) warn("");
    latest.current = data.now;
    revision.current = { id: data.id, rev: data.rev };
    const current = data.current;
    if (current?.samples) {
      if (current.sampleOffset) {
        if (
          stream.current.id !== current.id ||
          stream.current.inputs.length < current.sampleOffset
        ) {
          stream.current = { id: "", inputs: [] };
          return;
        }
        current.samples = stream.current.inputs
          .slice(0, current.sampleOffset)
          .concat(current.samples);
      }
      stream.current = { id: current.id, inputs: current.samples };
    }
    setEvent(data);
    disconnect(false);
    // Streamed runs resume after a refresh, so they always need an origin.
    const resumable =
      !!data.turn || !!(data.current?.config.turnBased && data.current.attempt);
    if (resumable && data.current && ["live", "replay"].includes(data.phase)) {
      const startTime =
        (before + performance.now()) / 2 - data.now + data.current.start;
      const changedTurn = activeWheel.current !== data.current.id;
      start((old) => (changedTurn ? startTime : old || startTime));
    }
    if (data.current) {
      const offset = (before + performance.now()) / 2 - data.now;
      if (
        !resumable &&
        data.phase === "live" &&
        data.current.attempt &&
        data.now < data.current.start
      )
        start((old) => old || offset + data.current!.start);
      if (activeWheel.current !== data.current.id) {
        activeWheel.current = data.current.id;
        lag(Math.min(0, data.current.reveal - 3900 - data.now));
      }
    }
    if (data.phase !== "live" && data.phase !== "replay") start(0);
  }
  async function act(
    action: string,
    body: object = { rev: e?.rev, round: r?.id, reason },
  ) {
    const before = performance.now();
    if (action === "new-room") sessionStorage.setItem("rematch:" + key, "1");
    const data = await request<EventState>("cup/" + key + "/" + action, body);
    if (action === "leave") {
      sessionStorage.removeItem("rematch:" + key);
      location.replace("#championship/online");
      return;
    }
    if (action === "rematch" && data.code !== key) {
      location.replace("#championship/" + data.code);
      return;
    }
    update(data, before);
    warn("");
    record("");
  }
  // Rebuild a broken run from the inputs the server has accepted.
  async function recover() {
    const before = performance.now();
    const state = await request<EventState>("cup/" + key + "/watch", {});
    if (
      state.current?.id === r?.id &&
      state.phase === "live" &&
      state.now >= latest.current
    ) {
      update(state, before);
      resetStream((n) => n + 1);
    }
  }
  function handle(task: Promise<unknown>) {
    task.catch((err) => warn(err.message));
  }
  useEffect(() => {
    if (!key || (!person && !spectator) || secret) return;
    if (!/^(?:[A-F0-9]{10}|[A-F0-9]{32})$/.test(key)) {
      warn("Check the code");
      return;
    }
    const socket = io(backend("/arena"), { withCredentials: true });
    let busy = false,
      disposed = false,
      lastFetch = -1000;
    const refresh = async () => {
      if (busy || disposed) return;
      busy = true;
      const before = (lastFetch = performance.now());
      try {
        const data = await request<EventState>(
          spectator ? "display/" + key : "cup/" + key + "/watch",
          spectator
            ? undefined
            : {
                returning: !latest.current,
                round: stream.current.id,
                offset: stream.current.inputs.length,
              },
        );
        if (!disposed) update(data, before);
      } catch (err) {
        if (disposed) return;
        const message = (err as Error).message;
        if (/Unknown event|invite has changed/.test(message)) {
          disposed = true;
          socket.disconnect();
          disconnect(false);
          setEvent(undefined);
          warn(message);
        } else {
          disconnect(true);
          if (!latest.current) warn(message);
        }
      } finally {
        busy = false;
      }
    };
    window.addEventListener("online", refresh);
    socket.on("connect", () => {
      socket.emit("watch", key);
      void refresh();
    });
    socket.on("changed", () => {
      if (performance.now() - lastFetch >= 120) void refresh();
    });
    void refresh();
    const timer = setInterval(refresh, 850);
    return () => {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      socket.disconnect();
    };
  }, [key, person, secret, spectator]);
  // Reveal the final scoreboard on the server's timestamp, not the next poll.
  useEffect(() => {
    if (e?.phase !== "podium" || !e.resultsAt || e.now >= e.resultsAt) return;
    const { resultsAt } = e;
    const timer = setTimeout(
      () =>
        setEvent((old) => old && { ...old, now: Math.max(old.now, resultsAt) }),
      resultsAt - e.now,
    );
    return () => clearTimeout(timer);
  }, [e?.phase, e?.resultsAt, e?.now]);
  const [updated, changed] = useState(false);
  useEffect(() => {
    if (key && sessionStorage.getItem("cup:newCode") === key) {
      sessionStorage.removeItem("cup:newCode");
      changed(true);
      const timer = setTimeout(() => changed(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [key]);
  const screen = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Bring the next action into view after inspecting standings or logging an incident.
    screen.current?.scrollTo(0, 0);
  }, [e?.phase, error, secret]);
  useEffect(() => () => sound.dispose(), []);
  useEffect(() => {
    if (mute) return;
    if (!e?.lineup && e?.phase === "reveal") {
      const timers = [0, 170, 370, 600, 860, 1170, 1570, 2070, 2700, 3440].map(
        (t, i) =>
          setTimeout(() => sound.play(i === 9 ? "burst" : "tick", 0.24), t),
      );
      return () => timers.forEach(clearTimeout);
    }
    if (e?.phase === "live" && r) {
      const timers = [1, 2, 3].map((i) =>
        setTimeout(
          () => sound.play("tick", 0.22),
          Math.max(0, r.start - e.now - i * 1000),
        ),
      );
      return () => timers.forEach(clearTimeout);
    }
    if (e?.phase === "podium") sound.play("win", 0.45);
  }, [e?.phase, mute]);
  async function create(demo: boolean, password = "") {
    wait("create");
    try {
      const data = await request<EventState>("cup", {
        name,
        size: demo ? 8 : size,
        games: demo ? games : pool,
        key: password,
        demo,
      });
      location.hash = (demo ? "championship/" : "organizer/") + data.code;
    } finally {
      wait("");
    }
  }
  const button = (action: string, label: string, disabled = false) => (
    <button
      className={
        action === "leave"
          ? "secondary9"
          : ["start", "reveal", "launch", "rematch", "new-room"].includes(
                action,
              )
            ? "primary9"
            : undefined
      }
      disabled={disabled || !!pending}
      onClick={() => {
        wait(action);
        handle(act(action).finally(() => wait("")));
      }}
    >
      {pending === action ? "Please wait…" : label}
    </button>
  );
  const missingPlayer = (
    <div role="status">
      <h2>One player is missing!</h2>
      <p>
        Your opponent is no longer in this room. Start a new room to invite
        another player.
      </p>
      {button("new-room", "Create New Room")}
      {button("leave", "Back to Lobby")}
    </div>
  );
  const pairControls =
    e?.opponent &&
    mine &&
    (e.destination ? (
      <a href={"#championship/" + e.destination}>Return to your room</a>
    ) : e.archived ? (
      <a href="#championship/online">Back to Lobby</a>
    ) : offline || e.opponent === "reconnecting" ? (
      <p role="status">Checking connection…</p>
    ) : e.opponent === "missing" ? (
      missingPlayer
    ) : (
      <>
        {button("rematch", "Play Again 🔄")}
        {button("leave", "Back to Lobby")}
      </>
    ));
  // Old results stay open for everyone after the host moves to a new room.
  const playAgain =
    e?.private &&
    ["podium", "ended"].includes(e.phase) &&
    (pairControls ||
      (e.admin
        ? button("rematch", "Play Again")
        : e.nextRoom && (
            <a href={"#join/" + e.nextRoom}>Join the host's new game</a>
          )));
  if (
    e?.private &&
    e.players.length === 2 &&
    (e.turn || (e.format === "flexible" && e.lineup))
  ) {
    const t = e.turn;
    // In turn-based rooms the first player watches until their last run is in.
    const waiting =
      mine && r && (t ? t.game === 2 && !t.tie : e.phase === "live")
        ? (r.results[id] ?? t?.rows[2]?.results[id])
        : undefined;
    const over =
      n === 3 &&
      (e.isDraw || e.champion) &&
      ["podium", "ended"].includes(e.phase);
    const justPlayed =
      (e.phase === "break" && !!e.nextAt) ||
      (over && e.phase === "podium" && e.now < (e.resultsAt ?? 0));
    if (waiting || over || justPlayed)
      return (
        <div
          ref={screen}
          className="cup"
          data-phase={e.phase}
          data-turn={t?.count}
        >
          <WireField />
          <div className="cup-wrap turn-wrap">
            <div className="cup-bar">
              <a href="#competition">← Home</a>
              <b>CloudRush · {e.name}</b>
              <SoundButton />
            </div>
            {error && <p role="alert">{error}</p>}
            {justPlayed ? (
              <GameResult
                key={n}
                e={e}
                me={mine ? id : ""}
                offline={offline}
                actions={
                  // Turn-based rooms continue without an absent player.
                  e.admin &&
                  !t && (
                    <button
                      className="secondary9"
                      disabled={!!pending}
                      onClick={() => {
                        wait("end");
                        handle(
                          act("end", {
                            rev: e.rev,
                            reason: "Opponent disconnected",
                          }).finally(() => wait("")),
                        );
                      }}
                    >
                      End Match
                    </button>
                  )
                }
              />
            ) : waiting ? (
              <GameWaiting e={e} me={id} result={waiting} offline={offline} />
            ) : (
              <FinalResults e={e} me={mine ? id : ""}>
                {playAgain}{" "}
                {!pairControls && <a href="#games">Return to Arcade</a>}
              </FinalResults>
            )}
          </div>
        </div>
      );
  }
  if (e?.turn) {
    const t = e.turn,
      playing = !!(r?.attempt && mine),
      active = t.active;
    const nameOf = (pid: string) => e.players.find((p) => p.id === pid)?.name;
    const label = t.tie
      ? "Tie-breaker"
      : e.size === 2
        ? "Game " + (t.game + 1) + " / 3"
        : t.field.length === 2
          ? "Grand Final"
          : e.size === 4
            ? "Qualifier"
            : t.field.length === 8
              ? "Quarterfinal"
              : "Semifinal";
    const bracket =
      e.size === 2
        ? "3 games · Combined points"
        : e.size === 4
          ? "4 Players → Top 2 → Champion"
          : "8 Players → Top 4 → Top 2 → Champion";
    const rows = t.rows;
    const liveScore = playing
      ? (r?.results[active]?.score ?? r?.live[active] ?? 0)
      : rendered.id === r?.id
        ? rendered.score
        : 0;
    const livePoints = normalizedPoints(liveScore, r?.config.scoring);
    const combined = e.size === 2 && !t.tie;
    const total = (pid: string) =>
      rows.reduce(
        (sum, row) =>
          sum +
          ((combined ? row.results[pid]?.points : row.results[pid]?.score) ??
            0),
        0,
      ) + (pid === active ? (combined ? livePoints : liveScore) : 0);
    const roster = [
      ...(t.safe ?? []),
      ...t.field.slice().sort((a, b) => total(b) - total(a)),
      ...t.eliminated,
    ];
    const status = (pid: string) =>
      pid === e.champion
        ? e.lineup
          ? "Match Results"
          : "Champion"
        : t.eliminated.includes(pid)
          ? "Eliminated"
          : pid === active
            ? e.phase === "replay"
              ? "Completed"
              : "Playing"
            : t.safe?.includes(pid)
              ? "Qualified"
              : rows.length && rows.every((x) => x.results[pid])
                ? "Completed"
                : t.level
                  ? "Qualified"
                  : "Waiting";
    const board = (
      <div className="turn-list">
        {roster.map((pid) => (
          <div key={pid + status(pid)} data-status={status(pid)}>
            <Face p={e.players.find((p) => p.id === pid)} />
            <span>{status(pid)}</span>
            <strong>
              {t.eliminated.includes(pid) || t.safe?.includes(pid)
                ? "—"
                : total(pid)}
            </strong>
          </div>
        ))}
      </div>
    );
    if (r && ["live", "replay"].includes(e.phase) && origin) {
      const rules = r.config;
      return (
        <div
          className={playing ? "turn-player" : "turn-view"}
          data-turn={t.count}
          data-phase={e.phase}
        >
          <div className="turn-stage" inert={!playing}>
            <HeatPlay
              key={r.id + connection}
              recover={recover}
              origin={origin}
              samples={r.samples}
              onSpectatorScore={(score) =>
                showScore((old) =>
                  old.id === r.id && old.score === score
                    ? old
                    : { id: r.id, score },
                )
              }
              watching={!playing || e.phase === "replay"}
              config={{
                ...rules,
                sessionId: r.id,
                attemptId: r.attempt ?? "watch-" + r.id,
                playerId: active,
              }}
              rules={rules}
              channel="cup"
              code={key}
              complete={(body) => act("finish", body)}
            />
          </div>
          {!playing && (
            <aside className="cup turn-side">
              <div className="turn-tag">● LIVE · {label}</div>
              <h2>You're watching {nameOf(active)}</h2>
              <p>
                {titles[rules.game]} · {liveScore} pts
              </p>
              {t.next && (
                <strong>
                  {t.next === id
                    ? "You're up next!"
                    : "Up next · " + nameOf(t.next)}
                </strong>
              )}
              <p>{bracket}</p>
              <div className="turn-tag">
                {combined ? "Combined points" : "Round scores"}
              </div>
              {board}
              <SoundButton />
              <a href="#competition">Home</a>
            </aside>
          )}
          <div className="arena-live">
            {e.phase === "replay" ? (
              <strong>
                {r.results[active]?.reason} · {r.results[active]?.score} pts
              </strong>
            ) : playing ? (
              <>
                {label}
                <button
                  onClick={() =>
                    handle(act("surrender", { attemptId: r.attempt }))
                  }
                >
                  Surrender
                </button>
              </>
            ) : null}
            {offline && " Reconnecting…"}
            {error}
          </div>
        </div>
      );
    }
    return (
      <div className="cup" data-phase={e.phase} data-turn={t.count}>
        <WireField />
        <div className="cup-wrap turn-wrap">
          <div className="cup-bar">
            <a href="#competition">← Home</a>
            <b>CloudRush · Championship</b>
            <SoundButton />
          </div>
          {error && <p role="alert">{error}</p>}
          {["podium", "ended"].includes(e.phase) && !e.champion ? (
            <div className="turn-results">
              <h1>No contest</h1>
              <p>{e.issue}</p>
              {playAgain}{" "}
              {!pairControls && <a href="#games">Return to Arcade</a>}
            </div>
          ) : e.champion ? (
            <div className="turn-results">
              <Trophy className="turn-crown" size={78} />
              {e.lineup && <h2>Match Results</h2>}
              <h1>{nameOf(e.champion)}</h1>
              <div className="turn-tag">
                Champion · {t.count} turns · {e.rounds.length} challenges
              </div>
              <div className="turn-table">
                <table>
                  <thead>
                    <tr>
                      <th>Standings</th>
                      {e.rounds.map((x) => (
                        <th key={x.id}>
                          {x.tie ? "Tie · " : ""}
                          {titles[x.game]}
                        </th>
                      ))}
                      {e.size === 2 && <th>Total</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {e.standing.map((x, i) => (
                      <tr key={x.id}>
                        <th>
                          {i + 1} · {nameOf(x.id)}
                          <div>{i === 1 ? "Runner-up" : status(x.id)}</div>
                        </th>
                        {e.rounds.map((row) => (
                          <td key={row.id}>
                            {row.results[x.id]
                              ? e.size === 2 && !row.tie
                                ? row.results[x.id].points
                                : row.results[x.id].score
                              : "—"}
                          </td>
                        ))}
                        {e.size === 2 && <td>{x.total}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {e.size === 2 && (
                <p>
                  Normalized points
                  {e.rounds.some((r) => r.tie)
                    ? " · Tie-break scores shown separately"
                    : ""}
                </p>
              )}
              {playAgain}{" "}
              {!pairControls && <a href="#games">Return to Arcade</a>}
            </div>
          ) : (
            r && (
              <div
                className="turn-intro"
                style={e.lineup ? { gridTemplateColumns: "1fr" } : undefined}
              >
                {!e.lineup && (
                  <Wheel key={r.id} selected={r.config.game} delay={delay} />
                )}
                <section>
                  <div className="turn-tag">
                    {label} · {titles[r.config.game]}
                  </div>
                  <h1>{playing ? "Your turn" : nameOf(active) + "’s turn"}</h1>
                  <p>{bracket}</p>
                  {e.size === 2 &&
                    Object.entries(rows[t.game]?.results ?? {}).map(
                      ([pid, result]) => (
                        <p key={pid} role="status">
                          {nameOf(pid)} scored {result.score} in Game{" "}
                          {t.game + 1}
                        </p>
                      ),
                    )}
                  {t.next === id && <strong>You're up next!</strong>}
                  {board}
                </section>
              </div>
            )
          )}
        </div>
      </div>
    );
  }
  if (
    e &&
    r &&
    origin &&
    mine &&
    r.attempt &&
    !r.results[id] &&
    e.phase === "live"
  ) {
    const rank =
      e.lineup || e.format === "flexible"
        ? liveRows(e).findIndex((row) => row.id === id) + 1
        : 0;
    const rules = r.config,
      attemptId = r.attempt,
      config = { ...rules, sessionId: r.id, attemptId, playerId: id };
    const complete = (body: object) => act("finish", body);
    return (
      <div key={attemptId}>
        {rules.game === "cloudfall" && !rules.turnBased ? (
          <Cloudfall
            back={() => {}}
            competition={{
              config,
              origin,
              submit: (inputs) =>
                handle(
                  complete({
                    attemptId,
                    config: rules,
                    inputs: Array.from(inputs),
                  }),
                ),
            }}
            onChallengeEvent={(event) => {
              publish(
                event,
                e.demo
                  ? "exhibition"
                  : e.format === "rival"
                    ? "rival-arena"
                    : "championship",
              );
              if (
                event.type === "progress" &&
                performance.now() - progress.current > 500
              ) {
                progress.current = performance.now();
                request("cup/" + key + "/progress", {
                  attemptId,
                  score: event.snapshot.score,
                }).catch(() => {});
              }
            }}
          />
        ) : (
          <HeatPlay
            key={connection}
            recover={rules.turnBased ? recover : undefined}
            samples={rules.turnBased ? r.samples : undefined}
            origin={origin}
            config={config}
            rules={rules}
            channel="cup"
            exhibition={e.demo}
            rival={e.format === "rival"}
            code={key}
            complete={complete}
          />
        )}
        <div className="arena-live">
          {e.admin && (
            <ConfirmButton
              question="Reason for voiding this round for everyone"
              action="Void round"
              askReason
              onConfirm={(reason) => {
                if (reason.trim()) handle(act("void", { rev: e.rev, reason }));
              }}
            >
              Void
            </ConfirmButton>
          )}
          {e.lineup || e.format === "flexible"
            ? "R" + (n + 1) + " · #" + rank
            : e.format === "fixed"
              ? ["Final", "Semifinals", "Quarterfinals"][
                  Math.log2(r.ids.length) - 1
                ]
              : e.size === 2
                ? "Grand final"
                : stages[n]}{" "}
          · Provisional {r.live[id] ?? 0} · {Object.keys(r.results).length}/
          {r.ids.length} finished {offline && " · Reconnecting"} {error}
        </div>
      </div>
    );
  }
  const winner = e?.players.find((p) => p.id === e.champion);
  const ready =
    e &&
    r &&
    r.ids.every(
      (x) => r.ready.includes(x) && e.players.find((p) => p.id === x)?.online,
    );
  const game = r?.config.game;
  const missing = e
    ? Math.max(0, (e.format === "flexible" ? 2 : e.size) - e.players.length)
    : 0;
  const steps =
    e?.lineup || e?.format === "flexible"
      ? ["Round 1", "Round 2", "Round 3"]
      : e?.format === "fixed"
        ? ["Quarterfinals", "Semifinals", "Final"].slice(-Math.log2(e.size))
        : e?.format === "rival"
          ? ["Match " + (n + Number(!winner))]
          : e?.size === 2
            ? ["Final"]
            : ["01", "02", "03", "Semis", "Final"];
  const stageName =
    e?.lineup || e?.format
      ? steps[e.format === "rival" && !e.lineup ? 0 : n]
      : e?.size === 2
        ? "Grand final"
        : stages[n];

  const unready = e ? e.players.length - e.readyCount : 0;
  const spinning = (e?.spinUntil ?? 0) > (e?.now ?? 0);
  const canSpin = e?.phase === "wheel" || e?.phase === "break";
  const code = spectator ? e?.display : e?.code;

  return (
    <div
      ref={screen}
      className="cup"
      data-view={mode}
      data-phase={e?.phase}
      data-round={n}
    >
      <WireField />
      <div className="cup-wrap">
        <div className="cup-bar">
          {mode === "#championship" ? (
            <a href="#competition">← Home</a>
          ) : (
            <a href="#games">← Arcade</a>
          )}
          <b>CLOUDRUSH · ONLINE</b>
          <SoundButton unlock={sound.unlock} />
        </div>
        {error && (
          <p role="alert">
            {error} <a href={mode}>Return</a>
          </p>
        )}
        {offline && <b role="status">Connection interrupted · Reconnecting</b>}
        {!key && (org || spectator) && (
          <div className="links9 tabs9">
            <a href="#championship/online">Play</a>
            <a aria-current={org} href="#organizer">
              Organize
            </a>
            <a aria-current={spectator} href="#spectator">
              Watch
            </a>
          </div>
        )}
        {!e && key && person && !secret ? (
          !error && <p>Opening event…</p>
        ) : !e ? (
          <div className="intro9">
            <div>
              <small>
                {spectator
                  ? "Spectator"
                  : org
                    ? "Organizer"
                    : "Cloud9 Championship"}
              </small>
              <div className="headline" role="heading" aria-level={1}>
                {org ? "CREATE AN" : spectator ? "WATCH AN" : "JOIN AN"}
                <br />
                <em>EVENT</em>
              </div>
              <p>
                {org
                  ? "3 games. 4 semifinalists. 1 champion."
                  : spectator
                    ? "Follow a championship live."
                    : "Choose a player name to open your invitation."}
              </p>
              {!person && !spectator ? (
                <form
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    const d = new FormData(ev.currentTarget);
                    handle(
                      request<{ player: Guest; recovery: string }>("profile", {
                        name: d.get("name"),
                        avatar: Number(d.get("avatar")),
                        color: Number(d.get("color")),
                      }).then((data) => {
                        switchProfile(data.player);
                        identify(data.player);
                        reveal(data.recovery);
                      }),
                    );
                  }}
                >
                  <PlayerFields />
                  <button>Create player</button>{" "}
                  <a href="#arena/profile">Resume player</a>
                </form>
              ) : secret ? (
                <>
                  <p>Private player recovery code · Keep this secret.</p>
                  <code>{secret}</code>
                  <button onClick={() => reveal("")}>Continue</button>
                </>
              ) : key ? (
                "Opening event…"
              ) : (
                <>
                  {person && !spectator && (
                    <>
                      <Face p={person as Player} />
                      <a href="#arena/profile">Edit or switch player</a>
                      <MyEvents />
                    </>
                  )}
                  {org ? (
                    <form
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        const field = ev.currentTarget.elements.namedItem(
                          "password",
                        ) as HTMLInputElement;
                        handle(create(false, field.value));
                        field.value = "";
                      }}
                    >
                      <label>
                        Event name
                        <input
                          placeholder="Cloud9 Championship"
                          maxLength={50}
                          value={name}
                          onChange={(ev) => rename(ev.target.value)}
                        />
                      </label>
                      <label>
                        Players
                        <select
                          value={size}
                          onChange={(ev) => setSize(+ev.target.value)}
                        >
                          <option>8</option>
                          <option>4</option>
                        </select>
                      </label>
                      <div className="links9 games9">
                        <small>Choose 3 or more</small>
                        {games.map((g) => (
                          <label key={g}>
                            <input
                              type="checkbox"
                              checked={pool.includes(g)}
                              onChange={() =>
                                choose(
                                  pool.includes(g)
                                    ? pool.filter((x) => x !== g)
                                    : [...pool, g],
                                )
                              }
                            />
                            {titles[g]}
                          </label>
                        ))}
                      </div>
                      <label>
                        Organizer key
                        <input required type="password" name="password" />
                      </label>
                      <button
                        type="button"
                        className="secondary9"
                        onClick={() => handle(create(true))}
                      >
                        Judge demo • Play with 7 bots
                      </button>
                      <button disabled={pool.length < 3 || !!pending}>
                        Create championship
                      </button>
                    </form>
                  ) : (
                    <>
                      <form
                        onSubmit={(ev) => {
                          ev.preventDefault();
                          location.hash =
                            mode +
                            "/" +
                            String(new FormData(ev.currentTarget).get("code"))
                              .trim()
                              .toUpperCase();
                        }}
                      >
                        <label>
                          {spectator ? "Event or display code" : "Event code"}
                          <input
                            name="code"
                            autoComplete="off"
                            autoCapitalize="characters"
                            spellCheck={false}
                            onChange={(ev) => {
                              ev.currentTarget.value = ev.currentTarget.value
                                .replace(/\s/g, "")
                                .toUpperCase();
                            }}
                            pattern="[A-Fa-f0-9]{10}"
                            required
                          />
                        </label>
                        <button>
                          {spectator ? "Watch event" : "Open event"}
                        </button>
                      </form>
                    </>
                  )}
                </>
              )}
            </div>
            {spectator ? <Wheel /> : <Preview />}
          </div>
        ) : e.private && e.phase === "lobby" ? (
          <div className="private-room">
            <small>CloudRush · {spectator ? "Watch Live" : "Online"}</small>
            <div className="headline" role="heading" aria-level={1}>
              {e.name}
            </div>
            {e.format === "fixed" && (
              <p>
                {e.size === 2
                  ? "Three games each · Combined points"
                  : "Top half advances each round"}{" "}
                · Take turns and watch live
              </p>
            )}
            {!e.rematchLobby && !spectator && mine && (
              <LinkActions code={e.code} />
            )}
            {e.format === "fixed" && e.admin && (
              <a
                className="watch-room"
                href={"#spectator/" + e.display}
                target="_blank"
                rel="noreferrer"
              >
                Watch Live ↗
              </a>
            )}
            <div className="caption">
              {e.players.length}
              {e.format === "flexible"
                ? e.players.length === 1
                  ? " player"
                  : " players"
                : " / " + e.size + " joined"}{" "}
              · {e.readyCount} ready
            </div>
            <div className="roster">
              {e.players.map((p) => (
                <div key={p.id}>
                  <Face p={p} />
                  {p.id === e.hostId && <small>Host</small>}
                  <span>
                    {!p.online ? "Offline" : p.ready ? "✓ Ready" : "Waiting"}
                  </span>
                  {e.admin && !e.rounds.length && p.id !== id && !p.online && (
                    <button
                      className="remove9"
                      aria-label={"Remove " + p.name}
                      onClick={() =>
                        handle(act("remove", { player: p.id, rev: e.rev }))
                      }
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
            {e.rematchLobby && e.opponent === "missing" ? (
              missingPlayer
            ) : (
              <>
                {e.rematchLobby && (
                  <p role="status">
                    {mine && !mine.ready
                      ? "Your opponent wants to play again! Press Ready to join."
                      : "New match in this room. Waiting for both players to be ready, then the host spins for three new games."}
                  </p>
                )}
                {mine &&
                  button(
                    "checkin",
                    mine.ready ? "Ready ✓" : "Ready",
                    !!mine.ready,
                  )}
                {e.lineup ? (
                  <div className="match-picker">
                    <div>
                      <Wheel picks={e.lineup} />
                    </div>
                    <div>
                      <h2>Choose Your Games</h2>
                      <p>
                        {e.players.length > 2
                          ? "Spin 3 times to pick the games everyone will play."
                          : "Spin 3 times to pick the games you'll both play."}
                      </p>
                      {e.admin ? (
                        button(
                          "spin",
                          "Spin Wheel",
                          spinning || e.lineup.length === 3,
                        )
                      ) : (
                        <p>Host selects the games</p>
                      )}
                      <p role="status">{e.lineup.length}/3 Games Selected</p>
                      <h3>Match Lineup</h3>
                      <ol>
                        {[0, 1, 2].map((i) => (
                          <li key={i} data-game={e.lineup?.[i]}>
                            {e.lineup?.[i] ? titles[e.lineup[i]] : "—"}
                          </li>
                        ))}
                      </ol>
                      {e.admin &&
                        button(
                          "start",
                          "Start Match",
                          spinning ||
                            e.lineup.length !== 3 ||
                            !!missing ||
                            !!unready,
                        )}
                    </div>
                  </div>
                ) : (
                  e.admin &&
                  button("start", "Start Championship", !!missing || !!unready)
                )}
                {mine && button("leave", "Leave Room")}
              </>
            )}
            {!mine && !spectator && <a href={"#join/" + key}>Join Room</a>}
          </div>
        ) : (
          <>
            {e.phase !== "lobby" && (
              <div className="track9">
                {steps.map((step, i) => (
                  <div
                    key={step}
                    className={
                      e.format === "rival" && !e.lineup
                        ? winner
                          ? "passed"
                          : "current"
                        : i < n
                          ? "passed"
                          : i === n
                            ? "current"
                            : ""
                    }
                  >
                    {step}
                  </div>
                ))}
              </div>
            )}
            <div className="event-title">
              <div>
                <small>
                  {e.demo ? "EXHIBITION • SIMULATED OPPONENTS" : e.name}
                  　/　{spectator ? "Audience" : e.admin ? "Host" : "Player"}
                </small>
                <div
                  className="headline"
                  role="heading"
                  aria-level={1}
                  aria-live="polite"
                >
                  {e.phase === "lobby"
                    ? "Ready room"
                    : winner
                      ? e.lineup
                        ? "Match Results"
                        : "Champion"
                      : e.phase === "ended"
                        ? "Closed"
                        : stageName}
                </div>
              </div>
              {e.private ? (
                !spectator && (
                  <a
                    href={"#spectator/" + e.display}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Watch Live · {e.display}
                  </a>
                )
              ) : (
                <div>
                  <small>{spectator ? "Display" : "Event"} code</small>
                  <strong>{code}</strong>
                  <CopyCode code={code!} />
                  {!spectator && !e.demo && <Share code={code!} />}
                  {!spectator && (
                    <Regenerate
                      event={e}
                      onChange={(data) => update(data, performance.now())}
                    />
                  )}
                  {updated && <small role="status">New code ready</small>}
                </div>
              )}
            </div>
            {e.host && !e.admin && !spectator && (
              <form
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const field = ev.currentTarget.elements.namedItem(
                    "host",
                  ) as HTMLInputElement;
                  handle(act("authorize", { rev: e.rev, key: field.value }));
                  field.value = "";
                }}
              >
                <label>
                  Organizer key
                  <input type="password" name="host" required />
                </label>
                <button>Restore host controls</button>
              </form>
            )}
            {e.phase === "lobby" && (
              <div className="feature9">
                <div>
                  <small>{e.size}-player championship</small>
                  <div className="caption">
                    {e.players.length} / {e.size} joined · {e.readyCount} ready
                  </div>
                  <div className="pool9">
                    {e.games.map((g) => (
                      <span key={g}>{titles[g]}</span>
                    ))}
                  </div>
                  {!mine &&
                    !spectator &&
                    !e.demo &&
                    e.players.length < e.size &&
                    button("join", "Join event")}
                  {mine &&
                    button(
                      "checkin",
                      mine.ready ? "Ready ✓" : "Confirm ready",
                      !!mine.ready,
                    )}
                  {e.admin &&
                    button(
                      "start",
                      "Start Championship",
                      !!missing || !!unready,
                    )}
                  <p role="status">
                    {missing
                      ? "Waiting for " +
                        missing +
                        " more player" +
                        (missing === 1 ? "" : "s") +
                        ". "
                      : unready
                        ? "Waiting for " +
                          unready +
                          " player" +
                          (unready === 1 ? "" : "s") +
                          " to confirm readiness. "
                        : "Everyone’s ready. "}
                    {e.admin
                      ? "Start to unlock the wheel."
                      : "Only the host can start and unlock the wheel."}
                  </p>
                </div>
                {!spectator && !e.demo && <QR code={e.code} />}
              </div>
            )}
            {e.phase === "break" && !e.format && !e.lineup && (
              <div className="feature9">
                <div>
                  <small>
                    {titles[e.rounds[n - 1].game]} • Results confirmed
                  </small>
                  <div className="caption">
                    {n === 3
                      ? "Top four locked"
                      : n === 4
                        ? "Meet the finalists"
                        : "Next challenge prepared"}
                  </div>
                  {n === 4 && (
                    <div className="versus">
                      <Face
                        p={e.players.find(
                          (p) => p.id === e.rounds[3].winners![0],
                        )}
                      />{" "}
                      VS{" "}
                      <Face
                        p={e.players.find(
                          (p) => p.id === e.rounds[3].winners![1],
                        )}
                      />
                    </div>
                  )}
                  <p>
                    {e.admin
                      ? "Paused between rounds"
                      : "Waiting for the next round"}
                  </p>
                </div>
              </div>
            )}
            {canSpin &&
              e.lineup &&
              (e.admin ? (
                button("reveal", "Next Game")
              ) : (
                <p>Waiting for the host to continue</p>
              ))}
            {canSpin && !e.lineup && (
              <div className="feature9">
                <div className="spin9">
                  <Wheel />
                  {e.admin ? (
                    button("reveal", "Spin the Wheel")
                  ) : (
                    <p>Waiting for the host to spin the wheel.</p>
                  )}
                </div>
              </div>
            )}
            {winner && (
              <div className={e.format ? "podium9 room-podium" : "podium9"}>
                <div className="sparks" aria-hidden>
                  {Array.from({ length: 30 }, (_, i) => (
                    <i
                      key={i}
                      style={{
                        left: ((i * 37) % 100) + "%",
                        animationDelay: (i % 9) * 0.12 + "s",
                      }}
                    />
                  ))}
                </div>
                <Trophy size={78} />
                <Face p={winner} />
                {e.lineup || e.format ? (
                  <>
                    <small>
                      {e.name} · Winner
                      {(e.lineup || e.format === "flexible") &&
                        " · " + e.standing[0].total + " pts"}
                    </small>
                    {e.lineup || e.format === "flexible" ? (
                      e.standing.slice(1, 3).map((row, i) => (
                        <p key={row.id}>
                          {i + 2}.{" "}
                          {e.players.find((p) => p.id === row.id)?.name} ·{" "}
                          {row.total} pts
                        </p>
                      ))
                    ) : (
                      <p>
                        Runner-up ·{" "}
                        {
                          e.players.find(
                            (p) =>
                              e.rounds.at(-1)!.ids.includes(p.id) &&
                              p.id !== winner.id,
                          )?.name
                        }
                      </p>
                    )}
                    {e.format === "rival" && (
                      <>
                        <p>
                          Best of three ·{" "}
                          {e.players
                            .map(
                              (p) =>
                                p.name +
                                " " +
                                e.series?.winners.filter((w) => w === p.id)
                                  .length,
                            )
                            .join(" – ")}
                        </p>
                        {e.seriesChampion && (
                          <p>
                            Series winner ·{" "}
                            {
                              e.players.find((p) => p.id === e.seriesChampion)
                                ?.name
                            }
                          </p>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    {" "}
                    <small>
                      {e.demo
                        ? "Exhibition winner"
                        : "Cloud9 • Fan Gauntlet champion"}
                    </small>
                    <p>
                      Runner-up　
                      {
                        e.players.find(
                          (p) =>
                            p.id ===
                            e.rounds.at(-1)!.ids.find((x) => x !== winner.id),
                        )?.name
                      }
                    </p>
                  </>
                )}
                {playAgain}
              </div>
            )}
            {r && game && e.phase !== "ended" && (
              <div className="feature9">
                {!e.lineup && ["reveal", "ready"].includes(e.phase) && (
                  <div className="spin9">
                    <Wheel selected={game} delay={delay} />
                    {e.admin && e.phase === "reveal" && (
                      <button disabled>Spinning…</button>
                    )}
                  </div>
                )}
                <div>
                  <small>
                    {e.phase === "reveal"
                      ? "Mystery challenge"
                      : e.phase === "live"
                        ? r.start > e.now
                          ? "Countdown " + Math.ceil((r.start - e.now) / 1000)
                          : "Live • provisional"
                        : e.phase}
                  </small>
                  {e.phase !== "reveal" && (
                    <>
                      <div className="caption">
                        {titles[game]}{" "}
                        <small>
                          {r.config.durationTicks / r.config.tickRate}s
                        </small>
                      </div>
                      <p>{controls[game]}</p>
                      <details>
                        <summary>Scoring</summary>
                        <p>
                          {scoring[game]} {officialRules[game]}
                        </p>
                      </details>
                      {e.phase === "ready" && (
                        <>
                          {mine &&
                            r.ids.includes(id) &&
                            button(
                              "ready",
                              r.ready.includes(id) ? "Ready" : "Confirm ready",
                              r.ready.includes(id),
                            )}
                          {e.admin && button("launch", "Start Round", !ready)}
                          {ready && !e.admin && (
                            <p>Waiting for the host to start the round.</p>
                          )}
                          {!ready && (
                            <p>
                              {r.ready.length} / {r.ids.length} ready
                            </p>
                          )}
                        </>
                      )}
                    </>
                  )}
                  {mine && !r.ids.includes(id) && (
                    <p>You’re out • Now watching</p>
                  )}
                  {mine &&
                    r.attempt &&
                    !r.results[id] &&
                    !origin &&
                    e.phase === "live" && (
                      <p>Run interrupted. Ask the host for a replay.</p>
                    )}
                  {mine && r.results[id] && (
                    <b>
                      ✓ Verified {r.results[id].score} · {r.results[id].points}{" "}
                      points
                    </b>
                  )}
                </div>
              </div>
            )}
            {e.phase !== "ended" && e.issue && (
              <p role="alert">
                Round held • {e.issue}　
                {e.admin &&
                  e.phase === "void" &&
                  button("restart", "Restart same challenge")}
              </p>
            )}
            {e.phase === "lobby" ? (
              <div className="seats9">
                {Array.from({ length: e.size }, (_, i) => (
                  <div key={i}>
                    <small>{String(i + 1).padStart(2, "0")}</small>
                    {e.players[i] ? (
                      <>
                        <Face p={e.players[i]} />
                        <span className={e.players[i].online ? "online" : ""}>
                          {e.players[i].online
                            ? e.players[i].ready
                              ? "✓ Ready"
                              : "● Online"
                            : "○ Offline"}
                        </span>
                        {e.admin &&
                          !e.demo &&
                          (!e.private || e.players[i].id !== id) && (
                            <ConfirmButton
                              key={e.players[i].id}
                              className="remove9"
                              aria-label={"Remove " + e.players[i].name}
                              question={
                                "Remove " +
                                e.players[i].name +
                                " from the lobby?"
                              }
                              action="Remove player"
                              onConfirm={() =>
                                handle(
                                  act("remove", {
                                    player: e.players[i].id,
                                    rev: e.rev,
                                  }),
                                )
                              }
                            >
                              ×
                            </ConfirmButton>
                          )}
                      </>
                    ) : (
                      "Open seat"
                    )}
                  </div>
                ))}
              </div>
            ) : e.lineup || e.format ? (
              <Standings e={e} />
            ) : (
              <div className="panels9">
                <Board e={e} />
              </div>
            )}
            <details>
              <summary>How to play</summary>
              {e.lineup || e.format ? (
                <p>
                  {e.lineup || e.format === "flexible"
                    ? "Three rounds worth up to 1,000 points each. Highest total wins. Ties compare round performances in order, then the initial draw."
                    : "Highest score in each pair advances. Ties use the game tiebreak, then the initial draw."}
                </p>
              ) : e.size === 2 ? (
                <p>
                  One wheel draw. Highest score wins, then the game tiebreak,
                  then the randomly drawn seed.
                </p>
              ) : (
                <p>
                  Three different games. Each verified score earns up to 1,000
                  points. Ties compare game scores and game tiebreaks from Q1
                  through Q3, then the seed drawn at registration close. Rank 1
                  plays 4 and 2 plays 3. In knockout games the higher game score
                  wins, then the game tiebreak, then the better qualifying rank.
                  An interrupted round requires review and a full replay or
                  event cancellation.
                </p>
              )}
            </details>
            {e.admin && (
              <div className="control9">
                {!e.format && (
                  <a
                    href={"#spectator/" + e.display}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Spectator display • {e.display}
                  </a>
                )}
                {e.phase === "podium"
                  ? button("end", "End tournament")
                  : e.phase !== "ended" && (
                      <details>
                        <summary>Incident controls</summary>
                        <label>
                          Recorded reason
                          <input
                            value={reason}
                            maxLength={180}
                            onChange={(ev) => record(ev.target.value)}
                          />
                        </label>
                        {r && button("void", "Void this round", !reason.trim())}
                        {button("end", "Cancel tournament", !reason.trim())}
                      </details>
                    )}
                <details>
                  <summary>Event log</summary>
                  {e.log?.map((l, i) => (
                    <small key={i}>
                      {l.action} {l.reason}　
                    </small>
                  ))}
                </details>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function liveRows(e: EventState) {
  const current = e.current;
  const rows = e.standing.map((row) => {
    const result = current?.results[row.id];
    const score = result?.score ?? current?.live[row.id];
    const total = row.total + (e.livePoints?.[row.id] ?? 0);
    return { ...row, score, total };
  });
  return rows.sort((a, b) => b.total - a.total);
}
function Standings({ e }: { e: EventState }) {
  const last = e.rounds.at(-1),
    current = e.current;
  const name = (id: string) => e.players.find((p) => p.id === id)?.name;
  const cumulative = !!e.lineup || e.format === "flexible";
  const rows = liveRows(e);
  return (
    <div className="board">
      {last && (
        <div className="caption">
          {titles[last.game]} · Round {e.rounds.length}{" "}
          {last.winners?.length === 1 ? "winner" : "winners"} ·{" "}
          {last.winners?.map(name).join(", ")}
        </div>
      )}
      {cumulative && current && <small>Provisional standings</small>}
      {cumulative
        ? rows.map(({ id, total, score }, i) => (
            <div className="rank-line" key={id}>
              {i + 1}
              <Face p={e.players.find((p) => p.id === id)} />
              <span>
                {score != null
                  ? "Live " + score + " · "
                  : last
                    ? "Score " + last.results[id].score + " · "
                    : ""}
                {total} pts
              </span>
            </div>
          ))
        : (current ? [current] : [])
            .concat([...e.rounds].reverse())
            .map((round) => (
              <div key={round.id}>
                <small>{titles[round.game ?? round.config.game]}</small>
                {round.ids.map((id, i) =>
                  i % 2 ? null : (
                    <div key={id} className="rank-line">
                      {round.ids.slice(i, i + 2).map((pid) => (
                        <span key={pid}>
                          {round.winners?.includes(pid) ? "★ " : ""}
                          {name(pid)} ·{" "}
                          {round.results[pid]?.score ?? round.live[pid] ?? "—"}
                        </span>
                      ))}
                    </div>
                  ),
                )}
              </div>
            ))}
    </div>
  );
}
