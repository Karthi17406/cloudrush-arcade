import { randomUUID } from "node:crypto";
import { advance, newWave } from "./src/pulse/wave.ts";
export function pulseBoard(app, db) {
  db.exec(`CREATE TABLE IF NOT EXISTS pulse_runs(
 id TEXT PRIMARY KEY,name TEXT NOT NULL,score INTEGER NOT NULL,ticks INTEGER NOT NULL,
 combo INTEGER NOT NULL,distance INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS pulse_rank ON pulse_runs(score DESC,ticks DESC)`);
  const active = new Map();
  const top = db.prepare(
    "SELECT name,score,ticks,combo,distance FROM pulse_runs ORDER BY score DESC,ticks DESC LIMIT 10",
  );
  const rank = db.prepare(
    "SELECT count(*)+1 AS rank FROM pulse_runs WHERE score>? OR (score=? AND ticks>?)",
  );
  const save = db.prepare("INSERT INTO pulse_runs VALUES (?,?,?,?,?,?)");
  app.get("/pulse/board", (_, res) => res.json(top.all()));
  app.post("/pulse/start", (req, res) => {
    const name = req.body?.name;
    if (typeof name !== "string" || !name.trim() || name.length > 14)
      return res.sendStatus(400);
    const now = Date.now();
    for (const [id, r] of active)
      if (now - r.updated > 180000) active.delete(id);
    if (active.size >= 2048) return res.sendStatus(503);
    const id = randomUUID();
    active.set(id, { s: newWave(), name: name.trim(), updated: now });
    res.json({ id });
  });
  app.post("/pulse/input", (req, res) => {
    const { id, at, bits, finish } = req.body || {},
      entry = active.get(id);
    if (
      !entry ||
      entry.s.ticks !== at ||
      typeof bits !== "string" ||
      !/^[01]{0,1200}$/.test(bits) ||
      typeof finish !== "boolean"
    )
      return res.sendStatus(400);
    const { s, name } = entry;
    for (const bit of bits) {
      if (s.dead) {
        active.delete(id);
        return res.sendStatus(422);
      }
      advance(s, bit === "1");
    }
    entry.updated = Date.now();
    if (!finish) return res.json({ ticks: s.ticks });
    active.delete(id);
    if (!s.ticks) return res.sendStatus(400);
    save.run(id, name, s.score, s.ticks, s.highest, Math.floor(s.x / 10));
    res
      .status(201)
      .json({ ...rank.get(s.score, s.score, s.ticks), score: s.score });
  });
}
