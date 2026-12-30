import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  Play,
  ArrowDown,
  MonitorPlay,
  AudioLines,
  IdCard,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import { Avatar } from "./platform/Avatar";
import { guest } from "./platform/guest";
import { SignalArt } from "./GamePicker";
import summit from "../shots/after-menu.jpg";
import "./launcher.css";

function Crest({ kind }: { kind: number }) {
  const metal = "metal" + kind;
  const palette =
    kind === 1
      ? ["#fffbdc", "#ffda79", "#cb7921", "#ffdc83"]
      : ["#fff", "#aff1ff", "#258cdb", "#81e4ff"];
  return (
    <svg viewBox="0 0 96 96" aria-hidden>
      <defs>
        <linearGradient id={metal} x2="32%" y2="100%">
          {palette.map((color, i) => (
            <stop key={i} offset={[0, 0.42, 0.78, 1][i]} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <g fill={"url(#" + metal + ")"} fillRule="evenodd">
        {kind === 0 ? (
          <>
            <path d="M30 22H66Q80 22 84 41L90 65Q92 85 76 78L61 64H35L20 78Q4 85 6 65L12 41Q16 22 30 22Z M26 37V44H19V50H26V57H32V50H39V44H32V37Z M62 49a4 4 0 1 0 0 .1 M72 40a4 4 0 1 0 0 .1" />
            <path
              fill="#fff"
              d="M23 19L26 16H39L41 19ZM55 19L57 16H70L73 19Z"
            />
          </>
        ) : kind === 1 ? (
          <>
            <path d="M24 12H72L69 36Q66 54 53 58V66L63 72H33L43 66V58Q30 54 27 36Z M48 20L44 29L34 30L42 37L40 47L48 42L56 47L54 37L62 30L52 29Z M29 76H67L71 85H25Z" />
            {[1, -1].map((s) => (
              <path
                key={s}
                transform={"translate(48) scale(" + s + " 1)"}
                d="M-27 19H-41Q-41 49 -17 51L-21 45Q-33 41 -34 25H-26Z"
              />
            ))}
            <path fill="#fff8" d="M24 12H72L71 16H25ZM28 18L31 36L34 18Z" />
          </>
        ) : (
          [1, -1].map((s) => (
            <g key={s} transform={"translate(48) scale(" + s + " 1)"}>
              <path d="M-37 10L-20 16L-1 38L-10 47L-32 27Z M12 54L17 48L24 56L33 49L37 54L13 78L8 73L16 64L9 57Z M24 71L31 64L40 74L33 81Z" />
              <path fill="white" d="M-37 10L-5 42L-1 38L-20 16Z" />
            </g>
          ))
        )}
        {kind === 2 && (
          <path d="M20 68L65 20L75 30L30 78Z" transform="translate(0 -10)" />
        )}
      </g>
    </svg>
  );
}
const experiences = [
  ["Endless Arcade", "games"],
  ["Championship", "championship"],
  ["Rival Arena", "arena"],
] as const;
const shortcuts = [
  ["Watch Live", "spectator", MonitorPlay],
  ["Crowd Chaos", "", AudioLines],
  ["Fan Passport", "arena/profile", IdCard],
  ["Organizer Hub", "organizer", SlidersHorizontal],
] as const;
const games = [
  ["Skybound", "skybound", summit],
  ["Signal Rush", "signal-rush", null],
  ["Cloudfall", "cloudfall", "/cloudfall.jpg"],
  ["CloudPulse", "cloudpulse", "/cloudpulse.jpg"],
  ["CloudSlice", "cloudslice", "/cloudslice.jpg"],
] as const;
export type SoloGame = (typeof games)[number][1];
export function Launcher({
  controls,
  play,
}: {
  controls: ReactNode;
  play: (game: SoloGame) => void;
}) {
  const library = useRef<HTMLElement>(null);
  const choices = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (location.hash === "#solo" && library.current?.parentElement)
      library.current.parentElement.scrollTop = Number(
        sessionStorage.getItem("rush-solo-scroll") || library.current.offsetTop,
      );
    if (location.hash === "#competition")
      choices.current?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [location.hash]);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <div className="rush">
      <div className="rush-intro">
        <header>
          <div className="rush-brand">
            <svg viewBox="0 0 42 32" width="38" aria-hidden>
              <path
                fill="#57d9ff"
                d="M0 18L15 2H40L33 10H18L11 18H23L19 23H5ZM13 30L28 14H39L24 30Z"
              />
            </svg>
            CloudRush
          </div>
          <nav className="rush-shortcuts" aria-label="Event shortcuts">
            {shortcuts.map(([label, path, Icon]) => {
              const content = (
                <>
                  <Icon aria-hidden strokeWidth={1.75} />
                  {label}
                </>
              );
              return path ? (
                <a key={label} href={"#" + path}>
                  {content}
                </a>
              ) : (
                <button key={label} onClick={() => dialog.current?.showModal()}>
                  {content}
                </button>
              );
            })}
          </nav>
          <a href="#arena/profile" className="rush-user">
            {guest ? <Avatar {...guest} /> : <UserRound />}
            <span>{guest?.name ?? "Guest"}</span>
          </a>
          {controls}
        </header>
        <div className="rush-title">
          <div>BEYOND THE LIMIT.</div>
          <h1>
            CLOUD<span>RUSH</span>
          </h1>
          <p>Play. Compete. Conquer.</p>
          <button
            className="rush-jump"
            onClick={() => {
              library.current?.focus({ preventScroll: true });
              library.current?.scrollIntoView({
                behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? "instant"
                  : "smooth",
              });
            }}
          >
            Choose a game <ArrowDown size={19} aria-hidden />
          </button>
        </div>
      </div>
      <section ref={library} tabIndex={-1} aria-labelledby="rush-library">
        <h2 id="rush-library">Solo games</h2>
        <div className="rush-games" role="group" aria-label="Solo games">
          {games.map(([title, id, image]) => (
            <button
              type="button"
              key={id}
              aria-label={"Play " + title}
              onClick={() => {
                sessionStorage.setItem(
                  "rush-solo-scroll",
                  String(library.current!.parentElement!.scrollTop),
                );
                history.replaceState(history.state, "", "#solo");
                play(id);
              }}
            >
              <span className={"rush-cover " + id} aria-hidden>
                {image ? <img src={image} alt="" /> : <SignalArt />}
              </span>
              <span className="rush-game-name">{title}</span>
              <span className="rush-play">
                <Play size={13} fill="currentColor" aria-hidden />
                Play
              </span>
            </button>
          ))}
        </div>
        <h2>Arcade &amp; competition</h2>
        <nav
          ref={choices}
          aria-label="Experiences"
          className="rush-experiences"
        >
          {experiences.map(([label, path], i) => (
            <div key={label} className="rush-slot">
              <a
                href={"#" + path}
                onClick={(event) => {
                  // Browser Back should restore the same section as the in-app arrows.
                  if (
                    !event.ctrlKey &&
                    !event.metaKey &&
                    !event.shiftKey &&
                    !event.altKey
                  )
                    history.replaceState(history.state, "", "#competition");
                }}
              >
                <Crest kind={i} />
                {label}
              </a>
            </div>
          ))}
        </nav>
      </section>
      <footer>
        <a href="https://cloud9.gg/">Cloud9 ↗</a> × JetBrains
      </footer>
      <dialog ref={dialog} aria-labelledby="chaos-title">
        <h2 id="chaos-title">Crowd Chaos</h2>Coming Soon
        <form method="dialog">
          <button aria-label="Close">
            <X />
          </button>
        </form>
      </dialog>
    </div>
  );
}
