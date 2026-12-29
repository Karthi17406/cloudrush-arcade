import { patterns } from "./test-pattern.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const quality of ["Low", "Medium", "High"]) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await p.addInitScript((q) => {
      localStorage.quality = q;
      const gl = WebGL2RenderingContext.prototype;
      const clear = gl.clear;
      window.framesSubmitted = 0;
      gl.clear = function (mask) {
        if (
          mask & this.COLOR_BUFFER_BIT &&
          !this.getParameter(this.FRAMEBUFFER_BINDING)
        )
          window.framesSubmitted++;
        return clear.call(this, mask);
      };
    }, quality);
    await patterns(p, [44]);
    await p.goto((process.env.URL || "http://localhost:5175") + "/#games");
    await p
      .getByRole("button", { name: "Play now — Skybound", exact: true })
      .click();
    await p.getByText("Play Solo", { exact: true }).click();
    await p.waitForTimeout(4100);
    await p.keyboard.down("ArrowUp");
    const fps = await p.evaluate(async () => {
      const start = performance.now(),
        initial = window.framesSubmitted;
      await new Promise((resolve) => setTimeout(resolve, 5000));
      return (
        ((window.framesSubmitted - initial) * 1000) /
        (performance.now() - start)
      );
    });
    console.log(quality, fps.toFixed(1), "WebGL canvas clears/s");
    assert.ok(fps > 0);
    await p.close();
  }
} finally {
  await browser.close();
}
