import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { InputState } from '../controls/inputState.ts';

const KNOB_RADIUS = 40;

interface TouchControlsProps {
  input: InputState;
}

/** Handy-Steuerung: Joystick unten links, Hinweis fürs Kamera-Ziehen unten rechts. */
export function TouchControls({ input }: TouchControlsProps) {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const activeId = useRef<number | null>(null);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    const knob = knobRef.current;
    if (!base || !knob) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const length = Math.hypot(dx, dy);
    if (length > KNOB_RADIUS) {
      dx = (dx / length) * KNOB_RADIUS;
      dy = (dy / length) * KNOB_RADIUS;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    input.setJoystick(dx / KNOB_RADIUS, -dy / KNOB_RADIUS);
  };

  const handleDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    activeId.current = event.pointerId;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ohne Capture funktioniert der Joystick trotzdem, solange der Finger im Feld bleibt.
    }
    updateFromPointer(event.clientX, event.clientY);
  };

  const handleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activeId.current !== event.pointerId) return;
    updateFromPointer(event.clientX, event.clientY);
  };

  const handleEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activeId.current !== event.pointerId) return;
    activeId.current = null;
    input.resetJoystick();
    if (knobRef.current) knobRef.current.style.transform = 'translate(0px, 0px)';
  };

  const bottom = 'max(1rem, env(safe-area-inset-bottom))';

  return (
    <div className="pointer-events-none absolute inset-0 z-20" data-testid="europa-touch-controls">
      <div
        ref={baseRef}
        data-testid="europa-joystick"
        role="presentation"
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleEnd}
        onPointerCancel={handleEnd}
        onLostPointerCapture={handleEnd}
        className="pointer-events-auto absolute left-3 flex h-[124px] w-[124px] touch-none items-center justify-center rounded-full border-2 border-sky-300/45 bg-[#0b1524]/70 shadow-lg backdrop-blur-sm"
        style={{ bottom }}
      >
        <span className="pointer-events-none absolute inset-3 rounded-full border border-sky-400/20" />
        <span className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 text-[9px] font-extrabold uppercase tracking-wider text-sky-200/80">
          Laufen
        </span>
        <div
          ref={knobRef}
          className="pointer-events-none flex h-[52px] w-[52px] items-center justify-center rounded-full border-2 border-sky-200/70 bg-gradient-to-br from-sky-400 to-cyan-200 shadow-[0_0_18px_rgba(56,189,248,0.35)]"
        >
          <span className="h-2 w-2 rounded-full bg-[#08101c]/70" />
        </div>
      </div>

      <p
        className="absolute right-3 max-w-[46%] rounded-full border border-sky-400/20 bg-[#08101c]/80 px-3 py-1.5 text-right text-[10px] font-bold leading-tight text-slate-200"
        style={{ bottom: `calc(${bottom} + 38px)` }}
      >
        Rechte Seite ziehen: Kamera
      </p>
    </div>
  );
}
