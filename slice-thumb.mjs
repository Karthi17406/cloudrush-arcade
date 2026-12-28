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
    const items = s.sections[0].items;
    items.splice(0, 2);
    items.forEach((i, n) => {
      i.x = 2.9 + n * 1.45;
      i.y = 0.5;
    });
    const melon = { ...items[0], kind: "watermelon", x: 1.45, y: 1.32 };
    v.render(s, 0, true, 0);
    v.cut(melon);
    for (let j = 0; j < 9; j++) v.render(s, 0.032, true, 0);
  });
  await p.waitForTimeout(380);
  await p.screenshot({ path: "public/cloudslice.jpg", quality: 94 });
} finally {
  await b.close();
}
