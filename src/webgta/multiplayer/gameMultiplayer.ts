import * as THREE from 'three';
import { VehicleRig } from '../vehicle/VehicleRig.ts';
import { VehicleTemplateCache } from '../vehicle/VehicleAssets.ts';
import { getVehicleSpec, type VehicleSpec } from '../vehicle/vehicleData.ts';
import {
  INTERPOLATION_DELAY_MS,
  sanitizeColor,
  sanitizeVehicle,
  type DriverState,
  type MultiplayerVehicleId,
} from './protocol.ts';
import { InterpolationBuffer } from './remotePlayers.ts';

/** Erzeugt eine Namens-Plakette als Sprite (lesbar über dem Auto, günstig auf Handys). */
function createNameLabel(name: string): { sprite: THREE.Sprite; setText(text: string): void; dispose(): void } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(3.4, 0.85, 1);
  sprite.renderOrder = 20;

  let current = '';
  const draw = (text: string): void => {
    if (!ctx || text === current) return;
    current = text;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 30px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = Math.min(canvas.width - 12, ctx.measureText(text).width + 32);
    const x = (canvas.width - width) / 2;
    ctx.fillStyle = 'rgba(6, 10, 22, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x, 10, width, 44, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#eaf2ff';
    ctx.fillText(text, canvas.width / 2, 33, canvas.width - 28);
    texture.needsUpdate = true;
  };
  draw(name);

  return {
    sprite,
    setText: (text: string) => draw(text),
    dispose: () => {
      material.dispose();
      texture.dispose();
    },
  };
}

interface Avatar {
  id: string;
  name: string;
  buffer: InterpolationBuffer;
  rig: VehicleRig | null;
  rigModel: MultiplayerVehicleId | null;
  rigColor: number;
  rigSpec: VehicleSpec | null;
  marker: THREE.Mesh;
  markerMaterial: THREE.MeshBasicMaterial;
  label: ReturnType<typeof createNameLabel>;
  visible: boolean;
  lastState: DriverState | null;
}

export interface RemoteAvatarsOptions {
  scene: THREE.Scene;
  getGroundHeight: (x: number, z: number) => number;
}

/**
 * Stellt fremde Spieler in der 3D-Welt dar: Auto mit gewähltem Modell/Lack an interpolierter
 * Position/Blickrichtung, Namensschild darüber; zu Fuß ein einfacher Marker.
 */
export class RemoteAvatars {
  private readonly scene: THREE.Scene;
  private readonly getGroundHeight: (x: number, z: number) => number;
  private readonly templates = new VehicleTemplateCache();
  private readonly avatars = new Map<string, Avatar>();
  private disposed = false;

  constructor(options: RemoteAvatarsOptions) {
    this.scene = options.scene;
    this.getGroundHeight = options.getGroundHeight;
  }

  /** Legt fehlende Spieler an und entfernt nicht mehr vorhandene. */
  syncPlayers(players: ReadonlyArray<{ id: string; name: string }>): void {
    if (this.disposed) return;
    const wanted = new Set(players.map((player) => player.id));
    for (const [id, avatar] of this.avatars) {
      if (!wanted.has(id)) {
        this.removeAvatar(id, avatar);
      }
    }
    for (const player of players) {
      const existing = this.avatars.get(player.id);
      if (existing) {
        existing.name = player.name;
        existing.label.setText(player.name);
        continue;
      }
      this.createAvatar(player.id, player.name);
    }
  }

  pushState(id: string, state: DriverState, receivedAt: number): void {
    if (this.disposed) return;
    let avatar = this.avatars.get(id);
    if (!avatar) {
      avatar = this.createAvatar(id, id);
    }
    avatar.buffer.push(state, receivedAt);
  }

  update(dt: number, now: number, cameraPosition?: THREE.Vector3): void {
    if (this.disposed) return;
    for (const avatar of this.avatars.values()) {
      const state = avatar.buffer.sample(now, INTERPOLATION_DELAY_MS);
      if (!state) {
        if (avatar.visible) this.setAvatarVisible(avatar, false);
        continue;
      }
      if (!avatar.visible) this.setAvatarVisible(avatar, true);
      avatar.lastState = state;
      const groundY = this.getGroundHeight(state.x, state.z);
      if (state.inCar) {
        this.ensureRig(avatar, sanitizeVehicle(state.model), sanitizeColor(state.color));
        const rig = avatar.rig;
        if (rig) {
          rig.root.visible = true;
          rig.root.position.set(state.x, groundY, state.z);
          rig.root.rotation.y = state.h;
          rig.setBodyColor(sanitizeColor(state.color));
          rig.setSpotEnabled(false);
          rig.setWipers(false);
          rig.updateVisual(dt, {
            vLong: state.s,
            speed: Math.abs(state.s),
            steer: 0,
            accel: 0,
            braking: false,
            handbrake: false,
            nitroActive: false,
            indicator: 0,
            healthFrac: 1,
            lightbarOn: false,
            engineOn: true,
          });
          if (cameraPosition) {
            const distSq = (state.x - cameraPosition.x) ** 2 + (state.z - cameraPosition.z) ** 2;
            rig.setLod(distSq > 62 * 62);
          }
        }
        avatar.marker.visible = false;
        const height = avatar.rigSpec?.height ?? 1.6;
        avatar.label.sprite.position.set(state.x, groundY + height + 0.85, state.z);
      } else {
        if (avatar.rig) avatar.rig.root.visible = false;
        avatar.marker.visible = true;
        avatar.marker.position.set(state.x, groundY + 0.95, state.z);
        avatar.markerMaterial.color.setHex(sanitizeColor(state.color));
        avatar.label.sprite.position.set(state.x, groundY + 2.35, state.z);
      }
    }
  }

  /** Nur für Tests/Diagnose: sichtbare fremde Spieler mit Position/Zustand. */
  getDebugState(): Array<{
    id: string;
    name: string;
    visible: boolean;
    inCar: boolean;
    x: number;
    z: number;
    h: number;
    model: string;
    color: number;
  }> {
    return Array.from(this.avatars.values()).map((avatar) => ({
      id: avatar.id,
      name: avatar.name,
      visible: avatar.visible,
      inCar: avatar.lastState?.inCar ?? false,
      x: avatar.lastState?.x ?? 0,
      z: avatar.lastState?.z ?? 0,
      h: avatar.lastState?.h ?? 0,
      model: avatar.lastState?.model ?? '',
      color: avatar.lastState?.color ?? 0,
    }));
  }

  clear(): void {
    for (const [id, avatar] of this.avatars) {
      this.removeAvatar(id, avatar);
    }
    this.avatars.clear();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
  }

  private createAvatar(id: string, name: string): Avatar {
    const label = createNameLabel(name);
    this.scene.add(label.sprite);
    const markerMaterial = new THREE.MeshBasicMaterial({ color: 0x38d9ff });
    const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.5, 1.8, 12), markerMaterial);
    marker.visible = false;
    this.scene.add(marker);
    const avatar: Avatar = {
      id,
      name,
      buffer: new InterpolationBuffer(),
      rig: null,
      rigModel: null,
      rigColor: -1,
      rigSpec: null,
      marker,
      markerMaterial,
      label,
      visible: true,
      lastState: null,
    };
    this.avatars.set(id, avatar);
    return avatar;
  }

  private ensureRig(avatar: Avatar, model: MultiplayerVehicleId, color: number): void {
    if (avatar.rig && avatar.rigModel !== model) {
      // Modellwechsel (z. B. anderes Auto gekapert): alte Rig sauber ersetzen.
      this.scene.remove(avatar.rig.root);
      avatar.rig.dispose();
      avatar.rig = null;
      avatar.rigModel = null;
    }
    if (!avatar.rig) {
      const spec = getVehicleSpec(model);
      const rig = new VehicleRig(spec);
      rig.setBodyColor(color);
      rig.setSpotEnabled(false);
      this.scene.add(rig.root);
      avatar.rig = rig;
      avatar.rigModel = model;
      avatar.rigSpec = spec;
      avatar.rigColor = color;
      if (spec.glb) {
        const target = avatar;
        void this.templates.load(spec.glb, spec).then((template) => {
          if (!template || this.disposed || target.rig !== rig) return;
          if (!rig.usesTemplate) {
            rig.setBodyColor(target.rigColor);
            rig.applyTemplate(template);
            rig.setBodyColor(target.rigColor);
          }
        });
      }
    }
    avatar.rigColor = color;
    if (avatar.rigModel) avatar.rigSpec = getVehicleSpec(avatar.rigModel);
  }

  private setAvatarVisible(avatar: Avatar, visible: boolean): void {
    avatar.visible = visible;
    avatar.label.sprite.visible = visible;
    if (!visible) {
      if (avatar.rig) avatar.rig.root.visible = false;
      avatar.marker.visible = false;
    }
  }

  private removeAvatar(id: string, avatar: Avatar): void {
    this.scene.remove(avatar.label.sprite);
    avatar.label.dispose();
    this.scene.remove(avatar.marker);
    avatar.marker.geometry.dispose();
    avatar.markerMaterial.dispose();
    if (avatar.rig) {
      this.scene.remove(avatar.rig.root);
      avatar.rig.dispose();
    }
    avatar.buffer.clear();
    this.avatars.delete(id);
  }
}
