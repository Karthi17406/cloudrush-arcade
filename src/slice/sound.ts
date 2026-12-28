import type { Item } from "./engine";

export function sound() {
  let ctx: AudioContext | undefined,
    noise: AudioBuffer,
    fx: GainNode,
    lastCut = -1;
  let effects = localStorage.sliceFX !== "off";
  function fade(bus: GainNode, value: number) {
    if (!ctx) return;
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setTargetAtTime(value, ctx.currentTime, 0.006);
  }

  function envelope(
    bus: GainNode,
    t: number,
    d: number,
    volume: number,
    attack = 0.003,
  ) {
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    g.connect(bus);
    return g;
  }
  function tone(
    from: number,
    to: number,
    d: number,
    volume: number,
    delay = 0,
    type: OscillatorType = "sine",
  ) {
    const ac = ctx!,
      t = ac.currentTime + delay,
      o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + d * 0.78);
    o.connect(envelope(fx, t, d, volume));
    o.start(t);
    o.stop(t + d);
  }
  function sweep(
    from: number,
    to: number,
    d: number,
    volume: number,
    delay = 0,
    attack = 0.003,
  ) {
    const ac = ctx!,
      t = ac.currentTime + delay,
      source = ac.createBufferSource(),
      filter = ac.createBiquadFilter();
    source.buffer = noise;
    filter.type = "bandpass";
    filter.Q.value = 1.15;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + d * 0.8);
    source.connect(filter).connect(envelope(fx, t, d, volume, attack));
    source.start(t, Math.random() * 0.08, d);
  }
  function slice(item: Item, combo: number) {
    const now = ctx!.currentTime;
    // Keep the attack clear when the blade crosses a stack in one frame.
    const gain = now - lastCut < 0.06 ? 0.57 : 1;
    lastCut = now;
    const pitch =
      (0.96 + Math.random() * 0.08) * (1 + Math.min(combo, 20) * 0.009);
    sweep(4300 * pitch, 740, 0.094, 0.29 * gain);
    tone(205 * pitch, 78, 0.105, 0.13 * gain);
    switch (item.kind) {
      case "jelly":
      case "soap":
        tone(265 * pitch, 670 * pitch, 0.107, 0.15 * gain, 0.012);
        tone(530 * pitch, 168, 0.17, 0.092 * gain, 0.065);
        break;
      case "chocolate":
        for (const delay of [0, 0.023, 0.049])
          sweep(3100, 1350, 0.041, 0.32 * gain, delay);
        tone(750 * pitch, 286, 0.059, 0.087 * gain, 0, "triangle");
        break;
      case "cloud":
      case "crystal":
        sweep(2650, 890, 0.12, 0.23 * gain, 0.014);
        break;
      case "cake":
      case "cheese":
        sweep(1370, 320, 0.15, 0.29 * gain, 0.016);
        tone(370 * pitch, 125, 0.13, 0.11 * gain, 0.018);
        break;
      default:
        // A wet cut followed by small, staggered droplets.
        sweep(1600, 410, 0.16, 0.32 * gain, 0.008);
        for (let i = 0; i < 3; i++) {
          const hz = (360 + i * 170 + Math.random() * 80) * pitch;
          tone(hz, hz * 1.62, 0.062, 0.077 * gain, 0.018 + i * 0.019);
        }
    }
  }
  return {
    get effects() {
      return effects;
    },
    set effects(on: boolean) {
      effects = on;
      fade(fx, +on);
    },
    unlock() {
      if (!ctx) {
        ctx = new AudioContext({ latencyHint: "interactive" });
        const mix = ctx.createDynamicsCompressor();
        mix.threshold.value = -13;
        mix.knee.value = 9;
        mix.ratio.value = 5;
        mix.attack.value = 0.002;
        mix.release.value = 0.105;
        mix.connect(ctx.destination);
        fx = ctx.createGain();
        fx.gain.value = +effects;
        fx.connect(mix);
        noise = ctx.createBuffer(
          1,
          Math.ceil(ctx.sampleRate * 0.5),
          ctx.sampleRate,
        );
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++)
          samples[i] = Math.random() * 2 - 1;
      }
      void ctx.resume();
    },
    cut(item: Item, combo: number) {
      if (effects && ctx) slice(item, combo);
    },
    pause() {
      void ctx?.suspend();
    },
    close() {
      void ctx?.close();
    },
  };
}
