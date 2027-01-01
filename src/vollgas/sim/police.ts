/**
 * Vollgas v1.11: Polizei mit Fahndungsstufen 1–5, Streifen, Verfolgung, Wegfahren und Strafe.
 * Reine Logik ohne Three.js, damit Engine, HUD, Sound und Tests dieselben Werte nutzen.
 */

export const POLICE_MAX_LEVEL = 5;
/** Ab dieser Wärme (0..100) gilt die jeweilige Fahndungsstufe. */
export const POLICE_LEVEL_HEAT = [0, 8, 26, 48, 72, 92] as const;
/** Strafe in Euro beim Erwischtwerden je Stufe. */
export const POLICE_FINES = [0, 150, 250, 400, 600, 850] as const;
export const POLICE_LEVEL_MESSAGES = [
  '',
  'Polizei verfolgt dich – ruhig bleiben und wegfahren.',
  'Verstärkung angefordert – Stufe 2!',
  'Fahndung Stufe 3 – die Polizei blockt und beschleunigt!',
  'Fahndung Stufe 4 – Straßensperren und Nagelbänder!',
  'Fahndung Stufe 5 – Hubschrauber mit Scheinwerfer!',
] as const;

export const CHASE_COUNTS_DESKTOP = [0, 1, 2, 3, 4, 5] as const;
export const CHASE_COUNTS_MOBILE = [0, 1, 2, 2, 3, 4] as const;
export const SIREN_RANGE = 230;
export const HELI_LIGHT_RADIUS = 48;
export const SIGHT_RANGE = 95;
export const CAUGHT_AFTER = 1.8;
export const SPIKE_SLOW_FACTOR = 0.55;

export type PoliceCarMode = 'idle' | 'patrol' | 'chase' | 'blockade';

export interface PatrolPoint {
  x: number;
  z: number;
}

export interface PatrolRoute {
  id: string;
  name: string;
  points: PatrolPoint[];
  closed: boolean;
}

export interface WantedSnapshot {
  level: number;
  heat: number;
}

export interface PoliceCar {
  id: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  mode: PoliceCarMode;
  /** Wurde der Wagen aus einer Streife abgezogen? Dann kehrt er danach zurück. */
  fromPatrol: boolean;
  routeIndex: number;
  routeS: number;
  routeDir: 1 | -1;
  stuck: number;
  reverseUntil: number;
  seenPlayer: boolean;
  /** Für die Anzeige: 0 = Streife, 1..5 = Verfolgung, 6 = Sperre. */
  role: 0 | 1 | 2 | 3 | 4 | 5 | 6;
}

export interface PoliceHeli {
  active: boolean;
  x: number;
  y: number;
  z: number;
  lightX: number;
  lightZ: number;
  rotor: number;
  seesPlayer: boolean;
}

export interface PoliceSpike {
  x: number;
  z: number;
  yaw: number;
  used: boolean;
}

export interface PoliceInfractions {
  speeding?: boolean;
  crash?: boolean;
  redLight?: boolean;
  hitPolice?: boolean;
  hitTraffic?: boolean;
}

export interface PoliceUpdateInput {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  vx: number;
  vz: number;
  dt: number;
  time: number;
  infractions?: PoliceInfractions;
  isBlocked: (x: number, z: number) => boolean;
}

export interface PoliceEvent {
  type: 'escalate' | 'deescalate' | 'caught' | 'spike' | 'freed';
  level: number;
  fine?: number;
  message?: string;
}

export interface PoliceHud {
  level: number;
  maxLevel: number;
  heat: number;
  heatPercent: number;
  chaseUnits: number;
  totalUnits: number;
  helicopter: boolean;
  seen: boolean;
  unseen: number;
  grace: number;
  bust: number;
  message: string | null;
  messageKey: number;
  sirenDistance: number | null;
}

export interface PoliceDebug {
  level: number;
  heat: number;
  unseen: number;
  bust: number;
  heli: boolean;
  heliSees: boolean;
  chase: number;
  patrol: number;
  blockades: number;
  spikes: number;
  siren: number | null;
  cars: Array<{ id: number; mode: PoliceCarMode; x: number; z: number; speed: number }>;
}

export interface PoliceSystemOptions {
  routes: PatrolRoute[];
  mobile?: boolean;
  maxPatrol?: number;
  maxChase?: number;
  blockMax?: number;
  seed?: number;
}

// ---------- Strecken (Polizeirouten) ----------

export function routeTotal(route: PatrolRoute): number {
  let total = 0;
  const n = route.points.length;
  const segs = route.closed ? n : n - 1;
  for (let i = 0; i < segs; i += 1) {
    const a = route.points[i]!;
    const b = route.points[(i + 1) % n]!;
    total += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return total;
}

export interface RouteSample {
  x: number;
  z: number;
  yaw: number;
  total: number;
}

export function routeSample(route: PatrolRoute, sRaw: number): RouteSample {
  const pts = route.points;
  const n = pts.length;
  if (n === 0) return { x: 0, z: 0, yaw: 0, total: 0 };
  if (n === 1) return { x: pts[0]!.x, z: pts[0]!.z, yaw: 0, total: 0 };
  const segs = route.closed ? n : n - 1;
  let total = 0;
  for (let i = 0; i < segs; i += 1) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    total += Math.hypot(b.x - a.x, b.z - a.z);
  }
  if (total <= 0) return { x: pts[0]!.x, z: pts[0]!.z, yaw: 0, total: 0 };
  let s = sRaw;
  if (route.closed) s = ((s % total) + total) % total;
  else s = Math.max(0, Math.min(total, s));
  let acc = 0;
  for (let i = 0; i < segs; i += 1) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len <= 0) continue;
    if (s <= acc + len || i === segs - 1) {
      const t = Math.max(0, Math.min(1, (s - acc) / len));
      return { x: a.x + dx * t, z: a.z + dz * t, yaw: Math.atan2(dx, dz), total };
    }
    acc += len;
  }
  const last = pts[route.closed ? 0 : n - 1]!;
  return { x: last.x, z: last.z, yaw: 0, total };
}

export function nearestRouteS(route: PatrolRoute, x: number, z: number): number {
  const pts = route.points;
  const n = pts.length;
  if (n < 2) return 0;
  const segs = route.closed ? n : n - 1;
  let total = 0;
  let best = { s: 0, d2: Infinity };
  for (let i = 0; i < segs; i += 1) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const len = Math.sqrt(len2);
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2)) : 0;
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < best.d2) best = { s: total + len * t, d2 };
    total += len;
  }
  return best.s;
}

/** Baut die Polizeirouten aus dem Verkehrsnetz und festen Dorf-/Autobahnpunkten. */
export function defaultPatrolRoutes(): PatrolRoute[] {
  const routes: PatrolRoute[] = [];
  // Stadtring (grobe Punkte auf der Ringstraße um das Zentrum).
  const cityRing: PatrolPoint[] = [];
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    cityRing.push({ x: Math.cos(a) * 250, z: Math.sin(a) * 250 });
  }
  routes.push({ id: 'stadt', name: 'Stadtring', points: cityRing, closed: true });
  // Hafen und Altstadt (kleine Runden).
  routes.push({
    id: 'hafen',
    name: 'Hafen',
    points: [
      { x: 250, z: 90 },
      { x: 310, z: 100 },
      { x: 355, z: 140 },
      { x: 350, z: 200 },
      { x: 300, z: 220 },
      { x: 255, z: 190 },
      { x: 240, z: 140 },
    ],
    closed: true,
  });
  routes.push({
    id: 'altstadt',
    name: 'Altstadt',
    points: [
      { x: -190, z: -40 },
      { x: -120, z: -110 },
      { x: -40, z: -130 },
      { x: 20, z: -90 },
      { x: -10, z: -30 },
      { x: -90, z: 10 },
      { x: -170, z: 20 },
    ],
    closed: true,
  });
  // Autobahnring (zwei Richtungen).
  const outer: PatrolPoint[] = [];
  const inner: PatrolPoint[] = [];
  const rOuter = 760 + 1.6 + 12.9 - 2.4 - 1.75;
  const rInner = 760 - 1.6 - 12.9 + 2.4 + 1.75;
  for (let i = 0; i < 40; i += 1) {
    const a = (i / 40) * Math.PI * 2;
    outer.push({ x: Math.cos(a) * rOuter, z: Math.sin(a) * rOuter });
  }
  for (let i = 39; i >= 0; i -= 1) {
    const a = (i / 40) * Math.PI * 2;
    inner.push({ x: Math.cos(a) * rInner, z: Math.sin(a) * rInner });
  }
  routes.push({ id: 'autobahn', name: 'Autobahn', points: outer, closed: true });
  routes.push({ id: 'autobahn-gegen', name: 'Autobahn', points: inner, closed: true });
  // Dorf: Dorfstraße hin und zurück bis zur Dorfrast.
  routes.push({
    id: 'dorf',
    name: 'Dorfstraße',
    points: [
      { x: 160, z: 486 },
      { x: 190, z: 498 },
      { x: 245, z: 520 },
      { x: 300, z: 536 },
      { x: 322, z: 549 },
    ],
    closed: false,
  });
  routes.push({
    id: 'land',
    name: 'Landstraße',
    points: [
      { x: 245, z: 520 },
      { x: 150, z: 496 },
      { x: 40, z: 476 },
      { x: -80, z: 470 },
      { x: -180, z: 456 },
      { x: -262, z: 446 },
    ],
    closed: false,
  });
  return routes;
}

// ---------- Hilfsfunktionen ----------

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

function wrapAngle(a: number): number {
  return ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}

function turnToward(current: number, target: number, maxStep: number): number {
  const diff = wrapAngle(target - current);
  return current + clamp(diff, -maxStep, maxStep);
}

export function levelForHeat(heat: number): number {
  let lvl = 0;
  for (let i = 1; i <= POLICE_MAX_LEVEL; i += 1) {
    if (heat >= POLICE_LEVEL_HEAT[i]!) lvl = i;
  }
  return lvl;
}

/** Wie viele Sekunden außer Sicht, bevor die Fahndung sinkt. */
export function evadeGrace(level: number): number {
  if (level <= 0) return 0;
  // v1.18: kürzere Sichtverlust-Zeit, damit Wegfahren mit >150 km/h auch aus Stufe 5 zügig wirkt.
  if (level >= 5) return 1.2;
  return 1.0 + level * 0.15;
}

export function chaseCountFor(level: number, mobile: boolean): number {
  const table = mobile ? CHASE_COUNTS_MOBILE : CHASE_COUNTS_DESKTOP;
  return table[clamp(Math.round(level), 0, POLICE_MAX_LEVEL)] ?? 0;
}

export function blockadeCountFor(level: number, mobile: boolean): number {
  if (level < 4) return 0;
  return mobile ? 1 : level >= 5 ? 2 : 1;
}

// ---------- Polizeisystem ----------

export class PoliceSystem {
  readonly cars: PoliceCar[] = [];
  readonly spikes: PoliceSpike[] = [];
  readonly heli: PoliceHeli = { active: false, x: 0, y: 26, z: 0, lightX: 0, lightZ: 0, rotor: 0, seesPlayer: false };
  readonly routes: PatrolRoute[];
  readonly mobile: boolean;
  readonly maxPatrol: number;
  readonly maxChase: number;
  readonly blockMax: number;

  level = 0;
  heat = 0;
  unseen = 0;
  bustMeter = 0;
  time = 0;
  seen = false;
  lastKnownX = 0;
  lastKnownZ = 0;
  message: string | null = null;
  messageKey = 0;
  messageUntil = -1;
  sirenDistance: number | null = null;

  private routeTotals: number[] = [];
  private lastEscalation = -1;
  private graceUntil = -1;
  private crashCooldown = -99;
  private policeCooldown = -99;
  private trafficCooldown = -99;
  private redCooldown = -99;
  private raceSuspended = false;
  private raceResumePatrol: number[] = [];
  private rand: number;

  constructor(options: PoliceSystemOptions) {
    this.routes = options.routes.length ? options.routes : defaultPatrolRoutes();
    this.mobile = !!options.mobile;
    this.maxPatrol = options.maxPatrol ?? (this.mobile ? 3 : 7);
    this.maxChase = options.maxChase ?? (this.mobile ? 4 : 5);
    this.blockMax = options.blockMax ?? (this.mobile ? 1 : 2);
    this.rand = (options.seed ?? 20261) >>> 0;
    this.routeTotals = this.routes.map(routeTotal);
    for (let i = 0; i < this.maxPatrol; i += 1) {
      const routeIndex = this.pickPatrolRoute(i);
      const total = this.routeTotals[routeIndex] ?? 0;
      const s = total > 0 ? ((i * 0.37 + 0.11) % 1) * total : 0;
      const p = routeSample(this.routes[routeIndex]!, s);
      this.cars.push({
        id: this.cars.length,
        x: p.x,
        z: p.z,
        yaw: p.yaw,
        speed: 10.5 + (i % 3) * 0.7,
        mode: 'patrol',
        fromPatrol: true,
        routeIndex,
        routeS: s,
        routeDir: 1,
        stuck: 0,
        reverseUntil: 0,
        seenPlayer: false,
        role: 0,
      });
    }
    for (let i = 0; i < this.maxChase; i += 1) this.cars.push(this.makeReserveCar('chase'));
    for (let i = 0; i < this.blockMax; i += 1) this.cars.push(this.makeReserveCar('blockade'));
  }

  private makeReserveCar(role: 'chase' | 'blockade'): PoliceCar {
    return {
      id: this.cars.length,
      x: 0,
      z: 0,
      yaw: 0,
      speed: 0,
      mode: 'idle',
      fromPatrol: false,
      routeIndex: 0,
      routeS: 0,
      routeDir: 1,
      stuck: 0,
      reverseUntil: 0,
      seenPlayer: false,
      role: role === 'chase' ? 0 : 6,
    };
  }

  private pickPatrolRoute(index: number): number {
    const ids = this.routes.map((r) => r.id);
    if (this.mobile) {
      // Am Handy: je eine Streife Stadt, Autobahn und Dorf.
      const wanted = ['stadt', 'autobahn', 'dorf'];
      for (let k = 0; k < wanted.length; k += 1) {
        if (index % 3 === k) {
          const at = ids.indexOf(wanted[k]!);
          if (at >= 0) return at;
        }
      }
      return index % this.routes.length;
    }
    // Am PC: alle Routen der Reihe nach (Stadt, Hafen, Altstadt, Autobahn, Dorf, Land).
    const order = ['stadt', 'hafen', 'autobahn', 'dorf', 'altstadt', 'autobahn-gegen', 'land'];
    const want = order[index % order.length]!;
    const at = ids.indexOf(want);
    return at >= 0 ? at : index % this.routes.length;
  }

  private nextRand(): number {
    this.rand = (this.rand * 1664525 + 1013904223) >>> 0;
    return this.rand / 4294967296;
  }

  private setMessage(text: string): void {
    this.message = text;
    this.messageKey += 1;
    this.messageUntil = this.time + 3.4;
  }

  private applyLevel(next: number, events: PoliceEvent[]): void {
    next = clamp(Math.round(next), 0, POLICE_MAX_LEVEL);
    if (next === this.level) return;
    const prev = this.level;
    this.level = next;
    if (next > prev) {
      this.lastEscalation = this.time;
      this.unseen = 0;
      const msg = POLICE_LEVEL_MESSAGES[next]!;
      this.setMessage(msg);
      events.push({ type: 'escalate', level: next, message: msg });
      if (prev === 0) this.bustMeter = 0;
    } else if (next === 0) {
      this.heat = 0;
      this.setMessage('Fahndung beendet – du bist frei!');
      events.push({ type: 'freed', level: 0, message: this.message ?? undefined });
      this.resetUnits();
    } else {
      const msg = `Fahndung sinkt auf Stufe ${next}.`;
      this.setMessage(msg);
      events.push({ type: 'deescalate', level: next, message: msg });
      this.trimUnits(next);
    }
  }

  /** Setzt Verfolger, Sperren und Hubschrauber zurück (Streifen bleiben). */
  private resetUnits(): void {
    for (const car of this.cars) {
      if (car.mode === 'chase' || car.mode === 'blockade') {
        if (car.fromPatrol && car.mode === 'chase') this.sendToPatrol(car);
        else {
          car.mode = 'idle';
          car.speed = 0;
          car.role = 0;
        }
      }
      car.seenPlayer = false;
    }
    this.spikes.length = 0;
    this.heli.active = false;
    this.heli.seesPlayer = false;
    this.unseen = 0;
    this.bustMeter = 0;
    this.sirenDistance = null;
  }

  private sendToPatrol(car: PoliceCar): void {
    const routeIndex = car.routeIndex >= 0 && car.routeIndex < this.routes.length ? car.routeIndex : 0;
    car.routeIndex = routeIndex;
    car.routeS = nearestRouteS(this.routes[routeIndex]!, car.x, car.z);
    car.routeDir = 1;
    car.mode = 'patrol';
    car.speed = Math.max(9, Math.min(12, car.speed));
    car.fromPatrol = true;
    car.stuck = 0;
    car.reverseUntil = 0;
    car.seenPlayer = false;
    car.role = 0;
  }

  private trimUnits(nextLevel: number): void {
    const desired = chaseCountFor(nextLevel, this.mobile);
    const chase = this.cars.filter((c) => c.mode === 'chase');
    // Weiteste Verfolger zuerst zurück in die Streife schicken.
    chase.sort((a, b) => Math.hypot(b.x - this.lastKnownX, b.z - this.lastKnownZ) - Math.hypot(a.x - this.lastKnownX, a.z - this.lastKnownZ));
    for (const car of chase) {
      if (chase.filter((c) => c.mode === 'chase').length <= desired) break;
      if (car.fromPatrol) this.sendToPatrol(car);
      else {
        car.mode = 'idle';
        car.speed = 0;
        car.role = 0;
      }
    }
    const blockWanted = blockadeCountFor(nextLevel, this.mobile);
    let blockActive = this.cars.filter((c) => c.mode === 'blockade');
    while (blockActive.length > blockWanted) {
      const car = blockActive.pop()!;
      car.mode = 'idle';
      car.speed = 0;
      car.role = 0;
    }
    if (blockWanted === 0) this.spikes.length = 0;
    else this.spikes.length = Math.min(this.spikes.length, blockWanted);
  }

  /** Für Tests/Dev: Stufe direkt setzen. */
  devSetLevel(level: number): void {
    const l = clamp(Math.round(level), 0, POLICE_MAX_LEVEL);
    this.heat = l === 0 ? 0 : Math.min(100, POLICE_LEVEL_HEAT[l]! + 0.5);
    const events: PoliceEvent[] = [];
    this.applyLevel(levelForHeat(this.heat), events);
    if (l > 0) this.unseen = 0;
  }

  devAddHeat(amount: number): void {
    this.heat = clamp(this.heat + amount, 0, 100);
    this.graceUntil = -1;
    const events: PoliceEvent[] = [];
    this.applyLevel(levelForHeat(this.heat), events);
  }

  hud(): PoliceHud {
    const active = this.cars.filter((c) => c.mode !== 'idle').length;
    return {
      level: this.level,
      maxLevel: POLICE_MAX_LEVEL,
      heat: Math.round(this.heat * 10) / 10,
      heatPercent: Math.round(this.heat),
      chaseUnits: this.cars.filter((c) => c.mode === 'chase').length,
      totalUnits: active,
      helicopter: this.heli.active,
      seen: this.seen,
      unseen: Math.round(this.unseen * 10) / 10,
      grace: evadeGrace(this.level),
      bust: Math.round(clamp(this.bustMeter / CAUGHT_AFTER, 0, 1) * 100),
      message: this.time < this.messageUntil ? this.message : null,
      messageKey: this.messageKey,
      sirenDistance: this.sirenDistance === null ? null : Math.round(this.sirenDistance),
    };
  }

  debug(): PoliceDebug {
    return {
      level: this.level,
      heat: Math.round(this.heat * 10) / 10,
      unseen: Math.round(this.unseen * 10) / 10,
      bust: Math.round(this.bustMeter * 100) / 100,
      heli: this.heli.active,
      heliSees: this.heli.seesPlayer,
      chase: this.cars.filter((c) => c.mode === 'chase').length,
      patrol: this.cars.filter((c) => c.mode === 'patrol').length,
      blockades: this.cars.filter((c) => c.mode === 'blockade').length,
      spikes: this.spikes.length,
      siren: this.sirenDistance === null ? null : Math.round(this.sirenDistance),
      cars: this.cars
        .filter((c) => c.mode !== 'idle')
        .map((c) => ({ id: c.id, mode: c.mode, x: Math.round(c.x * 10) / 10, z: Math.round(c.z * 10) / 10, speed: Math.round(c.speed * 10) / 10 })),
    };
  }

  /** v1.28: Während eines Rennens sind alle Einheiten ausgesetzt; Fahndungsstufe bleibt erhalten. */
  get suspendedForRace(): boolean {
    return this.raceSuspended;
  }

  /** v1.34: Fahndung für ein Mehrspieler-Rennen merken, ausblenden und danach wiederherstellen. */
  captureWantedState(): WantedSnapshot {
    return { level: this.level, heat: this.heat };
  }

  /** v1.34: Fahndung im Mehrspieler-Rennen ausblenden (HUD zeigt keine Stufe, keine Meldung). */
  hideWantedForRace(): void {
    this.level = 0;
    this.heat = 0;
    this.unseen = 0;
    this.bustMeter = 0;
    this.seen = false;
    this.sirenDistance = null;
    this.message = null;
    this.messageUntil = 0;
    this.heli.active = false;
    this.heli.seesPlayer = false;
    this.spikes.length = 0;
  }

  /** v1.34: Fahndung nach dem Mehrspieler-Rennen wieder wie vor dem Rennen setzen. */
  restoreWantedState(snapshot: WantedSnapshot | null): void {
    if (!snapshot) return;
    const level = clamp(Math.round(snapshot.level), 0, POLICE_MAX_LEVEL);
    const heat = clamp(snapshot.heat, 0, 100);
    this.heat = level === 0 ? heat : Math.max(heat, POLICE_LEVEL_HEAT[level] ?? 0);
    if (level > 0) {
      const events: PoliceEvent[] = [];
      this.applyLevel(level, events);
      this.unseen = 0;
    } else {
      this.level = 0;
    }
  }

  /** v1.28: Setzt Streifen, Verfolger, Sperren, Nagelbänder und Hubschrauber für ein Rennen aus. */
  setRaceSuspended(on: boolean): void {
    if (on === this.raceSuspended) return;
    this.raceSuspended = on;
    if (on) {
      this.raceResumePatrol = [];
      for (const car of this.cars) {
        if (car.mode === 'idle') continue;
        if (car.mode === 'patrol' || (car.mode === 'chase' && car.fromPatrol)) this.raceResumePatrol.push(car.id);
        car.mode = 'idle';
        car.speed = 0;
        car.role = 0;
        car.seenPlayer = false;
      }
      this.spikes.length = 0;
      this.heli.active = false;
      this.heli.seesPlayer = false;
      this.seen = false;
      this.unseen = 0;
      this.bustMeter = 0;
      this.sirenDistance = null;
    } else {
      for (const id of this.raceResumePatrol) {
        const car = this.cars[id];
        if (car && car.mode === 'idle') this.sendToPatrol(car);
      }
      this.raceResumePatrol = [];
    }
  }

  /** Blockiert diese Stelle ein Polizeifahrzeug (für die Spielerphysik)? */
  blocksAt(x: number, z: number): boolean {
    if (this.raceSuspended) return false;
    for (const car of this.cars) {
      if (car.mode === 'idle') continue;
      const r = car.mode === 'blockade' ? 2.5 : 2.15;
      const dx = x - car.x;
      const dz = z - car.z;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }

  private sightRange(): number {
    return (this.mobile ? 80 : SIGHT_RANGE) + this.level * 5;
  }

  update(input: PoliceUpdateInput): PoliceEvent[] {
    const dt = clamp(input.dt, 0, 0.1);
    this.time = input.time;
    const events: PoliceEvent[] = [];
    if (this.raceSuspended) return events;
    const inf = input.infractions ?? {};

    // 1. Vergehen sammeln (nur nach der kurzen Schonzeit nach einer Strafe).
    if (this.time >= this.graceUntil) {
      // Zu schnell fahren zählt nur, solange die Polizei einen sieht (oder noch keine Fahndung läuft).
      if (inf.speeding && (this.level === 0 || this.seen || this.unseen < 0.8)) this.heat += 5.5 * dt;
      if (inf.crash && this.time >= this.crashCooldown) {
        this.heat += 16;
        this.crashCooldown = this.time + 2.4;
      }
      if (inf.hitPolice && this.time >= this.policeCooldown) {
        this.heat += 24;
        this.policeCooldown = this.time + 2.2;
      }
      if (inf.hitTraffic && this.time >= this.trafficCooldown) {
        this.heat += 12;
        this.trafficCooldown = this.time + 3;
      }
      if (inf.redLight && this.time >= this.redCooldown) {
        this.heat += 14;
        this.redCooldown = this.time + 2.2;
      }
    }
    this.heat = clamp(this.heat, 0, 100);
    if (this.level > 0 || this.heat >= POLICE_LEVEL_HEAT[1]!) {
      this.applyLevel(levelForHeat(this.heat), events);
    }

    // 2. Hubschrauber (nur Stufe 5) mit begrenzter Lichtfolge.
    this.updateHeli(input, dt);

    // 3. Sicht prüfen: Verfolger, Sperren, Streifen in der Nähe und Hubschrauberlicht.
    let groundSeen = false;
    let nearestSiren = Infinity;
    const sight = this.sightRange();
    // v1.18: Bei mehr als 144 km/h reißt der Sichtkontakt der Verfolger früher ab (65 % der Sichtweite).
    const chaseSight = Math.abs(input.speed) > 40 ? sight * 0.65 : sight;
    for (const car of this.cars) {
      if (car.mode === 'idle') {
        car.seenPlayer = false;
        continue;
      }
      const d = Math.hypot(car.x - input.x, car.z - input.z);
      let sees = false;
      if (this.level > 0) {
        if (car.mode === 'chase') {
          sees = d <= chaseSight;
          if (d < nearestSiren) nearestSiren = d;
        } else if (car.mode === 'blockade') sees = d <= 50;
        else sees = d <= 58;
      }
      car.seenPlayer = sees;
      if (sees) groundSeen = true;
    }
    const heliSees = this.level >= POLICE_MAX_LEVEL && this.heli.active && this.heli.seesPlayer;
    const anySeen = groundSeen || heliSees;
    this.seen = this.level > 0 && anySeen;
    this.sirenDistance = nearestSiren < SIREN_RANGE ? nearestSiren : null;

    if (this.level > 0) {
      if (anySeen) {
        this.unseen = 0;
        this.lastKnownX = input.x;
        this.lastKnownZ = input.z;
        // Bleibt die Polizei dran, wird es langsam schlimmer.
        if (this.level < POLICE_MAX_LEVEL && this.time >= this.graceUntil) this.heat = Math.min(100, this.heat + 0.45 * dt);
        this.applyLevel(levelForHeat(this.heat), events);
      } else {
        this.unseen += dt;
        if (this.unseen >= evadeGrace(this.level) && this.time >= this.graceUntil) {
          this.heat = Math.max(0, this.heat - (10 + this.level * 2.5) * dt);
          const next = levelForHeat(this.heat);
          const dropTo = next < this.level && this.heat < POLICE_LEVEL_HEAT[this.level]! - 3 ? this.level - 1 : this.level;
          if (dropTo < this.level) this.applyLevel(dropTo, events);
        }
      }
    } else {
      this.unseen = 0;
      // Ohne Fahndung merken wir uns, wo der Spieler gerade ist (Startpunkt für Verfolger).
      this.lastKnownX = input.x;
      this.lastKnownZ = input.z;
    }

    // 4. Einheiten passend zur Stufe verteilen (Verfolger, Sperren, Nagelbänder).
    this.manageUnits(input, events);

    // 5. Fahrzeuge bewegen.
    for (const car of this.cars) {
      if (car.mode === 'patrol') this.updatePatrol(car, dt, input.isBlocked);
      else if (car.mode === 'chase') this.updateChase(car, input, dt);
      // blockade: steht still, yaw bleibt.
    }
    this.separateCars(input.isBlocked);

    // 6. Nagelbänder prüfen.
    for (const spike of this.spikes) {
      if (spike.used) continue;
      const d = Math.hypot(spike.x - input.x, spike.z - input.z);
      if (d < 4.2 && Math.abs(input.speed) > 3) {
        spike.used = true;
        const msg = 'Nagelband! Reifen platt.';
        this.setMessage(msg);
        events.push({ type: 'spike', level: this.level, message: msg });
      }
    }

    // 7. Erwischt werden: lange genug direkt dahinter oder Berührung.
    if (this.level > 0 && this.time >= this.graceUntil) {
      let close = false;
      const fx = Math.sin(input.yaw);
      const fz = Math.cos(input.yaw);
      for (const car of this.cars) {
        if (car.mode !== 'chase' && car.mode !== 'blockade') continue;
        const dx = car.x - input.x;
        const dz = car.z - input.z;
        const d = Math.hypot(dx, dz);
        const behind = dx * fx + dz * fz < -0.4;
        if (d < 3.15 || (behind && d < 5.8)) {
          close = true;
          break;
        }
      }
      if (close) this.bustMeter += dt * (this.level >= 3 ? 1.25 : 1.0);
      else this.bustMeter = Math.max(0, this.bustMeter - dt * 0.9);
      if (this.bustMeter >= CAUGHT_AFTER) {
        const lvl = this.level;
        const fine = POLICE_FINES[lvl]!;
        this.bustMeter = 0;
        this.heat = 0;
        this.level = 0;
        this.resetUnits();
        this.graceUntil = this.time + 4;
        this.setMessage(`Erwischt – Strafe ${fine} €`);
        events.push({ type: 'caught', level: lvl, fine, message: `Erwischt – Strafe ${fine} €` });
      }
    }

    return events;
  }

  private updateHeli(p: PoliceUpdateInput, dt: number): void {
    if (this.level < POLICE_MAX_LEVEL) {
      this.heli.active = false;
      this.heli.seesPlayer = false;
      return;
    }
    const h = this.heli;
    if (!h.active) {
      h.active = true;
      h.x = p.x + Math.sin(p.yaw) * 28 - Math.cos(p.yaw) * 10;
      h.z = p.z + Math.cos(p.yaw) * 28 + Math.sin(p.yaw) * 10;
      h.y = 10.5;
      h.lightX = p.x;
      h.lightZ = p.z;
      h.seesPlayer = true;
    }
    const pv = Math.hypot(p.vx, p.vz);
    const fx = pv > 3 ? p.vx / pv : Math.sin(p.yaw);
    const fz = pv > 3 ? p.vz / pv : Math.cos(p.yaw);
    // Hubschrauber schwebt schräg vor/neben dem Spieler, damit er im Bild bleibt.
    const wantX = p.x + fx * 28 - fz * 10;
    const wantZ = p.z + fz * 28 + fx * 10;
    const k = Math.min(1, dt * 1.1);
    h.x += (wantX - h.x) * k;
    h.z += (wantZ - h.z) * k;
    h.y = 10.5 + Math.sin(this.time * 0.8) * 0.4;
    h.rotor += dt * 17;
    // Scheinwerfer folgt mit begrenzter Geschwindigkeit: bei schneller Fahrt fällt er zurück.
    const dx = p.x - h.lightX;
    const dz = p.z - h.lightZ;
    const dist = Math.hypot(dx, dz);
    const step = (this.mobile ? 14 : 15.5) * dt;
    if (dist <= step) {
      h.lightX = p.x;
      h.lightZ = p.z;
    } else {
      h.lightX += (dx / dist) * step;
      h.lightZ += (dz / dist) * step;
    }
    h.seesPlayer = Math.hypot(p.x - h.lightX, p.z - h.lightZ) < HELI_LIGHT_RADIUS;
  }

  private manageUnits(input: PoliceUpdateInput, events: PoliceEvent[]): void {
    if (this.level === 0) return;
    // Ohne Sicht richtet sich alles nach der letzten bekannten Stelle (kein Herbeizaubern neben dem Spieler).
    const ax = this.seen ? input.x : this.lastKnownX;
    const az = this.seen ? input.z : this.lastKnownZ;
    const desired = chaseCountFor(this.level, this.mobile);
    let chase = this.cars.filter((c) => c.mode === 'chase');
    while (chase.length > desired) {
      chase.sort((a, b) => Math.hypot(b.x - ax, b.z - az) - Math.hypot(a.x - ax, a.z - az));
      const car = chase.shift()!;
      if (car.fromPatrol) this.sendToPatrol(car);
      else {
        car.mode = 'idle';
        car.speed = 0;
        car.role = 0;
      }
    }
    while (chase.length < desired) {
      // Bevorzugt nächste Streife abziehen, sonst Reservetwagen hinter dem Spieler rufen.
      let best: PoliceCar | null = null;
      let bestD = Infinity;
      const patrolCount = this.cars.filter((c) => c.mode === 'patrol').length;
      if (patrolCount > 1) {
        for (const car of this.cars) {
          if (car.mode !== 'patrol') continue;
          const d = Math.hypot(car.x - ax, car.z - az);
          if (d < bestD && d < 60) {
            bestD = d;
            best = car;
          }
        }
      }
      if (best) {
        best.mode = 'chase';
        best.fromPatrol = true;
        best.speed = Math.max(best.speed, 16);
        best.stuck = 0;
        best.reverseUntil = 0;
        chase.push(best);
        continue;
      }
      const slot = this.cars.find((c) => c.mode === 'idle' && c.role === 0 && !c.fromPatrol && chase.every((ch) => ch.id !== c.id) && c.id >= this.maxPatrol && c.id < this.maxPatrol + this.maxChase);
      if (!slot) {
        const fallback = this.cars.find((c) => c.mode === 'patrol');
        if (!fallback) break;
        fallback.mode = 'chase';
        fallback.fromPatrol = true;
        fallback.speed = 20;
        chase.push(fallback);
        continue;
      }
      const spawn = this.spawnPointNear(input, input.isBlocked, ax, az);
      slot.x = spawn.x;
      slot.z = spawn.z;
      slot.yaw = Math.atan2(ax - spawn.x, az - spawn.z);
      slot.speed = 14;
      slot.mode = 'chase';
      slot.fromPatrol = false;
      slot.stuck = 0;
      slot.reverseUntil = 0;
      slot.role = 0;
      chase.push(slot);
    }
    // Rollen für die Anzeige (1..5 = Stufe, 6 = Sperre).
    for (const car of this.cars) {
      if (car.mode === 'chase') car.role = this.level as 1 | 2 | 3 | 4 | 5;
      else if (car.mode === 'blockade') car.role = 6;
      else if (car.mode === 'patrol') car.role = 0;
    }

    // Straßensperren und Nagelbänder ab Stufe 4.
    const blockWanted = blockadeCountFor(this.level, this.mobile);
    const blockCars = this.cars.filter((c) => c.mode === 'blockade');
    if (blockWanted < blockCars.length) {
      for (let i = blockWanted; i < blockCars.length; i += 1) {
        const c = blockCars[i]!;
        c.mode = 'idle';
        c.speed = 0;
        c.role = 0;
      }
      this.spikes.length = Math.min(this.spikes.length, blockWanted);
    } else if (blockWanted > blockCars.length) {
      const pv = Math.hypot(input.vx, input.vz);
      const moveFx = pv > 3 ? input.vx / pv : Math.sin(input.yaw);
      const moveFz = pv > 3 ? input.vz / pv : Math.cos(input.yaw);
      const fx = this.seen ? moveFx : Math.sin(input.yaw);
      const fz = this.seen ? moveFz : Math.cos(input.yaw);
      const dist = this.level >= 5 ? 165 : 125;
      let placed = false;
      for (const lat of [0, 4, -4, 8, -8]) {
        for (const along of [0, 35, -30, 65]) {
          const bx = ax + fx * (dist + along) - fz * lat;
          const bz = az + fz * (dist + along) + fx * lat;
          if (Math.hypot(bx, bz) > 1080) continue;
          if (input.isBlocked(bx, bz)) continue;
          // Nicht direkt vor eine Wand oder auf eine andere Sperre setzen.
          if (this.cars.some((c) => c.mode === 'blockade' && Math.hypot(c.x - bx, c.z - bz) < 30)) continue;
          const slot = this.cars.find((c) => c.mode === 'idle' && c.role === 6 && c.id >= this.maxPatrol + this.maxChase);
          if (!slot) break;
          slot.x = bx;
          slot.z = bz;
          slot.yaw = Math.atan2(ax - bx, az - bz) + Math.PI / 2;
          slot.mode = 'blockade';
          slot.speed = 0;
          slot.fromPatrol = false;
          slot.role = 6;
          const sx = bx - fx * 26;
          const sz = bz - fz * 26;
          if (!input.isBlocked(sx, sz)) this.spikes.push({ x: sx, z: sz, yaw: Math.atan2(fx, fz) + Math.PI / 2, used: false });
          placed = true;
          events.push({ type: 'escalate', level: this.level });
          break;
        }
        if (placed) break;
      }
    }
  }

  private spawnPointNear(p: PoliceUpdateInput, isBlocked: (x: number, z: number) => boolean, ax: number = p.x, az: number = p.z): { x: number; z: number } {
    // Hinter dem Spieler (entgegen der Fahrtrichtung), mit Ausweichwinkeln.
    const pv = Math.hypot(p.vx, p.vz);
    const fx = pv > 3 ? p.vx / pv : Math.sin(p.yaw);
    const fz = pv > 3 ? p.vz / pv : Math.cos(p.yaw);
    const base = Math.atan2(-fx, -fz);
    const offsets = [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.4, -2.4, Math.PI];
    const dists = [88, 78, 96, 68];
    for (const dist of dists) {
      for (const off of offsets) {
        const a = base + off + (this.nextRand() - 0.5) * 0.2;
        const x = ax + Math.sin(a) * dist;
        const z = az + Math.cos(a) * dist;
        if (Math.hypot(x, z) > 1080) continue;
        if (isBlocked(x, z)) continue;
        if (Math.hypot(x - p.x, z - p.z) < 40) continue;
        return { x, z };
      }
    }
    return { x: p.x + Math.sin(base) * 60, z: p.z + Math.cos(base) * 60 };
  }

  private updatePatrol(car: PoliceCar, dt: number, isBlocked: (x: number, z: number) => boolean): void {
    const route = this.routes[car.routeIndex] ?? this.routes[0]!;
    const total = routeTotal(route);
    if (total <= 0) return;
    if (route.closed) {
      car.routeS = ((car.routeS + car.speed * dt) % total + total) % total;
    } else {
      car.routeS += car.speed * dt * car.routeDir;
      if (car.routeS >= total) {
        car.routeS = total;
        car.routeDir = -1;
      } else if (car.routeS <= 0) {
        car.routeS = 0;
        car.routeDir = 1;
      }
    }
    const p = routeSample(route, car.routeS);
    const ahead = routeSample(route, car.routeS + car.routeDir * 3.0);
    let useYaw = car.yaw;
    if (Math.hypot(ahead.x - p.x, ahead.z - p.z) > 0.25) {
      useYaw = Math.atan2(ahead.x - p.x, ahead.z - p.z);
    }
    car.yaw = turnToward(car.yaw, useYaw, dt * 2.6);
    // Strecken liegen auf Straßen; falls doch etwas im Weg ist, bleibt der Wagen stehen.
    if (!isBlocked(p.x, p.z)) {
      car.x = p.x;
      car.z = p.z;
    }
  }

  private updateChase(car: PoliceCar, p: PoliceUpdateInput, dt: number): void {
    const level = this.level;
    const dx = p.x - car.x;
    const dz = p.z - car.z;
    const dist = Math.hypot(dx, dz);
    const pv = Math.hypot(p.vx, p.vz);
    const knowsPlayer = this.unseen < 0.8 && this.level > 0;
    const kx = knowsPlayer ? p.x : this.lastKnownX;
    const kz = knowsPlayer ? p.z : this.lastKnownZ;
    // Stufe 1 fährt ruhig hinterher, ab Stufe 3 zügig, Stufe 5 hält mit dem Hubschrauber mit.
    // Stufe 1 ist ein ruhiger Streifenwagen, danach wird es zügiger; Stufe 5 hält mit.
    const pace = this.mobile ? [0, 22, 23, 24, 25, 26] : [0, 24, 25, 26, 27, 28];
    const baseMax = pace[clamp(level, 0, 5)]!;
    let targetSpeed = baseMax;
    let tx = kx;
    let tz = kz;

    if (knowsPlayer) {
      const leadT = Math.min(1.25, dist / Math.max(12, pv + 6)) * (0.3 + level * 0.13);
      tx = p.x + p.vx * leadT;
      tz = p.z + p.vz * leadT;
      if (level >= 3 && dist < 34 && dist > 4.5 && pv > 3) {
        // Blocken: vor den Spieler setzen und dort langsamer werden (kein Rammen).
        const blockLead = Math.min(0.95, dist / Math.max(10, pv));
        tx = p.x + p.vx * blockLead;
        tz = p.z + p.vz * blockLead;
        if (dist < 16) targetSpeed = Math.min(targetSpeed, 11 + dist * 0.55);
      }
    } else {
      // Zur letzten bekannten Stelle fahren und dort absuchen.
      const dk = Math.hypot(kx - car.x, kz - car.z);
      if (dk > 22) {
        tx = kx;
        tz = kz;
        targetSpeed = Math.min(targetSpeed, baseMax * 0.92);
      } else {
        const ang = car.id * 1.9 + this.time * 0.4;
        tx = kx + Math.cos(ang) * 13;
        tz = kz + Math.sin(ang) * 13;
        targetSpeed = Math.min(targetSpeed, 15);
        if (dist < 8) targetSpeed = 5;
      }
    }

    // Abstand halten: nicht dauernd auffahren.
    if (dist < 4.4 && dist > 0.001) {
      targetSpeed = Math.min(targetSpeed, Math.max(0, car.speed * 0.55));
      // Leicht seitlich versetzen statt mitten rein.
      const side = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw) >= 0 ? 1 : -1;
      tx = p.x + Math.cos(p.yaw) * side * 2.2 - (dx / dist) * 1.5;
      tz = p.z - Math.sin(p.yaw) * side * 2.2 - (dz / dist) * 1.5;
    }

    // Rückwärts rangieren, wenn festgefahren.
    const reversing = this.time < car.reverseUntil;
    if (reversing) {
      const bx = car.x - Math.sin(car.yaw) * 5.5 * dt;
      const bz = car.z - Math.cos(car.yaw) * 5.5 * dt;
      if (!p.isBlocked(bx, bz) && !p.isBlocked(bx - Math.sin(car.yaw) * 1.8, bz - Math.cos(car.yaw) * 1.8)) {
        car.x = bx;
        car.z = bz;
      }
      car.speed = Math.max(0, car.speed - 16 * dt);
      // Beim Rückwärtsfahren in die Gegenrichtung lenken.
      const errR = wrapAngle(Math.atan2(tx - car.x, tz - car.z) - car.yaw);
      car.yaw -= clamp(-errR, -1, 1) * dt * 1.4;
      if (!reversing) car.stuck = 0;
      return;
    }

    const desired = Math.atan2(tx - car.x, tz - car.z);
    const err = wrapAngle(desired - car.yaw);
    if (car.speed < targetSpeed) car.speed = Math.min(targetSpeed, car.speed + 10.5 * dt);
    else car.speed = Math.max(targetSpeed, car.speed - 14 * dt);
    car.speed = clamp(car.speed, 0, baseMax + 0.5);

    // Lenkung (bei niedrigem Tempo etwas träger, kein Drehen auf der Stelle).
    const maxTurn = clamp(0.55 + Math.abs(car.speed) * 0.045, 0.55, 2.1) * dt;
    car.yaw += clamp(err * 2.8, -maxTurn, maxTurn);
    if (car.speed < 1.2 && Math.abs(err) > 0.5) car.yaw += clamp(err, -1, 1) * dt * 0.9;

    // Wandkollision: Mittelpunkt und Front prüfen, sonst steht der Wagen.
    const step = car.speed * dt;
    const nx = car.x + Math.sin(car.yaw) * step;
    const nz = car.z + Math.cos(car.yaw) * step;
    const fx = nx + Math.sin(car.yaw) * 1.9;
    const fz = nz + Math.cos(car.yaw) * 1.9;
    if (step > 0.0001 && (p.isBlocked(nx, nz) || p.isBlocked(fx, fz))) {
      car.speed *= 0.3;
      car.stuck += dt;
      car.yaw += (err >= 0 ? 1 : -1) * dt * 1.1;
      if (car.stuck > 0.75) {
        car.reverseUntil = this.time + 1.0;
        car.stuck = 0;
      }
    } else {
      car.x = nx;
      car.z = nz;
      car.stuck = Math.max(0, car.stuck - dt * 0.6);
    }

    // Sanft vom Spieler wegschieben, nie durch Wände.
    const sdx = car.x - p.x;
    const sdz = car.z - p.z;
    const sd = Math.hypot(sdx, sdz);
    if (sd < 2.65 && sd > 0.001) {
      const px = p.x + (sdx / sd) * 2.65;
      const pz = p.z + (sdz / sd) * 2.65;
      if (!p.isBlocked(px, pz)) {
        car.x = px;
        car.z = pz;
      } else {
        car.speed = 0;
      }
      car.speed *= 0.75;
    }
  }

  private separateCars(isBlocked: (x: number, z: number) => boolean): void {
    const active = this.cars.filter((c) => c.mode !== 'idle');
    for (let i = 0; i < active.length; i += 1) {
      for (let j = i + 1; j < active.length; j += 1) {
        const a = active[i]!;
        const b = active[j]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= 3.7 || d < 0.001) continue;
        const push = (3.7 - d) * 0.5;
        const ux = dx / d;
        const uz = dz / d;
        // Sperrfahrzeuge bleiben stehen; nur der andere Wagen weicht aus.
        if (a.mode === 'blockade' && b.mode !== 'blockade') {
          const nx = b.x + ux * push * 2;
          const nz = b.z + uz * push * 2;
          if (!isBlocked(nx, nz)) {
            b.x = nx;
            b.z = nz;
          }
        } else if (b.mode === 'blockade' && a.mode !== 'blockade') {
          const nx = a.x - ux * push * 2;
          const nz = a.z - uz * push * 2;
          if (!isBlocked(nx, nz)) {
            a.x = nx;
            a.z = nz;
          }
        } else if (a.mode !== 'blockade' && b.mode !== 'blockade') {
          const ax = a.x - ux * push;
          const az = a.z - uz * push;
          const bx = b.x + ux * push;
          const bz = b.z + uz * push;
          if (!isBlocked(ax, az)) {
            a.x = ax;
            a.z = az;
          }
          if (!isBlocked(bx, bz)) {
            b.x = bx;
            b.z = bz;
          }
        }
      }
    }
  }
}
