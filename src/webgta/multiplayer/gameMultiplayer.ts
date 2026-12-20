import * as THREE from 'three';
import { EMOTE_LABELS, EMOTE_DURATION_MS } from './protocol.ts';
import { VehicleRig } from '../vehicle/VehicleRig.ts';
import { VehicleTemplateCache } from '../vehicle/VehicleAssets.ts';
import { getVehicleSpec, type VehicleSpec } from '../vehicle/vehicleData.ts';
import {
  INTERPOLATION_DELAY_MS,
  sanitizeColor,
  sanitizeVehicle,
  type DriverState,
  type EmoteId,
  type FxEvent,
  type MultiplayerVehicleId,
} from './protocol.ts';
import { InterpolationBuffer } from './remotePlayers.ts';
import { VISIBLE_DISTANCE_M } from './activities.ts';

interface LabelState {
  name: string;
  hp: number;
  emote: string;
  crewColor: number;
}

/** Erzeugt eine Namens-Plakette als Sprite (lesbar über dem Auto, günstig auf Handys). */
function createNameLabel(name: string): {
  sprite: THREE.Sprite;
  setStatus(status: LabelState): void;
  dispose(): void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 96;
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
  sprite.scale.set(4.2, 1.26, 1);
  sprite.renderOrder = 20;

  let currentKey = '';
  const draw = (status: LabelState): void => {
    if (!ctx) return;
    const key = `${status.name}|${Math.round(status.hp * 20)}|${status.emote}|${status.crewColor}`;
    if (key === currentKey) return;
    currentKey = key;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 28px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = Math.min(canvas.width - 12, Math.max(90, ctx.measureText(status.name).width + 32));
    const x = (canvas.width - width) / 2;
    ctx.fillStyle = 'rgba(6, 10, 22, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x, 6, width, 42, 14);
    ctx.fill();
    const crewHex = status.crewColor >= 0 ? `#${(status.crewColor & 0xffffff).toString(16).padStart(6, '0')}` : '';
    ctx.strokeStyle = crewHex || 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = crewHex ? 3 : 2;
    ctx.stroke();
    ctx.fillStyle = crewHex || '#eaf2ff';
    ctx.fillText(status.name, canvas.width / 2, 27, canvas.width - 28);
    // HP-Balken unter dem Namen (nur wenn sichtbar beschädigt).
    if (status.hp < 0.995) {
      const barW = Math.min(width, 150);
      const bx = (canvas.width - barW) / 2;
      ctx.fillStyle = 'rgba(6, 10, 22, 0.8)';
      ctx.fillRect(bx, 51, barW, 8);
      ctx.fillStyle = status.hp > 0.5 ? '#4ade80' : status.hp > 0.25 ? '#ffd23f' : '#ff5d7a';
      ctx.fillRect(bx + 1, 52, Math.max(0, (barW - 2) * Math.max(0, Math.min(1, status.hp))), 6);
    }
    if (status.emote) {
      ctx.font = 'bold 24px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = 'rgba(6, 10, 22, 0.82)';
      const ew = Math.min(canvas.width - 12, ctx.measureText(status.emote).width + 26);
      const ex = (canvas.width - ew) / 2;
      ctx.beginPath();
      ctx.roundRect(ex, 61, ew, 32, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 210, 63, 0.6)';
      ctx.stroke();
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(status.emote, canvas.width / 2, 78, canvas.width - 28);
    }
    texture.needsUpdate = true;
  };
  draw({ name, hp: 1, emote: '', crewColor: -1 });

  return {
    sprite,
    setStatus: (status: LabelState) => draw(status),
    dispose: () => {
      material.dispose();
      texture.dispose();
    },
  };
}

interface Avatar {
  id: string;
  name: string;
  crewColor: number;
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
  emote: EmoteId | null;
  emoteUntil: number;
  horn: boolean;
}

interface FxEffect {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  grow: number;
}

const FX_LIFETIME: Record<FxEvent['kind'], number> = {
  shot: 0.16,
  hit: 0.22,
  explosion: 0.55,
  firework: 0.85,
};

const FX_COLOR: Record<FxEvent['kind'], number> = {
  shot: 0xffe08a,
  hit: 0xffb060,
  explosion: 0xff7a3c,
  firework: 0x9be8ff,
};

const FX_MAX_ACTIVE = 14;

export interface RemoteAvatarsOptions {
  scene: THREE.Scene;
  getGroundHeight: (x: number, z: number) => number;
}

function sanitizeCrewColor(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return -1;
  const int = Math.trunc(value);
  return int >= 0 && int <= 0xffffff ? int : -1;
}

/**
 * Stellt fremde Spieler in der 3D-Welt dar: Auto mit gewähltem Modell/Lack an interpolierter
 * Position/Blickrichtung, Namensschild darüber (mit HP-Balken und Emote), zu Fuß ein einfacher
 * Marker. Zusätzlich werden Schuss-/Explosions-/Feuerwerk-Ereignisse anderer Spieler kurz
 * dargestellt (nur Optik, keine Schusslogik).
 */
export class RemoteAvatars {
  private readonly scene: THREE.Scene;
  private readonly getGroundHeight: (x: number, z: number) => number;
  private readonly templates = new VehicleTemplateCache();
  private readonly avatars = new Map<string, Avatar>();
  private readonly fx: FxEffect[] = [];
  private readonly fxGeo = new THREE.SphereGeometry(1, 8, 6);
  private disposed = false;

  constructor(options: RemoteAvatarsOptions) {
    this.scene = options.scene;
    this.getGroundHeight = options.getGroundHeight;
  }

  /** Legt fehlende Spieler an und entfernt nicht mehr vorhandene. */
  syncPlayers(players: ReadonlyArray<{ id: string; name: string; crewColor?: number }>): void {
    if (this.disposed) return;
    const wanted = new Set(players.map((player) => player.id));
    for (const [id, avatar] of this.avatars) {
      if (!wanted.has(id)) {
        this.removeAvatar(id, avatar);
      }
    }
    for (const player of players) {
      const existing = this.avatars.get(player.id);
      const crewColor = sanitizeCrewColor(player.crewColor);
      if (existing) {
        existing.name = player.name;
        existing.crewColor = crewColor;
        continue;
      }
      const avatar = this.createAvatar(player.id, player.name);
      avatar.crewColor = crewColor;
    }
  }

  /** Positionen fremder Spieler für die Karte (Crew-Farbe, sonst Fahrzeugfarbe). */
  getMapMarkers(): Array<{ x: number; z: number; color: string; label: string }> {
    const out: Array<{ x: number; z: number; color: string; label: string }> = [];
    for (const avatar of this.avatars.values()) {
      const state = avatar.lastState;
      if (!state) continue;
      const color = avatar.crewColor >= 0 ? avatar.crewColor : sanitizeColor(state.color);
      out.push({ x: state.x, z: state.z, color: `#${(color & 0xffffff).toString(16).padStart(6, '0')}`, label: avatar.name });
    }
    return out;
  }

  pushState(id: string, state: DriverState, receivedAt: number): void {
    if (this.disposed) return;
    let avatar = this.avatars.get(id);
    if (!avatar) {
      avatar = this.createAvatar(id, id);
    }
    avatar.buffer.push(state, receivedAt);
  }

  /** Zeigt eine Geste über dem Spieler (Name + Emote-Text) für kurze Zeit. */
  showEmote(id: string, emote: EmoteId, now: number): void {
    if (this.disposed) return;
    const avatar = this.avatars.get(id);
    if (!avatar) return;
    avatar.emote = emote;
    avatar.emoteUntil = now + EMOTE_DURATION_MS;
  }

  /** Kurzes Darstellungs-Ereignis eines anderen Spielers (Schuss, Explosion, Feuerwerk). */
  pushFx(fx: FxEvent): void {
    if (this.disposed) return;
    if (this.fx.length >= FX_MAX_ACTIVE) {
      const oldest = this.fx.shift();
      if (oldest) this.removeEffect(oldest);
    }
    const material = new THREE.MeshBasicMaterial({
      color: FX_COLOR[fx.kind],
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.fxGeo, material);
    mesh.position.set(fx.x, fx.y, fx.z);
    const radius = fx.kind === 'shot' ? 0.22 : fx.kind === 'hit' ? 0.35 : fx.kind === 'explosion' ? 1.6 : 0.8;
    mesh.scale.setScalar(radius);
    // Schuss: kleines Leucht-Geschoss etwas in Schussrichtung versetzen, damit man die Richtung sieht.
    if (fx.kind === 'shot' || fx.kind === 'firework') {
      const len = fx.kind === 'shot' ? 6 : 3;
      mesh.position.x += fx.dx * len;
      mesh.position.y += fx.dy * len;
      mesh.position.z += fx.dz * len;
    }
    mesh.renderOrder = 15;
    this.scene.add(mesh);
    this.fx.push({
      mesh,
      material,
      life: FX_LIFETIME[fx.kind],
      maxLife: FX_LIFETIME[fx.kind],
      grow: fx.kind === 'explosion' ? 3.2 : fx.kind === 'firework' ? 3.6 : 0.6,
    });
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
      // Sichtweite: weit entfernte Spieler nicht rendern (Performance auf Handys).
      let far = false;
      if (cameraPosition) {
        const dist = Math.hypot(state.x - cameraPosition.x, state.z - cameraPosition.z);
        far = dist > VISIBLE_DISTANCE_M;
      }
      const show = !far;
      avatar.label.sprite.visible = show;
      if (!show) {
        if (avatar.rig) avatar.rig.root.visible = false;
        avatar.marker.visible = false;
        avatar.horn = false;
        continue;
      }
      const groundY = this.getGroundHeight(state.x, state.z);
      const hp = state.hp ?? 1;
      const emoteActive = avatar.emote !== null && now < avatar.emoteUntil;
      if (avatar.emote !== null && !emoteActive) avatar.emote = null;
      const emoteLabel = avatar.emote ? EMOTE_LABELS[avatar.emote] : '';
      avatar.label.setStatus({ name: avatar.name, hp, emote: emoteLabel, crewColor: avatar.crewColor });

      const hornOn = state.horn === true;
      if (hornOn && !avatar.horn && !emoteActive) {
        avatar.emote = 'horn';
        avatar.emoteUntil = now + 900;
      }
      avatar.horn = hornOn;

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
            indicator: state.indicator ?? 0,
            healthFrac: hp,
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
        avatar.label.sprite.position.set(state.x, groundY + height + 1.1, state.z);
      } else {
        if (avatar.rig) avatar.rig.root.visible = false;
        avatar.marker.visible = true;
        avatar.marker.position.set(state.x, groundY + 0.95, state.z);
        avatar.markerMaterial.color.setHex(sanitizeColor(state.color));
        avatar.label.sprite.position.set(state.x, groundY + 2.6, state.z);
      }
    }
    for (let i = this.fx.length - 1; i >= 0; i -= 1) {
      const effect = this.fx[i]!;
      effect.life -= dt;
      if (effect.life <= 0) {
        this.removeEffect(effect);
        this.fx.splice(i, 1);
        continue;
      }
      const t = 1 - effect.life / effect.maxLife;
      effect.material.opacity = Math.max(0, 1 - t) * 0.95;
      effect.mesh.scale.multiplyScalar(1 + effect.grow * dt);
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
    hp: number;
    emote: string | null;
    horn: boolean;
    indicator: number;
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
      hp: avatar.lastState?.hp ?? 1,
      emote: avatar.emote,
      horn: avatar.lastState?.horn === true,
      indicator: avatar.lastState?.indicator ?? 0,
    }));
  }

  clear(): void {
    for (const [id, avatar] of this.avatars) {
      this.removeAvatar(id, avatar);
    }
    this.avatars.clear();
    for (const effect of this.fx) this.removeEffect(effect);
    this.fx.length = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    this.fxGeo.dispose();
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
      crewColor: -1,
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
      emote: null,
      emoteUntil: 0,
      horn: false,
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

  private removeEffect(effect: FxEffect): void {
    this.scene.remove(effect.mesh);
    effect.material.dispose();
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
