/**
 * Gemeinsame Types für alle Bausteine von Europa-Krone.
 * Regel: nur additiv ergänzen, nichts Bestehendes ohne Absprache umbenennen.
 */

import type { PerspectiveCamera, Scene } from 'three';
import type { EuropeGrid } from '../world/grid.ts';

export type GameMode = 'walk' | 'strategy' | 'multiplayer';

/** KI-Stärke. 'leicht' spielt vorsichtig und langsam, 'profi' schnell und zielstrebig. */
export type AiDifficulty = 'leicht' | 'normal' | 'schwer' | 'profi';

/** Ländercode im Raster, z. B. 'G' für Deutschland. */
export type CountryCode = string;

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Ein Land auf der Karte. */
export interface CountryDef {
  code: CountryCode;
  /** Sichtbarer deutscher Name. */
  name: string;
  /** Blockfarbe als Hex-String. */
  color: string;
  /** Höhe des Landesblocks in Welt-Einheiten. */
  height: number;
}

export type CityKind = 'capital' | 'city';

/** Eine Stadt auf der Karte (Länge/Breite in Grad). */
export interface CityDef {
  name: string;
  country: CountryCode;
  lon: number;
  lat: number;
  kind: CityKind;
}

/** Info zu einer einzelnen Rasterzelle. */
export interface CellInfo {
  col: number;
  row: number;
  /** null bedeutet Meer. */
  code: CountryCode | null;
  height: number;
}

/** Was die Bewegung über das Gelände wissen muss. */
export interface TerrainSampler {
  heightAt(x: number, z: number): number;
  isLandAt(x: number, z: number): boolean;
}

/** Zustand des Spieler-Avatars. */
export interface PlayerState {
  x: number;
  y: number;
  z: number;
  /** Blickrichtung in Radiant (0 = +Z, PI = -Z/Norden). */
  yaw: number;
  moving: boolean;
  /** Senkrechte Geschwindigkeit beim Springen (v0.6). */
  vy?: number;
  /** Steht der Spieler auf dem Boden? (v0.6) */
  grounded?: boolean;
}

/** Bewegungs-Eingabe, jeweils -1 bis 1. */
export interface PlayerInput {
  forward: number;
  right: number;
  /** Rennen mit Shift oder Handy-Knopf (v0.6). */
  sprint?: boolean;
  /** Sprung ausgelöst (v0.6). */
  jump?: boolean;
}

/** Kamerazustand der dritten Person. */
export interface CameraState {
  yaw: number;
  pitch: number;
  distance: number;
}

export interface CameraPose {
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
}

/** Ort, an dem der Spieler gerade steht. */
export interface RegionInfo {
  countryName: string;
  /** Stadt, in der er steht (oder null). */
  cityName: string | null;
  /** Nächstgelegene Stadt in der Nähe (oder null). */
  nearCityName: string | null;
}

/** KI-Profil eines Landes (Baustein C). */
export interface AiCountryProfile {
  country: CountryCode;
  difficulty: AiDifficulty;
  /** 0 bis 1: wie gern greift das Land an. */
  aggression: number;
  /** 0 bis 1: wie vorsichtig hält es Stellungen. */
  caution: number;
  /** 0 bis 1: wie stark es sich ausbreiten will. */
  expansion: number;
}

/** Eine sichtbare KI-Figur auf der Karte (Baustein C). */
export interface AiFigureState {
  id: string;
  country: CountryCode;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
}

/** Besitz und Truppen eines Landes im Strategie-Modus (Baustein D). */
export interface StrategyCountryState {
  country: CountryCode;
  owner: CountryCode;
  troops: number;
  controlled: boolean;
  /** Truppen im Bunker des Landes (Baustein D, v0.5); fehlt in alten Ständen. */
  bunkerTroops?: number;
}

/** Spielstand für spätere Modi (Strategie, Multiplayer). */
export interface MatchState {
  mode: GameMode;
  player: PlayerState;
  countries: Record<CountryCode, StrategyCountryState>;
  figures: AiFigureState[];
  elapsedSec: number;
}

/** Was das HUD von der Engine bekommt. */
export interface EuropaGameSnapshot {
  version: string;
  mode: GameMode;
  player: PlayerState;
  camera: CameraState;
  region: RegionInfo;
}

/** Was ein Baustein-Modul pro Bild von der Engine bekommt. */
export interface EuropaModuleContext {
  dt: number;
  elapsedSec: number;
  mode: GameMode;
  input: PlayerInput;
  player: PlayerState;
  camera: CameraState;
  /** Szene der Engine, damit Module eigene Figuren hinzufügen können (Baustein C). */
  scene?: Scene;
  /** Karte der Engine für Land- und Höhenabfragen (Baustein C). */
  grid?: EuropeGrid;
  /** Three-Kamera der Engine (Baustein D: Strategie-Kamera von oben). */
  viewCamera?: PerspectiveCamera;
  /** Canvas der Engine (Baustein D: Tippen, Ziehen und Zoomen auf der Karte). */
  canvas?: HTMLCanvasElement;
}

/**
 * Einbaupunkt für die Bausteine KI, Strategie und Multiplayer.
 * Wird an createEuropaEngine({ modules: [...] }) übergeben.
 */
export interface EuropaModule {
  id: string;
  update(ctx: EuropaModuleContext): void;
  dispose(): void;
}
