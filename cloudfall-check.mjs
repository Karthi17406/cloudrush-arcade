// Build first. Launch a production server with an isolated in-memory leaderboard.
import { deck, dailySeed, wrap } from "./src/cloudfall/engine.ts";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
const port = Number(process.env.CHECK_PORT || 5296);
const server = spawn(process.execPath, ["server.mjs", "--prod"], {
  env: { ...process.env, PORT: String(port), DB_PATH: ":memory:" },
  stdio: "inherit",
});
const url = "http://localhost:" + port;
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
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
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
  await click("Audio settings");
  await click("Music off");
  await p.waitForFunction(() => !document.querySelector(".cf audio").paused);
  await click("Music on");
  assert.equal(await p.locator(".cf-slider input").count(), 3);
  await p.getByLabel("Master").press("ArrowLeft");
  await click("Main menu");
  await click("How to play");
  await click("Main menu");
  await click("Practice");
  await phase("run");
  await p.mouse.move(650, 415);
  await p.mouse.down();
  await p.mouse.move(458, 415, { steps: 4 });
  await p.mouse.up();
  await p.waitForFunction(
    () => document.querySelectorAll(".cf-hud strong")[1].textContent === "5",
  );
  await wait(550);
  assert.equal(await p.locator(".cf-hud strong").nth(1).innerText(), "5");
  await p.keyboard.press("Escape");
  await phase("paused");
  await click("Restart");
  await phase("run");
  await p.keyboard.down("ArrowLeft");
  await wait(300);
  await p.keyboard.up("ArrowLeft");
  await p.waitForFunction(
    () => document.querySelector(".cf-hud strong").innerText !== "0",
  );
  await click("Pause");
  await phase("paused");
  await click("Main menu");
  console.log(
    "Audio controls, mouse drag, keyboard and practice restart passed",
  );
  await click("Daily descent");
  await phase("run");
  const part = deck(0, dailySeed());
  for (const danger of part.segments.filter((x) => x.kind === "danger")) {
    const dx =
      (wrap(-part.gap - (danger.start + danger.end) / 2) * 420) / Math.PI;
    await p.mouse.move(530, 415);
    await p.mouse.down();
    await p.mouse.move(530 + dx, 415);
    await p.mouse.up();
    await phase("results");
    await p.getByText("Game over", { exact: true }).waitFor();
    await p.getByText(/Rank #/).waitFor();
    await click("Play again");
    await phase("run");
    assert.equal(await p.locator(".cf-hud strong").first().innerText(), "0");
  }
  await p.keyboard.press("Escape");
  await phase("paused");
  await click("Main menu");
  await p.setViewportSize({ width: 390, height: 844 });
  await click("Play endless");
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
  await click("Finish run");
  await phase("results");
  await p.getByText(/Rank #1/).waitFor();
  await click("Leaderboard");
  await p
    .getByText(/Booth check/)
    .first()
    .waitFor();
  await click("daily");
  await p
    .getByText(/Booth check/)
    .first()
    .waitFor();
  await click("arcade");
  await p.getByText(/cloudfall-daily/).waitFor();
  await p.reload();
  await phase("menu");
  assert(
    await p.evaluate(
      () => Number(localStorage.getItem("cloudfall:endless:Booth check")) > 0,
    ),
  );
  await p.getByRole("button", { name: /Locker/ }).click();
  await phase("locker");
  await click("Main menu");
  await p.evaluate(() => {
    window.gl = document.querySelector(".cf canvas").getContext("webgl2");
  });
  await click("Back to arcade");
  await p.locator(".fall-tile").waitFor();
  assert.equal(await p.locator(".cf canvas").count(), 0);
  await p.waitForFunction(() => window.gl.isContextLost());
  await click("Play now — CloudPulse");
  await p.locator(".cp-menu").waitFor();
  await click("Back to arcade");
  await click("Play now — Signal Rush");
  await click("Start round");
  await p.locator(".signals .active").click();
  await click("← Back to games");
  await click("Play now — Skybound");
  await p.getByText("Play Solo").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Both leaderboards, restart, return, Signal Rush, Skybound passed",
  );
} finally {
  await browser?.close();
  server.kill();
}
