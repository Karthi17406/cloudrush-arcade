import tickUrl from "./ElevenLabs_Crisp_click_sound_of_a_button_popping_up.mp3?inline";
import flipUrl from "./knife_flip.wav?inline";
import type { Item, Cue } from "./engine";
// Both samples ship inline, including in offline builds.
async function decode(url: string, channels: number) {
  const bytes = await (await fetch(url)).arrayBuffer();
  return new OfflineAudioContext(channels, 1, 44100).decodeAudioData(bytes);
}
const flipBuffer = decode(flipUrl, 1);
const tickBuffer = decode(tickUrl, 2).then((pcm) => {
  // The MP3 starts with ~600 ms of silence. Cue just before the transient,
  // allowing for differences in decoder padding without editing the sample.
  const onset = pcm.getChannelData(0).findIndex((v) => Math.abs(v) > 0.004);
  return { pcm, offset: Math.max(0, onset / pcm.sampleRate - 0.002) };
});
type Effect =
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
function render(ctx: AudioContext, key: Effect) {
  const pcm = ctx.createBuffer(
    1,
    rate * (key === "victory" || key === "bonus" ? 1.2 : 0.7),
    rate,
  );
  const data = pcm.getChannelData(0);
  let end = 0;
  const random = Math.random;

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
      (t, u) => Math.sin(tau * hz * t * (1 + slide * u)),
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
  switch (key) {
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
      if (key === "unlock" || key === "rush") grain(0, 0.3, 820, 0.4, 3, 0.06);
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
    nextTick = 0;
  const samples = new Map<Effect, Sample>();
  const voices = new Set<AudioBufferSourceNode>();
  let tick: Awaited<typeof tickBuffer> | undefined;
  void tickBuffer.then((value) => (tick = value));
  void flipBuffer.then((pcm) =>
    samples.set("jump", { pcm, duration: pcm.duration }),
  );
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
      for (const k of events) samples.set(k, render(ctx, k));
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
    if (key === "jump" && !samples.has(key)) {
      void flipBuffer.then(() => play("jump"));
      return;
    }
    const { pcm, duration } = samples.get(key)!;
    const src = ctx.createBufferSource(),
      gain = ctx.createGain();
    src.buffer = pcm;
    if (key !== "jump") {
      src.playbackRate.value = pitch * (0.975 + Math.random() * 0.05);
      gain.gain.value = volume * (0.92 + Math.random() * 0.08);
    }
    src.connect(gain).connect(key === "pulse" ? music : fx);
    voices.add(src);
    src.onended = () => {
      voices.delete(src);
      src.disconnect();
      gain.disconnect();
    };
    src.start(ctx.currentTime + delay, 0, duration);
  }
  // A slice always gets its own source, independent of the other FX voice
  // budget. Queue overlapping attacks on the audio clock, never a JS timer.
  const ticks = new Set<AudioBufferSourceNode>();
  function cut() {
    if (!ctx || settings.muted) return;
    if (!tick) {
      void tickBuffer.then(cut);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = tick.pcm;
    src.connect(fx);
    ticks.add(src);
    src.onended = () => {
      ticks.delete(src);
      src.disconnect();
    };
    const at = Math.max(ctx.currentTime, nextTick);
    src.start(at, tick.offset);
    nextTick = at + 0.032;
  }
  function silence() {
    nextTick = 0;
    for (const src of ticks) src.stop();
    ticks.clear();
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
    event(c: Cue, i: Item | undefined, _combo: number, zone: number) {
      if (!ctx) return;
      if (c === "slice" && i) {
        cut();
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
