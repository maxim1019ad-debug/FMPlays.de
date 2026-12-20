/**
 * Ausgebautes Gefängnis (rein rechnerisch, ohne DOM/Three – testbar):
 * - Räume: Zellen, Zellengang, Hof mit Mauer/Wachturm, Kantine, Werkstatt,
 *   Wäscherei mit Laderampe, Besucherraum, Krankenstation, Flure.
 * - Wärter laufen feste Runden mit Sichtkegel, Kameras schwenken, Türen haben Schlösser.
 * - Vier Ausbruchswege, die selbst gespielt werden müssen:
 *   laundry (Wäschekorb → Lieferwagen), yard (Leiter → Mauer beim Schichtwechsel),
 *   workshop (Werkzeug → Gitter → Kanal), visitor (gefälschte Papiere → Ausgang).
 * - Stealth: Sichtlinie, Geräusche, Aufmerksamkeit, Verstecke, Kameras meiden/abschalten.
 * - Scheitern: längere Strafe + weniger Privilegien. Erfolg: frei mit Fahndung (im System).
 * Kein Automatik-Ausbruch und kein Halten eines Knopfes über mehrere Sekunden.
 */

export type PrisonRouteId = 'laundry' | 'yard' | 'workshop' | 'visitor';
export type DocumentsState = 'none' | 'ordered' | 'ready' | 'holding';
export type PrisonFailReason =
  | 'guard_caught'
  | 'tower_caught'
  | 'hide_discovered'
  | 'van_spotted'
  | 'papers_flagged';
export type GuardMode = 'patrol' | 'investigate' | 'alerted' | 'frozen' | 'tower';

export interface Rect {
  x: number;
  z: number;
  w: number;
  h: number;
}

export const PRISON_BOUNDS = { minX: 0, maxX: 78, minZ: 0, maxZ: 46.5 };
export const PLAYER_SPEED = 3.4;
export const CROUCH_SPEED = 1.6;
export const PLAYER_RADIUS = 0.32;
export const PRISON_SHIFT_CYCLE = 40;
export const PRISON_SHIFT_WINDOW = 9;
export const PRISON_VAN_CYCLE = 36;
export const PRISON_VAN_WINDOW = 12;
export const PRISON_SCENE_SEC = 2.4;
export const PRISON_PAPERS_WAIT_SEC = 12;
export const PRISON_CAMERA_OFF_SEC = 35;
export const GRATE_STEPS = 3;
export const RUN_NOISE_RADIUS = 2.8;
export const FAIL_EXTRA_BASE_SEC = 12;
export const FAIL_EXTRA_PER_LEVEL_SEC = 2;

export const TOWER_POS = { x: 35.6, z: 36.6 };
export const TOWER_RANGE = 17;
export const TOWER_HALF_ANGLE = 0.3;
export const SHIFT_HANDOVER_POINT = { x: 33, z: 35 };
export const LADDER_SHED = { x: 4.8, z: 35.6 };
export const LADDER_WALL = { x: 27, z: 36.9 };
export const TOOL_BOARD = { x: 41.6, z: 29.2 };
export const GRATE_POS = { x: 54.1, z: 30.3 };
export const FUSE_BOX = { x: 30.5, z: 13.6 };
export const VISITOR_BOOTH = { x: 42, z: 34 };
export const VISITOR_HATCH = { x: 45, z: 35 };
export const VISITOR_EXIT = { x: 45.5, z: 44.5 };
export const LAUNDRY_CART = { x: 65.5, z: 25 };
export const MAIN_GATE = { x: 3.4, z: 14.8 };
export const CELL_SPAWN = { x: 5.4, z: 6.2 };

const CELL_X0 = 3.5;
const CELL_STRIDE = 4.4;
const CELL_W = 3.8;
const CELL_Z0 = 3.5;
const CELL_Z1 = 8.8;

export const CELL_RECTS: readonly Rect[] = Array.from({ length: 6 }, (_, i) => ({
  x: CELL_X0 + i * CELL_STRIDE,
  z: CELL_Z0,
  w: CELL_W,
  h: CELL_Z1 - CELL_Z0,
}));
const CELL_DOOR_RECTS: readonly Rect[] = Array.from({ length: 6 }, (_, i) => ({
  x: CELL_X0 + i * CELL_STRIDE + CELL_W / 2 - 0.65,
  z: CELL_Z1,
  w: 1.3,
  h: 0.65,
}));

export const ROOM_CORRIDOR_BLOCK: Rect = { x: 3, z: 9.45, w: 28, h: 3.25 }; // Zellengang z 9.45..12.7
export const ROOM_MAIN_CORRIDOR: Rect = { x: 3, z: 13.0, w: 71, h: 3.5 }; // z 13..16.5
export const ROOM_CANTEEN: Rect = { x: 33, z: 3.5, w: 15, h: 9.2 }; // z 3.5..12.7
export const ROOM_INFIRMARY: Rect = { x: 50, z: 3.5, w: 22, h: 9.2 };
export const ROOM_YARD: Rect = { x: 3, z: 17.5, w: 35, h: 20.5 }; // z 17.5..38
export const ROOM_WORKSHOP: Rect = { x: 40, z: 17.5, w: 16, h: 13.5 }; // z 17.5..31
export const ROOM_LAUNDRY: Rect = { x: 58, z: 17.5, w: 14, h: 13.5 };
export const ROOM_DOCK: Rect = { x: 72.6, z: 21, w: 3.9, h: 8 }; // x 72.6..76.5
export const ROOM_VISITOR: Rect = { x: 40, z: 33, w: 11, h: 12 }; // x 40..51, z 33..45
export const ROOM_TUNNEL: Rect = { x: 52.8, z: 31, w: 2.2, h: 7.4 }; // z 31..38.4

export const LINK_RECTS: readonly Rect[] = [
  { x: 14, z: 12.6, w: 3, h: 0.5 }, // Zellengang → Hauptflur
  { x: 38.5, z: 12.6, w: 3, h: 0.5 }, // Kantine → Hauptflur
  { x: 59, z: 12.6, w: 3, h: 0.5 }, // Krankenstation → Hauptflur
  { x: 48, z: 10.6, w: 2, h: 1.6 }, // Kantine ↔ Krankenstation
  { x: 16, z: 16.4, w: 3, h: 1.2 }, // Hauptflur → Hof
  { x: 45, z: 16.4, w: 3, h: 1.2 }, // Hauptflur → Werkstatt
  { x: 63, z: 16.4, w: 3, h: 1.2 }, // Hauptflur → Wäscherei
  { x: 71.8, z: 23, w: 1, h: 4 }, // Wäscherei → Laderampe
  { x: 43.5, z: 30.8, w: 3, h: 2.4 }, // Werkstatt → Besucherraum
];

export interface RoomLabel {
  id: string;
  label: string;
  x: number;
  z: number;
  w: number;
  h: number;
}

export const ROOM_LABELS: readonly RoomLabel[] = [
  { id: 'zellen', label: 'Zellen', x: 3, z: 3.3, w: 26.6, h: 5.6 },
  { id: 'zellengang', label: 'Zellengang', x: 3, z: 9.45, w: 28, h: 3.25 },
  { id: 'kantine', label: 'Kantine', x: 33, z: 3.5, w: 15, h: 9.2 },
  { id: 'krankenstation', label: 'Krankenstation', x: 50, z: 3.5, w: 22, h: 9.2 },
  { id: 'hauptflur', label: 'Hauptflur', x: 3, z: 13, w: 71, h: 3.5 },
  { id: 'hof', label: 'Hof', x: 3, z: 17.5, w: 35, h: 20.5 },
  { id: 'werkstatt', label: 'Werkstatt', x: 40, z: 17.5, w: 16, h: 13.5 },
  { id: 'waescherei', label: 'Wäscherei', x: 58, z: 17.5, w: 14, h: 13.5 },
  { id: 'rampe', label: 'Laderampe', x: 72.6, z: 21, w: 3.9, h: 8 },
  { id: 'besuch', label: 'Besucherraum', x: 40, z: 33, w: 11, h: 12 },
];

export interface HidingSpot {
  id: string;
  x: number;
  z: number;
  radius: number;
  label: string;
  room: string;
}

export const HIDING_SPOTS: readonly HidingSpot[] = [
  { id: 'bunk-0', x: 4.6, z: 8.0, radius: 1.35, label: 'Unter der Pritsche verstecken', room: 'Zelle' },
  { id: 'locker-corridor', x: 22.5, z: 12.15, radius: 1.25, label: 'Im Schrank verstecken', room: 'Zellengang' },
  { id: 'locker-canteen', x: 34.1, z: 5.0, radius: 1.25, label: 'Im Schrank verstecken', room: 'Kantine' },
  { id: 'locker-workshop', x: 41.0, z: 18.5, radius: 1.25, label: 'Im Schrank verstecken', room: 'Werkstatt' },
  { id: 'locker-laundry', x: 58.9, z: 29.7, radius: 1.25, label: 'Im Schrank verstecken', room: 'Wäscherei' },
  { id: 'locker-visitor', x: 49.8, z: 34.0, radius: 1.25, label: 'Im Schrank verstecken', room: 'Besucherraum' },
  { id: 'infirmary-bed', x: 66.5, z: 4.8, radius: 1.35, label: 'Unter dem Krankenbett verstecken', room: 'Krankenstation' },
  { id: 'laundry-cart', x: LAUNDRY_CART.x, z: LAUNDRY_CART.z, radius: 1.55, label: 'Im Wäschekorb verstecken', room: 'Wäscherei' },
];

export interface CameraDef {
  id: string;
  x: number;
  z: number;
  baseAngle: number;
  sweep: number;
  speed: number;
  range: number;
  halfAngle: number;
}

export const CAMERAS: readonly CameraDef[] = [
  { id: 'cam-zellen', x: 20, z: 9.7, baseAngle: Math.PI / 2, sweep: 0.65, speed: 0.5, range: 9, halfAngle: 0.36 },
  { id: 'cam-kantine', x: 40.5, z: 4.0, baseAngle: Math.PI / 2, sweep: 0.7, speed: 0.45, range: 10, halfAngle: 0.36 },
  { id: 'cam-werkstatt', x: 48, z: 30.2, baseAngle: -Math.PI / 2, sweep: 0.7, speed: 0.5, range: 10.5, halfAngle: 0.36 },
  { id: 'cam-waesche', x: 66, z: 30.2, baseAngle: -Math.PI / 2, sweep: 0.65, speed: 0.5, range: 10, halfAngle: 0.36 },
  { id: 'cam-flur', x: 32, z: 13.4, baseAngle: 0, sweep: 0.65, speed: 0.4, range: 9.5, halfAngle: 0.34 },
  { id: 'cam-hof', x: 6, z: 18.6, baseAngle: 0.7, sweep: 0.6, speed: 0.4, range: 12, halfAngle: 0.34 },
  { id: 'cam-besuch', x: 45.5, z: 43.8, baseAngle: -Math.PI / 2, sweep: 0.7, speed: 0.45, range: 9.5, halfAngle: 0.36 },
];

export interface GuardDef {
  id: string;
  label: string;
  route: ReadonlyArray<readonly [number, number]>;
  speed: number;
  range: number;
  halfAngle: number;
}

export const GUARD_DEFS: readonly GuardDef[] = [
  {
    id: 'g1',
    label: 'Wärter Zellengang',
    route: [
      [6, 11.2],
      [27.5, 11.2],
      [27.5, 15.0],
      [6, 15.0],
    ],
    speed: 1.6,
    range: 8,
    halfAngle: 0.55,
  },
  {
    id: 'g2',
    label: 'Wärter Flur/Werkstatt',
    route: [
      [24, 14.8],
      [44, 14.8],
      [46.5, 18.5],
      [46.5, 25.5],
      [44.8, 31.5],
      [44.8, 34.5],
      [44.8, 40.5],
      [44.8, 34.5],
      [46.5, 25.5],
      [46.5, 18.5],
      [44, 14.8],
      [24, 14.8],
    ],
    speed: 1.55,
    range: 8.5,
    halfAngle: 0.55,
  },
  {
    id: 'g3',
    label: 'Wärter Kantine/Krankenstation',
    route: [
      [42, 14.8],
      [39, 11.2],
      [36, 7.0],
      [43, 5.4],
      [47, 11.2],
      [51.5, 11.2],
      [58, 6.0],
      [66, 6.0],
      [61.5, 11.2],
      [58, 14.8],
      [48, 14.8],
      [42, 14.8],
    ],
    speed: 1.5,
    range: 7.5,
    halfAngle: 0.55,
  },
  {
    id: 'g4',
    label: 'Wärter Hof',
    route: [
      [8, 21],
      [33, 21],
      [33, 33],
      [8, 33],
    ],
    speed: 1.6,
    range: 8.5,
    halfAngle: 0.6,
  },
  {
    id: 'g5',
    label: 'Wärter Wäscherei',
    route: [
      [62, 18.8],
      [68.5, 18.8],
      [68.5, 25.5],
      [74.4, 25.0],
      [72.6, 23.2],
      [66, 25.0],
      [61.5, 28.8],
      [64, 26.5],
      [68.5, 21.5],
      [62, 18.8],
    ],
    speed: 1.55,
    range: 8,
    halfAngle: 0.55,
  },
];

const TOWER_DEF: GuardDef = {
  id: 'tower',
  label: 'Wachturm',
  route: [],
  speed: 0,
  range: TOWER_RANGE,
  halfAngle: TOWER_HALF_ANGLE,
};

export interface GuardState {
  id: string;
  x: number;
  z: number;
  face: number;
  wp: number;
  awareness: number;
  mode: GuardMode;
  targetX: number;
  targetZ: number;
  investigateLeft: number;
  lastSeenX: number;
  lastSeenZ: number;
  lostTime: number;
  sawHide: boolean;
}

export interface ComplexState {
  active: boolean;
  level: number;
  phase: 'scene' | 'cell';
  sceneLeft: number;
  elapsed: number;
  sentenceSec: number;
  remainingSec: number;
  fine: number;
  /** 2 = normale Privilegien, 1 = eingeschränkt, 0 = strenge Haft (kein Besuch). */
  privileges: number;
  failedAttempts: number;
  x: number;
  z: number;
  yaw: number;
  crouching: boolean;
  hiddenSpot: string | null;
  running: boolean;
  cash: number;
  cellDoors: boolean[];
  hasTool: boolean;
  grateProgress: number;
  grateOpen: boolean;
  hasLadder: boolean;
  ladderPlaced: boolean;
  documents: DocumentsState;
  documentsLeft: number;
  climbing: boolean;
  climbProgress: number;
  workKind: 'grate' | null;
  workLeft: number;
  camerasDisabledUntil: number;
  cameraMeter: number;
  alarmCooldown: number;
  guards: GuardState[];
  noiseTimer: number;
  gateOpen: boolean;
  outcome: { kind: 'escaped'; route: PrisonRouteId } | { kind: 'served' } | null;
  status: string;
  clues: string[];
}

export interface ComplexCommand {
  mx?: number;
  my?: number;
  crouch?: boolean;
  interact?: boolean;
  action?: string | 'auto';
  cash?: number;
}

export type ComplexEvent =
  | { type: 'sceneDone' }
  | { type: 'releasedServed' }
  | { type: 'escaped'; route: PrisonRouteId }
  | { type: 'served' }
  | { type: 'caught'; reason: PrisonFailReason; extraSec: number; privileges: number; text: string }
  | { type: 'cash'; amount: number }
  | { type: 'documentsReady' }
  | { type: 'camerasOff' }
  | { type: 'camerasAlarm' }
  | { type: 'guardAlerted'; guardId: string }
  | { type: 'noise'; x: number; z: number; radius: number; kind: string }
  | { type: 'hide'; spot: string }
  | { type: 'message'; text: string };

export interface ComplexResult {
  state: ComplexState;
  events: ComplexEvent[];
}

export interface PrisonAction {
  id: string;
  label: string;
  enabled: boolean;
  hint: string;
}

export interface PrisonContext {
  location: string;
  prompt: string;
  actions: PrisonAction[];
  hint: string;
  hidden: boolean;
  shiftActive: boolean;
  vanPresent: boolean;
  camerasActive: boolean;
  camerasLeftSec: number;
  privilegeLabel: string;
}

// ------------------------------------------------------------------ Geometrie

function inside(r: Rect, x: number, z: number): boolean {
  return x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.h;
}

export function isWalkableAt(state: ComplexState, x: number, z: number): boolean {
  if (x < PRISON_BOUNDS.minX || x > PRISON_BOUNDS.maxX || z < PRISON_BOUNDS.minZ || z > PRISON_BOUNDS.maxZ) return false;
  const simple: readonly Rect[] = [
    ROOM_CORRIDOR_BLOCK,
    ROOM_MAIN_CORRIDOR,
    ROOM_CANTEEN,
    ROOM_INFIRMARY,
    ROOM_YARD,
    ROOM_WORKSHOP,
    ROOM_LAUNDRY,
    ROOM_DOCK,
    ROOM_VISITOR,
  ];
  if (simple.some((r) => inside(r, x, z))) return true;
  if (LINK_RECTS.some((r) => inside(r, x, z))) return true;
  for (let i = 0; i < CELL_RECTS.length; i += 1) {
    if (inside(CELL_RECTS[i]!, x, z)) return true;
    if (state.cellDoors[i] && inside(CELL_DOOR_RECTS[i]!, x, z)) return true;
  }
  if (state.grateOpen && inside(ROOM_TUNNEL, x, z)) return true;
  return false;
}

export function canStand(state: ComplexState, x: number, z: number): boolean {
  const r = PLAYER_RADIUS;
  return (
    isWalkableAt(state, x, z) &&
    isWalkableAt(state, x + r, z) &&
    isWalkableAt(state, x - r, z) &&
    isWalkableAt(state, x, z + r) &&
    isWalkableAt(state, x, z - r)
  );
}

/** Sichtlinie: blockiert durch nicht begehbare Flächen (Wände, geschlossene Türen). */
export function lineOfSight(state: ComplexState, ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001) return true;
  const steps = Math.max(2, Math.ceil(dist / 0.22));
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    if (!isWalkableAt(state, ax + dx * t, az + dz * t)) return false;
  }
  return true;
}

export function angleNorm(a: number): number {
  let v = a;
  while (v > Math.PI) v -= Math.PI * 2;
  while (v < -Math.PI) v += Math.PI * 2;
  return v;
}

export function angleDiff(a: number, b: number): number {
  return Math.abs(angleNorm(a - b));
}

export function shiftInfo(elapsed: number): { active: boolean; left: number; nextIn: number } {
  const cycle = ((elapsed % PRISON_SHIFT_CYCLE) + PRISON_SHIFT_CYCLE) % PRISON_SHIFT_CYCLE;
  const start = PRISON_SHIFT_CYCLE - PRISON_SHIFT_WINDOW;
  if (cycle >= start) {
    return { active: true, left: PRISON_SHIFT_CYCLE - cycle, nextIn: 0 };
  }
  return { active: false, left: 0, nextIn: start - cycle };
}

export function vanPresent(elapsed: number): boolean {
  const cycle = ((elapsed % PRISON_VAN_CYCLE) + PRISON_VAN_CYCLE) % PRISON_VAN_CYCLE;
  return cycle >= PRISON_VAN_CYCLE - PRISON_VAN_WINDOW;
}

export function cameraAngle(cam: CameraDef, elapsed: number): number {
  return cam.baseAngle + Math.sin(elapsed * cam.speed) * cam.sweep;
}

export function camerasActiveAt(state: ComplexState): boolean {
  return state.elapsed >= state.camerasDisabledUntil;
}

// ------------------------------------------------------------------ Zustand

function createGuards(): GuardState[] {
  const guards: GuardState[] = GUARD_DEFS.map((def) => {
    const first = def.route[0]!;
    const second = def.route[1] ?? first;
    return {
      id: def.id,
      x: first[0],
      z: first[1],
      face: Math.atan2(second[1] - first[1], second[0] - first[0]),
      wp: def.route.length > 1 ? 1 : 0,
      awareness: 0,
      mode: 'patrol' as GuardMode,
      targetX: first[0],
      targetZ: first[1],
      investigateLeft: 0,
      lastSeenX: first[0],
      lastSeenZ: first[1],
      lostTime: 0,
      sawHide: false,
    };
  });
  guards.push({
    id: 'tower',
    x: TOWER_POS.x,
    z: TOWER_POS.z,
    face: 0.4,
    wp: 0,
    awareness: 0,
    mode: 'tower',
    targetX: TOWER_POS.x,
    targetZ: TOWER_POS.z,
    investigateLeft: 0,
    lastSeenX: TOWER_POS.x,
    lastSeenZ: TOWER_POS.z,
    lostTime: 0,
    sawHide: false,
  });
  return guards;
}

export function guardDef(id: string): GuardDef {
  if (id === 'tower') return TOWER_DEF;
  return GUARD_DEFS.find((d) => d.id === id) ?? GUARD_DEFS[0]!;
}

export function createComplexPrison(
  level: number,
  sentenceSec: number,
  fine: number,
  options: { sentenceSec?: number; remainingSec?: number; privileges?: number; failedAttempts?: number } = {},
): ComplexState {
  const lvl = Number.isFinite(level) ? Math.max(1, Math.min(5, Math.round(level))) : 1;
  const sentence = options.sentenceSec ?? sentenceSec;
  return {
    active: true,
    level: lvl,
    phase: 'scene',
    sceneLeft: PRISON_SCENE_SEC,
    elapsed: 0,
    sentenceSec: sentence,
    remainingSec: options.remainingSec ?? sentence,
    fine,
    privileges: Math.max(0, Math.min(2, options.privileges ?? 2)),
    failedAttempts: Math.max(0, options.failedAttempts ?? 0),
    x: CELL_SPAWN.x,
    z: CELL_SPAWN.z,
    yaw: Math.PI / 2,
    crouching: false,
    hiddenSpot: null,
    running: false,
    cash: 0,
    cellDoors: [false, false, false, false, false, false],
    hasTool: false,
    grateProgress: 0,
    grateOpen: false,
    hasLadder: false,
    ladderPlaced: false,
    documents: 'none',
    documentsLeft: 0,
    climbing: false,
    climbProgress: 0,
    workKind: null,
    workLeft: 0,
    camerasDisabledUntil: 0,
    cameraMeter: 0,
    alarmCooldown: 0,
    guards: createGuards(),
    noiseTimer: 0,
    gateOpen: false,
    outcome: null,
    status: 'Aufnahme läuft …',
    clues: [],
  };
}

function cloneState(state: ComplexState): ComplexState {
  return {
    ...state,
    cellDoors: [...state.cellDoors],
    guards: state.guards.map((g) => ({ ...g })),
    clues: [...state.clues],
    outcome: state.outcome ? { ...state.outcome } : null,
  };
}

/** Nur für Tests/Debug: alle Wärter einfrieren (Sichtlinie/Funktionen bleiben prüfbar). */
export function debugFreezeGuards(state: ComplexState): ComplexState {
  const next = cloneState(state);
  for (const g of next.guards) {
    g.mode = 'frozen';
    g.awareness = 0;
  }
  return next;
}

/** Nur für Tests/Debug: Spieler an eine Position setzen. */
export function debugTeleport(state: ComplexState, x: number, z: number): ComplexState {
  const next = cloneState(state);
  next.x = x;
  next.z = z;
  next.hiddenSpot = null;
  next.climbing = false;
  next.climbProgress = 0;
  return next;
}

/** Nur für Tests/Debug: Szene überspringen. */
export function debugSkipScene(state: ComplexState): ComplexState {
  const next = cloneState(state);
  next.phase = 'cell';
  next.sceneLeft = 0;
  next.status = 'In der Zelle. Die Tür ist verschlossen.';
  return next;
}

// ------------------------------------------------------------------ Sicht / Detection

export function guardSeesPoint(
  state: ComplexState,
  guard: GuardState,
  px: number,
  pz: number,
  opts: { includeHidden?: boolean; ignoreCone?: boolean; hidden?: boolean } = {},
): boolean {
  const hidden = opts.hidden ?? state.hiddenSpot !== null;
  if (hidden && !opts.includeHidden) return false;
  if (guard.mode === 'frozen') return false;
  const def = guardDef(guard.id);
  const dist = Math.hypot(px - guard.x, pz - guard.z);
  if (dist > def.range) return false;
  if (!opts.ignoreCone) {
    const full = guard.mode === 'alerted' && dist <= 9;
    if (!full) {
      const toPlayer = Math.atan2(pz - guard.z, px - guard.x);
      if (angleDiff(toPlayer, guard.face) > def.halfAngle) return false;
    }
  }
  return lineOfSight(state, guard.x, guard.z, px, pz);
}

export function guardSeesPlayer(state: ComplexState, guard: GuardState, opts: { includeHidden?: boolean } = {}): boolean {
  return guardSeesPoint(state, guard, state.x, state.z, opts);
}

function cameraSeesPlayer(state: ComplexState, cam: CameraDef): boolean {
  if (state.hiddenSpot) return false;
  if (state.elapsed < state.camerasDisabledUntil) return false;
  const dist = Math.hypot(state.x - cam.x, state.z - cam.z);
  if (dist > cam.range) return false;
  const angle = cameraAngle(cam, state.elapsed);
  const toPlayer = Math.atan2(state.z - cam.z, state.x - cam.x);
  if (angleDiff(toPlayer, angle) > cam.halfAngle) return false;
  return lineOfSight(state, cam.x, cam.z, state.x, state.z);
}

function emitNoise(state: ComplexState, x: number, z: number, radius: number, kind: string, events: ComplexEvent[]): void {
  events.push({ type: 'noise', x, z, radius, kind });
  for (const g of state.guards) {
    if (g.mode === 'frozen' || g.mode === 'alerted' || g.mode === 'tower') continue;
    const dist = Math.hypot(g.x - x, g.z - z);
    const los = lineOfSight(state, g.x, g.z, x, z);
    const effective = los ? radius : radius * 0.55;
    if (dist > effective) continue;
    g.mode = 'investigate';
    g.targetX = x;
    g.targetZ = z;
    g.investigateLeft = 4;
    g.awareness = Math.max(g.awareness, 0.35);
  }
}

// ------------------------------------------------------------------ Aktionen / Kontext

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

export function getLocationLabel(state: ComplexState): string {
  const { x, z } = state;
  for (let i = 0; i < CELL_RECTS.length; i += 1) {
    if (inside(CELL_RECTS[i]!, x, z) || (state.cellDoors[i] && inside(CELL_DOOR_RECTS[i]!, x, z))) {
      return `Zelle ${i + 1}`;
    }
  }
  if (inside(ROOM_TUNNEL, x, z)) return 'Wartungskanal';
  if (inside(ROOM_DOCK, x, z)) return 'Laderampe';
  if (inside(ROOM_VISITOR, x, z)) return 'Besucherraum';
  if (inside(ROOM_WORKSHOP, x, z)) return 'Werkstatt';
  if (inside(ROOM_LAUNDRY, x, z)) return 'Wäscherei';
  if (inside(ROOM_YARD, x, z)) return 'Hof';
  if (inside(ROOM_CANTEEN, x, z)) return 'Kantine';
  if (inside(ROOM_INFIRMARY, x, z)) return 'Krankenstation';
  if (inside(ROOM_CORRIDOR_BLOCK, x, z)) return 'Zellengang';
  return 'Hauptflur';
}

export function privilegeLabel(privileges: number): string {
  if (privileges >= 2) return 'Normal';
  if (privileges === 1) return 'Eingeschränkt';
  return 'Streng';
}

function nearHideSpot(state: ComplexState): HidingSpot | null {
  for (const spot of HIDING_SPOTS) {
    if (dist2(state.x, state.z, spot.x, spot.z) <= spot.radius) return spot;
  }
  return null;
}

function getNearActions(state: ComplexState): PrisonAction[] {
  const list: PrisonAction[] = [];
  const push = (id: string, label: string, enabled: boolean, hint = ''): void => {
    list.push({ id, label, enabled, hint });
  };
  if (state.outcome) return list;
  if (state.phase === 'scene') return list;

  if (state.hiddenSpot) {
    if (state.hiddenSpot === 'laundry-cart' && vanPresent(state.elapsed)) {
      push('board-van', 'In den Lieferwagen klettern', true);
    }
    push('leave-hide', 'Versteck verlassen', true);
    return list;
  }
  if (state.climbing || state.workKind) return list;

  const near = (p: { x: number; z: number }, r: number): boolean => dist2(state.x, state.z, p.x, p.z) <= r;

  // Zellentür (Zelle 1)
  if (!state.cellDoors[0] && state.x < 7.4 && state.z < 9.6 && state.z > 4 && near({ x: 5.4, z: 8.7 }, 2.0)) {
    push('open-cell', 'Zellentür öffnen', true);
  }
  // Verstecke
  const spot = nearHideSpot(state);
  if (spot) push(`hide:${spot.id}`, spot.label, true);

  // Werkzeugbrett
  if (near(TOOL_BOARD, 1.6)) {
    push('take-tool', state.hasTool ? 'Werkzeugbrett (leer)' : 'Werkzeug nehmen', !state.hasTool, 'Du hast schon Werkzeug.');
  }
  // Gitter
  if (near(GRATE_POS, 2.0) && !state.grateOpen) {
    if (state.hasTool) push('work-grate', `Gitter lösen (${state.grateProgress}/${GRATE_STEPS})`, true);
    else push('work-grate', 'Gitter (verschraubt)', false, 'Das Gitter ist verschraubt. Ohne Werkzeug geht es nicht.');
  }
  // Leiter im Schuppen
  if (near(LADDER_SHED, 1.7) && !state.hasLadder && !state.ladderPlaced) {
    push('take-ladder', 'Leiter nehmen', true);
  }
  // Leiter an der Mauer
  if (near(LADDER_WALL, 1.9)) {
    if (!state.ladderPlaced) {
      if (state.hasLadder) push('place-ladder', 'Leiter an die Mauer stellen', true);
      else push('place-ladder', 'Mauer (zu hoch)', false, 'Die Mauer ist zu hoch. Eine Leiter wäre hilfreich.');
    } else {
      const shift = shiftInfo(state.elapsed);
      if (shift.active) push('climb-ladder', 'Leiter hochklettern', true);
      else
        push(
          'climb-ladder',
          'Leiter hochklettern',
          false,
          `Der Wachturm ist wachsam. Beim Schichtwechsel ist der richtige Moment (noch ${Math.ceil(shift.nextIn)} s).`,
        );
    }
  }
  // Lieferwagen an der Rampe
  if (state.x > 71.8 && state.x < 77.2 && state.z > 21.5 && state.z < 28.5) {
    if (vanPresent(state.elapsed)) push('van-board', 'In den Lieferwagen steigen', true);
    else push('van-board', 'Lieferwagen', false, 'Der Lieferwagen steht noch nicht an der Rampe.');
  }
  // Sicherungskasten
  if (near(FUSE_BOX, 1.7)) {
    const active = camerasActiveAt(state);
    if (!active) push('fuse', 'Sicherungskasten (Kameras aus)', false, 'Die Kameras sind schon abgeschaltet.');
    else if (state.hasTool) push('fuse', 'Kameras abschalten', true);
    else push('fuse', 'Sicherungskasten (verschraubt)', false, 'Der Kasten ist verschraubt. Werkzeug würde helfen.');
  }
  // Besucherkontakt
  if (near(VISITOR_BOOTH, 1.9)) {
    if (state.privileges <= 0) {
      push('order-docs', 'Besucherkontakt (gesperrt)', false, 'Wegen des Ausbruchsversuchs gibt es keinen Besuchskontakt mehr.');
    } else if (state.documents === 'none') {
      const cost = state.privileges >= 2 ? 200 : 300;
      push('order-docs', `Besucherkontakt rufen ($${cost})`, true);
    } else if (state.documents === 'ordered') {
      push('order-docs', 'Papiere werden vorbereitet …', false, 'Der Kontakt braucht noch einen Moment.');
    }
  }
  // Ausgabefenster
  if (near(VISITOR_HATCH, 1.8) && state.documents === 'ready') {
    push('take-docs', 'Papiere abholen', true);
  }
  // Besucherausgang
  if (near(VISITOR_EXIT, 2.2)) {
    if (state.documents === 'holding') push('visitor-exit', 'Papiere vorzeigen und hinausgehen', true);
    else if (state.documents === 'ordered')
      push('visitor-exit', 'Ausgangstür (verschlossen)', false, 'Die Papiere sind noch nicht da.');
    else push('visitor-exit', 'Ausgangstür (verschlossen)', false, 'Die Tür ist verschlossen. Ohne gültige Papiere geht nichts.');
  }
  // Hauptpforte (Strafe verbüßt)
  if (near(MAIN_GATE, 2.2) && state.gateOpen) {
    push('serve-gate', 'Hauptpforte verlassen (Strafe verbüßt)', true);
  }
  return list;
}

export function getActions(state: ComplexState): PrisonAction[] {
  return getNearActions(state);
}

export function getContext(state: ComplexState): PrisonContext {
  const all = getNearActions(state);
  const actions = all.filter((a) => a.enabled);
  const firstDisabled = all.find((a) => !a.enabled);
  let prompt = '';
  if (state.outcome) {
    prompt = state.outcome.kind === 'escaped' ? 'Ausbruch geschafft!' : 'Strafe verbüßt – du bist draußen.';
  } else if (state.phase === 'scene') {
    prompt = 'Die Beamten nehmen deinen Ausweis an sich und bringen dich in die Zelle …';
  } else if (state.hiddenSpot) {
    const spot = HIDING_SPOTS.find((s) => s.id === state.hiddenSpot);
    if (state.hiddenSpot === 'laundry-cart' && vanPresent(state.elapsed)) {
      prompt = 'Der Lieferwagen steht an der Rampe. Jetzt einsteigen!';
    } else {
      prompt = spot ? `Versteckt (${spot.label.replace(/^Im |^Unter der /, '')}). Wärter und Kameras sehen dich nicht.` : 'Versteckt.';
    }
  } else if (state.climbing) {
    prompt = 'Klettere nach oben – bewege dich nach oben (W / Joystick nach oben).';
  } else if (state.workKind === 'grate') {
    prompt = 'Du arbeitest am Gitter – bleib unentdeckt.';
  } else if (firstDisabled && actions.length === 0) {
    prompt = `${firstDisabled.label}: ${firstDisabled.hint}`;
  } else if (actions.length > 0) {
    prompt = `${actions[0]!.label}.`;
  } else if (state.gateOpen) {
    prompt = 'Die Strafe ist verbüßt. Die Hauptpforte am Ende des Zellengangs ist offen.';
  } else if (state.remainingSec <= 0) {
    prompt = 'Die Strafe ist verbüßt. Lauf zur Hauptpforte.';
  } else {
    const loc = getLocationLabel(state);
    const hints: Record<string, string> = {
      Hof: 'Hof mit Mauer und Wachturm. Bleib außerhalb der Sichtkegel.',
      Wäscherei: 'Wäscherei mit Korb und Laderampe.',
      Werkstatt: 'Werkstatt mit Werkzeugbrett und Gitter.',
      Besucherraum: 'Besucherraum mit Sprechfenster und Ausgang.',
      Krankenstation: 'Krankenstation – ruhig, aber Kameras laufen.',
      Kantine: 'Kantine – hier laufen viele Wege zusammen.',
      Hauptflur: 'Hauptflur – Wärter patrouillieren. Schleichen (C / Knopf) macht keine Geräusche.',
      Zellengang: 'Zellengang – Wärter patrouillieren. Schleichen (C / Knopf) macht keine Geräusche.',
    };
    prompt = hints[loc] ?? (loc.startsWith('Zelle') ? 'Deine Zelle. Öffne die Tür mit Aktion und bleib unauffällig.' : 'Bewege dich vorsichtig.');
  }
  let hint = '';
  if (!state.hiddenSpot && state.phase === 'cell' && !state.gateOpen) {
    if (firstDisabled && actions.length > 0) hint = `${firstDisabled.label}: ${firstDisabled.hint}`;
    else hint = 'W / Joystick: laufen · C / Schleichen: leise · E / AKTION: handeln';
  } else if (firstDisabled) {
    hint = firstDisabled.hint;
  }
  return {
    location: getLocationLabel(state),
    prompt,
    actions,
    hint,
    hidden: state.hiddenSpot !== null,
    shiftActive: shiftInfo(state.elapsed).active,
    vanPresent: vanPresent(state.elapsed),
    camerasActive: camerasActiveAt(state),
    camerasLeftSec: Math.max(0, state.camerasDisabledUntil - state.elapsed),
    privilegeLabel: privilegeLabel(state.privileges),
  };
}

// ------------------------------------------------------------------ Ausbruch / Scheitern

function finishEscape(state: ComplexState, route: PrisonRouteId, events: ComplexEvent[]): void {
  state.outcome = { kind: 'escaped', route };
  state.active = false;
  state.climbing = false;
  state.workKind = null;
  events.push({ type: 'escaped', route });
}

function resetAttempt(state: ComplexState): void {
  state.x = CELL_SPAWN.x;
  state.z = CELL_SPAWN.z;
  state.yaw = Math.PI / 2;
  state.crouching = false;
  state.hiddenSpot = null;
  state.climbing = false;
  state.climbProgress = 0;
  state.workKind = null;
  state.workLeft = 0;
  state.hasTool = false;
  state.grateProgress = 0;
  state.grateOpen = false;
  state.hasLadder = false;
  state.ladderPlaced = false;
  state.documents = 'none';
  state.documentsLeft = 0;
  state.camerasDisabledUntil = 0;
  state.cameraMeter = 0;
  state.alarmCooldown = state.elapsed + 3;
  state.cellDoors = [false, false, false, false, false, false];
  state.guards = createGuards();
  state.noiseTimer = 0;
}

export function failAttempt(state: ComplexState, reason: PrisonFailReason, events: ComplexEvent[]): void {
  const extra = FAIL_EXTRA_BASE_SEC + state.level * FAIL_EXTRA_PER_LEVEL_SEC;
  state.sentenceSec += extra;
  state.remainingSec += extra;
  state.privileges = Math.max(0, state.privileges - 1);
  state.failedAttempts += 1;
  const texts: Record<PrisonFailReason, string> = {
    guard_caught: 'Ein Wärter hat dich erwischt.',
    tower_caught: 'Der Wachturm hat dich gesehen.',
    hide_discovered: 'Der Wärter hat dein Versteck gefunden.',
    van_spotted: 'Der Fahrer hat dich gesehen und die Wache gerufen.',
    papers_flagged: 'Der Wärter prüft die Papiere – und erkennt die Fälschung.',
  };
  resetAttempt(state);
  state.gateOpen = state.remainingSec <= 0;
  const priv = privilegeLabel(state.privileges);
  state.status = `Erwischt! ${texts[reason]} +${extra} s Haft, Privilegien: ${priv}.`;
  events.push({ type: 'caught', reason, extraSec: extra, privileges: state.privileges, text: texts[reason] });
}

function handleAction(state: ComplexState, actionId: string | 'auto', events: ComplexEvent[]): boolean {
  const all = getNearActions(state);
  const pick = actionId === 'auto' ? (all.find((a) => a.enabled) ?? all[0]) : all.find((a) => a.id === actionId);
  if (!pick) return false;
  if (!pick.enabled) {
    state.status = pick.hint || pick.label;
    return false;
  }
  const id = pick.id;

  if (id === 'leave-hide') {
    state.hiddenSpot = null;
    state.status = 'Versteck verlassen. Bleib vorsichtig.';
    return true;
  }
  if (id.startsWith('hide:')) {
    const spot = HIDING_SPOTS.find((s) => s.id === id.slice(5));
    if (!spot) return false;
    for (const g of state.guards) {
      if (g.mode === 'frozen' || g.mode === 'tower') continue;
      if (guardSeesPlayer(state, g)) {
        g.sawHide = true;
        g.mode = 'investigate';
        g.targetX = spot.x;
        g.targetZ = spot.z;
        g.investigateLeft = 4;
        g.awareness = Math.max(g.awareness, 0.6);
      }
    }
    state.hiddenSpot = spot.id;
    state.x = spot.x;
    state.z = spot.z;
    state.crouching = false;
    state.climbing = false;
    state.workKind = null;
    state.status = `${spot.label.replace(/^Im |^Unter der /, 'Versteckt: ')}. Wärter und Kameras sehen dich nicht.`;
    events.push({ type: 'hide', spot: spot.id });
    return true;
  }
  if (id === 'board-van') {
    finishEscape(state, 'laundry', events);
    return true;
  }
  if (id === 'open-cell') {
    state.cellDoors[0] = true;
    state.status = 'Zellentür leise geöffnet.';
    emitNoise(state, state.x, state.z, 2.2, 'tuer', events);
    return true;
  }
  if (id === 'take-tool') {
    state.hasTool = true;
    state.status = 'Werkzeug eingesteckt.';
    return true;
  }
  if (id === 'work-grate') {
    state.workKind = 'grate';
    state.workLeft = 1.3;
    state.status = 'Du löst die Schrauben am Gitter …';
    return true;
  }
  if (id === 'take-ladder') {
    state.hasLadder = true;
    state.status = 'Leiter genommen. Sie ist schwer – bring sie zur Mauer.';
    emitNoise(state, state.x, state.z, 2.4, 'leiter', events);
    return true;
  }
  if (id === 'place-ladder') {
    if (!state.hasLadder) return false;
    state.hasLadder = false;
    state.ladderPlaced = true;
    state.status = 'Leiter steht an der Mauer. Jetzt nur, wenn niemand hinsieht.';
    emitNoise(state, state.x, state.z, 3.2, 'leiter', events);
    return true;
  }
  if (id === 'climb-ladder') {
    const shift = shiftInfo(state.elapsed);
    if (!shareShiftOk(state, events, shift.active)) return false;
    state.climbing = true;
    state.climbProgress = 0;
    state.status = 'Klettere nach oben – bewege dich nach oben (W / Joystick nach oben).';
    return true;
  }
  if (id === 'van-board') {
    if (!vanPresent(state.elapsed)) return false;
    // Ohne Versteck im Wäschekorb sieht der Fahrer dich.
    failAttempt(state, 'van_spotted', events);
    return true;
  }
  if (id === 'fuse') {
    if (!state.hasTool) return false;
    state.camerasDisabledUntil = state.elapsed + PRISON_CAMERA_OFF_SEC;
    state.cameraMeter = 0;
    state.status = `Kameras für ${PRISON_CAMERA_OFF_SEC} s aus. Der Kasten brummt laut.`;
    emitNoise(state, state.x, state.z, 5, 'sicherung', events);
    events.push({ type: 'camerasOff' });
    return true;
  }
  if (id === 'order-docs') {
    if (state.privileges <= 0) return false;
    const cost = state.privileges >= 2 ? 200 : 300;
    if (state.cash < cost) {
      state.status = `Der Hehler will $${cost} – du hast nicht genug Bargeld.`;
      return false;
    }
    state.cash -= cost;
    state.documents = 'ordered';
    state.documentsLeft = PRISON_PAPERS_WAIT_SEC;
    state.status = `Kontakt gerufen ($${cost}). Die Papiere brauchen einen Moment.`;
    events.push({ type: 'cash', amount: -cost });
    return true;
  }
  if (id === 'take-docs') {
    if (state.documents !== 'ready') return false;
    state.documents = 'holding';
    state.status = 'Gefälschte Papiere eingesteckt.';
    return true;
  }
  if (id === 'visitor-exit') {
    if (state.documents !== 'holding') return false;
    if (visitorExitWatched(state)) {
      failAttempt(state, 'papers_flagged', events);
      return true;
    }
    finishEscape(state, 'visitor', events);
    return true;
  }
  if (id === 'serve-gate') {
    if (!state.gateOpen) return false;
    state.outcome = { kind: 'served' };
    state.active = false;
    events.push({ type: 'served' });
    return true;
  }
  return false;
}

function shareShiftOk(_state: ComplexState, _events: ComplexEvent[], active: boolean): boolean {
  return active;
}

export function visitorExitWatched(state: ComplexState): boolean {
  for (const cam of CAMERAS) {
    if (cameraSeesPlayer(state, cam)) return true;
  }
  for (const g of state.guards) {
    if (g.mode === 'frozen' || g.id === 'tower') continue;
    if (guardSeesPlayer(state, g)) return true;
  }
  return false;
}

// ------------------------------------------------------------------ Bewegung

function moveEntity(state: ComplexState, entity: { x: number; z: number }, tx: number, tz: number, speed: number, step: number): number {
  const dx = tx - entity.x;
  const dz = tz - entity.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.001) return d;
  const move = Math.min(d, speed * step);
  const nx = entity.x + (dx / d) * move;
  const nz = entity.z + (dz / d) * move;
  if (isWalkableAt(state, nx, nz)) {
    entity.x = nx;
    entity.z = nz;
  } else if (isWalkableAt(state, nx, entity.z)) {
    entity.x = nx;
  } else if (isWalkableAt(state, entity.x, nz)) {
    entity.z = nz;
  }
  return Math.hypot(tx - entity.x, tz - entity.z);
}

function movePlayer(state: ComplexState, mx: number, my: number, step: number): { x: number; z: number } {
  const len = Math.hypot(mx, my);
  if (len < 0.08) return { x: 0, z: 0 };
  const nxIn = mx / Math.max(1, len);
  const nyIn = my / Math.max(1, len);
  const speed = state.crouching ? CROUCH_SPEED : PLAYER_SPEED;
  const dx = nxIn * speed * step;
  const dz = nyIn * speed * step;
  let movedX = 0;
  let movedZ = 0;
  if (canStand(state, state.x + dx, state.z)) {
    state.x += dx;
    movedX = dx;
  }
  if (canStand(state, state.x, state.z + dz)) {
    state.z += dz;
    movedZ = dz;
  }
  if (Math.abs(movedX) + Math.abs(movedZ) > 0.0001) {
    state.yaw = Math.atan2(my, mx);
  }
  return { x: movedX, z: movedZ };
}

// ------------------------------------------------------------------ Wärter / Kameras

function updateGuards(state: ComplexState, step: number, events: ComplexEvent[]): void {
  const shift = shiftInfo(state.elapsed);
  const privFactor = 1 + (2 - state.privileges) * 0.22;
  for (const g of state.guards) {
    if (g.mode === 'frozen') continue;
    const def = guardDef(g.id);
    if (g.id === 'tower') {
      g.face = shift.active ? -Math.PI / 2 : state.elapsed * 0.5 + 0.4;
      g.x = TOWER_POS.x;
      g.z = TOWER_POS.z;
    }

    if (g.mode === 'alerted') {
      // Verfolgung (nur Boden-Wärter)
      if (g.id !== 'tower') {
        const visible = guardSeesPlayer(state, g);
        if (visible) {
          g.lastSeenX = state.x;
          g.lastSeenZ = state.z;
          g.lostTime = 0;
        } else {
          g.lostTime += step;
        }
        const target = visible ? { x: state.x, z: state.z } : { x: g.lastSeenX, z: g.lastSeenZ };
        const d = moveEntity(state, g, target.x, target.z, def.speed * 1.8, step);
        if (d > 0.04) g.face = Math.atan2(target.z - g.z, target.x - g.x);
        if (!state.hiddenSpot && Math.hypot(state.x - g.x, state.z - g.z) <= 1.3) {
          failAttempt(state, 'guard_caught', events);
          return;
        }
        if (state.hiddenSpot && g.sawHide && Math.hypot(state.x - g.x, state.z - g.z) <= 1.5) {
          failAttempt(state, 'hide_discovered', events);
          return;
        }
        if (g.lostTime > 4.5) {
          g.mode = 'investigate';
          g.investigateLeft = 3.5;
          g.targetX = g.lastSeenX;
          g.targetZ = g.lastSeenZ;
          g.awareness = 0.4;
        }
      }
      // Sicht (Turm: Kegel; Boden-Wärter: 360° bis 9 m)
      const sees = guardSeesPlayer(state, g);
      if (sees) {
        g.awareness = Math.min(1, g.awareness + step * 1.4);
        g.lastSeenX = state.x;
        g.lastSeenZ = state.z;
      } else {
        g.awareness = Math.max(0.2, g.awareness - step * 0.4);
      }
      continue;
    }

    // Sichtwahrnehmung außerhalb Verfolgung
    const visible = guardSeesPlayer(state, g);
    if (g.id === 'tower') {
      const dist = Math.hypot(state.x - g.x, state.z - g.z);
      if (visible) {
        const base = state.crouching ? 0.55 : 1.0;
        const climbBoost = state.climbing ? 1.7 : 1;
        g.awareness = Math.min(1, g.awareness + step * base * climbBoost * privFactor * (1.25 - 0.5 * (dist / def.range)));
        if (g.awareness >= 1) {
          g.awareness = 1;
          g.mode = 'alerted';
          g.lastSeenX = state.x;
          g.lastSeenZ = state.z;
          events.push({ type: 'guardAlerted', guardId: 'tower' });
          state.status = 'Der Wachturm hat dich entdeckt!';
          if (state.climbing && !state.hiddenSpot) {
            // Wer beim Klettern an der Mauer erwischt wird, ist draußen auf der Mauer schutzlos.
            failAttempt(state, 'tower_caught', events);
            return;
          }
          // Andere Wärter schauen in die Richtung.
          for (const other of state.guards) {
            if (other.id === 'tower' || other.mode === 'frozen' || other.mode === 'alerted') continue;
            other.mode = 'investigate';
            other.targetX = state.x;
            other.targetZ = state.z;
            other.investigateLeft = 4;
            other.awareness = Math.max(other.awareness, 0.5);
          }
        }
      } else {
        g.awareness = Math.max(0, g.awareness - step * 0.4);
        if (g.awareness <= 0.05) g.mode = 'tower';
      }
      continue;
    }

    if (g.mode === 'investigate') {
      const d = moveEntity(state, g, g.targetX, g.targetZ, def.speed * 1.35, step);
      if (d > 0.15) {
        g.face = Math.atan2(g.targetZ - g.z, g.targetX - g.x);
      } else {
        g.face += step * 1.8 * (Math.sin(state.elapsed * 2.4) >= 0 ? 1 : -1) * 0.4;
        g.investigateLeft -= step;
        if (g.investigateLeft <= 0) {
          g.mode = 'patrol';
          g.awareness = 0.2;
          g.wp = nearestWaypoint(def, g.x, g.z);
        }
      }
      if (visible) {
        g.awareness = Math.min(1, g.awareness + step * 1.1 * privFactor);
        if (g.awareness >= 1) {
          g.mode = 'alerted';
          g.lastSeenX = state.x;
          g.lastSeenZ = state.z;
          g.lostTime = 0;
          events.push({ type: 'guardAlerted', guardId: g.id });
        }
      } else {
        g.awareness = Math.max(0.2, g.awareness - step * 0.25);
      }
      if (!state.hiddenSpot && Math.hypot(state.x - g.x, state.z - g.z) < 0.8) {
        failAttempt(state, 'guard_caught', events);
        return;
      }
      if (state.hiddenSpot && g.sawHide && Math.hypot(state.x - g.x, state.z - g.z) <= 1.5) {
        failAttempt(state, 'hide_discovered', events);
        return;
      }
      continue;
    }

    // Patrouille / Schichtwechsel
    let tx: number;
    let tz: number;
    let faceAfter = -1;
    if (g.id === 'g4' && shift.active) {
      tx = SHIFT_HANDOVER_POINT.x;
      tz = SHIFT_HANDOVER_POINT.z;
      faceAfter = -Math.PI / 2;
    } else {
      const route = def.route;
      if (g.id === 'g4') {
        g.wp = nearestWaypoint(def, g.x, g.z);
      }
      const target = route[g.wp] ?? route[0]!;
      tx = target[0];
      tz = target[1];
    }
    const d = Math.hypot(tx - g.x, tz - g.z);
    if (d < 0.18) {
      if (g.id === 'g4' && shift.active) {
        g.face = faceAfter >= 0 ? faceAfter : g.face;
      } else {
        g.wp = (g.wp + 1) % def.route.length;
        const next = def.route[g.wp]!;
        g.face = Math.atan2(next[1] - g.z, next[0] - g.x);
      }
    } else {
      moveEntity(state, g, tx, tz, def.speed, step);
      if (faceAfter >= 0 && Math.hypot(tx - g.x, tz - g.z) < 0.4) {
        g.face = faceAfter;
      } else {
        g.face = Math.atan2(tz - g.z, tx - g.x);
      }
    }

    // Nahkontakt: in einen Wärter laufen
    if (!state.hiddenSpot && Math.hypot(state.x - g.x, state.z - g.z) < 0.8) {
      failAttempt(state, 'guard_caught', events);
      return;
    }

    if (visible) {
      const dist = Math.hypot(state.x - g.x, state.z - g.z);
      const base = state.crouching ? 0.5 : 1;
      const climbBoost = state.climbing ? 1.6 : 1;
      const rate = base * climbBoost * privFactor * (1.25 - 0.75 * (dist / def.range));
      g.awareness = Math.min(1, g.awareness + step * Math.max(0.15, rate));
      if (g.awareness >= 1) {
        g.mode = 'alerted';
        g.lastSeenX = state.x;
        g.lastSeenZ = state.z;
        g.lostTime = 0;
        events.push({ type: 'guardAlerted', guardId: g.id });
        state.status = `${def.label} hat dich entdeckt!`;
      }
    } else {
      g.awareness = Math.max(0, g.awareness - step * 0.5);
    }
  }
}

function nearestWaypoint(def: GuardDef, x: number, z: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < def.route.length; i += 1) {
    const p = def.route[i]!;
    const d = Math.hypot(p[0] - x, p[1] - z);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function updateCameras(state: ComplexState, step: number, events: ComplexEvent[]): void {
  let seen = false;
  for (const cam of CAMERAS) {
    if (cameraSeesPlayer(state, cam)) {
      seen = true;
      break;
    }
  }
  if (seen) {
    const rate = state.crouching ? 0.7 : 1.15;
    state.cameraMeter = Math.min(1, state.cameraMeter + step * rate);
  } else {
    state.cameraMeter = Math.max(0, state.cameraMeter - step * 0.5);
  }
  if (state.cameraMeter >= 1 && state.elapsed >= state.alarmCooldown) {
    state.cameraMeter = 0;
    state.alarmCooldown = state.elapsed + 8;
    events.push({ type: 'camerasAlarm' });
    state.status = 'Kameraalarm! Die Wärter schauen in deine Richtung.';
    for (const g of state.guards) {
      if (g.id === 'tower' || g.mode === 'frozen' || g.mode === 'alerted') continue;
      if (Math.hypot(g.x - state.x, g.z - state.z) > 28) continue;
      g.mode = 'investigate';
      g.targetX = state.x;
      g.targetZ = state.z;
      g.investigateLeft = 4;
      g.awareness = Math.max(g.awareness, 0.45);
    }
  }
}

// ------------------------------------------------------------------ Tick

export function stepComplex(initial: ComplexState, cmd: ComplexCommand, dt: number): ComplexResult {
  const events: ComplexEvent[] = [];
  const state = cloneState(initial);
  if (!state.active || state.outcome) return { state, events };
  const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
  if (step <= 0) return { state, events };
  if (typeof cmd.cash === 'number' && Number.isFinite(cmd.cash)) state.cash = cmd.cash;

  if (state.phase === 'scene') {
    state.sceneLeft = Math.max(0, state.sceneLeft - step);
    if (state.sceneLeft <= 0) {
      state.phase = 'cell';
      state.status = 'In der Zelle. Die Tür ist verschlossen.';
      events.push({ type: 'sceneDone' });
    }
    return { state, events };
  }

  state.elapsed += step;

  // Papiere vom Hehler
  if (state.documents === 'ordered') {
    state.documentsLeft = Math.max(0, state.documentsLeft - step);
    if (state.documentsLeft <= 0) {
      state.documents = 'ready';
      events.push({ type: 'documentsReady' });
      state.status = 'Ein Besucher hat etwas am Ausgabefenster abgegeben.';
    }
  }

  // Haft-Timer
  if (state.remainingSec > 0) {
    state.remainingSec = Math.max(0, state.remainingSec - step);
    if (state.remainingSec <= 0) {
      state.gateOpen = true;
      state.cellDoors[0] = true;
      events.push({ type: 'releasedServed' });
      state.status = 'Strafe verbüßt – die Tür ist offen. Geh selbst zur Hauptpforte.';
    }
  }

  // Laufende Arbeit am Gitter
  if (state.workKind === 'grate') {
    state.workLeft -= step;
    if (state.workLeft <= 0) {
      state.workKind = null;
      state.workLeft = 0;
      state.grateProgress += 1;
      emitNoise(state, state.x, state.z, 7, 'gitter', events);
      if (state.grateProgress >= GRATE_STEPS) {
        state.grateOpen = true;
        state.status = 'Das Gitter ist offen! Der Kanal führt hinaus.';
      } else {
        state.status = `Schraube gelöst (${state.grateProgress}/${GRATE_STEPS}). Weiter geht es mit Aktion.`;
      }
    }
  }

  // Spieleraktion / Bewegung
  if (state.workKind) {
    // beim Arbeiten stehen bleiben
  } else if (state.hiddenSpot) {
    if (cmd.interact) handleAction(state, cmd.action ?? 'auto', events);
  } else if (state.climbing) {
    state.yaw = -Math.PI / 2;
    const my = Number.isFinite(cmd.my) ? (cmd.my as number) : 0;
    if (my < -0.15) {
      state.climbProgress = Math.min(1, state.climbProgress + 1.75 * step);
      if (state.climbProgress >= 1) {
        finishEscape(state, 'yard', events);
        return { state, events };
      }
    }
  } else {
    if (cmd.interact) {
      const acted = handleAction(state, cmd.action ?? 'auto', events);
      if (state.outcome || !state.active) return { state, events };
      if (acted && (state.workKind || state.climbing)) {
        // Aktion hat Bewegung/Arbeit gestartet.
      }
    }
    if (state.workKind || state.climbing || state.hiddenSpot) {
      // nichts weiter in diesem Tick
    } else {
      const mx = Number.isFinite(cmd.mx) ? (cmd.mx as number) : 0;
      const my = Number.isFinite(cmd.my) ? (cmd.my as number) : 0;
      state.crouching = cmd.crouch === true;
      const moved = movePlayer(state, mx, my, step);
      const moving = Math.hypot(moved.x, moved.z) > 0.0005;
      state.running = moving && !state.crouching;
      if (state.running) {
        state.noiseTimer -= step;
        if (state.noiseTimer <= 0) {
          state.noiseTimer = 0.35;
          emitNoise(state, state.x, state.z, RUN_NOISE_RADIUS, 'schritte', events);
        }
      } else {
        state.noiseTimer = Math.min(state.noiseTimer, 0.1);
      }
      // Kanal-Ausgang (Werkstatt-Weg)
      if (state.grateOpen && state.x > 52.6 && state.x < 55.2 && state.z >= 38.0) {
        finishEscape(state, 'workshop', events);
        return { state, events };
      }
    }
  }

  // Wärter & Kameras aktualisieren (auch beim Arbeiten/Verstecken)
  updateGuards(state, step, events);
  if (events.some((e) => e.type === 'caught')) return { state, events };
  updateCameras(state, step, events);
  return { state, events };
}

// ------------------------------------------------------------------ Save

export interface ComplexSave {
  x: number;
  z: number;
  hiddenSpot: string | null;
  sentenceSec: number;
  remainingSec: number;
  fine: number;
  level: number;
  privileges: number;
  failedAttempts: number;
  hasTool: boolean;
  grateProgress: number;
  grateOpen: boolean;
  hasLadder: boolean;
  ladderPlaced: boolean;
  documents: DocumentsState;
  documentsLeft: number;
  cellDoors: boolean[];
  elapsed: number;
  gateOpen: boolean;
  clues: string[];
}

export function serializeComplex(state: ComplexState): ComplexSave {
  return {
    x: state.x,
    z: state.z,
    hiddenSpot: state.hiddenSpot,
    sentenceSec: state.sentenceSec,
    remainingSec: state.remainingSec,
    fine: state.fine,
    level: state.level,
    privileges: state.privileges,
    failedAttempts: state.failedAttempts,
    hasTool: state.hasTool,
    grateProgress: state.grateProgress,
    grateOpen: state.grateOpen,
    hasLadder: state.hasLadder,
    ladderPlaced: state.ladderPlaced,
    documents: state.documents,
    documentsLeft: state.documentsLeft,
    cellDoors: [...state.cellDoors],
    elapsed: state.elapsed,
    gateOpen: state.gateOpen,
    clues: [...state.clues],
  };
}

export function restoreComplex(state: ComplexState, save: Partial<ComplexSave>): ComplexState {
  const next = cloneState(state);
  next.phase = 'cell';
  next.sceneLeft = 0;
  next.x = typeof save.x === 'number' && isWalkableAt(next, save.x, save.z ?? next.z) ? save.x : CELL_SPAWN.x;
  next.z = typeof save.z === 'number' && isWalkableAt(next, next.x, save.z) ? save.z : CELL_SPAWN.z;
  next.hiddenSpot = typeof save.hiddenSpot === 'string' && HIDING_SPOTS.some((s) => s.id === save.hiddenSpot) ? save.hiddenSpot : null;
  if (next.hiddenSpot) {
    const spot = HIDING_SPOTS.find((s) => s.id === next.hiddenSpot)!;
    next.x = spot.x;
    next.z = spot.z;
  }
  if (typeof save.sentenceSec === 'number' && Number.isFinite(save.sentenceSec)) next.sentenceSec = save.sentenceSec;
  if (typeof save.remainingSec === 'number' && Number.isFinite(save.remainingSec)) next.remainingSec = save.remainingSec;
  if (typeof save.fine === 'number' && Number.isFinite(save.fine)) next.fine = save.fine;
  if (typeof save.level === 'number' && Number.isFinite(save.level)) next.level = Math.max(1, Math.min(5, Math.round(save.level)));
  if (typeof save.privileges === 'number' && Number.isFinite(save.privileges))
    next.privileges = Math.max(0, Math.min(2, Math.round(save.privileges)));
  if (typeof save.failedAttempts === 'number' && Number.isFinite(save.failedAttempts))
    next.failedAttempts = Math.max(0, Math.round(save.failedAttempts));
  next.hasTool = save.hasTool === true;
  next.grateProgress = typeof save.grateProgress === 'number' ? Math.max(0, Math.min(GRATE_STEPS, Math.round(save.grateProgress))) : 0;
  next.grateOpen = save.grateOpen === true && next.grateProgress >= GRATE_STEPS ? true : save.grateOpen === true;
  next.hasLadder = save.hasLadder === true;
  next.ladderPlaced = save.ladderPlaced === true;
  next.documents =
    save.documents === 'ordered' || save.documents === 'ready' || save.documents === 'holding' ? save.documents : 'none';
  next.documentsLeft = typeof save.documentsLeft === 'number' && Number.isFinite(save.documentsLeft) ? Math.max(0, save.documentsLeft) : 0;
  next.cellDoors = Array.isArray(save.cellDoors)
    ? Array.from({ length: 6 }, (_, i) => save.cellDoors![i] === true)
    : [false, false, false, false, false, false];
  next.elapsed = typeof save.elapsed === 'number' && Number.isFinite(save.elapsed) ? Math.max(0, save.elapsed) : 0;
  next.gateOpen = save.gateOpen === true || next.remainingSec <= 0;
  next.clues = Array.isArray(save.clues) ? save.clues.filter((c): c is string => typeof c === 'string').slice(0, 20) : [];
  next.crouching = false;
  next.climbing = false;
  next.climbProgress = 0;
  next.workKind = null;
  next.workLeft = 0;
  next.camerasDisabledUntil = 0;
  next.cameraMeter = 0;
  next.guards = createGuards();
  next.status = 'Zurück in Haft. Bleib unauffällig.';
  return next;
}
