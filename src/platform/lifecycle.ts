export type GameId =
  "skybound" | "signal-rush" | "cloudfall" | "cloudpulse" | "cloudslice";
export type Mode =
  | "team"
  | "challenge"
  | "endless-arcade"
  | "championship"
  | "rival-arena"
  | "exhibition"
  | "practice";
export type Config = Readonly<{
  game: GameId;
  mode: Mode;
  sessionId: string;
  attemptId: string;
  playerId?: string;
  seed: number;
  tickRate: number;
  durationTicks: number | null;
  rulesVersion: string;
  engineVersion: string;
  allowPause: boolean;
  allowRetirement: boolean;
  inputFormat: string;
}>;
export type Reason =
  | "eliminated"
  | "completed"
  | "deadline"
  | "retired"
  | "disconnected"
  | "disqualified"
  | "void";
export type Phase = "ready" | "running" | "paused" | "terminal" | "disposed";
export type Metrics = Record<string, number>;
export type Snapshot<M extends Metrics> = Readonly<{
  tick: number;
  score: number;
  metrics: Readonly<M>;
}>;
export type Result<M extends Metrics> = Snapshot<M> &
  Readonly<{
    config: Config;
    reason: Reason;
    verification: "unverified";
    replay: Readonly<{ attemptId: string; format: string; samples: number }>;
  }>;
export type GameEvent<M extends Metrics> =
  | { type: "phase"; phase: Phase; config: Config }
  | { type: "progress"; snapshot: Snapshot<M>; config: Config }
  | { type: "result"; result: Result<M> };
export type Listener<M extends Metrics> = (event: GameEvent<M>) => void;
export interface Lifecycle<Input, M extends Metrics> {
  readonly config: Config;
  readonly phase: Phase;
  readonly result: Result<M> | undefined;
  start(): void;
  pause(): void;
  resume(): void;
  advance(input: Input): void;
  restart(attemptId: string): Lifecycle<Input, M>;
  dispose(): void;
}
