import type { Cue, Item } from "./engine";
export function sound() {
  let ctx: AudioContext | undefined,
    noise: AudioBuffer,
    beat = 0,
    next = 0;
  const api = {
    effects: localStorage.sliceFX !== "off",
    music: localStorage.sliceMusic !== "off",
    unlock() {
      if (!ctx) {
        ctx = new AudioContext();
        noise = ctx.createBuffer(1, ctx.sampleRate * 0.24, ctx.sampleRate);
        const data = noise.getChannelData(0);
        for (let k = 0; k < data.length; k++) data[k] = Math.random() * 2 - 1;
      }
      void ctx.resume();
    },
    cue(c: Cue, item?: Item) {
      if (!api.effects || !ctx) return;
      if (c === "jump" || c === "slice") {
        const src = ctx.createBufferSource(),
          filter = ctx.createBiquadFilter(),
          g = ctx.createGain(),
          t = ctx.currentTime;
        src.buffer = noise;
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(c === "jump" ? 1600 : 5500, t);
        filter.frequency.exponentialRampToValueAtTime(290, t + 0.16);
        g.gain.setValueAtTime(c === "jump" ? 0.06 : 0.27, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
        src.connect(filter).connect(g).connect(ctx.destination);
        src.start();
        if (c === "slice") {
          const hard =
            item && ["crystal", "chocolate", "soap"].includes(item.kind);
          tone(hard ? 1800 : 420, hard ? 980 : 106, 0.12, 0.09);
        }
      }
      if (c === "coin" || item?.tier === "golden") tone(1360, 1880, 0.18, 0.06);
      if (c === "land" || c === "bounce") tone(191, 85, 0.08, 0.1);
      if (c === "combo" || c === "rush")
        [523, 784, 988, c === "rush" ? 1568 : 1046].forEach((n, j) =>
          tone(n, n, 0.21, 0.065, j * 0.075),
        );
      if (c === "hit" || c === "fall") tone(370, 49, 0.43, 0.14, 0, "triangle");
    },
    update(rush: boolean) {
      if (!ctx || !api.music || ctx.currentTime < next) return;
      const bass = [147, 196, 165, 220][Math.floor(beat / 8) % 4];
      if (beat % 4 === 0) tone(bass, bass, 0.24, 0.043, 0, "triangle");
      if (beat % 2 === 0) tone(118, 43, 0.12, 0.055);
      if (beat % 2 || rush)
        tone(bass * [2, 3, 4, 5, 3, 4, 6, 3][beat % 8], bass * 3, 0.135, 0.023);
      next = ctx.currentTime + (rush ? 0.127 : 0.165);
      beat++;
    },
    pause() {
      void ctx?.suspend();
    },
    close() {
      void ctx?.close();
    },
  };
  function tone(
    from: number,
    to: number,
    duration: number,
    level: number,
    delay = 0,
    type: OscillatorType = "sine",
  ) {
    if (!ctx) return;
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      t = ctx.currentTime + delay;
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + duration);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + duration);
  }
  return api;
}
