import { useEffect, useRef } from 'react';

interface SpeedLinesProps {
  speedKmh: number;
}

/** Dezente Geschwindigkeitslinien am Bildrand, erst bei hohem Tempo sichtbar. */
export function SpeedLines({ speedKmh }: SpeedLinesProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const speedRef = useRef(speedKmh);
  speedRef.current = speedKmh;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(1.25, window.devicePixelRatio || 1);

    const resize = () => {
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Feste Linienrichtungen, damit die Linien nicht flackern.
    const lines = Array.from({ length: 40 }, (_, i) => {
      const seed = Math.sin(i * 127.1 + 3.7) * 43758.5453;
      const rnd = seed - Math.floor(seed);
      const seed2 = Math.sin(i * 311.7 + 9.2) * 24634.6345;
      const rnd2 = seed2 - Math.floor(seed2);
      return {
        angle: (i / 40) * Math.PI * 2 + rnd * 0.12,
        phase: rnd2,
        length: 0.06 + rnd * 0.11,
        width: 1 + (rnd2 > 0.7 ? 1.2 : 0),
        alpha: 0.35 + rnd * 0.5,
      };
    });

    const start = performance.now();
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden) return;
      ctx.clearRect(0, 0, width, height);
      const intensity = Math.min(1, Math.max(0, (speedRef.current - 120) / 115));
      if (intensity <= 0.01) return;

      const cx = width * 0.5;
      const cy = height * 0.46;
      const maxR = Math.hypot(width, height) * 0.62;
      const t = (now - start) / 1000;
      ctx.lineCap = 'round';
      for (const line of lines) {
        const cycle = (line.phase + t * (0.9 + intensity * 1.3)) % 1;
        const inner = maxR * (0.42 + cycle * 0.5);
        const outer = inner + maxR * line.length * (0.6 + intensity * 0.7);
        const dx = Math.cos(line.angle);
        const dy = Math.sin(line.angle) * 0.82;
        const fade = Math.sin(cycle * Math.PI);
        const alpha = line.alpha * fade * intensity * 0.26;
        if (alpha < 0.01) continue;
        ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.lineWidth = line.width;
        ctx.beginPath();
        ctx.moveTo(cx + dx * inner, cy + dy * inner);
        ctx.lineTo(cx + dx * outer, cy + dy * outer);
        ctx.stroke();
      }
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="vollgas-speedlines"
      className="pointer-events-none absolute inset-0 z-10 block h-full w-full"
    />
  );
}
