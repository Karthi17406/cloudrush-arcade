import { patterns } from "./test-pattern.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage();
  await patterns(p, [44]);
  await p.goto((process.env.URL || "http://localhost:5175") + "/#games");
  await p
    .getByRole("button", { name: "Play now — Skybound", exact: true })
    .click();
  await p.getByText("Play Solo", { exact: true }).click();
  await p.mouse.click(620, 310);
  await p.mouse.move(620, 310);
  await p.mouse.down();
  await p.mouse.move(790, 355, { steps: 10 });
  await p.mouse.up();
  assert.equal(
    await p.evaluate(() => document.pointerLockElement === null),
    true,
  );
  assert.notEqual(
    await p.locator("canvas").evaluate((el) => getComputedStyle(el).cursor),
    "none",
  );
  const camera = () =>
    p.evaluate(async () => [...(await import("/src/client.ts")).sim.camera]);
  if (process.env.DEV_CAMERA) {
    const view = await camera();
    assert.ok(view[0] < -0.5 && view[1] > 0.45);
    await p.mouse.move(360, 290);
    assert.deepEqual(await camera(), view);
    console.log("Drag and release", view);
  }
  await p.mouse.dblclick(640, 340);
  if (process.env.DEV_CAMERA) assert.deepEqual(await camera(), [0, 0.36, 9.4]);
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
