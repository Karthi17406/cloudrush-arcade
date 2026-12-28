import { stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";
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
    window.meter = { peak: 0, events: 0, ticks: 0 };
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
      if (this.buffer.duration > 2 && this.buffer.numberOfChannels === 2)
        window.meter.ticks++;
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
  await click("Play survival");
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
  assert.equal(
    await p
      .locator(".cs canvas")
      .evaluate((e) => e.dataset.state.split(",")[9]),
    "hit",
  );
  await click("Play Again");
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

  await p.waitForFunction(() =>
    document.querySelector(".cs canvas").dataset.state.startsWith("0,"),
  );
  const offset = await p.evaluate(() => window.meter.ticks);
  await course([]);
  await p.waitForFunction(() => {
    const v = document.querySelector(".cs canvas").dataset.state.split(",");
    return (+v[1] > 37 && +v[4]) || v[9];
  });
  const check = await state();
  console.log("checkpoint", check);
  assert.ok(check[7] >= 0 && check[8] > 0);
  assert.equal((await p.evaluate(() => window.meter.ticks)) - offset, check[5]);
  // Exercise the same physics in Chrome at full speed alongside the real-time idle check.
  const engine = stripTypeScriptTypes(
    readFileSync(new URL("./src/slice/engine.ts", import.meta.url), "utf8"),
  );
  const stats = await p.evaluate(async (source) => {
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    const { createRun, step, difficulty, RATE } = await import(url);
    URL.revokeObjectURL(url);
    const s = createRun(928),
      pool = new Set(),
      tiers = new Set(),
      batches = [];
    let gates = 0,
      moving = 0,
      triples = 0,
      slices = 0;
    s.cue = (c) => {
      if (c === "slice") slices++;
    };
    for (let batch = 0; batch < 8; batch++) {
      const start = performance.now();
      for (let n = 1; n <= 500; n++) {
        const index = batch * 500 + n,
          pad = s.sections.find((p) => p.index === index);
        pool.add(pad);
        tiers.add(difficulty(s.x));
        gates += Number(pad.hazards.some((h) => h.kind === "gate"));
        moving += Number(!!pad.amplitude);
        triples += Number(!!pad.third);
        const score = s.score;
        let t = 0;
        do {
          step(s, !t || t === pad.second || t === pad.third);
          if (++t > 300 || s.dead) throw Error("Flight failed at " + index);
        } while (!s.grounded);
        if (
          s.score < score ||
          Math.abs(s.x - pad.anchor) > 0.001 ||
          s.sections.at(-1).to < s.x + 44 ||
          s.sliced !== slices
        )
          throw Error("Invalid state at " + index);
      }
      batches.push(Math.round(performance.now() - start));
    }
    const gap = createRun(1);
    for (let i = 1; i <= 5; i++) {
      let t = 0;
      do {
        step(gap, !t || (i === 3 && t === 40));
        t++;
      } while (!gap.dead && !gap.grounded);
    }
    return {
      seconds: s.tick / RATE,
      metres: s.x,
      pool: pool.size,
      tiers: tiers.size,
      gates,
      moving,
      triples,
      slices,
      batches,
      miss: gap.dead,
    };
  }, engine);
  console.log("Accelerated Chrome physics", stats);
  assert.ok(
    stats.seconds > 3600 &&
      stats.pool < 26 &&
      stats.tiers === 5 &&
      Math.min(stats.gates, stats.moving, stats.triples) > 0,
  );
  assert.equal(stats.miss, "fall");
  await p.waitForFunction(
    () =>
      +document.querySelector(".cs canvas").dataset.state.split(",")[0] > 7320,
    null,
    { timeout: 130000 },
  );
  assert.deepEqual((await state()).slice(1), check.slice(1));
  console.log("still playing", await state());
  await p.evaluate(() => {
    const el = document.querySelector(".cs canvas");
    function spam() {
      if (document.querySelector(".cs-over")) return;
      el.dispatchEvent(
        new PointerEvent("pointerdown", { button: 0, bubbles: true }),
      );
      requestAnimationFrame(spam);
    }
    spam();
  });
  await p.locator(".cs-over").waitFor();
  await p.getByText(/Rank #/).waitFor();
  const final = await state(),
    best = (await saved()).best;
  console.log("ended", final, await p.evaluate(() => window.meter));
  assert.ok(final[8] >= check[8] && best === final[8]);
  assert.equal((await p.evaluate(() => window.meter.ticks)) - offset, final[5]);
  assert.equal(
    (await fetch(url + "/cloudslice/board").then((r) => r.json()))[0].score,
    best,
  );
  await click("Play Again");
  await sleep(150);
  assert.equal((await state())[8], 0);
  await p.reload();
  await p.locator(".cs-menu").waitFor();
  assert.equal((await saved()).best, best);
  await p.setViewportSize({ width: 390, height: 844 });
  await click("Play survival");
  await p.touchscreen.tap(180, 420);
  await sleep(1500);
  assert.ok((await state())[1] > 4);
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
