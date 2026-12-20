/** Datenmodell der Pause-Karte, Taxi-Ziele und Missionsliste (v3.2). */

export interface PauseTaxiDestination {
  id: string;
  label: string;
  x: number;
  z: number;
  price: number;
}

export interface PauseMapMarker {
  x: number;
  z: number;
  color: string;
  label: string;
  category?: import('./mapFilters').MapFilterId;
  icon?: string;
  sublabel?: string;
}

export interface PauseShiftJobItem {
  id: string;
  title: string;
  contactName: string;
  contactRole: string;
  locationLabel: string;
  rankLabel: string;
  active: boolean;
  shiftCount: number;
  color: string;
}

export interface PauseMapModel {
  playerX: number;
  playerZ: number;
  heading: number;
  inVehicle: boolean;
  targetX: number | null;
  targetZ: number | null;
  waypoint: { x: number; z: number; label: string } | null;
  safehouses: readonly { x: number; z: number; color: string; label: string; last: boolean }[];
  garages: readonly { x: number; z: number; color: string; label: string }[];
  markers: readonly PauseMapMarker[];
  /** Freizeit-Orte (v7.9): eigene Kartenebene „Freizeit“. */
  leisureMarkers?: readonly PauseMapMarker[];
  /** Turniere (v9.6): eigene Kartenebene „Turniere“. */
  tournamentMarkers?: readonly PauseMapMarker[];
  /** Multiplayer: Positionen anderer Spieler (Crew-Farbe). */
  multiplayerMarkers?: readonly PauseMapMarker[];
  packages: readonly { x: number; z: number }[];
  taxi: readonly PauseTaxiDestination[];
  /** Schicht-Jobs (ab v6.2): feste Standorte und ob gerade eine Schicht läuft. */
  shifts?: readonly PauseShiftJobItem[];
}

export interface PauseMissionItem {
  title: string;
  state: string;
  detail: string;
  done?: boolean;
  active?: boolean;
}
