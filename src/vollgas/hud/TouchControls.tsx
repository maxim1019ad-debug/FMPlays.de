import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { DriveInput, TouchButtonState } from '../controls/input.ts';

interface HoldButtonProps {
  onDown: () => void;
  onUp: () => void;
  className: string;
  label: string;
  testId: string;
  children?: React.ReactNode;
}

function HoldButton({ onDown, onUp, className, label, testId, children }: HoldButtonProps) {
  const handleDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Manche Browser erlauben kein Pointer-Capture; dann greift pointerup trotzdem.
    }
    onDown();
  };
  const handleUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    onUp();
  };
  return (
    <button
      type="button"
      aria-label={label}
      data-testid={testId}
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={handleUp}
      onContextMenu={(event) => event.preventDefault()}
      className={`pointer-events-auto touch-none select-none active:scale-95 transition-transform ${className}`}
    >
      {children ?? label}
    </button>
  );
}

interface TouchControlsProps {
  input: DriveInput;
  /** Sprech-Knopf für NPC-Gespräche (v1.12). */
  onTalk?: () => void;
  /** Jemand zum Reden ist in der Nähe: Knopf hervorheben. */
  talkReady?: boolean;
}

/** Touch-Bedienung: links lenken, rechts Gas, Bremse und Handbremse. */
export function TouchControls({ input, onTalk, talkReady }: TouchControlsProps) {
  const press = (button: keyof TouchButtonState, down: boolean) => input.setTouch(button, down);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex items-end justify-between gap-2 px-3"
      style={{
        paddingBottom: 'max(0.8rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      {/* Lenkung */}
      <div className="flex flex-col gap-1.5">
        <div className="flex justify-center gap-2">
          <HoldButton
            label="Links lenken"
            testId="vollgas-touch-left"
            onDown={() => press('left', true)}
            onUp={() => press('left', false)}
            className="grid h-16 w-16 place-items-center rounded-lg border border-[#2f3b34] bg-[#1a211d]/90 text-[#f3efe4] active:border-[#2f6b4b] active:bg-[#2f6b4b]"
          >
            <ChevronLeft className="h-8 w-8" />
          </HoldButton>
          <HoldButton
            label="Rechts lenken"
            testId="vollgas-touch-right"
            onDown={() => press('right', true)}
            onUp={() => press('right', false)}
            className="grid h-16 w-16 place-items-center rounded-lg border border-[#2f3b34] bg-[#1a211d]/90 text-[#f3efe4] active:border-[#2f6b4b] active:bg-[#2f6b4b]"
          >
            <ChevronRight className="h-8 w-8" />
          </HoldButton>
        </div>
        <span className="text-center text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#a8ada3]">Lenken</span>
      </div>

      {/* Pedale */}
      <div className="flex flex-col items-end gap-2">
        {onTalk && (
          <button
            type="button"
            onClick={onTalk}
            data-testid="vollgas-touch-talk"
            aria-label="Mit Leuten reden"
            className={`pointer-events-auto inline-flex h-11 items-center gap-1.5 rounded-md border px-3 text-[11px] font-extrabold uppercase tracking-wider active:scale-95 ${
              talkReady
                ? 'border-[#c6a15b] bg-[#c6a15b] text-[#101513]'
                : 'border-[#2f3b34] bg-[#1a211d]/90 text-[#f3efe4]'
            }`}
          >
            Reden
          </button>
        )}
        <HoldButton
          label="Handbremse"
          testId="vollgas-touch-handbrake"
          onDown={() => press('handbrake', true)}
          onUp={() => press('handbrake', false)}
          className="h-11 rounded-md border border-[#2f3b34] bg-[#1a211d]/90 px-3.5 text-[11px] font-extrabold uppercase tracking-wider text-[#f3efe4] active:border-[#b54b3c] active:bg-[#b54b3c]/30"
        />
        <div className="flex items-end gap-2">
          <HoldButton
            label="Bremse"
            testId="vollgas-touch-brake"
            onDown={() => press('brake', true)}
            onUp={() => press('brake', false)}
            className="h-16 w-16 rounded-lg border border-[#2f3b34] bg-[#1a211d]/90 text-xs font-extrabold uppercase tracking-wider text-[#f3efe4] active:border-[#b54b3c] active:bg-[#b54b3c]/30"
          />
          <HoldButton
            label="Gas"
            testId="vollgas-touch-gas"
            onDown={() => press('gas', true)}
            onUp={() => press('gas', false)}
            className="h-20 w-20 rounded-lg border border-[#2f6b4b] bg-[#2f6b4b] text-sm font-black uppercase tracking-wider text-[#f3efe4] active:bg-[#386f52]"
          />
        </div>
      </div>
    </div>
  );
}
