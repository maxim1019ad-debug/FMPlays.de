/**
 * Reine Geometrie der U-Bahn-Linien (ohne Three/DOM, testbar):
 * - U1 Ringlinie: abgerundetes Rechteck um Neon Bay (halbe Kantenlänge 600 m), 6 Stationen.
 * - U2 Innenlinie: kleiner Rundkurs (halbe Kantenlänge 320 m), 7 Stationen
 *   (seit v8.8 mit „Industrie Ost“ am Südost-Bogen).
 * Jede Linie ist ein geschlossener Rundkurs; Stationen liegen auf der Spline.
 */

export type TrainLineId = 'U1' | 'U2';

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
  lineId?: TrainLineId;
}

export interface TrainRoute {
  half: number;
  radius: number;
  straight: number;
  /** Gesamtlänge des Rundkurses in Metern. */
  length: number;
  stations: readonly TrainStation[];
}

export interface TrainLineDef {
  id: TrainLineId;
  name: string;
  color: string;
  colorHex: number;
  route: TrainRoute;
}

export const TRAIN_TRACK_HALF = 600;
export const TRAIN_TRACK_RADIUS = 60;
export const TRAIN_INNER_HALF = 320;
export const TRAIN_INNER_RADIUS = 40;
/** Höhe der Schienenoberkante über dem Boden. */
export const TRAIN_TRACK_Y = 0.08;

interface StationDef {
  id: string;
  name: string;
  x: number;
  z: number;
}

const U1_DEFS: readonly StationDef[] = [
  { id: 'altstadt-nord', name: 'Altstadt Nord', x: -360, z: -TRAIN_TRACK_HALF },
  { id: 'nord', name: 'Nordbahnhof', x: 0, z: -TRAIN_TRACK_HALF },
  { id: 'neonstrip', name: 'Neon Strip', x: TRAIN_TRACK_HALF, z: -360 },
  { id: 'ost', name: 'Ostbahnhof', x: TRAIN_TRACK_HALF, z: 0 },
  { id: 'sued', name: 'Südbahnhof', x: 0, z: TRAIN_TRACK_HALF },
  { id: 'west', name: 'Westbahnhof', x: -TRAIN_TRACK_HALF, z: 0 },
];

const U2_DEFS: readonly StationDef[] = [
  { id: 'altstadt', name: 'Altstadt', x: -200, z: -TRAIN_INNER_HALF },
  { id: 'kronenplatz', name: 'Kronenplatz', x: 0, z: -TRAIN_INNER_HALF },
  { id: 'palmenhain', name: 'Palmenhain', x: 200, z: -TRAIN_INNER_HALF },
  { id: 'ostpark', name: 'Ostpark', x: TRAIN_INNER_HALF, z: 0 },
  { id: 'suedboulevard', name: 'Südboulevard', x: 0, z: TRAIN_INNER_HALF },
  { id: 'eisenkai', name: 'Eisenkai', x: -TRAIN_INNER_HALF, z: 0 },
  // v8.8: zusätzliche Station am Südost-Bogen der U2, direkt am Industriegebiet Ost.
  { id: 'industrie-ost', name: 'Industrie Ost', x: 308.284, z: 308.284 },
];

function stationDefsFor(lineId: TrainLineId): readonly StationDef[] {
  return lineId === 'U2' ? U2_DEFS : U1_DEFS;
}

export function createTrainRoute(
  half = TRAIN_TRACK_HALF,
  radius = TRAIN_TRACK_RADIUS,
  lineId: TrainLineId = 'U1',
): TrainRoute {
  const straight = 2 * (half - radius);
  const length = 4 * straight + 2 * Math.PI * radius;
  const raw = { half, radius, straight, length };
  const stations = stationDefsFor(lineId)
    .map((def) => ({
      ...def,
      lineId,
      s: nearestRouteS(raw, def.x, def.z),
    }))
    .sort((a, b) => a.s - b.s);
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
    const th = -Math.PI / 2 + t / r;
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

/** Kurvenradius an Bogenlänge s oder 0 auf einer Geraden. */
export function routeCurvatureAt(
  route: Pick<TrainRoute, 'radius' | 'straight' | 'length'>,
  s: number,
): number {
  const straight = route.straight;
  const arc = (Math.PI / 2) * route.radius;
  let t = ((s % route.length) + route.length) % route.length;
  if (t < straight) return 0;
  t -= straight;
  if (t < arc) return route.radius;
  t -= arc;
  if (t < straight) return 0;
  t -= straight;
  if (t < arc) return route.radius;
  t -= arc;
  if (t < straight) return 0;
  t -= straight;
  if (t < arc) return route.radius;
  t -= arc;
  if (t < straight) return 0;
  return route.radius;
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

const U1_LINE: TrainLineDef = {
  id: 'U1',
  name: 'Ringlinie',
  color: '#ffd24a',
  colorHex: 0xffd24a,
  route: createTrainRoute(TRAIN_TRACK_HALF, TRAIN_TRACK_RADIUS, 'U1'),
};

const U2_LINE: TrainLineDef = {
  id: 'U2',
  name: 'Innenlinie',
  color: '#4be3ff',
  colorHex: 0x4be3ff,
  route: createTrainRoute(TRAIN_INNER_HALF, TRAIN_INNER_RADIUS, 'U2'),
};

export const TRAIN_LINES: readonly TrainLineDef[] = [U1_LINE, U2_LINE];

export function createTrainLines(): readonly TrainLineDef[] {
  return TRAIN_LINES;
}

export function getTrainLine(id: TrainLineId): TrainLineDef {
  return id === 'U2' ? U2_LINE : U1_LINE;
}

/** Abstand des Bahnsteigs von der Gleismitte (Meter) und Seite (lokal +X = rechts der Fahrt). */
export function stationPlatformOffset(lineId: TrainLineId): { offset: number; side: -1 | 1 } {
  // U1 liegt außerhalb der Ringautobahn -> Bahnsteig zeigt zur Stadtmitte (links der Fahrt).
  // U2 fährt auf den Stadtstraßen -> Bahnsteig liegt auf dem Gehweg außen (rechts der Fahrt).
  return lineId === 'U2' ? { offset: 9.5, side: 1 } : { offset: 3.1, side: -1 };
}

/** Bahnsteigposition einer Station (zum Ein-/Aussteigen und für Startpunkte). */
export function stationPlatformPoint(
  lineId: TrainLineId,
  station: Pick<TrainStation, 'x' | 'z' | 's'>,
): { x: number; z: number; yaw: number } {
  const line = getTrainLine(lineId);
  const p = routePoint(line.route, station.s);
  const { offset, side } = stationPlatformOffset(lineId);
  // Lokale +X-Richtung der gedrehten Station: (cos heading, -sin heading).
  return {
    x: station.x + Math.cos(p.heading) * side * offset,
    z: station.z - Math.sin(p.heading) * side * offset,
    yaw: p.heading,
  };
}
