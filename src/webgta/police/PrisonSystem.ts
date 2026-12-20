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
import { formatPrisonTimer, prisonBribeCost, startPrison } from './justice';
import {
  CAMERAS,
  CELL_RECTS,
  FUSE_BOX,
  GRATE_POS,
  GUARD_DEFS,
  HIDING_SPOTS,
  LADDER_SHED,
  LADDER_WALL,
  LAUNDRY_CART,
  LINK_RECTS,
  MAIN_GATE,
  PRISON_BOUNDS,
  ROOM_CANTEEN,
  ROOM_CORRIDOR_BLOCK,
  ROOM_DOCK,
  ROOM_INFIRMARY,
  ROOM_LABELS,
  ROOM_LAUNDRY,
  ROOM_MAIN_CORRIDOR,
  ROOM_TUNNEL,
  ROOM_VISITOR,
  ROOM_WORKSHOP,
  ROOM_YARD,
  TOOL_BOARD,
  TOWER_POS,
  VISITOR_BOOTH,
  VISITOR_EXIT,
  VISITOR_HATCH,
  cameraAngle,
  camerasActiveAt,
  createComplexPrison,
  debugFreezeGuards,
  debugSkipScene,
  debugTeleport,
  getContext,
  guardDef,
  guardSeesPlayer,
  isWalkableAt,
  lineOfSight,
  privilegeLabel,
  restoreComplex,
  serializeComplex,
  shiftInfo,
  stepComplex,
  vanPresent,
  type ComplexEvent,
  type ComplexState,
  type PrisonAction,
  type PrisonRouteId,
} from './prisonComplex';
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
  /** Optionaler Zufallsgenerator (ungenutzt). */
  random?: () => number;
  /** Nach erfolgreichem Ausbruch: Fahndung setzen (frei, aber gesucht). */
  onEscaped?: (route: PrisonRouteId, level: number) => void;
}

type DebugGoto =
  | 'vent'
  | 'guard'
  | 'exit'
  | 'corridor'
  | 'cell'
  | 'door'
  | 'tool'
  | 'grate'
  | 'ladder-shed'
  | 'ladder-wall'
  | 'cart'
  | 'dock'
  | 'booth'
  | 'hatch'
  | 'visitor-exit'
  | 'fuse'
  | 'gate'
  | 'yard'
  | 'workshop'
  | 'laundry'
  | 'canteen'
  | 'infirmary'
  | 'visitor';

interface Rect {
  x: number;
  z: number;
  w: number;
  h: number;
}

const BASE_RECTS: ReadonlyArray<{ rect: Rect; fill: string }> = [
  { rect: ROOM_CORRIDOR_BLOCK, fill: '#1b2636' },
  { rect: ROOM_MAIN_CORRIDOR, fill: '#1b2636' },
  { rect: ROOM_CANTEEN, fill: '#23303f' },
  { rect: ROOM_INFIRMARY, fill: '#22333a' },
  { rect: ROOM_YARD, fill: '#243427' },
  { rect: ROOM_WORKSHOP, fill: '#33302a' },
  { rect: ROOM_LAUNDRY, fill: '#22313f' },
  { rect: ROOM_DOCK, fill: '#2b2f36' },
  { rect: ROOM_VISITOR, fill: '#2d2a3c' },
];

/**
 * Ausgebautes Gefängnis als spielbare Top-Down-Szene (Canvas im Overlay):
 * - Der Spieler läuft selbst (Joystick/WASD), schleicht (C / Knopf) und versteckt sich.
 * - Vier Ausbruchswege (Wäscherei, Hof, Werkstatt, Besucherraum) mit Vorbereitung,
 *   Risiko und eigenen Fehlerfällen. Kein Automatik-Ausbruch.
 * - Wärter mit festen Runden und Sichtkegeln, Kameras, verriegelte Türen.
 * - Scheitern = längere Strafe + weniger Privilegien; Erfolg = frei mit Fahndung.
 */
export class PrisonSystem {
  private readonly opts: PrisonSystemOptions;
  private readonly overlay: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly titleEl: HTMLSpanElement;
  private readonly timerEl: HTMLSpanElement;
  private readonly metaEl: HTMLSpanElement;
  private readonly statusEl: HTMLParagraphElement;
  private readonly noteEl: HTMLParagraphElement;
  private readonly actionsEl: HTMLDivElement;
  private actionSig = '';
  private state: ComplexState | null = null;
  private disposed = false;
  private lastSavedSig = '';
  private pendingAction: string | 'auto' | null = null;
  private crouchToggle = false;
  private frozenWorld = { x: 0, y: 0, z: 0 };
  private carSpawned = false;
  private lastStatus = '';

  constructor(options: PrisonSystemOptions) {
    this.opts = options;
    this.overlay = document.createElement('div');
    this.overlay.className = 'wg-prison';
    this.overlay.hidden = true;
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-label', 'Gefängnis');

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'wg-prison__canvas';
    this.overlay.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D nicht verfügbar');
    this.ctx = ctx;

    const top = document.createElement('div');
    top.className = 'wg-prison__top';
    this.titleEl = document.createElement('span');
    this.titleEl.className = 'wg-prison__title';
    this.timerEl = document.createElement('span');
    this.timerEl.className = 'wg-prison__timer';
    this.metaEl = document.createElement('span');
    this.metaEl.className = 'wg-prison__meta';
    top.append(this.titleEl, this.timerEl, this.metaEl);

    const card = document.createElement('div');
    card.className = 'wg-prison__card';
    this.statusEl = document.createElement('p');
    this.statusEl.className = 'wg-prison__status';
    this.noteEl = document.createElement('p');
    this.noteEl.className = 'wg-prison__note';
    this.actionsEl = document.createElement('div');
    this.actionsEl.className = 'wg-prison__actions';
    card.append(this.statusEl, this.actionsEl, this.noteEl);

    this.overlay.append(top, card);
    options.root.appendChild(this.overlay);
  }

  isActive(): boolean {
    return this.state?.active === true;
  }

  getState(): ComplexState | null {
    return this.state;
  }

  /** Wird vom PoliceSystem bei der Verhaftung aufgerufen. */
  arrest(info: ArrestInfo): void {
    if (this.disposed) return;
    const level = Math.max(1, Math.min(5, Math.round(info.level || 1)));
    const base = startPrison(level);
    this.state = createComplexPrison(level, info.sentenceSec > 0 ? info.sentenceSec : base.sentenceSec, base.fine);
    this.state.cash = this.opts.player.controller.cash;

    // Ausrüstung konfiszieren
    const weapons = this.opts.player.combat;
    weapons.equip('fists');
    const guns: readonly WeaponId[] = ['pistol', 'smg', 'shotgun'];
    for (const id of guns) {
      weapons.setAmmo(id, 0, 0);
      this.opts.save.setWeaponSlot(id, 0, 0);
    }
    this.opts.save.updateWeapons({ active: 'fists' });

    this.carSpawned = false;
    this.pendingAction = null;
    this.crouchToggle = false;
    this.lastStatus = '';
    this.lastSavedSig = '';

    const c = this.opts.player.controller;
    c.dead = false;
    c.deadTimer = 0;
    c.crouching = false;
    c.velocity.set(0, 0, 0);
    this.frozenWorld = { x: c.position.x, y: c.position.y, z: c.position.z };
    this.opts.player.setOnFoot(true);

    this.groupOpen();
    this.opts.audio?.playDoorSlam();
    this.opts.save.updateJustice({
      arrests: this.opts.save.state.justice.arrests + 1,
      prison: this.toSave(this.state),
    });
    this.opts.save.save('auto');
    this.render();
  }

  private groupOpen(): void {
    this.overlay.hidden = false;
    this.opts.root.classList.add('wg-in-prison');
  }

  private groupClose(): void {
    this.overlay.hidden = true;
    this.opts.root.classList.remove('wg-in-prison');
  }

  /** Jeden Frame aufrufen (nach player.update), solange das Gefängnis aktiv ist. */
  tick(dt: number): void {
    if (this.disposed) return;
    const state = this.state;
    if (!state) return;
    if (!state.active) {
      this.finishOutcome(state);
      return;
    }
    const input = this.opts.input;
    const axes = input.getVirtualAxes();
    const right = input.isDown('right') ? 1 : 0;
    const left = input.isDown('left') ? 1 : 0;
    const fwd = input.isDown('forward') ? 1 : 0;
    const back = input.isDown('backward') ? 1 : 0;
    const mx = right - left + (Math.abs(axes.x) > 0.12 ? axes.x : 0);
    const my = back - fwd - (Math.abs(axes.y) > 0.12 ? axes.y : 0);

    let interact = input.wasPressed('interact');
    let action: string | 'auto' = 'auto';
    if (this.pendingAction !== null) {
      interact = true;
      action = this.pendingAction;
      this.pendingAction = null;
    }
    const crouch = input.isDown('crouch') || this.crouchToggle;
    const result = stepComplex(state, { mx, my, crouch, interact, action, cash: this.opts.player.controller.cash }, dt);
    this.state = result.state;
    this.processEvents(result.events);

    // Spieler in der Stadt einfrieren (die Stadt steht still, Canvas verdeckt sie).
    const c = this.opts.player.controller;
    c.position.set(this.frozenWorld.x, this.frozenWorld.y, this.frozenWorld.z);
    c.velocity.set(0, 0, 0);

    if (!this.state) return;
    if (!this.state.active) {
      this.finishOutcome(this.state);
      return;
    }
    this.persistIfNeeded();
    this.render();
  }

  private finishOutcome(state: ComplexState): void {
    if (!state.outcome) {
      this.cleanup();
      return;
    }
    if (state.outcome.kind === 'escaped') this.releaseEscape(state.outcome.route);
    else this.releaseServed(state);
  }

  private processEvents(events: ComplexEvent[]): void {
    const state = this.state;
    if (!state) return;
    for (const ev of events) {
      if (ev.type === 'sceneDone') {
        this.opts.audio?.playDoorSlam();
      } else if (ev.type === 'releasedServed') {
        this.opts.audio?.playDoorSlam();
        this.opts.bus.emit('onNotification', {
          text: 'Strafe verbüßt – die Tür ist offen. Geh selbst zur Hauptpforte.',
          tone: 'info',
          durationMs: 3200,
        });
      } else if (ev.type === 'cash') {
        const c = this.opts.player.controller;
        c.addCash(ev.amount);
        this.opts.save.updatePlayer({ cash: c.cash });
      } else if (ev.type === 'documentsReady') {
        this.opts.bus.emit('onNotification', {
          text: 'Am Ausgabefenster im Besucherraum liegt etwas für dich.',
          tone: 'info',
          durationMs: 2600,
        });
      } else if (ev.type === 'camerasOff') {
        this.opts.bus.emit('onNotification', {
          text: 'Kameras abgeschaltet – für kurze Zeit.',
          tone: 'info',
          durationMs: 2200,
        });
      } else if (ev.type === 'camerasAlarm') {
        this.opts.bus.emit('onNotification', {
          text: 'Kameraalarm! Die Wärter schauen in deine Richtung.',
          tone: 'info',
          durationMs: 2400,
        });
      } else if (ev.type === 'caught') {
        this.opts.audio?.playImpact(0.5, true);
        this.opts.bus.emit('onNotification', {
          text: `Ausbruchsversuch gescheitert: ${ev.text} +${ev.extraSec} s Haft, Privilegien: ${privilegeLabel(ev.privileges)}.`,
          tone: 'info',
          durationMs: 4200,
        });
        this.lastSavedSig = '';
        this.opts.save.updateJustice({ failedEscapes: this.opts.save.state.justice.failedEscapes + 1 });
        this.persistIfNeeded(true);
      } else if (ev.type === 'hide') {
        this.opts.audio?.playUiClick(300);
      }
    }
  }

  // ------------------------------------------------------------ Entlassung

  private releaseEscape(route: PrisonRouteId): void {
    const state = this.state;
    if (!state) return;
    const controller = this.opts.player.controller;
    const exit = this.findExitSpot();
    controller.dead = false;
    controller.deadTimer = 0;
    controller.crouching = false;
    controller.heal(100);
    controller.teleport(exit.x, exit.y, exit.z, Math.PI);
    this.opts.player.camera.setYaw(Math.PI);
    this.opts.player.setOnFoot(true);
    this.opts.save.updatePlayer({ x: exit.x, y: exit.y, z: exit.z, heading: Math.PI, cash: controller.cash });

    this.spawnReadyCar(exit);
    const justice = this.opts.save.state.justice;
    const routes = { ...justice.escapeRoutes };
    routes[route] += 1;
    this.opts.save.updateJustice({
      escapes: justice.escapes + 1,
      escapeRoutes: routes,
      prison: null,
    });
    this.opts.save.save('auto');

    const texts: Record<PrisonRouteId, string> = {
      laundry: 'Ausgebrochen in der Wäscherei – mit dem Lieferwagen hinaus!',
      yard: 'Ausgebrochen über den Hof – Leiter, Mauer, Freiheit!',
      workshop: 'Ausgebrochen durch die Werkstatt – Gitter auf, Kanal raus!',
      visitor: 'Ausgebrochen mit gefälschten Papieren durch den Besucherausgang!',
    };
    this.opts.bus.emit('onNotification', {
      text: `${texts[route]} Fahndung läuft – dein Auto wartet draußen.`,
      tone: 'success',
      durationMs: 4200,
    });
    this.opts.onEscaped?.(route, state.level);
    this.cleanup();
  }

  private releaseServed(state: ComplexState): void {
    const controller = this.opts.player.controller;
    const fine = state.fine;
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

    this.spawnReadyCar(exit);
    const justice = this.opts.save.state.justice;
    const stats = this.opts.save.state.stats;
    this.opts.save.updateJustice({
      finesPaid: justice.finesPaid + fine,
      prison: null,
    });
    this.opts.save.updateStats({ bustedCount: stats.bustedCount + 1 });
    this.opts.save.save('auto');
    const position = { x: exit.x, y: exit.y, z: exit.z };
    this.opts.bus.emit('onWantedOutcome', { outcome: 'busted', position, fine });
    this.opts.bus.emit('onNotification', {
      text: `Strafe verbüßt – entlassen. Geldstrafe: $${fine}. Dein Auto wartet draußen.`,
      tone: 'info',
      durationMs: 3800,
    });
    this.cleanup();
  }

  private cleanup(): void {
    this.state = null;
    this.groupClose();
    this.pendingAction = null;
    this.crouchToggle = false;
    this.lastSavedSig = '';
    this.opts.player.controller.crouching = false;
  }

  private spawnReadyCar(exit: { x: number; y: number; z: number }): boolean {
    if (this.carSpawned) return true;
    const vehicles = this.opts.vehicles;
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
    const base = startPrison(saved.level);
    let state = createComplexPrison(saved.level, saved.sentenceSec || base.sentenceSec, saved.fine || base.fine, {
      sentenceSec: saved.sentenceSec,
      remainingSec: saved.remainingSec,
      privileges: 2,
      failedAttempts: 0,
    });
    state.cash = this.opts.player.controller.cash;
    if (saved.complex) {
      state = restoreComplex(state, saved.complex);
      state.remainingSec = saved.remainingSec;
      state.sentenceSec = saved.sentenceSec;
      state.fine = saved.fine;
    } else {
      // Alter Stand (Lüftungsschacht/Bestechung): in Zelle starten, Tür offen.
      state = restoreComplex(state, { cellDoors: [true, false, false, false, false, false], x: 5.4, z: 6.2 });
      state.remainingSec = saved.remainingSec;
      state.sentenceSec = saved.sentenceSec;
      state.fine = saved.fine;
      if (saved.phase === 'scene') {
        state.phase = 'scene';
        state.sceneLeft = 0.5;
      }
    }
    this.state = state;
    this.carSpawned = false;
    this.pendingAction = null;
    this.crouchToggle = false;
    this.lastSavedSig = '';
    const c = this.opts.player.controller;
    c.crouching = false;
    c.velocity.set(0, 0, 0);
    this.frozenWorld = { x: c.position.x, y: c.position.y, z: c.position.z };
    this.opts.player.setOnFoot(true);
    this.groupOpen();
    this.render();
  }

  // ------------------------------------------------------------ Debug

  /** Debug/Test: Gefängniszeit vorspulen. */
  debugAdvance(seconds: number): void {
    if (!this.state) return;
    let left = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    while (left > 0 && this.state?.active) {
      const step = Math.min(0.2, left);
      const result = stepComplex(this.state, { cash: this.opts.player.controller.cash }, step);
      this.state = result.state;
      this.processEvents(result.events);
      left -= step;
    }
    if (this.state && !this.state.active) this.finishOutcome(this.state);
    if (this.state && this.overlay.hidden === false) this.render();
  }

  /** Debug/Test: Aktion auslösen (wie Klick auf den Knopf). */
  debugAction(action: string): void {
    if (!this.state?.active) return;
    const map: Record<string, string | 'auto'> = {
      vent: 'open-cell',
      bribe: 'auto',
      door: 'auto',
      action: 'auto',
    };
    this.pendingAction = map[action] ?? action;
    const result = stepComplex(
      this.state,
      { interact: true, action: this.pendingAction, cash: this.opts.player.controller.cash },
      0.05,
    );
    this.pendingAction = null;
    this.state = result.state;
    this.processEvents(result.events);
    if (this.state && !this.state.active) this.finishOutcome(this.state);
    else this.render();
  }

  /** Debug/Test: Spieler an einen Ort der Szene setzen. */
  debugGoto(target: DebugGoto): void {
    if (!this.state?.active) return;
    const spots: Record<DebugGoto, [number, number]> = {
      vent: [5.4, 8.2],
      guard: [20, 14.8],
      exit: [MAIN_GATE.x, MAIN_GATE.z],
      corridor: [20, 14.8],
      cell: [5.4, 6.2],
      door: [5.4, 8.2],
      tool: [TOOL_BOARD.x, TOOL_BOARD.z + 0.8],
      grate: [GRATE_POS.x - 0.6, GRATE_POS.z - 1.0],
      'ladder-shed': [LADDER_SHED.x, LADDER_SHED.z - 0.6],
      'ladder-wall': [LADDER_WALL.x, LADDER_WALL.z - 0.9],
      cart: [LAUNDRY_CART.x, LAUNDRY_CART.z - 0.8],
      dock: [73.8, 25],
      booth: [VISITOR_BOOTH.x, VISITOR_BOOTH.z],
      hatch: [VISITOR_HATCH.x, VISITOR_HATCH.z],
      'visitor-exit': [VISITOR_EXIT.x, VISITOR_EXIT.z - 0.8],
      fuse: [FUSE_BOX.x, FUSE_BOX.z + 0.4],
      gate: [MAIN_GATE.x, MAIN_GATE.z],
      yard: [20, 28],
      workshop: [46, 22],
      laundry: [64, 22],
      canteen: [40, 8],
      infirmary: [58, 8],
      visitor: [44, 38],
    };
    const [x, z] = spots[target];
    this.state = debugTeleport(this.state, x, z);
    this.render();
  }

  /** Debug/Test: Szene überspringen. */
  debugSkipScene(): void {
    if (!this.state) return;
    this.state = debugSkipScene(this.state);
    this.render();
  }

  /** Debug/Test: Wärter einfrieren. */
  debugFreezeGuards(): void {
    if (!this.state) return;
    this.state = debugFreezeGuards(this.state);
  }

  /** Neustart/Weiter: Gefängnis ohne Strafe schließen. */
  forceClose(): void {
    if (!this.state?.active) return;
    this.opts.save.updateJustice({ prison: null });
    this.cleanup();
  }

  getDebugState() {
    const justice = this.opts.save.state.justice;
    const state = this.state;
    const active = state?.active === true;
    const gateOpen = state?.gateOpen === true;
    const ctx = state ? getContext(state) : null;
    const guards = state
      ? state.guards.map((g) => ({
          id: g.id,
          x: Math.round(g.x * 100) / 100,
          z: Math.round(g.z * 100) / 100,
          mode: g.mode,
          awareness: Math.round(g.awareness * 1000) / 1000,
          sees: active && guardSeesPlayer(state, g),
        }))
      : [];
    const nearestGuard = state
      ? state.guards.reduce(
          (best, g) => {
            const d = Math.hypot(g.x - state.x, g.z - state.z);
            return d < best.d ? { d, g } : best;
          },
          { d: Infinity, g: state.guards[0] },
        )
      : { d: Infinity, g: undefined };
    let stage = 'inactive';
    if (state?.active) {
      if (state.phase === 'scene') stage = 'scene';
      else if (state.hiddenSpot) stage = 'hidden';
      else if (state.climbing) stage = 'climbing';
      else if (state.workKind) stage = 'working';
      else if (state.outcome?.kind === 'escaped') stage = `escaped:${state.outcome.route}`;
      else stage = 'cell';
    }
    return {
      active,
      phase: state?.phase ?? null,
      remainingSec: state ? Math.round(state.remainingSec * 100) / 100 : 0,
      fine: state?.fine ?? 0,
      bribeCost: state ? prisonBribeCost(state.level) : 0,
      escapeMethod: state?.outcome?.kind === 'escaped' ? state.outcome.route : null,
      escapeProgressSec: state ? Math.round(state.climbProgress * 100) / 100 : 0,
      arrests: justice.arrests,
      escapes: justice.escapes,
      bribes: justice.bribes,
      failedEscapes: justice.failedEscapes,
      x: active && state ? state.x : null,
      z: active && state ? state.z : null,
      stage,
      ventOpen: state?.grateOpen === true,
      cellDoorOpen: state?.cellDoors[0] === true,
      exitOpen: gateOpen,
      bribePaid: false,
      inCorridor: active && state ? state.z > 9.4 && state.z < 16.6 : false,
      usedVent: state?.grateOpen === true,
      nearVent: active && state ? Math.hypot(state.x - GRATE_POS.x, state.z - GRATE_POS.z) <= 2 : false,
      nearGuard: nearestGuard.d <= 2.5,
      nearExit: active && state ? Math.hypot(state.x - MAIN_GATE.x, state.z - MAIN_GATE.z) <= 2.2 : false,
      carReady: this.carSpawned,
      guardX: state ? state.guards[0]?.x ?? null : null,
      guardZ: state ? state.guards[0]?.z ?? null : null,
      // Ausbau v9.2
      level: state?.level ?? null,
      sentenceSec: state?.sentenceSec ?? 0,
      privileges: state?.privileges ?? 0,
      failedAttempts: state?.failedAttempts ?? 0,
      location: state ? ctx?.location ?? '' : '',
      prompt: ctx?.prompt ?? '',
      actions: ctx?.actions.map((a) => a.label) ?? [],
      hidden: state?.hiddenSpot !== null && state?.hiddenSpot !== undefined,
      hiddenSpot: state?.hiddenSpot ?? null,
      crouching: state?.crouching === true,
      hasTool: state?.hasTool === true,
      grateProgress: state?.grateProgress ?? 0,
      grateOpen: state?.grateOpen === true,
      hasLadder: state?.hasLadder === true,
      ladderPlaced: state?.ladderPlaced === true,
      documents: state?.documents ?? 'none',
      documentsLeft: state?.documentsLeft ?? 0,
      climbing: state?.climbing === true,
      climbProgress: state?.climbProgress ?? 0,
      shiftActive: state ? shiftInfo(state.elapsed).active : false,
      shiftLeft: state ? Math.round(shiftInfo(state.elapsed).left * 10) / 10 : 0,
      vanPresent: state ? vanPresent(state.elapsed) : false,
      camerasActive: state ? camerasActiveAt(state) : false,
      cameraMeter: state ? Math.round(state.cameraMeter * 1000) / 1000 : 0,
      workKind: state?.workKind ?? null,
      guards,
    };
  }

  /** Debug/Test: direkter Zugriff auf den reinen Zustand (nur lesen/kopieren). */
  debugComplexState(): ComplexState | null {
    return this.state;
  }

  debugReplaceComplexState(next: ComplexState): void {
    this.state = next;
  }

  // ------------------------------------------------------------ Persistenz

  private toSave(state: ComplexState) {
    return {
      active: true,
      level: state.level,
      phase: state.phase,
      remainingSec: state.remainingSec,
      fine: state.fine,
      sentenceSec: state.sentenceSec,
      escapeMethod: null,
      escapeProgressSec: 0,
      complex: serializeComplex(state),
    };
  }

  private persistIfNeeded(force = false): void {
    if (!this.state) return;
    const c = serializeComplex(this.state);
    const sig = `${Math.ceil(this.state.remainingSec)}|${c.privileges}|${c.failedAttempts}|${c.grateProgress}|${c.documents}|${c.hasTool}|${c.hasLadder}|${c.ladderPlaced}|${c.cellDoors[0]}|${c.hiddenSpot}|${c.x.toFixed(1)}|${c.z.toFixed(1)}|${c.elapsed.toFixed(0)}`;
    if (!force && sig === this.lastSavedSig) return;
    this.lastSavedSig = sig;
    this.opts.save.updateJustice({ prison: this.toSave(this.state) });
  }

  private findExitSpot(): { x: number; y: number; z: number } {
    const anchors: Array<{ x: number; z: number }> = [];
    for (const poi of POIS) {
      if (poi.kind === 'police') anchors.push({ x: poi.x, z: poi.z });
    }
    anchors.push({ x: this.opts.world.spawnPoint.x, z: this.opts.world.spawnPoint.z });
    for (const anchor of anchors) {
      for (let radius = 8; radius <= 70; radius += 3) {
        for (let a = 0; a < 16; a += 1) {
          const angle = (a / 16) * Math.PI * 2 + radius * 0.13;
          const x = anchor.x + Math.cos(angle) * radius;
          const z = anchor.z + Math.sin(angle) * radius;
          const y = this.opts.world.getGroundHeight(x, z);
          if (y < -0.2) continue;
          if (this.opts.world.colliders.queryCircle(x, z, 1.0).length > 0) continue;
          return { x, y, z };
        }
      }
    }
    const spawn = this.opts.world.spawnPoint;
    return { x: spawn.x, y: this.opts.world.getGroundHeight(spawn.x, spawn.z), z: spawn.z };
  }

  // ------------------------------------------------------------ UI

  private buildActionButtons(actions: PrisonAction[], state: ComplexState): void {
    const crouchLabel = this.crouchToggle ? 'Schleichen: An' : 'Schleichen: Aus';
    const sig = `${actions.map((a) => a.id).join(',')}|${crouchLabel}|${actions.map((a) => a.label).join(',')}`;
    if (sig === this.actionSig) return;
    this.actionSig = sig;
    this.actionsEl.innerHTML = '';
    for (const action of actions.slice(0, 3)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-prison__btn wg-prison__btn--gold';
      btn.dataset.action = action.id;
      btn.textContent = action.label;
      btn.addEventListener('click', () => {
        this.pendingAction = action.id;
      });
      this.actionsEl.appendChild(btn);
    }
    if (state.phase === 'cell' && !state.climbing && !state.hiddenSpot && state.workKind === null) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-prison__btn';
      btn.dataset.action = 'crouch';
      btn.textContent = crouchLabel;
      btn.addEventListener('click', () => {
        this.crouchToggle = !this.crouchToggle;
        this.actionSig = '';
      });
      this.actionsEl.appendChild(btn);
    }
  }

  private setStatus(text: string): void {
    if (!text || text === this.lastStatus) return;
    this.lastStatus = text;
    this.statusEl.textContent = text;
  }

  private render(): void {
    const state = this.state;
    if (!state) {
      this.overlay.hidden = true;
      return;
    }
    this.overlay.hidden = false;
    const ctx = getContext(state);
    this.titleEl.textContent = `GEFÄNGNIS · ${ctx.location}`;
    this.timerEl.textContent = ctx.prompt && state.phase === 'scene' ? 'AUFNAHME' : formatPrisonTimer(state.remainingSec);
    const shift = shiftInfo(state.elapsed);
    const camText = ctx.camerasActive ? 'Kameras: an' : `Kameras: aus (${Math.ceil(ctx.camerasLeftSec)} s)`;
    const shiftText = shift.active ? 'Schichtwechsel: aktiv' : `Schichtwechsel in ${Math.ceil(shift.nextIn)} s`;
    this.metaEl.textContent = `Privilegien: ${privilegeLabel(state.privileges)} · ${shiftText} · ${camText}`;
    this.setStatus(ctx.prompt);
    this.noteEl.textContent = state.status || ctx.hint;
    this.buildActionButtons(ctx.actions, state);
    this.draw(state);
  }

  private draw(state: ComplexState): void {
    const canvas = this.canvas;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const g = this.ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#080d15';
    g.fillRect(0, 0, w, h);

    // Sichtbaren Kartenbereich zwischen Top-Leiste und Karte bestimmen.
    const overlayRect = this.overlay.getBoundingClientRect();
    const card = this.actionsEl.parentElement?.getBoundingClientRect();
    const topH = 44;
    let areaTop = topH;
    let areaBottom = h - 8;
    if (card) {
      const cardTop = card.top - overlayRect.top;
      const cardBottom = card.bottom - overlayRect.top;
      if (cardTop < 80) areaTop = Math.max(areaTop, cardBottom + 8);
      else areaBottom = Math.min(areaBottom, cardTop - 8);
    }
    const availW = w - 16;
    const availH = Math.max(60, areaBottom - areaTop);
    const bw = PRISON_BOUNDS.maxX - PRISON_BOUNDS.minX;
    const bh = PRISON_BOUNDS.maxZ - PRISON_BOUNDS.minZ;
    const scale = Math.min(availW / bw, availH / bh);
    const ox = (w - bw * scale) / 2;
    const oy = areaTop + (availH - bh * scale) / 2;
    const px = (x: number): number => ox + (x - PRISON_BOUNDS.minX) * scale;
    const py = (z: number): number => oy + (z - PRISON_BOUNDS.minZ) * scale;
    const rr = (r: Rect, fill: string, stroke?: string, lw = 1): void => {
      g.fillStyle = fill;
      g.fillRect(px(r.x), py(r.z), r.w * scale, r.h * scale);
      if (stroke) {
        g.strokeStyle = stroke;
        g.lineWidth = lw;
        g.strokeRect(px(r.x), py(r.z), r.w * scale, r.h * scale);
      }
    };

    // Räume
    for (const item of BASE_RECTS) rr(item.rect, item.fill, 'rgba(130,160,200,0.25)');
    for (const link of LINK_RECTS) rr(link, '#1b2636');
    for (let i = 0; i < CELL_RECTS.length; i += 1) {
      const cell = CELL_RECTS[i]!;
      rr(cell, '#1d2838', 'rgba(130,160,200,0.28)');
      // Zellentür
      const dx = cell.x + cell.w / 2;
      const open = state.cellDoors[i] === true;
      g.strokeStyle = open ? '#7dffb2' : '#e06c6c';
      g.lineWidth = Math.max(2, 0.28 * scale);
      g.beginPath();
      g.moveTo(px(dx - 0.65), py(8.95));
      g.lineTo(px(dx + 0.65), py(8.95));
      g.stroke();
    }
    if (state.grateOpen) rr(ROOM_TUNNEL, '#1a2a24', 'rgba(125,255,178,0.5)');
    // Hofmauer
    g.strokeStyle = '#9aa7b8';
    g.lineWidth = Math.max(3, 0.45 * scale);
    g.beginPath();
    g.moveTo(px(3), py(38));
    g.lineTo(px(38), py(38));
    g.stroke();
    // Laderampe / Lieferwagen
    if (vanPresent(state.elapsed)) {
      rr({ x: 74.5, z: 23.0, w: 3.0, h: 4.0 }, '#c9d4e2', '#ffffff');
      g.fillStyle = '#1b2636';
      g.font = `700 ${Math.max(8, scale * 0.7)}px system-ui, sans-serif`;
      g.fillText('Lieferwagen', px(74.6), py(22.6));
    }

    // Raumnamen
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${Math.max(8, Math.min(12, scale * 0.85))}px system-ui, sans-serif`;
    g.fillStyle = 'rgba(200,215,235,0.55)';
    for (const room of ROOM_LABELS) {
      g.fillText(room.label, px(room.x + room.w / 2), py(room.z + 0.7));
    }

    // Objekte
    const marker = (x: number, z: number, type: string, color: string, size = 0.42): void => {
      g.fillStyle = color;
      g.beginPath();
      const cx = px(x);
      const cy = py(z);
      const rad = Math.max(3, (size * scale) / 2);
      if (type === 'tri') {
        g.moveTo(cx, cy - rad);
        g.lineTo(cx + rad, cy + rad);
        g.lineTo(cx - rad, cy + rad);
        g.closePath();
      } else {
        g.arc(cx, cy, rad, 0, Math.PI * 2);
      }
      g.fill();
    };
    // Verstecke
    for (const spot of HIDING_SPOTS) {
      if (spot.id === 'bunk-0') continue;
      const isCart = spot.id === 'laundry-cart';
      marker(spot.x, spot.z, isCart ? 'tri' : 'dot', isCart ? '#58c7ff' : 'rgba(120,200,255,0.55)', isCart ? 0.55 : 0.34);
    }
    marker(TOOL_BOARD.x, TOOL_BOARD.z, 'dot', state.hasTool ? '#6b7c8f' : '#ffb347', 0.38);
    marker(GRATE_POS.x, GRATE_POS.z, 'dot', state.grateOpen ? '#7dffb2' : '#ff7a59', 0.38);
    marker(LADDER_SHED.x, LADDER_SHED.z, 'dot', '#d9b36c', 0.36);
    if (state.ladderPlaced) marker(LADDER_WALL.x, LADDER_WALL.z, 'tri', '#ffd23f', 0.5);
    marker(FUSE_BOX.x, FUSE_BOX.z, 'dot', camerasActiveAt(state) ? '#ffd23f' : '#6b7c8f', 0.34);
    marker(VISITOR_BOOTH.x, VISITOR_BOOTH.z, 'dot', '#b28dff', 0.38);
    marker(VISITOR_HATCH.x, VISITOR_HATCH.z, 'dot', state.documents === 'ready' ? '#7dffb2' : '#b28dff', 0.34);
    marker(VISITOR_EXIT.x, VISITOR_EXIT.z, 'dot', state.documents === 'holding' ? '#7dffb2' : '#9aa7b8', 0.42);
    marker(MAIN_GATE.x, MAIN_GATE.z, 'dot', state.gateOpen ? '#7dffb2' : '#6b7c8f', 0.42);
    marker(TOWER_POS.x, TOWER_POS.z, 'dot', '#ff9f5a', 0.7);

    // Kameras + Kegel
    for (const cam of CAMERAS) {
      const active = state.elapsed >= state.camerasDisabledUntil;
      const angle = cameraAngle(cam, state.elapsed);
      if (active) {
        this.drawCone(state, cam.x, cam.z, angle, cam.halfAngle, cam.range, px, py, scale, 'rgba(80,170,255,0.10)', 'rgba(80,170,255,0.22)');
      }
      marker(cam.x, cam.z, 'tri', active ? '#58b6ff' : '#4a5566', 0.36);
    }

    // Wärter + Sichtkegel
    for (const guard of state.guards) {
      const def = guardDef(guard.id);
      if (guard.mode !== 'frozen' && !(guard.id === 'tower' && state.hiddenSpot)) {
        const coneColor =
          guard.mode === 'alerted'
            ? { fill: 'rgba(255,90,90,0.16)', edge: 'rgba(255,90,90,0.4)' }
            : guard.mode === 'investigate'
              ? { fill: 'rgba(255,190,70,0.13)', edge: 'rgba(255,190,70,0.35)' }
              : { fill: 'rgba(255,235,150,0.09)', edge: 'rgba(255,235,150,0.22)' };
        const half = guard.id === 'tower' || guard.mode === 'alerted' ? def.halfAngle : def.halfAngle;
        this.drawCone(state, guard.x, guard.z, guard.face, half, def.range, px, py, scale, coneColor.fill, coneColor.edge);
      }
      marker(guard.x, guard.z, 'dot', guard.mode === 'alerted' ? '#ff5a5a' : guard.id === 'tower' ? '#ff9f5a' : '#e8c15a', 0.52);
      if (guard.awareness > 0.08 && guard.id !== 'tower') {
        g.fillStyle = guard.mode === 'alerted' ? '#ff5a5a' : '#ffd23f';
        g.font = `800 ${Math.max(10, scale * 1.2)}px system-ui, sans-serif`;
        g.fillText(guard.mode === 'alerted' ? '!' : '?', px(guard.x), py(guard.z) - Math.max(8, scale * 0.8));
      }
    }
    // Aufmerksamkeitsbalken über dem Spieler (Kamera + nächster Wärter)
    const maxAware = Math.max(state.cameraMeter, ...state.guards.map((gr) => (gr.mode === 'alerted' ? 0 : gr.awareness)));
    if (maxAware > 0.02 && !state.hiddenSpot) {
      const bw2 = Math.max(22, scale * 2.2);
      const bx = px(state.x) - bw2 / 2;
      const by = py(state.z) - Math.max(12, scale * 1.3);
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillRect(bx, by, bw2, 4);
      g.fillStyle = maxAware > 0.7 ? '#ff5a5a' : '#ffd23f';
      g.fillRect(bx, by, bw2 * Math.min(1, maxAware), 4);
    }

    // Spieler
    const sx = px(state.x);
    const sy = py(state.z);
    const pr = Math.max(5, scale * 0.45);
    g.beginPath();
    g.arc(sx, sy, pr, 0, Math.PI * 2);
    g.fillStyle = state.hiddenSpot ? 'rgba(125,255,178,0.35)' : '#7dffb2';
    g.fill();
    g.strokeStyle = '#eafff2';
    g.lineWidth = state.hiddenSpot ? 2 : 1.5;
    if (state.hiddenSpot) g.setLineDash([3, 3]);
    g.stroke();
    g.setLineDash([]);
    if (!state.hiddenSpot && !state.climbing) {
      g.strokeStyle = '#eafff2';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + Math.cos(state.yaw) * pr * 1.7, sy + Math.sin(state.yaw) * pr * 1.7);
      g.stroke();
    }
    if (state.hiddenSpot) {
      g.fillStyle = '#9fffc7';
      g.font = `700 ${Math.max(9, scale * 0.8)}px system-ui, sans-serif`;
      g.fillText('versteckt', sx, sy - pr - 6);
    }
    if (state.climbing) {
      g.fillStyle = '#ffd23f';
      g.font = `700 ${Math.max(9, scale * 0.8)}px system-ui, sans-serif`;
      g.fillText(`${Math.round(state.climbProgress * 100)} %`, sx, sy - pr - 6);
    }
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
  }

  private drawCone(
    state: ComplexState,
    x: number,
    z: number,
    angle: number,
    halfAngle: number,
    range: number,
    px: (v: number) => number,
    py: (v: number) => number,
    scale: number,
    fill: string,
    edge: string,
  ): void {
    const g = this.ctx;
    const rays = 14;
    const pts: Array<[number, number]> = [[px(x), py(z)]];
    for (let i = 0; i <= rays; i += 1) {
      const a = angle - halfAngle + (2 * halfAngle * i) / rays;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      let dist = range;
      const maxSteps = Math.ceil(range / 0.35);
      for (let s = 1; s <= maxSteps; s += 1) {
        const d = (range * s) / maxSteps;
        if (!isWalkableAt(state, x + dx * d, z + dz * d)) {
          dist = Math.max(0, ((range * (s - 1)) / maxSteps));
          break;
        }
      }
      pts.push([px(x + dx * dist), py(z + dz * dist)]);
    }
    g.beginPath();
    g.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < pts.length; i += 1) g.lineTo(pts[i]![0], pts[i]![1]);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = edge;
    g.lineWidth = 1;
    g.stroke();
    void scale;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.overlay.remove();
    this.opts.root.classList.remove('wg-in-prison');
  }
}

// Vermeidet ungenutzte Importwarnungen für Konstanten, die nur im Debug/Test relevant sind.
void GUARD_DEFS;
void lineOfSight;
