import { startServer } from "./check-server.mjs";
import { preview } from "vite";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

// Loopback-only stand-in for Render's TLS terminator. Never ship a test key.
const dir = await mkdtemp(tmpdir() + "/cr-tls-");
let app, proxy, browser;
try {
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      "key.pem",
      "-out",
      "cert.pem",
      "-days",
      "1",
      "-subj",
      "/CN=cloudrush.test",
    ],
    { cwd: dir, stdio: "pipe" },
  );
  const port = Number(process.env.CHECK_TLS_PORT || 5277);
  const origin = "https://cloudrush.test:" + port;
  process.env.PUBLIC_ORIGIN = origin;
  app = await startServer();
  proxy = await preview({
    logLevel: "error",
    preview: {
      host: "127.0.0.1",
      port,
      strictPort: true,
      https: {
        key: await readFile(dir + "/key.pem"),
        cert: await readFile(dir + "/cert.pem"),
      },
      proxy: {
        "/": {
          target: app.url,
          ws: true,
          headers: { "X-Forwarded-Proto": "https" },
        },
      },
    },
  });
  browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--host-resolver-rules=MAP cloudrush.test 127.0.0.1",
      "--no-proxy-server",
    ],
  });
  const host = await browser.newPage({ ignoreHTTPSErrors: true });
  const guest = await browser.newPage({ ignoreHTTPSErrors: true });
  const connected = host
    .waitForEvent("websocket", { timeout: 12000 })
    .then(async (socket) => {
      await socket.waitForEvent("framereceived", {
        predicate: (f) =>
          String(f.payload).includes("3probe") ||
          String(f.payload).includes("/arena"),
        timeout: 10000,
      });
      return socket.url();
    });
  await host.goto(origin + "/#championship/online");
  await host.getByText("Create Invitation Link").click();
  await host.getByText("Fixed Tournament").click();
  await host.getByLabel("Nickname").fill("Host");
  await host.getByText("Create Room").click();

  assert.ok(
    (await connected).startsWith(
      "wss://cloudrush.test:" + port + "/socket.io/",
    ),
  );
  const code = await host.getByLabel("Invitation link").inputValue();
  const cookie = (await host.context().cookies()).find(
    (c) => c.name === "cr_guest",
  );
  assert.ok(cookie?.httpOnly && cookie.secure && cookie.sameSite === "Strict");
  await guest.goto(origin + "/#championship/online");
  await guest.getByText("Join via Invitation Link").click();
  await guest.getByLabel("Invitation link").fill(code);
  await guest.getByText("Join Room").click();
  await guest.getByLabel("Nickname").fill("Friend");
  await guest.getByText("Join Room").click();
  await guest.waitForURL(host.url());
  await host.getByText(/2 \/ 2 joined/i).waitFor();
  console.log(
    "Loopback HTTPS, WSS, secure session cookie and independent lobby join passed",
  );
} finally {
  await browser?.close();
  await proxy?.close();
  await app?.close();
  await rm(dir, { recursive: true, force: true });
}
