import type { Cue } from "./engine";
// Short procedural one-shots. Separate from the older helper used by CloudPulse.
export function foley() {
  let ctx: AudioContext | undefined,
    bus: GainNode,
    noise: AudioBuffer,
    level = 0.4;
  function unlock() {
    if (!window.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      bus = ctx.createGain();
      bus.gain.value = level;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.003;
      bus.connect(limiter).connect(ctx.destination);
      noise = ctx.createBuffer(
        1,
        Math.ceil(ctx.sampleRate * 0.4),
        ctx.sampleRate,
      );
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") void ctx.resume();
  }
  function play(c: Cue, combo = 0) {
    if (!ctx || !level || ctx.state === "closed") return;
    const ac = ctx;
    function hit(
      from: number,
      to: number,
      duration: number,
      gain: number,
      delay = 0,
      texture = false,
    ) {
      const t = ac.currentTime + delay,
        env = ac.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(gain, t + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      env.connect(bus);
      if (texture) {
        const src = ac.createBufferSource(),
          filter = ac.createBiquadFilter();
        src.buffer = noise;
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(from, t);
        filter.frequency.exponentialRampToValueAtTime(to, t + duration);
        src.connect(filter).connect(env);
        src.start(t);
        src.stop(t + duration);
      } else {
        const src = ac.createOscillator();
        src.frequency.setValueAtTime(from, t);
        src.frequency.exponentialRampToValueAtTime(to, t + duration);
        src.connect(env);
        src.start(t);
        src.stop(t + duration);
      }
    }
    switch (c) {
      case "bounce":
        hit(330 + Math.random() * 30, 120, 0.15, 0.32);
        hit(1150, 240, 0.05, 0.16, 0, true);
        break;
      case "pass": {
        const rush = Math.min(1, combo / 8);
        hit(
          1600 + 2100 * rush,
          300 + 650 * rush,
          0.27,
          0.16 + 0.22 * rush,
          0,
          true,
        );
        const f =
          330 *
          2 **
            ([0, 2, 5, 7, 9, 12, 14, 17][Math.min(7, Math.max(0, combo - 1))] /
              12);
        hit(f * 1.012, f, 0.18, 0.21);
        break;
      }
      case "combo":
        hit(140, 55, 0.25, 0.48);
        hit(990, 1485, 0.22, 0.24, 0.05);
        break;
      case "coin":
      case "ring":
        hit(1320, 1320, 0.16, 0.24);
        hit(1980, 1980, 0.26, 0.165, 0.05);
        break;
      case "record":
        [523, 659, 784, 1047, 1319].forEach((f, i) =>
          hit(f, f, 0.34, 0.2, 0.48 + i * 0.085),
        );
        break;
      case "fatal":
        hit(340, 46, 0.24, 0.55);
        hit(3200, 135, 0.17, 0.48, 0, true);
        [392, 311, 233].forEach((f, i) =>
          hit(f, f * 0.97, 0.26, 0.2, 0.09 + i * 0.1),
        );
        break;
      case "button":
        hit(670, 390, 0.065, 0.13);
        break;
      case "restart":
        hit(180, 780, 0.21, 0.22);
        break;
    }
  }
  return {
    unlock,
    play,
    volume(v: number) {
      level = v;
      if (ctx) bus.gain.setTargetAtTime(v, ctx.currentTime, 0.012);
    },
    sleep() {
      if (ctx?.state === "running") void ctx.suspend();
    },
    dispose() {
      void ctx?.close();
    },
  };
}
