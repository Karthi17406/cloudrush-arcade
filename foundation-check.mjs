import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { startServer } from "./check-server.mjs";
import { patterns } from "./test-pattern.mjs";
const server = await startServer();
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const route = async (hash) => {
    await p.goto(server.url + "/#" + hash);
  };
  const stats = () =>
    p.evaluate(() => JSON.parse(localStorage.getItem("cloudrush.device.v1")));
  const profile = () =>
    p.evaluate(async () => (await fetch("/arena/me")).json());
  const dir = "test-results/foundation";
  await mkdir(dir, { recursive: true });
  await patterns(p, [44]);
  await route("games");
  const endSignal = async () => {
    await click("Hit signal");
    await p.getByRole("button", { name: "Empty" }).first().click();
    await p.locator(".run-details").waitFor();
  };
  await click("Play now — Signal Rush");
  await click("Endless");
  await endSignal();
  const first = (await stats()).history[0];
  assert(first.newRecord && first.score === 1 && first.normalizedScore > 0);
  assert.match(first.playerId, /^device-/);
  await p.locator(".run-details").click();
  await p.getByText(/On this device/).waitFor();
  await p.locator("dialog .run-record").waitFor();
  await p.screenshot({ animations: "disabled", path: dir + "/result.png" });
  await p.locator("dialog").getByText("Play Again").click();
  await endSignal();
  assert.equal(await p.locator(".run-record").count(), 0);
  assert.equal((await stats()).totals.played, 2);
  assert.notEqual(first.attemptId, (await stats()).history[0].attemptId);
  await p.reload();
  await p.getByText("Records on this device").click();
  await p
    .locator(".arcade-history")
    .getByText(/2 games/)
    .waitFor();
  await p.screenshot({ animations: "disabled", path: dir + "/history.png" });
  await p.getByText("Records on this device").click();
  const checkResult = async (game) => {
    await p.locator(".run-details").waitFor({ timeout: 35000 });
    const run = (await stats()).history[0];
    assert.equal(run.game, game);
    assert.equal(run.playerId, first.playerId);
    assert(
      run.best >= run.score &&
        run.seconds >= 0 &&
        Number.isFinite(run.normalizedScore),
    );
    assert.match(await p.locator(".run-recap").innerText(), /personal best/i);
    console.log(game, run.score, run.reason);
    await p.locator(".run-details").click();
    await p.locator("dialog").getByText("Back to Arcade").click();
    await p.locator(".picker").waitFor();
  };
  await click("Play now — CloudPulse");
  await p.getByLabel("Nickname").fill("Comet");
  await click("Play Endless Wave");
  await click("End run");
  await checkResult("cloudpulse");
  await click("Play now — CloudSlice");
  assert.equal(await p.getByLabel("Nickname").inputValue(), "Comet");
  await click("Play survival");
  for (let i = 0; i < 3; i++) {
    await p.touchscreen.tap(155, 360);
    await p.waitForTimeout(1150);
  }
  await checkResult("cloudslice");
  await click("Play now — Cloudfall");
  await click("Endless mode");
  await click("Finish endless run");
  await checkResult("cloudfall");
  await click("Play now — Skybound");
  await click("Endless");
  await checkResult("skybound");
  const local = await stats();
  assert.equal(local.totals.played, 6);
  assert(local.awards.includes("Five-Game Explorer"));
  assert.equal(new Set(local.history.map((r) => r.sessionId)).size, 6);
  await click("More navigation");
  await click("Cloud9 Championship");
  await click("Online Mode");
  await click("Create Invitation Link");
  await click("Flexible Room");
  await p.getByLabel("Nickname").fill("Zephyr");

  await click("Create Room");
  await p.getByLabel("Invitation link").waitFor();
  await p.getByLabel("Nickname").waitFor({ state: "hidden" });
  const { player } = await profile();
  assert.equal(player.name, "Zephyr");
  assert.ok(player.avatar >= 0 && player.avatar < 4);
  await p.getByRole("link", { name: /Home/ }).click();
  await p.locator('.rush-experiences a[href="#games"]').click();
  await click("Play now — CloudPulse");
  assert.equal(await p.getByLabel("Nickname").inputValue(), "Zephyr");
  await p.reload();
  await p.getByLabel("Nickname").waitFor();
  assert.deepEqual((await profile()).player, player);
  await route("games");
  await click("Play now — Signal Rush");
  await click("Endless");
  await endSignal();
  await p.locator(".run-details").click();
  await p.getByText(/Saved to profile/).waitFor();
  await click("Player Profile");
  await p
    .locator(".arcade-history")
    .getByText(/1 game /)
    .waitFor();
  assert.deepEqual(await stats(), local);
  await p.reload();
  await p
    .locator(".arcade-history")
    .getByText(/1 game /)
    .waitFor();
  await route("home");
  await p.locator(".rush-user").getByText("Zephyr").waitFor();
  // Skybound practice must end at the summit without entering a new scored run.
  await p.reload();
  await route("games");
  await click("Play now — Skybound");
  await click("Practice");
  await p.keyboard.down("ArrowUp");
  await p.locator(".run-details").waitFor({ timeout: 65000 });
  await p.keyboard.up("ArrowUp");
  await p.locator(".run-details").click();
  await p.getByText(/Saved to profile/).waitFor();
  const practice = await p.evaluate(
    async () => (await (await fetch("/arena/stats")).json()).history[0],
  );
  assert.equal(practice.mode, "practice");
  assert.equal(practice.reason, "completed");
  assert.equal(practice.normalizedScore, 0);
  console.log("Skybound practice summit and zero AP passed");
  assert.deepEqual(errors, []);
  console.log(
    "All five device records, replay, tie, refresh, profile identity and isolation passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
