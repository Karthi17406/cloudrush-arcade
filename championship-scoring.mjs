import { HZ } from "./src/cloudfall/engine.ts";
// Immutable v1 snapshots. New calibrations require a new scoring version.
export const v1 = {
  cloudfall: [1500, HZ, "int8-turn-v1"],
  cloudpulse: [1800, 120, "hold-v1"],
  cloudslice: [2500, 120, "flip-v1"],
  skybound: [2000, 60, "direction-actions-v1"],
  "signal-rush": [30, 1000, "slot-ms-v1"],
};
export function scored(config, run) {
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
  const { maximum, benchmark } = scoring ?? { maximum: 1000, benchmark: 1500 };
  return {
    ...run,
    tie,
    points: Math.round(maximum * Math.max(0, Math.min(1, score / benchmark))),
  };
}
