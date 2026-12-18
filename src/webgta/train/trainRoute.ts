/**
 * Reine Geometrie der U-Bahn-Strecke (ohne Three/DOM, testbar):
 * Ein abgerundetes Rechteck (Stadion-Form) als geschlossener Rundkurs um Neon Bay.
 * Der Kurs liegt außerhalb der Ringautobahn (halbe Kantenlänge 600 m), Stationen
 * liegen in der Mitte jeder Seite (Norden, Osten, Süden, Westen).
 */

export interface RoutePoint {
  x: number;
  z: number;
  /** Fahrtrichtung in Radiant (0 = +Z, π/2 = +X). */
  heading: number;
}

export interface TrainStation {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Bogenlänge auf dem Kurs (Meter). */
  s: number;
}

export interface TrainRoute {
  half: number;
  radius: number;
  straight: number;
  /** Gesamtlänge des Rundkurses in Metern. */
  length: number;
  stations: readonly TrainStation[];
}

export const TRAIN_TRACK_HALF = 600;
export const TRAIN_TRACK_RADIUS = 60;
/** Höhe der Schienenoberkante über dem Boden. */
export const TRAIN_TRACK_Y = 0.08;

const STATION_DEFS: ReadonlyArray<{ id: string; name: string; x: number; z: number }> = [
  { id: 'nord', name: 'Nordbahnhof', x: 0, z: -TRAIN_TRACK_HALF },
  { id: 'ost', name: 'Ostbahnhof', x: TRAIN_TRACK_HALF, z: 0 },
  { id: 'sued', name: 'Südbahnhof', x: 0, z: TRAIN_TRACK_HALF },
  { id: 'west', name: 'Westbahnhof', x: -TRAIN_TRACK_HALF, z: 0 },
];

export function createTrainRoute(half = TRAIN_TRACK_HALF, radius = TRAIN_TRACK_RADIUS): TrainRoute {
  const straight = 2 * (half - radius);
  const length = 4 * straight + 2 * Math.PI * radius;
  const raw = { half, radius, straight, length };
  const stations = STATION_DEFS.map((def) => ({
    ...def,
    s: nearestRouteS(raw, def.x, def.z),
  }));
  return { ...raw, stations };
}

/** Punkt, Blickrichtung und Tangente an der Bogenlänge s (wird modulo Kurslänge geführt). */
export function routePoint(route: Pick<TrainRoute, 'half' | 'radius' | 'straight' | 'length'>, s: number): RoutePoint {
  const straight = route.straight;
  const r = route.radius;
  const half = route.half;
  const arc = (Math.PI / 2) * r;
  let t = ((s % route.length) + route.length) % route.length;

  // 1) Obere Gerade: von West nach Ost (z = -half)
  if (t < straight) {
    return { x: -straight / 2 + t, z: -half, heading: Math.PI / 2 };
  }
  t -= straight;
  // 2) Kurve Nordost
  if (t < arc) {
    const th = -Math.PI / 2 + (t / r);
    const cx = straight / 2;
    const cz = -half + r;
    return { x: cx + Math.cos(th) * r, z: cz + Math.sin(th) * r, heading: Math.atan2(-Math.sin(th), Math.cos(th)) };
  }
  t -= arc;
  // 3) Rechte Gerade: von Nord nach Süd (x = +half)
  if (t < straight) {
    return { x: half, z: -straight / 2 + t, heading: 0 };
  }
  t -= straight;
  // 4) Kurve Südost
  if (t < arc) {
    const th = t / r;
    const cx = straight / 2;
    const cz = straight / 2;
    return { x: cx + Math.cos(th) * r, z: cz + Math.sin(th) * r, heading: Math.atan2(-Math.sin(th), Math.cos(th)) };
  }
  t -= arc;
  // 5) Untere Gerade: von Ost nach West (z = +half)
  if (t < straight) {
    return { x: straight / 2 - t, z: half, heading: -Math.PI / 2 };
  }
  t -= straight;
  // 6) Kurve Südwest
  if (t < arc) {
    const th = Math.PI / 2 + t / r;
    const cx = -straight / 2;
    const cz = straight / 2;
    return { x: cx + Math.cos(th) * r, z: cz + Math.sin(th) * r, heading: Math.atan2(-Math.sin(th), Math.cos(th)) };
  }
  t -= arc;
  // 7) Linke Gerade: von Süd nach Nord (x = -half)
  if (t < straight) {
    return { x: -half, z: straight / 2 - t, heading: Math.PI };
  }
  t -= straight;
  // 8) Kurve Nordwest
  const th = Math.PI + Math.min(Math.PI / 2, t / r);
  const cx = -straight / 2;
  const cz = -straight / 2;
  return { x: cx + Math.cos(th) * r, z: cz + Math.sin(th) * r, heading: Math.atan2(-Math.sin(th), Math.cos(th)) };
}

/** Nächste Bogenlänge s zu einem Punkt (grob gesampelt + lokal verfeinert). */
export function nearestRouteS(
  route: Pick<TrainRoute, 'half' | 'radius' | 'straight' | 'length'>,
  x: number,
  z: number,
): number {
  const samples = 720;
  let bestS = 0;
  let bestD = Infinity;
  for (let i = 0; i < samples; i += 1) {
    const s = (i / samples) * route.length;
    const p = routePoint(route, s);
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      bestS = s;
    }
  }
  let step = route.length / samples;
  for (let iter = 0; iter < 6; iter += 1) {
    step *= 0.5;
    for (const dir of [-1, 1]) {
      const s = (((bestS + dir * step) % route.length) + route.length) % route.length;
      const p = routePoint(route, s);
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bestD) {
        bestD = d;
        bestS = s;
      }
    }
  }
  return bestS;
}

/** Vorwärtsdistanz von s bis zum Ziel-s auf dem Rundkurs (0..length). */
export function forwardDistance(routeLength: number, fromS: number, toS: number): number {
  return (((toS - fromS) % routeLength) + routeLength) % routeLength;
}
