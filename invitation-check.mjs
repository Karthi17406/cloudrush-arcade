import { chromium } from "playwright";
import { startServer } from "./check-server.mjs";
import assert from "node:assert/strict";
const server = await startServer();
const browser = await chromium.launch({ channel: "chrome" });
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const shot = (p, name) =>
  p.screenshot({ path: "test-results/invitations/" + name + ".png" });
const online = server.url + "/#championship/online";
try {
  const [host, guest, third] = await Promise.all(
    [1280, 390, 800].map((width) =>
      browser.newPage({ viewport: { width, height: 884 } }),
    ),
  );
  for (const p of [host, guest, third]) p.setDefaultTimeout(12000);
  // A saved private event from before format selection must use the same minimal lobby.
  const oldHost = await browser.newPage(),
    friend = await browser.newPage();
  const post = (page, path, data) =>
    page.request.post(server.url + "/arena/" + path, {
      headers: { "X-Arena": "1" },
      data,
    });
  await post(oldHost, "profile", { name: "Sky", avatar: 1, color: 0 });
  await post(friend, "profile", { name: "River", avatar: 2, color: 1 });
  const old = await (await post(oldHost, "cup", { private: true })).json();
  assert.equal(old.code.length, 10);
  await oldHost.goto(server.url + "/#championship/" + old.code);
  const link = await oldHost.getByLabel("Invitation link").inputValue();
  assert.equal(link, server.url + "/#join/" + old.code);
  assert.equal(
    await oldHost
      .locator(
        ".event-title,.private9,.control9,.pool9,.invite9,select,details",
      )
      .count(),
    0,
  );
  await oldHost.getByText("Host", { exact: true }).waitFor();
  await shot(oldHost, "saved-private");
  await friend.goto(link);
  await oldHost.getByText("River", { exact: true }).waitFor();
  await click(oldHost, "Leave Room");
  await friend.getByText("Host", { exact: true }).waitFor();
  await oldHost.close();
  await friend.close();
  await host.goto(online);
  await host.getByText("Create Invitation Link").waitFor();
  await host.getByRole("button", { name: "Enable sound" }).waitFor();
  assert.equal(await host.locator("button:not(.cup-bar button)").count(), 2);
  await shot(host, "landing");
  await click(host, "Create Invitation Link");
  await shot(host, "formats");
  await click(host, "Fixed Tournament");
  await host.getByLabel("Nickname").fill("Nova");
  await shot(host, "fixed");
  await click(host, "Create Room");
  const url = await host.getByLabel("Invitation link").inputValue();
  await guest.goto(online);
  await guest.getByText("Join via Invitation Link").waitFor();
  await shot(guest, "phone");
  await click(guest, "Join via Invitation Link");
  const input = guest.getByLabel("Invitation link");
  await input.fill(url.replace(server.url, "https://invalid.example"));
  await click(guest, "Join Room");
  await guest.getByText("Paste a valid CloudRush invitation link.").waitFor();
  await input.fill(url.replace(/[^/]+$/, "0".repeat(32)));
  await click(guest, "Join Room");
  await guest.getByText("Invitation invalid or expired.").waitFor();
  await input.fill(url);
  await shot(guest, "paste");
  await click(guest, "Join Room");
  await guest.getByLabel("Nickname").fill("Nova");
  await click(guest, "Join Room");
  await guest.getByText(/nickname is taken/).waitFor();
  await guest.getByLabel("Nickname").fill("Sol");
  await click(guest, "Join Room");
  await host.getByText("Sol", { exact: true }).waitFor();
  await third.goto(url);
  await third.getByText("This room is full.").waitFor();
  await click(guest, "Ready");
  await host.getByText(/1 ready/).waitFor();
  await shot(host, "roster");
  await shot(guest, "mobile-lobby");
  await click(host, "Leave Room");
  await guest.getByText("Host", { exact: true }).waitFor();
  assert.ok(
    await guest.getByRole("button", { name: "Start Match" }).isDisabled(),
  );
  await click(guest, "Leave Room");
  await guest.waitForURL(online);
  await third.reload();
  await third.getByText("Invitation invalid or expired.").waitFor();
  await host.goto(online);
  await click(host, "Create Invitation Link");
  await click(host, "Flexible Room");
  await click(host, "Create Room");
  const first = await host.getByLabel("Invitation link").inputValue();
  await host.reload();
  assert.equal(await host.getByLabel("Invitation link").inputValue(), first);
  await host.goto(online);
  await click(host, "Create Invitation Link");
  await click(host, "Flexible Room");
  await click(host, "Create Room");
  const second = await host.getByLabel("Invitation link").inputValue();
  assert.notEqual(first, second);
  await host.goto(online);
  await click(host, "Create Invitation Link");
  await click(host, "Flexible Room");
  await click(host, "Create Room");
  assert.notEqual(
    await host.getByLabel("Invitation link").inputValue(),
    second,
  );
  await host.goto(online);
  await click(host, "Create Invitation Link");
  await click(host, "Flexible Room");
  await click(host, "Create Room");
  const matchLink = await host.getByLabel("Invitation link").inputValue();
  await guest.goto(online);
  await click(guest, "Create Invitation Link");
  await click(guest, "Flexible Room");
  await click(guest, "Create Room");
  const oldUrl = await guest.getByLabel("Invitation link").inputValue();
  await third.goto(oldUrl);
  await third.getByLabel("Nickname").fill("Sky");
  await click(third, "Join Room");
  await guest.getByText("Sky", { exact: true }).waitFor();
  await guest.goto(matchLink);
  await third.getByText("Host", { exact: true }).waitFor();
  await third.getByText("Sol", { exact: true }).waitFor({ state: "hidden" });
  await host.getByText("Sol", { exact: true }).waitFor();
  await guest.getByText("Sol", { exact: true }).waitFor();
  await click(guest, "Ready");
  await click(host, "Ready");
  for (let i = 0; i < 3; i++) await click(host, "Spin Wheel");
  await click(host, "Start Match");
  await third.goto(matchLink);
  await third.getByText("This competition has started.").waitFor();
  await guest.goto(matchLink);
  await guest.getByText("Watch Live", { exact: false }).waitFor();
  console.log(
    "Link validation, expiry, duplicate nickname, host transfer, full, started, re-entry passed",
  );
} finally {
  await browser.close();
  await server.close();
}
