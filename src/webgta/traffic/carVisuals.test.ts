import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { CarVisuals } from './carVisuals';
import { TRAFFIC_CAR_KINDS, TRAFFIC_CAR_SPECS, type TrafficCarKind } from './trafficTypes';
import type { NpcCar } from './trafficSim';

function fakeCar(slot: number, kind: TrafficCarKind, x: number, z: number, colorIndex: number): NpcCar {
  const spec = TRAFFIC_CAR_SPECS[kind];
  return {
    active: true,
    slot,
    id: `npc-${slot}`,
    kind,
    spec,
    colorIndex,
    health: spec.maxHealth,
    maxHealth: spec.maxHealth,
    x,
    z,
    heading: 0,
    speed: 5,
    wheelSpin: 1.2,
    soot: 0,
  } as unknown as NpcCar;
}

function visibleMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const result: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    let visible = obj.visible;
    let parent = obj.parent;
    while (visible && parent) {
      visible = parent.visible;
      parent = parent.parent;
    }
    if (visible) result.push(obj);
  });
  return result;
}

test('CarVisuals bündelt nahe und ferne Autos zu wenigen Draw Calls', () => {
  const visuals = new CarVisuals();
  const cars: NpcCar[] = [];
  let slot = 0;
  // Je Art 2 Autos nah (Radius 82 m) und 1 Auto fern.
  for (const kind of TRAFFIC_CAR_KINDS) {
    for (let i = 0; i < 2; i += 1) {
      cars.push(fakeCar(slot, kind, 2 + (slot % 24) * 3, 1, slot % 3));
      slot += 1;
    }
    cars.push(fakeCar(slot, kind, 300 + slot, 300, 0));
    slot += 1;
  }

  visuals.update(cars, 0, 0, 82);
  const visible = visibleMeshes(visuals.root);
  // Pro Art: Körper, Glas, dunkle Teile, Räder, Scheinwerfer, Rücklichter, Fahrer-Silhouette
  // (+Taxischild nah) plus je Art ein fernes InstancedMesh. Alle Arten bleiben gebündelt:
  // höchstens 13×8 + 1 = 105 statt 26×13 = 338 Einzel-Meshes.
  const kindCount = TRAFFIC_CAR_KINDS.length;
  // Pro Art: 8 InstancedMeshes (Körper, Glas, dunkle Teile, Räder, Licht, Rücklicht, Bremse, Fahrer)
  // plus 1 fernes LOD-Mesh; Taxi hat ein zusätzliches Schild.
  // Zwei Arten mit Dachschild (taxi und taxiSign) haben je ein eigenes Schild-Mesh.
  assert.ok(visible.length <= kindCount * 8 + 2, `sichtbare Meshes: ${visible.length}`);
  assert.equal(visible.length, kindCount * 7 + 1 + kindCount + 1);
  // Jede Autoart hat eine Fahrer-Silhouette (2 nahe Autos = 2 Instanzen).
  const driver = visuals.root.getObjectByName('NpcDriver_sedan') as THREE.InstancedMesh;
  assert.ok(driver);
  assert.equal(driver.count, 2);

  // Ferne LOD-Meshes werfen keine Schatten (kein eigener Shadow-Draw-Call).
  visuals.setShadows(true);
  const farMeshes: THREE.InstancedMesh[] = [];
  visuals.root.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh && obj.name.startsWith('FarCars_')) farMeshes.push(obj);
  });
  assert.equal(farMeshes.length, TRAFFIC_CAR_KINDS.length);
  for (const mesh of farMeshes) {
    assert.equal(mesh.castShadow, false, `${mesh.name} castShadow`);
    assert.equal(mesh.visible, true);
  }

  // Nah-Meshes werfen bei Schatten weiter Schatten.
  const nearBody = visible.find((mesh) => mesh.name === 'NpcBody_sedan') as THREE.InstancedMesh | undefined;
  assert.ok(nearBody);
  assert.equal(nearBody.castShadow, true);

  // Farben je Instanz bleiben erhalten (Lackfarbe pro Auto).
  const colorA = new THREE.Color();
  const colorB = new THREE.Color();
  nearBody.getColorAt(0, colorA);
  nearBody.getColorAt(1, colorB);
  assert.notDeepEqual(colorA.toArray(), colorB.toArray());

  // Räder sind eigene Instanzen (4 pro Auto) und drehen sich mit wheelSpin.
  const wheels = visuals.root.getObjectByName('NpcWheels_sedan') as THREE.InstancedMesh;
  assert.equal(wheels.count, 8);
  const m1 = new THREE.Matrix4();
  const m2 = new THREE.Matrix4();
  wheels.getMatrixAt(0, m1);
  cars[0]!.wheelSpin = 2.4;
  visuals.update(cars, 0, 0, 82);
  wheels.getMatrixAt(0, m2);
  assert.ok(!m1.equals(m2));

  // Kein Wachstum der Objektliste über mehrere Updates.
  const childCount = visuals.root.children.length;
  for (let i = 0; i < 5; i += 1) visuals.update(cars, 0, 0, 82);
  assert.equal(visuals.root.children.length, childCount);

  visuals.dispose();
});
