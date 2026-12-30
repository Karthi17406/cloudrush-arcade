import {
  roundRules,
  knockout,
  order,
  scored,
  type Score,
} from "./tournament.ts";
import type { GameId } from "./lifecycle.ts";
import type { Outcome } from "./competition.ts";
import { titles } from "./arcadeRules.ts";

export const boothKey = "cloudrush.booth.v1";
export type Seat = { name: string; avatar: number };
export type Player = Seat & { id: string; color: number };
export type Round = {
  ids: string[];
  rules: ReturnType<typeof roundRules>;
  results: Record<string, Score>;
  winners: string[];
};
export type Cup = {
  id: string;
  players: Player[];
  rounds: Round[];
  finished?: number;
};
export type State = {
  revision: string;
  podium?: boolean;
  active?: Cup;
  history: Cup[];
};
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
export const stage = (n: number) =>
  n === 8 ? "Quarterfinals" : n === 4 ? "Semifinals" : "Final";
// Keep recovery data separate from the device passport and reject unusable snapshots.
function usable(cup: Cup) {
  if (
    !cup ||
    !Array.isArray(cup.players) ||
    ![2, 4, 8].includes(cup.players.length) ||
    !Array.isArray(cup.rounds)
  )
    return false;
  const ids = new Set(cup.players.map((p) => p.id));
  if (ids.size !== cup.players.length) return false;
  return cup.rounds.every(
    (r, i) =>
      Array.isArray(r.ids) &&
      r.ids.length === cup.players.length / 2 ** i &&
      r.ids.every((id) => ids.has(id)) &&
      Array.isArray(r.winners) &&
      r.winners.every((id) => r.ids.includes(id)) &&
      r.results &&
      r.rules &&
      Object.hasOwn(titles, r.rules.game),
  );
}
export function readBooth(store: Storage): State {
  const raw = store.getItem(boothKey);
  if (!raw) return { revision: "", history: [] };
  const data = JSON.parse(raw);
  if (
    !data ||
    !Array.isArray(data.history) ||
    typeof data.revision !== "string" ||
    (data.active && !usable(data.active)) ||
    data.history.some(
      (c: Cup) =>
        !usable(c) || !c.finished || c.rounds.at(-1)?.winners.length !== 1,
    )
  )
    throw Error("Cannot read the local tournament");
  return data;
}
export function saveBooth(
  store: Storage,
  previous: State,
  active?: Cup,
): State {
  if (readBooth(store).revision !== previous.revision)
    throw Error("This tournament changed in another tab. Reload to continue.");
  const done = active?.finished;
  const next = {
    revision: uid(),
    podium: !!done,
    active: done ? undefined : active,
    history:
      active && done
        ? [active, ...previous.history].slice(0, 20)
        : previous.history,
  };
  store.setItem(boothKey, JSON.stringify(next));
  return next;
}
export function createCup(seats: Seat[]): Cup {
  const used = new Set<string>();
  if (![2, 4, 8].includes(seats.length))
    throw Error("Choose 2, 4 or 8 players");
  const players = seats.map(({ name, avatar }, i) => {
    name = name.trim();
    const key = name.normalize("NFKC").toLowerCase();
    if (!name || name.length > 16 || used.has(key))
      throw Error("Give each player a distinct name");
    if (!Number.isInteger(avatar) || avatar < 0 || avatar > 3)
      throw Error("Choose an avatar");
    used.add(key);
    return { name, avatar, color: i % 6, id: uid() };
  });
  // Random bracket order also determines priority for a perfect tie.
  for (let i = players.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [players[i], players[j]] = [players[j], players[i]];
  }
  return { id: uid(), players, rounds: [] };
}
export function drawRound(cup: Cup): Cup {
  const last = cup.rounds.at(-1);
  if (cup.finished || (last && !last.winners.length))
    throw Error("Round already drawn");
  const ids = last?.winners ?? cup.players.map((p) => p.id);
  const pool = (Object.keys(titles) as GameId[]).filter(
    (g) => !cup.rounds.some((r) => r.rules.game === g),
  );
  const game = pool[Math.floor(Math.random() * pool.length)];
  const rules = roundRules(game, 1 + Math.floor(Math.random() * 2147483646));
  return {
    ...cup,
    rounds: [...cup.rounds, { ids, rules, results: {}, winners: [] }],
  };
}
export function currentId(r: Round) {
  return r.ids.find((id) => !r.results[id]);
}
export function recordTurn(cup: Cup, playerId: string, run: Outcome): Cup {
  const last = cup.rounds.at(-1);
  if (!last || cup.finished || playerId !== currentId(last))
    throw Error("Turn already closed");
  if (
    !Number.isSafeInteger(run.score) ||
    run.score < 0 ||
    !Number.isInteger(run.tick) ||
    run.tick < 0 ||
    run.tick > last.rules.durationTicks
  )
    throw Error("Invalid game result");
  const r = {
    ...last,
    results: { ...last.results, [playerId]: scored(last.rules, run) },
  };
  if (!currentId(r))
    r.winners = knockout(
      r.ids,
      r.results,
      cup.players.map((p) => p.id),
    );
  return {
    ...cup,
    rounds: [...cup.rounds.slice(0, -1), r],
    finished: r.winners.length === 1 ? Date.now() : undefined,
  };
}
export function ranking(cup: Cup) {
  const priority = cup.players.map((p) => p.id);
  return cup.rounds
    .slice()
    .reverse()
    .flatMap((r) => {
      if (!r.winners.length) return [];
      const losers = r.ids
        .filter((id) => !r.winners.includes(id))
        .sort(
          (a, b) =>
            order(r.results[a], r.results[b]) ||
            priority.indexOf(a) - priority.indexOf(b),
        );
      return r.winners.length === 1 ? [...r.winners, ...losers] : losers;
    });
}
