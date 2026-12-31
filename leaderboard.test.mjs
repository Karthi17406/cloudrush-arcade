import { test, expect, beforeEach, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { arena } from "./arena.mjs";
import { leaderboard } from "./leaderboard.mjs";

let db, file, board;
const open = () => {
  db = new DatabaseSync(file);
  arena(
    db,
    () => {},
    () => 5000,
  );
  board = leaderboard(db, () => 5000);
};
beforeEach(() => {
  file = mkdtempSync(tmpdir() + "/cr-rank-") + "/rank.db";
  open();
});
afterEach(() => db.close());
const guest = (id, name = id) => {
  db.prepare("INSERT INTO guests VALUES(?,?,0,0,?)").run(id, name, "key-" + id);
  return { id, name, avatar: 0, color: 0 };
};
const match = (id, scores, extra = {}) => ({
  phase: "podium",
  rounds: [
    {
      id,
      game: "cloudfall",
      results: Object.fromEntries(
        Object.entries(scores).map(([p, points]) => [p, { points }]),
      ),
      ...extra,
    },
  ],
});
const names = () => board.read().players.map((p) => p.name);

test("an empty leaderboard has no invented players", () => {
  expect(board.read()).toEqual({ total: 0, players: [], me: null });
  const me = guest("a");
  expect(board.read(me).me).toMatchObject({ rank: null, points: 0 });
});

test("totals accumulate, retries are ignored and names follow the profile", () => {
  guest("a");
  guest("b");
  for (let i = 0; i < 3; i++)
    board.recordMatch(match("r1", { a: 400, b: 900 }));
  board.recordMatch(match("r2", { a: 700, b: 0 }));
  expect(board.read().players).toMatchObject([
    { rank: 1, name: "a", points: 1100, rounds: 2 },
    { rank: 2, name: "b", points: 900, rounds: 2 },
  ]);
  db.exec("UPDATE guests SET name='Renamed' WHERE id='a'");
  db.close();
  open();
  expect(names()).toEqual(["Renamed", "b"]);
  expect(JSON.stringify(board.read())).not.toContain('"player"');
});

test("demos, tie-breaks and forfeits add nothing", () => {
  guest("a");
  board.recordMatch({ ...match("r1", { a: 500 }), demo: true });
  board.recordMatch(match("r2", { a: 500 }, { tie: true }));
  const forfeited = match("r3", { a: 0 });
  forfeited.rounds[0].results.a.forfeit = true;
  board.recordMatch(forfeited);
  expect(board.read().total).toBe(0);
});

test("equal totals rank by first to reach, best round, then a fixed order", () => {
  for (const id of ["d", "c", "b", "a"]) guest(id);
  board.recordMatch(match("r1", { d: 600 }), 10);
  board.recordMatch(match("r2", { c: 200 }), 10);
  board.recordMatch(match("r3", { c: 400, b: 600, a: 600 }), 20);
  // A later scoreless round does not cost anyone their place.
  board.recordMatch(match("r4", { d: 0 }), 90);
  expect(names()).toEqual(["d", "a", "b", "c"]);
  expect(board.read().players.map((p) => p.rank)).toEqual([1, 2, 3, 4]);
});

test("a player outside the top ten still sees their own position", () => {
  const scores = {};
  let last;
  for (let i = 1; i <= 13; i++) {
    last = guest("p" + i);
    scores["p" + i] = 1000 - i;
  }
  board.recordMatch(match("r1", scores));
  const view = board.read(last);
  expect(view.players).toHaveLength(10);
  expect(view.players.some((p) => p.you)).toBe(false);
  expect(view).toMatchObject({ total: 13, me: { rank: 13, points: 987 } });
  expect(board.read({ id: "p1" }).players[0].you).toBe(true);
});

test("completed matches from before the leaderboard are imported once", () => {
  guest("a");
  guest("b");
  const add = (code, state) =>
    db
      .prepare("INSERT INTO cups VALUES(?,?,?)")
      .run(code, "D" + code, JSON.stringify(state));
  add("ONE", { ...match("r1", { a: 300, b: 200 }), champion: "a" });
  add("TWO", {
    ...match("r2", { a: 100, b: 100 }),
    phase: "ended",
    isDraw: true,
  });
  add("CANCELLED", { ...match("r3", { a: 900 }), phase: "ended" });
  add("RUNNING", { ...match("r4", { a: 900 }), phase: "review" });
  add("DEMO", { ...match("r5", { a: 900 }), demo: true });
  db.exec("DELETE FROM arena_migrations WHERE version=6");
  for (let i = 0; i < 2; i++) {
    db.close();
    open();
    expect(board.read().players.map((p) => p.points)).toEqual([400, 300]);
  }
});
