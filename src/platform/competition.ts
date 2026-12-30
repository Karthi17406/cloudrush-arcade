import {
  createRun as createFall,
  step as fallStep,
} from "../cloudfall/engine.ts";
import { newWave, advance } from "../pulse/wave.ts";
import { createRun, step as flip } from "../slice/engine.ts";
import { physics, player, step, score, rocks, type Input } from "../game.ts";
import { rockfall } from "../rockfall.ts";
import type { GameId, Metrics } from "./lifecycle.ts";

export const officialRules: Record<GameId, string> = {
  cloudfall: "Drag or use A/D. Reach the core. Equal scores favor fewer ticks.",
  cloudpulse:
    "Hold to rise, release to dive. Survive the fixed course. Longer survival breaks ties.",
  cloudslice:
    "Tap to flip. The clock runs even at rest. No pause or retry. Longer survival breaks ties.",
  skybound:
    "Climb with ↑. Dodge rocks. Separate pickups, no rescues. Equal scores favor faster summits, then survival.",
  "signal-rush":
    "Tap the lit tile once per second. +2 per hit, −1 per error. Ties favor fewer errors, then quicker hits.",
};
export type OfficialConfig = {
  game: GameId;
  seed: number;
  tickRate: number;
  durationTicks: number;
  targets?: number[];
};
export type Outcome = {
  score: number;
  tick: number;
  reason: string;
  metrics: Metrics;
};
// Direction in degrees or 360 for idle. Four discrete actions, no client poses.
export function encodeMove(k: Input) {
  const angle =
    k.x || k.z
      ? (Math.round((Math.atan2(k.z, k.x) * 180) / Math.PI) + 360) % 360
      : 360;
  return angle + 512 * (+k.e + 2 * +k.j + 4 * +k.s + 8 * +k.f);
}
function decodeMove(value: number): Input {
  const angle = value % 512,
    flags = value >> 9,
    r = (angle * Math.PI) / 180;
  return {
    x: angle === 360 || angle === 90 || angle === 270 ? 0 : Math.cos(r),
    z: angle === 360 || angle === 0 || angle === 180 ? 0 : Math.sin(r),
    e: !!(flags & 1),
    j: !!(flags & 2),
    s: !!(flags & 4),
    f: !!(flags & 8),
    r: false,
  };
}
export function legalSample(game: GameId, value: number) {
  if (game === "cloudfall")
    return Number.isInteger(value) && Math.abs(value) <= 127;
  return (
    Number.isInteger(value) &&
    value >= 0 &&
    (game === "skybound" ? value < 8192 && value % 512 <= 360 : value <= 1)
  );
}
// Rapier is only used for queries against the same static mountain.
let terrain: ReturnType<typeof physics> | undefined;
export function simulation(config: OfficialConfig) {
  const { game, seed, durationTicks } = config;
  const fall = game === "cloudfall" ? createFall("challenge", seed) : null;
  const pulse = game === "cloudpulse" ? newWave() : null;
  const slice = game === "cloudslice" ? createRun(seed) : null;
  const sky =
    game === "skybound"
      ? {
          p: player(),
          taken: [] as number[],
          stream: rockfall(seed, rocks),
          env: (terrain ??= physics()),
        }
      : null;
  let tick = 0,
    reason = "";
  function apply(value: number) {
    if (reason || !legalSample(game, value))
      throw Error("Invalid competition input");
    tick++;
    if (fall) {
      fallStep(fall, value);
      if (fall.end) reason = fall.end;
    } else if (pulse) {
      advance(pulse, !!value);
      if (pulse.dead) reason = "crash";
    } else if (slice) {
      flip(slice, !!value);
      if (slice.dead) reason = slice.dead;
    } else if (sky) {
      step(
        sky.p,
        decodeMove(value),
        1 / 60,
        sky.env,
        tick / 60,
        sky.taken,
        sky.stream,
      );
      if (sky.p.finish) reason = "summit";
      else if (sky.p.out) reason = "rock";
    } else throw Error("Unsupported simulation");
    if (!reason && tick === durationTicks) reason = "deadline";
  }
  function snapshot(): Outcome {
    if (fall)
      return {
        score: fall.score,
        tick,
        reason,
        metrics: {
          decks: fall.cleared,
          rings: fall.rings,
          chain: fall.highest,
        },
      };
    if (pulse)
      return {
        score: pulse.score,
        tick,
        reason,
        metrics: {
          metres: Math.floor(pulse.x / 10),
          fragments: pulse.fragments,
          gates: pulse.gates,
        },
      };
    if (slice)
      return {
        score: slice.score,
        tick,
        reason,
        metrics: {
          metres: Math.floor(slice.x),
          slices: slice.sliced,
          combo: slice.best,
        },
      };
    if (!sky) throw Error("No mountain");
    return {
      score: score(sky.p),
      tick,
      reason,
      metrics: {
        metres: Math.floor(sky.p.peak * 10) / 10,
        crystals: sky.p.crystals,
        falls: sky.p.falls,
      },
    };
  }
  return {
    fall,
    pulse,
    slice,
    sky,
    apply,
    snapshot,
    get tick() {
      return tick;
    },
    get done() {
      return !!reason;
    },
  };
}
export type Tap = { ms: number; cell: number };
export function signalScore(targets: number[], taps: Tap[]): Outcome {
  let hits = 0,
    total = 0;
  for (const { ms, cell } of taps)
    if (targets[Math.floor(ms / 1000)] === cell) {
      hits++;
      total += ms % 1000;
    }
  const wrong = taps.length - hits;
  return {
    tick: targets.length * 1000,
    score: Math.max(0, hits * 2 - wrong),
    reason: "deadline",
    metrics: {
      hits,
      wrong,
      missed: targets.length - taps.length,
      accuracy: Math.round((hits * 100) / targets.length),
      reactionMs: hits ? Math.round(total / hits) : 0,
    },
  };
}
