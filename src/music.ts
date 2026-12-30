import { useSyncExternalStore } from "react";

// One soundtrack per document, independent of the current route.
const track = new Audio();
track.preload = "none";
track.loop = true;
track.volume = 0.45;
track.src = "/retro-game.mp3";
const key = "rush-music";
function subscribe(update: () => void) {
  track.addEventListener("playing", update);
  track.addEventListener("pause", update);
  return () => {
    track.removeEventListener("playing", update);
    track.removeEventListener("pause", update);
  };
}
function resume() {
  if (sessionStorage.getItem(key) === "on" && track.paused)
    void track.play().catch(() => {
      // Browsers can require another gesture after a reload.
    });
}
function setMusic(enabled: boolean) {
  sessionStorage.setItem(key, enabled ? "on" : "off");
  if (enabled) resume();
  else track.pause();
}
export function useMusic() {
  const audible = useSyncExternalStore(subscribe, () => !track.paused);
  return [audible, setMusic] as const;
}
export function musicVolume(level: number) {
  track.volume = 0.45 * level;
}
resume();
window.addEventListener("pointerdown", resume);
window.addEventListener("keydown", resume);
