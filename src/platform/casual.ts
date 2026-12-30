import { guest, request, records } from "./guest";
import {
  bestKey,
  casualRecord,
  deviceStats,
  saveDeviceRun,
  type Receipt,
  type Stats,
} from "./runRecord";
export { bestKey, type Stats, type Receipt } from "./runRecord";
import { publish } from "./gameEvents";
export { events } from "./gameEvents";
import { observe } from "./adapters";
import type { GameEvent, GameId, Mode, Metrics, Result } from "./lifecycle";

export type Summary = {
  result: Result<Metrics>;
  receipt: Promise<Receipt>;
  local: Receipt;
};
export const endlessBest = (game: GameId) =>
  Number(records().getItem(bestKey(game, "endless-arcade"))) || 0;
function remember(key: string, best: number) {
  const store = records();
  if (best > Number(store.getItem(key) || 0)) store.setItem(key, String(best));
}
export async function readStats() {
  if (!guest) return deviceStats(localStorage);
  const id = guest.id;
  const stats = await request<Stats>("stats");
  if (guest?.id === id)
    for (const row of stats.records)
      remember(bestKey(row.game, row.mode), row.best);
  return stats;
}
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");

export function casualPlayerId() {
  if (guest) return guest.id;
  const key = "cloudrush.device.id";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const id = "device-" + uid();
  localStorage.setItem(key, id);
  return id;
}
let current: Summary | undefined;
export function summary(game: GameId) {
  return current?.result.config.game === game ? current : undefined;
}
export function track(event: GameEvent<Metrics>) {
  publish(event);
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
  if (
    !playerId ||
    playerId !== casualPlayerId() ||
    current?.result.config.attemptId === attemptId
  )
    return;
  const key = bestKey(game, mode);
  const input = {
    game,
    mode,
    sessionId,
    attemptId,
    playerId,
    score,
    seconds: tick / tickRate,
    metrics,
    reason,
    created: Date.now(),
  };
  const run = casualRecord(input, Number(records().getItem(key)) || 0);
  const local: Receipt = {
    best: run.best,
    newRecord: run.newRecord,
    ap: run.normalizedScore,
    unlocked: [],
  };
  let saved = true;
  try {
    if (!guest) local.unlocked = saveDeviceRun(localStorage, run);
  } catch {
    saved = false;
  }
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
    : saved
      ? Promise.resolve(local)
      : Promise.reject(new Error("Device storage unavailable"));
  // A player can leave the results screen before the request settles.
  receipt
    .then((r) => {
      if (guest?.id === playerId) remember(key, r.best);
    })
    .catch(() => {});
  current = { result, receipt, local };
}
export type Casual = ReturnType<typeof observe>;
export function beginCasual(game: GameId, mode: Mode, seed = 0) {
  return observe(
    game,
    mode,
    { sessionId: uid(), attemptId: uid(), playerId: casualPlayerId() },
    seed,
    track,
  );
}
