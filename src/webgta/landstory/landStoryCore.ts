import { isMissionId } from '../missions/types';
import {
  LAND_MISSION_DEFS,
  LAND_MISSION_ORDER,
  getLandStepPoint,
  isLandMissionId,
  nextLandMissionId,
} from './landStoryData';
import {
  LAND_MISSION_FAIL_TEXTS,
  type LandDecisionStepDef,
  type LandMissionDef,
  type LandMissionFailReason,
  type LandMissionId,
  type LandMissionSignal,
  type LandMissionSnapshot,
  type LandMissionStatus,
  type LandStorySave,
  type LandStepDef,
  type LandStepRuntime,
} from './landStoryTypes';

export type { LandStorySave } from './landStoryTypes';

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/* ------------------------------------------------------------------ Spielstand (additiv) */

export function createDefaultLandStorySave(): LandStorySave {
  return { completed: [], decisions: {}, bestTimesSec: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Bereinigt den Landluft-Teil des Spielstands; alte Saves bekommen leere Listen. */
export function sanitizeLandStorySave(raw: unknown): LandStorySave {
  const out = createDefaultLandStorySave();
  if (!isRecord(raw)) return out;
  if (Array.isArray(raw.completed)) {
    for (const item of raw.completed) {
      if (isLandMissionId(item) && !out.completed.includes(item)) out.completed.push(item);
    }
  }
  const decisionsRaw = isRecord(raw.decisions) ? raw.decisions : {};
  const allowedKeys = new Set<string>();
  for (const id of LAND_MISSION_ORDER) {
    const dec = LAND_MISSION_DEFS[id].steps.find((step) => step.kind === 'decision')?.decision;
    if (!dec) continue;
    allowedKeys.add(dec.key);
    const value = decisionsRaw[dec.key];
    if (typeof value === 'string' && dec.options.some((option) => option.id === value)) {
      out.decisions[dec.key] = value;
    }
  }
  const timesRaw = isRecord(raw.bestTimesSec) ? raw.bestTimesSec : {};
  for (const id of LAND_MISSION_ORDER) {
    const value = timesRaw[id];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      out.bestTimesSec[id] = Math.min(86400, Math.round(value * 10) / 10);
    }
  }
  return out;
}

/** Migration: übernimmt alte Saves (fehlendes Feld) als leeren Landluft-Stand. */
export function migrateLandStorySave(raw: unknown): LandStorySave {
  return sanitizeLandStorySave(raw);
}

/** Freischaltung: erste Mission ist offen, jede weitere erst nach der vorherigen. */
export function isLandMissionUnlockedInSave(save: LandStorySave, id: LandMissionId): boolean {
  const index = LAND_MISSION_ORDER.indexOf(id);
  if (index <= 0) return index === 0;
  const previous = LAND_MISSION_ORDER[index - 1]!;
  return save.completed.includes(previous);
}

/** Nächste offene Mission (nicht abgeschlossen, freigeschaltet) oder null. */
export function getNextOpenLandMission(save: LandStorySave): LandMissionId | null {
  for (const id of LAND_MISSION_ORDER) {
    if (!save.completed.includes(id) && isLandMissionUnlockedInSave(save, id)) return id;
  }
  return null;
}

/** Fortschrittstext für Handy/Pausenmenü. */
export function getLandStoryProgressText(save: LandStorySave): string {
  const done = LAND_MISSION_ORDER.filter((id) => save.completed.includes(id)).length;
  return `${done}/${LAND_MISSION_ORDER.length} Missionen erledigt`;
}

/**
 * Reiner Zustandsautomat der Nebenstory „Landluft“.
 * Zustände: open / active / completed / failed. Schritte laufen der Reihe nach:
 * reach, interact, race, chase, collect, shoot, escape, decision.
 * Keine Three-/DOM-Abhängigkeit – dadurch vollständig testbar.
 */
export class LandStoryCore {
  private readonly statuses: Record<LandMissionId, LandMissionStatus> = this.emptyStatuses();
  private readonly completedIds = new Set<LandMissionId>();
  private decisions: Record<string, string> = {};

  activeId: LandMissionId | null = null;
  stepIndex = -1;
  elapsedSec = 0;
  timeLeftSec = 0;
  stepTimeLeftSec = 0;
  stepHasTimer = false;
  defeated = 0;
  inCombatZone = false;
  holdSec = 0;
  checkpointIndex = 0;
  collectIndex = 0;
  collectHoldSec = 0;
  farSec = 0;
  finishHoldSec = 0;
  decisionOpen = false;
  lastRewardCash = 0;
  lastBonusCash = 0;
  lastFailReason: LandMissionFailReason | null = null;

  private emptyStatuses(): Record<LandMissionId, LandMissionStatus> {
    const out = {} as Record<LandMissionId, LandMissionStatus>;
    for (const id of LAND_MISSION_ORDER) out[id] = 'open';
    return out;
  }

  get isActive(): boolean {
    return this.activeId !== null;
  }

  getActiveDef(): LandMissionDef | null {
    return this.activeId ? LAND_MISSION_DEFS[this.activeId] : null;
  }

  getStatus(id: LandMissionId): LandMissionStatus {
    return this.statuses[id];
  }

  isCompleted(id: LandMissionId): boolean {
    return this.completedIds.has(id);
  }

  getCompletedIds(): LandMissionId[] {
    return LAND_MISSION_ORDER.filter((id) => this.completedIds.has(id));
  }

  getDecisions(): Record<string, string> {
    return { ...this.decisions };
  }

  /** Freischaltung anhand des aktuellen Fortschritts (im Automaten). */
  isUnlocked(id: LandMissionId): boolean {
    const index = LAND_MISSION_ORDER.indexOf(id);
    if (index <= 0) return index === 0;
    return this.completedIds.has(LAND_MISSION_ORDER[index - 1]!);
  }

  /** Stellt den Zustand aus dem Spielstand wieder her (laufende Mission wird verworfen). */
  reset(save?: Partial<LandStorySave>): void {
    this.completedIds.clear();
    if (save?.completed) {
      for (const id of save.completed) {
        if (isLandMissionId(id)) this.completedIds.add(id);
      }
    }
    for (const id of LAND_MISSION_ORDER) {
      this.statuses[id] = this.completedIds.has(id) ? 'completed' : 'open';
    }
    this.clearActive();
    this.decisions = {};
    if (save?.decisions) {
      for (const [key, value] of Object.entries(save.decisions)) {
        if (typeof value === 'string') this.decisions[key] = value;
      }
    }
    this.lastRewardCash = 0;
    this.lastBonusCash = 0;
    this.lastFailReason = null;
  }

  private clearActive(): void {
    this.activeId = null;
    this.stepIndex = -1;
    this.elapsedSec = 0;
    this.timeLeftSec = 0;
    this.stepTimeLeftSec = 0;
    this.stepHasTimer = false;
    this.defeated = 0;
    this.inCombatZone = false;
    this.holdSec = 0;
    this.checkpointIndex = 0;
    this.collectIndex = 0;
    this.collectHoldSec = 0;
    this.farSec = 0;
    this.finishHoldSec = 0;
    this.decisionOpen = false;
  }

  /** Startet eine freigeschaltete Mission (Wiederholungen sind erlaubt). */
  start(id: LandMissionId, out: LandMissionSignal[] = []): boolean {
    if (this.activeId !== null) return false;
    if (!this.isUnlocked(id)) return false;
    const def = LAND_MISSION_DEFS[id];
    this.statuses[id] = 'active';
    this.activeId = id;
    this.elapsedSec = 0;
    this.timeLeftSec = def.timeLimitSec;
    this.lastRewardCash = 0;
    this.lastBonusCash = 0;
    this.lastFailReason = null;
    this.stepIndex = -1;
    out.push({
      type: 'started',
      missionId: id,
      stepIndex: 0,
      stepTotal: def.steps.length,
      timeLeftSec: this.timeLeftSec,
      message: def.briefing,
    });
    this.enterStep(0, out);
    return true;
  }

  /** Bricht die aktive Mission ab (zurück auf offen bzw. geschafft). */
  cancelActive(): LandMissionId | null {
    const id = this.activeId;
    if (!id) return null;
    this.statuses[id] = this.completedIds.has(id) ? 'completed' : 'open';
    this.clearActive();
    return id;
  }

  /** Meldet einen ausgeschalteten Gegner (nur während eines shoot-Schritts). */
  reportKill(out: LandMissionSignal[] = []): boolean {
    const def = this.getActiveDef();
    if (!def || this.decisionOpen) return false;
    const step = def.steps[this.stepIndex];
    if (!step || step.kind !== 'shoot') return false;
    const total = Math.max(1, step.enemies ?? 1);
    if (this.defeated >= total) return false;
    this.defeated += 1;
    if (this.defeated >= total) {
      this.advanceStep(out);
    } else {
      out.push({
        type: 'progress',
        missionId: def.id,
        message: `Gegner ausgeschaltet: ${this.defeated}/${total}`,
      });
    }
    return true;
  }

  /** Entscheidung wählen (nur bei einem decision-Schritt). */
  choose(optionId: string, out: LandMissionSignal[] = []): boolean {
    const def = this.getActiveDef();
    if (!def || !this.decisionOpen) return false;
    const step = def.steps[this.stepIndex];
    if (!step || step.kind !== 'decision' || !step.decision) return false;
    const decision: LandDecisionStepDef = step.decision;
    const option = decision.options.find((entry) => entry.id === optionId);
    if (!option) return false;
    this.decisions[decision.key] = optionId;
    this.lastBonusCash += Math.max(0, option.bonusCash ?? 0);
    this.decisionOpen = false;
    out.push({
      type: 'decisionMade',
      missionId: def.id,
      key: decision.key,
      optionId,
      consequence: option.consequence,
      message: option.consequence,
    });
    if (typeof option.nextStep === 'number' && option.nextStep !== this.stepIndex + 1) {
      this.enterStep(option.nextStep, out);
    } else {
      this.advanceStep(out);
    }
    return true;
  }

  /** Fester Simulationsschritt. Signale werden nur bei Zustandswechsel in `out` gelegt. */
  tick(dt: number, snapshot: LandMissionSnapshot, out: LandMissionSignal[]): void {
    const id = this.activeId;
    if (!id) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.decisionOpen) return;
    const def = LAND_MISSION_DEFS[id];
    const step = def.steps[this.stepIndex];
    if (!step) return;

    this.elapsedSec += dt;
    this.timeLeftSec = Math.max(0, this.timeLeftSec - dt);
    if (this.stepHasTimer) {
      this.stepTimeLeftSec = Math.max(0, this.stepTimeLeftSec - dt);
    }

    if (snapshot.playerDead) {
      this.fail(id, 'wasted', out);
      return;
    }
    if (snapshot.busted) {
      this.fail(id, 'busted', out);
      return;
    }
    if (snapshot.vehicleDestroyed && snapshot.mode !== 'foot') {
      this.fail(id, 'vehicle_destroyed', out);
      return;
    }
    if (this.timeLeftSec <= 0) {
      this.fail(id, 'timeout', out);
      return;
    }
    if (this.stepHasTimer && this.stepTimeLeftSec <= 0) {
      this.fail(id, 'timeout', out);
      return;
    }

    const modeOk = this.modeOk(step, snapshot);
    const targetX = step.x ?? 0;
    const targetZ = step.z ?? 0;

    switch (step.kind) {
      case 'reach':
      case 'escape': {
        if (!modeOk) return;
        if (dist2D(snapshot.x, snapshot.z, targetX, targetZ) <= (step.radius ?? 6)) {
          this.advanceStep(out);
        }
        return;
      }
      case 'interact': {
        if (!modeOk || dist2D(snapshot.x, snapshot.z, targetX, targetZ) > (step.radius ?? 6)) {
          this.holdSec = 0;
          return;
        }
        this.holdSec += dt;
        if (this.holdSec >= (step.holdSec ?? 3)) {
          this.advanceStep(out);
        }
        return;
      }
      case 'collect': {
        if (!modeOk) return;
        const points = step.points ?? [];
        if (this.collectIndex >= points.length) {
          this.advanceStep(out);
          return;
        }
        const point = points[this.collectIndex]!;
        if (dist2D(snapshot.x, snapshot.z, point.x, point.z) > point.radius) {
          this.collectHoldSec = 0;
          return;
        }
        if (point.holdSec > 0) {
          this.collectHoldSec += dt;
          if (this.collectHoldSec < point.holdSec) return;
        }
        this.collectHoldSec = 0;
        this.collectIndex += 1;
        if (this.collectIndex >= points.length) {
          this.advanceStep(out);
          return;
        }
        const next = points[this.collectIndex]!;
        out.push({
          type: 'progress',
          missionId: id,
          message: `${step.label}: ${this.collectIndex}/${points.length} erledigt · weiter zu: ${next.label}`,
        });
        return;
      }
      case 'shoot': {
        this.inCombatZone = modeOk && dist2D(snapshot.x, snapshot.z, targetX, targetZ) <= (step.radius ?? 20);
        return;
      }
      case 'chase': {
        const chase = step.chase;
        if (!chase || !modeOk) return;
        const tx = snapshot.targetX ?? chase.destX;
        const tz = snapshot.targetZ ?? chase.destZ;
        const dist = dist2D(snapshot.x, snapshot.z, tx, tz);
        if (snapshot.targetDestroyed) {
          this.advanceStep(out);
          return;
        }
        if (snapshot.targetStopped) {
          this.farSec = 0;
          if (dist <= chase.finishRadius) {
            this.finishHoldSec += dt;
            if (this.finishHoldSec >= chase.finishHoldSec) this.advanceStep(out);
          } else {
            this.finishHoldSec = 0;
          }
          return;
        }
        this.finishHoldSec = 0;
        if (dist > chase.leashDist) {
          this.farSec += dt;
          if (this.farSec >= chase.farGraceSec) {
            this.fail(id, 'target_escaped', out);
          }
        } else if (this.farSec > 0) {
          this.farSec = Math.max(0, this.farSec - dt * 2);
        }
        return;
      }
      case 'race': {
        if (!modeOk) return;
        const checkpoints = step.checkpoints ?? [];
        if (this.checkpointIndex >= checkpoints.length) {
          this.advanceStep(out);
          return;
        }
        const cp = checkpoints[this.checkpointIndex]!;
        if (dist2D(snapshot.x, snapshot.z, cp.x, cp.z) > cp.radius) return;
        this.checkpointIndex += 1;
        if (this.checkpointIndex >= checkpoints.length) {
          this.advanceStep(out);
          return;
        }
        const next = checkpoints[this.checkpointIndex]!;
        out.push({
          type: 'step',
          missionId: id,
          stepIndex: this.stepIndex,
          stepTotal: def.steps.length,
          timeLeftSec: this.stepTimeLeftSec,
          message: `Checkpoint ${this.checkpointIndex}/${checkpoints.length} · weiter zu: ${next.label}`,
          stepKind: step.kind,
        });
        return;
      }
      case 'decision':
        return;
      default:
        return;
    }
  }

  private modeOk(step: LandStepDef, snapshot: LandMissionSnapshot): boolean {
    const mode = step.mode ?? 'any';
    if (mode === 'any') return true;
    return snapshot.mode === mode;
  }

  /** Aktuelles Schritt-Ziel (für Navi/Marker), null bei Entscheidung. */
  getStepPoint(): { x: number; z: number; label: string } | null {
    const step = this.getCurrentStep();
    if (!step) return null;
    if (step.kind === 'collect') {
      const point = step.points?.[this.collectIndex];
      return point ? { x: point.x, z: point.z, label: point.label } : null;
    }
    if (step.kind === 'race' && step.checkpoints && step.checkpoints.length > 0) {
      const cp = step.checkpoints[this.checkpointIndex] ?? step.checkpoints[step.checkpoints.length - 1]!;
      return { x: cp.x, z: cp.z, label: cp.label };
    }
    return getLandStepPoint(step);
  }

  getCurrentStep(): LandStepDef | null {
    const def = this.getActiveDef();
    if (!def) return null;
    return def.steps[this.stepIndex] ?? null;
  }

  getRuntime(): LandStepRuntime | null {
    const def = this.getActiveDef();
    if (!def) return null;
    const step = def.steps[this.stepIndex];
    if (!step) return null;
    const enemies = step.kind === 'shoot' ? Math.max(1, step.enemies ?? 1) : 0;
    const waveSize = step.kind === 'shoot' ? Math.max(1, step.waveSize ?? enemies) : 0;
    const waves = waveSize > 0 ? Math.ceil(enemies / waveSize) : 0;
    const wave = step.kind === 'shoot' ? Math.min(waves, Math.floor(this.defeated / waveSize) + 1) : 0;
    const checkpoints = step.checkpoints ?? [];
    const points = step.points ?? [];
    const currentPoint = points[this.collectIndex];
    return {
      stepIndex: this.stepIndex,
      stepTotal: def.steps.length,
      stepKind: step.kind,
      label: step.label,
      hint: step.hint,
      defeated: this.defeated,
      enemies,
      wave,
      waves,
      waveSize,
      inCombatZone: this.inCombatZone,
      holdSec: this.holdSec,
      holdTargetSec: step.holdSec ?? (step.kind === 'interact' ? 3 : 0),
      checkpointIndex: this.checkpointIndex,
      checkpointTotal: checkpoints.length,
      collectIndex: this.collectIndex,
      collectTotal: points.length,
      collectHoldSec: this.collectHoldSec,
      collectHoldTargetSec: currentPoint?.holdSec ?? 0,
      stepTimeLeftSec: this.stepHasTimer ? this.stepTimeLeftSec : 0,
      farSec: this.farSec,
      finishHoldSec: this.finishHoldSec,
      decisionKey: step.decision?.key ?? null,
      decisionPrompt: step.decision?.prompt ?? null,
      decisionOptions: step.decision?.options ?? null,
    };
  }

  private enterStep(index: number, out: LandMissionSignal[]): void {
    const id = this.activeId;
    if (!id) return;
    const def = LAND_MISSION_DEFS[id];
    if (index >= def.steps.length) {
      this.complete(id, out);
      return;
    }
    this.stepIndex = index;
    this.defeated = 0;
    this.inCombatZone = false;
    this.holdSec = 0;
    this.checkpointIndex = 0;
    this.collectIndex = 0;
    this.collectHoldSec = 0;
    this.farSec = 0;
    this.finishHoldSec = 0;
    this.decisionOpen = false;
    const step = def.steps[index]!;
    const timed = step.kind === 'race' || step.kind === 'collect';
    this.stepHasTimer = timed && typeof step.timeLimitSec === 'number';
    this.stepTimeLeftSec = this.stepHasTimer ? (step.timeLimitSec ?? 0) : 0;
    if (step.kind === 'decision' && step.decision) {
      this.decisionOpen = true;
      out.push({
        type: 'decision',
        missionId: id,
        stepIndex: index,
        key: step.decision.key,
        prompt: step.decision.prompt,
        options: step.decision.options,
      });
      return;
    }
    out.push({
      type: 'step',
      missionId: id,
      stepIndex: index,
      stepTotal: def.steps.length,
      timeLeftSec: this.stepHasTimer ? this.stepTimeLeftSec : this.timeLeftSec,
      message: step.hint,
      stepKind: step.kind,
    });
  }

  private advanceStep(out: LandMissionSignal[]): void {
    this.enterStep(this.stepIndex + 1, out);
  }

  private complete(id: LandMissionId, out: LandMissionSignal[]): void {
    const def = LAND_MISSION_DEFS[id];
    this.statuses[id] = 'completed';
    this.completedIds.add(id);
    this.activeId = null;
    this.stepIndex = -1;
    this.timeLeftSec = 0;
    this.stepTimeLeftSec = 0;
    this.stepHasTimer = false;
    this.decisionOpen = false;
    const totalCash = def.reward.cash + this.lastBonusCash;
    this.lastRewardCash = totalCash;
    this.lastFailReason = null;
    out.push({
      type: 'completed',
      missionId: id,
      rewardCash: totalCash,
      message: `${def.title} – geschafft! Belohnung: $${totalCash}`,
      reward: { ...def.reward, cash: totalCash },
    });
  }

  private fail(id: LandMissionId, reason: LandMissionFailReason, out: LandMissionSignal[]): void {
    this.statuses[id] = 'failed';
    this.activeId = null;
    this.stepIndex = -1;
    this.timeLeftSec = 0;
    this.stepTimeLeftSec = 0;
    this.stepHasTimer = false;
    this.decisionOpen = false;
    this.lastFailReason = reason;
    this.lastRewardCash = 0;
    out.push({
      type: 'failed',
      missionId: id,
      reason,
      message: LAND_MISSION_FAIL_TEXTS[reason],
    });
  }
}

/** IDs, die in diesem Spielstand als nächstes offen sind (für Handy/Karte). */
export function getLandStoryOverview(save: LandStorySave): {
  id: LandMissionId;
  title: string;
  tagline: string;
  status: 'completed' | 'open' | 'locked';
  isNext: boolean;
}[] {
  const next = getNextOpenLandMission(save);
  return LAND_MISSION_ORDER.map((id) => {
    const def = LAND_MISSION_DEFS[id];
    const status = save.completed.includes(id)
      ? 'completed'
      : isLandMissionUnlockedInSave(save, id)
        ? 'open'
        : 'locked';
    return { id, title: def.title, tagline: def.tagline, status, isNext: id === next };
  });
}

/** Nachfolge-Mission nach Abschluss (für Meldungen/Handy). */
export function getUnlockedAfter(id: LandMissionId): LandMissionId | null {
  return nextLandMissionId(id);
}

/** Wird für Tests gebraucht: gültige MissionId-Prüfung inklusive Haupt-Missionen. */
export function isKnownMissionOrLand(value: string): boolean {
  return isLandMissionId(value) || isMissionId(value);
}

/** Punktziel eines Schritts (Export für Runtime/Tests). */
export function getLandStepTarget(step: LandStepDef): { x: number; z: number; label: string } | null {
  return getLandStepPoint(step);
}
