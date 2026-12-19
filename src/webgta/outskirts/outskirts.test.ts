import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GRAVEL_TRACK,
  HUT,
  MOUNTAIN_ROAD,
  OUTSKIRTS_RAMPS,
  TUNNEL,
  VIEWPOINTS,
  isInOutskirtsTunnel,
  mountainRidgeHeight,
  outskirtsGroundHeight,
  outskirtsSurfaceAt,
  photoMotifAt,
} from './mountainPlan';
import { POIS, STUNT_RAMPS, getGroundHeight, getRampHeight, isOnRoad } from '../world/cityPlan';
import { getMinimapData } from '../world/minimapData';
import { getRoadGraph } from '../world/roadGraph';
import { planRoute } from '../nav/routePlan';
import { computeStealth } from '../police/response';
import { IDLE_INPUT, VehiclePhysics } from '../vehicle/VehiclePhysics';
import { getVehicleSpec } from '../vehicle/vehicleData';

test('Bergtunnel: Erkennung, Geometrie, zwei Richtungen und Verstecken vor der Polizei', () => {
  assert.equal(isInOutskirtsTunnel(865, TUNNEL.z), true, 'Mitte des Tunnels erkannt');
  assert.equal(isInOutskirtsTunnel(TUNNEL.x0 + 2, TUNNEL.z + 1), true, 'Westportal im Tunnel');
  assert.equal(isInOutskirtsTunnel(TUNNEL.x1 - 2, TUNNEL.z - 1), true, 'Ostportal im Tunnel');
  assert.equal(isInOutskirtsTunnel(865, TUNNEL.z + 9), false, 'neben dem Tunnel nicht im Tunnel');
  assert.equal(isInOutskirtsTunnel(700, TUNNEL.z), false, 'Stadt nicht im Tunnel');
  assert.equal(isInOutskirtsTunnel(Number.NaN, TUNNEL.z), false, 'ungültige Werte');

  // Tunnel liegt wirklich unter dem Berg und hat genug Breite für beide Richtungen.
  assert.ok(TUNNEL.halfWidth * 2 >= 10, 'Tunnel ist zweispurig breit');
  assert.ok(mountainRidgeHeight((TUNNEL.x0 + TUNNEL.x1) / 2, TUNNEL.z) > TUNNEL.wallHeight + 10, 'Berg über dem Tunnel');
  assert.equal(outskirtsGroundHeight(865, TUNNEL.z), 0, 'Tunnelboden flach');
  assert.equal(getGroundHeight(865, TUNNEL.z), 0, 'Stadt-Höhenfunktion nutzt Tunnel');
  assert.equal(getGroundHeight(865, TUNNEL.z + 8) > 1, true, 'neben dem Tunnel Berggelände');

  // Fahndung: im Tunnel unsichtbar, Fahndung sinkt (computeStealth).
  const stealth = computeStealth({
    crouching: false,
    inCover: false,
    inBuilding: false,
    inTunnel: isInOutskirtsTunnel(865, TUNNEL.z),
    onRoof: false,
    night: 0,
    darkSpot: false,
    disguiseSec: 0,
    vehicleSwitchSec: 0,
    inVehicle: false,
  });
  assert.equal(stealth.hiddenFromGround, true, 'im Tunnel vor Bodeneinheiten versteckt');
  assert.equal(stealth.heliMultiplier, 0, 'auch vor dem Heli versteckt');
  assert.deepEqual(stealth.reasons, ['Tunnel']);

  // Straßengraph: Tunnelkante in beide Richtungen befahrbar.
  const graph = getRoadGraph();
  const tunnelEdge = graph.edgeById.get('outskirts:bergtunnel');
  assert.ok(tunnelEdge, 'Tunnelkante im Straßengraph');
  assert.equal(tunnelEdge!.from, 'n_720_-160');
  assert.equal(tunnelEdge!.to, 'b0');
  assert.ok(tunnelEdge!.lanesForward.length >= 1 && tunnelEdge!.lanesBackward.length >= 1, 'beide Fahrtrichtungen');
  assert.ok(tunnelEdge!.lanesForward[0]!.waypoints.length === 3);
  assert.ok(tunnelEdge!.lanesBackward[0]!.dir.x < 0, 'Rückrichtung zeigt nach Westen');
});

test('Bergstraße: Serpentinen, Steigung, Gelände und Höhen über der Stadt', () => {
  assert.ok(MOUNTAIN_ROAD.length >= 12, 'viele Kurven/Abschnitte');
  let climb = 0;
  let maxGrade = 0;
  let steepSections = 0;
  for (let i = 0; i < MOUNTAIN_ROAD.length - 1; i += 1) {
    const a = MOUNTAIN_ROAD[i]!;
    const b = MOUNTAIN_ROAD[i + 1]!;
    assert.ok(b.y > a.y, `Abschnitt ${i} steigt an`);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const grade = (b.y - a.y) / len;
    assert.ok(grade <= 0.14, `Abschnitt ${i} ist nicht zu steil (${grade.toFixed(3)})`);
    if (grade >= 0.04) steepSections += 1;
    if (grade > maxGrade) maxGrade = grade;
    climb += b.y - a.y;
  }
  assert.ok(climb >= 25, 'spürbare Steigung bis zu den Aussichtspunkten');
  assert.ok(steepSections >= 6, 'mehrere steile Abschnitte');
  assert.ok(maxGrade >= 0.05, 'echte Steigung vorhanden');

  // Gelände folgt der Bergstraße.
  const a = MOUNTAIN_ROAD[10]!;
  const b = MOUNTAIN_ROAD[11]!;
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  assert.ok(Math.abs(outskirtsGroundHeight(mx, mz) - ((a.y + b.y) / 2 + 0.02)) < 0.06, 'Straßenhöhe auf der Bergstraße');
  assert.equal(outskirtsSurfaceAt(mx, mz), 'asphalt', 'Bergstraße ist Asphalt');
  assert.equal(isOnRoad(mx, mz), true, 'Bergstraße zählt als Straße');

  // Zwei Aussichtspunkte über der Stadt mit Bank, Fernglas und Foto-Motiv.
  assert.equal(VIEWPOINTS.length, 2);
  for (const vp of VIEWPOINTS) {
    assert.ok(vp.y >= 25, `${vp.id}: hoch über der Stadt`);
    assert.ok(vp.x < 830, `${vp.id}: am Westhang mit Blick auf die Stadt`);
    assert.ok(vp.photoMotif.length > 5, `${vp.id}: Foto-Motiv`);
    assert.ok(Math.hypot(vp.benchX - vp.x, vp.benchZ - vp.z) < 9, `${vp.id}: Bank nah`);
    assert.ok(Math.hypot(vp.binocularX - vp.x, vp.binocularZ - vp.z) < 9, `${vp.id}: Fernglas nah`);
    assert.ok(Math.abs(outskirtsGroundHeight(vp.x, vp.z) - vp.y) < 0.01, `${vp.id}: Plattformhöhe`);
    assert.equal(photoMotifAt(vp.x, vp.z), vp.photoMotif, `${vp.id}: Foto-Motiv erkannt`);
  }
  assert.equal(photoMotifAt(0, 0), null, 'kein Foto-Motiv in der Innenstadt');
});

test('Schotterpiste: Gelände, Sprünge, Hütte und Route durch den Tunnel', () => {
  assert.ok(GRAVEL_TRACK.length >= 10);
  const trackRamps = OUTSKIRTS_RAMPS;
  assert.ok(trackRamps.length >= 2, 'mehrere Sprünge');
  for (const ramp of trackRamps) {
    assert.ok(STUNT_RAMPS.some((r) => r.id === ramp.id), `${ramp.id}: Rampe im Stunt-Rampen-System`);
    const center = getRampHeight(ramp.x, ramp.z);
    assert.ok(center !== null && center > 0.4, `${ramp.id}: Rampe hat Höhe`);
    assert.equal(outskirtsSurfaceAt(ramp.x, ramp.z), 'gravel', `${ramp.id}: liegt auf der Schotterpiste`);
  }
  const end = GRAVEL_TRACK[GRAVEL_TRACK.length - 1]!;
  assert.ok(Math.hypot(end.x - HUT.x, end.z - HUT.z) < 30, 'Piste endet an der Hütte');
  assert.ok(Math.hypot(HUT.x - 865, HUT.z - TUNNEL.z) > 150, 'Hütte liegt im Gelände abseits der Stadt');
  assert.ok(POIS.some((p) => p.id === 'blockhuette-am-berg'), 'Hütte als Ziel auf der Karte');
  assert.ok(POIS.some((p) => p.id === 'bergtunnel'), 'Tunnel als Ort auf der Karte');
  const map = getMinimapData();
  assert.ok(map.roads.some((r) => r.style === 'tunnel'), 'Tunnel auf Minimap/Handy-Karte');
  assert.ok(map.roads.some((r) => r.style === 'mountain'), 'Bergstraße auf Minimap/Handy-Karte');
  assert.ok(map.landmarks.some((l) => l.kind === 'viewpoint'), 'Aussichtspunkt auf der Karte');
  assert.ok(map.landmarks.some((l) => l.kind === 'hut'), 'Hütte auf der Karte');

  // Route von der Innenstadt zu einem Aussichtspunkt führt durch den Tunnel (Kante 720 → 975, z = -160).
  const route = planRoute({ x: 0, z: -160 }, { x: VIEWPOINTS[0]!.x, z: VIEWPOINTS[0]!.z });
  assert.ok(route.points.length >= 3);
  const usesTunnelEdge = route.points.some((p) => Math.abs(p.x - 975) < 0.5 && Math.abs(p.z - TUNNEL.z) < 0.5);
  assert.ok(usesTunnelEdge, 'Route nutzt die Tunnelkante bis b0');
  let crossesTunnel = false;
  for (let i = 0; i < route.points.length - 1; i += 1) {
    const p = route.points[i]!;
    const q = route.points[i + 1]!;
    if (Math.abs(p.z - TUNNEL.z) > 0.5 || Math.abs(q.z - TUNNEL.z) > 0.5) continue;
    if (Math.min(p.x, q.x) < (TUNNEL.x0 + TUNNEL.x1) / 2 && Math.max(p.x, q.x) > (TUNNEL.x0 + TUNNEL.x1) / 2) {
      crossesTunnel = true;
    }
  }
  assert.ok(crossesTunnel, 'Route verläuft durch die Tunnelmitte');

  // Route zur Hütte: Tunnel + Schotterpiste.
  const hutRoute = planRoute({ x: 0, z: -160 }, { x: HUT.x, z: HUT.z });
  assert.ok(hutRoute.points.some((p) => Math.abs(p.x - 975) < 0.5 && Math.abs(p.z - TUNNEL.z) < 0.5), 'Hütten-Route durch den Tunnel');
  assert.ok(hutRoute.distanceM > 1000, 'Route ist plausibel lang');
});

test('Fahrzeuge sind auf Steigung langsamer', () => {
  const spec = getVehicleSpec('kestrel240');
  const input = { ...IDLE_INPUT, throttle: 1 };
  const steps = 360;
  const dt = 1 / 60;
  const flat = new VehiclePhysics(spec);
  flat.reset(0, 0, 0);
  const uphill = new VehiclePhysics(spec);
  uphill.reset(0, 0, 0);
  const downhill = new VehiclePhysics(spec);
  downhill.reset(0, 0, 0);
  const upGround = (_x: number, z: number): number => z * 0.12;
  const downGround = (_x: number, z: number): number => -z * 0.12;
  for (let i = 0; i < steps; i += 1) {
    flat.step(dt, input, [], {});
    uphill.step(dt, input, [], { groundHeight: upGround });
    downhill.step(dt, input, [], { groundHeight: downGround });
  }
  assert.ok(flat.speed > 10, 'Fahrzeug fährt auf flacher Straße');
  assert.ok(uphill.slope > 0.1, 'Steigung erkannt');
  assert.ok(uphill.speed < flat.speed * 0.92, `bergauf deutlich langsamer (${uphill.speed.toFixed(1)} statt ${flat.speed.toFixed(1)} m/s)`);
  assert.ok(uphill.groundOffset > 2, 'Fahrzeug folgt der Geländehöhe');
  assert.ok(downhill.speed >= flat.speed * 0.98, 'bergab mindestens so schnell wie flach');
});
