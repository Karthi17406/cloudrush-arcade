// Repeated Play Again with a different opponent. turns-check.mjs covers the
// first Play Again after a fully played match, so the two can run in parallel.
import { chromium } from "playwright";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "./check-server.mjs";
import assert from "node:assert/strict";
process.env.TURN_SECONDS = "5";
const dir = mkdtempSync(join(tmpdir(), "play-again-")),
  file = join(dir, "check.sqlite");
const server = await startServer(file),
  browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--enable-unsafe-swiftshader",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
const errors = [];
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
async function player() {
  const p = await browser.newPage();
  p.setDefaultTimeout(16000);
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
}
async function enter(p, link, name) {
  await p.goto(link);
  await p.getByLabel("Nickname").fill(name);
  await click(p, "Join Room");
  await p.locator(".private-room").waitFor();
}
async function start(host, guest) {
  for (const p of [host, guest]) await click(p, "Ready");
  for (let i = 1; i <= 3; i++) {
    await click(host, "Spin Wheel");
    await host.getByText(i + "/3 Games Selected").waitFor();
  }
  await click(host, "Start Match");
  await host.locator("[data-turn]").first().waitFor();
}
const links = new Set();
async function again(host) {
  await host
    .getByRole("button", { name: "Create New Room", exact: true })
    .dblclick();
  await host.locator(".private-room").waitFor();
  const link = await host.getByLabel("Invitation link").inputValue();
  assert.equal(links.has(link), false);
  links.add(link);
  assert.equal(await host.locator(".roster .face").count(), 1);
  assert.equal(await host.getByText("0/3 Games Selected").count(), 1);
  return link;
}
try {
  const [host, friend, visitor] = await Promise.all([
    player(),
    player(),
    player(),
  ]);
  await host.goto(server.url + "/#championship/online");
  await click(host, "Create Invitation Link");
  await click(host, "Fixed Tournament");
  await click(host, "2");
  await host.getByLabel("Nickname").fill("Host");
  await click(host, "Create Room");
  const first = await host.getByLabel("Invitation link").inputValue();
  links.add(first);
  await enter(friend, first, "Friend");
  await start(host, friend);
  // Finish the opening match directly. The next one is played for real.
  const db = new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout=3000");
  db.prepare(
    `UPDATE cups SET state=json_set(state,'$.phase','podium','$.current',NULL,
      '$.champion',json_extract(state,'$.owner'),'$.rev',json_extract(state,'$.rev')+1)`,
  ).run();
  await host.locator(".turn-results").waitFor();
  await click(friend, "Back to Lobby");
  await host.getByText("One player is missing!").waitFor();
  const second = await again(host);
  await enter(visitor, second, "Visitor");
  await host.getByText("Visitor", { exact: true }).waitFor();
  await start(host, visitor);
  const deadline = Date.now() + 110000;
  while (!(await host.locator(".turn-results").count())) {
    assert.ok(Date.now() < deadline, "Match did not finish");
    for (const p of [host, visitor])
      await p
        .getByRole("button", { name: "Surrender" })
        .click({ timeout: 200 })
        .catch(() => {});
  }
  await click(host, "Back to Lobby");
  await visitor.getByText("One player is missing!").waitFor();
  await again(visitor);
  const phases = db
    .prepare(
      "SELECT json_extract(state,'$.phase') phase FROM cups ORDER BY rowid",
    )
    .all()
    .map((x) => x.phase);
  assert.deepEqual(phases, ["ended", "ended", "lobby"]);
  db.close();
  assert.deepEqual(errors, []);
  console.log("Play Again repeated without stale seats or duplicate rooms");
} finally {
  await browser.close();
  await server.close();
  rmSync(dir, { recursive: true });
}
