import * as THREE from 'three';
import type { AudioEngine, NoiseLoopVoice, SirenVoice } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { WebGtaEvents } from '../core/events';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import type { VehicleManager } from '../vehicle/VehicleManager';
import type { VfxSystem } from '../vfx/VfxSystem';
import type { World } from '../world';
import type { PoliceSystem } from '../police/PoliceSystem';
import {
  EMERGENCY_DRIVE_SPEED,
  EMERGENCY_SCENE_RANGE,
  FIRE_SPRAY_POWER,
  FIRE_SPRAY_RANGE,
  FIRETRUCK_SPRAY_POWER,
  PARAMEDIC_RANGE,
  RESPONDER_LINGER_SEC,
  canDispatch,
  createFire,
  emergencyReward,
  needsParamedic,
  paramedicHeal,
  nearestEmergencyStation,
  stepEmergencyDrive,
  stepFire,
  waterPowerAt,
  type EmergencyService,
  type EmergencyStation,
  type EmergencyVehicleKind,
  type FireKind,
  type FireState,
} from './emergencyLogic';
import { AMBULANCE_ID, FIRETRUCK_ID, registerEmergencyVehicles } from './emergencyVehicles';

export interface EmergencySystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  audio: AudioEngine | null;
  vfx: VfxSystem;
  world: World;
  player: PlayerModule;
  vehicles: VehicleManager;
  police: PoliceSystem;
  save: SaveManager;
  preset: GraphicsPresetName;
  random?: () => number;
}

type EmergencyVehicleEntry = ReturnType<VehicleManager['spawnVehicle']>;

interface FireRecord {
  state: FireState;
  fxTimer: number;
  smokeTimer: number;
  visual: THREE.Object3D | null;
}

interface Responder {
  kind: 'paramedic' | 'firefighter';
  group: THREE.Group;
  active: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  callId: number;
  fireId: number;
  spraying: boolean;
  treating: boolean;
  linger: number;
}

interface PendingCrew {
  kind: 'firefighter' | 'paramedic';
  fireId: number;
  count: number;
}

interface EmergencyUnit {
  id: number;
  kind: EmergencyVehicleKind;
  entry: EmergencyVehicleEntry;
  callId: number;
  retireAt: number | null;
  /** Anfahrt von der Wache zum Einsatzort, danach vor Ort. */
  phase: 'driving' | 'onScene';
  station: EmergencyStation;
  targetX: number;
  targetZ: number;
  pendingCrew: PendingCrew | null;
  crewSpawned: boolean;
  lightGroup: THREE.Group | null;
}

interface EmergencyCall {
  id: number;
  service: 'fire' | 'ambulance';
  fireIds: number[];
  /** true = der Spieler selbst ist der Verletzte. */
  patientIsPlayer: boolean;
  patientId: number;
  unitId: number;
  playerDrove: boolean;
  completed: boolean;
  completedAt: number;
  rewarded: boolean;
}

interface Patient {
  id: number;
  x: number;
  y: number;
  z: number;
  progress: number;
  done: boolean;
  group: THREE.Group;
}

export interface EmergencyDebugState {
  fires: Array<{ id: number; kind: FireKind; x: number; z: number; health: number; active: boolean }>;
  activeFires: number;
  responders: Array<{ kind: string; x: number; z: number; spraying: boolean; treating: boolean }>;
  units: Array<{
    kind: string;
    x: number;
    z: number;
    callId: number;
    phase: string;
    stationId: string;
    crewSpawned: boolean;
  }>;
  calls: Array<{ id: number; service: string; completed: boolean; playerDrove: boolean; rewarded: boolean }>;
  patients: Array<{ x: number; z: number; progress: number; done: boolean }>;
  playerSpraying: boolean;
  lastReward: number;
  totalRewards: number;
  completedJobs: number;
}

const MAX_FIRES = 6;
const MAX_RESPONDERS = 8;

/**
 * Notdienste:
 * - Brände (Autos, Mülltonnen, kleine Gebäudebrände) mit Flammen, Rauch und Löschen per Wasser
 * - Feuerwehrauto mit Feuerwehrleuten, Krankenwagen mit Sanitätern (versorgen auch den Spieler)
 * - Spieler kann die Einsatzfahrzeuge selbst fahren und bekommt für gelöste Einsätze Geld
 * - Notruf 110/112 über das Handy (App „Notruf“) löst Einsätze aus
 */
export class EmergencySystem {
  private readonly scene: THREE.Scene;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly audio: AudioEngine | null;
  private readonly vfx: VfxSystem;
  private readonly world: World;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly police: PoliceSystem;
  private readonly save: SaveManager;
  private readonly preset: GraphicsPresetName;
  private readonly random: () => number;
  private readonly unsubscribers: Array<() => void> = [];

  private readonly fires: FireRecord[] = [];
  private readonly responders: Responder[] = [];
  private readonly units: EmergencyUnit[] = [];
  private readonly calls: EmergencyCall[] = [];
  private readonly patients: Patient[] = [];

  private time = 0;
  private nextId = 1;
  private lastDispatchAt = Number.NEGATIVE_INFINITY;
  private lastReward = 0;
  private totalRewards = 0;
  private completedJobs = 0;
  private playerSpraying = false;
  private disposed = false;

  private sirenVoice: SirenVoice | null = null;
  private sirenRetry = 0;
  // Blaulicht: zwei abwechselnd blinkende Leuchtkörper pro Einsatzfahrzeug.
  private readonly alertRedMat: THREE.MeshBasicMaterial;
  private readonly alertBlueMat: THREE.MeshBasicMaterial;
  private readonly alertGeo = new THREE.SphereGeometry(0.17, 8, 6);
  private fireVoice: NoiseLoopVoice | null = null;
  private waterVoice: NoiseLoopVoice | null = null;

  // Gemeinsame Materialien/Geometrien für Figuren und Brand-Visuals.
  private readonly mats: Record<string, THREE.Material>;
  private readonly trashGeo = new THREE.CylinderGeometry(0.34, 0.3, 0.95, 8).translate(0, 0.48, 0);
  private readonly trashMat: THREE.Material;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(options: EmergencySystemOptions) {
    this.scene = options.scene;
    this.bus = options.bus;
    this.audio = options.audio;
    this.vfx = options.vfx;
    this.world = options.world;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.police = options.police;
    this.save = options.save;
    this.preset = options.preset;
    this.random = options.random ?? Math.random;
    registerEmergencyVehicles();

    const mk = (color: number, emissive = 0x000000, emissiveIntensity = 0): THREE.Material => {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.08, emissive, emissiveIntensity });
      this.materials.push(mat);
      return mat;
    };
    this.mats = {
      skin: mk(0xc99a76),
      white: mk(0xf1f4f8),
      red: mk(0xc41f2f, 0x5a0a10, 0.25),
      fireCoat: mk(0x1b2430),
      yellow: mk(0xffd23f, 0x6a5600, 0.3),
      dark: mk(0x14171c),
      blue: mk(0x2f6bff),
    };
    this.trashMat = mk(0x2a2f36);
    this.geometries.push(this.trashGeo);
    this.alertRedMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false });
    this.alertBlueMat = new THREE.MeshBasicMaterial({ color: 0x2a6bff, toneMapped: false });
    this.geometries.push(this.alertGeo);

    for (let i = 0; i < MAX_RESPONDERS; i += 1) {
      const kind: Responder['kind'] = i % 2 === 0 ? 'firefighter' : 'paramedic';
      const group = this.createResponderModel(kind);
      group.visible = false;
      this.scene.add(group);
      this.responders.push({
        kind,
        group,
        active: false,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        callId: -1,
        fireId: -1,
        spraying: false,
        treating: false,
        linger: 0,
      });
    }

    this.unsubscribers.push(
      this.bus.on('onVehicleExplode', ({ position }) => {
        this.onVehicleExplode(position.x, position.y, position.z);
      }),
    );
  }

  private createResponderModel(kind: Responder['kind']): THREE.Group {
    const group = new THREE.Group();
    group.name = kind === 'firefighter' ? 'Firefighter' : 'Paramedic';
    const track = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
      this.geometries.push(g);
      return g;
    };
    const coatMat = kind === 'firefighter' ? this.mats.fireCoat! : this.mats.white!;
    const accentMat = kind === 'firefighter' ? this.mats.yellow! : this.mats.red!;
    const legsMat = this.mats.dark!;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number): void => {
      const mesh = new THREE.Mesh(track(geo), mat);
      mesh.position.y = y;
      group.add(mesh);
    };
    add(new THREE.BoxGeometry(0.5, 0.62, 0.28), coatMat, 1.16);
    add(new THREE.BoxGeometry(0.54, 0.16, 0.32), accentMat, 1.18);
    add(new THREE.BoxGeometry(0.14, 0.56, 0.16).translate(0.33, 1.15, 0.05), coatMat, 0);
    add(new THREE.BoxGeometry(0.14, 0.56, 0.16).translate(-0.33, 1.15, 0.05), coatMat, 0);
    add(new THREE.BoxGeometry(0.18, 0.74, 0.2).translate(0.14, 0.37, 0), legsMat, 0);
    add(new THREE.BoxGeometry(0.18, 0.74, 0.2).translate(-0.14, 0.37, 0), legsMat, 0);
    add(new THREE.SphereGeometry(0.14, 10, 7), this.mats.skin!, 1.62);
    if (kind === 'firefighter') {
      add(new THREE.SphereGeometry(0.19, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), accentMat, 1.68);
    } else {
      add(new THREE.BoxGeometry(0.3, 0.1, 0.32), this.mats.white!, 1.76);
      add(new THREE.BoxGeometry(0.3, 0.06, 0.06), this.mats.red!, 1.79);
    }
    return group;
  }

  // ------------------------------------------------------------ Öffentliche Schnittstelle

  /** Notruf über das Handy (App „Notruf“): 110/112. */
  call(service: EmergencyService): { ok: boolean; reason?: string } {
    if (this.disposed) return { ok: false, reason: 'disposed' };
    if (!canDispatch(this.time, this.lastDispatchAt)) {
      const wait = Math.max(1, Math.ceil(6 - (this.time - this.lastDispatchAt)));
      this.bus.emit('onNotification', {
        text: `Notrufzentrale: Bitte in ${wait} s erneut versuchen.`,
        tone: 'info',
        durationMs: 2200,
      });
      return { ok: false, reason: 'cooldown' };
    }
    this.lastDispatchAt = this.time;
    if (service === 'police') {
      this.police.requestBackup();
      this.audio?.playRadioChatter(0.9);
      this.bus.emit('onNotification', {
        text: 'Notruf 110: Polizei verständigt – eine Streife fährt zum Ort.',
        tone: 'info',
        durationMs: 2800,
      });
      return { ok: true };
    }
    if (service === 'fire') {
      this.dispatchFire();
      return { ok: true };
    }
    this.dispatchAmbulance();
    return { ok: true };
  }

  private dispatchFire(): void {
    let fire = this.fires.find((f) => f.state.active);
    if (!fire) {
      const pos = this.findSpotNear(this.player.controller.position.x, this.player.controller.position.z, 9, 15, 0.9);
      fire = this.addFire('trash', pos.x, pos.z);
    }
    const callId = this.nextId++;
    const crew = this.preset === 'low' ? 1 : 2;
    const unit = this.spawnUnit('firetruck', fire.state.x, fire.state.z, callId);
    const call: EmergencyCall = {
      id: callId,
      service: 'fire',
      fireIds: [fire.state.id],
      patientIsPlayer: false,
      patientId: -1,
      unitId: unit ? unit.id : -1,
      playerDrove: false,
      completed: false,
      completedAt: 0,
      rewarded: false,
    };
    this.calls.push(call);
    if (unit) {
      // Die Feuerwehrleute steigen erst am Einsatzort aus (siehe updateUnits/arriveUnit).
      unit.pendingCrew = { kind: 'firefighter', fireId: fire.state.id, count: crew };
    }
    this.audio?.playRadioChatter(1);
    this.bus.emit('onNotification', {
      text: 'Notruf 112: Feuerwehr rückt von der Wache aus und fährt zum Einsatzort.',
      tone: 'warning',
      durationMs: 3400,
    });
  }

  private dispatchAmbulance(): void {
    const controller = this.player.controller;
    const playerHurt = needsParamedic(controller.health);
    let patient: Patient | null = null;
    if (!playerHurt) {
      const pos = this.findSpotNear(controller.position.x, controller.position.z, 7, 12, 0.8);
      const y = this.world.getGroundHeight(pos.x, pos.z);
      const group = this.createPatientModel();
      const gy = this.world.getGroundHeight(pos.x, pos.z);
      group.position.set(pos.x, gy + 0.18, pos.z);
      group.visible = true;
      this.scene.add(group);
      patient = { id: this.nextId++, x: pos.x, y, z: pos.z, progress: 0, done: false, group };
      this.patients.push(patient);
    }
    const callId = this.nextId++;
    const crew = this.preset === 'low' ? 1 : 2;
    const anchorX = patient ? patient.x : controller.position.x;
    const anchorZ = patient ? patient.z : controller.position.z;
    const unit = this.spawnUnit('ambulance', anchorX, anchorZ, callId);
    const call: EmergencyCall = {
      id: callId,
      service: 'ambulance',
      fireIds: [],
      patientIsPlayer: patient === null,
      patientId: patient ? patient.id : -1,
      unitId: unit ? unit.id : -1,
      playerDrove: false,
      completed: false,
      completedAt: 0,
      rewarded: false,
    };
    this.calls.push(call);
    if (unit) {
      // Die Sanitäter steigen erst am Einsatzort aus (siehe updateUnits/arriveUnit).
      unit.pendingCrew = { kind: 'paramedic', fireId: -1, count: crew };
    }
    this.audio?.playRadioChatter(1);
    this.bus.emit('onNotification', {
      text: playerHurt
        ? 'Notruf 112: Krankenwagen rückt vom Krankenhaus aus und fährt zu dir.'
        : 'Notruf 112: Krankenwagen rückt vom Krankenhaus aus zum Patienten.',
      tone: 'warning',
      durationMs: 3200,
    });
  }

  /** Debug/Test: Brand an einer Stelle legen. */
  spawnFireAt(kind: FireKind, x: number, z: number): number {
    const fire = this.addFire(kind, x, z);
    return fire.state.id;
  }

  /**
   * Feuerwehr-Nebenjob (ab v4.2): Brandstelle für den Job legen. Zählt nicht
   * gegen das normale Brandlimit und wird nicht von Notruf-Bränden verdrängt.
   * Visuelle Effekte, Rauch und Klang laufen über die vorhandene Feuer-Logik.
   */
  spawnJobFire(kind: FireKind, x: number, z: number): number {
    const fire = this.addFire(kind, x, z, true);
    return fire.state.id;
  }

  /** Zustand eines einzelnen Brandes (für Job-Fortschritt). */
  getFireStateById(id: number): { active: boolean; health: number; maxHealth: number; x: number; z: number; kind: FireKind } | null {
    const fire = this.fires.find((f) => f.state.id === id);
    if (!fire) return null;
    return {
      active: fire.state.active,
      health: fire.state.health,
      maxHealth: fire.state.maxHealth,
      x: fire.state.x,
      z: fire.state.z,
      kind: fire.state.kind,
    };
  }

  /**
   * Wasser auf einen Job-Brand geben (Wasserwerfer). Nutzt stepFire und den
   * vorhandenen Wasserstrahl-Effekt; liefert true, solange das Feuer brennt.
   */
  sprayJobFire(id: number, dt: number, waterPower: number, from?: { x: number; y: number; z: number }): boolean {
    const fire = this.fires.find((f) => f.state.id === id);
    if (!fire || !fire.state.active) return false;
    const step = Math.min(Math.max(dt, 0), 0.12);
    if (step <= 0) return true;
    fire.state = stepFire(fire.state, step, Math.max(0, waterPower));
    if (from) {
      const dir = { x: fire.state.x - from.x, y: fire.state.y + 0.6 - from.y, z: fire.state.z - from.z };
      this.vfx.spawnWaterSpray(from, dir, this.preset === 'low' ? 3 : 6);
    }
    if (!fire.state.active) this.extinguishRecord(fire);
    return fire.state.active;
  }

  /** Job-Brand gezielt beenden/aufräumen (Abbruch oder Abschluss). */
  clearJobFire(id: number): void {
    const fire = this.fires.find((f) => f.state.id === id);
    if (!fire || !fire.state.active) return;
    this.extinguishRecord(fire);
  }

  /** Wasserstrahl-Geräusch für den Job-Wasserwerfer ansteuern. */
  markExternalSpraying(): void {
    this.playerSpraying = true;
  }

  /** Debug/Test: aktives Feuer sofort löschen. */
  debugExtinguishAll(): void {
    for (const fire of this.fires) {
      if (fire.state.active) fire.state = { ...fire.state, health: 0, active: false };
    }
  }

  private addFire(kind: FireKind, x: number, z: number, force = false): FireRecord {
    // Alte, erloschene Brände aufräumen, bevor neue dazukommen.
    if (!force) {
      let activeCount = 0;
      for (const f of this.fires) if (f.state.active) activeCount += 1;
      const limit = this.preset === 'low' ? 3 : MAX_FIRES;
      if (activeCount >= limit) {
        const oldest = this.fires.find((f) => f.state.active);
        if (oldest) this.extinguishRecord(oldest);
      }
    }
    const y = this.world.getGroundHeight(x, z);
    const record: FireRecord = {
      state: createFire(this.nextId++, kind, x, y, z),
      fxTimer: 0,
      smokeTimer: 0,
      visual: null,
    };
    if (kind === 'trash') {
      const mesh = new THREE.Mesh(this.trashGeo, this.trashMat);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      record.visual = mesh;
    }
    this.fires.push(record);
    return record;
  }

  private extinguishRecord(record: FireRecord): void {
    record.state = { ...record.state, health: 0, active: false };
    if (record.visual) {
      record.visual.visible = false;
    }
    const gy = record.state.y;
    this.vfx.spawnSmoke({ x: record.state.x, y: gy + 1, z: record.state.z }, { count: 5, size: 1.8, life: 2.2, brightness: 0.5, rise: 1.8 });
  }

  private onVehicleExplode(x: number, y: number, z: number): void {
    // Nur Brände in Spielernähe anlegen (Performance, Low-Preset: weniger).
    const px = this.player.controller.position.x;
    const pz = this.player.controller.position.z;
    if (Math.hypot(x - px, z - pz) > 140) return;
    if (this.fires.some((f) => f.state.active && Math.hypot(f.state.x - x, f.state.z - z) < 5)) return;
    const fire = this.addFire('car', x, z);
    void y;
    // Kurzer Hinweis, dass die Feuerwehr über 112 gerufen werden kann.
    if (!this.fires.some((f) => f.state.active && f !== fire)) {
      this.bus.emit('onNotification', {
        text: 'Ein Auto brennt! Wähle im Handy „Notruf“ → 112 Feuerwehr.',
        tone: 'warning',
        durationMs: 3000,
      });
    }
  }

  private createPatientModel(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'Patient';
    const track = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
      this.geometries.push(g);
      return g;
    };
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.3, 1.25)), this.mats.blue!);
    body.position.set(0, 0.16, 0);
    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.14, 10, 7)), this.mats.skin!);
    head.position.set(0, 0.22, -0.72);
    group.add(body, head);
    group.rotation.y = this.random() * Math.PI * 2;
    return group;
  }

  // ------------------------------------------------------------ Einsatzkräfte & Fahrzeuge

  private findSpotNear(ax: number, az: number, minR: number, maxR: number, clearance: number): { x: number; z: number } {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const angle = this.random() * Math.PI * 2;
      const radius = minR + this.random() * (maxR - minR);
      const x = ax + Math.cos(angle) * radius;
      const z = az + Math.sin(angle) * radius;
      const y = this.world.getGroundHeight(x, z);
      if (y < -0.2) continue;
      if (this.world.colliders.queryCircle(x, z, clearance).length === 0) return { x, z };
    }
    return { x: ax + 3, z: az + 3 };
  }

  /**
   * Spawnt das Einsatzfahrzeug an seiner Wache bzw. am Krankenhaus und lässt es
   * selbstständig zum Einsatzort fahren. Einsatzkräfte steigen erst dort aus.
   */
  private spawnUnit(kind: EmergencyVehicleKind, sceneX: number, sceneZ: number, callId: number): EmergencyUnit | null {
    const station = nearestEmergencyStation(kind === 'ambulance' ? 'ambulance' : 'fire', sceneX, sceneZ);
    const spot = this.findSpotNear(station.x, station.z, 4, 16, 3.6);
    const heading = Math.atan2(sceneX - spot.x, sceneZ - spot.z);
    const entry = this.vehicles.spawnVehicle(kind === 'ambulance' ? AMBULANCE_ID : FIRETRUCK_ID, spot.x, spot.z, heading);
    const unit: EmergencyUnit = {
      id: this.nextId++, kind, entry, callId, retireAt: null,
      phase: 'driving',
      station,
      targetX: sceneX,
      targetZ: sceneZ,
      pendingCrew: null,
      crewSpawned: false,
      lightGroup: this.createUnitLights(entry),
    };
    this.units.push(unit);
    return unit;
  }

  /** Blaulicht am Dach des Einsatzfahrzeugs (rot/blau, blinkt in updateUnits). */
  private createUnitLights(entry: EmergencyVehicleEntry): THREE.Group {
    const group = new THREE.Group();
    group.name = 'Einsatz-Blaulicht';
    const height = entry.physics.spec.height + 0.14;
    const red = new THREE.Mesh(this.alertGeo, this.alertRedMat);
    red.position.set(-0.22, height, 0.1);
    const blue = new THREE.Mesh(this.alertGeo, this.alertBlueMat);
    blue.position.set(0.22, height, 0.1);
    group.add(red, blue);
    entry.rig.root.add(group);
    return group;
  }

  /** Einsatzkräfte steigen am Einsatzort aus dem Fahrzeug. */
  private arriveUnit(unit: EmergencyUnit): void {
    if (unit.phase !== 'driving') return;
    unit.phase = 'onScene';
    const p = unit.entry.physics;
    p.vx = 0;
    p.vz = 0;
    p.vLong = 0;
    p.speed = 0;
    p.braking = true;
    if (!unit.crewSpawned && unit.pendingCrew) {
      unit.crewSpawned = true;
      for (let i = 0; i < unit.pendingCrew.count; i += 1) {
        this.spawnResponder(unit.pendingCrew.kind, unit, unit.callId, unit.pendingCrew.fireId, i);
      }
      this.audio?.playDoorSlam();
    }
  }

  private spawnResponder(
    kind: Responder['kind'],
    unit: EmergencyUnit,
    callId: number,
    fireId: number,
    slot: number,
  ): void {
    let found: Responder | null = null;
    for (const r of this.responders) {
      if (!r.active && r.kind === kind) {
        found = r;
        break;
      }
    }
    if (!found) {
      // Notfalls einen Responder der anderen Art nehmen und umwidmen ist nicht nötig; Pool reicht (4+4).
      for (const r of this.responders) {
        if (!r.active) {
          found = r;
          break;
        }
      }
    }
    if (!found) return;
    const h = unit.entry.physics.heading;
    const side = slot % 2 === 0 ? 1 : -1;
    const back = slot < 2 ? -1.8 : -3.6;
    const x = unit.entry.physics.x + Math.cos(h) * side * 2.2 + Math.sin(h) * back;
    const z = unit.entry.physics.z - Math.sin(h) * side * 2.2 + Math.cos(h) * back;
    found.active = true;
    found.x = x;
    found.y = this.world.getGroundHeight(x, z);
    found.z = z;
    found.yaw = h;
    found.callId = callId;
    found.fireId = fireId;
    found.spraying = false;
    found.treating = false;
    found.linger = 0;
    found.group.visible = true;
    found.group.position.set(x, found.y, z);
  }

  // ------------------------------------------------------------ Frame-Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(Math.max(dt, 0), 0.12);
    if (step <= 0) return;
    this.time += step;
    this.playerSpraying = false;

    this.updateFires(step);
    this.updateCalls(step);
    this.updateResponders(step);
    this.updatePatients(step);
    this.updateUnits(step);
    this.updateAudio(step);
  }

  private updateFires(step: number): void {
    const active = this.fires.filter((f) => f.state.active);
    if (active.length === 0) return;
    const low = this.preset === 'low';
    // Feuerwehrleute / Spieler im Feuerwehrauto üben Wasser aus.
    for (const fire of this.fires) {
      if (!fire.state.active) continue;
      let water = 0;
      for (const r of this.responders) {
        if (!r.active || r.kind !== 'firefighter' || r.fireId !== fire.state.id) continue;
        if (Math.hypot(r.x - fire.state.x, r.z - fire.state.z) <= FIRE_SPRAY_RANGE && r.spraying) {
          water += waterPowerAt(Math.hypot(r.x - fire.state.x, r.z - fire.state.z), FIRE_SPRAY_POWER);
        }
      }
      if (water > 0) {
        fire.state = stepFire(fire.state, step, water);
        if (!fire.state.active) {
          this.extinguishRecord(fire);
          continue;
        }
      } else {
        fire.state = stepFire(fire.state, step, 0);
        if (!fire.state.active) {
          this.extinguishRecord(fire);
          continue;
        }
      }
    }
    // Partikel (auf Low sparsamer).
    for (const fire of this.fires) {
      if (!fire.state.active) continue;
      const s = fire.state;
      const size = s.kind === 'trash' ? 0.75 : s.kind === 'car' ? 1.25 : 1.05;
      const yBase = s.y + (s.kind === 'trash' ? 0.75 : 0.45);
      fire.fxTimer -= step;
      if (fire.fxTimer <= 0) {
        fire.fxTimer = low ? 0.22 : 0.11;
        const count = low ? 2 : s.kind === 'trash' ? 4 : 6;
        this.vfx.spawnFire({ x: s.x, y: yBase, z: s.z }, { count, size, life: 0.6 });
      }
      fire.smokeTimer -= step;
      if (fire.smokeTimer <= 0) {
        fire.smokeTimer = low ? 0.6 : 0.3;
        this.vfx.spawnSmoke(
          { x: s.x, y: yBase + 1.0, z: s.z },
          { count: low ? 1 : 2, size: size * 1.7, life: 2.4, rise: 2.0, brightness: 0.16, color: [0.45, 0.45, 0.5] },
        );
      }
    }
  }

  private updateCalls(step: number): void {
    const controller = this.player.controller;
    const activeEntry = this.vehicles.active;
    for (const call of this.calls) {
      const unit = this.units.find((u) => u.id === call.unitId);
      // Spieler fährt das Einsatzfahrzeug in Einsatzort-Nähe?
      if (!call.playerDrove && unit && activeEntry === unit.entry) {
        const vp = unit.entry.physics;
        let sceneX = controller.position.x;
        let sceneZ = controller.position.z;
        if (call.service === 'fire') {
          const fire = this.fires.find((f) => call.fireIds.includes(f.state.id) && f.state.active)
            ?? this.fires.find((f) => call.fireIds.includes(f.state.id));
          if (fire) {
            sceneX = fire.state.x;
            sceneZ = fire.state.z;
          }
        } else if (!call.patientIsPlayer) {
          const patient = this.patients.find((p) => p.id === call.patientId);
          if (patient) {
            sceneX = patient.x;
            sceneZ = patient.z;
          }
        } else {
          sceneX = controller.position.x;
          sceneZ = controller.position.z;
        }
        if (Math.hypot(vp.x - sceneX, vp.z - sceneZ) <= EMERGENCY_SCENE_RANGE) {
          call.playerDrove = true;
        }
      }
      // Spieler im Feuerwehrauto: Wasserwerfer auf nächsten Brand in Reichweite.
      if (call.service === 'fire' && activeEntry && activeEntry.physics.spec.id === FIRETRUCK_ID && !activeEntry.physics.destroyed) {
        const p = activeEntry.physics;
        for (const fire of this.fires) {
          if (!fire.state.active || !call.fireIds.includes(fire.state.id)) continue;
          const dist = Math.hypot(p.x - fire.state.x, p.z - fire.state.z);
          if (dist > FIRE_SPRAY_RANGE) continue;
          call.playerDrove = true;
          this.playerSpraying = true;
          const power = waterPowerAt(dist, FIRETRUCK_SPRAY_POWER);
          fire.state = stepFire(fire.state, step, power);
          if (!fire.state.active) {
            this.extinguishRecord(fire);
          }
          const from = { x: p.x + Math.sin(p.heading) * 1.8, y: 1.4, z: p.z + Math.cos(p.heading) * 1.8 };
          const dir = { x: fire.state.x - from.x, y: fire.state.y + 0.6 - from.y, z: fire.state.z - from.z };
          this.vfx.spawnWaterSpray(from, dir, this.preset === 'low' ? 3 : 6);
        }
      }
      // Abschluss prüfen.
      if (!call.completed) {
        let done = false;
        if (call.service === 'fire') {
          done = call.fireIds.every((id) => {
            const fire = this.fires.find((f) => f.state.id === id);
            return !fire || !fire.state.active;
          });
        } else if (call.patientIsPlayer) {
          done = !needsParamedic(controller.health) && this.responders.some((r) => r.callId === call.id && r.treating);
        } else {
          const patient = this.patients.find((p) => p.id === call.patientId);
          done = patient ? patient.done : false;
        }
        if (done) this.completeCall(call);
      }
    }
  }

  private completeCall(call: EmergencyCall): void {
    call.completed = true;
    call.completedAt = this.time;
    if (call.rewarded) return;
    call.rewarded = true;
    const reward = emergencyReward(call.service, call.playerDrove);
    this.lastReward = reward;
    if (reward > 0) {
      const controller = this.player.controller;
      controller.addCash(reward);
      this.totalRewards += reward;
      this.completedJobs += 1;
      const justice = this.save.state.justice;
      this.save.updateJustice({
        emergencyJobs: justice.emergencyJobs + 1,
        emergencyEarnings: justice.emergencyEarnings + reward,
      });
      this.save.updatePlayer({ cash: controller.cash });
      this.save.save('auto');
      this.bus.emit('onCashTransaction', {
        label: call.service === 'fire' ? 'Feuerwehr: Brand gelöscht' : 'Krankenwagen: Patient versorgt',
        amount: reward,
        kind: 'reward',
      });
      this.bus.emit('onNotification', {
        text: call.service === 'fire'
          ? `Brand gelöscht! Belohnung: $${reward}`
          : `Patient versorgt! Belohnung: $${reward}`,
        tone: 'success',
        durationMs: 3400,
      });
    } else {
      this.bus.emit('onNotification', {
        text: call.service === 'fire' ? 'Feuer gelöscht.' : 'Patient versorgt.',
        tone: 'success',
        durationMs: 2400,
      });
    }
    // Einsatzfahrzeug und Personal nach kurzer Zeit abrücken lassen.
    const unit = this.units.find((u) => u.id === call.unitId);
    if (unit) unit.retireAt = this.time + RESPONDER_LINGER_SEC;
    this.audio?.playRadioChatter(0.7);
  }

  private updateResponders(step: number): void {
    for (const r of this.responders) {
      if (!r.active) continue;
      const call = this.calls.find((c) => c.id === r.callId);
      if (!call) {
        this.deactivateResponder(r);
        continue;
      }
      let tx: number;
      let tz: number;
      let acting = false;
      if (r.kind === 'firefighter') {
        const fire = this.fires.find((f) => f.state.id === r.fireId);
        if (!fire || !fire.state.active) {
          r.spraying = false;
          if (call.completed || !fire) {
            this.lingerOrLeave(r, call, step);
            if (!r.active) continue;
          }
          r.group.visible = r.linger > 0 || !call.completed;
          tx = r.x;
          tz = r.z;
        } else {
          tx = fire.state.x;
          tz = fire.state.z;
          const dist = Math.hypot(tx - r.x, tz - r.z);
          if (dist <= FIRE_SPRAY_RANGE) {
            acting = true;
            r.spraying = true;
            const from = { x: r.x, y: r.y + 1.25, z: r.z };
            const dir = { x: tx - from.x, y: fire.state.y + 0.6 - from.y, z: tz - from.z };
            this.vfx.spawnWaterSpray(from, dir, this.preset === 'low' ? 2 : 4);
          } else {
            r.spraying = false;
          }
        }
      } else {
        // Sanitäter: Spieler oder Patient versorgen.
        if (call.patientIsPlayer) {
          tx = this.player.controller.position.x;
          tz = this.player.controller.position.z;
          const dist = Math.hypot(tx - r.x, tz - r.z);
          if (dist <= PARAMEDIC_RANGE && needsParamedic(this.player.controller.health)) {
            acting = true;
            r.treating = true;
            this.player.controller.heal(paramedicHeal(step));
          } else if (call.patientIsPlayer && !needsParamedic(this.player.controller.health)) {
            r.treating = call.completed ? r.treating : true;
          } else {
            r.treating = false;
          }
        } else {
          const patient = this.patients.find((p) => p.id === call.patientId);
          if (!patient) {
            tx = r.x;
            tz = r.z;
          } else {
            tx = patient.x;
            tz = patient.z;
            const dist = Math.hypot(tx - r.x, tz - r.z);
            if (dist <= PARAMEDIC_RANGE && !patient.done) {
              acting = true;
              r.treating = true;
              patient.progress = Math.min(1, patient.progress + paramedicHeal(step) / 100);
            }
          }
        }
        if (!acting) r.treating = false;
      }

      if (acting) {
        // Stehen bleiben, Ziel ansehen.
        this.faceToward(r, tx, tz, step, 10);
      } else if (call.completed) {
        this.lingerOrLeave(r, call, step);
        if (!r.active) continue;
      } else {
        const dist = Math.hypot(tx - r.x, tz - r.z);
        if (dist > 2.1) {
          this.faceToward(r, tx, tz, step, 8);
          const speed = 4.4;
          const vx = ((tx - r.x) / dist) * speed * step;
          const vz = ((tz - r.z) / dist) * speed * step;
          const resolved = this.world.colliders.resolveCircle(r.x + vx, r.z + vz, 0.34, r.y, 1.8);
          r.x = resolved.x;
          r.z = resolved.z;
        }
      }
      const gy = this.world.getGroundHeight(r.x, r.z);
      r.y = gy;
      const bob = acting ? 0 : Math.abs(Math.sin(this.time * 10 + r.x)) * 0.05;
      r.group.position.set(r.x, gy + bob, r.z);
      r.group.rotation.y = r.yaw;
    }
  }

  private lingerOrLeave(r: Responder, call: EmergencyCall, step: number): void {
    if (!call.completed) {
      // Noch nicht abgeschlossen, aber kein Ziel mehr: herumstehen.
      return;
    }
    r.linger += step;
    if (r.linger >= RESPONDER_LINGER_SEC) this.deactivateResponder(r);
  }

  private faceToward(r: Responder, tx: number, tz: number, step: number, rate: number): void {
    const dx = tx - r.x;
    const dz = tz - r.z;
    if (Math.hypot(dx, dz) < 0.01) return;
    const target = Math.atan2(dx, dz);
    let diff = target - r.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    r.yaw += diff * Math.min(1, step * rate);
  }

  private deactivateResponder(r: Responder): void {
    r.active = false;
    r.spraying = false;
    r.treating = false;
    r.callId = -1;
    r.fireId = -1;
    r.group.visible = false;
  }

  private updatePatients(step: number): void {
    for (const patient of this.patients) {
      if (patient.done) continue;
      // Sanitäter behandeln den Patienten (Fortschritt in updateResponders); hier nur Abschluss und Darstellung.
      void step;
      if (patient.progress >= 1) {
        patient.done = true;
        patient.group.visible = false;
        continue;
      }
      if (patient.group.visible) {
        // Leichtes Atmen/Wackeln.
        patient.group.position.y = this.world.getGroundHeight(patient.x, patient.z) + 0.18 + Math.sin(this.time * 2.2 + patient.id) * 0.012;
      }
    }
  }

  private updateUnits(step: number): void {
    // Blaulicht: rot/blau wechseln sich ab (ca. 3× pro Sekunde).
    const redOn = Math.floor(this.time / 0.16) % 2 === 0;
    this.alertRedMat.color.setHex(redOn ? 0xff2a2a : 0x3a0808);
    this.alertBlueMat.color.setHex(redOn ? 0x101c44 : 0x2a7bff);

    for (const unit of this.units) {
      const p = unit.entry.physics;
      const playerDriving = this.vehicles.active === unit.entry;
      // Automatisch gesteuerte Einsatzfahrzeuge bleiben heil (Kollisionen auf der Kinematik-Strecke).
      if (!playerDriving && !p.destroyed) p.health = p.spec.maxHealth;
      if (unit.phase === 'driving' && !p.destroyed) {
        if (playerDriving) {
          // Spieler fährt selbst: kein Auto-Fahren, Ankunft am Einsatzort zählt.
          if (Math.hypot(p.x - unit.targetX, p.z - unit.targetZ) <= EMERGENCY_SCENE_RANGE) {
            this.arriveUnit(unit);
          }
        } else {
          const next = stepEmergencyDrive(
            { x: p.x, z: p.z, heading: p.heading },
            { x: unit.targetX, z: unit.targetZ },
            step,
            EMERGENCY_DRIVE_SPEED,
          );
          p.x = next.x;
          p.z = next.z;
          p.heading = next.heading;
          const gy = this.world.getGroundHeight(p.x, p.z);
          p.y = gy;
          p.vx = Math.sin(p.heading) * EMERGENCY_DRIVE_SPEED;
          p.vz = Math.cos(p.heading) * EMERGENCY_DRIVE_SPEED;
          p.vLong = EMERGENCY_DRIVE_SPEED;
          p.speed = EMERGENCY_DRIVE_SPEED;
          p.health = p.spec.maxHealth;
          unit.entry.rig.root.position.set(p.x, gy, p.z);
          unit.entry.rig.root.rotation.y = p.heading;
          if (next.arrived) this.arriveUnit(unit);
        }
      }
      if (unit.retireAt !== null && this.time >= unit.retireAt && this.vehicles.active !== unit.entry) {
        unit.lightGroup?.removeFromParent();
        unit.lightGroup = null;
        this.vehicles.despawnVehicle(unit.entry);
        unit.retireAt = -1;
      }
    }
    // Abgerückte Einheiten aus der Liste entfernen.
    for (let i = this.units.length - 1; i >= 0; i -= 1) {
      const unit = this.units[i]!;
      if (unit.retireAt === -1 || !this.vehicles.vehicles.includes(unit.entry)) {
        unit.lightGroup?.removeFromParent();
        unit.lightGroup = null;
        this.units.splice(i, 1);
      }
    }
  }

  private updateAudio(step: number): void {
    const audio = this.audio;
    if (!audio) return;
    // Sirene des nächsten Einsatzfahrzeugs (Hi-Lo).
    const px = this.player.controller.position.x;
    const pz = this.player.controller.position.z;
    let nearest = Infinity;
    for (const unit of this.units) {
      const p = unit.entry.physics;
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < nearest) nearest = d;
    }
    if (Number.isFinite(nearest)) {
      if (!this.sirenVoice) {
        this.sirenRetry -= step;
        if (this.sirenRetry <= 0) {
          this.sirenRetry = 0.5;
          if (audio.ready) this.sirenVoice = audio.createSirenVoice('hilo');
        }
      }
      if (this.sirenVoice) {
        this.sirenVoice.setKind('hilo');
        this.sirenVoice.setState(Math.max(0, Math.min(1, 1 - nearest / 70)), 0);
      }
    } else if (this.sirenVoice) {
      this.sirenVoice.stop();
      this.sirenVoice = null;
    }

    // Feuer-Knistern (nächstes Feuer) und Wasserstrahl.
    let nearestFire = Infinity;
    for (const fire of this.fires) {
      if (!fire.state.active) continue;
      const d = Math.hypot(fire.state.x - px, fire.state.z - pz);
      if (d < nearestFire) nearestFire = d;
    }
    const spraying = this.playerSpraying || this.responders.some((r) => r.active && (r.spraying || r.treating) && Math.hypot(r.x - px, r.z - pz) < 45);
    if (Number.isFinite(nearestFire)) {
      if (!this.fireVoice) this.fireVoice = audio.createNoiseLoopVoice('fire');
      this.fireVoice?.setLevel(Math.max(0, Math.min(1, 1 - nearestFire / 45)) * 0.8);
    } else if (this.fireVoice) {
      this.fireVoice.setLevel(0);
    }
    if (spraying) {
      if (!this.waterVoice) this.waterVoice = audio.createNoiseLoopVoice('water');
      this.waterVoice?.setLevel(0.9);
    } else if (this.waterVoice) {
      this.waterVoice.setLevel(0);
    }
  }

  getDebugState(): EmergencyDebugState {
    return {
      fires: this.fires.map((f) => ({
        id: f.state.id,
        kind: f.state.kind,
        x: Math.round(f.state.x * 10) / 10,
        z: Math.round(f.state.z * 10) / 10,
        health: Math.round(f.state.health * 10) / 10,
        active: f.state.active,
      })),
      activeFires: this.fires.filter((f) => f.state.active).length,
      responders: this.responders
        .filter((r) => r.active)
        .map((r) => ({ kind: r.kind, x: Math.round(r.x * 10) / 10, z: Math.round(r.z * 10) / 10, spraying: r.spraying, treating: r.treating })),
      units: this.units.map((u) => ({
        kind: u.kind,
        x: Math.round(u.entry.physics.x * 10) / 10,
        z: Math.round(u.entry.physics.z * 10) / 10,
        callId: u.callId,
        phase: u.phase,
        stationId: u.station.id,
        crewSpawned: u.crewSpawned,
      })),
      calls: this.calls.map((c) => ({
        id: c.id,
        service: c.service,
        completed: c.completed,
        playerDrove: c.playerDrove,
        rewarded: c.rewarded,
      })),
      patients: this.patients.map((p) => ({
        x: Math.round(p.x * 10) / 10,
        z: Math.round(p.z * 10) / 10,
        progress: Math.round(p.progress * 100) / 100,
        done: p.done,
      })),
      playerSpraying: this.playerSpraying,
      lastReward: this.lastReward,
      totalRewards: this.totalRewards,
      completedJobs: this.completedJobs,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.sirenVoice?.stop();
    this.sirenVoice = null;
    this.fireVoice?.stop();
    this.fireVoice = null;
    this.waterVoice?.stop();
    this.waterVoice = null;
    for (const unit of this.units) unit.lightGroup?.removeFromParent();
    for (const r of this.responders) r.group.removeFromParent();
    for (const patient of this.patients) patient.group.removeFromParent();
    this.alertRedMat.dispose();
    this.alertBlueMat.dispose();
    for (const fire of this.fires) fire.visual?.removeFromParent();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
  }
}
