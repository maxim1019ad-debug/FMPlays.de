/**
 * Nebenstory „Landluft“ rund um Kiefernbrunn: reine Typen (ohne Three/DOM),
 * dadurch vollständig testbar. Läuft unabhängig von der Hauptstory.
 */

export type LandMissionId =
  | 'land-ernte'
  | 'land-schmuggler'
  | 'land-feldbrand'
  | 'land-vieh'
  | 'land-wilderer'
  | 'land-kutter'
  | 'land-verfolgung'
  | 'land-finale';

export type LandObjectiveKind =
  | 'reach'
  | 'interact'
  | 'race'
  | 'chase'
  | 'collect'
  | 'shoot'
  | 'escape'
  | 'decision';

/** Fortbewegungsart, die ein Ziel verlangt. */
export type LandTravelMode = 'any' | 'foot' | 'car';
export type LandActualMode = 'foot' | 'car';

export type LandMissionStatus = 'open' | 'active' | 'completed' | 'failed';
export type LandMissionFailReason = 'timeout' | 'wasted' | 'busted' | 'vehicle_destroyed' | 'target_escaped';

export const LAND_MISSION_FAIL_TEXTS: Readonly<Record<LandMissionFailReason, string>> = {
  timeout: 'Zeit abgelaufen',
  wasted: 'Ausgeschieden',
  busted: 'Verhaftet',
  vehicle_destroyed: 'Fahrzeug zerstört',
  target_escaped: 'Ziel entwischt',
};

export interface LandDecisionOptionDef {
  id: string;
  label: string;
  hint: string;
  /** Text, der nach der Entscheidung als Folge angezeigt wird. */
  consequence: string;
  /** Optional: Sprung zu diesem Schrittindex (z. B. Kampf überspringen). */
  nextStep?: number;
  /** Optional: zusätzliches Geld zur Missionsbelohnung. */
  bonusCash?: number;
}

export interface LandDecisionStepDef {
  key: string;
  prompt: string;
  options: readonly LandDecisionOptionDef[];
}

export interface LandStepCheckpoint {
  x: number;
  z: number;
  radius: number;
  label: string;
}

/** Ziel für „collect“: Feuerstelle (mit Haltezeit) oder Tier (nur Nähe). */
export interface LandCollectPoint {
  x: number;
  z: number;
  radius: number;
  /** Sekunden im Radius, bis der Punkt erledigt ist (0 = nur Nähe). */
  holdSec: number;
  label: string;
}

export interface LandChaseDef {
  x: number;
  z: number;
  yaw: number;
  routeFromX: number;
  routeFromZ: number;
  destX: number;
  destZ: number;
  speed: number;
  specId: string;
  color: number;
  leashDist: number;
  farGraceSec: number;
  finishRadius: number;
  finishHoldSec: number;
}

export interface LandStepDef {
  kind: LandObjectiveKind;
  label: string;
  hint: string;
  x?: number;
  z?: number;
  radius?: number;
  mode?: LandTravelMode;
  /** interact: Sekunden im Zielbereich. */
  holdSec?: number;
  /** shoot: Gesamtzahl Gegner und Wellengröße. */
  enemies?: number;
  waveSize?: number;
  /** race/collect: Zeitlimit für diesen Schritt. */
  timeLimitSec?: number;
  checkpoints?: readonly LandStepCheckpoint[];
  chase?: LandChaseDef;
  points?: readonly LandCollectPoint[];
  decision?: LandDecisionStepDef;
  /** escape/verfolgung: Fahndungshitze (0..100), die beim Start des Schritts dazukommt. */
  heat?: number;
}

export interface LandRewardVehicle {
  specId: string;
  name: string;
}

export interface LandMissionReward {
  cash: number;
  vehicles?: readonly LandRewardVehicle[];
}

export interface LandMissionStart {
  x: number;
  z: number;
  yaw: number;
  radius: number;
  label: string;
}

export interface LandMissionDef {
  id: LandMissionId;
  /** Reihenfolge in der Nebenstory (0-basiert). */
  order: number;
  contactId: string;
  contactName: string;
  title: string;
  tagline: string;
  /** Kurzer Dialog von Hannes beim Start (2–4 Sätze). */
  dialog: readonly string[];
  briefing: string;
  start: LandMissionStart;
  /** Fahrzeug, das beim Start bereitsteht (null = zu Fuß). */
  spawnVehicleSpecId: string | null;
  steps: readonly LandStepDef[];
  timeLimitSec: number;
  reward: LandMissionReward;
  poi: string;
}

export interface LandMissionSnapshot {
  x: number;
  z: number;
  mode: LandActualMode;
  wantedLevel: number;
  playerDead: boolean;
  busted?: boolean;
  vehicleDestroyed?: boolean;
  targetX?: number;
  targetZ?: number;
  targetStopped?: boolean;
  targetDestroyed?: boolean;
}

export type LandMissionSignal =
  | {
      type: 'started';
      missionId: LandMissionId;
      stepIndex: number;
      stepTotal: number;
      timeLeftSec: number;
      message: string;
    }
  | {
      type: 'step';
      missionId: LandMissionId;
      stepIndex: number;
      stepTotal: number;
      timeLeftSec: number;
      message: string;
      stepKind: LandObjectiveKind;
    }
  | {
      type: 'progress';
      missionId: LandMissionId;
      message: string;
    }
  | {
      type: 'decision';
      missionId: LandMissionId;
      stepIndex: number;
      key: string;
      prompt: string;
      options: readonly LandDecisionOptionDef[];
    }
  | {
      type: 'decisionMade';
      missionId: LandMissionId;
      key: string;
      optionId: string;
      consequence: string;
      message: string;
    }
  | {
      type: 'completed';
      missionId: LandMissionId;
      rewardCash: number;
      message: string;
      reward: LandMissionReward;
    }
  | {
      type: 'failed';
      missionId: LandMissionId;
      reason: LandMissionFailReason;
      message: string;
    };

/** Laufender Zustand eines Schritts (für HUD/Handy/Marker). */
export interface LandStepRuntime {
  stepIndex: number;
  stepTotal: number;
  stepKind: LandObjectiveKind;
  label: string;
  hint: string;
  defeated: number;
  enemies: number;
  wave: number;
  waves: number;
  waveSize: number;
  inCombatZone: boolean;
  holdSec: number;
  holdTargetSec: number;
  checkpointIndex: number;
  checkpointTotal: number;
  collectIndex: number;
  collectTotal: number;
  collectHoldSec: number;
  collectHoldTargetSec: number;
  stepTimeLeftSec: number;
  farSec: number;
  finishHoldSec: number;
  decisionKey: string | null;
  decisionPrompt: string | null;
  decisionOptions: readonly LandDecisionOptionDef[] | null;
}

/**
 * Gespeicherter Zustand der Nebenstory „Landluft“ (additiv im Spielstand,
 * SAVE_VERSION bleibt 2; alte Saves bekommen leere Listen).
 */
export interface LandStorySave {
  /** Abgeschlossene Missionen in Abschlussreihenfolge. */
  completed: LandMissionId[];
  /** Getroffene Entscheidungen (z. B. { landfinale: 'einsacken' }). */
  decisions: Record<string, string>;
  /** Bestzeit je Mission in Sekunden (nur zur Anzeige). */
  bestTimesSec: Partial<Record<LandMissionId, number>>;
}
