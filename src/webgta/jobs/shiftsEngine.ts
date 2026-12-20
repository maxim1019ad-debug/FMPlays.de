import {
  SHIFT_DEFS,
  SHIFT_MAX_RANK,
  SHIFT_TIME_LIMIT_SEC,
  createDefaultShiftSave,
  sanitizeShiftSave,
  shiftOrderCount,
  shiftPayMultiplier,
  shiftRankForShifts,
  shiftRankLabel,
  shiftTip,
  shiftsToNextRank,
  type ShiftJobId,
  type ShiftJobProgress,
  type ShiftOrderTemplate,
  type ShiftSave,
  type ShiftSettlement,
  type ShiftStop,
} from './shiftsData.ts';

/** Momentaufnahme für einen Simulationsschritt (ohne Three/DOM). */
export interface ShiftTickContext {
  x: number;
  z: number;
  speed: number;
  inVehicle: boolean;
  inJobVehicle: boolean;
  vehicleDestroyed: boolean;
  playerDead: boolean;
  wantedLevel: number;
}

export type ShiftSignal =
  | { type: 'objective'; jobId: ShiftJobId; message: string }
  | { type: 'progress'; jobId: ShiftJobId; message: string }
  | { type: 'orderComplete'; jobId: ShiftJobId; orderLabel: string; pay: number; tip: number; message: string }
  | { type: 'shiftComplete'; jobId: ShiftJobId; settlement: ShiftSettlement; message: string };

export interface ShiftActiveInfo {
  id: ShiftJobId;
  rank: number;
  rankLabel: string;
  timeLeftSec: number;
  ordersDone: number;
  maxOrders: number;
  km: number;
  basePay: number;
  /** Bereits verdienter Rangbonus (Summe der Aufschläge je Auftrag). */
  rankBonus: number;
  tipTotal: number;
  orderLabel: string;
  orderIndex: number;
  stepIndex: number;
  stepTotal: number;
  target: ShiftStop | null;
  holdSec: number;
  holdNeed: number;
  progressFrac: number;
  tipEstimate: number;
  message: string;
  inJobVehicle: boolean;
}

interface ActiveShift {
  id: ShiftJobId;
  rank: number;
  timeLeftSec: number;
  ordersDone: number;
  maxOrders: number;
  kmMeters: number;
  tipTotal: number;
  basePay: number;
  /** Aufschlag durch den Rang je Auftrag (pay - order.pay), nicht doppelt in finish(). */
  rankBonus: number;
  order: ShiftOrderTemplate;
  stepIndex: number;
  holdSec: number;
  orderElapsedSec: number;
  lastX: number;
  lastZ: number;
  hasLast: boolean;
  inJobVehicle: boolean;
}

function dist2(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Reiner Zustandsautomat für Schicht-Jobs (ab v6.2).
 * Keine Three-/DOM-Abhängigkeit – dadurch vollständig testbar.
 */
export class ShiftsEngine {
  private readonly random: () => number;
  private active: ActiveShift | null = null;
  private progress: Record<ShiftJobId, ShiftJobProgress>;
  lastSettlement: ShiftSettlement | null = null;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.progress = createDefaultShiftSave().jobs;
  }

  get isActive(): boolean {
    return this.active !== null;
  }

  get activeId(): ShiftJobId | null {
    return this.active?.id ?? null;
  }

  getProgress(id: ShiftJobId): ShiftJobProgress {
    return { ...(this.progress[id] ?? createDefaultShiftSave().jobs[id]) };
  }

  getAllProgress(): ShiftSave {
    const out = createDefaultShiftSave();
    for (const id of Object.keys(out.jobs) as ShiftJobId[]) {
      out.jobs[id] = { ...this.progress[id] };
    }
    return out;
  }

  getRankLabel(id: ShiftJobId): string {
    return shiftRankLabel(this.progress[id]?.rank ?? 1);
  }

  reset(): void {
    this.active = null;
    this.progress = createDefaultShiftSave().jobs;
    this.lastSettlement = null;
  }

  /** Lädt gespeicherten Fortschritt; alte Stände ohne shifts starten bei Rang 1. */
  restore(raw: unknown): void {
    this.active = null;
    this.progress = sanitizeShiftSave(raw).jobs;
    this.lastSettlement = null;
  }

  serialize(): ShiftSave {
    return this.getAllProgress();
  }

  private eligibleOrders(id: ShiftJobId, rank: number): ShiftOrderTemplate[] {
    const all = SHIFT_DEFS[id].orders;
    const unlocked = all.filter((order) => order.minRank <= rank);
    return unlocked.length > 0 ? unlocked : [...all];
  }

  private pickOrder(id: ShiftJobId, rank: number, index: number): ShiftOrderTemplate {
    const pool = this.eligibleOrders(id, rank);
    const offset = Math.floor(this.random() * pool.length);
    const start = (this.progress[id]?.shifts ?? 0) + index;
    return pool[(start + offset) % pool.length] ?? pool[0]!;
  }

  /** Startet eine Schicht am festen Job-Standort (Fahrzeug stellt das Laufzeitsystem). */
  start(id: ShiftJobId): boolean {
    if (this.active) return false;
    const prog = this.progress[id];
    const rank = Math.max(1, Math.min(SHIFT_MAX_RANK, prog.rank || 1));
    const maxOrders = shiftOrderCount(rank);
    const order = this.pickOrder(id, rank, 0);
    this.active = {
      id,
      rank,
      timeLeftSec: SHIFT_TIME_LIMIT_SEC,
      ordersDone: 0,
      maxOrders,
      kmMeters: 0,
      tipTotal: 0,
      basePay: 0,
      rankBonus: 0,
      order,
      stepIndex: 0,
      holdSec: 0,
      orderElapsedSec: 0,
      lastX: 0,
      lastZ: 0,
      hasLast: false,
      inJobVehicle: false,
    };
    this.lastSettlement = null;
    return true;
  }

  /** Beendet die Schicht regulär (z. B. per Handy) und rechnet ab. */
  endShift(): ShiftSettlement | null {
    if (!this.active) return null;
    return this.finish('manual');
  }

  /** Bricht die Schicht ohne Abrechnung ab (z. B. Story-Start). */
  cancel(): ShiftJobId | null {
    if (!this.active) return null;
    const id = this.active.id;
    this.active = null;
    return id;
  }

  private finish(reason: ShiftSettlement['reason']): ShiftSettlement {
    const a = this.active!;
    this.active = null;
    const def = SHIFT_DEFS[a.id];
    const rankBonus = a.rankBonus;
    const total = a.basePay + rankBonus + a.tipTotal;
    const km = Math.round(a.kmMeters / 100) / 10;
    const prog = this.progress[a.id];
    const rankBefore = a.rank;
    const counts = reason !== 'aborted';
    if (counts) prog.shifts += 1;
    prog.orders += a.ordersDone;
    prog.tips += a.tipTotal;
    if (total > prog.bestPay) prog.bestPay = total;
    const rankAfter = Math.max(rankBefore, shiftRankForShifts(prog.shifts));
    prog.rank = Math.min(SHIFT_MAX_RANK, rankAfter);
    const settlement: ShiftSettlement = {
      jobId: a.id,
      reason,
      orders: a.ordersDone,
      km,
      tip: a.tipTotal,
      basePay: a.basePay,
      rankBonus,
      total,
      rankBefore,
      rankAfter: prog.rank,
      rankUp: prog.rank > rankBefore,
      shifts: prog.shifts,
      shiftsToNextRank: shiftsToNextRank(prog.shifts, prog.rank),
    };
    this.lastSettlement = settlement;
    void def;
    return settlement;
  }

  private loadNextOrder(a: ActiveShift): void {
    a.order = this.pickOrder(a.id, a.rank, a.ordersDone);
    a.stepIndex = 0;
    a.holdSec = 0;
    a.orderElapsedSec = 0;
  }

  tick(dt: number, ctx: ShiftTickContext, out: ShiftSignal[]): void {
    const a = this.active;
    if (!a) return;
    if (!Number.isFinite(dt) || dt <= 0) return;

    // Schichtzeit läuft weiter.
    a.timeLeftSec = Math.max(0, a.timeLeftSec - dt);

    // Nur im Job-Fahrzeug zählt die Fahrstrecke; Teleports werden ignoriert.
    if (ctx.inVehicle && ctx.inJobVehicle) {
      if (a.hasLast) {
        const moved = dist2(ctx.x, ctx.z, a.lastX, a.lastZ);
        if (moved <= 15) a.kmMeters += moved;
      }
      a.lastX = ctx.x;
      a.lastZ = ctx.z;
      a.hasLast = true;
    } else {
      a.hasLast = false;
    }
    a.inJobVehicle = ctx.inVehicle && ctx.inJobVehicle;

    // Abbruch durch Aus, Verhaftung oder zerstörtes Fahrzeug.
    if (ctx.playerDead || ctx.wantedLevel >= 3 || ctx.vehicleDestroyed) {
      const settlement = this.finish('aborted');
      out.push({
        type: 'shiftComplete',
        jobId: a.id,
        settlement,
        message: ctx.vehicleDestroyed
          ? 'Schicht abgebrochen: Fahrzeug zerstört.'
          : ctx.playerDead
            ? 'Schicht abgebrochen: ausgeschieden.'
            : 'Schicht abgebrochen: Fahndung zu hoch.',
      });
      return;
    }

    const stop = a.order.stops[a.stepIndex];
    if (stop) {
      a.orderElapsedSec += dt;
      const near = dist2(ctx.x, ctx.z, stop.x, stop.z) <= stop.radius;
      const canAct = near && a.inJobVehicle && ctx.speed <= stop.maxSpeed && !ctx.vehicleDestroyed;
      if (canAct) {
        a.holdSec = Math.min(stop.holdSec, a.holdSec + dt);
      } else if (a.holdSec > 0) {
        a.holdSec = Math.max(0, a.holdSec - dt * 2);
      }
      if (a.holdSec >= stop.holdSec - 1e-6) {
        a.holdSec = 0;
        a.stepIndex += 1;
        if (a.stepIndex >= a.order.stops.length) {
          this.completeOrder(a, out);
          if (!this.active) return;
        } else {
          const next = a.order.stops[a.stepIndex];
          out.push({
            type: 'progress',
            jobId: a.id,
            message: next ? `${stop.label} erledigt – weiter: ${next.label}` : `${stop.label} erledigt`,
          });
        }
      }
    }

    // Zeitlimit der Schicht: Abrechnung mit dem, was geschafft ist.
    if (this.active && a.timeLeftSec <= 0) {
      const settlement = this.finish('timeout');
      out.push({
        type: 'shiftComplete',
        jobId: a.id,
        settlement,
        message: `Schicht beendet: ${settlement.orders} Aufträge, ${settlement.km.toFixed(1)} km, ${settlement.total} $ Lohn.`,
      });
    }
  }

  private completeOrder(a: ActiveShift, out: ShiftSignal[]): void {
    const order = a.order;
    const remaining = Math.max(0, order.timeLimitSec - a.orderElapsedSec);
    const maxTip = Math.round(order.pay * 0.5);
    const tip = shiftTip(remaining, order.timeLimitSec, maxTip);
    const pay = Math.round(order.pay * shiftPayMultiplier(a.rank));
    // Grundlohn roh summieren, Rangaufschlag getrennt: die Abrechnung addiert ihn nur einmal.
    a.basePay += order.pay;
    a.rankBonus += pay - order.pay;
    a.tipTotal += tip;
    a.ordersDone += 1;
    out.push({
      type: 'orderComplete',
      jobId: a.id,
      orderLabel: order.label,
      pay,
      tip,
      message: `Auftrag erledigt: ${order.label} (+${pay} $${tip > 0 ? `, +${tip} $ Trinkgeld` : ''})`,
    });
    if (a.ordersDone >= a.maxOrders) {
      const settlement = this.finish('complete');
      out.push({
        type: 'shiftComplete',
        jobId: a.id,
        settlement,
        message: `Schicht geschafft: ${settlement.orders} Aufträge, ${settlement.km.toFixed(1)} km, ${settlement.total} $ Lohn.`,
      });
      return;
    }
    this.loadNextOrder(a);
    out.push({
      type: 'objective',
      jobId: a.id,
      message: `Auftrag ${a.ordersDone + 1}/${a.maxOrders}: ${a.order.label} – ${a.order.stops[0]?.label ?? ''}`,
    });
  }

  getTarget(): (ShiftStop & { orderLabel: string }) | null {
    const a = this.active;
    if (!a) return null;
    const stop = a.order.stops[a.stepIndex];
    return stop ? { ...stop, orderLabel: a.order.label } : null;
  }

  getActiveInfo(): ShiftActiveInfo | null {
    const a = this.active;
    if (!a) return null;
    const stop = a.order.stops[a.stepIndex] ?? null;
    const remaining = Math.max(0, a.order.timeLimitSec - a.orderElapsedSec);
    const tipEstimate = shiftTip(remaining, a.order.timeLimitSec, Math.round(a.order.pay * 0.5));
    const orderIndex = Math.round(a.rank) >= 1 ? a.ordersDone + 1 : a.ordersDone;
    let message: string;
    if (!a.inJobVehicle) {
      message = 'Bitte in das Job-Fahrzeug einsteigen.';
    } else if (stop) {
      const verb =
        stop.kind === 'pickup'
          ? 'abholen'
          : stop.kind === 'stop'
            ? 'anhalten'
            : stop.kind === 'collect'
              ? 'Tonnen sammeln'
              : stop.kind === 'hook'
                ? 'Auto anhängen'
                : 'Ladung abgeben';
      message = `Auftrag ${a.ordersDone + 1}/${a.maxOrders}: ${a.order.label} – ${stop.label} (${verb})`;
    } else {
      message = `Auftrag ${a.ordersDone + 1}/${a.maxOrders}: ${a.order.label}`;
    }
    return {
      id: a.id,
      rank: a.rank,
      rankLabel: shiftRankLabel(a.rank),
      timeLeftSec: a.timeLeftSec,
      ordersDone: a.ordersDone,
      maxOrders: a.maxOrders,
      km: Math.round(a.kmMeters / 100) / 10,
      basePay: a.basePay,
      rankBonus: a.rankBonus,
      tipTotal: a.tipTotal,
      orderLabel: a.order.label,
      orderIndex,
      stepIndex: a.stepIndex,
      stepTotal: a.order.stops.length,
      target: stop,
      holdSec: a.holdSec,
      holdNeed: stop?.holdSec ?? 0,
      progressFrac: 1 - a.timeLeftSec / SHIFT_TIME_LIMIT_SEC,
      tipEstimate,
      message,
      inJobVehicle: a.inJobVehicle,
    };
  }
}
