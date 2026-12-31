import { chromium } from "playwright";
import { startServer } from "./check-server.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const server = await startServer();
let browser;
try {
  await mkdir("test-results/launcher", { recursive: true });
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1280, 800],
    [768, 1024],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(server.url);
    await page.locator(".rush").evaluate((el) => (el.scrollTop = 0));
    await page.waitForSelector(".rush nav");
    await page.waitForTimeout(1250);
    console.log(
      width,
      await page
        .locator(".rush")
        .evaluate((e) => [
          e.scrollHeight,
          e.clientHeight,
          e.scrollWidth,
          e.clientWidth,
        ]),
    );
    assert(
      await page
        .locator(".rush")
        .evaluate((e) => e.scrollWidth === e.clientWidth),
    );
    const tiles = await page
      .locator(".rush-slot > *")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getBoundingClientRect().toJSON()),
      );
    assert.equal(tiles.length, 2);
    assert.equal(await page.locator(".rush-games button").count(), 5);
    assert.equal(await page.locator(".rush-shortcuts > *").count(), 5);
    for (const tile of tiles)
      assert(Math.abs(tile.width - tile.height) < 1, JSON.stringify(tile));
    assert((await page.locator(".rush-games").boundingBox()).y >= height);
    await page.screenshot({ path: "test-results/launcher/" + width + ".png" });
    await page.getByRole("button", { name: "Choose a game" }).click();
    await page.waitForFunction(
      () =>
        Math.abs(
          document.querySelector(".rush section").getBoundingClientRect().top,
        ) < 2,
    );
    const cards = await page
      .locator(".rush-games button")
      .evaluateAll((nodes) =>
        nodes.map((el) => el.getBoundingClientRect().toJSON()),
      );
    assert(
      cards.every(
        (card) =>
          card.width >= (width < 760 ? 150 : 210) &&
          card.bottom <= tiles[0].top - height + 1,
      ),
    );
    await page.screenshot({
      path: "test-results/launcher/" + width + "-games.png",
    });
    await page.locator(".rush footer").scrollIntoViewIfNeeded();
    await page.screenshot({
      path: "test-results/launcher/" + width + "-events.png",
    });
  }
  await page.locator(".rush footer").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/launcher/390-bottom.png" });
  for (const href of [
    "games",
    "championship",
    "spectator",
    "leaderboard",
    "arena/profile",
    "organizer",
  ]) {
    await page.locator('.rush nav a[href="#' + href + '"]').click();
    await page.waitForSelector(href === "games" ? ".picker" : "button");
    await page.locator(".menu-wires").waitFor();
    assert.equal(await page.locator("video").count(), 0);
    await page.waitForTimeout(420);
    console.log(href, (await page.innerText("body")).slice(0, 75));
    assert.equal(new URL(page.url()).hash, "#" + href);
    await page.goBack();
  }
  await page.getByRole("button", { name: "Crowd Chaos" }).click();
  await page.getByText("Coming Soon").waitFor();
  await page.keyboard.press("Escape");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.getByLabel("Resume background").waitFor();
  assert(await page.locator("video").evaluate((v) => v.paused));
  assert.equal(await page.getByText("Rival Arena").count(), 0);
  await page.goto(server.url + "/#arena");
  await page.waitForURL("**/#championship/online");
  await page.getByText("Create Invitation Link").waitFor();
  await page.goto(server.url + "/#arena/legacy");
  await page.getByLabel("Nickname").fill("Zephyr");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Manta");
  await click("Enter the Arena");
  await click("I saved my code");
  await page.getByRole("link", { name: "Arcade", exact: true }).click();
  await page.locator(".rush-experiences").waitFor();
  await page.locator(".rush-user").getByText("Zephyr").waitFor();
  await page.getByText("Fan Passport").click();
  await page.locator(".arcade-history[open] summary:focus").waitFor();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const route of [
    "games",
    "championship",
    "cloudpulse",
    "cloudslice",
    "cloudfall",
    "signal",
    "skybound",
  ]) {
    const fromPicker = ["signal", "skybound"].includes(route);
    await page.goto(server.url + "/#" + (fromPicker ? "games" : route));
    if (route === "skybound") await click("← Back to games");
    if (fromPicker)
      await click(
        "Play now — " + (route === "signal" ? "Signal Rush" : "Skybound"),
      );
    await page.locator(".menu-wires").waitFor();
    await page.waitForTimeout(700);
    assert.equal(await page.locator("video").count(), 0);
    await page.screenshot({ path: "test-results/launcher/" + route + ".png" });
    if (route === "cloudslice") {
      await click("Play survival");
      await page.locator(".menu-wires").waitFor({ state: "detached" });
    }
  }
  for (const [game, selector] of Object.entries({
    "Signal Rush": ".signals .active",
    Cloudfall: '.cf[data-page="count"],.cf[data-page="run"]',
    CloudPulse: ".cp-fly",
    CloudSlice: ".cs-tip",
    Skybound: ".orbit",
  })) {
    await page.goto(server.url + "/#home");
    await page.reload();
    const card = page.getByRole("button", {
      name: "Play " + game,
      exact: true,
    });
    await card.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(550);
    await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const scroll = await page.locator(".rush").evaluate((el) => el.scrollTop);
    await click("Play " + game);
    await page.locator(selector).first().waitFor();
    await page.getByText("Back Home", { exact: true }).click();
    await card.waitFor();
    await page.waitForTimeout(350);
    assert(
      Math.abs(
        (await page.locator(".rush").evaluate((el) => el.scrollTop)) - scroll,
      ) < 3,
    );
    console.log("Solo started and returned", game);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
