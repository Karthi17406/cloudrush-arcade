import { useContext } from "react";
import { FromSolo } from "../SoloReturn";
import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "./Avatar";
import { titles, label, modes, milestones } from "./arcadeRules";
import {
  bestKey,
  summary,
  readStats,
  type Receipt,
  type Stats,
} from "./casual";
import type { GameId, Metrics } from "./lifecycle";
import { guest, records } from "./guest";
import "./results.css";

const scoreText = (value: number) => value + (value === 1 ? " pt" : " pts");
const duration = (seconds: number) =>
  Math.floor(Math.round(seconds * 10) / 600) +
  "m " +
  ((Math.round(seconds * 10) % 600) / 10).toFixed(1) +
  "s";
const describe = (metrics: Metrics) =>
  Object.entries(metrics)
    .map(([k, v]) => {
      if (k === "accuracy") return v + "% accuracy";
      const name = k.replace(/([A-Z])/g, " $1").toLowerCase();
      return (
        v +
        " " +
        (v === 1 ? (name === "misses" ? "miss" : name.replace(/s$/, "")) : name)
      );
    })
    .join(" · ");
export function useStats() {
  const [data, set] = useState<Stats>(),
    [failed, fail] = useState(false);
  useEffect(() => {
    let live = true;
    readStats()
      .then((d) => {
        if (live) set(d);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, []);
  return { data, failed };
}
export function RecordLine({ game, data }: { game: GameId; data?: Stats }) {
  return (
    <div className="arcade-record">
      {modes[game].map((mode) => {
        const value = guest
          ? data?.records.find((r) => r.game === game && r.mode === mode)?.best
          : records().getItem(bestKey(game, mode));
        return (
          <span key={mode}>
            {label(mode)} {value == null ? "—" : value}
          </span>
        );
      })}
    </div>
  );
}
export function ProfileStats() {
  const { data, failed } = useStats();
  return <RecordHistory data={data} failed={failed} />;
}
export function RecordHistory({
  data,
  failed,
}: {
  data?: Stats;
  failed: boolean;
}) {
  const recordsHeading = useRef<HTMLElement>(null);
  useEffect(() => {
    if (location.hash === "#arena/profile") recordsHeading.current?.focus();
  }, []);

  return (
    <details
      className="arcade-history"
      open={location.hash === "#arena/profile"}
    >
      <summary ref={recordsHeading}>
        {guest ? "Arcade records" : "Records on this device"}
      </summary>
      {failed
        ? "Records unavailable"
        : data && (
            <>
              <p>
                {guest ? "Profile" : "Shared browser"} · Unverified casual play
                · {data.totals.played}{" "}
                {data.totals.played === 1 ? "game" : "games"} ·{" "}
                {duration(data.totals.seconds)} · {data.totals.ap} AP
              </p>
              {(Object.keys(titles) as GameId[]).map((game) => (
                <div key={game}>
                  {titles[game]} · Games played{" "}
                  {data.records
                    .filter((r) => r.game === game)
                    .reduce((n, r) => n + r.played, 0)}{" "}
                  <RecordLine game={game} data={data} />
                  {milestones[game].map(([, , title, goal]) => (
                    <div key={title}>
                      {data?.awards.includes(title) ? "✓" : "◇"} {title} ·{" "}
                      {goal}
                    </div>
                  ))}
                </div>
              ))}
              <h3>Achievements</h3>
              {data.awards.join(" · ") || "Complete a game to get started."}
              {guest && (
                <>
                  <h3>Verified matches</h3>
                  {data.verified.length === 0 && "No verified matches yet."}
                  {data.verified.map((r) => (
                    <div key={r.attemptId}>
                      {titles[r.game]} ·{" "}
                      {r.mode === "rival-arena"
                        ? "Head-to-head"
                        : "Championship"}{" "}
                      · {scoreText(r.score)}
                      <p>
                        {new Date(r.created).toLocaleDateString()} ·{" "}
                        {duration(r.seconds)} · {r.normalizedScore} competition
                        points · {r.reason} · Best {scoreText(r.best)}
                      </p>
                    </div>
                  ))}
                </>
              )}
              <h3>Recent casual runs</h3>
              {data.history.map((r) => (
                <div key={r.attemptId}>
                  {titles[r.game]} · {label(r.mode)} · {scoreText(r.score)} ·{" "}
                  {r.normalizedScore} AP
                  <p>
                    {new Date(r.created).toLocaleDateString()} ·{" "}
                    {duration(r.seconds)} · {r.reason} · {describe(r.metrics)}
                  </p>
                </div>
              ))}
            </>
          )}
    </details>
  );
}
export function RunSummary({
  game,
  retry,
  rank,
}: {
  game: GameId;
  retry?: () => void;
  rank?: string;
}) {
  const fromSolo = useContext(FromSolo);
  const run = summary(game);
  const [receipt, save] = useState<Receipt>();
  const [failed, fail] = useState(false);
  const [open, show] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let live = true;
    save(undefined);
    fail(false);
    run?.receipt
      .then((v) => {
        if (live) save(v);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [run]);
  useEffect(() => {
    if (open) ref.current?.showModal();
  }, [open]);
  if (!run) return null;
  const { score, tick, metrics, config } = run.result;
  const info = receipt ?? run.local;
  const recorded = !failed && (!guest || receipt);
  const best = recorded
    ? scoreText(info.best)
    : failed
      ? "Unavailable"
      : "Saving…";
  const record =
    recorded && info.newRecord ? (
      <span className="run-record">New record</span>
    ) : null;
  const go = (hash: string) => {
    location.replace("/#" + hash);
    location.reload();
  };
  return (
    <>
      <div className="run-recap">
        <div aria-live="polite">
          Personal best · {best} {record}
          {recorded &&
            info.unlocked
              .filter((a) => milestones[game].some((m) => m[2] === a))
              .map((a) => (
                <div className="run-record" key={a}>
                  ★ {a}
                </div>
              ))}
        </div>
        <button className="run-details" onClick={() => show(true)}>
          Run summary · {info.ap} AP
        </button>
        {!fromSolo && game === "skybound" && config.mode !== "team" && (
          <button className="run-back" onClick={() => go("games")}>
            Back to Arcade
          </button>
        )}
        {failed && <span role="alert">Run not saved</span>}
      </div>
      {open &&
        createPortal(
          <dialog
            onClose={() => show(false)}
            className="arcade-summary"
            ref={ref}
            aria-label="Arcade results"
          >
            <div>
              <Avatar {...(guest ?? { avatar: 0, color: 0 })} />
              {guest?.name ||
                (records().getItem("name") ??
                  (game === "cloudslice"
                    ? records().getItem("sliceName")
                    : null)) ||
                "Guest"}{" "}
              <button
                aria-label="Close summary"
                onClick={() => ref.current?.close()}
              >
                ×
              </button>
            </div>
            <em>
              {titles[game]} / {label(config.mode)}
            </em>
            <h2>{scoreText(score)}</h2>
            {record}
            <p>
              {run.result.reason} · {duration(tick / config.tickRate)}
            </p>
            <div>
              Personal best · {best} · +{info.ap} AP
            </div>
            <p>{describe(metrics)}</p>
            {rank?.includes("#") && <p>{rank}</p>}
            {info.unlocked.map((a) => (
              <div key={a}>★ {a}</div>
            ))}
            <p>
              Unverified casual score ·{" "}
              {failed
                ? "Save failed"
                : guest
                  ? receipt
                    ? "Saved to profile"
                    : "Saving…"
                  : "On this device"}
            </p>
            {retry && (
              <button
                onClick={() => {
                  ref.current?.close();
                  retry();
                }}
              >
                Play Again
              </button>
            )}
            {!fromSolo && (
              <button onClick={() => go("games")}>Back to Arcade</button>
            )}
            <button onClick={() => go("arena/profile")}>Player Profile</button>
          </dialog>,
          document.body,
        )}
    </>
  );
}
