import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine.ts';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import { enableBloom } from '../gfx/Materials.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import type { World } from '../world/index.ts';
import {
  COLLECTION_ITEMS,
  COLLECTION_ITEM_BY_ID,
  COLLECTION_TOTAL,
  COLLECT_RADIUS_FOOT,
  COLLECT_RADIUS_INTERACT,
  COLLECT_RADIUS_VEHICLE,
  PHOTO_MOTIF_TOTAL,
  canCollectItem,
  collectItem,
  createDefaultCollectionSave,
  detectPhotoMotif,
  formatCollectionHud,
  getCollectionMapAreas,
  getCollectionProgress,
  itemWorldY,
  registerPhoto,
  type CollectionGroupId,
  type CollectionItemDef,
  type CollectionMapArea,
  type CollectionRewardEvent,
} from './collectionData.ts';
import './collections.css';

export interface CollectionsSystemOptions {
  scene: THREE.Scene;
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  world: World;
  getPlayerInside(): { inside: boolean; interiorId: string | null };
  getInteriorScene(): THREE.Scene | null;
  getHours(): number;
  isPaused(): boolean;
  /** true, wenn E/AKTION gerade anderweitig belegt ist (Panel, Handy, Dialog, Menü). */
  isBlocked(): boolean;
  lowQuality: boolean;
  addCash(delta: number, label: string): void;
}

export interface CollectionsDebugState {
  found: string[];
  foundCount: number;
  total: number;
  hud: string;
  mapView: boolean;
  areas: CollectionMapArea[];
  groups: Array<{ id: CollectionGroupId; found: number; total: number; done: boolean; rewardClaimed: boolean }>;
  photos: string[];
  photoCount: number;
  photoTotal: number;
  albumReward: boolean;
  nearItemId: string | null;
  hintVisible: boolean;
  items: Array<{ id: string; group: CollectionGroupId; kind: string; x: number; y: number; z: number; found: boolean; interiorId: string | null }>;
}

export interface PhonePhotoResult {
  status: 'new' | 'already' | 'wrongTime' | 'none';
  motifId?: string;
}

const HUD_Z_INDEX = 27;

/**
 * Sammlungen & Foto-Aufträge (v6.1): 60 Objekte in 6 Gruppen, Foto-Erkennung für die
 * Handy-Kamera, HUD-Zähler, Belohnungen, optionale Sammelansicht. Alles additiv im Save.
 */
export class CollectionsSystem {
  private readonly options: CollectionsSystemOptions;
  private readonly scene: THREE.Scene;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly input: InputManager;
  private readonly audio: AudioEngine;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleManager;
  private readonly save: SaveManager;
  private readonly world: World;
  private readonly groundHeight: (x: number, z: number) => number;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly itemObjects = new Map<string, THREE.Group>();
  private readonly worldGroup = new THREE.Group();
  private readonly interiorGroup = new THREE.Group();
  private interiorParent: THREE.Object3D | null = null;

  private readonly hudEl: HTMLDivElement;
  private readonly hintEl: HTMLDivElement;
  private lastHudText = '';
  private nearItemId: string | null = null;
  private lastHintText = '';
  private elapsed = 0;
  private disposed = false;
  /** Sichtweite für Welt-Sammelobjekte (Niedrig/Handy kürzer) und Zeitpunkt der letzten Sichtprüfung. */
  private readonly viewDistance: number;
  private lastCullAt = -1;
  private readonly unsubscribers: Array<() => void> = [];

  constructor(options: CollectionsSystemOptions) {
    this.options = options;
    this.scene = options.scene;
    this.bus = options.bus;
    this.input = options.input;
    this.audio = options.audio;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.save = options.save;
    this.world = options.world;
    this.groundHeight = (x, z) => this.world.getGroundHeight(x, z);

    this.viewDistance = options.lowQuality ? 120 : 240;
    this.worldGroup.name = 'CollectionItemsWorld';
    this.interiorGroup.name = 'CollectionItemsInterior';
    this.interiorGroup.visible = false;
    for (let i = 0; i < COLLECTION_ITEMS.length; i += 1) {
      const def = COLLECTION_ITEMS[i]!;
      const group = this.makeItemObject(def, i);
      this.itemObjects.set(def.id, group);
      if (def.interiorId) this.interiorGroup.add(group);
      else this.worldGroup.add(group);
    }
    this.scene.add(this.worldGroup);

    this.hudEl = document.createElement('div');
    this.hudEl.className = 'wg-collections-hud';
    this.hudEl.dataset.wgCollectionsHud = 'true';
    this.hudEl.style.zIndex = String(HUD_Z_INDEX);
    options.root.appendChild(this.hudEl);

    this.hintEl = document.createElement('div');
    this.hintEl.className = 'wg-collections-hint';
    this.hintEl.dataset.wgCollectionsHint = 'true';
    this.hintEl.setAttribute('role', 'status');
    this.hintEl.hidden = true;
    options.root.appendChild(this.hintEl);

    this.unsubscribers.push(
      this.save.subscribe(() => {
        this.updateHud(true);
        this.updateAllVisibility();
      }),
    );

    this.syncFromSave();
  }

  // ------------------------------------------------------------ Öffentliche API

  syncFromSave(): void {
    if (this.disposed) return;
    this.updateAllVisibility();
    this.updateHud(true);
    this.nearItemId = null;
    this.hideHint();
  }

  isMapViewOn(): boolean {
    return this.save.state.collections?.mapView === true;
  }

  getMapAreas(): CollectionMapArea[] {
    return getCollectionMapAreas(this.save.state.collections);
  }

  /** Optionale Sammelansicht auf der Karte an/aus (wird im Save gemerkt). */
  toggleMapView(): boolean {
    const current = this.save.state.collections ?? createDefaultCollectionSave();
    const next = !current.mapView;
    this.save.setCollections({ ...current, mapView: next });
    this.save.save('phone');
    this.bus.emit('onNotification', {
      text: next
        ? 'Sammelansicht an: grobe Gebiete mit offenen Fundstücken auf der Karte.'
        : 'Sammelansicht aus.',
      tone: 'info',
      durationMs: 2200,
    });
    return next;
  }

  /**
   * Wird von der Handy-Kamera nach einem Foto aufgerufen: erkennt ein Motiv in der Nähe,
   * trägt es ins Album ein und zahlt die Belohnung aus.
   */
  handlePhonePhoto(
    data: string | null,
    pose: { x: number; z: number; hours: number; inside: boolean },
  ): PhonePhotoResult {
    if (this.disposed) return { status: 'none' };
    const detection = detectPhotoMotif(pose.x, pose.z, pose.hours, { inside: pose.inside });
    if (!detection.motif) {
      if (detection.wrongTime) {
        this.notify(
          `Foto-Motiv verpasst: „${detection.wrongTime.name}“ gibt es nur bei Nacht (20–5 Uhr).`,
          'warning',
          3200,
        );
        return { status: 'wrongTime', motifId: detection.wrongTime.id };
      }
      return { status: 'none' };
    }
    const current = this.save.state.collections ?? createDefaultCollectionSave();
    const result = registerPhoto(current, detection.motif.id, data, Date.now());
    if (result.status === 'invalid' || !result.motif) return { status: 'none' };
    if (result.status === 'already') {
      this.notify(`Motiv schon im Album: ${result.motif.name}`, 'info', 2200);
      return { status: 'already', motifId: result.motif.id };
    }
    this.save.setCollections(result.save);
    this.applyRewards(result.rewards);
    this.save.save('auto');
    this.audio.playPickup();
    this.audio.playUiClick(1480);
    const count = result.save.photoAlbum.length;
    const bonus = result.albumComplete ? ` · Album komplett! Belohnung: ${result.rewards[result.rewards.length - 1]?.label ?? ''}` : '';
    this.notify(`Foto-Motiv erkannt: ${result.motif.name} (${count}/${PHOTO_MOTIF_TOTAL})${bonus}`, 'success', 3400);
    this.updateHud(true);
    return { status: 'new', motifId: result.motif.id };
  }

  /** Debug/Test: Objekt direkt einsammeln (auch ohne Nähe). */
  collectById(itemId: string): boolean {
    if (this.disposed) return false;
    const def = COLLECTION_ITEM_BY_ID[itemId];
    if (!def) return false;
    return this.collectDef(def, false);
  }

  getDebugState(): CollectionsDebugState {
    const progress = getCollectionProgress(this.save.state.collections);
    const found = new Set(this.save.state.collections?.found ?? []);
    return {
      found: [...found],
      foundCount: found.size,
      total: COLLECTION_TOTAL,
      hud: formatCollectionHud(this.save.state.collections),
      mapView: this.isMapViewOn(),
      areas: this.getMapAreas(),
      groups: progress.groups.map((group) => ({
        id: group.id,
        found: group.found,
        total: group.total,
        done: group.done,
        rewardClaimed: group.rewardClaimed,
      })),
      photos: progress.photos.filter((photo) => photo.found).map((photo) => photo.id),
      photoCount: progress.photosFound,
      photoTotal: progress.photosTotal,
      albumReward: progress.albumRewardClaimed,
      nearItemId: this.nearItemId,
      hintVisible: !this.hintEl.hidden,
      items: COLLECTION_ITEMS.map((item) => ({
        id: item.id,
        group: item.group,
        kind: item.kind,
        x: item.x,
        y: item.y ?? itemWorldY(item, this.groundHeight),
        z: item.z,
        found: found.has(item.id),
        interiorId: item.interiorId,
      })),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.worldGroup.removeFromParent();
    this.interiorGroup.removeFromParent();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    this.hudEl.remove();
    this.hintEl.remove();
  }

  // ------------------------------------------------------------ Frame-Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;

    const info = this.options.getPlayerInside();
    this.attachInteriorGroup(info);

    const paused = this.options.isPaused();
    const blocked = this.options.isBlocked();
    const found = this.hiddenItemIds();

    // Spielerstand bestimmen (zu Fuß oder im Fahrzeug, drinnen lokale Koordinaten).
    let px = 0;
    let py = 0;
    let pz = 0;
    let inVehicle = false;
    if (info.inside) {
      const pos = this.player.controller.position;
      px = pos.x;
      py = 0;
      pz = pos.z;
    } else {
      const active = this.vehicles.active;
      if (active && !active.physics.destroyed) {
        inVehicle = true;
        px = active.physics.x;
        py = active.physics.y;
        pz = active.physics.z;
      } else {
        const pos = this.player.controller.position;
        px = pos.x;
        py = pos.y;
        pz = pos.z;
      }
    }

    // 0) Sichtbarkeit der Welt-Objekte nur in Spielernähe (spart Draw Calls/Dreiecke ferner Fundstücke).
    if (!info.inside && this.elapsed - this.lastCullAt >= 0.25) {
      this.lastCullAt = this.elapsed;
      this.updateWorldVisibility(px, pz);
    }

    // 1) Drüberlaufen (auto) – außer im Pausenmenü.
    if (!paused) {
      const radius = inVehicle ? COLLECT_RADIUS_VEHICLE : COLLECT_RADIUS_FOOT;
      for (const def of COLLECTION_ITEMS) {
        if (found.has(def.id)) continue;
        if (info.inside && !def.interiorId) continue;
        if (!info.inside && def.interiorId) continue;
        if (def.interiorId && def.interiorId !== info.interiorId) continue;
        const hit = canCollectItem(
          def,
          { x: px, y: py, z: pz },
          {
            radius: def.interiorId ? COLLECT_RADIUS_FOOT : radius,
            interiorId: info.inside ? info.interiorId : null,
            groundHeight: this.groundHeight,
          },
        );
        if (hit) {
          this.collectDef(def, false);
          found.add(def.id);
        }
      }
    }

    // 2) Nächstes Objekt für Hinweis + E/AKTION.
    let nearest: CollectionItemDef | null = null;
    let nearestDist = Infinity;
    for (const def of COLLECTION_ITEMS) {
      if (found.has(def.id)) continue;
      if (info.inside && def.interiorId !== info.interiorId) continue;
      if (!info.inside && def.interiorId) continue;
      if (
        !canCollectItem(def, { x: px, y: py, z: pz }, {
          radius: COLLECT_RADIUS_INTERACT,
          interiorId: info.inside ? info.interiorId : null,
          groundHeight: this.groundHeight,
        })
      ) {
        continue;
      }
      const d = Math.hypot(def.x - px, def.z - pz);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = def;
      }
    }
    this.nearItemId = nearest?.id ?? null;
    if (nearest && !paused && !blocked) {
      this.showHint(`E / AKTION: einsammeln – ${nearest.name} (${nearest.place})`);
      if (this.input.wasPressed('interact')) {
        this.collectDef(nearest, true);
      }
    } else {
      this.hideHint();
    }

    this.animateItems(px, pz, info.inside);
  }

  // ------------------------------------------------------------ Sammeln

  private collectDef(def: CollectionItemDef, viaInteract: boolean): boolean {
    const current = this.save.state.collections ?? createDefaultCollectionSave();
    const result = collectItem(current, def.id);
    if (!result.collected || result.already) return false;
    this.save.setCollections(result.save);
    this.applyRewards(result.rewards);
    this.save.save('auto');

    this.audio.playPickup();
    this.audio.playUiClick(viaInteract ? 1320 : 1180);

    const group = result.save.found.filter((id) => COLLECTION_ITEM_BY_ID[id]?.group === def.group).length;
    const groupDef = result.completedGroups[0];
    let text = `${def.name} gefunden (${group}/10 · Sammlung ${result.save.found.length}/${COLLECTION_TOTAL})`;
    if (groupDef) text += ` · Gruppe „${groupDef.name}“ komplett: ${groupDef.rewardLabel}!`;
    if (result.completedFull) text += ` · Volle Sammlung! ${result.rewards[result.rewards.length - 1]?.label ?? ''}`;
    this.notify(text, 'success', groupDef || result.completedFull ? 4600 : 2200);
    this.bus.emit('onPickup', {
      kind: 'cash',
      amount: 0,
      label: `Sammlung: ${def.name}`,
    });
    this.updateAllVisibility();
    this.updateHud(true);
    return true;
  }

  private applyRewards(rewards: readonly CollectionRewardEvent[]): void {
    for (const reward of rewards) {
      if (reward.kind === 'cash' && reward.amount) {
        this.options.addCash(reward.amount, reward.label);
      } else if (reward.kind === 'vehicle' && reward.vehicleId) {
        const before = this.save.state.garage.owned.includes(reward.vehicleId);
        this.save.addOwnedVehicle(reward.vehicleId);
        if (!before) {
          this.notify(`Fahrzeug freigeschaltet: ${reward.vehicleId} steht in deiner Garage (${reward.label}).`, 'success', 4200);
        }
      } else if (reward.kind === 'outfit' && reward.outfitId) {
        const unlocked = this.save.unlockOutfit(reward.outfitId);
        if (unlocked) {
          this.notify('Outfit „König“ freigeschaltet – im Kleiderschrank verfügbar.', 'success', 4200);
        }
      }
    }
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' = 'info', durationMs = 2400): void {
    this.bus.emit('onNotification', { text, tone, durationMs });
  }

  // ------------------------------------------------------------ Darstellung

  private makeItemObject(def: CollectionItemDef, index: number): THREE.Group {
    const group = new THREE.Group();
    group.name = `CollectionItem_${def.id}`;
    const mat = (color: number, bright = 1.25): THREE.MeshBasicMaterial => {
      const material = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
      material.color.setHex(color);
      if (!this.options.lowQuality) material.color.multiplyScalar(bright);
      this.materials.push(material);
      return material;
    };
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
      this.geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      enableBloom(mesh);
      group.add(mesh);
      return mesh;
    };
    switch (def.group) {
      case 'packages': {
        add(new THREE.BoxGeometry(0.55, 0.42, 0.55), mat(0xffb347));
        add(new THREE.BoxGeometry(0.57, 0.08, 0.12), mat(0x8a4a1c, 1), 0, 0, 0);
        break;
      }
      case 'postcards': {
        add(new THREE.BoxGeometry(0.72, 0.06, 0.48), mat(0x59e6ff));
        add(new THREE.BoxGeometry(0.3, 0.065, 0.3), mat(0xfff3c4, 1), 0.18, 0, -0.06);
        break;
      }
      case 'charms': {
        const ring = add(new THREE.TorusGeometry(0.24, 0.075, 8, 18), mat(0x3fe06a));
        ring.rotation.x = Math.PI / 2;
        add(new THREE.SphereGeometry(0.11, 8, 8), mat(0xffe066), 0, 0.16, 0);
        break;
      }
      case 'vinyls': {
        const disc = add(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 22), mat(0x6a3fa0));
        disc.rotation.x = Math.PI / 2;
        const label = add(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 16), mat(0xff5fd2));
        label.rotation.x = Math.PI / 2;
        break;
      }
      case 'tools': {
        add(new THREE.BoxGeometry(0.62, 0.13, 0.16), mat(0xff8a3d));
        const head = add(new THREE.TorusGeometry(0.17, 0.065, 6, 14), mat(0xd9dde3));
        head.position.x = 0.36;
        break;
      }
      case 'coins':
      default: {
        const coin = add(new THREE.CylinderGeometry(0.3, 0.3, 0.07, 22), mat(0xffd23f));
        coin.rotation.x = Math.PI / 2;
        const inner = add(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 16), mat(0xfff0a6, 1.15));
        inner.rotation.x = Math.PI / 2;
        break;
      }
    }
    const restY = def.interiorId ? 0 : def.y !== null ? def.y - 1.0 : this.groundHeight(def.x, def.z);
    const baseY = restY + 1.0;
    group.position.set(def.x, baseY, def.z);
    group.userData.baseY = baseY;
    group.userData.phase = index * 0.7;
    return group;
  }

  private animateItems(px: number, pz: number, inside: boolean): void {
    const found = this.save.state.collections?.found ?? [];
    const foundSet = new Set(found);
    for (let i = 0; i < COLLECTION_ITEMS.length; i += 1) {
      const def = COLLECTION_ITEMS[i]!;
      const obj = this.itemObjects.get(def.id);
      if (!obj || !obj.visible || foundSet.has(def.id)) continue;
      if (inside !== Boolean(def.interiorId)) continue;
      // Nur Objekte in der Nähe animieren (Handy-FPS).
      if (Math.hypot(def.x - px, def.z - pz) > 140) continue;
      const baseY = Number(obj.userData.baseY) || 0;
      const phase = Number(obj.userData.phase) || 0;
      obj.position.y = baseY + Math.sin(this.elapsed * 2.1 + phase) * 0.12;
      obj.rotation.y = this.elapsed * 1.1 + phase;
    }
  }

  /** Welt-Sammelobjekte außerhalb der Sichtweite ausblenden (der Renderer überspringt unsichtbare Meshes). */
  private updateWorldVisibility(px: number, pz: number): void {
    const hidden = this.hiddenItemIds();
    const maxDistSq = this.viewDistance * this.viewDistance;
    for (const def of COLLECTION_ITEMS) {
      if (def.interiorId) continue;
      const obj = this.itemObjects.get(def.id);
      if (!obj) continue;
      const dx = def.x - px;
      const dz = def.z - pz;
      obj.visible = !hidden.has(def.id) && dx * dx + dz * dz <= maxDistSq;
    }
  }

  private attachInteriorGroup(info: { inside: boolean; interiorId: string | null }): void {
    const scene = info.inside ? this.options.getInteriorScene() : null;
    if (scene) {
      if (this.interiorParent !== scene) {
        this.interiorGroup.removeFromParent();
        scene.add(this.interiorGroup);
        this.interiorParent = scene;
      }
      this.interiorGroup.visible = true;
    } else {
      if (this.interiorParent !== null) {
        this.interiorGroup.removeFromParent();
        this.interiorParent = null;
      }
      this.interiorGroup.visible = false;
    }
    const found = this.hiddenItemIds();
    for (const def of COLLECTION_ITEMS) {
      if (!def.interiorId) continue;
      const obj = this.itemObjects.get(def.id);
      if (obj) obj.visible = !found.has(def.id) && info.inside && info.interiorId === def.interiorId;
    }
  }

  /** Gefundene und beim Hehler verkaufte Objekte (verkaufte bleiben dauerhaft weg). */
  private hiddenItemIds(): Set<string> {
    const hidden = new Set<string>(this.save.state.collections?.found ?? []);
    const sold = this.save.state.fence?.soldCollectibles ?? [];
    for (const id of sold) hidden.add(id);
    return hidden;
  }

  private updateAllVisibility(): void {
    const found = this.hiddenItemIds();
    const info = this.options.getPlayerInside();
    for (const def of COLLECTION_ITEMS) {
      const obj = this.itemObjects.get(def.id);
      if (!obj) continue;
      if (def.interiorId) {
        obj.visible = !found.has(def.id) && info.inside && info.interiorId === def.interiorId;
      } else {
        obj.visible = !found.has(def.id);
      }
    }
  }

  private updateHud(force = false): void {
    const text = formatCollectionHud(this.save.state.collections);
    if (!force && text === this.lastHudText) return;
    this.lastHudText = text;
    if (this.hudEl.textContent !== text) this.hudEl.textContent = text;
    this.hudEl.hidden = false;
  }

  private showHint(text: string): void {
    if (text !== this.lastHintText) {
      this.lastHintText = text;
      this.hintEl.textContent = text;
    }
    this.hintEl.hidden = false;
  }

  private hideHint(): void {
    if (!this.hintEl.hidden) this.hintEl.hidden = true;
  }
}

