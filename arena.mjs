import { championship } from "./championship.mjs";
import { statsRoutes } from "./arcade-stats.mjs";
import { leaderboard } from "./leaderboard.mjs";
import express from "express";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { competitionRules, deadline, verification } from "./competition.mjs";
const token = () => randomBytes(24).toString("base64url");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const day = 86400000;
function migrate(db) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(`
 CREATE TABLE IF NOT EXISTS arena_migrations(version INTEGER PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS guests(id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar INTEGER NOT NULL, color INTEGER NOT NULL, recovery TEXT UNIQUE NOT NULL);
 CREATE TABLE IF NOT EXISTS guest_sessions(digest TEXT PRIMARY KEY, player TEXT UNIQUE REFERENCES guests(id), expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS heats(id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, created INTEGER NOT NULL, start INTEGER, rules TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS heat_entries(id TEXT PRIMARY KEY, heat TEXT REFERENCES heats(id),player TEXT REFERENCES guests(id),name TEXT,avatar INTEGER,color INTEGER, ready INTEGER DEFAULT 0, seen INTEGER, status TEXT DEFAULT 'waiting', provisional INTEGER DEFAULT 0, UNIQUE(heat,player));
 CREATE TABLE IF NOT EXISTS heat_results(attempt TEXT PRIMARY KEY REFERENCES heat_entries(id), score INTEGER NOT NULL,ticks INTEGER NOT NULL, reason TEXT,inputs BLOB, verified INTEGER NOT NULL);
 INSERT OR IGNORE INTO arena_migrations VALUES(1);
 COMMIT;`);
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function arena(
  db,
  notify = () => {},
  clock = Date.now,
  organizer = process.env.ARENA_KEY,
) {
  migrate(db);
  const verifier = verification(db, clock);
  const ranking = leaderboard(db, clock);
  const api = express.Router();
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const profile = "g.id,g.name,g.avatar,g.color";
  const fail = (res, msg, status = 400) =>
    res.status(status).json({ error: msg });
  api.use(express.json({ limit: "42kb" }));
  api.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      !req.secure &&
      !["localhost", "127.0.0.1", "[::1]"].includes(req.hostname) &&
      req.get("X-Forwarded-Proto") !== "https"
    )
      return fail(res, "Use HTTPS or localhost for the arena", 403);
    if (
      req.method !== "GET" &&
      (req.get("X-Arena") !== "1" ||
        !req.is("application/json") ||
        !req.body ||
        Array.isArray(req.body))
    )
      return fail(res, "Invalid request", 403);
    req.digest = hash(
      req.headers.cookie?.match(/(?:^|; *)cr_guest=([^;]+)/)?.[1] || "",
    );
    req.guest = one(
      "SELECT " +
        profile +
        " FROM guests g JOIN guest_sessions s ON s.player=g.id WHERE digest=? AND expires>?",
      req.digest,
      clock(),
    );
    if (req.get("X-Player") && req.get("X-Player") !== req.guest?.id)
      return fail(res, "Session changed. Reload the arcade.", 401);
    next();
  });
  const cookie = (req) => ({
    httpOnly: true,
    sameSite: "strict",
    path: "/arena",
    secure:
      req.secure || !["localhost", "127.0.0.1", "[::1]"].includes(req.hostname),
  });
  function issue(req, res, id, recovery) {
    const secret = token();
    run(
      "INSERT OR REPLACE INTO guest_sessions VALUES(?,?,?)",
      hash(secret),
      id,
      clock() + 30 * day,
    );
    res.cookie("cr_guest", secret, { ...cookie(req), maxAge: 30 * day });
    res.json({
      player: one("SELECT " + profile + " FROM guests g WHERE id=?", id),
      recovery,
    });
  }
  api.get("/me", (req, res) => res.json({ player: req.guest ?? null }));
  api.post("/resume", (req, res) => {
    if (req.guest) return fail(res, "End the current session first", 409);
    const { recovery } = req.body;
    const g =
      typeof recovery === "string" &&
      one("SELECT id FROM guests WHERE recovery=?", hash(recovery));
    if (!g) return fail(res, "Invalid recovery code", 401);
    issue(req, res, g.id);
  });
  function validProfile({ name, avatar, color }) {
    return (
      typeof name === "string" &&
      !!name.trim() &&
      name.length <= 14 &&
      Number.isInteger(avatar) &&
      avatar >= 0 &&
      avatar <= 3 &&
      Number.isInteger(color) &&
      color >= 0 &&
      color <= 5
    );
  }
  function editProfile(id, { name, avatar, color }) {
    run(
      "UPDATE guests SET name=?,avatar=?,color=? WHERE id=?",
      name.trim(),
      avatar,
      color,
      id,
    );
    return { id, name: name.trim(), avatar, color };
  }
  api.post("/profile", (req, res) => {
    const { name, avatar, color, id } = req.body;
    if (!validProfile(req.body))
      return fail(res, "Check nickname and appearance");
    if (id !== undefined || req.guest) {
      if (!req.guest || id !== req.guest.id)
        return fail(res, "Session mismatch", 403);
      return res.json({ player: editProfile(id, req.body) });
    }
    const key = token(),
      player = randomUUID();
    run(
      "INSERT INTO guests VALUES(?,?,?,?,?)",
      player,
      name.trim(),
      avatar,
      color,
      hash(key),
    );
    issue(req, res, player, key);
  });
  championship(api, db, clock, organizer, notify, {
    validProfile,
    editProfile,
    recordMatch: ranking.recordMatch,
  });
  ranking.backfill();
  api.get("/leaderboard", (req, res) => res.json(ranking.read(req.guest)));
  api.use((req, res, next) =>
    req.guest ? next() : fail(res, "Sign in again", 401),
  );
  const awardVerified = statsRoutes(api, db, clock);
  api.post("/logout", (req, res) => {
    for (const e of all(
      "SELECT id FROM heat_entries WHERE player=? AND status='running'",
      req.guest.id,
    ))
      verifier.clear(e.id);
    run("DELETE FROM guest_sessions WHERE digest=?", req.digest);
    run(
      "UPDATE heat_entries SET status='abandoned' WHERE player=? AND status='running'",
      req.guest.id,
    );
    run(
      "DELETE FROM heat_entries WHERE player=? AND status='waiting'",
      req.guest.id,
    );
    res.clearCookie("cr_guest", cookie(req));
    res.json({});
  });
  api.post("/create", (req, res) => {
    if (!organizer || req.body.key !== organizer)
      return fail(res, "Organizer key required", 403);
    const rules = competitionRules(req.body.game);
    if (!rules) return fail(res, "Unsupported competition game");
    const code = randomBytes(4).toString("hex").toUpperCase();
    run(
      "INSERT INTO heats(id,code,created,rules) VALUES(?,?,?,?)",
      randomUUID(),
      code,
      clock(),
      JSON.stringify(rules),
    );
    res.json({ code });
  });
  api.get("/history", (req, res) =>
    res.json(
      all(
        "SELECT h.code,json_extract(h.rules,'$.game') game,r.score FROM heats h JOIN heat_entries e ON e.heat=h.id LEFT JOIN heat_results r ON r.attempt=e.id WHERE e.player=? ORDER BY h.created DESC LIMIT 10",
        req.guest.id,
      ),
    ),
  );
  api.post("/heat/:code/:action", (req, res) => {
    const now = clock(),
      { code, action } = req.params,
      h = one("SELECT * FROM heats WHERE code=?", code);
    if (!h) return fail(res, "Heat not found", 404);
    const player = req.guest.id;
    const config = JSON.parse(h.rules),
      windowMs = deadline(config) + 5000;
    const entries = () =>
      all(
        "SELECT e.*,r.score,r.ticks,r.reason,d.metrics,d.points,coalesce(d.tie,r.ticks) tie FROM heat_entries e LEFT JOIN heat_results r ON e.id=r.attempt LEFT JOIN heat_details d ON d.attempt=e.id WHERE heat=? ORDER BY e.rowid",
        h.id,
      );
    // Allow five seconds for delivery after each game deadline.
    const expiry = h.start ? h.start + windowMs : h.created + 15 * 60000;
    if (now >= expiry) {
      for (const e of entries())
        if (e.status === "running") verifier.clear(e.id);
      run(
        "UPDATE heat_entries SET status='expired' WHERE heat=? AND status IN ('running','waiting')",
        h.id,
      );
    }
    if (!h.start)
      run(
        "UPDATE heat_entries SET ready=0 WHERE heat=? AND seen<=? AND ready=1",
        h.id,
        now - 8000,
      );
    let rows = entries(),
      me = rows.find((e) => e.player === player);
    if (action === "join" && !me) {
      if (h.start || now >= expiry || rows.length >= 2)
        return fail(res, "Heat closed or full", 409);
      const { name, avatar, color } = req.guest;
      run(
        "INSERT INTO heat_entries(id,heat,player,name,avatar,color,seen) VALUES(?,?,?,?,?,?,?)",
        randomUUID(),
        h.id,
        player,
        name,
        avatar,
        color,
        now,
      );
    } else if (action !== "watch" && action !== "join") {
      if (!me) return fail(res, "Join this heat first", 403);
      if (now >= expiry) return fail(res, "Attempt expired", 410);
      if (action === "ready") {
        if (h.start) return fail(res, "Already started", 409);
        run("UPDATE heat_entries SET ready=1,seen=? WHERE id=?", now, me.id);
        if (
          one(
            "SELECT count(*) n FROM heat_entries WHERE heat=? AND ready=1 AND seen>?",
            h.id,
            now - 8000,
          ).n === 2
        ) {
          h.start = now + 5000;
          db.exec("BEGIN IMMEDIATE");
          try {
            run("UPDATE heats SET start=? WHERE id=?", h.start, h.id);
            run("UPDATE heat_entries SET status='running' WHERE heat=?", h.id);
            db.exec("COMMIT");
          } catch (e) {
            db.exec("ROLLBACK");
            throw e;
          }
        }
      } else if (action === "leave") {
        verifier.clear(me.id);
        if (me.status === "waiting")
          run("DELETE FROM heat_entries WHERE id=?", me.id);
        if (me.status === "running")
          run("UPDATE heat_entries SET status='abandoned' WHERE id=?", me.id);
      } else {
        if (!h.start || me.status !== "running")
          return fail(res, "Attempt unavailable", 409);
        if (now < h.start) return fail(res, "Countdown active", 409);
        const { attemptId, score } = req.body;
        if (attemptId !== me.id) return fail(res, "Wrong attempt", 403);
        if (action === "progress" && config.game === "cloudfall") {
          if (!Number.isSafeInteger(score) || score < 0 || score > 100000)
            return fail(res, "Invalid progress");
          run("UPDATE heat_entries SET provisional=? WHERE id=?", score, me.id);
        } else if (action === "input" || action === "finish") {
          const result = verifier.check(
            me.id,
            config,
            req.body,
            now - h.start,
            action === "finish",
          );
          if (!result)
            return fail(res, "Invalid, out-of-order or mistimed replay", 422);
          if (action === "input") {
            run(
              "UPDATE heat_entries SET provisional=?,seen=? WHERE id=?",
              result.score,
              now,
              me.id,
            );
            notify(code);
            return res.json({ accepted: true });
          }
          db.exec("BEGIN IMMEDIATE");
          try {
            run(
              "INSERT INTO heat_results VALUES(?,?,?,?,?,?)",
              me.id,
              result.score,
              result.tick,
              result.reason,
              result.data,
              now,
            );
            run(
              "INSERT INTO heat_details VALUES(?,?,?,?)",
              me.id,
              JSON.stringify(result.metrics),
              result.points,
              result.tie,
            );
            verifier.clear(me.id);
            run("UPDATE heat_entries SET status='verified' WHERE id=?", me.id);
            ranking.recordHeat(h.id, player, config.game, result.points, now);
            db.exec("COMMIT");
          } catch (e) {
            db.exec("ROLLBACK");
            throw e;
          }
        } else return fail(res, "Unknown action");
      }
    }
    if (me && ["running", "waiting"].includes(me.status) && now < expiry)
      run("UPDATE heat_entries SET seen=? WHERE id=?", now, me.id);
    rows = entries();
    const done =
      now >= expiry || (!!h.start && rows.every((e) => e.status !== "running"));
    const verified = rows
      .filter((e) => e.status === "verified")
      .sort((a, b) => b.score - a.score || a.tie - b.tie);
    const [a, b] = verified;
    const winner =
      done && a
        ? b && a.score === b.score && a.tie === b.tie
          ? "tie"
          : a.player
        : null;
    if (done && verified.length)
      for (const entry of verified) awardVerified(entry.player);
    if (action !== "watch") notify(code);
    res.json({
      id: h.id,
      code,
      start: h.start,
      now,
      expires: h.start ? h.start + windowMs : expiry,
      config,
      done,
      winner,
      entries: rows.map(
        ({
          id,
          player: p,
          name,
          color,
          avatar,
          ready,
          seen,
          status,
          score,
          ticks,
          reason,
          metrics,
          points,
          provisional,
        }) => ({
          player: p,
          name,
          color,
          avatar,
          ready: !!ready,
          online: now - seen < 8000,
          status,
          score,
          ticks,
          reason,
          metrics: metrics ? JSON.parse(metrics) : null,
          points,
          provisional,
          attemptId: p === player ? id : undefined,
        }),
      ),
    });
  });
  return api;
}
