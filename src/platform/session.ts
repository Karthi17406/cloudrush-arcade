import type {
  Config,
  Listener,
  Metrics,
  Phase,
  Reason,
  Result,
  Snapshot,
} from "./lifecycle";

// Initialization freezes one attempt. A retry gets a separate controller so
// delayed calls on the old one cannot advance or finalize its successor.
export function createSession<M extends Metrics>(
  options: Config,
  listen?: Listener<M>,
) {
  return initialize(options, listen, new Set([options.attemptId]));
}
function initialize<M extends Metrics>(
  options: Config,
  listen: Listener<M> | undefined,
  attempts: Set<string>,
) {
  if (
    !options.attemptId.trim() ||
    !options.sessionId.trim() ||
    !Number.isSafeInteger(options.seed) ||
    !Number.isSafeInteger(options.tickRate) ||
    options.tickRate < 1 ||
    (options.durationTicks !== null &&
      (!Number.isSafeInteger(options.durationTicks) ||
        options.durationTicks < 1))
  )
    throw Error("Invalid session configuration");
  const config = Object.freeze({ ...options });
  let phase: Phase = "ready",
    result: Result<M> | undefined,
    lastTick = -1;
  const interval = Math.ceil(config.tickRate / 10);
  function transition(next: Phase) {
    phase = next;
    listen?.({ type: "phase", phase, config });
  }
  function requirePhase(expected: Phase) {
    if (phase !== expected)
      throw Error("Expected " + expected + ", got " + phase);
  }
  function snapshot(tick: number, score: number, metrics: M): Snapshot<M> {
    return Object.freeze({
      tick,
      score,
      metrics: Object.freeze({ ...metrics }),
    });
  }

  transition("ready");
  return {
    config,
    get phase() {
      return phase;
    },
    get result() {
      return result;
    },
    start() {
      requirePhase("ready");
      transition("running");
    },
    pause() {
      requirePhase("running");
      if (!config.allowPause) throw Error("Pause disabled");
      transition("paused");
    },
    resume() {
      requirePhase("paused");
      transition("running");
    },
    progress(tick: number, score: number, metrics: () => M) {
      if (phase !== "running" || (lastTick >= 0 && tick - lastTick < interval))
        return;
      lastTick = tick;
      listen?.({
        type: "progress",
        config,
        snapshot: snapshot(tick, score, metrics()),
      });
    },
    finish(
      reason: Reason,
      tick: number,
      score: number,
      metrics: M,
      samples: number,
    ) {
      if (phase === "disposed" || result) return result;
      requirePhase("running");
      if (reason === "retired" && !config.allowRetirement)
        throw Error("Retirement disabled");
      result = Object.freeze({
        ...snapshot(tick, score, metrics),
        config,
        reason,
        verification: "unverified",
        replay: Object.freeze({
          attemptId: config.attemptId,
          format: config.inputFormat,
          samples,
        }),
      });
      transition("terminal");
      listen?.({ type: "result", result });
      return result;
    },
    restart(attemptId: string) {
      if (phase === "disposed" || !attemptId.trim() || attempts.has(attemptId))
        throw Error("Invalid retry");
      attempts.add(attemptId);
      const listener = listen;
      this.dispose();
      return initialize<M>({ ...config, attemptId }, listener, attempts);
    },
    dispose() {
      if (phase === "disposed") return;
      transition("disposed");
      listen = undefined;
    },
  };
}
