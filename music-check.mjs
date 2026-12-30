import { chromium } from "playwright";
import { startServer } from "./check-server.mjs";
const server = await startServer();
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (
        this instanceof HTMLAudioElement &&
        this.src.endsWith("/retro-game.mp3")
      ) {
        window.tracks ??= new Set();
        window.tracks.add(this);
        window.track = this;
      }
      return play.call(this);
    };
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(server.url + "/#home");
  await click("Play music");
  await page.waitForFunction(() => window.track?.currentTime > 0.3);
  for (const hash of ["games", "arena", "championship/online"]) {
    const time = await page.evaluate(() => window.track.currentTime);
    await page.evaluate((hash) => (location.hash = hash), hash);
    await page.waitForFunction(
      (time) =>
        window.tracks.size === 1 &&
        window.track.currentTime > time + 0.4 &&
        window.track.volume > 0 &&
        !window.track.muted,
      time,
    );
  }
  await click("Mute");
  await page.waitForFunction(() => window.track.paused);
  await click("Enable sound");
  await page.waitForFunction(
    () => !window.track.paused && window.track.currentTime > 2,
  );
  await page.evaluate(() => (location.hash = "home"));
  await click("Mute music");
  await page.waitForFunction(() => window.track.paused);
  console.log("Shared soundtrack playback and mute passed");
} finally {
  await browser.close();
  await server.close();
}
