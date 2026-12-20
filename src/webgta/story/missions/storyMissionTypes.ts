/**
 * Kapitel 4–6: Story-Missionen mit unterschiedlichen Zieltypen.
 * Reine Daten und Typen (ohne Three/DOM), dadurch voll testbar.
 */

export type StoryMissionId =
  // Kapitel 4 – Kronen und Kugeln (Altstadt)
  | 'ch4-fluesterpost'
  | 'ch4-kalte-spur'
  | 'ch4-fussjagd'
  | 'ch4-motorradjagd'
  | 'ch4-schrotflinte'
  | 'ch4-anklage'
  // Kapitel 5 – Neon Strip
  | 'ch5-casino-glueck'
  | 'ch5-neon-rennen'
  | 'ch5-vince-auftrag'
  | 'ch5-verrat'
  | 'ch5-fahndungsspitze'
  | 'ch5-doppelspiel'
  // Kapitel 6 – Finale Lindenpark
  | 'ch6-stadion-sturm'
  | 'ch6-kronenturm'
  | 'ch6-heli-flucht'
  | 'ch6-lagunenflucht'
  | 'ch6-letzte-entscheidung'
  // Kapitel 7 – Stille Beute (Altstadt / Hafenkai)
  | 'ch7-verfolgung'
  | 'ch7-einbruch'
  | 'ch7-flucht'
  // Kapitel 8 – Showdown an der Wache (Fahndung & letzte Entscheidung)
  | 'ch8-fahndung'
  | 'ch8-showdown'
  // Kapitel 10 – Das letzte Spiel (Finale: Vorbereitung, Durchführung)
  | 'ch10-vorbereitung'
  | 'ch10-durchfuehrung'
  // Kapitel 11 – Neues Eisenkai (Verfolgung, Büroeinbruch, Gespräch)
  | 'ch11-verfolgung'
  | 'ch11-einbruch'
  | 'ch11-gespraech'
  // Kapitel 12 – Finale Industriegebiet Ost (Konfrontation)
  | 'ch12-konfrontation';

export type StoryObjectiveKind =
  | 'reach'
  | 'stealth'
  | 'interact'
  | 'shoot'
  | 'chase'
  | 'race'
  | 'escape'
  | 'decision';

/** Fortbewegungsart, die ein Ziel verlangt. */
export type StoryTravelMode = 'any' | 'foot' | 'car' | 'boat' | 'air';
export type StoryActualMode = 'foot' | 'car' | 'boat' | 'air';

export type StoryMissionStatus = 'open' | 'active' | 'completed' | 'failed';
export type StoryMissionFailReason =
  | 'timeout'
  | 'wasted'
  | 'busted'
  | 'vehicle_destroyed'
  | 'target_escaped'
  | 'detected';

export const STORY_MISSION_FAIL_TEXTS: Readonly<Record<StoryMissionFailReason, string>> = {
  timeout: 'Zeit abgelaufen',
  wasted: 'Ausgeschieden',
  busted: 'Verhaftet',
  vehicle_destroyed: 'Fahrzeug zerstört',
  target_escaped: 'Ziel entwischt',
  detected: 'Entdeckt',
};

export type StoryRewardWeaponId = 'pistol' | 'smg' | 'shotgun';

export interface StoryDecisionStepOption {
  id: string;
  label: string;
  hint: string;
  /** Text, der nach der Entscheidung als Folge angezeigt wird. */
  consequence: string;
}

export interface StoryDecisionStepDef {
  /** Schlüssel der Entscheidung (z. B. anklage, verrat, finale6). */
  key: string;
  prompt: string;
  options: readonly StoryDecisionStepOption[];
}

export interface StoryStepCheckpoint {
  x: number;
  z: number;
  radius: number;
  label: string;
}

export interface StoryChaseDef {
  /** Startposition und Blickrichtung des Zielwagens. */
  x: number;
  z: number;
  yaw: number;
  routeFromX: number;
  routeFromZ: number;
  destX: number;
  destZ: number;
  /** Mittleres Tempo in m/s. */
  speed: number;
  specId: string;
  color: number;
  leashDist: number;
  farGraceSec: number;
  finishRadius: number;
  finishHoldSec: number;
}

export interface StoryStepDef {
  kind: StoryObjectiveKind;
  label: string;
  hint: string;
  x?: number;
  z?: number;
  radius?: number;
  mode?: StoryTravelMode;
  /** interact: Sekunden im Zielbereich. */
  holdSec?: number;
  /** shoot: Gesamtzahl Gegner und Wellengröße. */
  enemies?: number;
  waveSize?: number;
  /** stealth: erlaubte Fahndungsstufe (Standard 0). */
  maxWanted?: number;
  /** race: Zeitlimit für diesen Schritt. */
  timeLimitSec?: number;
  checkpoints?: readonly StoryStepCheckpoint[];
  chase?: StoryChaseDef;
  decision?: StoryDecisionStepDef;
  /** escape/verfolgung: Fahndungshitze (0..100), die beim Start des Schritts dazukommt. */
  heat?: number;
}

export interface StoryMissionReward {
  cash: number;
  vehicleSpecId?: string;
  vehicleName?: string;
  weaponId?: StoryRewardWeaponId;
  weaponName?: string;
}

export interface StoryMissionStart {
  x: number;
  z: number;
  yaw: number;
  radius: number;
  label: string;
}

export interface StoryMissionDef {
  id: StoryMissionId;
  /** Kapitelnummer 4–8. */
  chapter: number;
  contactId: string;
  contactName: string;
  title: string;
  tagline: string;
  briefing: string;
  start: StoryMissionStart;
  /** Fahrzeug, das beim Start bereitsteht (null = zu Fuß). */
  spawnVehicleSpecId: string | null;
  steps: readonly StoryStepDef[];
  timeLimitSec: number;
  reward: StoryMissionReward;
  poi: string;
}

export interface StoryMissionSnapshot {
  x: number;
  z: number;
  mode: StoryActualMode;
  wantedLevel: number;
  playerDead: boolean;
  busted?: boolean;
  vehicleDestroyed?: boolean;
  targetX?: number;
  targetZ?: number;
  targetStopped?: boolean;
  targetDestroyed?: boolean;
}

export type StoryMissionSignal =
  | {
      type: 'started';
      missionId: StoryMissionId;
      stepIndex: number;
      stepTotal: number;
      timeLeftSec: number;
      message: string;
    }
  | {
      type: 'step';
      missionId: StoryMissionId;
      stepIndex: number;
      stepTotal: number;
      timeLeftSec: number;
      message: string;
      stepKind: StoryObjectiveKind;
    }
  | {
      type: 'decision';
      missionId: StoryMissionId;
      stepIndex: number;
      key: string;
      prompt: string;
      options: readonly StoryDecisionStepOption[];
    }
  | {
      type: 'decisionMade';
      missionId: StoryMissionId;
      key: string;
      optionId: string;
      consequence: string;
      message: string;
    }
  | {
      type: 'completed';
      missionId: StoryMissionId;
      rewardCash: number;
      message: string;
      reward: StoryMissionReward;
    }
  | {
      type: 'failed';
      missionId: StoryMissionId;
      reason: StoryMissionFailReason;
      message: string;
    };

/** Laufender Zustand eines Schritts (für HUD/Handy/Enemy-Spawns). */
export interface StoryStepRuntime {
  stepIndex: number;
  stepTotal: number;
  stepKind: StoryObjectiveKind;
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
  stepTimeLeftSec: number;
  farSec: number;
  finishHoldSec: number;
  decisionKey: string | null;
  decisionPrompt: string | null;
  decisionOptions: readonly StoryDecisionStepOption[] | null;
}
