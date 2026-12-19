import {
  FAHRDIENST_ACCIDENT_TIP_PENALTY,
  FAHRDIENST_CHAIN_BONUS,
  FAHRDIENST_MAX_TIP,
  FAHRDIENST_PICKUP_HOLD_SEC,
  FAHRDIENST_RIDE_BASE,
  FAHRDIENST_SPECIAL_BONUS,
  FAHRDIENST_SPECIAL_CHANCE,
  FAHRDIENST_SPECIAL_TEXTS,
  FAHRDIENST_STOP_SPEED,
  FEUERWEHR_BASE_REWARD,
  FEUERWEHR_CLEAR_HOLD_SEC,
  FEUERWEHR_CLEAR_RADIUS,
  FEUERWEHR_NO_SPREAD_BONUS,
  FEUERWEHR_RESCUE_HOLD_SEC,
  FEUERWEHR_RESCUE_RADIUS,
  FEUERWEHR_SCENES,
  FEUERWEHR_SCENE_RADIUS,
  FEUERWEHR_TIME_BONUS,
  FEUERWEHR_TIME_LIMIT_SEC,
  FISCHER_BASE_REWARD,
  FISCHER_COLLECT_HOLD_SEC,
  FISCHER_DELIVERIES,
  FISCHER_PER_SPOT_REWARD,
  FISCHER_SMUGGLER_BONUS,
  FISCHER_SMUGGLER_CHANCE,
  FISCHER_SPOTS,
  FISCHER_STOP_SPEED,
  FISCHER_TIME_BONUS,
  FISCHER_TIME_LIMIT_SEC,
  JOBS2_DEFS,
  JOBS2_FAIL_TEXTS,
  JOBS2_MAX_TIER,
  JOBS2_RUNS_PER_TIER,
  RETTUNG_BASE_REWARD,
  RETTUNG_CPR_BEATS,
  RETTUNG_CPR_FIRST_BEAT,
  RETTUNG_CPR_MAX_MISSES,
  RETTUNG_CPR_WINDOW,
  RETTUNG_HOSPITAL,
  RETTUNG_PATIENTS,
  RETTUNG_PICKUP_HOLD_SEC,
  RETTUNG_PICKUP_SPEED,
  RETTUNG_STABILITY_BONUS,
  RETTUNG_TIME_BONUS,
  RETTUNG_TIME_LIMIT_SEC,
  createDefaultJobs2Save,
  fahrdienstRideList,
  fahrdienstTip,
  feuerwehrFireSpots,
  jobs2PayMultiplier,
  jobs2RankLabel,
  rettungBeatCenter,
  sanitizeJobs2Save,
  type FahrdienstSpecial,
  type FeuerwehrScene,
  type Jobs2FailReason,
  type Jobs2JobId,
  type Jobs2JobProgress,
  type Jobs2Save,
  type Jobs2Stop,
} from './jobs2Data.ts';

/** Momentaufnahme für einen Simulationsschritt (ohne Three/DOM). */
export interface Jobs2TickContext {
  x: number;
  z: number;
  speed: number;
  /** Spieler sitzt im aktiven Fahrzeug (nicht zerstört). */
  inVehicle: boolean;
  /** Aktives Fahrzeug ist das Job-Fahrzeug. */
  inJobVehicle: boolean;
  vehicleDestroyed: boolean;
  playerDead: boolean;
  wantedLevel: number;
  /** Unfall seit dem letzten Tick (nur Fahrdienst-Trinkgeld). */
  crashed?: boolean;
  /** Takt-Tipp im EKG-Minispiel (einmalig). */
  tap?: boolean;
  /** E/AKTION gehalten (Hindernis räumen, Person retten). */
  interacting?: boolean;
  /** Anzahl noch brennender Job-Brände (Feuerwehr). */
  firesRemaining?: number;
}

export type Jobs2Signal =
  | { type: 'objective'; jobId: Jobs2JobId; message: string }
  | { type: 'progress'; jobId: Jobs2JobId; message: string }
  | { type: 'spread'; jobId: 'feuerwehr'; fire: { x: number; z: number; kind: FeuerwehrScene['kind'] }; message: string }
  | {
      type: 'completed';
      jobId: Jobs2JobId;
      reward: number;
      detail: string;
      message: string;
      tierUp: boolean;
      newTier: number;
      certificateEarned: boolean;
      newCertificate: number;
      completedCount: number;
    }
  | { type: 'failed'; jobId: Jobs2JobId; reason: Jobs2FailReason; message: string };

export interface Jobs2ActiveInfo {
  id: Jobs2JobId;
  stage: string;
  step: number;
  timeLeftSec: number;
  earned: number;
  holdSec: number;
  target: Jobs2Stop | null;
  message: string;
  progressFrac: number;
  tier: number;
  rankLabel: string;
  /** Fahrdienst: Streik/Sturm oder null. */
  special: FahrdienstSpecial | null;
  /** Rettung: EKG-Minispiel-Fortschritt. */
  cprBeats: number;
  cprHits: number;
  cprMisses: number;
  cprBeatIndex: number;
  /** Feuerwehr: Brände gesamt (inkl. Ausbreitung). */
  firesTotal: number;
  spreadCount: number;
  /** Fischer: ob in diesem Lauf ein Schmugglerfund wartet/gefunden wurde. */
  smuggler: boolean;
  smugglerFound: boolean;
}

interface ActiveState {
  id: Jobs2JobId;
  stage: string;
  step: number;
  timeLeftSec: number;
  earned: number;
  holdSec: number;
  tier: number;
  // Fahrdienst
  special: FahrdienstSpecial | null;
  rideTimeLeft: number;
  rideAccidents: number;
  runAccidents: number;
  // Rettung
  cprTime: number;
  cprNextBeat: number;
  cprHits: number;
  cprMisses: number;
  // Feuerwehr
  sceneIndex: number;
  spreadTimer: number;
  spreadCount: number;
  firesTotal: number;
  // Fischer
  smuggler: boolean;
  smugglerFound: boolean;
  deliveryIndex: number;
  // Lauf-Info
  runIndex: number;
}

const DEFAULT_STAGES: Readonly<Record<Jobs2JobId, string>> = {
  fahrdienst: 'pickup',
  rettung: 'toPatient',
  feuerwehr: 'drive',
  fischer: 'collect',
};

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Reiner Zustandsautomat für die vier neuen Nebenjobs (Runde 2).
 * Keine Three-/DOM-Abhängigkeit – dadurch vollständig testbar.
 */
export class Jobs2Engine {
  private readonly random: () => number;
  private active: ActiveState | null = null;
  private progress: Record<Jobs2JobId, Jobs2JobProgress>;
  lastReward = 0;
  lastFailReason: Jobs2FailReason | null = null;
  lastTierUp = false;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.progress = createDefaultJobs2Save().jobs;
  }

  get isActive(): boolean {
    return this.active !== null;
  }

  get activeId(): Jobs2JobId | null {
    return this.active?.id ?? null;
  }

  getStatus(id: Jobs2JobId): 'active' | 'completed' | 'open' {
    if (this.active?.id === id) return 'active';
    return (this.progress[id]?.completed ?? 0) > 0 ? 'completed' : 'open';
  }

  getCompletedCount(id: Jobs2JobId): number {
    return this.progress[id]?.completed ?? 0;
  }

  getProgress(id: Jobs2JobId): Jobs2JobProgress {
    return { ...this.progress[id] };
  }

  getRankLabel(id: Jobs2JobId): string {
    const p = this.progress[id];
    return jobs2RankLabel(p.tier, p.certificates);
  }

  /** Setzt den Zustand aus dem Spielstand zurück. */
  reset(): void {
    this.active = null;
    this.progress = createDefaultJobs2Save().jobs;
    this.lastReward = 0;
    this.lastFailReason = null;
    this.lastTierUp = false;
  }

  /** Lädt gespeicherten Fortschritt (Stufen, Zertifikate, erledigte Aufträge). */
  restore(raw: unknown): void {
    const data = sanitizeJobs2Save(raw);
    this.active = null;
    this.progress = data.jobs;
    this.lastReward = 0;
    this.lastFailReason = null;
    this.lastTierUp = false;
  }

  serialize(): Jobs2Save {
    const out = createDefaultJobs2Save();
    for (const id of Object.keys(out.jobs) as Jobs2JobId[]) {
      out.jobs[id] = { ...this.progress[id] };
    }
    return out;
  }

  /**
   * Stuft einen Job bei Erfolg hoch: nach 3 erfolgreichen Aufträgen gibt es ein
   * Zertifikat und die nächste Stufe (mehr Lohn). Stufe 3 kann ein Meister-Zertifikat
   * verdienen (max. 3 Zertifikate je Job).
   */
  private advanceProgress(id: Jobs2JobId): {
    tierUp: boolean;
    certificateEarned: boolean;
    newTier: number;
    newCertificate: number;
    completedCount: number;
  } {
    const p = this.progress[id];
    const prevTier = p.tier;
    p.completed += 1;
    if (p.certificates >= 3) {
      p.tierProgress = Math.min(JOBS2_RUNS_PER_TIER, p.tierProgress + 1);
      return { tierUp: false, certificateEarned: false, newTier: p.tier, newCertificate: p.certificates, completedCount: p.completed };
    }
    p.tierProgress += 1;
    let tierUp = false;
    let certificateEarned = false;
    if (p.tierProgress >= JOBS2_RUNS_PER_TIER) {
      p.tierProgress = 0;
      p.certificates = Math.min(3, p.certificates + 1);
      certificateEarned = true;
      if (p.tier < JOBS2_MAX_TIER) {
        p.tier = Math.min(JOBS2_MAX_TIER, p.tier + 1);
        tierUp = p.tier !== prevTier;
      }
    }
    return { tierUp, certificateEarned, newTier: p.tier, newCertificate: p.certificates, completedCount: p.completed };
  }

  /** Startet einen Job (Fahrzeug wird vom Laufzeitsystem bereitgestellt). */
  start(id: Jobs2JobId, options: { special?: FahrdienstSpecial | null } = {}): boolean {
    if (this.active) return false;
    const p = this.progress[id];
    const runIndex = p.completed;

    let timeLimit = 0;
    switch (id) {
      case 'fahrdienst':
        timeLimit = 0;
        break;
      case 'rettung':
        timeLimit = RETTUNG_TIME_LIMIT_SEC;
        break;
      case 'feuerwehr':
        timeLimit = FEUERWEHR_TIME_LIMIT_SEC;
        break;
      case 'fischer':
        timeLimit = FISCHER_TIME_LIMIT_SEC;
        break;
    }

    let special: FahrdienstSpecial | null = null;
    if (id === 'fahrdienst') {
      if (options.special !== undefined) {
        special = options.special;
      } else if (this.random() < FAHRDIENST_SPECIAL_CHANCE) {
        special = this.random() < 0.5 ? 'strike' : 'storm';
      }
    }
    const smuggler = id === 'fischer' ? this.random() < FISCHER_SMUGGLER_CHANCE : false;
    const sceneIndex = id === 'feuerwehr' ? runIndex % FEUERWEHR_SCENES.length : 0;
    const scene = FEUERWEHR_SCENES[sceneIndex]!;

    this.active = {
      id,
      stage: DEFAULT_STAGES[id],
      step: 0,
      timeLeftSec: timeLimit,
      earned: 0,
      holdSec: 0,
      tier: p.tier,
      special,
      rideTimeLeft: 0,
      rideAccidents: 0,
      runAccidents: 0,
      cprTime: 0,
      cprNextBeat: 0,
      cprHits: 0,
      cprMisses: 0,
      sceneIndex,
      spreadTimer: scene.spreadSec,
      spreadCount: 0,
      firesTotal: id === 'feuerwehr' ? scene.fires : 0,
      smuggler,
      smugglerFound: false,
      deliveryIndex: id === 'fischer' ? runIndex % FISCHER_DELIVERIES.length : 0,
      runIndex,
    };
    this.lastReward = 0;
    this.lastFailReason = null;
    this.lastTierUp = false;
    this.lastFiresRemaining = 0;
    return true;
  }

  /** Bricht den aktiven Job ab (ohne Belohnung, ohne Fortschritt). */
  cancel(): Jobs2JobId | null {
    const id = this.active?.id ?? null;
    this.active = null;
    return id;
  }

  /** Für Tests/Debug: Index des aktuellen Patienten. */
  getDebugPatientIndex(): number {
    return this.patientIndex();
  }

  /** Für Tests/Debug: Anzahl zusätzlicher Brandherde durch Ausbreitung. */
  getDebugSpreadCount(): number {
    return this.active?.spreadCount ?? 0;
  }

  /** Aktive Feuerwehr-Szene (für Brandlegung/Ausbreitung). */
  getActiveScene(): FeuerwehrScene | null {
    if (!this.active || this.active.id !== 'feuerwehr') return null;
    return FEUERWEHR_SCENES[this.active.sceneIndex] ?? FEUERWEHR_SCENES[0]!;
  }

  /** Startpositionen der Brände der aktiven Feuerwehr-Szene (ohne Ausbreitung). */
  getInitialFires(): Array<{ x: number; z: number; kind: FeuerwehrScene['kind'] }> {
    const scene = this.getActiveScene();
    if (!scene) return [];
    return feuerwehrFireSpots(scene, 0).map((pos) => ({ ...pos, kind: scene.kind }));
  }

  private fahrdienstRides(): ReturnType<typeof fahrdienstRideList> {
    const a = this.active;
    if (!a || a.id !== 'fahrdienst') return [];
    return fahrdienstRideList(a.special);
  }

  private patientIndex(): number {
    const a = this.active;
    if (!a) return 0;
    return a.runIndex % RETTUNG_PATIENTS.length;
  }

  private fischerDelivery(): Jobs2Stop {
    const a = this.active;
    const idx = a ? a.deliveryIndex % FISCHER_DELIVERIES.length : 0;
    return FISCHER_DELIVERIES[idx] ?? FISCHER_DELIVERIES[0]!;
  }

  /** Aktuelles Ziel für Marker und Navi. */
  getTarget(): Jobs2Stop | null {
    const a = this.active;
    if (!a) return null;
    switch (a.id) {
      case 'fahrdienst': {
        const rides = this.fahrdienstRides();
        const ride = rides[a.step];
        if (!ride) return null;
        return a.stage === 'dropoff' ? ride.drop : ride.pickup;
      }
      case 'rettung': {
        if (a.stage === 'toPatient' || a.stage === 'cpr') return RETTUNG_PATIENTS[this.patientIndex()] ?? RETTUNG_PATIENTS[0]!;
        return RETTUNG_HOSPITAL;
      }
      case 'feuerwehr': {
        const scene = this.getActiveScene();
        if (!scene) return null;
        if (a.stage === 'drive' || a.stage === 'extinguish') {
          return { x: scene.x, z: scene.z, radius: FEUERWEHR_SCENE_RADIUS, label: scene.label };
        }
        if (a.stage === 'clear') {
          return {
            x: scene.x + scene.obstacleDx,
            z: scene.z + scene.obstacleDz,
            radius: FEUERWEHR_CLEAR_RADIUS,
            label: 'Hindernis räumen',
          };
        }
        return {
          x: scene.x + scene.rescueDx,
          z: scene.z + scene.rescueDz,
          radius: FEUERWEHR_RESCUE_RADIUS,
          label: 'Person retten',
        };
      }
      case 'fischer': {
        if (a.stage === 'collect') return FISCHER_SPOTS[a.step] ?? null;
        return this.fischerDelivery();
      }
    }
  }

  getTargetLabel(): string {
    return this.getTarget()?.label ?? '';
  }

  getMessage(): string {
    const a = this.active;
    if (!a) return '';
    const def = JOBS2_DEFS[a.id];
    switch (a.id) {
      case 'fahrdienst': {
        const rides = this.fahrdienstRides();
        const ride = rides[a.step];
        if (!ride) return def.briefing;
        const extra = a.special ? ` (${a.special === 'strike' ? 'Streik-Lage' : 'Sturmlage'})` : '';
        return a.stage === 'pickup'
          ? `Fahrt ${a.step + 1}/${rides.length}${extra}: Fahrgast einsammeln (${ride.pickup.label}) – anhalten`
          : `Fahrt ${a.step + 1}/${rides.length}: Fahrgast zu ${ride.drop.label} bringen – sanft fahren für Trinkgeld`;
      }
      case 'rettung': {
        const patient = RETTUNG_PATIENTS[this.patientIndex()] ?? RETTUNG_PATIENTS[0]!;
        if (a.stage === 'toPatient') return `Patient abholen: ${patient.label} – anhalten`;
        if (a.stage === 'cpr') {
          return `Patient stabilisieren: im Rhythmus tippen (E / TAKT) – ${Math.min(RETTUNG_CPR_BEATS, a.cprNextBeat)}/${RETTUNG_CPR_BEATS} Takte`;
        }
        return `Patient ins ${RETTUNG_HOSPITAL.label} bringen`;
      }
      case 'feuerwehr': {
        const scene = this.getActiveScene();
        const label = scene?.label ?? 'Brandstelle';
        if (a.stage === 'drive') return `Mit dem Feuerwehrauto zur ${label} fahren`;
        if (a.stage === 'extinguish') {
          const remaining = Math.max(0, this.lastFiresRemaining || a.firesTotal);
          return `Wasserwerfer einsetzen – Feuer löschen (${remaining} Brandherde, Ausbreitung in ${Math.max(0, Math.ceil(a.spreadTimer))} s)`;
        }
        if (a.stage === 'clear') return 'Hindernis räumen: nah heranfahren und E / AKTION halten';
        return 'Person retten: nah heran und E / AKTION halten';
      }
      case 'fischer': {
        if (a.stage === 'collect') {
          const spot = FISCHER_SPOTS[a.step];
          return `Netz/Kiste ${a.step + 1}/${FISCHER_SPOTS.length}: ${spot?.label ?? 'Sammelstelle'} anfahren (Hofweg möglich)`;
        }
        return `Ware anliefern: ${this.fischerDelivery().label}`;
      }
    }
  }

  getActiveInfo(): Jobs2ActiveInfo | null {
    const a = this.active;
    if (!a) return null;
    const p = this.progress[a.id];
    let progress = 0;
    let timeLeft = a.timeLeftSec;
    if (a.id === 'fahrdienst') {
      const rides = this.fahrdienstRides();
      progress = (a.step + (a.stage === 'dropoff' ? 0.5 : 0)) / Math.max(1, rides.length);
      timeLeft = a.stage === 'dropoff' ? a.rideTimeLeft : 0;
    } else if (a.id === 'rettung') {
      if (a.stage === 'toPatient') progress = 0.15;
      else if (a.stage === 'cpr') progress = 0.25 + 0.35 * (a.cprNextBeat / Math.max(1, RETTUNG_CPR_BEATS));
      else progress = 0.7;
    } else if (a.id === 'feuerwehr') {
      if (a.stage === 'drive') progress = 0.1;
      else if (a.stage === 'extinguish') {
        const total = Math.max(1, a.firesTotal);
        progress = 0.2 + 0.45 * Math.max(0, Math.min(1, 1 - Math.max(0, this.lastFiresRemaining) / total));
      } else if (a.stage === 'clear') progress = 0.75;
      else progress = 0.88;
    } else {
      progress = (a.step + (a.stage === 'deliver' ? 0.5 : 0)) / Math.max(1, FISCHER_SPOTS.length);
    }
    return {
      id: a.id,
      stage: a.stage,
      step: a.step,
      timeLeftSec: Math.max(0, timeLeft),
      earned: a.earned,
      holdSec: a.holdSec,
      target: this.getTarget(),
      message: this.getMessage(),
      progressFrac: Math.max(0, Math.min(1, progress)),
      tier: p.tier,
      rankLabel: jobs2RankLabel(p.tier, p.certificates),
      special: a.special,
      cprBeats: RETTUNG_CPR_BEATS,
      cprHits: a.cprHits,
      cprMisses: a.cprMisses,
      cprBeatIndex: a.cprNextBeat,
      firesTotal: a.firesTotal,
      spreadCount: a.spreadCount,
      smuggler: a.smuggler,
      smugglerFound: a.smugglerFound,
    };
  }

  private lastFiresRemaining = 0;

  /** Ein fester Simulationsschritt. Signale werden nur bei Zustandswechsel in `out` gelegt. */
  tick(dt: number, ctx: Jobs2TickContext, out: Jobs2Signal[]): void {
    const a = this.active;
    if (!a) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const id = a.id;

    if (ctx.playerDead) {
      this.fail(id, 'wasted', out);
      return;
    }
    if (ctx.wantedLevel >= 1) {
      this.fail(id, 'wanted', out);
      return;
    }
    const requiresVehicleAlways = id === 'fahrdienst' || id === 'rettung' || id === 'fischer';
    const fireDriving = id === 'feuerwehr' && (a.stage === 'drive' || a.stage === 'extinguish');
    if ((requiresVehicleAlways || fireDriving) && !ctx.inJobVehicle) {
      this.fail(id, 'vehicle_left', out);
      return;
    }
    if ((requiresVehicleAlways || fireDriving) && ctx.vehicleDestroyed) {
      this.fail(id, 'vehicle_destroyed', out);
      return;
    }

    switch (id) {
      case 'fahrdienst':
        this.tickFahrdienst(a, dt, ctx, out);
        break;
      case 'rettung':
        this.tickRettung(a, dt, ctx, out);
        break;
      case 'feuerwehr':
        this.tickFeuerwehr(a, dt, ctx, out);
        break;
      case 'fischer':
        this.tickFischer(a, dt, ctx, out);
        break;
    }
  }

  /* ------------------------------------------------------------ Fahrdienst */

  private tickFahrdienst(a: ActiveState, dt: number, ctx: Jobs2TickContext, out: Jobs2Signal[]): void {
    const rides = this.fahrdienstRides();
    const ride = rides[a.step];
    if (!ride) {
      this.fail('fahrdienst', 'timeout', out);
      return;
    }
    const mult = jobs2PayMultiplier(a.tier);
    if (ctx.crashed) {
      a.rideAccidents += 1;
      a.runAccidents += 1;
    }

    if (a.stage === 'pickup') {
      const stop = ride.pickup;
      const near = dist2(ctx.x, ctx.z, stop.x, stop.z) <= stop.radius;
      if (near && Math.abs(ctx.speed) <= FAHRDIENST_STOP_SPEED) {
        a.holdSec += dt;
        if (a.holdSec >= FAHRDIENST_PICKUP_HOLD_SEC) {
          a.stage = 'dropoff';
          a.holdSec = 0;
          a.rideTimeLeft = ride.timeLimitSec;
          out.push({
            type: 'objective',
            jobId: 'fahrdienst',
            message: `Fahrgast eingestiegen – zu ${ride.drop.label} (Trinkgeld bei schneller Fahrt ohne Unfall)`,
          });
        }
      } else {
        a.holdSec = 0;
      }
      return;
    }

    // dropoff
    a.rideTimeLeft = Math.max(0, a.rideTimeLeft - dt);
    a.timeLeftSec = a.rideTimeLeft;
    if (a.rideTimeLeft <= 0) {
      this.fail('fahrdienst', 'timeout', out);
      return;
    }
    const drop = ride.drop;
    if (dist2(ctx.x, ctx.z, drop.x, drop.z) <= drop.radius) {
      const tip = fahrdienstTip(a.rideTimeLeft, ride.timeLimitSec, a.rideAccidents);
      const reward = Math.round((FAHRDIENST_RIDE_BASE + tip) * mult);
      a.earned += reward;
      const done = a.step + 1;
      a.holdSec = 0;
      if (done >= rides.length) {
        const chain = Math.round(FAHRDIENST_CHAIN_BONUS * mult);
        const specialBonus = a.special ? Math.round(FAHRDIENST_SPECIAL_BONUS * mult) : 0;
        const total = a.earned + chain + specialBonus;
        const parts = [
          `${done} Fahrten`,
          `+$${reward}${tip > 0 ? ` (Trinkgeld $${tip})` : ''}`,
          `Kettenbonus +$${chain}`,
        ];
        if (specialBonus > 0 && a.special) parts.push(`${a.special === 'strike' ? 'Streikbonus' : 'Sturmbonus'} +$${specialBonus}`);
        if (a.runAccidents > 0) parts.push(`${a.runAccidents} Unfall${a.runAccidents > 1 ? 'e' : ''} – weniger Trinkgeld`);
        this.complete('fahrdienst', total, parts.join(' · '), out);
      } else {
        a.step = done;
        a.stage = 'pickup';
        a.rideTimeLeft = 0;
        a.timeLeftSec = 0;
        a.rideAccidents = 0;
        out.push({
          type: 'progress',
          jobId: 'fahrdienst',
          message: `Fahrt ${done}/${rides.length} geschafft (+$${reward}${tip > 0 ? `, Trinkgeld $${tip}` : ''}). Nächster Fahrgast wartet.`,
        });
      }
    }
  }

  /* ------------------------------------------------------------ Rettungsdienst */

  private tickRettung(a: ActiveState, dt: number, ctx: Jobs2TickContext, out: Jobs2Signal[]): void {
    a.timeLeftSec = Math.max(0, a.timeLeftSec - dt);
    if (a.timeLeftSec <= 0) {
      this.fail('rettung', 'timeout', out);
      return;
    }
    const mult = jobs2PayMultiplier(a.tier);
    const patient = RETTUNG_PATIENTS[this.patientIndex()] ?? RETTUNG_PATIENTS[0]!;

    if (a.stage === 'toPatient') {
      const near = dist2(ctx.x, ctx.z, patient.x, patient.z) <= patient.radius;
      if (near && Math.abs(ctx.speed) <= RETTUNG_PICKUP_SPEED) {
        a.holdSec += dt;
        if (a.holdSec >= RETTUNG_PICKUP_HOLD_SEC) {
          a.stage = 'cpr';
          a.holdSec = 0;
          a.cprTime = 0;
          a.cprNextBeat = 0;
          a.cprHits = 0;
          a.cprMisses = 0;
          out.push({
            type: 'objective',
            jobId: 'rettung',
            message: 'Patient stabilisieren: im Rhythmus tippen (E / TAKT) – 4 Takte',
          });
        }
      } else {
        a.holdSec = 0;
      }
      return;
    }

    if (a.stage === 'cpr') {
      a.cprTime += dt;
      if (ctx.tap) {
        if (a.cprNextBeat < RETTUNG_CPR_BEATS) {
          const center = rettungBeatCenter(a.cprNextBeat);
          if (Math.abs(a.cprTime - center) <= RETTUNG_CPR_WINDOW) {
            a.cprHits += 1;
            a.cprNextBeat += 1;
          }
        }
      }
      while (a.cprNextBeat < RETTUNG_CPR_BEATS && a.cprTime > rettungBeatCenter(a.cprNextBeat) + RETTUNG_CPR_WINDOW) {
        a.cprMisses += 1;
        a.cprNextBeat += 1;
        if (a.cprMisses >= RETTUNG_CPR_MAX_MISSES) {
          this.fail('rettung', 'patient_lost', out);
          return;
        }
      }
      if (a.cprNextBeat >= RETTUNG_CPR_BEATS) {
        a.stage = 'deliver';
        a.holdSec = 0;
        out.push({
          type: 'objective',
          jobId: 'rettung',
          message: `Patient stabil (${a.cprHits}/${RETTUNG_CPR_BEATS} Takte) – ins ${RETTUNG_HOSPITAL.label} bringen`,
        });
      }
      return;
    }

    // deliver
    if (dist2(ctx.x, ctx.z, RETTUNG_HOSPITAL.x, RETTUNG_HOSPITAL.z) <= RETTUNG_HOSPITAL.radius) {
      const base = Math.round(RETTUNG_BASE_REWARD * mult);
      const stability = Math.round((RETTUNG_STABILITY_BONUS * (a.cprHits / Math.max(1, RETTUNG_CPR_BEATS))) * mult);
      const timeFrac = Math.max(0, Math.min(1, a.timeLeftSec / 60));
      const timeBonus = Math.round(timeFrac * RETTUNG_TIME_BONUS * mult);
      const reward = base + stability + timeBonus;
      const detail = `Patient stabilisiert (${a.cprHits}/${RETTUNG_CPR_BEATS} Takte) · +$${base} · Stabilitätsbonus +$${stability} · Zeitbonus +$${timeBonus}`;
      this.complete('rettung', reward, detail, out);
    }
  }

  /* ------------------------------------------------------------ Feuerwehr */

  private tickFeuerwehr(a: ActiveState, dt: number, ctx: Jobs2TickContext, out: Jobs2Signal[]): void {
    const scene = FEUERWEHR_SCENES[a.sceneIndex] ?? FEUERWEHR_SCENES[0]!;
    a.timeLeftSec = Math.max(0, a.timeLeftSec - dt);
    if (a.timeLeftSec <= 0) {
      this.fail('feuerwehr', a.spreadCount > 0 ? 'fire_spread' : 'timeout', out);
      return;
    }
    const mult = jobs2PayMultiplier(a.tier);

    if (a.stage === 'drive') {
      if (dist2(ctx.x, ctx.z, scene.x, scene.z) <= FEUERWEHR_SCENE_RADIUS) {
        a.stage = 'extinguish';
        a.holdSec = 0;
        a.spreadTimer = scene.spreadSec;
        out.push({
          type: 'objective',
          jobId: 'feuerwehr',
          message: `Feuerwehrauto an der Brandstelle – Wasserwerfer löscht automatisch. Ausbreitung in ${Math.ceil(a.spreadTimer)} s!`,
        });
      }
      return;
    }

    if (a.stage === 'extinguish') {
      const remaining = typeof ctx.firesRemaining === 'number' && Number.isFinite(ctx.firesRemaining)
        ? Math.max(0, Math.round(ctx.firesRemaining))
        : a.firesTotal;
      this.lastFiresRemaining = remaining;
      if (remaining <= 0) {
        a.stage = 'clear';
        a.holdSec = 0;
        out.push({
          type: 'objective',
          jobId: 'feuerwehr',
          message: 'Brände gelöscht! Jetzt Hindernis räumen (nah heran, E / AKTION halten)',
        });
        return;
      }
      a.spreadTimer = Math.max(0, a.spreadTimer - dt);
      if (a.spreadTimer <= 0 && a.spreadCount < scene.maxSpread) {
        a.spreadCount += 1;
        a.firesTotal += 1;
        a.spreadTimer = scene.spreadSec;
        const spots = feuerwehrFireSpots(scene, a.spreadCount);
        const pos = spots[spots.length - 1]!;
        out.push({
          type: 'spread',
          jobId: 'feuerwehr',
          fire: { x: pos.x, z: pos.z, kind: scene.kind },
          message: `Das Feuer breitet sich aus! Neuer Brand (${a.spreadCount + 1}. Brandherd) – schneller löschen!`,
        });
      }
      return;
    }

    if (a.stage === 'clear') {
      const tx = scene.x + scene.obstacleDx;
      const tz = scene.z + scene.obstacleDz;
      const near = dist2(ctx.x, ctx.z, tx, tz) <= FEUERWEHR_CLEAR_RADIUS;
      if (near && ctx.interacting) {
        a.holdSec += dt;
        if (a.holdSec >= FEUERWEHR_CLEAR_HOLD_SEC) {
          a.stage = 'rescue';
          a.holdSec = 0;
          out.push({
            type: 'objective',
            jobId: 'feuerwehr',
            message: 'Hindernis geräumt! Jetzt Person retten (nah heran, E / AKTION halten)',
          });
        }
      } else {
        a.holdSec = Math.max(0, a.holdSec - dt * 2);
      }
      return;
    }

    // rescue
    const rx = scene.x + scene.rescueDx;
    const rz = scene.z + scene.rescueDz;
    const near = dist2(ctx.x, ctx.z, rx, rz) <= FEUERWEHR_RESCUE_RADIUS;
    if (near && ctx.interacting) {
      a.holdSec += dt;
      if (a.holdSec >= FEUERWEHR_RESCUE_HOLD_SEC) {
        const base = Math.round(FEUERWEHR_BASE_REWARD * mult);
        const timeBonus = Math.round(Math.max(0, Math.min(1, a.timeLeftSec / 70)) * FEUERWEHR_TIME_BONUS * mult);
        const noSpread = a.spreadCount === 0 ? Math.round(FEUERWEHR_NO_SPREAD_BONUS * mult) : 0;
        const reward = base + timeBonus + noSpread;
        const parts = [`${scene.label}`, `Person gerettet`, `+$${base}`, `Zeitbonus +$${timeBonus}`];
        if (noSpread > 0) parts.push(`ohne Ausbreitung +$${noSpread}`);
        else parts.push(`Ausbreitung: ${a.spreadCount} zusätzlicher Brandherd`);
        this.complete('feuerwehr', reward, parts.join(' · '), out);
      }
    } else {
      a.holdSec = Math.max(0, a.holdSec - dt * 2);
    }
  }

  /* ------------------------------------------------------------ Fischer */

  private tickFischer(a: ActiveState, dt: number, ctx: Jobs2TickContext, out: Jobs2Signal[]): void {
    a.timeLeftSec = Math.max(0, a.timeLeftSec - dt);
    if (a.timeLeftSec <= 0) {
      this.fail('fischer', 'timeout', out);
      return;
    }
    const mult = jobs2PayMultiplier(a.tier);
    if (a.stage === 'collect') {
      const spot = FISCHER_SPOTS[a.step];
      if (!spot) {
        a.stage = 'deliver';
        a.holdSec = 0;
        return;
      }
      const near = dist2(ctx.x, ctx.z, spot.x, spot.z) <= spot.radius;
      if (near && Math.abs(ctx.speed) <= FISCHER_STOP_SPEED) {
        a.holdSec += dt;
        if (a.holdSec >= FISCHER_COLLECT_HOLD_SEC) {
          a.holdSec = 0;
          const wasFirst = a.step === 0;
          a.step += 1;
          const messages: string[] = [];
          if (wasFirst && a.smuggler && !a.smugglerFound) {
            a.smugglerFound = true;
            const bonus = Math.round(FISCHER_SMUGGLER_BONUS * mult);
            a.earned += bonus;
            messages.push(`Schmugglerfund im Netz! +$${bonus} Bonus`);
          }
          if (a.step >= FISCHER_SPOTS.length) {
            a.stage = 'deliver';
            out.push({
              type: 'progress',
              jobId: 'fischer',
              message: `${messages.length > 0 ? `${messages.join(' · ')} – ` : ''}Alle ${FISCHER_SPOTS.length} Netze/Kisten geladen. Abliefern: ${this.fischerDelivery().label}`,
            });
          } else {
            const next = FISCHER_SPOTS[a.step]!;
            out.push({
              type: 'progress',
              jobId: 'fischer',
              message: `${messages.length > 0 ? `${messages.join(' · ')} – ` : ''}Ware ${a.step}/${FISCHER_SPOTS.length} geladen. Nächstes Ziel: ${next.label}`,
            });
          }
        }
      } else {
        a.holdSec = 0;
      }
      return;
    }

    // deliver
    const delivery = this.fischerDelivery();
    if (dist2(ctx.x, ctx.z, delivery.x, delivery.z) <= delivery.radius) {
      const base = Math.round(FISCHER_BASE_REWARD * mult);
      const perSpot = Math.round(FISCHER_PER_SPOT_REWARD * mult) * FISCHER_SPOTS.length;
      const timeBonus = Math.round(Math.max(0, Math.min(1, a.timeLeftSec / 60)) * FISCHER_TIME_BONUS * mult);
      const reward = base + perSpot + timeBonus + a.earned;
      const parts = [
        `Geliefert an ${delivery.label}`,
        `${FISCHER_SPOTS.length} Netze/Kisten`,
        `+$${base + perSpot}`,
        `Zeitbonus +$${timeBonus}`,
      ];
      if (a.smugglerFound) parts.push(`inkl. Schmugglerfund $${Math.round(FISCHER_SMUGGLER_BONUS * mult)}`);
      this.complete('fischer', reward, parts.join(' · '), out);
    }
  }

  /* ------------------------------------------------------------ Abschluss */

  private complete(id: Jobs2JobId, reward: number, detail: string, out: Jobs2Signal[]): void {
    const adv = this.advanceProgress(id);
    this.active = null;
    this.lastReward = reward;
    this.lastFailReason = null;
    this.lastTierUp = adv.tierUp;
    const rankNote = adv.certificateEarned
      ? adv.tierUp
        ? ` · Zertifikat erhalten – Stufe ${adv.newTier} (${jobs2RankLabel(adv.newTier, adv.newCertificate)})!`
        : ` · Meister-Zertifikat erhalten!`
      : '';
    out.push({
      type: 'completed',
      jobId: id,
      reward,
      detail,
      message: `${JOBS2_DEFS[id].title} – ${detail}${rankNote}`,
      tierUp: adv.tierUp,
      newTier: adv.newTier,
      certificateEarned: adv.certificateEarned,
      newCertificate: adv.newCertificate,
      completedCount: adv.completedCount,
    });
  }

  private fail(id: Jobs2JobId, reason: Jobs2FailReason, out: Jobs2Signal[]): void {
    this.active = null;
    this.lastReward = 0;
    this.lastFailReason = reason;
    out.push({
      type: 'failed',
      jobId: id,
      reason,
      message: JOBS2_FAIL_TEXTS[reason],
    });
  }
}

/** Export für Tests: Anzahl Takte im EKG-Minispiel. */
export const JOBS2_CPR_FIRST_BEAT_SEC = RETTUNG_CPR_FIRST_BEAT;
export const JOBS2_MAX_TIP = FAHRDIENST_MAX_TIP;
export const JOBS2_ACCIDENT_TIP_PENALTY = FAHRDIENST_ACCIDENT_TIP_PENALTY;
export { FAHRDIENST_SPECIAL_TEXTS };
