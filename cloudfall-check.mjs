// Build first. Launch a production server with an isolated in-memory leaderboard.
import { chromium } from "playwright";
import { startServer } from "./check-server.mjs";
import assert from "node:assert/strict";
const { url, close } = await startServer();
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await browser.newPage({
    viewport: { width: 1366, height: 820 },
    hasTouch: true,
  });
  const errors = [];
  const runs = [];
  p.on("request", (request) => {
    const endpoint = new URL(request.url());
    if (endpoint.pathname === "/cloudfall/run" && request.method() === "POST")
      runs.push(endpoint.searchParams);
  });
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url() + " " + r.status());
  });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const phase = (value) => p.locator('[data-page="' + value + '"]').waitFor();
  const wait = (ms) => p.waitForTimeout(ms);
  p.setDefaultTimeout(12000);
  await p.goto(url + "/#games");
  await p.locator(".fall-tile").waitFor();
  assert.equal(
    await p.locator(".fall-tile img").evaluate((e) => e.naturalWidth),
    1280,
  );
  await click("Play now — Cloudfall");
  await phase("menu");
  await p.getByLabel("Nickname").fill("Booth check");
  await click("Mute");
  await click("Unmute");
  await click("Music");
  await wait(300);
  await click("Music");
  await click("How to play");
  await click("Main menu");
  await click("Practice");
  await phase("run");
  await p.mouse.move(650, 415);
  await p.mouse.down();
  await p.mouse.move(458, 415, { steps: 6 });
  await p.mouse.up();
  await p.waitForFunction(
    () => document.querySelector(".cf-hud strong").innerText !== "0",
  );
  await p.keyboard.press("Escape");
  await phase("paused");
  await click("Restart");
  await phase("run");
  await p.keyboard.down("ArrowLeft");
  await wait(380);
  await p.keyboard.up("ArrowLeft");
  await p.waitForFunction(
    () => document.querySelector(".cf-hud strong").innerText !== "0",
  );
  console.log("Practice drag, keyboard, pause, restart passed");
  await p.keyboard.press("Escape");
  await click("Main menu");
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(runs.length, 0);
  await click("Play challenge");
  await phase("run");
  await p.keyboard.press("Escape");
  await phase("run");
  const session = await p.context().newCDPSession(p);
  for (const [type, x] of [
    ["touchStart", 290],
    ["touchMove", 143],
    ["touchEnd", 0],
  ])
    await session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: 400 }] : [],
    });
  await p.waitForFunction(
    () => document.querySelector(".cf-hud strong").innerText !== "0",
  );
  assert.equal(await p.locator(".cf").evaluate((e) => e.scrollTop), 0);
  console.log("Mobile touch passed, waiting for challenge result");
  await p.locator(".cf-total").waitFor({ timeout: 68000 });
  await p.getByText(/Rank #1/).waitFor();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].get("mode"), "challenge");
  assert.equal(runs[0].get("seed"), "9017");
  await click("Play again");
  await phase("count");
  await phase("run");
  await p.keyboard.down("ArrowRight");
  await p.getByText(/Rank #/).waitFor({ timeout: 68000 });
  await p.keyboard.up("ArrowRight");
  assert.equal(runs.length, 2);
  assert.notEqual(runs[0].get("id"), runs[1].get("id"));
  await click("Play again");
  await phase("count");
  await p.reload();
  await phase("menu");
  await click("Endless mode");
  await phase("run");
  await click("Finish endless run");
  await p.getByText(/Rank #1/).waitFor();
  await click("Main menu");
  assert.deepEqual(
    runs.map((r) => r.get("mode")),
    ["challenge", "challenge", "endless"],
  );
  await click("Leaderboard");
  await p.getByText(/Booth check/).first().waitFor();
  await click("endless");
  await p.getByText(/Booth check/).first().waitFor();
  await click("arcade");
  await p.getByText(/cloudfall-challenge/).waitFor();
  await click("Back to arcade");
  await p.locator(".fall-tile").waitFor();
  assert.equal(await p.locator(".cf canvas").count(), 0);
  await click("Play now — Signal Rush");
  await click("Start round");
  await p.getByRole("button", { name: "Empty" }).first().tap();
  await p.getByText(/Road to 9 · 0/).waitFor();
  for (let i = 0; i < 9; i++) await p.locator(".signals .active").tap();
  await p.getByText("Cloud9 fan badge earned").waitFor();
  assert.equal(
    await p.evaluate(() => sessionStorage.getItem("road-nine")),
    "yes",
  );
  await p.getByText("9 hits in 15 seconds").waitFor({ timeout: 18000 });
  await click("Play again");
  await p.getByText(/Road to 9 · 0/).waitFor();
  await click("← Back to games");
  await click("Play now — Skybound");
  await p.getByText("Play Solo").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Both leaderboards, restart, return, Signal Rush, Skybound passed",
  );
} finally {
  await browser?.close();
  await close();
}
