import { chromium } from "playwright";
import assert from "node:assert/strict";
import { patterns } from "./test-pattern.mjs";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1160, height: 700 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await patterns(p, [1, 44]);
  await p.goto((process.env.URL || "http://localhost:5175") + "/#games");
  await p
    .getByRole("button", { name: "Play now — Skybound", exact: true })
    .click();
  await p.getByText("Play Solo", { exact: true }).click();
  await p.keyboard.down("ArrowUp");
  await p.locator(".hazard").waitFor();
  await p.screenshot({ path: "/tmp/sky-alert.jpg" });
  await p.locator(".fatal").waitFor();
  await p.keyboard.up("ArrowUp");
  console.log(await p.locator("article").innerText());
  await p.screenshot({ path: "/tmp/sky-out.jpg" });
  await p.getByText("Play Again", { exact: true }).click();
  assert.equal(
    await p.locator("footer progress").evaluate((el) => el.value),
    100,
  );
  await p.keyboard.down("ArrowUp");
  await p.locator(".refill").waitFor({ timeout: 22000 });
  console.log("Drink", await p.locator("footer").innerText());
  await p.locator(".victory").waitFor({ timeout: 47000 });
  console.log(await p.locator(".victory").innerText());
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
