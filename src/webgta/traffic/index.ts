/**
 * Web-GTA Verkehr & Fußgänger (NPCs).
 *
 * Registrierung (main.ts):
 *   const traffic = new TrafficSystem({ scene, graph: world.graph, vfx: renderer.vfx, bus, preset, camera: renderer.camera, player: bridge });
 *   loop.fixedUpdate: traffic.fixedUpdate(dt);
 *   loop.update:      traffic.update(dt);
 *   Preset-Wechsel:   traffic.setPreset(name);
 *   cleanup:          traffic.dispose();
 *
 * Wichtige Schnittstellen:
 *   traffic.hijackNearestVehicle(x, z, range)      → NPC-Auto kavern (Daten für VehicleManager, Auto verschwindet aus dem Verkehr)
 *   traffic.getVehicleAt(x, z, range) / damageVehicle(id, amount, dirX, dirZ)
 *   traffic.getPedestrianAt(x, z, radius) / damagePedestrian(id, amount, dirX, dirZ, sourceId)
 *   traffic.damagePedestrianAt(x, z, radius, amount, dirX, dirZ, sourceId)
 *   traffic.reportGunshot(x, z) / reportSiren(x, z, radius) / panicWave(x, z, radius, strength)
 *   traffic.blast(x, z, radius, damage)            → Explosionsdruckwelle auf NPCs
 *   traffic.getWitnessCount(x, z, radius) / forEachPedestrianNear(x, z, radius, cb) → Polizei/Zeugen
 *   traffic.getDebugState()
 *
 * Events (core/events.ts): hört onWeaponFire und onVehicleExplode; sendet onVehicleDamage,
 * onVehicleExplode und onDamage (targetKind 'npc') für NPCs.
 */
export { TrafficSystem } from './TrafficSystem';
export type { HijackedVehicleInfo, TrafficDebugState, TrafficSystemOptions } from './TrafficSystem';
export { TRAFFIC_PRESETS, TRAFFIC_CAR_SPECS, TRAFFIC_CAR_KINDS, PED_LOOKS } from './trafficTypes';
export type {
  PlayerVehicleInfo,
  TrafficCarKind,
  TrafficCarSpec,
  TrafficPlayerBridge,
  TrafficPresetConfig,
  TrafficEventSink,
  PedLook,
} from './trafficTypes';
export type { NpcCar, CarState } from './trafficSim';
export {
  BUS_STOPS,
  CONSTRUCTION_SITES,
  activeConstructionSite,
  evadeDecision,
  rushHourInfo,
} from './trafficLife';
export type { Pedestrian, PedState } from './pedestrianSim';
