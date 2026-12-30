import { chromium } from "playwright";
import { startServer } from "./check-server.mjs";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const dir = "test-results/phase3";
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
      isMobile: mobile,
      hasTouch: true,
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 960 },
    });
    p.setDefaultTimeout(10000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const btn = (name) => p.getByRole("button", { name, exact: true });
    const click = (name) => btn(name).click();
    const play = (name) => click("Start endless — " + name);
    const shot = (name) =>
      p.screenshot({
        animations: "disabled",
        path: dir + "/" + device + "-" + name + ".png",
      });
    const games = async () => {
      await p.goto(server.url + "/#games");
      await p.locator(".picker").waitFor();
    };
    await p.goto(server.url + "/#arena/legacy");
    await p.getByLabel("Nickname").fill("Comet");
    await click("Manta");
    await click("Enter the Arena");
    await click("I saved my code");
    await games();
    await p
      .locator(".signal-tile")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot("arcade");
    await play("Signal Rush");
    await p.locator(".signals").waitFor();
    await shot("signal");
    for (let n = 0; n < 20; n++) {
      const active = p.locator(".signals .active");
      if (mobile) await active.tap();
      else
        await p.keyboard.press(
          String(
            await active.evaluate(
              (el) => 1 + [...el.parentNode.children].indexOf(el),
            ),
          ),
        );
    }
    await btn("Empty").first().click();
    await p
      .locator(".run-recap")
      .getByText(/Locked On/)
      .waitFor();
    await shot("milestone");
    await p.goto(server.url + "/#arena/profile");
    await p.reload();
    await p
      .locator(".arcade-history")
      .getByText(/✓ Locked On/)
      .waitFor();
    await p.locator(".arcade-history").evaluate((el) => {
      el.scrollIntoView();
      window.scrollBy(0, -20);
    });
    await shot("passport");
    console.log(device, "profile milestone persisted");
    for (const [game, selector] of [
      ["Cloudfall", ".cf-hud"],
      ["CloudPulse", ".cp-top"],
      ["CloudSlice", ".cs-hud"],
      ["Skybound", "header"],
    ]) {
      await games();
      await play(game);
      await p.locator(selector).first().waitFor();
      if (game === "Skybound") await p.getByText(/Lap 1 · Storm/).waitFor();
      if (game === "Cloudfall") await click("Finish endless run");
      else if (game === "CloudPulse") await click("End run");
      else if (game === "CloudSlice") {
        for (let i = 0; i < 3; i++) {
          await p.touchscreen.tap(155, 360);
          await p.waitForTimeout(1150);
        }
      } else {
        await p.keyboard.down("ArrowUp");
        await p.waitForTimeout(400);
        await p.keyboard.up("ArrowUp");
      }
      await p.locator(".run-details").waitFor({ timeout: 35000 });
      await p.locator(".run-details").click();
      await p.getByText(/Saved to profile/).waitFor();
      const record = await p.evaluate(
        async () => (await (await fetch("/arena/stats")).json()).history[0],
      );
      assert.equal(record.mode, "endless-arcade");
      assert.equal(record.game, game.toLowerCase());
      assert.equal(record.verification, "unverified");
      await p.locator("dialog").getByText("Play Again").click();
      await p.locator(selector).first().waitFor();
      console.log(device, game, "direct start, result and replay");
    }
    assert.deepEqual(errors, []);
    await p.close();
  }
  const p = await browser.newPage();
  await p.goto(server.url + "/#games");
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Performance.enable");
  await p.getByRole("button", { name: "Start endless — Signal Rush" }).click();
  for (let i = 1; i <= 55; i++) {
    await p.locator(".signals .active").dispatchEvent("click");
    await p
      .locator(".signals button:not(.active)")
      .first()
      .dispatchEvent("click");
    await p.locator(".run-details").waitFor();
    if ([5, 30, 55].includes(i)) {
      await cdp.send("HeapProfiler.collectGarbage");
      const { metrics } = await cdp.send("Performance.getMetrics");
      console.log(
        i,
        metrics.filter((m) =>
          ["JSHeapUsedSize", "Nodes", "JSEventListeners"].includes(m.name),
        ),
      );
    }
    await p.getByRole("button", { name: "Play again", exact: true }).click();
  }
} finally {
  await browser?.close();
  await server.close();
}
