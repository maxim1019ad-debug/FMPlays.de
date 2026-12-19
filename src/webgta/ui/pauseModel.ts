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
  packages: readonly { x: number; z: number }[];
  taxi: readonly PauseTaxiDestination[];
}

export interface PauseMissionItem {
  title: string;
  state: string;
  detail: string;
  done?: boolean;
  active?: boolean;
}
