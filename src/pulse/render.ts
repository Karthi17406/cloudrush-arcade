import {
  HEIGHT,
  LENGTH,
  RATE,
  PER_ZONE,
  MINE,
  mineY,
  section,
  bounds,
  theme,
  type Wave,
  type Section,
} from "./wave";
const palettes = [
  ["#46edff", "#2468ff", "#061636", "#0c5388"],
  ["#a19aff", "#6842ff", "#0a0631", "#442282"],
  ["#fe88ec", "#9036ff", "#1c0736", "#692378"],
  ["#ffc379", "#fe3c86", "#21091c", "#842344"],
];
export function painter(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const trail = Array.from({ length: 210 }, () => ({ x: 0, y: 0 }));
  const sparks = Array.from({ length: 90 }, () => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
  }));
  let cursor = 0,
    count = 0,
    particle = 0,
    shake = 0;
  const decks = new Map<number, Section>();
  const edge = { top: 0, bottom: 0 };
  function push(s: Wave) {
    const point = trail[cursor++ % trail.length];
    point.x = s.x;
    point.y = s.y;
    count = Math.min(trail.length, count + 1);
  }
  function burst(s: Wave, big = false) {
    if (big) shake = 12;
    for (let i = 0; i < (big ? 75 : 14); i++) {
      const f = sparks[particle++ % sparks.length];
      f.x = s.x;
      f.y = s.y;
      f.life = big ? 0.75 : 0.36;
      f.vx = (Math.random() - 0.5) * 560;
      f.vy = (Math.random() - 0.5) * 560;
    }
  }
  function glow(x: number, y: number, r: number, color: string) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + "00");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function line(color: string, size: number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.stroke();
  }
  function draw(s: Wave, dt: number, up: boolean) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(1.8, devicePixelRatio);
    if (
      canvas.width !== Math.round(w * ratio) ||
      canvas.height !== Math.round(h * ratio)
    ) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const W = (HEIGHT * w) / h,
      ship = W * 0.24,
      scroll = s.x - ship,
      t = s.ticks / RATE;
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / HEIGHT, 0, 0);
    const [ice, blue, dark, wall] = palettes[theme(s.dimension)];
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, W, HEIGHT);
    ctx.save();
    ctx.translate(Math.sin(t * 30 + shake) * shake, Math.cos(shake) * shake);
    shake *= Math.exp(-dt * 8);
    const transition = (s.x % (LENGTH * PER_ZONE)) / 260;
    if (s.dimension > 1 && transition < 1) {
      ctx.globalAlpha = 1 - transition;
      ctx.fillStyle = palettes[theme(s.dimension - 1)][2];
      ctx.fillRect(0, 0, W, HEIGHT);
      ctx.globalAlpha = 1;
    }
    glow(W * 0.66, 260, 370, blue + "62");
    ctx.beginPath();
    for (let x = -((s.x * 0.16) % 62); x < W; x += 62) {
      ctx.moveTo(x + 100, 0);
      ctx.lineTo(x - 100, 480);
    }
    for (let y = 0; y <= 480; y += 40) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    line(ice + "13", 1);
    for (let i = 0; i < 110; i++) {
      const x = (((i * 167 - s.x * (0.08 + (i % 5) * 0.045)) % W) + W) % W,
        y = (i * 113) % 480;
      ctx.fillStyle = i % 4 ? ice + "77" : "#ffffffbb";
      ctx.fillRect(x, y, i % 4 ? 2 : 6, 1.5);
    }
    ctx.save();
    ctx.scale(1, 0.28);
    for (let i = 0; i < 13; i++)
      glow(
        ((((i * 193 - s.x * 0.22) % (W + 250)) + W + 250) % (W + 250)) - 125,
        660 + ((i * 73) % 445),
        170,
        ice + "18",
      );
    ctx.restore();
    const first = Math.floor(scroll / LENGTH),
      last = Math.floor((scroll + W) / LENGTH);
    for (const k of decks.keys()) if (k < first || k > last) decks.delete(k);
    for (let n = first; n <= last; n++) {
      if (!decks.has(n)) decks.set(n, section(Math.max(0, n)));
      const p = decks.get(n)!,
        x = n * LENGTH - scroll;
      ctx.save();
      ctx.translate(x, 0);
      if (p.reversed) {
        ctx.fillStyle = "#ff51d52b";
        ctx.fillRect(0, 0, LENGTH, 480);
      }
      if (
        n > 0 &&
        (n % PER_ZONE === 0 ||
          p.reversed !==
            (decks.get(n - 1)?.reversed ?? section(n - 1).reversed))
      ) {
        const color = p.reversed ? "#ff98ec" : "#62ffdd";
        glow(0, 240, 138, color + "35");
        ctx.beginPath();
        ctx.ellipse(0, p.left, 22, 137, 0, 0, Math.PI * 2);
        line(color, 3);
        ctx.fillStyle = color;
        ctx.font = "bold 15px monospace";
        ctx.textAlign = "center";
        ctx.fillText(
          p.reversed
            ? "⇅ INVERT"
            : n % PER_ZONE === 0
              ? "D " + (n / PER_ZONE + 1)
              : "NORMAL",
          0,
          p.left - 65,
        );
      }
      for (const top of [true, false]) {
        const outer = top ? -20 : 500;
        ctx.beginPath();
        for (let i = 0; i <= 360; i += 3) {
          bounds(p, i, t, edge);
          const y = top ? edge.top : edge.bottom;
          ctx.lineTo(i, y);
        }
        line(ice + "22", 14);
        line(blue, 7);
        ctx.lineTo(360, outer);
        ctx.lineTo(0, outer);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, outer, 0, top ? 260 : 220);
        grad.addColorStop(0, "#02091b");
        grad.addColorStop(0.68, wall);
        grad.addColorStop(1, blue);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.beginPath();
        for (let j = 0; j <= 360; j += 30) {
          ctx.moveTo(j, 0);
          ctx.lineTo(j, HEIGHT);
        }
        for (let j = 0; j <= HEIGHT; j += 30) {
          ctx.moveTo(0, j);
          ctx.lineTo(360, j);
        }
        line(ice + "26", 1.5);
        if (p.kind === "rotor" && top === p.side < 0) {
          bounds(p, 180, t, edge);
          ctx.translate(180, top ? edge.top - 24 : edge.bottom + 24);
          ctx.rotate(t * 3 + p.phase);
          for (let j = 0; j < 6; j++) {
            ctx.rotate(Math.PI / 3);
            ctx.fillStyle = "#ff759d";
            ctx.fillRect(4, -3, 21, 6);
          }
        }
        ctx.restore();
        ctx.beginPath();
        for (let i = 0; i <= 360; i += 3) {
          bounds(p, i, t, edge);
          ctx.lineTo(i, top ? edge.top : edge.bottom);
        }
        line(p.kind === "laser" ? "#ff647e" : ice, 2.6);
        if (p.kind === "laser") {
          const bx = 180 + Math.sin(t * 3 + p.phase) * 48;
          bounds(p, bx, t, edge);
          ctx.beginPath();
          ctx.moveTo(bx, outer);
          ctx.lineTo(bx, top ? edge.top : edge.bottom);
          line("#ff376a", 9);
          line("#fff3ed", 2);
        }
      }
      for (const { shape } of p.spikes) {
        const [a, tip, b] = shape,
          grad = ctx.createLinearGradient(
            (a[0] + b[0]) / 2,
            (a[1] + b[1]) / 2,
            tip[0],
            tip[1],
          );
        grad.addColorStop(0, dark);
        grad.addColorStop(1, "#ff3f67");
        ctx.beginPath();
        for (const [x, y] of shape) ctx.lineTo(x, y);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineJoin = "miter";
        line("#fff0f4", 2);
      }
      for (const m of p.mines) {
        ctx.save();
        ctx.translate(m.u, mineY(p, m, t));
        glow(0, 0, 40, "#ff376a88");
        ctx.rotate(t * 1.6 + m.phase);
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = (i * Math.PI) / 8,
            r = i % 2 ? MINE * 0.72 : MINE + 2;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fillStyle = "#ff3f67";
        ctx.fill();
        line("#ffe1e7", 1.5);
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
        ctx.restore();
      }
      if (n >= 0 && n * LENGTH + 180 > s.x) {
        const y = p.mid + p.offset;
        ctx.save();
        ctx.translate(180, y);
        glow(0, 0, 38, "#ffcb4277");
        if (p.gate) {
          ctx.beginPath();
          ctx.ellipse(0, 0, 10, 22, 0, 0, Math.PI * 2);
          line("#ffda72", 3);
          ctx.fillStyle = "#fff";
          ctx.fillRect(-12, -19, 24, 3);
          ctx.fillRect(-12, 16, 24, 3);
        } else {
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = "#ffce42";
          ctx.fillRect(-8, -8, 16, 16);
          ctx.fillStyle = "white";
          ctx.fillRect(-4, -4, 8, 8);
        }
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.beginPath();
    for (let i = count; i > 0; i--) {
      const a = trail[(cursor - i) % trail.length];
      ctx.lineTo(a.x - scroll, a.y);
    }
    ctx.lineJoin = "round";
    line(ice + "26", 24);
    line(ice + "bb", 12);
    line("#ffffff", 5);
    if (!s.dead) {
      ctx.save();
      ctx.translate(ship, s.y);
      glow(0, 0, 48, ice + "aa");
      if (s.shield || s.immune > s.ticks) {
        ctx.beginPath();
        ctx.arc(0, 0, 23, 0, Math.PI * 2);
        line("#ffe786", 3);
      }
      ctx.rotate(up ? -0.675 : 0.675);
      ctx.beginPath();
      ctx.moveTo(19, 0);
      ctx.lineTo(-15, -12);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-15, 12);
      ctx.closePath();
      ctx.fillStyle = "#f3fcff";
      ctx.fill();
      line(ice, 2);
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-9, -6);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-9, 6);
      ctx.fillStyle = blue;
      ctx.fill();
      ctx.restore();
    }
    for (const f of sparks) {
      if (f.life <= 0) continue;
      f.life -= dt;
      f.x += dt * f.vx;
      f.y += dt * f.vy;
      ctx.fillStyle = f.life > 0.28 ? "white" : ice;
      ctx.fillRect(f.x - scroll, f.y, 4, 4);
    }
    ctx.restore();
  }
  return {
    draw,
    push,
    burst,
    reset() {
      cursor = count = shake = 0;
      sparks.forEach((f) => (f.life = 0));
    },
    size() {
      return decks.size;
    },
  };
}
