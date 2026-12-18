import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import test from 'node:test';
import * as THREE from 'three';
import { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import { getRoadGraph } from '../world/roadGraph';
import { ChaseTarget } from './ChaseTarget';
import type { MissionSystem as MissionSystemType } from './MissionSystem';

// MissionSystem importiert missions.css; im Node-Test wird CSS als leeres Modul geladen.
(nodeModule as unknown as {
  registerHooks?: (hooks: {
    load: (
      url: string,
      context: unknown,
      nextLoad: (url: string, context: unknown) => unknown,
    ) => unknown;
  }) => void;
}).registerHooks?.({
  load(url, context, nextLoad) {
    if (url.endsWith('.css')) return { format: 'module', source: 'export default {};', shortCircuit: true };
    return nextLoad(url, context);
  },
});
const { MissionSystem } = (await import('./MissionSystem')) as unknown as {
  MissionSystem: typeof MissionSystemType;
};
import {
  MISSION_DEFS,
  SHADOW_DEST_X,
  SHADOW_DEST_Z,
  SHADOW_ROUTE_FROM_X,
  SHADOW_ROUTE_FROM_Z,
  SHADOW_TARGET_COLOR,
  SHADOW_TARGET_SPEED,
  SHADOW_TARGET_START_X,
  SHADOW_TARGET_START_YAW,
  SHADOW_TARGET_START_Z,
  SHADOW_TARGET_SPEC_ID,
} from './types';

// Fahrzeug-Rigs erzeugen Canvas-Texturen; im Node-Test genügt ein kleiner Canvas-Ersatz.
if (typeof (globalThis as { document?: unknown }).document === 'undefined') {
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: () => {},
        fillRect: () => {},
        strokeRect: () => {},
        fillText: () => {},
        measureText: () => ({ width: 10 }),
      }),
    }),
  };
}

interface StubVehicle {
  id: string;
  physics: {
    specId: string;
    spec: { id: string; maxHealth: number };
    x: number;
    z: number;
    heading: number;
    speed: number;
    health: number;
    destroyed: boolean;
    reset(x: number, z: number, heading: number): void;
  };
  rig: {
    setBodyColor(color: number): void;
    root: { position: { set(x: number, y: number, z: number): void }; rotation: { y: number }; visible: boolean };
  };
}

function createHarness(): {
  missions: MissionSystemType;
  press(action: string): void;
  vehicles: {
    vehicles: StubVehicle[];
    active: StubVehicle | null;
    blockExit: boolean;
    spawnVehicle(specId: string, x: number, z: number, heading: number): StubVehicle;
    enterVehicle(entry: StubVehicle): boolean;
    exitVehicle(): boolean;
  };
  player: { controller: { position: { x: number; y: number; z: number } } };
  bus: EventBus<WebGtaEvents>;
  setBlocked(value: boolean): void;
} {
  const scene = new THREE.Scene();
  const bus = new EventBus<WebGtaEvents>();
  const pressed = new Set<string>();
  const input = { wasPressed: (action: string) => pressed.has(action) };
  const graph = getRoadGraph();
  const world = {
    graph,
    getGroundHeight: () => 0.16,
    colliders: { queryCircle: () => [] as unknown[] },
  };
  const player = {
    onFoot: true,
    controller: {
      position: { x: 0, y: 0.16, z: 0 },
      dead: false,
      cash: 0,
      teleport(x: number, y: number, z: number): void {
        this.position.x = x;
        this.position.y = y;
        this.position.z = z;
      },
      respawn(): void {},
      addCash(amount: number): void {
        this.cash += amount;
      },
    },
    camera: { setYaw: () => {} },
    setOnFoot: (value: boolean): void => {
      player.onFoot = value;
    },
  };
  const vehicles = {
    vehicles: [] as StubVehicle[],
    active: null as StubVehicle | null,
    blockExit: false,
    spawnVehicle(specId: string, x: number, z: number, heading: number): StubVehicle {
      const physics: StubVehicle['physics'] = {
        specId,
        spec: { id: specId, maxHealth: 100 },
        x,
        z,
        heading,
        speed: 0,
        health: 100,
        destroyed: false,
        reset(nx: number, nz: number, nh: number): void {
          this.x = nx;
          this.z = nz;
          this.heading = nh;
          this.health = 100;
          this.destroyed = false;
          this.speed = 0;
        },
      };
      const entry: StubVehicle = {
        id: `${specId}_${vehicles.vehicles.length}`,
        physics,
        rig: {
          setBodyColor: () => {},
          root: { position: { set: () => {} }, rotation: { y: 0 }, visible: false },
        },
      };
      vehicles.vehicles.push(entry);
      return entry;
    },
    enterVehicle(entry: StubVehicle): boolean {
      if (entry.physics.destroyed) return false;
      vehicles.active = entry;
      return true;
    },
    exitVehicle(): boolean {
      if (!vehicles.active) return false;
      if (vehicles.blockExit) return false;
      vehicles.active = null;
      return true;
    },
  };
  const wanted = {
    heat: 0,
    level: 0,
    time: 0,
    cooldownAt: 0,
    addHeat(amount: number): void {
      this.heat += amount;
      this.level = this.heat >= 25 ? 2 : this.heat >= 10 ? 1 : 0;
    },
    load(state: { heat?: number }): void {
      if (state.heat !== undefined) this.heat = state.heat;
      this.level = this.heat >= 25 ? 2 : this.heat >= 10 ? 1 : 0;
    },
    reset(): void {
      this.heat = 0;
      this.level = 0;
    },
  };
  const police = { wantedSystem: wanted };
  const missionsState = {
    completed: [] as string[],
    failed: [] as string[],
    active: null as string | null,
    checkpointIndex: 0,
    timeLeftSec: 0,
    packageCondition: 100,
  };
  const save = {
    state: { missions: missionsState },
    updateMissions(patch: Partial<typeof missionsState>): void {
      Object.assign(missionsState, patch);
    },
    save(): void {},
  };
  let blocked = false;
  const missions = new MissionSystem({
    scene,
    bus,
    input,
    world,
    player,
    vehicles,
    police,
    save,
    ui: { setMissionTarget: () => {}, clearMissionTarget: () => {} },
    random: () => 1,
    isInteractionBlocked: () => blocked,
  } as unknown as ConstructorParameters<typeof MissionSystemType>[0]);
  return {
    missions,
    press: (action: string) => pressed.add(action),
    vehicles,
    player,
    bus,
    setBlocked: (value: boolean) => {
      blocked = value;
    },
  };
}

test('Heisse Ware: Neustart spawnt keinen zweiten Vipera RS am Startort', () => {
  const h = createHarness();
  assert.equal(h.missions.startMission('heist'), true);
  const heistCarId = h.missions.getDebugState().heistCarId;
  assert.ok(heistCarId);
  const car = h.vehicles.vehicles.find((entry) => entry.id === heistCarId)!;
  h.vehicles.enterVehicle(car);

  // Vipera RS explodiert → Mission fehlgeschlagen, Retry-Fenster offen.
  car.physics.destroyed = true;
  h.missions.fixedUpdate(1 / 60);
  assert.equal(h.missions.getDebugState().statuses.heist, 'failed');
  assert.equal(h.missions.getDebugState().retryMissionId, 'heist');
  const vipersBefore = h.vehicles.vehicles.filter((entry) => entry.physics.specId === 'viperaRS').length;

  // E = Neustart am Startpunkt.
  h.press('interact');
  h.missions.update(1 / 60);
  assert.equal(h.missions.getDebugState().activeId, 'heist');
  assert.equal(
    h.vehicles.vehicles.filter((entry) => entry.physics.specId === 'viperaRS').length,
    vipersBefore,
    'kein zweiter Vipera RS',
  );
  assert.equal(h.missions.getDebugState().heistCarId, heistCarId, 'derselbe Wagen wird zurückgesetzt');
  assert.equal(car.physics.destroyed, false, 'Vipera RS ist für den Neustart wieder fahrbereit');
});

test('Missions-Neustart per E wird blockiert, solange ein Laden-Panel offen ist', () => {
  const h = createHarness();
  assert.equal(h.missions.startMission('heist'), true);
  const car = h.vehicles.vehicles.find((entry) => entry.id === h.missions.getDebugState().heistCarId)!;
  h.vehicles.enterVehicle(car);
  car.physics.destroyed = true;
  h.missions.fixedUpdate(1 / 60);
  assert.equal(h.missions.getDebugState().retryMissionId, 'heist');

  h.setBlocked(true);
  h.press('interact');
  h.missions.update(1 / 60);
  assert.equal(h.missions.getDebugState().activeId, null, 'Laden-Taste löst keinen Mission-Start aus');
  assert.equal(h.missions.getDebugState().retryMissionId, 'heist', 'Retry-Fenster bleibt offen');

  h.setBlocked(false);
  h.missions.update(1 / 60);
  assert.equal(h.missions.getDebugState().activeId, 'heist', 'ohne Blockade startet der Neustart');
});

test('Missions-Neustart koppelt das Auto auch bei blockiertem Aussteigen ab', () => {
  const h = createHarness();
  assert.equal(h.missions.startMission('delivery'), true);
  const car = h.vehicles.active!;
  // Auto liegt weit weg und ist schwer beschädigt → Mission scheitert.
  car.physics.x = 400;
  car.physics.z = 400;
  car.physics.health = 10;
  h.missions.fixedUpdate(1 / 60);
  assert.equal(h.missions.getDebugState().statuses.delivery, 'failed');

  // Aussteigen nicht möglich (z. B. in einer Ecke eingeklemmt).
  h.vehicles.blockExit = true;
  h.press('interact');
  h.missions.update(1 / 60);
  assert.equal(h.missions.getDebugState().activeId, 'delivery');
  assert.notEqual(h.vehicles.active, car, 'altes Auto ist nicht mehr das aktive Fahrzeug');
  const start = h.missions.getDebugState().starts.delivery;
  assert.ok(h.vehicles.active);
  assert.ok(Math.hypot(h.vehicles.active.physics.x - start.x, h.vehicles.active.physics.z - start.z) < 2);

  // Der erste Checkpoint zählt wieder (Mission misst das neue Auto, nicht das alte).
  const cp = MISSION_DEFS.delivery.checkpoints[0]!;
  h.vehicles.active.physics.x = cp.x;
  h.vehicles.active.physics.z = cp.z;
  h.missions.fixedUpdate(1 / 60);
  assert.equal(h.missions.getDebugState().checkpointIndex, 1);
});

test('Heisse Ware: Explosion eines anderen Autos beendet die Mission nicht', () => {
  const h = createHarness();
  assert.equal(h.missions.startMission('heist'), true);
  h.bus.emit('onVehicleExplode', { vehicleId: 'kestrel240_99', position: { x: 0, y: 0, z: 0 } });
  assert.equal(h.missions.getDebugState().activeId, 'heist', 'fremdes Auto zählt nicht');
  const heistCarId = h.missions.getDebugState().heistCarId;
  assert.ok(heistCarId);
  h.bus.emit('onVehicleExplode', { vehicleId: heistCarId, position: { x: 0, y: 0, z: 0 } });
  assert.equal(h.missions.getDebugState().activeId, null);
  assert.equal(h.missions.getDebugState().statuses.heist, 'failed');
});

test('Schattenfahrt: Freifahren des Zielwagens heilt keinen Ramm-Schaden', () => {
  const scene = new THREE.Scene();
  const target = new ChaseTarget({
    scene,
    graph: getRoadGraph(),
    x: SHADOW_TARGET_START_X,
    z: SHADOW_TARGET_START_Z,
    yaw: SHADOW_TARGET_START_YAW,
    routeFromX: SHADOW_ROUTE_FROM_X,
    routeFromZ: SHADOW_ROUTE_FROM_Z,
    destX: SHADOW_DEST_X,
    destZ: SHADOW_DEST_Z,
    speed: SHADOW_TARGET_SPEED,
    specId: SHADOW_TARGET_SPEC_ID,
    color: SHADOW_TARGET_COLOR,
  });
  target.reset();
  const internals = target as unknown as {
    physics: { health: number; spec: { maxHealth: number } };
    stuckTimer: number;
  };
  internals.physics.health = 40;
  internals.stuckTimer = 0.01;
  // Zielwagen steht (Speed 0 bei Gas) → Festfahr-Recovery setzt in der Nähe des Ziels neu auf.
  for (let i = 0; i < 80; i += 1) target.fixedUpdate(0.05, 1000, 1000, 0, false);
  assert.equal(internals.physics.health, 40, 'HP bleibt nach dem Freifahren erhalten');
  assert.ok(internals.physics.health < internals.physics.spec.maxHealth);
  target.dispose();
});
