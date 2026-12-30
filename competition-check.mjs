import { startServer } from "./check-server.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
process.env.ARENA_KEY = randomUUID();
const server = await startServer(),
  dir = "test-results/competition",
  errors = [];
let browser;
try {
  await mkdir(dir, { recursive: true });
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const pages = await Promise.all(
    ["Nova", "Comet"].map(async (name, i) => {
      const p = await browser.newPage({
        viewport: { width: i ? 390 : 1280, height: 844 },
        isMobile: !!i,
        hasTouch: !!i,
      });
      p.setDefaultTimeout(12000);
      p.on("pageerror", (e) => {
        console.error(e.message);
        errors.push(e.message);
      });
      p.on("response", (r) => {
        if (r.status() >= 400) {
          console.error(r.url(), r.status());
          errors.push(r.url());
        }
      });
      const r = await p.request.post(server.url + "/arena/profile", {
        headers: { "X-Arena": "1" },
        data: { name, color: i, avatar: i },
      });
      assert.equal(r.status(), 200);
      await p.goto(server.url + "/#arena/legacy");
      return p;
    }),
  );
  const [a, b] = pages;
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  const games = process.argv.slice(2);
  for (const game of games.length
    ? games
    : ["cloudpulse", "cloudslice", "signal-rush", "skybound"]) {
    const shot = (p, name) =>
      p.screenshot({ path: dir + "/" + game + "-" + name + ".png" });
    await a.getByText("Organizer controls").click();
    await a.getByLabel("Competition game").selectOption(game);
    await a.getByLabel("Organizer key").fill(process.env.ARENA_KEY);
    await click(a, "Create heat");
    const code = await a.locator(".heatcode strong").innerText();
    await click(a, "Join heat");
    await b.getByLabel("Competition code").fill(code);
    await click(b, "Join competition");
    await click(b, "Confirm ready");
    await a.locator(".entrant").filter({ hasText: "Ready" }).waitFor();
    await shot(a, "lobby");
    await click(a, "Confirm ready");
    const both = (fn) => Promise.all(pages.map(fn));
    await both((p) => p.locator(".heat-play[data-state=count]").waitFor());
    await a.waitForTimeout(1700);
    await shot(a, "countdown");
    console.log(game, code);
    await both(async (p, i) => {
      await p.locator(".heat-play[data-state=run]").waitFor();
      if (game === "skybound" && !i) await p.keyboard.down("ArrowUp");
      if (game === "cloudpulse" && !i) await p.keyboard.down("Space");
      if (game === "cloudslice") {
        if (i) await p.touchscreen.tap(190, 430);
        else await p.keyboard.press("Space");
      }
      if (game === "signal-rush") {
        await p.waitForTimeout(270);
        if (!i) await p.getByLabel("Hit signal").click();
        else await p.getByLabel("Empty").first().tap();
      }
    });
    if (game === "signal-rush")
      await a.locator('.heat-targets[data-slot="1"]').waitFor();
    await both((p, i) => shot(p, i ? "mobile" : "play"));
    if (game === "cloudslice")
      for (let i = 0; i < 4; i++) {
        await a.waitForTimeout(950);
        if (await a.locator(".heat-play").count())
          await a.keyboard.press("Space");
      }
    await both((p) =>
      p
        .locator(".entrant span")
        .filter({ hasText: "Verified" })
        .nth(1)
        .waitFor({ timeout: 74000 }),
    );
    await a.keyboard.up("ArrowUp");
    await a.keyboard.up("Space");
    const scores = await a.locator(".entrant strong").allInnerTexts();
    assert.deepEqual(
      scores,
      await b.locator(".entrant strong").allInnerTexts(),
    );
    const winner = await a.locator("h1").innerText();
    assert.equal(winner, await b.locator("h1").innerText());
    if (+scores[0] !== +scores[1])
      assert.match(
        winner,
        new RegExp(+scores[0] > +scores[1] ? "Nova" : "Comet", "i"),
      );
    if (game === "signal-rush") assert.deepEqual(scores, ["2", "0"]);
    assert.equal(await a.locator(".verified-metrics").count(), 2);
    for (const score of await b.locator(".entrant strong").all()) {
      const lines = await score.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      });
      assert.equal(lines, 1, "Keep each mobile score on a single line");
    }
    console.log(scores, winner);
    await both((p, i) => shot(p, i ? "mobile-result" : "result"));
    await both((p) => click(p, "Arena lobby"));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
