import { randomUUID } from "node:crypto";
import { competitionRules } from "./competition.mjs";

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
  t.queue = t.field.flatMap((id) => games.map((game) => ({ id, game })));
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
  if (t.queue.length) return next(e, now);
  e.rounds.push(...t.rows);
  if (e.size === 2) return finishMatch(e);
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
