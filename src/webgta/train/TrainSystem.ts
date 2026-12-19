import * as THREE from 'three';
import { enableBloom } from '../gfx/Materials';
import { VehicleRig } from '../vehicle/VehicleRig';
import { VehicleTemplateCache } from '../vehicle/VehicleAssets';
import { TRAIN_CAR_SPEC_ID, TRAIN_CAR_SPACING } from './trainConfig';
import { getVehicleSpec } from '../vehicle/vehicleData';
import { defaultTuning } from '../vehicle/tuning';
import {
  routePoint,
  stationPlatformOffset,
  TRAIN_TRACK_Y,
  type TrainLineDef,
  type TrainLineId,
  type TrainRoute,
  type TrainStation,
} from './trainRoute';
import { TrainNetwork, type BoardableTrain, type RoofFall, type RoofPose } from './trainNetwork';
import type { LineServiceEvent } from './trainService';

export interface TrainSystemOptions {
  scene: THREE.Scene;
  preset?: 'low' | 'medium' | 'high' | 'ultra';
}

export interface TrainBoardPrompt {
  text: string;
  station: TrainStation;
  lineId: TrainLineId;
  direction: 1 | -1;
}

const STATION_BOARD_UPDATE_SEC = 0.5;
const PERSON_COLORS = [0xd65a4a, 0x4a7fd6, 0x53a86b, 0xd6a64a, 0x9a6bd6, 0xcfd6de];

function mod(value: number, length: number): number {
  return ((value % length) + length) % length;
}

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

function makeStationSign(lineId: string, color: string, name: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0b2740';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#f2f7ff';
    ctx.font = '800 42px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 276, 68, 420);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(54, 64, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b2740';
    ctx.font = '900 30px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(lineId, 54, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

interface StationBoard {
  lineId: TrainLineId;
  stationIndex: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  texture: THREE.CanvasTexture;
  lastKey: string;
}

function drawStationBoard(board: StationBoard, title: string, color: string, rows: string[]): void {
  const ctx = board.ctx;
  if (!ctx) return;
  const c = board.canvas;
  ctx.fillStyle = '#07131f';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
  ctx.fillStyle = color;
  ctx.fillRect(18, 22, 74, 44);
  ctx.fillStyle = '#07131f';
  ctx.font = '900 28px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(board.lineId, 55, 45);
  ctx.fillStyle = '#f2f7ff';
  ctx.font = '800 28px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(title.toUpperCase(), 106, 45, c.width - 124);
  ctx.font = '700 25px "Segoe UI", system-ui, sans-serif';
  rows.forEach((row, i) => {
    ctx.fillStyle = i === 0 ? '#ffe27a' : '#bfe9ff';
    ctx.fillText(row, 24, 108 + i * 62, c.width - 48);
  });
}

/**
 * U-Bahn-System: zwei Linien (U1 Ringlinie, U2 Innenlinie) mit je 6 Stationen,
 * 90-Sekunden-Takt pro Richtung, Anzeigetafeln, Bänken und Wartenden, Fahrgast-Mitfahrt
 * und Dach-Mitfahrt mit Ragdoll-Sturz in zu schnellen Kurven. Die Fahrlogik steckt im
 * reinen TrainNetwork; hier kommen nur Grafik, Rig-LOD und Anzeigen dazu.
 */
export class TrainSystem {
  readonly network: TrainNetwork;
  readonly root = new THREE.Group();

  private readonly scene: THREE.Scene;
  private readonly templates: VehicleTemplateCache;
  private readonly rigs = new Map<string, VehicleRig[]>();
  private readonly materials: THREE.Material[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly stationBoards: StationBoard[] = [];
  private readonly waitingPeople: Array<{ group: THREE.Group; phase: number }> = [];
  private readonly focusPos = { x: 0, z: 0, heading: 0 };
  private boardCandidate: BoardableTrain | null = null;
  private disposed = false;
  private lowDetail = false;
  private boardTimer = 0;
  private elapsed = 0;
  private eventQueue: LineServiceEvent[] = [];

  constructor(options: TrainSystemOptions) {
    this.scene = options.scene;
    this.templates = new VehicleTemplateCache();
    this.lowDetail = options.preset === 'low';
    this.root.name = 'TrainSystem';
    this.network = new TrainNetwork();
    options.scene.add(this.root);
    for (const line of this.network.lines) {
      this.buildTrack(line);
      this.buildStations(line);
    }
    this.syncVisuals(0);
    this.updateStationBoards(true);
  }

  private track<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }

  private buildTrack(line: TrainLineDef): void {
    const { rails, ties } = buildTrackGeometry(line.route);
    this.geometries.push(rails, ties);
    const railMat = new THREE.MeshStandardMaterial({
      color: line.id === 'U2' ? 0x7c858e : 0x6d757d,
      roughness: 0.4,
      metalness: 0.85,
      envMapIntensity: 1.2,
    });
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.92, metalness: 0.05 });
    this.materials.push(railMat, tieMat);
    const railMesh = new THREE.Mesh(rails, railMat);
    railMesh.name = `TrainRails_${line.id}`;
    railMesh.receiveShadow = false;
    this.root.add(railMesh);
    if (!this.lowDetail) {
      const tieMesh = new THREE.Mesh(ties, tieMat);
      tieMesh.name = `TrainTies_${line.id}`;
      this.root.add(tieMesh);
    }
  }

  private buildStations(line: TrainLineDef): void {
    const platformMat = new THREE.MeshStandardMaterial({ color: line.id === 'U2' ? 0xa7b0b8 : 0x9aa3ab, roughness: 0.85, metalness: 0.1 });
    const roofMat = new THREE.MeshStandardMaterial({ color: line.id === 'U2' ? 0x7a2e4a : 0x1f6f8f, roughness: 0.5, metalness: 0.35 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.5, metalness: 0.7 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: line.colorHex, roughness: 0.6, metalness: 0.1 });
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x46525e, roughness: 0.75, metalness: 0.25 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff1c8,
      emissive: new THREE.Color(0xffe1a0),
      emissiveIntensity: 1.8,
      roughness: 0.4,
    });
    this.materials.push(platformMat, roofMat, postMat, stripeMat, benchMat, lampMat);

    const platformGeo = this.track(new THREE.BoxGeometry(3.0, 0.34, 14));
    const stripeGeo = this.track(new THREE.BoxGeometry(0.3, 0.035, 14));
    const postGeo = this.track(new THREE.BoxGeometry(0.16, 2.8, 0.16));
    const roofGeo = this.track(new THREE.BoxGeometry(3.8, 0.16, 14.6));
    const signGeo = this.track(new THREE.PlaneGeometry(4.2, 1.05));
    const boardGeo = this.track(new THREE.PlaneGeometry(2.9, 1.45));
    const lampGeo = this.track(new THREE.BoxGeometry(1.6, 0.08, 0.3));
    const benchSeatGeo = this.track(new THREE.BoxGeometry(0.55, 0.08, 1.8));
    const benchBackGeo = this.track(new THREE.BoxGeometry(0.08, 0.5, 1.8));
    const benchLegGeo = this.track(new THREE.BoxGeometry(0.5, 0.42, 0.08));
    const bodyGeo = this.track(new THREE.CapsuleGeometry(0.22, 0.86, 4, 8));
    const headGeo = this.track(new THREE.SphereGeometry(0.17, 8, 6));
    const personMats = PERSON_COLORS.map((color) => {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05 });
      this.materials.push(mat);
      return mat;
    });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xe6b891, roughness: 0.8, metalness: 0.02 });
    this.materials.push(headMat);

    const lineSide = stationPlatformOffset(line.id);
    for (let stationIndex = 0; stationIndex < line.route.stations.length; stationIndex += 1) {
      const station = line.route.stations[stationIndex]!;
      const p = routePoint(line.route, station.s);
      const group = new THREE.Group();
      group.name = `TrainStation_${line.id}_${station.id}`;
      group.position.set(station.x, TRAIN_TRACK_Y, station.z);
      group.rotation.y = p.heading;

      const localX = lineSide.side * lineSide.offset;
      const platform = new THREE.Mesh(platformGeo, platformMat);
      platform.position.set(localX, 0.17, 0);
      platform.receiveShadow = true;
      group.add(platform);

      const stripe = new THREE.Mesh(stripeGeo, stripeMat);
      stripe.position.set(localX - lineSide.side * 1.32, 0.36, 0);
      group.add(stripe);

      for (const pz of [-6.2, 6.2]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(localX, 1.7, pz);
        group.add(post);
      }
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.set(localX, 3.15, 0);
      roof.castShadow = false;
      group.add(roof);

      const signTex = makeStationSign(line.id, line.color, station.name);
      this.textures.push(signTex);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide, toneMapped: false });
      this.materials.push(signMat);
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(localX, 2.62, 3.6);
      sign.rotation.y = Math.PI / 2;
      group.add(sign);

      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      this.textures.push(texture);
      const boardMat = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false });
      this.materials.push(boardMat);
      const boardMesh = new THREE.Mesh(boardGeo, boardMat);
      boardMesh.position.set(localX, 2.08, -3.8);
      boardMesh.rotation.y = Math.PI / 2;
      group.add(boardMesh);
      this.stationBoards.push({ lineId: line.id, stationIndex, canvas, ctx, texture, lastKey: '' });

      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(localX, 3.04, 0);
      enableBloom(lamp);
      group.add(lamp);

      // Bank auf dem Bahnsteig (Rückenlehne zur Gleisabgewandten Seite).
      const bench = new THREE.Group();
      const seat = new THREE.Mesh(benchSeatGeo, benchMat);
      seat.position.set(localX, 0.78, 2.2);
      const back = new THREE.Mesh(benchBackGeo, benchMat);
      back.position.set(localX + lineSide.side * 0.24, 1.04, 2.2);
      bench.add(seat, back);
      for (const lz of [-0.65, 0.65]) {
        const leg = new THREE.Mesh(benchLegGeo, postMat);
        leg.position.set(localX + lineSide.side * 0.05, 0.55, 2.2 + lz);
        bench.add(leg);
      }
      group.add(bench);

      // Wartende Fahrgäste (einfache Figuren, deterministisch verteilt).
      const peopleCount = this.lowDetail ? 1 : 2;
      for (let i = 0; i < peopleCount; i += 1) {
        const seed = stationIndex * 7.3 + i * 3.1 + (line.id === 'U2' ? 1.7 : 0);
        const zOff = -1.6 + ((Math.sin(seed * 1.7) + 1) / 2) * 5.2;
        const xOff = localX + (i === 0 ? -0.25 : 0.35) * lineSide.side * -1;
        const person = new THREE.Group();
        const body = new THREE.Mesh(bodyGeo, personMats[(stationIndex + i) % personMats.length]!);
        body.position.y = 0.99;
        const head = new THREE.Mesh(headGeo, headMat);
        head.position.y = 1.62;
        person.add(body, head);
        person.position.set(xOff, 0.34, zOff);
        person.rotation.y = lineSide.side * (Math.PI / 2);
        person.userData.baseZ = zOff;
        group.add(person);
        this.waitingPeople.push({ group: person, phase: seed });
      }

      this.root.add(group);
    }
  }

  private rigKey(lineId: TrainLineId, direction: number, entryId: number): string {
    return `${lineId}:${direction}:${entryId}`;
  }

  private ensureRigs(key: string, count: number): VehicleRig[] {
    const existing = this.rigs.get(key);
    if (existing) return existing;
    const spec = getVehicleSpec(TRAIN_CAR_SPEC_ID);
    const list: VehicleRig[] = [];
    for (let i = 0; i < count; i += 1) {
      const rig = new VehicleRig(spec);
      rig.root.position.set(0, -1000, 0);
      this.scene.add(rig.root);
      list.push(rig);
      if (spec.glb) {
        void this.templates.load(spec.glb, spec).then((template) => {
          if (!template || this.disposed) return;
          rig.applyTemplate(template);
          rig.applyTuning(defaultTuning());
        });
      }
    }
    this.rigs.set(key, list);
    return list;
  }

  private syncVisuals(dt: number): void {
    const activeKeys = new Set<string>();
    const carCount = 2;
    for (const service of this.network.services) {
      for (const entry of service.entries) {
        const key = this.rigKey(service.line.id, service.direction, entry.id);
        activeKeys.add(key);
        const rigs = this.ensureRigs(key, carCount);
        const sim = entry.train;
        const state = {
          vLong: sim.speed,
          speed: sim.speed,
          steer: 0,
          accel: 0,
          braking: sim.speed > 0.1 && sim.dwell === 0 && sim.nextStation().distance < 18,
          handbrake: false,
          nitroActive: false,
          indicator: 0 as const,
          healthFrac: 1,
          lightbarOn: false,
          engineOn: true,
          doorsOpen: sim.doorsOpen,
        };
        for (let carIndex = 0; carIndex < rigs.length; carIndex += 1) {
          const rig = rigs[carIndex]!;
          const s = mod(sim.s - service.direction * carIndex * TRAIN_CAR_SPACING, service.line.route.length);
          const p = routePoint(service.line.route, s);
          rig.root.position.set(p.x, TRAIN_TRACK_Y, p.z);
          rig.root.rotation.y = p.heading;
          rig.setInteriorView(false);
          rig.setSpotEnabled(false);
          rig.updateVisual(dt, state);
          const dx = p.x - this.focusPos.x;
          const dz = p.z - this.focusPos.z;
          rig.root.visible = dx * dx + dz * dz <= 1100 * 1100;
          rig.setLod(dx * dx + dz * dz > 120 * 120);
        }
      }
    }
    for (const [key, rigs] of this.rigs) {
      if (activeKeys.has(key)) continue;
      for (const rig of rigs) {
        rig.root.removeFromParent();
        rig.dispose();
      }
      this.rigs.delete(key);
    }
    // Wartende bewegen sich leicht.
    this.elapsed += dt;
    for (const person of this.waitingPeople) {
      person.group.position.y = 0.34 + Math.max(0, Math.sin(person.phase + this.elapsed * 1.7)) * 0.025;
    }
  }

  private updateStationBoards(force: boolean): void {
    for (const board of this.stationBoards) {
      const rows = this.network.stationDisplayLines(board.lineId, board.stationIndex);
      const key = rows.join('|');
      if (!force && key === board.lastKey) continue;
      board.lastKey = key;
      const line = this.network.lines.find((l) => l.id === board.lineId);
      const station = line?.route.stations[board.stationIndex];
      drawStationBoard(board, station?.name ?? '', line?.color ?? '#ffd24a', rows);
      board.texture.needsUpdate = true;
    }
  }

  /** Fokuspunkt für LOD (Kamera oder Spieler). */
  setFocus(x: number, z: number): void {
    this.focusPos.x = x;
    this.focusPos.z = z;
  }

  fixedUpdate(dt: number): void {
    if (this.disposed) return;
    this.network.update(dt);
    const fresh = this.network.takeEvents();
    if (this.network.isRiding) {
      this.eventQueue.push(...fresh);
      if (this.eventQueue.length > 40) this.eventQueue.splice(0, this.eventQueue.length - 40);
    } else {
      this.eventQueue.length = 0;
    }
  }

  update(dt: number): void {
    if (this.disposed) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.syncVisuals(safeDt);
    this.boardTimer += safeDt;
    if (this.boardTimer >= STATION_BOARD_UPDATE_SEC) {
      this.boardTimer = 0;
      this.updateStationBoards(false);
    }
  }

  /** Ankunft/Abfahrt-Ereignisse des Zuges, in dem der Spieler mitfährt. */
  takeEvents(): ReturnType<TrainNetwork['takeEvents']> {
    if (!this.network.isRiding) {
      this.eventQueue.length = 0;
      return [];
    }
    const events = this.eventQueue.filter((ev) => this.network.currentRideTrainIs(ev.train));
    this.eventQueue = [];
    return events;
  }

  /** Hinweis zum Einsteigen, wenn der Spieler an einer Station mit offenen Türen steht. */
  getBoardPrompt(px: number, pz: number): TrainBoardPrompt | null {
    if (this.network.isRiding || this.network.isOnRoof) return null;
    const cand = this.network.findBoardable(px, pz);
    if (!cand) {
      this.boardCandidate = null;
      return null;
    }
    this.boardCandidate = cand;
    return {
      text: `F: U-Bahn ${cand.line.id} einsteigen (${cand.station.name})`,
      station: cand.station,
      lineId: cand.line.id,
      direction: cand.direction,
    };
  }

  board(): boolean {
    const cand = this.boardCandidate;
    this.boardCandidate = null;
    if (!cand) return false;
    return this.network.board(cand);
  }

  get isRiding(): boolean {
    return this.network.isRiding;
  }

  get isOnRoof(): boolean {
    return this.network.isOnRoof;
  }

  get isHidingFromPolice(): boolean {
    return this.network.isHidingFromPolice;
  }

  /** Aussteigen nur an einer Station mit offenen Türen. */
  canExit(): boolean {
    return this.network.canExit();
  }

  exitAtStation(): { x: number; z: number; yaw: number; lineId: TrainLineId; station: TrainStation } | null {
    return this.network.exitAtStation();
  }

  getRideInfo(): ReturnType<TrainNetwork['currentRideInfo']> {
    return this.network.currentRideInfo();
  }

  /** Position des Spielers im Zug (hinterer Wagen, Mitte) für Kamera/HUD/Polizei. */
  getRiderPose(): { x: number; z: number; heading: number; lineId: TrainLineId; direction: 1 | -1 } {
    return (
      this.network.getRiderPose() ?? {
        x: 0,
        z: 0,
        heading: 0,
        lineId: 'U1' as TrainLineId,
        direction: 1 as const,
      }
    );
  }

  tryClimbRoof(px: number, pz: number): boolean {
    this.boardCandidate = null;
    return this.network.tryClimbRoof(px, pz);
  }

  getRoofPose(): RoofPose | null {
    return this.network.getRoofPose();
  }

  dismountRoof(): RoofFall | null {
    return this.network.dismountRoof();
  }

  takeRoofFall(): RoofFall | null {
    return this.network.takeRoofFall();
  }

  /** Kamerapose beim Mitfahren: leicht erhöht hinter dem Zug, Blick nach vorn. */
  getRideCamera(): { px: number; py: number; pz: number; tx: number; ty: number; tz: number } {
    const pose = this.network.getRiderPose();
    if (!pose) return { px: 0, py: 10.5, pz: 0, tx: 0, ty: 2.2, tz: 0 };
    const fx = Math.sin(pose.heading);
    const fz = Math.cos(pose.heading);
    return {
      px: pose.x - fx * 20,
      py: 10.5,
      pz: pose.z - fz * 20,
      tx: pose.x + fx * 10,
      ty: 2.2,
      tz: pose.z + fz * 10,
    };
  }

  getRoofCamera(): { px: number; py: number; pz: number; tx: number; ty: number; tz: number } {
    const pose = this.network.getRoofPose();
    if (!pose) return { px: 0, py: 10, pz: 0, tx: 0, ty: 2.2, tz: 0 };
    const fx = Math.sin(pose.heading);
    const fz = Math.cos(pose.heading);
    return {
      px: pose.x - fx * 12,
      py: pose.y + 4.2,
      pz: pose.z - fz * 12,
      tx: pose.x + fx * 8,
      ty: pose.y + 0.8,
      tz: pose.z + fz * 8,
    };
  }

  getDebugState(): ReturnType<TrainNetwork['getDebugState']> {
    return this.network.getDebugState();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const rigs of this.rigs.values()) {
      for (const rig of rigs) {
        rig.root.removeFromParent();
        rig.dispose();
      }
    }
    this.rigs.clear();
    this.root.removeFromParent();
    this.root.clear();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.textures) tex.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
    this.stationBoards.length = 0;
    this.waitingPeople.length = 0;
  }
}
