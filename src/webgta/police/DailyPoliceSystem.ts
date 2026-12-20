import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { PlayerModule } from '../player/PlayerModule';
import type { SaveManager } from '../save/SaveManager';
import type { VehicleManager } from '../vehicle/VehicleManager';
import { addPhoneMessage } from '../phone/phoneState';
import type { PhonePoliceAction, PhonePoliceModel } from '../phone/PhoneUi';
import {
  COURT_WARRANT_COST,
  IDLE_TRAFFIC_STOP,
  activeCameras,
  addFine,
  cameraFine,
  cameraTriggers,
  clearWarrantAtCourt,
  issueWarrant,
  lawyerOffer,
  payFine,
  resolveTrafficStop,
  shouldIssueWarrant,
  startLawyerCall,
  startTrafficStop,
  stepTrafficStop,
  tickLawyer,
  trafficStopReason,
  warrantActive,
  warrantDaysLeft,
  type DailyPoliceSave,
  type TrafficStopChoice,
  type TrafficStopState,
} from './dailyPolice';
import type { PoliceSystem } from './PoliceSystem';
import './dailyPolice.css';

/** Gericht / Revier 1 in Neon Heights: hier kann der Haftbefehl bezahlt werden. */
export const COURT_POINT = { x: -120, z: -120, label: 'Revier 1 – Gericht (Neon Heights)' };
export const COURT_RADIUS = 25;

export interface DailyPoliceOptions {
  root: HTMLElement;
  bus: EventBus<WebGtaEvents>;
  save: SaveManager;
  player: PlayerModule;
  vehicles: VehicleManager;
  police: PoliceSystem;
  getDay(): number;
  getClock(): number;
  getNightFactor(): number;
  getSpeedLimit(x: number, z: number): number;
  onPhoneRefresh(): void;
}

/**
 * Alltag mit der Polizei (v8.9): Verkehrskontrollen, Blitzer mit Bußgeld per Post,
 * Haftbefehl nach Flucht, Anwalt/Gericht und Festnahme bei 0–1 Sternen.
 * Additiv über der bestehenden Fahndung; der Spielstand liegt in justice.daily.
 */
export class DailyPoliceSystem {
  private readonly opts: DailyPoliceOptions;
  private readonly flashEl: HTMLDivElement;
  private stop: TrafficStopState = IDLE_TRAFFIC_STOP;
  private lastLevel = 0;
  private lastBustedClock = -999;
  private stopCooldown = 6;
  private conversationRunSec = 0;
  private checkTimer = 0;
  private warrantSyncTimer = 0;
  private readonly cameraCooldowns = new Map<string, number>();
  private flashTimer = 0;
  private disposed = false;

  constructor(options: DailyPoliceOptions) {
    this.opts = options;
    this.flashEl = document.createElement('div');
    this.flashEl.className = 'wg-camera-flash';
    this.flashEl.setAttribute('aria-hidden', 'true');
    options.root.appendChild(this.flashEl);
    options.bus.on('onWantedOutcome', ({ outcome }) => {
      if (outcome === 'busted') this.lastBustedClock = this.opts.getClock();
    });
    options.bus.on('onWantedChange', ({ level }) => {
      // Bei Verhaftung/Tod nicht als Flucht werten: der nächste tick prüft lastBustedClock.
      if (level > 0 && this.stop.phase === 'pull_over') {
        // Flucht vor der Kontrolle läuft schon über wanted; Kontrolle beenden.
        this.cancelStop();
      }
    });
    this.syncFromSave();
  }

  private get save(): SaveManager {
    return this.opts.save;
  }

  private get daily(): DailyPoliceSave {
    return this.opts.save.state.justice.daily;
  }

  private get clock(): number {
    return this.opts.getClock();
  }

  private get day(): number {
    return this.opts.getDay();
  }

  private commit(daily: DailyPoliceSave, reason: 'auto' | 'phone' = 'auto'): void {
    this.save.updateJustice({ daily });
    if (reason === 'phone') this.save.save('phone');
    else this.save.save('auto');
    this.opts.onPhoneRefresh();
  }

  /** Nach Laden/Neustart: Kontrolle abbrechen, Haftbefehl an die Polizei melden. */
  syncFromSave(): void {
    this.stop = IDLE_TRAFFIC_STOP;
    this.conversationRunSec = 0;
    this.stopCooldown = 8;
    this.lastLevel = this.opts.police.wantedSystem.level;
    this.lastBustedClock = -999;
    for (const key of [...this.cameraCooldowns.keys()]) this.cameraCooldowns.set(key, 0);
    this.opts.police.endTrafficStop();
    this.opts.police.setWarrantActive(warrantActive(this.daily.warrant, this.day));
    this.flashEl.classList.remove('is-active');
    this.flashTimer = 0;
  }

  /** Jeden Frame im freien Spiel aufrufen (nach police.update). */
  tick(dt: number): void {
    if (this.disposed) return;
    const step = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.25));
    if (step <= 0) return;
    const clock = this.clock;
    const day = this.day;
    const police = this.opts.police;
    const controller = this.opts.player.controller;
    const active = this.opts.vehicles.active;

    if (this.flashTimer > 0) {
      this.flashTimer -= step;
      if (this.flashTimer <= 0) this.flashEl.classList.remove('is-active');
    }

    // Haftbefehl: abgelaufen? → löschen und melden.
    const warrant = this.daily.warrant;
    if (warrant && day > warrant.expiresDay) {
      const next: DailyPoliceSave = { ...this.daily, warrant: null };
      this.commit(next);
      police.setWarrantActive(false);
      this.opts.bus.emit('onNotification', {
        text: 'Haftbefehl abgelaufen – die Akte ist geschlossen.',
        tone: 'success',
        durationMs: 3000,
      });
    }
    // Haftbefehl an die Polizei melden (Sichtbarkeit).
    this.warrantSyncTimer -= step;
    if (this.warrantSyncTimer <= 0) {
      this.warrantSyncTimer = 0.5;
      police.setWarrantActive(warrantActive(this.daily.warrant, day));
    }

    // Haftbefehl neu ausstellen: 3+ Sterne, Flucht geschafft (Sterne auf 0, keine Verhaftung).
    const level = police.wantedSystem.level;
    if (controller.dead) {
      this.lastLevel = 0;
    } else {
      const busted = clock - this.lastBustedClock < 2.5;
      if (
        shouldIssueWarrant(this.lastLevel, level) &&
        !busted &&
        !police.isStoryWorld() &&
        clock - police.getArrestTime() > 2.5
      ) {
        const issued = issueWarrant(day);
        const daily: DailyPoliceSave = {
          ...this.daily,
          warrant: issued,
          stats: { ...this.daily.stats, warrants: this.daily.stats.warrants + 1 },
        };
        this.commit(daily);
        police.setWarrantActive(true);
        this.opts.bus.emit('onNotification', {
          text: `Haftbefehl erlassen! ${warrantDaysLeft(issued, day)} Spieltage aktiv – Gericht oder Anwalt (Handy → Polizei).`,
          tone: 'danger',
          durationMs: 4200,
        });
      }
      this.lastLevel = level;
    }

    // Anwalt: Wartezeit läuft, bei Ablauf wirkt er.
    const lawyerTick = tickLawyer(this.daily.lawyer, clock);
    if (lawyerTick.event !== 'none') {
      let daily: DailyPoliceSave = { ...this.daily, lawyer: null };
      if (lawyerTick.event === 'warrant_cleared') {
        daily = { ...daily, warrant: null, stats: { ...daily.stats, warrantsCleared: daily.stats.warrantsCleared + 1 } };
        this.commit(daily);
        police.setWarrantActive(false);
        this.opts.bus.emit('onNotification', {
          text: 'Anwalt hat den Haftbefehl gekippt – die Akte ist geschlossen.',
          tone: 'success',
          durationMs: 3200,
        });
      } else {
        this.commit(daily);
        const wanted = police.wantedSystem;
        const nextHeat = Math.max(0, wanted.heat - lawyerTick.heatReduction);
        wanted.load({ heat: nextHeat, cooldownAt: nextHeat > 0 ? wanted.time + 6 : 0 });
        this.opts.bus.emit('onNotification', {
          text: `Anwalt hat die Fahndung gedrückt (−${lawyerTick.heatReduction} Hitze).`,
          tone: 'success',
          durationMs: 3200,
        });
      }
      this.lastLevel = police.wantedSystem.level;
    }

    // Blitzer: nur im eigenen, fahrbereiten Auto.
    if (active && !active.physics.destroyed && !police.isStoryWorld() && !controller.dead) {
      const x = active.physics.x;
      const z = active.physics.z;
      const speed = active.physics.speed;
      const limit = this.opts.getSpeedLimit(x, z);
      const cameraList = activeCameras(day);
      for (const camera of cameraList) {
        const cooldown = this.cameraCooldowns.get(camera.id) ?? 0;
        if (clock < cooldown) continue;
        if (!cameraTriggers(camera, x, z, speed, limit)) continue;
        this.cameraCooldowns.set(camera.id, clock + 15);
        this.triggerCamera(camera.id, camera.label, speed, limit, clock, day);
      }
    }

    // Verkehrskontrolle.
    if (this.stop.phase === 'conversation') {
      // Losfahren während des Gesprächs = Flucht.
      if (!active || active.physics.destroyed) {
        this.cancelStop();
      } else if (police.wantedSystem.level > 0) {
        this.cancelStop();
      } else if (active.physics.speed > 12) {
        this.conversationRunSec += step;
        if (this.conversationRunSec >= 1.5) this.applyTrafficChoice('flee');
      } else {
        this.conversationRunSec = 0;
      }
      return;
    }
    if (this.stop.phase === 'pull_over') {
      if (!active || active.physics.destroyed) {
        this.cancelStop();
        return;
      }
      if (police.wantedSystem.level > 0) {
        this.cancelStop();
        return;
      }
      const result = stepTrafficStop(this.stop, {
        dt: step,
        speed: active.physics.speed,
        patrolNear: police.distanceToNearestPatrol() <= 18,
      });
      this.stop = result.state;
      if (result.event === 'conversation') {
        this.conversationRunSec = 0;
        this.opts.bus.emit('onNotification', {
          text: 'Streifenwagen hält an – Handy öffnen → Polizei: Strafe zahlen oder abhauen.',
          tone: 'warning',
          durationMs: 4200,
        });
        this.opts.bus.emit('onPhoneCue', { kind: 'ring' });
        this.opts.onPhoneRefresh();
      } else if (result.event === 'fled') {
        this.applyTrafficChoice('flee', true);
      }
      return;
    }

    // Keine Kontrolle aktiv: Verstoß prüfen (alle 0,5 s).
    this.stopCooldown = Math.max(0, this.stopCooldown - step);
    this.checkTimer -= step;
    if (this.checkTimer > 0) return;
    this.checkTimer = 0.5;
    if (this.stopCooldown > 0) return;
    if (!active || active.physics.destroyed || police.isStoryWorld() || controller.dead) return;
    if (police.wantedSystem.level > 0) return;
    if (active.physics.speed < 2) return;
    const x = active.physics.x;
    const z = active.physics.z;
    const limit = this.opts.getSpeedLimit(x, z);
    const healthFrac = active.physics.health / Math.max(1, active.physics.spec.maxHealth);
    const reason = trafficStopReason({
      speed: active.physics.speed,
      limit,
      nightFactor: this.opts.getNightFactor(),
      lightsOn: this.opts.vehicles.headlightsOn,
      healthFrac,
    });
    if (!reason) return;
    if (!police.requestTrafficStop()) {
      this.stopCooldown = 4;
      return;
    }
    const started = startTrafficStop(reason, active.physics.speed, limit);
    this.stop = started;
    const daily: DailyPoliceSave = {
      ...this.daily,
      stats: { ...this.daily.stats, trafficStops: this.daily.stats.trafficStops + 1 },
    };
    this.commit(daily);
    this.opts.bus.emit('onNotification', {
      text:
        reason === 'speeding'
          ? 'Zu schnell! Ein Streifenwagen hält dich an – bitte anhalten.'
          : reason === 'no_lights'
            ? 'Ohne Licht bei Nacht! Ein Streifenwagen hält dich an – bitte anhalten.'
            : 'Beschädigtes Auto! Ein Streifenwagen hält dich an – bitte anhalten.',
      tone: 'warning',
      durationMs: 3400,
    });
  }

  private triggerCamera(cameraId: string, label: string, speed: number, limit: number, clock: number, day: number): void {
    const amount = cameraFine(speed, limit);
    const overKmh = Math.max(1, Math.round((speed - limit) * 3.6));
    const reason = `${label}: ${overKmh} km/h zu schnell`;
    const id = `fine-${cameraId}-${day}-${Math.floor(clock)}`;
    const daily = addFine(
      { ...this.daily, stats: { ...this.daily.stats, cameraFlashes: this.daily.stats.cameraFlashes + 1 } },
      { id, kind: 'camera', reason, amount, day, at: clock, paid: false },
    );
    this.commit(daily);
    // Bußgeldbescheid per Post im Handy.
    const message = addPhoneMessage(this.save.phone, {
      id: `mail-${id}`,
      threadId: 'stadtkasse',
      from: 'contact',
      senderName: 'Stadtkasse Neon Bay',
      text: `Bußgeldbescheid: ${reason}. Betrag: $${amount}. Zahlbar im Handy unter Polizei → Bußgelder.`,
      at: Date.now(),
      read: false,
      replies: [],
      answeredReplyId: null,
    });
    if (message.added) {
      this.save.updatePhone({ messages: message.phone.messages });
      this.save.save('phone');
    }
    this.opts.bus.emit('onPhoneCue', { kind: 'ring' });
    this.flashEl.classList.add('is-active');
    this.flashTimer = 0.3;
    this.opts.bus.emit('onNotification', {
      text: `Geblitzt! ${overKmh} km/h zu schnell – Bußgeld $${amount} per Post im Handy.`,
      tone: 'danger',
      durationMs: 3600,
    });
  }

  private cancelStop(): void {
    this.stop = IDLE_TRAFFIC_STOP;
    this.conversationRunSec = 0;
    this.stopCooldown = 20;
    this.opts.police.endTrafficStop();
    this.opts.onPhoneRefresh();
  }

  /** Wahl im Gespräch (Handy-Knopf „Zahlen“ / „Abhauen“). */
  applyTrafficChoice(choice: TrafficStopChoice, forced = false): { ok: boolean; message: string } {
    if (this.stop.phase !== 'conversation' && !forced) {
      return { ok: false, message: 'Kein laufendes Gespräch.' };
    }
    const resolved = resolveTrafficStop(
      this.stop.phase === 'conversation' ? this.stop : { ...this.stop, phase: 'conversation' },
      choice,
    );
    this.stop = IDLE_TRAFFIC_STOP;
    this.conversationRunSec = 0;
    this.stopCooldown = 30;
    this.opts.police.endTrafficStop();
    if (choice === 'pay') {
      const fine = resolved.fine;
      if (this.opts.player.controller.cash < fine) {
        return { ok: false, message: `Zu wenig Bargeld (${fine} $ nötig).` };
      }
      this.opts.player.controller.addCash(-fine);
      this.save.updatePlayer({ cash: this.opts.player.controller.cash });
      this.opts.bus.emit('onCashTransaction', { label: 'Verkehrskontrolle: Strafe', amount: -fine, kind: 'fine' });
      this.commit({ ...this.daily, stats: { ...this.daily.stats, trafficPaid: this.daily.stats.trafficPaid + 1 } });
      this.opts.bus.emit('onNotification', {
        text: `Strafe bezahlt ($${fine}). Gute Fahrt!`,
        tone: 'info',
        durationMs: 2600,
      });
      return { ok: true, message: `Strafe bezahlt: $${fine}` };
    }
    this.opts.police.wantedSystem.addHeat(14, 'Verkehrskontrolle geflüchtet');
    this.commit({ ...this.daily, stats: { ...this.daily.stats, trafficFled: this.daily.stats.trafficFled + 1 } });
    this.opts.bus.emit('onNotification', {
      text: 'Abgehauen! Die Polizei nimmt die Verfolgung auf.',
      tone: 'danger',
      durationMs: 2800,
    });
    return { ok: true, message: 'Abgehauen – Fahndung läuft.' };
  }

  /** Position des Spielers (Auto oder zu Fuß). */
  private playerPose(): { x: number; z: number; inVehicle: boolean } {
    const active = this.opts.vehicles.active;
    if (active && !active.physics.destroyed) return { x: active.physics.x, z: active.physics.z, inVehicle: true };
    const pos = this.opts.player.controller.position;
    return { x: pos.x, z: pos.z, inVehicle: false };
  }

  /** Handy-App „Polizei“: aktueller Stand für die Anzeige. */
  getPhoneModel(): PhonePoliceModel {
    const pose = this.playerPose();
    const day = this.day;
    const wanted = this.opts.police.wantedSystem;
    const warrant = this.daily.warrant;
    const activeWarrant = warrantActive(warrant, day);
    const offer = lawyerOffer(activeWarrant ? warrant : null, day, wanted.heat);
    const lawyer = this.daily.lawyer;
    const nearCourt = Math.hypot(pose.x - COURT_POINT.x, pose.z - COURT_POINT.z) <= COURT_RADIUS;
    const stop = this.stop;
    return {
      wantedLevel: wanted.level,
      heat: Math.round(wanted.heat),
      warrant: activeWarrant && warrant ? { daysLeft: warrantDaysLeft(warrant, day), reason: warrant.reason } : null,
      lawyer: lawyer
        ? { target: lawyer.target, readyInSec: Math.max(0, Math.ceil(lawyer.readyAt - this.clock)), cost: lawyer.cost }
        : null,
      lawyerOffer: offer ? { target: offer.target, cost: offer.cost, label: offer.label } : null,
      fines: this.daily.fines.map((fine) => ({
        id: fine.id,
        reason: fine.reason,
        amount: fine.amount,
        day: fine.day,
        paid: fine.paid,
      })),
      stop:
        stop.phase === 'pull_over' || stop.phase === 'conversation'
          ? {
              phase: stop.phase,
              reason: stop.reason ?? 'speeding',
              dialog: stop.dialog,
              fine: stop.fine,
              canPay: this.opts.player.controller.cash >= stop.fine,
            }
          : null,
      nearCourt,
      courtCost: COURT_WARRANT_COST,
      canPayCourt: nearCourt && activeWarrant && this.opts.player.controller.cash >= COURT_WARRANT_COST,
      inVehicle: pose.inVehicle,
      lightsOn: this.opts.vehicles.headlightsOn,
    };
  }

  /** Aktion aus der Handy-App „Polizei“ (Touch-Knöpfe). */
  handlePhoneAction(action: PhonePoliceAction): { ok: boolean; message: string } {
    const cash = this.opts.player.controller.cash;
    if (action.type === 'traffic_pay') return this.applyTrafficChoice('pay');
    if (action.type === 'traffic_flee') return this.applyTrafficChoice('flee');
    if (action.type === 'pay_fine') {
      const result = payFine(this.daily, action.id, cash);
      if (!result.ok) {
        return { ok: false, message: `Kann nicht zahlen (${result.cost || 'offen'} $ nötig).` };
      }
      this.opts.player.controller.addCash(-result.cost);
      this.save.updatePlayer({ cash: result.cash });
      this.opts.bus.emit('onCashTransaction', { label: 'Bußgeld: Bescheid bezahlt', amount: -result.cost, kind: 'fine' });
      this.commit(result.save);
      this.opts.bus.emit('onNotification', { text: `Bußgeld bezahlt ($${result.cost}).`, tone: 'info', durationMs: 2400 });
      return { ok: true, message: `Bußgeld bezahlt: $${result.cost}` };
    }
    if (action.type === 'court_pay') {
      const pose = this.playerPose();
      const near = Math.hypot(pose.x - COURT_POINT.x, pose.z - COURT_POINT.z) <= COURT_RADIUS;
      if (!near) {
        return { ok: false, message: `Geh zum Gericht (${COURT_POINT.label}), um den Haftbefehl zu bezahlen.` };
      }
      const result = clearWarrantAtCourt(this.daily.warrant, this.day, cash);
      if (!result.ok) return { ok: false, message: `Nicht möglich (${result.cost} $ nötig).` };
      this.opts.player.controller.addCash(-result.cost);
      this.save.updatePlayer({ cash: this.opts.player.controller.cash });
      this.opts.bus.emit('onCashTransaction', { label: 'Gericht: Haftbefehl bezahlt', amount: -result.cost, kind: 'fine' });
      this.commit({
        ...this.daily,
        warrant: null,
        stats: { ...this.daily.stats, warrantsCleared: this.daily.stats.warrantsCleared + 1 },
      });
      this.opts.police.setWarrantActive(false);
      this.opts.bus.emit('onNotification', {
        text: `Haftbefehl beim Gericht bezahlt ($${result.cost}) – Akte geschlossen.`,
        tone: 'success',
        durationMs: 3200,
      });
      return { ok: true, message: `Haftbefehl erledigt ($${result.cost}).` };
    }
    if (action.type === 'call_lawyer') {
      const offer = lawyerOffer(this.daily.warrant, this.day, this.opts.police.wantedSystem.heat);
      const result = startLawyerCall(this.daily.lawyer, offer, this.clock, cash);
      if (!result.ok) return { ok: false, message: result.reason ?? 'Anruf nicht möglich.' };
      this.opts.player.controller.addCash(-(offer?.cost ?? 0));
      this.save.updatePlayer({ cash: result.cash });
      this.opts.bus.emit('onCashTransaction', {
        label: 'Anwalt: Anruf',
        amount: -(offer?.cost ?? 0),
        kind: 'purchase',
      });
      this.commit({
        ...this.daily,
        lawyer: result.pending,
        stats: { ...this.daily.stats, lawyerCalls: this.daily.stats.lawyerCalls + 1 },
      });
      this.opts.bus.emit('onPhoneCue', { kind: 'ring' });
      this.opts.bus.emit('onNotification', {
        text: `Anwalt beauftragt ($${offer?.cost ?? 0}). Er wirkt in ca. ${Math.ceil((result.pending?.readyAt ?? 0) - this.clock)} s.`,
        tone: 'info',
        durationMs: 3200,
      });
      return { ok: true, message: 'Anwalt ist unterwegs.' };
    }
    if (action.type === 'toggle_lights') {
      if (!this.opts.vehicles.active) return { ok: false, message: 'Nur im Auto möglich.' };
      const on = this.opts.vehicles.toggleHeadlights();
      this.opts.bus.emit('onNotification', {
        text: on ? 'Abblendlicht an.' : 'Abblendlicht aus – nachts gibt das Ärger!',
        tone: on ? 'info' : 'warning',
        durationMs: 2000,
      });
      this.opts.onPhoneRefresh();
      return { ok: true, message: on ? 'Abblendlicht an.' : 'Abblendlicht aus.' };
    }
    return { ok: false, message: 'Unbekannte Aktion.' };
  }

  getDebugState(): Record<string, unknown> {
    return {
      stopPhase: this.stop.phase,
      stopReason: this.stop.reason,
      stopFine: this.stop.fine,
      stopCooldown: Math.round(this.stopCooldown * 10) / 10,
      warrant: this.daily.warrant,
      warrantDaysLeft: warrantDaysLeft(this.daily.warrant, this.day),
      lawyer: this.daily.lawyer,
      fines: this.daily.fines.length,
      unpaidFines: this.daily.fines.filter((f) => !f.paid).length,
      stats: this.daily.stats,
      headlightsOn: this.opts.vehicles.headlightsOn,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.flashEl.remove();
  }
}
