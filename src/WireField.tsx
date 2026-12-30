import { useEffect, useRef } from "react";

export function backgroundPaused() {
  return (
    sessionStorage.getItem("rush-paused") === "yes" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function WireField({
  paused = backgroundPaused(),
  launcher = false,
}: {
  paused?: boolean;
  launcher?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const time = useRef(0);
  useEffect(() => {
    const surface = canvas.current!;
    const ctx = surface.getContext("2d")!;
    let frame = 0,
      last = performance.now();
    let spacing = 0,
      columns = 0,
      rows = 0;

    function paint() {
      ctx.clearRect(0, 0, surface.width, surface.height);
      const t = time.current * 0.95;
      const points = Array.from({ length: columns * rows }, (_, i) => {
        const row = Math.floor(i / columns);
        const phase = i * 2.39996 + row * 1.71;
        return {
          x:
            spacing *
            ((i % columns) -
              1 +
              (row % 2) * 0.5 +
              0.31 * Math.sin(phase + t * 0.46)),
          y: spacing * (row - 1 + 0.32 * Math.cos(phase * 1.71 + t * 0.37)),
          glow: 0.5 + 0.5 * Math.sin(phase + t * 1.2),
        };
      });
      const reach = spacing * 1.65;
      points.forEach((a, i) => {
        const col = i % columns;
        const diagonal = Math.floor(i / columns) % 2 ? 1 : -1;
        for (const j of [i + 1, i + columns, i + columns + diagonal]) {
          const b = points[j];
          if (!b || Math.abs((j % columns) - col) > 1) continue;
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          if (distance >= reach) continue;
          ctx.globalAlpha = (launcher ? 0.77 : 0.69) * (1 - distance / reach);
          ctx.strokeStyle = launcher ? "#398de8" : "#276cb9";
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          if (i % 9 === 0 && j === i + columns) {
            const progress = (t * 0.13 + i * 0.37) % 1;
            ctx.globalAlpha *= 3 * Math.sin(progress * Math.PI);
            ctx.fillStyle = "#fff";
            ctx.beginPath();
            ctx.arc(
              a.x + (b.x - a.x) * progress,
              a.y + (b.y - a.y) * progress,
              1.6,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
        }
        ctx.globalAlpha = 0.28 + 0.54 * a.glow;
        ctx.fillStyle = launcher ? "#71c6ff" : "#4390d6";
        ctx.beginPath();
        ctx.arc(a.x, a.y, 0.75 + a.glow, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    function resize() {
      const { clientWidth: w, clientHeight: h } = surface;
      const scale = Math.min(devicePixelRatio, 2);
      surface.width = Math.round(w * scale);
      surface.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      spacing = Math.max(90, Math.sqrt((w * h) / 90));
      columns = Math.ceil(w / spacing) + 3;
      rows = Math.ceil(h / spacing) + 3;
      paint();
    }
    function animate(now: number) {
      if (now - last >= 32) {
        time.current += Math.min(now - last, 100) / 1000;
        last = now;
        paint();
      }
      frame = requestAnimationFrame(animate);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    if (!paused) frame = requestAnimationFrame(animate);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [paused, launcher]);
  return (
    <canvas
      ref={canvas}
      className={launcher ? "wire-field" : "wire-field menu-wires"}
      aria-hidden
    />
  );
}
