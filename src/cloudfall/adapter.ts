import { createRun, HZ, LIMIT, SEED, step, type Run } from "./engine";
import type { Config, Lifecycle, Listener } from "../platform/lifecycle";
import { createSession } from "../platform/session";

export type CloudfallMetrics = {
  decks: number;
  rings: number;
  maxChain: number;
  bounces: number;
  shieldSaves: number;
};
interface Challenge extends Lifecycle<number, CloudfallMetrics> {
  readonly run: Run;
  replayInputs(): Int8Array<ArrayBuffer>;
  restart(attemptId: string): Challenge;
}
export function challengeConfig(
  ids: Pick<Config, "sessionId" | "attemptId" | "playerId">,
): Config {
  return {
    ...ids,
    game: "cloudfall",
    mode: "challenge",
    seed: SEED,
    tickRate: HZ,
    durationTicks: LIMIT,
    rulesVersion: "1",
    engineVersion: "1",
    allowPause: false,
    allowRetirement: false,
    inputFormat: "int8-turn-v1",
  };
}

export function initializeChallenge(
  config: Config,
  listen?: Listener<CloudfallMetrics>,
): Challenge {
  const expected = challengeConfig(config);
  for (const key of Object.keys(expected) as (keyof Config)[])
    if (config[key] !== expected[key])
      throw Error("Unsupported Cloudfall " + key);
  return bind(createSession<CloudfallMetrics>(config, listen));
}
function bind(
  session: ReturnType<typeof createSession<CloudfallMetrics>>,
): Challenge {
  const run = createRun("challenge", session.config.seed);
  const inputs = new Int8Array(LIMIT);
  let bounces = 0,
    shieldSaves = 0;
  const metrics = () => ({
    decks: run.cleared,
    rings: run.rings,
    maxChain: run.highest,
    bounces,
    shieldSaves,
  });
  return {
    config: session.config,
    run,
    get phase() {
      return session.phase;
    },
    get result() {
      return session.result;
    },
    start: session.start,
    pause: session.pause,
    resume: session.resume,
    restart(id) {
      return bind(session.restart(id));
    },
    dispose: session.dispose,
    replayInputs() {
      return inputs.slice(0, run.tick);
    },
    advance(turn) {
      if (session.phase !== "running") return;
      if (!Number.isInteger(turn) || Math.abs(turn) > 127)
        throw Error("Invalid challenge input");
      inputs[run.tick] = turn;
      const cue = run.cue;
      run.cue = (event, points) => {
        if (event === "bounce") bounces++;
        if (event === "block") shieldSaves++;
        cue(event, points);
      };
      try {
        step(run, turn);
      } finally {
        run.cue = cue;
      }
      if (run.end) {
        const reason =
          run.end === "win"
            ? "completed"
            : run.end === "fatal"
              ? "eliminated"
              : "deadline";
        session.finish(reason, run.tick, run.score, metrics(), run.tick);
      } else session.progress(run.tick, run.score, metrics);
    },
  };
}
