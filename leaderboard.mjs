// Global ranking of replay-verified competition points. Casual runs are reported
// by the browser and the per-game boards only know a typed name, so neither counts.
const LIMIT = 10;

export function leaderboard(db, clock) {
  // One row per player and round, so a repeated completion cannot add points twice.
  db.exec(`CREATE TABLE IF NOT EXISTS leaderboard_scores(
 round TEXT NOT NULL,player TEXT NOT NULL REFERENCES guests(id),
 game TEXT NOT NULL,points INTEGER NOT NULL,earned INTEGER NOT NULL,
 PRIMARY KEY(round,player));
 CREATE INDEX IF NOT EXISTS leaderboard_player ON leaderboard_scores(player,points,earned);`);
  const add = db.prepare(
    "INSERT OR IGNORE INTO leaderboard_scores VALUES(?,?,?,?,?)",
  );
  // Totals are always derived from the rows above. Ties go to whoever reached the
  // total first, then the best single round, then a fixed order by player id.
  const ranking = db.prepare(`
    WITH totals AS (
      SELECT player,sum(points) AS points,count(*) AS rounds,max(points) AS best,
        max(CASE WHEN points>0 THEN earned ELSE 0 END) AS reached
      FROM leaderboard_scores GROUP BY player
    ), ranked AS (
      SELECT *,count(*) OVER () AS total,
        row_number() OVER (ORDER BY points DESC,reached,best DESC,player) AS rank
      FROM totals
    )
    SELECT rank,points,rounds,total,name,avatar,color,player
    FROM ranked JOIN guests ON guests.id=player
    WHERE rank<=${LIMIT} OR player=? ORDER BY rank`);

  // Call inside the transaction that completes the match.
  function recordMatch(e, at = clock()) {
    if (e.demo) return;
    for (const round of e.rounds) {
      // Tie-breaks are excluded from match totals too.
      if (round.tie) continue;
      for (const [player, result] of Object.entries(round.results))
        if (!result.forfeit)
          add.run(round.id, player, round.game, result.points, at);
    }
  }
  const recordHeat = (heat, player, game, points, at) =>
    add.run(heat, player, game, points, at);

  // Import matches completed before the leaderboard existed.
  function backfill() {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (
        db.prepare("INSERT OR IGNORE INTO arena_migrations VALUES(6)").run()
          .changes
      ) {
        for (const { state, at } of db
          .prepare(
            `SELECT state,coalesce(
              (SELECT max(started) FROM cup_turn_results t JOIN cup_replays p ON p.attempt=t.attempt WHERE p.cup=cups.code),
              (SELECT max(json_extract(value,'$.start')) FROM json_each(state,'$.rounds')),0) AS at
            FROM cups WHERE json_extract(state,'$.phase')='podium'
              OR (json_extract(state,'$.phase')='ended' AND
                (json_extract(state,'$.champion') IS NOT NULL OR json_extract(state,'$.isDraw')=1))`,
          )
          .all())
          recordMatch(JSON.parse(state), at);
        db.exec(`INSERT OR IGNORE INTO leaderboard_scores
          SELECT h.id,e.player,json_extract(h.rules,'$.game'),d.points,r.verified
          FROM heat_results r JOIN heat_details d ON d.attempt=r.attempt
          JOIN heat_entries e ON e.id=r.attempt JOIN heats h ON h.id=e.heat
          WHERE e.status='verified'`);
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function read(guest) {
    const rows = ranking.all(guest?.id ?? null);
    const view = ({ player, total, ...row }) => ({
      ...row,
      you: player === guest?.id,
    });
    const own = guest && rows.find((row) => row.player === guest.id);
    return {
      total: rows[0]?.total ?? 0,
      players: rows.filter((row) => row.rank <= LIMIT).map(view),
      me: own
        ? view(own)
        : guest
          ? {
              rank: null,
              points: 0,
              rounds: 0,
              name: guest.name,
              avatar: guest.avatar,
              color: guest.color,
              you: true,
            }
          : null,
    };
  }
  return { recordMatch, recordHeat, backfill, read };
}
