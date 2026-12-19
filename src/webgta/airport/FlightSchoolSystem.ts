import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { SaveManager } from '../save/SaveManager';
import type { PlayerModule } from '../player/PlayerModule';
import type { AirWaterSystem } from '../airwater/AirWaterSystem';
import { createRaceRingVisual, type RaceRingVisual } from '../airwater/AirWaterRigs';
import { AIRPORT } from './airportPlan';
import {
  FLIGHT_CHALLENGES,
  FLIGHT_CHALLENGE_BY_ID,
  FLIGHT_LESSONS,
  FLIGHT_LESSON_BY_ID,
  PLANE_OFFERS,
  PLANE_OFFER_BY_ID,
  aircraftAllowedFor,
  createFlightActivity,
  evaluatePlanePurchase,
  formatFlightTime,
  getFlightActivityDef,
  isFlightChallengeId,
  isFlightLessonId,
  isPlaneOfferId,
  planePrice,
  recordChallengeDone,
  recordLessonDone,
  stepFlightActivity,
  towerMessage,
  type AirportSave,
  type FlightActivityState,
  type FlightRing,
  type PlaneShopId,
} from './flightSchool';
import './airport.css';

export interface FlightSchoolSystemOptions {
  scene: THREE.Scene;
  root: HTMLElement;
  input: InputManager;
  bus: EventBus<WebGtaEvents>;
  save: SaveManager;
  player: PlayerModule;
  airwater: AirWaterSystem;
  isInside: () => boolean;
  isTouch: () => boolean;
  isPaused: () => boolean;
}

/**
 * Flughafen-System (v3.9): Flugschule, Ring-Herausforderungen, Hangar-Verkauf der neuen
 * Flugzeuge Skylark/Möwe, Tower-Funk und die zugehörigen 3D-Ringe.
 * Rechnet mit der bestehenden Flugphysik aus AirWaterSystem/PlanePhysics.
 */
export class FlightSchoolSystem {
  private readonly opts: FlightSchoolSystemOptions;
  private readonly panelEl: HTMLDivElement;
  private readonly messagesEl: HTMLParagraphElement;
  private readonly shopEl: HTMLDivElement;
  private readonly lessonsEl: HTMLDivElement;
  private readonly challengesEl: HTMLDivElement;
  private readonly hintEl: HTMLButtonElement;
  private open = false;
  private activity: FlightActivityState | null = null;
  private rings: RaceRingVisual[] = [];
  private lastOnGround: boolean | null = null;
  private airborneAt = 0;
  private elapsed = 0;
  private disposed = false;
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Escape' && this.open) {
      event.preventDefault();
      event.stopPropagation();
      this.closePanel();
    }
  };

  constructor(options: FlightSchoolSystemOptions) {
    this.opts = options;
    const root = options.root;

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-airport-panel';
    this.panelEl.hidden = true;
    this.panelEl.innerHTML =
      '<div class="wg-airport-panel__card" role="dialog" aria-label="Flughafen Neon Bay Regional">' +
      '<button type="button" class="wg-airport-panel__close" aria-label="Schließen">×</button>' +
      `<h2>${AIRPORT.name}</h2>` +
      '<p class="wg-airport-panel__sub">Flugschule · Hangar · Ring-Herausforderungen</p>' +
      '<p class="wg-airport-msg" hidden></p>' +
      '<div class="wg-airport-panel__list">' +
      '<h3>Hangar</h3><div class="wg-airport-shop"></div>' +
      '<h3>Flugschule</h3><div class="wg-airport-lessons"></div>' +
      '<h3>Ring-Herausforderungen</h3><div class="wg-airport-challenges"></div>' +
      '</div></div>';
    root.appendChild(this.panelEl);
    this.messagesEl = this.panelEl.querySelector('.wg-airport-msg') as HTMLParagraphElement;
    this.shopEl = this.panelEl.querySelector('.wg-airport-shop') as HTMLDivElement;
    this.lessonsEl = this.panelEl.querySelector('.wg-airport-lessons') as HTMLDivElement;
    this.challengesEl = this.panelEl.querySelector('.wg-airport-challenges') as HTMLDivElement;
    (this.panelEl.querySelector('.wg-airport-panel__close') as HTMLButtonElement).addEventListener('click', () => this.closePanel());
    this.panelEl.addEventListener('click', (event) => {
      if (event.target === this.panelEl) this.closePanel();
    });
    this.panelEl.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement | null)?.closest('[data-airport-action]') as HTMLElement | null;
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      const action = target.dataset.airportAction ?? '';
      const [verb, id] = action.split(':');
      if (verb === 'buy' && id) this.buyPlane(id);
      else if (verb === 'lesson' && id) this.startLesson(id);
      else if (verb === 'challenge' && id) this.startChallenge(id);
    });
    this.panelEl.addEventListener('pointerdown', (event) => event.stopPropagation());
    window.addEventListener('keydown', this.onKeyDown, true);

    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-airport-hint';
    this.hintEl.hidden = true;
    this.hintEl.textContent = 'E: Hangar öffnen';
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.openPanel();
    });
    root.appendChild(this.hintEl);

    // Laufende Aktivität nach dem Laden wiederherstellen (nur Ringe; Aktivität läuft nicht weiter).
    this.renderPanel();
  }

  get isPanelOpen(): boolean {
    return this.open;
  }

  private saveState(): AirportSave {
    return this.opts.save.state.airport;
  }

  private setMessage(text: string): void {
    this.messagesEl.textContent = text;
    this.messagesEl.hidden = text === '';
  }

  openPanel(): void {
    if (this.disposed) return;
    this.open = true;
    this.panelEl.hidden = false;
    this.hintEl.hidden = true;
    this.setMessage('');
    this.renderPanel();
  }

  closePanel(): void {
    this.open = false;
    this.panelEl.hidden = true;
  }

  private renderPanel(): void {
    const state = this.saveState();
    const cash = this.opts.player.controller.cash;
    // Hangar
    this.shopEl.innerHTML = PLANE_OFFERS.map((offer) => {
      const owned = state.ownedPlanes.includes(offer.id);
      const price = planePrice(offer.id, state);
      const discount = price < offer.price ? ` <s>${offer.price} $</s>` : '';
      return (
        `<div class="wg-airport-row" data-offer="${offer.id}">` +
        `<div class="wg-airport-row__main"><b>${offer.name}</b><span>${offer.classLabel}</span>` +
        `<small>${offer.detail}</small></div>` +
        `<button type="button" class="wg-airport-btn${owned ? ' is-owned' : ''}" data-airport-action="buy:${offer.id}" ${owned ? 'disabled' : ''}>` +
        `${owned ? 'Im Hangar' : `Kaufen · ${price} $${discount}`}</button></div>`
      );
    }).join('');
    // Flugschule
    this.lessonsEl.innerHTML = FLIGHT_LESSONS.map((lesson) => {
      const done = state.lessonsDone.includes(lesson.id);
      const active = this.activity?.kind === 'lesson' && this.activity.id === lesson.id;
      const req = lesson.aircraft === 'water' ? ' · braucht Wasserflugzeug (Möwe)' : '';
      return (
        `<div class="wg-airport-row" data-lesson="${lesson.id}">` +
        `<div class="wg-airport-row__main"><b>${lesson.title}${done ? ' ✓' : ''}</b><span>Belohnung ${lesson.reward} $ · ${lesson.timeLimitSec} s${req}</span>` +
        `<small>${lesson.description}</small></div>` +
        `<button type="button" class="wg-airport-btn${active ? ' is-active' : ''}" data-airport-action="lesson:${lesson.id}">` +
        `${active ? 'Läuft…' : done ? 'Nochmal' : 'Starten'}</button></div>`
      );
    }).join('');
    // Herausforderungen
    this.challengesEl.innerHTML = FLIGHT_CHALLENGES.map((challenge) => {
      const best = state.challengeBest[challenge.id];
      const done = state.challengesDone.includes(challenge.id);
      const active = this.activity?.kind === 'challenge' && this.activity.id === challenge.id;
      return (
        `<div class="wg-airport-row" data-challenge="${challenge.id}">` +
        `<div class="wg-airport-row__main"><b>${challenge.title}${done ? ' ✓' : ''}</b>` +
        `<span>Belohnung ${challenge.reward} $ · Limit ${challenge.timeLimitSec} s${best !== undefined ? ` · Rekord ${formatFlightTime(best)}` : ''}</span>` +
        `<small>${challenge.description}</small></div>` +
        `<button type="button" class="wg-airport-btn${active ? ' is-active' : ''}" data-airport-action="challenge:${challenge.id}">` +
        `${active ? 'Läuft…' : 'Starten'}</button></div>`
      );
    }).join('');
    void cash;
    if (this.activity && this.activity.status === 'running') {
      this.setMessage(`${this.activity.title}: Ring ${Math.min(this.activity.nextIndex + 1, this.activity.total)}/${this.activity.total} · ${formatFlightTime(this.activity.timeLeftSec)}`);
    }
  }

  // ------------------------------------------------------------ Kauf

  buyPlane(id: string): boolean {
    if (!isPlaneOfferId(id)) return false;
    const offer = PLANE_OFFER_BY_ID[id as PlaneShopId];
    const result = evaluatePlanePurchase(id, this.opts.player.controller.cash, this.saveState());
    if (!result.ok) {
      this.setMessage(result.message);
      this.opts.bus.emit('onNotification', { text: result.message, tone: 'warning', durationMs: 2400 });
      return false;
    }
    this.opts.player.controller.addCash(-result.price);
    this.opts.save.updatePlayer({ cash: this.opts.player.controller.cash });
    this.opts.save.updateAirport(result.save);
    this.opts.bus.emit('onCashTransaction', { label: `Flugzeug: ${offer.name}`, amount: -result.price, kind: 'purchase' });
    this.opts.airwater.refreshOwnership();
    this.opts.save.save('manual');
    const radio = towerMessage('purchase', offer.name);
    this.setMessage(result.message);
    this.opts.bus.emit('onNotification', { text: radio, tone: 'success', durationMs: 3600 });
    this.renderPanel();
    return true;
  }

  // ------------------------------------------------------------ Aktivitäten

  /** Startet eine Flugstunde oder Herausforderung (nur im passenden Flugzeug). */
  startLesson(id: string): boolean {
    return isFlightLessonId(id) ? this.startActivity('lesson', id) : false;
  }

  startChallenge(id: string): boolean {
    return isFlightChallengeId(id) ? this.startActivity('challenge', id) : false;
  }

  private startActivity(kind: 'lesson' | 'challenge', id: string): boolean {
    const def = getFlightActivityDef(kind, id);
    if (!def) return false;
    const snap = this.opts.airwater.getActiveAircraftSnapshot();
    if (!snap || snap.destroyed) {
      const text = 'Steig zuerst in ein Flugzeug (Skylark auf der Bahn oder Möwe am See).';
      this.setMessage(text);
      this.opts.bus.emit('onNotification', { text, tone: 'warning', durationMs: 2400 });
      return false;
    }
    if (!aircraftAllowedFor(def.aircraft, snap.specId)) {
      const text = 'Für diese Aufgabe brauchst du die Möwe (Wasserflugzeug).';
      this.setMessage(text);
      this.opts.bus.emit('onNotification', { text, tone: 'warning', durationMs: 2600 });
      return false;
    }
    this.clearRings();
    const state = createFlightActivity(kind, id);
    if (!state) return false;
    this.activity = state;
    this.rings = def.rings.map((ring) => {
      const visual = createRaceRingVisual(ring, false);
      visual.setState(true, ring === def.rings[0]);
      this.opts.scene.add(visual.group);
      return visual;
    });
    this.lastOnGround = snap.onGround;
    this.airborneAt = 0;
    const radio = kind === 'lesson' ? towerMessage('lessonStart', def.title) : towerMessage('challengeStart', def.title);
    this.opts.bus.emit('onNotification', { text: radio, tone: 'success', durationMs: 3200 });
    this.closePanel();
    this.renderPanel();
    return true;
  }

  cancelActivity(): void {
    this.activity = null;
    this.clearRings();
  }

  private clearRings(): void {
    for (const ring of this.rings) {
      ring.dispose();
      this.opts.scene.remove(ring.group);
    }
    this.rings.length = 0;
  }

  private updateRingHighlights(): void {
    if (!this.activity) return;
    const def = getFlightActivityDef(this.activity.kind, this.activity.id);
    if (!def) return;
    for (let i = 0; i < this.rings.length; i += 1) {
      this.rings[i]!.setState(true, i === this.activity.nextIndex && i < def.rings.length);
    }
  }

  /** Zahlt eine Belohnung aus (Bargeld + Save + Buchung). */
  private payout(label: string, amount: number): void {
    this.opts.player.controller.addCash(amount);
    this.opts.save.updatePlayer({ cash: this.opts.player.controller.cash });
    this.opts.bus.emit('onCashTransaction', { label, amount, kind: 'reward' });
  }

  // ------------------------------------------------------------ Update (jeden Frame)

  update(dt: number): void {
    if (this.disposed) return;
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += safeDt;

    // Hangar-Hinweis zu Fuß (nicht im Innenraum, nicht im Panel).
    const nearHangar = this.updateHangarHint();
    void nearHangar;

    const snap = this.opts.airwater.getActiveAircraftSnapshot();
    if (snap) {
      // Tower-Funk bei Start und Landung.
      if (this.lastOnGround !== null) {
        if (this.lastOnGround && !snap.onGround) {
          this.airborneAt = this.elapsed;
          this.opts.bus.emit('onNotification', { text: towerMessage('airborne'), tone: 'info', durationMs: 3000 });
        } else if (!this.lastOnGround && snap.onGround && this.elapsed - this.airborneAt > 1.2) {
          this.opts.bus.emit('onNotification', { text: towerMessage('touchdown'), tone: 'success', durationMs: 2800 });
        }
      }
      this.lastOnGround = snap.onGround || snap.onWater;
    } else {
      this.lastOnGround = null;
    }

    const activity = this.activity;
    if (!activity || activity.status !== 'running') {
      if (this.rings.length > 0 && !activity) this.clearRings();
      return;
    }
    if (this.opts.isPaused()) return;
    if (!snap || snap.destroyed) {
      if (snap && snap.destroyed) {
        this.opts.bus.emit('onNotification', { text: towerMessage('crash'), tone: 'danger', durationMs: 3600 });
      }
      this.failActivity('Flugzeug verlassen oder zerstört – Aufgabe abgebrochen.');
      return;
    }
    const step = stepFlightActivity(
      activity,
      { x: snap.x, y: snap.y, z: snap.z, grounded: snap.onGround, onWater: snap.onWater },
      safeDt,
    );
    if (step.passed && !step.completed) {
      const def = getFlightActivityDef(activity.kind, activity.id);
      this.updateRingHighlights();
      this.showProgressMessage(`${activity.title}: Ring ${activity.nextIndex}/${activity.total}`);
      this.renderPanel();
      void def;
    }
    if (step.completed) {
      this.completeActivity(activity);
    } else if (step.failed) {
      this.failActivity(towerMessage('fail'));
    }
  }

  private showProgressMessage(text: string): void {
    if (this.open) this.setMessage(text);
  }

  private completeActivity(activity: FlightActivityState): void {
    const reward = activity.reward;
    const elapsed = activity.elapsedSec;
    if (activity.kind === 'lesson' && isFlightLessonId(activity.id)) {
      const next = recordLessonDone(this.saveState(), activity.id);
      this.opts.save.updateAirport(next);
      this.payout(`Flugstunde: ${activity.title}`, reward);
      this.opts.save.save('manual');
      this.opts.bus.emit('onNotification', {
        text: `${towerMessage('lessonDone', activity.title)} +${reward} $`,
        tone: 'success',
        durationMs: 4200,
      });
    } else if (activity.kind === 'challenge' && isFlightChallengeId(activity.id)) {
      const next = recordChallengeDone(this.saveState(), activity.id, elapsed);
      this.opts.save.updateAirport(next);
      this.payout(`Flug-Challenge: ${activity.title}`, reward);
      this.opts.save.save('manual');
      const best = next.challengeBest[activity.id];
      this.opts.bus.emit('onNotification', {
        text: `${towerMessage('challengeDone', activity.title)} +${reward} $ · Zeit ${formatFlightTime(elapsed)}${best !== undefined ? ` · Rekord ${formatFlightTime(best)}` : ''}`,
        tone: 'success',
        durationMs: 4500,
      });
    }
    this.activity = null;
    this.clearRings();
    this.renderPanel();
  }

  private failActivity(text: string): void {
    this.activity = null;
    this.clearRings();
    if (this.open) this.setMessage(text);
    this.opts.bus.emit('onNotification', { text, tone: 'warning', durationMs: 3200 });
    this.renderPanel();
  }

  /** Hinweis am Hangar (E öffnet das Flughafen-Panel). */
  private updateHangarHint(): boolean {
    if (this.open || this.opts.isInside()) {
      this.hintEl.hidden = true;
      return false;
    }
    const pos = this.opts.player.controller.position;
    const h = AIRPORT.hangar;
    const dist = Math.hypot(pos.x - h.doorX, pos.z - h.doorZ);
    const near = dist <= 5.5 && !this.opts.player.controller.dead;
    this.hintEl.hidden = !near;
    if (near) {
      this.hintEl.textContent = this.opts.isTouch() ? 'Hangar öffnen' : 'E: Hangar öffnen (Flugzeuge & Flugschule)';
      if (this.opts.input.wasPressed('interact')) {
        this.openPanel();
      }
    }
    return near;
  }

  ringPositions(): FlightRing[] {
    return this.rings.length > 0 && this.activity
      ? [...(getFlightActivityDef(this.activity.kind, this.activity.id)?.rings ?? [])]
      : [];
  }

  getDebugState(): {
    panelOpen: boolean;
    activity: {
      kind: string;
      id: string;
      title: string;
      status: string;
      nextIndex: number;
      total: number;
      elapsedSec: number;
      timeLeftSec: number;
      reward: number;
      rings: number;
    } | null;
    ringsVisible: number;
    ownedPlanes: string[];
    lessonsDone: string[];
    challengesDone: string[];
    challengeBest: Record<string, number>;
    prices: Record<string, number>;
  } {
    const state = this.saveState();
    return {
      panelOpen: this.open,
      activity: this.activity
        ? {
            kind: this.activity.kind,
            id: this.activity.id,
            title: this.activity.title,
            status: this.activity.status,
            nextIndex: this.activity.nextIndex,
            total: this.activity.total,
            elapsedSec: Math.round(this.activity.elapsedSec * 100) / 100,
            timeLeftSec: Math.round(this.activity.timeLeftSec * 100) / 100,
            reward: this.activity.reward,
            rings: this.rings.length,
          }
        : null,
      ringsVisible: this.rings.filter((r) => r.group.visible).length,
      ownedPlanes: [...state.ownedPlanes],
      lessonsDone: [...state.lessonsDone],
      challengesDone: [...state.challengesDone],
      challengeBest: { ...state.challengeBest },
      prices: { skylark: planePrice('skylark', state), moewe: planePrice('moewe', state) },
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.clearRings();
    this.panelEl.remove();
    this.hintEl.remove();
  }
}

export { FLIGHT_CHALLENGE_BY_ID, FLIGHT_LESSON_BY_ID };
