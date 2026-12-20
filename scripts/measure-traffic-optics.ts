/**
 * Misst Draw Calls und Dreiecke der Verkehrs-Optik (Autos + Fußgänger) ohne Renderer.
 * Aufruf: node --import tsx scripts/measure-traffic-optics.ts
 * Szenario: je Fahrzeugart 1 nahes und 1 fernes Auto, dazu 24 Fußgänger.
 */
import * as THREE from 'three';
import { CarVisuals } from '../src/webgta/traffic/carVisuals';
import { PedestrianVisuals } from '../src/webgta/traffic/pedestrianVisuals';
import { TRAFFIC_CAR_KINDS, TRAFFIC_CAR_SPECS, type TrafficCarKind } from '../src/webgta/traffic/trafficTypes';
import type { NpcCar } from '../src/webgta/traffic/trafficSim';
import type { Pedestrian } from '../src/webgta/traffic/pedestrianSim';

function visibleMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    let visible = obj.visible;
    let p: THREE.Object3D | null = obj.parent;
    while (visible && p) {
      visible = p.visible;
      p = p.parent;
    }
    if (visible) out.push(obj);
  });
  return out;
}

function triCount(geo: THREE.BufferGeometry): number {
  const index = geo.getIndex();
  if (index) return index.count / 3;
  const pos = geo.getAttribute('position');
  return pos ? pos.count / 3 : 0;
}

function stats(root: THREE.Object3D, filter?: (name: string) => boolean): { calls: number; tris: number } {
  let calls = 0;
  let tris = 0;
  for (const mesh of visibleMeshes(root)) {
    if (filter && !filter(mesh.name)) continue;
    calls += 1;
    const inst = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
    tris += triCount(mesh.geometry) * inst;
  }
  return { calls, tris: Math.round(tris) };
}

function fakeCar(slot: number, kind: TrafficCarKind, x: number, z: number): NpcCar {
  const spec = TRAFFIC_CAR_SPECS[kind];
  return {
    active: true,
    slot,
    id: `npc-${slot}`,
    kind,
    spec,
    colorIndex: slot % spec.colors.length,
    health: spec.maxHealth,
    maxHealth: spec.maxHealth,
    x,
    z,
    heading: 0,
    speed: 5,
    wheelSpin: 0.4,
    soot: 0,
    braking: false,
  } as unknown as NpcCar;
}

function fakePed(slot: number, x: number, z: number): Pedestrian {
  return {
    active: true,
    slot,
    id: `ped-${slot}`,
    x,
    z,
    heading: 0.3,
    speed: 1.2,
    state: 'walk',
    phase: slot * 0.4,
    lookIndex: slot % 10,
    lookSerial: 1,
    sizeMul: slot % 9 === 0 ? 0.62 : 1,
    pose: 'none',
    hasBike: false,
    hasStroller: false,
    hasDog: false,
  } as unknown as Pedestrian;
}

function measureCars(label: string, detail: 'low' | 'high'): void {
  const visuals = new CarVisuals();
  (visuals as unknown as { setDetail?: (d: boolean) => void }).setDetail?.(detail === 'high');
  const cars: NpcCar[] = [];
  let slot = 0;
  for (const kind of TRAFFIC_CAR_KINDS) {
    cars.push(fakeCar(slot, kind, 5 + (slot % 13) * 5, Math.floor(slot / 13) * 6));
    slot += 1;
  }
  visuals.update(cars, 0, 0, 80);
  const near = stats(visuals.root, (n) => !n.startsWith('FarCars_'));
  const kind = TRAFFIC_CAR_SPECS.sedan;
  // einzelnes nahes Auto (Summe aller Nah-Teile eines Sedans)
  let perNearTris = 0;
  let perNearCalls = 0;
  for (const mesh of visibleMeshes(visuals.root)) {
    if (!(mesh instanceof THREE.InstancedMesh)) continue;
    if (!mesh.name.endsWith('_sedan') || mesh.name.startsWith('FarCars_')) continue;
    perNearCalls += 1;
    perNearTris += triCount(mesh.geometry) * (mesh.name.startsWith('NpcWheels_') ? 4 : 1);
  }
  void kind;
  const nearKinds = TRAFFIC_CAR_KINDS.length;
  const farTris = (() => {
    let t = 0;
    visuals.root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh && o.name.startsWith('FarCars_')) t += triCount(o.geometry);
    });
    return Math.round(t / nearKinds);
  })();
  console.log(`[${label} ${detail}] Nah-Instanzen (${nearKinds} Arten, 1 Auto je Art): calls=${near.calls}, tris=${near.tris}`);
  console.log(`[${label} ${detail}] Pro nahem Sedan: calls=${perNearCalls}, tris=${Math.round(perNearTris)}; fernes Auto: tris=${farTris}`);
  visuals.dispose();
}

function measurePeds(label: string, detail: 'low' | 'high'): void {
  const visuals = new PedestrianVisuals();
  (visuals as unknown as { setDetail?: (d: boolean) => void }).setDetail?.(detail === 'high');
  const peds: Pedestrian[] = [];
  for (let i = 0; i < 24; i += 1) peds.push(fakePed(i, (i % 8) * 1.5, Math.floor(i / 8) * 1.5));
  visuals.update(peds, 0, 0, 80);
  const s = stats(visuals.root);
  console.log(`[${label} ${detail}] 24 Fußgänger: calls=${s.calls}, tris=${s.tris} (${Math.round(s.tris / 24)} je Person)`);
  visuals.dispose();
}

for (const detail of ['low', 'high'] as const) {
  measureCars('Autos', detail);
  measurePeds('Peds', detail);
}
void THREE;
