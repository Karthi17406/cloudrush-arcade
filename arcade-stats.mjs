import {
  achievements,
  points,
  modes,
  rate,
} from "./src/platform/arcadeRules.ts";

export function statsRoutes(api, db, clock) {
  db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS arcade_runs(
 attempt TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES guests(id),session TEXT NOT NULL,
 game TEXT NOT NULL,mode TEXT NOT NULL,score INTEGER NOT NULL,seconds REAL NOT NULL,
 reason TEXT NOT NULL,metrics TEXT NOT NULL,ap INTEGER NOT NULL,created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS arcade_player ON arcade_runs(player,game,mode,score);
 CREATE TABLE IF NOT EXISTS arcade_awards(player TEXT NOT NULL REFERENCES guests(id),title TEXT NOT NULL,earned INTEGER NOT NULL,PRIMARY KEY(player,title));
 INSERT OR IGNORE INTO arena_migrations VALUES(2);
 COMMIT;`);
  const award = db.prepare("INSERT OR IGNORE INTO arcade_awards VALUES(?,?,?)");
  const best = db.prepare(
    "SELECT max(score) score FROM arcade_runs WHERE player=? AND game=? AND mode=?",
  );
  const count = db.prepare(
    "SELECT count(*) played,count(distinct game) games FROM arcade_runs WHERE player=?",
  );
  const insert = db.prepare(
    "INSERT OR IGNORE INTO arcade_runs VALUES(?,?,?,?,?,?,?,?,?,?,?)",
  );
  // Backfill previous heats on first profile access, including offline expiries.
  const verifiedHistory = db.prepare(`
    SELECT count(*) AS entries, max(CASE
      WHEN opponent.status='running' AND h.start+5000+1000*json_extract(h.rules,'$.durationTicks')/json_extract(h.rules,'$.tickRate')>? THEN 0
      WHEN other.score IS NULL OR r.score>other.score OR
        (r.score=other.score AND coalesce(rd.tie,r.ticks)<coalesce(od.tie,other.ticks)) THEN 1 ELSE 0 END) AS won
    FROM heat_results r JOIN heat_entries e ON r.attempt=e.id
    JOIN heats h ON h.id=e.heat
    JOIN heat_entries opponent ON opponent.heat=e.heat AND opponent.player<>e.player
    LEFT JOIN heat_results other ON other.attempt=opponent.id
    LEFT JOIN heat_details rd ON rd.attempt=r.attempt
    LEFT JOIN heat_details od ON od.attempt=other.attempt
    WHERE e.player=?`);
  function verified(player) {
    const { entries, won } = verifiedHistory.get(clock(), player);
    if (entries) award.run(player, "First Verified Competition", clock());
    if (won) award.run(player, "First Competition Victory", clock());
  }
  api.get("/stats", (req, res) => {
    const id = req.guest.id;
    verified(id);
    const all = (sql) => db.prepare(sql).all(id);
    res.json({
      totals: all(
        "SELECT count(*) played,coalesce(sum(seconds),0) seconds, coalesce(sum(ap),0) ap FROM arcade_runs WHERE player=?",
      )[0],
      records: all(
        "SELECT game,mode,count(*) played,max(score) best FROM arcade_runs WHERE player=? GROUP BY game,mode",
      ),
      history: all(
        "SELECT game,mode,score,seconds,ap,reason,metrics,created FROM arcade_runs WHERE player=? ORDER BY created DESC,rowid DESC LIMIT 15",
      ).map((r) => ({ ...r, metrics: JSON.parse(r.metrics) })),
      awards: all(
        "SELECT title FROM arcade_awards WHERE player=? ORDER BY earned,rowid",
      ).map((a) => a.title),
    });
  });
  api.post("/runs", (req, res) => {
    const {
      attempt,
      session,
      game,
      mode,
      score,
      tick,
      reason,
      metrics,
      player,
    } = req.body;
    const id = req.guest.id;
    const key = (v) => typeof v === "string" && /^[a-z0-9-]{12,64}$/i.test(v);
    const invalid = () =>
      res.status(422).json({ error: "Invalid casual result" });
    if (player !== id) return res.status(403).json({ error: "Wrong player" });
    if (
      !key(attempt) ||
      !key(session) ||
      typeof game !== "string" ||
      !Object.hasOwn(modes, game) ||
      !modes[game].includes(mode) ||
      !Number.isSafeInteger(score) ||
      score < 0 ||
      score > 1e9 ||
      !Number.isSafeInteger(tick) ||
      tick < 0 ||
      !["eliminated", "completed", "deadline", "retired"].includes(reason) ||
      !metrics ||
      Array.isArray(metrics) ||
      typeof metrics !== "object" ||
      Object.keys(metrics).length > 16 ||
      Object.entries(metrics).some(
        ([k, v]) =>
          !/^[a-zA-Z]{1,24}$/.test(k) ||
          !Number.isFinite(v) ||
          v < 0 ||
          v > 1e9,
      )
    )
      return invalid();
    const seconds = tick / rate(game);
    if (
      seconds > 604800 ||
      (["challenge", "team"].includes(mode) &&
        seconds > (game === "signal-rush" ? 15 : 60))
    )
      return invalid();
    if (
      game === "signal-rush" &&
      (!Number.isSafeInteger(metrics.misses) ||
        metrics.hits !== score ||
        metrics.accuracy !==
          Math.round((100 * score) / Math.max(1, score + metrics.misses)))
    )
      return invalid();
    const ap = points(
      game,
      mode,
      score,
      seconds,
      metrics,
      reason === "completed",
    );
    db.exec("BEGIN IMMEDIATE");
    try {
      const previous = best.get(id, game, mode).score;
      if (
        !insert.run(
          attempt,
          id,
          session,
          game,
          mode,
          score,
          seconds,
          reason,
          JSON.stringify(metrics),
          ap,
          clock(),
        ).changes
      ) {
        db.exec("ROLLBACK");
        return res.status(409).json({ error: "Attempt already saved" });
      }
      const { played, games } = count.get(id);
      const unlocked = achievements(
        played === 1,
        score > (previous ?? 0),
        games,
        mode,
        seconds,
        game,
        metrics,
      ).filter((title) => award.run(id, title, clock()).changes);
      db.exec("COMMIT");
      res
        .status(201)
        .json({ best: Math.max(previous ?? 0, score), ap, unlocked });
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  });
  return verified;
}
