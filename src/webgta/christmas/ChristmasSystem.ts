import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import { outfitById, type OutfitId } from '../player/outfits';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import type { VehicleManager } from '../vehicle/VehicleManager';
import type { World } from '../world/index';
import { ChristmasWorld } from './ChristmasWorld';
import {
  CHRISTMAS_ITEMS,
  CHRISTMAS_MARKET,
  CHRISTMAS_MISSION,
  CHRISTMAS_NPCS,
  CHRISTMAS_VILLAGE,
  COLLECT_ALL_OUTFIT,
  ITEM_PICKUP_RADIUS,
  ITEM_PICKUP_RADIUS_VEHICLE,
  MISSION_OUTFIT,
  ChristmasItemsState,
  formatMissionTime,
  npcById,
  tickChristmasMission,
  type ChristmasItemDef,
  type ChristmasMissionStop,
  type ChristmasNpcDef,
  type MissionTickState,
} from './christmasData';
import {
  ADVENT_DAYS,
  FEST_EVENT,
  FEST_EVENT_OUTFIT,
  ICE_RINK,
  MARKET_PURCHASES,
  NYE_GIFT_CASH,
  NYE_SPEECH,
  NYE_SPEECH_SECONDS,
  adventDoorState,
  adventProgress,
  claimAdventDay,
  createFestEventState,
  festEventHudText,
  festEventObjective,
  getFestivalInfo,
  isFestivalMode,
  marketPurchaseById,
  nyeCountdownLabel,
  remainingFestOrnaments,
  tickFestEvent,
  type AdventClaimResult,
  type FestEventState,
  type FestivalInfo,
  type FestivalMode,
  type MarketPurchaseDef,
} from './festivalData';
import './christmas.css';

export interface ChristmasMarker {
  x: number;
  z: number;
  color: string;
  label: string;
}

export interface ChristmasSystemOptions {
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  vehicles: VehicleManager;
  save: SaveManager;
  world: World;
  preset: GraphicsPresetName;
  enabled: boolean;
  lowQuality: boolean;
  isPaused: () => boolean;
  isInside: () => boolean;
  isBusy: () => boolean;
  isMissionActive: () => boolean;
  onDialogueBlocking: (open: boolean) => void;
  onMapMarkers: (markers: readonly ChristmasMarker[]) => void;
  onMapTarget: (x: number, z: number, active: boolean, color?: string) => void;
  onOutfitUnlocked?: (id: OutfitId) => void;
  /** Aktueller Festmodus aus den Einstellungen (Auto/Weihnachten/Silvester, ab v6.5). */
  getFestivalMode?: () => FestivalMode;
  /** Handy neu zeichnen (z. B. nach Advents-Türchen, ab v6.5). */
  onPhoneRefresh?: () => void;
}

interface DialogueState {
  npc: ChristmasNpcDef;
  lines: string[];
  index: number;
}

const NPC_TALK_RADIUS = 3.6;
const MARKET_MUSIC_RADIUS = 58;

/**
 * Weihnachts-Update (v3.6): Markt-Dialoge, Geschenke/Glöckchen einsammeln,
 * Weihnachtsmann-Lieferung mit Zeitlimit, Winter-Atmosphäre und Karten-Marker.
 * Additiv: nutzt bestehende Systeme (Save, Audio, HUD, Minimap, Fahrzeuge).
 */
export class ChristmasSystem {
  private readonly opts: ChristmasSystemOptions;
  private readonly world: ChristmasWorld;
  private readonly items = new ChristmasItemsState();

  private enabled: boolean;
  private disposed = false;
  private elapsed = 0;

  private readonly hintEl: HTMLButtonElement;
  private readonly chipEl: HTMLDivElement;
  private readonly missionEl: HTMLDivElement;
  private readonly dialogueEl: HTMLDivElement;
  private readonly dialogueNameEl: HTMLDivElement;
  private readonly dialogueRoleEl: HTMLDivElement;
  private readonly dialogueTextEl: HTMLParagraphElement;
  private readonly dialogueNextBtn: HTMLButtonElement;
  private readonly dialogueStartBtn: HTMLButtonElement;
  private readonly dialogueCloseBtn: HTMLButtonElement;
  private readonly countdownEl: HTMLDivElement;
  private readonly speechEl: HTMLDivElement;
  private readonly speechSpeakerEl: HTMLDivElement;
  private readonly speechTextEl: HTMLParagraphElement;
  private readonly speechCloseBtn: HTMLButtonElement;

  private dialogue: DialogueState | null = null;
  private nearNpc: ChristmasNpcDef | null = null;
  private lastHintText = '';
  private talkCounts = new Map<string, number>();

  private mission: MissionTickState | null = null;
  private lastMarkerKey = '';

  private musicTimer = 6;

  // Fest-Update (v6.5)
  private festivalMode: FestivalMode = 'auto';
  private festivalModeStartMs = Date.now();
  private lastFestivalInfo: FestivalInfo;
  private nearPurchase: MarketPurchaseDef | null = null;
  private nearRink = false;
  private warmthUntil = 0;
  private event: FestEventState | null = null;
  private speechIndex = 0;
  private speechRemaining = 0;
  private speechLineTimer = 0;
  private pendingNyeGiftYear = 0;
  private celebratingYear = 0;
  private lastNyePhase: FestivalInfo['nye']['phase'] = 'none';
  private fireworkSoundTimer = 0;
  private nyeBannerUntil = 0;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.dialogue) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      this.closeDialogue();
      return;
    }
    if (event.code === 'KeyE' || event.code === 'Enter' || event.code === 'Space') {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      this.advanceDialogue();
    }
  };

  constructor(options: ChristmasSystemOptions) {
    this.opts = options;
    this.enabled = options.enabled;
    this.world = new ChristmasWorld({
      parent: options.world.root,
      getGroundHeight: (x, z) => options.world.getGroundHeight(x, z),
      preset: options.preset,
      colliders: options.world.colliders,
    });
    this.world.setEnabled(this.enabled);
    this.items.syncFromSave(options.save.state.christmas.collected);
    this.world.setCollected(this.items.ids);

    // DOM: Hinweis-Button (auch für Touch), Aufgaben-Chip, Missionspanel, Dialog.
    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-christmas-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.interact();
    });
    options.root.appendChild(this.hintEl);

    this.chipEl = document.createElement('div');
    this.chipEl.className = 'wg-christmas-chip';
    options.root.appendChild(this.chipEl);

    this.missionEl = document.createElement('div');
    this.missionEl.className = 'wg-christmas-mission';
    this.missionEl.hidden = true;
    options.root.appendChild(this.missionEl);

    this.dialogueEl = document.createElement('div');
    this.dialogueEl.className = 'wg-christmas-dialogue';
    this.dialogueEl.hidden = true;
    const card = document.createElement('div');
    card.className = 'wg-christmas-dialogue__card';
    const head = document.createElement('div');
    head.className = 'wg-christmas-dialogue__head';
    this.dialogueNameEl = document.createElement('div');
    this.dialogueNameEl.className = 'wg-christmas-dialogue__name';
    this.dialogueRoleEl = document.createElement('div');
    this.dialogueRoleEl.className = 'wg-christmas-dialogue__role';
    head.append(this.dialogueNameEl, this.dialogueRoleEl);
    this.dialogueTextEl = document.createElement('p');
    this.dialogueTextEl.className = 'wg-christmas-dialogue__text';
    const actions = document.createElement('div');
    actions.className = 'wg-christmas-dialogue__actions';
    this.dialogueStartBtn = document.createElement('button');
    this.dialogueStartBtn.type = 'button';
    this.dialogueStartBtn.className = 'wg-christmas-dialogue__btn wg-christmas-dialogue__btn--primary';
    this.dialogueStartBtn.textContent = 'Geschenke-Tour starten';
    this.dialogueStartBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const npcId = this.dialogue?.npc.id ?? 'santa';
      this.closeDialogue();
      if (npcId === FEST_EVENT.npcId) this.startEvent();
      else this.startMission();
    });
    this.dialogueNextBtn = document.createElement('button');
    this.dialogueNextBtn.type = 'button';
    this.dialogueNextBtn.className = 'wg-christmas-dialogue__btn';
    this.dialogueNextBtn.textContent = 'Weiter';
    this.dialogueNextBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.advanceDialogue();
    });
    this.dialogueCloseBtn = document.createElement('button');
    this.dialogueCloseBtn.type = 'button';
    this.dialogueCloseBtn.className = 'wg-christmas-dialogue__btn';
    this.dialogueCloseBtn.textContent = 'Schließen';
    this.dialogueCloseBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closeDialogue();
    });
    actions.append(this.dialogueStartBtn, this.dialogueNextBtn, this.dialogueCloseBtn);
    card.append(head, this.dialogueTextEl, actions);
    this.dialogueEl.appendChild(card);
    options.root.appendChild(this.dialogueEl);

    // Fest-Update (v6.5): Silvester-Countdown und Ansprache am Marktplatz.
    this.countdownEl = document.createElement('div');
    this.countdownEl.className = 'wg-festival-countdown';
    this.countdownEl.hidden = true;
    options.root.appendChild(this.countdownEl);

    this.speechEl = document.createElement('div');
    this.speechEl.className = 'wg-festival-speech';
    this.speechEl.hidden = true;
    const speechCard = document.createElement('div');
    speechCard.className = 'wg-festival-speech__card';
    const speechHead = document.createElement('div');
    speechHead.className = 'wg-festival-speech__head';
    speechHead.textContent = '🎆 Silvester in Neon Bay';
    this.speechSpeakerEl = document.createElement('div');
    this.speechSpeakerEl.className = 'wg-festival-speech__speaker';
    this.speechTextEl = document.createElement('p');
    this.speechTextEl.className = 'wg-festival-speech__text';
    this.speechCloseBtn = document.createElement('button');
    this.speechCloseBtn.type = 'button';
    this.speechCloseBtn.className = 'wg-christmas-dialogue__btn wg-christmas-dialogue__btn--primary';
    this.speechCloseBtn.textContent = 'Frohes neues Jahr!';
    this.speechCloseBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.closeSpeech();
    });
    speechCard.append(speechHead, this.speechSpeakerEl, this.speechTextEl, this.speechCloseBtn);
    this.speechEl.appendChild(speechCard);
    options.root.appendChild(this.speechEl);

    this.festivalMode = options.getFestivalMode?.() ?? 'auto';
    this.lastFestivalInfo = getFestivalInfo(Date.now(), this.festivalMode, this.festivalModeStartMs);
    window.addEventListener('keydown', this.handleKeyDown, { capture: true });
    this.emitMarkers();
    this.updateChip();
  }

  // ------------------------------------------------------------ Öffentliche API

  get isEnabled(): boolean {
    return this.enabled;
  }

  get isDialogueOpen(): boolean {
    return this.dialogue !== null;
  }

  get isMissionRunning(): boolean {
    return this.mission !== null;
  }

  setMode(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.world.setEnabled(enabled);
    if (!enabled) {
      if (this.mission) {
        this.mission = null;
        this.opts.bus.emit('onNotification', {
          text: 'Weihnachtsmodus aus – Lieferung abgebrochen.',
          tone: 'info',
          durationMs: 2400,
        });
      }
      this.closeDialogue();
      this.hideHint();
      this.missionEl.hidden = true;
      if (this.event) this.cancelEvent('Weihnachtsmodus aus – Fest-Event abgebrochen.');
      this.countdownEl.hidden = true;
      this.closeSpeech();
      this.world.setNyeCrowd(false);
    }
    this.updateChip();
    this.emitMarkers();
  }

  /** Festmodus wechseln (Auto/Weihnachten/Silvester, Testmodus in den Einstellungen). */
  setFestivalMode(mode: FestivalMode): void {
    if (!isFestivalMode(mode)) return;
    if (this.festivalMode === mode) return;
    this.festivalMode = mode;
    this.festivalModeStartMs = Date.now();
    this.lastNyePhase = 'none';
    this.celebratingYear = 0;
    this.lastFestivalInfo = getFestivalInfo(Date.now(), this.festivalMode, this.festivalModeStartMs);
    this.updateChip();
    this.emitMarkers();
    this.opts.onPhoneRefresh?.();
  }

  get currentFestivalMode(): FestivalMode {
    return this.festivalMode;
  }

  setPreset(preset: GraphicsPresetName): void {
    this.world.setPreset(preset);
  }

  /** Sync nach Laden/Neustart: Fortschritt aus dem Save übernehmen. */
  syncFromSave(): void {
    this.items.syncFromSave(this.opts.save.state.christmas.collected);
    this.world.setCollected(this.items.ids);
    this.mission = null;
    this.missionEl.hidden = true;
    if (this.event) {
      this.event = null;
      this.world.setEventOrnaments([]);
    }
    this.closeDialogue();
    this.closeSpeech();
    this.pendingNyeGiftYear = 0;
    this.lastNyePhase = 'none';
    this.updateChip();
    this.emitMarkers();
  }

  /** NPC/Stand/Bahn in Reichweite bedienen (E oder Touch-Knopf). */
  interact(): boolean {
    if (!this.enabled || this.dialogue) return false;
    const npc = this.nearNpc ?? this.findNearNpc();
    if (npc) {
      this.openDialogue(npc);
      return true;
    }
    const purchase = this.nearPurchase ?? this.findNearPurchase();
    if (purchase) return this.buyMarketItem(purchase.id);
    if (this.nearRink || this.isNearRink()) {
      this.opts.bus.emit('onNotification', {
        text: '⛸️ Du drehst eine Runde auf der Schlittschuhbahn – herrlich!',
        tone: 'success',
        durationMs: 2600,
      });
      this.playChime('hello');
      return true;
    }
    return false;
  }

  advanceDialogue(): void {
    if (!this.dialogue) return;
    const npc = this.dialogue.npc;
    if (npc.id === 'santa' && !this.mission) {
      this.closeDialogue();
      this.startMission();
      return;
    }
    if (npc.id === FEST_EVENT.npcId && !this.event) {
      this.closeDialogue();
      this.startEvent();
      return;
    }
    this.dialogue.index += 1;
    if (this.dialogue.index >= this.dialogue.lines.length) {
      this.closeDialogue();
      return;
    }
    this.renderDialogue();
  }

  closeDialogue(): void {
    if (!this.dialogue) return;
    this.dialogue = null;
    this.dialogueEl.hidden = true;
    this.opts.onDialogueBlocking(false);
  }

  /** Startet die Weihnachtsmann-Lieferung (auch per Debug/Test). */
  startMission(): boolean {
    if (!this.enabled || this.mission) return false;
    if (this.opts.isMissionActive()) {
      this.opts.bus.emit('onNotification', {
        text: 'Erst die laufende Mission beenden – dann hilft der Weihnachtsmann.',
        tone: 'info',
        durationMs: 2400,
      });
      return false;
    }
    this.mission = { stopIndex: 0, timeLeft: CHRISTMAS_MISSION.timeLimitSec };
    this.missionEl.hidden = false;
    this.updateMissionHud();
    this.emitMarkers();
    this.opts.bus.emit('onNotification', {
      text: `${CHRISTMAS_MISSION.title} gestartet – ${CHRISTMAS_MISSION.stops.length} Stationen, ${formatMissionTime(CHRISTMAS_MISSION.timeLimitSec)} Zeit!`,
      tone: 'info',
      durationMs: 3600,
    });
    this.playChime('start');
    return true;
  }

  cancelMission(reason = 'Lieferung abgebrochen.'): void {
    if (!this.mission) return;
    this.mission = null;
    this.missionEl.hidden = true;
    this.emitMarkers();
    this.opts.bus.emit('onNotification', { text: reason, tone: 'info', durationMs: 2200 });
  }

  /** Debug/Test: aktuelles Missionsziel sofort als geliefert markieren. */
  completeMissionForDebug(): boolean {
    if (!this.mission) return false;
    const remaining = CHRISTMAS_MISSION.stops.length - this.mission.stopIndex;
    if (remaining <= 0) return false;
    this.mission.stopIndex = CHRISTMAS_MISSION.stops.length;
    this.finishMission(true);
    return true;
  }

  // ------------------------------------------------------------ Fest-Update (v6.5): Event, Markt, Advent, Silvester

  getFestivalInfoNow(): FestivalInfo {
    return getFestivalInfo(Date.now(), this.festivalMode, this.festivalModeStartMs);
  }

  /** Glühwein oder Crêpe am Stand kaufen (E/AKTION oder Debug). */
  buyMarketItem(id: string): boolean {
    const def = marketPurchaseById(id);
    if (!def || !this.enabled) return false;
    const info = this.getFestivalInfoNow();
    if (!info.christmasSeason) {
      this.opts.bus.emit('onNotification', {
        text: 'Der Weihnachtsmarkt ist nur in der Weihnachtszeit geöffnet.',
        tone: 'info',
        durationMs: 2400,
      });
      return false;
    }
    const controller = this.opts.player.controller;
    if (controller.cash < def.price) {
      this.opts.bus.emit('onNotification', {
        text: `Zu wenig Geld – der ${def.label} kostet ${def.price} $ (es fehlen ${def.price - controller.cash} $).`,
        tone: 'warning',
        durationMs: 2600,
      });
      return false;
    }
    controller.addCash(-def.price);
    this.opts.save.updatePlayer({ cash: controller.cash });
    if (def.kind === 'warm') {
      this.warmthUntil = Math.max(this.warmthUntil, this.elapsed) + def.warmSec;
      controller.stamina = Math.min(100, controller.stamina + 15);
      this.opts.bus.emit('onNotification', {
        text: `☕ ${def.label} – wärmt dich ${def.warmSec} Sekunden lang!`,
        tone: 'success',
        durationMs: 2600,
      });
    } else {
      controller.heal(def.heal);
      this.opts.bus.emit('onNotification', {
        text: `🥞 ${def.label} gegessen – +${def.heal} Gesundheit!`,
        tone: 'success',
        durationMs: 2600,
      });
    }
    this.opts.save.updatePlayer({
      cash: controller.cash,
      health: controller.health,
      stamina: controller.stamina,
    });
    this.opts.bus.emit('onCashTransaction', { label: def.label, amount: -def.price, kind: 'purchase' });
    this.opts.save.save('auto');
    this.playChime('pickup');
    this.updateChip();
    return true;
  }

  /** Startet das Fest-Event „Baum schmücken“ (auch per Debug/Test). */
  startEvent(): boolean {
    if (!this.enabled || this.event) return false;
    const info = this.getFestivalInfoNow();
    if (!info.christmasSeason) {
      this.opts.bus.emit('onNotification', {
        text: 'Das Fest-Event läuft nur in der Weihnachtszeit.',
        tone: 'info',
        durationMs: 2400,
      });
      return false;
    }
    if (this.mission || this.opts.isMissionActive()) {
      this.opts.bus.emit('onNotification', {
        text: 'Erst die laufende Mission beenden – dann kann der Baum geschmückt werden.',
        tone: 'info',
        durationMs: 2600,
      });
      return false;
    }
    this.event = createFestEventState();
    this.world.setEventOrnaments(remainingFestOrnaments(this.event).map((o) => o.id));
    this.updateEventHud();
    this.emitMarkers();
    this.opts.bus.emit('onNotification', {
      text: `${FEST_EVENT.title} gestartet – 5 Kugeln rund um den Marktplatz sammeln und zum Baum bringen!`,
      tone: 'info',
      durationMs: 3600,
    });
    this.playChime('start');
    return true;
  }

  cancelEvent(reason = 'Fest-Event abgebrochen.'): void {
    if (!this.event) return;
    this.event = null;
    this.world.setEventOrnaments([]);
    this.updateEventHud();
    this.emitMarkers();
    this.opts.bus.emit('onNotification', { text: reason, tone: 'info', durationMs: 2200 });
  }

  /** Debug/Test: Fest-Event sofort erfolgreich abschließen. */
  completeEventForDebug(): boolean {
    if (!this.event) return false;
    this.finishEvent(true);
    return true;
  }

  private finishEvent(success: boolean): void {
    if (!this.event) return;
    this.event = null;
    this.world.setEventOrnaments([]);
    this.updateEventHud();
    const save = this.opts.save;
    if (success) {
      const reward = FEST_EVENT.rewardCash;
      const controller = this.opts.player.controller;
      controller.addCash(reward);
      save.updatePlayer({ cash: controller.cash });
      const festivals = save.state.festivals;
      save.updateFestivals({ eventCompleted: true, eventRuns: festivals.eventRuns + 1 });
      const unlocked = save.unlockOutfit(FEST_EVENT_OUTFIT);
      save.save('auto');
      this.opts.bus.emit('onCashTransaction', {
        label: FEST_EVENT.title,
        amount: reward,
        kind: 'reward',
      });
      this.opts.bus.emit('onNotification', {
        text: `Baum geschmückt! +${reward} $${unlocked ? ` · Outfit ${outfitById(FEST_EVENT_OUTFIT).name} freigeschaltet` : ''}`,
        tone: 'success',
        durationMs: 4200,
      });
      if (unlocked) this.opts.onOutfitUnlocked?.(FEST_EVENT_OUTFIT);
      this.playChime('complete');
    } else {
      this.opts.bus.emit('onNotification', {
        text: 'Zeit abgelaufen – der Baum bleibt ungeschmückt. Frag Mira noch einmal.',
        tone: 'warning',
        durationMs: 3200,
      });
    }
    this.updateChip();
    this.emitMarkers();
  }

  /** Advents-Türchen öffnen (aus dem Handy oder per Debug). */
  claimAdvent(day: number): AdventClaimResult {
    const save = this.opts.save;
    const result = claimAdventDay(
      save.state.festivals,
      day,
      Date.now(),
      this.festivalMode,
      this.festivalModeStartMs,
    );
    if (!result.ok) return result;
    save.updateFestivals(result.save);
    const controller = this.opts.player.controller;
    controller.addCash(result.rewardCash);
    save.updatePlayer({ cash: controller.cash });
    this.opts.bus.emit('onCashTransaction', {
      label: `Adventskalender Türchen ${day}`,
      amount: result.rewardCash,
      kind: 'reward',
    });
    let extra = '';
    if (result.specialOutfit) {
      const unlocked = save.unlockOutfit(result.specialOutfit);
      extra = ` · Outfit ${outfitById(result.specialOutfit).name}${unlocked ? ' freigeschaltet' : ''}`;
      if (unlocked) this.opts.onOutfitUnlocked?.(result.specialOutfit);
    }
    this.opts.bus.emit('onNotification', {
      text: `🎄 Türchen ${day} geöffnet: +${result.rewardCash} $${extra}`,
      tone: 'success',
      durationMs: result.specialOutfit ? 4200 : 2600,
    });
    this.playChime(result.specialOutfit ? 'complete' : 'pickup');
    save.save('auto');
    this.updateChip();
    this.emitMarkers();
    return result;
  }

  /** Debug/Test: Silvester-Feuerwerk, Ansprache und Neujahrsgeschenk sofort starten. */
  triggerNewYear(): boolean {
    if (!this.enabled) return false;
    const info = this.getFestivalInfoNow();
    const year = info.nye.year > 0 ? info.nye.year : info.clock.year + 1;
    this.startNyeCelebration(year);
    return true;
  }

  private startNyeCelebration(year: number): void {
    if (this.celebratingYear === year && this.opts.save.state.festivals.nyeYear >= year) return;
    this.celebratingYear = year;
    this.world.startFireworks();
    this.world.setNyeCrowd(true);
    this.fireworkSoundTimer = 0;
    this.showSpeech();
    this.nyeBannerUntil = Date.now() + 60000;
    this.pendingNyeGiftYear = year;
  }

  private showSpeech(): void {
    this.speechIndex = 0;
    this.speechLineTimer = 0;
    this.speechRemaining = NYE_SPEECH_SECONDS;
    this.speechEl.hidden = false;
    this.renderSpeechLine();
  }

  private renderSpeechLine(): void {
    const line = NYE_SPEECH[Math.min(this.speechIndex, NYE_SPEECH.length - 1)];
    if (!line) return;
    this.speechSpeakerEl.textContent = line.speaker;
    this.speechTextEl.textContent = line.text;
  }

  private closeSpeech(): void {
    this.speechEl.hidden = true;
    const year = this.pendingNyeGiftYear;
    this.pendingNyeGiftYear = 0;
    if (year > 0) this.grantNewYearGift(year);
  }

  private grantNewYearGift(year: number): void {
    const save = this.opts.save;
    if (save.state.festivals.nyeYear >= year) return;
    const controller = this.opts.player.controller;
    controller.addCash(NYE_GIFT_CASH);
    save.updatePlayer({ cash: controller.cash });
    save.updateFestivals({ nyeYear: year });
    save.save('auto');
    this.opts.bus.emit('onCashTransaction', {
      label: `Neujahrsgeschenk ${year}`,
      amount: NYE_GIFT_CASH,
      kind: 'reward',
    });
    this.opts.bus.emit('onNotification', {
      text: `🎆 Frohes neues Jahr ${year}! Dein Neujahrsgeschenk: +${NYE_GIFT_CASH} $`,
      tone: 'success',
      durationMs: 4200,
    });
    this.playChime('complete');
    this.updateChip();
    this.nyeBannerUntil = Date.now() + 15000;
  }

  /** Handy-App „Adventskalender“: 24 Türchen mit Belohnungen. */
  renderAdventPhone(): HTMLElement {
    const info = this.getFestivalInfoNow();
    const save = this.opts.save;
    const festivals = save.state.festivals;
    const progress = adventProgress(festivals, info);
    const wrap = document.createElement('div');
    wrap.className = 'wg-advent';
    wrap.dataset.wgAdventApp = 'true';
    const head = document.createElement('div');
    head.className = 'wg-advent__head';
    const title = document.createElement('strong');
    title.textContent = '🎄 Adventskalender';
    const counter = document.createElement('span');
    counter.textContent = `${progress.claimed}/24 geöffnet`;
    head.append(title, counter);
    wrap.appendChild(head);
    const note = document.createElement('p');
    note.className = 'wg-advent__note';
    if (info.adventUnlockedDay === 0) {
      note.textContent = 'Der Adventskalender öffnet am 1. Dezember. Tag 24 bringt ein besonderes Geschenk!';
    } else if (progress.claimed >= 24) {
      note.textContent = 'Alle 24 Türchen sind geöffnet. Frohe Weihnachten!';
    } else {
      note.textContent = `Heute sind ${info.adventUnlockedDay} Türchen offen${progress.open > 0 ? ` – ${progress.open} warten noch` : ' – alle offenen sind geöffnet'}. Verpasste Tage kannst du nachholen. Tag 24: großes Geschenk!`;
    }
    wrap.appendChild(note);
    const grid = document.createElement('div');
    grid.className = 'wg-advent__grid';
    for (const def of ADVENT_DAYS) {
      const state = adventDoorState(festivals, def.day, info);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `wg-advent__door is-${state}${def.day === 24 ? ' is-special' : ''}`;
      btn.dataset.wgAdventDay = String(def.day);
      btn.disabled = state !== 'open';
      const num = document.createElement('span');
      num.className = 'wg-advent__num';
      num.textContent = state === 'claimed' ? '✓' : String(def.day);
      const label = document.createElement('span');
      label.className = 'wg-advent__label';
      if (state === 'locked') label.textContent = 'gesperrt';
      else if (state === 'claimed') label.textContent = def.specialOutfit ? 'Geschenk abgeholt' : `${def.rewardCash} $ abgeholt`;
      else label.textContent = def.day === 24 ? `${def.rewardCash} $ + Outfit` : `${def.rewardCash} $`;
      btn.append(num, label);
      btn.title = def.title;
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const result = this.claimAdvent(def.day);
        if (result.ok) this.opts.onPhoneRefresh?.();
      });
      grid.appendChild(btn);
    }
    wrap.appendChild(grid);
    return wrap;
  }

  private isWarm(): boolean {
    return this.enabled && this.elapsed < this.warmthUntil;
  }

  private findNearPurchase(): MarketPurchaseDef | null {
    if (this.opts.isInside() || this.currentPose().inVehicle) return null;
    const pos = this.opts.player.controller.position;
    let best: MarketPurchaseDef | null = null;
    let bestDist = Infinity;
    for (const entry of MARKET_PURCHASES) {
      const d = Math.hypot(pos.x - entry.x, pos.z - entry.z);
      if (d <= entry.radius && d < bestDist) {
        best = entry;
        bestDist = d;
      }
    }
    return best;
  }

  private isNearRink(): boolean {
    if (this.opts.isInside() || this.currentPose().inVehicle) return false;
    const pos = this.opts.player.controller.position;
    const dx = (pos.x - ICE_RINK.x) / (ICE_RINK.width / 2 + 1.5);
    const dz = (pos.z - ICE_RINK.z) / (ICE_RINK.depth / 2 + 1.5);
    return dx * dx + dz * dz <= 1.15;
  }

  private updateFestivalHud(info: FestivalInfo): void {
    const now = Date.now();
    const phase = info.nye.phase;
    let text = '';
    if (phase === 'countdown') text = nyeCountdownLabel(info);
    else if (phase === 'newyear' && (this.opts.save.state.festivals.nyeYear < info.nye.year || now < this.nyeBannerUntil)) {
      text = nyeCountdownLabel(info);
    }
    if (this.world.isFireworksActive) text = text || '🎆 Feuerwerk über Neon Bay!';
    if (text) {
      this.countdownEl.textContent = text;
      this.countdownEl.hidden = false;
    } else {
      this.countdownEl.hidden = true;
    }
  }

  private updateEventHud(): void {
    if (this.event) {
      this.missionEl.hidden = false;
      this.missionEl.textContent = festEventHudText(this.event);
      this.missionEl.classList.toggle('is-urgent', this.event.timeLeft <= 30);
    } else if (this.mission) {
      this.updateMissionHud();
    } else {
      this.missionEl.hidden = true;
      this.missionEl.classList.remove('is-urgent');
    }
  }

  private playFireworkBoom(): void {
    const ctx = this.opts.audio.audioContext;
    if (!ctx || ctx.state !== 'running') return;
    const bus = this.opts.audio.sfxBusNode ?? this.opts.audio.ambienceBusNode;
    if (!bus) return;
    const now = ctx.currentTime + 0.01;
    this.playTone(ctx, bus, 95, now, 0.55, 0.16, 'sine');
    this.playTone(ctx, bus, 52, now + 0.02, 0.8, 0.2, 'triangle');
    this.playTone(ctx, bus, 1450, now + 0.03, 0.16, 0.05, 'square');
    this.playTone(ctx, bus, 980, now + 0.11, 0.2, 0.04, 'triangle');
  }

  // ------------------------------------------------------------ Pro Frame

  update(dt: number): void {
    if (this.disposed) return;
    this.elapsed += dt;
    const pose = this.currentPose();
    this.world.update(dt, this.elapsed, pose.x, pose.z, this.opts.isPaused() ? 0.4 : 0.8);
    if (!this.enabled) return;

    const paused = this.opts.isPaused();
    const inside = this.opts.isInside();
    const wantedMode = this.opts.getFestivalMode?.();
    if (wantedMode && wantedMode !== this.festivalMode) {
      this.festivalMode = wantedMode;
      this.festivalModeStartMs = Date.now();
      this.lastNyePhase = 'none';
    }
    const info = this.getFestivalInfoNow();
    this.lastFestivalInfo = info;

    // Silvester: Übergang in Mitternacht, Ansprache, Feuerwerks-Sound.
    if (!paused) {
      if (this.lastNyePhase === 'countdown' && (info.nye.phase === 'newyear' || info.nye.phase === 'midnight')) {
        this.startNyeCelebration(info.nye.year);
      } else if (info.nye.phase === 'newyear' && this.lastNyePhase !== 'newyear') {
        const festivals = this.opts.save.state.festivals;
        if (festivals.nyeYear < info.nye.year) {
          if (info.nye.elapsedSinceMidnight <= 180) this.startNyeCelebration(info.nye.year);
          else this.grantNewYearGift(info.nye.year);
        }
      }
      this.lastNyePhase = info.nye.phase;
      if (!this.speechEl.hidden) {
        this.speechRemaining -= dt;
        this.speechLineTimer += dt;
        if (this.speechLineTimer >= 3) {
          this.speechLineTimer = 0;
          this.speechIndex += 1;
          if (this.speechIndex < NYE_SPEECH.length) this.renderSpeechLine();
        }
        if (this.speechRemaining <= 0 || this.speechIndex >= NYE_SPEECH.length) this.closeSpeech();
      }
      if (this.world.isFireworksActive) {
        this.fireworkSoundTimer -= dt;
        if (this.fireworkSoundTimer <= 0) {
          this.fireworkSoundTimer = 0.5 + ((Math.floor(this.elapsed * 10) % 5) * 0.13);
          this.playFireworkBoom();
        }
      } else if (this.world.hasActiveNyeCrowd && this.speechEl.hidden && this.pendingNyeGiftYear === 0) {
        this.world.setNyeCrowd(false);
      }
    }
    this.updateFestivalHud(info);

    // Leise Weihnachtsmelodie in Marktnähe (nur wenn Audio läuft).
    if (!paused && !inside) {
      this.musicTimer -= dt;
      if (this.musicTimer <= 0 && Math.hypot(pose.x - CHRISTMAS_MARKET.x, pose.z - CHRISTMAS_MARKET.z) <= MARKET_MUSIC_RADIUS) {
        this.musicTimer = 24;
        this.playMarketMelody();
      }
    }

    if (paused || inside) {
      this.hideHint();
      return;
    }

    // Fest-Event „Baum schmücken“ (ersetzt währenddessen die Weihnachtsmann-Lieferung).
    if (this.event) {
      const result = tickFestEvent(this.event, dt, pose.x, pose.z);
      this.world.setEventOrnaments(remainingFestOrnaments(this.event).map((o) => o.id));
      if (result.result === 'picked' && result.picked) {
        const total = FEST_EVENT.ornaments.length;
        this.opts.bus.emit('onNotification', {
          text: `${result.picked.label} eingesammelt (${this.event.collected.length}/${total}) – ${festEventObjective(this.event)}!`,
          tone: 'success',
          durationMs: 2600,
        });
        this.playChime('pickup');
        this.updateEventHud();
        this.emitMarkers();
      } else if (result.result === 'allCollected') {
        this.opts.bus.emit('onNotification', {
          text: 'Alle 5 Kugeln gesammelt – jetzt zum großen Baum bringen!',
          tone: 'success',
          durationMs: 3000,
        });
        this.playChime('deliver');
        this.updateEventHud();
        this.emitMarkers();
      } else if (result.result === 'completed') {
        this.finishEvent(true);
      } else if (result.result === 'failed') {
        this.finishEvent(false);
      } else {
        this.updateEventHud();
      }
    } else if (this.mission) {
      // Mission zuerst (Zeitlimit läuft weiter, auch beim Fahren).
      this.updateMissionHud();
      const result = tickChristmasMission(this.mission, dt, pose.x, pose.z);
      if (result === 'delivered') {
        const delivered = this.mission.stopIndex;
        const next = CHRISTMAS_MISSION.stops[this.mission.stopIndex];
        this.opts.bus.emit('onNotification', {
          text: `Geschenk geliefert (${delivered}/${CHRISTMAS_MISSION.stops.length}) – weiter zu: ${next?.label ?? 'Ziel'}`,
          tone: 'success',
          durationMs: 2800,
        });
        this.playChime('deliver');
        this.updateMissionHud();
        this.emitMarkers();
      } else if (result === 'completed') {
        this.finishMission(true);
      } else if (result === 'failed') {
        this.finishMission(false);
      }
    }

    // Geschenke & Glöckchen einsammeln.
    const inVehicle = pose.inVehicle;
    const radius = inVehicle ? ITEM_PICKUP_RADIUS_VEHICLE : ITEM_PICKUP_RADIUS;
    for (const item of CHRISTMAS_ITEMS) {
      if (this.items.has(item.id)) continue;
      if (Math.hypot(pose.x - item.x, pose.z - item.z) <= radius) {
        this.collectItem(item);
        break;
      }
    }

    // NPC / Marktstand / Schlittschuhbahn in Reichweite (nur zu Fuß) + Hinweis.
    if (!this.dialogue) {
      this.nearNpc = inVehicle ? null : this.findNearNpc();
      this.nearPurchase = this.nearNpc ? null : this.findNearPurchase();
      this.nearRink = !this.nearNpc && !this.nearPurchase ? this.isNearRink() : false;
      if (this.nearNpc) {
        this.showHint(
          this.opts.isBusy()
            ? `${this.nearNpc.name} wartet …`
            : `Reden mit ${this.nearNpc.name} · [E]`,
        );
        if (!this.opts.isBusy() && this.opts.input.wasPressed('interact')) {
          this.interact();
        }
      } else if (this.nearPurchase && info.christmasSeason) {
        const entry = this.nearPurchase;
        this.showHint(
          this.opts.isBusy()
            ? `${entry.label} …`
            : `${entry.verb} (${entry.price} $) · [E]`,
        );
        if (!this.opts.isBusy() && this.opts.input.wasPressed('interact')) {
          this.interact();
        }
      } else if (this.nearRink && info.christmasSeason) {
        this.showHint('⛸️ Schlittschuhbahn · [E] Runde laufen');
        if (!this.opts.isBusy() && this.opts.input.wasPressed('interact')) {
          this.interact();
        }
      } else {
        this.hideHint();
      }
    } else {
      this.hideHint();
    }
  }

  // ------------------------------------------------------------ Intern

  private currentPose(): { x: number; z: number; inVehicle: boolean } {
    const active = this.opts.vehicles.active;
    if (active && !active.physics.destroyed) {
      return { x: active.physics.x, z: active.physics.z, inVehicle: true };
    }
    const pos = this.opts.player.controller.position;
    return { x: pos.x, z: pos.z, inVehicle: false };
  }

  private findNearNpc(): ChristmasNpcDef | null {
    const pos = this.opts.player.controller.position;
    let best: ChristmasNpcDef | null = null;
    let bestDist = NPC_TALK_RADIUS;
    for (const npc of CHRISTMAS_NPCS) {
      const d = Math.hypot(pos.x - npc.x, pos.z - npc.z);
      if (d <= bestDist) {
        best = npc;
        bestDist = d;
      }
    }
    return best;
  }

  private collectItem(item: ChristmasItemDef): void {
    const result = this.items.collect(item.id);
    if (!result.ok) return;
    const controller = this.opts.player.controller;
    controller.addCash(result.cash);
    const save = this.opts.save;
    save.updatePlayer({ cash: controller.cash });
    save.updateChristmas({ collected: this.items.ids });
    this.world.setCollected(this.items.ids);
    this.opts.bus.emit('onCashTransaction', {
      label: item.kind === 'gift' ? 'Weihnachtsgeschenk' : 'Rentier-Glöckchen',
      amount: result.cash,
      kind: 'reward',
    });
    if (result.allDoneBonus > 0) {
      const unlocked = save.unlockOutfit(COLLECT_ALL_OUTFIT);
      this.opts.bus.emit('onNotification', {
        text: `Alle ${result.total} Geschenke & Glöckchen gefunden! +${result.allDoneBonus} $ Bonus · Outfit ${outfitById(COLLECT_ALL_OUTFIT).name}${unlocked ? ' freigeschaltet' : ''}`,
        tone: 'success',
        durationMs: 4200,
      });
      this.opts.onOutfitUnlocked?.(COLLECT_ALL_OUTFIT);
      this.playChime('complete');
    } else {
      this.opts.bus.emit('onNotification', {
        text: `${item.label} gefunden (${result.count}/${result.total}) – +${item.cash} $`,
        tone: 'success',
        durationMs: 2600,
      });
      this.playChime('pickup');
    }
    save.save('auto');
    this.updateChip();
    this.emitMarkers();
  }

  private finishMission(success: boolean): void {
    if (!this.mission) return;
    this.mission = null;
    this.missionEl.hidden = true;
    const save = this.opts.save;
    if (success) {
      const reward = CHRISTMAS_MISSION.rewardCash;
      const controller = this.opts.player.controller;
      controller.addCash(reward);
      save.updatePlayer({ cash: controller.cash });
      const christmas = save.state.christmas;
      save.updateChristmas({ missionCompleted: true, missionRuns: christmas.missionRuns + 1 });
      const unlocked = save.unlockOutfit(MISSION_OUTFIT);
      save.save('auto');
      this.opts.bus.emit('onCashTransaction', {
        label: CHRISTMAS_MISSION.title,
        amount: reward,
        kind: 'reward',
      });
      this.opts.bus.emit('onNotification', {
        text: `Lieferung geschafft! +${reward} $${unlocked ? ` · Outfit ${outfitById(MISSION_OUTFIT).name} freigeschaltet` : ''}`,
        tone: 'success',
        durationMs: 4200,
      });
      if (unlocked) this.opts.onOutfitUnlocked?.(MISSION_OUTFIT);
      this.playChime('complete');
    } else {
      this.opts.bus.emit('onNotification', {
        text: 'Zeit abgelaufen – Lieferung nicht geschafft. Frag den Weihnachtsmann nochmal.',
        tone: 'warning',
        durationMs: 3600,
      });
    }
    this.updateChip();
    this.emitMarkers();
  }

  private openDialogue(npc: ChristmasNpcDef): void {
    const count = this.talkCounts.get(npc.id) ?? 0;
    this.talkCounts.set(npc.id, count + 1);
    const tip = npc.tips[count % npc.tips.length] ?? '';
    const lines = [...npc.lines, tip].filter((line) => line.length > 0);
    this.dialogue = { npc, lines, index: 0 };
    const save = this.opts.save;
    if (!save.state.christmas.talkedNpcs.includes(npc.id)) {
      save.updateChristmas({ talkedNpcs: [...save.state.christmas.talkedNpcs, npc.id] });
    }
    this.dialogueEl.hidden = false;
    this.opts.onDialogueBlocking(true);
    this.renderDialogue();
    this.playChime('hello');
  }

  private renderDialogue(): void {
    const d = this.dialogue;
    if (!d) return;
    this.dialogueNameEl.textContent = d.npc.name;
    this.dialogueRoleEl.textContent = d.npc.role;
    this.dialogueTextEl.textContent = d.lines[d.index] ?? '';
    const isSanta = d.npc.id === 'santa';
    const isEventNpc = d.npc.id === FEST_EVENT.npcId;
    const canStart = (isSanta && !this.mission) || (isEventNpc && !this.event);
    this.dialogueStartBtn.hidden = !canStart;
    this.dialogueStartBtn.textContent = canStart
      ? isSanta
        ? this.opts.save.state.christmas.missionCompleted
          ? 'Geschenke-Tour nochmal starten'
          : 'Geschenke-Tour starten'
        : this.opts.save.state.festivals.eventCompleted
          ? 'Baum nochmal schmücken'
          : 'Baum schmücken starten'
      : '';
    this.dialogueNextBtn.hidden = canStart || d.index >= d.lines.length - 1;
    this.dialogueNextBtn.textContent = 'Weiter';
    this.dialogueCloseBtn.textContent =
      (isSanta && this.mission) || (isEventNpc && this.event)
        ? 'Schließen'
        : d.index >= d.lines.length - 1
          ? 'Fertig'
          : 'Schließen';
  }

  private showHint(text: string): void {
    if (this.lastHintText === text && !this.hintEl.hidden) return;
    this.lastHintText = text;
    this.hintEl.textContent = text;
    this.hintEl.hidden = false;
  }

  private hideHint(): void {
    if (!this.hintEl.hidden) this.hintEl.hidden = true;
    this.lastHintText = '';
  }

  private updateChip(): void {
    this.chipEl.hidden = !this.enabled;
    if (!this.enabled) return;
    const save = this.opts.save;
    const mission = save.state.christmas.missionCompleted ? ' ✓' : '';
    const warm = this.isWarm() ? ' · 🔥' : '';
    const adventOpen = adventProgress(save.state.festivals, this.lastFestivalInfo).open;
    const advent = adventOpen > 0 ? ` · 🎁${adventOpen}` : '';
    this.chipEl.textContent = `🎄 ${this.items.count}/${this.items.total}${mission}${advent}${warm}`;
    this.chipEl.title = 'Weihnachtsaufgaben: Geschenke & Glöckchen sammeln, Weihnachtsmann-Lieferung, Baum schmücken';
  }

  private updateMissionHud(): void {
    const m = this.mission;
    if (!m) {
      this.missionEl.hidden = true;
      return;
    }
    const stop = CHRISTMAS_MISSION.stops[m.stopIndex];
    this.missionEl.hidden = false;
    this.missionEl.textContent = `🎅 ${CHRISTMAS_MISSION.title} · ${m.stopIndex}/${CHRISTMAS_MISSION.stops.length} · Ziel: ${stop?.label ?? '–'} · ${formatMissionTime(m.timeLeft)}`;
    this.missionEl.classList.toggle('is-urgent', m.timeLeft <= 30);
  }

  private emitMarkers(): void {
    const markers: ChristmasMarker[] = [];
    let target: { x: number; z: number; color: string } | null = null;
    if (this.enabled) {
      markers.push({ x: CHRISTMAS_MARKET.x, z: CHRISTMAS_MARKET.z, color: '#ff5a4a', label: CHRISTMAS_MARKET.name });
      markers.push({ x: CHRISTMAS_VILLAGE.x, z: CHRISTMAS_VILLAGE.z, color: '#ff8a5a', label: CHRISTMAS_VILLAGE.name });
      for (const item of CHRISTMAS_ITEMS) {
        if (this.items.has(item.id)) continue;
        markers.push({
          x: item.x,
          z: item.z,
          color: item.kind === 'gift' ? '#ffd23f' : '#7fe7ff',
          label: item.label,
        });
      }
      if (this.event) {
        for (const ornament of remainingFestOrnaments(this.event)) {
          markers.push({ x: ornament.x, z: ornament.z, color: '#ffd23f', label: ornament.label });
        }
        if (this.event.phase === 'return') {
          target = { x: FEST_EVENT.treeX, z: FEST_EVENT.treeZ, color: '#5cffa8' };
        } else {
          const next = remainingFestOrnaments(this.event)[0];
          if (next) target = { x: next.x, z: next.z, color: '#ffd23f' };
        }
      } else if (this.mission) {
        const stop = CHRISTMAS_MISSION.stops[this.mission.stopIndex];
        if (stop) target = { x: stop.x, z: stop.z, color: '#5cffa8' };
      }
    }
    const key = `${markers.map((m) => `${m.x.toFixed(1)},${m.z.toFixed(1)},${m.color}`).join(';')}|${target ? `${target.x.toFixed(1)},${target.z.toFixed(1)}` : ''}`;
    if (key === this.lastMarkerKey) return;
    this.lastMarkerKey = key;
    this.opts.onMapMarkers(markers);
    if (target) this.opts.onMapTarget(target.x, target.z, true, target.color);
    else this.opts.onMapTarget(0, 0, false);
  }

  // ------------------------------------------------------------ Audio (Web Audio, synthetisch)

  private playTone(
    ctx: AudioContext,
    bus: AudioNode | null,
    freq: number,
    start: number,
    duration: number,
    gainValue: number,
    type: OscillatorType,
  ): void {
    if (!bus) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(bus);
    osc.start(start);
    osc.stop(start + duration + 0.03);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  private playChime(kind: 'pickup' | 'deliver' | 'start' | 'complete' | 'hello'): void {
    const ctx = this.opts.audio.audioContext;
    if (!ctx || ctx.state !== 'running') return;
    const bus = this.opts.audio.ambienceBusNode ?? this.opts.audio.sfxBusNode;
    if (!bus) return;
    const now = ctx.currentTime + 0.01;
    if (kind === 'pickup') {
      [1318.5, 1760].forEach((f, i) => this.playTone(ctx, bus, f, now + i * 0.09, 0.4, 0.09, 'sine'));
    } else if (kind === 'deliver') {
      [1174.7, 1568].forEach((f, i) => this.playTone(ctx, bus, f, now + i * 0.1, 0.45, 0.1, 'sine'));
    } else if (kind === 'start' || kind === 'hello') {
      [987.8, 1174.7, 1568].forEach((f, i) => this.playTone(ctx, bus, f, now + i * 0.08, 0.35, 0.07, 'triangle'));
    } else {
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => this.playTone(ctx, bus, f, now + i * 0.11, 0.55, 0.1, 'sine'));
    }
  }

  /** Leise Glocken-Melodie („Jingle Bells“-Motiv, gemeinfrei) in Marktnähe. */
  private playMarketMelody(): void {
    const ctx = this.opts.audio.audioContext;
    if (!ctx || ctx.state !== 'running') return;
    const bus = this.opts.audio.ambienceBusNode;
    if (!bus) return;
    const now = ctx.currentTime + 0.05;
    const notes: Array<[number, number]> = [
      [659.25, 0.28], [659.25, 0.28], [659.25, 0.42],
      [659.25, 0.28], [659.25, 0.28], [659.25, 0.42],
      [659.25, 0.28], [783.99, 0.28], [523.25, 0.34], [587.33, 0.28], [659.25, 0.66],
    ];
    let t = 0;
    for (const [freq, dur] of notes) {
      // Melodie + leise Oktave als Glockenklang.
      this.playTone(ctx, bus, freq, now + t, dur * 0.95, 0.035, 'triangle');
      this.playTone(ctx, bus, freq * 2, now + t, dur * 0.6, 0.02, 'sine');
      t += dur;
    }
  }

  // ------------------------------------------------------------ Debug / Tests

  getDebugState(): {
    enabled: boolean;
    collected: string[];
    count: number;
    total: number;
    missionCompleted: boolean;
    missionRuns: number;
    talkedNpcs: string[];
    nearNpc: string | null;
    dialogueOpen: boolean;
    dialogueNpc: string | null;
    mission: { active: boolean; stopIndex: number; timeLeft: number; stop: ChristmasMissionStop | null; targetIndex: number } | null;
    event: { active: boolean; phase: string; collected: string[]; timeLeft: number; objective: string } | null;
    festival: {
      mode: FestivalMode;
      forced: boolean;
      year: number;
      month: number;
      day: number;
      hours: number;
      minutes: number;
      christmasSeason: boolean;
      adventUnlockedDay: number;
      adventClaimed: number[];
      nyePhase: FestivalInfo['nye']['phase'];
      nyeYear: number;
      secondsToMidnight: number;
      speechOpen: boolean;
      fireworksActive: boolean;
      warmthLeft: number;
      nearPurchase: string | null;
      nearRink: boolean;
    };
    world: ReturnType<ChristmasWorld['getDebugState']>;
  } {
    const stop = this.mission ? CHRISTMAS_MISSION.stops[this.mission.stopIndex] ?? null : null;
    const christmas = this.opts.save.state.christmas;
    const info = this.lastFestivalInfo;
    const festivals = this.opts.save.state.festivals;
    return {
      enabled: this.enabled,
      collected: this.items.ids,
      count: this.items.count,
      total: this.items.total,
      missionCompleted: christmas.missionCompleted,
      missionRuns: christmas.missionRuns,
      talkedNpcs: [...christmas.talkedNpcs],
      nearNpc: this.nearNpc?.id ?? null,
      dialogueOpen: this.dialogue !== null,
      dialogueNpc: this.dialogue?.npc.id ?? null,
      mission: this.mission
        ? {
            active: true,
            stopIndex: this.mission.stopIndex,
            timeLeft: this.mission.timeLeft,
            stop,
            targetIndex: this.mission.stopIndex,
          }
        : { active: false, stopIndex: 0, timeLeft: 0, stop: null, targetIndex: 0 },
      event: this.event
        ? {
            active: true,
            phase: this.event.phase,
            collected: [...this.event.collected],
            timeLeft: this.event.timeLeft,
            objective: festEventObjective(this.event),
          }
        : null,
      festival: {
        mode: this.festivalMode,
        forced: info.forced,
        year: info.clock.year,
        month: info.clock.month,
        day: info.clock.day,
        hours: info.clock.hours,
        minutes: info.clock.minutes,
        christmasSeason: info.christmasSeason,
        adventUnlockedDay: info.adventUnlockedDay,
        adventClaimed: [...festivals.adventClaimed],
        nyePhase: info.nye.phase,
        nyeYear: info.nye.year,
        secondsToMidnight: info.nye.secondsToMidnight,
        speechOpen: !this.speechEl.hidden,
        fireworksActive: this.world.isFireworksActive,
        warmthLeft: Math.max(0, Math.round((this.warmthUntil - this.elapsed) * 10) / 10),
        nearPurchase: this.nearPurchase?.id ?? null,
        nearRink: this.nearRink,
      },
      world: this.world.getDebugState(),
    };
  }

  /** Nur Debug: NPC per ID öffnen (z. B. wenn der Test nicht laufen will). */
  openNpcDialogue(id: string): boolean {
    const npc = npcById(id);
    if (!npc || !this.enabled || this.dialogue) return false;
    this.openDialogue(npc);
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
    if (this.dialogue) this.opts.onDialogueBlocking(false);
    this.dialogue = null;
    this.hintEl.remove();
    this.chipEl.remove();
    this.missionEl.remove();
    this.dialogueEl.remove();
    this.countdownEl.remove();
    this.speechEl.remove();
    this.opts.onMapMarkers([]);
    this.opts.onMapTarget(0, 0, false);
    this.world.dispose();
  }
}
