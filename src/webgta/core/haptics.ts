/**
 * Kleines Vibrationsfeedback (navigator.vibrate) mit Schalter, Mindestabstand und
 * Schutz vor Dauerfeuer. Geräte ohne Unterstützung werden ignoriert.
 */

export type HapticKind = 'crash' | 'busted' | 'success';

export interface HapticsOptions {
  now?: () => number;
  /** Testbarer Ersatz für navigator.vibrate; Standard = Browser-API, falls vorhanden. */
  vibrate?: (pattern: number | number[]) => boolean;
}

const PATTERNS: Readonly<Record<HapticKind, number | number[]>> = {
  crash: 70,
  busted: [120, 60, 180],
  success: [50, 40, 70],
};

/** Mindestabstand pro Art (ms), damit wiederholte Ereignisse nicht dauerhaft vibrieren. */
const COOLDOWNS: Readonly<Record<HapticKind, number>> = {
  crash: 450,
  busted: 1200,
  success: 900,
};

const GLOBAL_GAP_MS = 180;

function browserVibrate(pattern: number | number[]): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  try {
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

export class Haptics {
  private enabled = false;
  private lastAt = -Infinity;
  private readonly lastByKind: Record<HapticKind, number> = {
    crash: -Infinity,
    busted: -Infinity,
    success: -Infinity,
  };
  private readonly now: () => number;
  private readonly vibrateFn: (pattern: number | number[]) => boolean;

  constructor(options: HapticsOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.vibrateFn = options.vibrate ?? browserVibrate;
  }

  setEnabled(enabled: boolean): void {
    const next = enabled === true;
    if (!next && this.enabled) {
      // Laufende Vibration stoppen.
      this.vibrateFn(0);
    }
    this.enabled = next;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /** Löst eine Vibration aus. true, wenn tatsächlich vibriert wurde. */
  trigger(kind: HapticKind): boolean {
    if (!this.enabled) return false;
    const now = this.now();
    if (now - this.lastAt < GLOBAL_GAP_MS) return false;
    if (now - this.lastByKind[kind] < COOLDOWNS[kind]) return false;
    const ok = this.vibrateFn(PATTERNS[kind]);
    if (ok) {
      this.lastAt = now;
      this.lastByKind[kind] = now;
    }
    return ok;
  }
}
