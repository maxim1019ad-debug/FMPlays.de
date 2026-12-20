import {
  STREET_JOB_DEFS,
  STREET_JOB_NEIGHBOR_BONUS,
  STREET_JOB_ORDER,
  STREET_JOB_TOURIST_BONUS,
  type StreetJobId,
  type StreetJobOutcome,
  type StreetJobStepDef,
} from './streetJobsData';

export type StreetJobFailReason = 'timeout' | 'wasted' | 'vehicle_destroyed';
export const STREET_JOB_FAIL_TEXTS: Readonly<Record<StreetJobFailReason, string>> = {
  timeout: 'Zeit abgelaufen',
  wasted: 'Ausgeschieden',
  vehicle_destroyed: 'Fahrzeug zerstört',
};

export type StreetJobStatus = 'open' | 'active' | 'completed' | 'failed';
export type StreetJobActualMode = 'foot' | 'car' | 'other';

export interface StreetJobSnapshot {
  x: number;
  z: number;
  mode: StreetJobActualMode;
  playerDead: boolean;
  vehicleDestroyed?: boolean;
}

export interface StreetJobChoiceOption {
  id: StreetJobOutcome;
  label: string;
  reward: number;
  note: string;
}

export type StreetJobSignal =
  | { type: 'started'; jobId: StreetJobId; message: string }
  | { type: 'step'; jobId: StreetJobId; stepIndex: number; stepTotal: number; message: string }
  | { type: 'progress'; jobId: StreetJobId; stepIndex: number; holdSec: number; holdTargetSec: number }
  | { type: 'decision'; jobId: StreetJobId; prompt: string; options: StreetJobChoiceOption[] }
  | {
      type: 'completed';
      jobId: StreetJobId;
      reward: number;
      baseReward: number;
      outcome: StreetJobOutcome | null;
      neighborBonus: number;
      touristBonus: number;
      grantTouristRecommend: boolean;
      message: string;
      dialogue: string;
    }
  | { type: 'failed'; jobId: StreetJobId; reason: StreetJobFailReason; message: string }
  | { type: 'cancelled'; jobId: StreetJobId; message: string };

export interface StreetJobRuntime {
  id: StreetJobId;
  title: string;
  giverName: string;
  stepIndex: number;
  stepTotal: number;
  stepKind: StreetJobStepDef['kind'];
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

function modeAllows(required: StreetJobStepDef['mode'], actual: StreetJobActualMode): boolean {
  if (!required || required === 'any') return true;
  if (required === 'foot') return actual === 'foot';
  if (required === 'car') return actual === 'car';
  return false;
}

/**
 * Reiner Zustandsautomat der Straßenaufträge.
 * Wiederholbar: nach Erfolg, Fehlschlag oder Abbruch darf derselbe Auftrag neu gestartet werden.
 * Bonus-Regeln: offene Nachbarschaftshilfe (+20 $) und Touristen-Empfehlung (+25 $) gelten
 * für den nächsten abgeschlossenen Straßenauftrag.
 */
export class StreetJobsCore {
  private readonly statuses = {} as Record<StreetJobId, StreetJobStatus>;
  private readonly completedCounts = {} as Record<StreetJobId, number>;
  activeId: StreetJobId | null = null;
  stepIndex = -1;
  timeLeftSec = 0;
  holdSec = 0;
  decisionOpen = false;
  lastReward = 0;
  lastOutcome: StreetJobOutcome | null = null;
  lastFailReason: StreetJobFailReason | null = null;
  neighborFavor = 0;
  touristRecommend = 0;

  constructor(
    counts?: Partial<Record<StreetJobId, number>>,
    neighborFavor = 0,
    touristRecommend = 0,
  ) {
    for (const id of STREET_JOB_ORDER) {
      this.statuses[id] = 'open';
      this.completedCounts[id] = 0;
    }
    this.reset(counts, neighborFavor, touristRecommend);
  }

  reset(
    counts?: Partial<Record<StreetJobId, number>>,
    neighborFavor = 0,
    touristRecommend = 0,
  ): void {
    for (const id of STREET_JOB_ORDER) {
      const value = counts?.[id] ?? 0;
      const count = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
      this.completedCounts[id] = count;
      this.statuses[id] = count > 0 ? 'completed' : 'open';
    }
    this.activeId = null;
    this.stepIndex = -1;
    this.timeLeftSec = 0;
    this.holdSec = 0;
    this.decisionOpen = false;
    this.lastReward = 0;
    this.lastOutcome = null;
    this.lastFailReason = null;
    this.neighborFavor = Math.max(0, Math.round(neighborFavor));
    this.touristRecommend = Math.max(0, Math.round(touristRecommend));
  }

  get isActive(): boolean {
    return this.activeId !== null;
  }

  getStatus(id: StreetJobId): StreetJobStatus {
    return this.statuses[id];
  }

  getCompletedCount(id: StreetJobId): number {
    return this.completedCounts[id];
  }

  getCompletedCounts(): Record<StreetJobId, number> {
    return { ...this.completedCounts };
  }

  getActiveDef() {
    return this.activeId ? STREET_JOB_DEFS[this.activeId] : null;
  }

  getCurrentStepIndex(): number {
    return this.stepIndex;
  }

  getCurrentStep(): StreetJobStepDef | null {
    if (!this.activeId || this.decisionOpen) return null;
    return STREET_JOB_DEFS[this.activeId].steps[this.stepIndex] ?? null;
  }

  getTarget(): { x: number; z: number; label: string; mode: StreetJobStepDef['mode'] } | null {
    const step = this.getCurrentStep();
    if (!step) return null;
    return { x: step.x, z: step.z, label: step.label, mode: step.mode };
  }

  start(id: StreetJobId, out: StreetJobSignal[] = []): boolean {
    if (this.activeId !== null) return false;
    const def = STREET_JOB_DEFS[id];
    if (!def) return false;
    this.activeId = id;
    this.statuses[id] = 'active';
    this.stepIndex = 0;
    this.timeLeftSec = def.timeLimitSec;
    this.holdSec = 0;
    this.decisionOpen = false;
    this.lastFailReason = null;
    out.push({ type: 'started', jobId: id, message: def.acceptLine });
    return true;
  }

  private fail(reason: StreetJobFailReason, out: StreetJobSignal[]): void {
    const id = this.activeId;
    if (!id) return;
    this.lastFailReason = reason;
    this.statuses[id] = 'failed';
    this.activeId = null;
    this.decisionOpen = false;
    this.stepIndex = -1;
    this.holdSec = 0;
    out.push({ type: 'failed', jobId: id, reason, message: STREET_JOB_FAIL_TEXTS[reason] });
  }

  cancelActive(out: StreetJobSignal[] = []): StreetJobId | null {
    const id = this.activeId;
    if (!id) return null;
    this.statuses[id] = (this.completedCounts[id] ?? 0) > 0 ? 'completed' : 'open';
    this.activeId = null;
    this.decisionOpen = false;
    this.stepIndex = -1;
    this.holdSec = 0;
    out.push({ type: 'cancelled', jobId: id, message: `${STREET_JOB_DEFS[id].title} abgebrochen` });
    return id;
  }

  private advance(out: StreetJobSignal[]): void {
    const id = this.activeId;
    if (!id) return;
    const def = STREET_JOB_DEFS[id];
    const next = this.stepIndex + 1;
    if (next < def.steps.length) {
      this.stepIndex = next;
      this.holdSec = 0;
      const step = def.steps[next]!;
      out.push({ type: 'step', jobId: id, stepIndex: next, stepTotal: def.steps.length, message: step.label });
      return;
    }
    if (def.wallet) {
      this.decisionOpen = true;
      this.holdSec = 0;
      out.push({
        type: 'decision',
        jobId: id,
        prompt: def.wallet.prompt,
        options: [
          {
            id: 'returned',
            label: 'Portemonnaie zurückgeben',
            reward: def.wallet.returnReward,
            note: 'Der Tourist empfiehlt dich weiter (+25 $ beim nächsten Straßenauftrag).',
          },
          {
            id: 'kept',
            label: 'Portemonnaie behalten',
            reward: def.wallet.keepReward,
            note: 'Mehr Geld – aber die Polizei bekommt Wind davon (Fahndung).',
          },
        ],
      });
      return;
    }
    this.complete(id, null, out);
  }

  private complete(id: StreetJobId, outcome: StreetJobOutcome | null, out: StreetJobSignal[]): void {
    const def = STREET_JOB_DEFS[id];
    let baseReward = def.reward;
    let dialogue = def.doneLine;
    let grantTouristRecommend = false;
    if (def.wallet && outcome) {
      baseReward = outcome === 'returned' ? def.wallet.returnReward : def.wallet.keepReward;
      dialogue = outcome === 'returned' ? def.wallet.returnLine : def.wallet.keepLine;
      grantTouristRecommend = outcome === 'returned';
    }
    const neighborBonus = this.neighborFavor > 0 ? STREET_JOB_NEIGHBOR_BONUS : 0;
    const touristBonus = this.touristRecommend > 0 ? STREET_JOB_TOURIST_BONUS : 0;
    if (neighborBonus > 0) this.neighborFavor -= 1;
    if (touristBonus > 0) this.touristRecommend -= 1;
    if (id === 'medikament') this.neighborFavor += 1;
    if (grantTouristRecommend) this.touristRecommend += 1;
    const reward = baseReward + neighborBonus + touristBonus;
    this.completedCounts[id] = (this.completedCounts[id] ?? 0) + 1;
    this.statuses[id] = 'completed';
    this.lastReward = reward;
    this.lastOutcome = outcome;
    this.activeId = null;
    this.decisionOpen = false;
    this.stepIndex = -1;
    this.holdSec = 0;
    out.push({
      type: 'completed',
      jobId: id,
      reward,
      baseReward,
      outcome,
      neighborBonus,
      touristBonus,
      grantTouristRecommend,
      message: `Straßenauftrag erledigt: ${def.title} (+$${reward})`,
      dialogue,
    });
  }

  /** Entscheidung beim Portemonnaie: zurückgeben oder behalten. */
  choose(option: StreetJobOutcome, out: StreetJobSignal[] = []): boolean {
    const id = this.activeId;
    if (!id || !this.decisionOpen) return false;
    const def = STREET_JOB_DEFS[id];
    if (!def?.wallet) return false;
    if (option !== 'returned' && option !== 'kept') return false;
    this.complete(id, option, out);
    return true;
  }

  tick(dt: number, snapshot: StreetJobSnapshot, out: StreetJobSignal[] = []): void {
    const id = this.activeId;
    if (!id) return;
    const def = STREET_JOB_DEFS[id];
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (snapshot.playerDead) {
      this.fail('wasted', out);
      return;
    }
    if (this.decisionOpen) return;
    if (def.failOnVehicleDestroyed && snapshot.mode === 'car' && snapshot.vehicleDestroyed) {
      this.fail('vehicle_destroyed', out);
      return;
    }
    this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
    if (this.timeLeftSec <= 0) {
      this.fail('timeout', out);
      return;
    }
    const step = def.steps[this.stepIndex];
    if (!step) return;
    const inRange = dist2D(snapshot.x, snapshot.z, step.x, step.z) <= step.radius;
    const modeOk = modeAllows(step.mode, snapshot.mode);
    if (!inRange || !modeOk) {
      if (step.kind === 'interact' && this.holdSec !== 0) this.holdSec = 0;
      return;
    }
    if (step.kind === 'reach') {
      this.advance(out);
      return;
    }
    const target = step.holdSec ?? 2;
    this.holdSec = Math.min(target, this.holdSec + dt);
    if (this.holdSec >= target) {
      this.advance(out);
    } else {
      out.push({
        type: 'progress',
        jobId: id,
        stepIndex: this.stepIndex,
        holdSec: this.holdSec,
        holdTargetSec: target,
      });
    }
  }

  getRuntime(): StreetJobRuntime | null {
    const id = this.activeId;
    if (!id) return null;
    const def = STREET_JOB_DEFS[id];
    const step = def.steps[this.stepIndex];
    if (!step) return null;
    return {
      id,
      title: def.title,
      giverName: def.giverName,
      stepIndex: this.stepIndex,
      stepTotal: def.steps.length,
      stepKind: step.kind,
      label: step.label,
      hint: step.hint,
      timeLeftSec: this.timeLeftSec,
      holdSec: this.holdSec,
      holdTargetSec: step.holdSec ?? 2,
      reward: def.reward,
    };
  }
}
