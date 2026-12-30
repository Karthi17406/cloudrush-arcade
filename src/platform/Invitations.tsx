import { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  Link2,
  Send,
  Users,
  Trophy,
  Copy,
  Share2,
} from "lucide-react";
import { WireField } from "../WireField";
import { switchProfile } from "../client";
import { guest, request, type Guest } from "./guest";
import "./invitations.css";

export type Format = "flexible" | "fixed" | "rival";
type Room = { code: string; format: Format };
const titles = {
  flexible: "Flexible Room",
  fixed: "Fixed Tournament",
  rival: "Rival Arena",
};
const configured = import.meta.env.VITE_FRONTEND_URL;
function site() {
  if (!configured) return location.origin;
  const url = new URL(configured);
  if (url.href !== url.origin + "/" || url.protocol !== "https:")
    throw Error("Invalid public website origin");
  return url.origin;
}
export function invite(code: string, privateRoom = false) {
  return (
    site() +
    location.pathname +
    (privateRoom || code.length === 32 ? "#join/" : "#championship/") +
    code
  );
}
function parse(value: string) {
  try {
    const url = new URL(value.trim());
    if (
      ![location.origin, site()].includes(url.origin) ||
      url.username ||
      url.password ||
      url.pathname !== location.pathname
    )
      return;
    return /^#join\/([0-9a-f]{32}|[0-9a-f]{10})$/i
      .exec(url.hash)?.[1]
      .toUpperCase();
  } catch {
    return;
  }
}
export async function shareLink(
  code: string,
  native = true,
  privateRoom = false,
) {
  const url = invite(code, privateRoom);
  if (native && navigator.share) {
    await navigator.share({ url });
    return false;
  }
  await navigator.clipboard.writeText(url);
  return true;
}
export function LinkActions({ code }: { code: string }) {
  const [notice, set] = useState("");
  const url = invite(code, true);
  useEffect(() => {
    const t = setTimeout(() => set(""), 3200);
    return () => clearTimeout(t);
  }, [notice]);
  async function send(native: boolean) {
    try {
      if (await shareLink(code, native, true)) set("Link copied");
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        set("Select and copy the link above.");
    }
  }
  return (
    <div className="link-actions">
      <input
        aria-label="Invitation link"
        value={url}
        readOnly
        onFocus={(e) => e.target.select()}
      />
      <button onClick={() => send(false)}>
        <Copy size={16} /> Copy Link
      </button>
      <button onClick={() => send(true)}>
        <Share2 size={16} /> Share Link
      </button>
      <span role="status">{notice}</span>
    </div>
  );
}
export function Invitations({ route }: { route: string }) {
  const rival = route === "#arena";
  const direct = route === "#join" || route.startsWith("#join/");
  const [step, go] = useState<
    "home" | "choose" | "paste" | "create" | "name" | "opening"
  >(direct ? "opening" : "home");
  const [format, select] = useState<Format>(rival ? "rival" : "flexible");
  const [size, capacity] = useState(2);
  const [issue, warn] = useState("");
  const [active, recover] = useState("");
  const [busy, wait] = useState(false);
  const [rename, edit] = useState(false);
  const token = useRef("");
  const started = useRef(false);
  function enter(code: string) {
    if (location.hash === route) location.replace("#championship/" + code);
  }
  async function run(task: () => Promise<void>) {
    wait(true);
    warn("");
    recover("");
    try {
      await task();
    } catch (err) {
      if ((err as Error).message.startsWith("Nickname taken")) {
        edit(true);
        go("name");
        warn("That nickname is taken. Choose another.");
        return;
      }
      warn((err as Error).message);
      recover((err as { active?: string }).active ?? "");
      go((s) => (s === "opening" ? "paste" : s));
    } finally {
      wait(false);
    }
  }
  async function join() {
    await request("cup/" + token.current + "/join", {});
    enter(token.current);
  }
  async function resolve(value: string) {
    const code = parse(value);
    if (!code) throw Error("Paste a valid CloudRush invitation link.");
    const info = await request<{ member: boolean; format: Format }>(
      "invitation/" + code,
    );
    if (location.hash !== route) return;
    if (info.member) {
      enter(code);
      return;
    }
    token.current = code;
    select(info.format);
    if (!guest) {
      go("name");
      return;
    }
    await join();
  }
  useEffect(() => {
    if (direct && !started.current) {
      started.current = true;
      void run(() => resolve(location.href));
    }
  }, []);
  async function submit(form: FormData) {
    if (step === "paste") return resolve(String(form.get("url")));
    if (!guest || rename) {
      const name = String(form.get("name")).trim();
      if (!name) throw Error("Enter a nickname.");
      if (guest) {
        const data = await request<{ player: Guest }>("profile", {
          ...guest,
          name,
        });
        switchProfile(data.player);
        edit(false);
      } else {
        const data = await request<{ player: Guest; recovery: string }>(
          "profile",
          {
            name,
            avatar: Math.floor(Math.random() * 4),
            color: Math.floor(Math.random() * 6),
          },
        );
        switchProfile(data.player);
        sessionStorage.setItem("arena:backup", data.recovery);
      }
    }
    if (step === "name") return join();
    const room = await request<Room>("cup", {
      private: true,
      format,
      size: format === "fixed" ? size : undefined,
    });
    enter(room.code);
  }
  const choices =
    step === "home"
      ? ([
          [
            "Create Invitation Link",
            "Create a private room and invite your friends.",
            Send,
            () => go(rival ? "create" : "choose"),
          ],
          [
            "Join via Invitation Link",
            "Join a room created by someone else.",
            Link2,
            () => go("paste"),
          ],
        ] as const)
      : ([
          [
            "Flexible Room",
            "Invite friends. Start when ready.",
            Users,
            () => {
              select("flexible");
              go("create");
            },
          ],
          [
            "Fixed Tournament",
            "Compete. Eliminate. Become champion.",
            Trophy,
            () => {
              select("fixed");
              go("create");
            },
          ],
        ] as const);
  return (
    <div className="cup booth invitations">
      <WireField />
      <div className="cup-wrap">
        <div className="cup-bar">
          <a
            href={
              direct
                ? "#championship/online"
                : rival
                  ? "#competition"
                  : "#championship"
            }
            onClick={(ev) => {
              if (!direct && step !== "home") {
                ev.preventDefault();
                go(step === "create" && !rival ? "choose" : "home");
                edit(false);
                warn("");
                recover("");
              }
            }}
          >
            ← Back
          </a>
          <b>CLOUD9 × JETBRAINS</b>
        </div>
        <div className="format-intro">
          <div className="booth-tag">CloudRush · Online</div>
          <h1>
            {step === "home"
              ? rival
                ? "Rival Arena"
                : "Championship"
              : step === "choose"
                ? "Choose a format"
                : step === "paste"
                  ? "Join via Invitation Link"
                  : step === "opening"
                    ? "Opening invitation…"
                    : titles[format]}
          </h1>
          {step === "home" || step === "choose" ? (
            <div className="format-grid">
              {choices.map(([title, copy, Icon, click]) => (
                <button
                  key={title}
                  className="format-card"
                  aria-label={title}
                  onClick={click}
                >
                  <Icon size={48} strokeWidth={1.5} />
                  <strong>{title}</strong>
                  <span>{copy}</span>
                  <ArrowRight />
                </button>
              ))}
            </div>
          ) : (
            step !== "opening" && (
              <form
                className="room-form"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const data = new FormData(ev.currentTarget);
                  void run(() => submit(data));
                }}
              >
                {step === "paste" ? (
                  <label>
                    Invitation link
                    <input
                      type="text"
                      placeholder="Paste invitation link"
                      name="url"
                      required
                    />
                  </label>
                ) : (
                  <>
                    {step === "create" && format === "fixed" && (
                      <fieldset>
                        <legend>Players</legend>
                        {[2, 4, 8].map((x) => (
                          <button
                            type="button"
                            key={x}
                            aria-pressed={size === x}
                            onClick={() => capacity(x)}
                          >
                            {x}
                          </button>
                        ))}
                      </fieldset>
                    )}
                    {(!guest || rename) && (
                      <label>
                        Nickname
                        <input
                          name="name"
                          required
                          maxLength={14}
                          autoComplete="nickname"
                        />
                      </label>
                    )}
                  </>
                )}
                {issue && <p role="alert">{issue}</p>}
                {active && (
                  <a href={"#championship/" + active}>Return to active room</a>
                )}
                <button disabled={busy}>
                  {step === "create" ? "Create Room" : "Join Room"}
                </button>
              </form>
            )
          )}
        </div>
      </div>
    </div>
  );
}
