import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { SaveManager } from '../save/SaveManager.ts';
import {
  BOWLING_FRAMES,
  BOWLING_NPC_NAME,
  BowlingGame,
  DARTS_MAX_TURNS,
  DARTS_NPC_NAME,
  DARTS_NUMBERS,
  DartsGame,
  formatMinigameRecord,
  isMiniGameId,
  MINIGAME_DEFS,
  settleMinigameRound,
  type MiniGameId,
  type MinigameSettlement,
} from './minigamesData.ts';
import {
  BILLIARDS_SHOT_SECONDS,
  BILLIARDS_TABLE,
  aimCue,
  allBallsStopped,
  createBilliardsState,
  stepBilliards,
  type BilliardsState,
} from './billiardsPhysics.ts';
import { ArcadeGame } from './arcadeGame.ts';
import './minigames.css';

export interface MiniGameSystemOptions {
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  save: SaveManager;
  /** Spieltag >= 1 (für den Tagesgewinn-Deckel). */
  getDay: () => number;
  /** Aktuelles Bargeld. */
  getCash: () => number;
  /** Bucht einen Betrag aufs Konto (negativ = Ausgabe). */
  addCash: (delta: number, label: string) => void;
  /** true = Overlay offen (Spieler pausiert/Eingaben aus), false = zurück im Raum. */
  onOpenChange?: (open: boolean) => void;
  onUiSound?: () => void;
  isTouch?: () => boolean;
}

type Phase = 'intro' | 'playing' | 'result';
type Outcome = 'win' | 'draw' | 'loss';

export interface MiniGameDebugState {
  open: boolean;
  game: MiniGameId | null;
  phase: Phase | null;
  stake: number;
  score: number;
  record: number;
  timeLeft: number | null;
  cashLabel: string;
  message: string;
}

interface BowlAnim {
  t: number;
  duration: number;
  knocked: number;
  pinsBefore: number;
  pinsAfter: number;
  aim: number;
}

interface DartFlash {
  x: number;
  y: number;
  label: string;
  t: number;
}

interface BillDrag {
  pointerId: number;
  sx: number;
  sy: number;
  angle: number;
  power: number;
}

interface BillLayout {
  px: number;
  py: number;
  playW: number;
  playH: number;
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

function clamp(value: number, min: number, max: number): number {
  const n = Number.isFinite(value) ? value : 0;
  return Math.max(min, Math.min(max, n));
}

function easeOut(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) * (1 - c);
}

/**
 * Freizeit-Mini-Spiele (ab v4.4): Overlay mit Intro/Regeln/Einsatz, spielbarer
 * 2D-Canvas-Runde und Ergebnis-Panel (Gewinn/Verlust, Rekord, Nochmal spielen).
 * Läuft komplett clientseitig (Canvas 2D + WebAudio-Synthese, keine Assets).
 */
export class MiniGameSystem {
  private readonly opts: MiniGameSystemOptions;
  private disposed = false;

  private overlayEl: HTMLDivElement | null = null;
  private contentEl: HTMLDivElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private hudScoreEl: HTMLElement | null = null;
  private hudTimeEl: HTMLElement | null = null;
  private hudMsgEl: HTMLElement | null = null;

  private currentGame: MiniGameId | null = null;
  private currentPhase: Phase | null = null;
  private selectedStake = 0;
  private activeStake = 0;
  private roundLive = false;
  private message = '';
  private settlement: MinigameSettlement | null = null;
  private resultDetail = '';

  private elapsed = 0;

  // Bowling
  private bowling: BowlingGame | null = null;
  private bowlAim = 0;
  private bowlSpin = 0;
  private bowlPower = 0.5;
  private bowlPowerDir = 1;
  private bowlAnim: BowlAnim | null = null;
  private bowlNpcDelay = -1;
  private bowlNpcTimer = 0;
  private bowlMsg = '';

  // Darts
  private darts: DartsGame | null = null;
  private dartTime = 0;
  private dartCooldown = 0;
  private dartNpcPending = false;
  private dartNpcDelay = 0;
  private dartMsg = '';
  private dartFlashes: DartFlash[] = [];

  // Billard
  private billiards: BilliardsState | null = null;
  private billTimeLeft = BILLIARDS_SHOT_SECONDS;
  private billAngle = 0;
  private billPower = 0.6;
  private billCharging = false;
  private billCharge = 0;
  private billDrag: BillDrag | null = null;
  private billLayout: BillLayout | null = null;
  private billMsg = '';

  // Arcade
  private arcade: ArcadeGame | null = null;
  private arcKeys = { left: false, right: false, fire: false };
  private arcTouch = { left: false, right: false, fire: false };
  private arcDebugFire = 0;
  private arcMsg = '';

  // Audio (WebAudio-Synthese, erst bei Nutzergeste)
  private audioCtx: AudioContext | null = null;

  private readonly handleResize = (): void => {
    if (this.isOpen && this.currentPhase === 'playing') this.drawFrame();
  };

  constructor(options: MiniGameSystemOptions) {
    this.opts = options;
  }

  // ------------------------------------------------------------ Öffentliche API

  get isOpen(): boolean {
    return this.overlayEl !== null;
  }

  get activeGame(): MiniGameId | null {
    return this.currentGame;
  }

  open(game: MiniGameId): boolean {
    if (this.disposed || this.overlayEl) return false;
    if (!isMiniGameId(game)) return false;
    this.currentGame = game;
    this.currentPhase = 'intro';
    this.selectedStake = 0;
    this.activeStake = 0;
    this.roundLive = false;
    this.message = '';
    this.settlement = null;
    this.resultDetail = '';

    const overlay = el('div', 'wg-mg');
    overlay.dataset.wgMinigame = game;
    overlay.dataset.wgMgPhase = 'intro';
    overlay.addEventListener('pointerdown', (event) => event.stopPropagation());
    overlay.addEventListener('click', (event) => event.stopPropagation());
    const content = el('div', 'wg-mg-content');
    overlay.appendChild(content);
    this.opts.root.appendChild(overlay);
    this.overlayEl = overlay;
    this.contentEl = content;

    window.addEventListener('keydown', this.handleKeyDown, { capture: true });
    window.addEventListener('keyup', this.handleKeyUp, { capture: true });
    window.addEventListener('resize', this.handleResize);
    this.renderIntro();
    this.opts.onOpenChange?.(true);
    this.sfx('ui');
    return true;
  }

  close(): void {
    if (!this.overlayEl) return;
    // Laufende Runde abbrechen: Einsatz vollständig zurück, keine Wertung.
    if (this.currentPhase === 'playing' && this.roundLive && this.activeStake > 0) {
      this.opts.addCash(this.activeStake, 'Abbruch: Einsatz zurück');
    }
    this.roundLive = false;
    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
    window.removeEventListener('keyup', this.handleKeyUp, { capture: true });
    window.removeEventListener('resize', this.handleResize);
    this.overlayEl.remove();
    this.overlayEl = null;
    this.contentEl = null;
    this.canvas = null;
    this.hudScoreEl = null;
    this.hudTimeEl = null;
    this.hudMsgEl = null;
    this.currentGame = null;
    this.currentPhase = null;
    this.billDrag = null;
    this.bowling = null;
    this.darts = null;
    this.billiards = null;
    this.arcade = null;
    this.settlement = null;
    this.opts.onOpenChange?.(false);
  }

  update(dt: number): void {
    if (!this.isOpen || this.disposed) return;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    this.elapsed += step;
    if (this.currentPhase !== 'playing' || step <= 0) return;
    switch (this.currentGame) {
      case 'bowling':
        this.updateBowling(step);
        break;
      case 'darts':
        this.updateDarts(step);
        break;
      case 'billiards':
        this.updateBilliards(step);
        break;
      case 'arcade':
        this.updateArcade(step);
        break;
      default:
        break;
    }
    if (this.currentPhase === 'playing') {
      this.updateHud();
      this.drawFrame();
    }
  }

  getDebugState(): MiniGameDebugState {
    const game = this.currentGame;
    return {
      open: this.isOpen,
      game,
      phase: this.currentPhase,
      stake: this.activeStake,
      score: this.currentScore(),
      record: game ? this.opts.save.state.minigames.records[game] ?? 0 : 0,
      timeLeft: this.currentTimeLeft(),
      cashLabel: `${Math.round(this.opts.getCash())} $`,
      message: this.currentMessage(),
    };
  }

  /** Debug: öffnet (falls nötig), wählt Einsatz und startet eine Runde. */
  debugStart(game: MiniGameId, stake?: number): boolean {
    if (this.disposed || !isMiniGameId(game)) return false;
    if (!this.isOpen) {
      if (!this.open(game)) return false;
    } else if (this.currentGame !== game) {
      this.currentPhase = 'intro';
      this.roundLive = false;
      this.close();
      if (!this.open(game)) return false;
    }
    const def = MINIGAME_DEFS[game];
    let wanted: number;
    if (typeof stake === 'number') {
      if (!def.stakeOptions.includes(stake)) return false;
      wanted = stake;
    } else {
      wanted = this.opts.getCash() >= 20 ? 20 : 0;
    }
    if (wanted > this.opts.getCash()) return false;
    this.selectedStake = wanted;
    return this.startRound(wanted);
  }

  /** Debug: primäre Aktion der laufenden Runde (Wurf/Schuss/Feuer). */
  debugPrimaryAction(): boolean {
    if (this.currentPhase !== 'playing') return false;
    switch (this.currentGame) {
      case 'bowling':
        return this.bowlThrow();
      case 'darts':
        return this.dartThrow();
      case 'billiards':
        return this.billiardShoot(this.billAngle, this.billCharge > 0 ? this.billCharge : 0.7);
      case 'arcade':
        this.arcDebugFire = 0.6;
        return true;
      default:
        return false;
    }
  }

  /** Debug: lässt die laufende Simulation um N Sekunden laufen. */
  debugAdvance(seconds: number): void {
    let remaining = clamp(seconds, 0, 120);
    let guard = 0;
    while (remaining > 1e-6 && this.currentPhase === 'playing' && guard < 5000) {
      guard += 1;
      const step = Math.min(1 / 30, remaining);
      this.update(step);
      remaining -= step;
    }
    if (this.currentPhase === 'result') this.renderResult();
  }

  /** Debug: beendet die laufende Runde sofort über den normalen Abschluss-Pfad. */
  debugFinishRound(outcome: Outcome, scoreOverride?: number): boolean {
    if (this.currentPhase !== 'playing' || !this.roundLive || !this.currentGame) return false;
    const score = typeof scoreOverride === 'number' && Number.isFinite(scoreOverride) ? scoreOverride : this.currentScore();
    this.finishRound(outcome, score);
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.isOpen) this.close();
    try {
      void this.audioCtx?.close();
    } catch {
      // ignorieren
    }
    this.audioCtx = null;
  }

  // ------------------------------------------------------------ Runde starten / beenden

  private def(): (typeof MINIGAME_DEFS)[MiniGameId] | null {
    return this.currentGame ? MINIGAME_DEFS[this.currentGame] : null;
  }

  private startRound(stake: number): boolean {
    const game = this.currentGame;
    const def = this.def();
    if (!game || !def || this.currentPhase === 'playing') return false;
    if (!def.stakeOptions.includes(stake)) return false;
    if (stake > this.opts.getCash()) {
      this.message = `Zu wenig Geld für ${stake} $ Einsatz – wähle einen kleineren Einsatz.`;
      this.renderIntro();
      return false;
    }
    if (stake > 0) this.opts.addCash(-stake, `Einsatz: ${def.title}`);
    this.activeStake = stake;
    this.selectedStake = stake;
    this.roundLive = true;
    this.message = '';
    this.settlement = null;
    this.currentPhase = 'playing';
    this.elapsed = 0;
    this.initGame(game);
    this.sfx('ui');
    this.renderPlaying();
    this.updateHud();
    this.drawFrame();
    return true;
  }

  private initGame(game: MiniGameId): void {
    this.bowlAnim = null;
    this.bowlNpcDelay = -1;
    this.bowlNpcTimer = 0;
    this.bowlAim = 0;
    this.bowlSpin = 0;
    this.bowlPower = 0.5;
    this.bowlPowerDir = 1;
    this.bowlMsg = `Frame 1/${BOWLING_FRAMES}: Zielen, Kraft stoppen, werfen!`;
    this.dartTime = 0;
    this.dartCooldown = 0;
    this.dartNpcPending = false;
    this.dartNpcDelay = 0;
    this.dartMsg = 'Fadenkreuz auf die Scheibe bringen und werfen!';
    this.dartFlashes = [];
    this.billTimeLeft = BILLIARDS_SHOT_SECONDS;
    this.billAngle = 0;
    this.billPower = 0.6;
    this.billCharging = false;
    this.billCharge = 0;
    this.billDrag = null;
    this.billLayout = null;
    this.billMsg = 'Ziehen = Richtung & Kraft, loslassen = Stoß.';
    this.arcKeys = { left: false, right: false, fire: false };
    this.arcTouch = { left: false, right: false, fire: false };
    this.arcDebugFire = 0;
    this.arcMsg = '';
    switch (game) {
      case 'bowling':
        this.bowling = new BowlingGame(Math.floor(Math.random() * 0xffffffff) + 1);
        this.darts = null;
        this.billiards = null;
        this.arcade = null;
        break;
      case 'darts':
        this.darts = new DartsGame(Math.floor(Math.random() * 0xffffffff) + 1);
        this.bowling = null;
        this.billiards = null;
        this.arcade = null;
        break;
      case 'billiards':
        this.billiards = createBilliardsState(Math.floor(Math.random() * 0xffffffff) + 1);
        this.bowling = null;
        this.darts = null;
        this.arcade = null;
        break;
      case 'arcade':
        this.arcade = new ArcadeGame();
        this.bowling = null;
        this.darts = null;
        this.billiards = null;
        break;
    }
  }

  private finishRound(outcome: Outcome, score: number): void {
    const game = this.currentGame;
    const def = this.def();
    if (!game || !def || !this.roundLive) return;
    this.roundLive = false;
    const { save: nextSave, settlement } = settleMinigameRound(this.opts.save.state.minigames, {
      game,
      stake: this.activeStake,
      outcome,
      score: Math.max(0, Math.round(score)),
      day: this.opts.getDay(),
    });
    this.opts.save.updateMinigames(nextSave);
    this.opts.save.save('mission');
    // Der Einsatz wurde beim Start abgezogen; die Auszahlung (gross = Einsatz + Netto) bucht zurück.
    if (settlement.gross !== 0) {
      this.opts.addCash(settlement.gross, `Mini-Spiel: ${def.title}`);
    }
    this.settlement = settlement;
    this.resultDetail = this.buildResultDetail(game);
    this.message = '';
    this.currentPhase = 'result';
    this.sfx(settlement.outcome === 'win' ? 'win' : settlement.outcome === 'loss' ? 'lose' : 'ui');
    this.renderResult();
    this.opts.onUiSound?.();
  }

  private buildResultDetail(game: MiniGameId): string {
    switch (game) {
      case 'bowling': {
        const b = this.bowling;
        return b ? `Du ${b.playerScore} : ${b.npcScore} ${BOWLING_NPC_NAME}` : '';
      }
      case 'darts': {
        const d = this.darts;
        if (!d) return '';
        if (d.playerCheckoutDarts !== null) return `Checkout in ${d.playerCheckoutDarts} Darts`;
        return `Restpunkte: Du ${d.playerRemaining} · ${DARTS_NPC_NAME} ${d.npcRemaining}`;
      }
      case 'billiards': {
        const b = this.billiards;
        return b ? `${b.pocketedCount} von 6 Kugeln eingelocht · ${Math.max(0, b.score)} Punkte` : '';
      }
      case 'arcade': {
        const score = this.arcade?.state.score ?? 0;
        return `${score} Punkte in 60 Sekunden`;
      }
      default:
        return '';
    }
  }

  private currentScore(): number {
    switch (this.currentGame) {
      case 'bowling':
        return this.bowling?.playerScore ?? 0;
      case 'darts':
        return this.darts?.playerCheckoutDarts ?? 0;
      case 'billiards':
        return this.billiards?.pocketedCount ?? 0;
      case 'arcade':
        return this.arcade?.state.score ?? 0;
      default:
        return 0;
    }
  }

  private currentTimeLeft(): number | null {
    if (this.currentPhase !== 'playing') return null;
    if (this.currentGame === 'billiards') return Math.max(0, this.billTimeLeft);
    if (this.currentGame === 'arcade') return Math.max(0, this.arcade?.state.timeLeft ?? 0);
    return null;
  }

  private currentMessage(): string {
    switch (this.currentGame) {
      case 'bowling':
        return this.bowlMsg;
      case 'darts':
        return this.dartMsg;
      case 'billiards':
        return this.billMsg;
      case 'arcade':
        return this.arcMsg;
      default:
        return this.message;
    }
  }

  // ------------------------------------------------------------ Intro / Ergebnis / Spiel-DOM

  private setPhaseAttr(phase: Phase): void {
    if (!this.overlayEl) return;
    this.overlayEl.dataset.wgMgPhase = phase;
    this.overlayEl.dataset.wgMinigame = this.currentGame ?? '';
  }

  private renderIntro(): void {
    const game = this.currentGame;
    const def = this.def();
    const content = this.contentEl;
    if (!game || !def || !content) return;
    this.setPhaseAttr('intro');
    content.replaceChildren();
    this.canvas = null;
    this.hudScoreEl = null;
    this.hudTimeEl = null;
    this.hudMsgEl = null;

    const panel = el('div', 'wg-mg-panel wg-mg-panel--intro');
    panel.style.setProperty('--mg-accent', def.color);
    panel.appendChild(el('span', 'wg-mg-kicker', `Freizeit · ${def.district}`));
    panel.appendChild(el('h2', 'wg-mg-title', def.title));
    panel.appendChild(el('p', 'wg-mg-tagline', def.tagline));

    const recordRow = el('div', 'wg-mg-record-row');
    recordRow.appendChild(el('span', 'wg-mg-record-label', def.recordLabel));
    const recordValue = this.opts.save.state.minigames.records[game] ?? 0;
    recordRow.appendChild(el('strong', 'wg-mg-record', formatMinigameRecord(game, recordValue)));
    panel.appendChild(recordRow);

    const rules = el('ul', 'wg-mg-rules');
    for (const rule of def.rules) rules.appendChild(el('li', undefined, rule));
    panel.appendChild(rules);

    const controls = el('div', 'wg-mg-controls-info');
    controls.appendChild(el('p', undefined, `PC: ${def.controlsPc}`));
    controls.appendChild(el('p', undefined, `Handy: ${def.controlsTouch}`));
    panel.appendChild(controls);

    if (game === 'arcade') panel.appendChild(this.buildHighscoreList());

    const cash = Math.round(this.opts.getCash());
    panel.appendChild(el('p', 'wg-mg-subhead', 'Einsatz wählen'));
    const stakes = el('div', 'wg-mg-stakes');
    for (const stake of def.stakeOptions) {
      const btn = el('button', `wg-mg-stake${stake === this.selectedStake ? ' is-selected' : ''}`, stake === 0 ? 'Gratis' : `${stake} $`);
      btn.type = 'button';
      btn.dataset.stake = String(stake);
      if (stake > cash) {
        btn.disabled = true;
        btn.title = 'Zu wenig Geld';
      }
      btn.addEventListener('click', () => {
        if (stake > this.opts.getCash()) return;
        this.selectedStake = stake;
        this.message = '';
        this.sfx('ui');
        this.opts.onUiSound?.();
        this.renderIntro();
      });
      stakes.appendChild(btn);
    }
    panel.appendChild(stakes);
    panel.appendChild(
      el(
        'p',
        'wg-mg-cash',
        `Konto: ${cash} $ · Gewinn pro Runde max. ${def.maxPayout} $, Tagesgewinn-Deckel ${def.dailyProfitCap} $`,
      ),
    );
    if (this.message) panel.appendChild(el('p', 'wg-mg-msg', this.message));

    const actions = el('div', 'wg-mg-actions');
    const start = el('button', 'wg-mg-btn wg-mg-btn--primary wg-mg-start', 'Spiel starten');
    start.type = 'button';
    start.addEventListener('click', () => {
      this.opts.onUiSound?.();
      this.startRound(this.selectedStake);
    });
    const leave = el('button', 'wg-mg-btn wg-mg-btn--ghost wg-mg-close', 'Verlassen');
    leave.type = 'button';
    leave.addEventListener('click', () => {
      this.opts.onUiSound?.();
      this.close();
    });
    actions.append(start, leave);
    panel.appendChild(actions);
    content.appendChild(panel);
  }

  private buildHighscoreList(): HTMLElement {
    const wrap = el('div', 'wg-mg-highscores');
    wrap.appendChild(el('span', 'wg-mg-subhead', 'Highscore am Automaten (Top 5)'));
    const list = this.opts.save.state.minigames.arcadeHighscores ?? [];
    if (list.length === 0) {
      wrap.appendChild(el('p', 'wg-mg-hs-empty', 'Noch kein Highscore – sei der Erste!'));
    } else {
      const ol = el('ol', 'wg-mg-hs-list');
      for (const score of list.slice(0, 5)) ol.appendChild(el('li', undefined, `${score} Pkt.`));
      wrap.appendChild(ol);
    }
    return wrap;
  }

  private renderResult(): void {
    const game = this.currentGame;
    const def = this.def();
    const content = this.contentEl;
    const settlement = this.settlement;
    if (!game || !def || !content || !settlement) return;
    this.setPhaseAttr('result');
    content.replaceChildren();
    this.canvas = null;
    this.hudScoreEl = null;
    this.hudTimeEl = null;
    this.hudMsgEl = null;

    const panel = el('div', 'wg-mg-panel wg-mg-panel--result');
    panel.style.setProperty('--mg-accent', def.color);
    panel.appendChild(el('span', 'wg-mg-kicker', `${def.venue} · Runde beendet`));
    const titleText =
      settlement.outcome === 'win' ? 'Gewonnen!' : settlement.outcome === 'draw' ? 'Unentschieden' : 'Verloren';
    panel.appendChild(el('h2', `wg-mg-title wg-mg-result-title is-${settlement.outcome}`, titleText));
    if (this.resultDetail) panel.appendChild(el('p', 'wg-mg-tagline', this.resultDetail));

    const table = el('div', 'wg-mg-result-rows');
    const addRow = (label: string, value: string, rowCls = '', valueCls = ''): void => {
      const row = el('div', `wg-mg-result-row${rowCls ? ` ${rowCls}` : ''}`);
      row.appendChild(el('span', undefined, label));
      row.appendChild(el('strong', valueCls || undefined, value));
      table.appendChild(row);
    };
    addRow('Einsatz', settlement.stake > 0 ? `${settlement.stake} $` : 'Gratis');
    const netText = settlement.net > 0 ? `+${settlement.net} $` : settlement.net < 0 ? `${settlement.net} $` : '0 $';
    addRow(
      'Gewinn / Verlust',
      netText,
      '',
      `wg-mg-net ${settlement.net > 0 ? 'is-plus' : settlement.net < 0 ? 'is-minus' : ''}`.trim(),
    );
    if (settlement.dailyCapReached) {
      addRow('Tagesdeckel', 'erreicht – Gewinn gekürzt', 'wg-mg-cap');
    }
    addRow(
      def.recordLabel,
      settlement.newRecord
        ? `${formatMinigameRecord(game, settlement.recordAfter)} · Neuer Rekord!`
        : formatMinigameRecord(game, settlement.recordAfter),
      settlement.newRecord ? 'wg-mg-new-record' : '',
    );
    addRow('Runden gespielt', `${settlement.plays} · Siege ${settlement.wins}`);
    panel.appendChild(table);

    if (game === 'arcade') panel.appendChild(this.buildHighscoreList());
    if (this.message) panel.appendChild(el('p', 'wg-mg-msg', this.message));

    const actions = el('div', 'wg-mg-actions');
    const again = el('button', 'wg-mg-btn wg-mg-btn--primary wg-mg-again', 'Nochmal spielen');
    again.type = 'button';
    again.addEventListener('click', () => {
      this.opts.onUiSound?.();
      if (this.activeStake > this.opts.getCash()) {
        this.message = `Zu wenig Geld für ${this.activeStake} $ Einsatz – wähle einen kleineren Einsatz.`;
        const msg = this.contentEl?.querySelector<HTMLElement>('.wg-mg-msg');
        if (msg) msg.textContent = this.message;
        return;
      }
      this.startRound(this.activeStake);
    });
    const leave = el('button', 'wg-mg-btn wg-mg-btn--ghost wg-mg-close', 'Verlassen');
    leave.type = 'button';
    leave.addEventListener('click', () => {
      this.opts.onUiSound?.();
      this.close();
    });
    actions.append(again, leave);
    panel.appendChild(actions);
    content.appendChild(panel);
  }

  private renderPlaying(): void {
    const game = this.currentGame;
    const def = this.def();
    const content = this.contentEl;
    if (!game || !def || !content) return;
    this.setPhaseAttr('playing');
    content.replaceChildren();
    const play = el('div', 'wg-mg-play');
    play.dataset.game = game;
    play.style.setProperty('--mg-accent', def.color);

    const top = el('div', 'wg-mg-topbar');
    top.appendChild(el('span', 'wg-mg-play-title', `${def.title}${this.activeStake > 0 ? ` · Einsatz ${this.activeStake} $` : ' · Gratis'}`));
    const abort = el('button', 'wg-mg-btn wg-mg-btn--ghost wg-mg-close wg-mg-abort', 'Abbrechen');
    abort.type = 'button';
    abort.addEventListener('click', () => {
      this.opts.onUiSound?.();
      this.close();
    });
    top.appendChild(abort);
    play.appendChild(top);

    const body = el('div', 'wg-mg-body');
    const stage = el('div', 'wg-mg-stage');
    const canvas = el('canvas', 'wg-mg-canvas');
    this.canvas = canvas;
    if (game === 'billiards') {
      canvas.addEventListener('pointerdown', this.onBillPointerDown);
      canvas.addEventListener('pointermove', this.onBillPointerMove);
      canvas.addEventListener('pointerup', this.onBillPointerUp);
      canvas.addEventListener('pointercancel', this.onBillPointerUp);
    } else if (game === 'darts') {
      canvas.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.dartThrow();
      });
    }
    stage.appendChild(canvas);

    const hud = el('div', 'wg-mg-hud');
    this.hudScoreEl = el('strong', 'wg-mg-score', '');
    this.hudTimeEl = el('span', 'wg-mg-time', '');
    this.hudMsgEl = el('span', 'wg-mg-msg wg-mg-msg--hud', '');
    hud.append(this.hudScoreEl, this.hudTimeEl, this.hudMsgEl);
    stage.appendChild(hud);
    body.appendChild(stage);

    const controls = el('div', 'wg-mg-controls');
    switch (game) {
      case 'bowling':
        controls.appendChild(this.buildBowlingControls());
        break;
      case 'darts':
        controls.appendChild(this.buildDartsControls());
        break;
      case 'billiards':
        controls.appendChild(this.buildBilliardsControls());
        break;
      case 'arcade':
        controls.appendChild(this.buildArcadeControls());
        break;
    }
    body.appendChild(controls);
    play.appendChild(body);
    content.appendChild(play);
    this.syncBowlingInputs();
    this.drawFrame();
  }

  private buildBowlingControls(): HTMLElement {
    const wrap = el('div', 'wg-mg-control-grid');
    const aimRow = el('label', 'wg-mg-slider-row');
    aimRow.appendChild(el('span', undefined, 'Ziel'));
    const aim = el('input', 'wg-mg-slider wg-mg-aim');
    aim.type = 'range';
    aim.min = '-1';
    aim.max = '1';
    aim.step = '0.05';
    aim.value = String(this.bowlAim);
    aim.addEventListener('input', () => {
      this.bowlAim = clamp(Number(aim.value), -1, 1);
    });
    aimRow.appendChild(aim);
    const spinRow = el('label', 'wg-mg-slider-row');
    spinRow.appendChild(el('span', undefined, 'Spin'));
    const spin = el('input', 'wg-mg-slider wg-mg-spin');
    spin.type = 'range';
    spin.min = '-1';
    spin.max = '1';
    spin.step = '0.05';
    spin.value = String(this.bowlSpin);
    spin.addEventListener('input', () => {
      this.bowlSpin = clamp(Number(spin.value), -1, 1);
    });
    spinRow.appendChild(spin);
    const action = el('button', 'wg-mg-btn wg-mg-btn--primary wg-mg-action', 'WURF (Leertaste)');
    action.type = 'button';
    action.addEventListener('click', () => this.bowlThrow());
    wrap.append(aimRow, spinRow, action);
    wrap.appendChild(el('p', 'wg-mg-hint', 'Kraftbalken läuft – im grünen Bereich stoppen.'));
    return wrap;
  }

  private buildDartsControls(): HTMLElement {
    const wrap = el('div', 'wg-mg-control-grid');
    wrap.appendChild(el('p', 'wg-mg-hint', '3 Darts pro Aufnahme · exakt 0 = Checkout.'));
    const action = el('button', 'wg-mg-btn wg-mg-btn--primary wg-mg-action', 'WERFEN (Leertaste)');
    action.type = 'button';
    action.addEventListener('click', () => this.dartThrow());
    wrap.appendChild(action);
    return wrap;
  }

  private buildBilliardsControls(): HTMLElement {
    const wrap = el('div', 'wg-mg-control-grid');
    wrap.appendChild(el('p', 'wg-mg-hint', 'Auf dem Tisch ziehen (Richtung/Kraft) und loslassen. PC: ←/→ zielen, Leertaste halten & loslassen.'));
    const action = el('button', 'wg-mg-btn wg-mg-btn--primary wg-mg-action', 'SCHUSS');
    action.type = 'button';
    action.addEventListener('click', () => {
      this.billiardShoot(this.billAngle, Math.max(0.35, this.billPower));
    });
    wrap.appendChild(action);
    return wrap;
  }

  private buildArcadeControls(): HTMLElement {
    const wrap = el('div', 'wg-mg-arcade-pad');
    const holdButton = (cls: string, text: string, key: 'left' | 'right' | 'fire', extra = ''): HTMLButtonElement => {
      const btn = el('button', `wg-mg-btn wg-mg-hold ${cls}${extra ? ` ${extra}` : ''}`, text);
      btn.type = 'button';
      const down = (event: PointerEvent): void => {
        event.preventDefault();
        this.arcTouch[key] = true;
        this.sfx('ui');
        try {
          btn.setPointerCapture(event.pointerId);
        } catch {
          // optional
        }
      };
      const up = (): void => {
        this.arcTouch[key] = false;
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
      btn.addEventListener('contextmenu', (event) => event.preventDefault());
      return btn;
    };
    wrap.appendChild(holdButton('wg-mg-left', '◀', 'left'));
    wrap.appendChild(holdButton('wg-mg-fire', 'FEUER', 'fire'));
    wrap.appendChild(holdButton('wg-mg-right', '▶', 'right'));
    return wrap;
  }

  // ------------------------------------------------------------ Bowling

  private syncBowlingInputs(): void {
    const root = this.contentEl;
    if (!root) return;
    const aim = root.querySelector<HTMLInputElement>('.wg-mg-aim');
    if (aim) aim.value = String(Math.round(this.bowlAim * 20) / 20);
    const spin = root.querySelector<HTMLInputElement>('.wg-mg-spin');
    if (spin) spin.value = String(Math.round(this.bowlSpin * 20) / 20);
  }

  private bowlThrow(): boolean {
    const game = this.bowling;
    if (this.currentPhase !== 'playing' || !game || game.phase !== 'player' || this.bowlAnim) return false;
    const power = clamp(this.bowlPower, 0.08, 1);
    const aim = clamp(this.bowlAim, -1, 1);
    const res = game.throwBall({ aim, power, spin: clamp(this.bowlSpin, -1, 1) });
    this.bowlAnim = {
      t: 0,
      duration: 0.95,
      knocked: res.knocked,
      pinsBefore: res.pinsBefore,
      pinsAfter: res.pinsAfter,
      aim,
    };
    this.bowlNpcDelay = -1;
    this.bowlMsg = res.strike
      ? 'STRIKE! Alle 10 Pins!'
      : res.spare
        ? 'SPARE! Guter Wurf!'
        : res.knocked > 0
          ? `${res.knocked} Pin${res.knocked === 1 ? '' : 's'} getroffen.`
          : 'Daneben – kein Pin!';
    this.sfx(res.knocked > 0 ? 'pin' : 'throw');
    return true;
  }

  private updateBowling(step: number): void {
    const game = this.bowling;
    if (!game) return;
    this.bowlPower += this.bowlPowerDir * step * 0.95;
    if (this.bowlPower >= 1) {
      this.bowlPower = 1;
      this.bowlPowerDir = -1;
    } else if (this.bowlPower <= 0.06) {
      this.bowlPower = 0.06;
      this.bowlPowerDir = 1;
    }
    if (this.bowlNpcTimer > 0) this.bowlNpcTimer = Math.max(0, this.bowlNpcTimer - step);

    if (this.bowlAnim) {
      this.bowlAnim.t += step;
      if (this.bowlAnim.t >= this.bowlAnim.duration) {
        this.bowlAnim = null;
        if (game.phase === 'npc') {
          this.bowlNpcDelay = 0.6;
          this.bowlMsg = `${BOWLING_NPC_NAME} ist dran …`;
        } else if (game.phase === 'finished') {
          this.finishBowling();
        } else {
          this.bowlMsg = `Frame ${Math.min(BOWLING_FRAMES, game.frameIndex + 1)}/${BOWLING_FRAMES}: nächster Wurf.`;
        }
      }
      return;
    }
    if (game.phase === 'npc') {
      if (this.bowlNpcDelay < 0) this.bowlNpcDelay = 0.6;
      this.bowlNpcDelay -= step;
      if (this.bowlNpcDelay <= 0) {
        this.bowlNpcDelay = -1;
        const res = game.playNpcFrame();
        this.bowlNpcTimer = 1.6;
        this.bowlMsg = res.strike
          ? `${BOWLING_NPC_NAME}: STRIKE!`
          : res.spare
            ? `${BOWLING_NPC_NAME}: Spare (${res.rolls.join(' + ')})`
            : `${BOWLING_NPC_NAME} wirft ${res.rolls.join(' + ')}.`;
        this.sfx('pin');
        if ((game.phase as string) === 'finished') {
          this.finishBowling();
        } else {
          this.bowlMsg += ` Du bist dran – Frame ${Math.min(BOWLING_FRAMES, game.frameIndex + 1)}/${BOWLING_FRAMES}.`;
        }
      }
    }
  }

  private finishBowling(): void {
    const game = this.bowling;
    if (!game) return;
    const outcome: Outcome = game.winner === 'player' ? 'win' : game.winner === 'draw' ? 'draw' : 'loss';
    this.finishRound(outcome, game.playerScore);
  }

  private pinOffsets(): Array<{ dx: number; dy: number }> {
    const rows: Array<Array<[number, number]>> = [
      [[0, 0]],
      [[-0.5, 0.52], [0.5, 0.52]],
      [[-1, 1.04], [0, 1.04], [1, 1.04]],
      [[-1.5, 1.56], [-0.5, 1.56], [0.5, 1.56], [1.5, 1.56]],
    ];
    const out: Array<{ dx: number; dy: number }> = [];
    for (const row of rows) for (const [dx, dy] of row) out.push({ dx, dy });
    return out;
  }

  private drawBowling(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const game = this.bowling;
    if (!game) return;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#160b26');
    bg.addColorStop(1, '#07060f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Neon-Backwall
    ctx.fillStyle = 'rgba(255, 95, 210, 0.14)';
    ctx.fillRect(0, 0, w, h * 0.14);
    ctx.fillStyle = 'rgba(53, 215, 255, 0.16)';
    for (let i = 0; i < 7; i += 1) {
      ctx.fillRect(w * 0.1 + i * w * 0.125, h * 0.045, w * 0.06, h * 0.022);
    }

    const topY = h * 0.27;
    const botY = h * 0.93;
    const topHalf = w * 0.17;
    const botHalf = w * 0.45;
    const cx = w / 2;

    // Rinnen
    ctx.fillStyle = '#101a26';
    ctx.beginPath();
    ctx.moveTo(cx - topHalf - 16, topY);
    ctx.lineTo(cx + topHalf + 16, topY);
    ctx.lineTo(cx + botHalf + 22, botY);
    ctx.lineTo(cx - botHalf - 22, botY);
    ctx.closePath();
    ctx.fill();

    // Bahn
    const lane = ctx.createLinearGradient(0, topY, 0, botY);
    lane.addColorStop(0, '#6b4220');
    lane.addColorStop(0.45, '#b4793a');
    lane.addColorStop(1, '#d59a52');
    ctx.fillStyle = lane;
    ctx.beginPath();
    ctx.moveTo(cx - topHalf, topY);
    ctx.lineTo(cx + topHalf, topY);
    ctx.lineTo(cx + botHalf, botY);
    ctx.lineTo(cx - botHalf, botY);
    ctx.closePath();
    ctx.fill();

    // Bahn-Bretter
    ctx.strokeStyle = 'rgba(40, 20, 5, 0.22)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 9; i += 1) {
      const t = i / 9;
      ctx.beginPath();
      ctx.moveTo(cx - topHalf + 2 * topHalf * t, topY);
      ctx.lineTo(cx - botHalf + 2 * botHalf * t, botY);
      ctx.stroke();
    }
    // Pfeile
    ctx.fillStyle = 'rgba(255, 226, 160, 0.6)';
    for (let i = -3; i <= 3; i += 1) {
      const t = 0.62;
      const y = topY + (botY - topY) * t;
      const half = topHalf + (botHalf - topHalf) * t;
      const x = cx + half * (i * 0.16);
      ctx.beginPath();
      ctx.moveTo(x, y - 8);
      ctx.lineTo(x + 6, y + 6);
      ctx.lineTo(x - 6, y + 6);
      ctx.closePath();
      ctx.fill();
    }
    // Foullinie
    ctx.strokeStyle = 'rgba(255, 80, 80, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - botHalf + 6, botY - 22);
    ctx.lineTo(cx + botHalf - 6, botY - 22);
    ctx.stroke();

    // Pins
    const pinsBefore = this.bowlAnim ? this.bowlAnim.pinsBefore : game.standingPins;
    const pinsAfter = this.bowlAnim ? this.bowlAnim.pinsAfter : pinsBefore;
    const animT = this.bowlAnim ? this.bowlAnim.t / this.bowlAnim.duration : 2;
    const remaining = animT > 0.58 ? pinsAfter : pinsBefore;
    const pinScale = topHalf / 4.6;
    const spacing = pinScale * 1.15;
    const baseY = topY + 20;
    const pinR = Math.max(4, pinScale * 0.42);
    this.pinOffsets().forEach((pin, index) => {
      const px = cx + pin.dx * spacing;
      const py = baseY + pin.dy * spacing * 0.86;
      const standing = index < remaining;
      if (standing) {
        ctx.fillStyle = '#f6f3ea';
        ctx.beginPath();
        ctx.ellipse(px, py, pinR * 0.72, pinR * 1.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py - pinR * 1.25, pinR * 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e23b4e';
        ctx.fillRect(px - pinR * 0.7, py - pinR * 0.55, pinR * 1.4, Math.max(1.5, pinR * 0.34));
      } else {
        ctx.fillStyle = 'rgba(190, 186, 176, 0.55)';
        ctx.save();
        ctx.translate(px + pinR * 0.4, py + pinR * 0.3);
        ctx.rotate(1.1 + (index % 3) * 0.4);
        ctx.beginPath();
        ctx.ellipse(0, 0, pinR * 1.25, pinR * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    });

    // Kugel
    const ballR = Math.max(8, w * 0.034);
    if (this.bowlAnim) {
      const t = easeOut(this.bowlAnim.t / this.bowlAnim.duration);
      const y = botY - 14 - (botY - 14 - (topY + 34)) * t;
      const half = botHalf + (topHalf - botHalf) * t;
      const x = cx + this.bowlAnim.aim * half * 0.62;
      this.drawBowlingBall(ctx, x, y, ballR * (1 - t * 0.35));
    } else {
      const x = cx + this.bowlAim * botHalf * 0.62;
      this.drawBowlingBall(ctx, x, botY - 12, ballR);
      // Ziellinie
      ctx.strokeStyle = 'rgba(53, 215, 255, 0.5)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, botY - 20);
      ctx.lineTo(cx + this.bowlAim * topHalf * 0.62, topY + 26);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Kraftbalken
    const barW = Math.max(14, w * 0.03);
    const barX = w - barW - 14;
    const barY = h * 0.32;
    const barH = h * 0.42;
    ctx.fillStyle = 'rgba(8, 10, 20, 0.7)';
    ctx.fillRect(barX, barY, barW, barH);
    const fillH = barH * clamp(this.bowlPower, 0, 1);
    const inSweet = this.bowlPower >= 0.65 && this.bowlPower <= 0.95;
    const gradBar = ctx.createLinearGradient(0, barY + barH, 0, barY);
    gradBar.addColorStop(0, '#35d7ff');
    gradBar.addColorStop(0.65, '#7dffb2');
    gradBar.addColorStop(0.95, '#ffd23f');
    gradBar.addColorStop(1, '#ff5a5f');
    ctx.fillStyle = gradBar;
    ctx.fillRect(barX + 2, barY + barH - fillH, barW - 4, fillH);
    ctx.strokeStyle = inSweet ? '#7dffb2' : 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(barX + 1, barY + 1, barW - 2, barH - 2);
    // Sweetspot-Markierung
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.moveTo(barX - 4, barY + barH * (1 - 0.65));
    ctx.lineTo(barX + barW + 4, barY + barH * (1 - 0.65));
    ctx.moveTo(barX - 4, barY + barH * (1 - 0.95));
    ctx.lineTo(barX + barW + 4, barY + barH * (1 - 0.95));
    ctx.stroke();
  }

  private drawBowlingBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const grad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.15, x, y, r);
    grad.addColorStop(0, '#8f6bff');
    grad.addColorStop(0.55, '#3d238f');
    grad.addColorStop(1, '#160c3d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(10, 6, 26, 0.85)';
    for (const [ox, oy] of [[-0.3, -0.25], [0.05, -0.4], [0.28, -0.12]] as const) {
      ctx.beginPath();
      ctx.arc(x + ox * r, y + oy * r, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ------------------------------------------------------------ Darts

  private dartCrosshair(): { x: number; y: number } {
    const t = this.dartTime;
    return { x: 0.58 * Math.sin(t * 3.1), y: 0.58 * Math.sin(t * 2.3 + 0.9) };
  }

  private dartThrow(): boolean {
    const game = this.darts;
    if (this.currentPhase !== 'playing' || !game || game.phase !== 'player' || this.dartCooldown > 0) return false;
    const pos = this.dartCrosshair();
    const res = game.throwDart(pos.x, pos.y);
    this.dartMsg = game.message;
    this.dartFlashes.push({ x: pos.x, y: pos.y, label: res.hit.label, t: 0 });
    if (this.dartFlashes.length > 8) this.dartFlashes.shift();
    this.dartCooldown = 0.35;
    this.sfx('dart');
    if (res.phase === 'npc') {
      this.dartNpcPending = true;
      this.dartNpcDelay = 0.85;
    } else if (res.phase === 'finished') {
      this.finishDarts();
    }
    return true;
  }

  private updateDarts(step: number): void {
    const game = this.darts;
    if (!game) return;
    this.dartTime += step;
    if (this.dartCooldown > 0) this.dartCooldown = Math.max(0, this.dartCooldown - step);
    for (const flash of this.dartFlashes) flash.t += step;
    this.dartFlashes = this.dartFlashes.filter((flash) => flash.t < 1.4);
    if (game.phase === 'npc' && this.dartNpcPending) {
      this.dartNpcDelay -= step;
      if (this.dartNpcDelay <= 0) {
        this.dartNpcPending = false;
        const hits = game.playNpcTurn();
        this.dartMsg = game.message || `${DARTS_NPC_NAME}: ${hits.map((h) => h.label).join(' · ')}`;
        this.sfx('dart');
        this.dartCooldown = 0.35;
        if ((game.phase as string) === 'finished') this.finishDarts();
      }
    }
  }

  private finishDarts(): void {
    const game = this.darts;
    if (!game) return;
    const outcome: Outcome = game.winner === 'player' ? 'win' : game.winner === 'draw' ? 'draw' : 'loss';
    this.finishDartsWith(outcome);
  }

  private finishDartsWith(outcome: Outcome): void {
    const game = this.darts;
    if (!game) return;
    this.finishRound(outcome, game.playerCheckoutDarts ?? 0);
  }

  private drawDarts(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const game = this.darts;
    if (!game) return;
    const bg = ctx.createRadialGradient(w / 2, h * 0.5, 20, w / 2, h * 0.5, Math.max(w, h) * 0.75);
    bg.addColorStop(0, '#2a1420');
    bg.addColorStop(1, '#0a0710');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h * 0.53;
    const R = Math.min(w * 0.4, h * 0.37);

    // Außenring (schwarz)
    ctx.fillStyle = '#0c0a0e';
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a3346';
    ctx.lineWidth = Math.max(2, R * 0.015);
    ctx.stroke();

    const sector = (Math.PI * 2) / 20;
    const wedge = (r0: number, r1: number, a1: number, a2: number, color: string): void => {
      ctx.beginPath();
      ctx.arc(cx, cy, R * r1, a1, a2);
      ctx.arc(cx, cy, R * r0, a2, a1, true);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };
    const dark = '#17120f';
    const cream = '#efe6d2';
    const red = '#d7263d';
    const green = '#2f9a5a';
    for (let i = 0; i < 20; i += 1) {
      const a1 = (i - 0.5) * sector - Math.PI / 2;
      const a2 = (i + 0.5) * sector - Math.PI / 2;
      const base = i % 2 === 0 ? dark : cream;
      wedge(0.094, 0.55, a1, a2, base);
      wedge(0.63, 0.9, a1, a2, base);
      wedge(0.55, 0.63, a1, a2, i % 2 === 0 ? red : green);
      wedge(0.9, 1.0, a1, a2, i % 2 === 0 ? red : green);
    }
    // Bull
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.094, 0, Math.PI * 2);
    ctx.fillStyle = green;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.037, 0, Math.PI * 2);
    ctx.fillStyle = red;
    ctx.fill();

    // Drahtlinien
    ctx.strokeStyle = 'rgba(210, 210, 220, 0.5)';
    ctx.lineWidth = Math.max(1, R * 0.008);
    for (const r of [0.094, 0.55, 0.63, 0.9, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, R * r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 20; i += 1) {
      const a = (i + 0.5) * sector - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * R * 0.094, cy + Math.sin(a) * R * 0.094);
      ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      ctx.stroke();
    }

    // Zahlen
    ctx.fillStyle = '#f7f0dc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.max(9, R * 0.115)}px "Segoe UI", system-ui, sans-serif`;
    for (let i = 0; i < 20; i += 1) {
      const a = i * sector - Math.PI / 2;
      const nx = cx + Math.cos(a) * R * 1.085;
      const ny = cy + Math.sin(a) * R * 1.085;
      ctx.fillText(String(DARTS_NUMBERS[i]), nx, ny);
    }

    // Treffer-Markierungen
    for (const flash of this.dartFlashes) {
      const alpha = clamp(1 - flash.t / 1.4, 0, 1);
      const fx = cx + flash.x * R;
      const fy = cy - flash.y * R;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.arc(fx, fy, Math.max(4, R * 0.045), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1a1408';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff6d8';
      ctx.font = `800 ${Math.max(10, R * 0.1)}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillText(flash.label, fx, fy - R * 0.12);
      ctx.globalAlpha = 1;
    }

    // Fadenkreuz
    if (game.phase === 'player') {
      const pos = this.dartCrosshair();
      const fx = cx + pos.x * R;
      const fy = cy - pos.y * R;
      ctx.globalAlpha = this.dartCooldown > 0 ? 0.4 : 1;
      ctx.strokeStyle = '#35d7ff';
      ctx.lineWidth = Math.max(1.5, R * 0.018);
      ctx.beginPath();
      ctx.arc(fx, fy, R * 0.085, 0, Math.PI * 2);
      ctx.moveTo(fx - R * 0.15, fy);
      ctx.lineTo(fx + R * 0.15, fy);
      ctx.moveTo(fx, fy - R * 0.15);
      ctx.lineTo(fx, fy + R * 0.15);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------ Billard

  private billiardShoot(angle: number, power: number): boolean {
    const state = this.billiards;
    if (this.currentPhase !== 'playing' || !state || state.shotActive || this.billTimeLeft <= 0) return false;
    const ok = aimCue(state, angle, clamp(power, 0.1, 1));
    if (ok) {
      this.billMsg = '';
      this.sfx('click');
    }
    return ok;
  }

  private updateBilliards(step: number): void {
    const state = this.billiards;
    if (!state) return;
    this.billTimeLeft = Math.max(0, this.billTimeLeft - step);
    if (state.shotActive) {
      let remaining = step;
      let guard = 0;
      while (remaining > 1e-6 && state.shotActive && guard < 6) {
        guard += 1;
        const chunk = Math.min(0.05, remaining);
        const events = stepBilliards(state, chunk);
        remaining -= chunk;
        if (events.pocketed.length > 0) {
          this.billMsg = `Kugel ${events.pocketed.join(', ')} eingelocht! +${events.pocketed.length * 10} Punkte`;
          this.sfx('pocket');
        }
        if (events.scratch) {
          this.billMsg = 'Weiße Kugel eingelocht (−5 Punkte) – sie ist zurück.';
          this.sfx('throw');
        }
        if (events.stopped) {
          if (!allBallsStopped(state)) break;
        }
      }
    }
    if (this.billCharging) {
      this.billCharge = Math.min(1, this.billCharge + step * 1.35);
      this.billPower = this.billCharge;
    }
    if (this.billTimeLeft <= 0 || state.pocketedCount >= 6) {
      this.finishBilliards();
    }
  }

  private finishBilliards(): void {
    const state = this.billiards;
    if (!state) return;
    const score = Math.max(0, state.score);
    const outcome: Outcome = score >= 40 ? 'win' : score >= 10 ? 'draw' : 'loss';
    this.finishRound(outcome, state.pocketedCount);
  }

  private billiardPointerPos(event: PointerEvent): { tx: number; ty: number; onTable: boolean } | null {
    const canvas = this.canvas;
    const layout = this.billLayout;
    if (!canvas || !layout) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const tx = ((sx - layout.px) / layout.playW) * BILLIARDS_TABLE.width;
    const ty = ((sy - layout.py) / layout.playH) * BILLIARDS_TABLE.height;
    const onTable = tx >= -0.08 && tx <= BILLIARDS_TABLE.width + 0.08 && ty >= -0.08 && ty <= BILLIARDS_TABLE.height + 0.08;
    return { tx, ty, onTable };
  }

  private onBillPointerDown = (event: PointerEvent): void => {
    const state = this.billiards;
    const canvas = this.canvas;
    if (this.currentPhase !== 'playing' || this.currentGame !== 'billiards' || !state || !canvas) return;
    if (state.shotActive || this.billTimeLeft <= 0 || this.billDrag) return;
    const pos = this.billiardPointerPos(event);
    if (!pos) return;
    event.preventDefault();
    const cue = state.balls.find((ball) => ball.id === 'cue');
    let angle = this.billAngle;
    if (cue && Math.hypot(pos.tx - cue.x, pos.ty - cue.y) > 0.03) {
      angle = Math.atan2(pos.ty - cue.y, pos.tx - cue.x);
    }
    this.billAngle = angle;
    this.billPower = 0.25;
    this.billDrag = { pointerId: event.pointerId, sx: event.clientX, sy: event.clientY, angle, power: 0.25 };
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // optional
    }
  };

  private onBillPointerMove = (event: PointerEvent): void => {
    const drag = this.billDrag;
    const state = this.billiards;
    if (!drag || drag.pointerId !== event.pointerId || !state) return;
    event.preventDefault();
    const pos = this.billiardPointerPos(event);
    const cue = state.balls.find((ball) => ball.id === 'cue');
    if (cue && pos && pos.onTable && Math.hypot(pos.tx - cue.x, pos.ty - cue.y) > 0.03) {
      drag.angle = Math.atan2(pos.ty - cue.y, pos.tx - cue.x);
      this.billAngle = drag.angle;
    }
    const dist = Math.hypot(event.clientX - drag.sx, event.clientY - drag.sy);
    drag.power = clamp(0.15 + dist / 180, 0.15, 1);
    this.billPower = drag.power;
  };

  private onBillPointerUp = (event: PointerEvent): void => {
    const drag = this.billDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this.billDrag = null;
    if (this.currentPhase !== 'playing' || this.currentGame !== 'billiards') return;
    event.preventDefault();
    this.billiardShoot(drag.angle, drag.power);
  };

  private drawBilliards(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const state = this.billiards;
    if (!state) return;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#101a16');
    bg.addColorStop(1, '#070b09');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const pad = Math.max(8, Math.min(w, h) * 0.03);
    const areaW = w - pad * 2;
    const areaH = h - pad * 2;
    const ratio = BILLIARDS_TABLE.width / BILLIARDS_TABLE.height;
    let tw = areaW;
    let th = tw / ratio;
    if (th > areaH) {
      th = areaH;
      tw = th * ratio;
    }
    const ox = (w - tw) / 2;
    const oy = (h - th) / 2;
    const rail = Math.max(10, Math.min(tw, th) * 0.085);
    const px = ox + rail;
    const py = oy + rail;
    const playW = tw - rail * 2;
    const playH = th - rail * 2;
    this.billLayout = { px, py, playW, playH };
    const mapX = (x: number): number => px + (x / BILLIARDS_TABLE.width) * playW;
    const mapY = (y: number): number => py + (y / BILLIARDS_TABLE.height) * playH;
    const scale = playW / BILLIARDS_TABLE.width;

    // Holzrahmen
    ctx.fillStyle = '#4a2c16';
    ctx.beginPath();
    ctx.roundRect(ox, oy, tw, th, rail * 0.6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 200, 120, 0.18)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Filz
    const felt = ctx.createLinearGradient(0, py, 0, py + playH);
    felt.addColorStop(0, '#187a4c');
    felt.addColorStop(1, '#0f5a37');
    ctx.fillStyle = felt;
    ctx.fillRect(px, py, playW, playH);

    // Taschen
    const pocketR = (BILLIARDS_TABLE.pocketRadius / BILLIARDS_TABLE.width) * playW * 1.15;
    const pockets: Array<[number, number]> = [
      [0, 0],
      [BILLIARDS_TABLE.width, 0],
      [0, BILLIARDS_TABLE.height],
      [BILLIARDS_TABLE.width, BILLIARDS_TABLE.height],
      [0, BILLIARDS_TABLE.height / 2],
      [BILLIARDS_TABLE.width, BILLIARDS_TABLE.height / 2],
    ];
    for (const [pkx, pky] of pockets) {
      ctx.fillStyle = '#060707';
      ctx.beginPath();
      ctx.arc(mapX(pkx), mapY(pky), pocketR, 0, Math.PI * 2);
      ctx.fill();
    }

    const cue = state.balls.find((ball) => ball.id === 'cue');
    // Zielhilfe
    if (cue && !cue.pocketed && !state.shotActive && this.currentPhase === 'playing') {
      const angle = this.billDrag ? this.billDrag.angle : this.billAngle;
      const power = this.billDrag ? this.billDrag.power : this.billPower;
      const cxp = mapX(cue.x);
      const cyp = mapY(cue.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cxp, cyp);
      ctx.lineTo(cxp + Math.cos(angle) * playW * 0.42, cyp + Math.sin(angle) * playW * 0.42);
      ctx.stroke();
      ctx.setLineDash([]);
      // Queue
      ctx.strokeStyle = '#d9a45a';
      ctx.lineWidth = Math.max(3, scale * 0.012);
      const back = scale * (0.1 + power * 0.18);
      ctx.beginPath();
      ctx.moveTo(cxp - Math.cos(angle) * (scale * 0.05 + back), cyp - Math.sin(angle) * (scale * 0.05 + back));
      ctx.lineTo(cxp - Math.cos(angle) * (scale * 0.006 + back), cyp - Math.sin(angle) * (scale * 0.006 + back));
      ctx.stroke();
      ctx.restore();
      // Kraftbalken unten links
      const bw = Math.min(160, playW * 0.3);
      const bh = Math.max(8, scale * 0.022);
      const bx = px + 8;
      const by = py + playH - bh - 8;
      ctx.fillStyle = 'rgba(6, 10, 8, 0.7)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = power > 0.75 ? '#ff5a5f' : '#7dffb2';
      ctx.fillRect(bx + 1, by + 1, (bw - 2) * clamp(power, 0, 1), bh - 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);
    }

    // Kugeln
    const ballR = Math.max(5, (BILLIARDS_TABLE.ballRadius / BILLIARDS_TABLE.width) * playW * 1.08);
    for (const ball of state.balls) {
      if (ball.pocketed) continue;
      const bx = mapX(ball.x);
      const by = mapY(ball.y);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.arc(bx + 2, by + 3, ballR, 0, Math.PI * 2);
      ctx.fill();
      const grad = ctx.createRadialGradient(bx - ballR * 0.35, by - ballR * 0.35, ballR * 0.12, bx, by, ballR);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, ball.color);
      grad.addColorStop(1, ball.color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bx, by, ballR, 0, Math.PI * 2);
      ctx.fill();
      if (ball.id !== 'cue') {
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.arc(bx, by, ballR * 0.52, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#14161a';
        ctx.font = `800 ${Math.max(6, ballR * 0.85)}px "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ball.id, bx, by + 0.5);
      }
    }
  }

  // ------------------------------------------------------------ Arcade

  private updateArcade(step: number): void {
    const game = this.arcade;
    if (!game) return;
    const prevScore = game.state.score;
    if (this.arcDebugFire > 0) this.arcDebugFire = Math.max(0, this.arcDebugFire - step);
    const move =
      (this.arcKeys.left || this.arcTouch.left ? -1 : 0) + (this.arcKeys.right || this.arcTouch.right ? 1 : 0);
    const fire = this.arcKeys.fire || this.arcTouch.fire || this.arcDebugFire > 0;
    game.update(step, { move, fire });
    const state = game.state;
    if (state.score > prevScore) {
      this.sfx('hit');
      this.arcMsg = `Treffer! ${state.score} Punkte`;
    }
    if (state.finished) this.finishArcade();
  }

  private finishArcade(): void {
    const game = this.arcade;
    if (!game) return;
    const score = game.state.score;
    const outcome: Outcome = score >= 300 ? 'win' : score >= 120 ? 'draw' : 'loss';
    this.finishRound(outcome, score);
  }

  private drawArcade(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const game = this.arcade;
    if (!game) return;
    const state = game.state;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#050818');
    bg.addColorStop(1, '#0d0620');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Sterne (deterministisch, dezentes Funkeln)
    for (let i = 0; i < 46; i += 1) {
      const sx = ((i * 73 + 17) % 100) / 100;
      const sy = ((i * 37 + 11) % 100) / 100;
      const tw = 0.35 + 0.35 * Math.sin(this.elapsed * (1.2 + (i % 5) * 0.35) + i);
      ctx.fillStyle = `rgba(190, 220, 255, ${tw.toFixed(3)})`;
      ctx.fillRect(sx * w, sy * h, 2, 2);
    }

    const padX = w * 0.045;
    const padY = h * 0.06;
    const innerW = w - padX * 2;
    const innerH = h - padY * 2;
    const mx = (gx: number): number => padX + (gx / 100) * innerW;
    const my = (gy: number): number => padY + (gy / 100) * innerH;
    const unit = innerW / 100;

    // Spielfeldrahmen
    ctx.strokeStyle = 'rgba(53, 215, 255, 0.3)';
    ctx.lineWidth = 2;
    ctx.strokeRect(padX, padY, innerW, innerH);

    // Schüsse
    ctx.strokeStyle = '#7dffb2';
    ctx.lineWidth = Math.max(2, unit * 0.7);
    for (const bullet of state.bullets) {
      const bx = mx(bullet.x);
      const by = my(bullet.y);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx, by + unit * 3);
      ctx.stroke();
    }

    // Gegner
    for (const enemy of state.enemies) {
      const ex = mx(enemy.x);
      const ey = my(enemy.y);
      const er = enemy.radius * unit;
      if (enemy.kind === 'ufo') {
        // Ufo: Untertasse + Kuppel + Lichter
        ctx.fillStyle = '#8a93b8';
        ctx.beginPath();
        ctx.ellipse(ex, ey, er * 1.25, er * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        const dome = ctx.createLinearGradient(ex, ey - er, ex, ey);
        dome.addColorStop(0, '#b9f6ff');
        dome.addColorStop(1, '#35a7d7');
        ctx.fillStyle = dome;
        ctx.beginPath();
        ctx.arc(ex, ey - er * 0.12, er * 0.66, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#ffd23f';
        for (let i = -2; i <= 2; i += 1) {
          ctx.beginPath();
          ctx.arc(ex + i * er * 0.45, ey + er * 0.1, er * 0.1, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Asteroid: unregelmäßiges Polygon
        ctx.fillStyle = '#8d7a66';
        ctx.beginPath();
        const points = 9;
        for (let i = 0; i < points; i += 1) {
          const a = (i / points) * Math.PI * 2 + enemy.id * 0.7;
          const rr = er * (0.78 + 0.3 * Math.abs(Math.sin(i * 2.7 + enemy.id)));
          const ax = ex + Math.cos(a) * rr;
          const ay = ey + Math.sin(a) * rr;
          if (i === 0) ctx.moveTo(ax, ay);
          else ctx.lineTo(ax, ay);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(50, 38, 30, 0.6)';
        ctx.beginPath();
        ctx.arc(ex - er * 0.25, ey - er * 0.15, er * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
      if (enemy.kind === 'ufo' && enemy.points >= 20) {
        ctx.fillStyle = '#ffd23f';
        ctx.font = `800 ${Math.max(8, unit * 1.6)}px "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('+20', ex, ey - er * 1.25);
      }
    }

    // Schiff
    const sx = mx(state.shipX);
    const sy = my(83);
    const sr = 3.2 * unit * 1.25;
    ctx.fillStyle = '#35d7ff';
    ctx.beginPath();
    ctx.moveTo(sx, sy - sr * 1.25);
    ctx.lineTo(sx + sr, sy + sr);
    ctx.lineTo(sx, sy + sr * 0.55);
    ctx.lineTo(sx - sr, sy + sr);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sx, sy - sr * 0.2, sr * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Feuerpause-Anzeige
    if (state.finished) {
      ctx.fillStyle = 'rgba(5, 8, 24, 0.6)';
      ctx.fillRect(0, 0, w, h);
    }
  }

  // ------------------------------------------------------------ Frame-Zeichnung & HUD

  private drawFrame(): void {
    const canvas = this.canvas;
    const game = this.currentGame;
    if (!canvas || !game || this.currentPhase !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (w < 8 || h < 8) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    switch (game) {
      case 'bowling':
        this.drawBowling(ctx, w, h);
        break;
      case 'darts':
        this.drawDarts(ctx, w, h);
        break;
      case 'billiards':
        this.drawBilliards(ctx, w, h);
        break;
      case 'arcade':
        this.drawArcade(ctx, w, h);
        break;
      default:
        break;
    }
  }

  private updateHud(): void {
    const game = this.currentGame;
    if (!game || this.currentPhase !== 'playing') return;
    let scoreText = '';
    let timeText = '';
    let msg = '';
    switch (game) {
      case 'bowling': {
        const b = this.bowling;
        if (!b) break;
        scoreText = `DU ${b.playerScore} : ${b.npcScore} ${BOWLING_NPC_NAME.toUpperCase()}`;
        timeText = `Frame ${Math.min(BOWLING_FRAMES, b.frameIndex + 1)}/${BOWLING_FRAMES}${b.phase === 'npc' ? ' · NPC' : ''}`;
        msg = this.bowlMsg;
        break;
      }
      case 'darts': {
        const d = this.darts;
        if (!d) break;
        scoreText = `DU ${d.playerRemaining} · ${d.npcRemaining} ${DARTS_NPC_NAME.toUpperCase()}`;
        timeText = `Aufnahme ${Math.min(DARTS_MAX_TURNS, d.turn + 1)}/${DARTS_MAX_TURNS} · Dart ${Math.min(3, d.dartIndex + 1)}/3`;
        msg = this.dartMsg;
        break;
      }
      case 'billiards': {
        const b = this.billiards;
        if (!b) break;
        const t = Math.max(0, Math.ceil(this.billTimeLeft));
        scoreText = `${Math.max(0, b.score)} Pkt. · ${b.pocketedCount}/6 Kugeln`;
        timeText = `⏱ ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
        msg = this.billMsg;
        break;
      }
      case 'arcade': {
        const a = this.arcade;
        if (!a) break;
        const st = a.state;
        scoreText = `${st.score} Punkte`;
        timeText = `⏱ ${Math.max(0, Math.ceil(st.timeLeft))} s`;
        msg = this.arcMsg;
        break;
      }
    }
    if (this.hudScoreEl && this.hudScoreEl.textContent !== scoreText) this.hudScoreEl.textContent = scoreText;
    if (this.hudTimeEl && this.hudTimeEl.textContent !== timeText) this.hudTimeEl.textContent = timeText;
    if (this.hudMsgEl && this.hudMsgEl.textContent !== msg) this.hudMsgEl.textContent = msg;
  }

  // ------------------------------------------------------------ Tastatur

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.isOpen) return;
    const code = event.code;
    const game = this.currentGame;
    if (code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (this.currentPhase !== 'playing' || !game) return;
    const gameKeys = new Set([
      'Space',
      'Enter',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'KeyA',
      'KeyD',
      'KeyQ',
      'KeyE',
    ]);
    if (!gameKeys.has(code)) return;
    event.stopPropagation();
    if (game === 'arcade') {
      if (code === 'ArrowLeft' || code === 'KeyA') {
        event.preventDefault();
        this.arcKeys.left = true;
        return;
      }
      if (code === 'ArrowRight' || code === 'KeyD') {
        event.preventDefault();
        this.arcKeys.right = true;
        return;
      }
      if (code === 'Space' || code === 'Enter') {
        event.preventDefault();
        this.arcKeys.fire = true;
        return;
      }
      return;
    }
    if (event.repeat) {
      if (game === 'bowling' && (code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD' || code === 'KeyQ' || code === 'KeyE')) {
        event.preventDefault();
      }
      if (game === 'billiards' && (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD')) {
        event.preventDefault();
      }
      return;
    }
    switch (game) {
      case 'bowling':
        if (code === 'ArrowLeft' || code === 'KeyA') {
          event.preventDefault();
          this.bowlAim = clamp(this.bowlAim - 0.12, -1, 1);
          this.syncBowlingInputs();
        } else if (code === 'ArrowRight' || code === 'KeyD') {
          event.preventDefault();
          this.bowlAim = clamp(this.bowlAim + 0.12, -1, 1);
          this.syncBowlingInputs();
        } else if (code === 'KeyQ') {
          event.preventDefault();
          this.bowlSpin = clamp(this.bowlSpin - 0.15, -1, 1);
          this.syncBowlingInputs();
        } else if (code === 'KeyE') {
          event.preventDefault();
          this.bowlSpin = clamp(this.bowlSpin + 0.15, -1, 1);
          this.syncBowlingInputs();
        } else if (code === 'Space' || code === 'Enter') {
          event.preventDefault();
          this.bowlThrow();
        }
        break;
      case 'darts':
        if (code === 'Space' || code === 'Enter') {
          event.preventDefault();
          this.dartThrow();
        }
        break;
      case 'billiards':
        if (code === 'ArrowLeft' || code === 'KeyA') {
          event.preventDefault();
          this.billAngle -= 0.14;
        } else if (code === 'ArrowRight' || code === 'KeyD') {
          event.preventDefault();
          this.billAngle += 0.14;
        } else if (code === 'Space') {
          event.preventDefault();
          if (!this.billiards?.shotActive && !this.billCharging) {
            this.billCharging = true;
            this.billCharge = 0.08;
          }
        }
        break;
      default:
        break;
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    if (!this.isOpen) return;
    const code = event.code;
    if (this.currentPhase === 'playing' && this.currentGame === 'arcade') {
      if (code === 'ArrowLeft' || code === 'KeyA') this.arcKeys.left = false;
      else if (code === 'ArrowRight' || code === 'KeyD') this.arcKeys.right = false;
      else if (code === 'Space' || code === 'Enter') {
        this.arcKeys.fire = false;
        event.stopPropagation();
      }
      return;
    }
    if (this.currentPhase === 'playing' && this.currentGame === 'billiards' && code === 'Space') {
      event.stopPropagation();
      if (this.billCharging) {
        this.billCharging = false;
        const power = Math.max(0.12, this.billCharge);
        this.billCharge = 0;
        this.billiardShoot(this.billAngle, power);
      }
    }
  };

  // ------------------------------------------------------------ WebAudio-Synthese

  private ensureAudio(): AudioContext | null {
    if (this.audioCtx) return this.audioCtx;
    try {
      const Ctor =
        typeof window !== 'undefined'
          ? window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          : undefined;
      if (!Ctor) return null;
      this.audioCtx = new Ctor();
    } catch {
      return null;
    }
    return this.audioCtx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    delay = 0,
    slideTo?: number,
  ): void {
    const ctx = this.ensureAudio();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    } catch {
      // Audio ist optional – Fehler ignorieren
    }
  }

  private sfx(kind: 'pin' | 'throw' | 'dart' | 'click' | 'pocket' | 'hit' | 'win' | 'lose' | 'ui'): void {
    switch (kind) {
      case 'pin':
        // Kegel-Klirren: mehrere kurze hohe Töne
        this.tone(880, 0.07, 'triangle', 0.16, 0);
        this.tone(1320, 0.09, 'triangle', 0.11, 0.035);
        this.tone(660, 0.11, 'sine', 0.1, 0.07);
        break;
      case 'throw':
        this.tone(170, 0.22, 'sawtooth', 0.04, 0, 110);
        break;
      case 'dart':
        this.tone(190, 0.08, 'square', 0.11, 0, 90);
        this.tone(70, 0.06, 'sine', 0.14, 0);
        break;
      case 'click':
        this.tone(1250, 0.03, 'square', 0.09, 0);
        this.tone(560, 0.04, 'triangle', 0.07, 0.01);
        break;
      case 'pocket':
        this.tone(520, 0.14, 'sine', 0.13, 0, 240);
        this.tone(300, 0.1, 'triangle', 0.09, 0.05);
        break;
      case 'hit':
        this.tone(760, 0.06, 'square', 0.06, 0, 1180);
        break;
      case 'win':
        this.tone(523, 0.11, 'triangle', 0.13, 0);
        this.tone(659, 0.11, 'triangle', 0.13, 0.1);
        this.tone(784, 0.11, 'triangle', 0.13, 0.2);
        this.tone(1046, 0.18, 'triangle', 0.14, 0.3);
        break;
      case 'lose':
        this.tone(330, 0.14, 'sawtooth', 0.06, 0);
        this.tone(262, 0.14, 'sawtooth', 0.06, 0.13);
        this.tone(196, 0.22, 'sawtooth', 0.06, 0.26);
        break;
      case 'ui':
        this.tone(620, 0.035, 'sine', 0.06, 0);
        break;
    }
  }
}

