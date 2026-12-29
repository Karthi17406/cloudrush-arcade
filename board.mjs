import { sliceBoard } from "./slice-board.mjs";
import { pulseBoard } from "./pulse-board.mjs";
import { cloudfallBoard } from "./cloudfall-board.mjs";
import { DatabaseSync } from "node:sqlite";
import { score, player } from "./src/game.ts";
export function board(app, file = process.env.DB_PATH || "skybound.sqlite") {
  const db = file instanceof DatabaseSync ? file : new DatabaseSync(file);
  sliceBoard(app, db);
  pulseBoard(app, db);
  cloudfallBoard(app, db);
  db.exec(
    "CREATE TABLE IF NOT EXISTS runs(name TEXT,mode TEXT,score INTEGER,finish REAL,day TEXT DEFAULT CURRENT_DATE)",
  );
  const add = db.prepare(
    "INSERT INTO runs(name,mode,score,finish) VALUES(?,?,?,?)",
  );
  function save(p, mode) {
    add.run(p.name, mode, score(p), p.finish);
  }
  app.get("/board", (req, res) => {
    const { mode, fast, daily } = req.query;
    res.json(
      db
        .prepare(
          "SELECT name,score,finish FROM runs WHERE mode=? " +
            (daily === "true" ? "AND day=CURRENT_DATE " : "") +
            (fast === "true"
              ? "AND finish>0 ORDER BY finish ASC"
              : "ORDER BY score DESC") +
            " LIMIT 10",
        )
        .all(mode === "team" ? "team" : "solo"),
    );
  });
  app.post("/solo", (req, res) => {
    const p = req.body;
    if (
      !p ||
      typeof p.name !== "string" ||
      ![p.peak, p.finish, p.crystals].every(Number.isFinite) ||
      p.peak < 0 ||
      p.peak > 84 ||
      p.finish < 0 ||
      p.finish > 60 ||
      (p.finish && (p.finish < 20 || p.peak !== 84)) ||
      !Number.isInteger(p.crystals) ||
      p.crystals < 0 ||
      p.crystals > 16
    )
      return res.sendStatus(400);
    save(
      {
        ...player(),
        name: p.name.slice(0, 14),
        peak: p.peak,
        crystals: p.crystals,
        finish: p.finish,
      },
      "solo",
    );
    res.sendStatus(201);
  });
  return save;
}
