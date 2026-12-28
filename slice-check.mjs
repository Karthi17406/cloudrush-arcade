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
  await click("Music");
  await click("Sound effects");
  await click("Sound effects");
  await click("Play");
  await p.keyboard.press("Space");
  await p.locator(".cs-rush").waitFor({ timeout: 30000 });
  await p.screenshot({ path: "/tmp/csrush.jpg" });
  await p
    .locator(".cs-over")
    .getByText(/Rank #1/)
    .waitFor({ timeout: 30000 });
  const best = await p.evaluate(() => Number(localStorage.sliceBest));
  assert.ok(best >= 660);
  await click("Leaderboard");
  assert.match(await p.locator(".cs-rank").innerText(), /Nova/);
  const scores = await fetch(url + "/arcade/points").then((r) => r.json());
  assert.equal(scores.find((r) => r.mode === "cloudslice").score, best);
  await click("Back");
  await click("Play Again");
  assert.equal(await p.locator(".cs-hud strong").textContent(), "0");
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
      localStorage.sliceMusic,
    ]),
    ["1", "3", "0", best, "off"],
  );
  await click("Play");
  await p.touchscreen.tap(180, 306);
  await p.locator(".cs-tip").waitFor({ state: "hidden" });
  await p.touchscreen.tap(156, 352);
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
