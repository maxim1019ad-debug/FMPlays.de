import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WeaponId, WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import type { VehicleManager } from '../vehicle/VehicleManager';
import type { World } from '../world';
import { POIS } from '../world';
import {
  VENT_CRAWL_SPEED,
  VENT_TUNNEL_LENGTH,
  advanceVentCrawl,
  beginEscape,
  formatPrisonTimer,
  openVentShaft,
  prisonBribeCost,
  startPrison,
  startVentCrawl,
  tickPrison,
  type PrisonState,
} from './justice';
import './prison.css';

export interface ArrestInfo {
  level: number;
  fine: number;
  sentenceSec: number;
  armed: boolean;
  resisted: boolean;
}

export interface PrisonSystemOptions {
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  player: PlayerModule;
  world: World;
  save: SaveManager;
  audio: AudioEngine | null;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  input: InputManager;
  vehicles: VehicleManager;
  /** Optionaler Zufallsgenerator (ungenutzt, nur Schnittstelle). */
  random?: () => number;
}

type ReleaseReason = 'served' | 'vent' | 'bribe';
type EscapeRoute = ReleaseReason | null;

// Lokale Maße der Gefängnis-Szene (Weltkoordinaten = site + lokal).
const CELL = { minX: -2.7, maxX: 2.7, minZ: 0.3, maxZ: 5.7 };
const CORRIDOR = { minX: -5.8, maxX: -3.3, minZ: -3.35, maxZ: 11.7 };
const CELL_DOOR = { minZ: 1.8, maxZ: 3.2 };
const VENT_POS = { x: 0, z: 5.7 };
const GUARD_POS = { x: -4.5, z: 2.5 };
const EXIT_POS = { x: -4.5, z: -3.0 };
// Kriechweg im Lüftungsschacht: erst nach hinten (+z), dann links (-x) in den Gang.
const CRAWL_SEG1 = 5.7;
const CRAWL_LEN = VENT_TUNNEL_LENGTH;

interface BribeAnim {
  time: number;
  cost: number;
  fromX: number;
  fromY: number;
  fromZ: number;
  paid: boolean;
  doorStarted: boolean;
}

/**
 * Gefängnis im Polizeipräsidium als spielbare 3D-Szene:
 * - Kurze Verhaftungsszene (Ausweis abgeben, Ausrüstung konfisziert).
 * - In der Zelle: Spieler läuft selbst zum Lüftungsschacht, öffnet ihn (E/AKTION),
 *   kriecht selbst durch den Gang, läuft im Flur zur Ausgangstür, öffnet sie und geht hinaus.
 * - Wächter bestechen: Geldübergabe sichtbar (Geldschein wandert zum Wächter, der es nimmt),
 *   danach öffnen sich Zellentür und Ausgang.
 * - Nach der Entlassung steht draußen ein Auto bereit.
 * Der Zustand wird additiv im Spielstand (justice.prison) gespeichert.
 */
export class PrisonSystem {
  private readonly opts: PrisonSystemOptions;
  private readonly overlay: HTMLDivElement;
  private readonly cardEl: HTMLDivElement;
  private readonly kickerEl: HTMLParagraphElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly timerEl: HTMLDivElement;
  private readonly statusEl: HTMLParagraphElement;
  private readonly progressEl: HTMLDivElement;
  private readonly progressFill: HTMLSpanElement;
  private readonly ventBtn: HTMLButtonElement;
  private readonly bribeBtn: HTMLButtonElement;
  private readonly doorBtn: HTMLButtonElement;
  private prison: PrisonState | null = null;
  private disposed = false;
  private lastSavedSig = '';

  // Welt-Szene
  private readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private built = false;
  private site = { x: 0, y: 0, z: 0 };
  private grateHost: THREE.Group | null = null;
  private cellDoor: THREE.Group | null = null;
  private exitDoor: THREE.Mesh | null = null;
  private guard: THREE.Group | null = null;
  private guardArm: THREE.Group | null = null;
  private money: THREE.Mesh | null = null;
  private ventAnim = 0;
  private cellDoorAnim = 0;
  private exitDoorAnim = 0;
  private guardStep = 0;

  // Ablauf
  private lastValid = { x: 0, z: 3.0 };
  private corridor = false;
  private exitOpened = false;
  private usedVent = false;
  private escapeRoute: EscapeRoute = null;
  private bribeAnim: BribeAnim | null = null;
  private frozen = { x: 0, z: 3.0 };
  private carSpawned = false;
  private lastStatus = '';

  constructor(options: PrisonSystemOptions) {
    this.opts = options;
    this.overlay = document.createElement('div');
    this.overlay.className = 'wg-prison';
    this.overlay.hidden = true;
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-label', 'Gefängnis');

    this.cardEl = document.createElement('div');
    this.cardEl.className = 'wg-prison__card';
    this.kickerEl = document.createElement('p');
    this.kickerEl.className = 'wg-prison__kicker';
    this.titleEl = document.createElement('h2');
    this.titleEl.className = 'wg-prison__title';
    this.timerEl = document.createElement('div');
    this.timerEl.className = 'wg-prison__timer';
    this.timerEl.textContent = '00:00';
    this.statusEl = document.createElement('p');
    this.statusEl.className = 'wg-prison__status';
    this.progressEl = document.createElement('div');
    this.progressEl.className = 'wg-prison__progress';
    this.progressEl.hidden = true;
    this.progressFill = document.createElement('span');
    this.progressEl.appendChild(this.progressFill);
    const actions = document.createElement('div');
    actions.className = 'wg-prison__actions';
    this.ventBtn = document.createElement('button');
    this.ventBtn.type = 'button';
    this.ventBtn.className = 'wg-prison__btn';
    this.ventBtn.dataset.action = 'vent';
    this.ventBtn.addEventListener('click', () => this.handleVentAction());
    this.bribeBtn = document.createElement('button');
    this.bribeBtn.type = 'button';
    this.bribeBtn.className = 'wg-prison__btn wg-prison__btn--gold';
    this.bribeBtn.dataset.action = 'bribe';
    this.bribeBtn.addEventListener('click', () => this.handleBribeAction());
    this.doorBtn = document.createElement('button');
    this.doorBtn.type = 'button';
    this.doorBtn.className = 'wg-prison__btn';
    this.doorBtn.dataset.action = 'door';
    this.doorBtn.textContent = 'Ausgangstür öffnen';
    this.doorBtn.addEventListener('click', () => this.handleExitAction());
    actions.append(this.ventBtn, this.bribeBtn, this.doorBtn);
    const note = document.createElement('p');
    note.className = 'wg-prison__note';
    note.textContent = 'E / AKTION: handeln · W / Joystick: laufen und kriechen';
    this.cardEl.append(this.kickerEl, this.titleEl, this.timerEl, this.statusEl, this.progressEl, actions, note);
    this.overlay.appendChild(this.cardEl);
    options.root.appendChild(this.overlay);

    this.group.visible = false;
    this.opts.scene.add(this.group);
  }

  isActive(): boolean {
    return this.prison?.active === true;
  }

  getState(): PrisonState | null {
    return this.prison ? { ...this.prison, escape: this.prison.escape ? { ...this.prison.escape } : null } : null;
  }

  /**
   * Wird vom PoliceSystem bei der Verhaftung aufgerufen:
   * Ausrüstung konfiszieren, Szene starten, Spieler in die Zelle setzen.
   */
  arrest(info: ArrestInfo): void {
    if (this.disposed) return;
    this.ensureBuilt();
    const level = Math.max(1, Math.min(5, Math.round(info.level || 1)));
    const prison = startPrison(level);
    this.prison = prison;

    // Ausrüstung weg: alle Schusswaffen leer, Fäuste in der Hand.
    const weapons = this.opts.player.combat;
    weapons.equip('fists');
    const guns: readonly WeaponId[] = ['pistol', 'smg', 'shotgun'];
    for (const id of guns) {
      weapons.setAmmo(id, 0, 0);
      this.opts.save.setWeaponSlot(id, 0, 0);
    }
    this.opts.save.updateWeapons({ active: 'fists' });

    this.corridor = false;
    this.exitOpened = false;
    this.usedVent = false;
    this.escapeRoute = null;
    this.bribeAnim = null;
    this.ventAnim = 0;
    this.cellDoorAnim = 0;
    this.exitDoorAnim = 0;
    this.guardStep = 0;
    this.carSpawned = false;
    this.lastStatus = '';
    this.hideMoney();
    this.lastValid = { x: 0, z: 3.0 };
    this.frozen = { x: 0, z: 3.0 };

    const spot = this.localToWorld(0, 0, 3.0);
    this.opts.player.controller.dead = false;
    this.opts.player.controller.deadTimer = 0;
    this.opts.player.controller.teleport(spot.x, spot.y, spot.z, 0);
    this.opts.player.camera.setYaw(0);
    this.opts.player.setOnFoot(true);
    this.opts.save.updatePlayer({ x: spot.x, y: spot.y, z: spot.z, heading: 0 });

    this.group.visible = true;
    this.overlay.hidden = false;
    this.opts.root.classList.add('wg-in-prison');
    this.opts.audio?.playDoorSlam();
    this.opts.save.updateJustice({
      arrests: this.opts.save.state.justice.arrests + 1,
      prison: this.toSave(prison),
    });
    this.opts.save.save('auto');
    this.lastSavedSig = '';
    this.render();
  }

  /** Jeden Frame aufrufen (nach player.update), solange das Gefängnis aktiv ist. */
  tick(dt: number): void {
    if (this.disposed || !this.prison?.active) return;
    const step = Math.min(Math.max(dt, 0), 0.1);
    const result = tickPrison(this.prison, step);
    this.prison = result.state;
    if (result.event === 'sceneDone') {
      this.opts.audio?.playDoorSlam();
    } else if (result.event === 'releasedServed') {
      // Strafe verbüßt: Türen gehen auf, der Spieler läuft selbst hinaus.
      this.escapeRoute = 'served';
      this.opts.audio?.playDoorSlam();
      this.setStatus('Strafe verbüßt – die Tür ist offen. Geh selbst hinaus.');
    }
    if (this.prison.phase === 'scene') {
      this.freezePlayer();
      this.updateSceneVisuals(step);
      this.render();
      this.updateCamera();
      return;
    }

    const interactPressed = this.opts.input.wasPressed('interact');
    this.handleInteractions(interactPressed);
    if (!this.prison?.active) return;

    if (this.prison.escape) {
      this.updateCrawl(step);
    } else if (this.bribeAnim) {
      this.updateBribeAnim(step);
    } else {
      this.enforceBoundsAndExit();
      if (!this.prison?.active) return;
    }
    this.updateSceneVisuals(step);
    this.render();
    this.persistIfNeeded();
    this.updateCamera();
  }

  /**
   * Kamera für die Gefängnis-Szene: erhöhte Mitflug-Perspektive schräg von hinten.
   * Die Stadt-Kamera stünde sonst hinter der Zellenwand und man sähe nur Mauer.
   */
  private updateCamera(): void {
    const pos = this.opts.player.controller.position;
    const cam = this.opts.camera;
    const portrait = cam.aspect < 1;
    // Fast senkrecht von oben (schräg nach vorn): Wände stehen dann nicht zwischen
    // Kamera und Spieler, und Zelle, Flur, Schacht und Wache sind gleichzeitig sichtbar.
    const back = 2.4;
    const up = portrait ? 12.5 : 11.2;
    cam.position.set(pos.x, pos.y + up, pos.z - back);
    cam.lookAt(pos.x, pos.y, pos.z + 0.4);
  }

  // ------------------------------------------------------------ Aktionen

  private handleInteractions(interactPressed: boolean): void {
    const state = this.prison;
    if (!state) return;
    if (state.phase !== 'cell' || state.escape || this.bribeAnim) return;
    const pos = this.opts.player.controller.position;
    const lx = pos.x - this.site.x;
    const lz = pos.z - this.site.z;
    const nearVent = Math.hypot(lx - VENT_POS.x, lz - VENT_POS.z) <= 2.3;
    const nearGuard = this.isNearGuard(lx, lz);
    const nearExit = this.corridor && Math.hypot(lx - EXIT_POS.x, lz - EXIT_POS.z) <= 2.4;

    if (this.corridor) {
      // Im Flur: Ausgangstür öffnen (falls nicht schon durch Bestechung/Strafe offen).
      if (nearExit && !this.exitUnlocked() && interactPressed) this.handleExitAction();
      return;
    }
    if (!nearVent && !nearGuard) return;
    if (interactPressed) {
      if (nearVent) this.handleVentAction();
      else if (nearGuard) this.handleBribeAction();
    }
  }

  private handleVentAction(): void {
    const state = this.prison;
    if (!state?.active || state.phase !== 'cell' || state.escape || this.bribeAnim) return;
    const pos = this.opts.player.controller.position;
    const lx = pos.x - this.site.x;
    const lz = pos.z - this.site.z;
    if (Math.hypot(lx - VENT_POS.x, lz - VENT_POS.z) > 2.3) {
      this.setStatus('Geh zum Lüftungsschacht (hinten in der Zelle) und drücke E / AKTION.');
      return;
    }
    if (!state.ventOpen) {
      const opened = openVentShaft(state);
      if (!opened.ok) return;
      this.prison = opened.state;
      this.ventAnim = 0.001;
      this.opts.audio?.playImpact(0.6, true);
      this.setStatus('Schacht offen. Drücke noch einmal E / AKTION, um hineinzukriechen.');
      this.persistIfNeeded(true);
      return;
    }
    const started = startVentCrawl(state);
    if (!started.ok) return;
    this.prison = started.state;
    this.usedVent = true;
    this.escapeRoute = 'vent';
    this.opts.audio?.playImpact(0.4, true);
    this.setStatus('Kriech durch den Schacht – bewege dich vorwärts (W / Joystick).');
    this.persistIfNeeded(true);
  }

  private handleBribeAction(): void {
    const state = this.prison;
    if (!state?.active || state.phase !== 'cell' || state.escape || state.bribePaid || this.bribeAnim) return;
    if (this.usedVent) return;
    const pos = this.opts.player.controller.position;
    const lx = pos.x - this.site.x;
    const lz = pos.z - this.site.z;
    if (!this.isNearGuard(lx, lz)) {
      this.setStatus('Geh an die Zellengitter zur Wache und drücke E / AKTION.');
      return;
    }
    const cash = this.opts.player.controller.cash;
    const result = beginEscape(state, 'bribe', cash);
    if (!result.ok) {
      this.setStatus(`Nicht genug Bargeld für die Bestechung ($${state.bribeCost} nötig).`);
      this.opts.audio?.playUiClick(240);
      return;
    }
    this.prison = result.state;
    this.escapeRoute = 'bribe';
    // Am Gitter stehen bleiben (nicht in die Zellmitte springen), damit die
    // Geldübergabe an die Wache im Bild bleibt.
    this.frozen = { x: pos.x - this.site.x, z: pos.z - this.site.z };
    this.freezePlayer();
    this.bribeAnim = {
      time: 0,
      cost: result.cost,
      fromX: pos.x + 0.35,
      fromY: this.site.y + 1.2,
      fromZ: pos.z,
      paid: false,
      doorStarted: false,
    };
    this.showMoney();
    this.setStatus('Du reichst der Wache das Geld …');
    this.opts.audio?.playPickup();
  }

  private handleExitAction(): void {
    const state = this.prison;
    if (!state?.active || !this.corridor || state.escape || this.bribeAnim) return;
    if (this.exitUnlocked()) return;
    const pos = this.opts.player.controller.position;
    const lx = pos.x - this.site.x;
    const lz = pos.z - this.site.z;
    if (Math.hypot(lx - EXIT_POS.x, lz - EXIT_POS.z) > 2.4) {
      this.setStatus('Geh zur Ausgangstür am Ende des Flurs und drücke E / AKTION.');
      return;
    }
    this.exitOpened = true;
    this.opts.audio?.playDoorSlam();
    this.setStatus('Tür offen – geh hinaus in die Freiheit!');
    this.persistIfNeeded(true);
  }

  // ------------------------------------------------------------ Bewegung / Kamera

  private freezePlayer(): void {
    const c = this.opts.player.controller;
    c.position.x = this.site.x + this.frozen.x;
    c.position.z = this.site.z + this.frozen.z;
    c.position.y = this.site.y;
    c.velocity.set(0, 0, 0);
  }

  private updateCrawl(step: number): void {
    const state = this.prison;
    if (!state?.escape) return;
    const input = this.opts.input;
    const axes = input.getVirtualAxes();
    const forwardInput =
      (input.isDown('forward') ? 1 : 0) - (input.isDown('backward') ? 1 : 0) + (Math.abs(axes.y) > 0.12 ? axes.y : 0);
    const clamped = Math.max(-1, Math.min(1, forwardInput));
    const before = state.escape.progressSec;
    const advanced = advanceVentCrawl(state, clamped * VENT_CRAWL_SPEED * step);
    this.prison = advanced.state;
    const s = this.prison.escape?.progressSec ?? before;
    if (advanced.event === 'escapedVent' || !this.prison.active) {
      // Im Flur angekommen: aufstehen und selbst zur Ausgangstür laufen.
      this.corridor = true;
      this.usedVent = true;
      this.escapeRoute = 'vent';
      const emerge = this.localToWorld(-4.6, 0, 11.1);
      const c = this.opts.player.controller;
      c.crouching = false;
      c.position.set(emerge.x, emerge.y, emerge.z);
      c.velocity.set(0, 0, 0);
      this.opts.player.camera.setYaw(Math.PI);
      this.lastValid = { x: -4.6, z: 11.1 };
      this.opts.audio?.playImpact(0.4, true);
      this.setStatus('Raus aus dem Schacht! Lauf zur Ausgangstür und öffne sie (E / AKTION).');
      return;
    }
    // Position entlang des Kriechwegs setzen, Kamera etwas tiefer (geduckt).
    const path = this.crawlPoint(s);
    const c = this.opts.player.controller;
    c.crouching = true;
    c.position.x = this.site.x + path.x;
    c.position.z = this.site.z + path.z;
    c.position.y = this.site.y + 0.02;
    c.velocity.set(0, 0, 0);
    this.opts.player.camera.setYaw(path.yaw);
  }

  private crawlPoint(s: number): { x: number; z: number; yaw: number } {
    if (s <= CRAWL_SEG1) {
      return { x: 0, z: 6.0 + s, yaw: 0 };
    }
    return { x: -(s - CRAWL_SEG1), z: 11.7, yaw: -Math.PI / 2 };
  }

  private updateBribeAnim(step: number): void {
    const anim = this.bribeAnim;
    const state = this.prison;
    if (!anim || !state) return;
    anim.time += step;
    this.freezePlayer();
    // 0..0.9 s: Geldschein wandert vom Spieler zur Wache; 0.9..1.15 s: Wache nimmt es.
    const handX = this.site.x + GUARD_POS.x + 0.35;
    const handY = this.site.y + 1.28;
    const handZ = this.site.z + GUARD_POS.z;
    if (this.money) {
      const t = Math.min(1, anim.time / 0.9);
      const ease = t * t * (3 - 2 * t);
      const arc = Math.sin(Math.PI * ease) * 0.22;
      this.money.visible = !anim.paid;
      this.money.position.set(
        anim.fromX + (handX - anim.fromX) * ease,
        anim.fromY + (handY - anim.fromY) * ease + arc,
        anim.fromZ + (handZ - anim.fromZ) * ease,
      );
      this.money.rotation.y = ease * Math.PI * 1.5;
    }
    if (this.guardArm) {
      const lift = Math.max(0, Math.min(1, (anim.time - 0.75) / 0.35));
      this.guardArm.rotation.x = -1.95 * lift * lift * (3 - 2 * lift);
    }
    if (!anim.paid && anim.time >= 0.95) {
      anim.paid = true;
      this.opts.player.controller.addCash(-anim.cost);
      this.opts.save.updatePlayer({ cash: this.opts.player.controller.cash });
      if (this.money) this.money.visible = false;
      this.opts.audio?.playPickup();
      this.setStatus('Die Wache nimmt das Geld und öffnet die Zelle. Geh hinaus!');
    }
    if (!anim.doorStarted && anim.time >= 1.1) {
      anim.doorStarted = true;
      this.opts.audio?.playDoorSlam();
      this.guardStep = 0.001;
    }
    if (anim.time >= 1.5) {
      this.bribeAnim = null;
      this.guardArm && (this.guardArm.rotation.x = 0);
      this.lastValid = { x: this.opts.player.controller.position.x - this.site.x, z: this.opts.player.controller.position.z - this.site.z };
      this.opts.bus.emit('onNotification', {
        text: `Wache bestochen ($${anim.cost}) – Zellentür und Ausgang sind offen.`,
        tone: 'info',
        durationMs: 3000,
      });
    }
  }

  /** Hält den Spieler in Zelle/Flur und löst beim Verlassen der Ausgangstür die Entlassung aus. */
  private enforceBoundsAndExit(): void {
    const state = this.prison;
    if (!state) return;
    const c = this.opts.player.controller;
    const lx = c.position.x - this.site.x;
    const lz = c.position.z - this.site.z;
    // Ausgangstür durchschritten → frei.
    if (this.exitUnlocked() && lz < -3.75 && lx > -5.6 && lx < -3.4) {
      this.release(this.escapeRoute ?? (state.bribePaid ? 'bribe' : 'served'));
      return;
    }
    c.position.y = this.site.y;
    if (this.isWalkable(lx, lz)) {
      this.lastValid = { x: lx, z: lz };
      return;
    }
    // Achsenweise gleiten, sonst zurück auf die letzte gültige Position.
    if (this.isWalkable(lx, this.lastValid.z)) {
      c.position.x = this.site.x + lx;
      c.position.z = this.site.z + this.lastValid.z;
      this.lastValid = { x: lx, z: this.lastValid.z };
      return;
    }
    if (this.isWalkable(this.lastValid.x, lz)) {
      c.position.x = this.site.x + this.lastValid.x;
      c.position.z = this.site.z + lz;
      this.lastValid = { x: this.lastValid.x, z: lz };
      return;
    }
    c.position.x = this.site.x + this.lastValid.x;
    c.position.z = this.site.z + this.lastValid.z;
    c.velocity.x = 0;
    c.velocity.z = 0;
  }

  private isWalkable(lx: number, lz: number): boolean {
    const inCell = lx >= CELL.minX && lx <= CELL.maxX && lz >= CELL.minZ && lz <= CELL.maxZ;
    if (inCell) return true;
    const inCorridor = lx >= CORRIDOR.minX && lx <= CORRIDOR.maxX && lz >= CORRIDOR.minZ && lz <= CORRIDOR.maxZ;
    if (inCorridor) return true;
    const inCellDoorway =
      this.cellDoorOpen() && lx >= -3.3 && lx <= -2.7 && lz >= CELL_DOOR.minZ + 0.1 && lz <= CELL_DOOR.maxZ - 0.1;
    if (inCellDoorway) return true;
    // Offene Ausgangstür: Spieler darf aus dem Flur hinauslaufen (release() bei lz < -3.75).
    const inExitDoorway = this.exitUnlocked() && lx >= -5.6 && lx <= -3.4 && lz >= -6.0 && lz < CORRIDOR.minZ;
    if (inExitDoorway) return true;
    return false;
  }

  private isNearGuard(lx: number, lz: number): boolean {
    if (this.corridor) return Math.hypot(lx - GUARD_POS.x, lz - GUARD_POS.z) <= 2.3;
    // Durch die Gitterstäbe an der Zellenseite (x ≈ -2.7) zur Wache (x ≈ -4.5).
    return lz >= 1.5 && lz <= 3.5 && lx <= -1.2 && lx >= CELL.minX - 0.1;
  }

  private cellDoorOpen(): boolean {
    return this.prison?.cellDoorOpen === true;
  }

  private exitUnlocked(): boolean {
    return this.exitOpened || this.prison?.exitOpen === true;
  }

  // ------------------------------------------------------------ Entlassung

  private release(reason: ReleaseReason): void {
    const state = this.prison;
    if (!state) return;
    const controller = this.opts.player.controller;
    let fine = 0;
    if (reason === 'served') fine = state.fine;
    if (fine > 0) controller.addCash(-fine);

    const exit = this.findExitSpot();
    controller.dead = false;
    controller.deadTimer = 0;
    controller.crouching = false;
    controller.heal(100);
    controller.teleport(exit.x, exit.y, exit.z, Math.PI);
    this.opts.player.camera.setYaw(Math.PI);
    this.opts.player.setOnFoot(true);
    this.opts.save.updatePlayer({ x: exit.x, y: exit.y, z: exit.z, heading: Math.PI, cash: controller.cash });

    const car = this.spawnReadyCar(exit);
    const justice = this.opts.save.state.justice;
    const stats = this.opts.save.state.stats;
    this.opts.save.updateJustice({
      escapes: justice.escapes + (reason === 'vent' ? 1 : 0),
      bribes: justice.bribes + (reason === 'bribe' ? 1 : 0),
      finesPaid: justice.finesPaid + fine,
      prison: null,
    });
    if (reason === 'served') this.opts.save.updateStats({ bustedCount: stats.bustedCount + 1 });
    this.opts.save.save('auto');

    const position = { x: exit.x, y: exit.y, z: exit.z };
    if (reason === 'served') {
      this.opts.bus.emit('onWantedOutcome', { outcome: 'busted', position, fine });
      this.opts.bus.emit('onNotification', {
        text: `Strafe verbüßt – entlassen. Geldstrafe: $${fine}. Dein Auto wartet draußen.`,
        tone: 'info',
        durationMs: 3800,
      });
    } else if (reason === 'vent') {
      this.opts.bus.emit('onNotification', {
        text: 'Ausgebrochen durch den Lüftungsschacht! Keine Geldstrafe, Fahndung beendet. Dein Auto wartet draußen.',
        tone: 'success',
        durationMs: 3800,
      });
    } else {
      this.opts.bus.emit('onNotification', {
        text: `Wächter bestochen ($${state.bribeCost}) – du bist frei. Dein Auto wartet draußen.`,
        tone: 'success',
        durationMs: 3800,
      });
    }
    void car;
    this.cleanupAfterRelease();
  }

  private cleanupAfterRelease(): void {
    this.prison = null;
    this.overlay.hidden = true;
    this.opts.root.classList.remove('wg-in-prison');
    this.group.visible = false;
    this.corridor = false;
    this.exitOpened = false;
    this.usedVent = false;
    this.escapeRoute = null;
    this.bribeAnim = null;
    this.ventAnim = 0;
    this.cellDoorAnim = 0;
    this.exitDoorAnim = 0;
    this.guardStep = 0;
    this.hideMoney();
    if (this.guardArm) this.guardArm.rotation.x = 0;
    this.opts.player.controller.crouching = false;
  }

  private spawnReadyCar(exit: { x: number; y: number; z: number }): boolean {
    if (this.carSpawned) return true;
    const vehicles = this.opts.vehicles;
    // Freie Parkfläche rechts neben dem Ausgang suchen.
    const offsets: ReadonlyArray<readonly [number, number]> = [
      [3.4, -0.6],
      [3.6, 1.2],
      [4.2, -2.0],
      [-1.8, -4.2],
      [1.8, -4.4],
    ];
    for (const [dx, dz] of offsets) {
      const x = exit.x + dx;
      const z = exit.z + dz;
      if (this.opts.world.colliders.queryCircle(x, z, 2.4).length > 0) continue;
      const y = this.opts.world.getGroundHeight(x, z);
      if (y < -0.2) continue;
      vehicles.exitVehicle();
      const entry = vehicles.spawnVehicle('kestrel240', x, z, Math.PI);
      entry.physics.reset(x, z, Math.PI);
      this.carSpawned = true;
      return true;
    }
    return false;
  }

  /** Stellt ein gespeichertes Gefängnis nach „Weiter“ wieder her. */
  restoreFromSave(): void {
    const saved = this.opts.save.state.justice.prison;
    if (!saved?.active) return;
    this.ensureBuilt();
    const state: PrisonState = {
      active: true,
      level: saved.level,
      phase: saved.phase,
      sceneSec: 2.4,
      sceneLeft: saved.phase === 'scene' ? 0.4 : 0,
      sentenceSec: saved.sentenceSec,
      remainingSec: saved.remainingSec,
      fine: saved.fine,
      bribeCost: prisonBribeCost(saved.level),
      ventOpen: saved.escapeMethod === 'vent',
      cellDoorOpen: false,
      exitOpen: false,
      bribePaid: false,
      escape:
        saved.escapeMethod === 'vent'
          ? { method: 'vent', progressSec: Math.min(CRAWL_LEN - 0.5, saved.escapeProgressSec), durationSec: VENT_TUNNEL_LENGTH }
          : null,
    };
    this.prison = state;
    this.corridor = false;
    this.exitOpened = false;
    this.usedVent = state.escape !== null;
    this.escapeRoute = state.escape ? 'vent' : null;
    this.bribeAnim = null;
    this.lastStatus = '';
    this.lastValid = { x: 0, z: 3.0 };
    this.frozen = { x: 0, z: 3.0 };
    this.cellDoorAnim = 0;
    this.exitDoorAnim = 0;
    this.guardStep = 0;
    this.carSpawned = false;
    const spot = this.localToWorld(0, 0, 3.0);
    this.opts.player.controller.teleport(spot.x, spot.y, spot.z, 0);
    this.opts.player.camera.setYaw(0);
    this.opts.player.setOnFoot(true);
    this.group.visible = true;
    this.overlay.hidden = false;
    this.opts.root.classList.add('wg-in-prison');
    this.render();
  }

  /** Debug/Test: Gefängniszeit vorspulen (öffnet bei Ablauf nur die Türen). */
  debugAdvance(seconds: number): void {
    if (!this.prison?.active) return;
    let left = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    while (left > 0 && this.prison?.active) {
      const step = Math.min(0.25, left);
      this.tick(step);
      left -= step;
    }
  }

  /** Debug/Test: Aktion auslösen (wie Klick auf den Knopf). */
  debugAction(action: 'vent' | 'bribe' | 'door'): void {
    if (action === 'vent') this.handleVentAction();
    else if (action === 'bribe') this.handleBribeAction();
    else this.handleExitAction();
  }

  /** Debug/Test: Spieler an einen Ort der Szene setzen (vent, guard, exit, outside). */
  debugGoto(target: 'vent' | 'guard' | 'exit' | 'corridor'): void {
    if (!this.prison?.active || this.prison.escape || this.bribeAnim) return;
    const spots: Record<typeof target, { x: number; z: number; yaw: number }> = {
      vent: { x: 0, z: 4.6, yaw: 0 },
      guard: { x: -1.6, z: 2.5, yaw: -Math.PI / 2 },
      exit: { x: -4.5, z: -1.6, yaw: Math.PI },
      corridor: { x: -4.6, z: 11.0, yaw: Math.PI },
    };
    const spot = spots[target];
    if (target === 'corridor' || target === 'exit') this.corridor = true;
    const world = this.localToWorld(spot.x, 0, spot.z);
    this.lastValid = { x: spot.x, z: spot.z };
    const c = this.opts.player.controller;
    c.teleport(world.x, world.y, world.z, spot.yaw);
    this.opts.player.camera.setYaw(spot.yaw);
  }

  /** Neustart/Weiter: Gefängnis ohne Strafe schließen (z. B. neues Spiel). */
  forceClose(): void {
    if (!this.prison?.active) return;
    this.opts.save.updateJustice({ prison: null });
    this.cleanupAfterRelease();
  }

  getDebugState(): {
    active: boolean;
    phase: string | null;
    remainingSec: number;
    fine: number;
    bribeCost: number;
    escapeMethod: string | null;
    escapeProgressSec: number;
    arrests: number;
    escapes: number;
    bribes: number;
    x: number | null;
    z: number | null;
    stage: string;
    ventOpen: boolean;
    cellDoorOpen: boolean;
    exitOpen: boolean;
    bribePaid: boolean;
    inCorridor: boolean;
    usedVent: boolean;
    nearVent: boolean;
    nearGuard: boolean;
    nearExit: boolean;
    carReady: boolean;
    guardX: number | null;
    guardZ: number | null;
  } {
    const justice = this.opts.save.state.justice;
    const state = this.prison;
    const pos = this.opts.player.controller.position;
    const lx = pos.x - this.site.x;
    const lz = pos.z - this.site.z;
    let stage = 'inactive';
    if (state?.active) {
      if (state.phase === 'scene') stage = 'scene';
      else if (state.escape) stage = 'crawl';
      else if (this.bribeAnim) stage = 'bribe-paying';
      else if (this.corridor) stage = 'corridor';
      else stage = 'cell';
    }
    return {
      active: state?.active === true,
      phase: state?.phase ?? null,
      remainingSec: state ? Math.round(state.remainingSec * 100) / 100 : 0,
      fine: state?.fine ?? 0,
      bribeCost: state?.bribeCost ?? 0,
      escapeMethod: state?.escape?.method ?? null,
      escapeProgressSec: state?.escape ? Math.round(state.escape.progressSec * 100) / 100 : 0,
      arrests: justice.arrests,
      escapes: justice.escapes,
      bribes: justice.bribes,
      x: state?.active ? pos.x : null,
      z: state?.active ? pos.z : null,
      stage,
      ventOpen: state?.ventOpen === true,
      cellDoorOpen: state?.cellDoorOpen === true,
      exitOpen: this.exitUnlocked(),
      bribePaid: state?.bribePaid === true,
      inCorridor: this.corridor,
      usedVent: this.usedVent,
      nearVent: state?.active ? Math.hypot(lx - VENT_POS.x, lz - VENT_POS.z) <= 2.3 : false,
      nearGuard: state?.active ? this.isNearGuard(lx, lz) : false,
      nearExit: state?.active ? this.corridor && Math.hypot(lx - EXIT_POS.x, lz - EXIT_POS.z) <= 2.4 : false,
      carReady: this.carSpawned,
      guardX: state?.active ? this.site.x + GUARD_POS.x : null,
      guardZ: state?.active ? this.site.z + GUARD_POS.z : null,
    };
  }

  // ------------------------------------------------------------ DOM

  private setStatus(text: string): void {
    if (this.lastStatus === text) return;
    this.lastStatus = text;
    this.statusEl.textContent = text;
  }

  private render(): void {
    const state = this.prison;
    if (!state?.active) {
      this.overlay.hidden = true;
      return;
    }
    this.overlay.hidden = false;
    const inScene = state.phase === 'scene';
    this.cardEl.classList.toggle('is-compact', inScene || !!state.escape);
    this.kickerEl.textContent = inScene ? 'POLIZEIPRÄSIDIUM · VERHAFTUNG' : 'GEFÄNGNISZELLE · POLIZEIPRÄSIDIUM';
    this.titleEl.textContent = inScene ? 'Ausweis abgegeben' : 'Haftstrafe';
    const c = this.opts.player.controller;
    const pos = c.position;
    const lx = pos.x - this.site.x;
    const lz = pos.z - this.site.z;
    const nearVent = Math.hypot(lx - VENT_POS.x, lz - VENT_POS.z) <= 2.3;
    const nearGuard = this.isNearGuard(lx, lz);
    const nearExit = this.corridor && Math.hypot(lx - EXIT_POS.x, lz - EXIT_POS.z) <= 2.4;

    // Timer / Status
    if (inScene) {
      this.timerEl.hidden = true;
      this.setStatus('Die Beamten nehmen deinen Ausweis an sich und führen dich in die Zelle …');
    } else if (state.escape) {
      this.timerEl.hidden = true;
      this.setStatus('Kriech durch den Schacht – bewege dich vorwärts (W / Joystick).');
    } else if (this.bribeAnim) {
      this.timerEl.hidden = true;
      this.setStatus(
        this.bribeAnim.time >= 1.1 ? 'Die Wache nimmt das Geld und öffnet die Zelle …' : 'Du reichst der Wache das Geld …',
      );
    } else if (this.exitUnlocked()) {
      this.timerEl.hidden = false;
      this.timerEl.textContent = 'FREI';
      if (this.corridor && nearExit) this.setStatus('Geh durch die offene Tür hinaus!');
      else if (this.corridor) this.setStatus('Lauf zur offenen Ausgangstür und geh hinaus.');
      else this.setStatus('Die Zellentür ist offen – geh durch den Flur zur Ausgangstür.');
    } else {
      this.timerEl.hidden = false;
      this.timerEl.textContent = formatPrisonTimer(state.remainingSec);
      if (this.corridor) {
        if (nearExit) this.setStatus('Drücke E / AKTION, um die Ausgangstür zu öffnen.');
        else this.setStatus('Lauf zur Ausgangstür am Ende des Flurs.');
      } else if (state.ventOpen) {
        if (nearVent) this.setStatus('Drücke E / AKTION, um in den Schacht zu kriechen.');
        else this.setStatus('Geh zum offenen Lüftungsschacht hinten in der Zelle.');
      } else if (nearGuard) {
        this.setStatus(
          c.cash >= state.bribeCost
            ? `Drücke E / AKTION: Wache bestechen ($${state.bribeCost}).`
            : `Wache bestechen kostet $${state.bribeCost} – du hast nicht genug Bargeld.`,
        );
      } else if (nearVent) {
        this.setStatus('Drücke E / AKTION, um den Lüftungsschacht zu öffnen.');
      } else {
        this.setStatus('Öffne den Lüftungsschacht (hinten) oder bestich die Wache an den Gittern.');
      }
    }

    // Fortschrittsbalken beim Kriechen
    if (state.escape) {
      this.progressEl.hidden = false;
      const pct = Math.round(Math.max(0, Math.min(1, state.escape.progressSec / state.escape.durationSec)) * 100);
      this.progressFill.style.width = `${pct}%`;
    } else {
      this.progressEl.hidden = true;
    }

    // Aktionsknöpfe
    const busy = inScene || !!state.escape || !!this.bribeAnim;
    this.ventBtn.hidden = busy || this.corridor || state.bribePaid;
    this.ventBtn.disabled = !nearVent;
    this.ventBtn.textContent = state.ventOpen ? 'In den Schacht kriechen' : 'Lüftungsschacht öffnen';

    const showBribe = !busy && !this.corridor && !state.bribePaid && !this.usedVent;
    this.bribeBtn.hidden = !showBribe;
    this.bribeBtn.disabled = !nearGuard || c.cash < state.bribeCost;
    this.bribeBtn.textContent = `Wache bestechen ($${state.bribeCost})`;

    this.doorBtn.hidden = busy || !this.corridor || this.exitUnlocked();
    this.doorBtn.disabled = !nearExit;
  }

  private toSave(state: PrisonState) {
    return {
      active: state.active,
      level: state.level,
      phase: state.phase,
      remainingSec: state.remainingSec,
      fine: state.fine,
      sentenceSec: state.sentenceSec,
      escapeMethod: state.escape?.method ?? null,
      escapeProgressSec: state.escape?.progressSec ?? 0,
    };
  }

  private persistIfNeeded(force = false): void {
    if (!this.prison) return;
    const second = Math.ceil(this.prison.remainingSec);
    const sig = `${this.prison.phase}|${second}|${this.prison.escape?.progressSec?.toFixed(1) ?? ''}`;
    if (!force && sig === this.lastSavedSig) return;
    this.lastSavedSig = sig;
    this.opts.save.updateJustice({ prison: this.toSave(this.prison) });
  }

  // ------------------------------------------------------------ 3D-Szene

  private ensureBuilt(): void {
    if (this.built) return;
    this.built = true;
    this.site = this.findSite();
    this.group.position.set(this.site.x, this.site.y, this.site.z);

    const mat = (color: number, roughness = 0.85, metalness = 0.05, emissive = 0x000000, emissiveIntensity = 0) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity });
      this.materials.push(m);
      return m;
    };
    const concrete = mat(0x596170, 0.92);
    const darkConcrete = mat(0x3c424e, 0.95);
    const floorMat = mat(0x454b57, 0.9);
    const barMat = mat(0x8f9aab, 0.45, 0.65);
    const grateMat = mat(0x5d6878, 0.5, 0.6);
    const tunnelMat = mat(0x24282f, 0.95);
    const doorMat = mat(0x384454, 0.6, 0.4);
    const lampMat = mat(0xfff2cf, 0.4, 0, 0xffe2a8, 1.6);
    const guardMat = mat(0x1f3558, 0.8);
    const guardSkin = mat(0xc79a7a, 0.8);
    const guardCap = mat(0x122036, 0.7);
    const cashMat = mat(0x53d48a, 0.5, 0, 0x1f8f4d, 0.7);

    const box = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      material: THREE.Material,
      parent: THREE.Object3D = this.group,
    ): THREE.Mesh => {
      const geo = new THREE.BoxGeometry(w, h, d);
      this.geometries.push(geo);
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };

    const WALL_H = 3.2;
    const WALL_T = 0.2;

    // Böden + Decken
    // Decken bewusst offen (kein Dach): Die Mitflug-Kamera schaut von oben schräg
    // in Zelle, Flur und Schacht, damit der Ausbruch sichtbar ist.
    box(6.0, 0.16, 5.8, 0, -0.08, 3.1, floorMat); // Zelle
    box(2.6, 0.16, 15.6, -4.6, -0.08, 4.2, floorMat); // Flur
    box(1.8, 0.16, 6.8, 0, -0.08, 9.1, tunnelMat); // Schacht 1 Boden
    box(5.6, 0.16, 1.8, -2.9, -0.08, 11.7, tunnelMat); // Schacht 2 Boden

    // Zellenwände
    box(WALL_T, WALL_H, 5.8, 3.1, WALL_H / 2, 3.1, concrete); // Ostwand
    box(6.0, WALL_H, WALL_T, 0, WALL_H / 2, 0.1, concrete); // vordere Wand (z=0)
    // Rückwand (z=6.0) mit Schachtöffnung x -0.75..0.75, y 0..1.45
    box(2.25, WALL_H, WALL_T, -1.875, WALL_H / 2, 6.0, concrete);
    box(2.25, WALL_H, WALL_T, 1.875, WALL_H / 2, 6.0, concrete);
    box(1.5, WALL_H - 1.45, WALL_T, 0, 1.45 + (WALL_H - 1.45) / 2, 6.0, concrete);
    // Zellenseite zum Flur (x=-3.0): Gitterstäbe außerhalb der Türbreite
    const barGeo = new THREE.BoxGeometry(0.06, WALL_H - 0.3, 0.06);
    this.geometries.push(barGeo);
    for (let z = 0.35; z <= 5.65; z += 0.3) {
      if (z > CELL_DOOR.minZ - 0.05 && z < CELL_DOOR.maxZ + 0.05) continue;
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.set(-3.0, WALL_H / 2, z);
      this.group.add(bar);
    }
    box(WALL_T, 0.3, 5.8, -3.0, WALL_H - 0.15, 3.1, concrete);
    // Sockel unter den Gittern
    box(WALL_T, 0.12, 5.8, -3.0, 3.12, 3.1, darkConcrete);
    // Zellentür (Gitter, fährt beim Öffnen zur Seite)
    this.cellDoor = new THREE.Group();
    this.cellDoor.position.set(-3.0, 0, CELL_DOOR.minZ);
    for (let i = 0; i < 4; i += 1) {
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.set(0, WALL_H / 2, 0.14 + i * (1.12 / 3));
      this.cellDoor.add(bar);
    }
    box(0.08, 0.1, 1.1, 0, 0.25, 0.56, barMat, this.cellDoor);
    box(0.08, 0.1, 1.1, 0, 2.0, 0.56, barMat, this.cellDoor);
    this.group.add(this.cellDoor);

    // Zelleneinrichtung: Pritsche + Ablage
    box(1.9, 0.45, 0.85, 1.7, 0.22, 5.4, darkConcrete);
    box(1.8, 0.12, 0.75, 1.7, 0.52, 5.4, mat(0x7a6a55, 0.95));
    box(0.5, 0.5, 0.5, 2.6, 0.25, 1.0, darkConcrete);

    // Flurwände (x -6.0 .. -3.3, z -3.5 .. 12.0)
    box(WALL_T, WALL_H, 15.6, -6.0, WALL_H / 2, 4.25, concrete); // Westwand
    box(2.8, WALL_H, WALL_T, -4.65, WALL_H / 2, 12.0, concrete); // Südwand
    box(WALL_T, WALL_H, 3.7, -3.3, WALL_H / 2, -1.65, concrete); // Ostwand Nordteil (z -3.5..0.2)
    box(WALL_T, WALL_H, 5.1, -3.3, WALL_H / 2, 8.25, concrete); // Ostwand zwischen Zelle und Schachtausgang
    // Nordwand (z=-3.5) mit Ausgangstür x -5.0..-4.0
    box(1.0, WALL_H, WALL_T, -5.5, WALL_H / 2, -3.5, concrete);
    box(0.7, WALL_H, WALL_T, -3.65, WALL_H / 2, -3.5, concrete);
    box(1.0, WALL_H - 2.35, WALL_T, -4.5, 2.35 + (WALL_H - 2.35) / 2, -3.5, concrete);
    // Ausgangstür (Schiebetür)
    this.exitDoor = box(1.0, 2.35, 0.1, -4.5, 1.175, -3.45, doorMat);
    box(0.14, 0.08, 0.16, 0.38, 1.12, 0.06, barMat, this.exitDoor);

    // Schachtwände
    box(0.2, 1.6, 6.2, -0.85, 0.8, 9.1, tunnelMat);
    box(0.2, 1.6, 6.2, 0.85, 0.8, 9.1, tunnelMat);
    box(5.0, 1.6, 0.2, -3.35, 0.8, 10.85, tunnelMat);
    box(5.0, 1.6, 0.2, -3.35, 0.8, 12.55, tunnelMat);
    // Schachtausgang im Flur (Loch in der Ostwand bei z 10.85..12.0 ist durch Segmentbau frei)

    // Lüftungsgitter (öffnet sich nach oben)
    const grate = new THREE.Group();
    const bottomRail = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.06, 0.08), grateMat);
    this.geometries.push(bottomRail.geometry as THREE.BufferGeometry);
    bottomRail.position.set(0, 0, 0);
    grate.add(bottomRail);
    for (let i = 0; i < 6; i += 1) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.36, 0.06), grateMat);
      this.geometries.push(slat.geometry as THREE.BufferGeometry);
      slat.position.set(-0.6 + i * 0.24, 0.7, 0.02);
      grate.add(slat);
    }
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.06, 0.08), grateMat);
    this.geometries.push(topRail.geometry as THREE.BufferGeometry);
    topRail.position.set(0, 1.4, 0);
    grate.add(topRail);
    grate.position.set(0, 0.03, 5.86);
    this.group.add(grate);
    this.grateHost = grate;

    // Wache (einfache Figur, nimmt das Geld)
    const guard = new THREE.Group();
    guard.position.set(GUARD_POS.x, 0, GUARD_POS.z);
    guard.rotation.y = Math.PI / 2;
    box(0.46, 0.62, 0.28, 0, 1.16, 0, guardMat, guard);
    box(0.18, 0.8, 0.2, -0.13, 0.4, 0, darkConcrete, guard);
    box(0.18, 0.8, 0.2, 0.13, 0.4, 0, darkConcrete, guard);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), guardSkin);
    this.geometries.push(head.geometry);
    head.position.set(0, 1.63, 0);
    guard.add(head);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 10), guardCap);
    this.geometries.push(cap.geometry);
    cap.position.set(0, 1.78, 0);
    guard.add(cap);
    // Arm als Drehgruppe (hebt sich beim Geldnehmen nach vorn)
    const arm = new THREE.Group();
    arm.position.set(0.32, 1.36, 0);
    const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.16), guardMat);
    this.geometries.push(armMesh.geometry);
    armMesh.position.set(0, -0.28, 0);
    arm.add(armMesh);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), guardSkin);
    this.geometries.push(hand.geometry);
    hand.position.set(0, -0.6, 0);
    arm.add(hand);
    guard.add(arm);
    this.group.add(guard);
    this.guard = guard;
    this.guardArm = arm;

    // Geldschein (bei der Bestechung sichtbar)
    const moneyGeo = new THREE.BoxGeometry(0.3, 0.02, 0.15);
    this.geometries.push(moneyGeo);
    this.money = new THREE.Mesh(moneyGeo, cashMat);
    this.money.visible = false;
    this.group.add(this.money);

    // Lampen (Deckenleuchten + Punktlichter)
    box(0.6, 0.06, 0.2, 0, WALL_H - 0.05, 3.0, lampMat);
    box(0.6, 0.06, 0.2, -4.6, WALL_H - 0.05, 3.0, lampMat);
    box(0.6, 0.06, 0.2, -4.6, WALL_H - 0.05, 10.2, lampMat);
    const light1 = new THREE.PointLight(0xffe4b8, 30, 18, 1.3);
    light1.position.set(0, 2.8, 3.0);
    const light2 = new THREE.PointLight(0xffe4b8, 34, 22, 1.3);
    light2.position.set(-4.6, 2.8, 4.0);
    this.group.add(light1, light2);
  }

  private updateSceneVisuals(step: number): void {
    const state = this.prison;
    if (!state) return;
    // Gitter öffnet sich (Animation 0.6 s).
    const ventTarget = state.ventOpen ? 1 : 0;
    if (ventTarget > this.ventAnim) this.ventAnim = Math.min(1, this.ventAnim + step / 0.6);
    if (this.grateHost) {
      const eased = this.ventAnim * this.ventAnim * (3 - 2 * this.ventAnim);
      this.grateHost.position.y = 0.03 + eased * 1.42;
      this.grateHost.rotation.x = eased * 0.5;
    }
    // Zellentür schiebt sich auf.
    const cellTarget = this.cellDoorOpen() ? 1 : 0;
    this.cellDoorAnim += Math.sign(cellTarget - this.cellDoorAnim) * Math.min(Math.abs(cellTarget - this.cellDoorAnim), step / 0.7);
    if (this.cellDoor) {
      const eased = this.cellDoorAnim * this.cellDoorAnim * (3 - 2 * this.cellDoorAnim);
      this.cellDoor.position.z = CELL_DOOR.minZ + eased * 1.42;
    }
    // Ausgangstür schiebt sich zur Seite.
    const exitTarget = this.exitUnlocked() ? 1 : 0;
    this.exitDoorAnim += Math.sign(exitTarget - this.exitDoorAnim) * Math.min(Math.abs(exitTarget - this.exitDoorAnim), step / 0.7);
    if (this.exitDoor) {
      const eased = this.exitDoorAnim * this.exitDoorAnim * (3 - 2 * this.exitDoorAnim);
      this.exitDoor.position.x = -4.5 - eased * 1.06;
    }
    // Wache tritt nach bezahlter Bestechung etwas zur Seite.
    if (this.guard && this.guardStep > 0) {
      this.guardStep = Math.min(1, this.guardStep + step / 0.9);
      this.guard.position.z = GUARD_POS.z + this.guardStep * 1.3;
    } else if (this.guard) {
      this.guard.position.z = GUARD_POS.z;
    }
  }

  private showMoney(): void {
    if (!this.money || !this.bribeAnim) return;
    this.money.visible = true;
    this.money.position.set(this.bribeAnim.fromX, this.bribeAnim.fromY, this.bribeAnim.fromZ);
  }

  private hideMoney(): void {
    if (this.money) this.money.visible = false;
  }

  private localToWorld(x: number, _y: number, z: number): { x: number; y: number; z: number } {
    const wx = this.site.x + x;
    const wz = this.site.z + z;
    const wy = Math.max(this.worldGround(wx, wz), this.site.y - 0.05);
    return { x: wx, y: wy, z: wz };
  }

  private worldGround(x: number, z: number): number {
    return this.opts.world.getGroundHeight(x, z);
  }

  private findSite(): { x: number; y: number; z: number } {
    const anchors: Array<{ x: number; z: number }> = [];
    for (const poi of POIS) {
      if (poi.kind === 'police') anchors.push({ x: poi.x, z: poi.z });
    }
    anchors.push({ x: this.opts.world.spawnPoint.x, z: this.opts.world.spawnPoint.z });
    for (const anchor of anchors) {
      for (let radius = 10; radius <= 110; radius += 5) {
        for (let a = 0; a < 16; a += 1) {
          const angle = (a / 16) * Math.PI * 2 + radius * 0.11;
          const x = anchor.x + Math.cos(angle) * radius;
          const z = anchor.z + Math.sin(angle) * radius;
          if (this.opts.world.colliders.queryCircle(x, z, 11).length > 0) continue;
          const y = this.worldGround(x, z);
          if (y > -0.2) return { x, y, z };
        }
      }
    }
    const spawn = this.opts.world.spawnPoint;
    return { x: spawn.x, y: this.worldGround(spawn.x, spawn.z), z: spawn.z };
  }

  private findExitSpot(): { x: number; y: number; z: number } {
    // Direkt vor der Ausgangstür (außerhalb des Gebäudes).
    for (let dz = -5.2; dz >= -9.5; dz -= 0.8) {
      const x = this.site.x + EXIT_POS.x;
      const z = this.site.z + dz;
      const y = this.worldGround(x, z);
      if (y > -0.2 && this.opts.world.colliders.queryCircle(x, z, 0.8).length === 0) {
        return { x, y, z };
      }
    }
    return this.localToWorld(EXIT_POS.x, 0, -5.2);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.overlay.remove();
    this.opts.root.classList.remove('wg-in-prison');
    this.group.removeFromParent();
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
  }
}
