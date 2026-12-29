import type { GameId, Metrics, Mode } from "./lifecycle.ts";

export const titles: Record<GameId, string> = {
  skybound: "Skybound",
  "signal-rush": "Signal Rush",
  cloudfall: "Cloudfall",
  cloudpulse: "CloudPulse",
  cloudslice: "CloudSlice",
};
export const modes: Record<GameId, Mode[]> = {
  skybound: ["challenge", "endless-arcade", "practice", "team"],
  "signal-rush": ["challenge", "endless-arcade"],
  cloudfall: ["challenge", "endless-arcade", "practice"],
  cloudpulse: ["endless-arcade", "practice"],
  cloudslice: ["endless-arcade"],
};
export const rate = (game: GameId) =>
  game === "skybound" ? 60 : game === "signal-rush" ? 1000 : 120;
export const label = (mode: Mode) =>
  mode === "endless-arcade" ? "Endless" : mode[0].toUpperCase() + mode.slice(1);
export const reactionWindow = (hits: number) => Math.max(350, 1800 - 40 * hits);
export const stormLine = (lap: number, seconds: number) =>
  (seconds - 6) * Math.min(1.88, 1.6 + lap * 0.05);

// Tunable casual v1 benchmarks. Legacy public boards keep their original AP.
export const benchmarks = {
  skybound: { score: 2000, time: 60, bonus: "metres", target: 84 },
  "signal-rush": { score: 25, time: 15, bonus: "accuracy", target: 100 },
  cloudfall: { score: 1500, time: 60, bonus: "rings", target: 12 },
  cloudpulse: { score: 3000, time: 120, bonus: "fragments", target: 20 },
  cloudslice: { score: 2500, time: 90, bonus: "slices", target: 35 },
};
export function points(
  game: GameId,
  mode: Mode,
  score: number,
  seconds: number,
  metrics: Metrics,
  completed: boolean,
) {
  if (mode === "practice" || score <= 0) return 0;
  const b = benchmarks[game];
  const skill = Math.min(1, (metrics[b.bonus] || 0) / b.target);
  const base =
    650 * Math.min(2, score / b.score) +
    150 * Math.min(1, seconds / b.time) +
    200 * skill;
  const participation =
    game === "signal-rush"
      ? Math.min(1, score / 10)
      : game === "cloudslice"
        ? Math.min(1, (metrics.metres || 0) / 30)
        : 1;
  return Math.round(participation * base) + (completed ? 100 : 0);
}
export function achievements(
  first: boolean,
  record: boolean,
  games: number,
  mode: Mode,
  seconds: number,
  game: GameId,
  metrics: Metrics,
) {
  return [
    first && "First Game",
    record && "Personal Record",
    mode === "endless-arcade" && seconds >= 60 && "Survival Specialist",
    game === "signal-rush" &&
      metrics.hits >= 10 &&
      metrics.misses === 0 &&
      "Precision Master",
    games === 5 && "Five-Game Explorer",
  ].filter((a): a is string => !!a);
}
