import express from "express";
import { randomUUID } from "node:crypto";
import { createRun, step } from "./src/slice/engine.ts";
export function sliceBoard(app, db) {
  db.exec(`CREATE TABLE IF NOT EXISTS slice_runs(id TEXT PRIMARY KEY,name TEXT NOT NULL,score INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS slice_rank ON slice_runs(score DESC)`);
  const add = db.prepare("INSERT INTO slice_runs VALUES(?,?,?)"),
    rank = db.prepare(
      "SELECT count(*)+1 AS rank FROM slice_runs WHERE score>?",
    ),
    top = db.prepare(
      "SELECT name, score FROM slice_runs ORDER BY score DESC LIMIT 10",
    );
  const sessions = new Map();
  app.get("/cloudslice/board", (_, res) => res.json(top.all()));
  app.post("/cloudslice/start", (req, res) => {
    const { level, name } = req.body || {};
    if (
      !Number.isSafeInteger(level) ||
      level < 1 ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 14
    )
      return res.sendStatus(400);
    const now = Date.now();
    for (const [key, s] of sessions)
      if (now - s.last > 3600000) sessions.delete(key);
    if (sessions.size >= 2048) return res.sendStatus(503);
    const id = randomUUID();
    sessions.set(id, { run: createRun(level), name: name.trim(), last: now });
    res.json({ id });
  });
  app.post("/cloudslice/abandon", (req, res) => {
    sessions.delete(req.query.id);
    res.sendStatus(204);
  });
  app.post(
    "/cloudslice/run",
    express.raw({ type: "application/octet-stream", limit: 600 }),
    (req, res) => {
      const { id, at, finish } = req.query,
        session = sessions.get(id);
      if (
        !session ||
        String(session.run.tick) !== at ||
        !Buffer.isBuffer(req.body) ||
        !req.body.length
      )
        return res.sendStatus(400);
      const { run, name } = session;
      for (const input of req.body) {
        if (run.dead || run.receipt || input > 1) {
          sessions.delete(id);
          return res.sendStatus(422);
        }
        step(run, !!input);
      }
      session.last = Date.now();
      if (!run.dead && !run.receipt && finish !== "1")
        return res.json({ tick: run.tick });
      sessions.delete(id);
      if (run.dead) return res.json({ failed: true });
      if (!run.receipt) return res.sendStatus(422);
      add.run(id, name, run.score);
      res.status(201).json({ ...rank.get(run.score), score: run.score });
    },
  );
}
