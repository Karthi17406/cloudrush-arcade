import { chromium } from "playwright";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto("http://localhost:5198/#cloudslice");
  await p.locator(".cs-menu").waitFor();
  await p.evaluate(async () => {
    const { scene } = await import("/src/slice/scene.ts"),
      { createRun } = await import("/src/slice/engine.ts");
    const canvas = document.createElement("canvas");
    canvas.style.cssText =
      "width:100vw;height:100vh;position:fixed;inset:0;z-index:999;background:linear-gradient(#1ca4ff,#c1f8ff 60%,#38d7fa)";
    document.body.append(canvas);
    const v = scene(canvas),
      s = createRun(9);
    const melon = {
      ...s.sections[1].items[0],
      kind: "watermelon",
      tier: "normal",
      x: 1.14,
      y: 1.26,
    };
    s.sections[1].items.shift();
    v.render(s, 0, true, 0);
    v.cut(melon);
    for (let j = 0; j < 9; j++) v.render(s, 0.032, true, 0);
  });
  await p.waitForTimeout(380);
  await p.screenshot({ path: "public/cloudslice.jpg", quality: 94 });
} finally {
  await b.close();
}
