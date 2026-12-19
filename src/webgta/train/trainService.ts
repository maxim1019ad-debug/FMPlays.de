/**
 * Fahrplan einer U-Bahn-Linie je Richtung (ohne Three/DOM, testbar):
 * Alle 90 Sekunden fährt ein Zug pro Richtung ab (Taktfahrplan).
 * Züge werden zu ihrem Abfahrts-Slot eingesetzt, halten an jeder Station und
 * werden nach einer vollen Runde wieder ausgelöst (wer mitfährt bleibt an Bord).
 */
import type { TrainLineDef } from './trainRoute';
import { TrainSim, type TrainDirection, type TrainEvent } from './trainSim';

export const TRAIN_HEADWAY_SEC = 90;
export const TRAIN_MAX_DWELL_LOOP_SEC = 900;

export interface ServiceTrain {
  id: number;
  slot: number;
  train: TrainSim;
  /** Hat die Startstation mindestens einmal verlassen. */
  hasDepartedStart: boolean;
  /** Volle Runde beendet (wird nach dem Aussteigen ausgelöst). */
  finished: boolean;
}

export interface LineServiceEvent extends TrainEvent {
  lineId: TrainLineDef['id'];
  direction: TrainDirection;
  train: TrainSim;
}

const OFFSET_CACHE = new Map<string, readonly number[]>();

/** Deterministische Abfahrtszeiten relativ zum Slot-Start (Sekunden je Station). */
function computeDepartureOffsets(line: TrainLineDef, direction: TrainDirection): readonly number[] {
  const key = `${line.id}:${direction}:${line.route.length.toFixed(1)}`;
  const cached = OFFSET_CACHE.get(key);
  if (cached) return cached;
  const offsets = new Array<number>(line.route.stations.length).fill(Number.NaN);
  const probe = new TrainSim(line.route, direction);
  const dt = 1 / 60;
  let t = 0;
  let found = 0;
  for (let i = 0; i < 60 * TRAIN_MAX_DWELL_LOOP_SEC && found < offsets.length; i += 1) {
    probe.update(dt);
    t += dt;
    for (const ev of probe.takeEvents()) {
      if (ev.type !== 'depart') continue;
      if (Number.isFinite(offsets[ev.index])) continue;
      offsets[ev.index] = t;
      found += 1;
    }
  }
  for (let i = 0; i < offsets.length; i += 1) {
    if (!Number.isFinite(offsets[i])) offsets[i] = 0;
  }
  OFFSET_CACHE.set(key, offsets);
  return offsets;
}

export class TrainLineService {
  readonly line: TrainLineDef;
  readonly direction: TrainDirection;
  readonly headwaySec: number;
  readonly entries: ServiceTrain[] = [];
  time = 0;
  private nextSlot = 0;
  private nextId = 1;
  private readonly departureOffsets: readonly number[];
  private readonly startIndex: number;

  constructor(line: TrainLineDef, direction: TrainDirection, headwaySec = TRAIN_HEADWAY_SEC) {
    this.line = line;
    this.direction = direction;
    this.headwaySec = Math.max(10, Number.isFinite(headwaySec) ? headwaySec : TRAIN_HEADWAY_SEC);
    this.departureOffsets = computeDepartureOffsets(line, direction);
    this.startIndex = direction === 1 ? 0 : line.route.stations.length - 1;
    // Betrieb vorwärmen (ganzzahliges Vielfaches des Takts), damit ab Spielstart
    // auf allen Stationen Züge im 90-Sekunden-Takt fahren und die Tafeln stimmen.
    const maxOffset = Math.max(...this.departureOffsets);
    const warmupSec = Math.max(
      this.headwaySec,
      Math.ceil((maxOffset + 30) / this.headwaySec) * this.headwaySec,
    );
    while (this.time < warmupSec - 1e-9) {
      this.update(Math.min(0.05, warmupSec - this.time), null, null);
    }
  }

  private spawn(slot: number, overshoot: number, events: LineServiceEvent[] | null): void {
    const train = new TrainSim(this.line.route, this.direction);
    const entry: ServiceTrain = { id: this.nextId, slot, train, hasDepartedStart: false, finished: false };
    this.nextId += 1;
    this.entries.push(entry);
    if (overshoot > 1e-6) {
      let rest = Math.min(overshoot, 5);
      while (rest > 1e-6) {
        const step = Math.min(0.05, rest);
        rest -= step;
        train.update(step);
        this.collectEvents(entry, events);
      }
    }
  }

  private collectEvents(entry: ServiceTrain, events: LineServiceEvent[] | null): void {
    for (const ev of entry.train.takeEvents()) {
      if (ev.type === 'depart' && ev.index === this.startIndex) entry.hasDepartedStart = true;
      if (ev.type === 'arrive' && ev.index === this.startIndex && entry.hasDepartedStart) entry.finished = true;
      if (events) {
        events.push({
          ...ev,
          lineId: this.line.id,
          direction: this.direction,
          train: entry.train,
        });
      }
    }
  }

  /** Simuliert Schritt für Schritt; hält Takt und Physik auch bei großen dt stabil. */
  update(dt: number, events: LineServiceEvent[] | null = null, keepTrain: TrainSim | null = null): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    let remaining = dt;
    while (remaining > 1e-9) {
      const step = Math.min(0.05, remaining);
      remaining -= step;
      const nextTime = this.time + step;
      while (this.nextSlot * this.headwaySec <= nextTime + 1e-9) {
        const slot = this.nextSlot;
        this.nextSlot += 1;
        const slotTime = slot * this.headwaySec;
        const overshoot = Math.max(0, nextTime - slotTime);
        this.spawn(slot, overshoot, events);
      }
      for (const entry of this.entries) {
        entry.train.update(step);
        this.collectEvents(entry, events);
      }
      this.time = nextTime;
      for (let i = this.entries.length - 1; i >= 0; i -= 1) {
        const entry = this.entries[i]!;
        if (entry.finished && entry.train !== keepTrain) this.entries.splice(i, 1);
      }
    }
  }

  /** Sekunden bis zur nächsten Abfahrt an Station `stationIndex` (Taktfahrplan). */
  nextDepartureSec(stationIndex: number, now = this.time): number {
    const offset = this.departureOffsets[stationIndex];
    if (!Number.isFinite(offset)) return this.headwaySec;
    const rawSlot = (now - offset) / this.headwaySec;
    const slot = Math.max(0, Math.ceil(rawSlot - 1e-9));
    const departure = offset + slot * this.headwaySec;
    return Math.max(0, departure - now);
  }

  /** Abfahrtszeiten an einer Station für Tests/Debug (nächste `count` Abfahrten). */
  departureTimes(stationIndex: number, count = 5): number[] {
    const offset = this.departureOffsets[stationIndex] ?? 0;
    const times: number[] = [];
    for (let i = 0; i < count; i += 1) times.push(offset + i * this.headwaySec);
    return times;
  }

  get startStationIndex(): number {
    return this.startIndex;
  }
}
