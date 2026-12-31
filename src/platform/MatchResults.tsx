import { useState, type ReactNode } from "react";
import { Crown, Trophy } from "lucide-react";
import { Avatar } from "./Avatar";
import { titles } from "./arcadeRules";
import type { EventState, Result, Round } from "./Cup";
import "./match-results.css";

const INTERMISSION = 7000;
const endings: Record<string, string> = {
  surrender: "Surrendered",
  disconnected: "Disconnected",
  timeout: "Ran out of time",
};
const number = (value: number) => value.toLocaleString("en-US");
const nameOf = (e: EventState, id?: string) =>
  e.players.find((p) => p.id === id)?.name;
// A game goes to the higher score. Its server field `winners` describes match
// progress and resolves equal scores, so it cannot announce a tie.
export function gameWinner(e: EventState, round: Pick<Round, "results">) {
  const [a, b] = e.players;
  const difference = round.results[a.id].score - round.results[b.id].score;
  return difference ? (difference > 0 ? a.id : b.id) : undefined;
}
function Card({
  e,
  id,
  me,
  won,
  score,
  children,
}: {
  e: EventState;
  id: string;
  me: string;
  won?: boolean;
  score: ReactNode;
  children?: ReactNode;
}) {
  const player = e.players.find((p) => p.id === id)!;
  return (
    <div className="score-card" data-won={!!won} data-player={player.name}>
      {won && (
        <div className="score-badge">
          <Crown size={15} /> Winner
        </div>
      )}
      <Avatar {...player} />
      <div className="score-name">
        {player.name}
        {id === me && <span> (You)</span>}
      </div>
      <div className="score-value">{score}</div>
      <div className="score-note">{children}</div>
    </div>
  );
}
function Confetti() {
  return (
    <div className="sparks" aria-hidden>
      {Array.from({ length: 36 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 37) % 100) + "%",
            animationDelay: (i % 9) * 0.14 + "s",
          }}
        />
      ))}
    </div>
  );
}
function Loading({
  children,
  until,
  now,
}: {
  children: ReactNode;
  until?: number;
  now: number;
}) {
  // Start from the server clock once, then let CSS fill the bar smoothly.
  const [elapsed] = useState(() =>
    until ? Math.max(0, INTERMISSION - (until - now)) : 0,
  );
  return (
    <div className="result-loading">
      <div role="status">
        <span className="result-spinner" aria-hidden />
        {children}
      </div>
      {until && (
        <div className="result-bar" aria-hidden>
          <i style={{ animationDelay: -elapsed + "ms" }} />
        </div>
      )}
    </div>
  );
}
/** Both scores for the latest game while the server prepares the next screen. */
export function GameResult({
  e,
  me,
  offline,
  actions,
}: {
  e: EventState;
  me: string;
  offline: boolean;
  actions?: ReactNode;
}) {
  const n = e.rounds.length,
    round = e.rounds[n - 1];
  const winner = gameWinner(e, round);
  const absent = e.players.filter((p) => !p.online);
  const overdue = !!e.nextAt && e.now > e.nextAt;
  const next = e.lineup?.[n];
  return (
    <section className="match-result" data-result={n}>
      <h2>Game completed! 🎉</h2>
      <div className="turn-tag">
        Game {n} of 3 · {titles[round.game]}
      </div>
      <h1 aria-live="polite">
        {winner ? nameOf(e, winner) + " wins Game " + n + "!" : "It's a Tie!"}
      </h1>
      <div className="score-cards">
        {e.players.map(({ id }) => {
          const result = round.results[id];
          return (
            <Card
              key={id}
              e={e}
              id={id}
              me={me}
              won={id === winner}
              score={number(result.score)}
            >
              {endings[result.reason ?? ""] && (
                <p>{endings[result.reason ?? ""]}</p>
              )}
              +{number(result.points)} match points
              <br />
              Match total{" "}
              {number(
                e.rounds.reduce((sum, r) => sum + r.results[id].points, 0),
              )}
            </Card>
          );
        })}
      </div>
      {offline ? (
        <Loading now={e.now}>Reconnecting…</Loading>
      ) : overdue && absent.length ? (
        <>
          <Loading now={e.now}>
            Waiting for {absent.map((p) => p.name).join(" and ")} to reconnect…
          </Loading>
          {actions}
        </>
      ) : n === 3 ? (
        <Loading now={e.now}>Final results are loading...</Loading>
      ) : (
        <>
          <Loading key={n} until={e.nextAt} now={e.now}>
            Next game is loading...
          </Loading>
          {next && (
            <p className="result-next">
              Up next · Game {n + 1} · {titles[next]}
            </p>
          )}
        </>
      )}
    </section>
  );
}
/** Shown to whoever finishes first, until the other player's score arrives. */
export function GameWaiting({
  e,
  me,
  result,
  offline,
}: {
  e: EventState;
  me: string;
  result: Result;
  offline: boolean;
}) {
  const index = e.turn?.game ?? e.rounds.length;
  const rival = e.players.find((p) => p.id !== me)!;
  return (
    <section className="match-result" data-waiting={index + 1}>
      <h2>Game completed! 🎉</h2>
      <div className="turn-tag">
        Game {index + 1} of 3 · {titles[e.current!.config.game]}
      </div>
      <div className="score-cards">
        {e.players.map(({ id }) => (
          <Card
            key={id}
            e={e}
            id={id}
            me={me}
            score={number(
              id === me ? result.score : (e.current!.live[id] ?? 0),
            )}
          >
            {id === me
              ? "+" + number(result.points) + " match points"
              : rival.online
                ? "Still playing · live score"
                : "Reconnecting…"}
          </Card>
        ))}
      </div>
      <Loading now={e.now}>
        {offline
          ? "Reconnecting…"
          : "Waiting for " + rival.name + " to finish this game..."}
      </Loading>
    </section>
  );
}
export function FinalResults({
  e,
  me,
  children,
}: {
  e: EventState;
  me: string;
  children: ReactNode;
}) {
  const total = (id: string) => e.standing.find((x) => x.id === id)?.total ?? 0;
  return (
    <section className="turn-results match-result match-final">
      <Confetti />
      <Trophy className="turn-crown" size={86} />
      <h2>Match Results</h2>
      <h1>{e.champion ? nameOf(e, e.champion) + " wins!" : "It's a Draw!"}</h1>
      <p>
        {e.champion
          ? "Match winner after three games"
          : "Both players finished with the same total score"}
      </p>
      <div className="score-cards">
        {e.players.map(({ id }) => (
          <Card
            key={id}
            e={e}
            id={id}
            me={me}
            won={id === e.champion}
            score={number(total(id))}
          >
            Total score
          </Card>
        ))}
      </div>
      <div className="turn-table">
        <table>
          <thead>
            <tr>
              <th>Match points</th>
              {e.rounds.map((round, i) => (
                <th key={round.id}>
                  Game {i + 1}
                  <div>{titles[round.game]}</div>
                </th>
              ))}
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {e.players.map(({ id, name }) => (
              <tr key={id} data-won={id === e.champion}>
                <th>{name}</th>
                {e.rounds.map((round) => (
                  <td key={round.id} data-won={gameWinner(e, round) === id}>
                    {number(round.results[id].points)}
                    <div>Score {number(round.results[id].score)}</div>
                  </td>
                ))}
                <td>{number(total(id))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="result-actions">{children}</div>
    </section>
  );
}
