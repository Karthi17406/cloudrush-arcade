import { chromium } from "playwright";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 300));
  });
  await p.goto((process.env.URL || "http://localhost:5175") + "/#games");
  await p
    .getByRole("button", { name: "Play now — Skybound", exact: true })
    .click();
  const shot = async (name) => {
    await p.screenshot({
      path:
        (process.env.SHOT_DIR || "shots") +
        "/" +
        process.argv[2] +
        "-" +
        name +
        ".jpg",
      quality: 90,
    });
  };
  await p.waitForSelector("canvas");
  await p.waitForTimeout(1600);
  await shot("menu");
  await p.getByText("Play Solo", { exact: true }).click();
  await p.waitForTimeout(4000);
  await shot("base");
  await p.keyboard.down("ArrowUp");
  await p.waitForTimeout(1900);
  await shot("climb");
  await p.waitForTimeout(1300);
  await shot("trail");
  await p.keyboard.up("ArrowUp");
  await p.mouse.move(705, 312);
  await p.mouse.down();
  await p.mouse.move(310, 258, { steps: 18 });
  await p.waitForTimeout(500);
  await shot("scenery");
  await p.mouse.up();
  console.log(errors, await p.locator("aside").innerText());
  if (errors.length) process.exitCode = 1;
} finally {
  await browser.close();
}
