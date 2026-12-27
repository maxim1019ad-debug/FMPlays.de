import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { InputState } from '../controls/inputState.ts';

const KNOB_RADIUS = 40;

interface TouchControlsProps {
  input: InputState;
}

/** Handy-Steuerung: Joystick unten links, Rennen und Springen unten rechts. */
export function TouchControls({ input }: TouchControlsProps) {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const activeId = useRef<number | null>(null);
  const [running, setRunning] = useState(false);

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

  const toggleRun = () => {
    setRunning((was) => {
      const next = !was;
      input.setTouchSprint(next);
      return next;
    });
  };

  const handleJump = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    input.triggerJump();
  };

  const bottom = 'max(1rem, env(safe-area-inset-bottom))';
  const right = 'max(0.75rem, env(safe-area-inset-right))';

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
        className="pointer-events-auto absolute flex h-[124px] w-[124px] touch-none items-center justify-center rounded-full border-2 border-amber-300/40 bg-[#0b1524]/75 shadow-lg backdrop-blur-sm"
        style={{ bottom, left: 'max(0.75rem, env(safe-area-inset-left))' }}
      >
        <span className="pointer-events-none absolute inset-3 rounded-full border border-sky-400/20" />
        <span className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 text-[10px] font-extrabold uppercase tracking-wider text-amber-200/90">
          Laufen
        </span>
        <div
          ref={knobRef}
          className="pointer-events-none flex h-[52px] w-[52px] items-center justify-center rounded-full border-2 border-amber-100/70 bg-gradient-to-br from-amber-300 to-sky-400 shadow-[0_0_18px_rgba(56,189,248,0.35)]"
        >
          <span className="h-2 w-2 rounded-full bg-[#08101c]/70" />
        </div>
      </div>

      <div
        className="absolute flex items-end gap-2"
        style={{ bottom, right }}
      >
        <button
          type="button"
          data-testid="europa-run-btn"
          aria-label="Rennen"
          aria-pressed={running}
          onPointerDown={(event) => {
            event.preventDefault();
            toggleRun();
          }}
          className={`pointer-events-auto flex h-[68px] w-[68px] touch-none flex-col items-center justify-center rounded-full border-2 text-[10px] font-extrabold uppercase tracking-wide shadow-lg backdrop-blur-sm transition-colors ${
            running
              ? 'border-amber-100 bg-gradient-to-br from-amber-300 to-yellow-400 text-[#08101c]'
              : 'border-amber-300/40 bg-[#0b1524]/75 text-amber-100'
          }`}
        >
          Rennen
          <span className="text-[9px] font-bold normal-case opacity-80">{running ? 'an' : 'aus'}</span>
        </button>
        <button
          type="button"
          data-testid="europa-jump-btn"
          aria-label="Springen"
          onPointerDown={handleJump}
          className="pointer-events-auto flex h-[80px] w-[80px] touch-none flex-col items-center justify-center rounded-full border-2 border-sky-300/60 bg-gradient-to-br from-sky-400 to-sky-600 text-[11px] font-extrabold uppercase tracking-wide text-[#08101c] shadow-lg"
        >
          Springen
        </button>
      </div>

      <p
        data-testid="europa-camera-hint"
        className="absolute max-w-[44%] rounded-full border border-sky-400/20 bg-[#08101c]/85 px-3 py-1.5 text-right text-[11px] font-bold leading-tight text-slate-200"
        style={{
          bottom: `calc(${bottom} + 92px)`,
          right,
        }}
      >
        Rechte Seite wischen: Kamera
      </p>
    </div>
  );
}
