import { createSession } from "./session";
import { modes, rate } from "./arcadeRules";
import type { GameId, Mode, Metrics, Listener, Reason } from "./lifecycle";
import type { Run as Slice } from "../slice/engine";
import type { Run as Fall } from "../cloudfall/engine";
import type { Wave } from "../pulse/wave";
import type { P } from "../game";

type CasualRun = Pick<
  ReturnType<typeof createSession<Metrics>>,
  "config" | "start" | "pause" | "resume" | "dispose" | "phase" | "result"
> & {
  advance(sample: Sample): void;
  finish(
    sample: Sample,
    reason: Reason,
    samples?: number,
  ): import("./lifecycle").Result<Metrics> | undefined;
  restart(id: string): CasualRun;
};
export type Sample = { tick: number; score: number; metrics: Metrics };
export const adapters = {
  cloudpulse: (s: Wave) => ({
    tick: s.ticks,
    score: s.score,
    metrics: {
      gates: s.gates,
      fragments: s.fragments,
      near: s.near,
      combo: s.highest,
      metres: Math.floor(s.x / 10),
    },
  }),
  cloudslice: (s: Slice) => ({
    tick: s.tick,
    score: s.score,
    metrics: {
      slices: s.sliced,
      metres: Math.max(0, Math.floor(s.x)),
      combo: s.best,
      coins: s.coins,
    },
  }),
  cloudfall: (s: Fall) => ({
    tick: s.tick,
    score: s.score,
    metrics: { decks: s.cleared, rings: s.rings, maxChain: s.highest },
  }),
  skybound: (p: P, t: number, score: number, summits = 0, crystals = 0) => ({
    tick: Math.max(0, Math.round(t * 60)),
    score,
    metrics: {
      metres: Math.floor(p.peak + 84 * summits),
      crystals: crystals + p.crystals,
      falls: p.falls,
      summits: summits + Number(!!p.finish),
    },
  }),
  "signal-rush": (elapsed: number, hits: number, misses: number) => ({
    tick: Math.round(elapsed),
    score: hits,
    metrics: {
      hits,
      misses,
      accuracy: Math.round((100 * hits) / Math.max(1, hits + misses)),
    },
  }),
};

// Observe native engine snapshots. No second simulation or timer runs here.
export function observe(
  game: GameId,
  mode: Mode,
  ids: { sessionId: string; attemptId: string; playerId?: string },
  seed: number,
  listen?: Listener<Metrics>,
) {
  if (!modes[game].includes(mode)) throw Error("Unsupported casual mode");
  const tickRate = rate(game);
  const inputFormat =
    game === "skybound" && mode === "challenge"
      ? "snapshot-10hz-v1"
      : mode === "practice"
        ? "none"
        : game === "cloudfall"
          ? "int8-turn-v1"
          : game === "cloudpulse" || game === "cloudslice"
            ? "bit-v1"
            : "none";
  const session = createSession<Metrics>(
    {
      ...ids,
      game,
      mode,
      seed,
      tickRate,
      inputFormat,
      engineVersion: "1",
      rulesVersion: "1",
      durationTicks:
        mode === "challenge" || mode === "team"
          ? tickRate * (game === "signal-rush" ? 15 : 60)
          : null,
      allowPause:
        game === "cloudslice" ||
        (game === "skybound" && mode !== "team") ||
        mode === "practice",
      allowRetirement:
        game === "cloudpulse" ||
        (game === "cloudfall" && mode === "endless-arcade"),
    },
    listen,
  );
  return bind(session);
  function bind(session: ReturnType<typeof createSession<Metrics>>): CasualRun {
    return {
      config: session.config,
      start: session.start,
      pause: session.pause,
      resume: session.resume,
      dispose: session.dispose,
      get phase() {
        return session.phase;
      },
      get result() {
        return session.result;
      },
      advance({ tick, score, metrics }: Sample) {
        session.progress(tick, score, () => metrics);
      },
      finish(
        { tick, score, metrics }: Sample,
        reason: Reason,
        samples?: number,
      ) {
        return session.finish(
          reason,
          tick,
          score,
          metrics,
          samples ??
            (inputFormat === "none"
              ? 0
              : tick + Number(game === "cloudfall" && reason === "retired")),
        );
      },
      restart(attemptId: string) {
        return bind(session.restart(attemptId));
      },
    };
  }
}
