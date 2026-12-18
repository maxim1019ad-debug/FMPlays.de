import * as THREE from 'three';
import { enableBloom } from '../gfx/Materials';
import { VehicleRig } from '../vehicle/VehicleRig';
import { VehicleTemplateCache } from '../vehicle/VehicleAssets';
import { TRAIN_CAR_SPEC_ID, TRAIN_CAR_SPACING } from './trainConfig';
import { getVehicleSpec } from '../vehicle/vehicleData';
import { defaultTuning } from '../vehicle/tuning';
import { createTrainRoute, routePoint, TRAIN_TRACK_Y, type TrainRoute, type TrainStation } from './trainRoute';
import { TrainSim } from './trainSim';

export interface TrainSystemOptions {
  scene: THREE.Scene;
  preset?: 'low' | 'medium' | 'high' | 'ultra';
}

export interface TrainBoardPrompt {
  text: string;
  station: TrainStation;
}

const STATION_SIDE = 3.1;

function buildTrackGeometry(route: TrainRoute): { rails: THREE.BufferGeometry; ties: THREE.BufferGeometry } {
  const segments = 480;
  const railPos: number[] = [];
  const railIdx: number[] = [];
  const tiePos: number[] = [];
  const tieIdx: number[] = [];
  const railHalf = 0.72;
  const railW = 0.075;
  const tieEvery = 3;
  let v = 0;
  let tv = 0;
  let prev = routePoint(route, 0);
  for (let i = 1; i <= segments; i += 1) {
    const s1 = (i / segments) * route.length;
    const cur = routePoint(route, i === segments ? 0 : s1);
    const dx = cur.x - prev.x;
    const dz = cur.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dz / len;
    const nz = -dx / len;
    // Zwei Schienen als flache Bänder.
    for (const side of [-1, 1]) {
      const cx = side * railHalf;
      const ax = prev.x + nx * (cx - railW);
      const az = prev.z + nz * (cx - railW);
      const bx = prev.x + nx * (cx + railW);
      const bz = prev.z + nz * (cx + railW);
      const cx1 = cur.x + nx * (cx - railW);
      const cz1 = cur.z + nz * (cx - railW);
      const dx1 = cur.x + nx * (cx + railW);
      const dz1 = cur.z + nz * (cx + railW);
      const y = TRAIN_TRACK_Y;
      railPos.push(ax, y, az, bx, y, bz, dx1, y, dz1, cx1, y, cz1);
      railIdx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      v += 4;
    }
    // Schwellen (dünne Querbalken).
    if (i % tieEvery === 0) {
      const tx = dx / len;
      const tz = dz / len;
      const halfT = 0.14;
      const halfW = 1.28;
      const y = TRAIN_TRACK_Y - 0.03;
      const corners: Array<[number, number]> = [
        [cur.x - tx * halfT - nx * halfW, cur.z - tz * halfT - nz * halfW],
        [cur.x - tx * halfT + nx * halfW, cur.z - tz * halfT + nz * halfW],
        [cur.x + tx * halfT + nx * halfW, cur.z + tz * halfT + nz * halfW],
        [cur.x + tx * halfT - nx * halfW, cur.z + tz * halfT - nz * halfW],
      ];
      for (const [px, pz] of corners) tiePos.push(px, y, pz);
      tieIdx.push(tv, tv + 1, tv + 2, tv, tv + 2, tv + 3);
      tv += 4;
    }
    prev = cur;
  }
  const make = (positions: number[], indices: number[]): THREE.BufferGeometry => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  };
  return { rails: make(railPos, railIdx), ties: make(tiePos, tieIdx) };
}

function makeStationSign(name: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0b2740';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#ffd24a';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#f2f7ff';
    ctx.font = '800 46px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 256, 68, 480);
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath();
    ctx.arc(44, 64, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b2740';
    ctx.font = '900 34px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('U', 44, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * U-Bahn-System: Rundkurs auf neuer Schiene außerhalb der Ringautobahn,
 * vier Stationen, zwei Wagen (CC0-GLB subway-car.glb). Der Spieler kann an
 * Stationen ein-/aussteigen und mitfahren. Grafiken sind gebündelt (wenige Draw Calls),
 * der Zug nutzt LOD des VehicleRig.
 */
export class TrainSystem {
  readonly sim: TrainSim;
  readonly route: TrainRoute;
  readonly root = new THREE.Group();

  private readonly scene: THREE.Scene;
  private readonly templates: VehicleTemplateCache;
  private readonly rigs: VehicleRig[] = [];
  private readonly stationSigns: THREE.Texture[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly carOffsets = [0, -TRAIN_CAR_SPACING];
  private readonly focusPos = { x: 0, z: 0, heading: 0 };
  private riding = false;
  private disposed = false;
  private lowDetail = false;

  constructor(options: TrainSystemOptions) {
    this.scene = options.scene;
    this.templates = new VehicleTemplateCache();
    this.lowDetail = options.preset === 'low';
    this.root.name = 'TrainSystem';
    this.route = createTrainRoute();
    this.sim = new TrainSim(this.route);
    options.scene.add(this.root);
    this.buildTrack();
    this.buildStations();
    this.buildTrain();
    this.syncTrainRigs(0);
  }

  private buildTrack(): void {
    const { rails, ties } = buildTrackGeometry(this.route);
    this.geometries.push(rails, ties);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x6d757d, roughness: 0.4, metalness: 0.85, envMapIntensity: 1.2 });
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.92, metalness: 0.05 });
    this.materials.push(railMat, tieMat);
    const railMesh = new THREE.Mesh(rails, railMat);
    railMesh.name = 'TrainRails';
    railMesh.receiveShadow = false;
    this.root.add(railMesh);
    if (!this.lowDetail) {
      const tieMesh = new THREE.Mesh(ties, tieMat);
      tieMesh.name = 'TrainTies';
      this.root.add(tieMesh);
    }
  }

  private buildStations(): void {
    const platformMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.85, metalness: 0.1 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1f6f8f, roughness: 0.5, metalness: 0.35 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.5, metalness: 0.7 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, roughness: 0.6, metalness: 0.1 });
    this.materials.push(platformMat, roofMat, postMat, stripeMat);
    const platformGeo = this.track(new THREE.BoxGeometry(12.5, 0.34, 3.4));
    const stripeGeo = this.track(new THREE.BoxGeometry(12.5, 0.035, 0.3));
    const postGeo = this.track(new THREE.BoxGeometry(0.16, 2.8, 0.16));
    const roofGeo = this.track(new THREE.BoxGeometry(13, 0.16, 3.8));
    const signGeo = this.track(new THREE.PlaneGeometry(3.6, 0.9));

    for (const station of this.route.stations) {
      const p = routePoint(this.route, station.s);
      const group = new THREE.Group();
      group.name = `TrainStation_${station.id}`;
      // Plattform liegt auf der Stadtseite (Richtung Weltmitte).
      const toCenterX = -station.x;
      const toCenterZ = -station.z;
      const len = Math.hypot(toCenterX, toCenterZ) || 1;
      const ix = (toCenterX / len) * STATION_SIDE;
      const iz = (toCenterZ / len) * STATION_SIDE;
      group.position.set(station.x + ix, 0.02, station.z + iz);
      group.rotation.y = p.heading;

      const platform = new THREE.Mesh(platformGeo, platformMat);
      platform.position.y = 0.17;
      platform.receiveShadow = true;
      group.add(platform);
      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      stripe.position.set(0, 0.36, -1.35);
      group.add(stripe);
      for (const [px, pz] of [
        [-5.4, -1.2],
        [5.4, -1.2],
        [-5.4, 1.2],
        [5.4, 1.2],
      ] as Array<[number, number]>) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(px, 1.7, pz);
        group.add(post);
      }
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = 3.15;
      roof.castShadow = false;
      group.add(roof);

      const signTex = makeStationSign(station.name);
      this.stationSigns.push(signTex);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide, toneMapped: false });
      this.materials.push(signMat);
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(0, 2.55, -1.35);
      group.add(sign);
      // Haltestellen-Licht (klein, günstig).
      const lampMat = new THREE.MeshStandardMaterial({
        color: 0xfff1c8,
        emissive: new THREE.Color(0xffe1a0),
        emissiveIntensity: 1.8,
        roughness: 0.4,
      });
      this.materials.push(lampMat);
      const lamp = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.6, 0.08, 0.3)), lampMat);
      lamp.position.set(0, 3.04, 0);
      enableBloom(lamp);
      group.add(lamp);
      this.root.add(group);
    }
  }

  private track<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }

  private buildTrain(): void {
    const spec = getVehicleSpec(TRAIN_CAR_SPEC_ID);
    for (let i = 0; i < this.carOffsets.length; i += 1) {
      const rig = new VehicleRig(spec);
      rig.root.position.set(0, 0, 0);
      this.scene.add(rig.root);
      this.rigs.push(rig);
      if (spec.glb) {
        void this.templates.load(spec.glb, spec).then((template) => {
          if (!template || this.disposed) return;
          rig.applyTemplate(template);
          rig.applyTuning(defaultTuning());
        });
      }
    }
  }

  private syncTrainRigs(dt: number): void {
    const state = {
      vLong: this.sim.speed,
      speed: this.sim.speed,
      steer: 0,
      accel: 0,
      braking: false,
      handbrake: false,
      nitroActive: false,
      indicator: 0 as const,
      healthFrac: 1,
      lightbarOn: false,
      engineOn: true,
      doorsOpen: false,
    };
    for (let i = 0; i < this.rigs.length; i += 1) {
      const rig = this.rigs[i]!;
      const s = this.sim.s - (i === 0 ? 0 : TRAIN_CAR_SPACING);
      const p = routePoint(this.route, s);
      rig.root.position.set(p.x, TRAIN_TRACK_Y, p.z);
      rig.root.rotation.y = p.heading;
      rig.setInteriorView(false);
      rig.setSpotEnabled(false);
      rig.updateVisual(dt, state);
      const dx = p.x - this.focusPos.x;
      const dz = p.z - this.focusPos.z;
      rig.setLod(dx * dx + dz * dz > 120 * 120);
    }
  }

  /** Fokuspunkt für LOD (Kamera oder Spieler). */
  setFocus(x: number, z: number): void {
    this.focusPos.x = x;
    this.focusPos.z = z;
  }

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    this.sim.update(dt);
  }

  update(dt: number): void {
    if (this.disposed) return;
    this.syncTrainRigs(dt);
  }

  /** Ankunft/Abfahrt-Ereignisse für Meldungen abholen. */
  takeEvents(): ReturnType<TrainSim['takeEvents']> {
    return this.sim.takeEvents();
  }

  /** Hinweis zum Einsteigen, wenn der Spieler an einer Station mit offenen Türen steht. */
  getBoardPrompt(px: number, pz: number): TrainBoardPrompt | null {
    if (this.riding) return null;
    const station = this.sim.boardableStation(px, pz);
    if (!station) return null;
    return { text: `F: U-Bahn einsteigen (${station.name})`, station };
  }

  board(): boolean {
    if (this.riding) return false;
    if (!this.sim.canExitAtStation()) return false;
    this.riding = true;
    return true;
  }

  get isRiding(): boolean {
    return this.riding;
  }

  /** Aussteigen nur an einer Station mit offenen Türen. */
  canExit(): boolean {
    return this.riding && this.sim.canExitAtStation();
  }

  exitAtStation(): { x: number; z: number; yaw: number } | null {
    if (!this.canExit()) return null;
    const station = this.sim.currentStation();
    if (!station) return null;
    const len = Math.hypot(station.x, station.z) || 1;
    const ix = (-station.x / len) * STATION_SIDE;
    const iz = (-station.z / len) * STATION_SIDE;
    const p = routePoint(this.route, station.s);
    this.riding = false;
    return { x: station.x + ix, z: station.z + iz, yaw: p.heading };
  }

  /** Position des Spielers im Zug (hinterer Wagen, Mitte) für Kamera/HUD/Polizei. */
  getRiderPose(): { x: number; z: number; heading: number } {
    const s = this.sim.s - TRAIN_CAR_SPACING - 2;
    const p = routePoint(this.route, s);
    return { x: p.x, z: p.z, heading: p.heading };
  }

  /** Kamerapose beim Mitfahren: leicht erhöht hinter dem Zug, Blick nach vorn. */
  getRideCamera(): { px: number; py: number; pz: number; tx: number; ty: number; tz: number } {
    const back = routePoint(this.route, this.sim.s - TRAIN_CAR_SPACING - 18);
    const front = routePoint(this.route, this.sim.s + 6);
    return {
      px: back.x,
      py: 10.5,
      pz: back.z,
      tx: front.x,
      ty: 2.2,
      tz: front.z,
    };
  }

  getDebugState(): {
    riding: boolean;
    s: number;
    speed: number;
    doorsOpen: boolean;
    dwell: number;
    stationIndex: number;
    stationName: string;
    nextStationName: string;
    nextStationDistance: number;
    routeLength: number;
    carX: number;
    carZ: number;
    carHeading: number;
    boardable: boolean;
    stations: Array<{ name: string; x: number; z: number; s: number }>;
  } {
    const p = routePoint(this.route, this.sim.s);
    const debug = this.sim.getDebugState();
    return {
      riding: this.riding,
      s: debug.s,
      speed: debug.speed,
      doorsOpen: debug.doorsOpen,
      dwell: debug.dwell,
      stationIndex: debug.stationIndex,
      stationName: debug.stationName,
      nextStationName: debug.nextStationName,
      nextStationDistance: debug.nextStationDistance,
      routeLength: debug.routeLength,
      carX: Math.round(p.x * 10) / 10,
      carZ: Math.round(p.z * 10) / 10,
      carHeading: p.heading,
      boardable: this.sim.boardableStation(p.x, p.z) !== null,
      stations: this.route.stations.map((st) => ({ name: st.name, x: st.x, z: st.z, s: Math.round(st.s * 10) / 10 })),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const rig of this.rigs) rig.dispose();
    this.rigs.length = 0;
    this.root.removeFromParent();
    this.root.clear();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.stationSigns) tex.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.stationSigns.length = 0;
  }
}
