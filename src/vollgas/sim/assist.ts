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

    // Kurvengeschwindigkeit der Strecke ist mit 12 m/s² gerechnet; der Spielerwagen
    // haftet auf der Straße mit rund 0,55 * Haftgrenze (ca. 7 m/s²).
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
      const cs = cornerSpeedAt(proj.s + d) * 0.6;
      const allowed = Math.sqrt(cs * cs + 2 * 5.5 * d);
      if (allowed < allowedNow) allowedNow = allowed;
    }
    if (speed > allowedNow + 0.1) {
      brakeAdd = Math.max(brakeAdd, clamp((speed - allowedNow) / 1.8 + 0.3, 0.3, 1));
      cutThrottle = true;
    }
  }

  // 2) Wände: drei Fühler nach vorn (links, Mitte, rechts) und die vorderen Ecken.
  if (ctx.isBlocked) {
    const ray = (angle: number, dist: number): boolean => {
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const dx = fx * c + rx * s;
      const dz = fz * c + rz * s;
      return ctx.isBlocked(state.x + dx * dist, state.z + dz * dist);
    };
    const firstHit = (angle: number, maxDist: number): number => {
      for (let d = 2.8; d <= maxDist; d += 1.4) {
        if (ray(angle, d)) return d;
      }
      return maxDist + 1;
    };
    const center = firstHit(0, 12);
    const left = firstHit(-0.36, 10);
    const right = firstHit(0.36, 10);
    if (center <= 12) {
      if (right > center + 1.4 && right >= left) addSteer(0.8, 0.82);
      else if (left > center + 1.4 && left > right) addSteer(-0.8, 0.82);
      if (center < 4.4) brakeAdd = Math.max(brakeAdd, 0.9);
      else if (center < 7) brakeAdd = Math.max(brakeAdd, 0.35);
    }
    if (left < 3 && right < 3) brakeAdd = Math.max(brakeAdd, 0.85);
    // Vordere und mittlere Ecken: an einer Wand entlangschrammen, ohne hängen zu bleiben.
    const leftBlocked =
      ctx.isBlocked(state.x + fx * 2.5 - rx * 1.05, state.z + fz * 2.5 - rz * 1.05) ||
      ctx.isBlocked(state.x - rx * 1.15, state.z - rz * 1.15);
    const rightBlocked =
      ctx.isBlocked(state.x + fx * 2.5 + rx * 1.05, state.z + fz * 2.5 + rz * 1.05) ||
      ctx.isBlocked(state.x + rx * 1.15, state.z + rz * 1.15);
    if (leftBlocked && !rightBlocked) addSteer(0.85, 0.88);
    else if (rightBlocked && !leftBlocked) addSteer(-0.85, 0.88);
    else if (leftBlocked && rightBlocked && speed > 2) brakeAdd = Math.max(brakeAdd, 0.7);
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
