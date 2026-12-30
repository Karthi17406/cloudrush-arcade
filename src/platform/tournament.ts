import type { Outcome } from "./competition.ts";
import type { GameId } from "./lifecycle.ts";
import { HZ, SEED, LIMIT } from "../cloudfall/engine.ts";

// Immutable v1 snapshots. New calibrations require a new scoring version.
export const v1: Record<GameId, [number, number, string]> = {
  cloudfall: [1500, HZ, "int8-turn-v1"],
  cloudpulse: [1800, 120, "hold-v1"],
  cloudslice: [2500, 120, "flip-v1"],
  skybound: [2000, 60, "direction-actions-v1"],
  "signal-rush": [30, 1000, "slot-ms-v1"],
};
export function normalizedPoints(
  score: number,
  scoring = { maximum: 1000, benchmark: 1500 },
) {
  return Math.round(
    scoring.maximum * Math.max(0, Math.min(1, score / scoring.benchmark)),
  );
}
export function scored(
  config: {
    game: GameId;
    durationTicks: number;
    scoring?: { maximum: number; benchmark: number };
  },
  run: Outcome,
) {
  const { game, scoring } = config;
  const { score, tick, reason, metrics } = run;
  const tie =
    game === "signal-rush"
      ? metrics.wrong * 10000 + (metrics.reactionMs || 1000)
      : game === "cloudfall"
        ? tick
        : game === "skybound" && reason === "summit"
          ? tick - config.durationTicks * 2 - 1
          : -tick;
  return {
    ...run,
    tie,
    points: normalizedPoints(score, scoring),
  };
}
// Store both the seed and the exact sequence so historic heats remain replayable.
export function targetSequence(seed: number) {
  let state = seed;
  const draw = (n: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state * n) / 4294967296);
  };
  const cells = [draw(9)];
  while (cells.length < 15) cells.push((cells.at(-1)! + 1 + draw(8)) % 9);
  return cells;
}
export function roundRules(game: GameId, randomSeed: number) {
  const [benchmark, tickRate, inputFormat] = v1[game];
  const seed =
    game === "cloudfall" ? SEED : game === "cloudpulse" ? 0 : randomSeed;
  const config = {
    game,
    mode: "challenge" as const,
    seed,
    tickRate,
    durationTicks:
      game === "cloudfall"
        ? LIMIT
        : tickRate * (game === "signal-rush" ? 15 : 60),
    rulesVersion: "1",
    engineVersion: "1",
    inputFormat,
    allowPause: false,
    allowRetirement: false,
    scoring: { version: 1, benchmark, maximum: 1000 },
    ...(game === "signal-rush" ? { targets: targetSequence(seed) } : {}),
  };
  return config;
}

export type Score = ReturnType<typeof scored>;
export function order(a: Score, b: Score) {
  return b.score - a.score || a.tie - b.tie;
}
export function knockout(
  ids: string[],
  results: Record<string, Score>,
  priority: string[],
) {
  const winners: string[] = [];
  for (let i = 0; i < ids.length; i += 2) {
    const a = ids[i],
      b = ids[i + 1];
    const difference =
      order(results[a], results[b]) ||
      priority.indexOf(a) - priority.indexOf(b);
    winners.push(difference < 0 ? a : b);
  }
  return winners;
}
export type Format = "booth" | "online";
export type Series = {
  format: Format;
  players: [string, string];
  bestOf: 1 | 3;
  winners: string[];
};
export function newSeries(
  format: Format,
  players: [string, string],
  bestOf: 1 | 3,
): Series {
  if (!players[0] || !players[1] || players[0] === players[1])
    throw Error("Two distinct players required");
  return { format, players, bestOf, winners: [] };
}
export function recordGame(series: Series, winner: string): Series {
  if (!series.players.includes(winner) || seriesWinner(series))
    throw Error("Invalid series result");
  return { ...series, winners: [...series.winners, winner] };
}
export function rematch(series: Series) {
  if (!seriesWinner(series)) throw Error("Finish the series first");
  return newSeries(
    series.format,
    [series.players[1], series.players[0]],
    series.bestOf,
  );
}
export function seriesWinner(series: Series) {
  return series.players.find(
    (id) => series.winners.filter((w) => w === id).length > series.bestOf / 2,
  );
}
