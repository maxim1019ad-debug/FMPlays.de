import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';

/**
 * Fahndungssystem (rein simulativer Zustand, ohne Three/DOM):
 * - Hitze 0..100, Sterne 0..5 gemäß Schwellen
 * - Verbrechen erhöhen die Hitze (addHeat), nach einer Ruhephase ohne Sicht sinkt sie langsam
 * - liefert das gespeicherte wanted-Objekt { heat, cooldownAt } und eine Adapter-Schnittstelle
 *   für Save/HUD; Änderungen werden als `onWantedChange` auf dem EventBus veröffentlicht.
 */

export interface WantedState {
  /** 0..100 */
  heat: number;
  /** Spielzeit (s), ab der die Hitze wieder sinken darf. */
  cooldownAt: number;
}

export interface WantedSnapshot extends WantedState {
  level: number;
  inPursuit: boolean;
}

/**
 * Untergrenze je Sternstufe: 0, 1★ ab 10, 2★ ab 25, 3★ ab 50, 4★ ab 78, 5★ ab 96.
 * Balance v6.9: 1–2 Sterne bleiben schnell erreichbar, 4–5 Sterne brauchen deutlich mehr Taten
 * (vorher 45/65/85), damit hohe Fahndung wirklich die Ausnahme ist.
 */
export const WANTED_THRESHOLDS: readonly number[] = [0, 10, 25, 50, 78, 96];
export const WANTED_MAX_HEAT = 100;
export const WANTED_MAX_LEVEL = 5;
/** Ruhezeit ohne Verbrechen und ohne Polizeisicht, bevor die Hitze sinkt. */
export const WANTED_COOLDOWN_SECONDS = 6;
/**
 * Abkühlrate in Hitze-Punkten pro Sekunde (2,2): Nach 6 s ohne Sicht baut sich
 * 1 Stern in ~5 s, 2 Sterne in ~11 s, 3 Sterne in ~23 s ab – 1–2 Sterne sind zügig weg,
 * 3 Sterne fordern Geduld; 4–5 Sterne halten nur, solange der Heli sieht.
 */
export const WANTED_COOL_RATE = 2.2;
/** Zusätzliche Hitze pro Sekunde bei Sichtkontakt (nur wenn der Aufrufer sie aktiviert). */
export const WANTED_SIGHT_HEAT_RATE = 0.45;

/** Optionen für update(): Sichtkontakt, Heli-Verfolgung, schnelle Flucht. */
export interface WantedUpdateOptions {
  /** Hitze-Punkte pro Sekunde, solange die Polizei den Spieler sieht (0 = keine). */
  sightHeatRate?: number;
  /** true = Ruhezeit wird festgehalten (z. B. Helikopter verfolgt), Hitze kühlt nicht. */
  holdCooldown?: boolean;
  /** Faktor auf die Abkühlrate (z. B. 2,2 bei schneller Flucht). */
  coolRateMul?: number;
}

export function starsForHeat(heat: number): number {
  const safe = Math.max(0, Math.min(WANTED_MAX_HEAT, Number.isFinite(heat) ? heat : 0));
  let level = 0;
  for (let i = 1; i < WANTED_THRESHOLDS.length; i += 1) {
    if (safe >= WANTED_THRESHOLDS[i]!) level = i;
  }
  return level;
}

/** Kleine Adapter-Schnittstelle für Save/HUD-Chats. */
export interface WantedAdapter {
  getState(): WantedState;
  save(): WantedState;
  load(state: Partial<WantedState> | null | undefined): void;
}

export class WantedSystem {
  readonly adapter: WantedAdapter;

  private heatValue = 0;
  private cooldownAtValue = 0;
  private levelValue = 0;
  private clock = 0;
  private lastEmittedHeat = -1;
  private lastEmittedLevel = 0;
  private lastReason = '';
  private readonly bus: EventBus<WebGtaEvents> | null;

  constructor(bus: EventBus<WebGtaEvents> | null = null) {
    this.bus = bus;
    this.adapter = {
      getState: () => this.getState(),
      save: () => this.getSaveData(),
      load: (state) => this.load(state),
    };
  }

  get heat(): number {
    return this.heatValue;
  }

  get level(): number {
    return this.levelValue;
  }

  get cooldownAt(): number {
    return this.cooldownAtValue;
  }

  get inPursuit(): boolean {
    return this.levelValue > 0;
  }

  get time(): number {
    return this.clock;
  }

  /** Aktuelles wanted-Objekt für HUD/Save. */
  getState(): WantedState {
    return { heat: this.heatValue, cooldownAt: this.cooldownAtValue };
  }

  getSaveData(): WantedState {
    return this.getState();
  }

  /** Lädt gespeicherte Werte (z. B. aus webgta.save.v1) und sendet bei Änderung ein Event. */
  load(state: Partial<WantedState> | null | undefined): void {
    if (!state) return;
    const heat = typeof state.heat === 'number' && Number.isFinite(state.heat) ? state.heat : 0;
    const cooldownAt =
      typeof state.cooldownAt === 'number' && Number.isFinite(state.cooldownAt) ? state.cooldownAt : 0;
    this.heatValue = Math.max(0, Math.min(WANTED_MAX_HEAT, heat));
    this.cooldownAtValue = Math.max(0, cooldownAt);
    this.levelValue = starsForHeat(this.heatValue);
    this.lastEmittedHeat = -1;
    this.lastEmittedLevel = 0;
    this.emitIfChanged('Geladen', true);
  }

  /** Fügt Hitze hinzu (Verbrechen) und setzt die Ruhezeit neu. */
  addHeat(amount: number, reason = ''): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.heatValue = Math.min(WANTED_MAX_HEAT, this.heatValue + amount);
    // Auch bei bereits vollem Hitze-Deckel (100) setzt ein neues Verbrechen die Ruhezeit neu.
    this.cooldownAtValue = this.clock + WANTED_COOLDOWN_SECONDS;
    this.lastReason = reason;
    this.recomputeLevel();
    this.emitIfChanged(reason);
  }

  /**
   * Pro Frame aufrufen. `inSight` = Polizei sieht den Spieler (dann kühlt nichts ab).
   * Hitze sinkt erst nach Ablauf der Ruhezeit und nur ohne Sicht.
   */
  update(dt: number, inSight = false, reason = '', options?: WantedUpdateOptions): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const step = Math.min(dt, 0.25);
    this.clock += step;
    if (this.heatValue <= 0) {
      this.heatValue = 0;
      this.cooldownAtValue = 0;
      if (this.levelValue !== 0) {
        this.recomputeLevel();
        this.emitIfChanged(reason);
      }
      return;
    }
    const hold = options?.holdCooldown === true;
    if (inSight || hold) {
      // Sicht (oder Heli-Verfolgung) hält die Ruhezeit aufrecht, damit die Hitze nicht während der Jagd sinkt.
      this.cooldownAtValue = Math.max(this.cooldownAtValue, this.clock + WANTED_COOLDOWN_SECONDS);
    }
    // Sichtkontakt erhöht die Hitze langsam (nur wenn der Aufrufer eine Rate vorgibt).
    const sightRate = options?.sightHeatRate ?? 0;
    if (inSight && sightRate > 0 && this.heatValue < WANTED_MAX_HEAT) {
      this.heatValue = Math.min(WANTED_MAX_HEAT, this.heatValue + sightRate * step);
      this.lastReason = reason || this.lastReason;
      this.recomputeLevel();
      this.emitIfChanged(reason);
    }
    if (inSight || hold) return;
    if (this.clock < this.cooldownAtValue) return;
    const mul = Math.max(0.1, Math.min(5, options?.coolRateMul ?? 1));
    this.heatValue = Math.max(0, this.heatValue - WANTED_COOL_RATE * mul * step);
    this.lastReason = reason;
    this.recomputeLevel();
    this.emitIfChanged(reason);
  }

  /** Setzt die Fahndung zurück (Verhaftung, Tod, Cheat/Debug). */
  reset(reason = ''): void {
    const hadSomething =
      this.heatValue !== 0 || this.cooldownAtValue !== 0 || this.levelValue !== 0;
    this.heatValue = 0;
    this.cooldownAtValue = 0;
    this.levelValue = 0;
    if (hadSomething) {
      this.lastReason = reason;
      this.emitIfChanged(reason, true);
    }
  }

  private recomputeLevel(): void {
    this.levelValue = starsForHeat(this.heatValue);
  }

  private emitIfChanged(reason: string, force = false): void {
    const roundedHeat = Math.round(this.heatValue * 10) / 10;
    const levelChanged = this.levelValue !== this.lastEmittedLevel;
    const heatChanged = Math.abs(roundedHeat - this.lastEmittedHeat) >= 0.5;
    if (!force && !levelChanged && !heatChanged) return;
    const previousLevel = this.lastEmittedLevel;
    this.lastEmittedLevel = this.levelValue;
    this.lastEmittedHeat = roundedHeat;
    this.bus?.emit('onWantedChange', {
      level: this.levelValue,
      previousLevel,
      heat: roundedHeat,
      inPursuit: this.levelValue > 0,
      reason: reason || this.lastReason,
    });
  }
}
