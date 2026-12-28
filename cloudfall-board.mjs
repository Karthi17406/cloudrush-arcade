import express from "express";
import { randomUUID } from "node:crypto";
import { createRun, dailySeed, step } from "./src/cloudfall/engine.ts";
import { arcadePoints } from "./src/cloudfall/points.ts";

export function cloudfallBoard(app, db) {
  db.exec(`CREATE TABLE IF NOT EXISTS fall_runs(
 id TEXT PRIMARY KEY, name TEXT NOT NULL, mode TEXT NOT NULL, score INTEGER NOT NULL,
 points INTEGER NOT NULL, ticks INTEGER NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS fall_rank ON fall_runs(mode,score DESC,ticks);`);
  const top = db.prepare(
    "SELECT name,score,points FROM fall_runs WHERE mode=? ORDER BY score DESC,ticks LIMIT 10",
  );
  const rank = db.prepare(
    "SELECT count(*)+1 AS rank FROM fall_runs WHERE mode=? AND (score>? OR (score=? AND ticks<?))",
  );
  app.get("/cloudfall/board", (req, res) => {
    const mode =
      req.query.mode === "daily" ? "daily-" + dailySeed() : "endless";
    res.json(top.all(mode));
  });
  app.get("/arcade/points", (_req, res) => {
    const rows = db
      .prepare(
        `SELECT name,mode,max(score) score FROM runs GROUP BY name,mode
 UNION ALL SELECT name,'cloudfall-'||mode,max(score) FROM fall_runs GROUP BY name,mode
 UNION ALL SELECT name,'cloudpulse',max(score) FROM pulse_runs GROUP BY name
 UNION ALL SELECT name,'cloudslice',max(score) FROM slice_runs GROUP BY name`,
      )
      .all();
    res.json(
      rows
        .map((r) => ({ ...r, points: arcadePoints(r.mode, r.score) }))
        .sort((a, b) => b.points - a.points)
        .slice(0, 10),
    );
  });
  const active = new Map();
  const save = db.prepare(
    "INSERT INTO fall_runs(id,name,mode,score,points,ticks) VALUES(?,?,?,?,?,?)",
  );
  app.post("/cloudfall/start", (req, res) => {
    const { name, mode, seed } = req.body || {};
    if (
      !["daily", "endless"].includes(mode) ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 14 ||
      !Number.isSafeInteger(seed) ||
      seed < 0 ||
      seed > 2147483647 ||
      (mode === "daily" && seed !== dailySeed())
    )
      return res.sendStatus(400);
    const now = Date.now();
    for (const [key, v] of active)
      if (now - v.last > 3600000) active.delete(key);
    if (active.size >= 2048) return res.sendStatus(503);
    const id = randomUUID();
    active.set(id, {
      name: name.trim(),
      run: createRun(mode, seed),
      last: now,
    });
    res.json({ id });
  });
  app.post(
    "/cloudfall/run",
    express.raw({ type: "application/octet-stream", limit: "1200b" }),
    (req, res) => {
      const { id, at, finish } = req.query,
        entry = active.get(id);
      if (!entry || String(entry.run.tick) !== at || !Buffer.isBuffer(req.body))
        return res.sendStatus(400);
      const { run, name } = entry;
      for (const v of new Int8Array(
        req.body.buffer,
        req.body.byteOffset,
        req.body.length,
      )) {
        if (run.end) {
          active.delete(id);
          return res.sendStatus(422);
        }
        step(run, v);
      }
      entry.last = Date.now();
      if (finish !== "1" && !run.end) return res.json({ tick: run.tick });
      active.delete(id);
      if (!run.end || !run.tick) return res.sendStatus(422);
      const mode = run.mode === "daily" ? "daily-" + run.seed : "endless";
      const points = arcadePoints("cloudfall-" + mode, run.score);
      save.run(id, name, mode, run.score, points, run.tick);
      res.status(201).json({
        ...rank.get(mode, run.score, run.score, run.tick),
        score: run.score,
        points,
      });
    },
  );
}
