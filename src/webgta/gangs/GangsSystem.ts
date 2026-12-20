import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine.ts';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import { segmentBlocked } from '../player/collision.ts';
import { coverExposureMultiplier } from '../player/cover.ts';
import type { DamageInfo, DamageTarget } from '../player/targets.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { PoliceSystem } from '../police/PoliceSystem.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import type { World } from '../world/index.ts';
import {
  ASSAULT_AGGRO_SEC,
  ASSAULT_TIMEOUT_SEC,
  CAPTURE_REWARD,
  CONTRACT_CHECKPOINT_RADIUS,
  CONTRACT_COLLECT_SPAWN_RADIUS,
  CONTRACT_COLLECT_TARGETS,
  CONTRACT_DROPOFF_RADIUS,
  CONTRACT_PICKUP_RADIUS,
  FRIENDLY_GREET_COOLDOWN_SEC,
  FRIENDLY_GREET_RANGE,
  GANGS,
  GANG_ACTIVE_RADIUS,
  GANG_ASSAULT_SQUAD,
  GANG_ATTACK_DAMAGE,
  GANG_ATTACK_HIT_CHANCE,
  GANG_ATTACK_INTERVAL,
  GANG_ATTACK_RANGE,
  GANG_CAR_HEALTH,
  GANG_CAR_RADIUS,
  GANG_CAR_SPEED,
  GANG_DESPAWN_RADIUS,
  GANG_IDS,
  GANG_OWNED_PATROL_MEMBERS,
  GROUP_ROUT_KILLS,
  GROUP_ROUT_WINDOW_SEC,
  GANG_MELEE_DAMAGE,
  GANG_MELEE_RANGE,
  GANG_MEMBER_HEALTH,
  GANG_MEMBER_RUN_SPEED,
  GANG_MEMBER_WALK_SPEED,
  GANG_MAX_ACTIVE_MEMBERS,
  GANG_PATROL_MEMBERS,
  GANG_VEHICLE_RAM_DAMAGE,
  GANG_VEHICLE_RAM_SPEED,
  INCOME_INTERVAL_SEC,
  OWNED_HEAT_COOL_BONUS,
  RAID_CAMPS,
  RAID_ESCAPE_RADIUS,
  RAID_GUARDS,
  RAID_LOOT_RADIUS,
  RAID_RADIO_FAILED,
  RAID_RADIO_SUCCESS,
  RAID_SCOUT_RADIUS,
  RAID_TIME_LIMIT_SEC,
  RESPECT_CAR_DESTROY,
  RESPECT_KILL_DEBTOR,
  RESPECT_KILL_MEMBER,
  RESPECT_TAUNT,
  RETALIATION_CANCEL_RADIUS,
  RETALIATION_TRIGGER_RADIUS,
  RETALIATION_WAVE_COUNT,
  RETALIATION_WAVE_SEC,
  STANCE_LABELS,
  TAUNT_AGGRO_SEC,
  TAUNT_RANGE,
  TAKEOVER_HOLD_SEC,
  TAKEOVER_KILLS_REQUIRED,
  TERRITORIES,
  TERRITORY_IDS,
  advanceTakeoverHold,
  applyInfluenceEvent,
  applyRaidFailure,
  applyRaidVictory,
  applyRespect,
  applyRetaliationResult,
  claimTerritoryInSave,
  computeIncomePayout,
  contractNeedsVehicle,
  contractOfferById,
  contractOfferForGang,
  contractRespectDelta,
  contractTarget,
  countOwnedTerritories,
  inTerritory,
  isHostileWithoutProvocation,
  nextRaidCampId,
  ownedTerritoryAt,
  raidCampById,
  raidObjective,
  raidRadioLine,
  retaliationDue,
  retaliationWaveSize,
  stanceForRespect,
  takeoverPhase,
  type ContractOfferDef,
  type GangDef,
  type GangId,
  type GangStance,
  type InfluenceEventKind,
  type RaidCampDef,
  type RaidStage,
  type TerritoryId,
} from './gangData.ts';
import {
  GANG_BURST_DAMAGE_MUL,
  GANG_BURST_SHOT_GAP,
  findCoverSpot,
  gangMayFire,
  gangShouldAdvanceOnReload,
  maxGangShooters,
  registerGangShot,
  shouldCallGangBackup,
  tickGangBurst,
  type GangBurstState,
} from './gangTactics.ts';
import './gangs.css';

export interface GangZoneMarker {
  x: number;
  z: number;
  radius: number;
  color: string;
}

export interface GangMapMarker {
  x: number;
  z: number;
  color: string;
  label: string;
}

export interface GangsSystemOptions {
  scene: THREE.Scene;
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  vehicles: VehicleManager;
  police: PoliceSystem;
  save: SaveManager;
  world: World;
  getPlayTimeSec: () => number;
  isPaused: () => boolean;
  isInside: () => boolean;
  isBusy: () => boolean;
  lowQuality: boolean;
  onMapTerritories: (zones: readonly GangZoneMarker[]) => void;
  onMapMarkers: (markers: readonly GangMapMarker[]) => void;
  onMapTarget: (x: number, z: number, active: boolean, color?: string) => void;
  onPhoneRefresh: () => void;
}

type MemberKind = 'patrol' | 'assault' | 'retaliation' | 'contract' | 'raid';

interface MemberRuntime {
  targetId: string;
  gangId: GangId;
  kind: MemberKind;
  territoryId: TerritoryId | null;
  contractId: string | null;
  mesh: THREE.Group;
  x: number;
  z: number;
  heading: number;
  health: number;
  alive: boolean;
  target: DamageTarget;
  unregister: () => void;
  waypointIndex: number;
  pauseTimer: number;
  attackTimer: number;
  phase: number;
  greetAt: number;
  /** Feuerstoß/Pause (Bandentaktik v8.4). */
  burst: GangBurstState;
  /** Kurzes Zusammenzucken nach einem Treffer (0..1). */
  hitFlinch: number;
  /** Nächste Deckungsposition (oder null = keine Deckung in der Nähe). */
  coverX: number | null;
  coverZ: number | null;
  coverTimer: number;
}

interface CarRuntime {
  targetId: string;
  gangId: GangId;
  territoryId: TerritoryId;
  group: THREE.Group;
  x: number;
  z: number;
  heading: number;
  section: number;
  sectionT: number;
  health: number;
  alive: boolean;
  unregister: () => void;
  respawnTimer: number;
  honkAt: number;
}

interface AssaultState {
  territoryId: TerritoryId;
  gangId: GangId;
  defeated: number;
  holdSec: number;
  timeout: number;
}

interface RetaliationState {
  territoryId: TerritoryId;
  gangId: GangId;
  ids: Set<string>;
  timeLeft: number;
  wave: number;
  totalWaves: number;
}

interface ActiveRaidState {
  camp: RaidCampDef;
  stage: RaidStage;
  timeLeft: number;
  guardsSpawned: boolean;
  guardsDefeated: number;
  guardsRequired: number;
  radio: string;
}

interface ActiveContractState {
  offer: ContractOfferDef;
  stage: number;
  progress: number;
  timeLeft: number;
  debtorsSpawned: boolean;
}

interface HintAction {
  type: 'contract' | 'taunt' | 'raid';
  id: string;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/**
 * Banden & Reviere (v4.5): Straßengangs in drei Stadtteilen, Revierkämpfe, Respekt/Ruf,
 * Einnahmen, Rückeroberung und kleine Banden-Aufträge. Nutzt vorhandene Systeme
 * (TargetRegistry, Polizei-Fahndung, Save, Audio, Minimap, Handy) – kein Backend.
 * Aktive Mitglieder/Autos sind eng begrenzt und nur in Spielernähe simuliert.
 */
export class GangsSystem {
  private readonly scene: THREE.Scene;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly audio: AudioEngine;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly police: PoliceSystem;
  private readonly save: SaveManager;
  private readonly world: World;
  private readonly getPlayTimeSec: () => number;
  private readonly isPaused: () => boolean;
  private readonly isInside: () => boolean;
  private readonly isBusy: () => boolean;
  private readonly lowQuality: boolean;
  private readonly onMapTerritories: (zones: readonly GangZoneMarker[]) => void;
  private readonly onMapMarkers: (markers: readonly GangMapMarker[]) => void;
  private readonly onMapTarget: (x: number, z: number, active: boolean, color?: string) => void;
  private readonly onPhoneRefresh: () => void;

  private readonly members = new Map<string, MemberRuntime>();
  private readonly cars = new Map<string, CarRuntime>();
  private assault: AssaultState | null = null;
  private retaliation: RetaliationState | null = null;
  private activeContract: ActiveContractState | null = null;
  private activeRaid: ActiveRaidState | null = null;
  private readonly routWindows: Record<TerritoryId, { count: number; expiresAt: number }> = {
    kronenmarkt: { count: 0, expiresAt: -999 },
    neonstrip: { count: 0, expiresAt: -999 },
    lindenpark: { count: 0, expiresAt: -999 },
  };
  private lastTerritorySeen: TerritoryId | null = null;
  private readonly campLootMeshes = new Map<string, THREE.Group>();
  private readonly aggroUntil: Record<GangId, number> = { kronen: 0, neon: 0, linden: 0 };
  private readonly reinforceCooldownAt: Record<GangId, number> = { kronen: -999, neon: -999, linden: -999 };
  /** Zählt in diesem Frame gerade feuernde Mitglieder (faire Schützen-Obergrenze). */
  private shootersBusy = 0;
  private readonly greetedAt: Record<GangId, number> = { kronen: -999, neon: -999, linden: -999 };

  // Geteilte Geometrien/Materialien (sparsam für Handy-FPS).
  private readonly memberBodyGeo: THREE.CapsuleGeometry;
  private readonly memberHeadGeo: THREE.SphereGeometry;
  private readonly memberCapGeo: THREE.CylinderGeometry;
  private readonly memberBandGeo: THREE.BoxGeometry;
  private readonly memberGunGeo: THREE.BoxGeometry;
  private readonly wheelGeo: THREE.CylinderGeometry;
  private readonly gunMat: THREE.MeshStandardMaterial;
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly memberMats: Record<
    GangId,
    { jacket: THREE.MeshStandardMaterial; accent: THREE.MeshStandardMaterial; pants: THREE.MeshStandardMaterial; cap: THREE.MeshStandardMaterial }
  >;
  private readonly territoryGroup = new THREE.Group();
  private readonly ringMaterials = new Map<TerritoryId, THREE.MeshBasicMaterial>();
  private readonly flagMaterials = new Map<TerritoryId, THREE.MeshStandardMaterial>();

  // DOM
  private readonly hintEl: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private readonly panelTitleEl: HTMLSpanElement;
  private readonly panelTimerEl: HTMLSpanElement;
  private readonly panelMsgEl: HTMLDivElement;

  private readonly unsubscribers: Array<() => void> = [];
  private hintAction: HintAction | null = null;
  private lastHintText = '';
  private lastPanelKey = '';
  private lastMapTargetKey = '';
  private nextSeq = 1;
  private elapsed = 0;
  private ambientTimer = 0;
  private heatBonusTimer = 0;
  private syncTimer = 0;
  private disposed = false;
  private lastCaptureNote = '';

  constructor(options: GangsSystemOptions) {
    this.scene = options.scene;
    this.bus = options.bus;
    this.input = options.input;
    this.audio = options.audio;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.police = options.police;
    this.save = options.save;
    this.world = options.world;
    this.getPlayTimeSec = options.getPlayTimeSec;
    this.isPaused = options.isPaused;
    this.isInside = options.isInside;
    this.isBusy = options.isBusy;
    this.lowQuality = options.lowQuality;
    this.onMapTerritories = options.onMapTerritories;
    this.onMapMarkers = options.onMapMarkers;
    this.onMapTarget = options.onMapTarget;
    this.onPhoneRefresh = options.onPhoneRefresh;

    // ------------------------------------------------------------ Geometrie/Materialien
    const low = this.lowQuality;
    this.memberBodyGeo = new THREE.CapsuleGeometry(0.32, 0.72, low ? 2 : 4, low ? 6 : 10);
    this.memberHeadGeo = new THREE.SphereGeometry(0.25, low ? 8 : 12, low ? 6 : 10);
    this.memberCapGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.12, low ? 8 : 12);
    this.memberBandGeo = new THREE.BoxGeometry(0.66, 0.16, 0.1);
    this.memberGunGeo = new THREE.BoxGeometry(0.08, 0.12, 0.55);
    this.wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, low ? 8 : 12);
    this.wheelGeo.rotateZ(Math.PI / 2);
    this.gunMat = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.45, metalness: 0.6 });
    this.skinMat = new THREE.MeshStandardMaterial({ color: 0xd8a27c, roughness: 0.8, metalness: 0.02 });
    const mats = {} as typeof this.memberMats;
    for (const id of GANG_IDS) {
      const gang = GANGS[id];
      mats[id] = {
        jacket: new THREE.MeshStandardMaterial({ color: gang.jacketHex, roughness: 0.72, metalness: 0.08 }),
        accent: new THREE.MeshStandardMaterial({
          color: gang.colorHex,
          roughness: 0.42,
          metalness: 0.15,
          emissive: gang.colorHex,
          emissiveIntensity: low ? 0.12 : 0.32,
        }),
        pants: new THREE.MeshStandardMaterial({ color: gang.pantsHex, roughness: 0.85, metalness: 0.05 }),
        cap: new THREE.MeshStandardMaterial({ color: gang.capHex, roughness: 0.6, metalness: 0.1 }),
      };
    }
    this.memberMats = mats;

    // ------------------------------------------------------------ Reviere in der Welt (Ring + Flagge)
    this.territoryGroup.name = 'GangTerritories';
    for (const id of TERRITORY_IDS) {
      const def = TERRITORIES[id];
      const gang = GANGS[def.gangId];
      const ringGeo = new THREE.TorusGeometry(def.radius, 0.24, 6, low ? 40 : 72);
      ringGeo.rotateX(Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: gang.colorHex,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        fog: true,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      const ringY = this.world.getGroundHeight(def.x, def.z) + 0.1;
      ring.position.set(def.x, ringY, def.z);
      ring.name = `GangTerritoryRing_${id}`;
      this.territoryGroup.add(ring);
      this.ringMaterials.set(id, ringMat);

      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.07, 4.4, 6),
        new THREE.MeshStandardMaterial({ color: 0x2a2e36, roughness: 0.5, metalness: 0.6 }),
      );
      const hangY = this.world.getGroundHeight(def.hangout.x, def.hangout.z);
      pole.position.set(def.hangout.x, hangY + 2.2, def.hangout.z);
      const flagMat = new THREE.MeshStandardMaterial({
        color: gang.colorHex,
        roughness: 0.55,
        metalness: 0.05,
        emissive: gang.colorHex,
        emissiveIntensity: low ? 0.18 : 0.4,
        side: THREE.DoubleSide,
      });
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.85, 0.06), flagMat);
      cloth.position.set(def.hangout.x + 0.8, hangY + 3.9, def.hangout.z);
      cloth.name = `GangFlag_${id}`;
      this.territoryGroup.add(pole, cloth);
      this.flagMaterials.set(id, flagMat);
    }

    // Banden-Lager (v6.1): sichtbarer Ring + Beutestapel je Lager.
    for (const camp of RAID_CAMPS) {
      const gang = GANGS[camp.gangId];
      const campRingGeo = new THREE.TorusGeometry(9, 0.2, 6, low ? 28 : 48);
      campRingGeo.rotateX(Math.PI / 2);
      const campRingMat = new THREE.MeshBasicMaterial({
        color: gang.colorHex,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        fog: true,
      });
      const campRing = new THREE.Mesh(campRingGeo, campRingMat);
      campRing.position.set(camp.x, this.world.getGroundHeight(camp.x, camp.z) + 0.12, camp.z);
      campRing.name = `GangCampRing_${camp.id}`;
      this.territoryGroup.add(campRing);

      const loot = new THREE.Group();
      loot.name = `GangCampLoot_${camp.id}`;
      const lootY = this.world.getGroundHeight(camp.x, camp.z);
      const crateMat = new THREE.MeshStandardMaterial({ color: gang.car.bodyColor, roughness: 0.7, metalness: 0.15 });
      const bandMat = new THREE.MeshStandardMaterial({
        color: gang.colorHex,
        roughness: 0.45,
        metalness: 0.1,
        emissive: gang.colorHex,
        emissiveIntensity: low ? 0.16 : 0.35,
      });
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.25, 1.7), crateMat);
      crate.position.y = 0.63;
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.22, 1.78), bandMat);
      band.position.y = 0.86;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.14, 1.84), bandMat);
      lid.position.y = 1.3;
      loot.add(crate, band, lid);
      loot.position.set(camp.x, lootY, camp.z);
      this.territoryGroup.add(loot);
      this.campLootMeshes.set(camp.id, loot);
    }
    this.scene.add(this.territoryGroup);

    // ------------------------------------------------------------ DOM (Hinweis + Panel)
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-gangs-hint';
    this.hintEl.hidden = true;
    this.hintEl.dataset.gangsHint = '1';
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.runHintAction();
    });
    options.root.appendChild(this.hintEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-gangs-panel';
    this.panelEl.hidden = true;
    const head = document.createElement('div');
    head.className = 'wg-gangs-panel__head';
    this.panelTitleEl = document.createElement('span');
    this.panelTitleEl.className = 'wg-gangs-panel__title';
    this.panelTimerEl = document.createElement('span');
    this.panelTimerEl.className = 'wg-gangs-panel__timer';
    head.append(this.panelTitleEl, this.panelTimerEl);
    this.panelMsgEl = document.createElement('div');
    this.panelMsgEl.className = 'wg-gangs-panel__msg';
    this.panelEl.append(head, this.panelMsgEl);
    options.root.appendChild(this.panelEl);

    this.wireEvents();
    this.syncFromSave();
  }

  // ------------------------------------------------------------ Öffentliche API

  /** Nach Neustart/Laden: alle Laufzeit-Objekte entfernen und aus dem Save neu aufsetzen. */
  syncFromSave(): void {
    if (this.disposed) return;
    for (const member of [...this.members.values()]) this.removeMember(member);
    for (const car of [...this.cars.values()]) this.removeCar(car);
    this.assault = null;
    this.retaliation = null;
    this.activeContract = null;
    this.activeRaid = null;
    for (const id of TERRITORY_IDS) this.routWindows[id] = { count: 0, expiresAt: -999 };
    this.lastTerritorySeen = null;
    for (const loot of this.campLootMeshes.values()) loot.visible = true;
    this.aggroUntil.kronen = 0;
    this.aggroUntil.neon = 0;
    this.aggroUntil.linden = 0;
    this.ambientTimer = 0;
    this.heatBonusTimer = 0;
    this.lastHintText = '';
    this.lastPanelKey = '';
    this.lastMapTargetKey = 'force';
    this.hideHint();
    this.panelEl.hidden = true;
    this.updateTerritoryVisuals();
    this.emitMinimap();
    this.updateMapTarget();
    this.refreshPhone();
  }

  startContract(offerId: string): boolean {
    if (this.disposed) return false;
    if (this.activeContract) {
      this.notify('Es läuft schon ein Bandenauftrag – erst abbrechen oder abschließen.', 'info', 2600);
      return false;
    }
    if (this.assault) {
      this.notify('Beende erst den Revierkampf, bevor du einen Auftrag annimmst.', 'warning', 2600);
      return false;
    }
    const offer = contractOfferById(offerId);
    if (!offer) return false;
    this.activeContract = {
      offer,
      stage: 0,
      progress: 0,
      timeLeft: offer.timeLimitSec,
      debtorsSpawned: false,
    };
    this.audio.playUiClick(780);
    this.notify(`Bandenauftrag angenommen: ${offer.title} – ${offer.tagline}`, 'info', 3800);
    this.lastMapTargetKey = 'force';
    this.updateMapTarget();
    this.refreshPhone();
    return true;
  }

  cancelContract(): boolean {
    const c = this.activeContract;
    if (!c || this.disposed) return false;
    this.finishContract(c, false, `Auftrag abgebrochen: ${c.offer.title}`, false);
    return true;
  }

  /** Nächste Provokation in Reichweite (Debug/E2E). */
  tauntNearest(gangId?: GangId): boolean {
    if (this.disposed) return false;
    if (gangId) return this.tauntGang(gangId);
    const pose = this.playerPose();
    let best: MemberRuntime | null = null;
    let bestDist = TAUNT_RANGE;
    for (const m of this.members.values()) {
      if (!m.alive) continue;
      const d = Math.hypot(pose.x - m.x, pose.z - m.z);
      if (d <= bestDist) {
        best = m;
        bestDist = d;
      }
    }
    if (!best) return false;
    return this.tauntGang(best.gangId);
  }

  /**
   * Nur für Tests/Debug: eine volle Einnahme-Periode simulieren. Nutzt denselben
   * gedeckelten Auszahlungspfad wie der normale Takt (einmalig, kein Nachholen).
   */
  forceIncomePayout(): boolean {
    if (this.disposed) return false;
    const now = Math.floor(this.getPlayTimeSec());
    return this.payIncome(now, INCOME_INTERVAL_SEC);
  }

  /** Nur für Tests/Debug: Respekt direkt setzen (Save-konform begrenzt). */
  setRespectDebug(gangId: GangId, value: number): void {
    const data = this.save.state.gangs;
    this.save.updateGangs({ respect: { ...data.respect, [gangId]: applyRespect(value, 0) } });
    this.save.save('auto');
    this.refreshPhone();
  }

  /** Startet einen Lager-Überfall (ohne Angabe: das andere Lager als zuletzt). */
  startRaid(campId?: string): boolean {
    if (this.disposed) return false;
    if (this.activeRaid) {
      this.notify('Es läuft schon ein Überfall – erst abschließen oder abbrechen.', 'info', 2600);
      return false;
    }
    if (this.assault) {
      this.notify('Beende erst den Revierkampf, bevor du einen Überfall planst.', 'warning', 2600);
      return false;
    }
    if (this.retaliation) {
      this.notify('Verteidige erst dein Revier, bevor du einen Überfall planst.', 'warning', 2600);
      return false;
    }
    if (this.activeContract) {
      this.notify('Es läuft schon ein Bandenauftrag – erst abbrechen oder abschließen.', 'info', 2600);
      return false;
    }
    const camp = (campId ? raidCampById(campId) : null) ?? raidCampById(nextRaidCampId(this.save.state.gangs.lastRaidCampId));
    if (!camp) return false;
    const loot = this.campLootMeshes.get(camp.id);
    if (loot) loot.visible = true;
    this.activeRaid = {
      camp,
      stage: 'scout',
      timeLeft: RAID_TIME_LIMIT_SEC,
      guardsSpawned: false,
      guardsDefeated: 0,
      guardsRequired: RAID_GUARDS,
      radio: raidRadioLine('scout', camp),
    };
    this.audio.playUiClick(820);
    this.notify(`Überfall geplant: ${camp.name} – zuerst auskundschaften (Marker folgen).`, 'info', 3600);
    this.notify(this.activeRaid.radio, 'info', 5000);
    this.lastMapTargetKey = 'force';
    this.updateMapTarget();
    this.refreshPhone();
    return true;
  }

  cancelRaid(): boolean {
    if (!this.activeRaid || this.disposed) return false;
    this.finishRaid(false, 'Überfall abgebrochen.');
    return true;
  }

  /** Nur für Tests/Debug: eine Patrouillen-Gruppe im Revier vertreiben. */
  routGroupDebug(territoryId: TerritoryId): boolean {
    if (this.disposed) return false;
    this.addInfluence(territoryId, 'groupRout');
    this.notify(`Gruppe der ${GANGS[TERRITORIES[territoryId].gangId].name} vertrieben!`, 'success', 2600);
    return true;
  }

  /** Nur für Tests/Debug: Einfluss im Revier direkt setzen (0 = Übernahme). */
  setInfluenceDebug(territoryId: TerritoryId, value: number): void {
    if (this.disposed) return;
    const data = this.save.state.gangs;
    const entry = data.territories[territoryId];
    const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));
    if (entry.owner === 'player') {
      this.save.updateGangs({
        territories: {
          ...data.territories,
          [territoryId]: { ...entry, playerInfluence: Math.max(1, clamped) },
        },
      });
    } else if (clamped <= 0) {
      this.save.updateGangs({
        territories: {
          ...data.territories,
          [territoryId]: { ...entry, gangInfluence: 0 },
        },
      });
      this.addInfluence(territoryId, 'kill');
    } else {
      this.save.updateGangs({
        territories: {
          ...data.territories,
          [territoryId]: { ...entry, gangInfluence: Math.max(1, clamped) },
        },
      });
    }
    this.save.save('auto');
    this.updateTerritoryVisuals();
    this.emitMinimap();
    this.refreshPhone();
  }

  /** Nur für Tests/Debug: Rückeroberungswelle sofort starten. */
  forceRetaliationDebug(territoryId: TerritoryId): boolean {
    if (this.disposed || this.retaliation) return false;
    const entry = this.save.state.gangs.territories[territoryId];
    if (entry.owner !== 'player') return false;
    const def = TERRITORIES[territoryId];
    const gangId = def.gangId;
    const wave: RetaliationState = {
      territoryId,
      gangId,
      ids: new Set(),
      timeLeft: RETALIATION_WAVE_SEC,
      wave: 1,
      totalWaves: RETALIATION_WAVE_COUNT,
    };
    this.retaliation = wave;
    this.spawnRetaliationWave(wave, 1);
    this.aggroUntil[gangId] = Math.max(this.aggroUntil[gangId], this.elapsed + RETALIATION_WAVE_SEC + 40);
    this.audio.playWantedAlert(2);
    this.notify(
      `Die ${GANGS[gangId].name} wollen ${def.name} zurück! Welle 1/${RETALIATION_WAVE_COUNT}.`,
      'danger',
      4400,
    );
    this.lastMapTargetKey = 'force';
    this.refreshPhone();
    return true;
  }

  getDebugState(): {
    respect: Record<GangId, number>;
    stances: Record<GangId, GangStance>;
    territories: Array<{
      id: TerritoryId;
      name: string;
      gangId: GangId;
      owner: string;
      x: number;
      z: number;
      radius: number;
      capturedAt: number;
      lastIncomeAt: number;
      retakeAt: number;
      gangInfluence: number;
      playerInfluence: number;
    }>;
    incomeTotal: number;
    captures: number;
    contractsDone: number;
    contractsFailed: number;
    defenseWins: number;
    raidsDone: number;
    raidsFailed: number;
    groupsRouted: number;
    lastRaidCampId: string | null;
    activeRaid: {
      id: string;
      campName: string;
      gangId: GangId;
      stage: RaidStage;
      guardsDefeated: number;
      guardsRequired: number;
      timeLeftSec: number;
      radio: string;
      target: { x: number; z: number; label: string } | null;
    } | null;
    camps: Array<{ id: string; name: string; gangId: GangId; territoryId: TerritoryId; x: number; z: number }>;
    activeContract: {
      id: string;
      kind: string;
      title: string;
      stage: number;
      progress: number;
      timeLeftSec: number;
      target: { x: number; z: number; label: string } | null;
    } | null;
    assault: {
      territoryId: TerritoryId;
      gangId: GangId;
      defeated: number;
      required: number;
      holdSec: number;
      holdRequired: number;
      phase: string;
      timeout: number;
    } | null;
    retaliation: { territoryId: TerritoryId; gangId: GangId; alive: number; total: number; timeLeftSec: number; wave: number; totalWaves: number } | null;
    members: Array<{ id: string; gangId: GangId; kind: MemberKind; territoryId: TerritoryId | null; x: number; z: number; health: number; alive: boolean }>;
    cars: Array<{ id: string; gangId: GangId; territoryId: TerritoryId; x: number; z: number; health: number; alive: boolean }>;
    hint: string;
    retaliationEnabled: boolean;
    membersTotal: number;
    lastCapture: string;
    maxMembers: number;
  } {
    const gs = this.save.state.gangs;
    const respect = { ...gs.respect };
    const stances: Record<GangId, GangStance> = {
      kronen: stanceForRespect(gs.respect.kronen),
      neon: stanceForRespect(gs.respect.neon),
      linden: stanceForRespect(gs.respect.linden),
    };
    const c = this.activeContract;
    const retAlive = this.retaliation
      ? [...this.retaliation.ids].filter((id) => this.members.has(id)).length
      : 0;
    return {
      respect,
      stances,
      territories: TERRITORY_IDS.map((id) => {
        const def = TERRITORIES[id];
        const t = gs.territories[id];
        return {
          id,
          name: def.name,
          gangId: def.gangId,
          owner: t.owner,
          x: def.x,
          z: def.z,
          radius: def.radius,
          capturedAt: t.capturedAt,
          lastIncomeAt: t.lastIncomeAt,
          retakeAt: t.retakeAt,
          gangInfluence: t.gangInfluence,
          playerInfluence: t.playerInfluence,
        };
      }),
      incomeTotal: gs.incomeTotal,
      captures: gs.captures,
      contractsDone: gs.contractsDone,
      contractsFailed: gs.contractsFailed,
      defenseWins: gs.defenseWins,
      raidsDone: gs.raidsDone,
      raidsFailed: gs.raidsFailed,
      groupsRouted: gs.groupsRouted,
      lastRaidCampId: gs.lastRaidCampId,
      activeRaid: this.activeRaid
        ? {
            id: this.activeRaid.camp.id,
            campName: this.activeRaid.camp.name,
            gangId: this.activeRaid.camp.gangId,
            stage: this.activeRaid.stage,
            guardsDefeated: this.activeRaid.guardsDefeated,
            guardsRequired: this.activeRaid.guardsRequired,
            timeLeftSec: Math.round(this.activeRaid.timeLeft * 10) / 10,
            radio: this.activeRaid.radio,
            target: raidObjective(
              this.activeRaid.camp,
              this.activeRaid.stage,
              this.activeRaid.guardsDefeated,
              this.activeRaid.guardsRequired,
            ),
          }
        : null,
      camps: RAID_CAMPS.map((camp) => ({
        id: camp.id,
        name: camp.name,
        gangId: camp.gangId,
        territoryId: camp.territoryId,
        x: camp.x,
        z: camp.z,
      })),
      activeContract: c
        ? {
            id: c.offer.id,
            kind: c.offer.kind,
            title: c.offer.title,
            stage: c.stage,
            progress: c.progress,
            timeLeftSec: Math.round(c.timeLeft * 10) / 10,
            target: contractTarget(c.offer, c.stage),
          }
        : null,
      assault: this.assault
        ? {
            territoryId: this.assault.territoryId,
            gangId: this.assault.gangId,
            defeated: this.assault.defeated,
            required: TAKEOVER_KILLS_REQUIRED,
            holdSec: Math.round(this.assault.holdSec * 10) / 10,
            holdRequired: TAKEOVER_HOLD_SEC,
            phase: takeoverPhase(this.assault.defeated, this.assault.holdSec),
            timeout: Math.round(this.assault.timeout * 10) / 10,
          }
        : null,
      retaliation: this.retaliation
        ? {
            territoryId: this.retaliation.territoryId,
            gangId: this.retaliation.gangId,
            alive: retAlive,
            total: this.retaliation.ids.size,
            timeLeftSec: Math.round(this.retaliation.timeLeft * 10) / 10,
            wave: this.retaliation.wave,
            totalWaves: this.retaliation.totalWaves,
          }
        : null,
      members: [...this.members.values()].map((m) => ({
        id: m.targetId,
        gangId: m.gangId,
        kind: m.kind,
        territoryId: m.territoryId,
        x: Math.round(m.x * 10) / 10,
        z: Math.round(m.z * 10) / 10,
        health: m.health,
        alive: m.alive,
      })),
      cars: [...this.cars.values()].map((car) => ({
        id: car.targetId,
        gangId: car.gangId,
        territoryId: car.territoryId,
        x: Math.round(car.x * 10) / 10,
        z: Math.round(car.z * 10) / 10,
        health: car.health,
        alive: car.alive,
      })),
      hint: this.hintAction ? this.lastHintText : '',
      retaliationEnabled: this.retaliationEnabled(),
      membersTotal: this.members.size,
      lastCapture: this.lastCaptureNote,
      maxMembers: GANG_MAX_ACTIVE_MEMBERS,
    };
  }

  /** Navigationsziel für die laufende Story/Nebenjobs (nur aktiver Bandenauftrag). */
  getNavigationTarget(): { x: number; z: number; label: string } | null {
    if (this.activeRaid) {
      const r = this.activeRaid;
      const target = raidObjective(r.camp, r.stage, r.guardsDefeated, r.guardsRequired);
      return { ...target, label: `Überfall: ${target.label}` };
    }
    const c = this.activeContract;
    if (!c) return null;
    const target = contractTarget(c.offer, c.stage);
    if (!target) return null;
    return { ...target, label: `${c.offer.title}: ${target.label}` };
  }

  // ------------------------------------------------------------ Frame-Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;

    if (this.isInside()) {
      this.hideHint();
      this.panelEl.hidden = true;
      return;
    }
    if (this.isPaused()) {
      this.hideHint();
      return;
    }

    const now = this.getPlayTimeSec();
    const pose = this.playerPose();
    const activeVehicle = this.vehicles.active;
    const vehicleOk = activeVehicle !== null && !activeVehicle.physics.destroyed;

    // Weit entfernte Mitglieder/Autos entfernen (Performance).
    for (const m of [...this.members.values()]) {
      if (!m.alive) continue;
      if (Math.hypot(pose.x - m.x, pose.z - m.z) > GANG_DESPAWN_RADIUS) {
        this.removeMember(m);
      }
    }
    for (const car of [...this.cars.values()]) {
      if (!car.alive) continue;
      if (Math.hypot(pose.x - car.x, pose.z - car.z) > GANG_DESPAWN_RADIUS) {
        this.removeCar(car);
      }
    }

    // Nachschub für Patrouillen und Banden-Autos (gedrosselt).
    this.ambientTimer -= step;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = 1.2;
      this.ensureAmbient(pose.x, pose.z);
    }

    // Mitglieder-KI (faire Schützen-Obergrenze: laufende Feuerstöße zählen mit).
    const playerInVehicle = vehicleOk;
    this.shootersBusy = 0;
    for (const m of this.members.values()) {
      if (m.alive && m.burst.shots > 0) this.shootersBusy += 1;
    }
    for (const m of [...this.members.values()]) {
      if (!m.alive) continue;
      this.updateMember(m, step, pose.x, pose.z, playerInVehicle);
    }

    // Autos fahren ihre Runde.
    for (const car of [...this.cars.values()]) {
      if (!car.alive) continue;
      this.updateCar(car, step, pose.x, pose.z);
    }

    // Auto-Rammen: schneller Spielerwagen verletzt Bandenmitglieder.
    if (vehicleOk && activeVehicle) {
      const p = activeVehicle.physics;
      const speed = Math.abs(p.speed);
      if (speed >= GANG_VEHICLE_RAM_SPEED && !this.player.controller.dead) {
        for (const m of [...this.members.values()]) {
          if (!m.alive) continue;
          if (Math.hypot(p.x - m.x, p.z - m.z) <= 1.9) {
            this.player.targets.applyDamage(m.targetId, GANG_VEHICLE_RAM_DAMAGE, 'vehicle', {
              x: m.x,
              y: m.target.center.y,
              z: m.z,
            });
          }
        }
      }
    }

    // Revierkampf, Rückeroberung, Überfall, Auftrag, Einnahmen.
    this.tickAssault(step, now, pose.x, pose.z);
    this.tickRetaliation(step, now, pose.x, pose.z);
    this.tickRaid(step, pose.x, pose.z);
    this.tickContract(step, pose.x, pose.z, vehicleOk);
    this.processIncome(now);
    this.maybeStartRetaliation(now, pose.x, pose.z);
    this.tickTerritoryEntry(pose.x, pose.z);

    // Revierbonus: Fahndung kühlt im eigenen Revier schneller ab.
    this.heatBonusTimer += step;
    if (this.heatBonusTimer >= 0.5) {
      const heatStep = this.heatBonusTimer;
      this.heatBonusTimer = 0;
      this.applyOwnedHeatBonus(heatStep, pose.x, pose.z);
    }

    // Sichtbares Feedback (Hinweis, Panel, Kartenmarker).
    this.syncTimer -= step;
    if (this.syncTimer <= 0) {
      this.syncTimer = 0.25;
      this.updateHint(pose.x, pose.z);
      this.updatePanel();
      this.updateMapTarget();
    }
    if (this.hintAction && !this.hintEl.hidden && this.input.wasPressed('interact')) {
      this.runHintAction();
    }
    this.animateFlags();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    for (const m of [...this.members.values()]) this.removeMember(m);
    for (const car of [...this.cars.values()]) this.removeCar(car);
    this.assault = null;
    this.retaliation = null;
    this.activeContract = null;
    this.activeRaid = null;
    this.campLootMeshes.clear();
    this.scene.remove(this.territoryGroup);
    this.territoryGroup.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((mat) => mat.dispose());
      else material?.dispose();
    });
    this.memberBodyGeo.dispose();
    this.memberHeadGeo.dispose();
    this.memberCapGeo.dispose();
    this.memberBandGeo.dispose();
    this.memberGunGeo.dispose();
    this.wheelGeo.dispose();
    this.gunMat.dispose();
    this.skinMat.dispose();
    for (const id of GANG_IDS) {
      const mat = this.memberMats[id];
      mat.jacket.dispose();
      mat.accent.dispose();
      mat.pants.dispose();
      mat.cap.dispose();
    }
    this.hintEl.remove();
    this.panelEl.remove();
    this.onMapTarget(0, 0, false);
    this.onMapTerritories([]);
    this.onMapMarkers([]);
  }

  // ------------------------------------------------------------ Präsenz / Spawn

  private retaliationEnabled(): boolean {
    return this.save.state.settings.gangRetaliation !== false;
  }

  private ensureAmbient(px: number, pz: number): void {
    const gs = this.save.state.gangs;
    for (const id of TERRITORY_IDS) {
      const def = TERRITORIES[id];
      const dist = Math.hypot(px - def.x, pz - def.z);
      if (dist > GANG_ACTIVE_RADIUS) continue;
      const owner = gs.territories[id].owner;
      if (this.assault?.territoryId === id) continue;
      if (this.activeRaid?.camp.territoryId === id) continue;

      // Banden-Auto nur in Banden-Revieren (eines pro Revier).
      if (owner === 'gang' && !this.carForTerritory(id) && this.cars.size < TERRITORY_IDS.length) {
        this.spawnCar(id);
      }

      // Patrouille: in eigenen Revieren sind weniger Feinde unterwegs, global gedeckelt.
      const patrolLimit = owner === 'player' ? GANG_OWNED_PATROL_MEMBERS : GANG_PATROL_MEMBERS;
      let count = 0;
      for (const m of this.members.values()) {
        if (m.kind === 'patrol' && m.territoryId === id) count += 1;
      }
      if (count >= patrolLimit) continue;
      if (this.members.size >= GANG_MAX_ACTIVE_MEMBERS) continue;
      const wp = def.patrol[(this.nextSeq + count) % def.patrol.length] ?? def.patrol[0]!;
      const ox = wp.x + (Math.random() - 0.5) * 2.4;
      const oz = wp.z + (Math.random() - 0.5) * 2.4;
      const member = this.spawnMember(def.gangId, 'patrol', id, ox, oz);
      if (member) member.waypointIndex = (this.nextSeq + count) % def.patrol.length;
    }
  }

  private spawnMember(
    gangId: GangId,
    kind: MemberKind,
    territoryId: TerritoryId | null,
    x: number,
    z: number,
    opts: { contractId?: string } = {},
  ): MemberRuntime | null {
    if (this.members.size >= GANG_MAX_ACTIVE_MEMBERS) return null;
    const ground = this.world.getGroundHeight(x, z);
    const resolved = this.world.colliders.resolveCircle(x, z, 0.5, ground, 1.8);
    const mx = resolved.x;
    const mz = resolved.z;
    const gy = this.world.getGroundHeight(mx, mz);
    const mesh = this.makeMemberMesh(gangId);
    mesh.position.set(mx, gy, mz);
    const heading = Math.random() * Math.PI * 2;
    mesh.rotation.y = heading;
    this.scene.add(mesh);

    const targetId = `gang_${gangId}_${kind}_${this.nextSeq++}`;
    const center = new THREE.Vector3(mx, gy + 1.1, mz);
    const member: MemberRuntime = {
      targetId,
      gangId,
      kind,
      territoryId,
      contractId: opts.contractId ?? null,
      mesh,
      x: mx,
      z: mz,
      heading,
      health: GANG_MEMBER_HEALTH,
      alive: true,
      target: undefined as unknown as DamageTarget,
      unregister: () => {},
      waypointIndex: 0,
      pauseTimer: Math.random() * 2.5,
      attackTimer: 0.6 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2,
      greetAt: 0,
      burst: { shots: 0, pauseTimer: 0 },
      hitFlinch: 0,
      coverX: null,
      coverZ: null,
      coverTimer: 0,
    };
    const target: DamageTarget = {
      id: targetId,
      kind: 'npc',
      health: GANG_MEMBER_HEALTH,
      maxHealth: GANG_MEMBER_HEALTH,
      alive: true,
      center,
      radius: 0.85,
      headCenter: new THREE.Vector3(mx, gy + 1.62, mz),
      headRadius: 0.25,
      facingYaw: heading,
      onDamage: (info: DamageInfo) => this.onMemberDamage(member, info),
    };
    member.target = target;
    member.unregister = this.player.targets.register(target);
    this.members.set(targetId, member);
    return member;
  }

  private ensureAssault(territoryId: TerritoryId): void {
    if (this.assault || this.activeRaid) return;
    const gs = this.save.state.gangs;
    if (gs.territories[territoryId].owner === 'player') return;
    const def = TERRITORIES[territoryId];
    const gangId = def.gangId;

    // Bestehende Patrouille im Revier wird Teil des Widerstands.
    let squad = 0;
    for (const m of this.members.values()) {
      if (m.kind === 'patrol' && m.territoryId === territoryId && m.gangId === gangId) {
        m.kind = 'assault';
        squad += 1;
      }
    }
    while (squad < GANG_ASSAULT_SQUAD) {
      const angle = (squad / GANG_ASSAULT_SQUAD) * Math.PI * 2 + 0.5;
      const x = def.hangout.x + Math.cos(angle) * 4.5;
      const z = def.hangout.z + Math.sin(angle) * 4.5;
      const member = this.spawnMember(gangId, 'assault', territoryId, x, z);
      if (!member) break;
      squad += 1;
    }
    this.assault = {
      territoryId,
      gangId,
      defeated: 0,
      holdSec: 0,
      timeout: ASSAULT_TIMEOUT_SEC,
    };
    this.aggroUntil[gangId] = this.elapsed + ASSAULT_AGGRO_SEC;
    this.audio.playWantedAlert(1);
    this.notify(
      `Revierkampf um ${def.name}! Besiege ${TAKEOVER_KILLS_REQUIRED} Mitglieder der ${GANGS[gangId].name} und halte ${TAKEOVER_HOLD_SEC} s die Stellung.`,
      'warning',
      4000,
    );
    this.lastMapTargetKey = 'force';
    this.refreshPhone();
  }

  private removeAssaultRemainder(): void {
    const a = this.assault;
    if (!a) return;
    for (const m of [...this.members.values()]) {
      if (m.kind === 'assault' && m.territoryId === a.territoryId) this.removeMember(m);
    }
  }

  private failAssault(message: string): void {
    if (!this.assault) return;
    this.removeAssaultRemainder();
    this.assault = null;
    this.notify(message, 'info', 3000);
    this.lastMapTargetKey = 'force';
    this.refreshPhone();
  }

  private tickAssault(dt: number, now: number, px: number, pz: number): void {
    const a = this.assault;
    if (!a) return;
    if (this.player.controller.dead) {
      this.failAssault(`Revierkampf um ${TERRITORIES[a.territoryId].name} abgebrochen.`);
      return;
    }
    a.timeout -= dt;
    if (a.timeout <= 0) {
      this.failAssault(`Der Revierkampf um ${TERRITORIES[a.territoryId].name} ist verpufft.`);
      return;
    }
    const def = TERRITORIES[a.territoryId];
    const inZone = inTerritory(def, px, pz, 1.5);
    a.holdSec = advanceTakeoverHold(a.holdSec, dt, a.defeated, inZone);
    if (takeoverPhase(a.defeated, a.holdSec) === 'captured') {
      this.captureTerritory(a, now);
    }
  }

  private captureTerritory(a: AssaultState, now: number): void {
    const def = TERRITORIES[a.territoryId];
    const already = this.save.state.gangs.territories[a.territoryId].owner === 'player';
    this.assault = null;
    this.removeAssaultRemainder();
    if (already) {
      this.notify(`${def.name} gehört bereits deiner Crew.`, 'info', 2600);
      this.lastMapTargetKey = 'force';
      this.refreshPhone();
      return;
    }
    // Sieg im Revierkampf senkt den Einfluss; fällt er auf 0, übernimmt der Einfluss-Pfad.
    const result = this.addInfluence(a.territoryId, 'assaultWin');
    if (result?.captured) return;
    for (const m of [...this.members.values()]) {
      if (m.kind === 'patrol' && m.territoryId === a.territoryId) this.removeMember(m);
    }
    const updated = claimTerritoryInSave(this.save.state.gangs, a.territoryId, now);
    this.save.updateGangs(updated);
    this.reward(CAPTURE_REWARD, `Revierübernahme: ${def.name}`);
    this.save.save('auto');
    this.lastCaptureNote = def.name;
    this.notify(
      `${def.name} gehört jetzt deiner Crew! +$${CAPTURE_REWARD} · weniger Feinde · Einnahmen alle ${Math.round(INCOME_INTERVAL_SEC / 60)} Min. Spielzeit.`,
      'success',
      4800,
    );
    this.audio.playPickup();
    this.updateTerritoryVisuals();
    this.emitMinimap();
    this.lastMapTargetKey = 'force';
    this.refreshPhone();
  }

  // ------------------------------------------------------------ Schaden & Kills

  private onMemberDamage(member: MemberRuntime, info: DamageInfo): void {
    if (this.disposed || !member.alive) return;
    const byPlayer = info.sourceId === 'player' || info.sourceId === 'vehicle' || info.sourceId === 'ram';
    if (byPlayer) {
      // Polizei reagiert auf Kämpfe wie im freien Spiel; in Story-Missionen ignoriert sie reportCrime.
      this.police.reportCrime('npcHit');
      this.police.reportCrime('assault');
      this.aggroUntil[member.gangId] = Math.max(this.aggroUntil[member.gangId], this.elapsed + ASSAULT_AGGRO_SEC);
      if (
        member.territoryId &&
        member.kind !== 'contract' &&
        member.kind !== 'retaliation' &&
        member.kind !== 'raid' &&
        TERRITORIES[member.territoryId].gangId === member.gangId &&
        this.save.state.gangs.territories[member.territoryId].owner === 'gang'
      ) {
        this.ensureAssault(member.territoryId);
      }
    }
    member.health = Math.max(0, info.health);
    if (!info.killed) member.hitFlinch = 1;
    if (info.killed) this.killMember(member, byPlayer);
    else this.maybeCallGangReinforcements(member);
  }

  /**
   * Banden rufen Verstärkung, statt einzeln in den Kampf zu laufen: im Revierkampf oder
   * bei der Rückeroberung kommen bis zu zwei weitere Mitglieder aus dem Revier-Eck dazu.
   */
  private maybeCallGangReinforcements(member: MemberRuntime): void {
    if (!member.territoryId) return;
    const def = TERRITORIES[member.territoryId];
    if (def.gangId !== member.gangId) return;
    if (!this.assault && !this.retaliation) return;
    if (this.reinforceCooldownAt[member.gangId] > this.elapsed) return;
    let alive = 0;
    for (const m of this.members.values()) {
      if (
        m.alive &&
        m.gangId === member.gangId &&
        (m.kind === 'assault' || m.kind === 'retaliation') &&
        m.territoryId === member.territoryId
      ) {
        alive += 1;
      }
    }
    if (!shouldCallGangBackup(alive, GANG_ASSAULT_SQUAD + 1, 0)) return;
    this.reinforceCooldownAt[member.gangId] = this.elapsed + 20;
    const kind: MemberKind = this.assault && this.assault.gangId === member.gangId ? 'assault' : 'retaliation';
    const want = Math.max(1, Math.min(2, GANG_ASSAULT_SQUAD + 1 - alive));
    const r = Math.max(4, def.radius - 3);
    let spawnedCount = 0;
    for (let i = 0; i < want; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const spawned = this.spawnMember(
        member.gangId,
        kind,
        member.territoryId,
        def.hangout.x + Math.cos(angle) * r,
        def.hangout.z + Math.sin(angle) * r,
      );
      if (!spawned) break;
      spawnedCount += 1;
      if (kind === 'retaliation' && this.retaliation) this.retaliation.ids.add(spawned.targetId);
    }
    if (spawnedCount > 0) {
      this.notify(`Die ${GANGS[member.gangId].name} rufen Verstärkung!`, 'warning', 2400);
      this.audio.playWantedAlert(1);
    }
  }

  private killMember(member: MemberRuntime, byPlayer: boolean): void {
    if (!member.alive) return;
    member.alive = false;
    this.removeMember(member);

    // Auftrags-Schuldner?
    const contract = this.activeContract;
    if (contract && member.contractId === contract.offer.id) {
      contract.progress += 1;
      this.notify(`Schuldner ausgeschaltet (${Math.min(contract.progress, CONTRACT_COLLECT_TARGETS)}/${CONTRACT_COLLECT_TARGETS})`, 'info', 2000);
      this.refreshPhone();
    }

    // Überfall auf ein Bandenlager: Wache ausgeschaltet?
    if (this.activeRaid && member.kind === 'raid') {
      const r = this.activeRaid;
      r.guardsDefeated = Math.min(r.guardsRequired, r.guardsDefeated + 1);
      if (r.stage === 'assault' && r.guardsDefeated >= r.guardsRequired) {
        r.stage = 'loot';
        r.radio = raidRadioLine('loot', r.camp);
        this.audio.playPickup();
        this.notify(r.radio, 'success', 4200);
        this.lastMapTargetKey = 'force';
      }
    }

    // Revierkampf?
    if (this.assault && member.kind === 'assault' && member.territoryId === this.assault.territoryId) {
      const a = this.assault;
      a.defeated += 1;
      if (a.defeated >= TAKEOVER_KILLS_REQUIRED) {
        a.holdSec = 0;
        this.removeAssaultRemainder();
        this.notify(`Widerstand gebrochen! Halte jetzt ${TAKEOVER_HOLD_SEC} s die Stellung im Revier.`, 'success', 3400);
      } else if (a.defeated <= TAKEOVER_KILLS_REQUIRED) {
        this.notify(`Bandenmitglied ausgeschaltet (${a.defeated}/${TAKEOVER_KILLS_REQUIRED})`, 'info', 1900);
      }
    }

    // Einfluss: Kämpfe senken den Banden-Einfluss und heben den Spieler-Einfluss.
    if (byPlayer && member.territoryId && member.kind !== 'contract' && member.kind !== 'retaliation') {
      this.addInfluence(member.territoryId, 'kill');
      if (member.kind === 'patrol') {
        const window = this.routWindows[member.territoryId];
        if (this.elapsed > window.expiresAt) window.count = 0;
        window.count += 1;
        window.expiresAt = this.elapsed + GROUP_ROUT_WINDOW_SEC;
        if (
          window.count >= GROUP_ROUT_KILLS &&
          this.save.state.gangs.territories[member.territoryId].owner === 'gang'
        ) {
          window.count = 0;
          this.addInfluence(member.territoryId, 'groupRout');
          this.notify(`Gruppe der ${GANGS[member.gangId].name} vertrieben!`, 'success', 2600);
        }
      }
    }

    // Respekt: Mitglieder kosten, Schuldner des Auftrags kosten weniger.
    if (byPlayer) {
      const delta = contract && member.contractId === contract.offer.id ? RESPECT_KILL_DEBTOR : RESPECT_KILL_MEMBER;
      this.addRespect(member.gangId, delta, `${GANGS[member.gangId].name}: Mitglied ausgeschaltet`);
    }
    this.refreshPhone();
  }

  // ------------------------------------------------------------ Mitglieder-KI

  private updateMember(
    m: MemberRuntime,
    dt: number,
    px: number,
    pz: number,
    playerInVehicle: boolean,
  ): void {
    const gang = GANGS[m.gangId];
    const stance = stanceForRespect(this.save.state.gangs.respect[m.gangId]);
    const aggro = this.isAggro(m, stance, px, pz);
    const def = m.territoryId ? TERRITORIES[m.territoryId] : null;
    const dx = px - m.x;
    const dz = pz - m.z;
    const dist = Math.hypot(dx, dz);

    m.attackTimer = Math.max(0, m.attackTimer - dt);
    m.pauseTimer = Math.max(0, m.pauseTimer - dt);
    m.hitFlinch = Math.max(0, m.hitFlinch - dt * 6);
    m.coverTimer -= dt;
    tickGangBurst(m.burst, dt);

    let moveX = 0;
    let moveZ = 0;
    let speed = 0;

    if (aggro && !this.player.controller.dead) {
      const desired = this.preferredDistance(gang.primaryWeapon);
      const ranged = gang.primaryWeapon !== 'bat';
      const playerReloading = this.player.combat.isReloading;
      const advance = ranged && gangShouldAdvanceOnReload(dist, desired, playerReloading);
      // Deckung suchen (alle ~1,5 s neu prüfen, günstig über die Umgebungs-Boxen).
      if (ranged && m.coverTimer <= 0) {
        m.coverTimer = 1.4 + Math.random() * 0.6;
        const boxes = this.world.colliders.queryAABB(m.x - 14, m.z - 14, m.x + 14, m.z + 14);
        const feet = this.world.getGroundHeight(m.x, m.z);
        const spot = findCoverSpot(boxes, m.x, m.z, feet, px, pz, 14, 0.5);
        m.coverX = spot ? spot.x : null;
        m.coverZ = spot ? spot.z : null;
      }
      const hasCover = m.coverX !== null && m.coverZ !== null;
      const coverDist = hasCover ? Math.hypot(m.coverX! - m.x, m.coverZ! - m.z) : 0;
      if (ranged && !advance && hasCover && dist > 4 && dist <= GANG_ATTACK_RANGE + 4) {
        // In Deckung laufen und dort bleiben; Gesicht bleibt zum Spieler gedreht.
        if (coverDist > 0.45) {
          moveX = (m.coverX! - m.x) / coverDist;
          moveZ = (m.coverZ! - m.z) / coverDist;
          speed = GANG_MEMBER_RUN_SPEED;
        }
        if (dist > 0.01) m.heading = Math.atan2(dx, dz);
      } else {
        if (dist > desired + 1.5 && dist < 48) {
          moveX = dx / dist;
          moveZ = dz / dist;
          speed = GANG_MEMBER_RUN_SPEED;
        } else if (dist < desired - 2 && dist < 16) {
          moveX = -dx / Math.max(dist, 0.01);
          moveZ = -dz / Math.max(dist, 0.01);
          speed = GANG_MEMBER_RUN_SPEED * 0.55;
        }
        if (dist > 0.01) m.heading = Math.atan2(dx, dz);
      }
      if (!ranged) {
        if (m.attackTimer <= 0 && dist <= GANG_MELEE_RANGE) {
          m.attackTimer = GANG_ATTACK_INTERVAL;
          this.hitPlayer(GANG_MELEE_DAMAGE, m, playerInVehicle);
        }
      } else if (m.attackTimer <= 0) {
        const los = dist <= GANG_ATTACK_RANGE && this.hasLineOfSight(m.x, m.z, px, pz);
        const mayStart = m.burst.shots > 0 || this.shootersBusy < maxGangShooters(this.lowQuality);
        if (gangMayFire(m.burst, los) && mayStart) {
          m.attackTimer = GANG_BURST_SHOT_GAP * (0.9 + Math.random() * 0.2);
          const wasIdle = m.burst.shots === 0;
          registerGangShot(m.burst, Math.random);
          if (wasIdle && m.burst.shots > 0) this.shootersBusy += 1;
          if (m.burst.shots === 0) this.shootersBusy = Math.max(0, this.shootersBusy - 1);
          // Deckung schützt den Spieler: blind geduckt fast voll, gezielt halb gedeckt.
          const controller = this.player.controller;
          const exposure = controller.inCover
            ? coverExposureMultiplier(controller.aiming ? 'aim' : 'blind')
            : 1;
          // Nicht jeder Schuss trifft (Touch-fair): Fehlschuss verbraucht nur das Intervall.
          if (Math.random() < GANG_ATTACK_HIT_CHANCE * exposure) {
            this.hitPlayer(GANG_ATTACK_DAMAGE * GANG_BURST_DAMAGE_MUL, m, playerInVehicle);
          }
        }
      }
    } else if (def) {
      // Freundlich: freundlicher Gruß statt Angriff.
      if (stance === 'friendly' && dist <= FRIENDLY_GREET_RANGE && this.elapsed >= this.greetedAt[m.gangId] + FRIENDLY_GREET_COOLDOWN_SEC) {
        this.greetedAt[m.gangId] = this.elapsed;
        this.notify(`Die ${gang.name} nicken dir respektvoll zu.`, 'info', 2200);
        this.audio.playUiClick(520);
      }
      if (m.pauseTimer <= 0) {
        const wp = def.patrol[m.waypointIndex % def.patrol.length] ?? def.patrol[0]!;
        const tdx = wp.x - m.x;
        const tdz = wp.z - m.z;
        const td = Math.hypot(tdx, tdz);
        if (td < 1.3) {
          m.waypointIndex = (m.waypointIndex + 1) % def.patrol.length;
          m.pauseTimer = 1.4 + Math.random() * 3.4;
        } else {
          moveX = tdx / td;
          moveZ = tdz / td;
          speed = GANG_MEMBER_WALK_SPEED;
          m.heading = Math.atan2(tdx, tdz);
        }
      }
    }

    if (speed > 0) {
      const nx = m.x + moveX * speed * dt;
      const nz = m.z + moveZ * speed * dt;
      const feet = this.world.getGroundHeight(m.x, m.z);
      const resolved = this.world.colliders.resolveCircle(nx, nz, 0.5, feet, 1.8);
      let fx = resolved.x;
      let fz = resolved.z;
      if (def) {
        const leash = def.radius + (aggro ? 34 : 6);
        const cdx = fx - def.x;
        const cdz = fz - def.z;
        const cd = Math.hypot(cdx, cdz);
        if (cd > leash && cd > 0.01) {
          fx = def.x + (cdx / cd) * leash;
          fz = def.z + (cdz / cd) * leash;
        }
      }
      m.x = fx;
      m.z = fz;
    }

    const ground = this.world.getGroundHeight(m.x, m.z);
    const bobSpeed = aggro ? 10 : 5.5;
    const bob = speed > 0 ? Math.abs(Math.sin(this.elapsed * bobSpeed + m.phase)) * 0.06 : 0;
    m.mesh.position.set(m.x, ground + bob, m.z);
    m.mesh.rotation.y = m.heading;
    m.mesh.rotation.z = -m.hitFlinch * 0.16;
    m.target.center.set(m.x, ground + 1.1, m.z);
    m.target.headCenter?.set(m.x, ground + 1.62, m.z);
    m.target.facingYaw = m.heading;
  }

  private isAggro(m: MemberRuntime, stance: GangStance, px: number, pz: number): boolean {
    if (this.player.controller.dead) return false;
    if (this.aggroUntil[m.gangId] > this.elapsed) return true;
    if (m.kind === 'contract' || m.kind === 'retaliation' || m.kind === 'assault' || m.kind === 'raid') return true;
    if (this.assault && this.assault.gangId === m.gangId) return true;
    if (!m.territoryId) return false;
    if (isHostileWithoutProvocation(stance, true)) {
      const def = TERRITORIES[m.territoryId];
      return inTerritory(def, px, pz, 6) && Math.hypot(px - m.x, pz - m.z) < 34;
    }
    return false;
  }

  private preferredDistance(weapon: GangDef['primaryWeapon']): number {
    if (weapon === 'bat') return 1.6;
    if (weapon === 'shotgun') return 6.5;
    if (weapon === 'smg') return 9;
    return 10;
  }

  /** Echte Sichtlinie (Strahl gegen Wände, Mauern und Autos), kein Schuss durch Häuser. */
  private hasLineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    const ay = this.world.getGroundHeight(ax, az) + 1.3;
    const by = this.world.getGroundHeight(bx, bz) + 1.15;
    const boxes = this.world.colliders.queryAABB(
      Math.min(ax, bx),
      Math.min(az, bz),
      Math.max(ax, bx),
      Math.max(az, bz),
    );
    return !segmentBlocked(ax, ay, az, bx, by, bz, boxes, 0.25);
  }

  private hitPlayer(amount: number, m: MemberRuntime, playerInVehicle: boolean): void {
    if (this.player.controller.dead) return;
    if (playerInVehicle && this.vehicles.active && !this.vehicles.active.physics.destroyed) {
      this.vehicles.damageActive(amount * 0.8);
      return;
    }
    this.player.controller.applyDamage(amount, `Bande: ${GANGS[m.gangId].name}`);
  }

  // ------------------------------------------------------------ Banden-Autos

  private carForTerritory(territoryId: TerritoryId): CarRuntime | null {
    for (const car of this.cars.values()) {
      if (car.territoryId === territoryId) return car;
    }
    return null;
  }

  private spawnCar(territoryId: TerritoryId): void {
    const def = TERRITORIES[territoryId];
    const gang = GANGS[def.gangId];
    const loop = def.carLoop;
    if (loop.length < 2) return;
    const start = loop[0]!;
    const next = loop[1]!;
    const heading = Math.atan2(next.x - start.x, next.z - start.z);
    const group = this.makeCarMesh(gang);
    const gy = this.world.getGroundHeight(start.x, start.z);
    group.position.set(start.x, gy, start.z);
    group.rotation.y = heading;
    this.scene.add(group);
    const targetId = `gangcar_${territoryId}_${this.nextSeq++}`;
    const target: DamageTarget = {
      id: targetId,
      kind: 'npc',
      health: GANG_CAR_HEALTH,
      maxHealth: GANG_CAR_HEALTH,
      alive: true,
      center: new THREE.Vector3(start.x, gy + 1.0, start.z),
      radius: GANG_CAR_RADIUS,
      onDamage: (info: DamageInfo) => this.onCarDamage(car, info),
    };
    const car: CarRuntime = {
      targetId,
      gangId: def.gangId,
      territoryId,
      group,
      x: start.x,
      z: start.z,
      heading,
      section: 0,
      sectionT: 0,
      health: GANG_CAR_HEALTH,
      alive: true,
      unregister: this.player.targets.register(target),
      respawnTimer: 0,
      honkAt: 0,
    };
    this.cars.set(targetId, car);
  }

  private updateCar(car: CarRuntime, dt: number, px: number, pz: number): void {
    const def = TERRITORIES[car.territoryId];
    const loop = def.carLoop;
    if (loop.length < 2) return;
    const from = loop[car.section % loop.length]!;
    const to = loop[(car.section + 1) % loop.length]!;
    const segLen = Math.max(1, Math.hypot(to.x - from.x, to.z - from.z));
    car.sectionT += (GANG_CAR_SPEED * dt) / segLen;
    while (car.sectionT >= 1) {
      car.sectionT -= 1;
      car.section = (car.section + 1) % loop.length;
    }
    const a = loop[car.section % loop.length]!;
    const b = loop[(car.section + 1) % loop.length]!;
    car.x = a.x + (b.x - a.x) * car.sectionT;
    car.z = a.z + (b.z - a.z) * car.sectionT;
    car.heading = Math.atan2(b.x - a.x, b.z - a.z);
    const gy = this.world.getGroundHeight(car.x, car.z);
    car.group.position.set(car.x, gy, car.z);
    car.group.rotation.y = car.heading;
    const target = this.player.targets.get(car.targetId);
    if (target) target.center.set(car.x, gy + 1.0, car.z);

    // Freundliche Bande hupt freundlich, wenn der Spieler nah ist.
    const stance = stanceForRespect(this.save.state.gangs.respect[car.gangId]);
    if (
      stance === 'friendly' &&
      this.aggroUntil[car.gangId] <= this.elapsed &&
      Math.hypot(px - car.x, pz - car.z) <= 22 &&
      this.elapsed >= car.honkAt
    ) {
      car.honkAt = this.elapsed + FRIENDLY_GREET_COOLDOWN_SEC;
      this.audio.playUiClick(430);
    }
  }

  private onCarDamage(car: CarRuntime, info: DamageInfo): void {
    if (this.disposed || !car.alive) return;
    const byPlayer = info.sourceId === 'player' || info.sourceId === 'ram';
    if (byPlayer) {
      this.police.reportCrime('npcHit');
      this.aggroUntil[car.gangId] = Math.max(this.aggroUntil[car.gangId], this.elapsed + ASSAULT_AGGRO_SEC);
    }
    car.health = Math.max(0, info.health);
    if (info.killed) {
      car.alive = false;
      const gang = GANGS[car.gangId];
      this.removeCar(car);
      this.audio.playExplosion(0.7);
      if (byPlayer) {
        this.addInfluence(car.territoryId, 'carDestroy');
        this.addRespect(car.gangId, RESPECT_CAR_DESTROY, `${gang.name}: Banden-Auto zerstört`);
      }
      this.notify(`Banden-Auto der ${gang.name} zerstört!`, 'success', 2200);
      // Nachschub nach kurzer Zeit wieder verfügbar (kein Dauer-Exploit).
      this.save.save('auto');
    }
  }

  // ------------------------------------------------------------ Einfluss-Kontrolle (v6.1)

  private addInfluence(territoryId: TerritoryId, kind: InfluenceEventKind): ReturnType<typeof applyInfluenceEvent> | null {
    if (this.disposed) return null;
    const data = this.save.state.gangs;
    const before = data.territories[territoryId];
    if (!before) return null;
    const wasOwned = before.owner === 'player';
    const result = applyInfluenceEvent(data, territoryId, kind, Math.floor(this.getPlayTimeSec()));
    const changed =
      result.captured || result.gangInfluence !== before.gangInfluence || result.playerInfluence !== before.playerInfluence;
    if (!changed && kind !== 'groupRout') return result;
    this.save.updateGangs(result.save);
    if (kind === 'groupRout') {
      this.save.updateGangs({ groupsRouted: this.save.state.gangs.groupsRouted + 1 });
    }
    this.save.save('auto');
    if (result.captured && !wasOwned) {
      this.onInfluenceCapture(territoryId);
    }
    this.updateTerritoryVisuals();
    this.emitMinimap();
    this.refreshPhone();
    return result;
  }

  private onInfluenceCapture(territoryId: TerritoryId): void {
    const def = TERRITORIES[territoryId];
    const gang = GANGS[def.gangId];
    if (this.assault?.territoryId === territoryId) {
      this.assault = null;
      this.removeAssaultRemainder();
    }
    for (const m of [...this.members.values()]) {
      if (m.kind === 'patrol' && m.territoryId === territoryId) this.removeMember(m);
    }
    this.reward(CAPTURE_REWARD, `Revierübernahme: ${def.name}`);
    this.save.save('auto');
    this.lastCaptureNote = def.name;
    this.notify(
      `${def.name}: Einfluss der ${gang.name} auf 0 – das Revier gehört deiner Crew! +$${CAPTURE_REWARD} · weniger Feinde, Einnahmen laufen.`,
      'success',
      5200,
    );
    this.audio.playPickup();
    this.updateTerritoryVisuals();
    this.emitMinimap();
    this.lastMapTargetKey = 'force';
    this.refreshPhone();
  }

  private tickTerritoryEntry(px: number, pz: number): void {
    let inside: TerritoryId | null = null;
    for (const id of TERRITORY_IDS) {
      if (inTerritory(TERRITORIES[id], px, pz)) {
        inside = id;
        break;
      }
    }
    if (inside === this.lastTerritorySeen) return;
    this.lastTerritorySeen = inside;
    if (!inside) return;
    const def = TERRITORIES[inside];
    const t = this.save.state.gangs.territories[inside];
    const gang = GANGS[def.gangId];
    if (t.owner === 'player') {
      this.notify(
        `Dein Revier ${def.name} · Einfluss ${t.playerInfluence} · weniger Feinde, Einnahmen laufen.`,
        'info',
        3400,
      );
      return;
    }
    const stance = stanceForRespect(this.save.state.gangs.respect[def.gangId]);
    const mood =
      stance === 'friendly'
        ? 'Sie grüßen dich, beobachten dich aber genau.'
        : stance === 'hostile' || this.aggroUntil[def.gangId] > this.elapsed
          ? 'Sie greifen dich in ihrem Revier an!'
          : 'Sie haben dich bemerkt – mach keinen Ärger.';
    this.notify(
      `${gang.name} · ${def.name}: Einfluss ${t.gangInfluence} · Deiner ${t.playerInfluence}. ${mood}`,
      'info',
      4200,
    );
  }

  // ------------------------------------------------------------ Respekt

  private addRespect(gangId: GangId, delta: number, reason: string): void {
    const data = this.save.state.gangs;
    const next = applyRespect(data.respect[gangId], delta);
    if (next === data.respect[gangId]) return;
    const before = stanceForRespect(data.respect[gangId]);
    const after = stanceForRespect(next);
    this.save.updateGangs({ respect: { ...data.respect, [gangId]: next } });
    this.save.save('auto');
    if (delta < 0) {
      this.notify(`${reason}: Respekt ${next} (${STANCE_LABELS[after]})`, 'info', 2400);
    }
    if (before !== after) {
      const gang = GANGS[gangId];
      if (after === 'friendly') {
        this.notify(`Die ${gang.name} respektieren dich jetzt – Waffenstillstand!`, 'success', 3800);
      } else if (after === 'hostile') {
        this.notify(`Die ${gang.name} sind jetzt feindlich – sie greifen dich in ihrem Revier an!`, 'danger', 4200);
      }
    }
    this.refreshPhone();
  }

  private tauntGang(gangId: GangId): boolean {
    const pose = this.playerPose();
    let near = false;
    for (const m of this.members.values()) {
      if (m.gangId !== gangId || !m.alive) continue;
      if (Math.hypot(pose.x - m.x, pose.z - m.z) <= TAUNT_RANGE + 1) {
        near = true;
        break;
      }
    }
    if (!near) return false;
    this.aggroUntil[gangId] = Math.max(this.aggroUntil[gangId], this.elapsed + TAUNT_AGGRO_SEC);
    this.audio.playUiClick(210);
    this.addRespect(gangId, RESPECT_TAUNT, `Du provozierst die ${GANGS[gangId].name}`);
    this.notify(`Du provozierst die ${GANGS[gangId].name} – sie sind sauer!`, 'warning', 2400);
    return true;
  }

  // ------------------------------------------------------------ Einnahmen & Revierbonus

  private processIncome(now: number): boolean {
    const data = this.save.state.gangs;
    const owned = countOwnedTerritories(data.territories);
    if (owned <= 0) {
      if (now - data.lastIncomeAt >= INCOME_INTERVAL_SEC) {
        this.save.updateGangs({ lastIncomeAt: now });
      }
      return false;
    }
    return this.payIncome(now, now - data.lastIncomeAt);
  }

  /** Gemeinsamer Auszahlungspfad (auch für den Debug-Takt): gedeckelt, max. ein Takt. */
  private payIncome(now: number, secondsSinceLastPayout: number): boolean {
    const data = this.save.state.gangs;
    const owned = countOwnedTerritories(data.territories);
    const result = computeIncomePayout(owned, secondsSinceLastPayout);
    if (!result.due) return false;
    const territories = { ...data.territories };
    for (const id of TERRITORY_IDS) {
      const entry = territories[id];
      if (entry.owner === 'player') territories[id] = { ...entry, lastIncomeAt: now };
    }
    this.save.updateGangs({
      lastIncomeAt: now,
      incomeTotal: data.incomeTotal + result.payout,
      territories,
    });
    this.reward(result.payout, 'Revier-Einnahmen');
    this.save.save('auto');
    this.notify(
      `Revier-Einnahmen: +$${result.payout} (${owned} ${owned === 1 ? 'Revier' : 'Reviere'})`,
      'success',
      3400,
    );
    this.refreshPhone();
    return true;
  }

  private applyOwnedHeatBonus(dt: number, px: number, pz: number): void {
    if (!ownedTerritoryAt(this.save.state.gangs.territories, px, pz)) return;
    const wanted = this.police.wantedSystem;
    if (wanted.heat <= 0) return;
    const state = wanted.getState();
    const nextHeat = Math.max(0, state.heat - OWNED_HEAT_COOL_BONUS * dt);
    wanted.load({ heat: nextHeat, cooldownAt: nextHeat <= 0 ? 0 : state.cooldownAt });
  }

  // ------------------------------------------------------------ Rückeroberung

  private spawnRetaliationWave(r: RetaliationState, waveIndex: number): number {
    const def = TERRITORIES[r.territoryId];
    r.ids.clear();
    r.wave = waveIndex;
    const size = retaliationWaveSize(waveIndex - 1);
    for (let i = 0; i < size; i += 1) {
      const angle = (i / size) * Math.PI * 2 + 0.7 * waveIndex;
      const x = def.hangout.x + Math.cos(angle) * (4.5 + (waveIndex - 1) * 1.5);
      const z = def.hangout.z + Math.sin(angle) * (4.5 + (waveIndex - 1) * 1.5);
      const member = this.spawnMember(r.gangId, 'retaliation', r.territoryId, x, z);
      if (member) r.ids.add(member.targetId);
    }
    return r.ids.size;
  }

  private maybeStartRetaliation(now: number, px: number, pz: number): void {
    if (this.retaliation || this.assault || this.activeRaid) return;
    const enabled = this.retaliationEnabled();
    if (!enabled) return;
    const data = this.save.state.gangs;
    for (const id of TERRITORY_IDS) {
      const territory = data.territories[id];
      if (territory.owner !== 'player') continue;
      const def = TERRITORIES[id];
      const stance = stanceForRespect(data.respect[def.gangId]);
      if (!retaliationDue(territory, now, stance, enabled)) continue;
      if (Math.hypot(px - def.x, pz - def.z) > RETALIATION_TRIGGER_RADIUS) continue;
      const gangId = def.gangId;
      const wave: RetaliationState = {
        territoryId: id,
        gangId,
        ids: new Set(),
        timeLeft: RETALIATION_WAVE_SEC,
        wave: 1,
        totalWaves: RETALIATION_WAVE_COUNT,
      };
      const spawned = this.spawnRetaliationWave(wave, 1);
      if (spawned === 0) return;
      this.retaliation = wave;
      this.aggroUntil[gangId] = Math.max(this.aggroUntil[gangId], this.elapsed + RETALIATION_WAVE_SEC + 40);
      this.audio.playWantedAlert(2);
      this.notify(
        `Die ${GANGS[gangId].name} wollen ${def.name} zurück! Verteidige das Revier (Welle 1/${RETALIATION_WAVE_COUNT}, ${spawned} Angreifer).`,
        'danger',
        4600,
      );
      this.lastMapTargetKey = 'force';
      this.refreshPhone();
      return;
    }
  }

  private tickRetaliation(dt: number, now: number, px: number, pz: number): void {
    const r = this.retaliation;
    if (!r) return;
    const def = TERRITORIES[r.territoryId];
    if (Math.hypot(px - def.x, pz - def.z) > RETALIATION_CANCEL_RADIUS) {
      // Spieler ist weg: Angreifer ziehen ab, neuer Versuch in einer Minute.
      for (const m of [...this.members.values()]) {
        if (r.ids.has(m.targetId)) this.removeMember(m);
      }
      const data = this.save.state.gangs;
      this.save.updateGangs({
        territories: {
          ...data.territories,
          [r.territoryId]: { ...data.territories[r.territoryId], retakeAt: now + 60 },
        },
      });
      this.retaliation = null;
      this.notify(`Die Angreifer der ${GANGS[r.gangId].name} ziehen vorerst ab.`, 'info', 2800);
      this.lastMapTargetKey = 'force';
      this.refreshPhone();
      return;
    }
    r.timeLeft -= dt;
    const alive = [...r.ids].filter((id) => this.members.has(id)).length;
    if (alive <= 0) {
      if (r.wave < r.totalWaves) {
        const nextWave = r.wave + 1;
        const spawned = this.spawnRetaliationWave(r, nextWave);
        if (spawned > 0) {
          this.aggroUntil[r.gangId] = Math.max(this.aggroUntil[r.gangId], this.elapsed + 30);
          this.audio.playWantedAlert(2);
          this.notify(
            `Welle ${nextWave}/${r.totalWaves}! Die ${GANGS[r.gangId].name} schicken ${spawned} neue Angreifer.`,
            'danger',
            4200,
          );
          this.lastMapTargetKey = 'force';
          this.refreshPhone();
          return;
        }
      }
      this.finishRetaliation('defended', now);
      return;
    }
    if (r.timeLeft <= 0) {
      this.finishRetaliation('lost', now);
    }
  }

  private finishRetaliation(outcome: 'defended' | 'lost', now: number): void {
    const r = this.retaliation;
    if (!r) return;
    this.retaliation = null;
    for (const m of [...this.members.values()]) {
      if (r.ids.has(m.targetId)) this.removeMember(m);
    }
    const def = TERRITORIES[r.territoryId];
    const gang = GANGS[r.gangId];
    const updated = applyRetaliationResult(this.save.state.gangs, r.territoryId, outcome, now);
    this.save.updateGangs(updated);
    this.save.save('auto');
    if (outcome === 'defended') {
      this.notify(
        `${def.name} verteidigt! Alle ${r.totalWaves} Wellen der ${gang.name} abgewehrt. Einfluss gestiegen.`,
        'success',
        4000,
      );
      this.audio.playPickup();
    } else {
      this.notify(`${def.name} ist an die ${gang.name} zurückgefallen.`, 'danger', 4200);
      this.audio.playWantedAlert(2);
    }
    this.updateTerritoryVisuals();
    this.emitMinimap();
    this.lastMapTargetKey = 'force';
    this.refreshPhone();
  }

  // ------------------------------------------------------------ Lager-Überfälle (v6.1)

  private tickRaid(dt: number, px: number, pz: number): void {
    const r = this.activeRaid;
    if (!r) return;
    if (this.player.controller.dead) {
      this.finishRaid(false, 'Du bist beim Überfall ausgeschieden.');
      return;
    }
    r.timeLeft -= dt;
    if (r.timeLeft <= 0) {
      this.finishRaid(false, 'Zeit abgelaufen – der Überfall ist geplatzt.');
      return;
    }
    const camp = r.camp;
    if (r.stage === 'scout') {
      if (Math.hypot(px - camp.scout.x, pz - camp.scout.z) <= RAID_SCOUT_RADIUS) {
        r.stage = 'assault';
        r.guardsSpawned = true;
        let spawned = 0;
        for (let i = 0; i < RAID_GUARDS; i += 1) {
          const angle = (i / RAID_GUARDS) * Math.PI * 2 + 0.4;
          const gx = camp.x + Math.cos(angle) * 4.5;
          const gz = camp.z + Math.sin(angle) * 4.5;
          if (this.spawnMember(camp.gangId, 'raid', camp.territoryId, gx, gz)) spawned += 1;
        }
        if (spawned === 0) {
          this.finishRaid(false, 'Das Lager ist leer – keine Wachen gefunden.');
          return;
        }
        r.guardsRequired = spawned;
        r.guardsDefeated = 0;
        r.radio = raidRadioLine('assault', camp);
        this.aggroUntil[camp.gangId] = Math.max(this.aggroUntil[camp.gangId], this.elapsed + 120);
        this.audio.playWantedAlert(1);
        this.notify(r.radio, 'warning', 4600);
        this.lastMapTargetKey = 'force';
      }
      return;
    }
    if (r.stage === 'assault') {
      if (r.guardsDefeated >= r.guardsRequired) {
        r.stage = 'loot';
        r.radio = raidRadioLine('loot', camp);
        this.audio.playPickup();
        this.notify(r.radio, 'success', 4200);
        this.lastMapTargetKey = 'force';
      }
      return;
    }
    if (r.stage === 'loot') {
      if (Math.hypot(px - camp.x, pz - camp.z) <= RAID_LOOT_RADIUS) {
        r.stage = 'escape';
        r.radio = raidRadioLine('escape', camp);
        const loot = this.campLootMeshes.get(camp.id);
        if (loot) loot.visible = false;
        this.audio.playPickup();
        this.notify(r.radio, 'success', 4600);
        this.lastMapTargetKey = 'force';
      }
      return;
    }
    if (r.stage === 'escape') {
      if (Math.hypot(px - camp.escape.x, pz - camp.escape.z) <= RAID_ESCAPE_RADIUS) {
        this.finishRaid(true, 'Überfall abgeschlossen!');
      }
    }
  }

  private finishRaid(success: boolean, message: string): void {
    const r = this.activeRaid;
    if (!r) return;
    this.activeRaid = null;
    for (const m of [...this.members.values()]) {
      if (m.kind === 'raid') this.removeMember(m);
    }
    const now = Math.floor(this.getPlayTimeSec());
    if (success) {
      const result = applyRaidVictory(this.save.state.gangs, r.camp.id, now);
      this.save.updateGangs(result.save);
      this.reward(r.camp.reward, `Überfall: ${r.camp.name}`);
      this.save.save('auto');
      this.notify(`${message} ${RAID_RADIO_SUCCESS} Lohn: +$${r.camp.reward}`, 'success', 5400);
      this.audio.playPickup();
      if (result.captured) this.onInfluenceCapture(r.camp.territoryId);
    } else {
      this.save.updateGangs(applyRaidFailure(this.save.state.gangs));
      this.save.save('auto');
      this.notify(`${message} ${RAID_RADIO_FAILED}`, 'warning', 3800);
    }
    this.lastMapTargetKey = 'force';
    this.updateMapTarget();
    this.refreshPhone();
  }

  // ------------------------------------------------------------ Banden-Aufträge

  private tickContract(dt: number, px: number, pz: number, inVehicle: boolean): void {
    const c = this.activeContract;
    if (!c) return;
    c.timeLeft -= dt;
    if (this.player.controller.dead) {
      this.finishContract(c, false, `Auftrag abgebrochen: ${c.offer.title}`, false);
      return;
    }
    if (c.timeLeft <= 0) {
      this.finishContract(c, false, `Zeit abgelaufen: ${c.offer.title}`, true);
      return;
    }
    const offer = c.offer;
    if (offer.kind === 'delivery') {
      if (c.stage === 0) {
        if (Math.hypot(px - offer.start.x, pz - offer.start.z) <= CONTRACT_PICKUP_RADIUS) {
          c.stage = 1;
          this.audio.playPickup();
          this.notify(
            offer.dropoff
              ? `Vorräte geladen – jetzt mit einem Auto nach ${offer.dropoff.label}!`
              : 'Vorräte geladen – jetzt zum Ziel!',
            'info',
            3200,
          );
          this.lastMapTargetKey = 'force';
          this.refreshPhone();
        }
      } else if (offer.dropoff) {
        const d = offer.dropoff;
        if (inVehicle && Math.hypot(px - d.x, pz - d.z) <= CONTRACT_DROPOFF_RADIUS) {
          this.finishContract(c, true, `Vorratslieferung abgeschlossen!`, true);
        }
      }
    } else if (offer.kind === 'race') {
      const list = offer.checkpoints ?? [];
      const cp = list[c.stage];
      if (cp && inVehicle && Math.hypot(px - cp.x, pz - cp.z) <= CONTRACT_CHECKPOINT_RADIUS) {
        c.stage += 1;
        this.audio.playPickup();
        if (c.stage >= list.length) {
          this.finishContract(c, true, `Bandenrennen gewonnen!`, true);
          return;
        }
        this.notify(`Checkpoint ${c.stage}/${list.length}!`, 'info', 1700);
        this.lastMapTargetKey = 'force';
        this.refreshPhone();
      } else if (cp && !inVehicle && Math.hypot(px - cp.x, pz - cp.z) <= CONTRACT_CHECKPOINT_RADIUS) {
        // Hinweis nicht spammen: nur Panel-Text zeigt das Ziel.
      }
    } else if (offer.collectPoint) {
      const d = offer.collectPoint;
      if (!c.debtorsSpawned && Math.hypot(px - d.x, pz - d.z) <= CONTRACT_COLLECT_SPAWN_RADIUS) {
        c.debtorsSpawned = true;
        const rival = offer.rivalGangId ?? 'kronen';
        for (let i = 0; i < CONTRACT_COLLECT_TARGETS; i += 1) {
          const angle = i * Math.PI + 0.5;
          const x = d.x + Math.cos(angle) * 3.2;
          const z = d.z + Math.sin(angle) * 3.2;
          this.spawnMember(rival, 'contract', null, x, z, { contractId: offer.id });
        }
        this.notify(`Schuldner der ${GANGS[rival].name} gestellt – setz sie unter Druck!`, 'warning', 3000);
        this.lastMapTargetKey = 'force';
        this.refreshPhone();
      }
      if (c.debtorsSpawned && c.progress >= CONTRACT_COLLECT_TARGETS) {
        this.finishContract(c, true, `Schulden eingetrieben!`, true);
      }
    }
  }

  private finishContract(c: ActiveContractState, success: boolean, message: string, saveResult: boolean): void {
    if (this.activeContract === c) this.activeContract = null;
    for (const m of [...this.members.values()]) {
      if (m.contractId === c.offer.id) this.removeMember(m);
    }
    const data = this.save.state.gangs;
    if (success) {
      const respect = { ...data.respect };
      for (const { gangId, delta } of contractRespectDelta(c.offer)) {
        respect[gangId] = applyRespect(respect[gangId], delta);
      }
      this.save.updateGangs({ contractsDone: data.contractsDone + 1, respect });
      this.reward(c.offer.reward, `Bandenauftrag: ${c.offer.title}`);
      if (saveResult) this.save.save('auto');
      this.notify(`${message} Lohn: +$${c.offer.reward}`, 'success', 4200);
      this.audio.playPickup();
    } else {
      if (saveResult) {
        this.save.updateGangs({ contractsFailed: data.contractsFailed + 1 });
        this.save.save('auto');
      }
      this.notify(message, 'warning', 3200);
    }
    this.lastMapTargetKey = 'force';
    this.updateMapTarget();
    this.refreshPhone();
  }

  // ------------------------------------------------------------ Hinweis / Panel / Karte

  private playerPose(): { x: number; z: number } {
    const active = this.vehicles.active;
    if (active && !active.physics.destroyed) return { x: active.physics.x, z: active.physics.z };
    const pos = this.player.controller.position;
    return { x: pos.x, z: pos.z };
  }

  private runHintAction(): void {
    const action = this.hintAction;
    if (!action || this.isBusy() || this.isPaused()) return;
    if (action.type === 'contract') {
      this.startContract(action.id);
      this.lastHintText = '';
      this.hintEl.hidden = true;
      return;
    }
    if (action.type === 'raid') {
      this.startRaid(action.id);
      this.lastHintText = '';
      this.hintEl.hidden = true;
      return;
    }
    if (action.type === 'taunt') {
      this.tauntGang(action.id as GangId);
    }
  }

  private updateHint(px: number, pz: number): void {
    let text = '';
    let action: HintAction | null = null;
    if (!this.isBusy()) {
      if (!this.activeContract && !this.assault && !this.activeRaid && !this.retaliation) {
        // Lager-Überfall planen (zwei Lager, wiederholbar im jeweils anderen).
        for (const camp of RAID_CAMPS) {
          if (Math.hypot(px - camp.x, pz - camp.z) <= 10) {
            text = `Überfall planen: ${camp.name} (E)`;
            action = { type: 'raid', id: camp.id };
            break;
          }
        }
        if (!action) {
          for (const id of TERRITORY_IDS) {
            const def = TERRITORIES[id];
            if (Math.hypot(px - def.hangout.x, pz - def.hangout.z) <= 6.5) {
              const offer = contractOfferForGang(def.gangId);
              text = `Auftrag annehmen: ${offer.title} (E)`;
              action = { type: 'contract', id: offer.id };
              break;
            }
          }
        }
      }
      if (!text) {
        let best = TAUNT_RANGE;
        for (const m of this.members.values()) {
          if (!m.alive) continue;
          const d = Math.hypot(px - m.x, pz - m.z);
          if (d <= best) {
            best = d;
            text = `${GANGS[m.gangId].name} provozieren (E)`;
            action = { type: 'taunt', id: m.gangId };
          }
        }
      }
    }
    this.hintAction = action;
    if (text === this.lastHintText && this.hintEl.hidden === (text === '')) return;
    this.lastHintText = text;
    this.hintEl.hidden = text === '';
    if (text) this.hintEl.textContent = text;
  }

  private hideHint(): void {
    if (this.hintAction || !this.hintEl.hidden) {
      this.hintAction = null;
      this.hintEl.hidden = true;
    }
  }

  private updatePanel(): void {
    let title = '';
    let timer = '';
    let msg = '';
    let accent = '#ff8a3d';
    if (this.assault) {
      const a = this.assault;
      const def = TERRITORIES[a.territoryId];
      const phase = takeoverPhase(a.defeated, a.holdSec);
      accent = GANGS[a.gangId].color;
      title = `REVIERKAMPF · ${def.name.toUpperCase()}`;
      if (phase === 'holding') {
        timer = `${Math.ceil(TAKEOVER_HOLD_SEC - a.holdSec)} s`;
        msg = `Stellung halten! ${Math.ceil(TAKEOVER_HOLD_SEC - a.holdSec)}/${TAKEOVER_HOLD_SEC} s im Revier bleiben`;
      } else {
        timer = formatTime(a.timeout);
        msg = `Mitglieder besiegt: ${a.defeated}/${TAKEOVER_KILLS_REQUIRED} · danach ${TAKEOVER_HOLD_SEC} s halten`;
      }
    } else if (this.retaliation) {
      const r = this.retaliation;
      const def = TERRITORIES[r.territoryId];
      const alive = [...r.ids].filter((id) => this.members.has(id)).length;
      accent = '#ffd23f';
      title = `REVIER VERTEIDIGEN · ${def.name.toUpperCase()}`;
      timer = formatTime(r.timeLeft);
      msg = `Welle ${r.wave}/${r.totalWaves} · Angreifer der ${GANGS[r.gangId].name} übrig: ${alive}/${r.ids.size}`;
    } else if (this.activeRaid) {
      const r = this.activeRaid;
      const camp = r.camp;
      accent = GANGS[camp.gangId].color;
      title = `ÜBERFALL · ${camp.name.toUpperCase()}`;
      timer = formatTime(r.timeLeft);
      if (r.stage === 'scout') msg = `1/4 Auskundschaften · Marker am Lagerrand`;
      else if (r.stage === 'assault') msg = `2/4 Wachen ausschalten: ${r.guardsDefeated}/${r.guardsRequired}`;
      else if (r.stage === 'loot') msg = `3/4 Beute nehmen am ${camp.name}`;
      else msg = `4/4 Raus zum Fluchtpunkt: ${camp.escape.label}`;
    } else if (this.activeContract) {
      const c = this.activeContract;
      const target = contractTarget(c.offer, c.stage);
      accent = GANGS[c.offer.gangId].color;
      title = `AUFTRAG · ${c.offer.title.toUpperCase()}`;
      timer = formatTime(c.timeLeft);
      if (c.offer.kind === 'collect') {
        msg = `Schuldner: ${Math.min(c.progress, CONTRACT_COLLECT_TARGETS)}/${CONTRACT_COLLECT_TARGETS} · Ziel: ${target?.label ?? ''}`;
      } else if (c.offer.kind === 'race') {
        const total = c.offer.checkpoints?.length ?? 0;
        msg = `Checkpoint ${Math.min(total, c.stage + 1)}/${total} · mit Auto fahren`;
      } else if (c.stage === 0) {
        msg = `Abholung am ${TERRITORIES.kronenmarkt.name} (zu Fuß oder mit Auto)`;
      } else {
        msg = `${target?.label ?? 'Ziel'} · mit Auto hin (${contractNeedsVehicle(c.offer, c.stage) ? 'Auto nötig' : ''})`;
      }
    }
    if (!title) {
      if (!this.panelEl.hidden) this.panelEl.hidden = true;
      this.lastPanelKey = '';
      return;
    }
    const nextKey = `${title}|${timer}|${msg}`;
    if (nextKey === this.lastPanelKey && !this.panelEl.hidden) return;
    this.lastPanelKey = nextKey;
    this.panelEl.hidden = false;
    this.panelEl.style.setProperty('--gang-accent', accent);
    this.panelTitleEl.textContent = title;
    this.panelTimerEl.textContent = timer;
    this.panelMsgEl.textContent = msg;
  }

  private emitMinimap(): void {
    const gs = this.save.state.gangs;
    const zones: GangZoneMarker[] = [];
    const markers: GangMapMarker[] = [];
    for (const id of TERRITORY_IDS) {
      const def = TERRITORIES[id];
      const owner = gs.territories[id].owner;
      const color = owner === 'player' ? '#5cffa8' : GANGS[def.gangId].color;
      zones.push({ x: def.x, z: def.z, radius: def.radius, color });
      markers.push({ x: def.hangout.x, z: def.hangout.z, color, label: def.name });
    }
    for (const camp of RAID_CAMPS) {
      markers.push({ x: camp.x, z: camp.z, color: GANGS[camp.gangId].color, label: `Lager: ${camp.name}` });
    }
    this.onMapTerritories(zones);
    this.onMapMarkers(markers);
  }

  private updateMapTarget(): void {
    let target: { x: number; z: number; color: string; key: string } | null = null;
    if (this.assault) {
      const def = TERRITORIES[this.assault.territoryId];
      target = { x: def.x, z: def.z, color: '#ff5a5a', key: `assault-${this.assault.territoryId}` };
    } else if (this.retaliation) {
      const def = TERRITORIES[this.retaliation.territoryId];
      target = { x: def.x, z: def.z, color: '#ffd23f', key: `retake-${this.retaliation.territoryId}` };
    } else if (this.activeRaid) {
      const r = this.activeRaid;
      const t = raidObjective(r.camp, r.stage, r.guardsDefeated, r.guardsRequired);
      target = {
        x: t.x,
        z: t.z,
        color: GANGS[r.camp.gangId].color,
        key: `raid-${r.camp.id}-${r.stage}`,
      };
    } else if (this.activeContract) {
      const t = contractTarget(this.activeContract.offer, this.activeContract.stage);
      if (t) {
        target = {
          x: t.x,
          z: t.z,
          color: GANGS[this.activeContract.offer.gangId].color,
          key: `contract-${this.activeContract.offer.id}-${this.activeContract.stage}`,
        };
      }
    }
    const key = target?.key ?? '';
    if (key === this.lastMapTargetKey) return;
    this.lastMapTargetKey = key;
    if (target) this.onMapTarget(target.x, target.z, true, target.color);
    else this.onMapTarget(0, 0, false);
  }

  private updateTerritoryVisuals(): void {
    const gs = this.save.state.gangs;
    for (const id of TERRITORY_IDS) {
      const def = TERRITORIES[id];
      const owner = gs.territories[id].owner;
      const ringMat = this.ringMaterials.get(id);
      const flagMat = this.flagMaterials.get(id);
      if (owner === 'player') {
        ringMat?.color.setHex(0x5cffa8);
        if (ringMat) ringMat.opacity = 0.42;
        flagMat?.color.setHex(0x5cffa8);
        flagMat?.emissive.setHex(0x5cffa8);
      } else {
        const gang = GANGS[def.gangId];
        ringMat?.color.setHex(gang.colorHex);
        if (ringMat) ringMat.opacity = 0.32;
        flagMat?.color.setHex(gang.colorHex);
        flagMat?.emissive.setHex(gang.colorHex);
      }
    }
  }

  private animateFlags(): void {
    const swing = Math.sin(this.elapsed * 1.6) * 0.06;
    for (const child of this.territoryGroup.children) {
      if (child.name.startsWith('GangFlag_')) child.rotation.y = swing;
    }
  }

  // ------------------------------------------------------------ Belohnung / Hinweise

  private reward(amount: number, label: string): void {
    if (!Number.isFinite(amount) || amount === 0) return;
    this.player.controller.addCash(amount);
    this.save.updatePlayer({ cash: this.player.controller.cash });
    this.bus.emit('onCashTransaction', { label, amount, kind: amount >= 0 ? 'reward' : 'other' });
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2600): void {
    this.bus.emit('onNotification', { text, tone, durationMs });
  }

  private refreshPhone(): void {
    this.onPhoneRefresh();
  }

  private wireEvents(): void {
    // Aktuell keine eigenen Bus-Abos nötig: Schaden läuft über die TargetRegistry,
    // Fahndung meldet die Polizei selbst über `onDamage`/`onWeaponFire`.
    this.unsubscribers.push(
      this.bus.on('onVehicleExplode', () => {
        // Platzhalter für mögliche spätere Banden-Reaktionen (z. B. Auto-Explosionen).
      }),
    );
  }

  // ------------------------------------------------------------ Meshes

  private makeMemberMesh(gangId: GangId): THREE.Group {
    const mats = this.memberMats[gangId];
    const group = new THREE.Group();
    group.name = `GangMember_${gangId}`;
    const body = new THREE.Mesh(this.memberBodyGeo, mats.jacket);
    body.position.y = 0.95;
    const legs = new THREE.Mesh(this.memberCapGeo, mats.pants);
    legs.scale.set(0.95, 3.2, 0.95);
    legs.position.y = 0.36;
    const head = new THREE.Mesh(this.memberHeadGeo, this.skinMat);
    head.position.y = 1.72;
    const cap = new THREE.Mesh(this.memberCapGeo, mats.cap);
    cap.scale.set(0.96, 0.9, 0.96);
    cap.position.y = 1.93;
    const band = new THREE.Mesh(this.memberBandGeo, mats.accent);
    band.position.set(0, 1.18, 0.28);
    const gun = new THREE.Mesh(this.memberGunGeo, this.gunMat);
    gun.position.set(0.36, 1.02, 0.34);
    gun.rotation.x = 0.25;
    group.add(legs, body, head, cap, band, gun);
    return group;
  }

  private makeCarMesh(gang: GangDef): THREE.Group {
    const group = new THREE.Group();
    group.name = `GangCar_${gang.id}`;
    const type = gang.car.type;
    const width = type === 'pickup' ? 2.05 : 1.95;
    const length = type === 'pickup' ? 5.1 : type === 'coupe' ? 4.3 : 4.9;
    const height = type === 'coupe' ? 0.85 : 1.0;
    const paintMat = new THREE.MeshStandardMaterial({ color: gang.car.bodyColor, roughness: 0.35, metalness: 0.45 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: gang.car.accentColor,
      roughness: 0.35,
      metalness: 0.35,
      emissive: gang.car.accentColor,
      emissiveIntensity: this.lowQuality ? 0.18 : 0.45,
    });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0e1622, roughness: 0.2, metalness: 0.6 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.9 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.58, length), paintMat);
    body.position.y = 0.62;
    const cabinLen = type === 'coupe' ? length * 0.4 : length * 0.46;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, height * 0.5, cabinLen), glassMat);
    cabin.position.set(0, 1.06, type === 'pickup' ? 0.35 : -0.12);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(width * 0.28, 0.04, length * 0.98), accentMat);
    stripe.position.set(0, type === 'pickup' ? 0.92 : 1.0, 0);
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(width * 0.98, 0.16, 0.18), accentMat);
    bumper.position.set(0, 0.48, length / 2 - 0.04);
    group.add(body, cabin, stripe, bumper);
    if (type === 'pickup') {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(width * 0.9, 0.3, length * 0.4), paintMat);
      bed.position.set(0, 0.86, length * 0.29);
      group.add(bed);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wheel = new THREE.Mesh(this.wheelGeo, tireMat);
        wheel.position.set(sx * (width / 2 - 0.02), 0.34, sz * (length * 0.31));
        group.add(wheel);
      }
    }
    return group;
  }

  private removeMemberObjectMeshes(group: THREE.Group): void {
    group.removeFromParent();
    group.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Geteilte Geometrien/Materialien der Mitglieder nicht freigeben.
      if (mesh.geometry === this.memberBodyGeo || mesh.geometry === this.memberHeadGeo) return;
      if (mesh.geometry === this.memberCapGeo || mesh.geometry === this.memberBandGeo) return;
      if (mesh.geometry === this.memberGunGeo) return;
      mesh.geometry?.dispose();
    });
  }

  private removeMember(member: MemberRuntime): void {
    if (this.members.has(member.targetId)) {
      member.alive = false;
      member.target.alive = false;
      member.unregister();
      this.members.delete(member.targetId);
    }
    this.removeMemberObjectMeshes(member.mesh);
  }

  private removeCar(car: CarRuntime): void {
    if (this.cars.has(car.targetId)) {
      car.alive = false;
      car.unregister();
      this.cars.delete(car.targetId);
    }
    car.group.removeFromParent();
    car.group.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.geometry === this.wheelGeo) return;
      mesh.geometry?.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((mat) => mat.dispose());
      else material?.dispose();
    });
  }
}
