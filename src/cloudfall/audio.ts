import type { Cue } from "./engine";
const sounds: Record<Cue, number[]> = {
  bounce: [260, 90, 0.095],
  break: [145, 28, 0.28],
  ring: [840, 2120, 0.22],
  shield: [420, 1650, 0.48],
  block: [1330, 260, 0.25],
  burst: [96, 1040, 0.45],
  combo: [660, 1740, 0.34],
  pass: [420, 250, 0.075],
  fatal: [270, 34, 0.56],
  win: [340, 1960, 0.92],
  timeout: [480, 66, 0.8],
  tick: [820, 820, 0.11],
  unstable: [560, 280, 0.24],
};
export function effects() {
  let ctx: AudioContext | undefined;
  return {
    unlock() {
      ctx ??= new AudioContext();
      if (ctx.state === "suspended") void ctx.resume();
    },
    play(c: Cue, volume: number) {
      if (!ctx || !volume) return;
      const [start, end, len] = sounds[c],
        o = ctx.createOscillator(),
        g = ctx.createGain(),
        t = ctx.currentTime;
      o.type = c === "break" || c === "fatal" ? "sawtooth" : "sine";
      o.frequency.setValueAtTime(start, t);
      o.frequency.exponentialRampToValueAtTime(end, t + len);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(volume * 0.19, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + len);
    },
    dispose() {
      void ctx?.close();
    },
  };
}
