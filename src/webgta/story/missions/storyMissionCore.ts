import {
  STORY_MISSION_DEFS,
  STORY_MISSION_ORDER,
  getStoryStepPoint,
  isStoryMissionId,
} from './storyMissionsData';
import {
  STORY_MISSION_FAIL_TEXTS,
  type StoryDecisionStepDef,
  type StoryMissionDef,
  type StoryMissionFailReason,
  type StoryMissionId,
  type StoryMissionSignal,
  type StoryMissionSnapshot,
  type StoryMissionStatus,
  type StoryStepDef,
  type StoryStepRuntime,
} from './storyMissionTypes';

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Reiner Zustandsautomat der Story-Missionen (Kapitel 4–6).
 * Zustände: open / active / completed / failed. Schritte laufen der Reihe nach:
 * reach, stealth, interact, shoot (Gegnerwellen), chase, race, escape, decision.
 * Keine Three-/DOM-Abhängigkeit – dadurch vollständig testbar.
 */
export class StoryMissionCore {
  private readonly statuses: Record<StoryMissionId, StoryMissionStatus> = this.emptyStatuses();
  private readonly completedIds = new Set<StoryMissionId>();
  private decisions: Record<string, string> = {};

  activeId: StoryMissionId | null = null;
  stepIndex = -1;
  elapsedSec = 0;
  timeLeftSec = 0;
  stepTimeLeftSec = 0;
  stepHasTimer = false;
  defeated = 0;
  inCombatZone = false;
  holdSec = 0;
  checkpointIndex = 0;
  farSec = 0;
  finishHoldSec = 0;
  decisionOpen = false;
  lastRewardCash = 0;
  lastFailReason: StoryMissionFailReason | null = null;

  private emptyStatuses(): Record<StoryMissionId, StoryMissionStatus> {
    const out = {} as Record<StoryMissionId, StoryMissionStatus>;
    for (const id of STORY_MISSION_ORDER) out[id] = 'open';
    return out;
  }

  get isActive(): boolean {
    return this.activeId !== null;
  }

  getActiveDef(): StoryMissionDef | null {
    return this.activeId ? STORY_MISSION_DEFS[this.activeId] : null;
  }

  getStatus(id: StoryMissionId): StoryMissionStatus {
    return this.statuses[id];
  }

  isCompleted(id: StoryMissionId): boolean {
    return this.completedIds.has(id);
  }

  getCompletedIds(): StoryMissionId[] {
    return STORY_MISSION_ORDER.filter((id) => this.completedIds.has(id));
  }

  getDecisions(): Record<string, string> {
    return { ...this.decisions };
  }

  /** Stellt den Zustand aus dem Spielstand wieder her (laufende Mission wird verworfen). */
  reset(completed?: readonly string[]): void {
    this.completedIds.clear();
    if (completed) {
      for (const id of completed) {
        if (isStoryMissionId(id)) this.completedIds.add(id);
      }
    }
    for (const id of STORY_MISSION_ORDER) {
      this.statuses[id] = this.completedIds.has(id) ? 'completed' : 'open';
    }
    this.clearActive();
    this.decisions = {};
    this.lastRewardCash = 0;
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
    this.farSec = 0;
    this.finishHoldSec = 0;
    this.decisionOpen = false;
  }

  /** Startet eine Mission (auch Wiederholungen sind erlaubt). */
  start(id: StoryMissionId, out: StoryMissionSignal[] = []): boolean {
    if (this.activeId !== null) return false;
    const def = STORY_MISSION_DEFS[id];
    this.statuses[id] = 'active';
    this.activeId = id;
    this.elapsedSec = 0;
    this.timeLeftSec = def.timeLimitSec;
    this.lastRewardCash = 0;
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
  cancelActive(): StoryMissionId | null {
    const id = this.activeId;
    if (!id) return null;
    this.statuses[id] = this.completedIds.has(id) ? 'completed' : 'open';
    this.clearActive();
    return id;
  }

  /** Meldet einen ausgeschalteten Gegner (nur während eines shoot-Schritts). */
  reportKill(out: StoryMissionSignal[] = []): boolean {
    const def = this.getActiveDef();
    if (!def || this.decisionOpen) return false;
    const step = def.steps[this.stepIndex];
    if (!step || step.kind !== 'shoot') return false;
    const total = Math.max(1, step.enemies ?? 1);
    if (this.defeated >= total) return false;
    this.defeated += 1;
    if (this.defeated >= total) {
      this.advanceStep(out);
    }
    return true;
  }

  /** Entscheidung wählen (nur bei einem decision-Schritt). */
  choose(optionId: string, out: StoryMissionSignal[] = []): boolean {
    const def = this.getActiveDef();
    if (!def || !this.decisionOpen) return false;
    const step = def.steps[this.stepIndex];
    if (!step || step.kind !== 'decision' || !step.decision) return false;
    const decision: StoryDecisionStepDef = step.decision;
    const option = decision.options.find((entry) => entry.id === optionId);
    if (!option) return false;
    this.decisions[decision.key] = optionId;
    this.decisionOpen = false;
    out.push({
      type: 'decisionMade',
      missionId: def.id,
      key: decision.key,
      optionId,
      consequence: option.consequence,
      message: option.consequence,
    });
    this.advanceStep(out);
    return true;
  }

  /** Fester Simulationsschritt. Signale werden nur bei Zustandswechsel in `out` gelegt. */
  tick(dt: number, snapshot: StoryMissionSnapshot, out: StoryMissionSignal[]): void {
    const id = this.activeId;
    if (!id) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.decisionOpen) return;
    const def = STORY_MISSION_DEFS[id];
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
      case 'stealth': {
        if (snapshot.wantedLevel > (step.maxWanted ?? 0)) {
          this.fail(id, 'detected', out);
          return;
        }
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

  private modeOk(step: StoryStepDef, snapshot: StoryMissionSnapshot): boolean {
    const mode = step.mode ?? 'any';
    if (mode === 'any') return true;
    return snapshot.mode === mode;
  }

  /** Aktuelles Schritt-Ziel (für Navi/Marker), null bei Entscheidung. */
  getStepPoint(): { x: number; z: number; label: string } | null {
    const step = this.getCurrentStep();
    return step ? getStoryStepPoint(step) : null;
  }

  getCurrentStep(): StoryStepDef | null {
    const def = this.getActiveDef();
    if (!def) return null;
    return def.steps[this.stepIndex] ?? null;
  }

  getRuntime(): StoryStepRuntime | null {
    const def = this.getActiveDef();
    if (!def) return null;
    const step = def.steps[this.stepIndex];
    if (!step) return null;
    const enemies = step.kind === 'shoot' ? Math.max(1, step.enemies ?? 1) : 0;
    const waveSize = step.kind === 'shoot' ? Math.max(1, step.waveSize ?? enemies) : 0;
    const waves = waveSize > 0 ? Math.ceil(enemies / waveSize) : 0;
    const wave = step.kind === 'shoot' ? Math.min(waves, Math.floor(this.defeated / waveSize) + 1) : 0;
    const checkpoints = step.checkpoints ?? [];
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
      stepTimeLeftSec: this.stepHasTimer ? this.stepTimeLeftSec : 0,
      farSec: this.farSec,
      finishHoldSec: this.finishHoldSec,
      decisionKey: step.decision?.key ?? null,
      decisionPrompt: step.decision?.prompt ?? null,
      decisionOptions: step.decision?.options ?? null,
    };
  }

  private enterStep(index: number, out: StoryMissionSignal[]): void {
    const id = this.activeId;
    if (!id) return;
    const def = STORY_MISSION_DEFS[id];
    if (index >= def.steps.length) {
      this.complete(id, out);
      return;
    }
    this.stepIndex = index;
    this.defeated = 0;
    this.inCombatZone = false;
    this.holdSec = 0;
    this.checkpointIndex = 0;
    this.farSec = 0;
    this.finishHoldSec = 0;
    this.decisionOpen = false;
    const step = def.steps[index]!;
    this.stepHasTimer = step.kind === 'race' && typeof step.timeLimitSec === 'number';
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

  private advanceStep(out: StoryMissionSignal[]): void {
    this.enterStep(this.stepIndex + 1, out);
  }

  private complete(id: StoryMissionId, out: StoryMissionSignal[]): void {
    const def = STORY_MISSION_DEFS[id];
    this.statuses[id] = 'completed';
    this.completedIds.add(id);
    this.activeId = null;
    this.stepIndex = -1;
    this.timeLeftSec = 0;
    this.stepTimeLeftSec = 0;
    this.stepHasTimer = false;
    this.decisionOpen = false;
    this.lastRewardCash = def.reward.cash;
    this.lastFailReason = null;
    out.push({
      type: 'completed',
      missionId: id,
      rewardCash: def.reward.cash,
      message: `${def.title} – geschafft! Belohnung: $${def.reward.cash}`,
      reward: def.reward,
    });
  }

  private fail(id: StoryMissionId, reason: StoryMissionFailReason, out: StoryMissionSignal[]): void {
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
      message: STORY_MISSION_FAIL_TEXTS[reason],
    });
  }
}
