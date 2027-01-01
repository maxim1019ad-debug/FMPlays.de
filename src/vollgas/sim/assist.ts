/**
 * Vollgas v1.16: Milde Lenkhilfe.
 * Sie lenkt nur mit, wenn der Wagen auf eine Wand, aus der Rennstrecke oder an den
 * Drift-Rand läuft, und bremst frühzeitig vor zu engen Kurven. Gas, Bremse und
 * Lenkung des Spielers bleiben erhalten; abschaltbar in den Einstellungen.
 */
import { steerLimit, type VehicleInput, type VehicleState } from './physics.ts';
import type { VehicleSpec } from './vehicles.ts';
import { projectOnRoute, routePoseAt, type RaceRoute } from './race.ts';

export interface AssistArena {
  x: number;
  z: number;
  radius: number;
}

export interface AssistContext {
  isBlocked: (x: number, z: number) => boolean;
  route?: RaceRoute | null;
  arena?: AssistArena | null;
  /** v1.18: Sensor-Zwischenspeicher (max. 1–2 Kollisionsabfragen pro Bild statt bis zu 23). */
  cache?: AssistCache;
}

export interface AssistCache {
  centerNear: boolean;
  centerMid: boolean;
  centerFar: boolean;
  leftNear: boolean;
  leftFar: boolean;
  rightNear: boolean;
  rightFar: boolean;
  cornerFL: boolean;
  cornerFR: boolean;
  sideL: boolean;
  sideR: boolean;
  cursor: number;
  /** Gezählte Kollisionsabfragen seit Erstellung. */
  queries: number;
  /** Bilder, in denen der Speicher aktualisiert wurde. */
  frames: number;
  /** Abfragen im letzten Bild (1 oder 2). */
  budget: number;
  lastX: number;
  lastZ: number;
  primed: boolean;
}

/** Leerer Sensor-Speicher; bei Bedarf pro Engine (oder Test) neu anlegen. */
export function createAssistCache(): AssistCache {
  return {
    centerNear: false,
    centerMid: false,
    centerFar: false,
    leftNear: false,
    leftFar: false,
    rightNear: false,
    rightFar: false,
    cornerFL: false,
    cornerFR: false,
    sideL: false,
    sideR: false,
    cursor: 0,
    queries: 0,
    frames: 0,
    budget: 0,
    lastX: 0,
    lastZ: 0,
    primed: false,
  };
}

const ASSIST_PROBE_COUNT = 11;
let fallbackCache: AssistCache | null = null;

function clearAssistCache(cache: AssistCache): void {
  cache.centerNear = false;
  cache.centerMid = false;
  cache.centerFar = false;
  cache.leftNear = false;
  cache.leftFar = false;
  cache.rightNear = false;
  cache.rightFar = false;
  cache.cornerFL = false;
  cache.cornerFR = false;
  cache.sideL = false;
  cache.sideR = false;
  cache.cursor = 0;
}

/**
 * v1.18: Führt pro Bild höchstens 2 Sonden aus (bei Schrittgeschwindigkeit 1) und
 * verteilt die 11 Wandfühler reihum. Jeder Fühler wird so etwa alle 5–6 Bilder
 * erneuert (bei 60 fps rund 0,09 s); das Ergebnis bleibt zwischengespeichert.
 */
function updateAssistCache(
  cache: AssistCache,
  isBlocked: (x: number, z: number) => boolean,
  state: VehicleState,
  fx: number,
  fz: number,
  rx: number,
  rz: number,
  speed: number,
): void {
  if (cache.primed) {
    const dx = state.x - cache.lastX;
    const dz = state.z - cache.lastZ;
    // Nach Zurücksetzen/Teleport sind alte Sonden ungültig.
    if (dx * dx + dz * dz > 36 * 36) clearAssistCache(cache);
  } else {
    clearAssistCache(cache);
    cache.primed = true;
  }
  cache.lastX = state.x;
  cache.lastZ = state.z;
  cache.frames += 1;
  const budget = speed < 3 ? 1 : 2;
  cache.budget = budget;
  const ray = (angle: number, dist: number): boolean => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return isBlocked(state.x + (fx * c + rx * s) * dist, state.z + (fz * c + rz * s) * dist);
  };
  for (let n = 0; n < budget; n += 1) {
    const idx = cache.cursor % ASSIST_PROBE_COUNT;
    cache.cursor = (idx + 1) % ASSIST_PROBE_COUNT;
    let hit = false;
    switch (idx) {
      case 0: // vordere linke Ecke
        hit = isBlocked(state.x + fx * 2.5 - rx * 1.05, state.z + fz * 2.5 - rz * 1.05);
        cache.cornerFL = hit;
        break;
      case 1: // Mitte nah (alte 2,8–4,2 m)
        cache.centerNear = ray(0, 4.2);
        break;
      case 2: // vordere rechte Ecke
        hit = isBlocked(state.x + fx * 2.5 + rx * 1.05, state.z + fz * 2.5 + rz * 1.05);
        cache.cornerFR = hit;
        break;
      case 3: // links nah
        cache.leftNear = ray(-0.36, 4.2);
        break;
      case 4: // mittlere linke Seite
        cache.sideL = isBlocked(state.x - rx * 1.15, state.z - rz * 1.15);
        break;
      case 5: // rechts nah
        cache.rightNear = ray(0.36, 4.2);
        break;
      case 6: // mittlere rechte Seite
        cache.sideR = isBlocked(state.x + rx * 1.15, state.z + rz * 1.15);
        break;
      case 7: // Mitte mittel (alte 5,6–7,0 m)
        cache.centerMid = ray(0, 6.9);
        break;
      case 8: // links fern (alte 8,4–9,8 m)
        cache.leftFar = ray(-0.36, 9.8);
        break;
      case 9: // rechts fern
        cache.rightFar = ray(0.36, 9.8);
        break;
      default: // Mitte fern (alte 8,4–11,2 m)
        cache.centerFar = ray(0, 10.5);
        break;
    }
    cache.queries += 1;
  }
}

function wrapAngle(a: number): number {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Ein Eingabeschritt mit Lenkhilfe. Gibt eine neue Eingabe zurück, ändert die alte nicht. */
export function applySteeringAssist(input: VehicleInput, state: VehicleState, spec: VehicleSpec, ctx: AssistContext, dt: number): VehicleInput {
  const out: VehicleInput = { ...input };
  const speed = Math.abs(state.speed);
  const fx = Math.sin(state.yaw);
  const fz = Math.cos(state.yaw);
  // Rechts der Fahrtrichtung (positiver Lenkwert dreht yaw nach unten = rechts).
  const rx = -fz;
  const rz = fx;

  let steer = out.steer;
  let steerWeight = 0;
  let steerTarget = out.steer;
  let brakeAdd = 0;
  let cutThrottle = false;

  const addSteer = (target: number, weight: number) => {
    if (weight <= 0) return;
    steer = steer * (1 - weight) + target * weight;
    steerWeight = Math.max(steerWeight, weight);
    steerTarget = target;
  };

  // 1) Rennstrecke: auf der Fahrbahn halten und vor engen Kurven früh bremsen.
  if (ctx.route && speed > 2) {
    const route = ctx.route;
    const proj = projectOnRoute(route, state.x, state.z);
    const look = clamp(4.2 + speed * 0.38, 4.5, 10.5);
    const lane = clamp(-proj.lateral * 0.35, -0.85, 0.85);
    const target = routePoseAt(route, proj.s + look, lane);
    const desired = Math.atan2(target.x - state.x, target.z - state.z);
    const err = wrapAngle(desired - state.yaw);
    const latNeed = (Math.abs(proj.lateral) - route.maxLat * 0.42) / Math.max(0.2, route.maxLat * 0.5);
    const angNeed = (Math.abs(err) - 0.08) / 0.32;
    const weight = clamp(Math.max(latNeed, angNeed), 0, 1) * 0.6;
    if (weight > 0.01) addSteer(clamp(-err * 1.55, -1, 1), weight);

    // Kurvengeschwindigkeit der Strecke ist mit 12 m/s² gerechnet. v1.19: Die Hilfe bremst
    // nur noch auf 90 % statt 60 % der Kurvengeschwindigkeit und plant mit 7,2 m/s²
    // Verzögerung, damit Rennen mit Standard-Lenkhilfe nicht unnötig langsam werden.
    // cornerSpeed hängt an den Stützpunkten, nicht an der Bogenlänge: Punktindex suchen.
    const len = route.length;
    const pts = route.points;
    const pn = pts.length;
    const cornerSpeedAt = (s: number): number => {
      let w = ((s % len) + len) % len;
      let acc = 0;
      for (let i = 0; i < pn; i += 1) {
        const a = pts[i]!;
        const b = pts[(i + 1) % pn]!;
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        if (acc + d > w) return route.cornerSpeed[i] ?? 30;
        acc += d;
      }
      return route.cornerSpeed[pn - 1] ?? 30;
    };
    let allowedNow = Infinity;
    for (let d = 0; d <= 60; d += 3) {
      // v1.29: Auf der Autobahn ist cornerSpeed das echte Kurventempo (34 an den
      // Anschlusstellen, 50 auf den Geraden); der 0,9-Faktor wuerde die Geraden auf
      // 136 km/h deckeln und das Rennen gegen die 140-150 km/h schnelle KI ungewinnbar machen.
      const cs = cornerSpeedAt(proj.s + d) * (route.id === 'autobahn' ? 1 : 0.9);
      const allowed = Math.sqrt(cs * cs + 2 * 7.2 * d);
      if (allowed < allowedNow) allowedNow = allowed;
    }
    if (speed > allowedNow + 0.1) {
      brakeAdd = Math.max(brakeAdd, clamp((speed - allowedNow) / 1.8 + 0.3, 0.3, 1));
      cutThrottle = true;
    }
  }

  // 2) Wände: dieselben Fühler wie bisher, aber mit Sensor-Speicher und höchstens 2 Abfragen pro Bild.
  if (ctx.isBlocked) {
    if (!fallbackCache) fallbackCache = createAssistCache();
    const cache = ctx.cache ?? fallbackCache;
    updateAssistCache(cache, ctx.isBlocked, state, fx, fz, rx, rz, speed);
    // Abstände aus den zwischengespeicherten Bändern (entsprechen den alten firstHit-Werten).
    const center = cache.centerNear ? 4.2 : cache.centerMid ? 6.9 : cache.centerFar ? 10.5 : 13;
    const left = cache.leftNear ? 4.2 : cache.leftFar ? 9.8 : 11;
    const right = cache.rightNear ? 4.2 : cache.rightFar ? 9.8 : 11;
    // v1.18: Im Rückwärtsgang greift die Wandhilfe nicht ein, sonst bremst sie gegen die
    // Wand und man kommt nach einem Aufprall nicht mehr weg (Rückwärtsgang + Gas).
    const reversing = out.gearSelector === -1 || state.speed < -0.5;
    if (!reversing) {
      if (center <= 12) {
        if (right > center + 1.4 && right >= left) addSteer(0.8, 0.82);
        else if (left > center + 1.4 && left > right) addSteer(-0.8, 0.82);
        if (center < 4.4) brakeAdd = Math.max(brakeAdd, 0.9);
        else if (center < 7) brakeAdd = Math.max(brakeAdd, 0.35);
      }
      if (left < 3 && right < 3) brakeAdd = Math.max(brakeAdd, 0.85);
      // Vordere und mittlere Ecken: an einer Wand entlangschrammen, ohne hängen zu bleiben.
      const leftBlocked = cache.cornerFL || cache.sideL;
      const rightBlocked = cache.cornerFR || cache.sideR;
      if (leftBlocked && !rightBlocked) addSteer(0.85, 0.88);
      else if (rightBlocked && !leftBlocked) addSteer(-0.85, 0.88);
      else if (leftBlocked && rightBlocked && speed > 2) brakeAdd = Math.max(brakeAdd, 0.7);
    }
  }

  // 3) Drift-Platz: am weichen Rand sanft nach innen lenken und bei zu grossem
  // Querwinkel leicht gegenlenken, damit der Wagen mit Tastatur nicht ausbricht.
  if (ctx.arena && speed > 2) {
    const dx = state.x - ctx.arena.x;
    const dz = state.z - ctx.arena.z;
    const r = Math.hypot(dx, dz);
    if (speed > 6) {
      const velHeading = Math.atan2(state.vx, state.vz);
      const slipErr = wrapAngle(velHeading - state.yaw);
      const absSlip = Math.abs(slipErr);
      if (absSlip > 0.16) {
        const w = clamp((absSlip - 0.16) / 0.22, 0, 1) * 0.95;
        addSteer(clamp(-slipErr * 2.6, -1, 1), w);
      }
    }
    if (r > 0.1 && r > ctx.arena.radius - 3) {
      const nx = dx / r;
      const nz = dz / r;
      const outward = state.vx * nx + state.vz * nz;
      if (outward > 0.4) {
        const desired = Math.atan2(-dx, -dz);
        const err = wrapAngle(desired - state.yaw);
        const w = clamp((r - (ctx.arena.radius - 3)) / 3, 0, 1) * 0.5 * clamp(outward / 4, 0, 1);
        addSteer(clamp(-err * 1.1, -0.8, 0.8), w);
      }
    }
  }

  if (steerWeight > 0.01) out.steer = clamp(steer, -1, 1);
  if (brakeAdd > 0) {
    out.brake = Math.max(out.brake, clamp(brakeAdd, 0, 1));
    if (cutThrottle) out.throttle = Math.min(out.throttle, 0);
  }
  void dt;
  void spec;
  void steerTarget;
  return out;
}

/** Wendekreis (Durchmesser in Metern) bei einer Geschwindigkeit in km/h. */
export function turningCircleDiameter(spec: VehicleSpec, kmh: number): number {
  const v = kmh / 3.6;
  const delta = Math.max(1e-4, steerLimit(spec, v));
  return (spec.wheelBase / Math.tan(delta)) * 2;
}
