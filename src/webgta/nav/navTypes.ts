/**
 * Web-GTA-Navigation: gemeinsame Typen für Route, Navi-Ziel und HUD-Zustand.
 * Reine Daten ohne Three/DOM, dadurch testbar.
 */

export type NavTargetKind = 'mission' | 'story' | 'free';

/** Ein Navigationsziel (Missions-Checkpoint, Story-Ziel oder nächster Missionsstart). */
export interface NavTarget {
  /** Stabile Kennung für den Routen-Cache. */
  id: string;
  x: number;
  z: number;
  label: string;
  /** true = nur mit Fahrzeug sinnvoll (z. B. Fahr-Missionen). */
  requiresVehicle: boolean;
  /** Fahrzeug-Spec, das für Fahr-Ziele verwendet wird (z. B. viperaRS). */
  vehicleSpecId?: string | null;
  /** Bestehendes Fahrzeug (z. B. Vipera RS bei „Heisse Ware“). */
  vehicleId?: string | null;
  missionId?: string | null;
  kind: NavTargetKind;
}

export interface RoutePoint {
  x: number;
  z: number;
}

export interface NavRoute {
  points: RoutePoint[];
  /** Straßenlänge in Metern. */
  distanceM: number;
  /** Luftlinie in Metern. */
  straightM: number;
  /** Fahrtzeit-Schätzung in Sekunden (Straßen-Tempolimits). */
  durationSec: number;
  /** Gehzeit-Schätzung in Sekunden (zu Fuß). */
  walkSec: number;
}

export type NavTurnDirection = 'links' | 'rechts' | 'geradeaus' | 'wenden' | 'ziel';

export interface NavInstruction {
  direction: NavTurnDirection;
  /** Entfernung bis zur nächsten Abbiegung (bzw. zum Ziel) in Metern. */
  distanceM: number;
  /** Kurzer Text für das HUD, z. B. „dann rechts“. */
  text: string;
}

/** Zustand für das Navi-Panel im HUD. */
export interface NaviHudState {
  label: string;
  distanceM: number;
  straightM: number;
  durationSec: number;
  walkSec: number;
  instruction: NavInstruction;
  requiresVehicle: boolean;
  kind: NavTargetKind;
}
