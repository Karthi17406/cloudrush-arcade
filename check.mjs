import { patterns } from "./test-pattern.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const url = process.env.URL || "http://localhost:5175";
async function open(path = "") {
  const p = await browser.newPage({ viewport: { width: 960, height: 600 } });
  p.setDefaultTimeout(16000);
  p.on("pageerror", (e) => {
    console.error(e.stack);
    errors.push(e);
  });
  await patterns(p, [44]);
  await p.goto(url + (path || "/#games"));
  if (!new URL(p.url()).searchParams.get("room"))
    await click(p, "Play now — Skybound");
  await p.waitForSelector("canvas");
  return p;
}
const click = (p, text) =>
  p.getByRole("button", { name: text, exact: true }).last().click();
const wait = (p, text, timeout = 16000) =>
  p.getByText(text, { exact: true }).first().waitFor({ timeout });
async function climb(p) {
  await p.keyboard.down("w");
  await p.keyboard.down("e");
}
try {
  const a = await open();
  if (!process.env.TEAM) {
    await click(a, "Play Solo");
    await climb(a);
    await a.waitForTimeout(7000);
    console.log(await a.locator("aside").innerText());
    await a.screenshot({ path: "/tmp/climb.jpg" });
    console.log(
      "fps",
      await a.evaluate(
        () =>
          new Promise((resolve) => {
            const start = performance.now();
            let n = 0;
            function frame(t) {
              n++;
              if (t - start >= 3000) resolve((n * 1000) / (t - start));
              else requestAnimationFrame(frame);
            }
            requestAnimationFrame(frame);
          }),
      ),
    );
    await a.locator(".victory").waitFor({ timeout: 66000 });
    await a.waitForTimeout(2000);
    await a.screenshot({ path: "/tmp/skybound-summit.jpg" });
    await a.locator("h2").waitFor({ timeout: 90000 });
    await a.screenshot({ path: "/tmp/skybound-results.jpg" });
    console.log(await a.locator("article").innerText());
    await wait(a, "Summit reached!");
    await a.keyboard.up("w");
    await a.keyboard.up("e");
    await click(a, "Watch replay · 2×");
    await wait(a, "Replay · Play Again");
    await wait(a, "Summit reached!", 32000);
    await click(a, "Play Again");
    await a.locator("aside").waitFor();
    await a.keyboard.press("Escape");
    await click(a, "Leave climb");
  }
  await click(a, "Create Room");
  await click(a, "Create Room");
  await a.getByText(/^Room [0-9]+$/).waitFor();
  const code = (await a.locator("h2").innerText()).split(" ")[1];
  const b = await open("/?room=" + code);
  await click(b, "Outfit 4");
  await click(b, "Join Room");
  await b.waitForTimeout(1200);
  console.log(await b.locator("body").innerText());
  await click(a, "Ready");
  await click(b, "Ready");
  await a.waitForTimeout(600);
  await click(a, "Start climb");
  await Promise.all(
    [a, b].map(async (p) => {
      await p.locator("header").waitFor();
      await climb(p);
    }),
  );
  await a.waitForTimeout(9000);
  await a.screenshot({ path: "/tmp/skybound-team.jpg" });
  console.log(
    "a,b",
    await a.locator(".hud,article").first().innerText(),
    await b.locator(".hud,article").first().innerText(),
  );
  await a.locator("h2").waitFor({ timeout: 90000 });
  await b.locator("h2").waitFor({ timeout: 12000 });
  const results = await a.locator(".result").allInnerTexts();
  console.log(results);
  assert.equal(results.length, 2);
  assert.ok(
    results.every(
      (row) =>
        row.includes("Out at") ||
        row.includes("84.0 m") ||
        row.includes("No summit"),
    ),
  );
  assert.deepEqual(results, await b.locator(".result").allInnerTexts());
  await click(a, "Rematch in lobby");
  await wait(b, "Room " + code);
  assert.equal(errors.length, 0);
  console.log("Browser checks passed");
} finally {
  await browser.close();
}
