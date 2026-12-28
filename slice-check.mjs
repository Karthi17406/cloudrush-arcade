import { chromium } from "playwright";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
const port = Number(process.env.CHECK_PORT || 5288),
  url = "http://localhost:" + port;
const server = spawn(process.execPath, ["server.mjs", "--prod"], {
  env: { ...process.env, PORT: String(port), DB_PATH: ":memory:" },
  stdio: "inherit",
});
let b;
try {
  b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const p = await b.newPage({
    viewport: { width: 1120, height: 630 },
    hasTouch: true,
  });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const click = (name) => p.getByRole("button", { name, exact: true }).click(),
    sleep = (n) => p.waitForTimeout(n);
  p.setDefaultTimeout(16000);
  for (let i = 0; i < 60; i++) {
    if (
      await fetch(url + "/cloudslice/board")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await sleep(150);
  }
  await p.goto(url + "/#games");
  const card = p.locator(".slice-tile img");
  await card.evaluate((e) =>
    e.closest(".slice-tile").scrollIntoView({ block: "center" }),
  );
  await p.waitForFunction(
    () => document.querySelector(".slice-tile img")?.naturalWidth > 0,
  );
  await click("Play now — CloudSlice");
  await p.locator(".cs-menu").waitFor();
  await sleep(650);
  await p.screenshot({ path: "/tmp/csm.jpg" });
  await p.getByLabel("Nickname").fill("Nova");
  assert.equal(
    await p.getByRole("button", { name: "Music", exact: true }).count(),
    0,
  );
  await click("Sound effects");
  await click("Sound effects");
  await click("Play");
  const state = () =>
    p
      .locator(".cs canvas")
      .evaluate((e) => e.dataset.state.split(",").map(Number));
  const settle = async (min) =>
    p.waitForFunction((x) => {
      const a = document.querySelector(".cs canvas").dataset.state.split(",");
      return +a[1] > x && +a[4] === 1;
    }, min);
  await sleep(300);
  const idle = await state(),
    camera = await p.locator(".cs canvas").getAttribute("data-camera");
  await p.screenshot({ path: "/tmp/start.jpg" });
  await sleep(30000);
  assert.deepEqual(await state(), idle);
  assert.equal(idle[8], 0);
  assert.equal(
    await p.locator(".cs canvas").getAttribute("data-camera"),
    camera,
  );
  console.log("30s idle", idle, camera);
  await p.evaluate(() => {
    window.times = [];
    function frame(t) {
      window.times.push(t);
      if (window.times.length < 180) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  await p.mouse.click(390, 300);
  await sleep(300);
  await p.screenshot({ path: "/tmp/jump.jpg" });
  await settle(4);
  const landed = await state();
  assert.ok(landed[5] > 0 && landed[8] > 0);
  await sleep(650);
  assert.deepEqual((await state()).slice(1), landed.slice(1));
  console.log("landing", landed);
  await p.keyboard.down("Space");
  await settle(8);
  await p.keyboard.down("Space");
  await sleep(1200);
  assert.ok((await state())[1] < 9);
  await p.keyboard.up("Space");
  await p.screenshot({ path: "/tmp/spikes.jpg" });
  console.log(
    "held Space",
    await state(),
    await p.evaluate(
      () =>
        (1000 * (window.times.length - 1)) /
        (window.times.at(-1) - window.times[0]),
    ),
  );
  await p.keyboard.press("Space");
  await p
    .locator(".cs-over")
    .getByText(/Rank #1/)
    .waitFor({ timeout: 30000 });
  assert.match(await p.locator(".cs-over").innerText(), /BLADE DOWN/i);
  const best = await p.evaluate(() => Number(localStorage.sliceBest));
  assert.ok(best > 0);
  await click("Leaderboard");
  assert.match(await p.locator(".cs-rank").innerText(), /Nova/);
  const scores = await fetch(url + "/arcade/points").then((r) => r.json());
  assert.equal(scores.find((r) => r.mode === "cloudslice").score, best);
  await click("Back");
  await click("Play Again");
  assert.equal(await p.locator(".cs-hud strong").textContent(), "0");
  // Drive repeated presses from animation frames to avoid timer jitter over gaps.
  async function course(failGap) {
    await p.evaluate((fail) => {
      let jumps = 0,
        at = 0,
        again = false;
      const el = document.querySelector(".cs canvas");
      const press = () =>
        el.dispatchEvent(
          new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
        );
      function frame() {
        const [tick, x, y, a, ground] = el.dataset.state.split(",").map(Number);
        if (document.querySelector(".cs-over")) return;
        if (ground && jumps < 6 && tick >= at) {
          jumps++;
          at = tick + 40;
          again = jumps === 3 || (!fail && jumps === 5);
          press();
        } else if (again && tick >= at) {
          again = false;
          press();
        }
        if (jumps === 6 && ground && tick > at) return;
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }, failGap);
  }
  await course(true);
  await p.locator(".cs-over").waitFor();
  assert.match(await p.locator(".cs-over").innerText(), /OFF THE EDGE/i);
  console.log("gap death", await state());
  await click("Play Again");
  await course(false);
  await settle(33);
  assert.ok((await state())[5] > 12);
  await p.screenshot({ path: "/tmp/tower.jpg" });
  console.log("tower approach", await state());
  await p.evaluate(() => {
    const el = document.querySelector(".cs canvas");
    const press = () =>
      el.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
      );
    const start = Number(el.dataset.state.split(",")[0]);
    press();
    function more() {
      const t = Number(el.dataset.state.split(",")[0]) - start;
      if (t < 19) requestAnimationFrame(more);
      else press();
    }
    requestAnimationFrame(more);
  });
  await p.waitForFunction(
    () =>
      document.querySelector(".cs canvas").dataset.state.split(",")[6] === "1",
  );
  const hit = await state();
  assert.ok(hit[7] >= 3);
  console.log("multiplier", hit);
  await p.screenshot({ path: "/tmp/bonus.jpg" });
  await click("Pause");
  await click("Restart");
  await p.mouse.click(500, 340);
  await p.mouse.click(500, 340);
  await click("Pause");
  await click("Resume");
  await p.setViewportSize({ width: 390, height: 844 });
  await sleep(480);
  await p.screenshot({ path: "/tmp/cst.jpg" });
  await click("Pause");
  await click("Back to Arcade");
  await click("Play now — CloudSlice");
  await p.locator(".cs-menu").waitFor();
  await sleep(650);
  await p.screenshot({ path: "/tmp/csmob.jpg" });
  const persisted = await p.evaluate(() => Number(localStorage.sliceBest));
  await p.evaluate(() => (localStorage.sliceCoins = "5"));
  await p.reload();
  await click("Blades");
  await click("Next blade");
  await click("Unlock · 5 coins");
  await p.reload();
  await p.locator(".cs-menu").waitFor();
  assert.deepEqual(
    await p.evaluate(() => [
      localStorage.sliceSkin,
      localStorage.sliceOwned,
      localStorage.sliceCoins,
      Number(localStorage.sliceBest),
      localStorage.sliceFX,
    ]),
    ["1", "3", "0", persisted, "on"],
  );
  await click("Play");
  await p.touchscreen.tap(180, 306);
  await p.locator(".cs-tip").waitFor({ state: "hidden" });
  await p.waitForFunction(
    () =>
      Number(document.querySelector(".cs canvas").dataset.state.split(",")[1]) >
      1,
  );
  await p.touchscreen.tap(156, 352);
  await p.waitForFunction(
    () =>
      Number(document.querySelector(".cs canvas").dataset.state.split(",")[2]) >
      2.6,
  );
  console.log("touch second impulse", await state());
  await click("Pause");
  await click("Back to Arcade");
  await p.locator(".slice-tile").waitFor();
  assert.equal(await p.locator(".cs canvas").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Production Chrome passed. Card, desktop, touch, Rush, score replay, shared board, restart, pause, shop, persistence, navigation.",
    best,
  );
} finally {
  await b?.close();
  server.kill();
}
