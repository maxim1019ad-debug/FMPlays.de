/**
 * Reine Daten und Logik für den Regionalflughafen "Neon Bay Regional" (ohne Three/DOM, testbar).
 *
 * Lage: Südosten außerhalb des Stadtrings (Ring endet bei x/z = ±560, Außenband bis 800).
 * Der Flughafen liegt östlich der Stadtgrenze auf einer eigenen Fläche (x 800..1240, z 430..700),
 * angebunden an die Ringautobahn an der Ostausfahrt (z = 560) – nicht im Dorf/Land im Westen
 * und nicht am Militaria-Bunker im Norden. Damit gibt es keine Kollision mit Stadtstraßen,
 * Gebäuden, Stunt-Rampen oder Landregion.
 */

export const AIRPORT = {
  id: 'neonbay-regional',
  name: 'Flughafen Neon Bay Regional',
  shortName: 'Flughafen',
  /** Fläche des Flughafens (östlich der Stadt, an die Ringautobahn angebunden). */
  minX: 800,
  maxX: 1240,
  minZ: 430,
  maxZ: 700,
  groundY: 0.05,
  /** Zufahrt von der Ringautobahn (z = 560) nach Osten ins Vorfeld/Terminal. */
  accessRoad: { z: 560, halfWidth: 5, x0: 800, x1: 960, y: 0.075 },
  /** Landebahn 09/27: 310 m lang, 22 m breit, Start am Westende Richtung Osten (+X). */
  runway: {
    id: 'neonbay-regional-runway',
    name: 'Bahn 09/27',
    x0: 860,
    x1: 1170,
    z0: 640,
    z1: 662,
    y: 0.09,
    spawnX: 886,
    spawnZ: 651,
    spawnHeading: Math.PI / 2,
  },
  /** Rollweg südlich der Bahn, parallel zu ihr. */
  taxiway: { x0: 920, x1: 1150, z0: 620, z1: 630, y: 0.08 },
  /** Vorfeld/Abstellfläche vor Rollweg und Hangar. */
  apron: { x0: 900, x1: 1172, z0: 576, z1: 620, y: 0.08 },
  /** Begehbares Terminal mit Flugschule/Ticketschalter (Tür auf der Südseite). */
  terminal: {
    x0: 960,
    x1: 1020,
    z0: 480,
    z1: 506,
    height: 7.6,
    doorX: 990,
    doorZ: 506.4,
    doorYaw: 0,
    interiorId: 'airportTerminal',
  },
  /** Kleiner Hangar (Flugzeuge kaufen, Skylark startet auf der Bahn). */
  hangar: { x0: 1090, x1: 1160, z0: 472, z1: 512, height: 9.6, doorX: 1125, doorZ: 514.4 },
  /** Tower westlich des Terminals. */
  tower: { x: 914, z: 470, radius: 4.2, height: 34 },
  /** Parkplatz zwischen Zufahrt und Terminal. */
  parking: { x0: 848, x1: 944, z0: 512, z1: 555 },
  /** Windsack neben dem Rollweg. */
  windSock: { x: 990, z: 632 },
  /** Kiefernsee (Start-/Landeplatz der Möwe, gleiche Werte wie ruralPlan). */
  lake: { x: -1250, z: -250, rx: 62, rz: 48, waterY: -0.1 },
  /** Parkposition der Möwe auf dem Kiefernsee. */
  lakeSpawn: { x: -1250, z: -250, heading: 0 },
} as const;

/** Liegt (x, z) auf der Flughafenfläche (östlich der Stadt)? */
export function isOnAirport(x: number, z: number): boolean {
  return x > AIRPORT.minX && x <= AIRPORT.maxX && z > AIRPORT.minZ && z < AIRPORT.maxZ;
}

/** Liegt (x, z) auf der neuen Bahn 09/27? */
export function isOnAirportRunway(x: number, z: number): boolean {
  const r = AIRPORT.runway;
  return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
}

/** Liegt (x, z) auf Rollweg oder Vorfeld? */
export function isOnAirportApron(x: number, z: number): boolean {
  const t = AIRPORT.taxiway;
  const a = AIRPORT.apron;
  const road = AIRPORT.accessRoad;
  const taxi = x >= t.x0 && x <= t.x1 && z >= t.z0 && z <= t.z1;
  const apron = x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1;
  const access = x >= road.x0 && x <= road.x1 && Math.abs(z - road.z) <= road.halfWidth;
  return taxi || apron || access;
}

/** Bodenhöhe auf der Flughafenfläche (Bahn leicht erhöht, sonst Slab-Höhe). */
export function airportGroundHeight(x: number, z: number): number {
  if (isOnAirportRunway(x, z)) return AIRPORT.runway.y;
  return AIRPORT.groundY;
}

/** Ist (x, z) im Kiefernsee (Wasserfläche der Möwe)? */
export function isOnKiefernsee(x: number, z: number): boolean {
  const l = AIRPORT.lake;
  const dx = (x - l.x) / l.rx;
  const dz = (z - l.z) / l.rz;
  return dx * dx + dz * dz <= 1;
}

/** Wasseroberfläche an (x, z): Kiefernsee oder Meer/Bucht (WATER_LEVEL = -0.35). */
export function airportWaterLevelAt(x: number, z: number): number | null {
  if (isOnKiefernsee(x, z)) return AIRPORT.lake.waterY;
  return null;
}

/** Position vor der Terminaltür (für Karte, Taxi, Debug). */
export function airportDoorExit(): { x: number; z: number; yaw: number } {
  return { x: AIRPORT.terminal.doorX, z: AIRPORT.terminal.doorZ + 2.0, yaw: 0 };
}

/** Taxi-/Karten-Ziel am Terminal. */
export const AIRPORT_TAXI_POINT = { x: 990, z: 518 };

/** Kollisionsboxen der Flughafengebäude (Tower, Terminal, Hangar, kleinere Bauten). */
export function airportColliders(): { id: string; x0: number; x1: number; z0: number; z1: number; h: number }[] {
  const t = AIRPORT.terminal;
  const h = AIRPORT.hangar;
  const tw = AIRPORT.tower;
  return [
    { id: 'airport-terminal', x0: t.x0, x1: t.x1, z0: t.z0, z1: t.z1, h: t.height },
    { id: 'airport-hangar', x0: h.x0, x1: h.x1, z0: h.z0, z1: h.z1, h: h.height },
    { id: 'airport-tower', x0: tw.x - tw.radius, x1: tw.x + tw.radius, z0: tw.z - tw.radius, z1: tw.z + tw.radius, h: tw.height },
  ];
}

/** Prüft, ob eine Position frei von Gebäuden ist (für Tests/Deko). */
export function isAirportBuildingAt(x: number, z: number, margin = 1): boolean {
  return airportColliders().some(
    (c) => x >= c.x0 - margin && x <= c.x1 + margin && z >= c.z0 - margin && z <= c.z1 + margin,
  );
}
