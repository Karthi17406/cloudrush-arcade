import { startServer } from "./check-server.mjs";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
process.env.ARENA_KEY = randomUUID();
const server = await startServer(),
  dir = "test-results/cup-recovery";
let browser;
try {
  await mkdir(dir, { recursive: true });
  browser = await chromium.launch({ channel: "chrome" });
  const make = async (name, width, storageState) => {
    const p = await browser.newPage({
      storageState,
      viewport: { width, height: 930 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    p.setDefaultTimeout(8000);
    if (name)
      await p.request.post(server.url + "/arena/profile", {
        headers: { "X-Arena": "1" },
        data: { name, color: 0, avatar: 1 },
      });
    return p;
  };
  let host = await make("Nova", 1280),
    player = await make("River", 390),
    tv = await make("", 1280);
  const shot = async (p, name) => {
    await p.waitForTimeout(300);
    assert.ok(
      await p
        .locator(".cup")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await p.screenshot({ path: dir + "/" + name + ".png" });
  };
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  await host.goto(server.url + "/#championship/online");
  await click(host, "Preview spin");
  await host.getByText(/Preview only ·/).waitFor();
  assert.equal(
    (await (await host.request.get(server.url + "/arena/cups")).json()).length,
    0,
  );
  await shot(host, "preview");
  await host.getByText("Organize", { exact: true }).click();
  await host.getByLabel("Event name").fill("Cloud9 Fan Finals");
  await host.getByLabel("Organizer key").fill(process.env.ARENA_KEY);
  await click(host, "Create championship");
  const old = await host.locator(".event-title strong").innerText();
  await player.goto(server.url + "/#championship/" + old);
  await click(player, "Join event");
  await click(player, "Confirm ready");
  await host.goto(server.url + "/#championship/online");
  await host.reload();
  await host.getByText("My events").click();
  await host.getByText(old, { exact: true }).waitFor();
  const stored = await host.context().storageState();
  await host.context().close();
  host = await make("", 1280, stored);
  await host.goto(server.url + "/#championship/online");
  await host.getByText("My events").click();
  await click(host, "Copy code");
  await host.getByText("Copied!").waitFor();
  assert.equal(await host.evaluate(() => navigator.clipboard.readText()), old);
  await click(host, "Show QR code");
  const qr = await host.locator(".invite9 svg").innerHTML();
  await shot(host, "my-events");
  host.once("dialog", (d) => d.dismiss());
  await click(host, "Regenerate code");
  assert.equal(await host.locator(".saved9 strong").innerText(), old);
  host.once("dialog", (d) => d.accept());
  await click(host, "Regenerate code");
  await host.getByText("New code ready").waitFor();
  const fresh = await host.locator(".saved9 strong").innerText();
  assert.notEqual(fresh, old);
  assert.notEqual(await host.locator(".invite9 svg").innerHTML(), qr);
  assert.equal(
    await host.getByText("Player invite").getAttribute("href"),
    "#championship/" + fresh,
  );
  await player.waitForURL("**/#championship/" + fresh);
  await shot(host, "regenerated");
  await host.getByText(/Resume event/).click();
  await host.locator('.cup[data-phase="lobby"]').waitFor();
  await shot(host, "lobby");
  assert.ok(
    await host.getByRole("button", { name: "Start Championship" }).isDisabled(),
  );
  await tv.goto(server.url + "/#spectator");
  await tv.getByLabel("Event or display code").fill(fresh);
  await click(tv, "Watch event");
  await tv.locator('.cup[data-phase="lobby"]').waitFor();
  assert.equal(await tv.getByText("Regenerate code").count(), 0);
  await shot(tv, "watch");
  await player.goto(server.url + "/#championship/online");
  await player.getByText("My events").click();
  await click(player, "Show QR code");
  await shot(player, "mobile");
  assert.equal(await player.getByText("Regenerate code").count(), 0);
  await player.getByText(/Resume event/).click();
  await player.locator('.cup[data-phase="lobby"]').waitFor();
  host.once("dialog", (d) => d.accept());
  await click(host, "Regenerate code");
  await host.getByText("New code ready").waitFor();
  assert.notEqual(await host.locator(".event-title strong").innerText(), fresh);
  console.log(
    "Preview, saved event, clipboard, cancellation, both regeneration paths, live redirect, QR, spectator and mobile passed",
  );
} finally {
  await browser?.close();
  await server.close();
}
