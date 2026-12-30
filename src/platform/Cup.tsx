import { Booth, Formats } from "./Booth";
import { publish } from "./gameEvents";
import { WireField } from "../WireField";
import { useState, useRef, useEffect } from "react";
import { io } from "socket.io-client";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Trophy, Volume2, VolumeX } from "lucide-react";
import { Avatar, names, colors } from "./Avatar";
import { switchProfile } from "../client";
import { guest, request, type Guest } from "./guest";
import { titles } from "./arcadeRules";
import type { Config, GameId } from "./lifecycle";
import { officialRules, type OfficialConfig } from "./competition";
import Cloudfall from "../cloudfall/Cloudfall";
import { HeatPlay } from "./HeatPlay";
import { effects } from "../cloudfall/audio";
import "./cup.css";

type Player = Guest & {
  ready?: boolean;
  online: boolean;
  bot?: boolean;
  lot?: number;
};
type Result = {
  score: number;
  points: number;
  simulated?: boolean;
  tick: number;
};
type Round = {
  id: string;
  ids: string[];
  ready: string[];
  attempt?: string;
  config: OfficialConfig & Config;
  start: number;
  reveal: number;
  game: GameId;
  results: Record<string, Result>;
  live: Record<string, number>;
  winners?: string[];
};
type EventState = {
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
  games: GameId[];
  players: Player[];
  current: Round | null;
  rounds: Round[];
  standing: { id: string; points: number[]; total: number }[];
  champion?: string;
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
function Wheel({ selected, delay = 0 }: { selected?: GameId; delay?: number }) {
  return (
    <div className="wheel" aria-label="Mystery Challenge Wheel">
      <svg
        viewBox="0 0 400 400"
        style={{
          transform:
            "rotate(" +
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
              ? "Champion"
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
  const href = "#championship/" + code;
  return (
    <div className="invite9">
      <QRCodeSVG
        marginSize={4}
        size={142}
        value={location.origin + location.pathname + href}
      />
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
  event: Pick<SavedEvent, "rev" | "code" | "phase" | "demo" | "admin">;
  onChange: (data: EventState) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, warn] = useState("");
  if (!event.admin || event.demo || !["lobby", "break"].includes(event.phase))
    return null;
  return (
    <>
      <button
        className="copy9"
        disabled={busy}
        onClick={async () => {
          if (
            !window.confirm(
              "Replace this event code? Old invitations will stop working. Joined players and scores stay in place.",
            )
          )
            return;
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
      </button>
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
        <p>
          No events yet. <a href="#organizer">Create an event</a> or join with a
          host’s code.
        </p>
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
              {phases[item.phase]} · {item.joined}/{item.size} joined ·{" "}
              {item.readyCount} ready
            </small>
            <div>
              <strong>{item.code}</strong>
              <CopyCode key={item.code} code={item.code} />
              <a
                href={
                  (item.host && !item.demo ? "#organizer/" : "#championship/") +
                  item.code
                }
              >
                Resume event →
              </a>
            </div>
            <button
              className="copy9"
              aria-expanded={qr === item.id}
              onClick={() => show(qr === item.id ? "" : item.id)}
            >
              {qr === item.id ? "Hide QR code" : "Show QR code"}
            </button>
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
  return (
    <OnlineCup
      route={route === "#championship/online" ? "#championship" : route}
    />
  );
}
function OnlineCup({ route }: { route: string }) {
  const [mode, key] = route.split("/"),
    spectator = mode === "#spectator",
    org = mode === "#organizer";
  const [person, identify] = useState(guest),
    [secret, reveal] = useState(""),
    [error, warn] = useState(""),
    [offline, disconnect] = useState(false);
  const [e, setEvent] = useState<EventState>(),
    [size, setSize] = useState(8),
    [pool, choose] = useState(games);
  const [pending, wait] = useState(""),
    [name, rename] = useState("");
  const [sound] = useState(effects),
    [mute, toggle] = useState(true);
  const [reason, record] = useState(""),
    [origin, start] = useState(0),
    [delay, lag] = useState(0);
  const latest = useRef(0),
    progress = useRef(0),
    activeWheel = useRef("");
  const id = person?.id ?? "",
    r = e?.current,
    n = e?.rounds.length ?? 0;
  const mine = !spectator && e?.players.find((p) => p.id === id);
  function update(data: EventState, before: number) {
    if (data.now < latest.current) return;
    if (!spectator && data.code !== key) {
      sessionStorage.setItem("cup:newCode", data.code);
      location.replace(mode + "/" + data.code);
      return;
    }
    if (spectator && data.display !== key) {
      location.replace("#spectator/" + data.display);
      return;
    }
    latest.current = data.now;
    setEvent(data);
    disconnect(false);
    if (data.current) {
      const offset = (before + performance.now()) / 2 - data.now;
      if (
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
    if (data.phase !== "live") start(0);
  }
  async function act(
    action: string,
    body: object = { rev: e?.rev, round: r?.id, reason },
  ) {
    const before = performance.now();
    const data = await request<EventState>("cup/" + key + "/" + action, body);
    update(data, before);
    warn("");
    record("");
  }
  function handle(task: Promise<unknown>) {
    task.catch((err) => warn(err.message));
  }
  useEffect(() => {
    if (!key || (!person && !spectator) || secret) return;
    if (!/^[A-F0-9]{10}$/.test(key)) {
      warn("Check the code");
      return;
    }
    const socket = io("/arena");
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
          spectator ? undefined : {},
        );
        if (!disposed) update(data, before);
      } catch (err) {
        disconnect(true);
        if (!latest.current) warn((err as Error).message);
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
  const [updated, changed] = useState(false);
  useEffect(() => {
    if (key && sessionStorage.getItem("cup:newCode") === key) {
      sessionStorage.removeItem("cup:newCode");
      changed(true);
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
    if (e?.phase === "reveal") {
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
  if (
    e &&
    r &&
    origin &&
    mine &&
    r.attempt &&
    !r.results[id] &&
    e.phase === "live"
  ) {
    const rules = r.config,
      attemptId = r.attempt,
      config = { ...rules, sessionId: r.id, attemptId, playerId: id };
    const complete = (body: object) => act("finish", body);
    return (
      <div key={attemptId}>
        {rules.game === "cloudfall" ? (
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
              publish(event, e.demo ? "exhibition" : "championship");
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
            origin={origin}
            config={config}
            rules={rules}
            channel="cup"
            exhibition={e.demo}
            code={key}
            complete={complete}
          />
        )}
        <div className="arena-live">
          {e.admin && (
            <button
              onClick={() => {
                const reason = window.prompt(
                  "Reason for voiding this round for everyone",
                );
                if (reason?.trim()) handle(act("void", { rev: e.rev, reason }));
              }}
            >
              Void
            </button>
          )}
          {stages[n]} · Provisional {r.live[id] ?? 0} ·{" "}
          {Object.keys(r.results).length}/{r.ids.length} finished{" "}
          {offline && " · Reconnecting"} {error}
        </div>
      </div>
    );
  }
  const button = (action: string, label: string, disabled = false) => (
    <button
      className={
        ["start", "reveal", "launch"].includes(action) ? "primary9" : undefined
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
  const winner = e?.players.find((p) => p.id === e.champion);
  const ready =
    e &&
    r &&
    r.ids.every(
      (x) => r.ready.includes(x) && e.players.find((p) => p.id === x)?.online,
    );
  const game = r?.config.game;
  const missing = e ? e.size - e.players.length : 0;
  const unready = e ? e.players.length - e.readyCount : 0;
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
          <button
            aria-label={mute ? "Enable sound" : "Mute"}
            onClick={() => {
              sound.unlock();
              toggle(!mute);
            }}
          >
            {mute ? <VolumeX /> : <Volume2 />}
          </button>
        </div>
        {error && (
          <p role="alert">
            {error} <a href={mode}>Return</a>
          </p>
        )}
        {offline && <b role="status">Connection interrupted · Reconnecting</b>}
        {!key && (
          <div className="links9 tabs9">
            <a
              aria-current={mode === "#championship"}
              href="#championship/online"
            >
              Play
            </a>
            <a aria-current={org} href="#organizer">
              Organize
            </a>
            <a aria-current={spectator} href="#spectator">
              Watch
            </a>
          </div>
        )}
        {!e ? (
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
                {org ? "CREATE AN" : spectator ? "WATCH AN" : "THE ULTIMATE"}
                <br />
                <em>{org || spectator ? "EVENT" : "FAN GAUNTLET"}</em>
              </div>
              <p>3 games. 4 semifinalists. 1 champion.</p>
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
                  <label>
                    Nickname
                    <input name="name" required maxLength={14} />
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
                            {
                              ["Sky", "Mint", "Gold", "Rose", "Violet", "Snow"][
                                i
                              ]
                            }
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <button>Create player</button>{" "}
                  <a href="#arena">Resume player</a>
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
                      <a href="#arena">Edit or switch player</a>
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
                      {!spectator && (
                        <>
                          <button
                            className="secondary9"
                            disabled={!!pending}
                            onClick={() => handle(create(true))}
                          >
                            Judge demo • Play with 7 bots
                          </button>
                          <p>Exhibition only • You host and play.</p>
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
            {spectator ? <Wheel /> : <Preview />}
          </div>
        ) : (
          <>
            {e.phase !== "lobby" && (
              <div className="track9">
                {["01", "02", "03", "Semis", "Final"].map((step, i) => (
                  <div
                    key={step}
                    className={i < n ? "passed" : i === n ? "current" : ""}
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
                      ? "Champion"
                      : e.phase === "ended"
                        ? "Cancelled"
                        : stages[n]}
                </div>
              </div>
              <div>
                <small>{spectator ? "Display" : "Event"} code</small>
                <strong>{code}</strong>
                <CopyCode code={code!} />
                {!spectator && (
                  <Regenerate
                    event={e}
                    onChange={(data) => update(data, performance.now())}
                  />
                )}
                {updated && <small role="status">New code ready</small>}
              </div>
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
            {e.phase === "break" && (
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
            {canSpin && (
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
              <div className="podium9">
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
                        p.id === e.rounds[4].ids.find((x) => x !== winner.id),
                    )?.name
                  }
                </p>
              </div>
            )}
            {r && game && e.phase !== "ended" && (
              <div className="feature9">
                {["reveal", "ready"].includes(e.phase) && (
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
                        {e.admin && !e.demo && (
                          <button
                            className="remove9"
                            aria-label={"Remove " + e.players[i].name}
                            onClick={() => {
                              if (
                                confirm(
                                  "Remove " +
                                    e.players[i].name +
                                    " from the lobby?",
                                )
                              )
                                handle(
                                  act("remove", {
                                    player: e.players[i].id,
                                    rev: e.rev,
                                  }),
                                );
                            }}
                          >
                            ×
                          </button>
                        )}
                      </>
                    ) : (
                      "Open seat"
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="panels9">
                <Board e={e} />
              </div>
            )}
            <details>
              <summary>How to play</summary>
              <p>
                Three different games. Each verified score earns up to 1,000
                points. Ties compare game scores and game tiebreaks from Q1
                through Q3, then the seed drawn at registration close. Rank 1
                plays 4 and 2 plays 3. In knockout games the higher game score
                wins, then the game tiebreak, then the better qualifying rank.
                An interrupted round requires review and a full replay or event
                cancellation.
              </p>
            </details>
            {e.admin && (
              <div className="control9">
                <a
                  href={"#spectator/" + e.display}
                  target="_blank"
                  rel="noreferrer"
                >
                  Spectator display • {e.display}
                </a>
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
