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
  // Only finalized, replay-backed rounds count. Voids and exhibitions must
  // never leak into competitive records or casual AP.
  db.exec(
    "CREATE INDEX IF NOT EXISTS cup_replay_player ON cup_replays(player,cup)",
  );
  const history = db.prepare(`
    WITH runs AS (
      SELECT player AS playerId, session AS sessionId, attempt AS attemptId,
        game,mode,score,seconds,reason,metrics,ap AS normalizedScore,
        created,rowid AS seq,'unverified' AS verification
      FROM arcade_runs WHERE player=$player
      UNION ALL
      SELECT e.player,h.id,r.attempt,json_extract(h.rules,'$.game'),'rival-arena',
        r.score,1.0*r.ticks/json_extract(h.rules,'$.tickRate'),r.reason,d.metrics,
        d.points,r.verified,r.rowid,'verified'
      FROM heat_entries e JOIN heats h ON e.heat=h.id
      JOIN heat_results r ON r.attempt=e.id JOIN heat_details d ON d.attempt=r.attempt
      WHERE e.player=$player AND e.status='verified'
      UNION ALL
      SELECT p.player,p.round,p.attempt,t.game,'championship',
        json_extract(t.result,'$.score'),1.0*json_extract(t.result,'$.tick')/t.rate,
        json_extract(t.result,'$.reason'),json_extract(t.result,'$.metrics'),
        json_extract(t.result,'$.points'),t.started,p.rowid,'verified'
      FROM cup_replays p JOIN cup_turn_results t ON t.attempt=p.attempt
      WHERE p.player=$player
      UNION ALL
      SELECT p.player,p.round,p.attempt,json_extract(round.value,'$.game'),CASE WHEN json_extract(c.state,'$.format')='rival' THEN 'rival-arena' ELSE 'championship' END,
        json_extract(result.value,'$.score'),
        1.0*json_extract(result.value,'$.tick')/json_extract(c.state,'$.draw['||round.key||'].tickRate'),
        json_extract(result.value,'$.reason'),json_extract(result.value,'$.metrics'),
        json_extract(result.value,'$.points'),json_extract(round.value,'$.start'),p.rowid,'verified'
      FROM cup_replays p JOIN cups c ON p.cup=c.code
      JOIN json_each(c.state,'$.rounds') round ON json_extract(round.value,'$.id')=p.round
      JOIN json_each(round.value,'$.results') result ON result.key=p.player
      WHERE p.player=$player AND NOT json_extract(c.state,'$.demo')
    ), ranked AS (
      SELECT *,max(score) OVER (PARTITION BY game,mode ORDER BY created,seq
        ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS previous,
        row_number() OVER (PARTITION BY verification ORDER BY created DESC,seq DESC) AS position
      FROM runs
    ) SELECT * FROM ranked WHERE position<=15 ORDER BY position
  `);
  api.get("/stats", (req, res) => {
    const id = req.guest.id;
    verified(id);
    const recent = history
      .all({ player: id })
      .map(({ seq, position, previous, ...row }) => ({
        ...row,
        metrics: JSON.parse(row.metrics),
        best: Math.max(previous ?? 0, row.score),
        newRecord: row.score > (previous ?? 0),
      }));
    const all = (sql) => db.prepare(sql).all(id);
    res.json({
      totals: all(
        "SELECT count(*) played,coalesce(sum(seconds),0) seconds, coalesce(sum(ap),0) ap FROM arcade_runs WHERE player=?",
      )[0],
      records: all(
        "SELECT game,mode,count(*) played,max(score) best FROM arcade_runs WHERE player=? GROUP BY game,mode",
      ),
      history: recent
        .filter((r) => r.verification === "unverified")
        .map((r) => ({ ...r, ap: r.normalizedScore })),
      verified: recent.filter((r) => r.verification === "verified"),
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
        .json({
          best: Math.max(previous ?? 0, score),
          newRecord: score > (previous ?? 0),
          ap,
          unlocked,
        });
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  });
  return verified;
}
