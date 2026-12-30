import { startServer } from "./check-server.mjs";
import { build } from "vite";
import { chromium } from "playwright";
import express from "express";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const app = express();
const frontend = app.listen(0, "127.0.0.1");
await once(frontend, "listening");
const origin = "http://127.0.0.1:" + frontend.address().port;
process.env.PUBLIC_ORIGIN = origin;
const server = await startServer();
let browser;
try {
  const outDir = await mkdtemp(tmpdir() + "/cloudrush-site-");
  process.env.VITE_BACKEND_URL = server.url;
  await build({ logLevel: "error", build: { outDir } });
  app.use(express.static(outDir));
  for (const path of ["/arena/me", "/socket.io/?EIO=4&transport=polling"]) {
    const preflight = await fetch(server.url + path, {
      method: "OPTIONS",
      headers: { origin, "Access-Control-Request-Method": "POST" },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
    assert.equal(
      preflight.headers.get("access-control-allow-credentials"),
      "true",
    );
    assert.equal(
      (
        await fetch(server.url + path, {
          headers: { origin: "https://unknown.invalid" },
        })
      ).status,
      403,
    );
  }
  browser = await chromium.launch({ channel: "chrome" });
  const host = await browser.newPage(),
    guest = await browser.newPage();
  const ws = host.waitForEvent("websocket", { timeout: 15000 });
  const connected = ws.then(async (socket) => {
    await socket.waitForEvent("framereceived", {
      predicate: (frame) =>
        String(frame.payload).includes("3probe") ||
        String(frame.payload).includes("/arena"),
      timeout: 10000,
    });
    return socket.url();
  });
  await host.goto(origin + "/#championship/online");
  await host.getByText("Create Invitation Link").click();
  await host.getByText("Fixed Tournament").click();
  await host.getByLabel("Nickname").fill("Host");
  await host.getByText("Create Room").click();

  const lobby = host.getByLabel("Invitation link");
  const code = await lobby.inputValue();
  assert.match(code.split("/").pop(), /^[A-F0-9]{32}$/);
  assert.ok(
    (await connected).startsWith(
      server.url.replace("http", "ws") + "/socket.io/",
    ),
  );
  await host.reload();
  assert.equal(await lobby.inputValue(), code);
  const invite = new URL(code);
  assert.ok(code.startsWith(origin + "/#join/"));
  await host.evaluate(() =>
    Object.defineProperty(navigator, "share", {
      value: async (data) => {
        window.sharedInvite = data;
      },
    }),
  );
  await host.getByRole("button", { name: "Share Link" }).click();
  assert.deepEqual(await host.evaluate(() => window.sharedInvite), {
    url: invite.href,
  });
  await guest.goto(invite.href);
  await guest.getByLabel("Nickname").fill("Falcon");
  await guest.getByText("Join Room").click();
  await host.getByText("Falcon", { exact: true }).waitFor();
  await guest.reload();
  await guest.getByRole("button", { name: "Ready", exact: true }).click();
  await host.getByText(/2 \/ 2 joined · 1 ready/i).waitFor();
  assert.equal((await fetch(server.url + "/healthz")).status, 200);
  console.log(
    "Separate frontend, CORS, Socket.IO, guest invitation, recovery and ready sync passed",
  );
} finally {
  await browser?.close();
  frontend.close();
  await server.close();
}
