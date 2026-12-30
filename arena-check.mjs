import { startServer } from "./check-server.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdir, mkdtemp } from "node:fs/promises";
import { randomUUID } from "node:crypto";
process.env.ARENA_KEY = randomUUID();
const db = join(await mkdtemp(join(tmpdir(), "cr-heat-")), "test.sqlite");
let server = await startServer(db);
const errors = [];
const dir = "test-results/arena";
await mkdir(dir, { recursive: true });
let browser;
try {
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const pages = await Promise.all(
    [1280, 390].map(async (width) => {
      const p = await browser.newPage({ viewport: { width, height: 844 } });
      p.setDefaultTimeout(12000);
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("response", (r) => {
        if (r.status() >= 400) console.warn(r.url(), r.status());
      });
      await p.goto(server.url + "/#games");
      await p.getByLabel("More navigation").click();
      await p
        .getByRole("button", { name: "Enter the Arena", exact: true })
        .click();
      await p.getByText("Create Invitation Link").waitFor();
      await p.goto(server.url + "/#arena/legacy");
      return p;
    }),
  );
  const [a, b] = pages;
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  const shot = (p, name) => p.screenshot({ path: dir + "/" + name + ".png" });
  async function create(p, name, avatar, color) {
    await p.getByLabel("Nickname").fill(name);
    await click(p, avatar);
    await click(p, color);
    await p.waitForTimeout(350);
    await shot(p, "identity-" + name);
    await click(p, "Enter the Arena");
    const secret = await p.locator("code").innerText();
    await click(p, "I saved my code");
    return secret;
  }
  const [recovery] = await Promise.all([
    create(a, "Nova", "Manta", "Sky"),
    create(b, "Sky", "Comet", "Gold"),
  ]);
  await click(a, "Edit profile");
  await a.getByLabel("Nickname").fill("Nova 9");
  await click(a, "Save profile");
  await a.getByText("Nova 9", { exact: true }).waitFor();
  await a.locator("summary").first().click();
  await a.getByLabel("Organizer key").fill(process.env.ARENA_KEY);
  await click(a, "Create heat");
  const code = await a.locator(".heatcode strong").innerText();
  await click(a, "Join heat");
  await b.getByLabel("Competition code").fill(code);
  await click(b, "Join competition");
  await click(b, "Confirm ready");
  await a.locator(".entrant").filter({ hasText: "Ready" }).waitFor();
  await shot(a, "lobby");
  await click(a, "Confirm ready");
  await Promise.all(
    pages.map((p) => p.locator(".cf[data-page=count]").waitFor()),
  );
  await shot(a, "countdown");
  await Promise.all(
    pages.map(async (p, i) => {
      await p.locator(".cf[data-page=run]").waitFor();
      await p.keyboard.down(i ? "ArrowLeft" : "ArrowRight");
    }),
  );
  console.log("Running", code);
  await a.waitForTimeout(1800);
  await shot(a, "playing");
  await Promise.all(
    pages.map((p) =>
      p
        .locator(".entrant span")
        .filter({ hasText: "Verified" })
        .nth(1)
        .waitFor({ timeout: 74000 }),
    ),
  );
  const results = await a.locator(".entrant strong").allInnerTexts();
  assert.deepEqual(results, await b.locator(".entrant strong").allInnerTexts());
  console.log(results, await a.locator("h1").innerText());
  await shot(a, "result");
  await shot(b, "mobile-result");
  await a.reload();
  await a.locator(".entrant span").nth(1).waitFor();
  assert.deepEqual(results, await a.locator(".entrant strong").allInnerTexts());
  await server.close();
  server = await startServer(db);
  await a.goto(server.url + "/#arena/" + code);
  await a.locator(".entrant span").nth(1).waitFor();
  assert.deepEqual(results, await a.locator(".entrant strong").allInnerTexts());
  console.log("Verified results after full server restart");
  await a.evaluate(() =>
    sessionStorage.setItem("arena:cloudslice.profile.v1", "private"),
  );
  await click(a, "Next Player");
  await a.getByLabel("Nickname").waitFor();
  assert.equal(
    await a.evaluate(() =>
      sessionStorage.getItem("arena:cloudslice.profile.v1"),
    ),
    null,
  );
  await click(a, "Resume with a code");
  await a.getByLabel("Private recovery code").fill(recovery);
  await click(a, "Enter the Arena");
  await a.getByText("Recent heats").click();
  await a.getByText(new RegExp(code)).click();
  await a.locator(".entrant span").nth(1).waitFor();
  assert.deepEqual(results, await a.locator(".entrant strong").allInnerTexts());
  await click(a, "Arena lobby");
  await click(a, "Switch Player");
  await a.getByLabel("Nickname").waitFor();
  await create(a, "Rook", "Rook", "Mint");
  assert.equal(await a.getByText("Recent heats").count(), 0);
  await click(a, "End session");
  await a.getByLabel("More navigation").click();
  await a
    .getByRole("button", { name: "Enter the Arena", exact: true })
    .waitFor();
  assert.deepEqual(errors, []);
  console.log("Two contexts, refresh, handoff and recovery passed");
} finally {
  await browser?.close();
  await server.close();
}
