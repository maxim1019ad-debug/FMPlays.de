import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import type { VehicleManager } from '../vehicle/VehicleManager';
import type { World } from '../world/index';
import { addPhoneMessage } from '../phone/phoneState';
import { FestivalYearWorld } from './FestivalYearWorld';
import {
  FESTIVAL_ACHIEVEMENTS,
  FESTIVAL_CYCLE_DAYS,
  SEASONAL_FESTIVALS,
  activeFestivalsForDay,
  claimStallIncome,
  contestHudText,
  createContestState,
  festivalNewsHeadline,
  festivalStatusForDay,
  hasFestivalAchievement,
  nextFestivalStart,
  recordContestWin,
  seasonalFestivalById,
  stallIncomeKey,
  tickFestivalContest,
  type ContestState,
  type FestivalDef,
  type FestivalPhase,
  type FestivalStallDef,
  type SeasonalFestivalId,
} from './festivalYearData';
import './festivals.css';

export interface FestivalYearOptions {
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  input: InputManager;
  audio: AudioEngine;
  player: PlayerModule;
  save: SaveManager;
  vehicles: VehicleManager;
  world: World;
  preset: GraphicsPresetName;
  lowQuality: boolean;
  isPaused: () => boolean;
  isInside: () => boolean;
  isBusy: () => boolean;
  getDay: () => number;
  getHours: () => number;
  getNightFactor: () => number;
  onPhoneRefresh?: () => void;
  /** Gewonnener Fest-Wettbewerb (für die Fest-Jahreswertung, ab v9.6). */
  onContestWin?: (festivalId: SeasonalFestivalId, timeLeftSec: number, timeLimitSec: number) => void;
}

interface NearStation {
  festival: FestivalDef;
  stall: FestivalStallDef | null;
  distance: number;
}

const STALL_RADIUS = 3.8;
const SEASON_LABEL: Readonly<Record<FestivalDef['season'], string>> = {
  spring: 'Frühling',
  summer: 'Sommer',
  autumn: 'Herbst',
  winter: 'Winter',
};

/**
 * Jahreszeit-Feste (v9.1): baut die Feste passend zum Spieltag auf und wieder ab,
 * verwaltet Wettbewerb, Stand-Einnahmen, Handy-Ankündigung, Nachrichtensender-Zeile
 * und den Erfolg „Festfreund“. Additiv im Spielstand unter `festivalYear`.
 */
export class FestivalYearSystem {
  private readonly opts: FestivalYearOptions;
  private readonly world: FestivalYearWorld;
  private disposed = false;
  private elapsed = 0;

  private readonly chipEl: HTMLDivElement;
  private readonly panelEl: HTMLDivElement;
  private readonly hintEl: HTMLButtonElement;

  private activeFestivals: FestivalDef[] = [];
  private lastActiveKey = '';
  private contestFestivalId: SeasonalFestivalId | null = null;
  private contest: ContestState | null = null;
  private near: NearStation | null = null;
  private lastHint = '';

  constructor(options: FestivalYearOptions) {
    this.opts = options;
    this.world = new FestivalYearWorld({
      parent: options.world.root,
      getGroundHeight: (x, z) => options.world.getGroundHeight(x, z),
      preset: options.preset,
    });

    this.chipEl = document.createElement('div');
    this.chipEl.className = 'wg-festival-year-chip';
    this.chipEl.hidden = true;
    options.root.appendChild(this.chipEl);

    this.panelEl = document.createElement('div');
    this.panelEl.className = 'wg-festival-year-panel';
    this.panelEl.hidden = true;
    options.root.appendChild(this.panelEl);

    this.hintEl = document.createElement('button');
    this.hintEl.type = 'button';
    this.hintEl.className = 'wg-festival-year-hint';
    this.hintEl.hidden = true;
    this.hintEl.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.interact();
    });
    options.root.appendChild(this.hintEl);

    this.syncFromSave();
  }

  // ------------------------------------------------------------ Öffentliche API

  syncFromSave(): void {
    this.contest = null;
    this.contestFestivalId = null;
    this.activeFestivals = [];
    this.lastActiveKey = '';
    this.near = null;
    this.world.setActive([]);
    this.updateHud();
  }

  setPreset(preset: GraphicsPresetName): void {
    this.world.setPreset(preset);
  }

  /** Aktuelle Nachrichtensender-Zeile (leer, wenn kein Fest läuft). */
  getNewsHeadline(): string {
    return festivalNewsHeadline(this.opts.getDay());
  }

  update(dt: number): void {
    if (this.disposed) return;
    this.elapsed += dt;
    const day = this.opts.getDay();
    const hours = this.opts.getHours();
    const nightFactor = this.opts.getNightFactor();
    this.world.update(dt, this.elapsed, nightFactor, hours);

    const active = activeFestivalsForDay(day);
    const activeKey = active.map((festival) => festival.id).join(',');
    if (activeKey !== this.lastActiveKey) {
      const previous = this.activeFestivals;
      this.activeFestivals = active;
      this.lastActiveKey = activeKey;
      this.world.setActive(active.map((festival) => festival.id));
      const status = festivalStatusForDay(day);
      for (const festival of active) {
        if (!previous.some((entry) => entry.id === festival.id)) this.announceFestival(festival, status.cycle);
      }
      if (previous.length > 0 && active.length === 0) {
        this.opts.bus.emit('onNotification', {
          text: 'Das Fest ist abgebaut – bis zum nächsten Mal!',
          tone: 'info',
          durationMs: 2400,
        });
      }
      if (this.contestFestivalId && !active.some((festival) => festival.id === this.contestFestivalId)) {
        this.contest = null;
        this.contestFestivalId = null;
      }
      this.updateHud();
      this.opts.onPhoneRefresh?.();
    }

    if (this.opts.isPaused() || this.opts.isInside() || active.length === 0) {
      this.hideHint();
      return;
    }

    const pose = this.currentPose();

    if (this.contest && this.contestFestivalId) {
      const festival = seasonalFestivalById(this.contestFestivalId);
      if (!festival) {
        this.contest = null;
        this.contestFestivalId = null;
      } else {
        const tick = tickFestivalContest(festival, this.contest, dt, pose.x, pose.z);
        if (tick.result === 'checkpoint') {
          this.opts.bus.emit('onNotification', {
            text: `${festival.contest.title}: ${tick.checkpoint?.label ?? 'Station'} geschafft – weiter zur nächsten Station!`,
            tone: 'success',
            durationMs: 2400,
          });
          this.playChime('pickup');
        } else if (tick.result === 'completed') {
          this.finishContest(festival, true);
        } else if (tick.result === 'failed') {
          this.finishContest(festival, false);
        }
      }
      this.updateHud();
    }

    if (this.contest) {
      // Während des Wettbewerbs kein Stand-Hinweis.
      this.near = null;
      this.hideHint();
      return;
    }

    this.near = pose.inVehicle ? null : this.findNearStation(pose.x, pose.z, day);

    if (this.near) {
      const { festival, stall } = this.near;
      const text = stall
        ? `${festival.icon} ${stall.label} · [E] Aushilfe (+${stall.incomeCash} $)`
        : `${festival.icon} ${festival.name} · [E] ${festival.contest.verb}`;
      this.showHint(text);
    } else {
      this.hideHint();
    }

    if (this.near && !this.opts.isBusy() && this.opts.input.wasPressed('interact')) {
      this.interact();
    }
  }

  /** E/AKTION: Wettbewerb am Feststart oder Aushilfe an einem Stand. */
  interact(): boolean {
    if (this.disposed || this.contest) return false;
    const active = activeFestivalsForDay(this.opts.getDay());
    if (active.length === 0) return false;
    const day = this.opts.getDay();
    const pose = this.currentPose();
    const near = pose.inVehicle ? null : this.findNearStation(pose.x, pose.z, day);
    if (!near) return false;
    if (near.stall) return this.claimStall(near.festival, near.stall, day);
    return this.startContest(near.festival.id);
  }

  /** Debug/Test: Wettbewerb eines Festes direkt starten. */
  startContest(festivalId: string): boolean {
    const festival = seasonalFestivalById(festivalId);
    if (!festival || this.contest) return false;
    if (!activeFestivalsForDay(this.opts.getDay()).some((entry) => entry.id === festival.id)) return false;
    this.contestFestivalId = festival.id;
    this.contest = createContestState(festival);
    this.hideHint();
    this.opts.bus.emit('onNotification', {
      text: `${festival.icon} ${festival.contest.title} gestartet – ${festival.contest.description}`,
      tone: 'info',
      durationMs: 3600,
    });
    this.playChime('start');
    this.updateHud();
    return true;
  }

  cancelContest(reason = 'Wettbewerb abgebrochen.'): void {
    if (!this.contest) return;
    this.contest = null;
    this.contestFestivalId = null;
    this.updateHud();
    this.opts.bus.emit('onNotification', { text: reason, tone: 'info', durationMs: 2200 });
  }

  /** Debug/Test: laufenden Wettbewerb sofort gewinnen. */
  completeContestForDebug(): boolean {
    if (!this.contest || !this.contestFestivalId) return false;
    const festival = seasonalFestivalById(this.contestFestivalId);
    if (!festival) return false;
    this.finishContest(festival, true);
    return true;
  }

  // ------------------------------------------------------------ Handy-App „Feste“

  renderPhone(): HTMLElement {
    const day = this.opts.getDay();
    const status = festivalStatusForDay(day);
    const active = activeFestivalsForDay(day);
    const save = this.opts.save.state.festivalYear;
    const next = nextFestivalStart(day);
    const wrap = document.createElement('div');
    wrap.className = 'wg-festival-phone';
    wrap.dataset.wgFestivalPhone = 'true';

    const head = document.createElement('div');
    head.className = 'wg-festival-phone__head';
    const title = document.createElement('strong');
    title.textContent = '🎪 Feste im Spieljahr';
    const dayLabel = document.createElement('span');
    dayLabel.textContent = `Spieltag ${day} · ${SEASON_LABEL[seasonOfDay(day)]}`;
    head.append(title, dayLabel);
    wrap.appendChild(head);

    const statusCard = document.createElement('div');
    statusCard.className = `wg-festival-phone__card${active.length > 0 ? ' is-active' : ''}`;
    const statusTitle = document.createElement('div');
    statusTitle.className = 'wg-festival-phone__title';
    const statusText = document.createElement('p');
    statusText.className = 'wg-festival-phone__text';
    if (active.length > 0) {
      const names = active.map((festival) => `${festival.icon} ${festival.name}`).join(' · ');
      statusTitle.textContent = names;
      statusText.textContent = active.map((festival) => festival.announcement).join(' ');
      const meta = document.createElement('div');
      meta.className = 'wg-festival-phone__meta';
      const daysLeft = Math.max(...active.map((festival) => festival.durationDays - (status.dayInCycle - festival.startDay)));
      meta.textContent = `Heute und noch ${Math.max(0, daysLeft - 1)} weitere Spieltage geöffnet · Eintritt frei`;
      statusCard.append(statusTitle, statusText, meta);
      for (const festival of active) {
        const info = document.createElement('p');
        info.className = 'wg-festival-phone__text';
        const won = save.completedFestivals.includes(festival.id);
        const incomeKey = stallIncomeKey(festival.id, day);
        const incomeDone = save.incomeDays.includes(incomeKey);
        info.textContent = `${festival.place} · Wettbewerb: ${festival.contest.title} ${won ? '✓' : `(+${festival.contest.rewardCash} $)`} · Stand-Einnahme heute ${incomeDone ? '✓' : `(+${festival.stalls[0]?.incomeCash ?? 0} $)`}`;
        statusCard.appendChild(info);
      }
    } else if (status.festival && (status.phase === 'aufbau' || status.phase === 'abbau')) {
      statusTitle.textContent = `${status.festival.icon} ${status.phase === 'aufbau' ? 'Aufbau' : 'Abbau'}: ${status.festival.name}`;
      statusText.textContent =
        status.phase === 'aufbau'
          ? `Die Stände werden aufgebaut. Ab Spieltag ${day + 1} ist das Fest geöffnet.`
          : 'Die Stände werden abgebaut. Beim nächsten Mal ist das Fest wieder dabei.';
      statusCard.append(statusTitle, statusText);
    } else {
      statusTitle.textContent = 'Gerade kein Fest';
      statusText.textContent = `Nächstes Fest: ${next.festival.icon} ${next.festival.name} in ${next.inDays} Spieltag${next.inDays === 1 ? '' : 'en'} (${SEASON_LABEL[next.festival.season]}).`;
      statusCard.append(statusTitle, statusText);
    }
    wrap.appendChild(statusCard);

    const achievementUnlocked = hasFestivalAchievement(save, FESTIVAL_ACHIEVEMENTS[0]?.id ?? 'festival-goer');
    const achievementLine = document.createElement('p');
    achievementLine.className = 'wg-festival-phone__note';
    const achievementDef = FESTIVAL_ACHIEVEMENTS[0];
    achievementLine.textContent = achievementDef
      ? `${achievementUnlocked ? '✓' : '○'} Erfolg „${achievementDef.title}“: ${achievementDef.description}`
      : '';
    wrap.appendChild(achievementLine);

    for (const festival of SEASONAL_FESTIVALS) {
      const card = document.createElement('div');
      card.className = 'wg-festival-phone__card';
      const cardTitle = document.createElement('div');
      cardTitle.className = 'wg-festival-phone__title';
      const done = save.completedFestivals.includes(festival.id);
      cardTitle.innerHTML = '';
      cardTitle.append(document.createTextNode(`${festival.icon} ${festival.name} `));
      if (done) {
        const doneEl = document.createElement('span');
        doneEl.className = 'wg-festival-phone__done';
        doneEl.textContent = '✓';
        cardTitle.appendChild(doneEl);
      }
      const place = document.createElement('div');
      place.className = 'wg-festival-phone__place';
      const start = festival.startDay;
      const end = festival.startDay + festival.durationDays - 1;
      place.textContent = `${SEASON_LABEL[festival.season]} · Spieltag ${start}–${end} im ${FESTIVAL_CYCLE_DAYS}-Tage-Zyklus · ${festival.place}`;
      const desc = document.createElement('p');
      desc.className = 'wg-festival-phone__text';
      desc.textContent = `${festival.description} Wettbewerb: ${festival.contest.title} (+${festival.contest.rewardCash} $).`;
      card.append(cardTitle, place, desc);
      wrap.appendChild(card);
    }

    const note = document.createElement('p');
    note.className = 'wg-festival-phone__note';
    note.textContent = 'Tipp: Jedes Fest läuft zwei Spieltage und wird danach abgebaut. Die Nachrichten im Radio melden, was gerade steigt.';
    wrap.appendChild(note);
    return wrap;
  }

  getDebugState(): {
    day: number;
    cycle: number;
    phase: FestivalPhase;
    active: SeasonalFestivalId[];
    wrongSeason: boolean;
    contest: { festivalId: SeasonalFestivalId; checkpointIndex: number; timeLeft: number; targetX: number | null; targetZ: number | null } | null;
    nearStall: string | null;
    nearFestival: SeasonalFestivalId | null;
    achievements: string[];
    completedFestivals: string[];
    incomeTotal: number;
    incomeDays: string[];
    newsHeadline: string;
    announcedKey: string;
    visitors: number;
  } {
    const day = this.opts.getDay();
    const status = festivalStatusForDay(day);
    const contestFestival = this.contestFestivalId ? seasonalFestivalById(this.contestFestivalId) : null;
    const nextCp = contestFestival && this.contest ? contestFestival.contest.checkpoints[this.contest.checkpointIndex] ?? null : null;
    const save = this.opts.save.state.festivalYear;
    const active = this.activeFestivals.map((festival) => festival.id);
    const wrongSeason = this.activeFestivals.some((festival) => festival.season !== seasonOfDay(day));
    return {
      day,
      cycle: status.cycle,
      phase: status.phase,
      active,
      wrongSeason,
      contest:
        this.contest && contestFestival
          ? {
              festivalId: contestFestival.id,
              checkpointIndex: this.contest.checkpointIndex,
              timeLeft: this.contest.timeLeft,
              targetX: nextCp?.x ?? null,
              targetZ: nextCp?.z ?? null,
            }
          : null,
      nearStall: this.near?.stall?.id ?? null,
      nearFestival: this.near?.festival.id ?? null,
      achievements: [...save.achievements],
      completedFestivals: [...save.completedFestivals],
      incomeTotal: save.incomeTotal,
      incomeDays: [...save.incomeDays],
      newsHeadline: this.getNewsHeadline(),
      announcedKey: save.announcedKey,
      visitors: this.activeFestivals.reduce((sum, festival) => sum + festival.visitors.length, 0),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.chipEl.remove();
    this.panelEl.remove();
    this.hintEl.remove();
    this.world.dispose();
  }

  // ------------------------------------------------------------ Intern

  private announceFestival(festival: FestivalDef, cycle: number): void {
    const key = `${festival.id}:${cycle}`;
    const save = this.opts.save;
    const phone = {
      ...save.phone,
      messages: [...save.phone.messages],
      contacts: [...save.phone.contacts],
      transactions: [...save.phone.transactions],
      notes: [...save.phone.notes],
      photos: [...save.phone.photos],
      calls: [...save.phone.calls],
    };
    const result = addPhoneMessage(phone, {
      id: `fest:${festival.id}:${cycle}`,
      threadId: 'feste',
      from: 'system',
      senderName: 'Stadt Neon Bay',
      text: `${festival.icon} ${festival.announcement}`,
      at: Date.now(),
      read: false,
      replies: [],
      answeredReplyId: null,
    });
    if (result.added) save.updatePhone({ messages: result.phone.messages });
    save.updateFestivalYear({ announcedKey: key });
    save.save('auto');
    this.opts.bus.emit('onNotification', {
      text: `${festival.icon} ${festival.name} – heute und morgen in ${festival.place}!`,
      tone: 'success',
      durationMs: 4200,
    });
    this.opts.onPhoneRefresh?.();
    this.playChime('start');
  }

  private finishContest(festival: FestivalDef, success: boolean): void {
    const timeLeftSec = this.contest?.timeLeft ?? 0;
    this.contest = null;
    this.contestFestivalId = null;
    if (!success) {
      this.updateHud();
      this.opts.bus.emit('onNotification', {
        text: `Zeit abgelaufen – ${festival.contest.title} nicht geschafft. Versuch es nochmal!`,
        tone: 'warning',
        durationMs: 3200,
      });
      return;
    }
    const save = this.opts.save;
    const result = recordContestWin(save.state.festivalYear, festival);
    const controller = this.opts.player.controller;
    controller.addCash(result.cash);
    save.updatePlayer({ cash: controller.cash });
    save.updateFestivalYear(result.save);
    save.save('auto');
    this.opts.bus.emit('onCashTransaction', { label: `Fest-Wettbewerb: ${festival.contest.title}`, amount: result.cash, kind: 'reward' });
    this.opts.bus.emit('onNotification', {
      text: `${festival.icon} ${festival.contest.title} gewonnen! +${result.cash} $${result.firstWin ? '' : ' (Trostpreis)'}`,
      tone: 'success',
      durationMs: 3600,
    });
    if (result.achievementUnlocked) this.announceAchievement();
    this.opts.onContestWin?.(festival.id, timeLeftSec, festival.contest.timeLimitSec);
    this.playChime('complete');
    this.updateHud();
    this.opts.onPhoneRefresh?.();
  }

  private claimStall(festival: FestivalDef, stall: FestivalStallDef, day: number): boolean {
    const save = this.opts.save;
    const result = claimStallIncome(save.state.festivalYear, festival.id, stall.id, day);
    if (!result.ok) {
      if (result.reason === 'already') {
        this.opts.bus.emit('onNotification', {
          text: `${stall.label}: Für heute ist die Standkasse schon abgerechnet. Morgen wieder!`,
          tone: 'info',
          durationMs: 2600,
        });
      } else {
        this.opts.bus.emit('onNotification', { text: 'Der Stand ist gerade geschlossen.', tone: 'info', durationMs: 2200 });
      }
      return false;
    }
    const controller = this.opts.player.controller;
    controller.addCash(result.cash);
    save.updatePlayer({ cash: controller.cash });
    save.updateFestivalYear(result.save);
    save.save('auto');
    this.opts.bus.emit('onCashTransaction', { label: `Stand-Einnahme: ${stall.label}`, amount: result.cash, kind: 'reward' });
    this.opts.bus.emit('onNotification', {
      text: `${festival.icon} ${stall.label}: als Aushilfe ausgeholfen – +${result.cash} $`,
      tone: 'success',
      durationMs: 3000,
    });
    if (result.achievementUnlocked) this.announceAchievement();
    this.playChime('pickup');
    this.updateHud();
    this.opts.onPhoneRefresh?.();
    return true;
  }

  private announceAchievement(): void {
    const def = FESTIVAL_ACHIEVEMENTS[0];
    if (!def) return;
    this.opts.bus.emit('onNotification', {
      text: `🏆 Erfolg freigeschaltet: ${def.title} – ${def.description}`,
      tone: 'success',
      durationMs: 4200,
    });
  }

  private findNearStation(x: number, z: number, day: number): NearStation | null {
    let best: NearStation | null = null;
    for (const festival of this.activeFestivals) {
      const distContest = Math.hypot(x - festival.contest.startX, z - festival.contest.startZ);
      if (distContest <= festival.contest.startRadius && (!best || distContest < best.distance)) {
        best = { festival, stall: null, distance: distContest };
      }
      for (const stall of festival.stalls) {
        const d = Math.hypot(x - stall.x, z - stall.z);
        if (d > STALL_RADIUS) continue;
        if (this.opts.save.state.festivalYear.incomeDays.includes(stallIncomeKey(festival.id, day))) continue;
        if (!best || d < best.distance) best = { festival, stall, distance: d };
      }
    }
    return best;
  }

  private currentPose(): { x: number; z: number; inVehicle: boolean } {
    const active = this.opts.vehicles.active;
    if (active && !active.physics.destroyed) {
      return { x: active.physics.x, z: active.physics.z, inVehicle: true };
    }
    const pos = this.opts.player.controller.position;
    return { x: pos.x, z: pos.z, inVehicle: false };
  }

  private updateHud(): void {
    const active = this.activeFestivals;
    if (active.length === 0) {
      this.chipEl.hidden = true;
      this.panelEl.hidden = true;
      return;
    }
    this.chipEl.hidden = false;
    const dayInCycle = ((Math.max(1, this.opts.getDay()) - 1) % FESTIVAL_CYCLE_DAYS) + 1;
    this.chipEl.textContent = active
      .map((festival) => {
        const dayOf = Math.min(festival.durationDays, Math.max(1, dayInCycle - festival.startDay + 1));
        return `${festival.icon} ${festival.name} · Tag ${dayOf}/${festival.durationDays}`;
      })
      .join('  ·  ');

    const contestFestival = this.contestFestivalId ? seasonalFestivalById(this.contestFestivalId) : null;
    if (this.contest && contestFestival) {
      this.panelEl.hidden = false;
      this.panelEl.textContent = contestHudText(contestFestival, this.contest);
      this.panelEl.classList.toggle('is-urgent', this.contest.timeLeft <= 15);
    } else {
      this.panelEl.hidden = true;
      this.panelEl.classList.remove('is-urgent');
    }
  }

  private showHint(text: string): void {
    if (this.lastHint === text && !this.hintEl.hidden) return;
    this.lastHint = text;
    this.hintEl.textContent = text;
    this.hintEl.hidden = false;
  }

  private hideHint(): void {
    if (!this.hintEl.hidden) this.hintEl.hidden = true;
    this.lastHint = '';
  }

  // ------------------------------------------------------------ Audio (synthetisch, optional)

  private playTone(ctx: AudioContext, bus: AudioNode, freq: number, start: number, duration: number, gainValue: number, type: OscillatorType): void {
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

  private playChime(kind: 'pickup' | 'start' | 'complete'): void {
    const ctx = this.opts.audio.audioContext;
    if (!ctx || ctx.state !== 'running') return;
    const bus = this.opts.audio.ambienceBusNode ?? this.opts.audio.sfxBusNode;
    if (!bus) return;
    const now = ctx.currentTime + 0.01;
    if (kind === 'pickup') {
      [1318.5, 1760].forEach((f, i) => this.playTone(ctx, bus, f, now + i * 0.09, 0.35, 0.08, 'sine'));
    } else if (kind === 'start') {
      [987.8, 1174.7, 1568].forEach((f, i) => this.playTone(ctx, bus, f, now + i * 0.08, 0.35, 0.06, 'triangle'));
    } else {
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => this.playTone(ctx, bus, f, now + i * 0.11, 0.5, 0.09, 'sine'));
    }
  }
}

function seasonOfDay(day: number): FestivalDef['season'] {
  const index = (Math.max(1, Math.floor(day)) - 1) % 4;
  return (['spring', 'summer', 'autumn', 'winter'] as const)[index]!;
}

