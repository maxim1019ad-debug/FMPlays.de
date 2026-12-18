import {
  BURGLARY_ALARM_HEAT,
  BURGLARY_LOOT_HOLD_SEC,
  BURGLARY_REWARD,
  BURGLARY_SNEAK_HOLD_SEC,
  BURGLARY_SPOTS,
  BURGLARY_STEALTH_BONUS,
  BURGLARY_SUSPICION_SEC,
  COURIER_DEPOT,
  COURIER_PACKAGE_BASE,
  COURIER_PACKAGE_TIME_BONUS,
  COURIER_PICKUP_HOLD_SEC,
  COURIER_STOPS,
  HEIST_ALARM_HEAT,
  HEIST_HANDOVER_HOLD_SEC,
  HEIST_LOOT_HOLD_SEC,
  HEIST_PICKUP_HOLD_SEC,
  HEIST_PLAN_HOLD_SEC,
  HEIST_REWARD,
  HEIST_SPOTS,
  HEIST_STAGES,
  HEIST_UNLOCK_VEHICLE,
  JOB_DEFS,
  JOB_FAIL_TEXTS,
  JOB_ORDER,
  RACE_COUNTDOWN_SEC,
  RACE_DEFS,
  RACE_FIELD_SIZE,
  TAXI_CHAIN_BONUS,
  TAXI_PICKUP_HOLD_SEC,
  TAXI_RIDE_BASE,
  TAXI_RIDE_COUNT,
  TAXI_RIDES,
  TAXI_STOP_SPEED,
  TOW_CAR_SPOT,
  TOW_HOOK_HOLD_SEC,
  TOW_SHOP_SPOT,
  TOW_STOP_SPEED,
  createDefaultJobsSave,
  formatJobTime,
  isJobId,
  isRaceJob,
  raceRewardForPlace,
  sanitizeJobsSave,
  taxiTip,
  type JobActiveSave,
  type JobFailReason,
  type JobId,
  type JobStatus,
  type JobStopDef,
  type JobsSaveData,
} from './jobTypes.ts';

/** Momentaufnahme der Spielwelt für einen Job-Simulationsschritt (ohne Three). */
export interface JobTickContext {
  x: number;
  z: number;
  speed: number;
  vehicleActive: boolean;
  /** Spieler sitzt im für den Job nötigen Fahrzeug (Taxi/Kurier/Abschlepp/Rennwagen). */
  inJobVehicle: boolean;
  vehicleDestroyed: boolean;
  playerDead: boolean;
  wantedLevel: number;
  isNight: boolean;
  crouching: boolean;
  /** Platz im Rennen (1 = Erster); von außen gesetzt, während Gegner ins Ziel kommen. */
  racePlace: number;
  /** Heist: Spieler sitzt im Fluchtauto. */
  heistCarEntered: boolean;
  /** Heist: Fluchtauto ist zerstört. */
  heistCarDestroyed: boolean;
}

export type JobSignal =
  | { type: 'objective'; jobId: JobId; message: string }
  | { type: 'progress'; jobId: JobId; message: string }
  | { type: 'alarm'; jobId: JobId; heat: number; message: string }
  | {
      type: 'completed';
      jobId: JobId;
      reward: number;
      message: string;
      raceTimeSec?: number;
      newBest?: boolean;
      unlockedVehicle?: string;
    }
  | { type: 'failed'; jobId: JobId; reason: JobFailReason; message: string };

export interface JobActiveInfo {
  id: JobId;
  stage: string;
  step: number;
  timeLeftSec: number;
  earned: number;
  holdSec: number;
  alarmTriggered: boolean;
  raceCountdown: number;
  raceElapsedSec: number;
  racePlace: number;
  target: JobStopDef | null;
  message: string;
  /** Fortschritt 0..1 für HUD/Handy (grob). */
  progressFrac: number;
}

interface ActiveState {
  id: JobId;
  stage: string;
  step: number;
  timeLeftSec: number;
  earned: number;
  holdSec: number;
  suspicionSec: number;
  alarmTriggered: boolean;
  raceCountdown: number;
  raceElapsedSec: number;
  racePlace: number;
  racePlacedAt?: number;
  stageTimeLimitSec: number;
}

const DEFAULT_STAGES: Readonly<Record<JobId, string>> = {
  taxi: 'pickup',
  courier: 'pickup',
  tow: 'hookup',
  burglary: 'sneak',
  'race-city': 'countdown',
  'race-harbor': 'countdown',
  'race-kiez': 'countdown',
  'heist-neon': 'getaway',
};

function validStages(id: JobId): readonly string[] {
  if (id === 'taxi') return ['pickup', 'dropoff'];
  if (id === 'courier') return ['pickup', 'deliver'];
  if (id === 'tow') return ['hookup', 'deliver'];
  if (id === 'burglary') return ['sneak', 'loot', 'escape'];
  if (isRaceJob(id)) return ['countdown', 'running'];
  return HEIST_STAGES;
}

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Reiner Zustandsautomat für alle Nebenjobs, Rennen und den Neon-Bank-Heist.
 * Keine Three-/DOM-Abhängigkeit – dadurch vollständig testbar.
 */
export class JobEngine {
  private active: ActiveState | null = null;
  private completedCounts: Record<string, number> = {};
  private bestTimes: Record<string, number> = {};
  lastReward = 0;
  lastFailReason: JobFailReason | null = null;

  get isActive(): boolean {
    return this.active !== null;
  }

  get activeId(): JobId | null {
    return this.active?.id ?? null;
  }

  getStatus(id: JobId): JobStatus {
    if (this.active?.id === id) return 'active';
    return (this.completedCounts[id] ?? 0) > 0 ? 'completed' : 'open';
  }

  getCompletedCount(id: JobId): number {
    return this.completedCounts[id] ?? 0;
  }

  getBestTime(id: JobId): number | null {
    const value = this.bestTimes[id];
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  }

  /** Setzt den Zustand aus dem Spielstand zurück. */
  reset(): void {
    this.active = null;
    this.completedCounts = {};
    this.bestTimes = {};
    this.lastReward = 0;
    this.lastFailReason = null;
  }

  /** Lädt gespeicherten Fortschritt (erledigte Jobs, Bestzeiten, ggf. aktive Mission). */
  restore(raw: unknown): void {
    const data = sanitizeJobsSave(raw);
    this.reset();
    this.completedCounts = { ...data.completed };
    this.bestTimes = { ...data.bestTimes };
    if (data.active) this.restoreActive(data.active);
  }

  private restoreActive(saved: JobActiveSave): void {
    const id = saved.id;
    const def = JOB_DEFS[id];
    const stages = validStages(id);
    let stage = stages.includes(saved.stage) ? saved.stage : DEFAULT_STAGES[id];
    if (isRaceJob(id)) {
      // Rennen starten nach dem Laden neu an der Startampel; die Bestzeit bleibt erhalten.
      stage = 'countdown';
      this.active = {
        id,
        stage,
        step: 0,
        timeLeftSec:
          saved.timeLeftSec > 0 && saved.timeLeftSec <= def.timeLimitSec ? saved.timeLeftSec : def.timeLimitSec,
        earned: 0,
        holdSec: 0,
        suspicionSec: 0,
        alarmTriggered: false,
        raceCountdown: RACE_COUNTDOWN_SEC,
        raceElapsedSec: 0,
        racePlace: 1,
        stageTimeLimitSec: def.timeLimitSec,
      };
      return;
    }
    const maxStep =
      id === 'taxi' ? TAXI_RIDE_COUNT - 1 : id === 'courier' ? COURIER_STOPS.length - 1 : 99;
    this.active = {
      id,
      stage,
      step: Math.max(0, Math.min(maxStep, saved.step)),
      timeLeftSec: saved.timeLeftSec > 0 ? Math.min(def.timeLimitSec, saved.timeLeftSec) : def.timeLimitSec,
      earned: saved.earned,
      holdSec: 0,
      suspicionSec: 0,
      alarmTriggered: saved.alarmTriggered,
      raceCountdown: 0,
      raceElapsedSec: 0,
      racePlace: 1,
      stageTimeLimitSec: id === 'taxi' ? TAXI_RIDES[0]!.timeLimitSec : def.timeLimitSec,
    };
  }

  /** Für den Spielstand: erledigte Jobs, Bestzeiten und aktive Mission. */
  serialize(): JobsSaveData {
    const out = createDefaultJobsSave();
    out.completed = { ...this.completedCounts };
    out.bestTimes = { ...this.bestTimes };
    const a = this.active;
    if (a) {
      out.active = {
        id: a.id,
        stage: a.stage,
        step: a.step,
        timeLeftSec: Math.round(a.timeLeftSec * 10) / 10,
        earned: Math.round(a.earned),
        alarmTriggered: a.alarmTriggered,
        raceElapsedSec: Math.round(a.raceElapsedSec * 100) / 100,
      };
    }
    return out;
  }

  /**
   * Startet einen Job. Der Einbruch geht nur nachts; sonst ist kein Start möglich.
   * Gibt false zurück, wenn schon ein Job läuft oder die Bedingung fehlt.
   */
  start(id: JobId, options: { isNight?: boolean } = {}): boolean {
    if (this.active) return false;
    const def = JOB_DEFS[id];
    if (id === 'burglary' && options.isNight !== true) return false;
    const stage = DEFAULT_STAGES[id];
    const isRace = isRaceJob(id);
    this.active = {
      id,
      stage,
      step: 0,
      timeLeftSec: isRace ? def.timeLimitSec : def.timeLimitSec,
      earned: 0,
      holdSec: 0,
      suspicionSec: 0,
      alarmTriggered: false,
      raceCountdown: isRace ? RACE_COUNTDOWN_SEC : 0,
      raceElapsedSec: 0,
      racePlace: 1,
      stageTimeLimitSec: id === 'taxi' ? TAXI_RIDES[0]!.timeLimitSec : def.timeLimitSec,
    };
    this.lastReward = 0;
    this.lastFailReason = null;
    return true;
  }

  /** Bricht den aktiven Job ab (ohne Belohnung, ohne Fehlschlag-Statistik). */
  cancel(): JobId | null {
    const id = this.active?.id ?? null;
    this.active = null;
    return id;
  }

  /** Aktuelles Ziel für Marker und Navi. */
  getTarget(): JobStopDef | null {
    const a = this.active;
    if (!a) return null;
    switch (a.id) {
      case 'taxi': {
        const ride = TAXI_RIDES[a.step];
        if (!ride) return null;
        return a.stage === 'dropoff' ? ride.drop : ride.pickup;
      }
      case 'courier':
        return a.stage === 'deliver' ? (COURIER_STOPS[a.step] ?? null) : COURIER_DEPOT;
      case 'tow':
        return a.stage === 'hookup' ? TOW_CAR_SPOT : TOW_SHOP_SPOT;
      case 'burglary':
        if (a.stage === 'escape') return BURGLARY_SPOTS.fence;
        return BURGLARY_SPOTS.door;
      case 'race-city':
      case 'race-harbor':
      case 'race-kiez': {
        const def = RACE_DEFS[a.id];
        return def?.checkpoints[a.step] ?? null;
      }
      case 'heist-neon':
        switch (a.stage) {
          case 'getaway':
            return HEIST_SPOTS.getawayCar;
          case 'disguise':
            return HEIST_SPOTS.disguise;
          case 'tool':
            return HEIST_SPOTS.tool;
          case 'plan':
          case 'loot':
            return HEIST_SPOTS.bank;
          case 'escape':
          case 'handover':
            return HEIST_SPOTS.handover;
          default:
            return null;
        }
    }
  }

  /** Ziel-Texthinweis für HUD/Handy. */
  getTargetLabel(): string {
    const a = this.active;
    if (!a) return '';
    if (a.id === 'heist-neon' && a.stage === 'getaway') {
      return 'Fluchtauto: Parkplatz Amselgasse';
    }
    return this.getTarget()?.label ?? '';
  }

  getMessage(): string {
    const a = this.active;
    if (!a) return '';
    const def = JOB_DEFS[a.id];
    switch (a.id) {
      case 'taxi': {
        const ride = TAXI_RIDES[a.step];
        if (!ride) return def.briefing;
        return a.stage === 'pickup'
          ? `Fahrt ${a.step + 1}/${TAXI_RIDE_COUNT}: Fahrgast einsammeln (${ride.pickup.label}) – anhalten`
          : `Fahrt ${a.step + 1}/${TAXI_RIDE_COUNT}: Fahrgast zu ${ride.drop.label} bringen`;
      }
      case 'courier': {
        if (a.stage === 'pickup') {
          return `Paket ${a.step + 1}/${COURIER_STOPS.length} am Kurierdepot abholen`;
        }
        const stop = COURIER_STOPS[a.step];
        return `Paket ${a.step + 1}/${COURIER_STOPS.length} ausliefern: ${stop?.label ?? 'Ziel'}`;
      }
      case 'tow':
        return a.stage === 'hookup'
          ? 'Zum liegengebliebenen Auto fahren und anhalten (2 s)'
          : 'Auto zur Schrauberei Kalle bringen';
      case 'burglary':
        if (a.stage === 'sneak') return 'Geduckt (C/Strg) zur Hintertür des 24/7 Späti schleichen';
        if (a.stage === 'loot') return 'Beute nehmen – geduckt bleiben, sonst Alarm';
        return a.alarmTriggered
          ? 'Alarm! Mit der Beute zum Hehlertreff fliehen'
          : 'Mit der Beute unauffällig zum Hehlertreff';
      case 'race-city':
      case 'race-harbor':
      case 'race-kiez': {
        if (a.stage === 'countdown') return `Startampel: ${Math.max(1, Math.ceil(a.raceCountdown))} …`;
        const cp = RACE_DEFS[a.id]?.checkpoints ?? [];
        return `Checkpoint ${Math.min(a.step + 1, cp.length)}/${cp.length} · ${cp[a.step]?.label ?? 'Ziel'}`;
      }
      case 'heist-neon':
        switch (a.stage) {
          case 'getaway':
            return 'Vorbereitung: Fluchtauto am Parkplatz holen und zur Neon-Bank fahren';
          case 'disguise':
            return 'Verkleidung am Café Palmenhof abholen';
          case 'tool':
            return 'Werkzeug bei Schrauberei Kalle holen';
          case 'plan':
            return 'Planung am Ort: 3 s an der Neon-Bank warten';
          case 'loot':
            return 'Alarm! Beute nehmen – 4 s am Tresor bleiben';
          case 'escape':
            return 'Flucht mit der Beute zur Übergabe in der Lagunenbucht';
          case 'handover':
            return 'Beute übergeben – 2 s am Kontakt warten';
        }
    }
    return def.briefing;
  }

  getActiveInfo(): JobActiveInfo | null {
    const a = this.active;
    if (!a) return null;
    let total = 1;
    let progress = 0;
    if (a.id === 'taxi') {
      total = TAXI_RIDE_COUNT;
      progress = (a.step + (a.stage === 'dropoff' ? 0.5 : 0)) / total;
    } else if (a.id === 'courier') {
      total = COURIER_STOPS.length;
      progress = (a.step + (a.stage === 'deliver' ? 0.5 : 0)) / total;
    } else if (isRaceJob(a.id)) {
      const cps = RACE_DEFS[a.id]?.checkpoints.length ?? 1;
      progress = a.step / cps;
    } else if (a.id === 'heist-neon') {
      total = HEIST_STAGES.length;
      const index = HEIST_STAGES.indexOf(a.stage as (typeof HEIST_STAGES)[number]);
      progress = Math.max(0, index) / total;
    } else if (a.id === 'burglary') {
      total = 3;
      progress = (a.stage === 'sneak' ? 0 : a.stage === 'loot' ? 1 : 2) / total;
    } else {
      total = 2;
      progress = a.stage === 'hookup' ? 0 : 0.5;
    }
    return {
      id: a.id,
      stage: a.stage,
      step: a.step,
      timeLeftSec: a.id === 'taxi' && a.stage === 'pickup' ? 0 : Math.max(0, a.timeLeftSec),
      earned: a.earned,
      holdSec: a.holdSec,
      alarmTriggered: a.alarmTriggered,
      raceCountdown: a.raceCountdown,
      raceElapsedSec: a.raceElapsedSec,
      racePlace: a.racePlace,
      target: this.getTarget(),
      message: this.getMessage(),
      progressFrac: Math.max(0, Math.min(1, progress)),
    };
  }

  /** Ein fester Simulationsschritt. Signale werden nur bei Zustandswechsel in `out` gelegt. */
  tick(dt: number, ctx: JobTickContext, out: JobSignal[]): void {
    const a = this.active;
    if (!a) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const id = a.id;
    const def = JOB_DEFS[id];

    if (ctx.playerDead) {
      this.fail(id, 'wasted', out);
      return;
    }
    if (isRaceJob(id)) {
      this.tickRace(a, dt, ctx, out);
      return;
    }
    if (id === 'heist-neon') {
      this.tickHeist(a, dt, ctx, out);
      return;
    }
    if (!ctx.inJobVehicle && (id === 'taxi' || id === 'courier' || id === 'tow')) {
      this.fail(id, 'vehicle_left', out);
      return;
    }
    if (ctx.inJobVehicle && ctx.vehicleDestroyed) {
      this.fail(id, 'vehicle_destroyed', out);
      return;
    }
    // Fahndung als Fehlschlag: bei normalen Jobs reicht jede Fahndungsstufe,
    // beim Einbruch erst, wenn die Polizei vor der Flucht konkret jagt.
    if (id !== 'burglary' && ctx.wantedLevel >= 1) {
      this.fail(id, 'wanted', out);
      return;
    }
    if (id === 'burglary' && a.stage !== 'escape' && ctx.wantedLevel >= 2) {
      this.fail(id, 'wanted', out);
      return;
    }

    switch (id) {
      case 'taxi':
        this.tickTaxi(a, dt, ctx, out);
        break;
      case 'courier':
        this.tickCourier(a, dt, ctx, def.timeLimitSec, out);
        break;
      case 'tow':
        this.tickTow(a, dt, ctx, out);
        break;
      case 'burglary':
        this.tickBurglary(a, dt, ctx, out);
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------ Taxi */

  private tickTaxi(a: ActiveState, dt: number, ctx: JobTickContext, out: JobSignal[]): void {
    const ride = TAXI_RIDES[a.step];
    if (!ride) {
      this.fail('taxi', 'timeout', out);
      return;
    }
    if (a.stage === 'pickup') {
      const stop = ride.pickup;
      const near = dist2(ctx.x, ctx.z, stop.x, stop.z) <= stop.radius;
      if (near && Math.abs(ctx.speed) <= TAXI_STOP_SPEED) {
        a.holdSec += dt;
        if (a.holdSec >= TAXI_PICKUP_HOLD_SEC) {
          a.stage = 'dropoff';
          a.holdSec = 0;
          a.timeLeftSec = ride.timeLimitSec;
          out.push({
            type: 'objective',
            jobId: 'taxi',
            message: `Fahrgast eingestiegen – zu ${ride.drop.label} (Trinkgeld bei schneller Fahrt)`,
          });
        }
      } else {
        a.holdSec = 0;
      }
      return;
    }
    // dropoff
    a.timeLeftSec = Math.max(0, a.timeLeftSec - dt);
    if (a.timeLeftSec <= 0) {
      this.fail('taxi', 'timeout', out);
      return;
    }
    const drop = ride.drop;
    if (dist2(ctx.x, ctx.z, drop.x, drop.z) <= drop.radius) {
      const tip = taxiTip(a.timeLeftSec, ride.timeLimitSec);
      const reward = TAXI_RIDE_BASE + tip;
      a.earned += reward;
      const done = a.step + 1;
      a.holdSec = 0;
      if (done >= TAXI_RIDE_COUNT) {
        this.complete(
          'taxi',
          a.earned + TAXI_CHAIN_BONUS,
          `${done} Fahrten · +$${reward}${tip > 0 ? ` (Trinkgeld $${tip})` : ''} · Kettenbonus +$${TAXI_CHAIN_BONUS}`,
          out,
        );
      } else {
        a.step = done;
        a.stage = 'pickup';
        a.timeLeftSec = 0;
        out.push({
          type: 'progress',
          jobId: 'taxi',
          message: `Fahrt ${done}/${TAXI_RIDE_COUNT} geschafft (+$${reward}${tip > 0 ? `, Trinkgeld $${tip}` : ''}). Nächster Fahrgast wartet.`,
        });
      }
    }
  }

  /* ------------------------------------------------------------ Kurier */

  private tickCourier(
    a: ActiveState,
    dt: number,
    ctx: JobTickContext,
    totalTime: number,
    out: JobSignal[],
  ): void {
    a.timeLeftSec = Math.max(0, a.timeLeftSec - dt);
    if (a.timeLeftSec <= 0) {
      this.fail('courier', 'timeout', out);
      return;
    }
    if (a.stage === 'pickup') {
      if (dist2(ctx.x, ctx.z, COURIER_DEPOT.x, COURIER_DEPOT.z) <= COURIER_DEPOT.radius) {
        a.holdSec += dt;
        if (a.holdSec >= COURIER_PICKUP_HOLD_SEC) {
          a.holdSec = 0;
          a.stage = 'deliver';
          const stop = COURIER_STOPS[a.step];
          out.push({
            type: 'objective',
            jobId: 'courier',
            message: `Paket ${a.step + 1}/${COURIER_STOPS.length} geladen – ausliefern: ${stop?.label ?? 'Ziel'}`,
          });
        }
      } else {
        a.holdSec = 0;
      }
      return;
    }
    const stop = COURIER_STOPS[a.step];
    if (!stop) {
      this.complete('courier', a.earned, 'Alle Pakete ausgeliefert', out);
      return;
    }
    if (dist2(ctx.x, ctx.z, stop.x, stop.z) <= stop.radius) {
      const frac = totalTime > 0 ? Math.max(0, Math.min(1, a.timeLeftSec / totalTime)) : 0;
      const reward = COURIER_PACKAGE_BASE + Math.round(frac * COURIER_PACKAGE_TIME_BONUS);
      a.earned += reward;
      a.step += 1;
      a.holdSec = 0;
      if (a.step >= COURIER_STOPS.length) {
        this.complete('courier', a.earned, `${COURIER_STOPS.length} Pakete ausgeliefert`, out);
      } else {
        a.stage = 'pickup';
        out.push({
          type: 'progress',
          jobId: 'courier',
          message: `Paket geliefert (+$${reward}). Nächstes Paket am Depot holen.`,
        });
      }
    }
  }

  /* ------------------------------------------------------------ Abschleppdienst */

  private tickTow(a: ActiveState, dt: number, ctx: JobTickContext, out: JobSignal[]): void {
    a.timeLeftSec = Math.max(0, a.timeLeftSec - dt);
    if (a.timeLeftSec <= 0) {
      this.fail('tow', 'timeout', out);
      return;
    }
    if (a.stage === 'hookup') {
      const near = dist2(ctx.x, ctx.z, TOW_CAR_SPOT.x, TOW_CAR_SPOT.z) <= TOW_CAR_SPOT.radius;
      if (near && Math.abs(ctx.speed) <= TOW_STOP_SPEED) {
        a.holdSec += dt;
        if (a.holdSec >= TOW_HOOK_HOLD_SEC) {
          a.holdSec = 0;
          a.stage = 'deliver';
          out.push({
            type: 'objective',
            jobId: 'tow',
            message: 'Auto angekuppelt – jetzt zur Schrauberei Kalle in Eisenkai fahren',
          });
        }
      } else {
        a.holdSec = 0;
      }
      return;
    }
    if (dist2(ctx.x, ctx.z, TOW_SHOP_SPOT.x, TOW_SHOP_SPOT.z) <= TOW_SHOP_SPOT.radius) {
      this.complete('tow', JOB_DEFS.tow.reward, 'Auto bei Schrauberei Kalle abgeliefert', out);
    }
  }

  /* ------------------------------------------------------------ Einbruch */

  private tickBurglary(a: ActiveState, dt: number, ctx: JobTickContext, out: JobSignal[]): void {
    a.timeLeftSec = Math.max(0, a.timeLeftSec - dt);
    if (a.timeLeftSec <= 0) {
      this.fail('burglary', 'timeout', out);
      return;
    }
    if (a.stage === 'escape') {
      const fence = BURGLARY_SPOTS.fence;
      if (dist2(ctx.x, ctx.z, fence.x, fence.z) <= fence.radius) {
        const bonus = a.alarmTriggered ? 0 : BURGLARY_STEALTH_BONUS;
        this.complete(
          'burglary',
          BURGLARY_REWARD + bonus,
          bonus > 0 ? `Unbemerkt entkommen · inkl. $${bonus} Tarnbonus` : 'Mit der Beute entkommen',
          out,
        );
      }
      return;
    }
    if (ctx.vehicleActive) {
      a.holdSec = 0;
      return;
    }
    const door = BURGLARY_SPOTS.door;
    if (dist2(ctx.x, ctx.z, door.x, door.z) > door.radius) {
      a.holdSec = Math.max(0, a.holdSec - dt * 2);
      a.suspicionSec = Math.max(0, a.suspicionSec - dt);
      return;
    }
    const raiseAlarm = (): void => {
      if (a.alarmTriggered) return;
      a.alarmTriggered = true;
      out.push({
        type: 'alarm',
        jobId: 'burglary',
        heat: BURGLARY_ALARM_HEAT,
        message: 'Alarm ausgelöst! Die Polizei ist unterwegs – schnell weg!',
      });
    };
    if (!ctx.crouching) {
      a.suspicionSec += dt;
      if (a.suspicionSec >= BURGLARY_SUSPICION_SEC) raiseAlarm();
    } else {
      a.suspicionSec = Math.max(0, a.suspicionSec - dt * 0.5);
    }
    if (a.stage === 'sneak') {
      if (ctx.crouching) a.holdSec += dt;
      if (a.holdSec >= BURGLARY_SNEAK_HOLD_SEC) {
        a.holdSec = 0;
        a.stage = 'loot';
        out.push({
          type: 'objective',
          jobId: 'burglary',
          message: 'Hintertür offen – Beute nehmen (geduckt bleiben, sonst Alarm)',
        });
      }
      return;
    }
    // loot
    a.holdSec += dt * (ctx.crouching ? 1 : 0.6);
    if (a.holdSec >= BURGLARY_LOOT_HOLD_SEC) {
      a.holdSec = 0;
      a.stage = 'escape';
      out.push({
        type: 'objective',
        jobId: 'burglary',
        message: a.alarmTriggered
          ? 'Beute gesichert – Alarm läuft! Fliehe zum Hehlertreff Amselgasse'
          : 'Beute gesichert – unauffällig zum Hehlertreff Amselgasse',
      });
    }
  }

  /* ------------------------------------------------------------ Rennen */

  private tickRace(a: ActiveState, dt: number, ctx: JobTickContext, out: JobSignal[]): void {
    const id = a.id;
    const def = JOB_DEFS[id];
    const race = RACE_DEFS[id];
    if (!race) {
      this.fail(id, 'timeout', out);
      return;
    }
    if (ctx.wantedLevel >= 1) {
      this.fail(id, 'wanted', out);
      return;
    }
    if (a.stage === 'countdown') {
      a.raceCountdown = Math.max(0, a.raceCountdown - dt);
      if (a.raceCountdown <= 0) {
        a.stage = 'running';
        a.raceElapsedSec = 0;
        a.timeLeftSec = def.timeLimitSec;
        out.push({ type: 'objective', jobId: id, message: 'GO! Rennen läuft – ab durch die Checkpoints!' });
      }
      return;
    }
    if (ctx.inJobVehicle && ctx.vehicleDestroyed) {
      this.fail(id, 'vehicle_destroyed', out);
      return;
    }
    a.raceElapsedSec += dt;
    a.racePlace = Math.max(1, Math.round(ctx.racePlace));
    a.timeLeftSec = Math.max(0, def.timeLimitSec - a.raceElapsedSec);
    if (a.timeLeftSec <= 0) {
      this.fail(id, 'timeout', out);
      return;
    }
    if (!ctx.vehicleActive) return;
    const target = race.checkpoints[a.step];
    if (!target) return;
    if (dist2(ctx.x, ctx.z, target.x, target.z) > target.radius) return;
    a.step += 1;
    if (a.step >= race.checkpoints.length) {
      const place = Math.max(1, Math.min(RACE_FIELD_SIZE, a.racePlace));
      const reward = raceRewardForPlace(id, place);
      const time = Math.round(a.raceElapsedSec * 100) / 100;
      const previous = this.getBestTime(id);
      const newBest = previous === null || time < previous;
      if (newBest) this.bestTimes[id] = time;
      const bestText = newBest
        ? `Neue Bestzeit ${formatJobTime(time)}`
        : `Bestzeit ${formatJobTime(previous ?? time)}`;
      const rewardText = reward > 0 ? `+$${reward}` : 'kein Preisgeld';
      this.complete(id, reward, `Platz ${place} von ${RACE_FIELD_SIZE} · ${formatJobTime(time)} · ${rewardText} · ${bestText}`, out, {
        raceTimeSec: time,
        newBest,
      });
      return;
    }
    out.push({
      type: 'progress',
      jobId: id,
      message: `Checkpoint ${a.step}/${race.checkpoints.length} · weiter zu: ${race.checkpoints[a.step]?.label ?? 'Ziel'}`,
    });
  }

  /* ------------------------------------------------------------ Heist Neon-Bank */

  private tickHeist(a: ActiveState, dt: number, ctx: JobTickContext, out: JobSignal[]): void {
    a.timeLeftSec = Math.max(0, a.timeLeftSec - dt);
    if (a.timeLeftSec <= 0) {
      this.fail('heist-neon', 'timeout', out);
      return;
    }
    if (ctx.heistCarDestroyed) {
      this.fail('heist-neon', 'vehicle_destroyed', out);
      return;
    }
    const prep = a.stage === 'getaway' || a.stage === 'disguise' || a.stage === 'tool' || a.stage === 'plan';
    if (prep && ctx.wantedLevel >= 2) {
      this.fail('heist-neon', 'wanted', out);
      return;
    }
    switch (a.stage) {
      case 'getaway': {
        // Fluchtauto holen (einsteigen) und zur Bank bringen.
        if (!ctx.heistCarEntered) {
          a.holdSec = 0;
          return;
        }
        if (dist2(ctx.x, ctx.z, HEIST_SPOTS.bank.x, HEIST_SPOTS.bank.z) <= HEIST_SPOTS.bank.radius) {
          a.holdSec = 0;
          a.stage = 'disguise';
          out.push({
            type: 'objective',
            jobId: 'heist-neon',
            message: 'Fluchtauto steht an der Bank. Verkleidung am Café Palmenhof abholen.',
          });
        }
        return;
      }
      case 'disguise': {
        const spot = HEIST_SPOTS.disguise;
        if (dist2(ctx.x, ctx.z, spot.x, spot.z) <= spot.radius) {
          a.holdSec += dt;
          if (a.holdSec >= HEIST_PICKUP_HOLD_SEC) {
            a.holdSec = 0;
            a.stage = 'tool';
            out.push({
              type: 'objective',
              jobId: 'heist-neon',
              message: 'Verkleidung sitzt. Werkzeug bei Schrauberei Kalle holen.',
            });
          }
        } else {
          a.holdSec = 0;
        }
        return;
      }
      case 'tool': {
        const spot = HEIST_SPOTS.tool;
        if (dist2(ctx.x, ctx.z, spot.x, spot.z) <= spot.radius) {
          a.holdSec += dt;
          if (a.holdSec >= HEIST_PICKUP_HOLD_SEC) {
            a.holdSec = 0;
            a.stage = 'plan';
            out.push({
              type: 'objective',
              jobId: 'heist-neon',
              message: 'Werkzeug dabei. Planung am Ort: 3 s an der Neon-Bank warten.',
            });
          }
        } else {
          a.holdSec = 0;
        }
        return;
      }
      case 'plan': {
        const bank = HEIST_SPOTS.bank;
        if (dist2(ctx.x, ctx.z, bank.x, bank.z) <= bank.radius) {
          a.holdSec += dt;
          if (a.holdSec >= HEIST_PLAN_HOLD_SEC) {
            a.holdSec = 0;
            a.stage = 'loot';
            a.alarmTriggered = true;
            out.push({
              type: 'alarm',
              jobId: 'heist-neon',
              heat: HEIST_ALARM_HEAT,
              message: 'Alarm in der Neon-Bank! Polizei und Helikopter sind unterwegs!',
            });
            out.push({
              type: 'objective',
              jobId: 'heist-neon',
              message: 'Alarm! Beute nehmen – 4 s am Tresor bleiben.',
            });
          }
        } else {
          a.holdSec = 0;
        }
        return;
      }
      case 'loot': {
        const bank = HEIST_SPOTS.bank;
        if (dist2(ctx.x, ctx.z, bank.x, bank.z) <= bank.radius) {
          a.holdSec += dt;
          if (a.holdSec >= HEIST_LOOT_HOLD_SEC) {
            a.holdSec = 0;
            a.stage = 'escape';
            out.push({
              type: 'objective',
              jobId: 'heist-neon',
              message: 'Beute gesichert! Flucht zur Übergabe in die Lagunenbucht.',
            });
          }
        } else {
          a.holdSec = 0;
        }
        return;
      }
      case 'escape': {
        const spot = HEIST_SPOTS.handover;
        if (dist2(ctx.x, ctx.z, spot.x, spot.z) <= spot.radius) {
          a.stage = 'handover';
          a.holdSec = 0;
          out.push({
            type: 'objective',
            jobId: 'heist-neon',
            message: 'Am Übergabeort – 2 s beim Kontakt bleiben.',
          });
        }
        return;
      }
      case 'handover': {
        const spot = HEIST_SPOTS.handover;
        if (dist2(ctx.x, ctx.z, spot.x, spot.z) <= spot.radius) {
          a.holdSec += dt;
          if (a.holdSec >= HEIST_HANDOVER_HOLD_SEC) {
            const first = this.getCompletedCount('heist-neon') === 0;
            this.complete(
              'heist-neon',
              HEIST_REWARD,
              first
                ? `Beute übergeben · +$${HEIST_REWARD} · ${HEIST_UNLOCK_VEHICLE} für die Garage freigeschaltet`
                : `Beute übergeben · +$${HEIST_REWARD}`,
              out,
              { unlockedVehicle: HEIST_UNLOCK_VEHICLE },
            );
          }
        } else {
          a.holdSec = 0;
        }
        return;
      }
      default:
        return;
    }
  }

  /* ------------------------------------------------------------ Abschluss */

  private complete(
    id: JobId,
    reward: number,
    detail: string,
    out: JobSignal[],
    extra: { raceTimeSec?: number; newBest?: boolean; unlockedVehicle?: string } = {},
  ): void {
    this.completedCounts[id] = (this.completedCounts[id] ?? 0) + 1;
    this.active = null;
    this.lastReward = reward;
    this.lastFailReason = null;
    out.push({
      type: 'completed',
      jobId: id,
      reward,
      message: `${JOB_DEFS[id].title} – ${detail}`,
      ...extra,
    });
  }

  private fail(id: JobId, reason: JobFailReason, out: JobSignal[]): void {
    this.active = null;
    this.lastReward = 0;
    this.lastFailReason = reason;
    out.push({
      type: 'failed',
      jobId: id,
      reason,
      message: JOB_FAIL_TEXTS[reason],
    });
  }
}

/** Prüft, ob eine Job-ID bekannt ist (Kurzform für Importe). */
export function isValidJobId(value: unknown): value is JobId {
  return isJobId(value);
}

/** Reihenfolge für Anzeigen. */
export const ALL_JOB_IDS = JOB_ORDER;
