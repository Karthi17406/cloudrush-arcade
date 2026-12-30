import { io } from "socket.io-client";
import { startServer } from "./check-server.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
const format = process.argv[2] || "8",
  demo = format === "demo",
  size = demo ? 1 : +format;
process.env.ARENA_KEY = randomUUID();
const dir = "test-results/cup-" + format,
  server = await startServer(),
  errors = [],
  pages = [];
let browser, feed;
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const shot = async (p, name) => {
  await p.waitForTimeout(250);
  if (await p.locator(".cup").count())
    assert.ok(
      await p
        .locator(".cup")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "Overflow in " + name,
    );
  await p.screenshot({ path: dir + "/" + name + ".png" });
};
const phase = (p, name) =>
  p.locator('.cup[data-phase="' + name + '"]').waitFor({ timeout: 85000 });
try {
  await mkdir(dir, { recursive: true });
  browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--enable-unsafe-swiftshader",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  for (let i = 0; i <= size; i++) {
    const mobile = i === 1 && size > 1;
    const p = await browser.newPage({
      viewport: {
        width: mobile ? 390 : i === size ? 1600 : 1100,
        height: mobile ? 844 : 940,
      },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: mobile ? "reduce" : "no-preference",
    });
    p.setDefaultTimeout(14000);
    p.on("pageerror", (err) => {
      console.error(i, err.message);
      errors.push(err.message);
    });
    p.on("response", (r) => {
      if (r.status() >= 400) {
        console.error(i, r.url(), r.status());
        errors.push(r.url());
      }
    });
    pages.push(p);
    if (i < size) {
      const r = await p.request.post(server.url + "/arena/profile", {
        headers: { "X-Arena": "1" },
        data: {
          name: [
            "Nova",
            "Sol",
            "Vega",
            "Echo",
            "River",
            "Atlas",
            "Meteor",
            "Comet",
          ][i],
          color: i % 6,
          avatar: i % 4,
        },
      });
      assert.equal(r.status(), 200);
    }
  }
  const watch = pages.pop(),
    host = pages[0],
    both = (fn) => Promise.all(pages.map(fn));
  await host.goto(server.url + (demo ? "/#championship/online" : "/#organizer"));
  if (demo) {
    await host.locator(".intro9").waitFor();
    await shot(host, "home");
  }
  if (demo) await click(host, "Judge demo • Play with 7 bots");
  else {
    await host.getByLabel("Players").selectOption(format);
    for (const game of size === 8
      ? ["Skybound", "Cloudfall"]
      : ["CloudSlice", "CloudPulse"])
      await host.getByLabel(game).uncheck();
    await shot(host, "organizer");
    await host.getByLabel("Organizer key").fill(process.env.ARENA_KEY);
    await click(host, "Create championship");
  }
  await phase(host, "lobby");
  const key = host.url().split("/").pop();
  const display = await host
    .getByText(/Spectator display/)
    .getAttribute("href");
  await watch.goto(server.url + "/" + display);
  await phase(watch, "lobby");
  let notices = 0;
  feed = io(server.url + "/arena");
  feed.on("changed", () => notices++);
  await new Promise((resolve) => feed.once("connect", resolve));
  feed.emit("watch", display.split("/").pop());
  if (!demo) {
    const invite = await host.getByText("Player invite").getAttribute("href");
    assert.equal(invite, "#championship/" + key);
    assert.equal(await host.locator(".feature9 svg").count(), 1);
  }
  if (!demo)
    await both(async (p, i) => {
      if (i) await p.goto(server.url + "/#championship/" + key);
      await click(p, "Join event");
    });
  await host.getByRole("button", { name: "Start Championship" }).waitFor();
  await host
    .getByText(
      new RegExp((demo ? 8 : size) + " / " + (demo ? 8 : size) + " joined"),
    )
    .waitFor();
  await shot(host, "lobby");
  if (!demo) {
    await shot(pages[1], "mobile");
    if (size === 8) {
      await pages[1].context().setOffline(true);
      await pages[1].getByText(/Connection interrupted/).waitFor();
      await watch
        .locator(".seats9 span")
        .filter({ hasText: "○" })
        .first()
        .waitFor({ timeout: 16000 });
      await pages[1].context().setOffline(false);
      await watch
        .locator(".seats9 span")
        .filter({ hasText: "○" })
        .first()
        .waitFor({ state: "hidden" });
    }
  }
  console.log(format, "registered", key);
  const games = [];
  for (let round = 0; round < 5; round++) {
    if (!round) {
      await both((p) => click(p, "Confirm ready"));
      await click(host, "Start Championship");
      await phase(host, "wheel");
      await shot(host, "wheel");
    }
    await click(host, "Spin the Wheel");
    await phase(watch, "reveal");
    await shot(watch, "reveal-" + round);
    await phase(host, "ready");
    const game = await host.locator(".feature9 .caption").innerText();
    games.push(game);
    console.log(format, round, game);
    const playing = [];
    await both(async (p) => {
      await phase(p, "ready");
      assert.equal(await p.locator(".feature9 .caption").innerText(), game);
      if (await p.getByRole("button", { name: "Confirm ready" }).count()) {
        playing.push(p);
        await click(p, "Confirm ready");
      }
    });
    if (!demo)
      assert.equal(playing.length, round < 3 ? size : round === 3 ? 4 : 2);
    await shot(host, "ready-" + round);
    await click(host, "Start Round");
    await phase(watch, "live");
    await shot(watch, "count-" + round);
    await Promise.all(
      playing.map(async (p, i) => {
        if (game.includes("CLOUDFALL")) {
          await p.locator(".cf[data-page=run]").waitFor();
          await p.keyboard.down(i % 2 ? "ArrowRight" : "ArrowLeft");
        } else {
          await p.locator(".heat-play[data-state=run]").waitFor();
          if (game.includes("CLOUDPULSE") && i % 2)
            await p.keyboard.down("Space");
          if (game.includes("SIGNAL")) {
            await p.waitForTimeout(300);
            await p.getByLabel("Hit signal").click();
          }
          if (game.includes("SKYBOUND")) await p.keyboard.down("ArrowUp");
          if (game.includes("CLOUDSLICE"))
            await p.evaluate(() => {
              const t = setInterval(() => {
                const el = document.querySelector(".heat-play canvas");
                if (!el) clearInterval(t);
                else
                  el.dispatchEvent(
                    new PointerEvent("pointerdown", { bubbles: true }),
                  );
              }, 460);
            });
        }
      }),
    );
    await shot(watch, "live-" + round);
    await phase(watch, round === 4 ? "podium" : "break");
    await both(async (p) => {
      await phase(p, round === 4 ? "podium" : "break");
      for (const key of ["ArrowRight", "ArrowLeft", "ArrowUp", "Space"])
        await p.keyboard.up(key);
    });
    await shot(watch, "results-" + round);
    if (!demo) await shot(pages[1], "mobile-" + round);
    const data = await (
      await watch.request.get(
        server.url + "/arena/display/" + display.split("/").pop(),
      )
    ).json();
    assert.equal(data.rounds.length, round + 1);
    assert.equal(data.admin, false);
    assert.equal(data.code, undefined);
    assert.equal(
      Object.keys(data.rounds[round].results).length,
      round < 3 ? data.size : round === 3 ? 4 : 2,
    );
    assert.ok(data.standing.every((x) => x.total <= 3000));
    assert.equal(data.demo, demo);
    if (round === 4) {
      const winner = await watch.locator(".podium9 b").innerText();
      console.log(format, games, "champion", winner);
      await both(async (p) =>
        assert.equal(await p.locator(".podium9 b").innerText(), winner),
      );
      await host.reload();
      await phase(host, "podium");
      assert.equal(await host.locator(".podium9 b").innerText(), winner);
    }
  }
  assert.equal(new Set(games.slice(0, 3)).size, 3);
  await click(host, "End tournament");
  await phase(watch, "ended");
  assert.ok(notices >= 10);
  console.log("Socket notices", notices);
  assert.deepEqual(errors, []);
} catch (error) {
  for (const [i, p] of pages.entries()) {
    console.log(i, (await p.locator("body").innerText()).slice(0, 280));
    if (i === 0) await shot(p, "error");
  }
  throw error;
} finally {
  feed?.disconnect();
  await browser?.close();
  await server.close();
}
