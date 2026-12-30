import type { GameId, Metrics, Mode } from "./lifecycle.ts";
import { achievements, points } from "./arcadeRules.ts";

export type RunRecord = {
  game: GameId;
  mode: Mode;
  sessionId: string;
  playerId: string;
  attemptId: string;
  score: number;
  seconds: number;
  reason: string;
  metrics: Metrics;
  created: number;
  normalizedScore: number;
  best: number;
  newRecord: boolean;
  verification: "verified" | "unverified";
};
export type Receipt = Pick<RunRecord, "best" | "newRecord"> & {
  ap: number;
  unlocked: string[];
};
export type Stats = {
  totals: { played: number; seconds: number; ap: number };
  records: { game: GameId; mode: Mode; best: number; played: number }[];
  history: RunRecord[];
  verified: RunRecord[];
  awards: string[];
};
export const historyKey = "cloudrush.device.v1";
export const bestKey = (game: GameId, mode: Mode) =>
  "arcade.best." + game + "." + mode;
type Store = Pick<Storage, "getItem" | "setItem">;

export function deviceStats(store: Store): Stats {
  const raw = store.getItem(historyKey);
  if (raw) {
    try {
      const stats = JSON.parse(raw);
      if (
        Number.isSafeInteger(stats?.totals?.played) &&
        [stats.records, stats.history, stats.awards].every(Array.isArray)
      )
        return { ...stats, verified: [] };
    } catch {
      /* Ignore invalid browser data, never import it into a profile. */
    }
  }
  return {
    totals: { played: 0, seconds: 0, ap: 0 },
    records: [],
    history: [],
    awards: [],
    verified: [],
  };
}

type RunInput = Omit<
  RunRecord,
  "normalizedScore" | "best" | "newRecord" | "verification"
>;
export function casualRecord(input: RunInput, previous: number): RunRecord {
  const { game, mode, score, seconds, metrics, reason } = input;
  return {
    ...input,
    verification: "unverified",
    normalizedScore: points(
      game,
      mode,
      score,
      seconds,
      metrics,
      reason === "completed",
    ),
    best: Math.max(previous, score),
    newRecord: score > previous,
  };
}
export function saveDeviceRun(store: Store, run: RunRecord) {
  const stats = deviceStats(store);
  const { game, mode, seconds, metrics } = run;
  const row = stats.records.find((r) => r.game === game && r.mode === mode);
  if (stats.history.some((r) => r.attemptId === run.attemptId))
    return [] as string[];
  if (row) {
    row.played++;
    row.best = run.best;
  } else stats.records.push({ game, mode, best: run.best, played: 1 });
  stats.totals.played++;
  stats.totals.seconds += seconds;
  stats.totals.ap += run.normalizedScore;
  const unlocked = achievements(
    stats.totals.played === 1,
    run.newRecord,
    new Set(stats.records.map((r) => r.game)).size,
    mode,
    seconds,
    game,
    metrics,
  ).filter((a) => !stats.awards.includes(a));
  stats.awards.push(...unlocked);
  stats.history = [run, ...stats.history].slice(0, 15);
  store.setItem(historyKey, JSON.stringify(stats));
  store.setItem(bestKey(game, mode), String(run.best));
  return unlocked;
}
