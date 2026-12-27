import { chromium } from "playwright";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
const server = spawn(process.execPath, ["server.mjs", "--prod"], {
  env: { ...process.env, PORT: "5297", DB_PATH: ":memory:" },
  stdio: "inherit",
});
let b;
try {
  b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await b.newPage({
    viewport: { width: 1280, height: 800 },
    hasTouch: true,
  });
  const errors = [];
  let starts = 0;
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
    if (r.url().endsWith("/pulse/start")) starts++;
  });
  p.setDefaultTimeout(6000);
  const click = (name) => p.getByRole("button", { name, exact: true }).click(),
    wait = (ms) => p.waitForTimeout(ms);
  await p.goto("http://localhost:5297/#games");
  await click("Play now — CloudPulse");
  await p.getByLabel("Nickname").fill("Test pilot");
  await click("Play Endless Wave");
  await p.mouse.move(650, 400);
  for (let i = 0; i < 3; i++) {
    await p.mouse.down();
    await wait(215);
    await p.mouse.up();
    await wait(215);
  }
  // A sustained dive would crash before these cycles finish.
  for (let i = 0; i < 3; i++) {
    await p.keyboard.down("ArrowUp");
    await wait(110);
    if (i === 1) {
      await p.keyboard.down("Space");
      await p.keyboard.up("Space");
    }
    await wait(100);
    await p.keyboard.up("ArrowUp");
    await wait(210);
  }
  await p.keyboard.down("Space");
  await wait(210);
  await p.keyboard.up("Space");
  await wait(210);
  await p.locator(".cp-fly").waitFor();
  await click("End run");
  await p.getByText(/Rank #1/).waitFor();
  const best = await p.evaluate(() =>
    Number(localStorage.getItem("pulse-best:Test pilot")),
  );
  assert(best >= 10);
  await click("Play again");
  await p.locator(".cp-impact").waitFor();
  await p.locator(".cp-result").waitFor();
  await p.getByText(/Rank #/).waitFor();
  await click("View leaderboard");
  await p.locator("td").first().waitFor();
  await click("Main menu");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("input[type=checkbox]").check();
  await click("Practice");
  const cdp = await p.context().newCDPSession(p);
  for (let i = 0; i < 4; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 150, y: 420 }],
    });
    await wait(240);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await wait(240);
  }
  assert.equal(await p.locator(".cp-fly").count(), 1);
  await p.locator(".cp-impact").waitFor();
  await p.locator(".cp-fly").waitFor();
  await click("End run");
  await p.getByText(/unranked/).waitFor();
  assert.equal(starts, 2);
  await click("Back to arcade");
  await p.locator(".pulse-tile").waitFor();
  assert.equal(await p.locator(".cp canvas").count(), 0);
  await click("Play now — Cloudfall");
  await p.locator(".cf-intro").waitFor();
  await click("Back to arcade");
  await click("Play now — Signal Rush");
  await click("Start round");
  await p.locator(".signals .active").click();
  await click("← Back to games");
  await click("Play now — Skybound");
  await p.getByText("Play Solo").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Desktop, touch, practice, PB, leaderboard, restart, cleanup and other games passed",
  );
} finally {
  await b?.close();
  server.kill();
}
