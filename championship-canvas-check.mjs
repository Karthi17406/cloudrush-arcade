import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startServer } from "./check-server.mjs";

const server = await startServer();
let browser;
try {
  browser = await chromium.launch(
    process.env.BROWSER_PATH
      ? { executablePath: process.env.BROWSER_PATH }
      : { channel: "chrome" },
  );
  for (const wanted of ["cloudpulse", "cloudslice"]) {
    // Start fresh exhibitions until the server draws the game under test.
    const page = await browser.newPage({
      viewport: { width: 1470, height: 842 },
      deviceScaleFactor: 2,
    });
    page.setDefaultTimeout(15000);
    const post = async (path, data = {}) => {
      const res = await page.request.post(server.url + "/arena/" + path, {
        headers: { "X-Arena": "1" },
        data,
      });
      assert.ok(res.ok(), await res.text());
      return res.json();
    };
    let event;
    for (let i = 0; i < 60; i++) {
      await page.context().clearCookies();
      await post("profile", { name: "Nova", color: 0, avatar: 1 });
      event = await post("cup", {
        demo: true,
        size: 8,
        games: ["cloudslice", "cloudpulse", "signal-rush"],
      });
      const path = "cup/" + event.code + "/";
      await post(path + "checkin");
      const wheel = await post(path + "start", { rev: event.rev });
      event = await post(path + "reveal", { rev: wheel.rev });
      if (event.current.config.game === wanted) break;
    }
    assert.equal(event.current.config.game, wanted);
    // Fail safely before a sizing regression can exhaust graphics memory.
    await page.addInitScript(() => {
      const proto = HTMLCanvasElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, "width");
      Object.defineProperty(proto, "width", {
        ...desc,
        set(value) {
          if (value > 4096 && this.closest(".heat-play")) {
            document.body.dataset.oversize = String(value);
            throw Error("Oversized championship canvas");
          }
          desc.set.call(this, value);
        },
      });
    });
    await page.goto(server.url + "/#championship/" + event.code);
    for (const name of ["Confirm ready", "Start Round"])
      await page.getByRole("button", { name, exact: true }).click();
    const canvas = page.locator(".heat-play > canvas");
    await canvas.waitFor();
    await page.waitForTimeout(500);
    const check = async () => {
      const bounds = await canvas.evaluate((c) => [
        c.clientWidth,
        c.clientHeight,
        c.width,
        c.height,
        document.body.dataset.oversize || null,
      ]);
      console.log(wanted, bounds);
      const { width, height } = page.viewportSize();
      assert.deepEqual(bounds.slice(0, 2), [width, height]);
      assert.ok(
        bounds[2] <= width * 2 && bounds[3] <= height * 2 && !bounds[4],
      );
    };
    await check();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    await check();
    await page.locator(".heat-play[data-state=run]").waitFor();
    await canvas.click({ position: { x: 120, y: 350 } });
    await page.locator('.cup[data-phase="break"]').waitFor({ timeout: 75000 });
    console.log(wanted, "round finished");
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
