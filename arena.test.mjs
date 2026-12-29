import { test, expect, beforeEach, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import express from "express";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { arena } from "./arena.mjs";
import { createRun, step, LIMIT } from "./src/cloudfall/engine.ts";
let db, server, url, file, now;
async function start() {
  db = new DatabaseSync(file);
  const app = express();
  app.use(
    "/arena",
    arena(
      db,
      () => {},
      () => now,
      "organizer",
    ),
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
async function heat() {
  const [a, b, c] = [client(), client(), client()];
  for (const x of [a, b, c]) await x.send("profile", profile);
  await a.send("create", { key: "bad" }, 403);
  const { code } = await a.send("create", { key: "organizer" });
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
  now = h.start + 65000;
  await call(b, "finish", two, 410);
  const end = await call(a, "watch");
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
    ).toBe(2);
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
      "Survival Specialist",
      "Five-Game Explorer",
    ].sort(),
  );
  expect(before.history[0].score).toBe(560);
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
  expect((await a.send("stats")).awards).toEqual(stats.awards);
  expect((await b.send("stats")).awards).toEqual([]);
});
