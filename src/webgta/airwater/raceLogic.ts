/**
 * Reine Renn-/Checkpoint-Logik für Bootsrennen (Lagune) und Luftrennen (Ringe über der Stadt).
 * Ohne Three/DOM, dadurch testbar. Die Belohnung wird über die bestehende Wirtschaft
 * (Spieler-Bargeld + Save + onCashTransaction) ausgezahlt.
 */
import { RACES, type RaceCheckpoint, type RaceDef } from './airwaterData';

export interface RacePosition {
  x: number;
  y: number;
  z: number;
}

export type RaceStatus = 'idle' | 'running' | 'completed' | 'failed';

export interface RaceState {
  raceId: 'boat' | 'air';
  status: RaceStatus;
  /** Index des nächsten Checkpoints (0 = Start). */
  nextIndex: number;
  total: number;
  elapsedSec: number;
  timeLeftSec: number;
  /** Letzte Zwischenzeit-Meldung. */
  message: string;
}

export interface RaceUpdate {
  state: RaceState;
  /** true, wenn gerade ein Checkpoint passiert wurde. */
  passedCheckpoint: boolean;
  /** true, wenn das Rennen in diesem Schritt beendet wurde. */
  completed: boolean;
  /** true, wenn die Zeit abgelaufen ist. */
  failed: boolean;
  /** Belohnung bei Abschluss (sonst 0). */
  reward: number;
}

function dist3(a: RacePosition, b: RaceCheckpoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function createRaceState(def: RaceDef): RaceState {
  return {
    raceId: def.id,
    status: 'idle',
    nextIndex: 0,
    total: def.checkpoints.length,
    elapsedSec: 0,
    timeLeftSec: def.timeLimitSec,
    message: '',
  };
}

/** Startet ein Rennen (Status → running). */
export function startRace(state: RaceState): RaceState {
  state.status = 'running';
  state.nextIndex = 0;
  state.elapsedSec = 0;
  const def = RACES[state.raceId];
  state.timeLeftSec = def.timeLimitSec;
  state.message = 'Rennen gestartet!';
  return state;
}

export function stopRace(state: RaceState): RaceState {
  state.status = 'idle';
  state.nextIndex = 0;
  state.elapsedSec = 0;
  const def = RACES[state.raceId];
  state.timeLeftSec = def.timeLimitSec;
  state.message = '';
  return state;
}

/**
 * Ein Simulationsschritt: prüft Checkpoints in Reihenfolge und das Zeitlimit.
 * Ein Checkpoint zählt, wenn die Position innerhalb seines Radius liegt.
 */
export function updateRace(state: RaceState, pos: RacePosition, dt: number): RaceUpdate {
  const def = RACES[state.raceId];
  let passedCheckpoint = false;
  let completed = false;
  let failed = false;
  let reward = 0;
  if (state.status !== 'running') {
    return { state, passedCheckpoint, completed, failed, reward };
  }
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  state.elapsedSec += safeDt;
  if (def.timeLimitSec > 0) state.timeLeftSec = Math.max(0, def.timeLimitSec - state.elapsedSec);

  if (state.nextIndex < def.checkpoints.length) {
    const cp = def.checkpoints[state.nextIndex]!;
    if (dist3(pos, cp) <= cp.radius) {
      passedCheckpoint = true;
      state.nextIndex += 1;
      if (state.nextIndex >= def.checkpoints.length) {
        state.status = 'completed';
        completed = true;
        reward = def.reward;
        state.message = `${def.name} geschafft!`;
      } else {
        state.message = `Checkpoint ${state.nextIndex}/${def.checkpoints.length}`;
      }
    }
  }

  if (!completed && def.timeLimitSec > 0 && state.elapsedSec >= def.timeLimitSec) {
    state.status = 'failed';
    failed = true;
    state.message = 'Zeit abgelaufen.';
  }
  return { state, passedCheckpoint, completed, failed, reward };
}

/** Kürzeste formatierte Zeit (mm:ss.t). */
export function formatRaceTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
}

/** Text für das HUD (nächster Checkpoint + verbleibende Zeit). */
export function raceHudText(state: RaceState): string {
  const def = RACES[state.raceId];
  if (state.status === 'running') {
    return `${def.name} · Ring ${Math.min(state.nextIndex + 1, state.total)}/${state.total} · ${formatRaceTime(state.timeLeftSec)}`;
  }
  if (state.status === 'completed') return `${def.name} geschafft!`;
  if (state.status === 'failed') return `${def.name}: Zeit abgelaufen`;
  return '';
}

export interface RaceRecord {
  boatRaceWins: number;
  airRaceWins: number;
  boatRaceBestSec: number | null;
  airRaceBestSec: number | null;
  completed: string[];
}

export interface RaceSaveLike {
  boatRaceWins: number;
  airRaceWins: number;
  boatRaceBestSec: number | null;
  airRaceBestSec: number | null;
  completed: string[];
}

/** Trägt einen Sieg in die Bestenliste/Save-Daten ein (rein, mutiert nicht). */
export function recordRaceCompletion(save: RaceSaveLike, raceId: 'boat' | 'air', elapsedSec: number): RaceSaveLike {
  const completed = save.completed.includes(raceId) ? [...save.completed] : [...save.completed, raceId];
  if (raceId === 'boat') {
    return {
      ...save,
      boatRaceWins: save.boatRaceWins + 1,
      boatRaceBestSec:
        save.boatRaceBestSec === null ? elapsedSec : Math.min(save.boatRaceBestSec, elapsedSec),
      completed,
    };
  }
  return {
    ...save,
    airRaceWins: save.airRaceWins + 1,
    airRaceBestSec:
      save.airRaceBestSec === null ? elapsedSec : Math.min(save.airRaceBestSec, elapsedSec),
    completed,
  };
}
