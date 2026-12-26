// Nonmusical foley. Unlock only during a user gesture.
let ctx: AudioContext,
  fx: GainNode,
  air: GainNode,
  water: GainNode,
  noise: AudioBuffer;
export const volumes = {
  effects: Number(localStorage.effects ?? 0.58),
  ambience: Number(localStorage.ambience ?? 0.36),
};
export function volume(name: keyof typeof volumes, value: number) {
  localStorage[name] = volumes[name] = value;
  if (ctx) fx.gain.setTargetAtTime(volumes.effects, ctx.currentTime, 0.04);
}
function filtered(freq: number, q: number) {
  const src = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    out = ctx.createGain();
  src.buffer = noise;
  src.loop = true;
  filter.type = "bandpass";
  filter.frequency.value = freq;
  filter.Q.value = q;
  src.connect(filter).connect(out);
  out.gain.value = 0;
  src.start(0, Math.random());
  return { src, filter, out };
}
function unlock() {
  if (!ctx) {
    ctx = new AudioContext();
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const a = noise.getChannelData(0);
    for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    fx = ctx.createGain();
    fx.gain.value = volumes.effects;
    fx.connect(ctx.destination);
    air = filtered(330, 0.84).out;
    water = filtered(3700, 0.5).out;
    air.connect(ctx.destination);
    water.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
}
window.addEventListener("pointerdown", unlock);
window.addEventListener("keydown", unlock);
document.addEventListener("visibilitychange", () => {
  if (ctx) void (document.hidden ? ctx.suspend() : ctx.resume());
});
export function ambience(t: number, y: number, z: number, active: boolean) {
  if (!ctx) return;
  const a = active ? volumes.ambience : 0;
  air.gain.setTargetAtTime(
    a * (0.19 + Math.sin(t * 1.4) * 0.05 + (y > 49 && y < 63 ? 0.29 : 0)),
    ctx.currentTime,
    0.22,
  );
  water.gain.setTargetAtTime(
    a * 0.14 * Math.exp(-Math.abs(z + 46) / 9),
    ctx.currentTime,
    0.27,
  );
}
export function cue(event: string, pan = 0) {
  if (!ctx) return;
  function hit(
    f: number,
    end: number,
    length: number,
    loud: number,
    q = 1,
    delay = 0,
  ) {
    const { src, filter, out } = filtered(f, q),
      t = ctx.currentTime + delay;
    const stereo = ctx.createStereoPanner();
    stereo.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(stereo).connect(fx);
    filter.frequency.setValueAtTime(f, t);
    filter.frequency.exponentialRampToValueAtTime(end, t + length);
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(loud, t + 0.008);
    out.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.stop(t + length + 0.02);
  }
  switch (event) {
    case "step":
      hit(210, 78, 0.18, 0.85);
      hit(3300, 700, 0.15, 0.1);
      break;
    case "wood":
      hit(440, 110, 0.24, 1.35, 4);
      break;
    case "climb":
      hit(1160, 340, 0.2, 0.37);
      hit(2400, 1100, 0.12, 0.21, 1, 0.05);
      break;
    case "jump":
      hit(470, 2250, 0.39, 0.3);
      break;
    case "land":
      hit(188, 55, 0.41, 1.6);
      hit(1600, 240, 0.33, 0.29);
      break;
    case "breath":
      hit(820, 470, 0.43, 0.34);
      hit(530, 1080, 0.58, 0.22, 1, 0.47);
      break;
    case "rumble":
      hit(238, 85, 0.36, 0.79);
      hit(560, 340, 0.27, 0.25, 1, 0.08);
      break;
    case "rock":
      for (let i = 0; i < 6; i++)
        hit(300 + Math.random() * 400, 65, 0.44, 0.63, 1, i * 0.062);
      break;
    case "tick":
      hit(1330, 610, 0.14, 1.22, 7);
      break;
    case "take":
      hit(1750, 6100, 0.47, 1.65, 17);
      break;
    case "rescue":
      hit(630, 3150, 0.71, 0.64, 3);
      break;
    case "win":
      hit(190, 70, 0.94, 1.6);
      for (let i = 0; i < 33; i++)
        hit(
          1400 + Math.random() * 3000,
          650,
          0.22,
          0.29,
          0.76,
          0.12 + Math.random() * 1.54,
        );
      break;
  }
}
