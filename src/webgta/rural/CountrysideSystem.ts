import * as THREE from 'three';
import type { InputManager } from '../core/InputManager';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { SaveManager } from '../save/SaveManager';
import type { ColliderWorld } from '../world/colliders';
import { ruralGroundHeight } from './ruralPlan';
import {
  COUNTRYSIDE_ACTIONS,
  COUNTRYSIDE_BENCHES,
  COUNTRYSIDE_BIRDS,
  COUNTRYSIDE_BUILDINGS,
  COUNTRYSIDE_COWS,
  COUNTRYSIDE_DEER,
  COUNTRYSIDE_PEOPLE,
  COUNTRYSIDE_SITES,
  COUNTRYSIDE_SITE_BY_ID,
  CAMPSITE_CAMPERS,
  GRILLPLATZ,
  REGIONAL_GOODS,
  WIND_TURBINES,
  applyCamperStay,
  applyPicnic,
  applyQuarryBlast,
  applyQuarryTheft,
  buyRegionalGood,
  countrysidePhotoMotifAt,
  countrysideVisibleAt,
  createBirdState,
  createDeerState,
  PICNIC_CASH,
  PICNIC_HEAL,
  stepBird,
  stepDeer,
  type BirdDef,
  type BirdState,
  type CountrysideActionDef,
  type CountrysideCowDef,
  type CountrysideDeerDef,
  type CountrysidePersonDef,
  type CountrysideSiteDef,
  type DeerState,
} from './countrysidePlan';

export interface CountrysideSystemOptions {
  scene: THREE.Scene;
  root: HTMLElement;
  input: InputManager;
  bus: EventBus<WebGtaEvents>;
  save: SaveManager;
  colliders: ColliderWorld;
  getPlayerPosition: () => { x: number; z: number } | null;
  getPreset: () => string;
  getDay: () => number;
  getHours: () => number;
  getCash: () => number;
  /** Ändert das Bargeld des Spielers und aktualisiert den Spielstand (ohne Event). */
  applyCash: (delta: number) => void;
  heal: (amount: number) => void;
  addHeat: (heat: number, reason: string) => void;
  /** Übernachtung im Wohnmobil: Zeit vorspulen + Wetter, liefert geschlafene Stunden. */
  sleepInCamper: () => number;
  isBlocked: () => boolean;
}

interface PersonState {
  def: CountrysidePersonDef;
  group: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  cumulative: number[];
  length: number;
}

interface AnimalState<T> {
  def: T;
  group: THREE.Group;
}

interface DeerRuntime {
  def: CountrysideDeerDef;
  state: DeerState;
  group: THREE.Group;
}

interface BirdRuntime {
  def: BirdDef;
  state: BirdState;
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
}

function clampT(t: number): number {
  return Math.max(0, Math.min(0.999999, ((t % 1) + 1) % 1));
}

function samplePath(points: readonly { x: number; z: number }[], cumulative: number[], total: number, t: number): { x: number; z: number; heading: number } {
  const target = clampT(t) * total;
  let i = 0;
  while (i < cumulative.length - 2 && cumulative[i + 1]! < target) i += 1;
  const a = points[i]!;
  const b = points[(i + 1) % points.length]!;
  const start = cumulative[i]!;
  const len = Math.max(0.001, cumulative[i + 1]! - start);
  const f = Math.max(0, Math.min(1, (target - start) / len));
  return {
    x: a.x + (b.x - a.x) * f,
    z: a.z + (b.z - a.z) * f,
    heading: Math.atan2(b.x - a.x, b.z - a.z),
  };
}

/**
 * Umland-Erweiterung (ab v9.8): baut die neuen Orte, Wege-Deko (Bänke, Grillplatz),
 * das Leben draußen (Bauern, Spaziergänger, Radfahrer, Jäger, Kühe, Rehe, Vögel)
 * mit billiger Code-Geometrie und verarbeitet die Interaktionen (Hofladen, Turm,
 * Picknick, Wohnmobil-Übernachtung, Steinbruch).
 */
export class CountrysideSystem {
  private readonly opts: CountrysideSystemOptions;
  private readonly root = new THREE.Group();
  private readonly lifeGroup = new THREE.Group();
  private readonly siteGroups = new Map<string, THREE.Group>();
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly rotorGroups: { group: THREE.Group; speed: number }[] = [];
  private readonly fireMeshes: THREE.Mesh[] = [];
  private readonly persons: PersonState[] = [];
  private readonly cows: AnimalState<CountrysideCowDef>[] = [];
  private readonly deer: DeerRuntime[] = [];
  private readonly birds: BirdRuntime[] = [];
  private readonly blastEffects: { mesh: THREE.Mesh; age: number }[] = [];
  private readonly hintEl: HTMLDivElement;
  private readonly panelEl: HTMLDivElement;
  private readonly panelListEl: HTMLDivElement;
  private readonly panelCashEl: HTMLDivElement;
  private panelOpen = false;
  private nearAction: CountrysideActionDef | null = null;
  private timeSec = 0;
  private disposed = false;

  constructor(options: CountrysideSystemOptions) {
    this.opts = options;
    this.root.name = 'CountrysideKiefernbrunn';
    this.lifeGroup.name = 'CountrysideLife';
    this.hintEl = document.createElement('div');
    this.hintEl.className = 'wg-countryside-hint';
    this.hintEl.setAttribute('role', 'status');
    this.hintEl.style.cssText = [
      'position:fixed',
      'left:50%',
      'top:17%',
      'transform:translateX(-50%)',
      'display:none',
      'z-index:60',
      'padding:8px 14px',
      'border-radius:10px',
      'background:rgba(8,14,24,0.84)',
      'border:1px solid rgba(150,226,106,0.45)',
      'color:#f2f7ff',
      'font:600 13px/1.35 system-ui,Segoe UI,sans-serif',
      'text-align:center',
      'max-width:88vw',
      'pointer-events:none',
      'box-shadow:0 6px 18px rgba(0,0,0,0.35)',
    ].join(';');
    options.root.appendChild(this.hintEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-countryside-panel';
    this.panelEl.style.cssText = [
      'position:fixed',
      'left:50%',
      'top:50%',
      'transform:translate(-50%,-50%)',
      'display:none',
      'z-index:95',
      'width:min(92vw,420px)',
      'max-height:82vh',
      'overflow:auto',
      'padding:16px',
      'border-radius:16px',
      'background:rgba(10,18,26,0.96)',
      'border:1px solid rgba(150,226,106,0.5)',
      'color:#f2f7ff',
      'font:500 14px/1.4 system-ui,Segoe UI,sans-serif',
      'box-shadow:0 18px 48px rgba(0,0,0,0.55)',
    ].join(';');
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px;';
    const title = document.createElement('strong');
    title.textContent = 'Hofladen Kiefernbrunn';
    title.style.cssText = 'font-size:17px;color:#d8f7b8;';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'wg-countryside-close';
    closeBtn.type = 'button';
    closeBtn.textContent = 'Schließen';
    closeBtn.style.cssText = 'min-height:44px;padding:8px 14px;border-radius:10px;border:1px solid rgba(150,226,106,0.45);background:rgba(255,255,255,0.08);color:#f2f7ff;font:600 14px system-ui,sans-serif;';
    closeBtn.addEventListener('click', () => this.closePanel());
    header.append(title, closeBtn);
    this.panelCashEl = document.createElement('div');
    this.panelCashEl.style.cssText = 'margin-bottom:10px;font-size:13px;color:#a8c4d8;';
    this.panelListEl = document.createElement('div');
    this.panelListEl.style.cssText = 'display:flex;flex-direction:column;gap:8px;';
    this.panelEl.append(header, this.panelCashEl, this.panelListEl);
    this.panelEl.addEventListener('pointerdown', (event) => event.stopPropagation());
    options.root.appendChild(this.panelEl);

    for (const site of COUNTRYSIDE_SITES) this.buildSite(site);
    this.buildBenches();
    this.buildGrillplatz();
    this.buildLife();
    options.scene.add(this.root);
    options.scene.add(this.lifeGroup);
    this.updateVisibility(options.getPlayerPosition()?.x ?? 0, options.getPlayerPosition()?.z ?? -500);
  }

  /* ------------------------------------------------------------------ Material & Helfer */

  private mat(color: number, roughness = 0.9, metalness = 0): THREE.MeshStandardMaterial {
    const key = `${color}:${roughness}:${metalness}`;
    let mat = this.materials.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
      this.materials.set(key, mat);
    }
    return mat;
  }

  private box(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, color: number, ry = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat(color));
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private cyl(parent: THREE.Object3D, rTop: number, rBot: number, h: number, seg: number, x: number, y: number, z: number, color: number, rz = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, Math.max(4, seg)), this.mat(color));
    mesh.position.set(x, y, z);
    mesh.rotation.z = rz;
    parent.add(mesh);
    return mesh;
  }

  private cone(parent: THREE.Object3D, radius: number, h: number, seg: number, x: number, y: number, z: number, color: number, ry = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(radius, h, Math.max(4, seg)), this.mat(color));
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    parent.add(mesh);
    return mesh;
  }

  private addCollider(id: string, x: number, z: number, w: number, d: number, h: number, kind: 'building' | 'prop' = 'building'): void {
    const y = ruralGroundHeight(x, z);
    this.opts.colliders.add(
      { minX: x - w / 2, maxX: x + w / 2, minY: y, maxY: y + h, minZ: z - d / 2, maxZ: z + d / 2 },
      kind,
      'world',
      { id: `countryside-${id}` },
    );
  }

  /* ------------------------------------------------------------------ Orte */

  private buildSite(site: CountrysideSiteDef): void {
    const ground = ruralGroundHeight(site.x, site.z);
    const group = new THREE.Group();
    group.name = `CountrysideSite:${site.id}`;
    group.position.set(site.x, ground, site.z);
    this.root.add(group);
    this.siteGroups.set(site.id, group);
    switch (site.kind) {
      case 'farm':
        this.buildFarm(group, site);
        break;
      case 'sawmill':
        this.buildSawmill(group, site, ground);
        break;
      case 'tower':
        this.buildTower(group);
        break;
      case 'campsite':
        this.buildCampsite(group, site, ground);
        break;
      case 'gasstation':
        this.buildGasStation(group, site, ground);
        break;
      case 'cabin':
        this.buildCabin(group, site, ground);
        break;
      case 'quarry':
        this.buildQuarry(group, site, ground);
        break;
      case 'windfarm':
        this.buildWindfarm(group, site, ground);
        break;
      case 'chapel':
        this.buildChapel(group);
        break;
      default:
        break;
    }
  }

  private addSiteBuilding(group: THREE.Group, site: CountrysideSiteDef, baseGround: number, id: string): void {
    const b = COUNTRYSIDE_BUILDINGS.find((entry) => entry.id === id);
    if (!b) return;
    const g = ruralGroundHeight(b.x, b.z);
    const lx = b.x - site.x;
    const lz = b.z - site.z;
    const ly = g - baseGround;
    this.box(group, b.w, b.h, b.d, lx, ly + b.h / 2, lz, b.wall);
    const roofH = Math.min(3.2, Math.max(1.8, b.d * 0.28));
    const roof = this.cone(group, Math.max(b.w, b.d) * 0.72, roofH, 4, lx, ly + b.h + roofH / 2 - 0.05, lz, b.roof, Math.PI / 4);
    roof.scale.set(b.w / Math.max(b.w, b.d), 1, b.d / Math.max(b.w, b.d));
    this.addCollider(b.id, b.x, b.z, b.w, b.d, b.h);
  }

  private buildFarm(group: THREE.Group, site: CountrysideSiteDef): void {
    // Hofladen-Stand: Holztisch mit Dach, Kisten und Schild (am Bauernhof).
    const action = COUNTRYSIDE_ACTIONS.find((entry) => entry.id === 'hofladen-stand')!;
    const sx = action.x - site.x;
    const sz = action.z - site.z;
    const sy = ruralGroundHeight(action.x, action.z) - ruralGroundHeight(site.x, site.z);
    this.box(group, 3.4, 0.9, 1.4, sx, sy + 0.55, sz, 0x7a5a3a);
    for (const dx of [-1.5, 1.5]) {
      for (const dz of [-0.55, 0.55]) {
        this.box(group, 0.14, 2.5, 0.14, sx + dx, sy + 1.25, sz + dz, 0x5a3f28);
      }
    }
    this.box(group, 4.0, 0.16, 2.2, sx, sy + 2.55, sz, 0x7a3a2a);
    for (let i = 0; i < 3; i += 1) {
      this.box(group, 0.5, 0.35, 0.5, sx - 1.0 + i * 0.9, sy + 1.15, sz, i === 1 ? 0xc8a04a : 0x9a6a3a);
    }
    this.box(group, 0.1, 1.4, 0.1, sx + 2.1, sy + 0.7, sz + 0.6, 0x5a3f28);
    this.box(group, 1.4, 0.5, 0.08, sx + 2.1, sy + 1.5, sz + 0.6, 0xe8dcc0);
    this.addCollider('hofladen-stand', action.x, action.z, 3.6, 1.6, 1.0, 'prop');
    // Strohballen neben der Scheune.
    for (let i = 0; i < 3; i += 1) {
      this.cyl(group, 0.65, 0.65, 1.3, 8, 4 + i * 1.5, 0.65, -4, 0xc8a84a, Math.PI / 2);
    }
  }

  private buildSawmill(group: THREE.Group, site: CountrysideSiteDef, ground: number): void {
    this.addSiteBuilding(group, site, ground, 'saegewerk-halle');
    // Holzlager: liegende Stämme.
    const logMat = 0x8a5f36;
    for (let row = 0; row < 3; row += 1) {
      for (let i = 0; i < 4 - row; i += 1) {
        const lx = -1 + i * 1.05 + row * 0.5;
        const ly = 0.45 + row * 0.8;
        const log = this.cyl(group, 0.38, 0.38, 4.2, 6, lx, ly, 11, logMat, Math.PI / 2);
        log.rotation.y = Math.PI / 2;
      }
    }
    // Gatter-Säge gesturellt.
    this.box(group, 2.2, 1.6, 1.2, 4, 0.8, 7, 0x5a6a72);
    this.cyl(group, 0.45, 0.45, 0.18, 10, 4, 1.8, 7, 0xb8c2c8, 0);
    this.addCollider('saegewerk-lager', site.x + 1, site.z + 11, 6, 4.5, 2.4, 'prop');
  }

  private buildTower(group: THREE.Group): void {
    const wood = 0x7a5a3a;
    const dark = 0x4a3422;
    // Steinsockel.
    this.box(group, 6.2, 0.4, 6.2, 0, 0.2, 0, 0x9a968c);
    const H = 18;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.box(group, 0.38, H, 0.38, sx * 2.0, 0.4 + H / 2, sz * 2.0, wood);
      }
    }
    // Querstreben.
    for (let i = 1; i <= 4; i += 1) {
      const y = 0.4 + (H / 5) * i;
      this.box(group, 4.4, 0.18, 0.18, 0, y, 2.0, dark);
      this.box(group, 4.4, 0.18, 0.18, 0, y, -2.0, dark);
      this.box(group, 0.18, 0.18, 4.4, 2.0, y, 0, dark);
      this.box(group, 0.18, 0.18, 4.4, -2.0, y, 0, dark);
    }
    // Plattform mit Geländer und Dach.
    this.box(group, 6.4, 0.35, 6.4, 0, 0.4 + H, 0, 0x8a6a4a);
    for (const side of [-1, 1]) {
      this.box(group, 6.4, 0.14, 0.14, 0, 0.4 + H + 1.15, side * 3.1, wood);
      this.box(group, 0.14, 0.14, 6.4, side * 3.1, 0.4 + H + 1.15, 0, wood);
    }
    this.cone(group, 3.3, 2.8, 4, 0, 0.4 + H + 2.6, 0, 0x5a3a2a, Math.PI / 4);
    // Fernglas auf der Plattform.
    this.cyl(group, 0.12, 0.12, 1.4, 6, 0, 0.4 + H + 0.85, 2.4, 0x2f3a42);
    this.addCollider('aussichtsturm', -1135, -752, 4.4, 4.4, 6);
  }

  private buildCampsite(group: THREE.Group, site: CountrysideSiteDef, ground: number): void {
    for (const camper of CAMPSITE_CAMPERS) {
      const g = new THREE.Group();
      const gy = ruralGroundHeight(camper.x, camper.z) - ground;
      g.position.set(camper.x - site.x, gy, camper.z - site.z);
      g.rotation.y = camper.yaw;
      this.box(g, 2.4, 2.3, 4.8, 0, 1.45, 0, camper.color);
      this.box(g, 2.3, 1.5, 1.4, 0, 1.05, 3.0, camper.color);
      this.box(g, 2.0, 0.55, 0.08, 0, 1.7, 3.72, 0x2a3a48);
      this.box(g, 2.42, 0.5, 3.6, 0, 1.6, -0.4, 0x2f5a7a);
      for (const wx of [-1.15, 1.15]) {
        for (const wz of [-1.5, 1.6]) {
          const wheel = this.cyl(g, 0.42, 0.42, 0.26, 8, wx, 0.42, wz, 0x22252a, Math.PI / 2);
          wheel.rotation.y = Math.PI / 2;
        }
      }
      group.add(g);
      this.addCollider(camper.id, camper.x, camper.z, 2.7, 5.4, 2.8);
    }
    // Lagerfeuerstelle am Stellplatz.
    const fx = 2;
    const fz = 1;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      this.box(group, 0.45, 0.3, 0.35, fx + Math.cos(a) * 0.9, 0.15, fz + Math.sin(a) * 0.9, 0x7a746a, a);
    }
    const fire = this.cone(group, 0.45, 1.1, 5, fx, 0.65, fz, 0xff8a3a);
    (fire.material as THREE.MeshStandardMaterial).emissive = new THREE.Color(0xff7a2a);
    (fire.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.8;
    this.fireMeshes.push(fire);
  }

  private buildGasStation(group: THREE.Group, site: CountrysideSiteDef, ground: number): void {
    this.addSiteBuilding(group, site, ground, 'tankstelle-ruine');
    // Eingestürztes Vordach und rostige Zapfsäule.
    const canopy = this.box(group, 7.5, 0.25, 4.2, -1.5, 3.4, 8.5, 0x8a8f92);
    canopy.rotation.z = 0.16;
    this.box(group, 0.22, 3.4, 0.22, -4.4, 1.7, 7.2, 0x8f9aa4);
    this.box(group, 0.22, 2.6, 0.22, 1.5, 1.3, 9.6, 0x8f9aa4);
    this.cyl(group, 0.45, 0.5, 1.7, 8, -2.4, 0.85, 9, 0x9a5a3a);
    this.box(group, 1.0, 0.3, 0.1, -2.4, 1.35, 9.55, 0xd8b23a);
    // Altes Preisschild.
    this.box(group, 0.14, 3.2, 0.14, 3.2, 1.6, 7.6, 0x5a5f62);
    this.box(group, 2.0, 1.4, 0.1, 3.2, 3.0, 7.6, 0xd9d4c4);
  }

  private buildCabin(group: THREE.Group, site: CountrysideSiteDef, ground: number): void {
    this.addSiteBuilding(group, site, ground, 'waldhuette-haus');
    const b = COUNTRYSIDE_BUILDINGS.find((entry) => entry.id === 'waldhuette-haus')!;
    const lx = b.x - site.x;
    const lz = b.z - site.z;
    const gy = ruralGroundHeight(b.x, b.z) - ground;
    this.box(group, 0.6, 1.8, 0.6, lx + 1.8, gy + b.h + 1.2, lz - 1.2, 0x7a746a);
    this.box(group, 2.2, 0.16, 1.4, lx, gy + 0.08, lz + 3.6, 0x6a5238);
    // Holzstapel an der Hütte.
    for (let i = 0; i < 4; i += 1) {
      this.cyl(group, 0.18, 0.18, 1.6, 6, lx - 3.2, gy + 0.2 + Math.floor(i / 2) * 0.36, lz + 0.5 + (i % 2) * 0.42, 0x7a5230, Math.PI / 2);
    }
  }

  private buildQuarry(group: THREE.Group, site: CountrysideSiteDef, ground: number): void {
    this.addSiteBuilding(group, site, ground, 'steinbruch-buero');
    const rocks: Array<[number, number, number, number]> = [
      [-2, 11, 2.4, 0x8a8478],
      [4, 10.5, 2.0, 0x9a9488],
      [9.5, 8, 2.8, 0x7a746a],
      [14, -2, 2.2, 0x8f8a80],
      [12.5, -8, 1.8, 0x9a9488],
      [-14, -5, 2.6, 0x7a746a],
      [-12, 9, 1.9, 0x8a8478],
      [1, -10, 2.1, 0x8f8a80],
      [7, -9, 1.6, 0x9a9488],
    ];
    for (let i = 0; i < rocks.length; i += 1) {
      const [dx, dz, r, color] = rocks[i]!;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), this.mat(color, 1));
      const wx = site.x + dx;
      const wz = site.z + dz;
      rock.position.set(dx, ruralGroundHeight(wx, wz) - ground + r * 0.55, dz);
      rock.rotation.set(i * 0.7, i * 1.1, i * 0.3);
      rock.scale.y = 0.75;
      group.add(rock);
    }
    // Werkzeugkiste für den kleinen Diebstahl.
    const theft = COUNTRYSIDE_ACTIONS.find((entry) => entry.id === 'steinbruch-kiste')!;
    const tx = theft.x - site.x;
    const tz = theft.z - site.z;
    const ty = ruralGroundHeight(theft.x, theft.z) - ground;
    this.box(group, 1.2, 0.85, 0.8, tx, ty + 0.43, tz, 0x6a4a2a);
    this.box(group, 1.24, 0.12, 0.84, tx, ty + 0.82, tz, 0x9a7a3a);
    // Sprengstoff-Kiste am Sprengpunkt.
    const blast = COUNTRYSIDE_ACTIONS.find((entry) => entry.id === 'steinbruch-sprengung')!;
    const bx = blast.x - site.x;
    const bz = blast.z - site.z;
    const by = ruralGroundHeight(blast.x, blast.z) - ground;
    this.box(group, 1.0, 0.55, 0.7, bx, by + 0.3, bz, 0xb83a2a);
    this.box(group, 0.1, 0.3, 0.1, bx + 0.5, by + 0.75, bz, 0x2a2a2a);
  }

  private buildWindfarm(group: THREE.Group, site: CountrysideSiteDef, ground: number): void {
    for (const turbine of WIND_TURBINES) {
      const g = new THREE.Group();
      const gy = ruralGroundHeight(turbine.x, turbine.z) - ground;
      g.position.set(turbine.x - site.x, gy, turbine.z - site.z);
      this.cyl(g, 0.85, 1.6, turbine.height, 8, 0, turbine.height / 2, 0, 0xe8ecef);
      this.box(g, 1.6, 1.4, 3.0, 0, turbine.height + 0.2, 0.2, 0xd8dde2);
      const rotor = new THREE.Group();
      rotor.position.set(0, turbine.height + 0.2, -1.4);
      for (let i = 0; i < 3; i += 1) {
        const blade = this.box(rotor, 0.5, turbine.rotorRadius, 0.18, 0, 0, 0, 0xf2f4f6);
        blade.geometry.translate(0, turbine.rotorRadius / 2, 0);
        blade.rotation.z = (i / 3) * Math.PI * 2;
      }
      const hub = this.cyl(rotor, 0.45, 0.45, 0.6, 8, 0, 0, 0, 0xc8d0d8);
      hub.rotation.x = Math.PI / 2;
      g.add(rotor);
      this.rotorGroups.push({ group: rotor, speed: 0.65 + turbine.phase * 0.2 });
      this.addCollider(turbine.id, turbine.x, turbine.z, 3.4, 3.4, 4, 'prop');
      group.add(g);
    }
  }

  private buildChapel(group: THREE.Group): void {
    // Die Kapelle selbst steht schon im Dorf (RuralWorld); hier kleine Andocht-Deko.
    this.box(group, 3.4, 0.55, 0.6, 0, 0.28, 7.2, 0x9a968c);
    this.box(group, 0.16, 1.8, 0.16, -1.1, 0.9, 7.2, 0x6a5238);
    this.box(group, 0.16, 1.8, 0.16, 1.1, 0.9, 7.2, 0x6a5238);
    this.box(group, 2.4, 0.14, 0.14, 0, 1.7, 7.2, 0x6a5238);
    this.box(group, 0.6, 0.45, 0.6, 0, 0.22, 6.4, 0xc84a3a);
  }

  private buildBenches(): void {
    for (const bench of COUNTRYSIDE_BENCHES) {
      const y = ruralGroundHeight(bench.x, bench.z);
      const g = new THREE.Group();
      g.position.set(bench.x, y, bench.z);
      this.box(g, bench.w, 0.12, bench.d, 0, 0.48, 0, bench.color);
      if (bench.w > bench.d) {
        this.box(g, bench.w, 0.5, 0.1, 0, 0.82, -bench.d * 0.42, bench.color);
        this.box(g, 0.14, 0.48, 0.14, -bench.w * 0.4, 0.24, 0, 0x4a3826);
        this.box(g, 0.14, 0.48, 0.14, bench.w * 0.4, 0.24, 0, 0x4a3826);
      } else {
        this.box(g, 0.1, 0.5, bench.d, bench.w * 0.42, 0.82, 0, bench.color);
        this.box(g, 0.14, 0.48, 0.14, 0, 0.24, -bench.d * 0.4, 0x4a3826);
        this.box(g, 0.14, 0.48, 0.14, 0, 0.24, bench.d * 0.4, 0x4a3826);
      }
      this.root.add(g);
      this.addCollider(bench.id, bench.x, bench.z, bench.w, bench.d, 0.9, 'prop');
    }
  }

  private buildGrillplatz(): void {
    const y = ruralGroundHeight(GRILLPLATZ.x, GRILLPLATZ.z);
    const g = new THREE.Group();
    g.position.set(GRILLPLATZ.x, y, GRILLPLATZ.z);
    // Picknicktisch mit zwei Bänken.
    this.box(g, 2.2, 0.12, 0.9, 0, 0.78, 0, 0x8a6a4a);
    this.box(g, 1.8, 0.12, 0.35, 0, 0.46, 0.85, 0x7a5a3a);
    this.box(g, 1.8, 0.12, 0.35, 0, 0.46, -0.85, 0x7a5a3a);
    for (const sx of [-0.9, 0.9]) {
      this.box(g, 0.14, 0.78, 2.1, sx, 0.39, 0, 0x5a4030);
    }
    // Grillstelle aus Steinen.
    const gx = 2.8;
    const gz = 0.6;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      this.box(g, 0.4, 0.28, 0.32, gx + Math.cos(a) * 0.65, 0.14, gz + Math.sin(a) * 0.65, 0x7a746a, a);
    }
    const fire = this.cone(g, 0.38, 0.9, 5, gx, 0.55, gz, 0xff8a3a);
    const fireMat = fire.material as THREE.MeshStandardMaterial;
    fireMat.emissive = new THREE.Color(0xff7a2a);
    fireMat.emissiveIntensity = 0.8;
    this.fireMeshes.push(fire);
    this.root.add(g);
    this.addCollider('grillplatz-tisch', GRILLPLATZ.x, GRILLPLATZ.z, 2.3, 2.1, 0.9, 'prop');
  }

  /* ------------------------------------------------------------------ Leben */

  private buildLife(): void {
    for (const def of COUNTRYSIDE_PEOPLE) this.buildPerson(def);
    for (const def of COUNTRYSIDE_COWS) this.buildCow(def);
    for (const def of COUNTRYSIDE_DEER) this.buildDeer(def);
    for (const def of COUNTRYSIDE_BIRDS) this.buildBird(def);
  }

  private buildPerson(def: CountrysidePersonDef): void {
    const group = new THREE.Group();
    const isCyclist = def.kind === 'cyclist';
    const body = this.box(group, 0.5, 0.78, 0.3, 0, 1.15, 0, def.color);
    body.rotation.x = isCyclist ? -0.35 : 0;
    this.box(group, 0.3, 0.3, 0.3, 0, 1.72, 0, 0xe8c4a0);
    if (def.kind === 'farmer' || def.kind === 'hunter') {
      this.cone(group, 0.28, 0.22, 6, 0, 1.95, 0, def.kind === 'hunter' ? 0x3d4a2a : 0xc8a04a);
    }
    let legL: THREE.Mesh;
    let legR: THREE.Mesh;
    if (isCyclist) {
      const wheel = (z: number): void => {
        const w = this.cyl(group, 0.34, 0.34, 0.08, 10, 0, 0.34, z, 0x22252a, Math.PI / 2);
        w.rotation.y = Math.PI / 2;
      };
      wheel(0.65);
      wheel(-0.65);
      this.box(group, 0.08, 0.08, 1.3, 0, 0.7, 0, 0xb84a2a);
      legL = this.box(group, 0.16, 0.5, 0.16, -0.16, 0.68, 0.1, 0x3a3f4a);
      legR = this.box(group, 0.16, 0.5, 0.16, 0.16, 0.68, 0.1, 0x3a3f4a);
    } else {
      legL = this.box(group, 0.17, 0.78, 0.17, -0.13, 0.39, 0, 0x3a3f4a);
      legR = this.box(group, 0.17, 0.78, 0.17, 0.13, 0.39, 0, 0x3a3f4a);
    }
    if (def.kind === 'hunter') {
      // Jagdgewehr über der Schulter.
      this.box(group, 0.08, 1.25, 0.08, 0.34, 1.2, -0.12, 0x3a2a1a);
    }
    const cumulative: number[] = [0];
    let total = 0;
    for (let i = 0; i < def.points.length; i += 1) {
      const a = def.points[i]!;
      const b = def.points[(i + 1) % def.points.length]!;
      total += Math.hypot(b.x - a.x, b.z - a.z);
      cumulative.push(total);
    }
    this.lifeGroup.add(group);
    this.persons.push({ def, group, legL, legR, cumulative, length: Math.max(1, total) });
  }

  private buildCow(def: CountrysideCowDef): void {
    const group = new THREE.Group();
    this.box(group, 0.9, 0.8, 1.7, 0, 1.05, 0, def.color);
    this.box(group, 0.45, 0.45, 0.55, 0, 1.25, 1.05, def.color);
    this.box(group, 0.36, 0.16, 0.2, 0, 1.08, 1.38, 0xe8b8b0);
    for (const sx of [-0.3, 0.3]) {
      for (const sz of [-0.55, 0.55]) {
        this.box(group, 0.14, 0.68, 0.14, sx, 0.34, sz, 0x3a2a20);
      }
    }
    // Euter/Fleck als einfache Deko.
    this.box(group, 0.3, 0.2, 0.35, 0, 0.65, -0.2, 0xe8b8b0);
    this.lifeGroup.add(group);
    this.cows.push({ def, group });
  }

  private buildDeer(def: CountrysideDeerDef): void {
    const group = new THREE.Group();
    this.box(group, 0.55, 0.55, 1.05, 0, 0.82, 0, def.color);
    this.box(group, 0.26, 0.32, 0.4, 0, 1.22, 0.62, def.color);
    this.box(group, 0.14, 0.3, 0.14, 0, 1.05, 0.45, def.color);
    for (const sx of [-0.2, 0.2]) {
      for (const sz of [-0.38, 0.38]) {
        this.box(group, 0.1, 0.62, 0.1, sx, 0.31, sz, 0x5a3a22);
      }
    }
    // Ohren.
    this.cone(group, 0.08, 0.22, 4, -0.13, 1.48, 0.58, def.color);
    this.cone(group, 0.08, 0.22, 4, 0.13, 1.48, 0.58, def.color);
    // Helles Hinterteil.
    this.box(group, 0.36, 0.3, 0.08, 0, 0.95, -0.56, 0xf2e8d8);
    this.lifeGroup.add(group);
    this.deer.push({ def, state: createDeerState(def), group });
  }

  private buildBird(def: BirdDef): void {
    const group = new THREE.Group();
    this.box(group, 0.22, 0.16, 0.42, 0, 0, 0, def.color);
    const wingL = this.box(group, 0.5, 0.05, 0.22, -0.3, 0, 0, def.color);
    const wingR = this.box(group, 0.5, 0.05, 0.22, 0.3, 0, 0, def.color);
    this.lifeGroup.add(group);
    this.birds.push({ def, state: createBirdState(def), group, wingL, wingR });
  }

  /* ------------------------------------------------------------------ Update & Sichtbarkeit */

  private updateVisibility(focusX: number, focusZ: number): void {
    const preset = this.opts.getPreset();
    const low = preset === 'low';
    for (const site of COUNTRYSIDE_SITES) {
      const group = this.siteGroups.get(site.id);
      if (!group) continue;
      const distance = Math.hypot(focusX - site.x, focusZ - site.z) - site.radius;
      group.visible = countrysideVisibleAt(Math.max(0, distance), preset);
    }
    const lifeRange = low ? 220 : 10000;
    for (const person of this.persons) {
      person.group.visible = Math.hypot(focusX - person.group.position.x, focusZ - person.group.position.z) <= lifeRange;
    }
    for (const cow of this.cows) {
      cow.group.visible = Math.hypot(focusX - cow.group.position.x, focusZ - cow.group.position.z) <= lifeRange;
    }
    for (const deer of this.deer) {
      deer.group.visible = Math.hypot(focusX - deer.group.position.x, focusZ - deer.group.position.z) <= lifeRange;
    }
    for (const bird of this.birds) {
      bird.group.visible = Math.hypot(focusX - bird.group.position.x, focusZ - bird.group.position.z) <= lifeRange;
    }
  }

  update(dt: number, focusX: number, focusZ: number, _hours: number): void {
    if (this.disposed) return;
    const safeDt = Math.max(0, Math.min(0.1, dt));
    this.timeSec += safeDt;
    this.updateVisibility(focusX, focusZ);

    for (const rotor of this.rotorGroups) rotor.group.rotation.z += rotor.speed * safeDt;
    const flicker = 0.75 + Math.sin(this.timeSec * 9) * 0.25;
    for (const fire of this.fireMeshes) {
      (fire.material as THREE.MeshStandardMaterial).emissiveIntensity = flicker;
    }

    // Menschen laufen ihre Runden.
    for (const person of this.persons) {
      const phase = person.def.start + (this.timeSec * person.def.speed) / person.length;
      const pos = samplePath(person.def.points, person.cumulative, person.length, phase);
      const y = ruralGroundHeight(pos.x, pos.z);
      person.group.position.set(pos.x, y, pos.z);
      person.group.rotation.y = pos.heading;
      const swing = Math.sin(this.timeSec * person.def.speed * 3.2) * 0.45;
      person.legL.rotation.x = swing;
      person.legR.rotation.x = -swing;
    }

    // Kühe wandern langsam auf der Weide.
    for (let i = 0; i < this.cows.length; i += 1) {
      const cow = this.cows[i]!;
      const a = this.timeSec * 0.12 + i * 1.9;
      const x = cow.def.x + Math.cos(a) * cow.def.radius * 0.45;
      const z = cow.def.z + Math.sin(a * 0.8 + 0.5) * cow.def.radius * 0.45;
      const y = ruralGroundHeight(x, z);
      cow.group.position.set(x, y, z);
      cow.group.rotation.y = a * 1.1;
    }

    // Rehe: weglaufen, wenn man kommt.
    for (const deer of this.deer) {
      const next = stepDeer(deer.state, deer.def, safeDt, focusX, focusZ);
      deer.state = next;
      const y = ruralGroundHeight(next.x, next.z);
      deer.group.position.set(next.x, y, next.z);
      if (next.fleeing || next.fleeTimer > 0) {
        deer.group.rotation.y = Math.atan2(next.vx, next.vz);
      } else {
        deer.group.rotation.y = Math.sin(this.timeSec * 0.6 + deer.def.homeX) * 0.5;
      }
    }

    // Vögel: auffliegen, wenn man näher kommt.
    for (const bird of this.birds) {
      const next = stepBird(bird.state, bird.def, safeDt, focusX, focusZ);
      bird.state = next;
      bird.group.position.set(next.x, next.y, next.z);
      const flap = Math.sin(this.timeSec * (next.scared ? 22 : 9) + bird.def.phase) * 0.6;
      bird.wingL.rotation.z = flap;
      bird.wingR.rotation.z = -flap;
    }

    // Kleine Sprengwolke.-Effekte abbauen.
    for (let i = this.blastEffects.length - 1; i >= 0; i -= 1) {
      const fx = this.blastEffects[i]!;
      fx.age += safeDt;
      const t = fx.age / 1.6;
      fx.mesh.scale.setScalar(1 + t * 4);
      const mat = fx.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.6 * (1 - t));
      if (t >= 1) {
        this.root.remove(fx.mesh);
        fx.mesh.geometry.dispose();
        mat.dispose();
        this.blastEffects.splice(i, 1);
      }
    }

    this.updateInteraction();
  }

  /* ------------------------------------------------------------------ Interaktion */

  private updateInteraction(): void {
    if (this.opts.isBlocked() || this.panelOpen) {
      if (!this.panelOpen) this.hideHint();
      return;
    }
    const pos = this.opts.getPlayerPosition();
    if (!pos) {
      this.hideHint();
      this.nearAction = null;
      return;
    }
    let nearest: CountrysideActionDef | null = null;
    let best = Infinity;
    for (const action of COUNTRYSIDE_ACTIONS) {
      const d = Math.hypot(pos.x - action.x, pos.z - action.z);
      if (d <= action.radius && d < best) {
        best = d;
        nearest = action;
      }
    }
    this.nearAction = nearest;
    if (!nearest) {
      this.hideHint();
      return;
    }
    this.showHint(nearest.hint);
    if (this.opts.input.wasPressed('interact')) this.performAction(nearest);
  }

  private performAction(action: CountrysideActionDef): void {
    const state = this.opts.save.state.countryside;
    const day = this.opts.getDay();
    const hours = this.opts.getHours();
    const cash = this.opts.getCash();
    switch (action.action) {
      case 'shop':
        this.openPanel();
        return;
      case 'tower': {
        this.opts.save.updateCountryside({ towerVisits: (state.towerVisits ?? 0) + 1 });
        this.opts.save.save('auto');
        this.opts.bus.emit('onNotification', {
          text: 'Fernblick vom Aussichtsturm: Kiefernbrunn, Kiefernsee, Windräder und die Klippenküste. Foto-Motiv erkannt!',
          tone: 'success',
          durationMs: 3200,
        });
        return;
      }
      case 'grill': {
        const res = applyPicnic(state, day, cash);
        if (!res.ok) {
          this.opts.bus.emit('onNotification', { text: 'Der Grillplatz ist heute schon vergeben – morgen wieder.', tone: 'info', durationMs: 2400 });
          return;
        }
        this.applyCashDelta(res.cash - cash, 'Picknick am Grillplatz', 'reward');
        this.opts.heal(PICNIC_HEAL);
        this.opts.save.updateCountryside(res.state);
        this.opts.save.save('auto');
        this.opts.bus.emit('onNotification', {
          text: `Picknick am Grillplatz: +${PICNIC_CASH} $ und etwas Erholung.`,
          tone: 'success',
          durationMs: 2800,
        });
        return;
      }
      case 'stay': {
        const res = applyCamperStay(state, hours, day);
        const slept = this.opts.sleepInCamper();
        this.opts.heal(999);
        this.opts.save.updateCountryside(res.state);
        this.opts.save.save('auto');
        this.opts.bus.emit('onNotification', {
          text: `Im Wohnmobil übernachtet: +${Math.round(slept)} Stunden, ausgeruht aufgewacht.`,
          tone: 'success',
          durationMs: 3000,
        });
        return;
      }
      case 'blast': {
        const res = applyQuarryBlast(state, day, cash);
        if (!res.ok) {
          this.opts.bus.emit('onNotification', {
            text: res.reason === 'cash' ? 'Zu wenig Geld für Sprengstoff (30 $).' : 'Heute wurde hier schon gesprengt – morgen wieder.',
            tone: 'warning',
            durationMs: 2600,
          });
          return;
        }
        this.applyCashDelta(res.cash - cash, 'Steinbruch: Sprengung', 'reward');
        this.opts.save.updateCountryside(res.state);
        this.opts.save.save('auto');
        this.spawnBlastEffect(action.x, action.z, day);
        this.opts.bus.emit('onNotification', {
          text: `Sprengung! +${res.stone} Gestein und ein kleiner Fund (unterm Strich +30 $).`,
          tone: 'success',
          durationMs: 3000,
        });
        return;
      }
      case 'theft': {
        const res = applyQuarryTheft(state, day, cash);
        if (!res.ok) {
          this.opts.bus.emit('onNotification', { text: 'Die Kasse ist heute schon leer – morgen wieder.', tone: 'info', durationMs: 2400 });
          return;
        }
        this.applyCashDelta(res.cash - cash, 'Steinbruch: Diebstahl', 'reward');
        this.opts.save.updateCountryside(res.state);
        this.opts.save.save('auto');
        this.opts.addHeat(res.heat, 'Diebstahl Steinbruch');
        this.opts.bus.emit('onNotification', {
          text: `Kleiner Diebstahl: +${res.cash - cash} $ – aber die Kamera läuft!`,
          tone: 'warning',
          durationMs: 3000,
        });
        return;
      }
      default:
        return;
    }
  }

  private applyCashDelta(delta: number, label: string, kind: 'reward' | 'purchase' | 'other'): void {
    if (delta !== 0) {
      this.opts.applyCash(delta);
      this.opts.bus.emit('onCashTransaction', { label, amount: delta, kind });
    }
  }

  private spawnBlastEffect(x: number, z: number, day: number): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.4, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffb04a, transparent: true, opacity: 0.6 }),
    );
    mesh.position.set(x, ruralGroundHeight(x, z) + 1.2, z);
    this.root.add(mesh);
    this.blastEffects.push({ mesh, age: 0 });
    void day;
  }

  /* ------------------------------------------------------------------ Hofladen-Panel */

  private openPanel(): void {
    this.panelOpen = true;
    this.hintEl.style.display = 'none';
    this.panelEl.style.display = 'block';
    this.renderPanel();
  }

  private closePanel(): void {
    this.panelOpen = false;
    this.panelEl.style.display = 'none';
  }

  isPanelOpen(): boolean {
    return this.panelOpen;
  }

  private renderPanel(): void {
    const cash = this.opts.getCash();
    const state = this.opts.save.state.countryside;
    this.panelCashEl.textContent = `Bargeld: ${cash} $ · Gekauft: ${state.shopPurchases ?? 0}×`;
    this.panelListEl.innerHTML = '';
    for (const good of REGIONAL_GOODS) {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.06);';
      const info = document.createElement('div');
      const name = document.createElement('div');
      const owned = state.goods?.[good.id] ?? 0;
      name.textContent = `${good.name} · ${good.price} $${owned > 0 ? ` (${owned} im Rucksack)` : ''}`;
      name.style.cssText = 'font-weight:700;';
      const desc = document.createElement('div');
      desc.textContent = good.description;
      desc.style.cssText = 'font-size:12px;color:#a8c4d8;';
      info.append(name, desc);
      const btn = document.createElement('button');
      btn.className = 'wg-countryside-buy';
      btn.type = 'button';
      btn.textContent = 'Kaufen';
      btn.dataset.good = good.id;
      btn.style.cssText = 'min-height:44px;min-width:84px;padding:8px 12px;border-radius:10px;border:1px solid rgba(150,226,106,0.5);background:rgba(150,226,106,0.16);color:#eaf7dc;font:700 14px system-ui,sans-serif;';
      btn.addEventListener('click', () => this.buyGood(good.id));
      row.append(info, btn);
      this.panelListEl.appendChild(row);
    }
  }

  private buyGood(goodId: string): void {
    const res = buyRegionalGood(this.opts.save.state.countryside, goodId, this.opts.getCash());
    if (!res.ok) {
      this.opts.bus.emit('onNotification', {
        text: res.reason === 'cash' ? 'Zu wenig Bargeld für diese Ware.' : 'Unbekannte Ware.',
        tone: 'warning',
        durationMs: 2200,
      });
      return;
    }
    this.applyCashDelta(-(res.good?.price ?? 0), `Hofladen: ${res.good?.name ?? 'Ware'}`, 'purchase');
    this.opts.save.updateCountryside(res.state);
    this.opts.save.save('auto');
    this.opts.bus.emit('onNotification', {
      text: `${res.good?.name} gekauft – regional aus Kiefernbrunn.`,
      tone: 'success',
      durationMs: 2400,
    });
    this.renderPanel();
  }

  /* ------------------------------------------------------------------ Hint & Debug */

  private showHint(text: string): void {
    if (this.hintEl.textContent !== text) this.hintEl.textContent = text;
    this.hintEl.style.display = 'block';
  }

  private hideHint(): void {
    this.hintEl.style.display = 'none';
  }

  photoMotifAt(x: number, z: number): string | null {
    return countrysidePhotoMotifAt(x, z);
  }

  getDebugState(): {
    sites: number;
    visibleSites: number;
    nearAction: string | null;
    panelOpen: boolean;
    people: number;
    cows: number;
    deer: number;
    fleeingDeer: number;
    birds: number;
    scaredBirds: number;
  } {
    let visibleSites = 0;
    for (const group of this.siteGroups.values()) if (group.visible) visibleSites += 1;
    return {
      sites: COUNTRYSIDE_SITES.length,
      visibleSites,
      nearAction: this.nearAction?.id ?? null,
      panelOpen: this.panelOpen,
      people: this.persons.length,
      cows: this.cows.length,
      deer: this.deer.length,
      fleeingDeer: this.deer.filter((d) => d.state.fleeing || d.state.fleeTimer > 0).length,
      birds: this.birds.length,
      scaredBirds: this.birds.filter((b) => b.state.scared).length,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.hintEl.remove();
    this.panelEl.remove();
    this.opts.scene.remove(this.root);
    this.opts.scene.remove(this.lifeGroup);
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    this.lifeGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    for (const mat of this.materials.values()) mat.dispose();
  }
}

void COUNTRYSIDE_SITE_BY_ID;
