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
    console.log(e.stack);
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
  await p.addInitScript(() => {
    window.meter = { peak: 0, events: 0, wins: 0 };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest instanceof AudioDestinationNode) {
        const meter = this.context.createAnalyser(),
          data = new Float32Array(2048);
        connect.call(this, meter);
        setInterval(() => {
          meter.getFloatTimeDomainData(data);
          for (const v of data)
            window.meter.peak = Math.max(window.meter.peak, Math.abs(v));
        }, 14);
      }
      return connect.call(this, dest, ...args);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.meter.events++;
      if (this.buffer.duration === 1.2) window.meter.wins++;
      return start.apply(this, args);
    };
  });
  await p.goto(url + "/#games");
  await p.locator(".slice-tile").evaluate((e) => e.scrollIntoView());
  await click("Play now — CloudSlice");
  const saved = () =>
    p.evaluate(() => JSON.parse(localStorage.getItem("cloudslice.profile.v1")));
  const state = () =>
    p
      .locator(".cs canvas")
      .evaluate((e) => e.dataset.state.split(",").map(Number));
  await p.getByLabel("Nickname").fill("Nova");
  await click("Audio settings");
  await p.getByLabel("effects", { exact: true }).fill("78");
  await click("Done");
  await click("Play level 1");
  await sleep(250);
  const idle = await state();
  await sleep(800);
  assert.deepEqual(await state(), idle);
  const initial = await p.evaluate(() => window.meter.events);
  await p.keyboard.down("Space");
  await sleep(1150);
  await p.keyboard.down("Space");
  await sleep(180);
  await p.keyboard.up("Space");
  const landed = await state();
  assert.ok(landed[1] > 4 && landed[1] < 5 && landed[4] === 1 && landed[5] > 0);
  assert.ok((await p.evaluate(() => window.meter.events)) > initial);
  await p.mouse.click(300, 300);
  await sleep(1000);
  await p.mouse.click(300, 300);
  await p.locator(".cs-over").waitFor();
  await click("Retry level 1");
  // Press only on grounded frames except for explicitly timed second and third flips.
  async function course(taps, miss = false) {
    await p.evaluate(
      ({ taps, miss }) => {
        const el = document.querySelector(".cs canvas");
        let jumps = 0,
          at = 0,
          queue = [];
        const press = () =>
          el.dispatchEvent(
            new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
          );
        function frame() {
          const [tick, x, y, a, ground] = el.dataset.state
            .split(",")
            .map(Number);
          if (document.querySelector(".cs-over,.cs-veil") || !el.isConnected)
            return;
          if (ground && jumps < 7 && tick >= at) {
            jumps++;
            at = tick + 40;
            queue = (
              jumps === 7
                ? taps
                : jumps === 3 || (!miss && jumps === 5)
                  ? [40]
                  : []
            ).map((t) => tick + t);
            press();
          } else if (queue.length && tick >= queue[0]) {
            queue.shift();
            press();
          }
          if (jumps === 7 && queue.length === 0) return;
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      },
      { taps, miss },
    );
  }
  const result = async () => {
    await p
      .locator(".cs-result button.cs-primary:enabled")
      .waitFor({ timeout: 30000 });
    return (await saved()).pending;
  };
  await course([26, 54]);
  const first = await result();
  console.log("Level 1", first, await p.evaluate(() => window.meter));
  assert.equal(first.zone, 7);
  assert.equal(await p.evaluate(() => window.meter.wins), 2);
  assert.ok(await p.evaluate(() => window.meter.peak < 1));
  await p.screenshot({ path: "/tmp/level-one.jpg" });
  const ranked = await fetch(url + "/cloudslice/board").then((r) => r.json());
  assert.equal(ranked[0].score, first.result);
  assert.equal(ranked[0].name, "Nova");
  await p.reload();
  assert.deepEqual(await result(), first);
  await click("Claim & Continue");
  const paid = await saved();
  assert.equal(paid.level, 2);
  assert.equal(paid.coins, first.result + first.coins);
  assert.ok(paid.bonus);
  await sleep(280);
  await p.screenshot({ path: "/tmp/bonusstage.jpg" });
  await course([30]);
  const bonus = await result();
  assert.ok(bonus.bonus);
  await click("Claim & Continue");
  const normal = await saved();
  assert.equal(normal.level, 2);
  assert.equal(normal.coins, paid.coins + bonus.result + bonus.coins);
  assert.ok(!normal.bonus);
  await course([], true);
  await p.locator(".cs-over").waitFor();
  assert.match(await p.locator(".cs-over").innerText(), /OFF THE EDGE/i);
  assert.deepEqual(await saved(), normal);
  await click("Retry level 2");
  await course([30]);
  const second = await result();
  console.log("bonus", bonus, "level 2", second);
  assert.equal(second.result, second.base * 3);
  assert.equal(await p.evaluate(() => window.meter.wins), 3);
  await p.setViewportSize({ width: 390, height: 844 });
  await sleep(300);
  await p.screenshot({ path: "/tmp/level-mobile.jpg" });
  await click("Claim & Continue");
  assert.equal((await saved()).level, 3);
  await click("Back to menu");
  await click("Blades");
  await click("Next blade");
  await click("Unlock · 250 coins");
  await p.reload();
  await p.locator(".cs-menu").waitFor();
  assert.equal((await saved()).skin, 1);
  assert.equal(
    await p.evaluate(() => JSON.parse(localStorage.sliceMix).effects),
    0.78,
  );
  await click("Play level 3");
  await p.context().setOffline(true);
  await sleep(350);
  await p.evaluate(() => {
    window.meter.peak = 0;
  });
  await p.touchscreen.tap(180, 306);
  await sleep(160);
  await p.touchscreen.tap(166, 306);
  await sleep(430);
  const audio = await p.evaluate(() => window.meter);
  console.log("offline touch", audio);
  assert.ok(audio.peak > 0 && audio.peak < 1);
  await p.context().setOffline(false);
  await click("Pause");
  await click("Resume");
  await click("Pause");
  await click("Back to Arcade");
  await p.locator(".slice-tile").waitFor();
  assert.equal(await p.locator(".cs canvas").count(), 0);
  assert.deepEqual(
    errors.filter((m) => !m.includes("ERR_INTERNET_DISCONNECTED")),
    [],
  );
  console.log("Production CloudSlice passed");
} finally {
  await b?.close();
  server.kill();
}
