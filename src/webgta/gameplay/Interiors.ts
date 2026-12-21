import * as THREE from 'three';
import { SfxAudio } from '../audio/SfxAudio';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import { boxFromCenter, type WorldBox } from '../player/collision';
import type { PlayerModule } from '../player/PlayerModule';
import { WEAPONS, isGun } from '../player/playerConfig';
import { effectivePenetration } from '../player/equipment';
import type { DamageTarget } from '../player/targets';
import {
  RANGE_EXERCISES,
  RANGE_EXERCISE_ORDER,
  applyRangeResult,
  bestRangeTimeFor,
  countRangeHit,
  countRangeShot,
  finishShootingRange,
  formatRangeAccuracy,
  formatRangeTime,
  rangeExerciseNeedsAmmo,
  rangeHitQualifies,
  startShootingRange,
  updateShootingRange,
  type RangeExerciseId,
  type ShootingRangeState,
} from '../player/shootingRange';
import type { SaveManager } from '../save/SaveManager';
import { RACE_TROPHY_ID } from '../tournaments/tournamentData';
import { AMMO_MACHINE_PRICE } from './shopData';
import {
  chooseDialogueOption,
  currentDialogueGift,
  currentDialogueNode,
  startDialogue,
  type DialogueSession,
} from '../npc/dialogueState';
import {
  INTERIOR_NPC_LOOK_RANGE,
  INTERIOR_NPC_TALK_RANGE,
  findNearestInteriorNpc,
  getInteriorNpcById,
  getInteriorNpcsFor,
  type InteriorNpcDef,
} from '../npc/interiorNpcData';
import { NpcDialogueUi } from '../npc/NpcDialogueUi';
import type { NpcLlmChat } from '../npc/NpcLlmChat';
import type { Minimap } from '../ui/Minimap';
import type { VehicleManager } from '../vehicle/VehicleManager';
import { VehicleRig } from '../vehicle/VehicleRig';
import { getVehicleSpec } from '../vehicle/vehicleData';
import { sanitizeTuning } from '../vehicle/tuning';
import {
  GARAGES,
  GARAGE_BY_ID,
  evaluateGaragePurchase,
  evaluateRetrieveVehicle,
  evaluateSellVehicle,
  evaluateStoreVehicle,
  findNearbyGarage,
  garageExitPosition,
  garageGate,
  garageInteriorSpawn,
  garageSellPrice,
  makePlate,
  vehicleConditionPercent,
  type GarageDef,
  type GarageId,
  type StoredVehicle,
} from './garageData';
import { buildGarageRoom, disposeGarageRoom, type BuiltGarage } from './garageRooms';
import { OUTFITS, outfitById, type OutfitId } from '../player/outfits';
import { outfitUnlockHint } from '../christmas/christmasData';
import { buildAmbientGuests, type AmbientGuestDef } from '../streetlife/streetLifeData';
import type { World } from '../world';
import type { Autohaus } from './Autohaus';
import type { Shops } from './Shops';
import {
  SAFEHOUSE_BY_ID,
  SAFEHOUSE_SLEEP_HOURS,
  SAFEHOUSES,
  evaluateSafehouseEnter,
  evaluateSafehousePurchase,
  findNearbySafehouse,
  safehouseExitPosition,
  safehouseInteriorSpawn,
  type SafehouseDef,
  type SafehouseId,
} from './safehouseData';
import {
  applySafehouseDeco,
  applySafehouseLamp,
  applySafehouseTv,
  buildSafehouseRoom,
  currentSafehouseDecoLabel,
  disposeSafehouseRoom,
  setSafehouseFurnitureSelection,
  updateSafehouseFurniture,
  type BuiltSafehouse,
} from './safehouseRooms';
import {
  FURNITURE_DEFS,
  TV_NEWS_PROGRAM,
  eatInKitchen,
  getFurnitureColor,
  getFurnitureDef,
  moveFurnitureItem,
  orderFurniture,
  removeFurnitureItem,
  rotateFurnitureItem,
  tvNewsHeadline,
  type FurnitureItem,
  type FurnitureType,
} from './furnitureData';
import {
  FRIDGE_HEAL,
  SHOWER_HEAL,
  SINK_HEAL,
  applyFurnitureHeal,
  breakInAlarm,
  breakInHeat,
  completeNeighborHelp,
  festivalSpot,
  isFestivalTime,
  pickNeighborEvent,
  registerRent,
  type DrinkKind,
  type NeighborEventDef,
} from './homeLifeData';
import { createFurnitureObject } from './furnitureRooms';
import './safehouses.css';
import {
  INTERIORS,
  INTERIOR_BY_ID,
  InteriorSession,
  doorExitPosition,
  findNearbyDoor,
  interiorSpawn,
  type InteriorDef,
  type InteriorId,
  type InteriorTheme,
} from './interiorData';
import './interiors.css';

export interface InteriorsOptions {
  worldScene: THREE.Scene;
  camera: THREE.Camera;
  renderer: { renderInterior(scene: THREE.Scene, dt: number, elapsed: number): void };
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  world: World;
  minimap: Minimap;
  root: HTMLElement;
  shops: Shops;
  autohaus: Autohaus;
  /** Flughafen-Panel (Flugschule/Hangar) für das Terminal (ab v3.7). */
  flightSchool?: { isPanelOpen: boolean; openPanel(): void; closePanel(): void };
  /** Freizeit-Mini-Spiele (ab v4.4): Bowling, Darts, Billard, Arcade. */
  minigames?: {
    isOpen: boolean;
    open(game: 'bowling' | 'darts' | 'billiards' | 'arcade'): boolean;
    close(): void;
  };
  /** Bekleidungsgeschäft & Friseur (ab v5.6): Kleiderschrank-Panel an der Theke. */
  appearance?: {
    isPanelOpen: boolean;
    openShop(kind: 'clothing' | 'barber', title?: string): void;
    closePanel(): void;
  };
  /** true, wenn die Touch-Steuerung sichtbar ist (große Buttons am Handy). */
  isTouchUi?: () => boolean;
  /** Spult die Uhrzeit vor (Safehouse-Schlaf). `sleepHours` = Anzahl Stunden. */
  advanceTime?: (sleepHours: number) => void;
  /** Safehouse-Schlaf bis 8:00 (v3.2): Zeit, Wetter/Verkehr, Fahndung, Save-Zeit. */
  sleepToMorning?: () => { sleptHours: number; wantedDropped: boolean };
  /** Outfit wechseln (v3.2): main setzt die Farben der Spielfigur. */
  onOutfitChange?: (id: OutfitId) => void;
  /** true, wenn Pause/Menü offen ist – ein Innenraum-Gespräch wird dann geschlossen. */
  isPaused?(): boolean;
  /** Wird beim Öffnen/Schließen eines Innenraum-Gesprächs gerufen (Touch/Input umschalten). */
  onDialogueChange?(open: boolean): void;
  /** Optionaler KI-Gesprächs-Dienst (WebLLM/WebGPU); ohne ihn bleiben feste Antworten. */
  llm?: NpcLlmChat;
  /** Spielt die echte Stimme eines wichtigen NPCs (Ladenbesitzer, Kneipe). */
  playNpcVoice?(npc: InteriorNpcDef): void;
  /** Aktuelle Spielzeit in Stunden (für den KI-Prompt). */
  getHours?(): number;
  /** Aktuelle Fahndungsstufe (für den KI-Prompt). */
  getWantedLevel?(): number;
  /** Wohnungsalltag (ab v9.3): Getränk trinken -> Tempo-Bonus in main. */
  onDrink?: (kind: DrinkKind) => void;
  /** Wohnungsalltag (ab v9.3): Alarmanlage beim Einbruch -> Fahndung. */
  onAlarmHeat?: (heat: number, reason: string) => void;
  /** Wohnungsalltag (ab v9.3): Schreibtisch öffnet die Handy-Aufträge. */
  openPhoneApp?: (app: 'missions') => void;
  /** Wohnungsalltag (ab v9.3): aktueller Spieltag und Uhrzeit. */
  getDay?: () => number;
  /** Schießstand-Ergebnis (für den Schießwettbewerb, ab v9.6). */
  onRangeResult?: (state: ShootingRangeState) => void;
  /** Gewonnene Pokale (werden in der Wohnung ausgestellt, ab v9.6). */
  getTrophies?: () => readonly string[];
  /** Bankfiliale (ab v9.9): Schalter öffnet die Handy-App „Bank“. */
  onBankCounter?: () => void;
  /** Waffenkammer zu Hause (ab v9.12): öffnet das Anpassen/Ausrüsten/Verkaufen-Panel. */
  openArmory?: () => void;
  /** true, solange die Waffenkammer offen ist (blockt E-Aktionen). */
  isArmoryOpen?: () => boolean;
}

interface RoomPalette {
  floor: number;
  wall: number;
  ceiling: number;
  accent: number;
  counter: number;
  counterTop: number;
  light: number;
  uniform: number;
  skin: number;
  tile?: boolean;
}

const PALETTES: Readonly<Record<InteriorTheme, RoomPalette>> = {
  garage: {
    floor: 0x4a4e55, wall: 0x6b7078, ceiling: 0x3a3d42, accent: 0xff8a3d,
    counter: 0x3b3f45, counterTop: 0xff8a3d, light: 0xfff0dc, uniform: 0x2c5f9e, skin: 0xe0b089,
  },
  gunshop: {
    floor: 0x2a2c33, wall: 0x3c3f4a, ceiling: 0x22242a, accent: 0xb388ff,
    counter: 0x2b2733, counterTop: 0xb388ff, light: 0xe8ddff, uniform: 0x4a3a6b, skin: 0xd9a982,
  },
  ammuNeon: {
    floor: 0x1c2228, wall: 0x2a3138, ceiling: 0x161b20, accent: 0x7dffb2,
    counter: 0x1f2624, counterTop: 0x7dffb2, light: 0xe6fff2, uniform: 0x24443a, skin: 0xd8a685,
  },
  imbiss: {
    floor: 0xded6cc, wall: 0xf3e6ea, ceiling: 0xf7f0f2, accent: 0xff6fb5,
    counter: 0x37a6a6, counterTop: 0xffd9e8, light: 0xfff3f6, uniform: 0xff6fb5, skin: 0xe6b590,
  },
  showroom: {
    floor: 0xd9dde3, wall: 0x1b2430, ceiling: 0x10161e, accent: 0x35d7ff,
    counter: 0x17202b, counterTop: 0x35d7ff, light: 0xe6f7ff, uniform: 0x1c2a3a, skin: 0xe2b592, tile: true,
  },
  lobby: {
    floor: 0xe6e0d4, wall: 0x3c3a45, ceiling: 0x2a2830, accent: 0xffd27a,
    counter: 0x4a4034, counterTop: 0xffd27a, light: 0xfff2d6, uniform: 0x5a4a3a, skin: 0xdcae86, tile: true,
  },
  cafe: {
    floor: 0x8a5a36, wall: 0xf1dfc4, ceiling: 0xe8d3b2, accent: 0xf6b26b,
    counter: 0x6f4426, counterTop: 0xf6b26b, light: 0xffe9c9, uniform: 0x2f7d5b, skin: 0xe4b48d,
  },
  bar: {
    floor: 0x4a2f22, wall: 0x7a2f2a, ceiling: 0x2c1a14, accent: 0xff5a5f,
    counter: 0x3b2418, counterTop: 0xffb347, light: 0xffd2a6, uniform: 0x8a2f3a, skin: 0xdcab86,
  },
  store: {
    floor: 0xeef1f2, wall: 0xf7f8f8, ceiling: 0xf2f4f5, accent: 0x2fbf71,
    counter: 0x2fbf71, counterTop: 0xffffff, light: 0xffffff, uniform: 0x2fbf71, skin: 0xe2b18a, tile: true,
  },
  restaurant: {
    floor: 0x8a5a36, wall: 0xf1dfc4, ceiling: 0xe8d3b2, accent: 0xffb86b,
    counter: 0x6f4426, counterTop: 0xffb86b, light: 0xffe9c9, uniform: 0x8a2f3a, skin: 0xe4b48d,
  },
  police: {
    floor: 0xc8ccd2, wall: 0x3a4658, ceiling: 0x2a323e, accent: 0x4d8cff,
    counter: 0x2f3a4a, counterTop: 0x4d8cff, light: 0xe6f0ff, uniform: 0x1f3a6b, skin: 0xdcae86, tile: true,
  },
  gas: {
    floor: 0xd8dde0, wall: 0xf2f4f0, ceiling: 0xf4f6f2, accent: 0x7dffb2,
    counter: 0x2f8a5a, counterTop: 0xffffff, light: 0xffffff, uniform: 0x2f8a5a, skin: 0xe2b18a, tile: true,
  },
  casino: {
    floor: 0x3a1f3a, wall: 0x2a1830, ceiling: 0x1a1020, accent: 0xffd23f,
    counter: 0x3a2a14, counterTop: 0xffd23f, light: 0xfff0c0, uniform: 0x5a1f4a, skin: 0xd9a982,
  },
  cinema: {
    floor: 0x3a2a2a, wall: 0x4a1f1f, ceiling: 0x241414, accent: 0xff8a5c,
    counter: 0x5a2a1a, counterTop: 0xff8a5c, light: 0xffe2c8, uniform: 0x8a2f1a, skin: 0xe4b48d,
  },
  clothing: {
    floor: 0xe8dcd0, wall: 0xf6eef4, ceiling: 0xf7f2f5, accent: 0xff8fd1,
    counter: 0x7a4a5a, counterTop: 0xff8fd1, light: 0xfff3f8, uniform: 0x8a3a5a, skin: 0xe6b590,
  },
  barber: {
    floor: 0xd8dee4, wall: 0xe8f1f6, ceiling: 0xf2f7fa, accent: 0x9fd8ff,
    counter: 0x3a5a78, counterTop: 0x9fd8ff, light: 0xf4fbff, uniform: 0x2f4a6b, skin: 0xdcae86, tile: true,
  },
  barn: {
    floor: 0x8a6a44, wall: 0x7a4a2a, ceiling: 0x3a2414, accent: 0xd9a441,
    counter: 0x5a3a22, counterTop: 0xd9a441, light: 0xffe6b8, uniform: 0x3f6b3a, skin: 0xe0b089,
  },
  inn: {
    floor: 0x6a4326, wall: 0xe6d6b8, ceiling: 0x3a2414, accent: 0xffb347,
    counter: 0x4a2f1c, counterTop: 0xffb347, light: 0xffd9a6, uniform: 0x8a2f3a, skin: 0xdcab86,
  },
  rasthof: {
    floor: 0xd8dde0, wall: 0xf0f2ee, ceiling: 0xf4f6f2, accent: 0x7dffb2,
    counter: 0x2f8a5a, counterTop: 0xffffff, light: 0xffffff, uniform: 0x2f8a5a, skin: 0xe2b18a, tile: true,
  },
  airport: {
    floor: 0xc9d1d8, wall: 0xe6ecf2, ceiling: 0xf2f6fa, accent: 0x35d7ff,
    counter: 0x24425c, counterTop: 0x35d7ff, light: 0xf4fbff, uniform: 0x1f4a78, skin: 0xe2b592, tile: true,
  },
  bank: {
    floor: 0x8f9aa3, wall: 0xd4dbe0, ceiling: 0xeef2f5, accent: 0x4f9fe0,
    counter: 0x24384f, counterTop: 0xd9b36b, light: 0xfff6e2, uniform: 0x1f3a5f, skin: 0xe0b089, tile: true,
  },
  bowling: {
    floor: 0x2a1a2e, wall: 0x241430, ceiling: 0x160c1e, accent: 0xff4fd8,
    counter: 0x3a1f3a, counterTop: 0xff4fd8, light: 0xffe6fb, uniform: 0x5a1f4a, skin: 0xe6b590,
  },
  billiard: {
    floor: 0x3a2a1c, wall: 0x1f4a3a, ceiling: 0x16281f, accent: 0x2fbf71,
    counter: 0x2a1f14, counterTop: 0x2fbf71, light: 0xfff0d6, uniform: 0x1f4a3a, skin: 0xd8a685,
  },
  arcade: {
    floor: 0x151826, wall: 0x1a2038, ceiling: 0x0e1120, accent: 0x35d7ff,
    counter: 0x1f2540, counterTop: 0x35d7ff, light: 0xe6f7ff, uniform: 0x1f3a6b, skin: 0xe2b18a,
  },
  moebel: {
    floor: 0xc9a678, wall: 0xf2e6d4, ceiling: 0xf7efe2, accent: 0xffb36b,
    counter: 0x6f4426, counterTop: 0xffb36b, light: 0xfff1d8, uniform: 0x7a5236, skin: 0xe2b18a, tile: true,
  },
};

const sharedWindowTextures = new Map<string, THREE.CanvasTexture>();

function makeTextTexture(
  lines: readonly { text: string; size: number; color: string; weight?: number }[],
  options: { width?: number; height?: number; bg?: string; border?: string } = {},
): THREE.CanvasTexture {
  const width = options.width ?? 512;
  const height = options.height ?? 160;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = options.bg ?? 'rgba(7, 11, 22, 0.94)';
    ctx.fillRect(0, 0, width, height);
    if (options.border) {
      ctx.strokeStyle = options.border;
      ctx.lineWidth = Math.max(4, width * 0.018);
      ctx.strokeRect(5, 5, width - 10, height - 10);
    }
    const total = lines.reduce((sum, line) => sum + line.size * 1.35, 0);
    let y = (height - total) / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const line of lines) {
      ctx.fillStyle = line.color;
      ctx.font = `${line.weight ?? 800} ${line.size}px "Segoe UI", system-ui, sans-serif`;
      y += line.size * 0.2;
      ctx.fillText(line.text, width / 2, y, width - 24);
      y += line.size * 1.15;
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Fensterbild "Blick auf die Straße": Himmel, Skyline, Fahrbahn, Licher (einmal je Variante). */
function streetWindowTexture(variant: number): THREE.CanvasTexture {
  const key = `street-${variant}`;
  const cached = sharedWindowTextures.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const skies: ReadonlyArray<readonly [string, string, string]> = [
      ['#0b1430', '#243d6b', '#ff9f6b'],
      ['#101a3a', '#3a2f6b', '#ff5fa2'],
      ['#12243a', '#2f6b7a', '#ffd27a'],
    ];
    const [top, mid, low] = skies[variant % skies.length]!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, top);
    grad.addColorStop(0.55, mid);
    grad.addColorStop(0.82, low);
    grad.addColorStop(1, '#1a1410');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    // Skyline
    const buildings: ReadonlyArray<readonly [number, number, number, number, string]> = [
      [0, 150, 62, 110, '#0d1422'], [58, 110, 48, 150, '#121b2c'], [104, 140, 70, 120, '#0f1726'],
      [170, 88, 54, 172, '#141d30'], [222, 130, 66, 130, '#101827'], [286, 100, 58, 160, '#131c2e'],
      [342, 146, 72, 114, '#0e1624'], [410, 118, 62, 142, '#121b2c'], [470, 150, 50, 110, '#0d1422'],
    ];
    for (const [x, y, w, h, color] of buildings) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
      for (let wy = y + 10; wy < 245; wy += 14) {
        for (let wx = x + 6; wx < x + w - 6; wx += 12) {
          if ((wx + wy + variant * 7) % 5 === 0) continue;
          ctx.fillStyle = (wx + wy) % 3 === 0 ? '#ffd88a' : '#7fd8ff';
          ctx.fillRect(wx, wy, 5, 7);
        }
      }
    }
    // Straße
    ctx.fillStyle = '#15181f';
    ctx.fillRect(0, 226, 512, 30);
    ctx.fillStyle = 'rgba(255, 210, 120, 0.55)';
    for (let x = 12; x < 512; x += 46) ctx.fillRect(x, 240, 22, 3);
    // Scheinwerfer / Laternen
    for (const lx of [60, 180, 320, 450]) {
      const glow = ctx.createRadialGradient(lx, 215, 2, lx, 215, 26);
      const pink = (lx + variant) % 2 === 0;
      glow.addColorStop(0, pink ? 'rgba(255, 110, 190, 0.9)' : 'rgba(120, 220, 255, 0.9)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(lx - 26, 189, 52, 52);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  sharedWindowTextures.set(key, texture);
  return texture;
}

interface BuiltInteriorNpc {
  def: InteriorNpcDef;
  group: THREE.Group;
  pivot: THREE.Group;
  heading: number;
  phase: number;
}

export interface RangeTargetDef {
  id: string;
  x: number;
  y: number;
  z: number;
}

interface BuiltInterior {
  scene: THREE.Scene;
  colliders: WorldBox[];
  /** Vorderseite der Theke (Interaktionspunkt). */
  counterFrontZ: number;
  /** Dialog-NPCs im Raum (unabhängig von der Theke). */
  npcs: BuiltInteriorNpc[];
  /** Zusatzgäste (nur Deko/Atmosphäre, keine Dialoge, v4.6). */
  guests: BuiltInteriorGuest[];
  /** Schießstand-Scheiben (Ammu-Neon), inkl. Mesh zum Ein-/Ausblenden. */
  range?: Array<{ def: RangeTargetDef; mesh: THREE.Mesh }>;
  /** Munitionsautomat (Ammu-Neon): Position für die Interaktion. */
  machine?: { x: number; z: number };
  /** Dartscheibe (Kneipe Zum Rostigen Anker, ab v4.4): Position für die Interaktion. */
  dartSpot?: { x: number; z: number };
}

interface BuiltInteriorGuest {
  group: THREE.Group;
  pivot: THREE.Group;
  baseX: number;
  baseZ: number;
  baseFacing: number;
  phase: number;
}

function addBox(
  parent: THREE.Object3D,
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  name?: string,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function solid(colliders: WorldBox[], x: number, z: number, width: number, depth: number, height = 1.2): void {
  colliders.push(boxFromCenter(x, height / 2, z, width, height, depth));
}

function buildNpc(palette: RoomPalette, name: string): THREE.Group {
  const group = new THREE.Group();
  group.name = `NPC_${name}`;
  const skin = new THREE.MeshStandardMaterial({ color: palette.skin, roughness: 0.8 });
  const cloth = new THREE.MeshStandardMaterial({ color: palette.uniform, roughness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.85 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.9 });
  // Beine, Rumpf, Arme, Kopf
  addBox(group, 0.46, 0.82, 0.3, 0, 0.41, 0, dark);
  addBox(group, 0.6, 0.7, 0.34, 0, 1.17, 0, cloth);
  addBox(group, 0.16, 0.62, 0.18, -0.38, 1.18, 0, cloth);
  addBox(group, 0.16, 0.62, 0.18, 0.38, 1.18, 0, cloth);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), skin);
  head.position.set(0, 1.73, 0);
  group.add(head);
  addBox(group, 0.34, 0.1, 0.32, 0, 1.9, 0, hair);
  // Schürze / Krawatte als Akzent
  addBox(group, 0.24, 0.5, 0.02, 0, 1.15, 0.18, new THREE.MeshStandardMaterial({ color: palette.accent, roughness: 0.6 }));
  return group;
}

/** Dialog-NPC im Innenraum: einfache Figur in den Farben des NPC-Defs (gleicher Stil wie Thekenfiguren). */
function buildInteriorNpc(def: InteriorNpcDef): BuiltInteriorNpc {
  const group = new THREE.Group();
  group.name = `RoomNpc:${def.id}`;
  const pivot = new THREE.Group();
  group.add(pivot);
  const skin = new THREE.MeshStandardMaterial({ color: def.skin, roughness: 0.8 });
  const cloth = new THREE.MeshStandardMaterial({ color: def.cloth, roughness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.85 });
  const hair = new THREE.MeshStandardMaterial({ color: def.accentColor, roughness: 0.85 });
  const accent = new THREE.MeshStandardMaterial({ color: def.accent, roughness: 0.6 });
  addBox(pivot, 0.46, 0.82, 0.3, 0, 0.41, 0, dark);
  addBox(pivot, 0.6, 0.7, 0.34, 0, 1.17, 0, cloth);
  addBox(pivot, 0.16, 0.62, 0.18, -0.38, 1.18, 0, cloth);
  addBox(pivot, 0.16, 0.62, 0.18, 0.38, 1.18, 0, cloth);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), skin);
  head.position.set(0, 1.73, 0);
  pivot.add(head);
  addBox(pivot, 0.34, 0.1, 0.32, 0, 1.9, 0, hair);
  addBox(pivot, 0.24, 0.5, 0.02, 0, 1.15, 0.18, accent);
  if (def.accessory === 'cap') {
    addBox(pivot, 0.3, 0.09, 0.3, 0, 1.96, 0, accent);
    addBox(pivot, 0.26, 0.03, 0.16, 0, 1.92, 0.16, accent);
  } else if (def.accessory === 'beanie') {
    addBox(pivot, 0.32, 0.14, 0.32, 0, 1.95, 0, accent);
  } else if (def.accessory === 'backpack') {
    addBox(pivot, 0.4, 0.46, 0.16, 0, 1.18, -0.25, accent);
  } else if (def.accessory === 'bag') {
    addBox(pivot, 0.16, 0.22, 0.1, 0.4, 0.86, 0.04, accent);
  }
  const scale = def.height / 1.95;
  group.scale.setScalar(scale);
  group.position.set(def.x, 0, def.z);
  group.rotation.y = def.facing;
  return { def, group, pivot, heading: def.facing, phase: (def.id.length * 0.37) % 3 };
}

function buildGuestFigure(def: AmbientGuestDef, halfW: number, halfD: number, index: number): BuiltInteriorGuest {
  const group = new THREE.Group();
  group.name = `RoomGuest:${index}`;
  const pivot = new THREE.Group();
  group.add(pivot);
  const skin = new THREE.MeshStandardMaterial({ color: index % 2 === 0 ? 0xf0c3a0 : 0xd9a982, roughness: 0.8 });
  const cloth = new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.78 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.88 });
  const hair = new THREE.MeshStandardMaterial({ color: index % 3 === 0 ? 0x2a1c14 : 0x4a3626, roughness: 0.9 });
  addBox(pivot, 0.44, 0.8, 0.28, 0, 0.4, 0, dark);
  addBox(pivot, 0.56, 0.66, 0.32, 0, 1.13, 0, cloth);
  addBox(pivot, 0.15, 0.58, 0.17, -0.36, 1.14, 0, cloth);
  addBox(pivot, 0.15, 0.58, 0.17, 0.36, 1.14, 0, cloth);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), skin);
  head.position.set(0, 1.66, 0);
  pivot.add(head);
  addBox(pivot, 0.32, 0.1, 0.3, 0, 1.83, 0, hair);
  const baseX = Math.max(-halfW + 0.8, Math.min(halfW - 0.8, def.fx * halfW));
  const baseZ = Math.max(-halfD + 1.0, Math.min(halfD - 0.8, def.fz * halfD));
  group.position.set(baseX, 0, baseZ);
  group.rotation.y = def.facing;
  group.scale.setScalar(def.scale);
  return { group, pivot, baseX, baseZ, baseFacing: def.facing, phase: index * 1.7 + def.facing };
}

function offsetSafePoster(halfD: number): number {
  return halfD - 0.14;
}

function buildRoom(def: InteriorDef): BuiltInterior {
  const palette = PALETTES[def.theme];
  const w = def.width;
  const d = def.depth;
  const h = def.height;
  const halfW = w / 2;
  const halfD = d / 2;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070c);
  // Leichter Nebel nur für Tiefe (Innenraum ist klein).
  scene.fog = new THREE.Fog(0x05070c, 22, 46);
  const colliders: WorldBox[] = [];

  const standard = (color: number, roughness = 0.78, metalness = 0.05): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });

  const floorMat = standard(palette.floor, palette.tile ? 0.35 : 0.85);
  if (palette.tile) {
    // Schachbrett-/Fliesenmuster als Canvas-Textur.
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const base = `#${palette.floor.toString(16).padStart(6, '0')}`;
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillRect(64, 64, 64, 64);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 126, 126);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(w / 4, d / 4);
    floorMat.map = tex;
  }
  const wallMat = standard(palette.wall, 0.9);
  const ceilingMat = standard(palette.ceiling, 0.95);
  const accentMat = standard(palette.accent, 0.45, 0.25);
  const counterMat = standard(palette.counter, 0.6, 0.1);
  const counterTopMat = standard(palette.counterTop, 0.4, 0.3);
  const darkMat = standard(0x12151b, 0.7, 0.2);
  const metalMat = standard(0x9aa3ad, 0.35, 0.75);

  // Boden, Decke, Wände
  addBox(scene, w, 0.1, d, 0, -0.05, 0, floorMat, 'Floor');
  addBox(scene, w, 0.1, d, 0, h + 0.05, 0, ceilingMat, 'Ceiling');
  addBox(scene, w + 0.4, h, 0.2, 0, h / 2, -halfD - 0.1, wallMat, 'WallBack');
  addBox(scene, w + 0.4, h, 0.2, 0, h / 2, halfD + 0.1, wallMat, 'WallFront');
  addBox(scene, 0.2, h, d + 0.4, -halfW - 0.1, h / 2, 0, wallMat, 'WallLeft');
  addBox(scene, 0.2, h, d + 0.4, halfW + 0.1, h / 2, 0, wallMat, 'WallRight');
  // Sockelleisten + Akzentstreifen
  addBox(scene, w, 0.16, 0.06, 0, 0.08, -halfD + 0.03, accentMat);
  addBox(scene, 0.06, 0.16, d, -halfW + 0.03, 0.08, 0, accentMat);
  addBox(scene, 0.06, 0.16, d, halfW - 0.03, 0.08, 0, accentMat);
  addBox(scene, w, 0.08, 0.05, 0, h * 0.32, -halfD + 0.04, accentMat);

  // Wände als Kollision
  colliders.push({ minX: -halfW - 0.5, maxX: halfW + 0.5, minY: 0, maxY: h, minZ: -halfD - 0.5, maxZ: -halfD + 0.05 });
  colliders.push({ minX: -halfW - 0.5, maxX: halfW + 0.5, minY: 0, maxY: h, minZ: halfD - 0.05, maxZ: halfD + 0.5 });
  colliders.push({ minX: -halfW - 0.5, maxX: -halfW + 0.05, minY: 0, maxY: h, minZ: -halfD - 0.5, maxZ: halfD + 0.5 });
  colliders.push({ minX: halfW - 0.05, maxX: halfW + 0.5, minY: 0, maxY: h, minZ: -halfD - 0.5, maxZ: halfD + 0.5 });

  // Fenster zur Straße an der linken Wand
  const windowTex = streetWindowTexture(INTERIORS.findIndex((entry) => entry.id === def.id));
  const windowW = Math.min(d * 0.52, 6.4);
  const windowH = Math.min(h * 0.52, 2.4);
  const windowMat = new THREE.MeshBasicMaterial({ map: windowTex, toneMapped: false });
  const windowMesh = new THREE.Mesh(new THREE.PlaneGeometry(windowW, windowH), windowMat);
  windowMesh.name = 'StreetWindow';
  windowMesh.position.set(-halfW + 0.04, h * 0.56, -d * 0.06);
  windowMesh.rotation.y = Math.PI / 2;
  scene.add(windowMesh);
  const frameMat = standard(0x1b2028, 0.6, 0.4);
  addBox(scene, 0.12, 0.12, windowW + 0.24, -halfW + 0.1, h * 0.56 + windowH / 2 + 0.06, -d * 0.06, frameMat);
  addBox(scene, 0.12, 0.12, windowW + 0.24, -halfW + 0.1, h * 0.56 - windowH / 2 - 0.06, -d * 0.06, frameMat);
  addBox(scene, 0.12, windowH + 0.24, 0.12, -halfW + 0.1, h * 0.56, -d * 0.06 - windowW / 2 - 0.06, frameMat);
  addBox(scene, 0.12, windowH + 0.24, 0.12, -halfW + 0.1, h * 0.56, -d * 0.06 + windowW / 2 + 0.06, frameMat);

  // Innentür zur Straße (Ausgang) an der Vorderwand
  addBox(scene, 1.3, 2.2, 0.08, 0, 1.1, halfD - 0.04, standard(0x2a2f38, 0.6, 0.2), 'ExitDoor');
  addBox(scene, 0.1, 2.36, 0.12, -0.7, 1.18, halfD - 0.08, accentMat);
  addBox(scene, 0.1, 2.36, 0.12, 0.7, 1.18, halfD - 0.08, accentMat);
  addBox(scene, 1.5, 0.1, 0.12, 0, 2.36, halfD - 0.08, accentMat);
  const exitSignTex = makeTextTexture([{ text: 'AUSGANG', size: 54, color: '#ffffff' }], {
    width: 256,
    height: 72,
    bg: 'rgba(10, 14, 22, 0.95)',
    border: `#${palette.accent.toString(16).padStart(6, '0')}`,
  });
  const exitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 0.34),
    new THREE.MeshBasicMaterial({ map: exitSignTex, toneMapped: false }),
  );
  exitSign.position.set(0, 2.62, halfD - 0.06);
  exitSign.rotation.y = Math.PI;
  scene.add(exitSign);

  // Deckenleuchten + Licht
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const mainLight = new THREE.PointLight(palette.light, 22, 0, 2);
  mainLight.position.set(0, h - 0.7, 0.4);
  scene.add(mainLight);
  const counterLight = new THREE.PointLight(palette.accent, 9, 12, 2);
  counterLight.position.set(0, h - 1.1, -halfD + 3.2);
  scene.add(counterLight);
  const panelMat = new THREE.MeshBasicMaterial({ color: palette.light, toneMapped: false });
  for (const pz of [-d * 0.22, d * 0.2]) {
    addBox(scene, Math.min(w * 0.42, 5), 0.06, 0.34, -w * 0.12, h - 0.04, pz, panelMat);
    addBox(scene, Math.min(w * 0.42, 5), 0.06, 0.34, w * 0.2, h - 0.04, pz, panelMat);
  }

  // Theke + NPC dahinter
  const counterZ = -halfD + 2.3;
  const counterWidth = 4.6;
  addBox(scene, counterWidth, 1.02, 0.92, 0, 0.51, counterZ, counterMat, 'Counter');
  addBox(scene, counterWidth + 0.24, 0.1, 1.08, 0, 1.07, counterZ, counterTopMat, 'CounterTop');
  solid(colliders, 0, counterZ, counterWidth + 0.24, 1.1, 1.12);
  // Autohaus: Herr Brandt ist ein echter Dialogpartner im Raum (siehe INTERIOR_NPCS).
  if (!def.autohaus) {
    const npc = buildNpc(palette, def.npcName);
    npc.position.set(0, 0, -halfD + 1.28);
    scene.add(npc);
  }
  // Passanten/Gäste/Techniker mit Dialogen im Raum.
  const roomNpcs: BuiltInteriorNpc[] = [];
  for (const roomNpcDef of getInteriorNpcsFor(def.id)) {
    const actor = buildInteriorNpc(roomNpcDef);
    scene.add(actor.group);
    roomNpcs.push(actor);
  }
  // Zusatzgäste (v4.6): Kunden/Besucher in Läden und Gebäuden, rein dekorativ.
  const roomGuests: BuiltInteriorGuest[] = [];
  const guestDefs = buildAmbientGuests(def.id);
  for (let i = 0; i < guestDefs.length; i += 1) {
    const guest = buildGuestFigure(guestDefs[i]!, halfW, halfD, i);
    scene.add(guest.group);
    roomGuests.push(guest);
  }

  // Schild mit Name des Gebäudes an der Rückwand
  const nameTex = makeTextTexture(
    [
      { text: def.name.toUpperCase(), size: 44, color: '#f2f7ff' },
      { text: `${def.npcName} · ${def.npcRole}`, size: 26, color: `#${palette.accent.toString(16).padStart(6, '0')}`, weight: 700 },
    ],
    { width: 640, height: 160, bg: 'rgba(8, 12, 20, 0.92)', border: `#${palette.accent.toString(16).padStart(6, '0')}` },
  );
  const nameMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 1.15),
    new THREE.MeshBasicMaterial({ map: nameTex, toneMapped: false }),
  );
  nameMesh.position.set(0, h - 1.0, -halfD + 0.12);
  scene.add(nameMesh);

  let range: BuiltInterior['range'];
  let machine: BuiltInterior['machine'];
  let dartSpot: BuiltInterior['dartSpot'];

  // Themen-Möbel
  const addProp = (width: number, height: number, depth: number, x: number, z: number, material: THREE.Material, y = height / 2, collide = true): THREE.Mesh => {
    const mesh = addBox(scene, width, height, depth, x, y, z, material);
    if (collide) solid(colliders, x, z, width, depth, height);
    return mesh;
  };

  switch (def.theme) {
    case 'bowling': {
      // Drei 3D-Bowlingbahnen links, Pins am hinteren Ende, Kugelrücklauf und Neon-Schild.
      const laneMat = standard(0x8a5a2e, 0.45, 0.05);
      const laneDark = standard(0x2a1610, 0.7, 0.1);
      const pinMat = standard(0xf4f1ea, 0.45, 0.05);
      const pinStripe = standard(0xe23b4e, 0.5, 0.05);
      const laneXs = [-7.6, -5.2, -2.8];
      const laneStart = 6.4;
      const laneEnd = -2.4;
      for (const lx of laneXs) {
        addBox(scene, 1.9, 0.06, laneStart - laneEnd, lx, 0.05, (laneStart + laneEnd) / 2, laneMat);
        addBox(scene, 0.08, 0.18, laneStart - laneEnd, lx - 1.0, 0.09, (laneStart + laneEnd) / 2, laneDark);
        addBox(scene, 0.08, 0.18, laneStart - laneEnd, lx + 1.0, 0.09, (laneStart + laneEnd) / 2, laneDark);
        addBox(scene, 0.5, 0.2, 0.1, lx, 0.1, laneStart + 0.05, accentMat);
        // Pins in Dreiecksform am Bahnende (Richtung -z).
        const rows = 4;
        for (let row = 0; row < rows; row += 1) {
          for (let i = 0; i <= row; i += 1) {
            const px = lx + (i - row / 2) * 0.24;
            const pz = laneEnd + 0.45 + row * 0.2;
            const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 0.34, 10), pinMat);
            pin.position.set(px, 0.26, pz);
            scene.add(pin);
            addBox(scene, 0.13, 0.04, 0.13, px, 0.36, pz, pinStripe);
          }
        }
        // Kugelrücklauf am Bahnanfang
        addBox(scene, 0.34, 0.42, 1.2, lx + 1.2, 0.21, 4.6, darkMat);
      }
      const neonTexBowl = makeTextTexture(
        [
          { text: 'NEON BOWL', size: 62, color: '#07121a' },
          { text: '3 Bahnen · 3 Frames · Rekordjagd', size: 26, color: '#1a0b18', weight: 700 },
        ],
        { width: 700, height: 160, bg: 'rgba(255, 79, 216, 0.96)', border: '#5a1f4a' },
      );
      const bowlSign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.05), new THREE.MeshBasicMaterial({ map: neonTexBowl, toneMapped: false }));
      bowlSign.position.set(0, h - 0.62, -halfD + 0.14);
      scene.add(bowlSign);
      break;
    }
    case 'billiard': {
      // Zwei Billardtische mit grünem Tuch, Banden, Taschen und Kugeln.
      const feltMat = standard(0x1f7a4a, 0.85, 0.02);
      const railMat = standard(0x5a3620, 0.55, 0.1);
      const pocketMat = standard(0x08090c, 0.9, 0.0);
      const ballColors = [0xf4f1ea, 0xf2c53d, 0x3a7bd5, 0xd94a4a, 0x8a4fd8, 0xe67e22, 0x101216];
      const tables: Array<[number, number]> = [[-4.2, 0.2], [4.2, 2.1]];
      for (const [tx, tz] of tables) {
        addBox(scene, 2.5, 0.16, 1.3, tx, 0.8, tz, railMat);
        addBox(scene, 2.3, 0.04, 1.1, tx, 0.9, tz, feltMat);
        for (const [lx, lz] of [[-1.05, -0.5], [1.05, -0.5], [-1.05, 0.5], [1.05, 0.5]] as const) {
          addBox(scene, 0.14, 0.72, 0.14, tx + lx, 0.36, tz + lz, railMat);
        }
        for (const [px, pz] of [[-1.2, -0.6], [1.2, -0.6], [-1.2, 0.6], [1.2, 0.6], [0, -0.6], [0, 0.6]] as const) {
          addBox(scene, 0.16, 0.08, 0.16, tx + px, 0.9, tz + pz, pocketMat);
        }
        for (let i = 0; i < 7; i += 1) {
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), standard(ballColors[i]!, 0.3, 0.1));
          const bx = i === 0 ? tx - 0.6 : tx + 0.45 + (i % 3) * 0.11;
          const bz = i === 0 ? tz + 0.12 : tz - 0.12 + Math.floor((i - 1) / 3) * 0.12;
          ball.position.set(bx, 0.97, bz);
          scene.add(ball);
        }
        solid(colliders, tx, tz, 2.6, 1.4, 0.95);
      }
      // Queue-Ständer an der linken Wand
      addProp(0.3, 1.3, 0.8, -halfW + 0.5, -1.2, standard(0x3a2414, 0.7, 0.1));
      const billTex = makeTextTexture(
        [
          { text: 'ALTE MÜNZE', size: 58, color: '#effff6' },
          { text: 'Billiardclub · 2 Tische · 75 Sekunden', size: 26, color: '#2fbf71', weight: 700 },
        ],
        { width: 680, height: 160, bg: 'rgba(10, 26, 18, 0.94)', border: '#2fbf71' },
      );
      const billSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.0), new THREE.MeshBasicMaterial({ map: billTex, toneMapped: false }));
      billSign.position.set(0, h - 0.62, -halfD + 0.14);
      scene.add(billSign);
      break;
    }
    case 'arcade': {
      // Spielautomaten-Reihe rechts mit leuchtenden Bildschirmen.
      const cabColors = [0x35d7ff, 0xff4fd8, 0xffd23f, 0x7dff8a];
      for (let i = 0; i < 4; i += 1) {
        const cz = -1.8 + i * 1.75;
        addProp(0.95, 2.0, 0.8, halfW - 1.05, cz, standard(0x161a2a, 0.5, 0.25));
        addBox(scene, 0.06, 0.62, 0.66, halfW - 1.56, 1.46, cz, new THREE.MeshBasicMaterial({ color: cabColors[i]!, toneMapped: false }));
        addBox(scene, 0.3, 0.08, 0.6, halfW - 1.62, 0.98, cz, standard(0x2a3050, 0.6, 0.2));
        addBox(scene, 0.06, 0.14, 0.5, halfW - 1.56, 1.94, cz, new THREE.MeshBasicMaterial({ color: cabColors[(i + 1) % cabColors.length]!, toneMapped: false }));
      }
      solid(colliders, halfW - 1.05, 0.8, 1.0, 5.9, 2.0);
      // Münzwechsler links
      addProp(0.8, 1.6, 0.8, -halfW + 0.9, -3.0, standard(0x1f2540, 0.55, 0.2));
      addBox(scene, 0.5, 0.3, 0.04, -halfW + 0.9, 1.3, -halfW + 0.9 + 0.02, accentMat);
      const arcTex = makeTextTexture(
        [
          { text: 'PIXEL-PALAST', size: 60, color: '#e6f7ff' },
          { text: 'Ufo-Jagd · 60 Sekunden · Highscore', size: 26, color: '#35d7ff', weight: 700 },
        ],
        { width: 700, height: 160, bg: 'rgba(8, 12, 28, 0.94)', border: '#35d7ff' },
      );
      const arcSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.0), new THREE.MeshBasicMaterial({ map: arcTex, toneMapped: false }));
      arcSign.position.set(0, h - 0.62, -halfD + 0.14);
      scene.add(arcSign);
      break;
    }
    case 'airport': {
      // Wartebänke, Gepäckband, Abflugtafel und Kiosk im Terminal.
      const benchMat = standard(0x2f6fa8, 0.6, 0.2);
      for (let row = 0; row < 2; row += 1) {
        for (let i = 0; i < 3; i += 1) {
          const bx = -6.5 + i * 2.2;
          const bz = 1.2 + row * 3.0;
          addProp(1.8, 0.45, 0.6, bx, bz, benchMat);
          addBox(scene, 1.8, 0.65, 0.12, bx, 0.78, bz - 0.28, benchMat);
        }
      }
      // Gepäckband rechts.
      addProp(1.2, 0.7, 5.4, halfW - 2.0, 2.2, standard(0x3a4148, 0.7, 0.3));
      addBox(scene, 0.7, 0.16, 4.8, halfW - 2.0, 0.82, 2.2, standard(0x1b2028, 0.8, 0.1));
      // Abflugtafel an der Rückwand.
      addBox(scene, 5.6, 1.4, 0.12, -5.2, 3.4, -halfD + 0.2, darkMat);
      addBox(scene, 5.2, 1.0, 0.06, -5.2, 3.4, -halfD + 0.28, accentMat);
      // Kiosk links.
      addProp(1.4, 1.1, 2.2, -halfW + 1.4, 1.8, standard(0x25506e, 0.6, 0.2));
      break;
    }
    case 'clothing': {
      // Kleiderständer links und rechts mit bunten Oberteilen, Schuhanlage und Spiegel.
      const railMat = standard(0x3a3f48, 0.45, 0.7);
      const clothColors = [0x1f6f78, 0xb83a3a, 0x2b5fa8, 0xe0b02e, 0x2e8b3a, 0x6b3fa0, 0xd94f9a, 0xe6e2d6];
      for (const side of [-1, 1]) {
        const rx = side * (halfW - 0.85);
        addBox(scene, 0.08, 0.08, 4.2, rx, 1.75, 0.2, railMat);
        addBox(scene, 0.08, 1.75, 0.08, rx, 0.88, -1.9, railMat);
        addBox(scene, 0.08, 1.75, 0.08, rx, 0.88, 2.3, railMat);
        solid(colliders, rx, 0.2, 0.5, 4.4, 1.0);
        for (let i = 0; i < 7; i += 1) {
          const cz = -1.65 + i * 0.62;
          const mat = standard(clothColors[(i + (side > 0 ? 3 : 0)) % clothColors.length]!, 0.82, 0.02);
          addBox(scene, 0.5, 0.82, 0.1, rx - side * 0.18, 1.3, cz, mat);
          addBox(scene, 0.14, 0.06, 0.06, rx - side * 0.18, 1.75, cz, railMat);
        }
      }
      // Schuhtisch vorne links.
      const tableMat = standard(0xf0e6dc, 0.55, 0.05);
      addProp(1.6, 0.12, 0.9, -halfW + 1.9, 3.4, tableMat, 0.78);
      for (let i = 0; i < 4; i += 1) {
        addProp(0.26, 0.14, 0.42, -halfW + 1.3 + i * 0.38, 3.4, standard(clothColors[(i * 2 + 1) % clothColors.length]!, 0.6, 0.05), 0.92, false);
      }
      // Großer Spiegel an der rechten Wand + Umkleide-Vorhang.
      addBox(scene, 0.06, 1.9, 1.5, halfW - 0.14, 1.5, -3.6, standard(0xcfe6f5, 0.15, 0.6));
      addBox(scene, 0.1, 2.1, 1.7, halfW - 0.1, 1.5, -3.6, accentMat);
      const btnTex = makeTextTexture(
        [
          { text: 'FADEN & FORM', size: 58, color: '#2a0f20' },
          { text: 'MODE · OHNE LOGOS · FAIRE PREISE', size: 24, color: '#3a1a2e', weight: 700 },
        ],
        { width: 700, height: 160, bg: 'rgba(255, 143, 209, 0.94)', border: '#5a2a44' },
      );
      const shopSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.0), new THREE.MeshBasicMaterial({ map: btnTex, toneMapped: false }));
      shopSign.position.set(0, h - 0.6, -halfD + 0.14);
      scene.add(shopSign);
      break;
    }
    case 'barber': {
      // Zwei Friseurstühle vor Spiegeln, Barber-Poles und Flaschenregal.
      const chairMat = standard(0x2a2f38, 0.55, 0.3);
      const seatMat = standard(0x8a2f3a, 0.6, 0.1);
      const chrome = standard(0xc8d0d8, 0.25, 0.85);
      for (const sx of [-3.4, 3.4]) {
        addProp(0.8, 0.14, 0.8, sx, -1.2, seatMat, 0.62);
        addBox(scene, 0.2, 0.6, 0.2, sx, 0.3, -1.2, chrome);
        addBox(scene, 0.7, 0.9, 0.12, sx, 1.05, -1.56, seatMat);
        addBox(scene, 0.78, 0.1, 0.5, sx, 0.86, -1.18, chairMat);
        // Spiegel dahinter.
        addBox(scene, 1.1, 1.5, 0.06, sx, 1.72, -halfD + 0.14, standard(0xd8ecf8, 0.12, 0.7));
        addBox(scene, 1.26, 1.66, 0.05, sx, 1.72, -halfD + 0.1, accentMat);
      }
      // Barber-Poles neben dem Eingang (rechts und links).
      const poleRed = standard(0xc0392b, 0.5, 0.1);
      const poleBlue = standard(0x2f5fa8, 0.5, 0.1);
      const poleWhite = standard(0xf4f4f2, 0.5, 0.1);
      for (const px of [-halfW + 1.1, halfW - 1.1]) {
        addBox(scene, 0.16, 1.5, 0.16, px, 1.5, halfD - 0.6, poleWhite);
        for (let i = 0; i < 5; i += 1) {
          addBox(scene, 0.18, 0.14, 0.18, px, 0.95 + i * 0.27, halfD - 0.6, i % 2 === 0 ? poleRed : poleBlue);
        }
      }
      // Flaschenregal rechts an der Wand.
      addProp(0.4, 0.08, 2.2, halfW - 0.5, 0.4, chrome, 1.5, false);
      addProp(0.4, 0.08, 2.2, halfW - 0.5, 0.4, chrome, 1.9, false);
      const bottleColors = [0x2f8a5a, 0x8a3a6b, 0x2f5fa8, 0xd9a62e, 0xd94f9a, 0x4a4f58];
      for (let row = 0; row < 2; row += 1) {
        for (let i = 0; i < 6; i += 1) {
          const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.26, 8), standard(bottleColors[(i + row * 2) % bottleColors.length]!, 0.5, 0.15));
          bottle.position.set(halfW - 0.5, 1.67 + row * 0.4, -0.5 + i * 0.34);
          scene.add(bottle);
        }
      }
      const barberTex = makeTextTexture(
        [
          { text: 'SCHERE & STIL', size: 58, color: '#0d2233' },
          { text: 'HAARSCHNITTE · HAARFARBEN', size: 24, color: '#173a52', weight: 700 },
        ],
        { width: 680, height: 160, bg: 'rgba(159, 216, 255, 0.94)', border: '#2a4a66' },
      );
      const barberSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.0), new THREE.MeshBasicMaterial({ map: barberTex, toneMapped: false }));
      barberSign.position.set(0, h - 0.6, -halfD + 0.16);
      scene.add(barberSign);
      break;
    }
    case 'garage': {
      // Werkbank + Werkzeugwand rechts
      addProp(0.9, 0.95, 3.4, halfW - 0.75, -1.6, standard(0x5b4a3a, 0.7, 0.1));
      addBox(scene, 0.1, 1.3, 3.4, halfW - 0.14, 2.0, -1.6, standard(0x2c3036, 0.6, 0.4));
      for (let i = 0; i < 7; i += 1) {
        addBox(scene, 0.08, 0.34 + (i % 3) * 0.1, 0.1, halfW - 0.22, 2.0 + (i % 2) * 0.2 - 0.15, -3.0 + i * 0.45, i % 2 === 0 ? metalMat : accentMat);
      }
      // Reifenstapel links
      const tireMat = standard(0x16181c, 0.95, 0);
      for (let stack = 0; stack < 2; stack += 1) {
        for (let i = 0; i < 3; i += 1) {
          const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 18), tireMat);
          tire.position.set(-halfW + 1.25 + stack * 1.05, 0.12 + i * 0.25, 0.6);
          scene.add(tire);
        }
      }
      solid(colliders, -halfW + 1.75, 0.6, 2.2, 0.9, 0.9);
      // Werkzeugwagen + Ölfässer
      addProp(0.8, 1.1, 1.1, -halfW + 1.1, -3.2, accentMat);
      const barrelMat = standard(0x2f5f8a, 0.5, 0.5);
      for (let i = 0; i < 2; i += 1) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.95, 16), barrelMat);
        barrel.position.set(halfW - 1.4 - i * 0.85, 0.48, 2.2);
        scene.add(barrel);
      }
      solid(colliders, halfW - 1.8, 2.2, 1.9, 0.85, 1.0);
      break;
    }
    case 'gunshop': {
      // Waffenregale rechts
      addBox(scene, 0.12, 2.3, 3.6, halfW - 0.16, 1.9, -1.4, standard(0x1c1a24, 0.7, 0.2));
      for (let row = 0; row < 3; row += 1) {
        const shelf = addProp(0.34, 0.08, 3.4, halfW - 0.35, -1.4, standard(0x2a2636, 0.6, 0.2), 1.1 + row * 0.55, false);
        void shelf;
        for (let i = 0; i < 6; i += 1) {
          const gun = addBox(scene, 0.08, 0.16, 0.46 + (i % 2) * 0.16, halfW - 0.42, 1.22 + row * 0.55, -2.9 + i * 0.56, i % 3 === 0 ? accentMat : darkMat);
          gun.rotation.x = 0.08;
        }
      }
      solid(colliders, halfW - 0.45, -1.4, 0.7, 3.6, 2.0);
      // Munitionskisten links
      const crateMat = standard(0x3f5a3a, 0.8, 0.1);
      addProp(1.2, 0.6, 1.0, -halfW + 1.1, -2.8, crateMat);
      addProp(1.0, 0.5, 0.9, -halfW + 1.0, -2.8, crateMat, 0.85);
      addProp(1.1, 0.6, 1.0, -halfW + 1.1, -1.4, crateMat);
      // Vitrine auf der Theke
      addBox(scene, 1.6, 0.5, 0.5, 1.2, 1.36, counterZ, new THREE.MeshStandardMaterial({ color: 0xa78bfa, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.45 }));
      break;
    }
    case 'ammuNeon': {
      // Auslage rechts: Regale mit Waffen und Ausrüstung, Neon-Rahmen.
      addBox(scene, 0.12, 2.4, 5.2, halfW - 0.16, 1.8, 0.4, standard(0x131a20, 0.7, 0.2));
      for (let row = 0; row < 4; row += 1) {
        addProp(0.36, 0.08, 5.0, halfW - 0.38, 0.4, standard(0x1d2a2c, 0.6, 0.2), 1.2 + row * 0.45, false);
        for (let i = 0; i < 7; i += 1) {
          const gun = addBox(scene, 0.08, 0.16, 0.42 + (i % 2) * 0.18, halfW - 0.44, 1.32 + row * 0.45, -1.8 + i * 0.7, i % 3 === 0 ? accentMat : darkMat);
          gun.rotation.x = 0.08;
        }
      }
      solid(colliders, halfW - 0.45, 0.4, 0.7, 5.2, 2.0);
      // Auslage links: Vitrine mit Schutzwesten und Helmen.
      addProp(1.8, 0.95, 0.9, -halfW + 1.5, 1.4, standard(0x1a2a26, 0.55, 0.2));
      addBox(scene, 1.7, 0.06, 0.8, -halfW + 1.5, 1.44, 1.4, new THREE.MeshBasicMaterial({ color: 0x7dffb2, toneMapped: false }));
      addProp(0.5, 0.55, 0.3, -halfW + 1.2, 1.4, standard(0x24323a, 0.7, 0.1), 1.75, false);
      addProp(0.42, 0.34, 0.42, -halfW + 1.9, 1.4, standard(0x2f3f38, 0.7, 0.1), 1.64, false);
      // Schießstand hinten links: 3 Scheiben + Neon-Schild + Trennwand.
      const boardTexCanvas = document.createElement('canvas');
      boardTexCanvas.width = 128;
      boardTexCanvas.height = 160;
      const bctx = boardTexCanvas.getContext('2d');
      if (bctx) {
        bctx.fillStyle = '#f4f6f2';
        bctx.fillRect(0, 0, 128, 160);
        for (let r = 3; r >= 0; r -= 1) {
          bctx.beginPath();
          bctx.arc(64, 80, 14 + r * 14, 0, Math.PI * 2);
          bctx.fillStyle = r % 2 === 0 ? '#d7263d' : '#f4f6f2';
          bctx.fill();
        }
      }
      const boardTex = new THREE.CanvasTexture(boardTexCanvas);
      boardTex.colorSpace = THREE.SRGBColorSpace;
      const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.8 });
      const targetZ = -halfD + 0.7;
      range = [];
      const xs = [-6.6, -5.2, -3.8];
      for (let i = 0; i < xs.length; i += 1) {
        const tx = xs[i]!;
        const board = addBox(scene, 0.78, 1.0, 0.08, tx, 1.5, targetZ, boardMat);
        board.name = `RangeTarget_${i}`;
        // Ständer
        addBox(scene, 0.08, 1.0, 0.08, tx, 0.5, targetZ, metalMat);
        range.push({ def: { id: `range_${i}`, x: tx, y: 1.5, z: targetZ + 0.06 }, mesh: board });
      }
      addBox(scene, 5.6, 2.6, 0.14, -5.2, 1.4, -halfD + 0.22, standard(0x10161a, 0.85, 0.1));
      const rangeTex = makeTextTexture(
        [
          { text: 'SCHIESSSTAND', size: 44, color: '#07140c' },
          { text: 'Zum Testen – Munition im Laden', size: 24, color: '#0b2314', weight: 700 },
        ],
        { width: 560, height: 140, bg: 'rgba(125, 255, 178, 0.96)', border: '#0b3a22' },
      );
      const rangeSign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshBasicMaterial({ map: rangeTex, toneMapped: false }));
      rangeSign.position.set(-5.2, h - 0.55, -halfD + 0.16);
      scene.add(rangeSign);
      // Munitionsautomat an der rechten Wand vorne.
      const mX = halfW - 1.0;
      const mZ = 2.9;
      addProp(0.95, 1.9, 0.7, mX, mZ, standard(0x16241f, 0.55, 0.35));
      addBox(scene, 0.6, 0.42, 0.04, mX, 1.48, mZ + 0.37, new THREE.MeshBasicMaterial({ color: 0x7dffb2, toneMapped: false }));
      addBox(scene, 0.46, 0.16, 0.04, mX, 0.96, mZ + 0.37, new THREE.MeshBasicMaterial({ color: 0xffd23f, toneMapped: false }));
      machine = { x: mX, z: mZ + 0.5 };
      // Neon-Schild über der Theke.
      const neonTex = makeTextTexture(
        [
          { text: 'AMMU-NEON', size: 60, color: '#07140c' },
          { text: 'WAFFEN · MUNITION · SCHUTZ', size: 26, color: '#0b2314', weight: 700 },
        ],
        { width: 640, height: 160, bg: 'rgba(125, 255, 178, 0.96)', border: '#0b3a22' },
      );
      const neonSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.0), new THREE.MeshBasicMaterial({ map: neonTex, toneMapped: false }));
      neonSign.position.set(0, h - 0.55, -halfD + 0.14);
      scene.add(neonSign);
      // Vitrine auf der Theke.
      addBox(scene, 1.6, 0.5, 0.5, 1.2, 1.36, counterZ, new THREE.MeshStandardMaterial({ color: 0x7dffb2, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.4 }));
      break;
    }
    case 'imbiss': {
      // Grill + Menütafel hinter der Theke
      addBox(scene, 1.6, 0.5, 0.6, -1.4, 1.25, -halfD + 0.55, metalMat);
      const grillGlow = new THREE.MeshBasicMaterial({ color: 0xff7a3d, toneMapped: false });
      addBox(scene, 1.3, 0.08, 0.4, -1.4, 1.53, -halfD + 0.55, grillGlow);
      for (let i = 0; i < 5; i += 1) {
        addBox(scene, 0.12, 0.1, 0.32, -1.85 + i * 0.22, 1.62, -halfD + 0.55, standard(0xb5452f, 0.7, 0.05));
      }
      addBox(scene, 1.5, 0.7, 0.5, 1.4, 1.35, -halfD + 0.45, standard(0xe8e8ea, 0.4, 0.2));
      // Sitzgelegenheiten rechts
      const tableMat = standard(0xffffff, 0.5, 0.1);
      const seatMat = standard(0x37a6a6, 0.6, 0.1);
      addProp(0.8, 0.08, 0.8, halfW - 2.2, 0.6, tableMat, 0.78);
      addBox(scene, 0.12, 0.74, 0.12, halfW - 2.2, 0.38, 0.6, metalMat);
      solid(colliders, halfW - 2.2, 0.6, 0.9, 0.9, 0.85);
      addProp(0.55, 0.5, 0.55, halfW - 3.0, 0.6, seatMat);
      addProp(0.55, 0.5, 0.55, halfW - 1.4, 0.6, seatMat);
      addProp(0.7, 0.08, 0.7, halfW - 2.0, 2.9, tableMat, 0.78);
      solid(colliders, halfW - 2.0, 2.9, 0.8, 0.8, 0.85);
      addProp(0.55, 0.5, 0.55, halfW - 2.8, 2.9, seatMat);
      const menuTex = makeTextTexture(
        [
          { text: 'KUESTENWURST', size: 46, color: '#fff4fa' },
          { text: 'Hotdog 15 $ · Imbiss am Meer', size: 28, color: '#ff9fcb', weight: 700 },
        ],
        { width: 560, height: 150, bg: 'rgba(16, 22, 34, 0.94)', border: '#ff6fb5' },
      );
      const menu = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.86), new THREE.MeshBasicMaterial({ map: menuTex, toneMapped: false }));
      menu.position.set(0, h - 0.55, -halfD + 0.16);
      scene.add(menu);
      break;
    }
    case 'showroom': {
      // Podeste + Lounge + Empfangstresen-Akzent
      addBox(scene, 5.2, 0.18, 0.9, 0, 1.16, counterZ, new THREE.MeshBasicMaterial({ color: 0x0d1a22, toneMapped: false }));
      addBox(scene, 4.8, 0.05, 0.6, 0, 1.26, counterZ, new THREE.MeshBasicMaterial({ color: 0x35d7ff, toneMapped: false }));
      const podiumMat = standard(0x10161e, 0.35, 0.3);
      addBox(scene, 2.6, 0.2, 2.6, -halfW + 4.2, 0.1, 1.6, podiumMat);
      addBox(scene, 2.6, 0.12, 2.6, halfW - 3.2, 0.06, 2.2, podiumMat);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x35d7ff, toneMapped: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.62, 40), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(halfW - 3.2, 0.13, 2.2);
      scene.add(ring);
      // Info-Stand + Neon-Bodenlinie
      addProp(0.6, 1.25, 0.6, halfW - 1.0, 0.2, standard(0x1c2a3a, 0.5, 0.3));
      addBox(scene, w * 0.6, 0.03, 0.12, 0, 0.02, 1.2, new THREE.MeshBasicMaterial({ color: 0x35d7ff, toneMapped: false }));
      break;
    }
    case 'lobby': {
      // Aufzugstüren rechts
      addBox(scene, 0.16, 2.6, 1.3, halfW - 0.1, 1.3, -1.6, metalMat);
      addBox(scene, 0.16, 2.6, 1.3, halfW - 0.1, 1.3, 0.2, metalMat);
      addBox(scene, 0.2, 2.8, 0.14, halfW - 0.12, 1.4, -0.95, accentMat);
      addBox(scene, 0.2, 2.8, 0.14, halfW - 0.12, 1.4, 0.9, accentMat);
      // Sofas + Tisch links
      const sofaMat = standard(0x2d3142, 0.85, 0.05);
      addProp(1.0, 0.75, 2.6, -halfW + 1.3, -0.6, sofaMat);
      addProp(0.85, 0.42, 1.1, -halfW + 2.7, -0.6, standard(0x5a4632, 0.6, 0.1));
      solid(colliders, -halfW + 2.7, -0.6, 1.0, 1.2, 0.5);
      // Pflanzen
      const potMat = standard(0x3a3f47, 0.7, 0.1);
      const leafMat = standard(0x2e8b4a, 0.8, 0.0);
      for (const [px, pz] of [[-halfW + 1.2, 2.9], [halfW - 2.6, -3.0]] as const) {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.6, 14), potMat);
        pot.position.set(px, 0.3, pz);
        scene.add(pot);
        const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 10), leafMat);
        leaves.position.set(px, 1.4, pz);
        scene.add(leaves);
        solid(colliders, px, pz, 0.75, 0.75, 1.2);
      }
      // Kronleuchter
      const chandelier = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 12), new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false }));
      chandelier.position.set(0, h - 1.1, 0.8);
      scene.add(chandelier);
      const chLight = new THREE.PointLight(0xffd27a, 12, 16, 2);
      chLight.position.set(0, h - 1.2, 0.8);
      scene.add(chLight);
      const lobbyTex = makeTextTexture(
        [
          { text: 'NEON HEIGHTS TOWER', size: 52, color: '#ffe3a6' },
          { text: 'EMPFANG · ETAGEN 1–48', size: 26, color: '#e8e2d6', weight: 700 },
        ],
        { width: 680, height: 170, bg: 'rgba(12, 10, 16, 0.94)', border: '#ffd27a' },
      );
      const lobbySign = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.2), new THREE.MeshBasicMaterial({ map: lobbyTex, toneMapped: false }));
      lobbySign.position.set(0, h - 0.95, -halfD + 0.14);
      scene.add(lobbySign);
      break;
    }
    case 'cafe': {
      // Kaffeemaschine + Vitrine auf der Theke
      addBox(scene, 0.7, 0.55, 0.55, -1.2, 1.38, counterZ, metalMat);
      addBox(scene, 1.3, 0.45, 0.5, 0.8, 1.33, counterZ, new THREE.MeshStandardMaterial({ color: 0xbfe4f2, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.5 }));
      for (let i = 0; i < 4; i += 1) {
        const pastry = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), standard(0xc98a3a, 0.7, 0.0));
        pastry.position.set(0.35 + i * 0.3, 1.6, counterZ);
        scene.add(pastry);
      }
      // Tische + Stühle
      const woodMat = standard(0x6f4426, 0.6, 0.1);
      const seatMat = standard(0x2f7d5b, 0.75, 0.05);
      for (const [tx, tz] of [[halfW - 2.4, -0.6], [halfW - 2.4, 2.2]] as const) {
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.08, 20), woodMat);
        top.position.set(tx, 0.76, tz);
        scene.add(top);
        addBox(scene, 0.12, 0.72, 0.12, tx, 0.36, tz, metalMat);
        solid(colliders, tx, tz, 1.3, 1.3, 0.85);
        addProp(0.5, 0.48, 0.5, tx - 1.0, tz, seatMat);
        addProp(0.5, 0.48, 0.5, tx + 1.0, tz, seatMat);
      }
      // Menütafel
      const cafeTex = makeTextTexture(
        [
          { text: 'CAFÉ PALMENHOF', size: 50, color: '#fff4e2' },
          { text: 'Kaffee · Kuchen · Frühstück', size: 28, color: '#f6b26b', weight: 700 },
        ],
        { width: 620, height: 160, bg: 'rgba(30, 20, 12, 0.94)', border: '#f6b26b' },
      );
      const cafeSign = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.0), new THREE.MeshBasicMaterial({ map: cafeTex, toneMapped: false }));
      cafeSign.position.set(0, h - 0.62, -halfD + 0.14);
      scene.add(cafeSign);
      // Hängelampen
      for (const lx of [-1.6, 1.6]) {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }));
        bulb.position.set(lx, h - 0.85, 1.4);
        scene.add(bulb);
      }
      break;
    }
    case 'bar': {
      // Barhocker vor der Theke
      const stoolMat = standard(0x8a2f3a, 0.6, 0.1);
      for (let i = 0; i < 4; i += 1) {
        const sx = -1.65 + i * 1.1;
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14), stoolMat);
        seat.position.set(sx, 0.72, counterZ + 0.95);
        scene.add(seat);
        addBox(scene, 0.08, 0.68, 0.08, sx, 0.34, counterZ + 0.95, metalMat);
        solid(colliders, sx, counterZ + 0.95, 0.45, 0.45, 0.8);
      }
      // Flaschenregal hinter der Theke
      addBox(scene, 4.4, 2.1, 0.14, 0, 1.65, -halfD + 0.16, standard(0x2a1810, 0.8, 0.1));
      const bottleColors = [0x3fa34d, 0xd9a441, 0xc0392b, 0x2e86c1, 0xe8e8ea, 0x8e44ad];
      for (let row = 0; row < 3; row += 1) {
        addBox(scene, 4.2, 0.06, 0.3, 0, 1.1 + row * 0.56, -halfD + 0.28, standard(0x1c100b, 0.7, 0.1));
        for (let i = 0; i < 15; i += 1) {
          if ((i * 7 + row * 3) % 5 === 0) continue;
          const bottle = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.06, 0.34, 8),
            standard(bottleColors[(i + row) % bottleColors.length]!, 0.3, 0.2),
          );
          bottle.position.set(-1.95 + i * 0.28, 1.3 + row * 0.56, -halfD + 0.3);
          scene.add(bottle);
        }
      }
      // Fässer + Dartboard
      const barrelMat = standard(0x5a3a22, 0.8, 0.1);
      for (let i = 0; i < 2; i += 1) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 16), barrelMat);
        barrel.position.set(-halfW + 1.0, 0.5, 0.3 + i * 1.1);
        scene.add(barrel);
      }
      solid(colliders, -halfW + 1.0, 0.85, 1.0, 2.2, 1.0);
      const board = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 20), standard(0x1c1c1c, 0.8, 0.1));
      board.rotation.z = Math.PI / 2;
      board.position.set(halfW - 0.2, 1.9, 0.3);
      scene.add(board);
      const bull = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.07, 16), standard(0xc0392b, 0.7, 0.1));
      bull.rotation.z = Math.PI / 2;
      bull.position.set(halfW - 0.22, 1.9, 0.3);
      scene.add(bull);
      // Theken-Neonschild
      const barTex = makeTextTexture(
        [
          { text: 'ZUM ROSTIGEN ANKER', size: 46, color: '#ffb3b5' },
          { text: 'KNEIPE AM HAFEN', size: 26, color: '#ffd27a', weight: 700 },
        ],
        { width: 700, height: 160, bg: 'rgba(16, 8, 8, 0.94)', border: '#ff5a5f' },
      );
      const barSign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.05), new THREE.MeshBasicMaterial({ map: barTex, toneMapped: false }));
      barSign.position.set(0, h - 0.72, -halfD + 0.14);
      scene.add(barSign);
      break;
    }
    case 'store': {
      // Regale links und rechts mit bunten Produkten
      const shelfMat = standard(0xe4e8ea, 0.6, 0.1);
      const productColors = [0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0x9b59b6, 0xe67e22, 0x1abc9c, 0xff6fa8];
      for (const side of [-1, 1] as const) {
        const sx = side * (halfW - 0.9);
        addBox(scene, 0.7, 2.0, 4.2, sx, 1.0, -0.8, shelfMat);
        solid(colliders, sx, -0.8, 0.8, 4.2, 2.0);
        for (let row = 0; row < 4; row += 1) {
          addBox(scene, 0.06, 0.05, 4.1, sx - side * 0.38, 0.42 + row * 0.44, -0.8, standard(0xb8c0c5, 0.5, 0.3));
          for (let i = 0; i < 11; i += 1) {
            const product = addBox(
              scene,
              0.16,
              0.26,
              0.26,
              sx - side * 0.42,
              0.6 + row * 0.44,
              -2.65 + i * 0.37,
              standard(productColors[(i + row * 3 + (side > 0 ? 2 : 0)) % productColors.length]!, 0.55, 0.05),
            );
            void product;
          }
        }
      }
      // Kühlschrank rechts hinten
      addBox(scene, 0.8, 2.0, 1.2, halfW - 0.6, 1.0, 2.6, standard(0x8fd8ff, 0.2, 0.2));
      solid(colliders, halfW - 0.6, 2.6, 0.9, 1.3, 2.0);
      // Kasse auf der Theke
      addBox(scene, 0.55, 0.4, 0.45, 1.2, 1.32, counterZ, darkMat);
      addBox(scene, 0.4, 0.28, 0.04, 1.2, 1.65, counterZ - 0.1, new THREE.MeshBasicMaterial({ color: 0x7dffb2, toneMapped: false }));
      const storeTex = makeTextTexture(
        [
          { text: '24/7 SPÄTI', size: 68, color: '#7dffb2' },
          { text: 'OFFEN RUND UM DIE UHR', size: 28, color: '#f2fff7', weight: 700 },
        ],
        { width: 640, height: 180, bg: 'rgba(8, 22, 14, 0.94)', border: '#2fbf71' },
      );
      const storeSign = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.05), new THREE.MeshBasicMaterial({ map: storeTex, toneMapped: false }));
      storeSign.position.set(0, h - 0.6, -halfD + 0.14);
      scene.add(storeSign);
      break;
    }
    case 'restaurant': {
      const woodMat = standard(0x6f4426, 0.6, 0.1);
      const clothMat = standard(0xb03a2e, 0.8, 0.05);
      for (const [tx, tz] of [[halfW - 3.0, -1.2], [halfW - 3.0, 1.8], [halfW - 6.4, 0.3]] as const) {
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 20), woodMat);
        top.position.set(tx, 0.76, tz);
        scene.add(top);
        addBox(scene, 0.12, 0.72, 0.12, tx, 0.36, tz, metalMat);
        solid(colliders, tx, tz, 1.3, 1.3, 0.85);
        addProp(0.5, 0.5, 0.5, tx - 1.0, tz, clothMat);
        addProp(0.5, 0.5, 0.5, tx + 1.0, tz, clothMat);
        // Kerze auf dem Tisch
        addBox(scene, 0.06, 0.16, 0.06, tx, 0.9, tz, new THREE.MeshBasicMaterial({ color: 0xffd28a, toneMapped: false }));
      }
      // Weinregal an der rechten Wand
      addBox(scene, 0.24, 1.9, 3.4, halfW - 0.2, 1.7, -1.4, standard(0x3a2414, 0.8, 0.1));
      solid(colliders, halfW - 0.3, -1.4, 0.5, 3.5, 2.0);
      const restTex = makeTextTexture(
        [
          { text: 'KRONE & KELLE', size: 52, color: '#fff4e2' },
          { text: 'Altstadt-Küche · Tagesmenü', size: 28, color: '#ffb86b', weight: 700 },
        ],
        { width: 620, height: 160, bg: 'rgba(28, 16, 10, 0.94)', border: '#ffb86b' },
      );
      const restSign = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.0), new THREE.MeshBasicMaterial({ map: restTex, toneMapped: false }));
      restSign.position.set(0, h - 0.62, -halfD + 0.14);
      scene.add(restSign);
      break;
    }
    case 'police': {
      // Schreibtische mit Monitoren + Wandtafel + Gewahrsamszelle
      for (const [dx2, dz2] of [[-3.6, 0.6], [-0.8, 1.4]] as const) {
        addProp(1.8, 0.78, 0.9, dx2, dz2, standard(0x5a4632, 0.7, 0.1));
        addBox(scene, 0.6, 0.4, 0.08, dx2, 1.0, dz2 - 0.2, standard(0x1c222c, 0.5, 0.3));
        addBox(scene, 0.5, 0.3, 0.03, dx2, 1.0, dz2 - 0.14, new THREE.MeshBasicMaterial({ color: 0x4d8cff, toneMapped: false }));
      }
      // Tafel mit Dienstplan
      addBox(scene, 2.6, 1.4, 0.08, 3.4, 2.2, -halfD + 0.2, standard(0x1f2a3a, 0.6, 0.2));
      for (let i = 0; i < 5; i += 1) addBox(scene, 2.2, 0.08, 0.03, 3.4, 2.7 - i * 0.24, -halfD + 0.26, standard(0x8fb6ff, 0.6, 0.1));
      // Gewahrsamsbank/Zelle rechts
      for (let i = 0; i < 5; i += 1) addBox(scene, 0.1, 2.4, 0.1, halfW - 3.2 + i * 0.55, 1.2, -0.4, metalMat);
      addBox(scene, 2.6, 0.12, 0.12, halfW - 2.1, 2.3, -0.4, metalMat);
      solid(colliders, halfW - 2.1, -0.4, 2.4, 0.5, 2.4);
      const polTex = makeTextTexture(
        [
          { text: 'POLIZEI ALTSTADT', size: 52, color: '#e6f0ff' },
          { text: 'Wache · Anzeigen · Fundbüro', size: 28, color: '#4d8cff', weight: 700 },
        ],
        { width: 640, height: 160, bg: 'rgba(10, 20, 38, 0.94)', border: '#4d8cff' },
      );
      const polSign = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.0), new THREE.MeshBasicMaterial({ map: polTex, toneMapped: false }));
      polSign.position.set(0, h - 0.62, -halfD + 0.14);
      scene.add(polSign);
      break;
    }
    case 'gas': {
      // Shop-Regale + Kühlbox + Kasse
      const shelfMat = standard(0xe4e8ea, 0.6, 0.1);
      const productColors = [0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0x9b59b6, 0xe67e22];
      for (const side of [-1, 1] as const) {
        const sx = side * (halfW - 0.9);
        addBox(scene, 0.7, 2.0, 3.6, sx, 1.0, -1.0, shelfMat);
        solid(colliders, sx, -1.0, 0.8, 3.6, 2.0);
        for (let row = 0; row < 4; row += 1) {
          for (let i = 0; i < 8; i += 1) {
            addBox(scene, 0.16, 0.26, 0.26, sx - side * 0.42, 0.6 + row * 0.44, -2.5 + i * 0.42, standard(productColors[(i + row * 2 + (side > 0 ? 1 : 0)) % productColors.length]!, 0.55, 0.05));
          }
        }
      }
      addBox(scene, 0.8, 2.0, 1.2, halfW - 0.6, 1.0, 2.6, standard(0x8fd8ff, 0.2, 0.2));
      solid(colliders, halfW - 0.6, 2.6, 0.9, 1.3, 2.0);
      addBox(scene, 0.55, 0.4, 0.45, 1.2, 1.32, counterZ, darkMat);
      addBox(scene, 0.4, 0.28, 0.04, 1.2, 1.65, counterZ - 0.1, new THREE.MeshBasicMaterial({ color: 0x7dffb2, toneMapped: false }));
      const gasTex = makeTextTexture(
        [
          { text: 'TANKSTELLE LINDENHOF', size: 44, color: '#eafff2' },
          { text: 'Shop · Kaffee · Snacks', size: 28, color: '#7dffb2', weight: 700 },
        ],
        { width: 680, height: 160, bg: 'rgba(8, 22, 14, 0.94)', border: '#2fbf71' },
      );
      const gasSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.0), new THREE.MeshBasicMaterial({ map: gasTex, toneMapped: false }));
      gasSign.position.set(0, h - 0.6, -halfD + 0.14);
      scene.add(gasSign);
      break;
    }
    case 'casino': {
      // Roulette-Tisch in der Mitte, Spielautomaten an der Wand, Goldlicht
      const roulette = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.9, 22), standard(0x2f6b3a, 0.55, 0.15));
      roulette.position.set(0, 0.45, 0.8);
      scene.add(roulette);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.1, 22), standard(0x5a2a14, 0.4, 0.3));
      wheel.position.set(0, 0.94, 0.8);
      scene.add(wheel);
      solid(colliders, 0, 0.8, 3.0, 3.0, 1.0);
      const machineColors = [0xff4fd8, 0x35d7ff, 0xffd23f, 0x7dff8a];
      for (let i = 0; i < 5; i += 1) {
        const mx = -halfW + 1.6 + i * 1.25;
        addBox(scene, 1.0, 2.0, 0.8, mx, 1.0, -1.4, standard(0x1c1424, 0.5, 0.2));
        addBox(scene, 0.8, 0.6, 0.04, mx, 1.5, -0.98, new THREE.MeshBasicMaterial({ color: machineColors[i % machineColors.length]!, toneMapped: false }));
      }
      solid(colliders, -halfW + 4.2, -1.4, 6.2, 0.9, 2.0);
      const chand = new THREE.PointLight(0xffd23f, 14, 18, 2);
      chand.position.set(0, h - 1.1, 0.8);
      scene.add(chand);
      const casTex = makeTextTexture(
        [
          { text: 'CASINO NEON BAY', size: 54, color: '#fff4c2' },
          { text: 'Roulette · Automaten · Glücksspiel ab 18', size: 26, color: '#ffd23f', weight: 700 },
        ],
        { width: 700, height: 170, bg: 'rgba(26, 8, 30, 0.94)', border: '#ffd23f' },
      );
      const casSign = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.15), new THREE.MeshBasicMaterial({ map: casTex, toneMapped: false }));
      casSign.position.set(0, h - 0.7, -halfD + 0.14);
      scene.add(casSign);
      break;
    }
    case 'cinema': {
      // Popcorntheke, Filmplakate und Sitzreihen im Foyer
      addBox(scene, 1.1, 0.5, 0.5, -1.2, 1.36, counterZ, new THREE.MeshStandardMaterial({ color: 0xffe9c9, roughness: 0.4, metalness: 0.1, transparent: true, opacity: 0.75 }));
      for (let i = 0; i < 5; i += 1) {
        addBox(scene, 0.3, 0.34, 0.3, -1.6 + i * 0.36, 1.74, counterZ, standard(0xf2d06b, 0.8, 0.0));
      }
      const posterColors = [0xff8a5c, 0x35d7ff, 0xff4fd8, 0x7dff8a];
      for (let i = 0; i < 4; i += 1) {
        addBox(scene, 1.1, 1.7, 0.06, -halfW + 1.4 + i * 1.4, 2.0, -halfD + 0.14, standard(0x16121a, 0.7, 0.1));
        addBox(scene, 0.9, 1.4, 0.03, -halfW + 1.4 + i * 1.4, 2.0, -halfD + 0.19, new THREE.MeshBasicMaterial({ color: posterColors[i]!, toneMapped: false }));
      }
      const seatMat = standard(0x8a2f1a, 0.8, 0.05);
      for (let r = 0; r < 2; r += 1) {
        for (let i = 0; i < 3; i += 1) {
          addProp(0.6, 0.55, 0.6, halfW - 2.0 - r * 0.9, 0.4 + i * 0.9, seatMat);
        }
      }
      const cinTex = makeTextTexture(
        [
          { text: 'LICHTSPIELHAUS', size: 58, color: '#fff0e2' },
          { text: 'Kino seit 1958 · Saal 1 & 2', size: 28, color: '#ff8a5c', weight: 700 },
        ],
        { width: 640, height: 170, bg: 'rgba(26, 10, 10, 0.94)', border: '#ff8a5c' },
      );
      const cinSign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.1), new THREE.MeshBasicMaterial({ map: cinTex, toneMapped: false }));
      cinSign.position.set(0, h - 0.68, -halfD + 0.14);
      scene.add(cinSign);
      break;
    }
    case 'barn': {
      // Scheune/Hofladen: Heuballen, Holzkisten, Regale mit Hofprodukten
      const hayMat = standard(0xd9b85a, 0.95, 0);
      for (let i = 0; i < 3; i += 1) {
        addProp(1.1, 0.8, 0.8, halfW - 1.4, -2.2 + i * 1.0, hayMat);
        addProp(1.1, 0.8, 0.8, halfW - 2.7, -1.8 + i * 1.0, hayMat);
      }
      const crateMat = standard(0x9a6a3a, 0.85, 0.05);
      const productColors = [0xe74c3c, 0xf1c40f, 0x2ecc71, 0xf5f0e0, 0xe67e22, 0x8e5a2a];
      for (const side of [-1, 1] as const) {
        const sx = side * (halfW - 4.6);
        addBox(scene, 2.6, 1.0, 0.9, sx, 0.5, -halfD + 0.9, crateMat);
        solid(colliders, sx, -halfD + 0.9, 2.6, 0.9, 1.0);
        for (let i = 0; i < 5; i += 1) {
          addBox(scene, 0.3, 0.34, 0.3, sx - 1.0 + i * 0.5, 1.17, -halfD + 0.9, standard(productColors[(i + (side > 0 ? 2 : 0)) % productColors.length]!, 0.6, 0.05));
        }
      }
      // Milchkannen an der linken Wand
      const canMat = standard(0xc8ccd2, 0.35, 0.7);
      for (let i = 0; i < 3; i += 1) {
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.62, 12), canMat);
        can.position.set(-halfW + 1.0, 0.31, 0.4 + i * 0.6);
        scene.add(can);
      }
      solid(colliders, -halfW + 1.0, 1.0, 0.8, 2.2, 0.7);
      const barnTex = makeTextTexture(
        [
          { text: 'HOFLADEN KIEFERNBRUNN', size: 44, color: '#fff2d8' },
          { text: 'Frisch vom Hof · Brot, Milch, Eier', size: 26, color: '#d9a441', weight: 700 },
        ],
        { width: 700, height: 160, bg: 'rgba(34, 20, 10, 0.94)', border: '#d9a441' },
      );
      const barnSign = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.1), new THREE.MeshBasicMaterial({ map: barnTex, toneMapped: false }));
      barnSign.position.set(0, h - 0.7, -halfD + 0.14);
      scene.add(barnSign);
      break;
    }
    case 'inn': {
      // Dorfkneipe: Hocker, Fässer, Kamin und Wirtshausschild
      const stoolMat = standard(0x7a4a2a, 0.7, 0.05);
      for (let i = 0; i < 4; i += 1) {
        const sx = -1.65 + i * 1.1;
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14), stoolMat);
        seat.position.set(sx, 0.72, counterZ + 0.95);
        scene.add(seat);
        addBox(scene, 0.08, 0.68, 0.08, sx, 0.34, counterZ + 0.95, metalMat);
        solid(colliders, sx, counterZ + 0.95, 0.45, 0.45, 0.8);
      }
      const barrelMat = standard(0x5a3a22, 0.8, 0.1);
      for (let i = 0; i < 3; i += 1) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 16), barrelMat);
        barrel.position.set(-halfW + 1.0, 0.5, 0.2 + i * 0.95);
        scene.add(barrel);
      }
      solid(colliders, -halfW + 1.0, 1.0, 1.0, 2.9, 1.0);
      // Kamin an der rechten Wand
      addBox(scene, 0.7, 1.8, 2.2, halfW - 0.5, 0.9, 0.6, standard(0x6a6460, 0.9, 0.05));
      solid(colliders, halfW - 0.5, 0.6, 0.8, 2.3, 1.8);
      const fire = addBox(scene, 0.1, 0.5, 0.9, halfW - 0.86, 0.55, 0.6, new THREE.MeshBasicMaterial({ color: 0xff8a3d, toneMapped: false }));
      void fire;
      const innTex = makeTextTexture(
        [
          { text: 'KIEFERNBRUNNER STUBE', size: 44, color: '#fff0d8' },
          { text: 'Dorfkneipe · Bauernsuppe & Radler', size: 26, color: '#ffb347', weight: 700 },
        ],
        { width: 720, height: 160, bg: 'rgba(28, 14, 8, 0.94)', border: '#ffb347' },
      );
      const innSign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.05), new THREE.MeshBasicMaterial({ map: innTex, toneMapped: false }));
      innSign.position.set(0, h - 0.7, -halfD + 0.14);
      scene.add(innSign);
      break;
    }
    case 'bank': {
      // Kronenbank Altstadt (ab v9.9): Schalter mit Glasfenstern, Kasse, Bank-Schild und begehbarer Tresorraum.
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0xbfe6ff,
        roughness: 0.12,
        metalness: 0.1,
        transparent: true,
        opacity: 0.28,
      });
      for (const gx of [-1.5, 0, 1.5]) {
        addBox(scene, 1.25, 1.1, 0.05, gx, 1.72, counterZ - 0.02, glassMat);
        addBox(scene, 0.06, 1.25, 0.1, gx - 0.66, 1.7, counterZ, accentMat);
        addBox(scene, 0.06, 1.25, 0.1, gx + 0.66, 1.7, counterZ, accentMat);
      }
      addBox(scene, 4.9, 0.08, 0.12, 0, 2.34, counterZ, accentMat);
      // Kasse, Monitor und Formulare auf der Theke
      addBox(scene, 0.55, 0.38, 0.45, 1.3, 1.31, counterZ, darkMat);
      addBox(scene, 0.36, 0.26, 0.04, 1.3, 1.62, counterZ - 0.1, new THREE.MeshBasicMaterial({ color: 0x5cffa8, toneMapped: false }));
      addBox(scene, 0.6, 0.04, 0.42, -1.3, 1.14, counterZ, standard(0xf4f1ea, 0.8, 0.0));
      const bankTex = makeTextTexture(
        [
          { text: 'KRONENBANK ALTSTADT', size: 46, color: '#f2f7ff' },
          { text: 'Konten · Kredit · Immobilien · Tresorraum rechts', size: 25, color: '#4f9fe0', weight: 700 },
        ],
        { width: 720, height: 160, bg: 'rgba(10, 20, 34, 0.94)', border: '#4f9fe0' },
      );
      const bankSign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.05), new THREE.MeshBasicMaterial({ map: bankTex, toneMapped: false }));
      bankSign.position.set(0, h - 0.62, -halfD + 0.14);
      scene.add(bankSign);

      // Tresorraum vorne rechts: Trennwände mit Türöffnung (z 1,6 bis 3,2), Stahltür, Schließfächer, Geldstapel.
      const vaultX0 = 5.5;
      const vaultMat = standard(0x7d8790, 0.85, 0.05);
      const wallH = Math.min(3.4, h - 0.6);
      addProp(0.2, wallH, 1.1, vaultX0, 1.05, vaultMat);
      addProp(0.2, wallH, 4.8, vaultX0, 5.6, vaultMat);
      addProp((halfW - vaultX0), wallH, 0.2, (vaultX0 + halfW) / 2, 0.5, vaultMat);
      const vaultTex = makeTextTexture([{ text: 'TRESORRAUM', size: 52, color: '#ffffff' }], {
        width: 360,
        height: 80,
        bg: 'rgba(10, 16, 26, 0.95)',
        border: '#4f9fe0',
      });
      const vaultSign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.32), new THREE.MeshBasicMaterial({ map: vaultTex, toneMapped: false }));
      vaultSign.position.set(vaultX0 - 0.12, 2.75, 2.4);
      vaultSign.rotation.y = -Math.PI / 2;
      scene.add(vaultSign);
      // Stahltür an der rechten Wand des Tresorraums
      const steelMat = standard(0x6b7680, 0.3, 0.8);
      const doorDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.18, 28), steelMat);
      doorDisc.rotation.z = Math.PI / 2;
      doorDisc.position.set(halfW - 0.12, 1.55, 5.5);
      scene.add(doorDisc);
      const doorRing = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.07, 10, 28), counterTopMat);
      doorRing.rotation.y = Math.PI / 2;
      doorRing.position.set(halfW - 0.22, 1.55, 5.5);
      scene.add(doorRing);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 20), counterTopMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(halfW - 0.26, 1.55, 5.5);
      scene.add(wheel);
      addBox(scene, 0.06, 0.06, 0.9, halfW - 0.3, 1.55, 5.5, darkMat);
      addBox(scene, 0.06, 0.9, 0.06, halfW - 0.3, 1.55, 5.5, darkMat);
      // Schließfächer an der Rückwand des Tresorraums (z = 0,5)
      addProp(4.0, 2.2, 0.45, 8.5, 1.0, standard(0x39424c, 0.6, 0.4));
      for (let row = 0; row < 4; row += 1) {
        for (let col = 0; col < 4; col += 1) {
          addBox(scene, 0.82, 0.4, 0.05, 6.98 + col * 1.0, 0.42 + row * 0.52, 1.27, metalMat);
          addBox(scene, 0.12, 0.12, 0.06, 6.98 + col * 1.0 + 0.22, 0.42 + row * 0.52, 1.3, counterTopMat);
        }
      }
      // Geldstapel auf Paletten
      const cashMat = standard(0x2f7a4a, 0.7, 0.05);
      addProp(1.1, 0.55, 0.85, 9.0, 6.9, cashMat);
      addProp(0.9, 0.45, 0.7, 9.0, 6.9, standard(0x3a8f5c, 0.7, 0.05), 0.78, false);
      addBox(scene, 1.0, 0.06, 0.05, 9.0, 0.6, 7.06, counterTopMat);
      break;
    }
    case 'rasthof': {
      // Raststätten-Shop: Regale, Kaffeemaschine, Kühlbox, Kasse
      const shelfMat = standard(0xe4e8ea, 0.6, 0.1);
      const productColors = [0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0x9b59b6, 0xe67e22];
      for (const side of [-1, 1] as const) {
        const sx = side * (halfW - 0.9);
        addBox(scene, 0.7, 2.0, 3.4, sx, 1.0, -1.0, shelfMat);
        solid(colliders, sx, -1.0, 0.8, 3.4, 2.0);
        for (let row = 0; row < 4; row += 1) {
          for (let i = 0; i < 7; i += 1) {
            addBox(scene, 0.16, 0.26, 0.26, sx - side * 0.42, 0.6 + row * 0.44, -2.4 + i * 0.42, standard(productColors[(i + row * 2 + (side > 0 ? 1 : 0)) % productColors.length]!, 0.55, 0.05));
          }
        }
      }
      addBox(scene, 0.8, 2.0, 1.2, halfW - 0.6, 1.0, 2.6, standard(0x8fd8ff, 0.2, 0.2));
      solid(colliders, halfW - 0.6, 2.6, 0.9, 1.3, 2.0);
      // Kaffeemaschine auf der Theke
      addBox(scene, 0.7, 0.6, 0.5, -1.3, 1.42, counterZ, darkMat);
      addBox(scene, 0.3, 0.16, 0.04, -1.3, 1.5, counterZ + 0.26, new THREE.MeshBasicMaterial({ color: 0xffb347, toneMapped: false }));
      const rastTex = makeTextTexture(
        [
          { text: 'RASTSTÄTTE KIEFERNBRUNN', size: 42, color: '#eafff2' },
          { text: 'Kaffee · Snacks · Landkarten', size: 28, color: '#7dffb2', weight: 700 },
        ],
        { width: 720, height: 160, bg: 'rgba(8, 22, 14, 0.94)', border: '#2fbf71' },
      );
      const rastSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.05), new THREE.MeshBasicMaterial({ map: rastTex, toneMapped: false }));
      rastSign.position.set(0, h - 0.66, -halfD + 0.14);
      scene.add(rastSign);
      break;
    }
  }

  if (def.theme === 'moebel') {
    // Möbelhaus Wohnraum (ab v6.3): Ausstellungsstücke aus dem Katalog verteilt im Raum.
    const displays: Array<{ type: FurnitureType; color: string; x: number; z: number; rot: number }> = [
      { type: 'sofa', color: '#3f6fa8', x: -halfW + 2.2, z: -0.4, rot: Math.PI / 2 },
      { type: 'table', color: '#8a5a36', x: -halfW + 2.2, z: 2.4, rot: 0 },
      { type: 'bed', color: '#8a929c', x: halfW - 2.2, z: -1.6, rot: Math.PI / 2 },
      { type: 'shelf', color: '#e8e4dc', x: halfW - 4.0, z: -halfD + 1.1, rot: 0 },
      { type: 'kitchen', color: '#22252b', x: -1.6, z: -halfD + 1.2, rot: 0 },
      { type: 'lamp', color: '#ffcf8a', x: 2.6, z: 1.6, rot: 0 },
      { type: 'chair', color: '#b8433c', x: -1.2, z: 2.2, rot: 0 },
      { type: 'plant', color: '#2e8b4a', x: 4.4, z: 3.4, rot: 0 },
      { type: 'rug', color: '#8a3a3a', x: 0.4, z: 0.6, rot: 0 },
      { type: 'poster', color: '#ff5fa2', x: 4.0, z: offsetSafePoster(halfD), rot: 0 },
    ];
    for (const entry of displays) {
      const def = getFurnitureDef(entry.type);
      const obj = createFurnitureObject(entry.type, entry.color);
      obj.position.set(entry.x, 0, entry.z);
      obj.rotation.y = entry.rot;
      scene.add(obj);
      if (!def.noCollider) solid(colliders, entry.x, entry.z, def.width, def.depth, def.height);
    }
    // Kasse auf der Theke
    addBox(scene, 0.55, 0.4, 0.45, 1.2, 1.32, counterZ, darkMat);
    addBox(scene, 0.4, 0.28, 0.04, 1.2, 1.65, counterZ - 0.1, new THREE.MeshBasicMaterial({ color: 0xffb36b, toneMapped: false }));
    const moebelTex = makeTextTexture(
      [
        { text: 'MÖBELHAUS WOHNRAUM', size: 46, color: '#fff4e2' },
        { text: 'Sofa · Tisch · Bett · Lampen · Deko', size: 26, color: '#ffb36b', weight: 700 },
      ],
      { width: 720, height: 160, bg: 'rgba(28, 16, 10, 0.94)', border: '#ffb36b' },
    );
    const moebelSign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.05), new THREE.MeshBasicMaterial({ map: moebelTex, toneMapped: false }));
    moebelSign.position.set(0, h - 0.62, -halfD + 0.14);
    scene.add(moebelSign);
  }

  if (def.id === 'harborBar') {
    // Dartscheibe an der rechten Wand (ab v4.4): klassische Farben, Fadenkreuz, Oche-Markierung.
    const dx = halfW - 0.2;
    const dz = 2.7;
    addBox(scene, 0.1, 1.05, 1.05, dx, 2.0, dz, standard(0x14110f, 0.8, 0.1));
    addBox(scene, 0.05, 0.86, 0.86, dx - 0.08, 2.0, dz, standard(0x1f6b3a, 0.8, 0.05));
    addBox(scene, 0.05, 0.56, 0.56, dx - 0.11, 2.0, dz, standard(0xd7263d, 0.8, 0.05));
    addBox(scene, 0.05, 0.22, 0.22, dx - 0.14, 2.0, dz, new THREE.MeshBasicMaterial({ color: 0xffd23f, toneMapped: false }));
    addBox(scene, 0.06, 0.04, 2.2, halfW - 2.2, 0.02, dz, accentMat);
    dartSpot = { x: halfW - 2.2, z: dz };
  }

  return { scene, colliders, counterFrontZ: counterZ + 1.05, npcs: roomNpcs, guests: roomGuests, range, machine, dartSpot };
}

/**
 * Begehbare Gebäude in Neon Bay: Türen in der Stadt, Innenräume als eigene kleine Szene,
 * Übergang mit Überblendung, Theken öffnen die bestehenden Ladenpanels oder das Autohaus.
 */
export class Interiors {
  private readonly opts: InteriorsOptions;
  private readonly session = new InteriorSession();
  private readonly sfx: SfxAudio;
  private readonly npcUi: NpcDialogueUi;
  private npcSession: DialogueSession | null = null;
  private npcDialogueOpen = false;
  private npcWasMet = false;
  private llmAnswer: string | null = null;
  private llmPending = false;
  private llmSource: 'llm' | 'fallback' | null = null;
  private llmNote: string | null = null;
  private llmRequestSeq = 0;
  private readonly unsubLlm: (() => void) | null = null;
  private nearInteriorNpc: InteriorNpcDef | null = null;
  private activeNpcs: readonly BuiltInteriorNpc[] = [];
  private npcElapsed = 0;
  private readonly built = new Map<InteriorId, BuiltInterior>();
  private readonly doorGroup = new THREE.Group();
  private readonly doorTextures: THREE.CanvasTexture[] = [];
  private readonly doorMaterials: THREE.Material[] = [];
  private readonly activeColliders: WorldBox[] = [];

  private currentDef: InteriorDef | null = null;
  private currentSafehouseDef: SafehouseDef | null = null;
  private currentGarageDef: GarageDef | null = null;
  private nearDoorDef: InteriorDef | null = null;
  private nearSafehouseDef: SafehouseDef | null = null;
  private nearGarageDef: GarageDef | null = null;
  private nearGarageInVehicle = false;
  private purchaseGarageDef: GarageDef | null = null;
  private garagePanelOpen = false;
  private sleepFade: { elapsed: number; applied: boolean } | null = null;
  private readonly garageBuilt = new Map<GarageId, BuiltGarage>();
  private readonly garageSigns = new Map<GarageId, { ctx: CanvasRenderingContext2D | null; texture: THREE.CanvasTexture }>();
  private garageRigs: VehicleRig[] = [];
  private nearExit = false;
  private nearCounter = false;
  private nearMachine = false;
  private nearDart = false;
  private nearRange = false;
  /** Schießstand-Scheiben (nur drinnen in Ammu-Neon registriert). */
  private rangeTargets: Array<{
    target: DamageTarget;
    mesh: THREE.Mesh;
    timer: number;
    baseX: number;
    pulse: number;
    unregister: () => void;
  }> = [];
  private rangeScale = 1;
  private rangeQualWarned = false;
  private readonly rangeMenuEl: HTMLDivElement;
  private readonly rangeMenuBtn: HTMLButtonElement;
  /** Laufende Schießstand-Übung (Ziele, Zeit, Trefferquote, Belohnung, Bestzeit). */
  private rangeState: ShootingRangeState | null = null;
  private rangeShotUnsub: (() => void) | null = null;
  private rangeDomKey = '';
  private readonly rangeEl: HTMLDivElement;
  private readonly rangeTitleEl: HTMLDivElement;
  private readonly rangeStatsEl: HTMLDivElement;
  private readonly rangeResultEl: HTMLDivElement;
  private readonly rangeActionsEl: HTMLDivElement;
  private readonly rangeAgainBtn: HTMLButtonElement;
  private nearSafehouseBed = false;
  private nearSafehouseLocker = false;
  private nearSafehouseTv = false;
  private nearSafehouseKitchen = false;
  private nearSafehouseLamp = false;
  private nearSafehouseShower = false;
  private nearSafehouseSink = false;
  private nearSafehouseFridge = false;
  private nearSafehouseWardrobe = false;
  private nearSafehouseKettle = false;
  private nearSafehouseCoffee = false;
  private nearSafehouseDesk = false;
  private lockerMode: 'weapons' | 'outfit' = 'weapons';
  /** Eingebrochen (nicht im Besitz): nur schauen, keine Möbel benutzen. */
  private breakInSafehouse = false;
  /** Nachbar-Ereignis: letzter Spieltag und aktive Hilfe-Aufgabe. */
  private neighborEventDay = 0;
  private festivalDay = 0;
  private neighborHelp: { x: number; z: number; radius: number; reward: number; title: string } | null = null;
  private transition: {
    kind: 'enter' | 'leave';
    targetKind: 'interior' | 'safehouse' | 'garage';
    target: string;
    elapsed: number;
    switched: boolean;
  } | null = null;
  private elapsed = 0;
  private disposed = false;
  private hintText = '';

  // Safehouses: gekaufte Wohnungen, Innenräume, Kaufpanel und Waffenschrank/Deko.
  private readonly safehouseBuilt = new Map<SafehouseId, BuiltSafehouse>();
  private readonly safehouseSigns = new Map<SafehouseId, { ctx: CanvasRenderingContext2D | null; texture: THREE.CanvasTexture }>();
  private purchaseSafehouseDef: SafehouseDef | null = null;
  private lockerPanelOpen = false;
  private unsubscribeSave: (() => void) | null = null;

  // Einrichtung (ab v6.3): Möbelkatalog, Platzieren per Tippen/Ziehen, Drehen per Knopf.
  private furniturePanelOpen = false;
  private furnitureTarget: 'apartment' | 'store' | null = null;
  private selectedFurnitureId: string | null = null;
  private furnitureCanvas: HTMLCanvasElement | null = null;
  private readonly furniturePointerHandlers: Array<{ canvas: HTMLCanvasElement; type: string; fn: EventListener }> = [];
  private furnitureDrag: { id: string; pointerId: number; moved: boolean } | null = null;
  private readonly raycaster = new THREE.Raycaster();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private tvOverlayUntil = 0;

  private readonly furnBtn: HTMLButtonElement;
  private readonly furnEl: HTMLDivElement;
  private readonly furnTitleEl: HTMLDivElement;
  private readonly furnSubEl: HTMLDivElement;
  private readonly furnCashEl: HTMLDivElement;
  private readonly furnLayoutEl: HTMLDivElement;
  private readonly furnCatalogEl: HTMLDivElement;
  private readonly furnMsgEl: HTMLParagraphElement;
  private readonly tvEl: HTMLDivElement;
  private readonly tvHeadEl: HTMLDivElement;
  private readonly tvBodyEl: HTMLDivElement;

  private readonly purchaseEl: HTMLDivElement;
  private readonly purchaseTitleEl: HTMLDivElement;
  private readonly purchaseSubEl: HTMLDivElement;
  private readonly purchaseDescEl: HTMLParagraphElement;
  private readonly purchasePriceEl: HTMLSpanElement;
  private readonly purchaseCashEl: HTMLSpanElement;
  private readonly purchaseMsgEl: HTMLParagraphElement;
  private readonly purchaseBuyBtn: HTMLButtonElement;
  private readonly purchaseBreakBtn: HTMLButtonElement;
  private readonly purchaseCloseBtn: HTMLButtonElement;

  private readonly lockerEl: HTMLDivElement;
  private readonly lockerBodyEl: HTMLDivElement;
  private readonly lockerDecoBtn: HTMLButtonElement;
  private readonly lockerCloseBtn: HTMLButtonElement;
  private readonly lockerMsgEl: HTMLParagraphElement;
  private readonly lockerOutfitsEl: HTMLDivElement;

  private readonly garageEl: HTMLDivElement;
  private readonly garageTitleEl: HTMLDivElement;
  private readonly garageSubEl: HTMLDivElement;
  private readonly garageListEl: HTMLDivElement;
  private readonly garageMsgEl: HTMLParagraphElement;

  private readonly fadeEl: HTMLDivElement;
  private readonly hintEl: HTMLButtonElement;
  private readonly exitBtn: HTMLButtonElement;
  private readonly bannerEl: HTMLDivElement;
  private readonly bannerTitleEl: HTMLDivElement;
  private readonly bannerSubEl: HTMLDivElement;

  constructor(options: InteriorsOptions) {
    this.opts = options;
    this.sfx = new SfxAudio(options.audio);
    this.doorGroup.name = 'InteriorDoors';
    options.worldScene.add(this.doorGroup);

    for (const def of INTERIORS) {
      this.doorTextures.push(this.buildDoor(def));
    }
    options.minimap.setInteriors(
      INTERIORS.map((def) => ({ x: def.doorX, z: def.doorZ, color: def.accent, label: def.shortName })),
    );

    // Überblendung
    this.fadeEl = document.createElement('div');
    this.fadeEl.className = 'wg-interior-fade';
    this.fadeEl.hidden = true;
    options.root.appendChild(this.fadeEl);

    // Hinweis / Aktions-Button (PC: E-Hinweis, Handy: großer Button)
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-interior-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.triggerHintAction();
    });
    options.root.appendChild(this.hintEl);

    // "Verlassen"-Button (drinnen immer sichtbar)
    this.exitBtn = document.createElement('button');
    this.exitBtn.type = 'button';
    this.exitBtn.className = 'wg-interior-exit';
    this.exitBtn.textContent = 'Verlassen';
    this.exitBtn.hidden = true;
    this.exitBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.leave();
    });
    options.root.appendChild(this.exitBtn);

    // Namensbanner drinnen
    this.bannerEl = document.createElement('div');
    this.bannerEl.className = 'wg-interior-banner';
    this.bannerEl.hidden = true;
    this.bannerTitleEl = document.createElement('div');
    this.bannerTitleEl.className = 'wg-interior-banner__title';
    this.bannerSubEl = document.createElement('div');
    this.bannerSubEl.className = 'wg-interior-banner__sub';
    this.bannerEl.append(this.bannerTitleEl, this.bannerSubEl);
    options.root.appendChild(this.bannerEl);

    // Schießstand-Übung (Ammu-Neon): Anzeige für Zeit/Treffer/Quote und Ergebnis.
    this.rangeEl = document.createElement('div');
    this.rangeEl.className = 'wg-range';
    this.rangeEl.hidden = true;
    this.rangeEl.setAttribute('role', 'status');
    this.rangeTitleEl = document.createElement('div');
    this.rangeTitleEl.className = 'wg-range__title';
    this.rangeTitleEl.textContent = 'Schießstand-Übung';
    this.rangeStatsEl = document.createElement('div');
    this.rangeStatsEl.className = 'wg-range__stats';
    this.rangeResultEl = document.createElement('div');
    this.rangeResultEl.className = 'wg-range__result';
    this.rangeActionsEl = document.createElement('div');
    this.rangeActionsEl.className = 'wg-range__actions';
    this.rangeAgainBtn = document.createElement('button');
    this.rangeAgainBtn.type = 'button';
    this.rangeAgainBtn.className = 'wg-range__again';
    this.rangeAgainBtn.textContent = 'Nochmal';
    this.rangeAgainBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.startRangeExercise(this.rangeState?.exercise ?? 'precision');
    });
    this.rangeMenuBtn = document.createElement('button');
    this.rangeMenuBtn.type = 'button';
    this.rangeMenuBtn.className = 'wg-range__menu-btn';
    this.rangeMenuBtn.textContent = 'Übung wählen';
    this.rangeMenuBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.openRangeMenu();
    });
    const rangeCloseBtn = document.createElement('button');
    rangeCloseBtn.type = 'button';
    rangeCloseBtn.className = 'wg-range__close';
    rangeCloseBtn.textContent = 'Schließen';
    rangeCloseBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closeRangePanel();
    });
    this.rangeActionsEl.append(this.rangeAgainBtn, this.rangeMenuBtn, rangeCloseBtn);
    this.rangeMenuEl = document.createElement('div');
    this.rangeMenuEl.className = 'wg-range__menu-list';
    this.rangeMenuEl.hidden = true;
    this.rangeEl.append(this.rangeTitleEl, this.rangeMenuEl, this.rangeStatsEl, this.rangeResultEl, this.rangeActionsEl);
    options.root.appendChild(this.rangeEl);
    // Schüsse zählen, solange die Übung läuft und der Spieler in Ammu-Neon ist.
    this.rangeShotUnsub = options.bus.on('onWeaponFire', ({ weaponId }) => {
      const state = this.rangeState;
      if (!state || state.finished) return;
      if (this.currentDef?.id !== 'ammuNeon') return;
      const meleeSwing = (state.exercise ?? 'precision') === 'melee' && WEAPONS[weaponId]?.kind === 'melee';
      if (!isGun(weaponId) && !meleeSwing) return;
      countRangeShot(state);
      this.updateRangeHud();
    });

    // Dialog-UI für Innenraum-NPCs (gleiches System wie draußen).
    this.npcUi = new NpcDialogueUi(options.root, {
      onChoose: (index) => this.chooseNpcOption(index),
      onEnd: () => this.closeNpcDialogue(true),
      onPromptClick: () => {
        if (this.nearInteriorNpc && !this.npcDialogueOpen) this.openNpcDialogue(this.nearInteriorNpc.id);
      },
      onFreeText: (text) => this.sendNpcFreeText(text),
    });
    if (options.llm) {
      const llm = options.llm;
      this.unsubLlm = llm.subscribe(() => {
        if (this.npcDialogueOpen) this.npcUi.setLlmStatus(llm.getStatus().text);
      });
    }

    // Safehouse- und Garagentore in der Stadt + Schilder.
    for (const def of SAFEHOUSES) this.buildSafehouseDoor(def);
    for (const def of GARAGES) this.buildGarageDoor(def);

    // Kaufpanel an der Wohnungstür (PC: E, Handy: großer Button).
    this.purchaseEl = document.createElement('div');
    this.purchaseEl.className = 'wg-safehouse-panel';
    this.purchaseEl.hidden = true;
    this.purchaseEl.innerHTML = `
      <div class="wg-safehouse-panel__head">
        <div class="wg-safehouse-panel__title"></div>
        <button type="button" class="wg-safehouse-close" aria-label="Schließen">×</button>
      </div>
      <div class="wg-safehouse-panel__sub"></div>
      <p class="wg-safehouse-panel__desc"></p>
      <div class="wg-safehouse-panel__row">
        <span class="wg-safehouse-panel__price"></span>
        <span class="wg-safehouse-panel__cash"></span>
      </div>
      <p class="wg-safehouse-panel__msg"></p>
      <button type="button" class="wg-safehouse-buy">Kaufen</button>
      <button type="button" class="wg-safehouse-break">Tür aufbrechen</button>`;
    options.root.appendChild(this.purchaseEl);
    this.purchaseTitleEl = this.purchaseEl.querySelector<HTMLDivElement>('.wg-safehouse-panel__title')!;
    this.purchaseSubEl = this.purchaseEl.querySelector<HTMLDivElement>('.wg-safehouse-panel__sub')!;
    this.purchaseDescEl = this.purchaseEl.querySelector<HTMLParagraphElement>('.wg-safehouse-panel__desc')!;
    this.purchasePriceEl = this.purchaseEl.querySelector<HTMLSpanElement>('.wg-safehouse-panel__price')!;
    this.purchaseCashEl = this.purchaseEl.querySelector<HTMLSpanElement>('.wg-safehouse-panel__cash')!;
    this.purchaseMsgEl = this.purchaseEl.querySelector<HTMLParagraphElement>('.wg-safehouse-panel__msg')!;
    this.purchaseBuyBtn = this.purchaseEl.querySelector<HTMLButtonElement>('.wg-safehouse-buy')!;
    this.purchaseBreakBtn = this.purchaseEl.querySelector<HTMLButtonElement>('.wg-safehouse-break')!;
    this.purchaseCloseBtn = this.purchaseEl.querySelector<HTMLButtonElement>('.wg-safehouse-close')!;
    this.purchaseBreakBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.breakIntoSafehouse();
    });
    this.purchaseCloseBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closePurchasePanel();
    });
    this.purchaseBuyBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.purchaseGarageDef) this.buyPurchaseGarage();
      else this.buyPurchaseSafehouse();
    });

    // Waffenschrank / Deko im Safehouse.
    this.lockerEl = document.createElement('div');
    this.lockerEl.className = 'wg-safehouse-panel wg-safehouse-locker';
    this.lockerEl.hidden = true;
          this.lockerEl.innerHTML = `
      <div class="wg-safehouse-panel__head">
        <div class="wg-safehouse-panel__title">Waffenschrank</div>
        <button type="button" class="wg-safehouse-close" aria-label="Schließen">×</button>
      </div>
      <div class="wg-safehouse-panel__sub">Waffe wählen oder Deko wechseln</div>
      <div class="wg-safehouse-weapons"></div>
      <div class="wg-safehouse-outfits"></div>
      <button type="button" class="wg-safehouse-armory">Waffenkammer öffnen (anbauen, ausrüsten, verkaufen)</button>
      <button type="button" class="wg-safehouse-deco">Deko wechseln</button>
      <p class="wg-safehouse-panel__msg"></p>`;
    options.root.appendChild(this.lockerEl);
    this.lockerBodyEl = this.lockerEl.querySelector<HTMLDivElement>('.wg-safehouse-weapons')!;
    this.lockerOutfitsEl = this.lockerEl.querySelector<HTMLDivElement>('.wg-safehouse-outfits')!;
    this.lockerDecoBtn = this.lockerEl.querySelector<HTMLButtonElement>('.wg-safehouse-deco')!;
    this.lockerCloseBtn = this.lockerEl.querySelector<HTMLButtonElement>('.wg-safehouse-close')!;
    this.lockerMsgEl = this.lockerEl.querySelector<HTMLParagraphElement>('.wg-safehouse-panel__msg')!;
    this.lockerEl.querySelector<HTMLButtonElement>('.wg-safehouse-armory')?.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.opts.openArmory?.();
    });
    this.lockerCloseBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closeLockerPanel();
    });
    this.lockerDecoBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.cycleSafehouseDeco();
    });

    // Garagen-Verwaltung (v3.2): eingelagerte Fahrzeuge heraus holen/verkaufen.
    this.garageEl = document.createElement('div');
    this.garageEl.className = 'wg-safehouse-panel wg-garage-panel';
    this.garageEl.hidden = true;
    this.garageEl.innerHTML = `
      <div class="wg-safehouse-panel__head">
        <div class="wg-safehouse-panel__title">Garage</div>
        <button type="button" class="wg-safehouse-close" aria-label="Schließen">×</button>
      </div>
      <div class="wg-safehouse-panel__sub"></div>
      <div class="wg-garage-list"></div>
      <p class="wg-safehouse-panel__msg"></p>`;
    options.root.appendChild(this.garageEl);
    this.garageTitleEl = this.garageEl.querySelector<HTMLDivElement>('.wg-safehouse-panel__title')!;
    this.garageSubEl = this.garageEl.querySelector<HTMLDivElement>('.wg-safehouse-panel__sub')!;
    this.garageListEl = this.garageEl.querySelector<HTMLDivElement>('.wg-garage-list')!;
    this.garageMsgEl = this.garageEl.querySelector<HTMLParagraphElement>('.wg-safehouse-panel__msg')!;
    this.garageEl.querySelector<HTMLButtonElement>('.wg-safehouse-close')!.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closeGaragePanel();
    });

    // Einrichten-Knopf (in der Wohnung sichtbar) + Möbelkatalog-Panel.
    this.furnBtn = document.createElement('button');
    this.furnBtn.type = 'button';
    this.furnBtn.className = 'wg-furniture-open';
    this.furnBtn.textContent = 'Einrichten';
    this.furnBtn.hidden = true;
    this.furnBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!this.currentSafehouseDef) return;
      if (this.furniturePanelOpen) this.closeFurniturePanel();
      else this.openFurniturePanel('apartment');
    });
    options.root.appendChild(this.furnBtn);

    this.furnEl = document.createElement('div');
    this.furnEl.className = 'wg-safehouse-panel wg-furniture-panel';
    this.furnEl.hidden = true;
    this.furnEl.innerHTML = `
      <div class="wg-safehouse-panel__head">
        <div class="wg-safehouse-panel__title">Einrichten</div>
        <button type="button" class="wg-safehouse-close" aria-label="Schließen">×</button>
      </div>
      <div class="wg-furniture-sub"></div>
      <div class="wg-furniture-cash"></div>
      <div class="wg-furniture-layout"></div>
      <div class="wg-furniture-catalog-title">Möbelkatalog</div>
      <div class="wg-furniture-catalog"></div>
      <p class="wg-safehouse-panel__msg wg-furniture-msg"></p>`;
    options.root.appendChild(this.furnEl);
    this.furnTitleEl = this.furnEl.querySelector<HTMLDivElement>('.wg-safehouse-panel__title')!;
    this.furnSubEl = this.furnEl.querySelector<HTMLDivElement>('.wg-furniture-sub')!;
    this.furnCashEl = this.furnEl.querySelector<HTMLDivElement>('.wg-furniture-cash')!;
    this.furnLayoutEl = this.furnEl.querySelector<HTMLDivElement>('.wg-furniture-layout')!;
    this.furnCatalogEl = this.furnEl.querySelector<HTMLDivElement>('.wg-furniture-catalog')!;
    this.furnMsgEl = this.furnEl.querySelector<HTMLParagraphElement>('.wg-furniture-msg')!;
    this.furnEl.querySelector<HTMLButtonElement>('.wg-safehouse-close')!.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closeFurniturePanel();
    });

    // Fernseh-Nachrichten (kurze Szene, Hinweis auf die Fahndung).
    this.tvEl = document.createElement('div');
    this.tvEl.className = 'wg-furniture-tv';
    this.tvEl.hidden = true;
    this.tvEl.innerHTML = `
      <div class="wg-furniture-tv__head">Neon Bay Nachrichten</div>
      <div class="wg-furniture-tv__title"></div>
      <div class="wg-furniture-tv__body"></div>`;
    options.root.appendChild(this.tvEl);
    this.tvHeadEl = this.tvEl.querySelector<HTMLDivElement>('.wg-furniture-tv__title')!;
    this.tvBodyEl = this.tvEl.querySelector<HTMLDivElement>('.wg-furniture-tv__body')!;

    window.addEventListener('keydown', this.handleSafehouseKeyDown);
    this.unsubscribeSave = options.save.subscribe(() => this.refreshSafehouseUi());
    this.refreshSafehouseUi();
  }

  get isInside(): boolean {
    return this.session.isInside || this.currentSafehouseDef !== null || this.currentGarageDef !== null;
  }

  /** Panel (Kauf, Waffenschrank, Garage, Laden, Autohaus) ist offen. */
  get isPanelOpen(): boolean {
    return (
      this.purchaseSafehouseDef !== null ||
      this.purchaseGarageDef !== null ||
      this.lockerPanelOpen ||
      this.furniturePanelOpen ||
      this.isPanelOpenInternal()
    );
  }

  /** Gerade mit einer Tür, Wohnung, Garage, einem Innenraum oder Panel beschäftigt (blockt E-Aktionen wie Missionen). */
  get isBusy(): boolean {
    return (
      this.nearDoorDef !== null ||
      this.nearSafehouseDef !== null ||
      this.nearGarageDef !== null ||
      this.isInside ||
      this.isPanelOpen
    );
  }

  get nearSafehouse(): SafehouseDef | null {
    return this.nearSafehouseDef;
  }

  /** Nächste Garagentür in Reichweite (null = keine). */
  get nearGarage(): GarageDef | null {
    return this.nearGarageDef;
  }

  get insideId(): InteriorId | null {
    return this.session.insideId;
  }

  /** Aktive Innenraum-Szene (Gebäude, Wohnung oder Garage; null, solange der Spieler draußen ist). */
  get activeScene(): THREE.Scene | null {
    if (this.currentSafehouseDef) {
      return this.safehouseBuilt.get(this.currentSafehouseDef.id)?.scene ?? null;
    }
    if (this.currentGarageDef) {
      return this.garageBuilt.get(this.currentGarageDef.id)?.scene ?? null;
    }
    if (!this.currentDef) return null;
    return this.built.get(this.currentDef.id)?.scene ?? null;
  }

  /** Kollisionsboxen des aktiven Innenraums (leer draußen). */
  get colliders(): readonly WorldBox[] {
    return this.activeColliders;
  }

  /** Gebäude, dessen Tür gerade in Reichweite ist (für andere E-Aktionen). */
  get nearDoor(): InteriorDef | null {
    return this.nearDoorDef;
  }

  get isTransitioning(): boolean {
    return this.transition !== null;
  }

  /** Ein Innenraum-NPC-Gespräch ist offen (blockt Pause/E). */
  get isDialogueOpen(): boolean {
    return this.npcDialogueOpen;
  }

  // ------------------------------------------------------------ Innenraum-NPC-Dialoge

  openNpcDialogue(id: string): boolean {
    if (this.disposed || this.npcDialogueOpen || !this.currentDef) return false;
    const npc = getInteriorNpcById(id);
    if (!npc || npc.interior !== this.currentDef.id) return false;
    this.npcSession = startDialogue(npc);
    this.npcWasMet = this.opts.save.state.npcs.met.includes(id);
    this.opts.save.markNpcMet(id);
    this.npcDialogueOpen = true;
    this.nearInteriorNpc = npc;
    this.llmRequestSeq += 1;
    this.llmAnswer = null;
    this.llmPending = false;
    this.llmSource = null;
    this.llmNote = null;
    this.opts.llm?.resetConversation(id);
    this.opts.llm?.onDialogueOpen();
    this.opts.playNpcVoice?.(npc);
    this.npcUi.setPrompt(null, this.isTouchUi());
    this.hideHint();
    this.opts.onDialogueChange?.(true);
    this.renderNpcSession();
    return true;
  }

  private chooseNpcOption(index: number): void {
    if (!this.npcDialogueOpen || !this.npcSession) return;
    const npc = getInteriorNpcById(this.npcSession.npcId);
    if (!npc) return;
    const next = chooseDialogueOption(npc, this.npcSession, index);
    if (next === this.npcSession || next.nodeId === this.npcSession.nodeId) return;
    this.llmRequestSeq += 1;
    this.llmAnswer = null;
    this.llmPending = false;
    this.llmSource = null;
    this.llmNote = null;
    this.npcSession = next;
    this.renderNpcSession();
  }

  /** Freie Antwort im KI-Modus; bei Timeout/Fehler kommt der feste Satz des Knotens. */
  private sendNpcFreeText(text: string): void {
    if (!this.npcDialogueOpen || !this.npcSession) return;
    const llm = this.opts.llm;
    const npc = getInteriorNpcById(this.npcSession.npcId);
    if (!llm || !npc) return;
    const node = currentDialogueNode(npc, this.npcSession);
    const fallbackText = node?.text ?? '';
    const seq = this.llmRequestSeq + 1;
    this.llmRequestSeq = seq;
    this.llmPending = true;
    this.llmAnswer = null;
    this.llmSource = null;
    this.llmNote = null;
    this.renderNpcSession();
    const ctx = {
      npcName: npc.name,
      role: npc.role,
      district: npc.district,
      bio: npc.bio,
      locationLabel: npc.district,
      hours: this.opts.getHours?.() ?? this.opts.save.state.time.hours,
      wantedLevel: this.opts.getWantedLevel?.() ?? this.opts.save.state.wanted.level,
    };
    void llm.reply(npc.id, ctx, text, fallbackText).then(({ result, note }) => {
      if (seq !== this.llmRequestSeq || !this.npcDialogueOpen || !this.npcSession || this.npcSession.npcId !== npc.id) return;
      this.llmPending = false;
      this.llmAnswer = result.text;
      this.llmSource = result.source;
      this.llmNote = note || null;
      this.renderNpcSession();
    });
  }

  private renderNpcSession(): void {
    if (!this.npcSession) return;
    const npc = getInteriorNpcById(this.npcSession.npcId);
    if (!npc) return;
    const node = currentDialogueNode(npc, this.npcSession);
    if (!node) return;
    const gift = currentDialogueGift(npc, this.npcSession);
    const already = gift !== null && this.opts.save.hasNpcGift(npc.id);
    if (gift && !already) {
      this.opts.save.markNpcGift(npc.id);
      this.opts.save.save('auto');
      this.opts.bus.emit('onNotification', {
        text: `Tipp von ${npc.name}: ${gift.title}`,
        tone: 'success',
        durationMs: 4200,
      });
    }
    const llmStatus = this.opts.llm?.getStatus() ?? null;
    this.npcUi.render({
      npc,
      node,
      nodeId: this.npcSession.nodeId,
      met: this.npcWasMet,
      gift,
      giftAlreadyTaken: already,
      llmEnabled: llmStatus?.enabled === true,
      llmStatusText: llmStatus?.text ?? '',
      llmPending: this.llmPending,
      llmAnswer: this.llmAnswer,
      llmSource: this.llmSource,
      llmNote: this.llmNote,
    });
  }

  /** Schließt das Innenraum-Gespräch (Beenden, ESC, Verlassen oder Pause). */
  closeNpcDialogue(markCompleted: boolean): void {
    if (!this.npcDialogueOpen) return;
    const npcId = this.npcSession?.npcId ?? null;
    this.llmRequestSeq += 1;
    this.llmPending = false;
    this.llmAnswer = null;
    this.llmSource = null;
    this.llmNote = null;
    this.npcDialogueOpen = false;
    this.npcSession = null;
    this.npcUi.close();
    if (markCompleted && npcId) {
      const changed = this.opts.save.markNpcCompleted(npcId);
      this.opts.save.save('auto');
      if (changed) {
        this.opts.bus.emit('onNotification', {
          text: 'Gespräch gespeichert.',
          tone: 'info',
          durationMs: 1600,
        });
      }
    }
    this.opts.onDialogueChange?.(false);
  }

  /** Idle-Animation, Nicken und Blick zum Spieler für die NPCs im aktiven Raum. */
  private updateNpcActors(step: number, playerX: number, playerZ: number): void {
    this.npcElapsed += step;
    const talkingId = this.npcDialogueOpen ? this.npcSession?.npcId ?? null : null;
    for (const actor of this.activeNpcs) {
      actor.phase += step * 2.2;
      const dx = playerX - actor.def.x;
      const dz = playerZ - actor.def.z;
      const dist = Math.hypot(dx, dz);
      const talking = talkingId === actor.def.id;
      let target = actor.def.facing;
      if (talking || dist <= INTERIOR_NPC_LOOK_RANGE) target = Math.atan2(dx, dz);
      let diff = target - actor.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      actor.heading += diff * (1 - Math.exp(-step * (talking ? 10 : 5)));
      actor.group.rotation.y = actor.heading;
      const t = actor.phase;
      const lively = talking || dist <= INTERIOR_NPC_LOOK_RANGE ? 1 : 0.45;
      const bob = Math.sin(t * 0.9) * 0.008 * lively;
      const nod = Math.sin(t * 2.6) * 0.04 * lively;
      const sway = Math.sin(t * 1.4) * 0.02 * lively;
      actor.pivot.position.y = bob;
      actor.pivot.rotation.x = nod + (actor.def.pose === 'attend' ? 0.05 : 0);
      actor.pivot.rotation.z = sway;
    }
  }

  /** Minimap-/HUD-Pose: drinnen bleibt der Spieler auf der Minimap an der Tür stehen. */
  getDisplayPose(x: number, z: number, heading: number, out: { x: number; z: number; heading: number }): void {
    if (this.currentSafehouseDef) {
      out.x = this.currentSafehouseDef.doorX;
      out.z = this.currentSafehouseDef.doorZ;
      out.heading = heading;
    } else if (this.currentGarageDef) {
      out.x = this.currentGarageDef.doorX;
      out.z = this.currentGarageDef.doorZ;
      out.heading = heading;
    } else if (this.currentDef) {
      out.x = this.currentDef.doorX;
      out.z = this.currentDef.doorZ;
      out.heading = heading;
    } else {
      out.x = x;
      out.z = z;
      out.heading = heading;
    }
  }

  /** Betreten (nur zu Fuß, nicht im Fahrzeug). */
  enter(id: InteriorId): boolean {
    if (this.disposed || this.transition || this.isInside) return false;
    if (this.opts.vehicles.active) return false;
    const def = INTERIOR_BY_ID[id];
    if (!def) return false;
    this.transition = { kind: 'enter', targetKind: 'interior', target: id, elapsed: 0, switched: false };
    this.nearDoorDef = null;
    this.nearSafehouseDef = null;
    this.closePurchasePanel();
    this.hideHint();
    return true;
  }

  /** Wohnung betreten (nur wenn gekauft, zu Fuß). */
  enterSafehouse(id: SafehouseId): boolean {
    if (this.disposed || this.transition) return false;
    if (this.opts.vehicles.active) return false;
    const def = SAFEHOUSES.find((entry) => entry.id === id);
    if (!def) return false;
    const check = evaluateSafehouseEnter(id, {
      owned: this.opts.save.state.safehouses.owned,
      inside: this.isInside,
    });
    if (!check.ok) return false;
    this.transition = { kind: 'enter', targetKind: 'safehouse', target: id, elapsed: 0, switched: false };
    this.nearDoorDef = null;
    this.nearSafehouseDef = null;
    this.closePurchasePanel();
    this.hideHint();
    return true;
  }

  /** Garage betreten (nur wenn gekauft, zu Fuß). */
  enterGarage(id: GarageId): boolean {
    if (this.disposed || this.transition || this.isInside) return false;
    if (this.opts.vehicles.active) return false;
    const def = GARAGE_BY_ID[id];
    if (!def) return false;
    if (!this.opts.save.ownsGarage(id)) return false;
    this.transition = { kind: 'enter', targetKind: 'garage', target: id, elapsed: 0, switched: false };
    this.nearDoorDef = null;
    this.nearSafehouseDef = null;
    this.nearGarageDef = null;
    this.closePurchasePanel();
    this.hideHint();
    return true;
  }

  /** Verlassen (Gebäude, Wohnung oder Garage). */
  leave(): boolean {
    if (this.disposed || this.transition || !this.isInside) return false;
    if (this.currentGarageDef) {
      this.transition = {
        kind: 'leave',
        targetKind: 'garage',
        target: this.currentGarageDef.id,
        elapsed: 0,
        switched: false,
      };
      this.hideHint();
      return true;
    }
    if (this.currentSafehouseDef) {
      this.transition = {
        kind: 'leave',
        targetKind: 'safehouse',
        target: this.currentSafehouseDef.id,
        elapsed: 0,
        switched: false,
      };
      this.hideHint();
      return true;
    }
    if (!this.currentDef) return false;
    this.transition = { kind: 'leave', targetKind: 'interior', target: this.currentDef.id, elapsed: 0, switched: false };
    this.hideHint();
    return true;
  }

  /** Sofort verlassen ohne Überblendung (Neustart / Spielstand laden). */
  forceLeave(): void {
    this.opts.minigames?.close();
    this.opts.appearance?.closePanel();
    this.closePurchasePanel();
    this.closeLockerPanel();
    this.closeGaragePanel();
    this.closeFurniturePanel();
    this.detachFurniturePointerHandlers();
    this.tvEl.hidden = true;
    this.sleepFade = null;
    if (this.currentGarageDef) {
      this.performLeaveGarage(this.currentGarageDef, false);
      this.transition = null;
      this.fadeEl.hidden = true;
      return;
    }
    if (this.currentSafehouseDef) {
      this.performLeaveSafehouse(this.currentSafehouseDef, false);
      this.transition = null;
      this.fadeEl.hidden = true;
      return;
    }
    if (!this.session.isInside) {
      this.transition = null;
      this.fadeEl.hidden = true;
      return;
    }
    const def = this.currentDef;
    if (def) this.performLeave(def, false);
    this.transition = null;
    this.fadeEl.hidden = true;
  }

  update(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.1);
    this.elapsed += step;

    // Türen pulsieren dezent.
    const pulse = 1 + Math.sin(this.elapsed * 2.4) * 0.04;
    this.doorGroup.children.forEach((group, index) => {
      const ring = group.getObjectByName('DoorRing');
      if (ring) ring.scale.set(pulse + (index % 3) * 0.015, 1, pulse + (index % 3) * 0.015);
    });

    if (this.sleepFade) {
      this.updateSleepFade(step);
      return;
    }

    if (this.transition) {
      this.updateTransition(step);
      return;
    }

    if (this.currentGarageDef) {
      this.updateInsideGarage(step);
    } else if (this.currentSafehouseDef) {
      this.updateInsideSafehouse(step);
    } else if (this.session.isInside) {
      this.updateInside(step);
    } else {
      this.updateOutside(step);
    }
  }

  // ------------------------------------------------------------ Außen

  private updateOutside(_step: number): void {
    // Neustart/Save-Laden kann den Spieler aus einem Innenraum holen.
    if ((this.currentDef || this.currentSafehouseDef || this.currentGarageDef) && !this.isInside) this.restoreWorldRig();

    const touch = this.isTouchUi();
    this.hintEl.classList.toggle('is-touch', touch);
    this.exitBtn.classList.toggle('is-touch', touch);
    this.nearExit = false;
    this.nearCounter = false;

    // Mit Fahrzeug: an einer eigenen Garage einlagern (v3.2).
    const activeVehicle = this.opts.vehicles.active;
    if (activeVehicle) {
      this.nearDoorDef = null;
      this.nearSafehouseDef = null;
      if (this.purchaseSafehouseDef || this.purchaseGarageDef) this.closePurchasePanel();
      const vp = activeVehicle.physics;
      const nearGarage = vp.destroyed ? null : findNearbyGarage(vp.x, vp.z, 5.5);
      this.nearGarageDef = nearGarage;
      this.nearGarageInVehicle = nearGarage !== null;
      if (!nearGarage) {
        this.hideHint();
        return;
      }
      const owned = this.opts.save.ownsGarage(nearGarage.id);
      if (owned) {
        this.showHint(
          touch
            ? `${nearGarage.name}: Fahrzeug einlagern`
            : `E: Fahrzeug in ${nearGarage.name} einlagern`,
        );
        if (this.opts.input.wasPressed('interact') && !this.isPanelOpenInternal()) {
          this.storeActiveVehicle(nearGarage);
        }
      } else {
        this.showHint(`${nearGarage.name} · ${nearGarage.price} $ (zu Fuß kaufen)`);
      }
      return;
    }
    this.nearGarageInVehicle = false;

    let near: InteriorDef | null = null;
    let nearSafehouse: SafehouseDef | null = null;
    if (!this.opts.player.controller.dead) {
      const pos = this.opts.player.controller.position;
      near = findNearbyDoor(pos.x, pos.z);
      nearSafehouse = findNearbySafehouse(pos.x, pos.z);
    }
    const pos = this.opts.player.controller.position;

    // Kaufpanel schließen, wenn der Spieler weggeht.
    if (this.purchaseSafehouseDef) {
      const active = this.purchaseSafehouseDef;
      const stillNear =
        nearSafehouse?.id === active.id &&
        Math.hypot(pos.x - active.doorX, pos.z - active.doorZ) <= active.radius + 1.5;
      if (!stillNear) this.closePurchasePanel();
    }
    if (this.purchaseGarageDef) {
      const active = this.purchaseGarageDef;
      const stillNear = Math.hypot(pos.x - active.doorX, pos.z - active.doorZ) <= active.radius + 1.5;
      if (!stillNear) this.closePurchasePanel();
    }

    // Nächste Tür gewinnt (Gebäude, Wohnung oder Garage).
    const doorDist = near ? Math.hypot(near.doorX - pos.x, near.doorZ - pos.z) : Infinity;
    const safeDist = nearSafehouse ? Math.hypot(nearSafehouse.doorX - pos.x, nearSafehouse.doorZ - pos.z) : Infinity;
    const garageCand = findNearbyGarage(pos.x, pos.z);
    const garageDist = garageCand ? Math.hypot(garageCand.doorX - pos.x, garageCand.doorZ - pos.z) : Infinity;
    let chosen: 'door' | 'safehouse' | 'garage' | null = null;
    let bestDist = Infinity;
    if (near && doorDist <= bestDist) {
      bestDist = doorDist;
      chosen = 'door';
    }
    if (nearSafehouse && safeDist < bestDist) {
      bestDist = safeDist;
      chosen = 'safehouse';
    }
    if (garageCand && garageDist < bestDist) {
      bestDist = garageDist;
      chosen = 'garage';
    }
    this.nearDoorDef = chosen === 'door' ? near : null;
    this.nearSafehouseDef = chosen === 'safehouse' ? nearSafehouse : null;
    this.nearGarageDef = chosen === 'garage' ? garageCand : null;

    if (near && chosen === 'door') {
      this.showHint(touch ? `${near.name} betreten` : `E: ${near.name} betreten`);
      if (this.opts.input.wasPressed('interact') && !this.isPanelOpenInternal()) {
        this.enter(near.id);
      }
      return;
    }

    if (nearSafehouse && chosen === 'safehouse') {
      const owned = this.opts.save.ownsSafehouse(nearSafehouse.id);
      if (this.purchaseSafehouseDef) {
        this.hideHint();
        if (this.opts.input.wasPressed('interact')) this.buyPurchaseSafehouse();
        return;
      }
      if (owned) {
        this.updateNeighborAtDoor(nearSafehouse, pos);
        this.showHint(touch ? `${nearSafehouse.name} betreten` : `E: ${nearSafehouse.name} betreten`);
        if (this.opts.input.wasPressed('interact') && !this.isPanelOpenInternal()) {
          this.enterSafehouse(nearSafehouse.id);
        }
      } else {
        this.showHint(
          touch
            ? `${nearSafehouse.name} · ${nearSafehouse.price} $`
            : `E: ${nearSafehouse.name} · ${nearSafehouse.price} $ kaufen`,
        );
        if (this.opts.input.wasPressed('interact') && !this.isPanelOpenInternal()) {
          this.openPurchasePanel(nearSafehouse);
        }
      }
      return;
    }

    if (garageCand && chosen === 'garage') {
      const owned = this.opts.save.ownsGarage(garageCand.id);
      if (this.purchaseGarageDef) {
        this.hideHint();
        if (this.opts.input.wasPressed('interact')) this.buyPurchaseGarage();
        return;
      }
      if (owned) {
        this.showHint(touch ? `${garageCand.name} betreten` : `E: ${garageCand.name} betreten`);
        if (this.opts.input.wasPressed('interact') && !this.isPanelOpenInternal()) {
          this.enterGarage(garageCand.id);
        }
      } else {
        this.showHint(
          touch
            ? `${garageCand.name} · ${garageCand.price} $`
            : `E: ${garageCand.name} · ${garageCand.price} $ kaufen`,
        );
        if (this.opts.input.wasPressed('interact') && !this.isPanelOpenInternal()) {
          this.openGaragePurchasePanel(garageCand);
        }
      }
      return;
    }

    this.hideHint();
  }

  // ------------------------------------------------------------ Innen

  private updateInside(step: number): void {
    const def = this.currentDef;
    if (!def) return;
    const built = this.built.get(def.id);
    if (!built) return;
    const pos = this.opts.player.controller.position;
    const spawn = interiorSpawn(def);
    const touch = this.isTouchUi();
    this.activeNpcs = built.npcs;
    this.updateNpcActors(step, pos.x, pos.z);
    // Zusatzgäste: leichtes Wiegen und Drehen, damit der Laden lebendig wirkt.
    for (const guest of built.guests) {
      guest.pivot.position.y = Math.abs(Math.sin(this.elapsed * 1.6 + guest.phase)) * 0.025;
      guest.group.rotation.y = guest.baseFacing + Math.sin(this.elapsed * 0.45 + guest.phase) * 0.5;
      guest.group.position.x = guest.baseX + Math.sin(this.elapsed * 0.3 + guest.phase) * 0.18;
      guest.group.position.z = guest.baseZ + Math.cos(this.elapsed * 0.26 + guest.phase) * 0.12;
    }

    // Offenes Innenraum-Gespräch: nur Beenden/ESC, keine Theke/Tür/NPC-Trigger.
    if (this.npcDialogueOpen) {
      if (this.opts.isPaused?.() === true) {
        this.closeNpcDialogue(false);
      } else {
        this.nearExit = false;
        this.nearCounter = false;
        this.hideHint();
        this.exitBtn.classList.toggle('is-touch', touch);
        if (!this.exitBtn.hidden) this.exitBtn.hidden = true;
        return;
      }
    }

    this.nearExit = Math.hypot(pos.x - spawn.x, pos.z - spawn.z) <= 1.75;
    this.nearCounter = Math.hypot(pos.x, pos.z - built.counterFrontZ) <= 2.5;
    this.nearMachine = built.machine !== undefined && Math.hypot(pos.x - built.machine.x, pos.z - built.machine.z) <= 1.7;
    this.nearDart = built.dartSpot !== undefined && Math.hypot(pos.x - built.dartSpot.x, pos.z - built.dartSpot.z) <= 1.9;
    this.nearRange =
      def.id === 'ammuNeon' &&
      built.range !== undefined &&
      Math.hypot(pos.x + 5.2, pos.z + 2.8) <= 2.3;
    this.updateRangeTargets(step);
    if (this.rangeState && !this.rangeState.finished) {
      updateShootingRange(this.rangeState, step);
      if (this.rangeState.finished) this.finishRangeExercise();
      else this.updateRangeHud();
    }

    const panelOpen = this.isPanelOpenInternal();
    this.exitBtn.classList.toggle('is-touch', touch);
    if (this.exitBtn.hidden !== panelOpen) this.exitBtn.hidden = panelOpen;
    const hasCounter =
      def.shopId !== undefined ||
      def.autohaus === true ||
      def.flightSchool === true ||
      def.minigame !== undefined ||
      def.appearanceShop !== undefined ||
      def.furnitureStore === true ||
      def.bankBranch === true;

    if (!panelOpen) {
      // NPC-Dialog nur, wenn weder Theke noch Ausgang gerade E brauchen.
      const npcBlocked = this.nearCounter || this.nearExit || this.nearMachine || this.nearDart || this.nearRange || this.opts.flightSchool?.isPanelOpen === true;
      const nearNpc =
        !npcBlocked
          ? findNearestInteriorNpc(def.id, pos.x, pos.z, INTERIOR_NPC_TALK_RANGE)
          : null;
      this.nearInteriorNpc = nearNpc ? nearNpc.npc : null;
      this.npcUi.setPrompt(this.nearInteriorNpc, touch);
      if (this.nearCounter && hasCounter) {
        const label = def.minigame
          ? touch
            ? `${def.name} spielen`
            : `E: ${def.name} spielen`
          : def.autohaus
          ? touch
            ? 'Laden öffnen'
            : 'E: Laden öffnen (Autos kaufen/verkaufen)'
          : def.flightSchool
            ? touch
              ? 'Flughafen öffnen'
              : 'E: Flughafen (Flugschule, Hangar, Herausforderungen)'
            : def.bankBranch
            ? touch
              ? 'Bankschalter'
              : 'E: Bankschalter (Konten, Kredit, Immobilien)'
            : def.furnitureStore
            ? touch
              ? 'Möbelkatalog'
              : 'E: Möbelkatalog (Möbel für deine Wohnung bestellen)'
            : def.appearanceShop === 'clothing'
              ? touch
                ? 'Kleidung ansehen'
                : 'E: Kleidung ansehen (Oberteile, Hosen, Schuhe, Jacken, Hüte)'
              : def.appearanceShop === 'barber'
                ? touch
                  ? 'Friseur'
                  : 'E: Friseur (Haarschnitte & Haarfarben)'
                : touch
                  ? 'Theke'
                  : 'E: Theke (Waffen, Munition, Upgrades, Ausrüstung)';
        this.showHint(label);
      } else if (this.nearDart) {
        this.showHint(touch ? 'Darts spielen' : 'E: Darts spielen (Dart & Anker)');
      } else if (this.nearMachine) {
        this.showHint(touch ? `Munitionsautomat (${AMMO_MACHINE_PRICE} $)` : `E: Munitionsautomat (+1 Magazin, ${AMMO_MACHINE_PRICE} $)`);
      } else if (this.nearRange) {
        const active = this.rangeState !== null && !this.rangeState.finished;
        this.showHint(
          active
            ? touch
              ? 'Übung abbrechen'
              : 'E: Übung abbrechen'
            : touch
              ? 'Schießstand (5 Übungen: Präzision, Tempo, Bewegung, Durchschlag, Nahkampf)'
              : 'E: Schießstand (5 Übungen mit Bestzeiten)',
        );
      } else if (this.nearExit) {
        this.showHint(touch ? 'Verlassen' : 'E: Verlassen');
      } else {
        this.hideHint();
      }
      if (this.opts.input.wasPressed('interact')) {
        if (this.nearCounter && hasCounter) {
          this.openCounter(def);
        } else if (this.nearDart) {
          this.opts.minigames?.open('darts');
        } else if (this.nearMachine) {
          this.buyAmmoMachine();
        } else if (this.nearRange) {
          if (this.rangeState && !this.rangeState.finished) this.abortRangeExercise();
          else this.openRangeMenu();
        } else if (this.nearExit) {
          this.leave();
        } else if (this.nearInteriorNpc) {
          this.openNpcDialogue(this.nearInteriorNpc.id);
        }
      }
      return;
    }

    // Panel offen: NPC-Hinweis aus, E wählt im Autohaus die markierte Aktion (Läden machen das selbst).
    this.nearInteriorNpc = null;
    this.npcUi.setPrompt(null, touch);
    this.hideHint();
    if (this.opts.autohaus.isPanelOpen && this.opts.input.wasPressed('interact')) {
      this.opts.autohaus.activateSelected();
    }
  }

  private openCounter(def: InteriorDef): void {
    if (def.bankBranch) {
      this.opts.onBankCounter?.();
      return;
    }
    if (def.furnitureStore) {
      this.openFurniturePanel('store');
      return;
    }
    if (def.minigame) {
      this.opts.minigames?.open(def.minigame);
      return;
    }
    if (def.shopId) {
      this.opts.shops.openShop(def.shopId, def.name);
      return;
    }
    if (def.appearanceShop) {
      this.opts.appearance?.openShop(def.appearanceShop, def.name);
      return;
    }
    if (def.autohaus) this.opts.autohaus.openPanel();
    if (def.flightSchool) this.opts.flightSchool?.openPanel();
  }

  /** Munitionsautomat (Ammu-Neon): 1 Magazin für die Waffe in der Hand. */
  private buyAmmoMachine(): void {
    const controller = this.opts.player.controller;
    const combat = this.opts.player.combat;
    if (controller.cash < AMMO_MACHINE_PRICE) {
      this.opts.bus.emit('onNotification', { text: 'Zu wenig Geld für den Munitionsautomaten', tone: 'warning', durationMs: 1800 });
      return;
    }
    if (!combat.refillMagazine()) {
      this.opts.bus.emit('onNotification', { text: 'Munition ist voll oder keine Schusswaffe in der Hand', tone: 'info', durationMs: 1800 });
      return;
    }
    controller.addCash(-AMMO_MACHINE_PRICE);
    this.opts.save.updatePlayer({ cash: controller.cash });
    const ws = combat.getAmmo(combat.weaponId);
    this.opts.save.setWeaponSlot(combat.weaponId, ws.magazine, ws.reserve);
    this.opts.bus.emit('onCashTransaction', { label: 'Munitionsautomat', amount: -AMMO_MACHINE_PRICE, kind: 'purchase' });
    this.opts.bus.emit('onNotification', { text: `Munition nachgefüllt (${AMMO_MACHINE_PRICE} $)`, tone: 'success', durationMs: 1800 });
    this.sfx.playCheckout();
    this.opts.save.save('manual');
  }

  /** Schießstand-Scheiben als Ziele registrieren (nur im Raum). */
  private registerRangeTargets(built: BuiltInterior): void {
    this.unregisterRangeTargets();
    if (!built.range) return;
    for (const entry of built.range) {
      const target: DamageTarget = {
        id: `ammu_${entry.def.id}`,
        kind: 'prop',
        health: 40,
        maxHealth: 40,
        alive: true,
        center: new THREE.Vector3(entry.def.x, entry.def.y, entry.def.z),
        radius: 0.52,
        onDamage: () => {
          const slot = this.rangeTargets.find((r) => r.target === target);
          if (!slot) return;
          const state = this.rangeState;
          const active = state !== null && !state.finished && this.currentDef?.id === 'ammuNeon';
          if (active) {
            const combat = this.opts.player.combat;
            const weaponId = combat.weaponId;
            const weapon = WEAPONS[weaponId];
            const penetration = effectivePenetration(weapon, combat.getLoadout());
            const exerciseId = state.exercise ?? 'precision';
            if (!rangeHitQualifies(exerciseId, { kind: weapon.kind, penetration })) {
              if (!this.rangeQualWarned) {
                this.rangeQualWarned = true;
                this.opts.bus.emit('onNotification', {
                  text:
                    exerciseId === 'penetration'
                      ? 'Panzerplatte getroffen – nur großes Kaliber (z. B. Sturmgewehr, Scharfschütze, Revolver) durchschlägt'
                      : 'Nur Nahkampfwaffen zählen bei „Nahkampf“',
                  tone: 'warning',
                  durationMs: 1800,
                });
              }
              return;
            }
            slot.timer = RANGE_EXERCISES[exerciseId].respawnSec;
            slot.pulse = 1;
            countRangeHit(state);
            this.updateRangeHud();
            if (state.finished) this.finishRangeExercise();
            return;
          }
          slot.timer = 1.6;
          slot.pulse = 1;
        },
      };
      const unregister = this.opts.player.targets.register(target);
      this.rangeTargets.push({ target, mesh: entry.mesh, timer: 0, baseX: entry.def.x, pulse: 0, unregister });
    }
  }

  private unregisterRangeTargets(): void {
    for (const slot of this.rangeTargets) {
      slot.unregister();
      slot.mesh.visible = true;
      slot.mesh.scale.set(1, 1, 1);
      slot.mesh.position.x = slot.baseX;
      slot.target.center.x = slot.baseX;
    }
    this.rangeTargets.length = 0;
  }

  /** Setzt Scheiben für eine Übung zurück (Größe, Position, Leben). */
  private resetRangeTargets(exercise?: RangeExerciseId): void {
    this.rangeScale = exercise ? RANGE_EXERCISES[exercise].targetScale : 1;
    for (const slot of this.rangeTargets) {
      slot.target.alive = true;
      slot.target.health = slot.target.maxHealth;
      slot.mesh.visible = true;
      slot.timer = 0;
      slot.pulse = 0;
      slot.mesh.scale.set(this.rangeScale, this.rangeScale, 1);
      slot.mesh.position.x = slot.baseX;
      slot.target.center.x = slot.baseX;
    }
  }

  private updateRangeTargets(step: number): void {
    const state = this.rangeState;
    const activeExercise = state && !state.finished ? RANGE_EXERCISES[state.exercise ?? 'precision'] : null;
    for (let i = 0; i < this.rangeTargets.length; i += 1) {
      const slot = this.rangeTargets[i]!;
      if (slot.pulse > 0) {
        slot.pulse = Math.max(0, slot.pulse - step * 3);
      }
      const s = (1 + 0.22 * slot.pulse) * this.rangeScale;
      slot.mesh.scale.set(s, s, 1);
      // Bewegliche Ziele fahren seitlich hin und her.
      const targetX =
        activeExercise && activeExercise.moveAmplitude > 0 && state
          ? slot.baseX + Math.sin((state.elapsed + i * 0.7) * activeExercise.moveSpeed) * activeExercise.moveAmplitude
          : slot.baseX;
      if (Math.abs(slot.mesh.position.x - targetX) > 0.001) {
        slot.mesh.position.x = targetX;
        slot.target.center.x = targetX;
      }
      if (!slot.target.alive) {
        slot.timer -= step;
        if (slot.timer <= 0) {
          slot.target.alive = true;
          slot.target.health = slot.target.maxHealth;
          slot.mesh.visible = true;
        }
      }
    }
  }

  /** true, wenn der Spieler eine besessene Schusswaffe mit Munition hat. */
  private hasRangeAmmo(): boolean {
    const combat = this.opts.player.combat;
    for (const id of this.opts.save.state.weapons.owned) {
      if (!isGun(id)) continue;
      const state = combat.getAmmo(id);
      if (state.magazine > 0 || state.reserve > 0) return true;
    }
    return false;
  }

  /** Öffnet die Übungsauswahl am Schießstand (fünf Übungen mit Bestzeiten). */
  private openRangeMenu(): void {
    if (this.currentDef?.id !== 'ammuNeon') return;
    this.rangeState = null;
    this.rangeResultEl.textContent = '';
    this.rangeStatsEl.textContent = '';
    this.rangeTitleEl.textContent = 'Schießstand · Übung wählen';
    this.rangeActionsEl.hidden = true;
    this.rangeMenuEl.hidden = false;
    this.rangeEl.hidden = false;
    this.rangeDomKey = '';
    this.resetRangeTargets();
    this.renderRangeMenu();
    this.opts.audio.playUiClick(660);
  }

  private renderRangeMenu(): void {
    const save = this.opts.save.state.shootingRange;
    const fragment = document.createDocumentFragment();
    for (const id of RANGE_EXERCISE_ORDER) {
      const def = RANGE_EXERCISES[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-range__exercise';
      btn.dataset.exercise = id;
      const name = document.createElement('strong');
      name.textContent = def.name;
      const desc = document.createElement('span');
      desc.textContent = def.description;
      const best = document.createElement('small');
      best.textContent = `Bestzeit: ${formatRangeTime(bestRangeTimeFor(save, id))}`;
      btn.append(name, desc, best);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.startRangeExercise(id);
      });
      fragment.appendChild(btn);
    }
    this.rangeMenuEl.replaceChildren(fragment);
  }

  /** Schießstand-Übung in Ammu-Neon starten (Standard: Präzision, 8 Treffer in 30 s). */
  private startRangeExercise(exercise: RangeExerciseId = 'precision'): void {
    if (this.currentDef?.id !== 'ammuNeon') return;
    if (rangeExerciseNeedsAmmo(exercise) && !this.hasRangeAmmo()) {
      this.opts.bus.emit('onNotification', {
        text: 'Keine Munition – Waffe und Munition zuerst an der Theke kaufen',
        tone: 'warning',
        durationMs: 2400,
      });
      this.opts.audio.playUiClick(180);
      return;
    }
    this.resetRangeTargets(exercise);
    this.rangeQualWarned = false;
    this.rangeState = startShootingRange(exercise);
    this.rangeTitleEl.textContent = `Schießstand · ${RANGE_EXERCISES[exercise].name}`;
    this.rangeMenuEl.hidden = true;
    this.rangeResultEl.textContent = '';
    this.rangeActionsEl.hidden = true;
    this.rangeEl.hidden = false;
    this.rangeDomKey = '';
    this.updateRangeHud();
    this.opts.audio.playUiClick(660);
  }

  /** Übung ohne Belohnung abbrechen (z. B. E am Stand oder Raum verlassen). */
  private abortRangeExercise(): void {
    if (this.rangeState && !this.rangeState.finished) finishShootingRange(this.rangeState, 'aborted');
    this.closeRangePanel();
  }

  private closeRangePanel(): void {
    this.rangeState = null;
    this.rangeEl.hidden = true;
    this.rangeMenuEl.hidden = true;
    this.rangeDomKey = '';
    this.resetRangeTargets();
  }

  private updateRangeHud(): void {
    const state = this.rangeState;
    if (!state || this.rangeEl.hidden) return;
    const exerciseId = state.exercise ?? 'precision';
    const exercise = RANGE_EXERCISES[exerciseId] ?? RANGE_EXERCISES.precision;
    const best = bestRangeTimeFor(this.opts.save.state.shootingRange, exerciseId);
    const key = `${exerciseId}|${Math.ceil(state.timeLeft)}|${state.hits}|${state.shots}|${state.finished ? 1 : 0}|${best ?? '-'}`;
    if (key === this.rangeDomKey) return;
    this.rangeDomKey = key;
    this.rangeTitleEl.textContent = `Schießstand · ${exercise.name}`;
    this.rangeStatsEl.innerHTML =
      `<span>Zeit <b class="wg-range__time">${Math.ceil(state.timeLeft)} s</b></span>` +
      `<span>Treffer <b>${state.hits}/${state.hitsNeeded}</b></span>` +
      `<span>Quote <b>${formatRangeAccuracy(state.accuracy)}</b></span>` +
      `<span>Bestzeit <b>${formatRangeTime(best)}</b></span>`;
  }

  /** Ergebnis buchen: Geld aufs Konto, Bestzeit in den Spielstand, Meldung + Panel. */
  private finishRangeExercise(): void {
    const state = this.rangeState;
    if (!state || !state.finished) return;
    const controller = this.opts.player.controller;
    const result = applyRangeResult(this.opts.save.state.shootingRange, state);
    this.opts.save.updateShootingRange(result.save);
    if (result.cash > 0) {
      controller.addCash(result.cash);
      this.opts.save.updatePlayer({ cash: controller.cash });
      this.opts.bus.emit('onCashTransaction', {
        label: 'Schießstand: Übung',
        amount: result.cash,
        kind: 'reward',
      });
    }
    this.opts.bus.emit('onNotification', {
      text: state.completed
        ? `Schießstand geschafft: ${formatRangeAccuracy(state.accuracy)} · +${result.cash} $`
        : `Zeit vorbei: ${state.hits}/${state.hitsNeeded} Treffer${result.cash > 0 ? ` · +${result.cash} $` : ''}`,
      tone: state.completed ? 'success' : 'warning',
      durationMs: 2800,
    });
    this.opts.save.save('manual');
    this.rangeResultEl.textContent = state.completed
      ? `Geschafft in ${formatRangeTime(state.finishTimeSec)} · +${result.cash} $${result.newBest ? ' · Neue Bestzeit!' : ''}`
      : `Nicht geschafft · Quote ${formatRangeAccuracy(state.accuracy)}${result.cash > 0 ? ` · Trostprämie +${result.cash} $` : ''}`;
    this.rangeActionsEl.hidden = false;
    this.rangeAgainBtn.disabled = rangeExerciseNeedsAmmo(state.exercise ?? 'precision') && !this.hasRangeAmmo();
    this.rangeDomKey = '';
    this.updateRangeHud();
    this.opts.audio.playPickup();
    this.opts.onRangeResult?.(state);
  }

  // ------------------------------------------------------------ Übergang

  private updateTransition(step: number): void {
    const transition = this.transition;
    if (!transition) return;
    const HALF = 0.26;
    transition.elapsed += step;
    if (!transition.switched && transition.elapsed >= HALF) {
      transition.switched = true;
      if (transition.targetKind === 'safehouse') {
        if (transition.kind === 'enter') {
          const def = SAFEHOUSES.find((entry) => entry.id === transition.target);
          if (def) this.performEnterSafehouse(def);
        } else if (this.currentSafehouseDef) {
          this.performLeaveSafehouse(this.currentSafehouseDef, true);
        }
      } else if (transition.targetKind === 'garage') {
        if (transition.kind === 'enter') {
          const def = GARAGE_BY_ID[transition.target as GarageId];
          if (def) this.performEnterGarage(def);
        } else if (this.currentGarageDef) {
          this.performLeaveGarage(this.currentGarageDef, true);
        }
      } else if (transition.kind === 'enter') {
        const def = INTERIOR_BY_ID[transition.target as InteriorId];
        if (def) this.performEnter(def);
      } else if (this.currentDef) {
        this.performLeave(this.currentDef, true);
      }
    }
    const total = HALF * 2;
    const t = Math.min(1, transition.elapsed / total);
    // 0 → 1 (erste Hälfte), dann 1 → 0.
    const opacity = t < 0.5 ? t * 2 : (1 - t) * 2;
    if (!this.fadeEl.hidden || opacity > 0) {
      this.fadeEl.hidden = false;
      this.fadeEl.style.opacity = String(Math.max(0, Math.min(1, opacity)).toFixed(3));
    }
    if (transition.elapsed >= total) {
      this.fadeEl.hidden = true;
      this.fadeEl.style.opacity = '0';
      this.transition = null;
    }
  }

  private performEnter(def: InteriorDef): void {
    let built = this.built.get(def.id);
    if (!built) {
      built = buildRoom(def);
      this.built.set(def.id, built);
    }
    this.session.enter(def.id);
    this.currentDef = def;
    this.currentSafehouseDef = null;
    this.activeColliders.length = 0;
    for (const box of built.colliders) this.activeColliders.push(box);

    // Spielerfigur in die Innenraum-Szene holen, Stadt bleibt versteckt.
    built.scene.add(this.opts.player.rig.root);
    const spawn = interiorSpawn(def);
    this.opts.player.controller.teleport(spawn.x, spawn.y, spawn.z, spawn.yaw);
    this.opts.player.camera.setYaw(spawn.yaw);
    // Im Spielstand steht der Spieler vor der Tür (nicht an den Innenraum-Koordinaten).
    const exit = doorExitPosition(def);
    this.opts.save.updatePlayer({
      x: exit.x,
      y: this.opts.world.getGroundHeight(exit.x, exit.z),
      z: exit.z,
      heading: exit.yaw,
    });
    this.opts.save.save('manual');

    this.opts.shops.setInteriorMode(true);
    this.opts.shops.closePanel();
    this.opts.autohaus.closePanel();
    this.sfx.playBuildingDoor(true);

    // Ammu-Neon: Schießstand-Scheiben als Trefferziele aktivieren.
    if (def.id === 'ammuNeon') this.registerRangeTargets(built);

    this.exitBtn.hidden = false;
    this.bannerTitleEl.textContent = def.name;
    this.bannerSubEl.textContent = `${def.npcName} · ${def.npcRole}`;
    this.bannerEl.hidden = false;
    this.activeNpcs = built.npcs;
    this.nearInteriorNpc = null;
    this.hideHint();
  }

  private performLeave(def: InteriorDef, playSound: boolean): void {
    this.closeFurniturePanel();
    this.abortRangeExercise();
    this.nearRange = false;
    this.unregisterRangeTargets();
    this.nearMachine = false;
    this.nearDart = false;
    this.opts.minigames?.close();
    this.closeNpcDialogue(false);
    this.nearInteriorNpc = null;
    this.npcUi.setPrompt(null, this.isTouchUi());
    this.activeNpcs = [];
    const exit = doorExitPosition(def);
    this.restoreWorldRig();
    this.opts.shops.setInteriorMode(false);
    this.opts.shops.closePanel();
    this.opts.autohaus.closePanel();
    this.opts.flightSchool?.closePanel();
    this.opts.appearance?.closePanel();
    this.opts.save.updatePlayer({ x: exit.x, y: this.opts.world.getGroundHeight(exit.x, exit.z), z: exit.z, heading: exit.yaw });
    this.opts.player.controller.teleport(exit.x, this.opts.world.getGroundHeight(exit.x, exit.z), exit.z, exit.yaw);
    this.opts.player.camera.setYaw(exit.yaw);
    this.session.leave();
    this.currentDef = null;
    this.activeColliders.length = 0;
    this.nearExit = false;
    this.nearCounter = false;
    this.exitBtn.hidden = true;
    this.bannerEl.hidden = true;
    this.hideHint();
    if (playSound) this.sfx.playBuildingDoor(false);
  }

  private restoreWorldRig(): void {
    const rig = this.opts.player.rig.root;
    if (rig.parent !== this.opts.worldScene) this.opts.worldScene.add(rig);
  }

  // ------------------------------------------------------------ DOM-Hinweise

  private triggerHintAction(): void {
    if (this.transition || this.sleepFade) return;
    if (this.currentGarageDef) {
      if (this.garagePanelOpen) return;
      if (this.nearExit) this.leave();
      else this.openGaragePanel();
      return;
    }
    if (this.currentSafehouseDef) {
      if (this.lockerPanelOpen || this.furniturePanelOpen) return;
      this.triggerSafehouseAction();
      return;
    }
    if (this.nearGarageInVehicle && this.nearGarageDef) {
      if (this.opts.save.ownsGarage(this.nearGarageDef.id)) this.storeActiveVehicle(this.nearGarageDef);
      return;
    }
    if (this.session.isInside) {
      if (this.isPanelOpenInternal()) return;
      const def = this.currentDef;
      if (!def) return;
      if (this.nearCounter && (def.shopId || def.autohaus || def.flightSchool || def.minigame || def.appearanceShop || def.furnitureStore)) this.openCounter(def);
      else if (this.nearDart) this.opts.minigames?.open('darts');
      else if (this.nearExit) this.leave();
      return;
    }
    if (this.purchaseSafehouseDef) {
      this.buyPurchaseSafehouse();
      return;
    }
    if (this.nearDoorDef) {
      this.enter(this.nearDoorDef.id);
      return;
    }
    if (this.nearSafehouseDef) {
      if (this.opts.save.ownsSafehouse(this.nearSafehouseDef.id)) this.enterSafehouse(this.nearSafehouseDef.id);
      else this.openPurchasePanel(this.nearSafehouseDef);
      return;
    }
    if (this.nearGarageDef) {
      if (this.opts.save.ownsGarage(this.nearGarageDef.id)) this.enterGarage(this.nearGarageDef.id);
      else this.openGaragePurchasePanel(this.nearGarageDef);
    }
  }

  private isPanelOpenInternal(): boolean {
    return (
      this.opts.shops.isPanelOpen ||
      this.opts.autohaus.isPanelOpen ||
      this.opts.flightSchool?.isPanelOpen === true ||
      this.opts.minigames?.isOpen === true ||
      this.opts.appearance?.isPanelOpen === true ||
      this.opts.isArmoryOpen?.() === true ||
      this.furniturePanelOpen
    );
  }

  private isTouchUi(): boolean {
    return this.opts.isTouchUi?.() === true || this.opts.root.classList.contains('wg-touch-mode');
  }

  private showHint(text: string): void {
    if (this.hintText !== text) {
      this.hintText = text;
      this.hintEl.textContent = text;
    }
    if (this.hintEl.hidden) this.hintEl.hidden = false;
  }

  private hideHint(): void {
    if (!this.hintEl.hidden) this.hintEl.hidden = true;
  }

  // ------------------------------------------------------------ Safehouses

  private readonly handleSafehouseKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Escape') return;
    if (this.npcDialogueOpen) {
      event.preventDefault();
      event.stopPropagation();
      this.closeNpcDialogue(true);
    } else if (this.furniturePanelOpen) {
      event.preventDefault();
      event.stopPropagation();
      this.closeFurniturePanel();
    } else if (this.lockerPanelOpen) {
      event.preventDefault();
      event.stopPropagation();
      this.closeLockerPanel();
    } else if (this.garagePanelOpen) {
      event.preventDefault();
      event.stopPropagation();
      this.closeGaragePanel();
    } else if (this.purchaseSafehouseDef || this.purchaseGarageDef) {
      event.preventDefault();
      event.stopPropagation();
      this.closePurchasePanel();
    }
  };

  private updateInsideSafehouse(_step: number): void {
    const def = this.currentSafehouseDef;
    if (!def) return;
    const built = this.safehouseBuilt.get(def.id);
    if (!built) return;
    const pos = this.opts.player.controller.position;

    // TV-Nachrichten nach kurzer Szene wieder ausblenden.
    if (!this.tvEl.hidden && this.elapsed >= this.tvOverlayUntil) this.tvEl.hidden = true;

    const nearSpot = (spot: { x: number; z: number } | null, range: number): boolean =>
      spot !== null && Math.hypot(pos.x - spot.x, pos.z - spot.z) <= range;
    const idle = !this.lockerPanelOpen && !this.furniturePanelOpen;
    const solid = idle && !this.breakInSafehouse;
    this.nearExit = Math.hypot(pos.x - 0, pos.z - (def.depth / 2 - 0.35)) <= 1.6;
    this.nearSafehouseBed = solid && nearSpot(built.spots.bed, 2.1);
    this.nearSafehouseTv = solid && (nearSpot(built.spots.tv, 2.0) || (built.spots.tv !== null && nearSpot(built.spots.sofa, 1.9)));
    this.nearSafehouseKitchen = solid && nearSpot(built.spots.kitchen, 2.1);
    this.nearSafehouseLamp = solid && nearSpot(built.spots.lamp, 1.7);
    this.nearSafehouseLocker = solid && Math.hypot(pos.x - built.locker.x, pos.z - built.locker.z) <= 1.55;
    this.nearSafehouseShower = solid && nearSpot(built.spots.shower, 1.8);
    this.nearSafehouseSink = solid && nearSpot(built.spots.sink, 1.6);
    this.nearSafehouseFridge = solid && nearSpot(built.spots.fridge, 1.8);
    this.nearSafehouseWardrobe = solid && (nearSpot(built.spots.wardrobe, 1.9) || nearSpot(built.spots.dresser, 1.8));
    this.nearSafehouseKettle = solid && nearSpot(built.spots.kettle, 1.5);
    this.nearSafehouseCoffee = solid && nearSpot(built.spots.coffee, 1.5);
    this.nearSafehouseDesk = solid && nearSpot(built.spots.desk, 1.9);

    const touch = this.isTouchUi();
    this.exitBtn.classList.toggle('is-touch', touch);
    this.furnBtn.classList.toggle('is-touch', touch);
    const panelOpen = this.lockerPanelOpen || this.furniturePanelOpen;
    if (this.exitBtn.hidden !== panelOpen) this.exitBtn.hidden = panelOpen;
    if (this.furnBtn.hidden !== this.lockerPanelOpen) this.furnBtn.hidden = this.lockerPanelOpen;
    if (this.breakInSafehouse) this.furnBtn.hidden = true;
    const furnLabel = this.furniturePanelOpen ? 'Fertig' : 'Einrichten';
    if (this.furnBtn.textContent !== furnLabel) this.furnBtn.textContent = furnLabel;

    if (panelOpen) {
      this.hideHint();
      return;
    }

    if (this.nearSafehouseLocker) {
      this.showHint(touch ? 'Waffenschrank · Waffenkammer' : 'E: Waffenschrank (Waffenkammer: anbauen, ausrüsten, verkaufen)');
    } else if (this.nearSafehouseWardrobe) {
      this.showHint(touch ? 'Kleiderschrank · Outfit' : 'E: Kleiderschrank/Ankleide (Outfit wechseln)');
    } else if (this.nearSafehouseBed) {
      this.showHint(touch ? 'Schlafen (bis 8:00)' : 'E: Schlafen bis 8:00 Uhr (heilt, Fahndung sinkt)');
    } else if (this.nearSafehouseTv) {
      this.showHint(
        touch
          ? built.tvOn
            ? 'Fernseher aus'
            : 'Fernseher an (Nachrichten)'
          : built.tvOn
            ? 'E: Fernseher ausschalten'
            : 'E: Fernseher einschalten (Nachrichten)',
      );
    } else if (this.nearSafehouseFridge) {
      this.showHint(touch ? 'Kühlschrank: essen (+Leben)' : `E: Essen aus dem Kühlschrank (+${FRIDGE_HEAL} Leben)`);
    } else if (this.nearSafehouseKitchen) {
      this.showHint(touch ? 'Essen (+Leben)' : 'E: Essen aus der Küche (+30 Leben)');
    } else if (this.nearSafehouseShower) {
      this.showHint(touch ? 'Duschen (+Leben)' : `E: Duschen (+${SHOWER_HEAL} Leben)`);
    } else if (this.nearSafehouseSink) {
      this.showHint(touch ? 'Waschen (+Leben)' : `E: Hände waschen (+${SINK_HEAL} Leben)`);
    } else if (this.nearSafehouseKettle) {
      this.showHint(touch ? 'Tee kochen (Tempo-Bonus)' : 'E: Tee kochen (+Tempo für kurze Zeit)');
    } else if (this.nearSafehouseCoffee) {
      this.showHint(touch ? 'Kaffee (Tempo-Bonus)' : 'E: Kaffee kochen (+Tempo für kurze Zeit)');
    } else if (this.nearSafehouseDesk) {
      this.showHint(touch ? 'Schreibtisch: Handy-Aufträge' : 'E: Schreibtisch – Handy-Aufträge ansehen');
    } else if (this.nearSafehouseLamp) {
      this.showHint(
        touch
          ? built.lampOn
            ? 'Lampe aus'
            : 'Lampe an'
          : built.lampOn
            ? 'E: Lampe ausschalten'
            : 'E: Lampe einschalten',
      );
    } else if (this.nearExit) {
      this.showHint(touch ? 'Verlassen' : 'E: Verlassen');
    } else {
      this.hideHint();
    }

    if (this.opts.input.wasPressed('interact')) this.triggerSafehouseAction();
  }

  /** Eine Aktion in der Wohnung auslösen (Möbel mit Funktion, Ausgang). */
  private triggerSafehouseAction(): void {
    if (!this.currentSafehouseDef) return;
    if (this.nearSafehouseLocker) this.openLockerPanel('weapons');
    else if (this.nearSafehouseWardrobe) this.openLockerPanel('outfit');
    else if (this.nearSafehouseBed) this.sleepInSafehouse();
    else if (this.nearSafehouseTv) this.toggleSafehouseTv();
    else if (this.nearSafehouseFridge) this.eatFromFridge();
    else if (this.nearSafehouseKitchen) this.eatFromSafehouseKitchen();
    else if (this.nearSafehouseShower) this.drinkOrHeal('shower');
    else if (this.nearSafehouseSink) this.drinkOrHeal('sink');
    else if (this.nearSafehouseKettle) this.drinkFromHome('kettle');
    else if (this.nearSafehouseCoffee) this.drinkFromHome('coffee');
    else if (this.nearSafehouseDesk) this.useHomeDesk();
    else if (this.nearSafehouseLamp) this.toggleSafehouseLamp();
    else if (this.nearExit) this.leave();
  }

  private performEnterSafehouse(def: SafehouseDef): void {
    let built = this.safehouseBuilt.get(def.id);
    if (!built) {
      built = buildSafehouseRoom(def);
      this.safehouseBuilt.set(def.id, built);
    }
    this.syncSafehouseFurniture(built, def, this.opts.save.getFurnitureLayout(def.id));
    this.syncTournamentTrophies(built, def);
    this.currentDef = null;
    this.currentSafehouseDef = def;
    this.selectedFurnitureId = null;
    setSafehouseFurnitureSelection(built, null);
    this.activeColliders.length = 0;
    for (const box of built.colliders) this.activeColliders.push(box);
    this.attachFurniturePointerHandlers();

    // Spielerfigur in die Wohnung holen, Stadt bleibt versteckt.
    built.scene.add(this.opts.player.rig.root);
    const spawn = safehouseInteriorSpawn(def);
    this.opts.player.controller.teleport(spawn.x, spawn.y, spawn.z, spawn.yaw);
    this.opts.player.camera.setYaw(spawn.yaw);
    // Im Spielstand steht der Spieler vor der Tür (nicht an den Wohnungs-Koordinaten).
    const exit = safehouseExitPosition(def);
    this.opts.save.updatePlayer({
      x: exit.x,
      y: this.opts.world.getGroundHeight(exit.x, exit.z),
      z: exit.z,
      heading: exit.yaw,
    });
    // Safehouse speichert automatisch.
    this.opts.save.save('safehouse');

    this.opts.shops.setInteriorMode(true);
    this.opts.shops.closePanel();
    this.opts.autohaus.closePanel();
    this.sfx.playBuildingDoor(true);

    this.exitBtn.hidden = false;
    this.furnBtn.hidden = false;
    this.furnBtn.textContent = 'Einrichten';
    this.bannerTitleEl.textContent = def.name;
    this.bannerSubEl.textContent = `${def.district} · Deine Wohnung · Auto-Speicher`;
    this.bannerEl.hidden = false;
    this.hideHint();
  }

  /** Stellt gewonnene Turnier-Pokale sichtbar in der Wohnung auf (ab v9.6). */
  private syncTournamentTrophies(built: BuiltSafehouse, def: SafehouseDef): void {
    const old = built.scene.getObjectByName('TournamentTrophies');
    if (old) built.scene.remove(old);
    const trophies = this.opts.getTrophies?.() ?? [];
    if (!trophies.includes(RACE_TROPHY_ID)) return;
    const group = new THREE.Group();
    group.name = 'TournamentTrophies';
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.25, metalness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.6, metalness: 0.3 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.42), dark);
    base.position.y = 0.05;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.22, 12), gold);
    stem.position.y = 0.21;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.09, 0.3, 16), gold);
    cup.position.y = 0.46;
    const handleL = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 16), gold);
    handleL.position.set(-0.2, 0.48, 0);
    const handleR = handleL.clone();
    handleR.position.x = 0.2;
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.02), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.2 }));
    plaque.position.set(0, 0.05, 0.22);
    group.add(base, stem, cup, handleL, handleR, plaque);
    const x = def.width / 2 - 1.1;
    const z = -def.depth / 2 + 0.85;
    group.position.set(x, 0, z);
    group.rotation.y = -Math.PI / 2;
    built.scene.add(group);
  }

  private performLeaveSafehouse(def: SafehouseDef, playSound: boolean): void {
    const exit = safehouseExitPosition(def);
    this.restoreWorldRig();
    this.opts.shops.setInteriorMode(false);
    this.opts.shops.closePanel();
    this.opts.autohaus.closePanel();
    this.closeLockerPanel();
    const groundY = this.opts.world.getGroundHeight(exit.x, exit.z);
    this.opts.save.updatePlayer({ x: exit.x, y: groundY, z: exit.z, heading: exit.yaw });
    this.opts.player.controller.teleport(exit.x, groundY, exit.z, exit.yaw);
    this.opts.player.camera.setYaw(exit.yaw);
    this.closeFurniturePanel();
    this.detachFurniturePointerHandlers();
    this.tvEl.hidden = true;
    this.currentSafehouseDef = null;
    this.activeColliders.length = 0;
    this.nearExit = false;
    this.nearSafehouseBed = false;
    this.nearSafehouseLocker = false;
    this.nearSafehouseTv = false;
    this.nearSafehouseKitchen = false;
    this.nearSafehouseLamp = false;
    this.nearSafehouseShower = false;
    this.nearSafehouseSink = false;
    this.nearSafehouseFridge = false;
    this.nearSafehouseWardrobe = false;
    this.nearSafehouseKettle = false;
    this.nearSafehouseCoffee = false;
    this.nearSafehouseDesk = false;
    this.breakInSafehouse = false;
    this.exitBtn.hidden = true;
    this.furnBtn.hidden = true;
    this.bannerEl.hidden = true;
    this.hideHint();
    if (playSound) this.sfx.playBuildingDoor(false);
  }

  /** Schlafen: kurze Schwarzblende, dann bis 8:00 Uhr vorspulen (v3.2). */
  private sleepInSafehouse(): void {
    if (!this.currentSafehouseDef || this.transition || this.sleepFade) return;
    this.closeLockerPanel();
    this.hideHint();
    this.exitBtn.hidden = true;
    this.sleepFade = { elapsed: 0, applied: false };
    this.fadeEl.hidden = false;
    this.fadeEl.style.opacity = '0';
  }

  private updateSleepFade(step: number): void {
    const fade = this.sleepFade;
    if (!fade) return;
    const FADE_IN = 0.35;
    const HOLD = 0.55;
    const FADE_OUT = 0.35;
    fade.elapsed += step;
    if (!fade.applied && fade.elapsed >= FADE_IN) {
      fade.applied = true;
      this.applySleepWake();
    }
    let opacity: number;
    if (fade.elapsed < FADE_IN) opacity = fade.elapsed / FADE_IN;
    else if (fade.elapsed < FADE_IN + HOLD) opacity = 1;
    else opacity = Math.max(0, 1 - (fade.elapsed - FADE_IN - HOLD) / FADE_OUT);
    this.fadeEl.style.opacity = Math.min(1, Math.max(0, opacity)).toFixed(3);
    if (fade.elapsed >= FADE_IN + HOLD + FADE_OUT) {
      this.sleepFade = null;
      this.fadeEl.hidden = true;
      this.fadeEl.style.opacity = '0';
      if (this.currentSafehouseDef) this.exitBtn.hidden = this.lockerPanelOpen;
    }
  }

  private applySleepWake(): void {
    if (!this.currentSafehouseDef) return;
    let sleptHours = SAFEHOUSE_SLEEP_HOURS;
    let wantedDropped = false;
    if (this.opts.sleepToMorning) {
      const result = this.opts.sleepToMorning();
      sleptHours = result.sleptHours;
      wantedDropped = result.wantedDropped;
    } else {
      this.opts.advanceTime?.(SAFEHOUSE_SLEEP_HOURS);
    }
    const controller = this.opts.player.controller;
    controller.heal(100);
    this.opts.save.updatePlayer({ health: controller.health, cash: controller.cash });
    this.opts.save.save('safehouse');
    const sleptText = `${Math.round(sleptHours * 10) / 10} h`;
    this.opts.bus.emit('onNotification', {
      text: `Ausgeschlafen (${sleptText}, 8:00 Uhr) – Leben voll${wantedDropped ? ', Fahndung gesunken' : ''}, Spielstand gespeichert.`,
      tone: 'success',
      durationMs: 3000,
    });
  }

  /** Nachbar-Ereignis an der eigenen Wohnungstür (ab v9.3): höchstens eines je Spieltag. */
  private updateNeighborAtDoor(def: SafehouseDef, pos: { x: number; z: number }): void {
    const day = this.opts.getDay?.() ?? 1;
    const hours = this.opts.getHours?.() ?? 12;
    const homeLife = this.opts.save.state.homeLife;

    // Hilfe-Aufgabe abschließen, sobald der Spieler am Ziel ist.
    if (this.neighborHelp) {
      const help = this.neighborHelp;
      if (Math.hypot(pos.x - help.x, pos.z - help.z) <= help.radius) {
        this.completeHelpTask();
      }
    }

    // Nachbarschaftsfest im Hof: einmal je Festtag etwas essen.
    if (isFestivalTime(day, hours) && this.festivalDay !== day) {
      const spot = festivalSpot(def);
      if (Math.hypot(pos.x - spot.x, pos.z - spot.z) <= 4.5) {
        this.festivalDay = day;
        const controller = this.opts.player.controller;
        const result = applyFurnitureHeal(controller.health, 15);
        if (result.healed > 0) {
          controller.heal(result.healed);
          this.opts.save.updatePlayer({ health: controller.health });
        }
        this.opts.bus.emit('onNotification', {
          text: 'Nachbarschaftsfest im Hof: leckeres Essen und gute Gesellschaft (+15 Leben).',
          tone: 'success',
          durationMs: 3200,
        });
        return;
      }
    }

    if (this.neighborEventDay === day) return;
    const built = this.safehouseBuilt.get(def.id);
    const tvOn = built?.tvOn === true;
    const event: NeighborEventDef | null = pickNeighborEvent(day, hours, { tvOn }, def);
    this.neighborEventDay = day;
    if (!event) return;
    this.opts.save.updateHomeLife({ ...homeLife, lastEventDay: day });
    this.handleNeighborEvent(event, def);
  }

  private handleNeighborEvent(event: NeighborEventDef, def: SafehouseDef): void {
    const neighbor = event.neighbor;
    switch (event.kind) {
      case 'noise': {
        const built = this.safehouseBuilt.get(def.id);
        if (built?.tvOn) applySafehouseTv(built, false);
        this.opts.bus.emit('onNotification', {
          text: `${neighbor} beschwert sich über den Lärm! Der Fernseher ist aus. Nachts leise sein, sonst kommt die Polizei.`,
          tone: 'warning',
          durationMs: 4200,
        });
        break;
      }
      case 'festival': {
        const spot = festivalSpot(def);
        this.opts.bus.emit('onNotification', {
          text: `${neighbor}: Nachbarschaftsfest im Hof! Komm vorbei (Hof bei ${Math.round(spot.x)} / ${Math.round(spot.z)}).`,
          tone: 'info',
          durationMs: 4200,
        });
        break;
      }
      case 'help': {
        if (event.help) {
          const target = { x: def.doorX + event.help.offsetX, z: def.doorZ + event.help.offsetZ };
          this.neighborHelp = {
            x: target.x,
            z: target.z,
            radius: event.help.radius,
            reward: event.help.reward,
            title: event.help.title,
          };
          this.opts.bus.emit('onNotification', {
            text: `${neighbor} bittet um Hilfe: ${event.help.title} – ${event.help.description} (+${event.help.reward} $)`,
            tone: 'info',
            durationMs: 5200,
          });
        }
        break;
      }
      default:
        this.opts.bus.emit('onNotification', {
          text: `${neighbor} klopft: ${event.text}`,
          tone: 'info',
          durationMs: 3200,
        });
        break;
    }
  }

  // ------------------------------------------------------------ Einrichtung (v6.3)

  private syncSafehouseFurniture(built: BuiltSafehouse, def: SafehouseDef, items: readonly FurnitureItem[]): void {
    updateSafehouseFurniture(built, def, items);
    if (this.currentSafehouseDef?.id === def.id) {
      this.activeColliders.length = 0;
      for (const box of built.colliders) this.activeColliders.push(box);
    }
    if (this.selectedFurnitureId && !built.furniture.some((item) => item.id === this.selectedFurnitureId)) {
      this.selectedFurnitureId = null;
    }
    setSafehouseFurnitureSelection(built, this.selectedFurnitureId);
  }

  private openFurniturePanel(target: 'apartment' | 'store'): void {
    if (target === 'apartment' && !this.currentSafehouseDef) return;
    this.closeLockerPanel();
    this.furnitureTarget = target;
    this.furniturePanelOpen = true;
    this.furnEl.hidden = false;
    this.furnMsgEl.textContent = '';
    this.furnMsgEl.className = 'wg-safehouse-panel__msg wg-furniture-msg';
    if (target === 'store') {
      const owned = this.opts.save.state.safehouses.owned;
      if (owned.length === 0) {
        this.furnMsgEl.textContent = 'Du besitzt noch keine Wohnung. Kaufe zuerst eine Wohnungstür in der Stadt.';
        this.furnMsgEl.className = 'wg-safehouse-panel__msg wg-furniture-msg is-warn';
      }
    }
    this.renderFurniturePanel();
    this.hideHint();
  }

  private closeFurniturePanel(): void {
    if (!this.furniturePanelOpen && this.furnEl.hidden) return;
    this.furniturePanelOpen = false;
    this.furnitureDrag = null;
    this.furnEl.hidden = true;
    this.furnitureTarget = null;
    this.selectedFurnitureId = null;
    if (this.currentSafehouseDef) {
      const built = this.safehouseBuilt.get(this.currentSafehouseDef.id);
      if (built) setSafehouseFurnitureSelection(built, null);
    }
  }

  private renderFurniturePanel(): void {
    const target = this.furnitureTarget;
    if (!target) return;
    const controller = this.opts.player.controller;
    const last = this.opts.save.lastSafehouse;
    const roomDef =
      target === 'apartment' ? this.currentSafehouseDef : last ? SAFEHOUSE_BY_ID[last] : null;
    const built = this.currentSafehouseDef ? this.safehouseBuilt.get(this.currentSafehouseDef.id) : undefined;
    this.furnTitleEl.textContent = target === 'store' ? 'Möbelhaus Wohnraum' : 'Einrichten';
    this.furnSubEl.textContent = roomDef
      ? target === 'store'
        ? `Lieferung in deine Wohnung: ${roomDef.name}`
        : `${roomDef.name} · Antippen wählt, Ziehen verschiebt, Knopf dreht`
      : 'Noch keine Wohnung im Besitz';
    this.furnCashEl.textContent = `Konto: ${Math.round(controller.cash)} $`;

    // Liste der platzierten Möbel (nur in der eigenen Wohnung).
    this.furnLayoutEl.replaceChildren();
    this.furnLayoutEl.hidden = target !== 'apartment';
    if (target === 'apartment' && built && roomDef) {
      const title = document.createElement('div');
      title.className = 'wg-furniture-catalog-title';
      title.textContent = `Im Raum (${built.furniture.length})`;
      this.furnLayoutEl.appendChild(title);
      const list = document.createElement('div');
      list.className = 'wg-furniture-items';
      for (const item of built.furniture) {
        const def = getFurnitureDef(item.type);
        const color = getFurnitureColor(def, item.color);
        const row = document.createElement('div');
        row.className = `wg-furniture-item${item.id === this.selectedFurnitureId ? ' is-selected' : ''}`;
        const swatch = document.createElement('span');
        swatch.className = 'wg-furniture-swatch';
        swatch.style.background = color.hex;
        const label = document.createElement('span');
        label.className = 'wg-furniture-item__name';
        label.textContent = `${def.name} · ${color.label}`;
        const pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'wg-furniture-item__pick';
        pick.textContent = item.id === this.selectedFurnitureId ? 'Ausgewählt' : 'Wählen';
        pick.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.selectFurnitureItem(item.id);
        });
        row.append(swatch, label, pick);
        list.appendChild(row);
      }
      this.furnLayoutEl.appendChild(list);
      if (this.selectedFurnitureId) {
        const actions = document.createElement('div');
        actions.className = 'wg-furniture-actions';
        const rotate = document.createElement('button');
        rotate.type = 'button';
        rotate.className = 'wg-furniture-action';
        rotate.textContent = 'Drehen 45°';
        rotate.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.rotateSelectedFurniture();
        });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'wg-furniture-action is-danger';
        remove.textContent = 'Entfernen';
        remove.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.removeSelectedFurniture();
        });
        actions.append(rotate, remove);
        this.furnLayoutEl.appendChild(actions);
      }
    }

    // Katalog: jede Art in mehreren Farben mit Preis.
    const fragment = document.createDocumentFragment();
    for (const def of FURNITURE_DEFS) {
      const card = document.createElement('div');
      card.className = 'wg-furniture-card';
      const head = document.createElement('div');
      head.className = 'wg-furniture-card__head';
      const name = document.createElement('span');
      name.className = 'wg-furniture-card__name';
      name.textContent = def.name;
      const price = document.createElement('span');
      price.className = 'wg-furniture-card__price';
      price.textContent = `${def.price} $`;
      head.append(name, price);
      const colors = document.createElement('div');
      colors.className = 'wg-furniture-colors';
      for (const color of def.colors) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wg-furniture-color';
        btn.dataset.type = def.type;
        btn.dataset.color = color.id;
        btn.disabled = controller.cash < def.price || !roomDef;
        btn.title = `${def.name} ${color.label} – ${def.price} $`;
        const dot = document.createElement('span');
        dot.className = 'wg-furniture-swatch';
        dot.style.background = color.hex;
        const text = document.createElement('span');
        text.textContent = `${color.label} · ${def.price} $`;
        btn.append(dot, text);
        btn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.orderFurnitureFromPanel(def.type, color.id);
        });
        colors.appendChild(btn);
      }
      card.append(head, colors);
      fragment.appendChild(card);
    }
    this.furnCatalogEl.replaceChildren(fragment);
  }

  private furnitureRoomForPanel(): SafehouseDef | null {
    if (this.furnitureTarget === 'apartment') return this.currentSafehouseDef;
    const last = this.opts.save.lastSafehouse;
    return last ? SAFEHOUSE_BY_ID[last] : null;
  }

  private orderFurnitureFromPanel(type: FurnitureType, colorId: string): void {
    const roomDef = this.furnitureRoomForPanel();
    if (!roomDef) {
      this.setFurnitureMsg('Kaufe zuerst eine Wohnung, um Möbel zu bestellen.', true);
      return;
    }
    const controller = this.opts.player.controller;
    const items = this.opts.save.getFurnitureLayout(roomDef.id);
    const result = orderFurniture(roomDef, items, type, colorId, controller.cash);
    if (!result.ok) {
      this.setFurnitureMsg(result.message, true);
      this.renderFurniturePanel();
      return;
    }
    if (result.cashDelta !== 0) controller.addCash(result.cashDelta);
    this.opts.bus.emit('onCashTransaction', {
      label: `Möbel: ${getFurnitureDef(type).name}`,
      amount: result.cashDelta,
      kind: 'purchase',
    });
    this.opts.save.updatePlayer({ cash: controller.cash });
    this.opts.save.setFurnitureLayout(roomDef.id, result.items);
    this.opts.save.save('safehouse');
    const built = this.safehouseBuilt.get(roomDef.id);
    if (built) {
      this.syncSafehouseFurniture(built, roomDef, result.items);
      if (this.currentSafehouseDef?.id === roomDef.id) {
        this.selectedFurnitureId = result.item.id;
        setSafehouseFurnitureSelection(built, result.item.id);
      }
    }
    const delivered = this.furnitureTarget === 'store' ? ` · geliefert in ${roomDef.name}` : ' · im Raum platziert';
    this.setFurnitureMsg(`${result.message}${delivered}`, false);
    this.opts.bus.emit('onNotification', { text: `${result.message}${delivered}`, tone: 'success', durationMs: 2400 });
    this.renderFurniturePanel();
  }

  private setFurnitureMsg(text: string, warn: boolean): void {
    this.furnMsgEl.textContent = text;
    this.furnMsgEl.className = `wg-safehouse-panel__msg wg-furniture-msg ${warn ? 'is-warn' : 'is-ok'}`;
  }

  private selectFurnitureItem(id: string | null): void {
    this.selectedFurnitureId = id;
    if (this.currentSafehouseDef) {
      const built = this.safehouseBuilt.get(this.currentSafehouseDef.id);
      if (built) setSafehouseFurnitureSelection(built, id);
    }
    this.renderFurniturePanel();
  }

  private rotateSelectedFurniture(): void {
    const def = this.currentSafehouseDef;
    const id = this.selectedFurnitureId;
    if (!def || !id) return;
    const built = this.safehouseBuilt.get(def.id);
    if (!built) return;
    const items = this.opts.save.getFurnitureLayout(def.id);
    const result = rotateFurnitureItem(def, items, id, 1);
    if (!result) {
      this.setFurnitureMsg('Kein Platz zum Drehen – erst etwas wegrücken.', true);
      return;
    }
    this.opts.save.setFurnitureLayout(def.id, result.items);
    this.opts.save.save('safehouse');
    this.syncSafehouseFurniture(built, def, result.items);
    this.setFurnitureMsg('Gedreht (45°).', false);
    this.renderFurniturePanel();
  }

  private removeSelectedFurniture(): void {
    const def = this.currentSafehouseDef;
    const id = this.selectedFurnitureId;
    if (!def || !id) return;
    const built = this.safehouseBuilt.get(def.id);
    if (!built) return;
    const items = this.opts.save.getFurnitureLayout(def.id);
    const next = removeFurnitureItem(items, id);
    this.selectedFurnitureId = null;
    this.opts.save.setFurnitureLayout(def.id, next);
    this.opts.save.save('safehouse');
    this.syncSafehouseFurniture(built, def, next);
    this.setFurnitureMsg('Möbelstück entfernt.', false);
    this.renderFurniturePanel();
  }

  private attachFurniturePointerHandlers(): void {
    if (this.furniturePointerHandlers.length > 0) return;
    const canvas =
      this.furnitureCanvas ??
      this.opts.root.querySelector('canvas') ??
      document.querySelector('canvas');
    if (!canvas) return;
    this.furnitureCanvas = canvas;
    const down = (event: Event) => this.onFurniturePointerDown(event as PointerEvent);
    const move = (event: Event) => this.onFurniturePointerMove(event as PointerEvent);
    const up = (event: Event) => this.onFurniturePointerUp(event as PointerEvent);
    for (const [type, fn] of [
      ['pointerdown', down],
      ['pointermove', move],
      ['pointerup', up],
      ['pointercancel', up],
    ] as const) {
      canvas.addEventListener(type, fn, { capture: true });
      this.furniturePointerHandlers.push({ canvas, type, fn });
    }
  }

  private detachFurniturePointerHandlers(): void {
    for (const entry of this.furniturePointerHandlers) {
      entry.canvas.removeEventListener(entry.type, entry.fn, { capture: true });
    }
    this.furniturePointerHandlers.length = 0;
  }

  private furniturePointerNdc(event: PointerEvent): THREE.Vector2 | null {
    const canvas = this.furnitureCanvas;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
  }

  private onFurniturePointerDown(event: PointerEvent): void {
    if (!this.furniturePanelOpen || this.furnitureTarget !== 'apartment' || !this.currentSafehouseDef) return;
    if (this.opts.isPaused?.() === true) return;
    const built = this.safehouseBuilt.get(this.currentSafehouseDef.id);
    if (!built) return;
    const ndc = this.furniturePointerNdc(event);
    if (!ndc) return;
    this.raycaster.setFromCamera(ndc, this.opts.camera);
    const hits = this.raycaster.intersectObjects(built.furnitureGroup.children, true);
    if (hits.length === 0) return;
    let object: THREE.Object3D | null = hits[0]!.object;
    let id: string | null = null;
    while (object && !id) {
      const value = object.userData.furnitureId;
      if (typeof value === 'string') id = value;
      object = object.parent;
    }
    if (!id) return;
    event.preventDefault();
    event.stopPropagation();
    this.selectedFurnitureId = id;
    setSafehouseFurnitureSelection(built, id);
    this.furnitureDrag = { id, pointerId: event.pointerId, moved: false };
    const target = event.target;
    if (target instanceof Element && 'setPointerCapture' in target) {
      try {
        (target as HTMLElement).setPointerCapture(event.pointerId);
      } catch {
        // Capture ist optional (ältere Browser).
      }
    }
    this.setFurnitureMsg('Ziehen verschiebt das Möbelstück. Drehen per Knopf.', false);
    this.renderFurniturePanel();
  }

  private onFurniturePointerMove(event: PointerEvent): void {
    const drag = this.furnitureDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!this.furniturePanelOpen || this.furnitureTarget !== 'apartment' || !this.currentSafehouseDef) return;
    const def = this.currentSafehouseDef;
    const built = this.safehouseBuilt.get(def.id);
    if (!built) return;
    const ndc = this.furniturePointerNdc(event);
    if (!ndc) return;
    this.raycaster.setFromCamera(ndc, this.opts.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.floorPlane, hit)) return;
    const items = this.opts.save.getFurnitureLayout(def.id);
    const result = moveFurnitureItem(def, items, drag.id, hit.x, hit.z);
    if (!result) return;
    event.preventDefault();
    event.stopPropagation();
    drag.moved = true;
    this.opts.save.setFurnitureLayout(def.id, result.items);
    updateSafehouseFurniture(built, def, result.items);
    this.activeColliders.length = 0;
    for (const box of built.colliders) this.activeColliders.push(box);
    setSafehouseFurnitureSelection(built, drag.id);
  }

  private onFurniturePointerUp(event: PointerEvent): void {
    const drag = this.furnitureDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this.furnitureDrag = null;
    if (drag.moved) {
      this.opts.save.save('safehouse');
      this.setFurnitureMsg('Verschoben und gespeichert.', false);
    }
    if (this.furniturePanelOpen) this.renderFurniturePanel();
  }

  /** Fernseher: kurze Nachrichtenszene mit Hinweis auf die Fahndung. */
  private toggleSafehouseTv(): void {
    const def = this.currentSafehouseDef;
    if (!def) return;
    const built = this.safehouseBuilt.get(def.id);
    if (!built || !built.spots.tv) return;
    const on = !built.tvOn;
    applySafehouseTv(built, on);
    if (!on) {
      this.tvEl.hidden = true;
      this.opts.bus.emit('onNotification', { text: 'Fernseher ausgeschaltet', tone: 'info', durationMs: 1500 });
      return;
    }
    const level = Math.max(0, Math.round(this.opts.save.state.wanted.level));
    const headline = tvNewsHeadline(level);
    this.tvHeadEl.textContent = headline;
    this.tvBodyEl.textContent = TV_NEWS_PROGRAM;
    this.tvEl.classList.toggle('is-wanted', level > 0);
    this.tvEl.hidden = false;
    this.tvOverlayUntil = this.elapsed + 7;
    this.opts.bus.emit('onNotification', {
      text: `TV-Nachrichten: ${headline}`,
      tone: level > 0 ? 'warning' : 'info',
      durationMs: 4200,
    });
  }

  /** Küchenzeile: Mahlzeit essen und Leben heilen. */
  private eatFromSafehouseKitchen(): void {
    const def = this.currentSafehouseDef;
    if (!def) return;
    const built = this.safehouseBuilt.get(def.id);
    if (!built || !built.spots.kitchen) return;
    const controller = this.opts.player.controller;
    const result = eatInKitchen(controller.health);
    if (result.healed <= 0) {
      this.opts.bus.emit('onNotification', { text: 'Du bist satt – das Leben ist schon voll.', tone: 'info', durationMs: 1800 });
      return;
    }
    controller.heal(result.healed);
    this.opts.save.updatePlayer({ health: controller.health });
    this.opts.save.save('safehouse');
    this.opts.bus.emit('onNotification', {
      text: `Mahlzeit aus der Küche (+${result.healed} Leben)`,
      tone: 'success',
      durationMs: 2200,
    });
  }

  /** Möbel-Heilung (Kühlschrank, Dusche, Waschbecken) anwenden. */
  private healFromFurniture(amount: number, label: string, verb: string): void {
    const controller = this.opts.player.controller;
    const result = applyFurnitureHeal(controller.health, amount);
    if (result.healed <= 0) {
      this.opts.bus.emit('onNotification', { text: `Du bist schon voll ausgeruht – ${label} bringt nichts mehr.`, tone: 'info', durationMs: 1800 });
      return;
    }
    controller.heal(result.healed);
    this.opts.save.updatePlayer({ health: controller.health });
    this.opts.save.save('safehouse');
    this.opts.bus.emit('onNotification', { text: `${label}: +${result.healed} Leben (${verb})`, tone: 'success', durationMs: 2000 });
  }

  /** Kühlschrank: Mahlzeit essen heilt bis zu 35 Leben. */
  private eatFromFridge(): void {
    this.healFromFurniture(FRIDGE_HEAL, 'Kühlschrank', 'gegessen');
  }

  /** Dusche oder Waschbecken: kleine Heilung. */
  private drinkOrHeal(kind: 'shower' | 'sink'): void {
    if (kind === 'shower') this.healFromFurniture(SHOWER_HEAL, 'Dusche', 'erfrischt');
    else this.healFromFurniture(SINK_HEAL, 'Waschbecken', 'gewaschen');
  }

  /** Wasserkocher/Kaffeemaschine: Tempo-Bonus in main setzen. */
  private drinkFromHome(kind: DrinkKind): void {
    const label = kind === 'coffee' ? 'Kaffee' : 'Tee';
    if (!this.opts.onDrink) {
      this.opts.bus.emit('onNotification', { text: `${label} gekocht – Tempo-Bonus aktiv.`, tone: 'success', durationMs: 1900 });
      return;
    }
    this.opts.onDrink(kind);
  }

  /** Schreibtisch: Handy-Aufträge öffnen (Missionen/Jobs). */
  private useHomeDesk(): void {
    if (this.opts.openPhoneApp) {
      this.closeLockerPanel();
      this.opts.openPhoneApp('missions');
      this.opts.bus.emit('onNotification', { text: 'Schreibtisch: Handy-Aufträge geöffnet.', tone: 'info', durationMs: 2000 });
      return;
    }
    this.opts.bus.emit('onNotification', { text: 'Am Schreibtisch: Prüfe deine Aufträge im Handy.', tone: 'info', durationMs: 2200 });
  }

  /** Nachbar-Hilfe erledigt: Belohnung auszahlen. */
  private completeHelpTask(): void {
    const help = this.neighborHelp;
    if (!help) return;
    this.neighborHelp = null;
    const controller = this.opts.player.controller;
    controller.addCash(help.reward);
    this.opts.save.updatePlayer({ cash: controller.cash });
    this.opts.save.updateHomeLife(completeNeighborHelp(this.opts.save.state.homeLife, help.reward));
    this.opts.save.save('safehouse');
    this.opts.bus.emit('onCashTransaction', { label: `Nachbarhilfe: ${help.title}`, amount: help.reward, kind: 'reward' });
    this.opts.bus.emit('onNotification', {
      text: `Nachbarhilfe erledigt: +${help.reward} $ Trinkgeld`,
      tone: 'success',
      durationMs: 2600,
    });
  }

  /** Lampe: Licht im Raum an- oder ausschalten. */
  private toggleSafehouseLamp(): void {
    const def = this.currentSafehouseDef;
    if (!def) return;
    const built = this.safehouseBuilt.get(def.id);
    if (!built || !built.spots.lamp) return;
    applySafehouseLamp(built, !built.lampOn);
    this.opts.bus.emit('onNotification', {
      text: built.lampOn ? 'Lampe an – warmes Licht' : 'Lampe aus – Raum ist dunkler',
      tone: 'info',
      durationMs: 1600,
    });
  }

  private refreshSafehouseUi(): void {
    const owned = this.opts.save.state.safehouses.owned;
    const last = this.opts.save.state.safehouses.last;
    for (const def of SAFEHOUSES) {
      this.drawSafehouseSign(def, owned.includes(def.id), last === def.id);
      const ring = this.doorGroup.getObjectByName(`SafehouseDoor_${def.id}`)?.getObjectByName('DoorRing');
      if (ring instanceof THREE.Mesh) {
        const mat = ring.material;
        if (mat instanceof THREE.MeshBasicMaterial) mat.opacity = owned.includes(def.id) ? 0.95 : 0.5;
      }
    }
    this.opts.minimap.setSafehouses(
      SAFEHOUSES.filter((def) => owned.includes(def.id)).map((def) => ({
        x: def.doorX,
        z: def.doorZ,
        color: def.accent,
        label: def.shortName,
        last: def.id === last,
      })),
    );
    const ownedGarages = this.opts.save.state.garages.owned;
    for (const def of GARAGES) {
      this.drawGarageSign(def, ownedGarages.includes(def.id));
      const ring = this.doorGroup.getObjectByName(`GarageDoor_${def.id}`)?.getObjectByName('DoorRing');
      if (ring instanceof THREE.Mesh) {
        const mat = ring.material;
        if (mat instanceof THREE.MeshBasicMaterial) mat.opacity = ownedGarages.includes(def.id) ? 0.95 : 0.5;
      }
    }
    this.opts.minimap.setGarages(
      GARAGES.filter((def) => ownedGarages.includes(def.id)).map((def) => ({
        x: def.doorX,
        z: def.doorZ,
        color: def.accent,
        label: def.shortName,
      })),
    );
    if (this.purchaseSafehouseDef || this.purchaseGarageDef) this.renderPurchasePanel();
  }

  /** Tür aufbrechen (nicht im Besitz): Einbruch, evtl. Alarmanlage, Nachbar ruft Polizei. */
  private breakIntoSafehouse(): void {
    const def = this.purchaseSafehouseDef;
    if (!def) return;
    const alarm = breakInAlarm(def);
    this.closePurchasePanel();
    this.sfx.playBuildingDoor(true);
    if (alarm) {
      this.opts.bus.emit('onNotification', {
        text: `Tür aufgebrochen! Die Alarmanlage heult – die Nachbarin ruft die Polizei (${def.name}).`,
        tone: 'warning',
        durationMs: 4200,
      });
      this.opts.onAlarmHeat?.(breakInHeat(def), `Einbruch: Alarmanlage ${def.name}`);
    } else {
      this.opts.bus.emit('onNotification', {
        text: `Tür aufgebrochen (${def.name}). Schnell wieder raus, bevor jemand kommt.`,
        tone: 'warning',
        durationMs: 3600,
      });
    }
    this.breakInSafehouse = true;
    this.performEnterSafehouse(def);
    this.furnBtn.hidden = true;
  }

  private openPurchasePanel(def: SafehouseDef): void {
    if (this.opts.save.ownsSafehouse(def.id)) {
      this.enterSafehouse(def.id);
      return;
    }
    this.purchaseSafehouseDef = def;
    this.purchaseEl.hidden = false;
    this.purchaseBreakBtn.hidden = false;
    this.purchaseMsgEl.textContent = '';
    this.purchaseMsgEl.className = 'wg-safehouse-panel__msg';
    this.renderPurchasePanel();
    this.hideHint();
  }

  private renderPurchasePanel(): void {
    if (this.purchaseGarageDef) {
      this.renderGaragePurchasePanel();
      return;
    }
    const def = this.purchaseSafehouseDef;
    if (!def) return;
    const cash = this.opts.player.controller.cash;
    const owned = this.opts.save.ownsSafehouse(def.id);
    const affordable = cash >= def.price;
    this.purchaseTitleEl.textContent = def.name;
    this.purchaseSubEl.textContent = `${def.district} · ${def.priceLabel}`;
    this.purchaseDescEl.textContent = def.description;
    this.purchasePriceEl.textContent = `Preis: ${def.price} $`;
    this.purchaseCashEl.textContent = `Konto: ${Math.round(cash)} $`;
    this.purchaseBuyBtn.disabled = owned || !affordable;
    this.purchaseBuyBtn.textContent = owned
      ? 'Schon dein'
      : affordable
        ? `Kaufen (${def.price} $)`
        : `Zu wenig Geld (${def.price} $)`;
    if (!owned && !affordable && !this.purchaseMsgEl.textContent) {
      this.purchaseMsgEl.textContent = `${def.price - Math.round(cash)} $ fehlen noch.`;
      this.purchaseMsgEl.className = 'wg-safehouse-panel__msg is-warn';
    }
  }

  private buyPurchaseSafehouse(): void {
    const def = this.purchaseSafehouseDef;
    if (!def) return;
    const controller = this.opts.player.controller;
    const result = evaluateSafehousePurchase(def.id, {
      cash: controller.cash,
      owned: this.opts.save.state.safehouses.owned,
    });
    if (!result.ok) {
      this.purchaseMsgEl.textContent = result.message;
      this.purchaseMsgEl.className = 'wg-safehouse-panel__msg is-warn';
      return;
    }
    controller.addCash(result.cashDelta);
    if (result.cashDelta !== 0) {
      this.opts.bus.emit('onCashTransaction', {
        label: `Hauskauf: ${def.name}`,
        amount: result.cashDelta,
        kind: 'purchase',
      });
    }
    this.opts.save.updatePlayer({ cash: controller.cash });
    this.opts.save.addOwnedSafehouse(result.id);
    const day = this.opts.getDay?.() ?? 1;
    this.opts.save.updateHomeLife(registerRent(this.opts.save.state.homeLife, result.id, day));
    this.opts.save.save('safehouse');
    this.refreshSafehouseUi();
    this.closePurchasePanel();
    this.opts.bus.emit('onNotification', {
      text: `${result.message} · jetzt betreten`,
      tone: 'success',
      durationMs: 3000,
    });
    this.enterSafehouse(result.id);
  }

  private openGaragePurchasePanel(def: GarageDef): void {
    if (this.opts.save.ownsGarage(def.id)) {
      this.enterGarage(def.id);
      return;
    }
    this.purchaseSafehouseDef = null;
    this.purchaseGarageDef = def;
    this.purchaseEl.hidden = false;
    this.purchaseBreakBtn.hidden = true;
    this.purchaseMsgEl.textContent = '';
    this.purchaseMsgEl.className = 'wg-safehouse-panel__msg';
    this.renderGaragePurchasePanel();
    this.hideHint();
  }

  private renderGaragePurchasePanel(): void {
    const def = this.purchaseGarageDef;
    if (!def) return;
    const cash = this.opts.player.controller.cash;
    const owned = this.opts.save.ownsGarage(def.id);
    const affordable = cash >= def.price;
    this.purchaseTitleEl.textContent = def.name;
    this.purchaseSubEl.textContent = `${def.district} · ${def.priceLabel} · 4 Stellplätze`;
    this.purchaseDescEl.textContent = def.description;
    this.purchasePriceEl.textContent = `Preis: ${def.price} $`;
    this.purchaseCashEl.textContent = `Konto: ${Math.round(cash)} $`;
    this.purchaseBuyBtn.disabled = owned || !affordable;
    this.purchaseBuyBtn.textContent = owned
      ? 'Schon dein'
      : affordable
        ? `Kaufen (${def.price} $)`
        : `Zu wenig Geld (${def.price} $)`;
    if (!owned && !affordable && !this.purchaseMsgEl.textContent) {
      this.purchaseMsgEl.textContent = `${def.price - Math.round(cash)} $ fehlen noch.`;
      this.purchaseMsgEl.className = 'wg-safehouse-panel__msg is-warn';
    }
  }

  private buyPurchaseGarage(): void {
    const def = this.purchaseGarageDef;
    if (!def) return;
    const controller = this.opts.player.controller;
    const result = evaluateGaragePurchase(def.id, {
      cash: controller.cash,
      owned: this.opts.save.state.garages.owned,
    });
    if (!result.ok) {
      this.purchaseMsgEl.textContent = result.message;
      this.purchaseMsgEl.className = 'wg-safehouse-panel__msg is-warn';
      return;
    }
    controller.addCash(result.cashDelta);
    if (result.cashDelta !== 0) {
      this.opts.bus.emit('onCashTransaction', {
        label: `Garagenkauf: ${def.name}`,
        amount: result.cashDelta,
        kind: 'purchase',
      });
    }
    this.opts.save.updatePlayer({ cash: controller.cash });
    this.opts.save.ownGarage(result.id);
    this.opts.save.save('safehouse');
    this.refreshSafehouseUi();
    this.closePurchasePanel();
    this.opts.bus.emit('onNotification', {
      text: `${result.message} · jetzt betreten`,
      tone: 'success',
      durationMs: 3000,
    });
    this.enterGarage(result.id);
  }

  private closePurchasePanel(): void {
    if (!this.purchaseSafehouseDef && !this.purchaseGarageDef && this.purchaseEl.hidden) return;
    this.purchaseSafehouseDef = null;
    this.purchaseGarageDef = null;
    this.purchaseEl.hidden = true;
  }

  private openLockerPanel(mode: 'weapons' | 'outfit' = 'weapons'): void {
    if (!this.currentSafehouseDef) return;
    const built = this.safehouseBuilt.get(this.currentSafehouseDef.id);
    if (!built) return;
    this.lockerMode = mode;
    this.lockerPanelOpen = true;
    this.lockerEl.hidden = false;
    this.lockerMsgEl.textContent = '';
    this.lockerMsgEl.className = 'wg-safehouse-panel__msg';
    const titleEl = this.lockerEl.querySelector<HTMLDivElement>('.wg-safehouse-panel__title');
    const subEl = this.lockerEl.querySelector<HTMLDivElement>('.wg-safehouse-panel__sub');
    if (titleEl) titleEl.textContent = mode === 'weapons' ? 'Waffenschrank' : 'Kleiderschrank';
    if (subEl) {
      subEl.textContent =
        mode === 'weapons'
          ? 'Waffe wechseln · Waffenkammer für Anbauteile, Plätze und Verkauf'
          : 'Outfit wechseln an Kleiderschrank oder Ankleide';
    }
    this.renderLockerPanel(built);
    this.hideHint();
  }

  private renderLockerPanel(built: BuiltSafehouse): void {
    const weaponsMode = this.lockerMode === 'weapons';
    this.lockerBodyEl.hidden = !weaponsMode;
    this.lockerDecoBtn.hidden = !weaponsMode;
    this.lockerOutfitsEl.hidden = weaponsMode;
    const weapons = this.opts.save.state.weapons.owned;
    const active = this.opts.player.combat.weaponId;
    const names: Record<string, string> = {
      fists: 'Fäuste',
      pistol: 'Pistole',
      smg: 'SMG',
      shotgun: 'Schrotflinte',
    };
    const fragment = document.createDocumentFragment();
    for (const id of weapons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `wg-safehouse-weapon${id === active ? ' is-active' : ''}`;
      btn.textContent = names[id] ?? id;
      btn.dataset.weapon = id;
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.equipFromLocker(id);
      });
      fragment.appendChild(btn);
    }
    this.lockerBodyEl.replaceChildren(fragment);
    // Kleiderschrank/Ankleide (v9.3): nur hier Outfits wechseln; Waffen nur am Waffenschrank.
    const currentOutfit = outfitById(this.opts.save.outfit).id;
    const outfitFragment = document.createDocumentFragment();
    const outfitTitle = document.createElement('div');
    outfitTitle.className = 'wg-safehouse-outfits__title';
    outfitTitle.textContent = 'Kleiderschrank · Outfit';
    outfitFragment.appendChild(outfitTitle);
    for (const outfit of OUTFITS) {
      const unlocked = this.opts.save.isOutfitUnlocked(outfit.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `wg-safehouse-outfit${outfit.id === currentOutfit ? ' is-active' : ''}${unlocked ? '' : ' is-locked'}`;
      btn.dataset.outfit = outfit.id;
      btn.dataset.locked = unlocked ? 'false' : 'true';
      btn.title = unlocked ? outfit.description : `Gesperrt – ${outfitUnlockHint(outfit.id)}`;
      btn.textContent = unlocked ? outfit.name : `${outfit.name} (gesperrt)`;
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!this.opts.save.isOutfitUnlocked(outfit.id)) {
          this.lockerMsgEl.textContent = `Gesperrt: ${outfit.name} – ${outfitUnlockHint(outfit.id)}`;
          this.lockerMsgEl.className = 'wg-safehouse-panel__msg';
          return;
        }
        this.applyOutfit(outfit.id, built);
      });
      outfitFragment.appendChild(btn);
    }
    this.lockerOutfitsEl.replaceChildren(outfitFragment);
    this.lockerDecoBtn.textContent = `Deko: ${currentSafehouseDecoLabel(built)} (wechseln)`;
  }

  private applyOutfit(id: OutfitId, built: BuiltSafehouse): void {
    this.opts.save.setOutfit(id);
    this.opts.save.save('settings');
    this.opts.onOutfitChange?.(id);
    this.renderLockerPanel(built);
    this.lockerMsgEl.textContent = `Outfit: ${outfitById(id).name}`;
    this.lockerMsgEl.className = 'wg-safehouse-panel__msg is-ok';
    this.opts.bus.emit('onNotification', { text: `Outfit gewechselt: ${outfitById(id).name}`, tone: 'info', durationMs: 1800 });
  }

  private equipFromLocker(weaponId: string): void {
    if (!this.currentSafehouseDef) return;
    const built = this.safehouseBuilt.get(this.currentSafehouseDef.id);
    if (!built) return;
    const owned = this.opts.save.state.weapons.owned;
    if (!(owned as readonly string[]).includes(weaponId)) return;
    this.opts.player.combat.equip(weaponId as (typeof owned)[number]);
    this.renderLockerPanel(built);
    this.lockerMsgEl.textContent = 'Waffe gewechselt.';
    this.lockerMsgEl.className = 'wg-safehouse-panel__msg is-ok';
  }

  private cycleSafehouseDeco(): void {
    if (!this.currentSafehouseDef) return;
    const built = this.safehouseBuilt.get(this.currentSafehouseDef.id);
    if (!built) return;
    applySafehouseDeco(built, built.deco.variant + 1);
    this.renderLockerPanel(built);
    this.lockerMsgEl.textContent = `Deko: ${currentSafehouseDecoLabel(built)}`;
    this.lockerMsgEl.className = 'wg-safehouse-panel__msg is-ok';
  }

  private closeLockerPanel(): void {
    if (!this.lockerPanelOpen && this.lockerEl.hidden) return;
    this.lockerPanelOpen = false;
    this.lockerEl.hidden = true;
  }

  // ------------------------------------------------------------ Garagen (v3.2)

  private updateInsideGarage(_step: number): void {
    const def = this.currentGarageDef;
    if (!def) return;
    const built = this.garageBuilt.get(def.id);
    if (!built) return;
    const pos = this.opts.player.controller.position;
    const touch = this.isTouchUi();
    this.nearExit = Math.hypot(pos.x - built.exitPoint.x, pos.z - built.exitPoint.z) <= 1.7;
    this.exitBtn.classList.toggle('is-touch', touch);
    if (this.exitBtn.hidden) this.exitBtn.hidden = false;
    if (this.garagePanelOpen) {
      this.hideHint();
      return;
    }
    if (this.nearExit) {
      this.showHint(touch ? 'Verlassen' : 'E: Verlassen');
    } else {
      this.showHint(touch ? 'Garage verwalten' : 'E: Garage verwalten (Herausholen/Verkaufen)');
    }
    if (this.opts.input.wasPressed('interact')) {
      if (this.nearExit) this.leave();
      else this.openGaragePanel();
    }
  }

  private performEnterGarage(def: GarageDef): void {
    let built = this.garageBuilt.get(def.id);
    if (!built) {
      built = buildGarageRoom(def);
      this.garageBuilt.set(def.id, built);
    }
    this.currentDef = null;
    this.currentSafehouseDef = null;
    this.currentGarageDef = def;
    this.activeColliders.length = 0;
    for (const box of built.colliders) this.activeColliders.push(box);

    built.scene.add(this.opts.player.rig.root);
    const spawn = garageInteriorSpawn(def);
    this.opts.player.controller.teleport(spawn.x, spawn.y, spawn.z, spawn.yaw);
    this.opts.player.camera.setYaw(spawn.yaw);
    const exit = garageExitPosition(def);
    this.opts.save.updatePlayer({
      x: exit.x,
      y: this.opts.world.getGroundHeight(exit.x, exit.z),
      z: exit.z,
      heading: exit.yaw,
    });
    this.opts.save.save('safehouse');

    this.opts.shops.setInteriorMode(true);
    this.opts.shops.closePanel();
    this.opts.autohaus.closePanel();
    this.sfx.playBuildingDoor(true);

    this.syncGarageCars(def);
    this.exitBtn.hidden = false;
    this.bannerTitleEl.textContent = def.name;
    this.bannerSubEl.textContent = `${def.district} · Deine Garage · ${this.opts.save.storedVehicles(def.id).length}/4 eingelagert`;
    this.bannerEl.hidden = false;
    this.garageMsgEl.textContent = '';
    this.garageMsgEl.className = 'wg-safehouse-panel__msg';
    this.openGaragePanel();
  }

  private performLeaveGarage(def: GarageDef, playSound: boolean): void {
    const exit = garageExitPosition(def);
    this.restoreWorldRig();
    this.opts.shops.setInteriorMode(false);
    this.opts.shops.closePanel();
    this.opts.autohaus.closePanel();
    this.closeGaragePanel();
    const groundY = this.opts.world.getGroundHeight(exit.x, exit.z);
    this.opts.save.updatePlayer({ x: exit.x, y: groundY, z: exit.z, heading: exit.yaw });
    this.opts.player.controller.teleport(exit.x, groundY, exit.z, exit.yaw);
    this.opts.player.camera.setYaw(exit.yaw);
    this.currentGarageDef = null;
    this.activeColliders.length = 0;
    this.nearExit = false;
    this.exitBtn.hidden = true;
    this.bannerEl.hidden = true;
    this.hideHint();
    if (playSound) this.sfx.playBuildingDoor(false);
  }

  /** Zeigt die eingelagerten Fahrzeuge als 3D-Modelle in den Stellplätzen. */
  private syncGarageCars(def: GarageDef): void {
    const built = this.garageBuilt.get(def.id);
    if (!built) return;
    for (const rig of this.garageRigs) {
      rig.root.removeFromParent();
      rig.dispose();
    }
    this.garageRigs = [];
    const stored = this.opts.save.storedVehicles(def.id);
    for (let i = 0; i < stored.length && i < built.bays.length; i += 1) {
      const vehicle = stored[i]!;
      const bay = built.bays[i]!;
      try {
        const spec = getVehicleSpec(vehicle.specId);
        const rig = new VehicleRig(spec);
        const tuning = sanitizeTuning(vehicle.tuning);
        rig.applyTuning(tuning);
        if (tuning.color === null && vehicle.color > 0) rig.setBodyColor(vehicle.color);
        rig.root.position.set(bay.x, 0, bay.z);
        rig.root.rotation.y = bay.heading;
        built.scene.add(rig.root);
        this.garageRigs.push(rig);
      } catch {
        // Unbekannte Fahrzeug-Spec: Platz bleibt leer.
      }
    }
  }

  private openGaragePanel(): void {
    if (!this.currentGarageDef) return;
    this.garagePanelOpen = true;
    this.garageEl.hidden = false;
    this.renderGaragePanel();
    this.hideHint();
  }

  private closeGaragePanel(): void {
    if (!this.garagePanelOpen && this.garageEl.hidden) return;
    this.garagePanelOpen = false;
    this.garageEl.hidden = true;
  }

  private renderGaragePanel(): void {
    const def = this.currentGarageDef;
    if (!def) return;
    const stored = this.opts.save.storedVehicles(def.id);
    this.garageTitleEl.textContent = def.name;
    this.garageSubEl.textContent = `${stored.length}/4 Stellplätze belegt · Kasse: ${Math.round(this.opts.player.controller.cash)} $`;
    const fragment = document.createDocumentFragment();
    if (stored.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'wg-garage-empty';
      empty.textContent = 'Noch keine Fahrzeuge eingelagert. Fahre mit einem Auto an das Garagentor und drücke E.';
      fragment.appendChild(empty);
    }
    for (const vehicle of stored) {
      const row = document.createElement('div');
      row.className = 'wg-garage-item';
      row.dataset.uid = vehicle.uid;
      const info = document.createElement('div');
      info.className = 'wg-garage-item__info';
      const name = document.createElement('strong');
      name.textContent = vehicle.name;
      const meta = document.createElement('span');
      meta.className = 'wg-garage-item__meta';
      meta.textContent = `${vehicle.plate} · Zustand ${vehicleConditionPercent(vehicle)} %${vehicle.mileage ? ` · ${vehicle.mileage.toLocaleString('de-DE')} km` : ''}${vehicle.papers ? ' · Kfz-Brief' : ''}`;
      info.append(name, meta);
      const actions = document.createElement('div');
      actions.className = 'wg-garage-item__actions';
      const takeBtn = document.createElement('button');
      takeBtn.type = 'button';
      takeBtn.className = 'wg-garage-take';
      takeBtn.textContent = 'Herausholen';
      takeBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.retrieveGarageVehicle(vehicle.uid);
      });
      const sellBtn = document.createElement('button');
      sellBtn.type = 'button';
      sellBtn.className = 'wg-garage-sell';
      sellBtn.textContent = `Verkaufen (${garageSellPrice(vehicle)} $)`;
      sellBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.sellGarageVehicle(vehicle.uid);
      });
      actions.append(takeBtn, sellBtn);
      row.append(info, actions);
      fragment.appendChild(row);
    }
    this.garageListEl.replaceChildren(fragment);
  }

  /** Aktives Fahrzeug an der Garagentür einlagern (v3.2). */
  private storeActiveVehicle(def: GarageDef): void {
    const entry = this.opts.vehicles.active;
    if (!entry) return;
    const spec = entry.physics.spec;
    const stored = this.opts.save.storedVehicles(def.id);
    const check = evaluateStoreVehicle(def.id, stored.length, {
      owned: this.opts.save.state.garages.owned,
      specId: spec.id,
      destroyed: entry.physics.destroyed,
    });
    if (!check.ok) {
      this.opts.bus.emit('onNotification', { text: check.message, tone: 'warning', durationMs: 2400 });
      return;
    }
    const uid = `veh_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
    const maxHealth = Math.max(1, Math.round(spec.maxHealth));
    const vehicle: StoredVehicle = {
      uid,
      specId: spec.id,
      name: spec.name,
      plate: makePlate(uid),
      health: Math.max(1, Math.min(maxHealth, Math.round(entry.physics.health > 0 ? entry.physics.health : maxHealth))),
      maxHealth,
      color: typeof entry.rig.bodyColor === 'number' && entry.rig.bodyColor > 0
        ? entry.rig.bodyColor
        : entry.physics.tuning.color ?? 0,
      tuning: sanitizeTuning(entry.physics.tuning),
      condition: entry.condition?.percent,
      mileage: entry.condition?.mileage,
      papers: entry.condition?.papers === true ? true : undefined,
    };
    this.opts.vehicles.exitVehicle();
    this.opts.vehicles.despawnVehicle(entry);
    this.opts.player.setOnFoot(true);
    const exit = garageExitPosition(def);
    const groundY = this.opts.world.getGroundHeight(exit.x, exit.z);
    this.opts.player.controller.teleport(exit.x, groundY, exit.z, exit.yaw);
    this.opts.player.camera.setYaw(exit.yaw);
    this.opts.save.updateVehicle(null);
    this.opts.save.updatePlayer({ x: exit.x, y: groundY, z: exit.z, heading: exit.yaw });
    this.opts.save.storeVehicle(def.id, vehicle);
    this.opts.save.save('safehouse');
    this.refreshSafehouseUi();
    this.sfx.playBuildingDoor(false);
    this.opts.bus.emit('onNotification', {
      text: `${vehicle.name} eingelagert · ${def.name} (${this.opts.save.storedVehicles(def.id).length}/4) · Kennzeichen ${vehicle.plate}`,
      tone: 'success',
      durationMs: 3400,
    });
  }

  private findGarageSpawn(ax: number, az: number): { x: number; z: number; y: number } {
    const isFree = (x: number, z: number): boolean =>
      this.opts.world.getGroundHeight(x, z) > -0.2 && this.opts.world.colliders.queryCircle(x, z, 1.7).length === 0;
    if (isFree(ax, az)) return { x: ax, y: this.opts.world.getGroundHeight(ax, az), z: az };
    for (let radius = 2; radius <= 12; radius += 2) {
      for (let i = 0; i < 12; i += 1) {
        const angle = (i / 12) * Math.PI * 2;
        const x = ax + Math.cos(angle) * radius;
        const z = az + Math.sin(angle) * radius;
        if (isFree(x, z)) return { x, y: this.opts.world.getGroundHeight(x, z), z };
      }
    }
    return { x: ax, y: this.opts.world.getGroundHeight(ax, az), z: az };
  }

  /** Gespeichertes Fahrzeug am Tor heraus holen. */
  private retrieveGarageVehicle(uid: string): void {
    const def = this.currentGarageDef;
    if (!def) return;
    const stored = this.opts.save.storedVehicles(def.id);
    const check = evaluateRetrieveVehicle(def.id, stored.length, {
      owned: this.opts.save.state.garages.owned,
      uid,
    });
    if (!check.ok) {
      this.garageMsgEl.textContent = check.message;
      this.garageMsgEl.className = 'wg-safehouse-panel__msg is-warn';
      return;
    }
    const vehicle = stored.find((v) => v.uid === uid);
    if (!vehicle) {
      this.garageMsgEl.textContent = 'Fahrzeug nicht gefunden';
      this.garageMsgEl.className = 'wg-safehouse-panel__msg is-warn';
      return;
    }
    const gate = garageGate(def);
    const spot = this.findGarageSpawn(gate.x, gate.z);
    this.opts.save.removeStoredVehicle(def.id, uid);
    this.performLeaveGarage(def, false);
    const tuning = sanitizeTuning(vehicle.tuning);
    const condition = vehicle.condition !== undefined || vehicle.mileage !== undefined || vehicle.papers === true
      ? { percent: vehicle.condition ?? 100, mileage: vehicle.mileage ?? 0, papers: vehicle.papers === true }
      : undefined;
    const entry = this.opts.vehicles.spawnVehicle(vehicle.specId, spot.x, spot.z, gate.heading, tuning, condition);
    entry.rig.applyTuning(tuning);
    if (tuning.color === null && vehicle.color > 0) entry.rig.setBodyColor(vehicle.color);
    const maxHealth = entry.physics.spec.maxHealth;
    entry.physics.health = Math.max(1, Math.min(maxHealth, vehicle.health));
    if (this.opts.vehicles.enterVehicle(entry)) {
      this.opts.player.setOnFoot(false);
    }
    this.opts.player.controller.teleport(spot.x, spot.y, spot.z, gate.heading);
    this.opts.save.updateVehicle({
      id: entry.id,
      name: entry.physics.spec.name,
      health: entry.physics.health,
      x: spot.x,
      y: 0,
      z: spot.z,
      heading: gate.heading,
      color: entry.rig.bodyColor,
    });
    this.opts.save.updatePlayer({ x: spot.x, y: spot.y, z: spot.z, heading: gate.heading });
    this.opts.save.save('safehouse');
    this.refreshSafehouseUi();
    this.opts.bus.emit('onNotification', {
      text: `${vehicle.name} herausgeholt · Kennzeichen ${vehicle.plate} · Zustand ${vehicleConditionPercent(vehicle)} %`,
      tone: 'success',
      durationMs: 3000,
    });
  }

  /** Gespeichertes Fahrzeug zum halben Preis verkaufen. */
  private sellGarageVehicle(uid: string): void {
    const def = this.currentGarageDef;
    if (!def) return;
    const stored = this.opts.save.storedVehicles(def.id);
    const vehicle = stored.find((v) => v.uid === uid) ?? null;
    const check = evaluateSellVehicle(def.id, vehicle, { owned: this.opts.save.state.garages.owned });
    if (!check.ok || !vehicle) {
      this.garageMsgEl.textContent = check.message;
      this.garageMsgEl.className = 'wg-safehouse-panel__msg is-warn';
      return;
    }
    this.opts.save.removeStoredVehicle(def.id, uid);
    const controller = this.opts.player.controller;
    controller.addCash(check.cashDelta);
    this.opts.save.updatePlayer({ cash: controller.cash });
    this.opts.bus.emit('onCashTransaction', {
      label: `Garagenverkauf: ${vehicle.name}`,
      amount: check.cashDelta,
      kind: 'sale',
    });
    this.opts.save.save('safehouse');
    this.syncGarageCars(def);
    this.renderGaragePanel();
    this.garageMsgEl.textContent = check.message;
    this.garageMsgEl.className = 'wg-safehouse-panel__msg is-ok';
    this.sfx.playCheckout();
    this.opts.bus.emit('onNotification', {
      text: `${vehicle.name} verkauft (+${check.cashDelta} $)`,
      tone: 'success',
      durationMs: 2600,
    });
  }

  private drawGarageSign(def: GarageDef, owned: boolean): void {
    const entry = this.garageSigns.get(def.id);
    const ctx = entry?.ctx;
    if (!entry || !ctx) return;
    const canvas = ctx.canvas;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(7, 11, 22, 0.95)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    // Garagen-Icon links
    const gx = 62;
    const gy = 78;
    ctx.fillStyle = def.accent;
    ctx.fillRect(gx - 34, gy - 26, 68, 48);
    ctx.fillStyle = 'rgba(7, 11, 22, 0.95)';
    ctx.fillRect(gx - 22, gy - 2, 44, 22);
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = 4;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.moveTo(gx - 20, gy + 3 + i * 6);
      ctx.lineTo(gx + 20, gy + 3 + i * 6);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2f7ff';
    ctx.font = '800 50px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(def.name, canvas.width / 2 + 36, 68, canvas.width - 140);
    ctx.fillStyle = owned ? '#7dffb2' : def.accent;
    ctx.font = '700 32px "Segoe UI", system-ui, sans-serif';
    const sub = owned
      ? 'DEINE GARAGE · E · BETRETEN'
      : `${def.district.toUpperCase()} · ${def.price} $ · E · KAUFEN`;
    ctx.fillText(sub, canvas.width / 2 + 36, 122, canvas.width - 140);
    entry.texture.needsUpdate = true;
  }

  private buildGarageDoor(def: GarageDef): void {
    const groundY = this.opts.world.getGroundHeight(def.doorX, def.doorZ);
    const group = new THREE.Group();
    group.name = `GarageDoor_${def.id}`;
    group.position.set(def.doorX, groundY, def.doorZ);
    group.rotation.y = def.doorYaw;
    const accent = new THREE.Color(def.color);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.55, metalness: 0.35 });
    const glowMat = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
    this.doorMaterials.push(postMat, glowMat);
    const postGeo = new THREE.BoxGeometry(0.34, 3.4, 0.4);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(side * 1.7, 1.7, 0);
      group.add(post);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.2, 0.42), glowMat);
      strip.position.set(side * 1.48, 1.65, 0.02);
      group.add(strip);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.36, 0.48), postMat);
    lintel.position.set(0, 3.5, 0);
    group.add(lintel);
    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.08, 0.5), glowMat);
    topStrip.position.set(0, 3.34, 0.02);
    group.add(topStrip);
    // Rolltor mit Lamellen
    for (let i = 0; i < 8; i += 1) {
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 0.34, 0.08),
        i % 2 === 0 ? postMat : new THREE.MeshStandardMaterial({ color: 0x3a404a, roughness: 0.5, metalness: 0.5 }),
      );
      slat.position.set(0, 0.25 + i * 0.38, 0.02);
      group.add(slat);
    }
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    this.garageSigns.set(def.id, { ctx, texture });
    const signMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, toneMapped: false });
    this.doorMaterials.push(signMat);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), signMat);
    sign.position.set(0, 4.15, 0.04);
    group.add(sign);
    const ringMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      toneMapped: false,
      depthWrite: false,
    });
    this.doorMaterials.push(ringMat);
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.85, 36), ringMat);
    ring.name = 'DoorRing';
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.04, 0.4);
    group.add(ring);
    this.doorGroup.add(group);
  }

  private drawSafehouseSign(def: SafehouseDef, owned: boolean, last: boolean): void {
    const entry = this.safehouseSigns.get(def.id);
    const ctx = entry?.ctx;
    if (!entry || !ctx) return;
    const canvas = ctx.canvas;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(7, 11, 22, 0.95)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    // Haus-Icon links
    const hx = 62;
    const hy = 78;
    ctx.fillStyle = def.accent;
    ctx.beginPath();
    ctx.moveTo(hx - 34, hy - 4);
    ctx.lineTo(hx, hy - 34);
    ctx.lineTo(hx + 34, hy - 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(hx - 24, hy - 4, 48, 36);
    ctx.fillStyle = 'rgba(7, 11, 22, 0.95)';
    ctx.fillRect(hx - 7, hy + 8, 14, 24);
    // Texte
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2f7ff';
    ctx.font = '800 50px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(def.name, canvas.width / 2 + 36, 68, canvas.width - 140);
    ctx.fillStyle = owned ? '#7dffb2' : def.accent;
    ctx.font = '700 32px "Segoe UI", system-ui, sans-serif';
    const sub = owned
      ? last
        ? 'DEINE WOHNUNG · E · BETRETEN'
        : 'GEKAUFT · E · BETRETEN'
      : `${def.district.toUpperCase()} · ${def.price} $ · E · KAUFEN`;
    ctx.fillText(sub, canvas.width / 2 + 36, 122, canvas.width - 140);
    entry.texture.needsUpdate = true;
  }

  private buildSafehouseDoor(def: SafehouseDef): void {
    const groundY = this.opts.world.getGroundHeight(def.doorX, def.doorZ);
    const group = new THREE.Group();
    group.name = `SafehouseDoor_${def.id}`;
    group.position.set(def.doorX, groundY, def.doorZ);
    group.rotation.y = def.doorYaw;

    const accent = new THREE.Color(def.color);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.55, metalness: 0.35 });
    const glowMat = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
    this.doorMaterials.push(postMat, glowMat);

    const postGeo = new THREE.BoxGeometry(0.28, 2.9, 0.32);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(side * 0.86, 1.45, 0);
      group.add(post);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.7, 0.34), glowMat);
      strip.position.set(side * 0.7, 1.4, 0.02);
      group.add(strip);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.32, 0.4), postMat);
    lintel.position.set(0, 3.0, 0);
    group.add(lintel);
    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 0.42), glowMat);
    topStrip.position.set(0, 2.86, 0.02);
    group.add(topStrip);

    const doorMat = new THREE.MeshStandardMaterial({
      color: 0x17110d,
      roughness: 0.55,
      metalness: 0.25,
      emissive: accent,
      emissiveIntensity: 0.14,
    });
    this.doorMaterials.push(doorMat);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.5), doorMat);
    door.position.set(0, 1.27, 0.02);
    group.add(door);
    // Haus-Symbol auf der Tür
    const houseMat = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
    this.doorMaterials.push(houseMat);
    const roof = new THREE.Mesh(new THREE.CircleGeometry(0.28, 3), houseMat);
    roof.rotation.z = Math.PI + Math.PI / 6;
    roof.position.set(0, 1.75, 0.04);
    group.add(roof);

    // Schild über der Tür (Canvas, wird nach Kauf neu gezeichnet)
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    this.safehouseSigns.set(def.id, { ctx, texture });
    const signMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, toneMapped: false });
    this.doorMaterials.push(signMat);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), signMat);
    sign.position.set(0, 3.55, 0.04);
    group.add(sign);

    // Ring am Boden
    const ringMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      toneMapped: false,
      depthWrite: false,
    });
    this.doorMaterials.push(ringMat);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.12, 36), ringMat);
    ring.name = 'DoorRing';
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.04, 0.4);
    group.add(ring);

    this.doorGroup.add(group);
  }

  // ------------------------------------------------------------ Türen in der Stadt

  private buildDoor(def: InteriorDef): THREE.CanvasTexture {
    const groundY = this.opts.world.getGroundHeight(def.doorX, def.doorZ);
    const group = new THREE.Group();
    group.name = `InteriorDoor_${def.id}`;
    group.position.set(def.doorX, groundY, def.doorZ);
    group.rotation.y = def.doorYaw;

    const accent = new THREE.Color(def.color);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x141a24, roughness: 0.6, metalness: 0.4 });
    const glowMat = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
    this.doorMaterials.push(postMat, glowMat);

    const postGeo = new THREE.BoxGeometry(0.28, 2.9, 0.32);
    const lintelGeo = new THREE.BoxGeometry(2.2, 0.32, 0.4);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(side * 0.86, 1.45, 0);
      group.add(post);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.7, 0.34), glowMat);
      strip.position.set(side * 0.7, 1.4, 0.02);
      group.add(strip);
    }
    const lintel = new THREE.Mesh(lintelGeo, postMat);
    lintel.position.set(0, 3.0, 0);
    group.add(lintel);
    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.07, 0.42), glowMat);
    topStrip.position.set(0, 2.86, 0.02);
    group.add(topStrip);

    // Türblatt (dunkel mit Lichtspalt)
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x0b111c, roughness: 0.5, metalness: 0.3, emissive: accent, emissiveIntensity: 0.12 });
    this.doorMaterials.push(doorMat);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.5), doorMat);
    door.position.set(0, 1.27, 0.02);
    group.add(door);

    // Schild über der Tür
    const tex = makeTextTexture(
      [
        { text: def.name, size: 40, color: '#f2f7ff' },
        { text: 'E · BETRETEN', size: 26, color: `#${def.color.toString(16).padStart(6, '0')}`, weight: 700 },
      ],
      { width: 560, height: 150, bg: 'rgba(7, 11, 22, 0.94)', border: `#${def.color.toString(16).padStart(6, '0')}` },
    );
    this.doorTextures.push(tex);
    const signMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false });
    this.doorMaterials.push(signMat);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.8), signMat);
    sign.position.set(0, 3.55, 0.04);
    group.add(sign);

    // Ring am Boden
    const ringMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
    this.doorMaterials.push(ringMat);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.12, 36), ringMat);
    ring.name = 'DoorRing';
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.04, 0.4);
    group.add(ring);

    this.doorGroup.add(group);
    return tex;
  }

  /** Debug: Schießstand-Übung in Ammu-Neon starten (für Browser-Tests). */
  debugStartRange(exercise: RangeExerciseId = 'precision'): boolean {
    if (this.currentDef?.id !== 'ammuNeon') return false;
    this.startRangeExercise(exercise);
    return this.rangeState !== null && this.rangeState.active;
  }

  /** Debug: Zustand der Schießstand-Übung (Kopie) oder null. */
  debugRangeState(): ShootingRangeState | null {
    return this.rangeState ? { ...this.rangeState } : null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.forceLeave();
    this.unsubLlm?.();
    this.rangeShotUnsub?.();
    this.rangeShotUnsub = null;
    window.removeEventListener('keydown', this.handleSafehouseKeyDown);
    this.unsubscribeSave?.();
    this.unsubscribeSave = null;
    for (const built of this.built.values()) {
      built.scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) {
            const map = (material as THREE.MeshStandardMaterial).map as THREE.Texture | undefined;
            const sharedMaps: THREE.Texture[] = Array.from(sharedWindowTextures.values());
            if (map && !sharedMaps.includes(map)) map.dispose();
            material.dispose();
          }
        }
      });
    }
    this.built.clear();
    for (const built of this.safehouseBuilt.values()) disposeSafehouseRoom(built);
    this.safehouseBuilt.clear();
    for (const sign of this.safehouseSigns.values()) sign.texture.dispose();
    this.safehouseSigns.clear();
    for (const rig of this.garageRigs) {
      rig.root.removeFromParent();
      rig.dispose();
    }
    this.garageRigs = [];
    for (const built of this.garageBuilt.values()) disposeGarageRoom(built);
    this.garageBuilt.clear();
    for (const sign of this.garageSigns.values()) sign.texture.dispose();
    this.garageSigns.clear();
    this.doorGroup.removeFromParent();
    for (const material of this.doorMaterials) material.dispose();
    for (const texture of this.doorTextures) texture.dispose();
    for (const texture of sharedWindowTextures.values()) texture.dispose();
    sharedWindowTextures.clear();
    this.fadeEl.remove();
    this.hintEl.remove();
    this.exitBtn.remove();
    this.bannerEl.remove();
    this.rangeEl.remove();
    this.purchaseEl.remove();
    this.lockerEl.remove();
    this.garageEl.remove();
    this.furnBtn.remove();
    this.furnEl.remove();
    this.tvEl.remove();
    this.detachFurniturePointerHandlers();
    this.npcUi.dispose();
    this.sfx.dispose();
  }
}
