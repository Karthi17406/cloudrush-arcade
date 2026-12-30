// Run with node --expose-gc endless-soak.mjs. Engine samples exclude the renderer.
import assert from "node:assert/strict";
import { player, step, physics, empty, rocks } from "./src/game.ts";
import { rockfall } from "./src/rockfall.ts";
import * as fall from "./src/cloudfall/engine.ts";
import * as pulse from "./src/pulse/wave.ts";
import * as slice from "./src/slice/engine.ts";
function sample(name, batch) {
  if (!global.gc) throw Error("Use node --expose-gc");
  for (let i = 0; i < 2; i++) batch();
  for (let i = 1; i <= 5; i++) {
    const start = performance.now();
    const ticks = batch();
    const ms = performance.now() - start;
    global.gc();
    console.log(
      name,
      i,
      ticks,
      "ticks",
      Math.round(ms) + "ms",
      Math.round(process.memoryUsage().heapUsed / 1024) + " KiB retained",
    );
  }
}
const env = physics(),
  keys = { ...empty, z: -1, e: true };
sample("Skybound", () => {
  let ticks = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = player(),
      stream = rockfall(seed, rocks),
      taken = [];
    for (let i = 1; i <= 3720 && !s.out && !s.finish; i++) {
      step(s, keys, 1 / 60, env, i / 60, taken, stream, true);
      ticks++;
    }
    assert.ok(s.out || s.finish);
  }
  return ticks;
});
const wave = pulse.newWave();
sample("CloudPulse", () => {
  const ticks = 120 * 300;
  for (let i = 0; i < ticks; i++) {
    const target = pulse.guide(wave.part, wave.x % pulse.LENGTH);
    pulse.advance(wave, wave.y > target !== wave.part.reversed);
  }
  assert.ok(!wave.dead);
  return ticks;
});
const tower = fall.createRun("endless");
// Stress sustained bouncing on a safe ledge independently of replay transport.
tower.angle = Math.PI - tower.decks[0].gap;
sample("Cloudfall", () => {
  const ticks = 120 * 600;
  for (let i = 0; i < ticks; i++) fall.step(tower);
  assert.ok(!tower.end && tower.decks.length === 5);
  return ticks;
});
const blade = slice.createRun(1);
let section = 0;
sample("CloudSlice", () => {
  const before = blade.tick;
  for (let n = 0; n < 700; n++) {
    section++;
    const pad = blade.sections.find((p) => p.index === section);
    let t = 0;
    do {
      slice.step(blade, t === 0 || t === pad.second || t === pad.third);
      if (++t > 300) throw Error("Flight did not settle");
    } while (!blade.dead && !blade.grounded);
    assert.ok(!blade.dead);
  }
  return blade.tick - before;
});
