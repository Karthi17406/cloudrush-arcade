import { simulation } from "./src/platform/competition.ts";
import { scored } from "./championship-scoring.mjs";
import { competitionRules, deadline, targetSequence } from "./competition.mjs";
import { guide, LENGTH } from "./src/pulse/wave.ts";
import { test, expect, beforeEach, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import express from "express";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { arena } from "./arena.mjs";
import { createRun, step, LIMIT } from "./src/cloudfall/engine.ts";
let db, server, url, file, now, eventRouter;
async function start() {
  db = new DatabaseSync(file);
  const app = express();
  app.use(
    "/arena",
    (eventRouter = arena(
      db,
      () => {},
      () => now,
      "organizer",
    )),
  );
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = "http://127.0.0.1:" + server.address().port + "/arena/";
}
async function stop() {
  await new Promise((resolve) => server.close(resolve));
  db.close();
}
beforeEach(async () => {
  file = mkdtempSync(tmpdir() + "/cr-") + "/arena.db";
  now = 100000;
  await start();
});
afterEach(stop);
function client(cookie = "") {
  const send = async (path, body, status = 200) => {
    const r = await fetch(url + path, {
      headers: { "content-type": "application/json", "X-Arena": "1", cookie },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    const data = await r.json();
    expect(r.status, JSON.stringify(data)).toBe(status);
    const header = r.headers.get("set-cookie");
    if (header) {
      expect(header).toMatch(/HttpOnly.*SameSite=Strict/);
      cookie = header.split(";")[0];
    }
    return data;
  };
  return { send, cookie: () => cookie };
}
const profile = { name: "Scout", color: 1, avatar: 2 };
test("credential-bound profiles persist, rotate and reject impersonation", async () => {
  const a = client(),
    b = client();
  const { player, recovery } = await a.send("profile", profile);
  const old = client(a.cookie());
  await b.send("profile", { ...profile, id: player.id }, 403);
  await b.send("resume", { recovery: player.id }, 401);
  await b.send("resume", { recovery: player.name }, 401);
  await a.send("profile", { ...player, name: "New", avatar: 3, color: 4 });
  await stop();
  await start();
  expect((await a.send("me")).player).toEqual({
    ...player,
    name: "New",
    avatar: 3,
    color: 4,
  });
  await b.send("resume", { recovery });
  expect((await old.send("me")).player).toBeNull();
  const stale = client(b.cookie());
  await b.send("logout", {});
  await stale.send("history", undefined, 401);
  const second = await b.send("profile", profile);
  expect(second.player.id).not.toBe(player.id);
  await b.send("profile", player, 403);
  expect(await b.send("history")).toEqual([]);
  expect(
    db
      .prepare("SELECT * FROM guests")
      .all()
      .some((g) => g.recovery === recovery),
  ).toBe(false);
});
async function heat(game = "cloudfall") {
  const [a, b, c] = [client(), client(), client()];
  for (const x of [a, b, c]) await x.send("profile", profile);
  await a.send("create", { key: "bad", game }, 403);
  const { code } = await a.send("create", { key: "organizer", game });
  const call = (x, action, data = {}, status) =>
    x.send("heat/" + code + "/" + action, data, status);
  const first = await call(a, "join");
  const second = await call(b, "join");
  expect(second.config).toEqual(first.config);
  expect(second.entries[0].attemptId).toBeUndefined();
  await call(c, "join", {}, 409);
  await call(c, "ready", {}, 403);
  expect((await call(a, "ready")).start).toBeNull();
  const h = await call(b, "ready");
  expect(h.start).toBe(now + 5000);
  expect((await call(a, "watch")).start).toBe(h.start);
  const body = (entry, turn = 63) => {
    const run = createRun("challenge"),
      inputs = [];
    while (!run.end) {
      inputs.push(turn);
      step(run, turn);
    }
    return { attemptId: entry.attemptId, config: h.config, inputs };
  };
  return {
    a,
    b,
    c,
    h,
    call,
    one: body(first.entries[0]),
    two: body(second.entries[1]),
  };
}
test("reject early, altered, cross-player, invalid, fabricated and repeated results", async () => {
  const { a, b, c, h, call, one, two } = await heat();
  await call(a, "finish", one, 409);
  now = h.start;
  await call(a, "finish", one, 422);
  now += 6000;
  await call(c, "finish", one, 403);
  await call(b, "finish", one, 403);
  for (const change of [
    { score: 99999 },
    { config: { ...one.config, seed: 4 } },
    { inputs: [128] },
    { inputs: [0] },
    { inputs: [...one.inputs, 0] },
  ])
    await call(a, "finish", { ...one, ...change }, 422);
  await call(a, "progress", { attemptId: one.attemptId, score: 99999 });
  const accepted = await call(a, "finish", one);
  expect(accepted.entries[0].score).toBe(80);
  expect(accepted.done).toBe(false);
  await call(a, "finish", one, 409);
  await stop();
  await start();
  const result = await call(b, "finish", two);
  expect(result.winner).toBe("tie");
  expect(result.done).toBe(true);
  await stop();
  await start();
  expect(await call(a, "watch")).toMatchObject({ winner: "tie", done: true });
  expect((await a.send("history"))[0].score).toBe(80);
  expect(db.prepare("SELECT count(*) n FROM heat_results").get().n).toBe(2);
});
test("offline opponent expires and verified finisher wins", async () => {
  const { a, b, call, h, one, two } = await heat();
  now = h.start + 10000;
  expect((await call(a, "watch")).entries[1].online).toBe(false);
  await call(a, "finish", one);
  await call(a, "finish", one, 409);
  now = h.start + 65000;
  await call(b, "finish", two, 410);
  const end = await call(a, "watch");
  const ranks = await a.send("leaderboard");
  expect(ranks).toMatchObject({ total: 1, me: { rank: 1, rounds: 1 } });
  expect(ranks.me.points).toBe(end.entries[0].points);
  expect(end.entries[1].status).toBe("expired");
  expect(end.winner).toBe(end.entries[0].player);
});
test("deadline replay scores zero and loses to higher verified score", async () => {
  const { a, b, call, h, one, two } = await heat();
  now = h.start + 6000;
  await call(a, "finish", one);
  now = h.start + 60000;
  const end = await call(b, "finish", { ...two, inputs: Array(LIMIT).fill(0) });
  expect(end.entries[1]).toMatchObject({ reason: "timeout", score: 0 });
  expect(end.winner).toBe(end.entries[0].player);
});
test("withdrawal and logout preserve no-contest status", async () => {
  const { a, b, call } = await heat();
  await call(a, "leave");
  await b.send("logout", {});
  expect(await call(a, "watch")).toMatchObject({ done: true, winner: null });
});
test("same verified score awards the faster finish", async () => {
  const { a, b, h, call, one, two } = await heat();
  now = h.start + 6000;
  await call(a, "finish", one);
  const end = await call(b, "finish", { ...two, inputs: Array(575).fill(49) });
  expect(end.entries.map((e) => e.score)).toEqual([80, 80]);
  expect(end.winner).toBe(end.entries[1].player);
});
test("stale readiness cannot start a disconnected player's heat", async () => {
  const a = client(),
    b = client();
  await a.send("profile", profile);
  await b.send("profile", profile);
  const { code } = await a.send("create", { key: "organizer" });
  const base = "heat/" + code + "/";
  await a.send(base + "join", {});
  await b.send(base + "join", {});
  await a.send(base + "ready", {});
  now += 10000;
  const h = await b.send(base + "ready", {});
  expect(h.start).toBeNull();
  expect(h.entries[0].ready).toBe(false);
  now += 900000;
  await a.send(base + "ready", {}, 410);
});

test("migration preserves legacy runs and never publishes competition scores to casual boards", async () => {
  const { board } = await import("./board.mjs");
  const legacy = new DatabaseSync(":memory:");
  try {
    const app = express();
    board(app, legacy);
    legacy.exec(
      "INSERT INTO runs(name,mode,score,finish) VALUES('Legacy','solo',300,35)",
    );
    arena(legacy);
    arena(legacy);
    expect(
      legacy.prepare("SELECT score FROM runs WHERE name='Legacy'").get().score,
    ).toBe(300);
    expect(
      legacy.prepare("SELECT count(*) n FROM arena_migrations").get().n,
    ).toBe(6);
    board(app, db);
    const { a, h, call, one } = await heat();
    now = h.start + 6000;
    await call(a, "finish", one);
    expect(db.prepare("SELECT count(*) n FROM fall_runs").get().n).toBe(0);
    expect(db.prepare("SELECT count(*) n FROM heat_results").get().n).toBe(1);
  } finally {
    legacy.close();
  }
});
test("reject missing request marker, stale tab identity and expired credentials", async () => {
  const a = client();
  await a.send("profile", profile);
  const r = await fetch(url + "logout", {
    method: "POST",
    headers: { cookie: a.cookie(), "content-type": "application/json" },
    body: "{}",
  });
  expect(r.status).toBe(403);
  expect(
    (
      await fetch(url + "me", {
        headers: { cookie: a.cookie(), "X-Player": "stale" },
      })
    ).status,
  ).toBe(401);
  expect((await a.send("me")).player.name).toBe("Scout");
  now += 30 * 86400000;
  await a.send("history", undefined, 401);
});

test("cross-game history, personal bests and unique awards survive handoff, restart and recovery", async () => {
  const a = client();
  const { player, recovery } = await a.send("profile", profile);
  const base = {
    player: player.id,
    session: "test-session-0001",
    mode: "endless-arcade",
    reason: "eliminated",
    metrics: {},
    tick: 7200,
    score: 150,
  };
  for (const game of [
    "cloudfall",
    "cloudslice",
    "cloudpulse",
    "skybound",
    "signal-rush",
  ]) {
    const body = { ...base, game, attempt: "test-attempt-" + game };
    if (game === "signal-rush")
      body.metrics = { hits: 150, misses: 0, accuracy: 100 };
    const result = await a.send("runs", body, 201);
    expect(result.best).toBe(150);
    expect(result.newRecord).toBe(true);
    await a.send("runs", body, 409);
  }
  await a.send(
    "runs",
    { ...base, game: "cloudfall", attempt: "test-attempt-second", score: 75 },
    201,
  );
  await a.send(
    "runs",
    { ...base, game: "cloudfall", attempt: "test-attempt-third", score: 560 },
    201,
  );
  const before = await a.send("stats");
  expect(before.totals.played).toBe(7);
  expect(before.totals.seconds).toBeCloseTo(427.2);
  expect(before.records.find((r) => r.game === "cloudfall")).toMatchObject({
    played: 3,
    best: 560,
  });
  expect(before.awards.sort()).toEqual(
    [
      "First Game",
      "Personal Record",
      "Precision Master",
      "Locked On",
      "Lightning Reflexes",
      "Survival Specialist",
      "Five-Game Explorer",
    ].sort(),
  );
  expect(before.history[0]).toMatchObject({
    score: 560,
    best: 560,
    newRecord: true,
    sessionId: base.session,
    playerId: player.id,
    verification: "unverified",
  });
  expect(before.history[1]).toMatchObject({
    score: 75,
    best: 150,
    newRecord: false,
  });
  expect(before.history[0].normalizedScore).toBe(before.history[0].ap);
  await a.send("logout", {});
  await stop();
  await start();
  const b = client();
  await b.send("profile", profile);
  expect((await b.send("stats")).totals.played).toBe(0);
  await b.send(
    "runs",
    { ...base, game: "cloudfall", attempt: "test-other-id" },
    403,
  );
  await a.send("resume", { recovery });
  const after = await a.send("stats");
  after.awards.sort();
  expect(after).toEqual(before);
});
test("invalid casual results are rejected, AP is recalculated and heat records stay separate", async () => {
  const { a, b, h, call, one } = await heat();
  const player = (await a.send("me")).player.id;
  const run = {
    session: "test-session-0001",
    player,
    game: "cloudfall",
    mode: "challenge",
    attempt: "test-casual-123",
    reason: "deadline",
    score: 1500,
    metrics: { rings: 12 },
    tick: 7200,
    ap: 999999,
  };
  for (const bad of [
    { score: -1 },
    { score: 2.5 },
    { score: "100" },
    { score: null },
    { tick: 7201 },
    { mode: "championship" },
    { game: "unknown" },
    { metrics: { rings: -1 } },
  ])
    await a.send("runs", { ...run, ...bad }, 422);
  expect((await a.send("runs", run, 201)).ap).toBe(1000);
  expect((await a.send("stats")).awards).not.toContain(
    "First Competition Victory",
  );
  now = h.start + 6000;
  await call(a, "finish", one);
  await call(b, "leave");
  const stats = await a.send("stats");
  expect(stats.awards).toEqual(
    expect.arrayContaining([
      "First Verified Competition",
      "First Competition Victory",
    ]),
  );
  expect(stats.totals.played).toBe(1);
  expect(stats.verified).toHaveLength(1);
  expect(stats.verified[0]).toMatchObject({
    game: "cloudfall",
    mode: "rival-arena",
    playerId: player,
    verification: "verified",
    normalizedScore: expect.any(Number),
    seconds: expect.any(Number),
  });
  expect((await b.send("stats")).verified).toEqual([]);
  expect((await a.send("stats")).awards).toEqual(stats.awards);
  expect((await b.send("stats")).awards).toEqual([]);
});

function replayBatches(config, alternate = false) {
  if (config.game === "signal-rush") {
    const taps = [
      { ms: alternate ? 500 : 300, cell: config.targets[0] },
      { ms: 1250, cell: (config.targets[1] + 1) % 9 },
    ];
    return [
      ...taps.map((tap, at) => ({ at, inputs: [tap], ms: tap.ms + 40 })),
      { at: 2, inputs: [], ms: 15000, final: true },
    ];
  }
  const sim = simulation(config),
    batches = [];
  while (!sim.done) {
    const at = sim.tick,
      inputs = [];
    while (!sim.done && inputs.length < config.tickRate / 2) {
      const v =
        config.game === "skybound"
          ? alternate
            ? 360
            : 782
          : config.game === "cloudslice"
            ? +(sim.tick % (alternate ? 80 : 138) === 0)
            : +alternate;
      sim.apply(v);
      inputs.push(v);
    }
    batches.push({
      at,
      inputs,
      ms: Math.ceil((1000 * sim.tick) / config.tickRate),
      final: sim.done,
    });
  }
  return batches;
}
for (const game of ["cloudpulse", "cloudslice", "signal-rush", "skybound"]) {
  test(
    game +
      " enforces attempt ownership, ordered input, expiry and server rules",
    async () => {
      const { a, b, c, h, call, one } = await heat(game);
      const { config } = h;
      expect(config.game).toBe(game);
      expect(h.expires).toBe(h.start + deadline(config) + 5000);
      const [first] = replayBatches(config);
      const payload = { ...one, at: 0, inputs: first.inputs };
      await call(a, "input", payload, 409);
      now = h.start;
      await call(a, "finish", payload, 422);
      await call(a, "input", payload, 422);
      now += first.ms;
      for (const challenger of [b, c])
        await call(challenger, "input", payload, 403);
      for (const change of [
        { at: 1 },
        { score: 9999 },
        { inputs: [-1] },
        { config: { ...config, seed: -1 } },
        { config: { ...config, scoring: { ...config.scoring, benchmark: 1 } } },
      ])
        await call(a, "input", { ...payload, ...change }, 422);
      await call(a, "input", payload);
      await call(a, "input", payload, 422);
      now = h.start + 9000;
      expect((await call(a, "watch")).entries[1].online).toBe(false);
      now = h.expires;
      await call(a, "finish", payload, 410);
      expect(await call(a, "watch")).toMatchObject({
        done: true,
        winner: null,
        entries: [{ status: "expired" }, { status: "expired" }],
      });
      expect(db.prepare("SELECT count(*) n FROM heat_streams").get().n).toBe(0);
    },
  );
  for (const alternate of [false, true])
    test(
      game +
        (alternate ? " awards best performance" : " shares exact ties") +
        " across restart",
      async () => {
        const { a, b, h, call, one, two } = await heat(game);
        const batches = [one, two]
          .flatMap((p, i) =>
            replayBatches(h.config, i && alternate).map(
              ({ ms, at, inputs, final }) => ({
                ms,
                payload: { ...p, at, inputs },
                final,
                x: i ? b : a,
              }),
            ),
          )
          .sort((a, b) => a.ms - b.ms);
        let result;
        for (const [i, { ms, payload, final, x }] of batches.entries()) {
          now = h.start + ms;
          if (i === 1) {
            await stop();
            await start();
          }
          if (final) {
            await call(x, "finish", { ...payload, score: 50000 }, 422);
            result = await call(x, "finish", payload);
            await call(x, "finish", payload, 409);
          } else await call(x, "input", payload);
        }
        const [left, right] = result.entries;
        expect(result.done).toBe(true);
        for (const e of result.entries) {
          expect(e.status).toBe("verified");
          expect(e.points).toBe(
            Math.min(
              1000,
              Math.round((e.score * 1000) / h.config.scoring.benchmark),
            ),
          );
          if (game === "signal-rush")
            expect(e.metrics).toMatchObject({
              hits: 1,
              wrong: 1,
              missed: 13,
              accuracy: 7,
            });
        }
        if (!alternate) expect(result.winner).toBe("tie");
        else if (game === "signal-rush")
          expect(result.winner).toBe(left.player);
        else {
          const diff = left.score - right.score || left.ticks - right.ticks;
          expect(result.winner).toBe(
            diff > 0 ? left.player : diff < 0 ? right.player : "tie",
          );
        }
        await stop();
        await start();
        expect(await call(a, "watch")).toMatchObject({
          winner: result.winner,
          entries: result.entries.map(({ score, points, metrics }) => ({
            score,
            points,
            metrics,
          })),
        });
        expect(db.prepare("SELECT count(*) n FROM heat_results").get().n).toBe(
          2,
        );
      },
    );
}
test("Signal rejects impossible taps, duplicates, late and future events", async () => {
  const { a, h, one, call } = await heat("signal-rush");
  const tap = (ms, cell = 2, status = 422, at = 0) =>
    call(a, "input", { ...one, at, inputs: [{ ms, cell }] }, status);
  now = h.start + 500;
  for (const ms of [50, 100, 600, 500.5]) await tap(ms);
  await tap(500, 9);
  await tap(500, 1, 200);
  now += 200;
  await tap(700, 2, 422, 1);
});
test("v1 points cap at the server benchmark and summit finishes win survival ties", () => {
  expect(competitionRules("fake")).toBeNull();
  const c = competitionRules("skybound");
  const run = { score: 4000, tick: 3600, reason: "deadline" };
  expect(scored(c, run).points).toBe(1000);
  expect(scored(c, { ...run, reason: "summit" }).tie).toBeLessThan(
    scored(c, run).tie,
  );
});
test("Signal schedules are reproducible and adjacent targets always move", () => {
  const config = competitionRules("signal-rush");
  expect(targetSequence(config.seed)).toEqual(config.targets);
  expect(config.targets).toHaveLength(15);
  expect(
    config.targets.every((n, i, a) => n >= 0 && n <= 8 && n !== a[i - 1]),
  ).toBe(true);
});
test("CloudPulse full course verifies native distance, fragments and the exact deadline", async () => {
  const { a, b, h, one, call } = await heat("cloudpulse");
  await call(b, "leave");
  const sim = simulation(h.config),
    wave = sim.pulse;
  let result;
  while (!sim.done) {
    const at = sim.tick,
      inputs = [];
    while (!sim.done && inputs.length < 120) {
      const held =
        wave.y > guide(wave.part, wave.x % LENGTH) !== wave.part.reversed;
      inputs.push(+held);
      sim.apply(+held);
    }
    now = h.start + Math.ceil((sim.tick * 1000) / 120);
    result = await call(a, sim.done ? "finish" : "input", {
      ...one,
      inputs,
      at,
    });
  }
  expect(result.entries[0]).toMatchObject({
    status: "verified",
    ticks: 7200,
    reason: "deadline",
    score: 1965,
    points: 1000,
    metrics: { fragments: 9, metres: 1514 },
  });
  expect(result.winner).toBe(result.entries[0].player);
});

test("Skybound verifies a complete official summit through ordered HTTP inputs", async () => {
  const { a, h, one, call } = await heat("skybound");
  // Pin the server fixture to the same mountain used by the solo summit check.
  const config = { ...h.config, seed: 44 };
  db.prepare("UPDATE heats SET rules=? WHERE id=?").run(
    JSON.stringify(config),
    h.id,
  );
  let result;
  for (let at = 0; at < 2610; at += 30) {
    now = h.start + ((at + 30) * 1000) / 60;
    result = await call(a, at === 2580 ? "finish" : "input", {
      ...one,
      config,
      at,
      inputs: Array(30).fill(782),
    });
  }
  expect(result.entries[0]).toMatchObject({
    status: "verified",
    ticks: 2610,
    score: 1820,
    reason: "summit",
    metrics: { metres: 84 },
    points: 910,
  });
});
async function cup(size = 4) {
  const users = new Map(),
    host = client();
  await host.send("profile", profile);
  const settings = {
    key: "organizer",
    games: ["cloudpulse", "signal-rush", "cloudslice"],
    size,
  };
  await host.send("cup", { ...settings, key: "bad" }, 403);
  await host.send(
    "cup",
    { ...settings, games: ["skybound", "skybound", "cloudfall"] },
    400,
  );
  const created = await host.send("cup", settings);
  const act = (x, action, data = {}, status = 200) =>
    x.send("cup/" + created.code + "/" + action, data, status);
  const view = () => client().send("display/" + created.display);
  for (let i = 0; i < size; i++) {
    const player = client();
    const {
      player: { id },
    } = await player.send("profile", { ...profile, name: "Player" + i });
    users.set(id, player);
    await act(player, "join");
    await act(player, "join", {}, 409);
  }
  const [first] = users.values();
  await act(first, "start", { rev: 1 }, 403);
  await act(host, "start", { rev: created.rev }, 409);
  for (const player of users.values()) await act(player, "checkin");
  const wheel = await act(host, "start", { rev: created.rev });
  expect(wheel.phase).toBe("wheel");
  expect(wheel.draw).toBeUndefined();
  await act(first, "reveal", { rev: wheel.rev }, 403);
  const e = await act(host, "reveal", { rev: wheel.rev });
  await act(host, "start", { rev: created.rev }, 409);
  await act(host, "reveal", { rev: e.rev }, 409);
  await act(host, "join", {}, 409);
  expect(e.current.attempt).toBeUndefined();
  const spectator = await view();
  expect(spectator.code).toBeUndefined();
  expect(spectator.draw).toBeUndefined();
  expect(spectator.current.attempt).toBeUndefined();
  expect(spectator.admin).toBe(false);
  expect(spectator.players).toHaveLength(size);
  await act(client(), "launch", {}, 401);
  async function launch() {
    now += 4000;
    eventRouter.tickChampionships();
    const state = await view(),
      round = state.current.id;
    expect(state.phase).toBe("ready");
    await act(host, "launch", { rev: state.rev }, 409);
    const attempts = [];
    for (const id of state.current.ids) {
      const player = users.get(id);
      const data = await act(player, "ready", { round });
      expect(data.current.config).toEqual(state.current.config);
      attempts.push({ id, player, attemptId: data.current.attempt });
    }
    const live = await act(host, "launch", { rev: state.rev });
    expect(live.current.start).toBe(now + 5000);
    expect(new Set(attempts.map((x) => x.attemptId)).size).toBe(
      attempts.length,
    );
    return { live, attempts };
  }
  return {
    host,
    users,
    act,
    view,
    e,
    launch,
    follow: (code) => (created.code = code),
  };
}
for (const size of [4, 8])
  test(
    size +
      " player championship locks draws, verifies ties and advances exactly once",
    async () => {
      const { host, act, view, launch, follow } = await cup(size);
      const games = [];
      for (let i = 0; i < 5; i++) {
        const { live, attempts } = await launch(),
          { config, start: origin } = live.current;
        await act(host, "regenerate", { rev: live.rev }, 409);
        games.push(config.game);
        expect(attempts.length).toBe(i < 3 ? size : i === 3 ? 4 : 2);
        if (i === 3) {
          const [a, b, c, d] = live.standing.map((x) => x.id);
          expect(live.current.ids).toEqual([a, d, b, c]);
        }
        if (i === 4) expect(live.current.ids).toEqual(live.rounds[3].winners);
        const batches = replayBatches(config);
        const first = {
          attemptId: attempts[0].attemptId,
          config,
          at: 0,
          inputs: batches[0].inputs,
        };
        await act(attempts[0].player, "finish", first, 409);
        now = origin + batches[0].ms;
        await act(attempts[1].player, "input", first, 403);
        await act(attempts[0].player, "input", { ...first, score: 5000 }, 422);
        await act(
          attempts[0].player,
          "input",
          { ...first, config: { ...config, seed: -1 } },
          422,
        );
        for (const { ms, at, inputs, final } of batches) {
          now = origin + ms;
          for (const { player, attemptId } of attempts) {
            const body = { attemptId, config, at, inputs };
            await act(player, final ? "finish" : "input", body);
            if (final)
              await act(
                player,
                "finish",
                body,
                [attempts.at(-1).attemptId].includes(attemptId) ? 403 : 409,
              );
          }
        }
        const state = await view();
        expect(state.rounds.length).toBe(i + 1);
        const { player, id, attemptId } = attempts[0];
        const { verified, totals } = await player.send("stats");
        const outcome = state.rounds[i].results[id];
        expect(verified[0]).toMatchObject({
          mode: "championship",
          game: config.game,
          sessionId: live.current.id,
          playerId: id,
          attemptId,
          score: outcome.score,
          normalizedScore: outcome.points,
          seconds: outcome.tick / config.tickRate,
          reason: outcome.reason,
          verification: "verified",
        });
        expect(totals.played).toBe(0);
        expect(state.standing[0].lot).toBe(1);
        expect(
          state.standing.every(
            (row) =>
              row.total === row.points.reduce((a, b) => a + b, 0) &&
              row.total <= 3000,
          ),
        ).toBe(true);
        if (i < 4) {
          expect(state.phase).toBe("break");
          const rotated = await act(host, "regenerate", { rev: state.rev });
          expect(rotated.rounds).toEqual(state.rounds);
          expect(rotated.standing).toEqual(state.standing);
          expect(rotated.id).toBe(state.id);
          follow(rotated.code);
          state.rev = rotated.rev;
          await stop();
          await start();
          expect((await view()).rounds).toEqual(state.rounds);
          await act(host, "reveal", { rev: state.rev });
          await act(host, "reveal", { rev: state.rev }, 409);
        } else {
          expect(state.champion).toBe(state.standing[0].id);
          expect(state.phase).toBe("podium");
          await act(host, "end", { rev: state.rev });
          await act(host, "end", { rev: state.rev }, 409);
          await stop();
          await start();
          expect((await view()).champion).toBe(state.champion);
        }
      }
      expect(new Set(games.slice(0, 3)).size).toBe(3);
      expect(db.prepare("SELECT count(*) n FROM cup_replays").get().n).toBe(
        3 * size + 6,
      );
      expect(db.prepare("SELECT count(*) n FROM heat_results").get().n).toBe(0);
    },
  );
test("live restart requires incident review, void and fresh attempts with the same draw", async () => {
  const { host, act, view, launch } = await cup();
  const { live, attempts } = await launch();
  await stop();
  await start();
  const state = await view();
  expect(state.phase).toBe("review");
  await act(host, "launch", { rev: state.rev }, 409);
  await act(host, "void", { rev: state.rev }, 409);
  await act(
    attempts[0].player,
    "void",
    { rev: state.rev, reason: "test" },
    403,
  );
  const incident = await act(host, "void", {
    rev: state.rev,
    reason: "power loss",
  });
  expect(incident.log[0].reason).toBe("power loss");
  const restart = await act(host, "restart", { rev: incident.rev });
  expect(restart.current.config).toEqual(live.current.config);
  expect(restart.current.id).not.toBe(live.current.id);
  const next = await launch();
  expect(next.attempts[0].attemptId).not.toBe(attempts[0].attemptId);
  now = next.live.current.start + 70000;
  eventRouter.tickChampionships();
  const expired = await view();
  expect(expired.phase).toBe("review");
  expect(expired.champion).toBeUndefined();
  expect(expired.players.every((p) => !p.online)).toBe(true);
  expect(expired.rounds).toHaveLength(0);
});
test("demo bots cannot join ranked heats or generate guest awards", async () => {
  const x = client();
  await x.send("profile", profile);
  const e = await x.send("cup", {
    demo: true,
    size: 8,
    games: ["cloudpulse", "cloudslice", "signal-rush"],
  });
  expect(e.players.filter((p) => p.bot)).toHaveLength(7);
  expect(db.prepare("SELECT count(*) n FROM guests").get().n).toBe(1);
  expect(db.prepare("SELECT count(*) n FROM arcade_awards").get().n).toBe(0);
});
test("lost connection clears pre-start readiness and never awards a default winner", async () => {
  const { host, act, view, users } = await cup();
  now += 4500;
  eventRouter.tickChampionships();
  const { current, rev } = await view();
  for (const user of users.values())
    await act(user, "ready", { round: current.id });
  now += 8200;
  await act(host, "launch", { rev }, 409);
  for (const user of users.values()) await act(user, "watch");
  expect((await view()).current.ready).toEqual([]);
  await act(host, "end", { rev, reason: "Station offline" });
  expect((await view()).phase).toBe("ended");
  expect((await view()).champion).toBeUndefined();
});

test("my events returns only hosted and joined codes and survives restart", async () => {
  const { host, users, e } = await cup();
  const outsider = client();
  await outsider.send("profile", profile);
  await client().send("cups", undefined, 401);
  await outsider.send("cup/" + e.code + "/watch", {});
  expect(await outsider.send("cups")).toEqual([]);
  await stop();
  await start();
  const [player] = users.values();
  const item = {
    code: e.code,
    id: e.id,
    rev: e.rev,
    admin: true,
    joined: 4,
    readyCount: 0,
    name: e.name,
    phase: e.phase,
    created: now,
    size: 4,
    host: true,
    demo: false,
  };
  expect(await host.send("cups")).toEqual([item]);
  expect(await player.send("cups")).toEqual([
    { ...item, host: false, admin: false },
  ]);
});
test("retired invites preserve membership but cannot admit new players, even after recovery", async () => {
  const host = client(),
    member = client(),
    other = client();
  const { recovery } = await host.send("profile", profile);
  const { player } = await member.send("profile", {
    ...profile,
    name: "member",
  });
  await other.send("profile", { ...profile, name: "other" });
  const options = {
    key: "organizer",
    games: ["cloudfall", "cloudslice", "skybound"],
    size: 4,
    name: "Fan finals",
  };
  const original = await host.send("cup", options);
  const path = "cup/" + original.code + "/";
  await member.send(path + "join", {});
  await member.send(path + "checkin", {});
  const demo = await other.send("cup", {
    ...options,
    key: "",
    demo: true,
    size: 8,
  });
  expect(
    (await other.send("cup", { ...options, demo: true, size: 8 })).id,
  ).toBe(demo.id);
  await other.send(path + "regenerate", { rev: 1 }, 403);
  await other.send(path + "authorize", { key: "organizer", rev: 1 }, 403);
  await member.send(path + "regenerate", { rev: 1 }, 403);
  const next = await host.send(path + "regenerate", { rev: 1 });
  expect(next.code).not.toBe(original.code);
  expect(next).toMatchObject({
    id: original.id,
    display: original.display,
    readyCount: 1,
    name: "Fan finals",
    players: [{ id: player.id, ready: true }],
  });
  await other.send(path + "join", {}, 410);
  await other.send(path + "watch", {}, 410);
  await client().send("display/" + original.code, undefined, 404);
  expect((await member.send(path + "watch", {})).code).toBe(next.code);
  const url = "cup/" + next.code + "/";
  await other.send(url + "join", {});
  const recovered = client();
  await stop();
  await start();
  await recovered.send("resume", { recovery });
  const [saved] = await recovered.send("cups");
  expect(saved).toMatchObject({
    joined: 2,
    readyCount: 1,
    host: true,
    admin: false,
    code: next.code,
    id: original.id,
  });
  await recovered.send(url + "regenerate", { rev: 2 }, 403);
  await recovered.send(url + "authorize", { key: "bad", rev: 2 }, 403);
  await recovered.send(url + "authorize", { key: "organizer", rev: 2 });
  await host.send("cups", undefined, 401);
  const again = await recovered.send(url + "regenerate", { rev: 3 });
  expect(again.players.length).toBe(2);
  expect(again.id).toBe(original.id);
  await recovered.send("cup/" + again.code + "/remove", {
    rev: again.rev,
    player: player.id,
  });
  expect(await member.send("cups")).toEqual([]);
});

test("private lobby recovery, atomic transfer, rotation, capacity and authority", async () => {
  const a = client(),
    b = client(),
    c = client();
  for (const [i, user] of [a, b, c].entries())
    await user.send("profile", { ...profile, name: "Player" + i });
  const open = (user) => user.send("cup", { private: true });
  const first = await open(a),
    spare = await open(b);
  expect(first.players).toHaveLength(1);
  expect(first.size).toBe(2);
  expect((await open(a)).code).toBe(first.code);
  const path = (e) => "cup/" + e.code + "/";
  const next = await a.send(path(first) + "regenerate", { rev: first.rev });
  await b.send(path(first) + "join", {}, 410);
  await b.send(path(first) + "watch", {}, 410);
  await b.send("display/" + first.code, undefined, 404);
  await b.send("cup/not-a-code/join", {}, 404);
  expect((await open(b)).code).toBe(spare.code);
  const route = path(next);
  for (const size of [1, 3, 6, 16, "4"])
    await a.send(route + "resize", { rev: next.rev, size }, 409);
  const eight = await a.send(route + "resize", { rev: next.rev, size: 8 });
  expect(eight.size).toBe(8);
  const two = await a.send(route + "resize", { rev: eight.rev, size: 2 });
  const joined = await b.send(route + "join", {});
  expect(joined.players).toHaveLength(2);
  await b.send(path(spare) + "watch", {}, 404);
  await a.send(route + "regenerate", { rev: two.rev }, 409);
  await a.send(route + "regenerate", { rev: joined.rev }, 409);
  await a.send(route + "start", { rev: joined.rev }, 409);
  await b.send(route + "resize", { rev: joined.rev, size: 4 }, 403);
  await b.send(route + "identity", { ...profile, name: " player0 " }, 409);
  expect((await b.send("me")).player.name).toBe("Player1");
  await b.send(route + "checkin", {});
  const edited = await b.send(route + "identity", {
    ...profile,
    name: "Raven",
    avatar: 3,
  });
  expect(edited.players[1]).toMatchObject({
    name: "Raven",
    avatar: 3,
    ready: false,
  });
  expect((await b.send("me")).player.name).toBe("Raven");
  const third = await open(c);
  await c.send(route + "join", {}, 409);

  expect((await open(c)).code).toBe(third.code);
  await b.send(route + "checkin", {});
  const switched = await b.send(path(third) + "join", {});
  expect(switched.players[1]).toMatchObject({ name: "Raven", ready: false });
  expect((await open(a)).players).toHaveLength(1);
  await b.send(route + "join", {});
  await a.send(path(third) + "join", {});
  expect((await open(b)).admin).toBe(true);
  await stop();
  await start();
  expect((await open(b)).code).toBe(next.code);
  expect((await open(a)).code).toBe(third.code);
  await b.send(route + "leave", {});
  expect((await open(b)).code).not.toBe(next.code);
});
test("private idle expiry spares active lobbies and archives interrupted competitions", async () => {
  const a = client(),
    b = client(),
    c = client();
  for (const [i, user] of [a, b, c].entries())
    await user.send("profile", { ...profile, name: "Player" + i });
  const start = async (user) =>
    (await user.send("cup", { private: true })).code;
  const code = await start(a),
    idle = await start(c);
  const path = "cup/" + code + "/";
  now += 1700000;
  await a.send(path + "watch", {});
  now += 130000;
  eventRouter.tickChampionships();
  await c.send("cup/" + idle + "/join", {}, 404);
  expect(await start(a)).toBe(code);
  const joined = await b.send(path + "join", {});
  await a.send(path + "checkin", {});
  await b.send(path + "checkin", {});
  await a.send(path + "start", { rev: await pickLineup(a, path, joined) });
  now += 86401000;
  eventRouter.tickChampionships();
  expect((await a.send(path + "watch", {})).phase).toBe("ended");
  expect(await start(a)).not.toBe(code);
});

async function pickLineup(host, path, state) {
  for (let i = 1; i <= 3; i++) {
    const rev = state.rev;
    await host.send(path + "start", { rev }, 409);
    state = await host.send(path + "spin", { rev });
    expect(new Set(state.lineup).size).toBe(i);
    await host.send(path + "spin", { rev: state.rev }, 409);
    await host.send(path + "start", { rev: state.rev }, 409);
    now += 2400;
    await host.send(path + "spin", { rev }, 409);
  }
  await host.send(path + "spin", { rev: state.rev }, 409);
  return state.rev;
}

for (const [format, sizes] of Object.entries({
  flexible: [2, 3, 4, 5, 7, 8, 16],
})) {
  for (const size of sizes)
    test(
      format + " " + size + " synchronized verified players",
      async () => {
        const users = new Map();
        for (let i = 0; i <= size; i++) {
          const user = client(),
            { player } = await user.send("profile", {
              ...profile,
              name: "Fan" + i,
            });
          users.set(player.id, user);
        }
        const [host, other, ...rest] = users.values(),
          outsider = rest.at(-1) ?? [...users.values()].at(-1);
        const options = {
          private: true,
          format,
          size,
          creationId: crypto.randomUUID(),
        };
        const room = await host.send("cup", options);
        expect(room.code).toMatch(/^[A-F0-9]{32}$/);
        expect((await host.send("cup", options)).id).toBe(room.id);
        const act = (u, a, b = {}, status) =>
          u.send("cup/" + room.code + "/" + a, b, status);
        const view = () => host.send("display/" + room.display);
        await act(host, "start", { rev: room.rev }, 409);
        const entrants = [...users.values()].slice(0, size);
        await Promise.all(entrants.slice(1).map((u) => act(u, "join")));
        if (format !== "flexible" || size === 16)
          await act(outsider, "join", {}, 409);
        const rounds = 3;
        let state = await view();
        for (let i = 0; i < rounds; i++) {
          if (i === 0) {
            await act(other, "spin", { rev: state.rev }, 403);
            state.rev = await pickLineup(host, "cup/" + room.code + "/", state);
            await Promise.all(entrants.map((u) => act(u, "checkin")));
            await act(other, "start", { rev: state.rev }, 403);
            state = await act(host, "start", { rev: state.rev });
            await act(outsider, "join", {}, 409);
            await outsider.send("invitation/" + room.code, undefined, 409);
          }
          const automatic = size === 2 && i > 0;
          if (automatic) {
            // The server starts later games for a pair, exactly once.
            await act(host, "reveal", { rev: state.rev }, 409);
            now = state.nextAt - 1;
            await Promise.all(entrants.map((u) => act(u, "watch")));
            eventRouter.tickChampionships();
            expect((await view()).phase).toBe("break");
            now += 1;
            eventRouter.tickChampionships();
            state = await view();
            const { id } = state.current;
            eventRouter.tickChampionships();
            expect((await view()).current.id).toBe(id);
          } else if (i) state = await act(host, "reveal", { rev: state.rev });
          expect(state.phase).toBe(automatic ? "live" : "ready");
          expect(state.current.config.game).toBe(state.lineup[i]);
          await act(host, "spin", { rev: state.rev }, 409);
          eventRouter.tickChampionships();
          state = await view();
          const { config, id, ids } = state.current;
          expect(ids.length).toBe(size);
          const attempts = await Promise.all(
            ids.map(async (pid) => {
              const user = users.get(pid),
                snapshot = await act(user, automatic ? "watch" : "ready", {
                  round: id,
                });
              expect(snapshot.current.config).toEqual(config);
              return { user, attemptId: snapshot.current.attempt };
            }),
          );
          expect(new Set(attempts.map((x) => x.attemptId)).size).toBe(
            ids.length,
          );
          const live = automatic
            ? state
            : await act(host, "launch", { rev: state.rev });
          const batches =
            config.game === "cloudfall" && !config.turnBased
              ? [
                  {
                    inputs: Array(575).fill(49),
                    final: true,
                    ms: Math.ceil((575 * 1000) / config.tickRate),
                  },
                ]
              : replayBatches(config);
          for (const { ms, inputs, final, at } of batches) {
            now = live.current.start + ms;
            await Promise.all(
              attempts.map(({ user, attemptId }) =>
                act(user, final ? "finish" : "input", {
                  attemptId,
                  config,
                  inputs,
                  at,
                }),
              ),
            );
          }
          state = await view();
          if (size === 2) {
            expect(state.phase).toBe(i === 2 ? "podium" : "break");
            expect(Object.keys(state.rounds[i].results)).toHaveLength(2);
            expect(state[i === 2 ? "resultsAt" : "nextAt"]).toBeGreaterThan(
              now,
            );
          }
          expect(state.rounds).toHaveLength(i + 1);
          expect(state.rounds[i].winners.length).toBe(1);
          expect(
            (await attempts[0].user.send("stats")).verified[0],
          ).toMatchObject({
            mode: "championship",
            sessionId: id,
            normalizedScore: state.rounds[i].results[ids[0]].points,
          });
          for (const row of state.standing)
            expect(row.total).toBe(
              state.rounds.reduce(
                (sum, r) => sum + r.results[row.id].points,
                0,
              ),
            );
        }
        expect(state.phase).toBe("podium");
        if (size === 2) {
          expect(state.isDraw).toBe(true);
          expect(state.champion).toBeUndefined();
          for (const user of entrants) {
            const saved = await act(user, "watch");
            expect(saved.standing).toEqual(state.standing);
            expect(saved.current).toBeNull();
            expect(saved.rev).toBe(state.rev);
          }
        } else {
          expect(state.champion).toBe(state.standing[0].id);
          expect(state.champion).toBe(
            state.players.find((p) => p.lot === 1).id,
          );
        }
      },
      90000,
    );
}

test("invitation seating, host transfer, expiry and active lobby conflicts", async () => {
  const first = client(),
    other = client(),
    extra = client();
  for (const [i, user] of [first, other, extra].entries())
    await user.send("profile", { ...profile, name: "Crew" + i });
  for (const size of [0, 1, 3, 6, 16, "2"])
    await first.send("cup", { private: true, format: "fixed", size }, 400);
  await first.send("cup", { private: true, format: "unknown" }, 400);
  const settings = {
    private: true,
    format: "flexible",
    creationId: crypto.randomUUID(),
  };
  const [room, repeated] = await Promise.all([
    first.send("cup", settings),
    first.send("cup", settings),
  ]);
  expect(room.code).toBe(repeated.code);
  const url = "cup/" + room.code + "/",
    check = "invitation/" + room.code;
  await other.send("cup", { private: true, format: "rival" }, 400);
  const spare = await other.send("cup", {
    private: true,
    format: "fixed",
    size: 2,
  });
  expect((await other.send(check)).member).toBe(false);
  const joined = await other.send(url + "join", {});
  await extra.send("invitation/" + spare.code, undefined, 404);
  expect((await other.send(check)).member).toBe(true);
  await first.send(url + "regenerate", { rev: joined.rev }, 409);
  await first.send(url + "resize", { rev: joined.rev, size: 4 }, 409);
  await first.send(
    url + "remove",
    { rev: joined.rev, player: joined.players[1].id },
    409,
  );
  const state = await first.send(url + "leave", {});
  expect(state.host).toBe(false);
  expect((await other.send(url + "watch", {})).host).toBe(true);
  await first.send(url + "start", { rev: state.rev }, 403);
  now += 1800001;
  await extra.send(check, undefined, 404);
  expect((await other.send("cups")).length).toBe(0);
});
for (const size of [2, 4, 8])
  test(
    "Sequential fixed tournament " +
      size +
      " verifies turns, tied boundaries, recovery and rematch",
    async () => {
      const users = new Map();
      for (let i = 0; i < size; i++) {
        const u = client(),
          { player } = await u.send("profile", {
            ...profile,
            name: "Turn" + i,
          });
        users.set(player.id, u);
      }
      const ids = [...users.keys()],
        host = users.get(ids[0]);
      const room = await host.send("cup", {
        private: true,
        format: "fixed",
        size,
      });
      const act = (id, a, b = {}, status = 200) =>
        users.get(id).send("cup/" + room.code + "/" + a, b, status);
      const view = () => host.send("display/" + room.display);
      for (const id of ids.slice(1)) await act(id, "join");
      await act(ids[0], "start", { rev: (await view()).rev }, 409);
      if (size === 2)
        await pickLineup(host, "cup/" + room.code + "/", await view());
      for (const id of ids) await act(id, "checkin");
      let state = await act(ids[0], "start", { rev: (await view()).rev });
      const order = [],
        configs = new Map();
      while (state.current) {
        const { active, game, tie, count } = state.turn;
        expect(count).toBeLessThan(35);
        if (!tie) order.push(active);
        const { start: origin, config } = state.current;
        if (configs.has(game)) expect(config).toEqual(configs.get(game));
        configs.set(game, config);
        const watcher = ids.find((id) => id !== active);
        expect((await act(watcher, "watch")).current.attempt).toBeUndefined();
        const attemptId = (await act(active, "watch")).current.attempt;
        const payload = { attemptId, config, inputs: [], at: 0 };
        await act(active, "finish", payload, 409);
        now = origin;
        eventRouter.tickChampionships();
        await act(watcher, "finish", payload, 403);
        await act(active, "finish", { ...payload, score: 9999 }, 422);
        const batches = tie
          ? [
              {
                ms: 200 + ids.indexOf(active) * 50,
                inputs: [
                  {
                    cell: config.targets[0],
                    ms: 200 + ids.indexOf(active) * 50,
                  },
                ],
                at: 0,
              },
              { ms: deadline(config), inputs: [], at: 1, final: true },
            ]
          : replayBatches(config);
        for (const { ms, inputs, final, at } of batches) {
          now = origin + ms;
          const body = { attemptId, config, inputs, at };
          const data = await act(active, final ? "finish" : "input", body);
          if (final && size === 2 && count === 6) {
            expect(data.phase).toBe("podium");
            await act(active, "finish", body, 403);
            await stop();
            await start();
            for (const pid of ids) {
              const saved = await act(pid, "watch");
              expect(saved.phase).toBe("podium");
              expect(saved.current).toBeNull();
              expect(saved.standing).toEqual(data.standing);
              expect(saved.rev).toBe(data.rev);
            }
          } else if (final && size === 2 && count % 2 === 0) {
            // Both players finished this game, so both see it before the next.
            expect(data.phase).toBe("break");
            expect(data.current).toBeNull();
            expect(
              Object.keys(data.turn.rows[count / 2 - 1].results),
            ).toHaveLength(2);
            expect(data.rounds).toHaveLength(count / 2);
            await act(active, "finish", body, 403);
            await stop();
            await start();
            expect((await act(watcher, "watch")).rounds).toEqual(data.rounds);
            now = data.nextAt;
            for (const pid of ids) await act(pid, "watch");
          } else if (final) {
            expect(data.phase).toBe("replay");
            expect(data.current.results[active].score).toBeGreaterThanOrEqual(
              0,
            );
            await act(active, "finish", body, 409);
          } else if (at === 0) {
            expect((await view()).current.samples).toEqual(inputs);
            const delta = await act(watcher, "watch", {
              round: state.current.id,
              offset: inputs.length,
            });
            expect(delta.current.sampleOffset).toBe(inputs.length);
            expect(delta.current.samples).toEqual([]);
            if (count === 1) {
              await stop();
              await start();
              expect((await act(active, "watch")).current.attempt).toBe(
                attemptId,
              );
            }
          }
        }
        now += 2300;
        eventRouter.tickChampionships();
        state = await view();
        expect(state.players).toHaveLength(size);
        if (state.turn.eliminated.length)
          expect(
            (await act(state.turn.eliminated[0], "watch")).current?.attempt,
          ).toBeUndefined();
      }
      expect(order).toEqual(
        size === 2
          ? [ids[0], ids[1], ids[0], ids[1], ids[0], ids[1]]
          : size === 4
            ? [...ids, ...ids.slice(0, 2)]
            : [...ids, ...ids.slice(0, 4), ...ids.slice(0, 2)],
      );
      expect(state.phase).toBe("podium");
      if (size === 2) {
        expect(state.isDraw).toBe(true);
        expect(state.champion).toBeUndefined();
        expect(state.turn.count).toBe(6);
      } else expect(state.champion).toBe(ids[0]);
      expect(state.standing).toHaveLength(size);
      expect(state.rounds.filter((r) => !r.tie)).toHaveLength(
        size === 4 ? 2 : 3,
      );
      expect(state.rounds.some((r) => r.tie)).toBe(size !== 2);
      const verified = (await host.send("stats")).verified;
      expect(verified).toHaveLength(state.rounds.length);
      expect(
        verified.every((x) => x.mode === "championship" && x.seconds > 0),
      ).toBe(true);
      const admin = (await act(ids[0], "watch")).hostId;
      if (size === 2) {
        for (const pid of ids) await act(pid, "watch");
        const next = await act(
          ids.find((pid) => pid !== admin),
          "rematch",
        );
        expect(next).toMatchObject({
          code: room.code,
          phase: "lobby",
          rounds: [],
          lineup: [],
          standing: [],
          current: null,
        });
        expect(next.turn).toBeUndefined();
      } else {
        const next = await users
          .get(admin)
          .send("cup/" + room.code + "/rematch", { rev: (await view()).rev });
        expect(next).toMatchObject({ phase: "lobby", size, rounds: [] });
        expect(next.code).not.toBe(room.code);
        expect(next.turn).toBeUndefined();
        expect((await view()).phase).toBe("ended");
        expect((await view()).standing).toEqual(state.standing);
      }
      expect((await host.send("stats")).verified).toEqual(verified);
      await host.send("cup", { private: true, format: "fixed", size });
      expect((await host.send("stats")).verified).toEqual(verified);
    },
    30000,
  );
test("restart closes an old two-player tie-break using only the original three scores", async () => {
  const host = client();
  const guest = client();
  const a = (await host.send("profile", profile)).player.id;
  const b = (await guest.send("profile", { ...profile, name: "Pilot" })).player
    .id;
  const room = await host.send("cup", {
    private: true,
    format: "fixed",
    size: 2,
  });
  const path = "cup/" + room.code + "/";
  await guest.send(path + "join", {});
  const rev = await pickLineup(host, path, await host.send(path + "watch", {}));
  for (const user of [host, guest]) await user.send(path + "checkin", {});
  await host.send(path + "start", { rev });
  const old = JSON.parse(
    db.prepare("SELECT state FROM cups WHERE code=?").get(room.code).state,
  );
  old.rounds = old.turn.rows;
  for (const [i, row] of old.rounds.entries())
    row.results = { [a]: { points: i }, [b]: { points: 2 - i } };
  old.draw.push(competitionRules("signal-rush"));
  Object.assign(old.turn, { tie: true, game: 3, count: 7, rows: [] });
  db.prepare("UPDATE cups SET state=? WHERE code=?").run(
    JSON.stringify(old),
    room.code,
  );
  await stop();
  await start();
  const saved = await guest.send(path + "watch", {});
  expect(saved).toMatchObject({ phase: "podium", isDraw: true, current: null });
  expect(saved.standing.map((p) => p.total)).toEqual([3, 3]);
  expect(saved.rounds).toHaveLength(3);
  expect(saved.turn.count).toBe(6);
  expect((await host.send(path + "watch", {})).rev).toBe(saved.rev);
});

test("Fixed hosts migrate, absent turns expire and a surrender locks the active seat", async () => {
  const a = client(),
    b = client(),
    outsider = client();
  const first = (await a.send("profile", profile)).player;
  const second = (await b.send("profile", { ...profile, name: "Pilot" }))
    .player;
  await outsider.send("profile", { ...profile, name: "Guest" });
  const room = await a.send("cup", { private: true, format: "fixed", size: 2 });
  const path = "cup/" + room.code + "/";
  await b.send(path + "join", {});
  await outsider.send(path + "watch", {}, 403);
  now += 16000;
  const migrated = await b.send(path + "watch", {});
  expect(migrated.hostId).toBe(second.id);
  migrated.rev = await pickLineup(b, path, migrated);
  await a.send(path + "checkin", {});
  await b.send(path + "checkin", {});
  await a.send(path + "start", { rev: migrated.rev }, 403);
  let state = await b.send(path + "start", { rev: migrated.rev });
  expect(state.turn.active).toBe(first.id);
  expect(state.current.attempt).toBeUndefined();
  now = state.current.start + 15001;
  eventRouter.tickChampionships();
  state = await b.send(path + "watch", {});
  expect(state.current.results[first.id].reason).toBe("disconnected");
  now += 2200;
  eventRouter.tickChampionships();
  state = await b.send(path + "watch", {});
  expect(state.turn.active).toBe(second.id);
  now = state.current.start;
  eventRouter.tickChampionships();
  const body = { attemptId: state.current.attempt };
  await a.send(path + "surrender", body, 409);
  const locked = await b.send(path + "surrender", body);
  expect(locked.phase).toBe("break");
  expect(locked.rounds[0].results[second.id].reason).toBe("surrender");
  await b.send(path + "surrender", body, 409);
  // The next game waits for an absent player, but not forever.
  now = locked.nextAt + 9000;
  await a.send(path + "watch", {});
  eventRouter.tickChampionships();
  expect((await a.send(path + "watch", {})).phase).toBe("break");
  now = locked.nextAt + 30000;
  eventRouter.tickChampionships();
  state = await a.send(path + "watch", {});
  expect(state.turn).toMatchObject({ active: first.id, game: 1 });
  now = state.current.start;
  eventRouter.tickChampionships();
  now = state.current.start + deadline(state.current.config) + 5001;
  eventRouter.tickChampionships();
  expect(
    (await a.send(path + "watch", {})).current.results[first.id].reason,
  ).toBe("timeout");
  // All remaining players fail to return.
  for (let i = 0; i < 6; i++) {
    now += 40000;
    eventRouter.tickChampionships();
    state = await a.send("display/" + room.display);
    if (!state.current) break;
    now = state.current.start + deadline(state.current.config) + 5001;
    eventRouter.tickChampionships();
  }
  expect(state.phase).toBe("podium");
  expect(state.champion).toBeUndefined();
  expect(state.isDraw).toBe(true);
  expect((await a.send("stats")).verified).toEqual([]);
});

for (const format of ["fixed", "flexible"])
  test(
    "Play Again repeatedly opens a fresh " +
      format +
      " room despite stale and active rooms",
    async () => {
      const users = [client(), client(), client(), client()];
      const ids = [];
      for (const [i, user] of users.entries())
        ids.push(
          (await user.send("profile", { ...profile, name: "Again" + i })).player
            .id,
        );
      const [host, friend, other, outsider] = users;
      const settings = { private: true, format, size: 2 };
      const begin = async (room, players) => {
        const path = "cup/" + room.code + "/";
        for (const user of players.slice(1)) await user.send(path + "join", {});
        const rev = await pickLineup(
          players[0],
          path,
          await players[0].send(path + "watch", {}),
        );
        for (const user of players) await user.send(path + "checkin", {});
        return players[0].send(path + "start", { rev });
      };
      const patch = (code, change) => {
        const row = db.prepare("SELECT state FROM cups WHERE code=?").get(code);
        const e = JSON.parse(row.state);
        change(e);
        db.prepare("UPDATE cups SET state=? WHERE code=?").run(
          JSON.stringify(e),
          code,
        );
      };
      const stored = (code) =>
        JSON.parse(
          db.prepare("SELECT state FROM cups WHERE code=?").get(code).state,
        );
      const finish = (code) =>
        patch(code, (e) => {
          e.phase = "podium";
          e.current = null;
          e.champion = e.owner;
          e.standing = e.players.map((p) => ({
            id: p.id,
            points: [5],
            total: 5,
          }));
        });
      // An interrupted match from an earlier evening still seats the host.
      const stale = await host.send("cup", settings);
      await begin(stale, [host, other]);
      patch(stale.code, (e) => {
        e.phase = "review";
        delete e.turn;
      });
      now += 200000;
      let room = await host.send("cup", settings);
      const seen = new Set([stale.code, room.code]);
      await begin(room, [host, friend]);
      const early = "cup/" + room.code + "/rematch";
      await host.send(early, {}, 409);

      for (const guest of [friend, other, friend]) {
        finish(room.code);
        const path = "cup/" + room.code + "/";
        await outsider.send(path + "rematch", {}, 403);
        // A previous opponent has already moved on to another active match.
        const elsewhere = await friend.send("cup", settings);
        await begin(elsewhere, [friend, outsider]);
        if (stored(room.code).players.some((p) => p.id === ids[2]))
          await other.send(path + "leave", {});
        expect((await host.send(path + "rematch", {})).opponent).toBe(
          "missing",
        );
        const opened = await Promise.all([
          host.send(path + "new-room", {}),
          host.send(path + "new-room", {}),
        ]);
        const next = await host.send(
          "cup/" + opened[0].destination + "/watch",
          {},
        );
        expect(opened[1].destination).toBe(next.code);
        expect(seen.has(next.code)).toBe(false);
        seen.add(next.code);
        expect(next).toMatchObject({
          phase: "lobby",
          admin: true,
          rounds: [],
          standing: [],
          lineup: [],
          current: null,
        });
        expect(next.id).not.toBe(room.id);
        expect(next.champion).toBeUndefined();
        expect(next.players.map((p) => [p.id, p.ready])).toEqual([
          [ids[0], false],
        ]);
        expect(stored(room.code).phase).toBe("ended");
        expect(stored(room.code).champion).toBe(ids[0]);
        expect(stored(stale.code).phase).toBe("ended");
        // The opponent's own match is untouched.
        expect(["reveal", "ready"]).toContain(stored(elsewhere.code).phase);
        const hosted = (await host.send("cups")).filter(
          (x) => x.phase !== "ended",
        );
        expect(hosted.map((x) => x.code)).toEqual([next.code]);
        expect(
          (await outsider.send("display/" + room.display)).nextRoom,
        ).toBeUndefined();
        await begin(next, [host, guest]);
        // Returning to the old results never duplicates a running match.
        expect((await host.send(path + "new-room", {})).destination).toBe(
          next.code,
        );
        room = next;
      }
      expect((await host.send("me")).player.id).toBe(ids[0]);
    },
    30000,
  );
for (const scenario of [
  "host leaves",
  "guest leaves",
  "reconnect",
  "timeout",
  "both ready",
])
  test("Play Again: " + scenario, async () => {
    const host = client(),
      friend = client();
    const owner = (await host.send("profile", profile)).player;
    await friend.send("profile", { ...profile, name: "Friend" });
    const room = await host.send("cup", {
      private: true,
      format: "fixed",
      size: 2,
    });
    const path = "cup/" + room.code + "/";
    await friend.send(path + "join", {});
    const { state } = db
      .prepare("SELECT state FROM cups WHERE code=?")
      .get(room.code);
    db.prepare("UPDATE cups SET state=? WHERE code=?").run(
      JSON.stringify({
        ...JSON.parse(state),
        phase: "podium",
        champion: owner.id,
        draw: [],
        turn: { game: 0, field: [owner.id], eliminated: [], rows: [] },
      }),
      room.code,
    );
    const [remaining, leaving] =
      scenario === "host leaves" ? [friend, host] : [host, friend];
    if (scenario.endsWith("leaves")) await leaving.send(path + "leave", {});
    if (scenario === "timeout") now += 16000;
    if (scenario.endsWith("leaves") || scenario === "timeout") {
      const response = await remaining.send(path + "rematch", {});
      expect(response.opponent).toBe("missing");
      expect(response.destination).toBeUndefined();
      const { destination } = await remaining.send(path + "new-room", {});
      const fresh = await remaining.send("cup/" + destination + "/watch", {});
      expect(fresh.admin).toBe(true);
      expect(fresh.players).toHaveLength(1);
      expect(fresh.code).not.toBe(room.code);
      expect(
        (await leaving.send(path + "watch", {})).destination,
      ).toBeUndefined();
      return;
    }
    if (scenario === "reconnect") {
      now += 9000;
      expect((await host.send(path + "rematch", {})).opponent).toBe(
        "reconnecting",
      );
      await friend.send(path + "watch", {});
      expect((await host.send(path + "watch", {})).opponent).toBe("online");
    }
    // Simultaneous clicks reset the room once and mark both players ready.
    if (scenario === "both ready") {
      await Promise.all([
        host.send(path + "rematch", {}),
        friend.send(path + "rematch", {}),
      ]);
    } else {
      const reset = await friend.send(path + "rematch", {});
      expect(reset.code).toBe(room.code);
      expect(reset.readyCount).toBe(1);
      const seen = await host.send(path + "watch", {});
      expect(seen.phase).toBe("lobby");
      expect(seen.players.map((p) => p.ready)).toEqual([false, true]);
      await host.send(path + "checkin", {});
    }
    const fresh = await host.send(path + "watch", {});
    expect(fresh).toMatchObject({
      id: room.id,
      code: room.code,
      phase: "lobby",
      hostId: owner.id,
      readyCount: 2,
      rounds: [],
      lineup: [],
      standing: [],
      current: null,
    });
    expect(fresh.champion).toBeUndefined();
    expect(fresh.players).toHaveLength(2);
    expect(await host.send("cups")).toHaveLength(1);
    if (scenario === "reconnect") {
      now += 9000;
      expect((await host.send(path + "watch", {})).readyCount).toBe(0);
      for (const user of [host, friend]) await user.send(path + "checkin", {});
    }
    const begin = async () => {
      const rev = await pickLineup(
        host,
        path,
        await host.send(path + "watch", {}),
      );
      return host.send(path + "start", { rev });
    };
    const started = await begin();
    expect(started.phase).toBe("reveal");
    expect(new Set(started.lineup).size).toBe(3);
    expect((await friend.send(path + "watch", {})).current.id).toBe(
      started.current.id,
    );
    if (scenario === "both ready") {
      for (let match = 0; match < 2; match++) {
        for (let i = 0; i < 6; i++) {
          const user = i % 2 ? friend : host;
          const state = await user.send(path + "watch", {});
          expect(state.turn.game).toBe(Math.floor(i / 2));
          now = state.current.start;
          eventRouter.tickChampionships();
          for (const player of [host, friend])
            await player.send(path + "watch", {});
          const after = await user.send(path + "surrender", {
            attemptId: state.current.attempt,
          });
          now = after.nextAt ?? now + 2200;
          for (const player of [host, friend])
            await player.send(path + "watch", {});
          eventRouter.tickChampionships();
        }
        const done = await host.send(path + "watch", {});
        expect(done.phase).toBe("podium");
        expect(done.rounds).toHaveLength(3);
        for (const user of match ? [friend, host] : [host, friend])
          expect((await user.send(path + "rematch", {})).code).toBe(room.code);
        await begin();
      }
      // A late click cannot reset a match that is already running.
      await host.send(path + "rematch", {}, 409);
      await friend.send(path + "rematch", {}, 403);
    }
  });

test("Flexible pairs resume after a refresh, wait for absences and keep history through Play Again", async () => {
  const host = client(),
    friend = client(),
    outsider = client();
  const a = (await host.send("profile", profile)).player.id;
  const b = (await friend.send("profile", { ...profile, name: "Pilot" })).player
    .id;
  await outsider.send("profile", { ...profile, name: "Guest" });
  const room = await host.send("cup", { private: true, format: "flexible" });
  const path = "cup/" + room.code + "/";
  await friend.send(path + "join", {});
  const rev = await pickLineup(host, path, await host.send(path + "watch", {}));
  for (const user of [host, friend]) await user.send(path + "checkin", {});
  let state = await host.send(path + "start", { rev });
  for (const user of [host, friend])
    await user.send(path + "ready", { round: state.current.id });
  state = await host.send(path + "launch", { rev: state.rev });
  for (let game = 0; game < 3; game++) {
    const { config, start: origin } = state.current;
    for (const [i, user] of [host, friend].entries()) {
      const attemptId = (await user.send(path + "watch", {})).current.attempt;
      const batches = replayBatches(config, !!i);
      for (const { at, inputs, final, ms } of batches) {
        now = origin + ms;
        const body = { attemptId, config, inputs, at };
        const data = await user.send(path + (final ? "finish" : "input"), body);
        if (!at && !final) {
          // A refreshed player gets their own run back. Nobody else does.
          const own = await user.send(path + "watch", {});
          expect(own.current.samples).toEqual(inputs);
          const other = await (i ? host : friend).send(path + "watch", {});
          expect(other.current.samples).toEqual([]);
          expect(
            (await outsider.send("display/" + room.display)).current.samples,
          ).toBeUndefined();
        }
        if (final && !i) {
          // The next game never starts while one player is still playing.
          expect(data.phase).toBe("live");
          expect(data.current.results[a].score).toBeGreaterThanOrEqual(0);
          await user.send(path + "finish", body, 409);
          now += 1;
        }
        if (final && i) await user.send(path + "finish", body, 403);
      }
    }
    state = await host.send(path + "watch", {});
    expect(state.rounds).toHaveLength(game + 1);
    if (game === 2) break;
    // Points count once the whole match is complete.
    expect((await client().send("leaderboard")).total).toBe(0);
    expect(state.phase).toBe("break");
    // The other player is offline when the next game would start.
    now = state.nextAt + 60000;
    await host.send(path + "watch", {});
    eventRouter.tickChampionships();
    expect((await host.send(path + "watch", {})).phase).toBe("break");
    await stop();
    await start();
    await friend.send(path + "watch", {});
    eventRouter.tickChampionships();
    const views = await Promise.all(
      [host, friend].map((user) => user.send(path + "watch", {})),
    );
    expect(views.map((v) => v.phase)).toEqual(["live", "live"]);
    expect(views[0].current.id).toBe(views[1].current.id);
    expect(views[0].current.start).toBe(views[1].current.start);
    state = views[0];
  }
  expect(state.phase).toBe("podium");
  const before = [];
  for (const user of [host, friend])
    before.push((await user.send("stats")).verified);
  expect(before.map((x) => x.length)).toEqual([3, 3]);
  const ranks = await host.send("leaderboard");
  expect(ranks.players.map((p) => p.points)).toEqual(
    state.standing.map((row) => row.total),
  );
  expect(ranks.me.points).toBe(state.standing.find((x) => x.id === a).total);
  await friend.send(path + "watch", {});
  const reset = await friend.send(path + "rematch", {});
  expect(reset).toMatchObject({ code: room.code, phase: "lobby", rounds: [] });
  expect(reset.players.map((p) => p.id)).toEqual([a, b]);
  for (const [i, user] of [host, friend].entries())
    expect((await user.send("stats")).verified).toEqual(before[i]);
  await outsider.send(path + "join", {}, 409);
  // Clearing the room for a rematch or restarting keeps the ranking.
  await stop();
  await start();
  expect(await host.send("leaderboard")).toEqual(ranks);
  // Browser-reported casual scores never reach it, and it cannot be posted to.
  const casual = {
    player: a,
    attempt: "casual-attempt-1",
    session: "casual-session-1",
    game: "cloudfall",
    mode: "endless-arcade",
    score: 999999,
    tick: 1200,
    reason: "eliminated",
    metrics: {},
  };
  await host.send("runs", casual, 201);
  const posted = await fetch(url + "leaderboard", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Arena": "1",
      cookie: host.cookie(),
    },
    body: JSON.stringify({ player: a, points: 999999 }),
  });
  expect(posted.status).toBe(404);
  expect(await host.send("leaderboard")).toEqual(ranks);
});
