import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { SaveManager } from '../save/SaveManager';
import {
  ACHIEVEMENTS,
  computeMenuStats,
  deriveAchievementIds,
  getAchievementViews,
  type AchievementDef,
  type AchievementId,
  type AchievementView,
  type MenuStats,
} from './achievementsData';

export interface AchievementManagerOptions {
  save: SaveManager;
  bus: EventBus<WebGtaEvents>;
  /** Optional: kleiner Sound beim Freischalten. */
  onUnlock?: (achievement: AchievementDef) => void;
  /** Optional: Toast melden (Standard an; aus, wenn die Karriere-Erfolge die Hinweise zeigen). */
  announce?: boolean;
}

export interface AchievementDebugState {
  unlocked: string[];
  list: AchievementView[];
  stats: MenuStats;
}

/**
 * Erfolge freischalten: leitet die meisten aus Save-Werten ab und wertet für
 * "Sauberer Fahrer" und "Fahndung entkommen" die vorhandenen Events aus.
 * Jeder Erfolg wird genau einmal gespeichert und gemeldet; erneutes Laden
 * meldet bereits freigeschaltete Erfolge nicht noch einmal.
 */
export class AchievementManager {
  private readonly save: SaveManager;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly onUnlock?: (achievement: AchievementDef) => void;
  private readonly announce: boolean;
  private readonly unsubscribers: Array<() => void> = [];
  private wantedPeak: number;
  private lastSaveState: unknown;
  private evaluating = false;
  private disposed = false;

  constructor(options: AchievementManagerOptions) {
    this.save = options.save;
    this.bus = options.bus;
    this.onUnlock = options.onUnlock;
    this.announce = options.announce !== false;
    this.lastSaveState = this.save.state;
    this.wantedPeak = Math.max(0, Math.round(this.save.state.wanted.level));
    this.wireEvents();
    // Beim Laden still abgleichen (keine Meldungen, keine Doppel-Freischaltung).
    this.evaluate(false);
  }

  getList(): AchievementView[] {
    return getAchievementViews(this.save.state);
  }

  getDebugState(): AchievementDebugState {
    const list = this.getList();
    return {
      unlocked: list.filter((item) => item.unlocked).map((item) => item.id),
      list,
      stats: computeMenuStats(this.save.state),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
  }

  // ------------------------------------------------------------ intern

  private wireEvents(): void {
    this.unsubscribers.push(
      this.save.subscribe(() => {
        this.syncSaveState();
        this.evaluate(true);
      }),
    );
    this.unsubscribers.push(
      this.bus.on('onMissionUpdate', (payload) => {
        if (payload.status === 'completed') {
          if (payload.missionId === 'delivery' && this.save.state.missions.packageCondition >= 90) {
            this.unlockIds(['cleanDriver'], true);
          }
          this.evaluate(true);
        }
      }),
    );
    this.unsubscribers.push(
      this.bus.on('onWantedChange', ({ level }) => {
        this.syncSaveState();
        const safe = Math.max(0, Math.min(5, Math.round(level)));
        if (safe > this.wantedPeak) this.wantedPeak = safe;
        if (safe === 0) {
          if (this.wantedPeak >= 3) this.unlockIds(['escapeWanted'], true);
          this.wantedPeak = 0;
        }
        this.evaluate(true);
      }),
    );
    this.unsubscribers.push(this.bus.on('onPlayerStatsChange', () => this.evaluate(true)));
    this.unsubscribers.push(this.bus.on('onWeaponChange', () => this.evaluate(true)));
    this.unsubscribers.push(this.bus.on('onDamage', () => this.evaluate(true)));
  }

  /** Neuer Save-Zustand (Neues Spiel / Laden): Fahndungs-Spitze beginnt beim gespeicherten Stand. */
  private syncSaveState(): void {
    const state: unknown = this.save.state;
    if (state === this.lastSaveState) return;
    this.lastSaveState = state;
    this.wantedPeak = Math.max(0, Math.round(this.save.state.wanted.level));
  }

  private evaluate(announce: boolean): void {
    if (this.disposed || this.evaluating) return;
    this.evaluating = true;
    try {
      this.unlockIds(deriveAchievementIds(this.save.state), announce);
    } finally {
      this.evaluating = false;
    }
  }

  private unlockIds(ids: readonly AchievementId[], announce: boolean): void {
    if (this.disposed) return;
    const newly: AchievementDef[] = [];
    for (const id of ids) {
      if (!this.save.setAchievement(id)) continue;
      const def = ACHIEVEMENTS.find((item) => item.id === id);
      if (def) newly.push(def);
    }
    if (newly.length === 0) return;
    this.save.save('auto');
    if (!announce || !this.announce) return;
    for (const def of newly) {
      this.bus.emit('onNotification', {
        text: `Erfolg freigeschaltet: ${def.title}`,
        tone: 'success',
        durationMs: 3600,
      });
      this.onUnlock?.(def);
    }
  }
}
