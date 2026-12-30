import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { startServer } from "./check-server.mjs";
import { patterns } from "./test-pattern.mjs";
const dir = "test-results/arcade";
await mkdir(dir, { recursive: true });
const server = await startServer();
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  for (const mobile of [true, false]) {
    const device = mobile ? "mobile" : "desktop";
    const p = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 960 },
      isMobile: mobile,
      hasTouch: true,
    });
    const errors = [];
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => {
      console.error(e);
      errors.push(e.message);
    });
    p.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.status() + " " + r.url());
    });
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const shot = async (name) => {
      await p.waitForTimeout(350);
      await p.screenshot({ path: dir + "/" + device + "-" + name + ".png" });
    };
    const saved = async (title) => {
      await p.locator(".run-details").click({ timeout: 35000 });
      await p.getByText(/Saved to profile/).waitFor();
      await shot(title);
      console.log(device, title, await p.locator("dialog h2").innerText());
      await p.locator("dialog").getByText("Back to Arcade").click();
      await p.locator(".picker").waitFor();
    };
    await patterns(p, [53]);
    await p.goto(server.url + "/#arena/legacy");
    await p.getByLabel("Nickname").fill("Zephyr");
    await click("Manta");
    await click("Enter the Arena");
    await click("I saved my code");
    await p.getByRole("link", { name: "Arcade" }).click();
    await p.locator('.rush-experiences a[href="#games"]').click();
    await p.locator(".picker").waitFor();
    await shot("picker");
    await click("Play now — Signal Rush");
    await click("Endless");
    for (let i = 0; i < 12; i++) await p.locator(".signals .active").tap();
    await p.getByRole("button", { name: "Empty" }).first().tap();
    await saved("signal");
    await click("Play now — CloudPulse");
    await click("Play Endless Wave");
    for (let i = 0; i < 3; i++) {
      await p.keyboard.down("Space");
      await p.waitForTimeout(215);
      await p.keyboard.up("Space");
      await p.waitForTimeout(215);
    }
    await click("End run");
    await saved("pulse");
    await click("Play now — CloudSlice");
    await click("Play survival");
    for (let i = 0; i < 3; i++) {
      await p.touchscreen.tap(mobile ? 155 : 500, 360);
      await p.waitForTimeout(1150);
    }
    await saved("slice");
    await click("Play now — Cloudfall");
    await click("Endless mode");
    await p.locator('.cf[data-page="run"]').waitFor();
    await p.mouse.move(mobile ? 290 : 650, 415);
    await p.mouse.down();
    await p.mouse.move(mobile ? 143 : 458, 415, { steps: 6 });
    await p.mouse.up();
    await p.waitForTimeout(1200);
    if (await p.getByRole("button", { name: "Finish endless run" }).isVisible())
      await click("Finish endless run");
    await saved("fall");
    await click("Play now — Skybound");
    await click("Endless");
    await p.locator("header").waitFor();
    if (!mobile) {
      await p.keyboard.down("ArrowUp");
      await p.getByText(/Lap 2 · Storm/).waitFor({ timeout: 55000 });
      await p.waitForTimeout(18000);
      assert.match(await p.locator("header").innerText(), /Lap 2/);
      await p.keyboard.up("ArrowUp");
      console.log("Skybound still climbing after 60 seconds");
    }
    await shot("climb");
    await saved("sky");
    await p.reload();
    await p.locator(".picker").waitFor();
    await shot("records");
    await p.goto(server.url + "/#arena/profile");
    await p.getByText(/Five-Game Explorer/).waitFor();
    await p.locator(".arcade-history").evaluate((el) => el.scrollIntoView());
    await shot("profile");
    const stats = await p.evaluate(() =>
      fetch("/arena/stats").then((r) => r.json()),
    );
    assert.equal(stats.totals.played, 5);
    assert.equal(stats.records.length, 5);
    assert.ok(stats.totals.ap > 0);
    assert.deepEqual(errors, []);
    console.log(device, stats.totals, stats.awards);
    await p.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
