// Run after npm run build.
import { startServer } from "./check-server.mjs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";

const SHOT_DIR = await mkdtemp(join(tmpdir(), "cloudrush-"));
async function check(name, url) {
  console.time(name);
  const child = spawn(process.execPath, [name + ".mjs", "regression"], {
    stdio: "inherit",
    env: { ...process.env, URL: url, SHOT_DIR },
    timeout: 210000,
  });
  const [code, signal] = await once(child, "exit");
  console.timeEnd(name);
  if (code !== 0) throw Error(name + " failed " + (signal || code));
}
async function isolated(name) {
  const server = await startServer();
  try {
    await check(name, server.url);
  } finally {
    await server.close();
  }
}
for (const name of [
  "roomcheck",
  "integration",
  "capacity",
  "rock-room",
  "arrows",
  "performance",
  "visual",
])
  await isolated(name);
async function skybound() {
  await isolated("challenge");
  await isolated("check");
}
async function arcade() {
  for (const name of ["cloudfall-check", "pulse-check", "slice-check"])
    await check(name, "");
}
if (process.env.CHECK_PORT) {
  await skybound();
  await arcade();
} else {
  const results = await Promise.allSettled([skybound(), arcade()]);
  for (const result of results)
    if (result.status === "rejected") throw result.reason;
}
