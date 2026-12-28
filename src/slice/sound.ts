import type { Item, Cue } from "./engine";
const materials = [
  "fruit",
  "melon",
  "apple",
  "jelly",
  "chocolate",
  "wood",
  "soft",
  "glass",
] as const;
type Material = (typeof materials)[number];
const kinds: Partial<Record<Item["kind"], Material>> = {
  apple: "apple",
  watermelon: "melon",
  jelly: "jelly",
  soap: "jelly",
  cake: "soft",
  cheese: "soft",
  chocolate: "chocolate",
  wood: "wood",
  crystal: "glass",
  cloud: "glass",
};
type Effect =
  | Material
  | "jump"
  | "land"
  | "coin"
  | "hit"
  | "fall"
  | "tower"
  | "multiply"
  | "count"
  | "claim"
  | "unlock"
  | "click"
  | "rush"
  | "combo"
  | "victory"
  | "bonus"
  | "pulse";
const rate = 24000,
  tau = Math.PI * 2;
// Render short mono samples once. Grain timing, filter cutoff and resonances
// vary independently between takes, including when pitch is held constant.
function render(ctx: AudioContext, key: Effect, v: number) {
  const pcm = ctx.createBuffer(
    1,
    rate * (key === "victory" || key === "bonus" ? 1.2 : 0.7),
    rate,
  );
  const data = pcm.getChannelData(0);
  let end = 0;
  const random = Math.random;
  const pitch = 0.95 + 0.025 * v;
  function layer(
    at: number,
    d: number,
    level: number,
    voice: (t: number, u: number) => number,
    rise = 0.001,
  ) {
    const start = Math.floor(at * rate),
      length = Math.floor(d * rate);
    end = Math.max(end, start + length);
    for (let j = 0; j < length; j++) {
      const t = j / rate,
        u = j / length;
      data[start + j] +=
        voice(t, u) * level * Math.min(1, t / rise) * (1 - u) ** 3;
    }
  }
  function thud(at: number, hz: number, d: number, level: number, slide = 0) {
    layer(
      at,
      d,
      level,
      (t, u) => Math.sin(tau * hz * pitch * t * (1 + slide * u)),
      0.002,
    );
  }
  function grain(
    at: number,
    d: number,
    hz: number,
    g: number,
    glide = -0.65,
    rise = 0.0007,
  ) {
    let lp = 0,
      base = 0;
    layer(
      at,
      d,
      g,
      (_, u) => {
        const f = hz * (1 + glide * u);
        lp += (random() * 2 - 1 - lp) * Math.min(0.98, f * 0.00021);
        base += (lp - base) * Math.min(0.8, f * 0.000055);
        return lp - base;
      },
      rise,
    );
  }
  function crack(n: number, d: number, hz: number, volume: number) {
    for (let i = 0; i < n; i++) {
      const t = 0.004 + (d * (i + random())) / n;
      grain(
        t,
        0.009 + random() * 0.023,
        hz * (0.65 + random() * 0.65),
        volume * (1 - (0.5 * i) / n),
      );
    }
  }
  function chink(at: number, hz: number, g: number) {
    thud(at, hz, 0.21, g);
    thud(at, hz * 2.36, 0.11, g * 0.26);
    grain(at, 0.025, 5200, 0.16);
  }
  if (materials.includes(key as Material)) {
    grain(0, 0.073, 5800, 0.46);
    grain(0.011, 0.142, 1700 * pitch, 0.42);
    thud(0.003, 170, 0.107, 0.18, -0.34);
    switch (key) {
      case "wood":
      case "chocolate": {
        const wood = key === "wood";
        crack(wood ? 8 : 5, 0.093, wood ? 2800 : 6100, 0.65);
        thud(0.011, wood ? 295 : 580, 0.086, 0.13, -0.12);
        thud(0.034, wood ? 472 : 930, 0.052, 0.073);
        break;
      }
      case "glass":
        chink(0.015, 1430, 0.083);
        break;
      case "jelly":
        thud(0.008, 223, 0.098, 0.21, 0.82);
        thud(0.069, 382, 0.154, 0.125, -0.46);
        break;
      case "soft":
        grain(0.009, 0.185, 860, 0.53);
        thud(0.025, 106, 0.12, 0.12, -0.3);
        break;
      default: {
        const melon = key === "melon",
          apple = key === "apple";
        crack(
          apple ? 15 : 6,
          apple ? 0.112 : 0.064,
          apple ? 4700 : 2550,
          apple ? 0.64 : 0.36,
        );
        grain(
          0.014,
          melon ? 0.285 : 0.155,
          melon ? 1250 : 2450,
          melon ? 0.81 : 0.48,
        );
        if (melon) thud(0.012, 102, 0.19, 0.22, -0.3);
        const n = melon ? 10 : apple ? 3 : 6;
        for (let i = 0; i < n; i++) {
          const t = 0.012 + i * 0.015 + random() * 0.008;
          thud(
            t,
            290 + random() * 570,
            0.033 + random() * 0.042,
            0.084,
            0.32 + random() * 0.5,
          );
          grain(t, 0.027, 3400, 0.21);
        }
      }
    }
  } else
    switch (key) {
      case "jump":
        thud(0, 155, 0.077, 0.11, -0.32);
        grain(0, 0.135, 1250, 0.35, 1.7, 0.022);
        grain(0.073, 0.23, 2950, 0.23, -0.88, 0.026);
        break;
      case "land":
        thud(0, 144, 0.123, 0.19, -0.37);
        grain(0, 0.049, 2450, 0.36);
        thud(0.016, 925, 0.081, 0.031);
        break;
      case "coin":
        chink(0, 1360, 0.095);
        chink(0.06, 1820, 0.068);
        break;
      case "hit":
        crack(7, 0.067, 4300, 0.55);
        thud(0, 188, 0.31, 0.25, -0.49);
        grain(0.01, 0.26, 1350, 0.58);
        break;
      case "fall":
        grain(0, 0.46, 2250, 0.37, -0.91, 0.04);
        thud(0, 378, 0.47, 0.115, -0.49);
        break;
      case "tower":
        thud(0, 125, 0.37, 0.31, -0.36);
        crack(18, 0.176, 4500, 0.55);
        grain(0.01, 0.32, 2050, 0.54);
        break;
      case "multiply":
      case "claim":
      case "unlock":
      case "rush":
      case "combo": {
        const count = key === "claim" ? 7 : key === "combo" ? 2 : 4;
        for (let i = 0; i < count; i++)
          chink(i * 0.048, (key === "claim" ? 1130 : 605) + i * 135, 0.068);
        if (key === "unlock" || key === "rush")
          grain(0, 0.3, 820, 0.4, 3, 0.06);
        break;
      }
      case "count":
      case "click":
        grain(0, 0.029, 3850, 0.2);
        thud(0, key === "count" ? 845 : 390, 0.038, 0.072, -0.19);
        break;
      case "bonus":
      case "victory": {
        const notes =
          key === "bonus"
            ? [587, 880, 1175, 1480, 1760]
            : [440, 659, 554, 831, 1109];
        notes.forEach((hz, i) => {
          chink(i * 0.092, hz, 0.084);
          thud(i * 0.092, hz / 2, 0.39, 0.067);
        });
        break;
      }
      case "pulse":
        thud(0, 196, 0.52, 0.048);
        thud(0.11, 588, 0.43, 0.012);
        break;
    }
  return { pcm, duration: Math.min(end / rate, pcm.duration) };
}
type Sample = ReturnType<typeof render>;
export function sound() {
  let ctx: AudioContext | undefined,
    master: GainNode,
    fx: GainNode,
    music: GainNode,
    next = 0,
    beat = 0,
    lastCut = -1;
  const samples = new Map<Effect, Sample[]>(),
    voices = new Set<AudioBufferSourceNode>();
  const settings = {
    master: 0.82,
    effects: 0.9,
    music: 0,
    muted: localStorage.sliceFX === "off",
    ...JSON.parse(localStorage.sliceMix || "{}"),
  } as { master: number; effects: number; music: number; muted: boolean };
  function apply() {
    if (!ctx) return;
    for (const [node, value] of [
      [master, settings.muted ? 0 : settings.master],
      [fx, settings.effects],
      [music, settings.music],
    ] as const)
      node.gain.setTargetAtTime(value, ctx.currentTime, 0.006);
  }
  function unlock() {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: "interactive" });
      master = ctx.createGain();
      fx = ctx.createGain();
      music = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -15;
      compressor.ratio.value = 7;
      compressor.knee.value = 8;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.12;
      fx.connect(compressor);
      music.connect(compressor);
      compressor.connect(master);
      master.connect(ctx.destination);
      master.gain.value = 0;
      apply();
      const events: Effect[] = [
        "jump",
        "land",
        "coin",
        "hit",
        "fall",
        "tower",
        "multiply",
        "count",
        "claim",
        "unlock",
        "click",
        "rush",
        "combo",
        "victory",
        "bonus",
        "pulse",
      ];
      for (const k of events) samples.set(k, [render(ctx, k, 2)]);
      for (const k of materials)
        samples.set(
          k,
          Array.from({ length: 5 }, (_, v) => render(ctx!, k, v)),
        );
    }
    if (ctx.state === "suspended") {
      const active = ctx;
      void active.resume().catch((error) => {
        if (active === ctx) console.error(error);
      });
    }
  }
  function play(key: Effect, volume = 1, delay = 0, pitch = 1) {
    if (!ctx || settings.muted || voices.size >= 36) return;
    const takes = samples.get(key)!;
    const { pcm, duration } = takes[0];
    if (takes.length > 1) takes.push(takes.shift()!);
    const src = ctx.createBufferSource(),
      gain = ctx.createGain();
    src.buffer = pcm;
    src.playbackRate.value = pitch * (0.975 + Math.random() * 0.05);
    gain.gain.value = volume * (0.92 + Math.random() * 0.08);
    src.connect(gain).connect(key === "pulse" ? music : fx);
    voices.add(src);
    src.onended = () => {
      voices.delete(src);
      src.disconnect();
      gain.disconnect();
    };
    src.start(ctx.currentTime + delay, 0, duration);
  }
  function silence() {
    for (const v of voices) v.stop();
    voices.clear();
  }
  return {
    settings,
    unlock,
    play,
    set(ch: keyof typeof settings, value: number) {
      if (ch === "muted") settings.muted = !!value;
      else settings[ch] = value;
      if (settings.muted) silence();
      localStorage.sliceMix = JSON.stringify(settings);
      apply();
    },
    event(c: Cue, i: Item | undefined, combo: number, zone: number) {
      if (!ctx) return;
      if (c === "slice" && i) {
        const g = ctx.currentTime - lastCut < 0.058 ? 0.61 : 1;
        lastCut = ctx.currentTime;
        play(kinds[i.kind] ?? "fruit", g, 0, 1 + 0.009 * Math.min(combo, 15));
        if (i.tier === "golden") play("coin", 0.46, 0.035);
      } else if (c === "tower") {
        play("tower");
        if (zone >= 4) play(zone === 7 ? "bonus" : "multiply", 0.9, 0.12);
      } else if (c !== "miss" && c !== "rushEnd" && c !== "slice") play(c);
    },
    update() {
      if (ctx && settings.music > 0 && ctx.currentTime >= next) {
        play("pulse", 1, 0, [1, 1.25, 1.5, 1.125][beat++ % 4]);
        next = ctx.currentTime + 0.48;
      }
    },
    // There is no audio scheduler outside the gameplay loop. Stop the
    // short samples here and keep UI clicks usable without a resume/close race.
    pause() {
      silence();
    },
    close() {
      silence();
      samples.clear();
      master?.disconnect();
      const old = ctx;
      ctx = undefined;
      void old?.close();
    },
  };
}
