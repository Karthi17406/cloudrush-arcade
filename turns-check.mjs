import { chromium } from "playwright";
import { startServer } from "./check-server.mjs";
import assert from "node:assert/strict";
process.env.TURN_SECONDS = "5";
const size = Number(process.argv[2] || 2);
const server = await startServer(),
  browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--enable-unsafe-swiftshader",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
const pages = [],
  errors = [];
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
try {
  let link;
  for (let i = 0; i < size; i++) {
    const p = await browser.newPage({
      viewport:
        i === 1 ? { width: 390, height: 844 } : { width: 1000, height: 780 },
    });
    pages.push(p);
    p.setDefaultTimeout(16000);
    p.on("pageerror", (e) => {
      console.log("error", i, e.message);
      errors.push(e.message);
    });
    p.on("response", (r) => {
      if (r.status() >= 400) {
        console.log(i, r.url(), r.status());
        errors.push(r.url());
      }
    });
    await p.goto(link || server.url + "/#championship/online");
    if (!i) {
      await click(p, "Create Invitation Link");
      await click(p, "Fixed Tournament");
      await click(p, String(size));
    }
    await p.getByLabel("Nickname").fill("Player" + i);
    await click(p, i ? "Join Room" : "Create Room");
    if (!i) link = await p.getByLabel("Invitation link").inputValue();
    await click(p, "Ready");
  }
  let picks = [];
  if (size === 2) {
    const [host, guest] = pages;
    assert.equal(await guest.getByText("Spin Wheel").count(), 0);
    for (let i = 1; i <= 3; i++) {
      assert.ok(await host.getByText("Start Match").isDisabled());
      await click(host, "Spin Wheel");
      for (const page of pages)
        await page.getByText(i + "/3 Games Selected").waitFor();
    }
    for (const page of pages) {
      const games = await page
        .locator(".match-picker li")
        .evaluateAll((rows) => rows.map((row) => row.dataset.game));
      assert.equal(new Set(games).size, 3);
      if (picks.length) assert.deepEqual(games, picks);
      picks = games;
    }
  }
  await click(pages[0], size === 2 ? "Start Match" : "Start Championship");
  const order = [];
  for (let n = 1; n <= 32; n++) {
    await pages[0]
      .locator('[data-turn="' + n + '"],.turn-results')
      .first()
      .waitFor({ timeout: 23000 });
    if (await pages[0].locator(".turn-results").count()) break;
    await Promise.all(
      pages.map((p) =>
        p.locator(".turn-view,.turn-player,[data-waiting]").first().waitFor(),
      ),
    );
    const active = (
      await Promise.all(pages.map((p) => p.locator(".turn-player").count()))
    ).flatMap((x, i) => (x ? [i] : []));
    assert.equal(active.length, 1);
    const i = active[0],
      p = pages[i],
      watcher = pages[(i + 1) % size];
    order.push(i);
    const game = await p.locator(".heat-play").getAttribute("data-game");
    console.log(n, i, game);
    if (size === 2 && n <= 6)
      assert.equal(game, picks[Math.floor((n - 1) / 2)]);
    if (n === 2) {
      await p.reload();
      await p.locator('.turn-player[data-turn="2"]').waitFor();
    }
    await p.locator('[data-state="run"]').waitFor();
    if (game === "signal-rush") {
      for (let j = 0; j < Math.min(5, i + 1); j++) {
        const tile = p.locator(
          '[data-slot="' + j + '"] button[aria-label="Hit signal"]',
        );
        await tile.waitFor({ timeout: 1800 }).catch(() => {});
        await p.waitForTimeout(160 + 30 * i);
        await tile.click({ timeout: 500 }).catch(() => {});
      }
    } else {
      if (i % 2 === 0) await p.keyboard.press("Space");
      if (i % 2) await p.keyboard.down("ArrowRight");
      await p.keyboard.down("ArrowUp");
      await p.waitForTimeout(280 + 120 * i);
      await p.keyboard.up("ArrowUp");
      await p.keyboard.up("ArrowRight");
    }
    // Both players see the same result, then move on together.
    const compare = async () => {
      const result = n / 2;
      const seen = await Promise.all(
        pages.map(async (page) => {
          await page.locator('[data-result="' + result + '"]').waitFor();
          await page.getByText("Game completed! 🎉").waitFor();
          await page
            .getByText(
              result === 3
                ? "Final results are loading..."
                : "Next game is loading...",
            )
            .waitFor();
          return [
            await page.locator(".match-result h1").innerText(),
            ...(await page.locator(".score-value").allInnerTexts()),
          ];
        }),
      );
      assert.deepEqual(seen[0], seen[1]);
      const [title, ...scores] = seen[0];
      assert.equal(/TIE/i.test(title), scores[0] === scores[1]);
      console.log("game", result, seen[0]);
      await pages[1].reload();
      await pages[1].locator('[data-result="' + result + '"]').waitFor();
      await pages[0].waitForTimeout(700);
      for (const [i, page] of pages.entries())
        await page.screenshot({
          path: "test-results/game-" + result + "-" + i + ".png",
        });
    };
    if (size === 2 && n === 6) {
      await watcher.reload();
      await watcher.getByText(/^Waiting for Player1 to finish/).waitFor();
      await watcher.screenshot({ path: "test-results/waiting.png" });
      await compare();
      continue;
    }
    assert.equal(
      await watcher
        .locator(".turn-stage[inert] .heat-play")
        .getAttribute("data-game"),
      game,
    );
    if (n === 1) {
      await watcher.reload();
      await watcher.locator(".turn-view .heat-play").waitFor();
    }
    if (n === 1) await watcher.waitForTimeout(350);
    if (n === 1 || game === "cloudslice" || n === 3)
      await watcher.screenshot({ path: "test-results/turns-" + size + ".png" });
    if (size === 2 && n % 2 === 0) {
      await compare();
      continue;
    }
    await watcher.locator('[data-phase="replay"]').waitFor();
    const score = await watcher.locator(".arena-live strong").innerText();
    // After their last run the first player waits for the opponent's score.
    if (size === 2 && n === 5) await p.locator('[data-waiting="3"]').waitFor();
    else assert.equal(await p.locator(".arena-live strong").innerText(), score);
    console.log("result", score);
    await pages[0]
      .locator(".turn-view,.turn-player")
      .first()
      .waitFor({ state: "detached" });
  }
  for (const p of pages) await p.locator(".turn-results").waitFor();
  if (size === 2) assert.deepEqual(order, [0, 1, 0, 1, 0, 1]);
  assert.ok(order.length >= (size === 2 ? 6 : size * 2 - 2));
  assert.equal(
    new Set(
      await Promise.all(
        pages.map((p) => p.locator(".turn-results h1").innerText()),
      ),
    ).size,
    1,
  );
  if (size === 2) {
    const result = await pages[0].locator(".turn-table").innerText();
    await pages[1].reload();
    assert.equal(await pages[1].locator(".turn-table").innerText(), result);
    assert.equal(await pages[1].locator(".turn-table tbody td").count(), 8);
  }
  await pages[0].waitForTimeout(1000);
  for (const [i, p] of pages.slice(0, 2).entries())
    await p.screenshot({
      path: "test-results/podium-" + size + (i ? "-mobile" : "") + ".png",
      fullPage: true,
    });
  const [host, guest] = pages;
  const finished = host.url();
  if (size === 2) {
    // Either player returns both to the same room.
    await click(guest, "Play Again 🔄");
    for (const p of pages) await p.locator(".private-room").waitFor();
    assert.equal(host.url(), finished);
    assert.equal(await host.locator(".roster .face").count(), 2);
    await host.getByText("0/3 Games Selected").waitFor();
    await guest.getByRole("button", { name: "Ready ✓" }).waitFor();
    await host.screenshot({ path: "test-results/rematch.png" });
    await click(host, "Ready");
    for (let i = 1; i <= 3; i++) {
      await click(host, "Spin Wheel");
      await guest.getByText(i + "/3 Games Selected").waitFor();
    }
    await click(host, "Start Match");
    for (const p of pages) await p.locator('[data-turn="1"]').first().waitFor();
  } else {
    await host
      .getByRole("button", { name: "Play Again", exact: true })
      .dblclick();
    await host.locator(".private-room").waitFor();
    assert.notEqual(host.url(), finished);
    const nextLink = await host.getByLabel("Invitation link").inputValue();
    assert.notEqual(nextLink, link);
    assert.equal(await host.locator(".roster .face").count(), 1);
    assert.equal(await host.getByText("Host", { exact: true }).count(), 1);
    await guest.locator(".turn-results").waitFor();
    assert.equal(await guest.getByText("Play Again").count(), 0);
    await guest.getByText("Join the host's new game").click();
    await guest.locator(".private-room").waitFor();
    await host.getByText("Player1", { exact: true }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log("passed", size, order);
} finally {
  await browser.close();
  await server.close();
}
