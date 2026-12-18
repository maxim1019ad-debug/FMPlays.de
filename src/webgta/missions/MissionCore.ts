import {
  DELIVERY_MIN_VEHICLE_HEALTH_FRAC,
  ESCAPE_REWARD,
  HEIST_REWARD,
  MISSION_DEFS,
  MISSION_FAIL_TEXTS,
  MISSION_ORDER,
  PACKAGE_CRASH_FACTOR,
  PACKAGE_START_CONDITION,
  RACE_FIELD_SIZE,
  SHADOW_FAR_GRACE_SEC,
  SHADOW_FINISH_RADIUS,
  SHADOW_HOLD_SEC,
  SHADOW_LEASH_DIST,
  SHADOW_REWARD,
  deliveryRewardForCondition,
  distance2D,
  isMissionId,
  raceRewardForPlace,
  type MissionCheckpointDef,
  type MissionDef,
  type MissionFailReason,
  type MissionId,
  type MissionState,
} from './types';

/** Momentaufnahme der Spielwelt für einen Simulationsschritt (ohne Three). */
export interface MissionSnapshot {
  x: number;
  z: number;
  wantedLevel: number;
  vehicleActive: boolean;
  /** Gesundheitsanteil des aktiven Fahrzeugs (0..1); 1, wenn kein Fahrzeug aktiv ist. */
  vehicleHealthFrac: number;
  vehicleDestroyed: boolean;
  playerDead: boolean;
  /** Schattenfahrt: Position des Zielwagens. */
  targetX?: number;
  targetZ?: number;
  /** Schattenfahrt: Zielwagen steht (Zielort erreicht oder vom Spieler gestoppt). */
  targetStopped?: boolean;
  /** Schattenfahrt: Zielwagen ist ausgeschieden (HP 0 / gerammt). */
  targetDestroyed?: boolean;
  /** Heisse Ware: Spieler sitzt im Vipera RS. */
  heistCarEntered?: boolean;
  /** Heisse Ware: Vipera RS ist zerstört. */
  heistCarDestroyed?: boolean;
}

export type MissionSignal =
  | {
      type: 'checkpoint';
      missionId: MissionId;
      checkpointIndex: number;
      checkpointTotal: number;
      timeLeftSec: number;
      message: string;
    }
  | {
      type: 'completed';
      missionId: MissionId;
      reward: number;
      message: string;
    }
  | {
      type: 'failed';
      missionId: MissionId;
      reason: MissionFailReason;
      message: string;
    };

/**
 * Reiner Missions-Zustandsautomat: drei Missionen mit den Zuständen
 * open / active / completed / failed, Timer, Checkpoints, Rennplatz, Paketzustand
 * und Fluchtbedingung. Keine Three-/DOM-Abhängigkeit – dadurch voll testbar.
 */
export class MissionCore {
  private readonly statuses: Record<MissionId, MissionState> = {
    race: 'open',
    escape: 'open',
    delivery: 'open',
    shadow: 'open',
    heist: 'open',
  };
  private readonly completedIds = new Set<MissionId>();

  activeId: MissionId | null = null;
  elapsedSec = 0;
  timeLeftSec = 0;
  checkpointIndex = 0;
  /** Platz im Rennen (1 = Erster); wird von außen gesetzt, sobald Gegner ins Ziel kommen. */
  racePlace = 1;
  packageCondition = PACKAGE_START_CONDITION;
  reachedHideout = false;
  /** Schattenfahrt: aktueller Abstand zum Zielwagen (m). */
  shadowDist = 0;
  /** Schattenfahrt: Sekunden außerhalb der 35-m-Reichweite. */
  shadowFarSec = 0;
  /** Schattenfahrt: Sekunden in Reichweite am gestoppten Zielwagen. */
  shadowHoldSec = 0;
  lastReward = 0;
  lastFailReason: MissionFailReason | null = null;

  get isActive(): boolean {
    return this.activeId !== null;
  }

  getActiveDef(): MissionDef | null {
    return this.activeId ? MISSION_DEFS[this.activeId] : null;
  }

  getStatus(id: MissionId): MissionState {
    return this.statuses[id];
  }

  isCompleted(id: MissionId): boolean {
    return this.completedIds.has(id);
  }

  getCompletedIds(): MissionId[] {
    const out: MissionId[] = [];
    for (const id of MISSION_ORDER) {
      if (this.completedIds.has(id)) out.push(id);
    }
    return out;
  }

  /**
   * Stellt den Zustand aus einem Spielstand wieder her:
   * erledigte Missionen werden zu `completed`, alle anderen zu `open`.
   * Eine eventuell laufende Mission wird verworfen (kein Mid-Mission-Restore).
   */
  reset(completed?: readonly string[]): void {
    this.completedIds.clear();
    if (completed) {
      for (const id of completed) {
        if (isMissionId(id)) this.completedIds.add(id);
      }
    }
    for (const id of MISSION_ORDER) {
      this.statuses[id] = this.completedIds.has(id) ? 'completed' : 'open';
    }
    this.activeId = null;
    this.elapsedSec = 0;
    this.timeLeftSec = 0;
    this.checkpointIndex = 0;
    this.racePlace = 1;
    this.packageCondition = PACKAGE_START_CONDITION;
    this.reachedHideout = false;
    this.shadowDist = 0;
    this.shadowFarSec = 0;
    this.shadowHoldSec = 0;
    this.lastReward = 0;
    this.lastFailReason = null;
  }

  /** Startet eine Mission, wenn gerade keine andere aktiv ist. Auch Wiederholungen sind erlaubt. */
  start(id: MissionId): boolean {
    if (this.activeId !== null) return false;
    const def = MISSION_DEFS[id];
    this.statuses[id] = 'active';
    this.activeId = id;
    this.elapsedSec = 0;
    this.timeLeftSec = def.timeLimitSec;
    this.checkpointIndex = 0;
    this.racePlace = 1;
    this.packageCondition = PACKAGE_START_CONDITION;
    this.reachedHideout = false;
    this.shadowDist = 0;
    this.shadowFarSec = 0;
    this.shadowHoldSec = 0;
    this.lastReward = 0;
    this.lastFailReason = null;
    return true;
  }

  /**
   * Stellt eine gespeicherte aktive Mission wieder her (nach „Weiter“).
   * Timer, Checkpoint, Paketzustand und Tarnort-Zustand werden übernommen.
   */
  restoreActive(
    id: MissionId,
    state: { checkpointIndex?: number; timeLeftSec?: number; packageCondition?: number },
  ): boolean {
    if (this.activeId !== null) return false;
    const def = MISSION_DEFS[id];
    this.statuses[id] = 'active';
    this.activeId = id;
    this.elapsedSec = 0;
    const savedTime = state.timeLeftSec;
    this.timeLeftSec =
      typeof savedTime === 'number' && Number.isFinite(savedTime) && savedTime > 0
        ? Math.min(savedTime, def.timeLimitSec)
        : def.timeLimitSec;
    const total = def.checkpoints.length;
    const savedIndex = Math.max(0, Math.round(state.checkpointIndex ?? 0));
    if (def.kind === 'escape') {
      this.reachedHideout = savedIndex >= 1;
      this.checkpointIndex = this.reachedHideout ? 1 : 0;
    } else {
      this.checkpointIndex = Math.min(savedIndex, total - 1);
      this.reachedHideout = false;
    }
    this.racePlace = 1;
    const condition = state.packageCondition;
    this.packageCondition =
      typeof condition === 'number' && Number.isFinite(condition)
        ? Math.max(0, Math.min(100, condition))
        : PACKAGE_START_CONDITION;
    this.shadowDist = 0;
    this.shadowFarSec = 0;
    this.shadowHoldSec = 0;
    this.lastReward = 0;
    this.lastFailReason = null;
    return true;
  }

  /** Bricht die aktive Mission ab (z. B. Spielneustart): zurück auf offen bzw. geschafft. */
  cancelActive(): MissionId | null {
    const id = this.activeId;
    if (!id) return null;
    this.statuses[id] = this.completedIds.has(id) ? 'completed' : 'open';
    this.activeId = null;
    this.checkpointIndex = 0;
    this.timeLeftSec = 0;
    this.shadowDist = 0;
    this.shadowFarSec = 0;
    this.shadowHoldSec = 0;
    return id;
  }

  /** Aktuelles Checkpoint-Ziel (für Marker und Minimap), null wenn keins. */
  getTargetCheckpoint(): MissionCheckpointDef | null {
    const id = this.activeId;
    if (!id) return null;
    const def = MISSION_DEFS[id];
    if (def.kind === 'escape' || def.kind === 'shadow' || def.kind === 'heist') {
      return def.checkpoints[0] ?? null;
    }
    if (this.checkpointIndex >= def.checkpoints.length) return null;
    return def.checkpoints[this.checkpointIndex] ?? null;
  }

  /** Paketzustand sinkt bei Unfällen (nur Nachtkurier). */
  applyCrash(damage: number): void {
    if (this.activeId !== 'delivery') return;
    if (!Number.isFinite(damage) || damage <= 0) return;
    this.packageCondition = Math.max(0, this.packageCondition - damage * PACKAGE_CRASH_FACTOR);
  }

  /** Meldet ein externes Ereignis (z. B. Verhaftung) und lässt die Mission scheitern. */
  failActive(reason: MissionFailReason, out: MissionSignal[]): boolean {
    const id = this.activeId;
    if (!id) return false;
    this.fail(id, reason, out);
    return true;
  }

  /** Ein fester Simulationsschritt. Signale werden nur bei Zustandswechsel in `out` gelegt. */
  tick(dt: number, snapshot: MissionSnapshot, out: MissionSignal[]): void {
    const id = this.activeId;
    if (!id) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const def = MISSION_DEFS[id];
    const step = dt;
    this.elapsedSec += step;
    this.timeLeftSec = Math.max(0, this.timeLeftSec - step);

    if (this.timeLeftSec <= 0) {
      this.fail(id, 'timeout', out);
      return;
    }
    // Heisse Ware scheitert nur, wenn der Vipera RS zerstört wird (unten über
    // heistCarDestroyed) – ein anderes Auto auf der Anfahrt darf die Mission nicht beenden.
    if (id !== 'heist' && snapshot.vehicleActive && snapshot.vehicleDestroyed) {
      this.fail(id, 'vehicle_destroyed', out);
      return;
    }
    if (id === 'delivery') {
      if (snapshot.vehicleActive && snapshot.vehicleHealthFrac < DELIVERY_MIN_VEHICLE_HEALTH_FRAC) {
        this.fail(id, 'vehicle_damaged', out);
        return;
      }
      if (this.packageCondition <= 0) {
        this.fail(id, 'package_destroyed', out);
        return;
      }
    }
    if (snapshot.playerDead) {
      this.fail(id, 'wasted', out);
      return;
    }

    if (id === 'shadow') {
      this.tickShadow(step, def, snapshot, out);
      return;
    }
    if (id === 'heist') {
      if (snapshot.heistCarDestroyed) {
        this.fail(id, 'vehicle_destroyed', out);
        return;
      }
      const garage = def.checkpoints[0]!;
      if (
        snapshot.heistCarEntered &&
        distance2D(snapshot.x, snapshot.z, garage.x, garage.z) <= garage.radius
      ) {
        this.complete(id, HEIST_REWARD, 'Vipera RS in der Garage abgeliefert', out);
      }
      return;
    }

    const total = def.checkpoints.length;
    if (def.kind === 'escape') {
      const hideout = def.checkpoints[0]!;
      if (!this.reachedHideout && distance2D(snapshot.x, snapshot.z, hideout.x, hideout.z) <= hideout.radius) {
        this.reachedHideout = true;
        this.checkpointIndex = 1;
        out.push({
          type: 'checkpoint',
          missionId: id,
          checkpointIndex: 1,
          checkpointTotal: total,
          timeLeftSec: this.timeLeftSec,
          message: 'Tarnort erreicht – bleib versteckt, bis die Fahndung abklingt.',
        });
      }
      if (this.reachedHideout && snapshot.wantedLevel === 0) {
        this.complete(id, ESCAPE_REWARD, 'Fahndung abgeschüttelt', out);
      }
      return;
    }

    // Rennen und Nachtkurier finden mit dem Fahrzeug statt: zu Fuß ruht der Checkpoint-Fortschritt
    // (sonst lässt sich z. B. die Lieferung mit beschädigtem Auto zu Fuß abschließen).
    if ((def.kind === 'delivery' || def.kind === 'race') && !snapshot.vehicleActive) return;

    if (this.checkpointIndex >= total) return;
    const target = def.checkpoints[this.checkpointIndex]!;
    if (distance2D(snapshot.x, snapshot.z, target.x, target.z) > target.radius) return;

    if (this.checkpointIndex === total - 1) {
      this.checkpointIndex = total;
      if (def.kind === 'race') {
        const place = Math.max(1, Math.round(this.racePlace));
        const reward = raceRewardForPlace(place);
        const suffix = reward > 0 ? `+$${reward}` : 'kein Preisgeld';
        this.complete(id, reward, `Platz ${place} von ${RACE_FIELD_SIZE} · ${suffix}`, out);
      } else {
        const condition = Math.max(0, Math.min(100, this.packageCondition));
        const reward = deliveryRewardForCondition(condition);
        this.complete(id, reward, `Paket ${Math.round(condition)} % · +$${reward}`, out);
      }
      return;
    }

    this.checkpointIndex += 1;
    const next = def.checkpoints[this.checkpointIndex]!;
    out.push({
      type: 'checkpoint',
      missionId: id,
      checkpointIndex: this.checkpointIndex,
      checkpointTotal: total,
      timeLeftSec: this.timeLeftSec,
      message: `Checkpoint ${this.checkpointIndex}/${total} · weiter zu: ${next.label}`,
    });
  }

  /** Schattenfahrt: Abstand halten, Zielwagen stoppen oder am Zielort 3 s nah bleiben. */
  private tickShadow(
    step: number,
    def: MissionDef,
    snapshot: MissionSnapshot,
    out: MissionSignal[],
  ): void {
    const id = def.id;
    const destination = def.checkpoints[0]!;
    const tx = snapshot.targetX ?? destination.x;
    const tz = snapshot.targetZ ?? destination.z;
    const dist = distance2D(snapshot.x, snapshot.z, tx, tz);
    this.shadowDist = dist;

    // Zielauto ausgeschieden (HP 0 / gerammt) → Verfolgung sofort gewonnen.
    if (snapshot.targetDestroyed) {
      this.complete(id, SHADOW_REWARD, 'Zielauto gestoppt', out);
      return;
    }

    if (snapshot.targetStopped) {
      this.shadowFarSec = 0;
      if (dist <= SHADOW_FINISH_RADIUS) {
        this.shadowHoldSec += step;
        if (this.shadowHoldSec >= SHADOW_HOLD_SEC) {
          this.complete(id, SHADOW_REWARD, 'Zielauto gestellt', out);
        }
      } else {
        this.shadowHoldSec = 0;
      }
      return;
    }

    this.shadowHoldSec = 0;
    if (dist > SHADOW_LEASH_DIST) {
      this.shadowFarSec += step;
      if (this.shadowFarSec >= SHADOW_FAR_GRACE_SEC) {
        this.fail(id, 'escaped', out);
      }
    } else if (this.shadowFarSec > 0) {
      // Wieder in Reichweite: Puffer baut sich doppelt so schnell ab.
      this.shadowFarSec = Math.max(0, this.shadowFarSec - step * 2);
    }
  }

  private complete(id: MissionId, reward: number, detail: string, out: MissionSignal[]): void {
    this.statuses[id] = 'completed';
    this.completedIds.add(id);
    this.activeId = null;
    this.timeLeftSec = 0;
    this.lastReward = reward;
    this.lastFailReason = null;
    out.push({
      type: 'completed',
      missionId: id,
      reward,
      message: `${MISSION_DEFS[id].title} – ${detail}`,
    });
  }

  private fail(id: MissionId, reason: MissionFailReason, out: MissionSignal[]): void {
    this.statuses[id] = 'failed';
    this.activeId = null;
    // Timer steht nach dem Fehlschlag still.
    this.timeLeftSec = 0;
    this.lastFailReason = reason;
    this.lastReward = 0;
    out.push({
      type: 'failed',
      missionId: id,
      reason,
      message: MISSION_FAIL_TEXTS[reason],
    });
  }
}
