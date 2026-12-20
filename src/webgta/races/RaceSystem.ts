import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import { enableBloom } from '../gfx/Materials';
import type { NavTarget } from '../nav/navTypes';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import type { VehicleManager } from '../vehicle/VehicleManager';
import {
  RACE_TRACK_DEFS,
  RACE_TRACK_ORDER,
  formatRaceTime,
  type RaceTrackDef,
  type RaceTrackId,
} from './raceData';
import {
  RACE_AI_PACE,
  RACE_DIFFICULTIES,
  RACE_DIFFICULTY_LABELS,
  RACE_GO_DISPLAY_SEC,
  RACE_LAP_OPTIONS,
  applyRaceResult,
  applyTournamentRace,
  applyTournamentResult,
  buildTrackGeometry,
  computePlayerPlace,
  createRaceState,
  createTournamentState,
  difficultySpeedFactor,
  getRaceResults,
  stepRaceClock,
  tournamentNextTrack,
  updatePlayerCheckpoints,
  type RaceConfig,
  type RaceDifficulty,
  type RacePhase,
  type RaceResultRow,
  type RaceState,
  type RaceVehicleChoice,
  type TournamentState,
  type TrackGeometry,
} from './raceCore';
import './races.css';

type VehicleEntry = ReturnType<VehicleManager['spawnVehicle']>;

export interface RaceSystemOptions {
  scene: THREE.Scene;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  root: HTMLElement;
  getGroundHeight(x: number, z: number): number;
  /** true = Story, Mission, Job oder Laden blockiert den Rennstart. */
  isBlocked(): boolean;
  /** Zahlt Preisgeld/Podiumsgeld aus (Buchung übernimmt main.ts). */
  onCashReward(label: string, amount: number): void;
  /** Schaltet ein Fahrzeug in die Garage frei (Turnier-Belohnung). */
  onUnlockVehicle(specId: string): void;
  onPhoneRefresh?(): void;
  /** Meldet jedes beendete Rennen (auch für die Turnier-Meisterschaft, ab v9.6). */
  onRaceFinished?(info: {
    trackId: RaceTrackId;
    results: RaceResultRow[];
    place: number;
    timeSec: number;
  }): void;
}

interface StartMarker {
  id: RaceTrackId;
  group: THREE.Group;
  ring: THREE.Mesh;
  phase: number;
  x: number;
  z: number;
}

interface AiDriver {
  id: string;
  entry: VehicleEntry;
  dist: number;
  speed: number;
  pace: number;
  laneOffset: number;
  finished: boolean;
}

interface RaceFinishInfo {
  trackId: RaceTrackId;
  trackName: string;
  results: RaceResultRow[];
  place: number;
  timeSec: number;
  newBest: boolean;
  bestTimeSec: number | null;
  payout: number;
  tournamentDone: boolean;
  tournamentPrize: number;
  tournamentPlace: number;
  unlockedVehicle: string | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Straßenrennen (ab v6.3): sechs Strecken mit Startmarkern, Renn-Setup
 * (Schwierigkeit, Runden, eigenes oder gestelltes Auto), Countdown,
 * KI-Gegnern, Positionsanzeige, Zwischenzeiten, Zieltafel, Bestzeiten,
 * Podiumsgeld und einem Turnier über alle sechs Strecken.
 */
export class RaceSystem {
  private readonly opts: RaceSystemOptions;
  private readonly markers: StartMarker[] = [];
  private readonly ringGeometry: THREE.TorusGeometry;
  private readonly beamGeometry: THREE.CylinderGeometry;
  private readonly materials: THREE.MeshBasicMaterial[] = [];
  private readonly geos = new Map<RaceTrackId, TrackGeometry>();

  private readonly hintEl: HTMLButtonElement;
  private readonly setupEl: HTMLDivElement;
  private readonly setupTitleEl: HTMLHeadingElement;
  private readonly setupSubEl: HTMLParagraphElement;
  private readonly setupBestEl: HTMLParagraphElement;
  private readonly setupDescEl: HTMLParagraphElement;
  private readonly difficultyButtons = new Map<RaceDifficulty, HTMLButtonElement>();
  private readonly lapButtons = new Map<number, HTMLButtonElement>();
  private readonly vehicleButtons = new Map<RaceVehicleChoice, HTMLButtonElement>();
  private readonly setupStartBtn: HTMLButtonElement;
  private readonly setupTournamentBtn: HTMLButtonElement;
  private readonly hudEl: HTMLDivElement;
  private readonly hudTitleEl: HTMLSpanElement;
  private readonly hudPlaceEl: HTMLSpanElement;
  private readonly hudLapEl: HTMLSpanElement;
  private readonly hudTimeEl: HTMLSpanElement;
  private readonly hudNextEl: HTMLDivElement;
  private readonly hudSplitEl: HTMLDivElement;
  private readonly countdownEl: HTMLDivElement;
  private readonly boardEl: HTMLDivElement;

  private state: RaceState | null = null;
  private tournament: TournamentState | null = null;
  private ai: AiDriver[] = [];
  private gridPlayer = { x: 0, z: 0, heading: 0 };
  private providedEntry: VehicleEntry | null = null;
  private finishInfo: RaceFinishInfo | null = null;

  private selectedDifficulty: RaceDifficulty = 'normal';
  private selectedLaps = 1;
  private selectedVehicle: RaceVehicleChoice = 'provided';
  private setupTrackId: RaceTrackId | null = null;
  private promptNearId: RaceTrackId | null = null;
  private goTimer = 0;
  private elapsed = 0;
  private lastHudKey = '';
  private disposed = false;

  constructor(options: RaceSystemOptions) {
    this.opts = options;

    this.ringGeometry = new THREE.TorusGeometry(2.4, 0.17, 8, 32);
    this.ringGeometry.rotateX(Math.PI / 2);
    this.beamGeometry = new THREE.CylinderGeometry(0.09, 0.09, 8.5, 8, 1, true);
    this.beamGeometry.translate(0, 4.25, 0);

    for (const id of RACE_TRACK_ORDER) {
      const def = RACE_TRACK_DEFS[id];
      const color = new THREE.Color(def.color);
      const ringMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
      ringMat.color.copy(color).multiplyScalar(2.1);
      const beamMat = new THREE.MeshBasicMaterial({
        toneMapped: false,
        fog: false,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      beamMat.color.copy(color);
      this.materials.push(ringMat, beamMat);
      const group = new THREE.Group();
      const ring = new THREE.Mesh(this.ringGeometry, ringMat);
      ring.position.y = 0.14;
      enableBloom(ring);
      const beam = new THREE.Mesh(this.beamGeometry, beamMat);
      beam.position.y = 0.05;
      enableBloom(beam);
      group.add(ring, beam);
      const y = options.getGroundHeight(def.start.x, def.start.z);
      group.position.set(def.start.x, y, def.start.z);
      options.scene.add(group);
      this.markers.push({
        id,
        group,
        ring,
        phase: this.markers.length * 0.65,
        x: def.start.x,
        z: def.start.z,
      });
    }

    // Nähe-Hinweis am Marker.
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-race-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (this.promptNearId) this.openSetup(this.promptNearId);
    });
    options.root.appendChild(this.hintEl);

    // Setup-Panel (Schwierigkeit, Runden, Fahrzeug, Start/Turnier).
    this.setupEl = document.createElement('div');
    this.setupEl.className = 'wg-race-setup';
    this.setupEl.hidden = true;
    this.setupEl.setAttribute('role', 'dialog');
    this.setupEl.setAttribute('aria-label', 'Rennen einstellen');

    const setupHead = document.createElement('div');
    setupHead.className = 'wg-race-setup__head';
    const setupTitleWrap = document.createElement('div');
    this.setupTitleEl = document.createElement('h3');
    this.setupTitleEl.className = 'wg-race-setup__title';
    this.setupBestEl = document.createElement('p');
    this.setupBestEl.className = 'wg-race-setup__best';
    setupTitleWrap.append(this.setupTitleEl, this.setupBestEl);
    const setupClose = document.createElement('button');
    setupClose.type = 'button';
    setupClose.className = 'wg-race-btn wg-race-btn--ghost';
    setupClose.textContent = 'Schließen';
    setupClose.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closeSetup();
    });
    setupHead.append(setupTitleWrap, setupClose);

    this.setupSubEl = document.createElement('p');
    this.setupSubEl.className = 'wg-race-setup__sub';
    this.setupDescEl = document.createElement('p');
    this.setupDescEl.className = 'wg-race-setup__desc';

    const makeRow = (label: string): { row: HTMLDivElement; buttons: HTMLDivElement } => {
      const row = document.createElement('div');
      row.className = 'wg-race-setup__row';
      const caption = document.createElement('span');
      caption.className = 'wg-race-setup__label';
      caption.textContent = label;
      const buttons = document.createElement('div');
      buttons.className = 'wg-race-setup__options';
      row.append(caption, buttons);
      return { row, buttons };
    };

    const diffRow = makeRow('Schwierigkeit');
    for (const diff of RACE_DIFFICULTIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-race-btn wg-race-btn--option';
      btn.textContent = RACE_DIFFICULTY_LABELS[diff];
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.selectedDifficulty = diff;
        this.renderSetup();
      });
      diffRow.buttons.appendChild(btn);
      this.difficultyButtons.set(diff, btn);
    }

    const lapRow = makeRow('Runden');
    for (const laps of RACE_LAP_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-race-btn wg-race-btn--option';
      btn.textContent = String(laps);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.selectedLaps = laps;
        this.renderSetup();
      });
      lapRow.buttons.appendChild(btn);
      this.lapButtons.set(laps, btn);
    }

    const vehicleRow = makeRow('Fahrzeug');
    for (const choice of ['provided', 'own'] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wg-race-btn wg-race-btn--option';
      btn.textContent = choice === 'provided' ? 'Gestellt' : 'Mein Auto';
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.selectedVehicle = choice;
        this.renderSetup();
      });
      vehicleRow.buttons.appendChild(btn);
      this.vehicleButtons.set(choice, btn);
    }

    const actions = document.createElement('div');
    actions.className = 'wg-race-setup__actions';
    this.setupStartBtn = document.createElement('button');
    this.setupStartBtn.type = 'button';
    this.setupStartBtn.className = 'wg-race-btn wg-race-btn--primary';
    this.setupStartBtn.textContent = 'Rennen starten';
    this.setupStartBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const id = this.setupTrackId;
      if (!id) return;
      this.startRace(id, {
        difficulty: this.selectedDifficulty,
        laps: this.selectedLaps,
        vehicleChoice: this.selectedVehicle,
      });
    });
    this.setupTournamentBtn = document.createElement('button');
    this.setupTournamentBtn.type = 'button';
    this.setupTournamentBtn.className = 'wg-race-btn wg-race-btn--gold';
    this.setupTournamentBtn.textContent = 'Turnier über alle 6 Strecken';
    this.setupTournamentBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.startTournament();
    });
    actions.append(this.setupStartBtn, this.setupTournamentBtn);

    this.setupEl.append(
      setupHead,
      this.setupSubEl,
      this.setupDescEl,
      diffRow.row,
      lapRow.row,
      vehicleRow.row,
      actions,
    );
    options.root.appendChild(this.setupEl);

    // Renn-HUD oben mittig.
    this.hudEl = document.createElement('div');
    this.hudEl.className = 'wg-race-hud';
    this.hudEl.hidden = true;
    const hudHead = document.createElement('div');
    hudHead.className = 'wg-race-hud__head';
    this.hudTitleEl = document.createElement('span');
    this.hudTitleEl.className = 'wg-race-hud__title';
    const abort = document.createElement('button');
    abort.type = 'button';
    abort.className = 'wg-race-hud__abort';
    abort.textContent = 'Abbrechen';
    abort.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.cancelRace();
    });
    hudHead.append(this.hudTitleEl, abort);
    const hudStats = document.createElement('div');
    hudStats.className = 'wg-race-hud__stats';
    this.hudPlaceEl = document.createElement('span');
    this.hudPlaceEl.className = 'wg-race-hud__stat wg-race-hud__place';
    this.hudLapEl = document.createElement('span');
    this.hudLapEl.className = 'wg-race-hud__stat';
    this.hudTimeEl = document.createElement('span');
    this.hudTimeEl.className = 'wg-race-hud__stat wg-race-hud__time';
    hudStats.append(this.hudPlaceEl, this.hudLapEl, this.hudTimeEl);
    this.hudNextEl = document.createElement('div');
    this.hudNextEl.className = 'wg-race-hud__next';
    this.hudSplitEl = document.createElement('div');
    this.hudSplitEl.className = 'wg-race-hud__split';
    this.hudEl.append(hudHead, hudStats, this.hudNextEl, this.hudSplitEl);
    options.root.appendChild(this.hudEl);

    // Countdown groß in der Mitte.
    this.countdownEl = document.createElement('div');
    this.countdownEl.className = 'wg-race-countdown';
    this.countdownEl.hidden = true;
    options.root.appendChild(this.countdownEl);

    // Zieltafel / Turnier-Zwischenstand.
    this.boardEl = document.createElement('div');
    this.boardEl.className = 'wg-race-board';
    this.boardEl.hidden = true;
    this.boardEl.setAttribute('role', 'dialog');
    this.boardEl.setAttribute('aria-label', 'Rennergebnis');
    options.root.appendChild(this.boardEl);
  }

  isActive(): boolean {
    return this.state !== null && (this.state.phase === 'countdown' || this.state.phase === 'racing');
  }

  isBusy(): boolean {
    return this.state !== null || this.setupTrackId !== null;
  }

  closeSetup(): void {
    this.setupTrackId = null;
    if (!this.setupEl.hidden) this.setupEl.hidden = true;
  }

  syncFromSave(): void {
    // Ein laufendes Rennen wird beim Laden nicht fortgesetzt; nur Bestzeiten kommen aus dem Save.
    if (this.state) this.closeRace();
    this.closeSetup();
    this.lastHudKey = '';
  }

  getMapMarkers(): Array<{ id: string; x: number; z: number; color: string; label: string }> {
    return RACE_TRACK_ORDER.map((id) => {
      const def = RACE_TRACK_DEFS[id];
      return {
        id: `race-${id}`,
        x: def.start.x,
        z: def.start.z,
        color: def.accent,
        label: `Rennen: ${def.name}`,
      };
    });
  }

  getNavTarget(): NavTarget | null {
    const state = this.state;
    if (!state || (state.phase !== 'countdown' && state.phase !== 'racing')) return null;
    const def = RACE_TRACK_DEFS[state.trackId];
    const player = state.competitors.find((c) => c.isPlayer);
    if (!def || !player || player.finished) return null;
    const cp = def.checkpoints[player.nextCheckpoint];
    if (!cp) return null;
    return {
      id: `race|${state.trackId}|${player.lap}|${player.nextCheckpoint}`,
      x: cp.x,
      z: cp.z,
      label: `Rennen – ${def.shortName}: ${cp.label}`,
      requiresVehicle: true,
      kind: 'mission',
    };
  }

  /** Kompletter Streckenverlauf für die Linie auf der Karte, solange ein Rennen läuft. */
  getTrackRoutePoints(): readonly { x: number; z: number }[] | null {
    const state = this.state;
    if (!state || (state.phase !== 'countdown' && state.phase !== 'racing')) return null;
    const def = RACE_TRACK_DEFS[state.trackId];
    return def ? def.path : null;
  }

  /** Öffnet das Setup-Panel für eine Strecke (Marker/E, Debug). */
  openSetup(trackId: RaceTrackId): boolean {
    if (this.disposed || this.isActive()) return false;
    if (this.opts.isBlocked()) {
      this.notify('Story/Mission/Job läuft – Rennen erst danach.', 'warning');
      return false;
    }
    const def = RACE_TRACK_DEFS[trackId];
    if (!def) return false;
    this.closeBoard();
    this.setupTrackId = trackId;
    this.selectedLaps = clamp(this.selectedLaps, 1, def.maxLaps);
    this.renderSetup();
    this.setupEl.hidden = false;
    this.hideHint();
    this.promptNearId = null;
    return true;
  }

  /** Startet ein einzelnes Rennen (Marker-Button oder Debug). */
  startRace(
    trackId: RaceTrackId,
    config?: Partial<Pick<RaceConfig, 'difficulty' | 'laps' | 'vehicleChoice'>>,
  ): boolean {
    return this.startRaceInternal({
      trackId,
      difficulty: config?.difficulty ?? this.selectedDifficulty,
      laps: config?.laps ?? this.selectedLaps,
      vehicleChoice: config?.vehicleChoice ?? this.selectedVehicle,
      tournament: false,
    });
  }

  /**
   * Startet ein Meisterschaftsrennen mit eigenen Gegnern (Turnier-App, ab v9.6).
   * Läuft wie ein normales Einzelrennen, das Ergebnis geht an onRaceFinished.
   */
  startChampionshipRace(
    trackId: RaceTrackId,
    rivals: readonly { name: string; pace: number; specId?: string }[],
  ): boolean {
    const def = RACE_TRACK_DEFS[trackId];
    if (!def) return false;
    return this.startRaceInternal({
      trackId,
      difficulty: 'normal',
      laps: def.defaultLaps,
      vehicleChoice: 'provided',
      tournament: false,
      rivals,
    });
  }

  /** Startet ein Turnier über alle sechs Strecken (ab Track 1 der Reihenfolge). */
  startTournament(): boolean {
    if (this.disposed || this.isActive()) return false;
    if (this.opts.isBlocked()) {
      this.notify('Story/Mission/Job läuft – Turnier erst danach.', 'warning');
      return false;
    }
    this.tournament = createTournamentState(RACE_TRACK_ORDER);
    const first = tournamentNextTrack(this.tournament);
    if (!first) return false;
    const ok = this.startRaceInternal(
      {
        trackId: first,
        difficulty: this.selectedDifficulty,
        laps: this.selectedLaps,
        vehicleChoice: this.selectedVehicle,
        tournament: true,
      },
      true,
    );
    if (!ok) this.tournament = null;
    return ok;
  }

  cancelRace(): void {
    if (!this.state) return;
    const def = RACE_TRACK_DEFS[this.state.trackId];
    this.state.phase = 'cancelled';
    this.state = null;
    this.tournament = null;
    this.releaseAi();
    this.hideRaceUi();
    this.notify(`Rennen abgebrochen: ${def.name}`, 'info', 2200);
  }

  /** Schließt die Zieltafel und räumt KI-Fahrzeuge ab. */
  closeRace(): void {
    this.state = null;
    this.tournament = null;
    this.finishInfo = null;
    this.releaseAi();
    this.hideRaceUi();
    this.closeBoard();
  }

  fixedUpdate(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    const state = this.state;
    if (!state) return;
    const geo = this.geoFor(state.trackId);
    const def = RACE_TRACK_DEFS[state.trackId];

    if (state.phase === 'countdown') {
      stepRaceClock(state, dt);
      this.placeGrid(false);
      if ((state.phase as RacePhase) === 'racing') {
        this.goTimer = RACE_GO_DISPLAY_SEC;
        this.notify(`Los! ${def.name}`, 'success', 1600);
      }
      return;
    }

    if (state.phase !== 'racing') return;

    stepRaceClock(state, dt);

    // KI-Fahrer entlang der Strecke bewegen (gleichmäßiges, faires Tempo je Schwierigkeit).
    const playerEntry = this.opts.vehicles.active;
    const baseMax = playerEntry ? playerEntry.physics.spec.maxSpeed : 32;
    const factor = difficultySpeedFactor(state.difficulty);
    const totalDist = state.laps * geo.length;
    for (const driver of this.ai) {
      const comp = state.competitors.find((c) => c.id === driver.id);
      if (!comp) continue;
      if (driver.finished) {
        comp.progressM = totalDist;
        continue;
      }
      const targetSpeed = baseMax * factor * driver.pace;
      driver.speed = Math.min(targetSpeed, driver.speed + 6 * dt);
      driver.dist += driver.speed * dt;
      if (driver.dist >= totalDist) {
        driver.dist = totalDist;
        driver.finished = true;
        comp.finished = true;
        comp.finishTimeSec = Math.round(state.elapsedSec * 100) / 100;
        comp.lap = state.laps;
        comp.progressM = totalDist;
      } else {
        comp.progressM = driver.dist;
        comp.lap = Math.max(0, Math.floor(driver.dist / geo.length));
      }
      const sample = sampleTrackAt(geo, driver.dist, driver.laneOffset);
      this.setAiPose(driver.entry, sample.x, sample.z, sample.heading, driver.speed);
    }

    // Spielerposition (im Auto oder zu Fuß).
    const px = playerEntry ? playerEntry.physics.x : this.opts.player.controller.position.x;
    const pz = playerEntry ? playerEntry.physics.z : this.opts.player.controller.position.z;
    const hit = updatePlayerCheckpoints(state, state.trackId, px, pz, geo);
    if (hit) {
      if (hit.split.lap === 1 && hit.finished) this.notify(`Ziel! ${formatRaceTime(hit.split.timeSec)}`, 'success', 2600);
      else this.notify(`${hit.split.lap ? `Runde ${hit.split.lap}: ` : ''}${hit.split.label} · ${formatRaceTime(hit.split.timeSec)}`, 'info', 1500);
    }
    if ((state.phase as RacePhase) === 'finished') {
      this.finishRace(geo, px, pz);
      return;
    }
    computePlayerPlace(state, geo, px, pz);
  }

  update(dt: number): void {
    if (this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;
    if (this.goTimer > 0) this.goTimer = Math.max(0, this.goTimer - step);

    const state = this.state;
    const racing = state !== null && (state.phase === 'countdown' || state.phase === 'racing');
    for (const marker of this.markers) {
      const scale = 1 + Math.sin(this.elapsed * 2.4 + marker.phase) * 0.06;
      marker.ring.scale.set(scale, 1, scale);
      const visible = !racing && state === null;
      if (marker.group.visible !== visible) marker.group.visible = visible;
    }

    if (racing && state) {
      this.closeSetup();
      this.hideHint();
      this.promptNearId = null;
      this.updateHud(state);
      this.updateCountdown(state);
      return;
    }

    this.hideHud();
    this.hideCountdown();
    if (state && state.phase === 'finished') return;

    // Idle: Nähe zu einem Startmarker prüfen.
    const active = this.opts.vehicles.active;
    const px = active ? active.physics.x : this.opts.player.controller.position.x;
    const pz = active ? active.physics.z : this.opts.player.controller.position.z;
    let nearId: RaceTrackId | null = null;
    let nearDist = Infinity;
    for (const id of RACE_TRACK_ORDER) {
      const def = RACE_TRACK_DEFS[id];
      const d = Math.hypot(px - def.start.x, pz - def.start.z);
      if (d <= 7 && d < nearDist) {
        nearDist = d;
        nearId = id;
      }
    }
    if (this.setupTrackId !== null) {
      this.hideHint();
      this.promptNearId = null;
      return;
    }
    if (nearId && !this.opts.isBlocked()) {
      this.promptNearId = nearId;
      this.showHint(nearId);
    } else {
      this.promptNearId = null;
      this.hideHint();
    }
    if (this.promptNearId && this.opts.input.wasPressed('interact') && !this.opts.isBlocked()) {
      this.openSetup(this.promptNearId);
    }
  }

  getDebugState(): {
    active: boolean;
    phase: RacePhase | null;
    trackId: RaceTrackId | null;
    difficulty: RaceDifficulty | null;
    laps: number | null;
    elapsedSec: number;
    countdownSec: number;
    playerPlace: number;
    nextCheckpoint: number;
    nextCheckpointLabel: string | null;
    lastSplit: { label: string; timeSec: number; lap: number } | null;
    competitors: Array<{ id: string; name: string; isPlayer: boolean; progressM: number; finished: boolean; finishTimeSec: number | null }>;
    tournament: { done: boolean; currentIndex: number; standings: Array<{ name: string; points: number; isPlayer: boolean }> } | null;
    finish: RaceFinishInfo | null;
    bestTimesSec: Record<RaceTrackId, number | null>;
    setupTrackId: RaceTrackId | null;
    selectedDifficulty: RaceDifficulty;
    selectedLaps: number;
    selectedVehicle: RaceVehicleChoice;
  } {
    const state = this.state;
    const def = state ? RACE_TRACK_DEFS[state.trackId] : null;
    const player = state?.competitors.find((c) => c.isPlayer) ?? null;
    return {
      active: this.isActive(),
      phase: state?.phase ?? null,
      trackId: state?.trackId ?? null,
      difficulty: state?.difficulty ?? null,
      laps: state?.laps ?? null,
      elapsedSec: state ? Math.round(state.elapsedSec * 100) / 100 : 0,
      countdownSec: state ? Math.round(state.countdownSec * 100) / 100 : 0,
      playerPlace: state?.playerPlace ?? 0,
      nextCheckpoint: player?.nextCheckpoint ?? 0,
      nextCheckpointLabel: def && player ? def.checkpoints[player.nextCheckpoint]?.label ?? null : null,
      lastSplit: state?.lastSplit ? { ...state.lastSplit } : null,
      competitors: state
        ? state.competitors.map((c) => ({
            id: c.id,
            name: c.name,
            isPlayer: c.isPlayer,
            progressM: Math.round(c.progressM * 10) / 10,
            finished: c.finished,
            finishTimeSec: c.finishTimeSec,
          }))
        : [],
      tournament: this.tournament
        ? {
            done: this.tournament.done,
            currentIndex: this.tournament.currentIndex,
            standings: this.tournament.standings.map((row) => ({
              name: row.name,
              points: row.points,
              isPlayer: row.isPlayer,
            })),
          }
        : null,
      finish: this.finishInfo ? { ...this.finishInfo } : null,
      bestTimesSec: { ...this.opts.save.state.races.bestTimesSec },
      setupTrackId: this.setupTrackId,
      selectedDifficulty: this.selectedDifficulty,
      selectedLaps: this.selectedLaps,
      selectedVehicle: this.selectedVehicle,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.releaseAi();
    for (const marker of this.markers) marker.group.removeFromParent();
    this.markers.length = 0;
    this.ringGeometry.dispose();
    this.beamGeometry.dispose();
    for (const mat of this.materials) mat.dispose();
    this.materials.length = 0;
    this.hintEl.remove();
    this.setupEl.remove();
    this.hudEl.remove();
    this.countdownEl.remove();
    this.boardEl.remove();
  }

  // ------------------------------------------------------------ Start / Fahrzeuge

  private clearOldProvided(): void {
    const prev = this.providedEntry;
    if (!prev) return;
    if (this.opts.vehicles.active === prev) return;
    if (this.opts.vehicles.vehicles.includes(prev)) this.opts.vehicles.despawnVehicle(prev);
    this.providedEntry = null;
  }

  private startRaceInternal(config: RaceConfig, keepTournament = false): boolean {
    if (this.disposed || this.isActive()) return false;
    if (this.opts.isBlocked()) {
      this.notify('Story/Mission/Job läuft – Rennen erst danach.', 'warning');
      return false;
    }
    if (this.opts.player.controller.dead) return false;
    const def = RACE_TRACK_DEFS[config.trackId];
    if (!def) return false;
    if (!keepTournament) this.tournament = null;
    this.closeBoard();
    this.releaseAi();
    this.closeSetup();
    this.setupTrackId = null;

    this.selectedDifficulty = config.difficulty;
    this.selectedLaps = config.laps;
    this.selectedVehicle = config.vehicleChoice;

    const state = createRaceState({ ...config, laps: clamp(config.laps, 1, def.maxLaps) });
    this.state = state;

    // Startaufstellung: Spieler Slot 0, KI Slots 1..5.
    const start = def.start;
    const sinH = Math.sin(start.heading);
    const cosH = Math.cos(start.heading);
    const slotPose = (slot: number): { x: number; z: number; back: number; lateral: number } => {
      const back = 5 + Math.floor(slot / 2) * 6;
      const lateral = (slot % 2 === 0 ? -1 : 1) * 2.4;
      return {
        x: start.x - sinH * back + cosH * lateral,
        z: start.z - cosH * back - sinH * lateral,
        back,
        lateral,
      };
    };
    const pPose = slotPose(0);
    this.gridPlayer = { x: pPose.x, z: pPose.z, heading: start.heading };

    // Fahrzeug des Spielers besorgen (gestellt oder eigenes).
    let entry: VehicleEntry | null = null;
    if (config.vehicleChoice === 'provided') {
      this.clearOldProvided();
      if (this.providedEntry && this.opts.vehicles.vehicles.includes(this.providedEntry)) {
        entry = this.providedEntry;
      } else {
        entry = this.opts.vehicles.spawnVehicle(def.providedVehicleId, pPose.x, pPose.z, start.heading);
        this.providedEntry = entry;
      }
    } else {
      const activeEntry = this.opts.vehicles.active;
      if (activeEntry && this.opts.vehicles.vehicles.includes(activeEntry)) {
        entry = activeEntry;
      } else {
        const owned = this.opts.save.state.garage.owned;
        const specId = owned.find((id) => id && id !== 'ubahn') ?? 'kestrel240';
        entry = this.opts.vehicles.spawnVehicle(specId, pPose.x, pPose.z, start.heading);
      }
    }
    if (!entry) return false;
    this.resetEntryPose(entry, pPose.x, pPose.z, start.heading);
    this.opts.vehicles.enterVehicle(entry);
    const groundY = this.opts.getGroundHeight(pPose.x, pPose.z);
    this.opts.player.controller.teleport(pPose.x, groundY, pPose.z, start.heading);
    this.opts.player.camera.setYaw(start.heading);
    this.opts.player.setOnFoot(false);

    // KI-Gegner spawnen.
    this.ai = [];
    for (let i = 0; i < state.competitors.length; i += 1) {
      const comp = state.competitors[i]!;
      if (comp.isPlayer) continue;
      const pose = slotPose(i);
      const aiEntry = this.opts.vehicles.spawnVehicle(comp.specId, pose.x, pose.z, start.heading);
      this.resetEntryPose(aiEntry, pose.x, pose.z, start.heading);
      comp.specId = aiEntry.physics.spec.id;
      comp.progressM = -pose.back;
      const laneOffset = (i % 2 === 0 ? -1 : 1) * 1.1;
      this.ai.push({
        id: comp.id,
        entry: aiEntry,
        dist: -pose.back,
        speed: 0,
        pace: comp.pace ?? RACE_AI_PACE[i - 1] ?? 0.92,
        laneOffset,
        finished: false,
      });
    }

    this.finishInfo = null;
    this.goTimer = 0;
    this.lastHudKey = '';
    this.boardEl.hidden = true;
    this.opts.bus.emit('onNotification', {
      text: `${state.tournament ? 'Turnier' : 'Rennen'} · ${def.name} · ${RACE_DIFFICULTY_LABELS[config.difficulty]} · ${state.laps} ${state.laps === 1 ? 'Runde' : 'Runden'}`,
      tone: 'info',
      durationMs: 2400,
    });
    return true;
  }

  private resetEntryPose(entry: VehicleEntry, x: number, z: number, heading: number): void {
    const p = entry.physics;
    p.reset(x, z, heading);
    const ground = this.opts.getGroundHeight(x, z);
    p.groundOffset = ground;
    p.y = 0;
    entry.rig.root.position.set(x, ground, z);
    entry.rig.root.rotation.y = heading;
  }

  /** Setzt Spieler- und KI-Autos auf ihre Startplätze (Countdown). */
  private placeGrid(updateSpeed: boolean): void {
    const state = this.state;
    if (!state) return;
    const geo = this.geoFor(state.trackId);
    const active = this.opts.vehicles.active;
    if (active) {
      const p = active.physics;
      p.x = this.gridPlayer.x;
      p.z = this.gridPlayer.z;
      p.heading = this.gridPlayer.heading;
      p.vx = 0;
      p.vz = 0;
      p.vLong = 0;
      p.vLat = 0;
      p.speed = 0;
      p.y = 0;
      p.groundOffset = this.opts.getGroundHeight(p.x, p.z);
      p.health = p.spec.maxHealth;
      p.destroyed = false;
    }
    for (const driver of this.ai) {
      const comp = state.competitors.find((c) => c.id === driver.id);
      if (!comp) continue;
      const sample = sampleTrackAt(geo, driver.dist, driver.laneOffset);
      if (updateSpeed) driver.speed = 0;
      this.setAiPose(driver.entry, sample.x, sample.z, sample.heading, 0);
      comp.progressM = driver.dist;
    }
  }

  private setAiPose(entry: VehicleEntry, x: number, z: number, heading: number, speed: number): void {
    const p = entry.physics;
    const ground = this.opts.getGroundHeight(x, z);
    p.x = x;
    p.z = z;
    p.heading = heading;
    p.speed = speed;
    p.vLong = speed;
    p.vLat = 0;
    p.vx = Math.sin(heading) * speed;
    p.vz = Math.cos(heading) * speed;
    p.y = 0;
    p.groundOffset = ground;
    p.health = p.spec.maxHealth;
    p.destroyed = false;
    p.impacts.length = 0;
    entry.rig.root.position.set(x, ground, z);
    entry.rig.root.rotation.y = heading;
  }

  private releaseAi(): void {
    for (const driver of this.ai) {
      if (this.opts.vehicles.vehicles.includes(driver.entry)) {
        this.opts.vehicles.despawnVehicle(driver.entry);
      }
    }
    this.ai = [];
  }

  private geoFor(id: RaceTrackId): TrackGeometry {
    let geo = this.geos.get(id);
    if (!geo) {
      geo = buildTrackGeometry(RACE_TRACK_DEFS[id]);
      this.geos.set(id, geo);
    }
    return geo;
  }

  // ------------------------------------------------------------ Ziel / Turnier

  private finishRace(geo: TrackGeometry, px: number, pz: number): void {
    const state = this.state;
    if (!state) return;
    const def = RACE_TRACK_DEFS[state.trackId];
    state.phase = 'finished';
    const results = getRaceResults(state, geo, px, pz);
    const playerRow = results.find((r) => r.isPlayer);
    const place = playerRow?.place ?? 1;
    state.playerPlace = place;
    const timeSec = Math.round(state.elapsedSec * 100) / 100;

    const applied = applyRaceResult(
      this.opts.save.state.races,
      state.trackId,
      timeSec,
      place,
      state.difficulty,
    );
    this.opts.save.updateRaces(applied.save);
    this.opts.save.updateStats({ racesCompleted: this.opts.save.state.stats.racesCompleted + 1 });
    if (applied.payout > 0) {
      this.opts.onCashReward(`Rennen: ${def.name} – Platz ${place}`, applied.payout);
    }

    let tournamentDone = false;
    let tournamentPrize = 0;
    let tournamentPlace = 0;
    let unlockedVehicle: string | null = null;
    if (state.tournament && this.tournament) {
      this.tournament = applyTournamentRace(this.tournament, state.trackId, results);
      if (this.tournament.done) {
        tournamentDone = true;
        const tApply = applyTournamentResult(this.opts.save.state.races, this.tournament);
        this.opts.save.updateRaces(tApply.save);
        tournamentPrize = tApply.prize;
        tournamentPlace = tApply.playerPlace;
        unlockedVehicle = tApply.unlockedVehicle;
        if (tournamentPrize > 0) {
          this.opts.onCashReward(`Turnier – ${tournamentPlace}. Platz`, tournamentPrize);
        }
        if (unlockedVehicle) this.opts.onUnlockVehicle(unlockedVehicle);
      }
    }
    this.opts.save.save('mission');
    this.opts.onPhoneRefresh?.();
    this.opts.onRaceFinished?.({ trackId: state.trackId, results, place, timeSec });

    this.finishInfo = {
      trackId: state.trackId,
      trackName: def.name,
      results,
      place,
      timeSec,
      newBest: applied.newBest,
      bestTimeSec: applied.bestTimeSec,
      payout: applied.payout,
      tournamentDone,
      tournamentPrize,
      tournamentPlace,
      unlockedVehicle,
    };
    this.releaseAi();
    this.hideHud();
    this.hideCountdown();
    this.showBoard(this.finishInfo, state);
  }

  /** Nächstes Turnierrennen starten (zwischen den Rennen, nie mitten im Rennen). */
  private continueTournament(): void {
    const tournament = this.tournament;
    if (!tournament || tournament.done) return;
    const next = tournamentNextTrack(tournament);
    if (!next) return;
    const state = this.state;
    if (!state) return;
    const config: RaceConfig = {
      trackId: next,
      difficulty: state.difficulty,
      laps: state.laps,
      vehicleChoice: state.vehicleChoice,
      tournament: true,
    };
    this.closeBoard();
    this.releaseAi();
    this.startRaceInternal(config, true);
  }

  // ------------------------------------------------------------ UI

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger', durationMs = 2400): void {
    this.opts.bus.emit('onNotification', { text, tone, durationMs });
  }

  private showHint(id: RaceTrackId): void {
    const def = RACE_TRACK_DEFS[id];
    const best = this.opts.save.state.races.bestTimesSec[id];
    const bestText = best === null ? 'noch keine Bestzeit' : `Bestzeit ${formatRaceTime(best)}`;
    const text = `E: Rennen starten · ${def.shortName} · ${bestText}`;
    if (this.hintEl.textContent !== text) this.hintEl.textContent = text;
    if (this.hintEl.hidden) this.hintEl.hidden = false;
  }

  private hideHint(): void {
    if (!this.hintEl.hidden) this.hintEl.hidden = true;
  }

  private renderSetup(): void {
    const id = this.setupTrackId;
    if (!id) return;
    const def: RaceTrackDef = RACE_TRACK_DEFS[id];
    const best = this.opts.save.state.races.bestTimesSec[id];
    this.setupEl.style.setProperty('--race-accent', def.accent);
    this.setupTitleEl.textContent = def.name;
    this.setupSubEl.textContent = `${def.kind} · ${def.checkpoints.length} Checkpoints`;
    this.setupBestEl.textContent = `Bestzeit: ${best === null ? '–' : formatRaceTime(best)}`;
    this.setupDescEl.textContent = def.description;
    for (const [diff, btn] of this.difficultyButtons) {
      btn.classList.toggle('is-active', diff === this.selectedDifficulty);
    }
    for (const [laps, btn] of this.lapButtons) {
      btn.classList.toggle('is-active', laps === this.selectedLaps);
      btn.disabled = laps > def.maxLaps;
    }
    for (const [choice, btn] of this.vehicleButtons) {
      btn.classList.toggle('is-active', choice === this.selectedVehicle);
    }
  }

  private updateHud(state: RaceState): void {
    const def = RACE_TRACK_DEFS[state.trackId];
    const player = state.competitors.find((c) => c.isPlayer);
    const cp = player ? def.checkpoints[player.nextCheckpoint] : null;
    const px = this.opts.vehicles.active
      ? { x: this.opts.vehicles.active.physics.x, z: this.opts.vehicles.active.physics.z }
      : { x: this.opts.player.controller.position.x, z: this.opts.player.controller.position.z };
    const nextDist = cp ? Math.hypot(cp.x - px.x, cp.z - px.z) : 0;
    const lap = Math.min(state.laps, (player?.lap ?? 0) + 1);
    const key = [
      state.trackId,
      state.phase,
      state.playerPlace,
      lap,
      state.laps,
      cp?.label ?? '',
      Math.round(nextDist / 5),
      state.lastSplit?.label ?? '',
      state.lastSplit?.timeSec ?? '',
      state.phase === 'racing' ? Math.floor(state.elapsedSec * 10) : 0,
    ].join('|');
    if (key === this.lastHudKey) return;
    this.lastHudKey = key;
    this.hudEl.hidden = false;
    this.hudEl.style.setProperty('--race-accent', def.accent);
    this.hudTitleEl.textContent = `${state.tournament ? 'Turnier' : 'Rennen'} · ${def.name} · ${RACE_DIFFICULTY_LABELS[state.difficulty]}`;
    this.hudPlaceEl.textContent = `Platz ${state.playerPlace}/${state.totalCompetitors}`;
    this.hudLapEl.textContent = `Runde ${lap}/${state.laps}`;
    this.hudTimeEl.textContent = formatRaceTime(state.phase === 'racing' ? state.elapsedSec : 0);
    this.hudNextEl.textContent = cp
      ? `Nächster Checkpoint: ${cp.label} · ${Math.round(nextDist)} m`
      : 'Ziel erreicht';
    this.hudSplitEl.textContent = state.lastSplit
      ? `Zwischenzeit: ${state.lastSplit.label} · ${formatRaceTime(state.lastSplit.timeSec)}`
      : 'Zwischenzeiten erscheinen an jedem Checkpoint.';
  }

  private hideHud(): void {
    if (!this.hudEl.hidden) this.hudEl.hidden = true;
    this.lastHudKey = '';
  }

  private updateCountdown(state: RaceState): void {
    if (state.phase === 'countdown') {
      const num = Math.max(1, Math.ceil(state.countdownSec));
      const text = String(num);
      if (this.countdownEl.textContent !== text) this.countdownEl.textContent = text;
      this.countdownEl.classList.remove('is-go');
      if (this.countdownEl.hidden) this.countdownEl.hidden = false;
      return;
    }
    if (this.goTimer > 0) {
      if (this.countdownEl.textContent !== 'GO!') this.countdownEl.textContent = 'GO!';
      this.countdownEl.classList.add('is-go');
      if (this.countdownEl.hidden) this.countdownEl.hidden = false;
    } else {
      this.hideCountdown();
    }
  }

  private hideCountdown(): void {
    if (!this.countdownEl.hidden) this.countdownEl.hidden = true;
  }

  private hideRaceUi(): void {
    this.hideHud();
    this.hideCountdown();
    this.hideHint();
  }

  private closeBoard(): void {
    if (!this.boardEl.hidden) this.boardEl.hidden = true;
    this.finishInfo = null;
  }

  private showBoard(info: RaceFinishInfo, state: RaceState): void {
    this.boardEl.innerHTML = '';
    this.boardEl.hidden = false;
    this.boardEl.style.setProperty('--race-accent', RACE_TRACK_DEFS[info.trackId].accent);
    const box = document.createElement('div');
    box.className = 'wg-race-board__box';

    const title = document.createElement('h3');
    title.className = 'wg-race-board__title';
    title.textContent = `Ziel · ${info.trackName}`;
    box.appendChild(title);

    const place = document.createElement('p');
    place.className = 'wg-race-board__place';
    place.textContent = `Platz ${info.place} von ${info.results.length}`;
    box.appendChild(place);

    const time = document.createElement('p');
    time.className = 'wg-race-board__time';
    time.textContent = `Deine Zeit: ${formatRaceTime(info.timeSec)}`;
    box.appendChild(time);

    const best = document.createElement('p');
    best.className = `wg-race-board__best${info.newBest ? ' is-new' : ''}`;
    best.textContent = info.newBest
      ? `Neue Bestzeit auf ${RACE_TRACK_DEFS[info.trackId].shortName}!`
      : `Bestzeit: ${formatRaceTime(info.bestTimeSec)}`;
    box.appendChild(best);

    const reward = document.createElement('p');
    reward.className = 'wg-race-board__reward';
    reward.textContent =
      info.payout > 0
        ? `Podiumsgeld: +$${info.payout}`
        : 'Kein Podiumsgeld – Platz 1–3 zahlt Geld.';
    box.appendChild(reward);

    // Ergebnisliste.
    const resultList = document.createElement('ol');
    resultList.className = 'wg-race-board__results';
    for (const row of info.results) {
      const li = document.createElement('li');
      li.className = row.isPlayer ? 'is-player' : '';
      li.textContent = `${row.place}. ${row.name}${row.isPlayer ? ' (Du)' : ''} · ${row.timeSec !== null ? formatRaceTime(row.timeSec) : '–'}`;
      resultList.appendChild(li);
    }
    box.appendChild(resultList);

    // Zwischenzeiten des Spielers.
    if (state.splits.length > 0) {
      const splitTitle = document.createElement('div');
      splitTitle.className = 'wg-race-board__subtitle';
      splitTitle.textContent = 'Zwischenzeiten';
      const splits = document.createElement('div');
      splits.className = 'wg-race-board__splits';
      for (const split of state.splits) {
        const row = document.createElement('div');
        row.textContent = `R${split.lap} · ${split.label}: ${formatRaceTime(split.timeSec)}`;
        splits.appendChild(row);
      }
      box.append(splitTitle, splits);
    }

    // Turnier-Zwischenstand / Endstand.
    if (state.tournament && this.tournament) {
      const tTitle = document.createElement('div');
      tTitle.className = 'wg-race-board__subtitle';
      tTitle.textContent = info.tournamentDone
        ? `Turnier-Endstand · ${this.tournament.standings.length} Fahrer`
        : `Turnier-Zwischenstand · Rennen ${this.tournament.currentIndex}/${this.tournament.trackIds.length}`;
      const table = document.createElement('div');
      table.className = 'wg-race-board__standings';
      this.tournament.standings.forEach((row, index) => {
        const line = document.createElement('div');
        line.className = row.isPlayer ? 'is-player' : '';
        line.textContent = `${index + 1}. ${row.name}${row.isPlayer ? ' (Du)' : ''} · ${row.points} Pkt`;
        table.appendChild(line);
      });
      box.append(tTitle, table);

      if (info.tournamentDone) {
        const final = document.createElement('p');
        final.className = 'wg-race-board__final';
        final.textContent = `Turnier beendet: Platz ${info.tournamentPlace} · Preisgeld +$${info.tournamentPrize}${info.unlockedVehicle ? ' · Fahrzeug Phantom X freigeschaltet' : ''}`;
        box.appendChild(final);
      } else {
        const next = tournamentNextTrack(this.tournament);
        const hint = document.createElement('p');
        hint.className = 'wg-race-board__next';
        hint.textContent = next
          ? `Nächstes Rennen: ${RACE_TRACK_DEFS[next].name}`
          : 'Turnier beendet.';
        box.appendChild(hint);
      }
    }

    const actions = document.createElement('div');
    actions.className = 'wg-race-board__actions';
    const makeBtn = (text: string, cls: string, onClick: () => void): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `wg-race-btn ${cls}`;
      btn.textContent = text;
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      });
      return btn;
    };

    if (state.tournament && this.tournament && !info.tournamentDone) {
      actions.appendChild(
        makeBtn('Nächstes Turnierrennen', 'wg-race-btn--primary', () => this.continueTournament()),
      );
      actions.appendChild(makeBtn('Turnier beenden', 'wg-race-btn--ghost', () => this.closeRace()));
    } else if (state.tournament && info.tournamentDone) {
      actions.appendChild(
        makeBtn('Neues Turnier', 'wg-race-btn--gold', () => {
          this.closeRace();
          this.startTournament();
        }),
      );
      actions.appendChild(makeBtn('Fertig', 'wg-race-btn--primary', () => this.closeRace()));
    } else {
      actions.appendChild(
        makeBtn('Nochmal', 'wg-race-btn--primary', () => {
          const config: RaceConfig = {
            trackId: info.trackId,
            difficulty: state.difficulty,
            laps: state.laps,
            vehicleChoice: state.vehicleChoice,
            tournament: false,
          };
          this.closeBoard();
          this.state = null;
          this.releaseAi();
          this.startRaceInternal(config, false);
        }),
      );
      actions.appendChild(makeBtn('Schließen', 'wg-race-btn--ghost', () => this.closeRace()));
    }
    box.appendChild(actions);
    this.boardEl.appendChild(box);
  }
}

/** Position auf der Strecke samt seitlichem Versatz (KI-Spuren). */
function sampleTrackAt(geo: TrackGeometry, s: number, laneOffset: number): { x: number; z: number; heading: number } {
  const sample = sampleTrackSafe(geo, s);
  const heading = sample.heading;
  const rightX = Math.cos(heading);
  const rightZ = -Math.sin(heading);
  return {
    x: sample.x + rightX * laneOffset,
    z: sample.z + rightZ * laneOffset,
    heading,
  };
}

function sampleTrackSafe(geo: TrackGeometry, s: number): { x: number; z: number; heading: number } {
  // Eigene Berechnung vermeidet zyklische Importe und hält den Startbereich exakt.
  const length = geo.length;
  if (length <= 0 || geo.points.length < 2) {
    const p = geo.points[0] ?? { x: 0, z: 0 };
    return { x: p.x, z: p.z, heading: 0 };
  }
  if (s < 0 && geo.points.length >= 2) {
    // Startaufstellung: hinter der Startlinie entlang der Anfangsrichtung (nicht über das Streckenende).
    const a = geo.points[0]!;
    const b = geo.points[1]!;
    const heading = Math.atan2(b.x - a.x, b.z - a.z);
    const back = -s;
    return {
      x: a.x - Math.sin(heading) * back,
      z: a.z - Math.cos(heading) * back,
      heading,
    };
  }
  const wrapped = s % length;
  for (let i = 1; i < geo.points.length; i += 1) {
    const end = geo.cumulative[i]!;
    if (wrapped <= end || i === geo.points.length - 1) {
      const start = geo.cumulative[i - 1]!;
      const a = geo.points[i - 1]!;
      const b = geo.points[i]!;
      const segLen = Math.max(1e-6, end - start);
      const t = Math.max(0, Math.min(1, (wrapped - start) / segLen));
      const heading = Math.atan2(b.x - a.x, b.z - a.z);
      return {
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        heading: heading,
      };
    }
  }
  const last = geo.points[geo.points.length - 1]!;
  return { x: last.x, z: last.z, heading: 0 };
}

