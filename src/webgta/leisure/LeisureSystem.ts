import * as THREE from 'three';
import type { AudioEngine } from '../core/AudioEngine.ts';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { InputManager } from '../core/InputManager.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import type { World } from '../world/index.ts';
import { HEHLER_LOCATION } from '../fence/fenceData.ts';
import {
  BILLIARDS_WIN_POTS,
  BilliardsRound,
  DART_WIN_SCORE,
  DartRound,
  FISHING_BITE_WINDOW,
  FISH_SPECIES_ORDER,
  FOOTBALL_DURATION,
  FOOTBALL_HALF_DEPTH,
  FOOTBALL_HALF_WIDTH,
  FOOTBALL_NPC_COUNT,
  FOOTBALL_WIN_GOALS,
  FishingRound,
  FootballMatch,
  LEISURE_LAKE,
  LEISURE_PLACES,
  LEISURE_POOL,
  PUB_STAKES,
  ROD_PRICE,
  addCaughtFish,
  fishCollection,
  fishInventoryValue,
  isLeisureWaterAt,
  leisurePlace,
  sellFish,
  settleBilliardsRound,
  settleDartRound,
  springboardJump,
  timeSlotForHour,
  totalFishWeight,
  weatherGroupFor,
  type FishCatch,
  type FootballResult,
  type LeisurePlace,
  type LeisurePlaceId,
  type LeisureSave,
} from './leisureData.ts';
import './leisure.css';

type PanelMode = 'fishing' | 'imbiss' | 'hehler' | 'football' | 'pub' | 'pool' | 'lake';

export interface LeisureSystemOptions {
  scene: THREE.Scene;
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  world: World;
  getHours: () => number;
  getWeather: () => string;
  getDay: () => number;
  getCash: () => number;
  addCash: (delta: number, label: string) => void;
  isPaused: () => boolean;
  isBlocked: () => boolean;
  isInside: () => boolean;
  onPhoneRefresh?: () => void;
  /** Jeder gefangene Fisch (für das Angel-Turnier, ab v9.6). */
  onFishCaught?: (fish: FishCatch) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Freizeit-Orte (v7.9): Angeln, Bolzplatz, Freibad/See und Kneipe (Dart & Billard).
 * Leichtgewichtige 3D-Plätze (Boxen/Ebenen, wenige Draw-Calls, auch auf Niedrig aktiv)
 * und DOM-Panels für alle Aktivitäten – ohne neue teure Modelle.
 */
export class LeisureSystem {
  private readonly o: LeisureSystemOptions;
  private readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly hintEl: HTMLButtonElement;
  private readonly hehlerBtn: HTMLButtonElement;
  private readonly panelEl: HTMLDivElement;
  private readonly matchHudEl: HTMLDivElement;
  private readonly matchScoreEl: HTMLSpanElement;
  private readonly matchTimeEl: HTMLSpanElement;
  private readonly matchMsgEl: HTMLDivElement;

  private panelOpen = false;
  private panelJustOpened = false;
  private mode: PanelMode | null = null;
  private nearPlaceId: LeisurePlaceId | null = null;
  private nearSpringboard = false;
  private nearHehler = false;
  private lastHintText = '';
  private disposed = false;

  // Angeln
  private readonly fishing = new FishingRound();
  private fishingMessage = 'Wirf die Rute aus und warte auf den Biss.';
  private fishingTab: 'angle' | 'sammlung' = 'angle';
  private fishingResult: FishCatch | null = null;
  private rodMesh: THREE.Mesh | null = null;
  private bobberMesh: THREE.Mesh | null = null;

  // Fußball
  private readonly match = new FootballMatch(7);
  private footballMessage = '';
  private footballPanelResult: FootballResult | null = null;
  private ballMesh: THREE.Mesh | null = null;
  private readonly npcMeshes: THREE.Mesh[] = [];
  private footballCenter = { x: 0, z: 0 };

  // Kneipe
  private pubTab: 'dart' | 'billiards' = 'dart';
  private readonly dartRound = new DartRound();
  private readonly billiardsRound = new BilliardsRound();
  private pubStake = 0;
  private pubStakeLocked = 0;
  private pubSettled = true;
  private pubMessage = 'Wähle einen Einsatz und wirf.';

  // Schwimmen
  private swimWas = false;
  private swimSaveAcc = 0;
  private jumpTimer = 0;
  private jumpQueued = false;

  private elapsed = 0;
  private readonly onKeyDown: (event: KeyboardEvent) => void;

  constructor(options: LeisureSystemOptions) {
    this.o = options;
    this.buildWorld();
    options.scene.add(this.group);

    this.hintEl = el('button', 'wg-leisure-hint', '');
    this.hintEl.type = 'button';
    this.hintEl.dataset.wgLeisureHint = 'true';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      if (this.nearSpringboard) this.startSpringboardJump();
      else if (this.nearPlaceId) this.openPanel(this.modeForPlace(this.nearPlaceId));
    });
    options.root.appendChild(this.hintEl);

    this.hehlerBtn = el('button', 'wg-leisure-hehler-btn', '🐟 Fische an Hehler verkaufen');
    this.hehlerBtn.type = 'button';
    this.hehlerBtn.dataset.wgLeisureHehler = 'true';
    this.hehlerBtn.hidden = true;
    this.hehlerBtn.addEventListener('click', (event) => {
      event.preventDefault();
      this.o.audio.playUiClick(900);
      this.openPanel('hehler');
    });
    options.root.appendChild(this.hehlerBtn);

    this.panelEl = el('div', 'wg-leisure-panel');
    this.panelEl.dataset.wgLeisurePanel = 'true';
    this.panelEl.setAttribute('role', 'dialog');
    this.panelEl.hidden = true;
    this.panelEl.addEventListener('click', (event) => this.handlePanelClick(event));
    options.root.appendChild(this.panelEl);

    this.matchHudEl = el('div', 'wg-leisure-match');
    this.matchHudEl.hidden = true;
    const scoreRow = el('div', 'wg-leisure-match__row');
    this.matchScoreEl = el('span', 'wg-leisure-match__score', '0 Tore');
    this.matchTimeEl = el('span', 'wg-leisure-match__time', '60 s');
    const kickBtn = el('button', 'wg-leisure-btn wg-leisure-btn--kick', '⚽ Schuss');
    kickBtn.type = 'button';
    kickBtn.dataset.wgLeisureKick = 'true';
    kickBtn.addEventListener('click', (event) => {
      event.preventDefault();
      this.tryKick();
    });
    scoreRow.append(this.matchScoreEl, this.matchTimeEl, kickBtn);
    this.matchMsgEl = el('div', 'wg-leisure-match__msg', '');
    const cancelBtn = el('button', 'wg-leisure-btn wg-leisure-btn--ghost', 'Abbrechen');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', (event) => {
      event.preventDefault();
      this.cancelFootball();
    });
    this.matchHudEl.append(scoreRow, this.matchMsgEl, cancelBtn);
    options.root.appendChild(this.matchHudEl);

    this.onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && this.panelOpen) {
        event.preventDefault();
        event.stopPropagation();
        this.closePanel();
      }
    };
    window.addEventListener('keydown', this.onKeyDown, true);
    this.resetNpcs();
  }

  get isPanelOpen(): boolean {
    return this.panelOpen;
  }

  get isFootballRunning(): boolean {
    return this.match.running;
  }

  // ------------------------------------------------------------ Öffentliche Steuerung

  syncFromSave(): void {
    if (this.disposed) return;
    this.closePanel();
    this.fishing.reset();
    this.cancelFootball(true);
    this.saveLeisure(this.o.save.state.leisure);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.o.world.colliders.removeByOwner('leisure');
    this.group.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.hintEl.remove();
    this.hehlerBtn.remove();
    this.panelEl.remove();
    this.matchHudEl.remove();
  }

  getDebugState(): {
    panelOpen: boolean;
    mode: PanelMode | null;
    nearPlaceId: LeisurePlaceId | null;
    fishing: { phase: string; waitLeft: number; biteLeft: number; message: string };
    football: { running: boolean; goals: number; timeLeft: number; message: string };
    pub: { tab: string; dart: { throws: number; total: number }; billiards: { shots: number; pots: number } };
    save: LeisureSave;
  } {
    return {
      panelOpen: this.panelOpen,
      mode: this.mode,
      nearPlaceId: this.nearPlaceId,
      fishing: {
        phase: this.fishing.phase,
        waitLeft: Math.round(this.fishing.waitLeft * 100) / 100,
        biteLeft: Math.round(this.fishing.biteLeft * 100) / 100,
        message: this.fishingMessage,
      },
      football: {
        running: this.match.running,
        goals: this.match.goals,
        timeLeft: Math.round(this.match.timeLeft * 10) / 10,
        message: this.footballMessage,
      },
      pub: {
        tab: this.pubTab,
        dart: { throws: this.dartRound.throws, total: this.dartRound.total },
        billiards: { shots: this.billiardsRound.shots, pots: this.billiardsRound.pots },
      },
      save: this.o.save.state.leisure,
    };
  }

  // ------------------------------------------------------------ Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
    this.elapsed += step;

    const openedThisFrame = this.panelJustOpened;
    this.panelJustOpened = false;
    const paused = this.o.isPaused();
    const pos = this.o.player.controller.position;
    const onFoot = this.o.vehicles.active === null && !this.o.isInside();

    // Plätze in der Nähe (nur zu Fuß, nicht im Gebäude/Fahrzeug).
    let near: LeisurePlace | null = null;
    if (onFoot && !this.o.isInside()) {
      for (const place of LEISURE_PLACES) {
        if (Math.hypot(pos.x - place.interactX, pos.z - place.interactZ) <= place.interactRadius) {
          near = place;
          break;
        }
      }
    }
    this.nearPlaceId = near?.id ?? null;
    this.nearSpringboard =
      onFoot &&
      Math.hypot(pos.x - LEISURE_POOL.boardX, pos.z - LEISURE_POOL.boardZ) <= 3.2 &&
      !this.o.player.controller.inWater;
    this.nearHehler =
      onFoot &&
      this.o.save.state.leisure.fish.length > 0 &&
      Math.hypot(pos.x - HEHLER_LOCATION.interactX, pos.z - HEHLER_LOCATION.interactZ) <=
        HEHLER_LOCATION.interactRadius + 1.5;

    const blocked = this.o.isBlocked() && !this.panelOpen;

    // Panel schließen, wenn der Spieler weggeht oder pausiert.
    if (this.panelOpen && this.mode) {
      const anchor = this.panelAnchor(this.mode);
      if (
        paused ||
        !onFoot ||
        Math.hypot(pos.x - anchor.x, pos.z - anchor.z) > 9.5
      ) {
        this.closePanel();
      }
    }

    // Hinweis unten anzeigen.
    if (!paused && !blocked && onFoot && this.jumpTimer <= 0) {
      if (this.nearSpringboard) {
        this.showHint('E / AKTION: Vom Sprungbrett springen');
        if (this.o.input.wasPressed('interact') && !this.panelOpen) this.startSpringboardJump();
      } else if (near) {
        this.showHint(`E / AKTION: ${near.title}`);
        if (this.o.input.wasPressed('interact') && !this.panelOpen) this.openPanel(this.modeForPlace(near.id));
      } else {
        this.hintEl.hidden = true;
      }
    } else {
      this.hintEl.hidden = true;
    }

    // Hehler-Verkauf nur per Knopf (E gehört dort dem Hehler-Panel).
    const showHehler = this.nearHehler && !paused && !this.panelOpen && this.match.running === false;
    this.hehlerBtn.hidden = !showHehler;

    // Angeln läuft nur bei geöffnetem Angel-Tab.
    if (this.panelOpen && this.mode === 'fishing' && this.fishingTab === 'angle') {
      this.updateFishing(step, !openedThisFrame);
    }

    // Fußball-Update (Ball, Gegner, Zeit).
    if (this.match.running || this.match.finished) {
      this.updateFootball(step);
    } else {
      this.updateBallVisual();
    }
    this.updateNpcVisual();

    // Schwimmen im Freibad/See: Spieler ins Wasser setzen, Statistik zählen.
    this.updateSwimming(step, pos, onFoot);
    this.updateJump(step, pos);

    // Rute und Schwimmer animieren.
    if (this.rodMesh) {
      const bite = this.fishing.phase === 'bite';
      const twitch = bite ? Math.sin(this.elapsed * 46) * 0.32 : Math.sin(this.elapsed * 1.6) * 0.03;
      this.rodMesh.rotation.z = twitch;
    }
    if (this.bobberMesh) {
      const bite = this.fishing.phase === 'bite';
      const active = this.fishing.phase === 'waiting' || bite;
      this.bobberMesh.visible = active;
      if (active) {
        this.bobberMesh.position.y =
          -0.04 + Math.sin(this.elapsed * (bite ? 18 : 2.2)) * (bite ? 0.09 : 0.025);
        this.bobberMesh.position.x = -1250 + (bite ? Math.sin(this.elapsed * 31) * 0.12 : 0);
      }
    }
  }

  private showHint(text: string): void {
    if (text !== this.lastHintText) {
      this.lastHintText = text;
      this.hintEl.textContent = text;
    }
    this.hintEl.hidden = false;
  }

  private modeForPlace(id: LeisurePlaceId): PanelMode {
    switch (id) {
      case 'fishing':
        return 'fishing';
      case 'imbiss':
        return 'imbiss';
      case 'lake':
        return 'lake';
      case 'football':
        return 'football';
      case 'pool':
        return 'pool';
      case 'pub':
        return 'pub';
    }
  }

  private panelAnchor(mode: PanelMode): { x: number; z: number } {
    switch (mode) {
      case 'fishing':
        return { x: leisurePlace('fishing').interactX, z: leisurePlace('fishing').interactZ };
      case 'imbiss':
        return { x: leisurePlace('imbiss').interactX, z: leisurePlace('imbiss').interactZ };
      case 'hehler':
        return { x: HEHLER_LOCATION.interactX, z: HEHLER_LOCATION.interactZ };
      case 'football':
        return { x: leisurePlace('football').interactX, z: leisurePlace('football').interactZ };
      case 'pub':
        return { x: leisurePlace('pub').interactX, z: leisurePlace('pub').interactZ };
      case 'pool':
        return { x: leisurePlace('pool').interactX, z: leisurePlace('pool').interactZ };
      case 'lake':
        return { x: leisurePlace('lake').interactX, z: leisurePlace('lake').interactZ };
    }
  }

  // ------------------------------------------------------------ Angeln

  private updateFishing(dt: number, acceptInteract: boolean): void {
    if (this.fishing.phase === 'waiting' || this.fishing.phase === 'bite') {
      const before = this.fishing.phase;
      const ev = this.fishing.tick(dt);
      if (ev === 'bite') {
        this.fishingMessage = 'Biss! Jetzt ziehen!';
        this.o.audio.playUiClick(1320);
        window.setTimeout(() => {
          if (!this.disposed && this.fishing.phase === 'bite') this.o.audio.playUiClick(1560);
        }, 140);
        this.renderPanel();
      } else if (ev === 'escaped') {
        this.fishingMessage = 'Entwischt! Der Fisch war schneller – wirf nochmal aus.';
        this.o.audio.playUiClick(300);
        this.renderPanel();
      } else if (before === 'waiting' && Math.floor((this.fishing.waitLeft + dt) * 2) !== Math.floor(this.fishing.waitLeft * 2)) {
        this.updateFishingProgress();
      }
    }
    const reelPressed = acceptInteract && this.o.input.wasPressed('interact');
    if (reelPressed) {
      if (this.fishing.phase === 'waiting' || this.fishing.phase === 'bite' || this.fishing.phase === 'missed') {
        this.reelFishing();
      } else if (this.fishing.phase === 'idle' || this.fishing.phase === 'caught') {
        this.castFishing();
      }
    }
  }

  private updateFishingProgress(): void {
    const bar = this.panelEl.querySelector<HTMLElement>('.wg-leisure-bitebar__fill');
    if (!bar) return;
    const pct = this.fishing.phase === 'bite'
      ? (this.fishing.biteLeft / Math.max(0.01, this.fishing.biteWindow)) * 100
      : 100;
    bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  }

  private castFishing(): void {
    const ok = this.fishing.cast(this.o.getHours(), this.o.getWeather(), Math.random);
    if (!ok) return;
    this.fishingResult = null;
    this.fishingMessage = 'Rute ausgeworfen – warte auf den Biss …';
    this.o.audio.playUiClick(620);
    this.renderPanel();
  }

  private reelFishing(): void {
    const res = this.fishing.reel(Math.random);
    if (res.result === 'caught' && res.fish) {
      this.fishingResult = res.fish;
      const ts = Date.now();
      const next = addCaughtFish(this.o.save.state.leisure, res.fish, ts, `fish-${ts}-${this.o.save.state.leisure.fishCaught + 1}`);
      this.saveLeisure(next.save);
      this.fishingMessage = `${res.fish.name} gefangen! ${res.fish.cm.toFixed(1)} cm · ${res.fish.kg.toFixed(2)} kg · Wert $${res.fish.price}`;
      this.o.audio.playPickup();
      this.o.bus.emit('onNotification', {
        text: `Gefangen: ${res.fish.name} (${res.fish.kg.toFixed(2)} kg)`,
        tone: 'success',
        durationMs: 2600,
      });
      this.o.onPhoneRefresh?.();
      this.o.onFishCaught?.(res.fish);
    } else if (res.result === 'tooEarly') {
      this.fishingMessage = 'Zu früh gezogen – der Fisch hat sich erschreckt. Wirf nochmal aus.';
      this.o.audio.playUiClick(340);
    } else if (res.result === 'missed') {
      this.fishingMessage = 'Entwischt! Wirf nochmal aus.';
      this.o.audio.playUiClick(300);
    } else {
      this.fishingMessage = 'Wirf die Rute aus und warte auf den Biss.';
    }
    this.renderPanel();
  }

  private buyRod(): void {
    if (this.o.save.state.leisure.rodOwned) return;
    if (this.o.getCash() < ROD_PRICE) {
      this.fishingMessage = `Zu wenig Bargeld – die Rute kostet $${ROD_PRICE}.`;
      this.renderPanel();
      return;
    }
    this.o.addCash(-ROD_PRICE, 'Angelrute gekauft');
    this.saveLeisure({ ...this.o.save.state.leisure, rodOwned: true });
    this.fishingMessage = 'Rute gekauft! Wirf sie vom Steg aus.';
    this.o.audio.playPickup();
    this.renderPanel();
  }

  // ------------------------------------------------------------ Fußball

  private startFootball(): void {
    this.closePanel();
    this.footballPanelResult = null;
    this.footballMessage = 'Lauf zum Ball und drücke E oder SCHUSS!';
    this.match.start();
    this.matchHudEl.hidden = false;
    this.o.audio.playUiClick(880);
    this.updateMatchHud();
  }

  private tryKick(): void {
    if (!this.match.running) return;
    const pos = this.o.player.controller.position;
    const localX = pos.x - this.footballCenter.x;
    const localZ = pos.z - this.footballCenter.z;
    const ballWX = this.footballCenter.x + this.match.ballX;
    const ballWZ = this.footballCenter.z + this.match.ballZ;
    let aimX = -this.match.ballX + (Math.random() - 0.5) * 1.6;
    let aimZ = -FOOTBALL_HALF_DEPTH - this.match.ballZ;
    if (Math.hypot(aimX, aimZ) < 0.01) aimZ = -1;
    const kicked = this.match.kick(localX, localZ, aimX, aimZ, 16);
    if (kicked) {
      this.footballMessage = '';
      this.o.audio.playUiClick(700);
    } else {
      this.footballMessage = `Geh näher zum Ball (${Math.hypot(ballWX - pos.x, ballWZ - pos.z).toFixed(1)} m).`;
    }
    this.updateMatchHud();
  }

  private updateFootball(dt: number): void {
    if (this.match.running) {
      const beforeGoals = this.match.goals;
      if (this.o.input.wasPressed('interact') && !this.panelOpen && this.jumpTimer <= 0) this.tryKick();
      const result = this.match.step(dt);
      if (this.match.goals > beforeGoals) {
        this.o.audio.playPickup();
        this.footballMessage = `TOR! ${this.match.goals} Tore`;
        this.updateMatchHud();
      }
      if (result) this.finishFootball(result);
    }
    this.updateBallVisual();
    if (this.match.running) this.updateMatchHud();
  }

  private finishFootball(result: FootballResult): void {
    this.matchHudEl.hidden = true;
    this.footballPanelResult = result;
    const save = this.o.save.state.leisure;
    const win = result.won ? 1 : 0;
    if (result.reward > 0) this.o.addCash(result.reward, `Bolzplatz: ${result.goals} Tore`);
    this.saveLeisure({
      ...save,
      footballBest: Math.max(save.footballBest, result.goals),
      footballMatches: save.footballMatches + 1,
      footballWins: save.footballWins + win,
      footballEarned: save.footballEarned + result.reward,
    });
    this.o.audio.playPickup();
    this.o.bus.emit('onNotification', {
      text: result.reward > 0
        ? `Bolzplatz beendet: ${result.goals} Tore · +$${result.reward}`
        : `Bolzplatz beendet: ${result.goals} Tore · kein Preisgeld`,
      tone: result.reward > 0 ? 'success' : 'info',
      durationMs: 3200,
    });
    this.openPanel('football');
    this.o.onPhoneRefresh?.();
  }

  private cancelFootball(silent = false): void {
    if (this.match.running) {
      this.match.running = false;
      this.match.finished = false;
      this.matchHudEl.hidden = true;
      this.footballMessage = '';
      if (!silent) this.o.bus.emit('onNotification', { text: 'Bolzplatz-Spiel abgebrochen.', tone: 'info', durationMs: 2000 });
    }
  }

  private updateMatchHud(): void {
    this.matchScoreEl.textContent = `${this.match.goals} ${this.match.goals === 1 ? 'Tor' : 'Tore'}`;
    this.matchTimeEl.textContent = `${Math.ceil(this.match.timeLeft)} s`;
    this.matchMsgEl.textContent = this.footballMessage;
  }

  private updateBallVisual(): void {
    if (!this.ballMesh) return;
    const x = this.footballCenter.x + this.match.ballX;
    const z = this.footballCenter.z + this.match.ballZ;
    this.ballMesh.position.set(x, this.footballBaseY + 0.22, z);
    const spin = (Math.abs(this.match.ballVx) + Math.abs(this.match.ballVz)) * 0.15;
    this.ballMesh.rotation.y += spin * 0.1;
    this.ballMesh.rotation.x += spin * 0.1;
  }

  private resetNpcs(): void {
    for (let i = 0; i < this.npcMeshes.length; i += 1) {
      const npc = this.match.npcs[i];
      const mesh = this.npcMeshes[i];
      if (!npc || !mesh) continue;
      mesh.position.set(this.footballCenter.x + npc.x, this.footballBaseY + 0.85, this.footballCenter.z + npc.z);
    }
  }

  private updateNpcVisual(): void {
    for (let i = 0; i < this.npcMeshes.length; i += 1) {
      const npc = this.match.npcs[i];
      const mesh = this.npcMeshes[i];
      if (!npc || !mesh) continue;
      mesh.position.x = this.footballCenter.x + npc.x;
      mesh.position.z = this.footballCenter.z + npc.z;
      mesh.position.y = this.footballBaseY + 0.85 + (this.match.running ? Math.abs(Math.sin(this.elapsed * 8 + i)) * 0.06 : 0);
      mesh.rotation.y = Math.atan2(npc.vx, npc.vz);
    }
  }

  // ------------------------------------------------------------ Schwimmen

  private updateSwimming(step: number, pos: THREE.Vector3, onFoot: boolean): void {
    const ctrl = this.o.player.controller;
    const inLeisure =
      isLeisureWaterAt(pos.x, pos.z) ||
      (ctrl.inWater && (isLeisureWaterAt(pos.x, pos.z) || Math.hypot(pos.x - LEISURE_LAKE.x, pos.z - LEISURE_LAKE.z) < 65));
    // Beim Hineingehen ins Freibad/See: Spieler ins Wasser setzen (Boden ist dort fest).
    if (onFoot && !ctrl.inWater && !ctrl.dead && !this.jumpQueued && isLeisureWaterAt(pos.x, pos.z) && pos.y > -0.6 && pos.y < 1.4) {
      ctrl.teleport(pos.x, -1.25, pos.z);
      this.o.audio.playUiClick(320);
    }
    if (!onFoot) {
      if (this.swimWas) this.flushSwim();
      this.swimWas = false;
      return;
    }
    const swimming = ctrl.inWater && inLeisure;
    if (swimming) {
      this.swimWas = true;
      const save = this.o.save.state.leisure;
      save.swimSeconds += step;
      if (ctrl.underwater) save.diveSeconds += step;
      this.swimSaveAcc += step;
      if (this.swimSaveAcc >= 2) {
        this.swimSaveAcc = 0;
        this.saveLeisure({ ...save });
      }
    } else if (this.swimWas) {
      this.swimWas = false;
      this.flushSwim();
    }
  }

  private flushSwim(): void {
    this.swimSaveAcc = 0;
    const save = this.o.save.state.leisure;
    this.saveLeisure({
      ...save,
      swimSeconds: Math.round(save.swimSeconds),
      diveSeconds: Math.round(save.diveSeconds),
    });
  }

  private startSpringboardJump(): void {
    if (this.jumpTimer > 0) return;
    const quality = 0.45 + Math.random() * 0.55;
    const jump = springboardJump(quality);
    this.jumpTimer = Math.max(0.5, jump.duration);
    this.jumpQueued = true;
    this.o.audio.playUiClick(940);
    this.hintEl.hidden = true;
  }

  private updateJump(step: number, pos: THREE.Vector3): void {
    if (this.jumpTimer <= 0) return;
    this.jumpTimer -= step;
    if (this.jumpTimer > 0) return;
    this.jumpTimer = 0;
    if (!this.jumpQueued) return;
    this.jumpQueued = false;
    const ctrl = this.o.player.controller;
    const save = this.o.save.state.leisure;
    this.saveLeisure({ ...save, springboardJumps: save.springboardJumps + 1 });
    // Nach dem Sprung landet der Spieler im Becken (Controll er schwimmt dank Wasserfläche).
    ctrl.teleport(LEISURE_POOL.jumpX, -0.9, LEISURE_POOL.jumpZ);
    this.o.audio.playUiClick(300);
    this.o.audio.playUiClick(520);
    this.o.bus.emit('onNotification', {
      text: 'Sprung vom Sprungbrett! Rein ins kühle Nass.',
      tone: 'success',
      durationMs: 2400,
    });
    void pos;
    this.o.onPhoneRefresh?.();
  }

  // ------------------------------------------------------------ Panel

  private openPanel(mode: PanelMode): void {
    if (this.disposed) return;
    this.panelOpen = true;
    this.panelJustOpened = true;
    this.mode = mode;
    this.hintEl.hidden = true;
    this.hehlerBtn.hidden = true;
    this.panelEl.hidden = false;
    this.o.audio.playUiClick(760);
    if (mode === 'pub') {
      this.resetPubRounds(true);
    }
    if (mode === 'fishing') {
      this.fishingTab = 'angle';
    }
    this.renderPanel();
  }

  private closePanel(): void {
    if (!this.panelOpen) return;
    if (this.mode === 'pub') this.refundPubStake();
    this.panelOpen = false;
    this.mode = null;
    this.panelEl.hidden = true;
    this.panelEl.replaceChildren();
  }

  private panelTitle(): string {
    switch (this.mode) {
      case 'fishing':
        return '🎣 Angelsteg Kiefernsee';
      case 'imbiss':
        return '🍟 Imbiss Kiefernsee';
      case 'hehler':
        return '🐟 Fische an Hehler verkaufen';
      case 'football':
        return '⚽ Bolzplatz Lindenpark';
      case 'pub':
        return '🎯 Kneipe Zum Krummen Krug';
      case 'pool':
        return '🏊 Freibad Lindenau';
      case 'lake':
        return '🏊 Badestelle Kiefernsee';
      default:
        return 'Freizeit';
    }
  }

  private renderPanel(): void {
    if (!this.panelOpen || !this.mode) return;
    const wrap = el('div', 'wg-leisure-panel__inner');
    const head = el('div', 'wg-leisure-panel__head');
    head.appendChild(el('strong', 'wg-leisure-panel__title', this.panelTitle()));
    const close = el('button', 'wg-leisure-close', '✕');
    close.type = 'button';
    close.dataset.action = 'close';
    close.setAttribute('aria-label', 'Schließen');
    head.appendChild(close);
    wrap.appendChild(head);

    switch (this.mode) {
      case 'fishing':
        wrap.appendChild(this.renderFishing());
        break;
      case 'imbiss':
        wrap.appendChild(this.renderFishSale(1, 'Imbiss zahlt den vollen Preis.'));
        break;
      case 'hehler':
        wrap.appendChild(this.renderFishSale(1.1, 'Hehler zahlt 10 % mehr als der Imbiss.'));
        break;
      case 'football':
        wrap.appendChild(this.renderFootball());
        break;
      case 'pub':
        wrap.appendChild(this.renderPub());
        break;
      case 'pool':
      case 'lake':
        wrap.appendChild(this.renderSwim());
        break;
    }
    this.panelEl.replaceChildren(wrap);
  }

  private button(label: string, action: string, extra?: string, disabled = false): HTMLButtonElement {
    const b = el('button', `wg-leisure-btn${extra ? ` ${extra}` : ''}`, label);
    b.type = 'button';
    b.dataset.action = action;
    b.disabled = disabled;
    return b;
  }

  private renderFishing(): HTMLElement {
    const wrap = el('div', 'wg-leisure-body');
    const save = this.o.save.state.leisure;
    if (!save.rodOwned) {
      wrap.appendChild(el('p', 'wg-leisure-text', 'Für den Angelsteg brauchst du eine eigene Rute.'));
      wrap.appendChild(el('p', 'wg-leisure-meta', `Rute: $${ROD_PRICE} · Bargeld: $${this.o.getCash()}`));
      wrap.appendChild(this.button(`Rute kaufen ($${ROD_PRICE})`, 'buy-rod', 'wg-leisure-btn--primary', this.o.getCash() < ROD_PRICE));
      wrap.appendChild(el('p', 'wg-leisure-msg', this.fishingMessage));
      return wrap;
    }

    const tabs = el('div', 'wg-leisure-tabs');
    const t1 = this.button('Angeln', 'fishing-tab-angle', this.fishingTab === 'angle' ? 'is-active' : '');
    const t2 = this.button(`Sammlung (${save.fish.length})`, 'fishing-tab-sammlung', this.fishingTab === 'sammlung' ? 'is-active' : '');
    tabs.append(t1, t2);
    wrap.appendChild(tabs);

    if (this.fishingTab === 'sammlung') {
      wrap.appendChild(this.fishCollectionEl());
      return wrap;
    }

    const hour = this.o.getHours();
    const slot = timeSlotForHour(hour);
    const weather = weatherGroupFor(this.o.getWeather());
    const slotLabel = slot === 'morgen' ? 'Morgen' : slot === 'tag' ? 'Tag' : slot === 'abend' ? 'Abend' : 'Nacht';
    wrap.appendChild(el('p', 'wg-leisure-meta', `Tageszeit: ${slotLabel} · Wetter: ${weather === 'sonne' ? 'trocken' : weather === 'regen' ? 'Regen' : 'Schnee'}`));

    const phase = this.fishing.phase;
    if (phase === 'waiting') {
      const bar = el('div', 'wg-leisure-bitebar');
      const fill = el('span', 'wg-leisure-bitebar__fill');
      bar.appendChild(fill);
      wrap.appendChild(bar);
      wrap.appendChild(el('p', 'wg-leisure-msg', this.fishingMessage));
      wrap.appendChild(this.button('Warten …', 'fishing-reel', 'wg-leisure-btn--primary', true));
    } else if (phase === 'bite') {
      const bar = el('div', 'wg-leisure-bitebar wg-leisure-bitebar--bite');
      const fill = el('span', 'wg-leisure-bitebar__fill');
      fill.style.width = '100%';
      bar.appendChild(fill);
      wrap.appendChild(bar);
      wrap.appendChild(el('p', 'wg-leisure-msg wg-leisure-msg--bite', 'Biss! Rute zuckt – jetzt ziehen!'));
      wrap.appendChild(this.button('JETZT ZIEHEN!', 'fishing-reel', 'wg-leisure-btn--bite'));
    } else {
      wrap.appendChild(el('p', 'wg-leisure-msg', this.fishingMessage));
      wrap.appendChild(this.button(phase === 'caught' ? 'Nochmal auswerfen' : 'Auswerfen', 'fishing-cast', 'wg-leisure-btn--primary'));
    }
    wrap.appendChild(el('p', 'wg-leisure-meta', `Fänge: ${this.fishingResult ? `${this.fishingResult.name}, ${this.fishingResult.cm.toFixed(1)} cm, ${this.fishingResult.kg.toFixed(2)} kg` : `${save.fishCaught} insgesamt`}`));
    wrap.appendChild(el('p', 'wg-leisure-hintline', `Leertaste/E: auswerfen bzw. im Biss-Fenster (${FISHING_BITE_WINDOW.toFixed(1)} s) ziehen.`));
    return wrap;
  }

  private fishCollectionEl(): HTMLElement {
    const wrap = el('div', 'wg-leisure-collection');
    const save = this.o.save.state.leisure;
    const species = fishCollection(save);
    const found = species.filter((entry) => entry.count > 0);
    wrap.appendChild(el('p', 'wg-leisure-meta', `${save.fish.length} Fische im Eimer · ${totalFishWeight(save).toFixed(2)} kg · Wert $${fishInventoryValue(save)}`));
    const grid = el('div', 'wg-leisure-fishgrid');
    for (const id of FISH_SPECIES_ORDER) {
      const entry = species.find((s) => s.id === id);
      if (!entry) continue;
      const row = el('div', `wg-leisure-fishrow${entry.count > 0 ? ' is-found' : ''}`);
      row.style.setProperty('--fish-color', entry.color);
      row.appendChild(el('span', 'wg-leisure-fishrow__name', entry.name));
      row.appendChild(
        el('span', 'wg-leisure-fishrow__stat', entry.count > 0 ? `${entry.count}× · ${entry.bestKg.toFixed(2)} kg · ${entry.bestCm.toFixed(1)} cm` : 'noch nicht gefangen'),
      );
      grid.appendChild(row);
    }
    wrap.appendChild(grid);
    if (found.length === 0) {
      wrap.appendChild(el('p', 'wg-leisure-text', 'Noch keine Fische gefangen. Wirf am Steg aus!'));
    } else {
      const list = el('div', 'wg-leisure-list');
      for (const fish of save.fish.slice(-10).reverse()) {
        const row = el('div', 'wg-leisure-listrow');
        row.appendChild(el('span', undefined, `${fish.name}`));
        row.appendChild(el('span', 'wg-leisure-listrow__sub', `${fish.cm.toFixed(1)} cm · ${fish.kg.toFixed(2)} kg · $${fish.price}`));
        list.appendChild(row);
      }
      wrap.appendChild(list);
    }
    return wrap;
  }

  private renderFishSale(bonus: number, note: string): HTMLElement {
    const wrap = el('div', 'wg-leisure-body');
    const save = this.o.save.state.leisure;
    wrap.appendChild(el('p', 'wg-leisure-text', note));
    if (save.fish.length === 0) {
      wrap.appendChild(el('p', 'wg-leisure-msg', 'Dein Eimer ist leer. Fang zuerst ein paar Fische am Steg.'));
      return wrap;
    }
    const value = fishInventoryValue(save, bonus);
    wrap.appendChild(el('p', 'wg-leisure-meta', `${save.fish.length} Fische · ${totalFishWeight(save).toFixed(2)} kg · Erlös $${value}`));
    wrap.appendChild(this.button(`Alle verkaufen (+$${value})`, 'sell-all', 'wg-leisure-btn--primary'));
    const list = el('div', 'wg-leisure-list');
    for (const fish of save.fish.slice().reverse()) {
      const row = el('div', 'wg-leisure-listrow');
      row.appendChild(el('span', undefined, `${fish.name} · ${fish.cm.toFixed(1)} cm · ${fish.kg.toFixed(2)} kg`));
      const price = Math.round(fish.price * bonus);
      const btn = this.button(`+$${price}`, 'sell-one', 'wg-leisure-btn--small');
      btn.dataset.id = fish.id;
      row.appendChild(btn);
      list.appendChild(row);
    }
    wrap.appendChild(list);
    return wrap;
  }

  private renderFootball(): HTMLElement {
    const wrap = el('div', 'wg-leisure-body');
    const save = this.o.save.state.leisure;
    if (this.match.running) {
      wrap.appendChild(el('p', 'wg-leisure-text', 'Das Spiel läuft – schließ das Panel und kick den Ball!'));
      wrap.appendChild(this.button('Panel schließen', 'close', 'wg-leisure-btn--primary'));
      return wrap;
    }
    if (this.footballPanelResult) {
      const r = this.footballPanelResult;
      wrap.appendChild(el('p', 'wg-leisure-result', `${r.goals} ${r.goals === 1 ? 'Tor' : 'Tore'}${r.won ? ' – Sieg!' : ''}`));
      wrap.appendChild(
        el('p', 'wg-leisure-msg', r.reward > 0 ? `Belohnung: +$${r.reward}${r.won ? ' (Siegbonus enthalten)' : ''}` : 'Kein Preisgeld – versuch es nochmal!'),
      );
    } else {
      wrap.appendChild(el('p', 'wg-leisure-text', `Kick den Ball gegen ${FOOTBALL_NPC_COUNT} Fußgänger ins Tor. ${FOOTBALL_DURATION} Sekunden Zeit.`));
      wrap.appendChild(el('p', 'wg-leisure-meta', `Pro Tor $${15} · ab ${FOOTBALL_WIN_GOALS} Toren +$${60} Bonus · Rekord: ${save.footballBest} Tore`));
    }
    wrap.appendChild(this.button(this.footballPanelResult ? 'Nochmal spielen' : 'Spiel starten', 'football-start', 'wg-leisure-btn--primary'));
    return wrap;
  }

  private resetPubRounds(refund: boolean): void {
    if (refund) this.refundPubStake();
    this.dartRound.reset();
    this.billiardsRound.reset();
    this.pubStakeLocked = 0;
    this.pubSettled = true;
    this.pubMessage = 'Wähle einen Einsatz und wirf.';
  }

  private refundPubStake(): void {
    if (this.pubStakeLocked > 0 && !this.pubSettled) {
      this.o.addCash(this.pubStakeLocked, 'Kneipe: Einsatz zurück');
    }
    this.pubStakeLocked = 0;
    this.pubSettled = true;
  }

  private ensurePubStakeLocked(): void {
    if (this.pubSettled || this.pubStakeLocked !== this.pubStake) {
      if (!this.pubSettled && this.pubStakeLocked > 0 && this.pubStakeLocked !== this.pubStake) {
        this.o.addCash(this.pubStakeLocked, 'Kneipe: Einsatz zurück');
      }
      this.pubSettled = false;
      this.pubStakeLocked = this.pubStake;
      if (this.pubStake > 0) this.o.addCash(-this.pubStake, 'Kneipe: Einsatz');
    }
  }

  private startPubRoundIfNeeded(): void {
    if (this.pubTab === 'dart' && this.dartRound.done) {
      this.dartRound.reset();
      this.pubSettled = true;
    }
    if (this.pubTab === 'billiards' && this.billiardsRound.done) {
      this.billiardsRound.reset();
      this.pubSettled = true;
    }
    this.ensurePubStakeLocked();
  }

  private renderPub(): HTMLElement {
    const wrap = el('div', 'wg-leisure-body');
    const save = this.o.save.state.leisure;
    const tabs = el('div', 'wg-leisure-tabs');
    tabs.append(
      this.button('🎯 Dart (3 Würfe)', 'pub-tab-dart', this.pubTab === 'dart' ? 'is-active' : ''),
      this.button('🎱 Billard (1 Runde)', 'pub-tab-billiards', this.pubTab === 'billiards' ? 'is-active' : ''),
    );
    wrap.appendChild(tabs);

    const stakes = el('div', 'wg-leisure-stakes');
    stakes.appendChild(el('span', 'wg-leisure-meta', 'Einsatz:'));
    for (const stake of PUB_STAKES) {
      const active = this.pubStake === stake;
      const b = this.button(stake === 0 ? 'Ohne' : `$${stake}`, `pub-stake-${stake}`, `wg-leisure-btn--small${active ? ' is-active' : ''}`);
      stakes.appendChild(b);
    }
    wrap.appendChild(stakes);

    if (this.pubTab === 'dart') {
      const round = this.dartRound;
      wrap.appendChild(el('p', 'wg-leisure-meta', `Ziel: ab ${DART_WIN_SCORE} Punkten mit 3 Darts gewinnst du · Rekord: ${save.dartBest}`));
      const board = el('div', 'wg-leisure-board wg-leisure-board--dart');
      board.dataset.board = 'dart';
      board.setAttribute('role', 'button');
      board.setAttribute('aria-label', 'Dartscheibe – zum Werfen antippen');
      board.appendChild(el('span', 'wg-leisure-board__bull', '50'));
      wrap.appendChild(board);
      wrap.appendChild(el('p', 'wg-leisure-msg', `${this.pubMessage}`));
      wrap.appendChild(el('p', 'wg-leisure-meta', `Würfe: ${round.throws}/3 · Summe: ${round.total}${round.hits.length > 0 ? ` · Letzte: ${round.hits.map((h) => h.label).join(', ')}` : ''}`));
      if (round.done) wrap.appendChild(this.button('Neue Runde', 'pub-new-round', 'wg-leisure-btn--primary'));
      else wrap.appendChild(el('p', 'wg-leisure-hintline', 'Tippe auf die Scheibe. Doppel zählt ×2, Triple ×3, Bull 25/50.'));
    } else {
      const round = this.billiardsRound;
      wrap.appendChild(el('p', 'wg-leisure-meta', `Ziel: mindestens ${BILLIARDS_WIN_POTS} von 3 Kugeln einlochen · Rekord: ${save.billiardsBest}`));
      const table = el('div', 'wg-leisure-board wg-leisure-board--billiards');
      table.dataset.board = 'billiards';
      table.setAttribute('role', 'button');
      table.setAttribute('aria-label', 'Billardtisch – Kugel Richtung Tasche antippen');
      for (const pos of ['tl', 'tr', 'ml', 'mr', 'bl', 'br']) {
        table.appendChild(el('span', `wg-leisure-pocket wg-leisure-pocket--${pos}`));
      }
      table.appendChild(el('span', 'wg-leisure-ball wg-leisure-ball--white'));
      wrap.appendChild(table);
      wrap.appendChild(el('p', 'wg-leisure-msg', this.pubMessage));
      wrap.appendChild(el('p', 'wg-leisure-meta', `Stöße: ${round.shots}/3 · Eingelocht: ${round.pots}`));
      if (round.done) wrap.appendChild(this.button('Neue Runde', 'pub-new-round', 'wg-leisure-btn--primary'));
      else wrap.appendChild(el('p', 'wg-leisure-hintline', 'Tippe in die Nähe einer Tasche (Ecken oder Seitenmitte), um die Kugel einzulochen.'));
    }
    return wrap;
  }

  private settlePubIfDone(): void {
    if (this.pubSettled) return;
    const done = this.pubTab === 'dart' ? this.dartRound.done : this.billiardsRound.done;
    if (!done) return;
    const save = this.o.save.state.leisure;
    if (this.pubTab === 'dart') {
      const payout = settleDartRound(this.dartRound.total, this.pubStake);
      const stake = this.pubStakeLocked;
      if (payout.won && stake > 0) this.o.addCash(stake * 2, 'Kneipe: Dart gewonnen');
      this.pubMessage = payout.won
        ? `Gewonnen! ${this.dartRound.total} Punkte${payout.net > 0 ? ` · +$${payout.net}` : ''}`
        : `Knapp daneben: ${this.dartRound.total} Punkte${payout.net < 0 ? ` · -$${Math.abs(payout.net)}` : ''}`;
      this.saveLeisure({
        ...save,
        dartBest: Math.max(save.dartBest, this.dartRound.total),
        dartRounds: save.dartRounds + 1,
        dartEarned: save.dartEarned + payout.net,
      });
    } else {
      const payout = settleBilliardsRound(this.billiardsRound.pots, this.pubStake);
      const stake = this.pubStakeLocked;
      if (payout.won && stake > 0) this.o.addCash(stake * 2, 'Kneipe: Billard gewonnen');
      this.pubMessage = payout.won
        ? `Runde gewonnen! ${this.billiardsRound.pots} Kugeln${payout.net > 0 ? ` · +$${payout.net}` : ''}`
        : `Runde verloren: ${this.billiardsRound.pots} Kugeln${payout.net < 0 ? ` · -$${Math.abs(payout.net)}` : ''}`;
      this.saveLeisure({
        ...save,
        billiardsBest: Math.max(save.billiardsBest, this.billiardsRound.pots),
        billiardsRounds: save.billiardsRounds + 1,
        billiardsEarned: save.billiardsEarned + payout.net,
      });
    }
    this.pubStakeLocked = 0;
    this.pubSettled = true;
    this.o.audio.playPickup();
    this.o.onPhoneRefresh?.();
  }

  private renderSwim(): HTMLElement {
    const wrap = el('div', 'wg-leisure-body');
    const save = this.o.save.state.leisure;
    const ctrl = this.o.player.controller;
    wrap.appendChild(
      el(
        'p',
        'wg-leisure-text',
        'Geh ins Wasser, um zu schwimmen. Unter Wasser sinkt der Sauerstoff, an der Oberfläche füllt er sich wieder auf. Niemand ertrinkt sofort.',
      ),
    );
    wrap.appendChild(el('p', 'wg-leisure-meta', `Ausdauer: ${Math.round(ctrl.stamina)} % · Sauerstoff: ${Math.round(ctrl.oxygen)} %`));
    wrap.appendChild(el('p', 'wg-leisure-meta', `Schwimmzeit: ${Math.floor(save.swimSeconds / 60)} min ${save.swimSeconds % 60} s · Getaucht: ${save.diveSeconds} s · Sprünge: ${save.springboardJumps}`));
    if (this.mode === 'pool') {
      wrap.appendChild(
        el('p', 'wg-leisure-hintline', 'Zum Sprungbrett am Ostende gehen und dort E / AKTION drücken. Im Wasser: Ducken zum Tauchen, Sprinten verbraucht mehr Ausdauer.'),
      );
    } else {
      wrap.appendChild(el('p', 'wg-leisure-hintline', 'Geh an der Badestelle ins Wasser. Ducken zum Tauchen, Sprinten verbraucht mehr Ausdauer.'));
    }
    return wrap;
  }

  // ------------------------------------------------------------ Panel-Ereignisse

  private handlePanelClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const board = target?.closest<HTMLElement>('[data-board]');
    if (board) {
      event.preventDefault();
      const rect = board.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
      this.handleBoardTap(board.dataset.board ?? '', nx, -ny);
      return;
    }
    const button = target?.closest<HTMLButtonElement>('button[data-action]');
    if (!button) return;
    event.preventDefault();
    const action = button.dataset.action ?? '';
    const id = button.dataset.id ?? '';
    this.o.audio.playUiClick(900);
    switch (action) {
      case 'close':
        this.closePanel();
        return;
      case 'buy-rod':
        this.buyRod();
        return;
      case 'fishing-tab-angle':
        this.fishingTab = 'angle';
        this.renderPanel();
        return;
      case 'fishing-tab-sammlung':
        this.fishingTab = 'sammlung';
        this.renderPanel();
        return;
      case 'fishing-cast':
        this.castFishing();
        return;
      case 'fishing-reel':
        if (this.fishing.phase === 'bite' || this.fishing.phase === 'missed') this.reelFishing();
        return;
      case 'sell-all':
      case 'sell-one': {
        const bonus = this.mode === 'hehler' ? 1.1 : 1;
        const res = sellFish(this.o.save.state.leisure, action === 'sell-all' ? 'all' : [id], bonus);
        if (res.sold > 0) {
          this.saveLeisure(res.save);
          this.o.addCash(res.earned, `Fischverkauf (${res.sold}×)`);
          this.o.audio.playPickup();
          this.o.bus.emit('onNotification', {
            text: `${res.sold} ${res.sold === 1 ? 'Fisch' : 'Fische'} verkauft: +$${res.earned}`,
            tone: 'success',
            durationMs: 2600,
          });
          this.o.onPhoneRefresh?.();
          this.renderPanel();
        }
        return;
      }
      case 'football-start':
        this.startFootball();
        return;
      case 'pub-tab-dart':
        if (this.pubTab !== 'dart') {
          this.refundPubStake();
          this.pubTab = 'dart';
          this.dartRound.reset();
          this.pubMessage = 'Wähle einen Einsatz und wirf.';
        }
        this.renderPanel();
        return;
      case 'pub-tab-billiards':
        if (this.pubTab !== 'billiards') {
          this.refundPubStake();
          this.pubTab = 'billiards';
          this.billiardsRound.reset();
          this.pubMessage = 'Wähle einen Einsatz und stoß.';
        }
        this.renderPanel();
        return;
      case 'pub-new-round':
        this.refundPubStake();
        this.dartRound.reset();
        this.billiardsRound.reset();
        this.pubMessage = 'Wähle einen Einsatz und wirf.';
        this.renderPanel();
        return;
      default:
        if (action.startsWith('pub-stake-')) {
          const value = Number(action.slice('pub-stake-'.length));
          if (PUB_STAKES.includes(value)) {
            if (this.pubStakeLocked > 0 && !this.pubSettled) {
              this.refundPubStake();
              this.dartRound.reset();
              this.billiardsRound.reset();
            }
            this.pubStake = value;
            this.pubMessage = value > 0 ? `Einsatz $${value} gewählt. Jetzt wirf.` : 'Ohne Einsatz – nur um den Rekord.';
            this.renderPanel();
          }
        }
    }
  }

  private handleBoardTap(kind: string, x: number, y: number): void {
    if (this.mode !== 'pub') return;
    if (kind === 'dart') {
      if (this.pubTab !== 'dart' || this.dartRound.done) return;
      this.startPubRoundIfNeeded();
      const res = this.dartRound.throwAt(x, y);
      this.o.audio.playUiClick(1000);
      this.pubMessage = `${res.hit.label} · ${res.hit.score} Punkte`;
      this.settlePubIfDone();
      this.renderPanel();
      return;
    }
    if (kind === 'billiards') {
      if (this.pubTab !== 'billiards' || this.billiardsRound.done) return;
      this.startPubRoundIfNeeded();
      const res = this.billiardsRound.shootAt(x, y);
      this.o.audio.playUiClick(res.potted ? 1100 : 520);
      this.pubMessage = res.potted ? 'Kugel eingelocht!' : 'Vorbei – die Kugel prallt von der Bande ab.';
      this.settlePubIfDone();
      this.renderPanel();
    }
  }

  private saveLeisure(next: LeisureSave): void {
    this.o.save.updateLeisure(next);
  }

  // ------------------------------------------------------------ 3D-Aufbau (leichtgewichtig)

  private mat(color: number, roughness = 0.85, metalness = 0.05): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.materials.push(m);
    return m;
  }

  private addBox(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
  ): THREE.Mesh {
    const geo = new THREE.BoxGeometry(w, h, d);
    this.geometries.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  private addCylinder(
    rTop: number,
    rBottom: number,
    h: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    seg = 8,
  ): THREE.Mesh {
    const geo = new THREE.CylinderGeometry(rTop, rBottom, h, seg);
    this.geometries.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  private addSphere(r: number, x: number, y: number, z: number, material: THREE.Material, seg = 10): THREE.Mesh {
    const geo = new THREE.SphereGeometry(r, seg, seg);
    this.geometries.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  private addPlane(w: number, d: number, x: number, y: number, z: number, material: THREE.Material): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(w, d);
    this.geometries.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }

  private buildWorld(): void {
    this.group.name = 'Freizeit-Orte';
    const ground = (x: number, z: number): number => this.o.world.getGroundHeight(x, z);

    // --- Angelsteg Kiefernsee: Rute, Schwimmer, Hinweisschild.
    const pierY = ground(-1250, -302);
    const wood = this.mat(0x7a5a3a, 0.9);
    const red = this.mat(0xd94b3d, 0.6);
    this.rodMesh = this.addCylinder(0.025, 0.035, 3.4, -1249.2, pierY + 1.35, -303.2, this.mat(0x3a2a1a, 0.7), 6);
    this.rodMesh.rotation.x = 0.75;
    this.rodMesh.rotation.z = 0.2;
    this.bobberMesh = this.addSphere(0.09, -1250, -0.04, -288, red, 8);
    this.bobberMesh.visible = false;
    this.addBox(0.9, 1.4, 0.12, -1252.4, pierY + 0.7, -301, wood);

    // --- Imbiss Kiefernsee: kleiner Kiosk mit Markise.
    const imbissY = ground(-1262, -336);
    this.addBox(4.6, 2.6, 3.0, -1265, imbissY + 1.3, -339.5, this.mat(0xf0e2c4, 0.85));
    this.addBox(5.2, 0.18, 3.6, -1265, imbissY + 2.65, -339, this.mat(0xc0392b, 0.8));
    this.addBox(4.2, 1.1, 0.12, -1265, imbissY + 1.25, -337.95, this.mat(0x2b2f38, 0.4, 0.2));
    this.addBox(1.0, 1.9, 0.12, -1255.5, imbissY + 0.95, -335, this.mat(0xffb347, 0.6, 0.1));

    // --- Kiefernsee: Badestelle-Schild und Liege am Ufer.
    const lakeY = ground(-1196, -253);
    this.addBox(0.9, 1.4, 0.12, -1197, lakeY + 0.7, -255, this.mat(0x35d7ff, 0.6, 0.1));
    this.addBox(2.2, 0.12, 0.8, -1197.5, lakeY + 0.25, -251, this.mat(0xc9a35a, 0.9));

    // --- Bolzplatz Lindenpark: Rasen, Linien, zwei Tore, Ball, drei Gegner.
    const f = leisurePlace('football');
    this.footballCenter = { x: f.markerX, z: f.markerZ };
    this.footballBaseY = ground(f.markerX, f.markerZ);
    const pitchY = this.footballBaseY + 0.03;
    this.addPlane(FOOTBALL_HALF_WIDTH * 2 + 2, FOOTBALL_HALF_DEPTH * 2 + 2, f.markerX, pitchY, f.markerZ, this.mat(0x3f7d3a, 0.95));
    const lineMat = this.mat(0xf2f2e6, 0.85);
    const lw = 0.12;
    this.addBox(FOOTBALL_HALF_WIDTH * 2, 0.02, lw, f.markerX, pitchY + 0.02, f.markerZ - FOOTBALL_HALF_DEPTH, lineMat);
    this.addBox(FOOTBALL_HALF_WIDTH * 2, 0.02, lw, f.markerX, pitchY + 0.02, f.markerZ + FOOTBALL_HALF_DEPTH, lineMat);
    this.addBox(lw, 0.02, FOOTBALL_HALF_DEPTH * 2, f.markerX - FOOTBALL_HALF_WIDTH, pitchY + 0.02, f.markerZ, lineMat);
    this.addBox(lw, 0.02, FOOTBALL_HALF_DEPTH * 2, f.markerX + FOOTBALL_HALF_WIDTH, pitchY + 0.02, f.markerZ, lineMat);
    const postMat = this.mat(0xe8e8e8, 0.5, 0.4);
    const goalHalf = 2.2;
    const goalZ = f.markerZ - FOOTBALL_HALF_DEPTH;
    for (const side of [-1, 1]) {
      this.addBox(0.14, 2.2, 0.14, f.markerX + side * goalHalf, this.footballBaseY + 1.1, goalZ, postMat);
      this.addBox(0.14, 2.2, 0.14, f.markerX + side * goalHalf, this.footballBaseY + 1.1, goalZ + 1.4, postMat);
      this.addBox(0.12, 0.12, 1.5, f.markerX + side * goalHalf, this.footballBaseY + 2.2, goalZ + 0.7, postMat);
    }
    this.addBox(goalHalf * 2, 0.12, 0.12, f.markerX, this.footballBaseY + 2.2, goalZ, postMat);
    // Ball und Gegner (einfache Figuren).
    this.ballMesh = this.addSphere(0.22, f.markerX, this.footballBaseY + 0.22, f.markerZ + 3, this.mat(0xf5f5f5, 0.55), 12);
    const npcColors = [0x4be3ff, 0xffd23f, 0xff8a3d];
    for (let i = 0; i < FOOTBALL_NPC_COUNT; i += 1) {
      const npcMesh = this.addBox(0.55, 1.1, 0.45, f.markerX, this.footballBaseY + 0.85, f.markerZ, this.mat(npcColors[i % npcColors.length]!, 0.8));
      this.npcMeshes.push(npcMesh);
    }
    this.resetNpcs();

    // --- Freibad Lindenau: Becken, Wasser, Rand, Sprungbrett.
    const poolGround = ground(41, -31);
    const pw = LEISURE_POOL.x1 - LEISURE_POOL.x0;
    const pd = LEISURE_POOL.z1 - LEISURE_POOL.z0;
    const pcx = (LEISURE_POOL.x0 + LEISURE_POOL.x1) / 2;
    const pcz = (LEISURE_POOL.z0 + LEISURE_POOL.z1) / 2;
    this.addPlane(pw + 3, pd + 3, pcx, poolGround + 0.02, pcz, this.mat(0xd9d2c2, 0.95));
    this.addPlane(pw, pd, pcx, -0.34, pcz, this.mat(0x2b8bd6, 0.25, 0.15));
    this.addPlane(pw - 0.8, pd - 0.8, pcx, -0.33, pcz, this.mat(0x3fa7e8, 0.2, 0.1));
    const rim = this.mat(0xbfc7cf, 0.7, 0.15);
    this.addBox(pw + 0.6, 0.16, 0.3, pcx, poolGround + 0.06, LEISURE_POOL.z0 - 0.15, rim);
    this.addBox(pw + 0.6, 0.16, 0.3, pcx, poolGround + 0.06, LEISURE_POOL.z1 + 0.15, rim);
    this.addBox(0.3, 0.16, pd, LEISURE_POOL.x0 - 0.15, poolGround + 0.06, pcz, rim);
    this.addBox(0.3, 0.16, pd, LEISURE_POOL.x1 + 0.15, poolGround + 0.06, pcz, rim);
    // Sprungbrett.
    this.addBox(0.5, 0.16, 1.3, LEISURE_POOL.boardX + 0.4, poolGround + 1.1, LEISURE_POOL.boardZ, this.mat(0xf0f0f0, 0.6));
    this.addBox(0.4, 1.1, 0.9, LEISURE_POOL.boardX + 0.2, poolGround + 0.55, LEISURE_POOL.boardZ, this.mat(0x8a949e, 0.6, 0.3));
    // Umkleide-Kabine als Orientierung.
    this.addBox(3.2, 2.4, 2.6, 32.2, poolGround + 1.2, -29.5, this.mat(0xf3e8d0, 0.85));
    this.addBox(3.8, 0.16, 3.2, 32.2, poolGround + 2.45, -29.5, this.mat(0x2f7fbf, 0.8));

    // --- Kneipe Zum Krummen Krug (Altstadt-Platz): kleiner Kiosk mit Markise.
    const pub = leisurePlace('pub');
    const pubY = ground(pub.markerX, pub.markerZ);
    const pubWall = this.mat(0x6b4a36, 0.9);
    this.addBox(11, 3.6, 16, -705.5, pubY + 1.8, -621, pubWall);
    this.addBox(11.8, 0.35, 17, -705.5, pubY + 3.7, -621, this.mat(0x3b2a22, 0.8));
    this.addBox(0.2, 2.3, 1.6, -699.95, pubY + 1.15, -612.2, this.mat(0x241a15, 0.7));
    this.addBox(10, 0.18, 2.2, -705.5, pubY + 3.05, -599.5, this.mat(0x7a3fa8, 0.75));
    // Zwei Bierbänke davor.
    const bench = this.mat(0x8a6542, 0.9);
    this.addBox(2.2, 0.12, 0.55, -703.2, pubY + 0.48, -592.5, bench);
    this.addBox(2.2, 0.12, 0.55, -696.5, pubY + 0.48, -592.5, bench);
    this.o.world.colliders.add(
      { minX: -711, maxX: -700, minY: pubY, maxY: pubY + 3.6, minZ: -629, maxZ: -613 },
      'building',
      'leisure',
      { id: 'leisure-pub' },
    );
  }

  private footballBaseY = 0;
}

/** Wird für den Fisch-Verkauf am Hehler benötigt (Import bleibt so sichtbar). */
export const LEISURE_HEHLER_BONUS = 1.1;
