import { useMemo } from 'react';

interface SnowfallOverlayProps {
  enabled: boolean;
  lowQuality: boolean;
}

const FAIRY_COLORS = [
  '#38bdf8',
  '#facc15',
  '#f87171',
  '#34d399',
  '#a78bfa',
  '#bae6fd',
];

export function SnowfallOverlay({ enabled, lowQuality }: SnowfallOverlayProps) {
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
