// Build first. Rehearses two booth failures: the venue network going away while
// the local server runs, and the server itself stopping in the middle of a run.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";

const start = (port) =>
  spawn(process.execPath, ["server.mjs", "--prod"], {
    env: { ...process.env, PORT: String(port), DB_PATH: ":memory:" },
    stdio: "inherit",
  });
async function ready(url) {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error("Server did not start: " + url);
}
async function visit(browser, url) {
  const p = await browser.newPage({ viewport: { width: 1366, height: 820 } });
  p.setDefaultTimeout(10000);
  const errors = [],
    outside = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (/^(http|ws)/.test(r.url()) && new URL(r.url()).hostname !== "localhost")
      outside.push(r.url());
  });
  await p.goto(url + "/#games");
  await p.locator(".fall-tile").waitFor();
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  return { p, errors, outside, click };
}
// Drop through the first rings, bank the run and wait for the given result.
async function fall({ p, click }, result, during = async () => {}) {
  await p.locator('[data-page="run"]').waitFor();
  await p.mouse.move(650, 415);
  await p.mouse.down();
  await p.mouse.move(458, 415, { steps: 4 });
  await p.mouse.up();
  await p.waitForFunction(
    () => Number(document.querySelector(".cf-hud strong")?.textContent) > 0,
  );
  await during();
  await click("Finish run");
  await p.locator('[data-page="results"]').waitFor();
  await p.getByText(result).waitFor();
}
async function others({ p, click }) {
  assert.deepEqual(
    await p
      .locator(".arcade-games img")
      .evaluateAll((all) =>
        all.filter((i) => i.complete && !i.naturalWidth).map((i) => i.src),
      ),
    [],
  );
  await click("Play now — CloudPulse");
  await p.locator(".cp-menu").waitFor();
  await click("Play Endless Wave");
  await p.locator(".cp-fly").waitFor();
  await click("End run");
  await click("Back to arcade");
  await click("Play now — Signal Rush");
  await click("Start round");
  await p.locator(".signals .active").click();
  await click("← Back to games");
  await click("Play now — Skybound");
  await click("Play Solo");
  await p.getByText("Play Solo").waitFor({ state: "hidden" });
  await p.locator("canvas").first().waitFor();
  await p.waitForTimeout(1500);
}
async function venueNetworkDown(browser) {
  const server = start(5298);
  try {
    await ready("http://localhost:5298");
    const v = await visit(browser, "http://localhost:5298");
    await v.click("Play now — Cloudfall");
    await v.click("Play endless");
    await fall(v, /Rank #1/);
    await v.click("Back to arcade");
    await others(v);
    assert.deepEqual(v.outside, []);
    assert.deepEqual(v.errors, []);
    console.log("Venue network down: all games and ranking passed");
  } finally {
    server.kill();
  }
}
async function serverStops(browser) {
  let server = start(5299);
  try {
    const url = "http://localhost:5299";
    await ready(url);
    const v = await visit(browser, url);
    await v.p.waitForLoadState("networkidle");
    await v.click("Play now — Cloudfall");
    await v.p.getByLabel("Nickname").fill("Booth");
    await v.click("Play endless");
    await fall(v, /Local only/, async () => {
      const gone = new Promise((r) => server.once("exit", r));
      server.kill();
      await gone;
    });
    const best = () =>
      v.p.evaluate(() => Number(localStorage["cloudfall:endless:Booth"]));
    assert((await best()) > 0);
    await v.click("Play again");
    await fall(v, /Local only/);
    await v.click("Leaderboard");
    await v.p.getByText("Leaderboard offline").waitFor();
    await v.click("Back to arcade");
    console.log("Server stopped: run finished, best saved, restart passed");
    await others(v);
    console.log("Server stopped: every other game opened and played");
    server = start(5299);
    await ready(url);
    await v.p.goto(url + "/#cloudfall");
    await v.p.reload();
    assert((await best()) > 0);
    await v.click("Play endless");
    await fall(v, /Rank #1/);
    assert.deepEqual(v.errors, []);
    console.log("Server restarted: best kept and ranking resumed");
  } finally {
    server.kill();
  }
}
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--enable-unsafe-swiftshader",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost",
  ],
});
try {
  const results = await Promise.allSettled([
    venueNetworkDown(browser),
    serverStops(browser),
  ]);
  for (const r of results)
    if (r.status === "rejected") {
      console.error(r.reason);
      process.exitCode = 1;
    }
} finally {
  await browser.close();
}
