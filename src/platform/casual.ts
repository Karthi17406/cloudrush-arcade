import { guest, request, records } from "./guest";
import { points } from "./arcadeRules";
import { observe } from "./adapters";
import type { GameEvent, GameId, Mode, Metrics, Result } from "./lifecycle";

type Receipt = { best: number; ap: number; unlocked: string[] };
export type Summary = {
  result: Result<Metrics>;
  receipt: Promise<Receipt>;
  local: Receipt;
};
export type Stats = {
  totals: { played: number; seconds: number; ap: number };
  records: { game: GameId; mode: Mode; best: number; played: number }[];
  history: {
    game: GameId;
    mode: Mode;
    score: number;
    seconds: number;
    metrics: Metrics;
    ap: number;
    created: number;
    reason: string;
  }[];
  awards: string[];
};
export const readStats = () => request<Stats>("stats");
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
export const events = new EventTarget();
export const bestKey = (game: GameId, mode: Mode) =>
  "arcade.best." + game + "." + mode;
let current: Summary | undefined;
export function summary(game: GameId) {
  return current?.result.config.game === game ? current : undefined;
}
export function track(event: GameEvent<Metrics>) {
  events.dispatchEvent(new CustomEvent("lifecycle", { detail: event }));
  if (event.type === "phase" && event.phase === "ready") current = undefined;
  if (event.type !== "result") return;
  const result = event.result;
  const {
    config: { game, mode, sessionId, attemptId, playerId, tickRate },
    score,
    tick,
    metrics,
    reason,
  } = result;
  if (playerId !== guest?.id || current?.result.config.attemptId === attemptId)
    return;
  const key = bestKey(game, mode);
  const best = Math.max(score, Number(records().getItem(key) || 0));
  records().setItem(key, String(best));
  const local = {
    best,
    ap: points(
      game,
      mode,
      score,
      tick / tickRate,
      metrics,
      reason === "completed",
    ),
    unlocked: [],
  };
  const receipt = guest
    ? request<Receipt>("runs", {
        game,
        mode,
        session: sessionId,
        attempt: attemptId,
        player: playerId,
        score,
        tick,
        metrics,
        reason,
      })
    : Promise.resolve(local);
  // A player can leave the results screen before the request settles.
  receipt.catch(() => {});
  current = { result, receipt, local };
}
export type Casual = ReturnType<typeof observe>;
export function beginCasual(game: GameId, mode: Mode, seed = 0) {
  return observe(
    game,
    mode,
    { sessionId: uid(), attemptId: uid(), playerId: guest?.id },
    seed,
    track,
  );
}
