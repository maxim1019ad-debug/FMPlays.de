/**
 * Reine Daten und Logik für das Fest-Update (v6.5):
 * - Kalenderlogik für echte Feiertage (Weihnachten, Advent, Silvester) + Testmodus
 * - Adventskalender mit 24 Türchen inkl. rückwirkendem Einsammeln
 * - Kleines Fest-Event „Baum schmücken“ (Kugeln sammeln, zum Baum bringen)
 * - Glühwein- und Crêpe-Kauf am Weihnachtsmarkt
 * - Silvester-Countdown, Ansprache, Neujahrsgeschenk
 * Ohne Three/DOM, dadurch deterministisch testbar.
 */
import {
  CHRISTMAS_MARKET,
  MARKET_TREE,
} from './christmasData';
import type { OutfitId } from '../player/outfits';

/* ------------------------------------------------------------------ Modus & Speicher */

export type FestivalMode = 'auto' | 'christmas' | 'silvester';

export const FESTIVAL_MODES: readonly FestivalMode[] = ['auto', 'christmas', 'silvester'];
export const FESTIVAL_MODE_LABELS: Readonly<Record<FestivalMode, string>> = {
  auto: 'Auto (Kalender)',
  christmas: 'Weihnachten testen',
  silvester: 'Silvester testen',
};

export function isFestivalMode(value: unknown): value is FestivalMode {
  return value === 'auto' || value === 'christmas' || value === 'silvester';
}

export interface FestivalSave {
  /** Geöffnete Advents-Türchen (1..24). */
  adventClaimed: number[];
  /** Jahr, für das das Neujahrsgeschenk schon abgeholt wurde (z. B. 2027). */
  nyeYear: number;
  /** Fest-Event mindestens einmal geschafft. */
  eventCompleted: boolean;
  /** Anzahl abgeschlossener Fest-Events. */
  eventRuns: number;
}

export function createDefaultFestivalSave(): FestivalSave {
  return { adventClaimed: [], nyeYear: 0, eventCompleted: false, eventRuns: 0 };
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function sanitizeFestivalSave(raw: unknown): FestivalSave {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const adventClaimed: number[] = [];
  if (Array.isArray(source.adventClaimed)) {
    for (const value of source.adventClaimed) {
      if (typeof value !== 'number' || !Number.isInteger(value)) continue;
      if (value < 1 || value > 24) continue;
      if (!adventClaimed.includes(value)) adventClaimed.push(value);
    }
  }
  adventClaimed.sort((a, b) => a - b);
  return {
    adventClaimed,
    nyeYear: clampInt(source.nyeYear, 0, 0, 9999),
    eventCompleted: source.eventCompleted === true,
    eventRuns: clampInt(source.eventRuns, 0, 0, 1e6),
  };
}

/* ------------------------------------------------------------------ Kalender & Feiertage */

export interface FestivalClock {
  /** Lokales Datum des (ggf. überschriebenen) Festtags. */
  year: number;
  month: number; // 1..12
  day: number;
  hours: number;
  minutes: number;
  seconds: number;
  timestamp: number;
  /** true = Datum/Uhrzeit kommt aus dem Testmodus, nicht aus der echten Uhr. */
  forced: boolean;
}

function clockFromDate(date: Date, forced: boolean): FestivalClock {
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hours: date.getHours(),
    minutes: date.getMinutes(),
    seconds: date.getSeconds(),
    timestamp: date.getTime(),
    forced,
  };
}

/**
 * Rechnet die echte Uhrzeit auf den Fest-Kalender um.
 * - auto: echte lokale Uhrzeit
 * - christmas: 24. Dezember, 18:00 (alle Türchen offen, Wintermarkt aktiv)
 * - silvester: 31. Dezember, startet bei 23:59:50 und läuft in Echtzeit weiter
 *   (nach 10 s ist Mitternacht, danach 1. Januar).
 */
export function resolveFestivalClock(nowMs: number, mode: FestivalMode, modeStartMs = nowMs): FestivalClock {
  const real = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  if (mode === 'christmas') {
    return clockFromDate(new Date(real.getFullYear(), 11, 24, 18, 0, 0), true);
  }
  if (mode === 'silvester') {
    const start = new Date(real.getFullYear(), 11, 31, 23, 59, 50).getTime();
    const elapsed = Math.max(0, (Number.isFinite(nowMs) ? nowMs : Date.now()) - (Number.isFinite(modeStartMs) ? modeStartMs : nowMs));
    return clockFromDate(new Date(start + elapsed), true);
  }
  return clockFromDate(real, false);
}

export interface NyeInfo {
  phase: 'none' | 'countdown' | 'midnight' | 'newyear';
  /** Jahr, in das wir feiern (z. B. 2027). */
  year: number;
  /** Sekunden bis Mitternacht (nur im Countdown). */
  secondsToMidnight: number;
  /** Sekunden seit Mitternacht (ab Mitternacht). */
  elapsedSinceMidnight: number;
}

export interface FestivalInfo {
  mode: FestivalMode;
  forced: boolean;
  clock: FestivalClock;
  /** Weihnachtszeit (1. Dezember bis 1. Januar) – Markt, Event, Glühwein/Crêpe. */
  christmasSeason: boolean;
  /** Wie viele Advents-Türchen sind heute höchstens offen (0..24). */
  adventUnlockedDay: number;
  nye: NyeInfo;
}

/** Silvester-Countdown startet am 31.12. um 23:50 Uhr. */
export const NYE_COUNTDOWN_START_SEC = (23 * 60 + 50) * 60;

export function getFestivalInfo(nowMs: number, mode: FestivalMode, modeStartMs = nowMs): FestivalInfo {
  const clock = resolveFestivalClock(nowMs, mode, modeStartMs);
  const christmasSeason =
    clock.month === 12 || (clock.month === 1 && clock.day === 1);
  let adventUnlockedDay = 0;
  if (mode !== 'auto') {
    adventUnlockedDay = 24;
  } else if (clock.month === 12) {
    adventUnlockedDay = Math.min(clock.day, 24);
  } else if (clock.month === 1 && clock.day <= 6) {
    adventUnlockedDay = 24;
  }

  let nye: NyeInfo = { phase: 'none', year: 0, secondsToMidnight: 0, elapsedSinceMidnight: 0 };
  if (clock.month === 12 && clock.day === 31) {
    const midnight = new Date(clock.year + 1, 0, 1, 0, 0, 0).getTime();
    const diffSec = (clock.timestamp - midnight) / 1000;
    if (diffSec >= 0) {
      nye = { phase: 'newyear', year: clock.year + 1, secondsToMidnight: 0, elapsedSinceMidnight: diffSec };
    } else if (-diffSec <= 600) {
      // Ab 23:50 Uhr (600 s vor Mitternacht).
      nye = { phase: 'countdown', year: clock.year + 1, secondsToMidnight: Math.ceil(-diffSec), elapsedSinceMidnight: 0 };
    }
  } else if (clock.month === 1 && clock.day === 1) {
    const elapsed = clock.hours * 3600 + clock.minutes * 60 + clock.seconds;
    nye = { phase: 'newyear', year: clock.year, secondsToMidnight: 0, elapsedSinceMidnight: elapsed };
  }

  return {
    mode,
    forced: clock.forced,
    clock,
    christmasSeason,
    adventUnlockedDay,
    nye,
  };
}

export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function nyeCountdownLabel(info: FestivalInfo): string {
  if (info.nye.phase === 'countdown') {
    return `🎆 Silvester · noch ${formatCountdown(info.nye.secondsToMidnight)} bis Mitternacht`;
  }
  if (info.nye.phase === 'newyear') {
    return `🎆 Frohes neues Jahr ${info.nye.year}!`;
  }
  return '';
}

/* ------------------------------------------------------------------ Adventskalender */

export interface AdventDayDef {
  day: number;
  title: string;
  rewardCash: number;
  /** Besonderes Extra am 24. (Outfit). */
  specialOutfit?: OutfitId;
}

const ADVENT_SMALL_REWARDS = [25, 30, 35, 40, 45, 50, 60, 30, 35, 40, 45, 50, 60, 35, 40, 45, 50, 60, 70, 40, 45, 50, 60];

/** 24 Advents-Türchen: Tage 1–23 kleine Geldbeträge, Tag 24 großes Geschenk. */
export const ADVENT_DAYS: readonly AdventDayDef[] = Array.from({ length: 24 }, (_, index) => {
  const day = index + 1;
  if (day === 24) {
    return { day, title: 'Heiligabend – großes Geschenk', rewardCash: 1000, specialOutfit: 'glitzer' as OutfitId };
  }
  return { day, title: day === 6 ? 'Nikolaus-Bonus' : `Türchen ${day}`, rewardCash: ADVENT_SMALL_REWARDS[index] ?? 30 };
});

export const ADVENT_DAY24_OUTFIT: OutfitId = 'glitzer';
export const ADVENT_DAY24_CASH = 1000;

export function adventDayDef(day: number): AdventDayDef | null {
  if (!Number.isInteger(day) || day < 1 || day > 24) return null;
  return ADVENT_DAYS[day - 1] ?? null;
}

export type AdventDoorState = 'locked' | 'open' | 'claimed';

export function adventDoorState(save: FestivalSave, day: number, info: FestivalInfo): AdventDoorState {
  if (save.adventClaimed.includes(day)) return 'claimed';
  if (day <= info.adventUnlockedDay) return 'open';
  return 'locked';
}

export interface AdventClaimResult {
  ok: boolean;
  day: number;
  reason: 'ok' | 'invalid' | 'locked' | 'claimed';
  rewardCash: number;
  specialOutfit: OutfitId | null;
  save: FestivalSave;
}

/** Öffnet ein Türchen (rein): gibt Belohnung und den neuen Spielstand zurück. */
export function claimAdventDay(
  save: FestivalSave,
  day: number,
  nowMs: number,
  mode: FestivalMode,
  modeStartMs = nowMs,
): AdventClaimResult {
  const def = adventDayDef(day);
  if (!def) {
    return { ok: false, day, reason: 'invalid', rewardCash: 0, specialOutfit: null, save };
  }
  const info = getFestivalInfo(nowMs, mode, modeStartMs);
  const state = adventDoorState(sanitizeFestivalSave(save), day, info);
  if (state === 'claimed') {
    return { ok: false, day, reason: 'claimed', rewardCash: 0, specialOutfit: null, save: sanitizeFestivalSave(save) };
  }
  if (state === 'locked') {
    return { ok: false, day, reason: 'locked', rewardCash: 0, specialOutfit: null, save: sanitizeFestivalSave(save) };
  }
  const next = sanitizeFestivalSave(save);
  next.adventClaimed = [...next.adventClaimed, day].sort((a, b) => a - b);
  return {
    ok: true,
    day,
    reason: 'ok',
    rewardCash: def.rewardCash,
    specialOutfit: def.specialOutfit ?? null,
    save: next,
  };
}

/** Fortschritt für Anzeige: wie viele Türchen sind offen/abgeholt. */
export function adventProgress(save: FestivalSave, info: FestivalInfo): { claimed: number; unlocked: number; open: number } {
  const claimed = save.adventClaimed.filter((day) => day >= 1 && day <= 24).length;
  const unlocked = info.adventUnlockedDay;
  const open = Math.max(0, unlocked - claimed);
  return { claimed, unlocked, open };
}

/* ------------------------------------------------------------------ Markt: Glühwein & Crêpe */

export const GLUEHWEIN_WARM_SECONDS = 90;
export const CREPE_HEAL_AMOUNT = 20;

export interface MarketPurchaseDef {
  id: 'gluehwein' | 'crepe';
  label: string;
  price: number;
  /** wärmt kurz (Glühwein) oder heilt ein bisschen (Crêpe). */
  kind: 'warm' | 'heal';
  warmSec: number;
  heal: number;
  /** Standpunkt vor der Bude. */
  x: number;
  z: number;
  radius: number;
  verb: string;
}

export const MARKET_PURCHASES: readonly MarketPurchaseDef[] = [
  {
    id: 'gluehwein',
    label: 'Glühwein',
    price: 4,
    kind: 'warm',
    warmSec: GLUEHWEIN_WARM_SECONDS,
    heal: 0,
    x: -21.7,
    z: -694.8,
    radius: 4.2,
    verb: 'Glühwein kaufen',
  },
  {
    id: 'crepe',
    label: 'Crêpe',
    price: 6,
    kind: 'heal',
    warmSec: 0,
    heal: CREPE_HEAL_AMOUNT,
    x: -55.2,
    z: -664.7,
    radius: 4.2,
    verb: 'Crêpe kaufen',
  },
];

export function marketPurchaseById(id: string): MarketPurchaseDef | null {
  return MARKET_PURCHASES.find((entry) => entry.id === id) ?? null;
}

/* ------------------------------------------------------------------ Schlittschuhbahn */

export const ICE_RINK = {
  id: 'schlittschuhbahn',
  label: 'Schlittschuhbahn',
  x: CHRISTMAS_MARKET.x,
  z: -664.5,
  width: 15,
  depth: 7.5,
  radius: 7.2,
} as const;

/* ------------------------------------------------------------------ Fest-Event „Baum schmücken“ */

export interface FestOrnamentDef {
  id: string;
  label: string;
  color: number;
  x: number;
  z: number;
}

export interface FestEventDef {
  id: string;
  title: string;
  npcId: string;
  timeLimitSec: number;
  rewardCash: number;
  outfitId: OutfitId;
  treeX: number;
  treeZ: number;
  treeRadius: number;
  pickupRadius: number;
  ornaments: readonly FestOrnamentDef[];
}

export const FEST_EVENT: FestEventDef = {
  id: 'baum-schmuecken',
  title: 'Baum schmücken',
  npcId: 'mira',
  timeLimitSec: 210,
  rewardCash: 450,
  outfitId: 'fest',
  treeX: MARKET_TREE.x,
  treeZ: MARKET_TREE.z,
  treeRadius: 5.5,
  pickupRadius: 3.4,
  ornaments: [
    { id: 'kugel-rot', label: 'Rote Kugel', color: 0xe23b3b, x: -54.5, z: -686 },
    { id: 'kugel-gold', label: 'Goldene Kugel', color: 0xffcf5a, x: -28.5, z: -686 },
    { id: 'kugel-blau', label: 'Blaue Kugel', color: 0x4aa8ff, x: -42, z: -655.5 },
    { id: 'kugel-gruen', label: 'Grüne Kugel', color: 0x3fbf6a, x: -58, z: -672.5 },
    { id: 'kugel-silber', label: 'Silberne Kugel', color: 0xe8eef5, x: -26.5, z: -674.5 },
  ],
};

export const FEST_EVENT_OUTFIT: OutfitId = FEST_EVENT.outfitId;

export interface FestEventState {
  phase: 'collect' | 'return';
  collected: string[];
  timeLeft: number;
}

export function createFestEventState(): FestEventState {
  return { phase: 'collect', collected: [], timeLeft: FEST_EVENT.timeLimitSec };
}

export function remainingFestOrnaments(state: FestEventState): FestOrnamentDef[] {
  return FEST_EVENT.ornaments.filter((ornament) => !state.collected.includes(ornament.id));
}

export type FestEventTickResult = 'running' | 'picked' | 'allCollected' | 'completed' | 'failed';

export interface FestEventTick {
  result: FestEventTickResult;
  picked: FestOrnamentDef | null;
}

/** Ein Frame des Fest-Events (rein, mutiert den Zustand). */
export function tickFestEvent(state: FestEventState, dt: number, x: number, z: number): FestEventTick {
  if (state.phase === 'collect') {
    // Kugeln der Reihe nach einsammeln, sobald der Spieler nah genug ist.
    for (const ornament of remainingFestOrnaments(state)) {
      if (Math.hypot(x - ornament.x, z - ornament.z) <= FEST_EVENT.pickupRadius) {
        state.collected.push(ornament.id);
        if (state.collected.length >= FEST_EVENT.ornaments.length) {
          state.phase = 'return';
          state.timeLeft = Math.max(0, state.timeLeft);
          return { result: 'allCollected', picked: ornament };
        }
        return { result: 'picked', picked: ornament };
      }
    }
    state.timeLeft = Math.max(0, state.timeLeft - Math.max(0, Number.isFinite(dt) ? dt : 0));
    if (state.timeLeft <= 0) return { result: 'failed', picked: null };
    return { result: 'running', picked: null };
  }
  // Alle Kugeln gesammelt → zurück zum großen Baum.
  if (Math.hypot(x - FEST_EVENT.treeX, z - FEST_EVENT.treeZ) <= FEST_EVENT.treeRadius) {
    return { result: 'completed', picked: null };
  }
  state.timeLeft = Math.max(0, state.timeLeft - Math.max(0, Number.isFinite(dt) ? dt : 0));
  if (state.timeLeft <= 0) return { result: 'failed', picked: null };
  return { result: 'running', picked: null };
}

export function festEventObjective(state: FestEventState): string {
  if (state.phase === 'return') return 'Zurück zum großen Baum';
  const remaining = remainingFestOrnaments(state);
  const next = remaining[0];
  return next ? `Kugel suchen: ${next.label}` : 'Zurück zum großen Baum';
}

export function festEventHudText(state: FestEventState): string {
  const remaining = remainingFestOrnaments(state).length;
  const collected = FEST_EVENT.ornaments.length - remaining;
  return `🎄 ${FEST_EVENT.title} · Kugeln ${collected}/${FEST_EVENT.ornaments.length} · Ziel: ${festEventObjective(state)} · ${formatCountdown(state.timeLeft)}`;
}

/* ------------------------------------------------------------------ Silvester */

export const NYE_GIFT_CASH = 250;

export interface NyeSpeechLine {
  speaker: string;
  text: string;
}

/** Kurze Ansprache um Mitternacht am Marktplatz. */
export const NYE_SPEECH: readonly NyeSpeechLine[] = [
  {
    speaker: 'Bürgermeisterin Elena Vogt',
    text: 'Liebe Bürgerinnen und Bürger von Neon Bay – ein bewegtes Jahr geht zu Ende.',
  },
  {
    speaker: 'Bürgermeisterin Elena Vogt',
    text: 'Danke für euren Mut, eure Hilfe und euren Zusammenhalt in unserer Stadt.',
  },
  {
    speaker: 'Bürgermeisterin Elena Vogt',
    text: 'Lasst uns gemeinsam nach vorn blicken und das neue Jahr mit Freude begrüßen.',
  },
  {
    speaker: 'Bürgermeisterin Elena Vogt',
    text: 'Guten Rutsch und ein frohes neues Jahr! Auf Neon Bay!',
  },
];

/** Feuerwerk am Himmel über dem Marktplatz (Dauer in Sekunden). */
export const FIREWORK_SHOW_SECONDS = 22;
/** Dauer der Ansprache in Sekunden. */
export const NYE_SPEECH_SECONDS = 12;

export function nyeGiftClaimable(save: FestivalSave, info: FestivalInfo): boolean {
  if (info.nye.phase !== 'newyear') return false;
  return save.nyeYear < info.nye.year;
}

/** Feiert weiter (New-Year-Zustand) – z. B. in der ersten Stunde nach Mitternacht. */
export function isNyeCelebrationWindow(info: FestivalInfo): boolean {
  return info.nye.phase === 'newyear' && info.nye.elapsedSinceMidnight <= 6 * 3600;
}
