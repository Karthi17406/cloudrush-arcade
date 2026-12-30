import { startServer } from "./check-server.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const dir = "test-results/cup-entry";
await mkdir(dir, { recursive: true });
const server = await startServer();
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  for (const width of [390, 1440]) {
    const p = await browser.newPage({
      viewport: { width, height: 900 },
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    const errors = [];
    p.setDefaultTimeout(12000);
    p.on("pageerror", (e) => errors.push(e.message));
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const shot = async (label) => {
      await p.waitForTimeout(300);
      assert.ok(
        await p
          .locator(".cup")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      await p.screenshot({ path: dir + "/" + width + "-" + label + ".png" });
    };
    await p.goto(server.url + "/#games");
    await click("More navigation");
    await click("Cloud9 Championship");
    await click("Online Mode");
    await p.getByText("Create Invitation Link").waitFor();
    await shot("home");
    await click("Create Invitation Link");
    await shot("formats");
    await click("Fixed Tournament");
    await click("4");
    await shot("setup");
    await p.goto(server.url + "/#organizer");
    await p.getByLabel("Nickname").fill("Sky");
    await p.getByLabel("Avatar").selectOption("2");
    await p.getByLabel("Colour").selectOption("1");
    await shot("entry");
    await click("Create player");
    await click("Continue");

    await p.getByLabel("Nickname").waitFor({ state: "hidden" });
    await p.getByText("Judge demo", { exact: false }).waitFor();
    await shot("organizer");
    await click("Judge demo • Play with 7 bots");
    await p.locator('.cup[data-phase="lobby"]').waitFor();
    await click("Enable sound");
    await click("Confirm ready");
    await p
      .locator(".cup button:enabled")
      .filter({ hasText: "Start Championship" })
      .waitFor();
    await shot("start");
    await click("Start Championship");
    await click("Spin the Wheel");
    await p.locator('.cup[data-phase="ready"]').waitFor();
    await shot("ready");
    await click("Confirm ready");
    await p
      .locator(".cup button:enabled")
      .filter({ hasText: "Start Round" })
      .waitFor();
    await shot("launch");
    await p.getByText("Incident controls").click();
    await p.getByLabel("Recorded reason").fill("Screen disconnected");
    await click("Void this round");
    await p.getByRole("button", { name: "Restart same challenge" }).waitFor();
    await shot("void");
    assert.equal(await p.locator(".cup").evaluate((el) => el.scrollTop), 0);
    await click("Restart same challenge");
    await p.locator('.cup[data-phase="ready"]').waitFor();
    await p.getByRole("link", { name: /Home/ }).click();
    await p.locator(".rush-intro").waitFor();
    assert.equal(new URL(p.url()).hash, "#competition");
    assert.deepEqual(errors, []);
    await p.close();
    console.log(
      width,
      "arcade navigation, profile, demo, sound control, void and replay passed",
    );
  }
} finally {
  await browser?.close();
  await server.close();
}
