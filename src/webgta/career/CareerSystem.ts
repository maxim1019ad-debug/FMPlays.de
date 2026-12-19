import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { SaveManager } from '../save/SaveManager';
import type { MultiplayerView } from '../multiplayer/MultiplayerManager';
import {
  CAREER_ACHIEVEMENTS,
  collectCareerMetrics,
  countUnlockedCareer,
  createDefaultCareerSave,
  getCareerAchievementViews,
  getCareerStats,
  type CareerAchievementView,
  type CareerCounterKey,
  type CareerSave,
  type CareerStatsSummary,
} from './careerData';

export interface CareerSystemOptions {
  save: SaveManager;
  bus: EventBus<WebGtaEvents>;
  /** Kurzer Hinweis oben im HUD bei neu freigeschalteten Erfolgen (nicht beim Laden). */
  onUnlock?: (view: CareerAchievementView) => void;
}

export interface CareerDebugState {
  unlocked: string[];
  unlockedCount: number;
  total: number;
  list: CareerAchievementView[];
  stats: CareerStatsSummary;
  career: CareerSave;
}

/**
 * Verwaltet die 30 Karriere-Erfolge, die Statistik-Zähler und die Freischaltung.
 * Zähler: Sterne-Aktionen, entkommene Fahndungen, Treffer, Multiplayer.
 * Alles andere wird direkt aus dem Spielstand abgeleitet.
 * Freischaltungen werden genau einmal gespeichert und gemeldet.
 */
export class CareerSystem {
  private readonly save: SaveManager;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly onUnlock?: (view: CareerAchievementView) => void;
  private readonly unsubscribers: Array<() => void> = [];
  private lastSaveState: unknown;
  private lastWantedLevel: number;
  private wantedPeak: number;
  private mpSessionActive = false;
  private lastActivityKey = '';
  private evaluating = false;
  private disposed = false;

  constructor(options: CareerSystemOptions) {
    this.save = options.save;
    this.bus = options.bus;
    this.onUnlock = options.onUnlock;
    this.lastSaveState = this.save.state;
    this.lastWantedLevel = Math.max(0, Math.min(5, Math.round(this.save.state.wanted?.level ?? 0)));
    this.wantedPeak = this.lastWantedLevel;
    this.wireEvents();
    // Beim Laden still abgleichen: bereits erfüllte Bedingungen freischalten, ohne Hinweis.
    this.evaluate(false);
  }

  getViews(): CareerAchievementView[] {
    return getCareerAchievementViews(this.save.state);
  }

  getStats(): CareerStatsSummary {
    return getCareerStats(this.save.state);
  }

  getDebugState(): CareerDebugState {
    const list = this.getViews();
    return {
      unlocked: list.filter((item) => item.unlocked).map((item) => item.id),
      unlockedCount: countUnlockedCareer(this.save.state),
      total: CAREER_ACHIEVEMENTS.length,
      list,
      stats: this.getStats(),
      career: JSON.parse(JSON.stringify(this.save.state.career ?? createDefaultCareerSave())) as CareerSave,
    };
  }

  /** Manuell neu prüfen (z. B. nach direkten Save-Änderungen). */
  refresh(): void {
    this.evaluate(true);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
  }

  // ------------------------------------------------------------ Events

  private wireEvents(): void {
    this.unsubscribers.push(
      this.save.subscribe(() => {
        this.syncSaveState();
        this.evaluate(true);
      }),
    );
    this.unsubscribers.push(
      this.bus.on('onWantedChange', ({ level }) => {
        this.syncSaveState();
        this.handleWantedLevel(level);
      }),
    );
    this.unsubscribers.push(
      this.bus.on('onWeaponFire', ({ hit }) => {
        if (!hit) return;
        this.bumpCounter('shotsHit');
        this.evaluate(true);
      }),
    );
    this.unsubscribers.push(
      this.bus.on('onMissionUpdate', ({ status }) => {
        if (status === 'completed') this.evaluate(true);
      }),
    );
    this.unsubscribers.push(
      this.bus.on('onStoryMissionUpdate', ({ status }) => {
        if (status === 'completed') this.evaluate(true);
      }),
    );
    this.unsubscribers.push(
      this.bus.on('onLandStoryUpdate', ({ status }) => {
        if (status === 'completed') this.evaluate(true);
      }),
    );
    this.unsubscribers.push(
      this.bus.on('onVehicleEnter', () => this.evaluate(true)),
    );
  }

  /** Fahndungsstand auswerten: Sterne-Aktion bei Anstieg, Entkommen ab 2 Sternen. */
  private handleWantedLevel(level: number): void {
    const safe = Math.max(0, Math.min(5, Math.round(Number.isFinite(level) ? level : 0)));
    const career = this.currentCareer();
    let changed = false;
    if (safe > this.lastWantedLevel && safe >= 1) {
      const counters = { ...career.counters, starActions: career.counters.starActions + 1 };
      this.writeCareer({ ...career, counters });
      changed = true;
    }
    if (safe > (this.save.state.career?.maxWantedLevel ?? 0)) {
      this.writeCareer({ ...this.currentCareer(), maxWantedLevel: safe });
      changed = true;
    }
    if (safe > this.wantedPeak) this.wantedPeak = safe;
    if (safe === 0) {
      if (this.wantedPeak >= 2) {
        const latest = this.currentCareer();
        this.writeCareer({
          ...latest,
          counters: { ...latest.counters, wantedEscapes: latest.counters.wantedEscapes + 1 },
        });
        changed = true;
      }
      this.wantedPeak = 0;
    }
    this.lastWantedLevel = safe;
    if (changed) this.evaluate(true);
  }

  private bumpCounter(key: CareerCounterKey): void {
    const career = this.currentCareer();
    this.writeCareer({
      ...career,
      counters: { ...career.counters, [key]: career.counters[key] + 1 },
    });
  }

  private currentCareer(): CareerSave {
    return this.save.state.career ?? createDefaultCareerSave();
  }

  private writeCareer(next: CareerSave): void {
    this.save.updateCareer(next);
  }

  // ------------------------------------------------------------ Multiplayer

  /** Wird von main.ts bei jeder Multiplayer-Ansicht aufgerufen. */
  handleMultiplayerView(view: MultiplayerView): void {
    if (this.disposed) return;
    let changed = false;
    if (view.phase === 'playing' && !this.mpSessionActive) {
      this.mpSessionActive = true;
      this.bumpCounter('mpSessions');
      changed = true;
    } else if (view.phase === 'idle' || view.phase === 'lobby') {
      this.mpSessionActive = false;
    }
    const activity = view.activity;
    if (activity && activity.phase === 'finished') {
      const key = `${activity.kind}:${activity.startedAt}:${activity.updatedAt}`;
      if (key !== this.lastActivityKey) {
        this.lastActivityKey = key;
        this.bumpCounter('mpActivities');
        changed = true;
        const self = activity.participants.find((p) => p.id === view.selfId);
        if (activity.kind === 'coop' && self && (self.finished || self.progress >= activity.total)) {
          this.bumpCounter('mpCoopDone');
        }
        if (activity.kind === 'race' && activity.winnerId !== null && activity.winnerId === view.selfId) {
          this.bumpCounter('mpWins');
        }
      }
    }
    if (changed) this.evaluate(true);
  }

  // ------------------------------------------------------------ intern

  /** Neuer Save-Zustand (Neues Spiel / Laden): laufende Spitzen zurücksetzen. */
  private syncSaveState(): void {
    const state: unknown = this.save.state;
    if (state === this.lastSaveState) return;
    this.lastSaveState = state;
    this.lastWantedLevel = Math.max(0, Math.min(5, Math.round(this.save.state.wanted?.level ?? 0)));
    this.wantedPeak = this.lastWantedLevel;
    this.mpSessionActive = false;
  }

  private evaluate(announce: boolean): void {
    if (this.disposed || this.evaluating) return;
    this.evaluating = true;
    try {
      const views = this.getViews();
      const career = this.currentCareer();
      const newly = views.filter((view) => view.done && career.unlocked[view.id] !== true);
      if (newly.length === 0) return;
      const unlocked = { ...career.unlocked };
      for (const view of newly) unlocked[view.id] = true;
      this.writeCareer({ ...career, unlocked });
      this.save.save('auto');
      if (!announce) return;
      for (const view of newly) this.onUnlock?.(view);
    } finally {
      this.evaluating = false;
    }
  }
}

/** Nur für Tests/Debug: Kennzahlen direkt lesen. */
export function careerMetricsFor(save: Parameters<typeof collectCareerMetrics>[0]) {
  return collectCareerMetrics(save);
}
