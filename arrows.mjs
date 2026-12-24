import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage();
  await p.goto(process.env.URL || "http://localhost:5175");
  await p.getByText("Play Solo", { exact: true }).click();
  const box = await p
    .getByRole("button", { name: "Move forward and climb" })
    .boundingBox();
  await p.mouse.move(box.x + 24, box.y + 23);
  await p.mouse.down();
  const altitude = () => p.locator("aside progress").evaluate((el) => el.value);
  await p.waitForFunction(
    () => document.querySelector("aside progress")?.value >= 3.5,
  );
  await p.mouse.up();
  const first = await altitude();
  await p.keyboard.down("ArrowUp");
  await p.waitForFunction(
    () => document.querySelector("aside progress")?.value >= 10.5,
  );
  await p.keyboard.up("ArrowUp");
  const second = await altitude();
  console.log("On-screen ↑", first, "m, keyboard ↑", second, "m");
  assert.ok(second > first);
} finally {
  await browser.close();
}
