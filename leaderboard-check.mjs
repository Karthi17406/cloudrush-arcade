// Build first. Drives the leaderboard page against isolated temporary databases.
import { chromium } from "playwright";
import { startServer } from "./check-server.mjs";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const file = mkdtempSync(tmpdir() + "/cr-ranks-") + "/ranks.db";
const shots = "test-results/leaderboard/";
mkdirSync(shots, { recursive: true });
const server = await startServer(file);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();

  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route("**/arena/leaderboard", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(server.url);
  await page.getByRole("link", { name: "Leaderboard" }).click();
  await page.getByText("Loading rankings…").waitFor();
  release();
  await page.getByText("No ranked players yet").waitFor();
  await page.getByText("You’re not on the board yet").waitFor();
  await page.screenshot({ path: shots + "empty.png" });
  await page.unroute("**/arena/leaderboard");

  await page.goto(server.url + "/#arena/legacy");
  await page.getByLabel("Nickname").fill("Zephyr");
  await click("Enter the Arena");
  await click("I saved my code");
  await page.goto(server.url + "/#leaderboard");
  await page.getByText("Finish a competition match to get ranked").waitFor();

  // Fixture rows exist only in this temporary database.
  const db = new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout=3000");
  const me = db.prepare("SELECT id FROM guests").get().id;
  const add = db.prepare("INSERT INTO leaderboard_scores VALUES(?,?,?,?,?)");
  for (let i = 1; i <= 12; i++) {
    const name = i === 2 ? "WWWWWWWWWWWWWW" : "Player" + i;
    db.prepare("INSERT INTO guests VALUES(?,?,?,?,?)").run(
      "p" + i,
      name,
      i % 4,
      i % 6,
      "k" + i,
    );
    for (let n = 0; n < 15; n++)
      add.run("r" + n, "p" + i, "cloudfall", 1000 - i * 20, 1);
  }
  add.run("r0", me, "cloudfall", 90, 1);
  await click("Refresh");
  const mine = page.getByLabel("Your position");
  await mine.getByText("#13").waitFor();
  assert.equal(await page.locator(".ranks-podium li").count(), 3);
  assert.equal(await page.locator(".ranks-list li").count(), 7);
  for (const width of [1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(900);
    assert(
      await page
        .locator(".ranks")
        .evaluate((e) => e.scrollWidth === e.clientWidth),
      "overflow " + width,
    );
    await page.screenshot({ path: shots + width + ".png" });
  }
  // The page updates itself when a new score is stored.
  add.run("big", me, "cloudfall", 20000, 2);
  await mine.getByText("#1", { exact: true }).waitFor({ timeout: 18000 });
  await page
    .locator('.ranks-podium li[data-medal="Gold"][data-you="true"]')
    .waitFor();

  await page.route("**/arena/leaderboard", (route) => route.abort());
  await click("Refresh");
  await page.getByText("Showing the last known rankings").waitFor();
  assert.equal(await page.locator(".ranks-podium li").count(), 3);
  await page.reload();
  await page.getByText("unavailable right now").waitFor();
  await page.screenshot({ path: shots + "error.png" });
  await page.unroute("**/arena/leaderboard");
  await click("Try again");
  await page.locator(".ranks-podium").waitFor();
  await page.getByRole("link", { name: "Home" }).click();
  await page.locator(".rush-title").waitFor();
  db.close();
  assert.deepEqual(errors, []);
  console.log("Leaderboard states, ranking, layout and updates passed");
} finally {
  await browser?.close();
  await server.close();
}
