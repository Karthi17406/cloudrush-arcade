import {
  startTurns,
  finishTurn,
  finishMatch,
  rulesFor,
  intermission,
  resumeTurns,
  holdFinalGame,
  gameComplete,
} from "./turns.mjs";
import {
  order,
  knockout,
  normalizedPoints,
  newSeries,
  recordGame,
  seriesWinner,
} from "./src/platform/tournament.ts";
import { randomUUID, randomBytes, randomInt } from "node:crypto";
import { competitionRules, deadline, replayVerifier } from "./competition.mjs";
import { scored, v1 } from "./championship-scoring.mjs";
import { signalScore, simulation } from "./src/platform/competition.ts";
import { createRun, step } from "./src/cloudfall/engine.ts";

const roomNames = { fixed: "Fixed Tournament", flexible: "Flexible Room" };
const code = () => randomBytes(5).toString("hex").toUpperCase();
function requireThat(ok, message = "Action unavailable", status = 409) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function standings(e) {
  const rounds = e.rounds.slice(0, 3);
  const rows = e.players.map(({ id, lot }) => {
    const points = rounds.map((r) => r.results[id]?.points ?? 0);
    return { id, lot, points, total: points.reduce((a, b) => a + b, 0) };
  });
  return rows.sort((a, b) => {
    if (a.total !== b.total) return b.total - a.total;
    for (const r of rounds) {
      const x = r.results[a.id],
        y = r.results[b.id];
      if (x && y && order(x, y)) return order(x, y);
    }
    return a.lot - b.lot;
  });
}
function drawOrder(e) {
  return e.players
    .slice()
    .sort((a, b) => a.lot - b.lot)
    .map((p) => p.id);
}
function field(e) {
  if (e.format === "fixed") return e.rounds.at(-1)?.winners ?? drawOrder(e);
  if (e.format) return e.players.map((p) => p.id);

  const ids = e.standing.map((x) => x.id);
  if (e.rounds.length < 3) return e.players.map((p) => p.id);
  if (e.rounds.length === 3) return [ids[0], ids[3], ids[1], ids[2]];
  return e.rounds[3].winners;
}
function stage(e, phase) {
  e.phase = phase;
  e.rev++;
}
// Two-player Flexible rooms move through their games together without a host.
const paired = (e) =>
  e.private && e.format === "flexible" && !!e.lineup && e.players.length === 2;
// Phases the server clock advances.
const running = (e) =>
  ["live", "reveal", "replay"].includes(e.phase) ||
  (e.phase === "break" && !!e.nextAt);
function prepare(e, now) {
  delete e.nextAt;
  const ids = field(e);
  e.current = {
    id: randomUUID(),
    ids,
    attempts: Object.fromEntries(ids.map((id) => [id, randomUUID()])),
    ready: e.players
      .filter((p) => p.bot && ids.includes(p.id))
      .map((p) => p.id),
    results: {},
    live: {},
    reveal: now + 3900,
  };
  stage(e, e.lineup ? "ready" : "reveal");
}
function advance(e, now) {
  const r = e.current;
  if (!r.ids.every((id) => r.results[id])) return;
  if (e.format === "flexible") {
    r.winners = [
      r.ids
        .slice()
        .sort(
          (a, b) =>
            order(r.results[a], r.results[b]) ||
            e.players.find((p) => p.id === a).lot -
              e.players.find((p) => p.id === b).lot,
        )[0],
    ];
  } else if (e.format || e.size === 2 || e.rounds.length >= 3) {
    r.winners = knockout(
      r.ids,
      r.results,
      e.format ? drawOrder(e) : e.standing.map((row) => row.id),
    );
  }
  r.game = e.draw[e.rounds.length].game;
  e.rounds.push(r);
  e.current = null;
  e.standing = standings(e);
  if (e.lineup || e.format === "flexible") {
    if (e.rounds.length === 3) {
      if (paired(e)) holdFinalGame(e, now);
      if (
        e.private &&
        e.format === "flexible" &&
        e.players.length === 2 &&
        e.standing[0].total === e.standing[1].total
      ) {
        e.isDraw = true;
        return stage(e, "podium");
      }
      e.champion = e.standing[0].id;
      if (e.format === "rival") {
        e.series = recordGame(e.series, e.champion);
        e.seriesChampion = seriesWinner(e.series);
      }
      stage(e, "podium");
    } else if (paired(e)) intermission(e, now);
    else stage(e, "break");
  } else if (
    e.format === "fixed"
      ? r.winners.length === 1
      : e.format === "rival" || e.rounds.length === (e.size === 2 ? 1 : 5)
  ) {
    if (e.format === "rival") {
      e.series = recordGame(e.series, r.winners[0]);
      e.seriesChampion = seriesWinner(e.series);
    }
    e.champion = r.winners[0];
    stage(e, "podium");
  } else stage(e, "break");
}
// Exhibition opponents have no guest credentials. Generate their runs with
// the same native simulation and release only after the simulated elapsed time.
function exhibition(config, index) {
  let run,
    inputs = [];
  if (config.game === "signal-rush") {
    for (let i = 0; i < index + 2; i++)
      inputs.push({ ms: i * 1000 + 400, cell: config.targets[i] });
    run = signalScore(config.targets, inputs);
  } else if (config.game === "cloudfall") {
    const s = createRun("challenge");
    while (!s.end) {
      inputs.push(30 + index * 8);
      step(s, inputs.at(-1));
    }
    run = {
      score: s.score,
      tick: s.tick,
      metrics: { rings: s.rings },
      reason: s.end,
    };
  } else {
    const s = simulation(config);
    while (!s.done) {
      const sample = s.sky
        ? s.tick < index * 15
          ? 360
          : 782
        : s.slice
          ? +(s.tick % (65 + index * 7) === 0)
          : +(s.tick < index * 6);
      inputs.push(sample);
      s.apply(sample);
    }
    run = s.snapshot();
  }
  return {
    ...scored(config, run),
    simulated: true,
    data: Buffer.from(JSON.stringify(inputs)),
  };
}
export function championship(
  api,
  db,
  clock,
  organizer,
  notify,
  { validProfile, editProfile, recordMatch },
) {
  db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS cups(code TEXT PRIMARY KEY, display TEXT UNIQUE, state TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS cup_streams(attempt TEXT PRIMARY KEY,samples TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS cup_replays(attempt TEXT PRIMARY KEY,cup TEXT REFERENCES cups(code),round TEXT,player TEXT,inputs BLOB);
 CREATE TABLE IF NOT EXISTS cup_turn_results(attempt TEXT PRIMARY KEY REFERENCES cup_replays(attempt),game TEXT NOT NULL,rate INTEGER NOT NULL,started INTEGER NOT NULL,result TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS cup_log(cup TEXT,revision INTEGER,actor TEXT,action TEXT,reason TEXT,at INTEGER,PRIMARY KEY(cup,revision));
 INSERT OR IGNORE INTO arena_migrations VALUES(4);
 CREATE TABLE IF NOT EXISTS cup_invites(invite TEXT PRIMARY KEY, cup TEXT REFERENCES cups(code));
 INSERT OR IGNORE INTO cup_invites SELECT code,code FROM cups;
 INSERT OR IGNORE INTO arena_migrations VALUES(5);
 COMMIT;`);
  // cups.code stays the immutable storage key for logs, replays and timers.
  const lookup = db.prepare(
    "SELECT state FROM cup_invites JOIN cups ON cup=cups.code WHERE invite=?",
  );
  const register = db.prepare("INSERT INTO cup_invites VALUES(?,?)");
  function fresh(exclude, long = false) {
    let value;
    do {
      value = long ? randomBytes(16).toString("hex").toUpperCase() : code();
    } while (
      value === exclude ||
      db
        .prepare(
          "SELECT 1 FROM cup_invites WHERE invite=? UNION ALL SELECT 1 FROM cups WHERE display=?",
        )
        .get(value, value)
    );
    return value;
  }
  const invitation = (e) => e.invite ?? e.code;
  const eventName = (e) =>
    e.name ?? (e.demo ? "Judge demo" : "Cloud9 Championship");
  const canHost = (e, req) =>
    e.owner === req.guest?.id &&
    (e.private || e.demo || e.operator === req.digest);
  const connected = (p, now) => p.bot || now - p.seen < 8000;
  function readyCount(e, now) {
    return e.players.filter(
      (p) =>
        connected(p, now) &&
        (e.phase === "lobby"
          ? p.bot || p.ready
          : e.current?.ready.includes(p.id)),
    ).length;
  }
  const verifier = replayVerifier(db, clock, true);
  const store = db.prepare("UPDATE cups SET state=? WHERE code=?");
  const fetchCup = db.prepare("SELECT state FROM cups WHERE code=?");
  const active = new Set(),
    bots = new Map();
  // Every completed match passes through here, inside its own transaction.
  const save = (e) => {
    store.run(JSON.stringify(e), e.code);
    if (e.phase === "podium") recordMatch(e);
  };
  function audit(e, actor, action, reason = "") {
    db.prepare("INSERT INTO cup_log VALUES(?,?,?,?,?,?)").run(
      e.code,
      e.rev,
      actor,
      action,
      reason,
      clock(),
    );
  }
  function atomic(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const data = fn();
      db.exec("COMMIT");
      return data;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
  function changed(e) {
    notify(invitation(e));
    notify(e.display);
  }
  function accept(e, id, result) {
    const r = e.current,
      attempt = r.attempts[id];
    const { data, ...record } = result;
    db.prepare("INSERT INTO cup_replays VALUES(?,?,?,?,?)").run(
      attempt,
      e.code,
      r.id,
      id,
      data,
    );
    verifier.clear(attempt);
    bots.delete(attempt);
    r.results[id] = record;
    if (e.turn) {
      if (!result.forfeit) {
        const config = rulesFor(e);
        db.prepare("INSERT INTO cup_turn_results VALUES(?,?,?,?,?)").run(
          attempt,
          config.game,
          config.tickRate,
          r.start,
          JSON.stringify(record),
        );
      }
      if (e.size === 2 && (!e.turn.queue.length || gameComplete(e))) {
        return finishTurn(e, clock());
      }
      r.finalInputs = JSON.parse(data.toString());
      r.until = clock() + 2100;
      stage(e, "replay");
    } else advance(e, clock());
  }
  function forfeit(e, reason) {
    const id = e.turn.active;
    const inputs = verifier.samples(e.current.attempts[id]);
    accept(e, id, {
      score: 0,
      tick: 0,
      forfeit: true,
      tie: 1e9,
      reason,
      metrics: {},
      points: 0,
      data: Buffer.from(JSON.stringify(inputs)),
    });
  }
  function tick(e, now) {
    if (e.phase === "break") {
      const everyone = e.players.every((p) => connected(p, now));
      if (e.turn) resumeTurns(e, now, everyone);
      else if (now >= e.nextAt && everyone) {
        prepare(e, now);
        e.current.ready = [...e.current.ids];
        e.current.start = now + 5000;
        stage(e, "live");
      }
      return;
    }
    if (e.turn) {
      const r = e.current;
      if (e.phase === "reveal" && now >= r.reveal) stage(e, "live");
      if (e.phase === "replay" && now >= r.until) finishTurn(e, now);
      else if (e.phase === "live") {
        const player = e.players.find((p) => p.id === e.turn.active);
        if (now >= r.start + deadline(rulesFor(e)) + 5000)
          forfeit(e, "timeout");
        else if (now - Math.max(r.start, player.seen) > 15000)
          forfeit(e, "disconnected");
      }
      return;
    }
    const r = e.current;
    if (e.phase === "reveal" && now >= r.reveal) stage(e, "ready");
    else if (e.phase === "live") {
      const config = e.draw[e.rounds.length],
        elapsed = now - r.start;
      if (elapsed >= 0 && e.demo) {
        for (const [i, p] of e.players.entries()) {
          if (!p.bot || !r.ids.includes(p.id) || r.results[p.id]) continue;
          const key = r.attempts[p.id];
          if (!bots.has(key)) bots.set(key, exhibition(config, i));
          const result = bots.get(key);
          if (result.tick * 1000 <= elapsed * config.tickRate)
            accept(e, p.id, result);
        }
      }
      if (e.phase === "live" && elapsed >= deadline(config) + 5000) {
        stage(e, "review");
        e.issue = "Missing results at deadline";
        audit(e, "server", "review", e.issue);
      }
    }
  }
  // Sequential turns resume from persisted inputs. Simultaneous rounds require review.
  for (const { state } of db
    .prepare(
      "SELECT state FROM cups WHERE json_extract(state,'$.phase') IN ('live','reveal','replay') OR (json_extract(state,'$.phase')='break' AND json_extract(state,'$.nextAt') IS NOT NULL)",
    )
    .all()) {
    const e = JSON.parse(state);
    // Resolve a pending extra turn saved by an older server.
    if (e.size === 2 && e.turn?.tie && e.rounds.length >= 3) {
      e.rounds.length = e.draw.length = 3;
      Object.assign(e.turn, { count: 6, queue: [], tie: false, game: 2 });
      delete e.turn.next;
      finishMatch(e);
      atomic(() => save(e));
    } else if (!e.turn && e.phase === "live")
      atomic(() => {
        stage(e, "review");
        e.issue = "Server restart";
        audit(e, "server", "review", e.issue);
        save(e);
      });
    else active.add(e.code);
  }

  const occupied = `SELECT state FROM cups WHERE json_extract(state,'$.private')=1
    AND json_extract(state,'$.phase') NOT IN ('podium','ended')
    AND EXISTS(SELECT 1 FROM json_each(state,'$.players') p WHERE json_extract(p.value,'$.id')=?)
    ORDER BY json_extract(state,'$.phase')='lobby' DESC,rowid DESC`;
  const membership = db.prepare(occupied + " LIMIT 1");
  const memberships = db.prepare(occupied);
  function discard(e) {
    // Rematch lobbies share the immutable cup key with previous verified attempts.
    if (
      db.prepare("SELECT 1 FROM cup_replays WHERE cup=? LIMIT 1").get(e.code)
    ) {
      stage(e, "ended");
      save(e);
      return;
    }
    for (const table of ["cup_invites", "cup_log"])
      db.prepare("DELETE FROM " + table + " WHERE cup=?").run(e.code);
    db.prepare("DELETE FROM cups WHERE code=?").run(e.code);
  }
  function leaveLobby(e, id) {
    if (e.rematchLobby) {
      e.players.forEach((p) => (p.ready = false));
    }
    if (e.players.length === 1 || (e.rounds.length && e.format === "rival")) {
      stage(e, "ended");
      audit(e, id, "close");
    } else {
      e.players = e.players.filter((p) => p.id !== id);
      if (e.owner === id) e.owner = e.players[0].id;
      e.rev++;
    }
    save(e);
  }
  function releaseWaitingSeat(previous, id) {
    if (previous?.phase !== "lobby") return;
    if (previous.players.length === 1 && !previous.rounds.length)
      discard(previous);
    else leaveLobby(previous, id);
  }
  // Free every seat a host still holds before opening the next room. Interrupted
  // matches otherwise keep their players seated until the 24 hour expiry.
  function releaseSeats(id, now) {
    const released = [];
    for (const { state } of memberships.all(id)) {
      const room = JSON.parse(state);
      if (room.phase === "lobby") releaseWaitingSeat(room, id);
      else {
        // Never end a match that somebody else is still attending.
        if (room.players.some((p) => p.id !== id && now - p.seen < 120000))
          continue;
        for (const attempt of Object.values(room.current?.attempts ?? {}))
          verifier.clear(attempt);
        stage(room, "ended");
        audit(room, id, "abandon", "Host started a new game");
        save(room);
      }
      released.push(room);
    }
    return released;
  }
  function createRoom(req, fields) {
    const initialCode = fresh(undefined, !!fields.format);
    return {
      ...fields,
      id: randomUUID(),
      code: initialCode,
      display: fresh(initialCode),
      owner: req.guest.id,
      operator: req.digest,
      phase: "lobby",
      rev: 1,
      ...(fields.private ? { touched: clock() } : {}),
      players:
        fields.private || fields.demo ? [{ ...req.guest, seen: clock() }] : [],
      rounds: [],
      standing: [],
      voids: [],
      current: null,
    };
  }
  function insertRoom(e) {
    db.prepare("INSERT INTO cups VALUES(?,?,?)").run(
      e.code,
      e.display,
      JSON.stringify(e),
    );
    register.run(e.code, e.code);
    audit(e, e.owner, "create");
  }
  const successorOf = (e) => {
    const row = e.successor && fetchCup.get(e.successor);
    return row && JSON.parse(row.state);
  };
  function beginMatch(e, now) {
    const lots = shuffle(e.players.map((_, i) => i + 1));
    e.players.forEach((x, i) => (x.lot = lots[i]));
    e.standing = standings(e);
    if (e.lineup) {
      e.draw = e.lineup.map(competitionRules);
      // Stream inputs so a refresh resumes the run, as Fixed rooms already do.
      if (paired(e)) e.draw.forEach((config) => (config.turnBased = true));
      if (e.format === "rival")
        e.series ??= newSeries(
          "online",
          e.players.map((p) => p.id),
          3,
        );
    } else {
      const pool = shuffle(e.games);
      const extra = shuffle(e.games);
      if (extra[0] === pool.at(-1)) extra.push(extra.shift());
      e.draw = [...pool, ...extra].slice(0, 5).map(competitionRules);
    }
    if (e.format === "fixed") startTurns(e, now);
    else if (e.lineup) prepare(e, now);
    else stage(e, "wheel");
  }
  const pairResult = (e) =>
    e.private &&
    e.players.length === 2 &&
    ["fixed", "flexible"].includes(e.format) &&
    (e.champion || e.isDraw) &&
    ["podium", "ended"].includes(e.phase);

  function occupiedElsewhere(id, now) {
    return memberships.all(id).some(({ state }) => {
      const room = JSON.parse(state);
      return room.players.some((p) => now - p.seen < 120000);
    });
  }
  // Result seats are historical. A heartbeat never overrides a newer membership.
  function availability(e, id, now) {
    const other = e.players.find((p) => p.id !== id);
    if (
      !other ||
      other.departed ||
      now - other.seen >= 15000 ||
      (pairResult(e) && occupiedElsewhere(other.id, now))
    )
      return "missing";
    return connected(other, now) ? "online" : "reconnecting";
  }

  function pairAction(e, req, action) {
    const id = req.guest.id,
      now = clock();
    const me = e.players.find((p) => p.id === id);
    requireThat(me, "Players only", 403);
    const existing = e.destinations?.[id];
    if (existing) return [];
    if (action === "leave") {
      me.departed = true;
      e.rev++;
      save(e);
      return [e];
    }
    me.seen = now;
    if (action === "rematch") {
      // The other player already returned this room to the lobby.
      if (e.rematchLobby) me.ready = true;
      else {
        delete me.departed;
        if (
          availability(e, id, now) === "online" &&
          !occupiedElsewhere(id, now)
        ) {
          const released = e.players.flatMap((p) => releaseSeats(p.id, now));
          restart(e, id);
          return [e, ...released];
        }
      }
      e.rev++;
      save(e);
      return [e];
    }
    delete me.departed;
    if (
      availability(e, id, now) !== "missing" ||
      (!e.rematchLobby && occupiedElsewhere(id, now))
    )
      return [];
    const room = createRoom(req, {
      format: e.format,
      size: e.size,
      name: roomNames[e.format],
      demo: false,
      private: true,
      games: Object.keys(v1),
      lineup: [],
    });
    const released = e.rematchLobby ? [] : releaseSeats(id, now);
    insertRoom(room);
    e.destinations ??= {};
    e.destinations[id] = room.code;
    me.departed = true;
    stage(e, "ended");
    audit(e, id, action);
    save(e);
    return [e, ...released];
  }
  // Return a finished pair to the lobby of the same room. Asking to play again
  // counts as being ready. The other player still confirms before the start.
  function restart(e, id) {
    // Turns save their verified results as they finish. Simultaneous rounds only
    // live in the room, so keep them in player history before clearing it.
    if (!e.turn)
      for (const [i, round] of e.rounds.entries())
        for (const [player, result] of Object.entries(round.results))
          db.prepare(
            `INSERT OR IGNORE INTO cup_turn_results
             SELECT attempt,?,?,?,? FROM cup_replays WHERE round=? AND player=?`,
          ).run(
            round.game,
            e.draw[i].tickRate,
            round.start,
            JSON.stringify(result),
            round.id,
            player,
          );
    for (const key of [
      "turn",
      "draw",
      "issue",
      "isDraw",
      "champion",
      "nextAt",
      "resultsAt",
      "spinUntil",
      "destinations",
    ])
      delete e[key];
    Object.assign(e, {
      rounds: [],
      standing: [],
      voids: [],
      lineup: [],
      current: null,
      rematchLobby: true,
      touched: clock(),
    });
    for (const p of e.players) {
      p.ready = p.id === id;
      delete p.departed;
      delete p.lot;
    }
    stage(e, "lobby");
    audit(e, id, "rematch");
    save(e);
  }
  // Close a finished match and open a fresh room for its host. Results stay with
  // the old room. Repeated requests return the room that was already opened.
  function playAgain(e, req) {
    const id = req.guest.id,
      now = clock();
    requireThat(e.private && canHost(e, req), "Organizer only", 403);
    requireThat(["podium", "ended"].includes(e.phase), "Match is still active");
    const opened = successorOf(e);
    if (
      opened &&
      !["podium", "ended"].includes(opened.phase) &&
      opened.owner === id &&
      opened.players.some((p) => p.id === id)
    )
      return { room: opened, released: [] };
    // Formats that can no longer be created continue as their closest equivalent.
    const format = e.format === "rival" ? "flexible" : (e.format ?? "fixed");
    const room = createRoom(req, {
      format,
      name: roomNames[format],
      demo: false,
      private: true,
      size: format === "flexible" ? 16 : e.size,
      games: Object.keys(v1),
    });
    const released = releaseSeats(id, now);
    insertRoom(room);
    e.successor = room.code;
    stage(e, "ended");
    audit(e, id, "rematch");
    save(e);
    return { room, released: [e, ...released] };
  }
  let nextSweep = 0;
  function expire() {
    const now = clock();
    if (now < nextSweep) return;
    nextSweep = now + 30000;
    const stale = db
      .prepare(
        `SELECT state FROM cups WHERE json_extract(state,'$.private')=1
      AND json_extract(state,'$.phase') NOT IN ('podium','ended')
      AND json_extract(state,'$.touched') <= ? - CASE WHEN json_extract(state,'$.phase')='lobby' THEN 1800000 ELSE 86400000 END`,
      )
      .all(now);
    for (const row of stale) {
      const e = JSON.parse(row.state);
      atomic(() => {
        if (e.phase === "lobby" && !e.rounds.length) return discard(e);
        for (const attempt of Object.values(e.current?.attempts ?? {}))
          verifier.clear(attempt);
        stage(e, "ended");
        audit(e, e.owner, "expire", "Inactive for 24 hours");
        save(e);
      });
      active.delete(e.code);
      changed(e);
    }
  }
  api.tickChampionships = () => {
    expire();
    for (const key of active) {
      const e = JSON.parse(fetchCup.get(key).state),
        rev = e.rev;
      if (!running(e)) {
        active.delete(key);
        continue;
      }
      if (
        e.phase === "live" &&
        !e.demo &&
        !e.turn &&
        clock() < e.current.start + deadline(e.draw[e.rounds.length]) + 5000
      )
        continue;
      const results = () => Object.keys(e.current?.results ?? {}).length;
      const before = results();
      const updated = atomic(() => {
        tick(e, clock());
        if (rev === e.rev && before === results()) return false;
        save(e);
        return true;
      });
      if (updated) changed(e);
    }
  };
  // Include waiting rooms saved before manual selection was introduced.
  function initializeLineup(e) {
    if (
      e.private &&
      e.phase === "lobby" &&
      (e.size === 2 || e.format === "flexible")
    )
      e.lineup ??= [];
  }
  function snapshot(e, req, publicOnly = false) {
    initializeLineup(e);
    const id = publicOnly ? null : req.guest?.id,
      now = clock();
    const {
      owner,
      operator,
      draw,
      voids,
      invite,
      creationId,
      successor,
      destinations,
      ...out
    } = e;
    const admin = !publicOnly && canHost(e, req);
    out.name = eventName(e);
    out.host = owner === id;
    if (e.private) out.hostId = owner;
    if ((e.turn || e.lineup || e.format === "flexible") && e.current) {
      const current = e.current;
      const scoring = rulesFor(e).scoring;
      out.livePoints = Object.fromEntries(
        current.ids.map((id) => [
          id,
          current.results[id]?.points ??
            normalizedPoints(current.live[id] ?? 0, scoring),
        ]),
      );
    }
    // Only former members may see the invitation to the host's next room.
    if (successor && e.players.some((p) => p.id === id)) {
      const next = successorOf(e);
      if (next?.phase === "lobby") out.nextRoom = invitation(next);
    }
    out.readyCount = readyCount(e, now);
    out.code = invitation(e);
    if (publicOnly) delete out.code;
    if (
      id &&
      e.players.some((p) => p.id === id) &&
      (pairResult(e) || e.rematchLobby)
    ) {
      out.opponent = availability(e, id, now);
      if (pairResult(e) && (destinations?.[id] || occupiedElsewhere(id, now)))
        out.archived = true;
      if (destinations?.[id]) {
        const row = fetchCup.get(destinations[id]);
        const next = row && JSON.parse(row.state);
        if (
          next &&
          next.players.some((p) => p.id === id) &&
          !["ended", "podium"].includes(next.phase)
        )
          out.destination = invitation(next);
      }
    }
    out.admin = admin;
    out.now = now;
    out.players = e.players.map(({ seen, ...p }) => ({
      ...p,
      online: connected({ ...p, seen }, now),
      ready: !!(p.bot || p.ready) && connected({ ...p, seen }, now),
    }));
    out.rounds = e.rounds.map(({ attempts, ...round }) => round);
    if (e.turn) {
      const { queue, ...visible } = e.turn;
      out.turn = visible;
    }
    if (e.current) {
      const { attempts, finalInputs, ...round } = e.current;
      const resumable = !e.turn && rulesFor(e).turnBased && attempts[id];
      if (e.turn || resumable) {
        const inputs =
          finalInputs ?? verifier.samples(resumable || attempts[e.turn.active]);
        // A watcher can resume at an accepted offset. Reloads get the full prefix.
        const cursor =
          req.params.action === "watch" && req.body?.round === round.id
            ? req.body.offset
            : 0;
        round.sampleOffset =
          Number.isSafeInteger(cursor) && cursor >= 0 && cursor <= inputs.length
            ? cursor
            : 0;
        round.samples = inputs.slice(round.sampleOffset);
      }
      out.current = {
        ...round,
        attempt: id ? attempts[id] : undefined,
        config: rulesFor(e),
      };
    }
    if (admin)
      out.log = db
        .prepare(
          "SELECT action,reason,at FROM cup_log WHERE cup=? ORDER BY revision DESC LIMIT 8",
        )
        .all(e.code);
    return out;
  }
  api.get("/display/:key", (req, res) => {
    expire();
    const row = db
      .prepare("SELECT state FROM cups WHERE display=?")
      .get(req.params.key);
    if (!row) {
      const match = lookup.get(req.params.key);
      if (!match || invitation(JSON.parse(match.state)) !== req.params.key)
        return res.status(404).json({ error: "Unknown event or display code" });
      return res.json(snapshot(JSON.parse(match.state), req, true));
    }
    res.json(snapshot(JSON.parse(row.state), req, true));
  });
  api.get("/cups", (req, res) => {
    expire();
    if (!req.guest) return res.status(401).json({ error: "Sign in first" });
    const id = req.guest.id;
    const events = db
      .prepare(
        `
      SELECT state, (SELECT at FROM cup_log WHERE cup=cups.code AND revision=1) AS created
      FROM cups
      WHERE json_extract(state,'$.owner') = ?
        OR EXISTS (SELECT 1 FROM json_each(state,'$.players') AS p WHERE json_extract(p.value,'$.id') = ?)
      ORDER BY json_extract(state,'$.phase')='ended', cups.rowid DESC
    `,
      )
      .all(id, id);
    res.json(
      events.map(({ state, created }) => {
        const e = JSON.parse(state);
        return {
          id: e.id,
          code: invitation(e),
          rev: e.rev,
          name: eventName(e),
          created,
          host: e.owner === id,
          admin: canHost(e, req),
          demo: e.demo,
          private: e.private,
          format: e.format,
          size: e.size,
          phase: e.phase,
          joined: e.players.length,
          readyCount: readyCount(e, clock()),
        };
      }),
    );
  });
  api.get("/invitation/:key", (req, res) => {
    expire();
    const raw = lookup.get(req.params.key);
    const e = raw && JSON.parse(raw.state);
    if (!e?.private || invitation(e) !== req.params.key || e.phase === "ended")
      return res.status(404).json({ error: "Invitation invalid or expired." });
    const member = e.players.some((p) => p.id === req.guest?.id);
    if (!member && e.phase !== "lobby")
      return res.status(409).json({ error: "This competition has started." });
    if (!member && e.players.length >= e.size)
      return res.status(409).json({ error: "This room is full." });
    res.json({ member, format: e.format ?? "fixed" });
  });
  api.post("/cup", (req, res) => {
    if (!req.guest) return res.status(401).json({ error: "Sign in first" });
    const demo = req.body.demo === true,
      privateRoom = !demo && req.body.private === true;
    const format = privateRoom ? req.body.format : undefined;
    if (
      format !== undefined &&
      (!["flexible", "fixed"].includes(format) ||
        (format === "fixed" && ![2, 4, 8].includes(req.body.size)))
    )
      return res.status(400).json({ error: "Choose a valid format and size." });
    const { key, size, games } = privateRoom
      ? {
          size:
            format === "flexible" ? 16 : format === "fixed" ? req.body.size : 2,
          games: Object.keys(v1),
        }
      : req.body;
    expire();
    const creationId = format ? req.body.creationId : undefined;
    if (creationId !== undefined) {
      if (
        typeof creationId !== "string" ||
        !/^[a-f0-9-]{36}$/i.test(creationId)
      )
        return res.status(400).json({ error: "Invalid creation request" });
      const retry = db
        .prepare(
          "SELECT state FROM cups WHERE json_extract(state,'$.owner')=? AND json_extract(state,'$.creationId')=?",
        )
        .get(req.guest.id, creationId);
      if (retry) return res.json(snapshot(JSON.parse(retry.state), req));
    }
    const prior = privateRoom && membership.get(req.guest.id);
    const previous = prior && JSON.parse(prior.state);
    // Older clients also use this endpoint for implicit recovery.
    if (previous && !format) return res.json(snapshot(previous, req));
    if (!demo && !privateRoom && (!organizer || key !== organizer))
      return res.status(403).json({ error: "Organizer key required" });
    if (
      (!privateRoom && ![4, 8].includes(size)) ||
      !Array.isArray(games) ||
      games.length < 3 ||
      games.length > 5 ||
      new Set(games).size !== games.length ||
      games.some((g) => typeof g !== "string" || !Object.hasOwn(v1, g))
    )
      return res.status(400).json({
        error: "Choose four or eight players and at least three distinct games",
      });
    if (demo) {
      const prior = db
        .prepare(
          "SELECT state FROM cups WHERE json_extract(state,'$.owner')=? AND json_extract(state,'$.demo')=1 AND json_extract(state,'$.phase') NOT IN ('podium','ended') ORDER BY rowid DESC LIMIT 1",
        )
        .get(req.guest.id);
      if (prior) return res.json(snapshot(JSON.parse(prior.state), req));
      if (size !== 8)
        return res
          .status(400)
          .json({ error: "Judge demo requires eight seats" });
    }
    const name = privateRoom
      ? "Private championship"
      : demo
        ? "Judge demo"
        : String(req.body.name ?? "").trim() || "Cloud9 Championship";
    if (name.length > 50)
      return res
        .status(400)
        .json({ error: "Use up to 50 characters for the event name" });
    const e = createRoom(req, {
      format,
      name: format ? roomNames[format] : name,
      creationId,
      demo,
      size,
      games,
      ...(privateRoom ? { private: true } : {}),
    });
    if (demo) {
      for (let i = 1; i < size; i++)
        e.players.push({
          id: randomUUID(),
          bot: true,
          name: "Sim " + i,
          color: i % 6,
          avatar: i % 4,
          seen: clock(),
        });
    }
    atomic(() => {
      releaseWaitingSeat(previous, req.guest.id);
      insertRoom(e);
    });
    if (previous?.phase === "lobby") changed(previous);
    res.json(snapshot(e, req));
  });
  api.post("/cup/:key/:action", (req, res) => {
    if (!req.guest) return res.status(401).json({ error: "Sign in first" });
    const { key, action } = req.params,
      b = req.body,
      id = req.guest.id,
      now = clock();
    expire();
    const row = lookup.get(key);
    if (!row) return res.status(404).json({ error: "Unknown event code" });
    const e = JSON.parse(row.state),
      p = e.players.find((p) => p.id === id),
      r = e.current,
      config = rulesFor(e);
    initializeLineup(e);
    const operator = canHost(e, req);
    if (e.format === "fixed" && action === "watch" && !p)
      return res.status(403).json({ error: "Join via your invitation first." });
    // Retired invitations can only redirect an existing member to the current one.
    if (key !== invitation(e)) {
      if (action === "watch" && (p || e.owner === id))
        return res.json(snapshot(e, req));
      return res.status(410).json({
        error: "This invite has changed. Ask the host for the new code.",
      });
    }
    if (
      action === "watch" &&
      (!p ||
        (!pairResult(e) &&
          (e.phase === "ended" || (e.phase === "podium" && !e.turn))) ||
        now - p.seen < 600)
    )
      return res.json(snapshot(e, req));
    let previous;
    try {
      if (
        (pairResult(e) && ["rematch", "new-room", "leave"].includes(action)) ||
        (e.rematchLobby && ["rematch", "new-room"].includes(action))
      ) {
        const released = atomic(() => pairAction(e, req, action));
        released.forEach(changed);
        return res.json(snapshot(e, req));
      }
      if (action === "rematch") {
        const { room, released } = atomic(() => playAgain(e, req));
        released.forEach(changed);
        return res.json(snapshot(room, req));
      }
      atomic(() => {
        if (e.turn)
          requireThat(
            ["watch", "input", "finish", "surrender"].includes(action),
            "Tournament locked",
          );
        if (
          e.format === "fixed" &&
          p &&
          action === "watch" &&
          !["podium", "ended"].includes(e.phase) &&
          e.owner !== id &&
          now - e.players.find((x) => x.id === e.owner).seen > 15000
        ) {
          e.owner = id;
          e.rev++;
        }
        if (action === "watch") {
          if (!connected(p, now)) p.ready = false;
          if (pairResult(e) && !e.destinations?.[id] && b.returning)
            delete p.departed;
          if (now - p.seen >= 8000 && e.phase === "ready")
            r.ready = r.ready.filter((x) => x !== id);
          p.seen = now;
        } else if (action === "join") {
          requireThat(!e.rematchLobby, "Reserved for the previous players");
          if (e.format) {
            requireThat(e.phase === "lobby", "This competition has started.");
            requireThat(e.players.length < e.size, "This room is full.");
          }
          requireThat(
            e.phase === "lobby" && !e.demo && !p && e.players.length < e.size,
            "Registration closed or already joined",
          );
          requireThat(
            !e.players.some(
              (x) => x.name.toLowerCase() === req.guest.name.toLowerCase(),
            ),
            "Nickname taken. Edit it in Arena.",
          );
          const prior = membership.get(id);
          previous = prior && JSON.parse(prior.state);
          releaseWaitingSeat(previous, id);
          if (e.format === "rival") delete e.series;
          e.players.push({ ...req.guest, seen: now });
          if (e.private) e.rev++;
        } else if (action === "leave") {
          requireThat(e.private && p && e.phase === "lobby");
          leaveLobby(e, id);
          return;
        } else if (action === "identity") {
          requireThat(e.private && p && e.phase === "lobby");
          requireThat(validProfile(b), "Check nickname and appearance", 400);
          requireThat(
            !e.players.some(
              (x) =>
                x.id !== id &&
                x.name.toLowerCase() === b.name.trim().toLowerCase(),
            ),
            "Nickname taken",
          );
          Object.assign(p, editProfile(id, b), { ready: false, seen: now });
          e.rev++;
        } else if (action === "checkin") {
          requireThat(p, "Join the event first", 403);
          requireThat(e.phase === "lobby");
          p.ready = true;
          p.seen = now;
        } else if (action === "authorize") {
          requireThat(
            e.owner === id && !e.demo && organizer && b.key === organizer,
            "Check your organizer key",
            403,
          );
          requireThat(e.rev === b.rev && !operator);
          e.operator = req.digest;
          e.rev++;
          audit(e, id, action);
        } else if (action === "surrender") {
          requireThat(
            e.turn &&
              e.phase === "live" &&
              r.attempts[id] &&
              r.attempts[id] === b.attemptId,
          );
          forfeit(e, "surrender");
        } else if (action === "ready") {
          requireThat(p && r?.ids.includes(id), "Player only", 403);
          requireThat(e.phase === "ready" && b.round === r.id);
          if (!r.ready.includes(id)) r.ready.push(id);
          p.seen = now;
        } else if (["input", "progress", "finish"].includes(action)) {
          requireThat(
            p && r?.ids.includes(id) && r.attempts[id] === b.attemptId,
            "Invalid attempt",
            403,
          );
          requireThat(
            e.phase === "live" &&
              !r.results[id] &&
              now >= r.start &&
              now < r.start + deadline(config) + 5000,
            "Attempt closed",
          );
          if (action === "progress") {
            requireThat(
              config.game === "cloudfall" &&
                Number.isSafeInteger(b.score) &&
                b.score >= 0 &&
                b.score <= 100000,
              "Invalid progress",
              422,
            );
            r.live[id] = b.score;
          } else {
            const result = verifier.check(
              b.attemptId,
              config,
              b,
              now - r.start,
              action === "finish",
            );
            requireThat(result, "Replay rejected. Contact the organizer.", 422);
            if (action === "finish") accept(e, id, result);
            else r.live[id] = result.score;
          }
          p.seen = now;
        } else {
          requireThat(operator, "Organizer only", 403);
          requireThat(
            b.rev === e.rev,
            "Event changed. Refresh before continuing.",
          );
          const reason =
            typeof b.reason === "string" ? b.reason.trim().slice(0, 180) : "";
          if (action === "resize") {
            requireThat(!e.format);
            requireThat(
              e.private &&
                e.phase === "lobby" &&
                [2, 4, 8].includes(b.size) &&
                b.size >= e.players.length,
              "Invalid capacity",
            );
            if (e.size !== b.size) {
              delete e.lineup;
              delete e.spinUntil;
            }
            e.size = b.size;
            e.players.forEach((x) => (x.ready = false));
            e.rev++;
          } else if (action === "regenerate") {
            requireThat(
              !e.private || (e.players.length === 1 && e.phase === "lobby"),
              "Players have already joined",
            );
            requireThat(
              !e.demo && ["lobby", "break"].includes(e.phase),
              "Change the code in the lobby or between rounds",
            );
            e.invite = fresh(undefined, !!e.format);
            register.run(e.invite, e.code);
            e.rev++;
          } else if (action === "remove") {
            requireThat(
              e.phase === "lobby" &&
                !e.demo &&
                (!e.private || b.player !== e.owner) &&
                (!e.format ||
                  (!e.rounds.length &&
                    e.players.some(
                      (x) => x.id === b.player && !connected(x, now),
                    ))) &&
                e.players.some((x) => x.id === b.player),
              "Choose a registered player",
            );
            e.players = e.players.filter((x) => x.id !== b.player);
            e.rev++;
          } else if (action === "spin") {
            requireThat(
              e.phase === "lobby" &&
                e.lineup?.length < 3 &&
                now >= (e.spinUntil ?? 0),
              "Wheel unavailable",
            );
            const remaining = e.games.filter(
              (game) => !e.lineup.includes(game),
            );
            e.lineup.push(shuffle(remaining)[0]);
            e.spinUntil = now + 2400;
            e.rev++;
          } else if (action === "start") {
            requireThat(
              !e.lineup || (e.lineup.length === 3 && now >= e.spinUntil),
              "Finish selecting three games",
            );
            requireThat(
              e.phase === "lobby" &&
                (e.format === "flexible"
                  ? e.players.length >= 2
                  : e.players.length === e.size),
              "Fill every slot first",
            );
            requireThat(
              readyCount(e, now) === e.players.length,
              "Every player must be online and ready",
            );
            requireThat(
              !e.rematchLobby || e.players.length === 2,
              "One player is missing",
            );
            delete e.rematchLobby;
            beginMatch(e, now);
          } else if (action === "reveal") {
            requireThat(["wheel", "break"].includes(e.phase) && !e.nextAt);
            prepare(e, now);
          } else if (action === "launch") {
            requireThat(
              e.phase === "ready" &&
                r.ids.every(
                  (x) =>
                    r.ready.includes(x) &&
                    e.players.some(
                      (q) => q.id === x && (q.bot || now - q.seen < 8000),
                    ),
                ),
              "Waiting for connected players",
            );
            r.start = now + 5000;
            stage(e, "live");
          } else if (action === "void") {
            requireThat(
              ["live", "review", "ready", "reveal"].includes(e.phase) && reason,
              "Provide the incident reason",
            );
            for (const attempt of Object.values(r.attempts)) {
              verifier.clear(attempt);
              bots.delete(attempt);
            }
            e.voids.push({ ...r, game: config.game, reason });
            e.current = null;
            e.issue = reason;
            stage(e, "void");
          } else if (action === "restart") {
            requireThat(e.phase === "void");
            delete e.issue;
            prepare(e, now);
          } else if (action === "end") {
            requireThat(
              e.phase !== "ended" && (e.phase === "podium" || reason),
              "Record a reason to cancel",
            );
            if (r)
              for (const attempt of Object.values(r.attempts)) {
                verifier.clear(attempt);
                bots.delete(attempt);
              }
            stage(e, "ended");
          } else requireThat(false, "Unknown control", 400);
          audit(e, id, action, reason);
        }
        if (
          e.private &&
          (action !== "watch" || operator || e.phase !== "lobby")
        )
          e.touched = now;
        save(e);
      });
      if (previous?.phase === "lobby") changed(previous);
      if (running(e)) active.add(e.code);
      if (action === "regenerate") notify(key);
      if (action !== "watch") changed(e);
      res.json(
        action === "input" || action === "progress"
          ? { accepted: true }
          : snapshot(e, req),
      );
    } catch (err) {
      if (!err.status) throw err;
      res.status(err.status).json({ error: err.message });
    }
  });
}
