import { useState, useEffect, useRef } from "react";
import { set } from "../client";
import { io } from "socket.io-client";
import { ArrowLeft, Check, ChevronRight, ShieldCheck } from "lucide-react";
import { changes, activate, guest, request, type Guest } from "./guest";
import type { Config } from "./lifecycle";
import Cloudfall from "../cloudfall/Cloudfall";
import "./arena.css";

const colors = [
  "#48caff",
  "#77f6ca",
  "#f9ca58",
  "#ff7995",
  "#b397ff",
  "#f4faff",
];
const names = ["Lynx", "Comet", "Manta", "Rook"];
const masks = [
  "M8 7L23 16H41L56 7L52 43L32 57L12 43Z",
  "M3 28L18 26L7 12L34 18L26 4Q60 16 57 37Q52 60 25 54Z",
  "M2 10L32 23L62 10L52 37L39 43L32 59L25 43L12 37Z",
  "M9 10H19V19H27V10H37V19H45V10H55L51 46L32 56L13 46Z",
];
function Avatar({ avatar, color }: Pick<Guest, "avatar" | "color">) {
  return (
    <svg width="54" height="54" viewBox="0 0 64 64" aria-hidden>
      <path fill={colors[color]} d={masks[avatar]} />
      <path fill="#061630" d="M14 27L32 32L50 27L45 40L32 44L19 40Z" />
      <path fill="white" d="M20 32L29 35V38H23ZM44 32L35 35V38H41Z" />
    </svg>
  );
}
type Entry = Omit<Guest, "id"> & {
  player: string;
  attemptId?: string;
  status: string;
  online: boolean;
  ready: boolean;
  score: number | null;
  ticks: number;
  provisional: number;
};
type Heat = {
  id: string;
  code: string;
  now: number;
  start: number | null;
  expires: number;
  done: boolean;
  winner: string | null;
  config: Omit<Config, "sessionId" | "attemptId" | "playerId">;
  entries: Entry[];
};
const broadcast = () => {
  changes.postMessage("changed");
};
export default function Arena() {
  const [person, setPerson] = useState(guest);
  const [editing, edit] = useState(!guest),
    [name, rename] = useState(guest?.name || ""),
    [color, paint] = useState(guest?.color || 0),
    [avatar, choose] = useState(guest?.avatar || 0);
  const [secret, reveal] = useState(""),
    [resume, setResume] = useState(false),
    [key, setKey] = useState("");
  const [error, report] = useState(""),
    [busy, lock] = useState(false);
  const [code, setCode] = useState(""),
    [heat, update] = useState<Heat | null>(null),
    [history, list] = useState<{ code: string; score: number | null }[]>([]);
  const [game, launch] = useState<{ config: Config; origin: number } | null>(
    null,
  );
  const [sending, send] = useState(false),
    pending = useRef<object | null>(null);
  const generation = useRef(0),
    latest = useRef(0),
    lastProgress = useRef(0);
  async function perform(fn: () => Promise<void>) {
    lock(true);
    report("");
    try {
      await fn();
    } catch (e) {
      report((e as Error).message);
    } finally {
      lock(false);
    }
  }
  function home() {
    generation.current++;
    latest.current = 0;
    pending.current = null;
    launch(null);
    update(null);
    report("");
    setCode("");
    location.hash = "arena";
  }
  async function act(id: string, action: string, body: object = {}) {
    const before = performance.now(),
      current = generation.current;
    const h = await request<Heat>("heat/" + id + "/" + action, body);
    if (current !== generation.current || h.now < latest.current) return;
    report((old) => (old.startsWith("Connection interrupted") ? "" : old));
    latest.current = h.now;
    update(h);
    const own = h.entries.find((e) => e.player === guest?.id);
    if (own?.status !== "running" || h.done) {
      launch(null);
      pending.current = null;
    } else if (h.start && own.attemptId && h.now < h.start) {
      const origin = (before + performance.now()) / 2 + h.start - h.now;
      const config = {
        ...h.config,
        sessionId: h.id,
        playerId: guest!.id,
        attemptId: own.attemptId,
      };
      launch((old) => old ?? { origin, config });
    }
  }
  useEffect(() => {
    if (!person || heat || editing || secret) return;
    request<typeof history>("history")
      .then(list)
      .catch((e) => report(e.message));
  }, [person, heat, editing, secret]);
  useEffect(() => {
    if (!heat) return;
    const id = heat.code;
    location.replace("#arena/" + id);
    if (heat.done) return;
    const socket = io("/arena");
    socket.on("connect", () => socket.emit("watch", id));
    const refresh = () => {
      if (location.hash === "#arena/" + id)
        act(id, "watch").catch(() =>
          report("Connection interrupted · reconnecting"),
        );
    };
    socket.on("changed", refresh);
    const timer = setInterval(refresh, 1000);
    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, [heat?.code, heat?.done]);
  useEffect(() => {
    const sync = () => {
      const id = location.hash.split("/")[1];
      if (id && /^[A-F0-9]{8}$/.test(id) && guest)
        void perform(() => act(id, "watch"));
    };
    sync();
  }, []);
  async function identify() {
    const data = await request<{ player: Guest; recovery?: string }>(
      resume ? "resume" : "profile",
      resume
        ? { recovery: key.trim() }
        : { id: person?.id, name, color, avatar },
    );
    activate(data.player);
    set({ name: data.player.name });
    broadcast();
    setPerson(data.player);
    rename(data.player.name);
    choose(data.player.avatar);
    paint(data.player.color);
    setKey("");
    edit(false);
    reveal(data.recovery || "");
  }
  async function logout(end = false) {
    await request("logout", {});
    generation.current++;
    activate(null);
    broadcast();
    location.replace(end ? "#games" : "#arena");
    location.reload();
  }
  const mine = heat?.entries.find((e) => e.player === person?.id);
  const other = heat?.entries.find((e) => e !== mine);
  const submit = async () => {
    if (!heat || !pending.current) return;
    send(true);
    try {
      await act(heat.code, "finish", pending.current);
      report("");
    } catch (e) {
      report((e as Error).message);
    } finally {
      send(false);
    }
  };
  if (game && heat && mine)
    return (
      <>
        <Cloudfall
          back={home}
          competition={{
            ...game,
            submit: (inputs) => {
              pending.current = {
                inputs: Array.from(inputs),
                config: heat.config,
                attemptId: game.config.attemptId,
              };
              void submit();
            },
          }}
          onChallengeEvent={(event) => {
            if (
              event.type === "progress" &&
              performance.now() - lastProgress.current > 500
            ) {
              lastProgress.current = performance.now();
              request("heat/" + heat.code + "/progress", {
                attemptId: game.config.attemptId,
                score: event.snapshot.score,
              }).catch(() => {});
            }
          }}
        />
        <div className="arena-live">
          {heat.code} · Provisional {mine.provisional} · {other?.name}{" "}
          {other?.score ?? other?.provisional}{" "}
          {other?.status === "verified" && "✓ Verified"}{" "}
          {sending && " · Verifying…"}
          {error && (
            <div>
              {error}{" "}
              {pending.current && (
                <button onClick={submit}>Retry verification</button>
              )}
            </div>
          )}
          <button onClick={() => void perform(() => act(heat.code, "leave"))}>
            Withdraw
          </button>
        </div>
      </>
    );
  const winner = heat?.entries.find((e) => e.player === heat.winner);
  return (
    <div className="arena">
      <section>
        <header>
          <a href="#games">
            <ArrowLeft size={17} /> Arcade
          </a>
          <b>CLOUDRUSH / ARENA</b>
        </header>
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void perform(identify);
            }}
          >
            <small>PLAYER ACCESS　 /　 01</small>
            <h1>
              {resume
                ? "Welcome back"
                : person
                  ? "Edit player"
                  : "Choose your identity"}
            </h1>
            {resume ? (
              <label>
                Private recovery code
                <input
                  type="password"
                  required
                  autoComplete="off"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                />
              </label>
            ) : (
              <>
                <label>
                  Nickname
                  <input
                    required
                    maxLength={14}
                    placeholder="Your player name"
                    autoComplete="off"
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                  />
                </label>
                <fieldset>
                  <legend>Avatar</legend>
                  <div className="faces">
                    {names.map((n, i) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={i === avatar}
                        onClick={() => choose(i)}
                      >
                        <Avatar avatar={i} color={color} />
                        {n}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Player colour</legend>
                  <div className="swatches">
                    {colors.map((c, i) => (
                      <button
                        aria-label={
                          ["Sky", "Mint", "Gold", "Rose", "Violet", "Ice"][i]
                        }
                        aria-pressed={color === i}
                        key={c}
                        type="button"
                        style={{ background: c }}
                        onClick={() => paint(i)}
                      >
                        {color === i && <Check />}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </>
            )}
            <button className="primary" disabled={busy}>
              {person ? "Save profile" : "Enter the Arena"}
              <ChevronRight />
            </button>
            <button
              type="button"
              onClick={() => {
                report("");
                setKey("");
                if (person) edit(false);
                else setResume(!resume);
              }}
            >
              {person ? "Cancel" : resume ? "New player" : "Resume with a code"}
            </button>
          </form>
        ) : secret ? (
          <article>
            <small>PRIVATE · SHOWN ONCE</small>
            <h1>Save your code</h1>
            <p>
              Keep this private to resume on another device. Anyone with this
              code can take over your profile.
            </p>
            <code>{secret}</code>
            <button className="primary" onClick={() => reveal("")}>
              I saved my code
            </button>
          </article>
        ) : heat ? (
          <article>
            <small>CLOUDFALL　 /　 60 SEC</small>
            <h1 aria-live="polite">
              {heat.done
                ? winner
                  ? winner.name + " wins"
                  : heat.winner === "tie"
                    ? "Exact tie"
                    : "No winner"
                : heat.start
                  ? "Heat live"
                  : "Ready room"}
            </h1>
            <div className="heatcode">
              Heat code <strong>{heat.code}</strong>
            </div>
            {[0, 1].map((i) => {
              const e = heat.entries[i];
              return e ? (
                <div className="entrant" key={i}>
                  <Avatar {...e} />
                  <div>
                    <b>
                      {e.name} {e === mine ? "· You" : ""}
                    </b>
                    <br />
                    {e.status === "verified" ? (
                      <span>✓ Verified · {(e.ticks / 120).toFixed(2)}s</span>
                    ) : e.status === "waiting" ? (
                      e.ready ? (
                        "Ready"
                      ) : (
                        "Joined"
                      )
                    ) : e.status === "running" ? (
                      "Provisional"
                    ) : (
                      e.status
                    )}{" "}
                    {!e.online && !heat.done && " · Offline"}
                  </div>
                  <strong>
                    {e.score ?? (e.status === "running" ? e.provisional : "—")}
                  </strong>
                </div>
              ) : (
                <div className="entrant" key={i}>
                  Waiting for player {i + 1}
                </div>
              );
            })}
            <p>
              Highest verified score wins. Fewer ticks break a tie. Equal scores
              and ticks share the result.
            </p>
            {!heat.done &&
              (!mine && !heat.start && heat.entries.length < 2 ? (
                <button
                  className="primary"
                  onClick={() => perform(() => act(heat.code, "join"))}
                >
                  Join heat
                </button>
              ) : mine?.status === "waiting" ? (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => perform(() => act(heat.code, "ready"))}
                >
                  {mine.ready ? "Ready · waiting" : "Confirm ready"}
                </button>
              ) : mine?.status === "running" ? (
                <p>
                  Attempt in progress. A disconnected run expires after the
                  deadline.
                </p>
              ) : null)}
            {mine && ["waiting", "running"].includes(mine.status) && (
              <button onClick={() => perform(() => act(heat.code, "leave"))}>
                Withdraw
              </button>
            )}
            <button onClick={home}>Arena lobby</button>
          </article>
        ) : (
          person && (
            <article>
              <small>PLAYER CONNECTED</small>
              <div className="entrant">
                <Avatar {...person} />
                <b>{person.name}</b>
                <button onClick={() => edit(true)}>Edit profile</button>
              </div>
              <h1>
                Cloudfall <span>1v1</span>
              </h1>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void perform(() => act(code, "join"));
                }}
              >
                <label>
                  Competition code
                  <input
                    required
                    maxLength={8}
                    pattern="[0-9A-F]{8}"
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.trim().toUpperCase())
                    }
                    placeholder="8 characters"
                  />
                </label>
                <button className="primary" disabled={busy}>
                  Join competition
                  <ChevronRight />
                </button>
              </form>
              <details>
                <summary>Organizer controls</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void perform(async () => {
                      const { code } = await request<{ code: string }>(
                        "create",
                        { key },
                      );
                      setKey("");
                      await act(code, "watch");
                    });
                  }}
                >
                  <label>
                    Organizer key
                    <input
                      type="password"
                      autoComplete="off"
                      value={key}
                      required
                      onChange={(e) => setKey(e.target.value)}
                    />
                  </label>
                  <button disabled={busy}>Create heat</button>
                </form>
              </details>
              {history.length > 0 && (
                <details>
                  <summary>Recent heats</summary>
                  {history.map((h) => (
                    <button
                      key={h.code}
                      onClick={() => perform(() => act(h.code, "watch"))}
                    >
                      {h.code} ·{" "}
                      {h.score === null
                        ? "View heat"
                        : h.score + " verified points"}
                    </button>
                  ))}
                </details>
              )}
            </article>
          )
        )}
        {error && <p role="alert">{error}</p>}
        {person && !secret && !editing && (
          <footer>
            <button onClick={() => perform(() => logout())}>
              {heat ? "Next Player" : "Switch Player"}
            </button>
            <button onClick={() => perform(() => logout(true))}>
              End session
            </button>
          </footer>
        )}
        <aside>
          <ShieldCheck size={16} /> Server-verified competition
        </aside>
      </section>
    </div>
  );
}
