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

  private dialogue: DialogueState | null = null;
  private nearNpc: ChristmasNpcDef | null = null;
  private lastHintText = '';
  private talkCounts = new Map<string, number>();

  private mission: MissionTickState | null = null;
  private lastMarkerKey = '';

  private musicTimer = 6;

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
      this.closeDialogue();
      this.startMission();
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
    }
    this.updateChip();
    this.emitMarkers();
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
    this.closeDialogue();
    this.updateChip();
    this.emitMarkers();
  }

  /** NPC in Reichweite ansprechen (E oder Touch-Knopf). */
  interact(): boolean {
    if (!this.enabled || this.dialogue) return false;
    const npc = this.nearNpc ?? this.findNearNpc();
    if (!npc) return false;
    this.openDialogue(npc);
    return true;
  }

  advanceDialogue(): void {
    if (!this.dialogue) return;
    const npc = this.dialogue.npc;
    if (npc.id === 'santa' && !this.mission) {
      this.closeDialogue();
      this.startMission();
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

  // ------------------------------------------------------------ Pro Frame

  update(dt: number): void {
    if (this.disposed) return;
    this.elapsed += dt;
    const pose = this.currentPose();
    this.world.update(dt, this.elapsed, pose.x, pose.z, this.opts.isPaused() ? 0.4 : 0.8);
    if (!this.enabled) return;

    const paused = this.opts.isPaused();
    const inside = this.opts.isInside();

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

    // Mission zuerst (Zeitlimit läuft weiter, auch beim Fahren).
    if (this.mission) {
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

    // NPC in Reichweite (nur zu Fuß) + Hinweis.
    if (!this.dialogue) {
      this.nearNpc = inVehicle ? null : this.findNearNpc();
      if (this.nearNpc) {
        this.showHint(
          this.opts.isBusy()
            ? `${this.nearNpc.name} wartet …`
            : `Reden mit ${this.nearNpc.name} · [E]`,
        );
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
    const canStart = isSanta && !this.mission;
    this.dialogueStartBtn.hidden = !canStart;
    this.dialogueStartBtn.textContent = canStart
      ? this.opts.save.state.christmas.missionCompleted
        ? 'Geschenke-Tour nochmal starten'
        : 'Geschenke-Tour starten'
      : '';
    this.dialogueNextBtn.hidden = canStart || d.index >= d.lines.length - 1;
    this.dialogueNextBtn.textContent = 'Weiter';
    this.dialogueCloseBtn.textContent = isSanta && this.mission ? 'Schließen' : d.index >= d.lines.length - 1 ? 'Fertig' : 'Schließen';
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
    this.chipEl.textContent = `🎄 ${this.items.count}/${this.items.total}${mission}`;
    this.chipEl.title = 'Weihnachtsaufgaben: Geschenke & Glöckchen sammeln, Weihnachtsmann-Lieferung';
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
      if (this.mission) {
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
    world: ReturnType<ChristmasWorld['getDebugState']>;
  } {
    const stop = this.mission ? CHRISTMAS_MISSION.stops[this.mission.stopIndex] ?? null : null;
    const christmas = this.opts.save.state.christmas;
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
    this.opts.onMapMarkers([]);
    this.opts.onMapTarget(0, 0, false);
    this.world.dispose();
  }
}
