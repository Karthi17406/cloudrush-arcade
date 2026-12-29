// Advance Chrome's clock between actual game events. No changes to the game timer.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startServer } from "./check-server.mjs";
const server = await startServer();
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.clock.install();
  await page.goto(server.url + "/#games");
  await click("Play now — Signal Rush");
  await click("Endless");
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 500)),
  );
  for (let i = 0; i < 205; i++) {
    await page
      .locator(".signals .active")
      .dispatchEvent("click", { timeout: 3000 });
    await page.clock.fastForward(300);
  }
  assert.match(await page.locator(".arcade-games").innerText(), /205 hits/i);
  await page.clock.fastForward(500);
  await page.locator(".run-details").waitFor();
  await page.clock.resume();
  await click("Play again");
  await page.getByText(/Road to 9 · 0/).waitFor();
  await page.getByRole("button", { name: "Empty" }).first().click();
  await page.getByText("0 hits · Signal lost").waitFor();
  console.log(
    "205 hits past 60 simulated seconds, timeout, restart and wrong tap passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
