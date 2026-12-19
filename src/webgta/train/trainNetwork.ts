/**
 * Komplettes U-Bahn-Netz (ohne Three/DOM, testbar):
 * - zwei Linien (U1 Ringlinie, U2 Innenlinie) mit je 6 Stationen
 * - je Richtung ein 90-Sekunden-Takt
 * - Ein-/Aussteigen als Fahrgast, Ansagenereignisse, Aufspringen aufs Dach
 * - Fahndung: unter der Erde (im Zug/im Dach) kein Polizeizugriff
 */
import {
  TRAIN_LINES,
  forwardDistance,
  getTrainLine,
  routeCurvatureAt,
  routePoint,
  stationPlatformPoint,
  TRAIN_TRACK_Y,
  type TrainLineDef,
  type TrainLineId,
  type TrainStation,
} from './trainRoute';
import { TRAIN_CAR_SPACING } from './trainConfig';
import { TRAIN_HEADWAY_SEC, TrainLineService, type LineServiceEvent, type ServiceTrain } from './trainService';
import { TrainSim, type TrainDirection } from './trainSim';

/** Höhe des Waggondachs über Gleisniveau. */
export const TRAIN_ROOF_HEIGHT = 3.35;
/** Seitwärtsbeschleunigung ab der man vom Dach fällt (m/s²). */
export const ROOF_LATERAL_LIMIT = 5.5;
export const ROOF_CLIMB_RANGE_X = 3.4;
export const ROOF_CLIMB_RANGE_Z = 8.5;
export const ROOF_COOLDOWN_SEC = 1.2;

export interface BoardableTrain {
  service: TrainLineService;
  entry: ServiceTrain;
  line: TrainLineDef;
  direction: TrainDirection;
  station: TrainStation;
  stationIndex: number;
}

export interface RoofFall {
  reason: 'jump' | 'curve';
  lineId: TrainLineId;
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  speed: number;
}

export interface RoofPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  carIndex: number;
  lineId: TrainLineId;
  direction: TrainDirection;
}

export interface StationDeparture {
  direction: TrainDirection;
  seconds: number;
  nextStationName: string;
  label: string;
}

function mod(value: number, length: number): number {
  return ((value % length) + length) % length;
}

export class TrainNetwork {
  readonly lines: readonly TrainLineDef[];
  readonly services: TrainLineService[] = [];
  private readonly events: LineServiceEvent[] = [];
  private riding: { service: TrainLineService; entry: ServiceTrain } | null = null;
  private roof: { service: TrainLineService; entry: ServiceTrain; carIndex: number } | null = null;
  private roofCooldown = 0;
  private pendingFall: RoofFall | null = null;

  constructor(lines: readonly TrainLineDef[] = TRAIN_LINES, headwaySec = TRAIN_HEADWAY_SEC) {
    this.lines = lines;
    for (const line of lines) {
      this.services.push(new TrainLineService(line, 1, headwaySec));
      this.services.push(new TrainLineService(line, -1, headwaySec));
    }
  }

  update(dt: number): RoofFall | null {
    if (!Number.isFinite(dt) || dt <= 0) return null;
    this.roofCooldown = Math.max(0, this.roofCooldown - dt);
    const keep = this.riding?.entry.train ?? this.roof?.entry.train ?? null;
    for (const service of this.services) {
      service.update(dt, this.events, keep);
    }
    if (this.roof) {
      const { service, entry, carIndex } = this.roof;
      const carS = this.carS(entry.train, carIndex, service.direction);
      const radius = routeCurvatureAt(service.line.route, carS);
      const speed = entry.train.speed;
      const lateral = radius > 0 ? (speed * speed) / radius : 0;
      if (lateral > ROOF_LATERAL_LIMIT) {
        const fall = this.ejectRoof('curve');
        if (fall) this.pendingFall = fall;
      }
    }
    return this.pendingFall;
  }

  /** Ereignisse aller Züge abholen (nur für Ansagen/Effekte). */
  takeEvents(): LineServiceEvent[] {
    const out = this.events.splice(0, this.events.length);
    return out;
  }

  /** Jüngstes automatisches Dach-Ereignis (Kurve) abholen. */
  takeRoofFall(): RoofFall | null {
    const fall = this.pendingFall;
    this.pendingFall = null;
    return fall;
  }

  // ------------------------------------------------------------ Fahrgast

  findBoardable(px: number, pz: number): BoardableTrain | null {
    if (this.riding || this.roof) return null;
    let best: BoardableTrain | null = null;
    let bestDist = Infinity;
    for (const service of this.services) {
      for (const entry of service.entries) {
        const station = entry.train.boardableStation(px, pz);
        if (!station) continue;
        const idx = service.line.route.stations.findIndex((st) => st.id === station.id);
        const dist = Math.hypot(px - station.x, pz - station.z);
        if (dist < bestDist) {
          bestDist = dist;
          best = {
            service,
            entry,
            line: service.line,
            direction: service.direction,
            station,
            stationIndex: idx >= 0 ? idx : entry.train.stationIndex,
          };
        }
      }
    }
    return best;
  }

  board(candidate: BoardableTrain): boolean {
    if (this.riding || this.roof) return false;
    if (!candidate.entry.train.canExitAtStation()) return false;
    this.riding = { service: candidate.service, entry: candidate.entry };
    return true;
  }

  get isRiding(): boolean {
    return this.riding !== null;
  }

  /** Prüft, ob ein Zug der aktuelle Fahrgastzug ist (für Ansagen). */
  currentRideTrainIs(train: TrainSim): boolean {
    return this.riding?.entry.train === train;
  }

  canExit(): boolean {
    return this.riding !== null && this.riding.entry.train.canExitAtStation();
  }

  exitAtStation(): { x: number; z: number; yaw: number; lineId: TrainLineId; station: TrainStation } | null {
    if (!this.canExit() || !this.riding) return null;
    const { service, entry } = this.riding;
    const station = entry.train.currentStation();
    if (!station) return null;
    const platform = stationPlatformPoint(service.line.id, station);
    this.riding = null;
    return { ...platform, lineId: service.line.id, station };
  }

  currentRideInfo(): {
    lineId: TrainLineId;
    direction: TrainDirection;
    station: TrainStation | null;
    nextStation: TrainStation;
    nextStationDistance: number;
    speed: number;
    doorsOpen: boolean;
    canExit: boolean;
  } | null {
    if (!this.riding) return null;
    const { service, entry } = this.riding;
    const sim = entry.train;
    const next = sim.nextStation();
    return {
      lineId: service.line.id,
      direction: service.direction,
      station: sim.currentStation(),
      nextStation: next.station,
      nextStationDistance: next.distance,
      speed: sim.speed,
      doorsOpen: sim.doorsOpen,
      canExit: sim.canExitAtStation(),
    };
  }

  /** Position des Fahrgasts (hinterer Wagen) oder des Dach-Reiters. */
  getRiderPose(): { x: number; z: number; heading: number; lineId: TrainLineId; direction: TrainDirection } | null {
    if (this.riding) {
      const { service, entry } = this.riding;
      const p = this.carPose(service, entry, 1);
      return { x: p.x, z: p.z, heading: p.heading, lineId: service.line.id, direction: service.direction };
    }
    if (this.roof) {
      const { service, entry, carIndex } = this.roof;
      const p = this.carPose(service, entry, carIndex);
      return { x: p.x, z: p.z, heading: p.heading, lineId: service.line.id, direction: service.direction };
    }
    return null;
  }

  /** Im Zug (Fahrgast oder auf dem Dach): Polizei sieht/erreicht den Spieler nicht. */
  get isHidingFromPolice(): boolean {
    return this.riding !== null || this.roof !== null;
  }

  /** Ereignisse nur des Zuges, in dem der Spieler als Fahrgast sitzt. */
  takeRidingEvents(): LineServiceEvent[] {
    if (!this.riding) return [];
    const train = this.riding.entry.train;
    const out: LineServiceEvent[] = [];
    for (let i = this.events.length - 1; i >= 0; i -= 1) {
      const ev = this.events[i]!;
      if (ev.train === train) {
        out.unshift(ev);
        this.events.splice(i, 1);
      }
    }
    return out;
  }

  // ------------------------------------------------------------ Dach

  get isOnRoof(): boolean {
    return this.roof !== null;
  }

  private carS(train: TrainSim, carIndex: number, direction: TrainDirection): number {
    return mod(train.s - direction * carIndex * TRAIN_CAR_SPACING, train.route.length);
  }

  private carPose(service: TrainLineService, entry: ServiceTrain, carIndex: number): { x: number; z: number; heading: number; s: number } {
    const s = this.carS(entry.train, carIndex, service.direction);
    const p = routePoint(service.line.route, s);
    return { x: p.x, z: p.z, heading: p.heading, s };
  }

  /** Auf einen Waggon klettern, wenn der Spieler neben einem Zug steht. */
  tryClimbRoof(px: number, pz: number): boolean {
    if (this.riding || this.roof || this.roofCooldown > 0) return false;
    let best: { service: TrainLineService; entry: ServiceTrain; carIndex: number; dist: number } | null = null;
    for (const service of this.services) {
      for (const entry of service.entries) {
        for (let carIndex = 0; carIndex < 2; carIndex += 1) {
          const pose = this.carPose(service, entry, carIndex);
          const dx = px - pose.x;
          const dz = pz - pose.z;
          const cos = Math.cos(pose.heading);
          const sin = Math.sin(pose.heading);
          // Lokale Achsen: +Z = Fahrtrichtung, +X = rechts der Fahrt.
          const lx = dx * cos - dz * sin;
          const lz = dx * sin + dz * cos;
          if (Math.abs(lx) > ROOF_CLIMB_RANGE_X || Math.abs(lz) > ROOF_CLIMB_RANGE_Z) continue;
          const dist = Math.hypot(dx, dz);
          if (!best || dist < best.dist) best = { service, entry, carIndex, dist };
        }
      }
    }
    if (!best) return false;
    this.roof = { service: best.service, entry: best.entry, carIndex: best.carIndex };
    return true;
  }

  getRoofPose(): RoofPose | null {
    if (!this.roof) return null;
    const { service, entry, carIndex } = this.roof;
    const p = this.carPose(service, entry, carIndex);
    return {
      x: p.x,
      y: TRAIN_TRACK_Y + TRAIN_ROOF_HEIGHT,
      z: p.z,
      heading: p.heading,
      speed: entry.train.speed,
      carIndex,
      lineId: service.line.id,
      direction: service.direction,
    };
  }

  /** Freiwillig abspringen (Ragdoll-Sturz) – gibt Fall-/Wurfwerte zurück. */
  dismountRoof(): RoofFall | null {
    return this.ejectRoof('jump');
  }

  private ejectRoof(reason: 'jump' | 'curve'): RoofFall | null {
    if (!this.roof) return null;
    const { service, entry, carIndex } = this.roof;
    const p = this.carPose(service, entry, carIndex);
    const speed = entry.train.speed;
    // Bei zu schneller Kurve wirkt die Fliehkraft nach außen (links der Fahrt).
    const dirX = reason === 'curve' ? Math.cos(p.heading) : Math.sin(p.heading);
    const dirZ = reason === 'curve' ? -Math.sin(p.heading) : Math.cos(p.heading);
    const impulse = reason === 'curve' ? Math.max(4.5, speed * 0.45) : Math.max(1.8, speed * 0.25 + 1.5);
    const fall: RoofFall = {
      reason,
      lineId: service.line.id,
      x: p.x,
      y: TRAIN_TRACK_Y + TRAIN_ROOF_HEIGHT,
      z: p.z,
      heading: p.heading,
      vx: dirX * impulse,
      vz: dirZ * impulse,
      speed,
    };
    this.roof = null;
    this.roofCooldown = ROOF_COOLDOWN_SEC;
    return fall;
  }

  // ------------------------------------------------------------ Fahrplan / Anzeigen

  nextDepartureSec(lineId: TrainLineId, stationIndex: number, direction: TrainDirection): number {
    const service = this.services.find((s) => s.line.id === lineId && s.direction === direction);
    if (!service) return TRAIN_HEADWAY_SEC;
    return service.nextDepartureSec(stationIndex);
  }

  /** Anzeigetafel-Daten für eine Station: beide Richtungen mit nächster Abfahrt. */
  getStationDepartures(lineId: TrainLineId, stationIndex: number): StationDeparture[] {
    const line = getTrainLine(lineId);
    const n = line.route.stations.length;
    const out: StationDeparture[] = [];
    for (const direction of [1, -1] as const) {
      const nextIdx = direction === 1 ? (stationIndex + 1) % n : (stationIndex - 1 + n) % n;
      const nextStation = line.route.stations[nextIdx]!;
      const seconds = this.nextDepartureSec(lineId, stationIndex, direction);
      out.push({
        direction,
        seconds,
        nextStationName: nextStation.name,
        label: `Richtung ${nextStation.name}`,
      });
    }
    return out;
  }

  /** Alle Abfahrten an einer Station für den Anzeigetafel-Text. */
  stationDisplayLines(lineId: TrainLineId, stationIndex: number): string[] {
    return this.getStationDepartures(lineId, stationIndex).map((dep) => {
      const wait = dep.seconds <= 1 ? 'sofort' : `in ${Math.ceil(dep.seconds)} s`;
      return `${lineId} · ${dep.label} · ${wait}`;
    });
  }

  // ------------------------------------------------------------ Debug

  getDebugState(): {
    riding: boolean;
    onRoof: boolean;
    underground: boolean;
    s: number;
    speed: number;
    doorsOpen: boolean;
    dwell: number;
    stationIndex: number;
    stationName: string;
    nextStationName: string;
    nextStationDistance: number;
    routeLength: number;
    carX: number;
    carZ: number;
    carHeading: number;
    boardable: boolean;
    stations: Array<{ lineId: TrainLineId; name: string; x: number; z: number; s: number }>;
    lines: Array<{ id: TrainLineId; name: string; stations: string[]; trains: number }>;
    roof: { lineId: TrainLineId; carIndex: number; speed: number } | null;
  } {
    let sim: TrainSim | null = null;
    if (this.riding) sim = this.riding.entry.train;
    else if (this.roof) sim = this.roof.entry.train;
    if (!sim) {
      const first = this.services[0];
      sim = first?.entries[0]?.train ?? null;
    }
    const p = sim ? routePoint(sim.route, sim.s) : { x: 0, z: 0, heading: 0 };
    const debug = sim?.getDebugState() ?? {
      s: 0,
      speed: 0,
      doorsOpen: false,
      dwell: 0,
      stationIndex: -1,
      stationName: '',
      nextStationName: '',
      nextStationDistance: 0,
      routeLength: 0,
    };
    const stations = this.lines.flatMap((line) =>
      line.route.stations.map((st) => ({ lineId: line.id, name: st.name, x: st.x, z: st.z, s: Math.round(st.s * 10) / 10 })),
    );
    return {
      riding: this.riding !== null,
      onRoof: this.roof !== null,
      underground: this.isHidingFromPolice,
      s: debug.s,
      speed: debug.speed,
      doorsOpen: debug.doorsOpen,
      dwell: debug.dwell,
      stationIndex: debug.stationIndex,
      stationName: debug.stationName,
      nextStationName: debug.nextStationName,
      nextStationDistance: debug.nextStationDistance,
      routeLength: debug.routeLength,
      carX: Math.round(p.x * 10) / 10,
      carZ: Math.round(p.z * 10) / 10,
      carHeading: p.heading,
      boardable: sim ? sim.boardableStation(p.x, p.z) !== null : false,
      stations,
      lines: this.lines.map((line) => ({
        id: line.id,
        name: line.name,
        stations: line.route.stations.map((st) => st.name),
        trains: this.services.filter((s) => s.line.id === line.id).reduce((n, s) => n + s.entries.length, 0),
      })),
      roof: this.roof
        ? {
            lineId: this.roof.service.line.id,
            carIndex: this.roof.carIndex,
            speed: Math.round(this.roof.entry.train.speed * 100) / 100,
          }
        : null,
    };
  }
}

/** Positionshelfer für Fahrplan-Tests: Abstand entlang der Linie zwischen zwei Stationen. */
export function lineDistanceBetween(lineId: TrainLineId, fromStationIndex: number, toStationIndex: number, direction: TrainDirection): number {
  const line = getTrainLine(lineId);
  const a = line.route.stations[fromStationIndex]!;
  const b = line.route.stations[toStationIndex]!;
  return direction === 1
    ? forwardDistance(line.route.length, a.s, b.s)
    : forwardDistance(line.route.length, b.s, a.s);
}

export { TRAIN_HEADWAY_SEC };
export type { TrainDirection, TrainLineId, TrainStation, BoardableTrain as TrainBoardable };
