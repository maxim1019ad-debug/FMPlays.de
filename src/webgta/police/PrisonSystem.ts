import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WeaponId, WebGtaEvents } from '../core/events';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import type { World } from '../world';
import { POIS } from '../world';
import {
  VENT_ESCAPE_SEC,
  beginEscape,
  formatPrisonTimer,
  prisonBribeCost,
  startPrison,
  tickPrison,
  type EscapeMethod,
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
  /** Optionaler Zufallsgenerator (ungenutzt, nur Schnittstelle). */
  random?: () => number;
}

/**
 * Gefängnis im Polizeipräsidium (DOM-Overlay + Logik aus justice.ts):
 * - Kurze Szene: Ausweis abgeben, Ausrüstung konfisziert, Teleport in die Zelle.
 * - Dann Haft-Timer ODER Ausbruch (Lüftungsschacht, Wächter bestechen).
 * - Danach frei mit Geldstrafe (bei verbüßter Strafe) und ohne Fahndung.
 * Der Zustand wird additiv im Spielstand (justice.prison) gespeichert.
 */
export class PrisonSystem {
  private readonly opts: PrisonSystemOptions;
  private readonly overlay: HTMLDivElement;
  private readonly sceneEl: HTMLDivElement;
  private readonly cellEl: HTMLDivElement;
  private readonly timerEl: HTMLDivElement;
  private readonly statusEl: HTMLParagraphElement;
  private readonly ventBtn: HTMLButtonElement;
  private readonly bribeBtn: HTMLButtonElement;
  private prison: PrisonState | null = null;
  private disposed = false;
  private lastSavedSig = '';

  constructor(options: PrisonSystemOptions) {
    this.opts = options;
    this.overlay = document.createElement('div');
    this.overlay.className = 'wg-prison';
    this.overlay.hidden = true;
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-label', 'Gefängnis');

    this.sceneEl = document.createElement('div');
    this.sceneEl.className = 'wg-prison__scene';
    this.sceneEl.innerHTML =
      '<p class="wg-prison__kicker">POLIZEIPRÄSIDIUM · VERHAFTUNG</p>' +
      '<h2 class="wg-prison__title">Ausweis abgegeben</h2>' +
      '<p class="wg-prison__text">Die Beamten nehmen deinen Ausweis an sich und konfiszieren deine Ausrüstung. Du wirst in die Zelle geführt …</p>';

    this.cellEl = document.createElement('div');
    this.cellEl.className = 'wg-prison__cell';
    this.cellEl.hidden = true;
    const kicker = document.createElement('p');
    kicker.className = 'wg-prison__kicker';
    kicker.textContent = 'GEFÄNGNISZELLE · POLIZEIPRÄSIDIUM';
    const title = document.createElement('h2');
    title.className = 'wg-prison__title';
    title.textContent = 'Haftstrafe';
    this.timerEl = document.createElement('div');
    this.timerEl.className = 'wg-prison__timer';
    this.timerEl.textContent = '00:00';
    this.statusEl = document.createElement('p');
    this.statusEl.className = 'wg-prison__status';
    this.statusEl.textContent = 'Du kannst die Strafe absitzen oder ausbrechen.';
    const actions = document.createElement('div');
    actions.className = 'wg-prison__actions';
    this.ventBtn = document.createElement('button');
    this.ventBtn.type = 'button';
    this.ventBtn.className = 'wg-prison__btn';
    this.ventBtn.dataset.action = 'vent';
    this.ventBtn.textContent = `Lüftungsschacht (Ausbruch, ${VENT_ESCAPE_SEC} s)`;
    this.ventBtn.addEventListener('click', () => this.tryEscape('vent'));
    this.bribeBtn = document.createElement('button');
    this.bribeBtn.type = 'button';
    this.bribeBtn.className = 'wg-prison__btn wg-prison__btn--gold';
    this.bribeBtn.dataset.action = 'bribe';
    this.bribeBtn.addEventListener('click', () => this.tryEscape('bribe'));
    actions.append(this.ventBtn, this.bribeBtn);
    const note = document.createElement('p');
    note.className = 'wg-prison__note';
    note.textContent = 'Nach Verbüßen der Strafe wirst du mit einer Geldstrafe entlassen – ohne Fahndung.';
    this.cellEl.append(kicker, title, this.timerEl, this.statusEl, actions, note);
    this.overlay.append(this.sceneEl, this.cellEl);
    options.root.appendChild(this.overlay);
  }

  isActive(): boolean {
    return this.prison?.active === true;
  }

  getState(): PrisonState | null {
    return this.prison ? { ...this.prison, escape: this.prison.escape ? { ...this.prison.escape } : null } : null;
  }

  /**
   * Wird vom PoliceSystem bei der Verhaftung aufgerufen:
   * Ausrüstung konfiszieren, kurze Szene starten, Spieler zur Wache teleportieren.
   */
  arrest(info: ArrestInfo): void {
    if (this.disposed) return;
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

    // In die Zelle (Polizeipräsidium) teleportieren.
    const spot = this.findStationSpot();
    this.opts.player.controller.dead = false;
    this.opts.player.controller.deadTimer = 0;
    this.opts.player.controller.teleport(spot.x, spot.y, spot.z, Math.PI);
    this.opts.player.camera.setYaw(Math.PI);
    this.opts.save.updatePlayer({ x: spot.x, y: spot.y, z: spot.z, heading: Math.PI });

    this.opts.audio?.playDoorSlam();
    this.opts.save.updateJustice({
      arrests: this.opts.save.state.justice.arrests + 1,
      prison: this.toSave(prison),
    });
    this.opts.save.save('auto');
    this.lastSavedSig = '';
    this.render();
  }

  /** Jeden Frame aufrufen, solange das Gefängnis aktiv ist. */
  tick(dt: number): void {
    if (this.disposed || !this.prison?.active) return;
    const result = tickPrison(this.prison, dt);
    this.prison = result.state;
    if (result.event === 'sceneDone') {
      this.opts.audio?.playDoorSlam();
      this.statusEl.textContent = 'Die Zellentür fällt ins Schloss.';
    } else if (result.event === 'releasedServed') {
      this.release('served', 0);
      return;
    } else if (result.event === 'escapedVent') {
      this.release('vent', 0);
      return;
    }
    this.render();
    this.persistIfNeeded();
  }

  private tryEscape(method: EscapeMethod): void {
    if (!this.prison?.active) return;
    if (method === 'bribe') {
      const cash = this.opts.player.controller.cash;
      const result = beginEscape(this.prison, 'bribe', cash);
      if (!result.ok) {
        this.statusEl.textContent = `Nicht genug Bargeld für die Bestechung (${this.prison.bribeCost} $ nötig).`;
        this.opts.audio?.playUiClick(240);
        return;
      }
      this.prison = result.state;
      this.release('bribe', result.cost);
      return;
    }
    const result = beginEscape(this.prison, 'vent', 0);
    if (!result.ok) return;
    this.prison = result.state;
    this.statusEl.textContent = 'Du kletterst in den Lüftungsschacht …';
    this.opts.audio?.playImpact(0.5, true);
    this.render();
    this.persistIfNeeded(true);
  }

  private release(reason: 'served' | 'vent' | 'bribe', cost: number): void {
    const state = this.prison;
    if (!state) return;
    this.prison = { ...state, active: false };
    this.overlay.hidden = true;
    const controller = this.opts.player.controller;
    let fine = 0;
    if (reason === 'served') fine = state.fine;
    else if (reason === 'bribe') controller.addCash(-cost);
    if (fine > 0) controller.addCash(-fine);

    const exit = this.findExitSpot();
    controller.dead = false;
    controller.deadTimer = 0;
    controller.heal(100);
    controller.teleport(exit.x, exit.y, exit.z, 0);
    this.opts.player.camera.setYaw(0);
    this.opts.player.setOnFoot(true);
    this.opts.save.updatePlayer({ x: exit.x, y: exit.y, z: exit.z, heading: 0, cash: controller.cash });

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
        text: `Strafe verbüßt – entlassen. Geldstrafe: $${fine}`,
        tone: 'info',
        durationMs: 3600,
      });
    } else if (reason === 'vent') {
      this.opts.bus.emit('onNotification', {
        text: 'Ausgebrochen durch den Lüftungsschacht! Keine Geldstrafe, Fahndung beendet.',
        tone: 'success',
        durationMs: 3600,
      });
    } else {
      this.opts.bus.emit('onNotification', {
        text: `Wächter bestochen ($${cost}) – du bist frei.`,
        tone: 'success',
        durationMs: 3600,
      });
    }
    this.prison = null;
  }

  /** Stellt ein gespeichertes Gefängnis nach „Weiter“ wieder her. */
  restoreFromSave(): void {
    const saved = this.opts.save.state.justice.prison;
    if (!saved?.active) return;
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
      escape:
        saved.escapeMethod === 'vent'
          ? { method: 'vent', progressSec: saved.escapeProgressSec, durationSec: VENT_ESCAPE_SEC }
          : null,
    };
    this.prison = state;
    const spot = this.findStationSpot();
    this.opts.player.controller.teleport(spot.x, spot.y, spot.z, Math.PI);
    this.opts.player.camera.setYaw(Math.PI);
    this.render();
  }

  /** Debug/Test: Gefängniszeit vorspulen. */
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
  debugAction(action: 'vent' | 'bribe'): void {
    this.tryEscape(action);
  }

  /** Neustart/Weiter: Gefängnis ohne Strafe schließen (z. B. neues Spiel). */
  forceClose(): void {
    if (!this.prison?.active) return;
    this.prison = null;
    this.overlay.hidden = true;
    this.opts.save.updateJustice({ prison: null });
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
  } {
    const justice = this.opts.save.state.justice;
    const state = this.prison;
    const pos = this.opts.player.controller.position;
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
    };
  }

  private render(): void {
    const state = this.prison;
    if (!state?.active) {
      this.overlay.hidden = true;
      return;
    }
    this.overlay.hidden = false;
    const inScene = state.phase === 'scene';
    this.sceneEl.hidden = !inScene;
    this.cellEl.hidden = inScene;
    if (inScene) return;
    const cash = this.opts.player.controller.cash;
    if (state.escape) {
      const left = Math.max(0, state.escape.durationSec - state.escape.progressSec);
      this.timerEl.textContent = `Ausbruch … ${left.toFixed(1)} s`;
      this.ventBtn.disabled = true;
      this.bribeBtn.disabled = true;
    } else {
      this.timerEl.textContent = formatPrisonTimer(state.remainingSec);
      this.ventBtn.disabled = false;
      this.bribeBtn.disabled = cash < state.bribeCost;
      this.bribeBtn.textContent = `Wächter bestechen ($${state.bribeCost})`;
    }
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

  private findStationSpot(): { x: number; y: number; z: number } {
    for (let i = 0; i < POIS.length; i += 1) {
      const poi = POIS[i]!;
      if (poi.kind !== 'police') continue;
      for (let radius = 2; radius <= 46; radius += 2.5) {
        for (let a = 0; a < 12; a += 1) {
          const angle = (a / 12) * Math.PI * 2;
          const x = poi.x + Math.cos(angle) * radius;
          const z = poi.z + Math.sin(angle) * radius;
          if (this.opts.world.colliders.queryCircle(x, z, 0.8).length === 0) {
            const y = this.opts.world.getGroundHeight(x, z);
            if (y > -0.2) return { x, y, z };
          }
        }
      }
    }
    const spawn = this.opts.world.spawnPoint;
    return { x: spawn.x, y: this.opts.world.getGroundHeight(spawn.x, spawn.z), z: spawn.z };
  }

  private findExitSpot(): { x: number; y: number; z: number } {
    return this.findStationSpot();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.overlay.remove();
  }
}
