import { chromium } from "playwright";
import { startServer } from "./check-server.mjs";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const dir = "test-results/phase4";
await mkdir(dir, { recursive: true });
const server = await startServer();
let b;
try {
  b = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const errors = [];
  const realtime = process.env.BOOTH_REALTIME === "1";
  for (const size of realtime ? [2] : [2, 4, 8]) {
    const p = await b.newPage({
      viewport:
        size === 4 ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: true,
    });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const get = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem("cloudrush.booth.v1")));
    const shot = async (name) => {
      await p.screenshot({ path: dir + "/" + size + "-" + name + ".png" });
      assert(
        await p
          .locator(".booth")
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
    };
    if (!realtime) await p.clock.install();
    if (size === 8) {
      await p.goto(server.url + "/#arena/legacy");
      await p.getByLabel("Nickname").fill("Host");
      await click("Manta");
      await click("Enter the Arena");
      await click("I saved my code");
    }
    const stats = () =>
      p.evaluate(async () => (await fetch("/arena/stats")).json());
    const before = size === 8 ? await stats() : null;
    await p.goto(server.url + "/#championship");
    await p.getByRole("button", { name: "Booth Mode" }).waitFor();
    await p.evaluate(() => document.fonts.ready);
    await shot("formats");
    await click("Booth Mode");
    await click(size + " players");
    const roster = [
      "Nova",
      "Sky",
      "Comet",
      "Pixel",
      "River",
      "Mira",
      "Dash",
      "Luna",
    ];
    for (let n = 0; n < size; n++) {
      await p.getByLabel("Player " + (n + 1), { exact: true }).fill(roster[n]);
      await p.getByLabel("Avatar " + (n + 1)).selectOption(String((n + 1) % 4));
    }
    await shot("roster");
    await click("Create bracket");
    const original = (await get()).active;
    for (const x of original.players)
      assert.equal(x.avatar, (roster.indexOf(x.name) + 1) % 4);
    const uploads = [];
    p.on("request", (req) => {
      if (req.method() === "POST") uploads.push(req.url());
    });
    if (size !== 2) await p.context().setOffline(true);
    const pool = [
      "skybound",
      "signal-rush",
      "cloudfall",
      "cloudpulse",
      "cloudslice",
    ];
    const draw =
      size === 2
        ? ["signal-rush"]
        : size === 4
          ? ["cloudfall", "cloudslice"]
          : ["cloudpulse", "skybound", "signal-rush"];
    for (const [index, game] of draw.entries()) {
      await shot("stage" + index);
      const at = pool.indexOf(game);
      await p.evaluate(
        (n) => {
          const button = [...document.querySelectorAll("button")].find(
            (b) => b.textContent === "Spin the Wheel",
          );
          const old = Math.random;
          try {
            Math.random = () => n;
            button.click();
          } finally {
            Math.random = old;
          }
        },
        (at + 0.5) / pool.length,
      );
      pool.splice(at, 1);
      if (!realtime) await p.clock.fastForward(4200);
      await p.getByText("Start turn", { exact: true }).waitFor();
      const round = (await get()).active.rounds[index];
      assert.equal(round.rules.game, game);
      assert.equal(round.ids.length, size / 2 ** index);
      console.log(size, game, round.ids.length);
      for (const [i, id] of round.ids.entries()) {
        const player = original.players.find((x) => x.id === id);
        await p
          .locator(".handoff")
          .getByText(player.name, { exact: true })
          .waitFor();
        if (i === 1) await shot("pass" + index);
        await click("Start turn");
        const view = p.locator(".heat-play,.cf");
        await view.waitFor();
        if (size === 2 && i === 1) {
          await p.reload();
          await p
            .locator(".handoff")
            .getByText(player.name, { exact: true })
            .waitFor();
          assert.deepEqual((await get()).active.rounds[0].rules, round.rules);
          await click("Start turn");
          await view.waitFor();
        }
        if (realtime) await p.waitForTimeout(3300);
        else await p.clock.fastForward(3400);
        if (game === "signal-rush" && i === 0) {
          await p
            .getByRole("button", { name: "Hit signal" })
            .dispatchEvent("click");
        }
        if (!realtime) {
          await p.clock.fastForward(62000);
          await p.clock.fastForward(500);
        }
        await view.waitFor({ state: "detached", timeout: 20000 });
        const data = await get(),
          event = data.active ?? data.history[0],
          current = event.rounds[index];
        assert.equal(Object.keys(current.results).length, i + 1);
        assert.deepEqual(current.rules, round.rules);
        assert(current.results[id]);
        if (game === "signal-rush")
          assert.equal(current.results[id].score, i === 0 ? 2 : 0);
      }
    }
    const data = await get();
    assert(!data.active);
    assert.equal(data.history.length, 1);
    assert.equal(data.history[0].rounds.at(-1).winners.length, 1);
    assert.equal(await p.locator(".placing").count(), size);
    if (!realtime) await p.clock.fastForward(450);
    await shot("podium");
    assert.deepEqual(uploads, []);
    assert.equal(
      await p.evaluate(() => localStorage.getItem("cloudrush.device.v1")),
      null,
    );
    await p.context().setOffline(false);
    if (size === 8) assert.deepEqual(await stats(), before);
    await p.reload();
    await p.getByText("Champion", { exact: true }).waitFor();
    await click("New tournament");
    await p.getByText(/Tournament history/).click();
    await p
      .getByRole("button", { name: new RegExp(size + " players ·") })
      .click();
    assert.equal(await p.locator(".placing").count(), size);
    console.log(size, "podium, isolated storage and recovery passed");
    await p.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await b?.close();
  await server.close();
}
