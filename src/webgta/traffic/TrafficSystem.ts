import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import { GRAPHICS_PRESETS, type GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { DamageInfo, DamageTarget, TargetRegistry } from '../player/targets';
import type { VfxSystem } from '../vfx/VfxSystem';
import type { RoadGraph } from '../world/roadGraph';
import { CarVisuals } from './carVisuals';
import { loadTrafficCarModels } from './carModelLoader';
import { LaneNavigator } from './laneNav';
import { PedestrianSim, type Pedestrian } from './pedestrianSim';
import { PedestrianVisuals } from './pedestrianVisuals';
import { CarSim, type NpcCar } from './trafficSim';
import { ConstructionVisuals, DriverLookVisuals } from './streetPropsVisuals';
import { TOW_BROKEN_RANGE } from './trafficLife';
import {
  TRAFFIC_CAR_KINDS,
  TRAFFIC_CAR_SPECS,
  TRAFFIC_PRESETS,
  type PlayerVehicleInfo,
  type TrafficCarKind,
  type TrafficEventSink,
  type TrafficPlayerBridge,
  type TrafficPresetConfig,
} from './trafficTypes';

export interface TrafficSystemOptions {
  scene: THREE.Scene;
  graph: RoadGraph;
  /** Für Reifenqualm, Funken, Explosionen, Blutnebel. */
  vfx?: VfxSystem | null;
  bus?: EventBus<WebGtaEvents> | null;
  preset?: GraphicsPresetName;
  /** Brücke zum Spielerauto (VehicleManager/ThirdPersonCamera). */
  player?: TrafficPlayerBridge | null;
  /** Kamera für LOD-Entscheidungen (sonst Fokusposition). */
  camera?: THREE.Camera | null;
  /** Optional: Ziel-Register des Spieler-/Waffen-Moduls (player.targets) für Treffer auf NPCs. */
  targets?: Pick<TargetRegistry, 'register' | 'unregister'> | null;
  seed?: number;
  /** Unfall des Spielerautos mit NPC-Auto (Polizei rufen bei zu schnell/gerammt). */
  onAccident?: (x: number, z: number, severe: boolean) => void;
}

/** Rückgabe beim Kavern eines NPC-Autos (für das Spieler-/Fahrzeug-Modul). */
export interface HijackedVehicleInfo {
  id: string;
  kind: TrafficCarKind;
  label: string;
  x: number;
  z: number;
  heading: number;
  health: number;
  maxHealth: number;
  /** Lackfarbe (Hex), z. B. für den Spieler-Rig. */
  color: number;
}

export interface TrafficDebugState {
  preset: GraphicsPresetName;
  maxCars: number;
  maxPeds: number;
  cars: number;
  peds: number;
  driving: number;
  fleeing: number;
  wrecks: number;
  broken: number;
  rush: boolean;
  densityMul: number;
  construction: string | null;
  busStops: number;
  pedsWalking: number;
  pedsFleeing: number;
  pedsDown: number;
  honks: number;
  nearCars: Array<{ id: string; kind: TrafficCarKind; x: number; z: number; speed: number; state: string; health: number }>;
}

/**
 * Zentrale Verkehrs- und Fußgänger-Verwaltung für Web GTA:
 * - eigene schlanke Meshes mit LOD (detailliert nah, InstancedMesh fern), feste Pools
 * - gestaffelte KI in CarSim/PedestrianSim, keine Graphsuche im Frame
 * - VFX über renderer.vfx, Events über core/events.ts
 * - Schnittstelle für Spielerauto (Kollision + Kavern), Waffen (Schaden) und Polizei (Zeugen, Panik)
 */
export class TrafficSystem implements TrafficEventSink {
  readonly root = new THREE.Group();
  readonly navigator: LaneNavigator;
  readonly cars: CarSim;
  readonly pedestrians: PedestrianSim;
  private readonly carVisuals = new CarVisuals();
  private readonly pedVisuals = new PedestrianVisuals();
  private readonly constructionVisuals = new ConstructionVisuals();
  private readonly driverVisuals = new DriverLookVisuals();
  private readonly vfx: VfxSystem | null;
  private readonly bus: EventBus<WebGtaEvents> | null;
  private readonly bridge: TrafficPlayerBridge | null;
  private readonly camera: THREE.Camera | null;
  private readonly targetRegistry: Pick<TargetRegistry, 'register' | 'unregister'> | null;
  private readonly carTargets: DamageTarget[] = [];
  private readonly pedTargets: DamageTarget[] = [];
  private readonly carTargetRegisteredId: string[] = [];
  private readonly carTargetSourceId: string[] = [];
  private readonly pedTargetRegistered: boolean[] = [];
  private inTargetDamage = false;
  private readonly unsubscribers: Array<() => void> = [];

  private preset: GraphicsPresetName;
  private cfg: TrafficPresetConfig;
  private time = 0;
  private focusX = 0;
  private focusZ = 0;
  private honkCount = 0;
  private busStopCount = 0;
  private eventCounter = 0;
  private fxTimer = 0;
  private fxTick = 0;
  private disposed = false;

  constructor(options: TrafficSystemOptions) {
    this.root.name = 'TrafficSystem';
    this.vfx = options.vfx ?? null;
    this.bus = options.bus ?? null;
    this.bridge = options.player ?? null;
    this.camera = options.camera ?? null;
    this.targetRegistry = options.targets ?? null;
    this.preset = options.preset ?? 'medium';
    this.cfg = TRAFFIC_PRESETS[this.preset];
    this.navigator = new LaneNavigator(options.graph);

    const seed = options.seed ?? 20261;
    this.cars = new CarSim(options.graph, this.navigator, seed, this);
    if (options.onAccident) this.cars.onPlayerAccident = options.onAccident;
    this.pedestrians = new PedestrianSim(seed + 17, this);
    // Preset-Grenze sofort anwenden (sonst gilt bis zum ersten Preset-Wechsel die Pool-Grenze 52/110).
    this.cars.setLimit(this.cfg.maxCars, this.focusX, this.focusZ);
    this.pedestrians.setLimit(this.cfg.maxPeds, this.focusX, this.focusZ);

    if (this.bridge) {
      this.cars.setPlayerDamageHandler((amount, x, z) => {
        this.bridge?.damagePlayerVehicle(amount, x, z);
      });
      const pos = this.bridge.getPlayerPosition();
      if (pos) {
        this.focusX = pos.x;
        this.focusZ = pos.z;
      }
    }

    this.root.add(this.carVisuals.root);
    this.root.add(this.pedVisuals.root);
    this.root.add(this.constructionVisuals.root);
    this.root.add(this.driverVisuals.root);
    options.scene.add(this.root);
    this.applyPresetVisuals();
    this.setupTargets();

    // Events: Schüsse und Explosionen lösen Panikwellen aus.
    if (this.bus) {
      this.unsubscribers.push(
        this.bus.on('onWeaponFire', ({ origin, silenced }) => {
          this.reportGunshot(origin.x, origin.z, silenced === true);
        }),
      );
      this.unsubscribers.push(
        this.bus.on('onVehicleExplode', ({ position }) => {
          this.panicWave(position.x, position.z, 30, 1.05);
          this.scareCars(position.x, position.z, 22, 0.7);
        }),
      );
    }
  }

  /** Lädt echte CC0-Fahrzeugmodelle für die NPC-Autos und ersetzt die Platzhalter-Geometrien. */
  async loadRealCarModels(): Promise<void> {
    const models = await loadTrafficCarModels(TRAFFIC_CAR_SPECS, TRAFFIC_CAR_KINDS);
    if (this.disposed) {
      for (const geo of Object.values(models)) {
        if (!geo) continue;
        geo.body.dispose();
        geo.glass.dispose();
        geo.dark.dispose();
        geo.wheels.dispose();
        geo.far.dispose();
      }
      return;
    }
    this.carVisuals.applyRealModels(models);
  }

  private applyPresetVisuals(): void {
    const detailed = this.preset !== 'low';
    this.carVisuals.setShadows(this.cfg.shadows);
    this.carVisuals.setDetail(detailed);
    this.carVisuals.setReflectionScale(GRAPHICS_PRESETS[this.preset].materialReflection);
    this.pedVisuals.setShadows(this.cfg.shadows);
    this.pedVisuals.setDetail(detailed);
  }

  // ------------------------------------------------------------------ Waffen-Ziele (optional)

  /** Registriert NPC-Autos und Fußgänger als Trefferziele im Ziel-Register des Spielers. */
  private setupTargets(): void {
    if (!this.targetRegistry) return;
    for (let i = 0; i < this.cars.cars.length; i += 1) {
      const car = this.cars.cars[i]!;
      this.carTargets.push({
        id: `npc-car:${car.id}`,
        kind: 'vehicle',
        health: car.health,
        maxHealth: car.maxHealth,
        alive: false,
        center: new THREE.Vector3(car.x, 0.75, car.z),
        radius: Math.max(car.spec.length * 0.45, 1.0),
        onDamage: (info: DamageInfo) => {
          if (!car.active || car.state === 'wreck') return;
          const dir = info.direction;
          this.cars.applyDamage(car, info.amount, true);
          if (car.active && car.state === 'breakout' && dir) {
            car.breakoutVx += dir.x * 3;
            car.breakoutVz += dir.z * 3;
          }
        },
      });
      // NPC-IDs werden je Spawn neu vergeben (Pool-Slot bleibt gleich) → Änderung erkennen.
      this.carTargetRegisteredId.push('');
      this.carTargetSourceId.push('');
    }
    for (let i = 0; i < this.pedestrians.peds.length; i += 1) {
      const ped = this.pedestrians.peds[i]!;
      const head = new THREE.Vector3(ped.x, 1.58, ped.z);
      this.pedTargets.push({
        id: `npc-ped:${ped.id}`,
        kind: 'npc',
        health: ped.health,
        maxHealth: ped.maxHealth,
        alive: false,
        center: new THREE.Vector3(ped.x, 1.0, ped.z),
        radius: 0.42,
        headCenter: head,
        headRadius: 0.2,
        onDamage: (info: DamageInfo) => {
          if (!ped.active || ped.state === 'down') return;
          const dir = info.direction;
          this.inTargetDamage = true;
          this.pedestrians.damagePedestrian(ped, info.amount, dir ? dir.x : 0, dir ? dir.z : 0, info.sourceId || 'weapon');
          this.inTargetDamage = false;
        },
      });
      this.pedTargetRegistered.push(false);
    }
  }

  /** Hält Ziel-Positionen, Gesundheit und Registrierung mit den Pools synchron (allokationsfrei). */
  private syncTargets(): void {
    const reg = this.targetRegistry;
    if (!reg) return;
    for (let i = 0; i < this.carTargets.length; i += 1) {
      const car = this.cars.cars[i]!;
      const target = this.carTargets[i]!;
      const want = car.active && car.state !== 'wreck';
      const sourceId = want ? car.id : '';
      if (this.carTargetSourceId[i] !== sourceId) {
        const prevId = this.carTargetRegisteredId[i]!;
        if (prevId) reg.unregister(prevId);
        this.carTargetSourceId[i] = sourceId;
        if (sourceId) {
          target.id = `npc-car:${sourceId}`;
          target.radius = Math.max(car.spec.length * 0.45, 1.0);
          target.health = car.health;
          target.maxHealth = car.maxHealth;
          target.alive = true;
          target.center.set(car.x, 0.75, car.z);
          this.carTargetRegisteredId[i] = target.id;
          reg.register(target);
        } else {
          this.carTargetRegisteredId[i] = '';
        }
        continue;
      }
      if (want) {
        target.health = car.health;
        target.maxHealth = car.maxHealth;
        target.alive = true;
        target.center.set(car.x, 0.75, car.z);
      }
    }
    for (let i = 0; i < this.pedTargets.length; i += 1) {
      const ped = this.pedestrians.peds[i]!;
      const target = this.pedTargets[i]!;
      const want = ped.active && ped.state !== 'down' && ped.state !== 'inside';
      if (want) {
        if (!this.pedTargetRegistered[i]) {
          this.pedTargetRegistered[i] = true;
          reg.register(target);
        }
        target.health = ped.health;
        target.maxHealth = ped.maxHealth;
        target.alive = true;
        target.center.set(ped.x, 1.0, ped.z);
        target.headCenter!.set(ped.x, 1.58, ped.z);
      } else if (this.pedTargetRegistered[i]) {
        this.pedTargetRegistered[i] = false;
        reg.unregister(target.id);
      }
    }
  }

  // ------------------------------------------------------------------ Preset

  setPreset(preset: GraphicsPresetName): void {
    if (this.disposed || preset === this.preset) return;
    this.preset = preset;
    this.cfg = TRAFFIC_PRESETS[preset];
    this.cars.setLimit(this.cfg.maxCars, this.focusX, this.focusZ);
    this.pedestrians.setLimit(this.cfg.maxPeds, this.focusX, this.focusZ);
    this.applyPresetVisuals();
  }

  get presetName(): GraphicsPresetName {
    return this.preset;
  }

  /** Straßennässe 0..1 aus dem Wetter an die Verkehrssimulation weitergeben. */
  setWeatherWetness(wetness: number): void {
    this.cars.setWeatherWetness(wetness);
  }

  /** Uhrzeit für Stoßzeiten (Stau) weitergeben. */
  setTimeOfDay(hours: number): void {
    this.cars.setTimeOfDay(hours);
  }

  /** Liegengebliebenes NPC-Auto in Reichweite? (fürs Abschleppen) */
  hasBrokenCarNear(x: number, z: number, range = TOW_BROKEN_RANGE): boolean {
    return this.cars.hasBrokenCarNear(x, z, range);
  }

  /** Liegengebliebenes NPC-Auto abschleppen (gibt Fahrzeuginfo + Prämie). */
  towBrokenVehicleNear(
    x: number,
    z: number,
    range = TOW_BROKEN_RANGE,
  ): { id: string; kind: TrafficCarKind; label: string; x: number; z: number; reward: number } | null {
    return this.cars.towBrokenVehicleNear(x, z, range);
  }

  // ------------------------------------------------------------------ Simulation (fester Schritt)

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    const safeDt = Math.min(0.05, Math.max(0.0001, dt));
    this.time += safeDt;
    const pos = this.bridge?.getPlayerPosition() ?? null;
    if (pos) {
      this.focusX = pos.x;
      this.focusZ = pos.z;
    }
    const player: PlayerVehicleInfo | null = this.bridge?.getPlayerVehicle() ?? null;
    this.cars.update(safeDt, this.time, this.focusX, this.focusZ, this.cfg, player, pos, this.pedestrians.peds);
    this.pedestrians.update(safeDt, this.focusX, this.focusZ, this.cfg, this.cars.cars, player, pos);
    // pos enthält optional crouching (Spieler duckt sich = leiser).
  }

  // ------------------------------------------------------------------ Darstellung & VFX

  update(dt: number): void {
    if (this.disposed) return;
    const safeDt = Math.min(0.08, Math.max(0.0001, dt));
    const camX = this.camera ? this.camera.position.x : this.focusX;
    const camZ = this.camera ? this.camera.position.z : this.focusZ;
    this.carVisuals.update(this.cars.cars, camX, camZ, this.cfg.carFarLod);
    this.pedVisuals.update(this.pedestrians.peds, this.focusX, this.focusZ, this.cfg.pedDrawDistance);
    const site = this.cars.activeConstruction;
    this.constructionVisuals.update(site ? site.id : null, this.time, camX, camZ, this.preset === 'low' ? 130 : 185);
    this.driverVisuals.update(this.cars.cars, this.time, camX, camZ, this.preset === 'low' ? 55 : 85);
    this.syncTargets();
    this.updateVfx(safeDt);
  }

  private updateVfx(dt: number): void {
    const vfx = this.vfx;
    if (!vfx) return;
    this.fxTimer -= dt;
    if (this.fxTimer > 0) return;
    this.fxTimer = 0.075;
    this.fxTick += 1;
    const camX = this.camera ? this.camera.position.x : this.focusX;
    const camZ = this.camera ? this.camera.position.z : this.focusZ;
    for (const car of this.cars.cars) {
      if (!car.active) continue;
      const dx = car.x - camX;
      const dz = car.z - camZ;
      if (dx * dx + dz * dz > 130 * 130) continue;
      const fx = Math.sin(car.heading);
      const fz = Math.cos(car.heading);
      if (car.state === 'wreck') {
        // Brennendes Wrack: Flammen + dunkler Rauch.
        vfx.spawnFire({ x: car.x + fx * car.spec.length * 0.2, y: 0.65, z: car.z + fz * car.spec.length * 0.2 }, { count: 2, size: 1.5, life: 0.7, speed: 0.7 });
        vfx.spawnSmoke(
          { x: car.x, y: 1.3, z: car.z },
          { count: 1, size: 2.1, life: 2.6, rise: 2.2, speed: 0.9, brightness: 0.15, color: [0.3, 0.3, 0.32] },
        );
        continue;
      }
      const frac = car.health / car.maxHealth;
      if (frac < 0.5) {
        // Motorqualm bei Schaden.
        const heavy = frac < 0.25;
        vfx.spawnSmoke(
          { x: car.x + fx * car.spec.length * 0.4, y: car.spec.height * 0.72, z: car.z + fz * car.spec.length * 0.4 },
          { count: 1, size: heavy ? 1.6 : 1.0, life: heavy ? 1.6 : 1.1, rise: 1.3, speed: 0.4, brightness: heavy ? 0.22 : 0.4, color: [0.32, 0.32, 0.34] },
        );
        if (heavy && (this.fxTick + car.slot) % 11 === 0) {
          vfx.spawnFire(
            { x: car.x + fx * car.spec.length * 0.42, y: car.spec.height * 0.55, z: car.z + fz * car.spec.length * 0.42 },
            { count: 1, size: 0.7, life: 0.4 },
          );
        }
        if (heavy && (this.fxTick + car.slot) % 7 === 0) {
          vfx.spawnSpark(
            { x: car.x + fx * car.spec.length * 0.4, y: car.spec.height * 0.6, z: car.z + fz * car.spec.length * 0.4 },
            { count: 3, speed: 3.5, life: 0.28 },
          );
        }
      }
      if (car.state === 'broken' && (this.fxTick + car.slot) % 9 === 0) {
        // Liegengebliebener Wagen: leichter Qualm aus der Motorhaube.
        vfx.spawnSmoke(
          { x: car.x + fx * car.spec.length * 0.4, y: car.spec.height * 0.7, z: car.z + fz * car.spec.length * 0.4 },
          { count: 1, size: 0.9, life: 1.3, rise: 1.1, speed: 0.35, brightness: 0.35, color: [0.32, 0.32, 0.34] },
        );
      }
      if (car.state === 'breakout' && car.speed > 3.5) {
        // Reifenqualm beim Ausbrechen.
        vfx.spawnTireSmoke(
          { x: car.x - fx * car.spec.length * 0.32, y: 0.28, z: car.z - fz * car.spec.length * 0.32 },
          Math.min(1, car.speed / 12),
        );
      }
      if (car.honkTimer > 0.2) {
        // Kleiner Staub-/Auspuffpuff beim Hupen (visuelles Feedback).
        vfx.spawnSmoke(
          { x: car.x - fx * car.spec.length * 0.45, y: 0.35, z: car.z - fz * car.spec.length * 0.45 },
          { count: 1, size: 0.5, life: 0.6, rise: 0.6, speed: 0.3, brightness: 0.35 },
        );
      }
    }
  }

  // ------------------------------------------------------------------ TrafficEventSink

  carCollision(x: number, z: number, strength: number): void {
    this.vfx?.spawnSpark({ x, y: 0.6, z }, { count: Math.min(14, 5 + Math.round(strength * 1.2)), speed: 5 + strength, life: 0.4 });
    if (strength > 5) {
      this.vfx?.spawnSmoke({ x, y: 0.6, z }, { count: 2, size: 1.0, life: 0.9, rise: 0.9, speed: 1.0, brightness: 0.35 });
    }
  }

  carDamage(carId: string, health: number, maxHealth: number, amount: number, x: number, z: number): void {
    this.bus?.emit('onVehicleDamage', { vehicleId: carId, health, maxHealth, amount });
    void x;
    void z;
  }

  carExplode(carId: string, x: number, z: number): void {
    this.vfx?.spawnExplosion({ x, y: 0.4, z });
    this.bus?.emit('onVehicleExplode', { vehicleId: carId, position: { x, y: 0.4, z } });
  }

  carHonk(x: number, z: number): void {
    this.honkCount += 1;
    // Fußgänger in Hup-Reichweite erschrecken sich (v8.0).
    this.pedestrians.onHonk(x, z);
  }

  busStop(carId: string, stopId: string, x: number, z: number, alighted: number, boarded: number): void {
    this.busStopCount += 1;
    // Wartende Fußgänger an der Haltestelle einsteigen lassen (verschwinden aus der Simulation).
    for (let i = 0; i < boarded; i += 1) {
      if (!this.pedestrians.boardAt(x, z, 7)) break;
    }
    void carId;
    void stopId;
    void alighted;
  }

  pedHit(pedId: string, x: number, z: number, dirX: number, dirZ: number, severe: boolean, amount: number): void {
    // Blutnebel über den vorhandenen Partikel-Pool.
    this.vfx?.spawnSmoke(
      { x: x - dirX * 0.2, y: 1.1, z: z - dirZ * 0.2 },
      { count: severe ? 3 : 2, size: 0.7, life: 0.55, rise: 0.15, speed: 0.7, brightness: 0.75, color: [0.32, 0.018, 0.018] },
    );
    if (severe) {
      this.vfx?.spawnSmoke(
        { x, y: 0.25, z },
        { count: 2, size: 1.0, life: 1.4, rise: 0.05, speed: 0.5, brightness: 0.5, color: [0.24, 0.012, 0.012] },
      );
    }
    // Treffer über das Ziel-Register (Waffen) senden onDamage bereits selbst.
    if (this.inTargetDamage) return;
    const ped = this.pedestrians.findPed(pedId);
    this.bus?.emit('onDamage', {
      targetId: pedId,
      targetKind: 'npc',
      amount,
      health: ped ? ped.health : 0,
      sourceId: 'traffic',
      position: { x, y: 1.0, z },
    });
  }

  // ------------------------------------------------------------------ Panik / Sirenen / Schüsse

  /** Panikwelle nur für Fußgänger. */
  panicWave(x: number, z: number, radius: number, strength = 1): void {
    if (this.disposed) return;
    this.pedestrians.panicWave(x, z, radius, strength);
  }

  private scareCars(x: number, z: number, radius: number, chance: number): void {
    this.eventCounter += 1;
    this.cars.forEachCarNear(x, z, radius, (car) => {
      if (car.state !== 'drive') return;
      const roll = ((car.slot * 13 + this.eventCounter * 7) % 100) / 100;
      if (roll < chance) {
        car.state = 'flee';
        car.fleeTimer = 3.5 + (car.slot % 3);
        if (car.honkCooldown <= 0) {
          car.honkCooldown = 2;
          car.honkTimer = 0.4;
          this.carHonk(car.x, car.z);
        }
      }
    });
  }

  /** Schuss in der Nähe (wird automatisch über onWeaponFire aufgerufen). Schalldämpfer: kleiner Radius, keine Zeugenmeldung. */
  reportGunshot(x: number, z: number, silenced = false): void {
    if (this.disposed) return;
    this.panicWave(x, z, silenced ? 14 : 46, silenced ? 0.4 : 1.0);
    // Zeugen in Sichtweite rufen die Polizei, andere filmen (v8.0). Mit Schalldämpfer hört es kaum jemand.
    if (!silenced) this.pedestrians.crimeAt(x, z);
    this.scareCars(x, z, silenced ? 8 : 36, silenced ? 0.2 : 0.55);
  }

  /** Sirene/Polizei in der Nähe: Fußgänger geraten in Panik. */
  reportSiren(x: number, z: number, radius = 70): void {
    if (this.disposed) return;
    this.panicWave(x, z, radius, 0.75);
  }

  // ------------------------------------------------------------------ Schnittstellen (Waffen, Spieler, Polizei)

  /** Bus: Fußgänger nahe der Haltestelle einsteigen lassen (Person verlässt die Simulation). */
  boardPedestrianNear(x: number, z: number, radius: number): string | null {
    return this.pedestrians.boardAt(x, z, radius);
  }

  getPedestrianAt(x: number, z: number, radius: number): { id: string; x: number; z: number; state: string } | null {
    const ped = this.pedestrians.findPedAt(x, z, radius);
    if (!ped) return null;
    return { id: ped.id, x: ped.x, z: ped.z, state: ped.state };
  }

  /** Schaden an einem Fußgänger (Waffen, Explosionen). */
  damagePedestrian(id: string, amount: number, dirX: number, dirZ: number, sourceId = 'weapon'): boolean {
    const ped = this.pedestrians.findPed(id);
    if (!ped) return false;
    this.pedestrians.damagePedestrian(ped, amount, dirX, dirZ, sourceId);
    return true;
  }

  /** Schaden am nächsten Fußgänger in der Nähe eines Punktes. */
  damagePedestrianAt(
    x: number,
    z: number,
    radius: number,
    amount: number,
    dirX: number,
    dirZ: number,
    sourceId = 'weapon',
  ): string | null {
    const ped = this.pedestrians.findPedAt(x, z, radius);
    if (!ped) return null;
    this.pedestrians.damagePedestrian(ped, amount, dirX, dirZ, sourceId);
    return ped.id;
  }

  /** Für die spätere Polizei: Anzahl aufrecht/handlungsfähiger Zeugen im Umkreis. */
  getWitnessCount(x: number, z: number, radius: number): number {
    let count = 0;
    this.pedestrians.forEachPedNear(x, z, radius, (ped) => {
      if (ped.state !== 'down') count += 1;
    });
    return count;
  }

  forEachPedestrianNear(x: number, z: number, radius: number, visit: (ped: Pedestrian, dist: number) => void): void {
    this.pedestrians.forEachPedNear(x, z, radius, visit);
  }

  getVehicleAt(x: number, z: number, radius: number): { id: string; kind: TrafficCarKind; x: number; z: number; health: number; state: string } | null {
    const car = this.cars.findNearestCar(x, z, radius);
    if (!car) return null;
    return { id: car.id, kind: car.kind, x: car.x, z: car.z, health: car.health, state: car.state };
  }

  /** Schaden an einem NPC-Auto (Waffen, Explosionen). Kann Ausbrechen/Flucht auslösen. */
  damageVehicle(id: string, amount: number, dirX = 0, dirZ = 0): boolean {
    const car = this.cars.findCar(id);
    if (!car) return false;
    this.cars.applyDamage(car, amount, true);
    if (car.active && car.state === 'breakout' && (dirX !== 0 || dirZ !== 0)) {
      car.breakoutVx += dirX * 3;
      car.breakoutVz += dirZ * 3;
    }
    return true;
  }

  damageVehicleAt(x: number, z: number, radius: number, amount: number): string | null {
    const car = this.cars.findNearestCar(x, z, radius);
    if (!car) return null;
    this.cars.applyDamage(car, amount, true);
    return car.id;
  }

  /** Explosionsdruckwelle auf NPC-Autos und Fußgänger (z. B. Spielerauto explodiert). */
  blast(x: number, z: number, radius: number, damage: number): void {
    if (this.disposed) return;
    this.cars.forEachCarNear(x, z, radius, (car, dist) => {
      const falloff = Math.max(0.2, 1 - dist / radius);
      const dx = car.x - x;
      const dz = car.z - z;
      const len = Math.hypot(dx, dz) || 1;
      this.cars.applyDamage(car, damage * falloff, true);
      if (car.state === 'breakout' || car.state === 'drive') {
        this.scareCars(x, z, radius, 0.4);
      }
      if (car.active && car.state === 'breakout') {
        car.breakoutVx += (dx / len) * 6 * falloff;
        car.breakoutVz += (dz / len) * 6 * falloff;
      }
    });
    this.pedestrians.forEachPedNear(x, z, radius * 0.8, (ped) => {
      if (ped.state === 'down') return;
      const dx = ped.x - x;
      const dz = ped.z - z;
      this.pedestrians.damagePedestrian(ped, 40, dx, dz, 'explosion');
    });
  }

  /**
   * Kapertaste/Interaktion: nächstes NPC-Auto in Reichweite aus dem Verkehr nehmen und
   * die Fahrzeugdaten zurückgeben, damit das Spieler-/Fahrzeug-Modul es übernehmen kann.
   */
  hijackNearestVehicle(x: number, z: number, range = 4.5): HijackedVehicleInfo | null {
    if (this.disposed) return null;
    const car = this.cars.findNearestCar(x, z, range);
    if (!car) return null;
    const info: HijackedVehicleInfo = {
      id: car.id,
      kind: car.kind,
      label: car.spec.label,
      x: car.x,
      z: car.z,
      heading: car.heading,
      health: car.health,
      maxHealth: car.maxHealth,
      color: car.spec.colors[car.colorIndex % car.spec.colors.length] ?? 0x888888,
    };
    this.cars.releaseCar(car);
    return info;
  }

  getCarList(): readonly NpcCar[] {
    return this.cars.cars;
  }

  // ------------------------------------------------------------------ Debug / Dispose

  getDebugState(): TrafficDebugState {
    let driving = 0;
    let fleeing = 0;
    let wrecks = 0;
    let broken = 0;
    const nearCars: TrafficDebugState['nearCars'] = [];
    for (const car of this.cars.cars) {
      if (!car.active) continue;
      if (car.state === 'drive' || car.state === 'breakout') driving += 1;
      else if (car.state === 'flee') fleeing += 1;
      else if (car.state === 'wreck') wrecks += 1;
      else if (car.state === 'broken') broken += 1;
    }
    for (const car of this.cars.cars) {
      if (!car.active) continue;
      nearCars.push({
        id: car.id,
        kind: car.kind,
        x: Math.round(car.x * 10) / 10,
        z: Math.round(car.z * 10) / 10,
        speed: Math.round(car.speed * 10) / 10,
        state: car.state,
        health: Math.round(car.health),
      });
      if (nearCars.length >= 8) break;
    }
    let pedsWalking = 0;
    let pedsFleeing = 0;
    let pedsDown = 0;
    for (const ped of this.pedestrians.peds) {
      if (!ped.active) continue;
      if (ped.state === 'walk' || ped.state === 'return') pedsWalking += 1;
      else if (ped.state === 'flee') pedsFleeing += 1;
      else if (ped.state === 'down') pedsDown += 1;
    }
    return {
      preset: this.preset,
      maxCars: this.cfg.maxCars,
      maxPeds: this.cfg.maxPeds,
      cars: this.cars.activeCars,
      peds: this.pedestrians.activePeds,
      driving,
      fleeing,
      wrecks,
      broken,
      rush: this.cars.rushInfo.rush,
      densityMul: this.cars.rushInfo.densityMul,
      construction: this.cars.activeConstruction ? this.cars.activeConstruction.id : null,
      busStops: this.busStopCount,
      pedsWalking,
      pedsFleeing,
      pedsDown,
      honks: this.honkCount,
      nearCars,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers.length = 0;
    if (this.targetRegistry) {
      for (let i = 0; i < this.carTargets.length; i += 1) {
        const registeredId = this.carTargetRegisteredId[i]!;
        if (registeredId) this.targetRegistry.unregister(registeredId);
      }
      for (let i = 0; i < this.pedTargets.length; i += 1) {
        if (this.pedTargetRegistered[i]) this.targetRegistry.unregister(this.pedTargets[i]!.id);
      }
    }
    this.carVisuals.dispose();
    this.pedVisuals.dispose();
    this.constructionVisuals.dispose();
    this.driverVisuals.dispose();
    this.root.removeFromParent();
    this.root.clear();
  }
}
