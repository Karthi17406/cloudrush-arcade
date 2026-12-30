import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "./Avatar";
import { titles, label, modes } from "./arcadeRules";
import { bestKey, summary, readStats, type Stats } from "./casual";
import type { GameId, Metrics } from "./lifecycle";
import { guest, records } from "./guest";
import "./results.css";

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
    if (guest)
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
  const recordsHeading = useRef<HTMLElement>(null);
  useEffect(() => {
    if (location.hash === "#arena/profile") recordsHeading.current?.focus();
  }, []);
  const { data, failed } = useStats();
  return (
    <details
      className="arcade-history"
      open={location.hash === "#arena/profile"}
    >
      <summary ref={recordsHeading}>Arcade records</summary>
      {failed
        ? "Records unavailable"
        : data && (
            <>
              <p>
                Unverified casual play · {data.totals.played} games ·{" "}
                {duration(data.totals.seconds)} · {data.totals.ap} AP
              </p>
              {(Object.keys(titles) as GameId[]).map((game) => (
                <div key={game}>
                  {titles[game]} · Games played{" "}
                  {data.records
                    .filter((r) => r.game === game)
                    .reduce((n, r) => n + r.played, 0)}{" "}
                  <RecordLine game={game} data={data} />
                </div>
              ))}
              <h3>Achievements</h3>
              {data.awards.join(" · ") || "Complete a game to get started."}
              <h3>Recent runs</h3>
              {data.history.map((r, i) => (
                <div key={i}>
                  {titles[r.game]} · {label(r.mode)} · {r.score} pts · {r.ap} AP
                  <p>
                    {new Date(r.created).toLocaleDateString()} ·{" "}
                    {duration(r.seconds)} · {describe(r.metrics)}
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
  const run = summary(game);
  const [receipt, save] = useState<{
    ap: number;
    best: number;
    unlocked: string[];
  }>();
  const [failed, fail] = useState(false);
  const [open, show] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let live = true;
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
  const go = (hash: string) => {
    location.replace("/#" + hash);
    location.reload();
  };
  return (
    <>
      <button className="run-details" onClick={() => show(true)}>
        Run summary · {info.ap} AP
      </button>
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
                records().getItem(
                  game === "cloudslice" ? "sliceName" : "name",
                ) ||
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
            <h2>{score} pts</h2>
            <div>
              Best {info.best} · {duration(tick / config.tickRate)} · +{info.ap}{" "}
              AP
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
            <button onClick={() => go("games")}>Back to Arcade</button>
            <button onClick={() => go("arena/profile")}>Player Profile</button>
          </dialog>,
          document.body,
        )}
    </>
  );
}
