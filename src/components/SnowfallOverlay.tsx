import { useMemo } from 'react';

interface SnowfallOverlayProps {
  enabled: boolean;
  lowQuality: boolean;
  /** Silvester-Feuerwerk & Konfetti (wird bei Low-Spec automatisch deaktiviert) */
  festiveFx?: boolean;
  /** Verstärktes Feuerwerk im Silvester-Hauptfenster (30.12.–02.01.) */
  silvesterIntense?: boolean;
}

const FAIRY_COLORS = [
  '#38bdf8',
  '#facc15',
  '#f87171',
  '#34d399',
  '#a78bfa',
  '#bae6fd',
];

const FIREWORK_COLORS = ['#facc15', '#f43f5e', '#38bdf8', '#a855f7', '#34d399', '#fb923c'];

const FIREWORK_POSITIONS = [
  { leftPct: 14, topPct: 16, size: 150, delay: 0, color: 0 },
  { leftPct: 82, topPct: 12, size: 180, delay: 1.4, color: 1 },
  { leftPct: 68, topPct: 30, size: 130, delay: 2.6, color: 2 },
  { leftPct: 28, topPct: 34, size: 125, delay: 3.7, color: 3 },
  { leftPct: 90, topPct: 42, size: 115, delay: 4.8, color: 4 },
  { leftPct: 8, topPct: 48, size: 120, delay: 5.6, color: 5 },
];

export function SnowfallOverlay({
  enabled,
  lowQuality,
  festiveFx = false,
  silvesterIntense = false,
}: SnowfallOverlayProps) {
  const flakes = useMemo(() => {
    const count = lowQuality ? 0 : 28;
    return Array.from({ length: count }).map((_, idx) => ({
      id: idx,
      leftPct: ((idx * 37 + 11) % 98) + 1,
      sizePx: 3 + (idx % 4) * 1.5,
      durationSec: 7 + (idx % 6) * 1.9,
      delaySec: -((idx * 1.37) % 10),
      opacity: 0.32 + (idx % 4) * 0.14,
    }));
  }, [lowQuality]);

  const showFireworks = festiveFx && !lowQuality;
  const bursts = silvesterIntense ? FIREWORK_POSITIONS : FIREWORK_POSITIONS.slice(0, 3);
  const confettiCount = lowQuality || !festiveFx ? 0 : silvesterIntense ? 34 : 18;
  const confetti = useMemo(
    () =>
      Array.from({ length: confettiCount }).map((_, idx) => ({
        id: idx,
        leftPct: ((idx * 29 + 7) % 96) + 2,
        delaySec: (idx % 9) * 0.85,
        durationSec: 5.5 + (idx % 5) * 1.3,
        color: FIREWORK_COLORS[idx % FIREWORK_COLORS.length],
        tilt: (idx % 2 === 0 ? 1 : -1) * (8 + (idx % 4) * 6),
      })),
    [confettiCount],
  );

  return (
    <>
      {/* Subtle Top Fairy Lights Garland */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 flex h-2 items-center justify-around overflow-hidden px-4"
      >
        {Array.from({ length: 22 }).map((_, idx) => {
          const color = FAIRY_COLORS[idx % FAIRY_COLORS.length];
          return (
            <span
              key={idx}
              className="fairy-bulb h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: color,
                boxShadow: `0 0 8px ${color}`,
                animationDelay: `${(idx % 5) * 0.45}s`,
              }}
            />
          );
        })}
      </div>

      {/* Silvester-Feuerwerk (reines CSS, abschaltbar per Low-Spec) */}
      {showFireworks && (
        <div
          aria-hidden="true"
          data-testid="portal-fireworks"
          className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
        >
          {bursts.map((b, idx) => (
            <div
              key={idx}
              className="silvester-burst"
              style={{
                left: `${b.leftPct}%`,
                top: `${b.topPct}%`,
                width: `${b.size}px`,
                height: `${b.size}px`,
                animationDelay: `${b.delay}s`,
              }}
            >
              {Array.from({ length: 12 }).map((_, rayIdx) => (
                <span
                  key={rayIdx}
                  className="silvester-ray"
                  style={{
                    backgroundColor: FIREWORK_COLORS[(b.color + rayIdx) % FIREWORK_COLORS.length],
                    transform: `rotate(${rayIdx * 30}deg) translateY(-${b.size * 0.34}px)`,
                    animationDelay: `${b.delay + rayIdx * 0.02}s`,
                  }}
                />
              ))}
            </div>
          ))}
          {confetti.map((c) => (
            <span
              key={c.id}
              className="silvester-confetti"
              style={{
                left: `${c.leftPct}%`,
                backgroundColor: c.color,
                animationDelay: `${c.delaySec}s`,
                animationDuration: `${c.durationSec}s`,
                ['--confetti-tilt' as string]: `${c.tilt}deg`,
              }}
            />
          ))}
        </div>
      )}

      {/* Toggleable Background Snowfall (disabled automatically on low graphics) */}
      {enabled && !lowQuality && (
        <div
          aria-hidden="true"
          data-testid="portal-snowfall"
          className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
        >
          {flakes.map((fl) => (
            <span
              key={fl.id}
              className="winter-snowflake"
              style={{
                left: `${fl.leftPct}%`,
                width: `${fl.sizePx}px`,
                height: `${fl.sizePx}px`,
                opacity: fl.opacity,
                animationDuration: `${fl.durationSec}s`,
                animationDelay: `${fl.delaySec}s`,
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}
