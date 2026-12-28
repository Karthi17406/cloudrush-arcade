import { test, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { cloudfallBoard } from "./cloudfall-board.mjs";
import { createRun, step, dailySeed, pilot } from "./src/cloudfall/engine.ts";
test("incremental replay rejects practice, stale batches and repeated submissions", () => {
  const routes = {},
    app = {
      get: (path, cb) => (routes[path] = cb),
      post: (path, ...handlers) => (routes[path] = handlers.at(-1)),
    };
  const db = new DatabaseSync(":memory:");
  cloudfallBoard(app, db);
  const res = {
    status(n) {
      this.code = n;
      return this;
    },
    sendStatus(n) {
      this.code = n;
    },
    json(v) {
      this.data = v;
    },
  };
  const seed = dailySeed(),
    start = (mode) =>
      routes["/cloudfall/start"](
        { body: { name: "Visitor", mode, seed } },
        res,
      );
  start("practice");
  expect(res.code).toBe(400);
  for (const mode of ["daily", "endless"]) {
    start(mode);
    const id = res.data.id,
      s = createRun(mode, seed);
    function send(at, turns, finish = "0") {
      routes["/cloudfall/run"](
        { query: { at: String(at), id, finish }, body: Buffer.from(turns) },
        res,
      );
    }
    const batch = Array.from({ length: 600 }, () => {
      const turn = pilot(s);
      step(s, turn);
      return turn;
    });
    send(0, batch);
    expect(res.data.tick).toBe(600);
    send(0, batch);
    expect(res.code).toBe(400);
    send(600, [-128], "1");
    expect(res.code).toBe(201);
    expect(res.data.score).toBe(s.score);
    expect(res.data.rank).toBe(1);
    send(600, [-128], "1");
    expect(res.code).toBe(400);
    routes["/cloudfall/board"]({ query: { mode } }, res);
    expect(res.data.length).toBe(1);
  }
  db.close();
});
