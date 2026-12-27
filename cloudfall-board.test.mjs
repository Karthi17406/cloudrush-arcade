import { test, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { cloudfallBoard } from "./cloudfall-board.mjs";
import {
  createRun,
  step,
  rotation,
  wrap,
  SEED,
} from "./src/cloudfall/engine.ts";
test("server replays completed runs, separates modes, excludes practice, rejects repeated IDs", () => {
  const routes = {},
    app = {
      get: (path, fn) => (routes[path] = fn),
      post: (path, _, fn) => (routes[path] = fn),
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
    json(data) {
      this.data = data;
    },
  };
  const send = routes["/cloudfall/run"];
  const req = {
    query: {
      mode: "practice",
      name: "Guest",
      seed: String(SEED),
      id: "test-run-01234",
    },
    body: Buffer.alloc(2),
  };
  send(req, res);
  expect(res.code).toBe(400);
  for (const mode of ["challenge", "endless"]) {
    req.query.mode = mode;
    req.query.id += "x";
    send(req, res);
    expect(res.code).toBe(422);
    const s = createRun(mode),
      moves = [];
    while (!s.end && s.tick < 10000) {
      const p = s.decks[0],
        v = p
          ? Math.max(
              -127,
              Math.min(127, Math.round(-wrap(rotation(s, p)) * 360)),
            )
          : 0;
      step(s, v);
      moves.push(v);
    }
    req.body = Buffer.from(moves);
    send(req, res);
    expect(res.code).toBe(201);
    expect(res.data.score).toBe(s.score);
    expect(res.data.rank).toBe(1);
    send(req, res);
    expect(res.code).toBe(409);
    routes["/cloudfall/board"](req, res);
    expect(res.data).toHaveLength(1);
    req.body = Buffer.alloc(2);
  }
  db.close();
});
