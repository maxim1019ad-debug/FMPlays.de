/**
 * Web GTA – Heist-Ablauf (v7.4), rein und ohne Three/DOM:
 * Planung → Vorbereitung → Durchführung (Wachen, Alarm-Zeitfenster, Beute) → Flucht → Versteck.
 */
import {
  alarmHeatFor,
  alarmWindowSec,
  finalWantedHeat,
  guardCountFor,
  HEIST_CREW_DEFS,
  HEIST_ENTRY_MODS,
  HEIST_HIDEOUT_RADIUS,
  HEIST_INTERACT_RADIUS,
  HEIST_LOOT_RADIUS,
  HEIST_PREP_DEFS,
  HEIST_SHOOTER_DELAY_SEC,
  heistCrewCost,
  heistDifficulty,
  heistEntryLabel,
  heistPrepCost,
  heistRecord,
  heistStarsForHeat,
  lootAmountFor,
  type HeistCrewId,
  type HeistDef,
  type HeistEntryKind,
  type HeistId,
  type HeistPhase,
  type HeistPrepId,
  type HeistSave,
  type HeistVec,
} from './heistData.ts';

export interface HeistPlan {
  entry: HeistEntryKind;
  crew: HeistCrewId[];
  prep: HeistPrepId[];
}

export function createDefaultHeistPlan(): HeistPlan {
  return { entry: 'backyard', crew: [], prep: [] };
}

export interface HeistResult {
  success: boolean;
  loot: number;
  heat: number;
  stars: number;
  clean: boolean;
  spent: number;
  net: number;
  reason: string | null;
}

export interface HeistSession {
  heistId: HeistId;
  phase: HeistPhase;
  plan: HeistPlan;
  /** Schwierigkeitsstufe = bisherige erfolgreiche Durchführungen. */
  difficulty: number;
  startedAtSec: number;
  /** Bereits gezahlte Crew-Gebühren und Vorbereitungskosten. */
  spent: number;
  /** Aktuelles Alarm-Zeitfenster (Sekunden) und Restzeit. */
  alarmWindow: number;
  windowLeft: number;
  alarm: boolean;
  alarmReason: string | null;
  lootTaken: boolean;
  lootProgressSec: number;
  guardsRequired: number;
  guardsDown: number;
  lethalDowns: number;
  shooterTimer: number;
  shooterDone: boolean;
  heat: number;
  result: HeistResult | null;
  log: string[];
}

export interface HeistPrepBuyResult {
  ok: boolean;
  cost: number;
  reason: 'cash' | 'phase' | 'owned' | 'unknown' | null;
}

export type HeistEvent =
  | { type: 'execution' }
  | { type: 'alarm'; reason: string }
  | { type: 'shooterGuard' }
  | { type: 'loot'; loot: number }
  | { type: 'escape'; result: HeistResult }
  | { type: 'failed'; reason: string };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function createHeistSession(
  def: HeistDef,
  save: HeistSave,
  opts: { nowSec?: number; plan?: HeistPlan } = {},
): HeistSession {
  const plan = opts.plan
    ? { entry: opts.plan.entry, crew: [...opts.plan.crew], prep: [...opts.plan.prep] }
    : createDefaultHeistPlan();
  const difficulty = heistDifficulty(save, def.id);
  return {
    heistId: def.id,
    phase: 'planning',
    plan,
    difficulty,
    startedAtSec: Number.isFinite(opts.nowSec) ? Math.max(0, opts.nowSec as number) : 0,
    spent: 0,
    alarmWindow: 0,
    windowLeft: 0,
    alarm: false,
    alarmReason: null,
    lootTaken: false,
    lootProgressSec: 0,
    guardsRequired: 0,
    guardsDown: 0,
    lethalDowns: 0,
    shooterTimer: 0,
    shooterDone: true,
    heat: 0,
    result: null,
    log: [],
  };
}

/* ------------------------------------------------------------------ Planung */

/** Zugang wählen (nur während der Planung). */
export function planSetEntry(session: HeistSession, entry: HeistEntryKind): boolean {
  if (session.phase !== 'planning') return false;
  if (session.plan.entry === entry) return true;
  session.plan.entry = entry;
  return true;
}

/** Verbündeten anrufen bzw. abwählen (nur während der Planung, Gebühr fällt beim Start der Vorbereitung an). */
export function planToggleCrew(session: HeistSession, crewId: HeistCrewId): boolean {
  if (session.phase !== 'planning') return false;
  if (!HEIST_CREW_DEFS[crewId]) return false;
  const index = session.plan.crew.indexOf(crewId);
  if (index >= 0) session.plan.crew.splice(index, 1);
  else session.plan.crew.push(crewId);
  return true;
}

/** Zahlt die Crew-Gebühren und startet die Vorbereitung. */
export function beginPrep(
  session: HeistSession,
  cash: number,
): { ok: boolean; cost: number; reason: 'phase' | 'cash' | null } {
  if (session.phase !== 'planning') return { ok: false, cost: 0, reason: 'phase' };
  const cost = heistCrewCost(session.plan.crew);
  const available = Number.isFinite(cash) ? cash : 0;
  if (available < cost) return { ok: false, cost, reason: 'cash' };
  session.spent += cost;
  session.phase = 'prep';
  for (const id of session.plan.crew) {
    const line = HEIST_CREW_DEFS[id]?.callLine;
    if (line) session.log.push(line);
  }
  session.log.push(`Planung: ${HEIST_ENTRY_MODS[session.plan.entry].label}, Crew ${session.plan.crew.length}.`);
  return { ok: true, cost, reason: null };
}

/* ------------------------------------------------------------------ Vorbereitung */

/** Besorgt ein Vorbereitungs-Teil (zahlt die Kosten) – nur in der Vorbereitung. */
export function buyPrep(
  session: HeistSession,
  prepId: HeistPrepId,
  cash: number,
): HeistPrepBuyResult {
  const def = HEIST_PREP_DEFS[prepId];
  if (!def) return { ok: false, cost: 0, reason: 'unknown' };
  if (session.phase !== 'prep') return { ok: false, cost: def.cost, reason: 'phase' };
  if (session.plan.prep.includes(prepId)) return { ok: false, cost: def.cost, reason: 'owned' };
  const available = Number.isFinite(cash) ? cash : 0;
  if (available < def.cost) return { ok: false, cost: def.cost, reason: 'cash' };
  session.plan.prep.push(prepId);
  session.spent += def.cost;
  session.log.push(`Vorbereitet: ${def.name}.`);
  return { ok: true, cost: def.cost, reason: null };
}

/** Zwischensumme der noch offenen Vorbereitungskosten (für Anzeige/Tests). */
export function planCosts(plan: HeistPlan): { crew: number; prep: number; total: number } {
  const crew = heistCrewCost(plan.crew);
  const prep = heistPrepCost(plan.prep);
  return { crew, prep, total: crew + prep };
}

/* ------------------------------------------------------------------ Durchführung */

/** Startet die Durchführung: Alarm-Zeitfenster, Wachenzahl und Schütze-Hilfe werden festgelegt. */
export function beginExecution(session: HeistSession, def: HeistDef): boolean {
  if (session.phase !== 'prep' || session.heistId !== def.id) return false;
  const { entry, prep, crew } = session.plan;
  session.phase = 'execution';
  session.alarmWindow = alarmWindowSec(def, entry, prep, crew, session.difficulty);
  session.windowLeft = session.alarmWindow;
  session.guardsRequired = guardCountFor(def, entry, session.difficulty);
  session.guardsDown = 0;
  session.lethalDowns = 0;
  session.lootTaken = false;
  session.lootProgressSec = 0;
  session.alarm = false;
  session.alarmReason = null;
  session.heat = 0;
  session.shooterDone = !crew.includes('shooter');
  session.shooterTimer = session.shooterDone ? 0 : HEIST_SHOOTER_DELAY_SEC;
  session.log.push(
    `Durchführung gestartet (${heistEntryLabel(def, entry)}): Zeitfenster ${session.alarmWindow} s, ${session.guardsRequired} Wachen.`,
  );
  return true;
}

/** Löst den Alarm aus (Zeitfenster abgelaufen, Sprengsatz, Wache niedergestreckt). */
export function triggerAlarm(session: HeistSession, def: HeistDef, reason: string): boolean {
  if (session.phase !== 'execution' && session.phase !== 'escape') return false;
  if (session.alarm) return false;
  session.alarm = true;
  session.alarmReason = reason;
  session.heat = alarmHeatFor(
    def,
    session.plan.entry,
    session.plan.prep,
    session.plan.crew,
    session.difficulty,
    session.lethalDowns,
  );
  session.log.push(`Alarm! ${reason}`);
  return true;
}

/** Eine Wache ist ausgeschaltet (tödlich = löst Alarm aus und erhöht die Fahndung). */
export function guardDefeated(session: HeistSession, def: HeistDef, lethal = true): boolean {
  if (session.phase !== 'execution' && session.phase !== 'escape') return false;
  session.guardsDown += 1;
  if (lethal) {
    session.lethalDowns += 1;
    if (!session.alarm) triggerAlarm(session, def, 'Wache niedergestreckt');
    else {
      session.heat = alarmHeatFor(
        def,
        session.plan.entry,
        session.plan.prep,
        session.plan.crew,
        session.difficulty,
        session.lethalDowns,
      );
    }
  }
  session.log.push(lethal ? `Wache ausgeschaltet (${session.lethalDowns} laut).` : 'Wache lautlos ausgeschaltet.');
  return true;
}

function distance(a: HeistVec, b: HeistVec): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Ein Simulationsschritt: Zugang, Schütze, Alarm-Zeitfenster, Beute, Flucht ins Versteck. */
export function tickHeist(
  session: HeistSession,
  def: HeistDef,
  dt: number,
  pos: HeistVec,
): HeistEvent[] {
  const events: HeistEvent[] = [];
  if (session.heistId !== def.id) return events;
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;

  if (session.phase === 'prep') {
    if (distance(pos, def.entryPoints[session.plan.entry]) <= HEIST_INTERACT_RADIUS) {
      if (beginExecution(session, def)) events.push({ type: 'execution' });
    }
    return events;
  }

  if (session.phase === 'execution') {
    // Schütze der Crew schaltet nach kurzer Zeit eine Wache aus – ohne Alarm.
    if (!session.shooterDone) {
      session.shooterTimer -= step;
      if (session.shooterTimer <= 0) {
        session.shooterDone = true;
        if (session.guardsDown < session.guardsRequired) {
          session.guardsDown += 1;
          session.log.push('Schütze schaltet eine Wache aus.');
          events.push({ type: 'shooterGuard' });
        }
      }
    }

    // Beute nehmen: am Beutepunkt bleiben, bis die Beute-Zeit voll ist.
    if (!session.lootTaken) {
      if (distance(pos, def.loot) <= HEIST_LOOT_RADIUS) {
        if (!session.alarm && session.plan.prep.includes('explosive')) {
          if (triggerAlarm(session, def, 'Sprengsatz')) {
            events.push({ type: 'alarm', reason: 'Sprengsatz' });
          }
        }
        session.lootProgressSec += step;
        const need = def.lootTimeSec + session.difficulty * 0.4;
        if (session.lootProgressSec >= need) {
          session.lootTaken = true;
          session.phase = 'escape';
          session.lootProgressSec = need;
          const loot = lootAmountFor(def, session.plan.entry, session.plan.prep, session.difficulty);
          session.log.push(`Beute gesichert: ${loot} $.`);
          events.push({ type: 'loot', loot });
          return events;
        }
      } else if (session.lootProgressSec > 0) {
        session.lootProgressSec = Math.max(0, session.lootProgressSec - step);
      }
    }

    // Alarm-Zeitfenster läuft, solange kein Alarm ausgelöst wurde.
    if (!session.alarm && session.phase === 'execution') {
      session.windowLeft = Math.max(0, session.windowLeft - step);
      if (session.windowLeft <= 0) {
        if (triggerAlarm(session, def, 'Zeitfenster abgelaufen')) {
          events.push({ type: 'alarm', reason: 'Zeitfenster abgelaufen' });
        }
      }
    }
    return events;
  }

  if (session.phase === 'escape') {
    if (distance(pos, def.hideout) <= HEIST_HIDEOUT_RADIUS) {
      const clean = !session.alarm && session.lethalDowns === 0 && !session.plan.prep.includes('explosive');
      const loot = lootAmountFor(def, session.plan.entry, session.plan.prep, session.difficulty);
      const heat = finalWantedHeat(
        def,
        session.plan.entry,
        session.plan.prep,
        session.plan.crew,
        session.difficulty,
        { alarm: session.alarm, lethalDowns: session.lethalDowns, clean },
      );
      session.heat = heat;
      const stars = heistStarsForHeat(heat);
      const result: HeistResult = {
        success: true,
        loot,
        heat,
        stars,
        clean,
        spent: session.spent,
        net: loot - session.spent,
        reason: null,
      };
      session.result = result;
      session.phase = 'done';
      session.log.push(
        clean
          ? `Sauber entkommen: ${loot} $, keine Sterne.`
          : `Entkommen: ${loot} $, Fahndung ${heat}/100 (${stars} Sterne).`,
      );
      events.push({ type: 'escape', result });
    }
  }
  return events;
}

/** Bricht den Heist ab bzw. lässt ihn scheitern (Tod, Story-Mission, Zeit, Abbruch). */
export function failHeist(session: HeistSession, def: HeistDef, reason: string): boolean {
  if (session.phase === 'done' || session.phase === 'failed') return false;
  if (session.heistId !== def.id) return false;
  session.phase = 'failed';
  session.result = {
    success: false,
    loot: 0,
    heat: 0,
    stars: 0,
    clean: false,
    spent: session.spent,
    net: -session.spent,
    reason,
  };
  session.log.push(`Gescheitert: ${reason}`);
  return true;
}

/** Aktuelles Navigationsziel des Heists. */
export function heistObjective(session: HeistSession, def: HeistDef): { x: number; z: number; label: string } | null {
  if (session.heistId !== def.id) return null;
  if (session.phase === 'planning') {
    return { x: def.table.x, z: def.table.z, label: `${def.name}: Planung am Tisch` };
  }
  if (session.phase === 'prep') {
    const entry = session.plan.entry;
    const missing = (['lockpick', 'explosive', 'getaway'] as const)
      .filter((id) => !session.plan.prep.includes(id))
      .map((id) => def.prepSpots[id]);
    const entryPoint = def.entryPoints[entry];
    const entryDist = distance(entryPoint, def.table);
    const hasNearbySpot = missing.some((spot) => distance(spot, def.table) < entryDist);
    return {
      x: entryPoint.x,
      z: entryPoint.z,
      label: `Durchführung: ${heistEntryLabel(def, entry)} (${def.name})${hasNearbySpot ? ' · Vorbereitung optional' : ''}`,
    };
  }
  if (session.phase === 'execution') {
    return {
      x: def.loot.x,
      z: def.loot.z,
      label: `${def.name}: ${def.loot.label} (${Math.ceil(session.lootProgressSec)}/${Math.ceil(def.lootTimeSec)} s)`,
    };
  }
  if (session.phase === 'escape') {
    return { x: def.hideout.x, z: def.hideout.z, label: `Flucht: ${def.hideout.label}` };
  }
  return null;
}

/** Kurzer Statustext für Panel/Notizen. */
export function heistStatusLine(session: HeistSession, def: HeistDef): string {
  if (session.phase === 'prep') {
    const prep = (['lockpick', 'explosive', 'getaway'] as const)
      .map((id) => `${HEIST_PREP_DEFS[id].name} ${session.plan.prep.includes(id) ? '✓' : '○'}`)
      .join(' · ');
    return `Zugang ${heistEntryLabel(def, session.plan.entry)} · ${prep}`;
  }
  if (session.phase === 'execution') {
    if (session.alarm) return `ALARM (${session.alarmReason ?? 'ausgelöst'}) – Beute nehmen und weg!`;
    return `Zeitfenster ${Math.ceil(session.windowLeft)} s · Beute ${Math.floor(session.lootProgressSec)}/${Math.ceil(def.lootTimeSec)} s`;
  }
  if (session.phase === 'escape') {
    return session.alarm ? `Fahndung! Raus zu: ${def.hideout.label}` : `Beute sicher – zum Versteck: ${def.hideout.label}`;
  }
  return '';
}

/** Fahndungshitze, die durch den Alarm mindestens entsteht (für die Polizei-Anbindung). */
export function currentAlarmHeat(session: HeistSession): number {
  return clamp(Math.round(session.heat), 0, 100);
}

/** Für Tests/Anzeige: aktueller Fortschritt in der Wiederholung. */
export function heistRepeatInfo(save: HeistSave, id: HeistId): { completed: number; failed: number; bestLoot: number } {
  const rec = heistRecord(save, id);
  return { completed: rec.completed, failed: rec.failed, bestLoot: rec.bestLoot };
}
