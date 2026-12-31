import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Crown, RefreshCw, ShieldCheck, Trophy } from "lucide-react";
import { WireField } from "../WireField";
import { Avatar } from "./Avatar";
import { request } from "./guest";
import "./leaderboard.css";

type Row = {
  rank: number | null;
  points: number;
  rounds: number;
  name: string;
  avatar: number;
  color: number;
  you: boolean;
};
type Board = { total: number; players: Row[]; me: Row | null };
const REFRESH = 15000;
const medals = ["Gold", "Silver", "Bronze"];
const points = (value: number) => value.toLocaleString();
const rounds = (n: number) => n + (n === 1 ? " round" : " rounds");

export default function Leaderboard() {
  const [board, setBoard] = useState<Board>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const live = useRef(true);
  const load = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const data = await request<Board>("leaderboard");
      if (!live.current) return;
      setBoard(data);
      setFailed(false);
    } catch {
      if (live.current) setFailed(true);
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  }, []);
  useEffect(() => {
    live.current = true;
    const visible = () => {
      if (!document.hidden) void load();
    };
    void load();
    const timer = setInterval(visible, REFRESH);
    document.addEventListener("visibilitychange", visible);
    return () => {
      live.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load]);

  const me = board?.me;
  return (
    <div className="ranks">
      <WireField />
      <div className="ranks-page" role="main">
        <header>
          <a href="#home">
            <ArrowLeft size={18} aria-hidden /> Home
          </a>
          <button onClick={() => void load()} disabled={busy}>
            <RefreshCw size={17} aria-hidden data-busy={busy} /> Refresh
          </button>
        </header>
        <h1>
          Global <span>Leaderboard</span>
        </h1>
        <p className="ranks-note">
          <ShieldCheck size={16} aria-hidden /> Verified competition points from
          every completed match
        </p>
        {failed && (
          <div className="ranks-panel ranks-state" role="alert">
            {board
              ? "Couldn’t refresh. Showing the last known rankings."
              : "The leaderboard is unavailable right now."}
            <button onClick={() => void load()} disabled={busy}>
              Try again
            </button>
          </div>
        )}
        {!board && !failed && (
          <div className="ranks-panel ranks-state" role="status">
            <RefreshCw aria-hidden data-busy="true" /> Loading rankings…
          </div>
        )}
        {board && (
          <>
            {me ? (
              <section
                className="ranks-panel ranks-me"
                aria-label="Your position"
              >
                <strong>{me.rank ? "#" + me.rank : "—"}</strong>
                <Avatar {...me} />
                <div>
                  <b>{me.name}</b>
                  <small>
                    {me.rank
                      ? "Your rank out of " +
                        points(board.total) +
                        " · " +
                        rounds(me.rounds)
                      : "Finish a competition match to get ranked"}
                  </small>
                </div>
                <em>{points(me.points)}</em>
              </section>
            ) : (
              <section
                className="ranks-panel ranks-me"
                aria-label="Your position"
              >
                <div>
                  <b>You’re not on the board yet</b>
                  <small>Pick a nickname and join a match to get ranked</small>
                </div>
                <a href="#championship">Compete</a>
              </section>
            )}
            {board.players.length === 0 ? (
              <div className="ranks-panel ranks-state">
                <Trophy aria-hidden />
                <b>No ranked players yet</b>
                Complete a competition match to claim first place.
                <a href="#championship">Start a match</a>
              </div>
            ) : (
              <>
                <ol className="ranks-podium" aria-label="Top three">
                  {board.players.slice(0, 3).map((row, i) => (
                    <li
                      key={row.rank}
                      data-medal={medals[i]}
                      data-you={row.you}
                    >
                      {i === 0 && <Crown className="ranks-crown" aria-hidden />}
                      <Avatar {...row} />
                      <b>{row.name}</b>
                      {row.you && <small>You</small>}
                      <em>{points(row.points)}</em>
                      <div className="ranks-step">
                        <span className="ranks-hidden">{medals[i]}, rank </span>
                        {row.rank}
                      </div>
                    </li>
                  ))}
                </ol>
                {board.players.length > 3 && (
                  <ol
                    className="ranks-panel ranks-list"
                    start={4}
                    aria-label="Ranks 4 to 10"
                  >
                    {board.players.slice(3).map((row) => (
                      <li key={row.rank} data-you={row.you}>
                        <strong>{row.rank}</strong>
                        <Avatar {...row} />
                        <div>
                          <b>{row.name}</b>
                          <small>
                            {row.you && "You · "}
                            {rounds(row.rounds)}
                          </small>
                        </div>
                        <em>{points(row.points)}</em>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="ranks-note">
                  Equal totals: whoever got there first ranks higher. Updates
                  automatically.
                </p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
