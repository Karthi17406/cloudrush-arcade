import type { GameEvent, GameId, Metrics, Mode } from "./lifecycle";

export const events = new EventTarget();
export type PlatformEvent = {
  game: GameId;
  mode: Mode;
  sessionId: string;
  attemptId: string;
  playerId?: string;
  event: GameEvent<Metrics>;
};
// A verified heat uses a challenge simulation. Preserve the original config
// for replay checks and carry its platform mode separately.
export function publish(event: GameEvent<Metrics>, mode?: Mode) {
  const config = event.type === "result" ? event.result.config : event.config;
  const { game, sessionId, attemptId, playerId } = config;
  events.dispatchEvent(
    new CustomEvent<PlatformEvent>("game", {
      detail: {
        game,
        mode: mode ?? config.mode,
        sessionId,
        attemptId,
        playerId,
        event,
      },
    }),
  );
  events.dispatchEvent(new CustomEvent("lifecycle", { detail: event }));
}
