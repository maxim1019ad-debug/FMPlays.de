/** Sichtbarer Name und Version des Spiels Europa-Krone. */
export const EUROPA_TITLE = 'Europa-Krone';
export const EUROPA_VERSION = 'v0.7';

/** Raster der Europakarte: 1 Spalte = 1 Längengrad, 1 Zeile = 1 Breitengrad (inkl. Island im Westen). */
export const GRID_COLS = 70;
export const GRID_ROWS = 36;
export const CELL_SIZE = 2;
export const LON_MIN = -26;
export const LON_MAX = 44;
export const LAT_MIN = 34;
export const LAT_MAX = 70;

export const CENTER_LON = (LON_MIN + LON_MAX) / 2; // 9
export const CENTER_LAT = (LAT_MIN + LAT_MAX) / 2; // 52
export const WORLD_HALF_WIDTH = (GRID_COLS * CELL_SIZE) / 2; // 70
export const WORLD_HALF_DEPTH = (GRID_ROWS * CELL_SIZE) / 2; // 36

/** Wasseroberfläche liegt etwas über 0, Landblöcke stehen auf 0. */
export const WATER_LEVEL = 0.12;
export const DEFAULT_LAND_HEIGHT = 0.8;

/** Spielerwerte. */
export const PLAYER_HEIGHT = 1.9;
export const PLAYER_SPEED = 7.5;
export const PLAYER_TURN_SPEED = 12;
export const PLAYER_RUN_SPEED = 12.5;
export const PLAYER_JUMP_VELOCITY = 8.4;
export const PLAYER_GRAVITY = 24;
/** Maximale Stufenhöhe, die der Spieler am Boden hochlaufen kann. */
export const PLAYER_STEP_HEIGHT = 0.55;
/** Radius des Spielers für Kollision mit Häusern und Bäumen. */
export const PLAYER_RADIUS = 0.34;
export const SPAWN_COL = 37; // Magdeburg
export const SPAWN_ROW = 17;
export const SPAWN_YAW = Math.PI; // schaut nach Norden

/** Kamera. */
export const CAMERA_DISTANCE = 13;
export const CAMERA_TARGET_HEIGHT = 2.4;
export const CAMERA_MIN_PITCH = -0.08;
export const CAMERA_MAX_PITCH = 1.1;
export const CAMERA_START_PITCH = 0.34;
export const LOOK_SENSITIVITY = 0.0052;
/** Kleinster Kamera-Abstand, wenn ein Berg oder Haus im Weg steht. */
export const CAMERA_MIN_DISTANCE = 3.2;

/** Speicher-Schlüssel für spätere Bausteine (Einstellungen, Spielstand). */
export const EUROPA_STORAGE_KEY = 'fmplays_europa_v1';
