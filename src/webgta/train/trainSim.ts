/**
 * Reine U-Bahn-Simulation eines einzelnen Zuges (ohne Three/DOM, testbar):
 * - fährt auf der Spline (TrainRoute) mit Beschleunigen/Bremsen, optional rückwärts
 * - hält an jeder Station, öffnet Türen für eine Haltezeit
 * - Ein-/Aussteigen nur, wenn der Zug an einer Station steht und die Türen offen sind
 */
import { createTrainRoute, forwardDistance, routePoint, type TrainRoute, type TrainStation } from './trainRoute';

export const TRAIN_CRUISE_SPEED = 17; // m/s (~61 km/h)
export const TRAIN_ACCEL = 2.2; // m/s²
export const TRAIN_BRAKE = 2.6; // m/s²
export const TRAIN_DWELL_SEC = 6;
export const TRAIN_BOARD_RANGE = 11;

export type TrainDirection = 1 | -1;

export interface TrainEvent {
  type: 'arrive' | 'depart';
  station: TrainStation;
  /** Index der Station in route.stations. */
  index: number;
  /** Bei Abfahrt: nächste Station (für die Ansage). */
  nextStation?: TrainStation;
}

function mod(value: number, length: number): number {
  return ((value % length) + length) % length;
}

export class TrainSim {
  readonly route: TrainRoute;
  readonly direction: TrainDirection;
  /** Bogenlänge der Zugspitze/Frontwagenmitte. */
  s: number;
  speed = 0;
  dwell = 0;
  doorsOpen = false;
  /** Index der letzten/aktuellen Station (-1 = noch keine). */
  stationIndex = 0;
  private pendingEvents: TrainEvent[] = [];

  constructor(route: TrainRoute = createTrainRoute(), direction: TrainDirection = 1, startIndex?: number) {
    this.route = route;
    this.direction = direction;
    const last = route.stations.length - 1;
    const start = startIndex ?? (direction === 1 ? 0 : last);
    this.stationIndex = Math.max(0, Math.min(last, start));
    const station = route.stations[this.stationIndex]!;
    this.s = station.s;
    // Startet mit offenen Türen an der Startstation, damit der Spieler einsteigen kann.
    this.dwell = TRAIN_DWELL_SEC;
    this.doorsOpen = true;
  }

  /** Nächste Station vor dem Zug (Index + Entfernung in Fahrtrichtung). */
  nextStation(): { index: number; station: TrainStation; distance: number } {
    let bestIndex = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.route.stations.length; i += 1) {
      const station = this.route.stations[i]!;
      let d =
        this.direction === 1
          ? forwardDistance(this.route.length, this.s, station.s)
          : forwardDistance(this.route.length, station.s, this.s);
      // Direkt an der eigenen Station (Türen zu) nicht als „nächste“ werten.
      if (d < 1.5 && i === this.stationIndex) d = this.route.length;
      if (d < bestDist) {
        bestDist = d;
        bestIndex = i;
      }
    }
    return { index: bestIndex, station: this.route.stations[bestIndex]!, distance: bestDist };
  }

  update(dt: number): void {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
    if (safeDt === 0) return;

    if (this.dwell > 0) {
      this.dwell -= safeDt;
      this.speed = 0;
      if (this.dwell <= 0) {
        this.dwell = 0;
        this.doorsOpen = false;
        const station = this.route.stations[this.stationIndex];
        if (station) {
          this.pendingEvents.push({
            type: 'depart',
            station,
            index: this.stationIndex,
            nextStation: this.nextStation().station,
          });
        }
      }
      return;
    }

    const next = this.nextStation();
    const dist = next.distance;
    if (dist <= 0.75) {
      this.speed = 0;
      this.s = next.station.s;
      this.stationIndex = next.index;
      this.dwell = TRAIN_DWELL_SEC;
      this.doorsOpen = true;
      this.pendingEvents.push({ type: 'arrive', station: next.station, index: next.index });
      return;
    }
    // Geschwindigkeitsprofil: rechtzeitig bremsen, damit der Zug genau an der Station hält.
    const targetSpeed = Math.min(
      TRAIN_CRUISE_SPEED,
      Math.sqrt(2 * TRAIN_BRAKE * Math.max(0, dist - 0.4)),
    );
    if (this.speed < targetSpeed) {
      this.speed = Math.min(targetSpeed, this.speed + TRAIN_ACCEL * safeDt);
    } else if (this.speed > targetSpeed) {
      this.speed = Math.max(targetSpeed, this.speed - TRAIN_BRAKE * safeDt);
    }
    this.s = mod(this.s + this.speed * safeDt * this.direction, this.route.length);
  }

  /** Station, an der der Zug gerade steht und Türen offen hat (Bahnsteignähe prüfen). */
  boardableStation(px: number, pz: number): TrainStation | null {
    if (!this.doorsOpen || this.speed > 0.2 || this.dwell <= 0) return null;
    const station = this.route.stations[this.stationIndex];
    if (!station) return null;
    const front = routePoint(this.route, this.s);
    const dStation = Math.hypot(px - station.x, pz - station.z);
    const dTrain = Math.hypot(px - front.x, pz - front.z);
    if (dStation <= TRAIN_BOARD_RANGE || dTrain <= TRAIN_BOARD_RANGE) return station;
    return null;
  }

  /** true, wenn der Spieler an der aktuellen Haltestelle aussteigen darf. */
  canExitAtStation(): boolean {
    return this.doorsOpen && this.dwell > 0 && this.speed < 0.2 && this.stationIndex >= 0;
  }

  currentStation(): TrainStation | null {
    return this.route.stations[this.stationIndex] ?? null;
  }

  /** Ereignisse (Ankunft/Abfahrt) seit dem letzten Aufruf abholen. */
  takeEvents(): TrainEvent[] {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return events;
  }

  getDebugState(): {
    s: number;
    speed: number;
    doorsOpen: boolean;
    dwell: number;
    stationIndex: number;
    stationName: string;
    nextStationName: string;
    nextStationDistance: number;
    routeLength: number;
  } {
    const next = this.nextStation();
    return {
      s: Math.round(this.s * 10) / 10,
      speed: Math.round(this.speed * 100) / 100,
      doorsOpen: this.doorsOpen,
      dwell: Math.round(this.dwell * 100) / 100,
      stationIndex: this.stationIndex,
      stationName: this.currentStation()?.name ?? '',
      nextStationName: next.station.name,
      nextStationDistance: Math.round(next.distance * 10) / 10,
      routeLength: Math.round(this.route.length),
    };
  }
}
