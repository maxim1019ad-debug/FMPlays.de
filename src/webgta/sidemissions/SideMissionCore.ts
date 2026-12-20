import {
  SIDE_MISSION_DEFS,
  SIDE_MISSION_ORDER,
  isSideMissionId,
  type SideMissionDef,
  type SideMissionId,
  type SideMissionStepDef,
} from './sideMissionsData';

export type SideMissionFailReason = 'timeout' | 'wasted' | 'vehicle_destroyed' | 'cargo_lost' | 'caught';
export const SIDE_MISSION_FAIL_TEXTS: Readonly<Record<SideMissionFailReason, string>> = {
  timeout: 'Zeit abgelaufen',
  wasted: 'Ausgeschieden',
  vehicle_destroyed: 'Fahrzeug zerstört',
  cargo_lost: 'Ladung verloren',
  caught: 'Erwischt',
};

export type SideMissionStatus = 'open' | 'active' | 'completed' | 'failed' | 'cooldown';
export type SideMissionActualMode = 'foot' | 'car' | 'boat' | 'air' | 'train';

export interface SideMissionSnapshot {
  x: number;
  z: number;
  mode: SideMissionActualMode;
  playerDead: boolean;
  vehicleDestroyed?: boolean;
}

export type SideMissionSignal =
  | {
      type: 'started';
      missionId: SideMissionId;
      stepIndex: number;
      stepTotal: number;
      timeLeftSec: number;
      message: string;
    }
  | {
      type: 'step';
      missionId: SideMissionId;
      stepIndex: number;
      stepTotal: number;
      stepKind: SideMissionStepDef['kind'];
      timeLeftSec: number;
      message: string;
    }
  | {
      type: 'progress';
      missionId: SideMissionId;
      stepIndex: number;
      holdSec: number;
      holdTargetSec: number;
    }
  | {
      type: 'completed';
      missionId: SideMissionId;
      reward: number;
      message: string;
      dialogue: string;
    }
  | {
      type: 'failed';
      missionId: SideMissionId;
      reason: SideMissionFailReason;
      message: string;
    }
  | {
      type: 'cancelled';
      missionId: SideMissionId;
      message: string;
    };

export interface SideMissionRuntime {
  id: SideMissionId;
  title: string;
  stepIndex: number;
  stepTotal: number;
  stepKind: SideMissionStepDef['kind'];
  label: string;
  hint: string;
  timeLeftSec: number;
  holdSec: number;
  holdTargetSec: number;
  reward: number;
}

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Reiner Zustandsautomat der Nebenmissionen.
 * Wiederholbar: nach Erfolg, Fehlschlag oder Abbruch darf dieselbe Mission neu gestartet werden.
 */
export class SideMissionCore {
  private readonly statuses = {} as Record<SideMissionId, SideMissionStatus>;
  private readonly completedCounts = {} as Record<SideMissionId, number>;
  private lastCompletedDay: Partial<Record<SideMissionId, number>> = {};
  activeId: SideMissionId | null = null;
  stepIndex = -1;
  timeLeftSec = 0;
  holdSec = 0;
  lastReward = 0;
  lastFailReason: SideMissionFailReason | null = null;
  /** Aktueller Spieltag (für die Pause nach ein paar Spieltagen). */
  currentDay = 1;
  /** Sekunden, die der Spieler in einer geschützten Ladungsphase außerhalb des Fahrzeugs ist. */
  cargoOffSec = 0;

  constructor(
    counts?: Partial<Record<SideMissionId, number>>,
    lastCompletedDay?: Partial<Record<SideMissionId, number>>,
  ) {
    for (const id of SIDE_MISSION_ORDER) {
      this.statuses[id] = 'open';
      this.completedCounts[id] = 0;
    }
    this.reset(counts, lastCompletedDay);
  }

  get isActive(): boolean {
    return this.activeId !== null;
  }

  reset(
    counts?: Partial<Record<SideMissionId, number>> | readonly string[],
    lastCompletedDay?: Partial<Record<SideMissionId, number>>,
  ): void {
    for (const id of SIDE_MISSION_ORDER) {
      this.completedCounts[id] = 0;
    }
    this.lastCompletedDay = {};
    if (lastCompletedDay && typeof lastCompletedDay === 'object') {
      for (const id of SIDE_MISSION_ORDER) {
        const value = lastCompletedDay[id];
        if (typeof value === 'number' && Number.isFinite(value) && value >= 1) {
          this.lastCompletedDay[id] = Math.min(100000, Math.round(value));
        }
      }
    }
    if (Array.isArray(counts)) {
      for (const id of counts) {
        if (isSideMissionId(id)) this.completedCounts[id] = 1;
      }
    } else if (counts && typeof counts === 'object') {
      for (const id of SIDE_MISSION_ORDER) {
        const value = (counts as Partial<Record<SideMissionId, number>>)[id];
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
          this.completedCounts[id] = Math.min(100000, Math.round(value));
        }
      }
    }
    for (const id of SIDE_MISSION_ORDER) {
      this.statuses[id] = this.completedCounts[id] > 0 ? 'completed' : 'open';
    }
    this.activeId = null;
    this.stepIndex = -1;
    this.timeLeftSec = 0;
    this.holdSec = 0;
    this.lastReward = 0;
    this.lastFailReason = null;
    this.cargoOffSec = 0;
  }

  setDay(day: number): void {
    if (Number.isFinite(day)) this.currentDay = Math.max(1, Math.round(day));
  }

  getLastCompletedDays(): Partial<Record<SideMissionId, number>> {
    return { ...this.lastCompletedDay };
  }

  /** Verbleibende Spieltage Pause (0 = startbar). */
  getCooldownLeft(id: SideMissionId): number {
    const cooldown = SIDE_MISSION_DEFS[id]?.cooldownDays ?? 0;
    if (cooldown <= 0) return 0;
    const lastDay = this.lastCompletedDay[id];
    if (typeof lastDay !== 'number' || lastDay <= 0) return 0;
    return Math.max(0, lastDay + cooldown - this.currentDay);
  }

  getStatus(id: SideMissionId): SideMissionStatus {
    if (this.activeId !== id && this.getCooldownLeft(id) > 0) return 'cooldown';
    return this.statuses[id];
  }

  isCompleted(id: SideMissionId): boolean {
    return this.completedCounts[id] > 0;
  }

  getCompletedCount(id: SideMissionId): number {
    return this.completedCounts[id];
  }

  getCompletedCounts(): Record<SideMissionId, number> {
    return { ...this.completedCounts };
  }

  getActiveDef(): SideMissionDef | null {
    return this.activeId ? SIDE_MISSION_DEFS[this.activeId] : null;
  }

  /** Startet eine Mission (auch Wiederholungen). */
  start(id: SideMissionId, out: SideMissionSignal[] = []): boolean {
    if (this.activeId !== null) return false;
    const def = SIDE_MISSION_DEFS[id];
    if (!def) return false;
    if (this.getCooldownLeft(id) > 0) return false;
    this.statuses[id] = 'active';
    this.activeId = id;
    this.stepIndex = -1;
    this.timeLeftSec = def.timeLimitSec;
    this.holdSec = 0;
    this.lastReward = 0;
    this.lastFailReason = null;
    this.cargoOffSec = 0;
    out.push({
      type: 'started',
      missionId: id,
      stepIndex: 0,
      stepTotal: def.steps.length,
      timeLeftSec: this.timeLeftSec,
      message: def.startLine,
    });
    this.enterStep(0, out);
    return true;
  }

  cancelActive(out: SideMissionSignal[] = []): SideMissionId | null {
    const id = this.activeId;
    if (!id) return null;
    this.statuses[id] = this.completedCounts[id] > 0 ? 'completed' : 'open';
    this.activeId = null;
    this.stepIndex = -1;
    this.timeLeftSec = 0;
    this.holdSec = 0;
    out.push({ type: 'cancelled', missionId: id, message: 'Nebenmission abgebrochen' });
    return id;
  }

  getCurrentStep(): SideMissionStepDef | null {
    const def = this.getActiveDef();
    if (!def) return null;
    return def.steps[this.stepIndex] ?? null;
  }

  getCurrentStepIndex(): number {
    return this.stepIndex;
  }

  getTarget(): { x: number; z: number; label: string; radius: number } | null {
    const step = this.getCurrentStep();
    if (!step) return null;
    return { x: step.x, z: step.z, label: step.label, radius: step.radius };
  }

  getRuntime(): SideMissionRuntime | null {
    const def = this.getActiveDef();
    const step = this.getCurrentStep();
    if (!def || !step) return null;
    return {
      id: def.id,
      title: def.title,
      stepIndex: this.stepIndex,
      stepTotal: def.steps.length,
      stepKind: step.kind,
      label: step.label,
      hint: step.hint,
      timeLeftSec: Math.max(0, this.timeLeftSec),
      holdSec: this.holdSec,
      holdTargetSec: step.kind === 'interact' ? (step.holdSec ?? 2) : 0,
      reward: def.reward,
    };
  }

  tick(dt: number, snapshot: SideMissionSnapshot, out: SideMissionSignal[] = []): void {
    const id = this.activeId;
    if (!id) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const def = SIDE_MISSION_DEFS[id];
    const step = def.steps[this.stepIndex];
    if (!step) return;

    this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
    if (this.timeLeftSec <= 0) {
      this.fail(id, 'timeout', out);
      return;
    }
    if (snapshot.playerDead) {
      this.fail(id, 'wasted', out);
      return;
    }
    if (step.mode === 'car' && snapshot.vehicleDestroyed) {
      this.fail(id, 'vehicle_destroyed', out);
      return;
    }
    // Wilde Punkte (z. B. Wilderer): zu nah herangekommen = erwischt.
    if (
      def.avoid &&
      dist2D(snapshot.x, snapshot.z, def.avoid.x, def.avoid.z) <= def.avoid.radius
    ) {
      this.fail(id, 'caught', out);
      return;
    }
    // Ladung (z. B. Holz): zu lange außerhalb des Fahrzeugs = Ladung verloren.
    if (def.cargoGraceSec != null) {
      const fromStep = def.cargoFromStep ?? 1;
      if (this.stepIndex >= fromStep) {
        if (snapshot.mode === 'car') {
          this.cargoOffSec = 0;
        } else {
          this.cargoOffSec += dt;
          if (this.cargoOffSec > def.cargoGraceSec) {
            this.fail(id, 'cargo_lost', out);
            return;
          }
        }
      } else {
        this.cargoOffSec = 0;
      }
    }
    if (!this.modeOk(step, snapshot)) {
      this.holdSec = 0;
      return;
    }
    const dist = dist2D(snapshot.x, snapshot.z, step.x, step.z);
    if (step.kind === 'reach' || step.kind === 'checkpoint') {
      this.holdSec = 0;
      if (dist <= step.radius) this.advanceStep(out);
      return;
    }
    // interact: im Radius bleiben, bis die Haltezeit erreicht ist.
    if (dist > step.radius) {
      this.holdSec = 0;
      return;
    }
    const target = step.holdSec ?? 2;
    this.holdSec += dt;
    out.push({
      type: 'progress',
      missionId: id,
      stepIndex: this.stepIndex,
      holdSec: this.holdSec,
      holdTargetSec: target,
    });
    if (this.holdSec >= target) this.advanceStep(out);
  }

  private modeOk(step: SideMissionStepDef, snapshot: SideMissionSnapshot): boolean {
    const mode = step.mode ?? 'any';
    if (mode === 'any') return true;
    return snapshot.mode === mode;
  }

  private enterStep(index: number, out: SideMissionSignal[]): void {
    const id = this.activeId;
    if (!id) return;
    const def = SIDE_MISSION_DEFS[id];
    if (index >= def.steps.length) {
      this.complete(id, out);
      return;
    }
    this.stepIndex = index;
    this.holdSec = 0;
    this.cargoOffSec = 0;
    const step = def.steps[index]!;
    out.push({
      type: 'step',
      missionId: id,
      stepIndex: index,
      stepTotal: def.steps.length,
      stepKind: step.kind,
      timeLeftSec: this.timeLeftSec,
      message: step.hint,
    });
  }

  private advanceStep(out: SideMissionSignal[]): void {
    this.enterStep(this.stepIndex + 1, out);
  }

  private complete(id: SideMissionId, out: SideMissionSignal[]): void {
    const def = SIDE_MISSION_DEFS[id];
    this.statuses[id] = 'completed';
    this.completedCounts[id] = Math.min(100000, (this.completedCounts[id] ?? 0) + 1);
    this.activeId = null;
    this.stepIndex = -1;
    this.timeLeftSec = 0;
    this.holdSec = 0;
    this.lastReward = def.reward;
    this.lastFailReason = null;
    if ((def.cooldownDays ?? 0) > 0) {
      this.lastCompletedDay[id] = this.currentDay;
    }
    out.push({
      type: 'completed',
      missionId: id,
      reward: def.reward,
      message: `${def.title} – geschafft! Belohnung: $${def.reward}`,
      dialogue: def.doneLine,
    });
  }

  private fail(id: SideMissionId, reason: SideMissionFailReason, out: SideMissionSignal[]): void {
    this.statuses[id] = 'failed';
    this.activeId = null;
    this.stepIndex = -1;
    this.timeLeftSec = 0;
    this.holdSec = 0;
    this.lastReward = 0;
    this.lastFailReason = reason;
    out.push({
      type: 'failed',
      missionId: id,
      reason,
      message: SIDE_MISSION_FAIL_TEXTS[reason],
    });
  }
}
