import { randomUUID } from "node:crypto";
import { competitionRules } from "./competition.mjs";

// How long both players see a finished game before the next screen.
export const INTERMISSION = 7000;
const FINAL_REVEAL = 5000;
// An absent player gets this long to return before their turn starts anyway.
const RETURN_GRACE = 30000;
export const rulesFor = (e) => e.draw?.[e.turn?.game ?? e.rounds.length];
export function startTurns(e, now) {
  const ids = e.players.map((p) => p.id);
  const seconds = Math.min(
    60,
    Math.max(5, Math.floor(Number(process.env.TURN_SECONDS) || 60)),
  );
  e.draw = e.draw.slice(0, e.size === 2 ? 3 : Math.log2(e.size));
  for (const config of e.draw) {
    config.turnBased = true;
    config.durationTicks = Math.min(
      config.durationTicks,
      seconds * config.tickRate,
    );
    if (config.targets)
      config.targets = config.targets.slice(0, config.durationTicks / 1000);
  }
  e.turn = { field: ids, eliminated: [], level: 0, seconds, count: 0 };
  schedule(e, now);
}
function schedule(e, now, tie = false) {
  const t = e.turn;
  const cumulative = e.size === 2 && !tie;
  const games = cumulative ? [0, 1, 2] : [tie ? e.draw.length - 1 : t.level];
  // Everyone completes a game before the next one starts.
  t.queue = games.flatMap((game) => t.field.map((id) => ({ id, game })));
  t.tie = tie;
  t.rows = games.map((game) => ({
    id: randomUUID(),
    game: e.draw[game].game,
    level: t.level,
    tie,
    ids: t.field,
    results: {},
    winners: [],
  }));
  next(e, now);
}
function next(e, now) {
  const t = e.turn,
    { id, game } = t.queue.shift();
  t.game = game;
  t.active = id;
  t.count++;
  t.next = t.queue[0]?.id;
  const reveal = now + 3900;
  e.current = {
    id: randomUUID(),
    ids: [id],
    attempts: { [id]: randomUUID() },
    ready: [id],
    results: {},
    live: {},
    reveal,
    start: reveal + 3000,
  };
  e.phase = "reveal";
  e.rev++;
}
// Hold both players on the results of the game they just completed. A single
// server timestamp starts the next game, so clients never advance on their own.
export function intermission(e, now) {
  e.current = null;
  e.nextAt = now + INTERMISSION;
  e.phase = "break";
  e.rev++;
}
export function resumeTurns(e, now, everyoneOnline) {
  if (now < e.nextAt || (!everyoneOnline && now < e.nextAt + RETURN_GRACE))
    return;
  delete e.nextAt;
  next(e, now);
}
// The match result is final here. Clients show the last game until resultsAt.
export function holdFinalGame(e, now) {
  e.resultsAt = now + FINAL_REVEAL;
}
// True once every player has a result for the game of the active turn.
export function gameComplete(e) {
  const t = e.turn;
  return (
    e.size === 2 &&
    !t.tie &&
    t.field.every((id) => t.rows[t.game].results[id] || e.current.results[id])
  );
}
// A two-seat match ends on the sixth accepted result, before bracket seeding.
export function finishMatch(e) {
  const t = e.turn;
  e.standing = t.field
    .map((id) => {
      const points = e.rounds.map((r) => r.results[id].points);
      return { id, points, total: points.reduce((a, b) => a + b, 0) };
    })
    .sort((a, b) => b.total - a.total);
  const [first, second] = e.standing;
  e.isDraw = first.total === second.total;
  if (!e.isDraw) {
    e.champion = first.id;
    t.field = [first.id];
    t.eliminated = [second.id];
    for (const r of e.rounds) r.winners = [first.id];
  }
  t.rows = [];
  delete t.active;
  e.current = null;
  e.phase = "podium";
  e.rev++;
}

export function finishTurn(e, now) {
  if (!e.current?.results[e.turn.active]) return;
  const t = e.turn,
    id = t.active;
  const row = t.rows[e.size === 2 && !t.tie ? t.game : 0];
  row.results[id] = e.current.results[id];
  // Publish each two-player game as soon as both results are in.
  if (e.size === 2 && !t.tie)
    e.rounds = t.rows.filter((x) => t.field.every((pid) => x.results[pid]));
  if (t.queue.length) {
    // Matches saved by an older server may still have both orders in the queue.
    if (gameComplete(e) && t.queue[0].game !== t.game)
      return intermission(e, now);
    return next(e, now);
  }
  if (e.size !== 2 || t.tie) e.rounds.push(...t.rows);
  if (e.size === 2) {
    holdFinalGame(e, now);
    return finishMatch(e);
  }
  const value = (id) => row.results[id].score;
  const compare = (a, b) =>
    value(b) - value(a) ||
    (t.tie ? row.results[a].tie - row.results[b].tie : 0);
  const sorted = [...t.field].sort(compare);
  const slots = t.slots ?? sorted.length / 2;
  // An abandoned tie must not schedule an endless sequence of empty challenges.
  if (t.tie && sorted.every((pid) => row.results[pid].forfeit)) {
    t.rows = [];
    delete t.active;
    e.phase = "podium";
    e.issue = "All tie-break participants forfeited. No champion was awarded.";
    e.current = null;
    e.rev++;
    return;
  }
  if (!compare(sorted[slots - 1], sorted[slots])) {
    const boundary = sorted[slots - 1];
    const above = sorted.filter((x) => compare(x, boundary) < 0);
    t.safe = [...(t.safe ?? []), ...above];
    t.eliminated.unshift(...sorted.filter((x) => compare(x, boundary) > 0));
    t.field = sorted.filter((x) => !compare(x, boundary));
    t.slots = slots - above.length;
    const challenge = competitionRules("signal-rush");
    challenge.targets = challenge.targets.slice(0, Math.min(10, t.seconds));
    challenge.durationTicks = challenge.targets.length * 1000;
    e.draw.push(challenge);
    return schedule(e, now, true);
  }
  t.field = [...(t.safe ?? []), ...sorted.slice(0, slots)];
  t.eliminated.unshift(...sorted.slice(slots));
  for (const r of e.rounds.filter((r) => r.level === t.level))
    r.winners = t.field;
  delete t.safe;
  delete t.slots;
  if (t.field.length > 1) {
    t.level++;
    return schedule(e, now);
  }
  e.champion = t.field[0];
  e.standing = [e.champion, ...t.eliminated].map((id) => {
    const points = e.rounds
      .filter((r) => !r.tie)
      .map((r) => r.results[id]?.points ?? 0);
    return { id, points, total: points.reduce((a, b) => a + b, 0) };
  });
  t.rows = [];
  delete t.active;
  e.phase = "podium";
  e.current = null;
  e.rev++;
}
