import express from "express";
import { replay, SEED, LIMIT, REPLAY_LIMIT } from "./src/cloudfall/engine.ts";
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
    const mode = req.query.mode === "endless" ? "endless" : "challenge";
    res.json(top.all(mode));
  });
  app.get("/arcade/points", (_req, res) => {
    const rows = db
      .prepare(
        `SELECT name,mode,max(score) score FROM runs GROUP BY name,mode
 UNION ALL SELECT name,'cloudfall-'||mode,max(score) FROM fall_runs GROUP BY name,mode
 UNION ALL SELECT name,'cloudpulse',max(score) FROM pulse_runs GROUP BY name`,
      )
      .all();
    res.json(
      rows
        .map((r) => ({ ...r, points: arcadePoints(r.mode, r.score) }))
        .sort((a, b) => b.points - a.points)
        .slice(0, 10),
    );
  });
  app.post(
    "/cloudfall/run",
    express.raw({ type: "application/octet-stream", limit: REPLAY_LIMIT }),
    (req, res) => {
      const { mode, id, name } = req.query,
        seed = Number(req.query.seed);
      if (
        !["challenge", "endless"].includes(mode) ||
        typeof id !== "string" ||
        !/^[-a-z0-9]{12,64}$/i.test(id) ||
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 14 ||
        !Number.isSafeInteger(seed) ||
        seed < 0 ||
        seed > 2147483647 ||
        (mode === "challenge" && seed !== SEED) ||
        !Buffer.isBuffer(req.body) ||
        (mode === "challenge" && req.body.length > LIMIT)
      )
        return res.sendStatus(400);
      const run = replay(
        mode,
        seed,
        new Int8Array(req.body.buffer, req.body.byteOffset, req.body.length),
      );
      if (!run) return res.sendStatus(422);
      const points = arcadePoints("cloudfall-" + mode, run.score);
      const saved = db
        .prepare(
          "INSERT OR IGNORE INTO fall_runs(id,name,mode,score,points,ticks) VALUES(?,?,?,?,?,?)",
        )
        .run(id, name.trim(), mode, run.score, points, run.tick);
      if (!saved.changes) return res.sendStatus(409);
      res
        .status(201)
        .json({
          ...rank.get(mode, run.score, run.score, run.tick),
          score: run.score,
          points,
        });
    },
  );
}
