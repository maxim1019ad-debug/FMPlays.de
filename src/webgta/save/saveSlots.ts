import { STORY_CHAPTERS } from '../story/storyData';
import { getActiveChapterNumber } from '../story/storyState';
import type { GameSave } from './SaveManager';

/**
 * Mehrere Spielstände im Browser (ab v7.1): drei Slots, alles in localStorage.
 * Slot 1 liegt weiter unter SAVE_KEY (nebelhafen.save.v1), damit alte Stände und
 * bestehende Tools ohne Umstellung weiter funktionieren. Slots 2 und 3 haben eigene Schlüssel.
 */
export const SAVE_KEY = 'nebelhafen.save.v1';
export const SLOTS_META_KEY = 'nebelhafen.slots.v1';
export const SLOT_IDS = [1, 2, 3] as const;
export type SlotId = (typeof SLOT_IDS)[number];
/** Höchstlänge eines Slot-Namens (Zeichen). */
export const SLOT_NAME_MAX = 24;

/** Schlüssel der Spielstand-Daten je Slot (Slot 1 = bisheriger Einzelstand). */
export function slotDataKey(id: SlotId): string {
  return id === 1 ? SAVE_KEY : `nebelhafen.slot.${id}.v1`;
}

export function isSlotId(value: unknown): value is SlotId {
  return value === 1 || value === 2 || value === 3;
}

export function defaultSlotName(id: SlotId): string {
  return `Spielstand ${id}`;
}

export interface SaveSlotsMeta {
  version: 1;
  activeSlot: SlotId;
  names: Record<SlotId, string>;
}

export function createDefaultSlotsMeta(): SaveSlotsMeta {
  return {
    version: 1,
    activeSlot: 1,
    names: {
      1: defaultSlotName(1),
      2: defaultSlotName(2),
      3: defaultSlotName(3),
    },
  };
}

/** Bereinigt einen Slot-Namen (getrimmt, ohne Steuerzeichen, max. 24 Zeichen). */
export function sanitizeSlotName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, SLOT_NAME_MAX);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeSlotsMeta(raw: unknown): SaveSlotsMeta {
  const base = createDefaultSlotsMeta();
  if (!isRecord(raw)) return base;
  const activeSlot = isSlotId(raw.activeSlot) ? raw.activeSlot : base.activeSlot;
  const namesRaw = isRecord(raw.names) ? raw.names : {};
  const names: Record<SlotId, string> = { ...base.names };
  for (const id of SLOT_IDS) {
    names[id] = sanitizeSlotName(namesRaw[String(id)], defaultSlotName(id));
  }
  return { version: 1, activeSlot, names };
}

export interface SaveSlotInfo {
  id: SlotId;
  name: string;
  empty: boolean;
  active: boolean;
  savedAt: number;
  playTimeSec: number;
  cash: number;
  chapterNumber: number | null;
  chapterLabel: string;
  savedLabel: string;
  playTimeLabel: string;
  cashLabel: string;
}

/** Kapitel-Anzeige eines Standes, z. B. „Kapitel 2 · Offene Rechnungen“. */
export function chapterLabelForSave(save: GameSave): string {
  const story = save.story;
  if (!story) return 'Kapitel 1';
  const number = getActiveChapterNumber(story);
  if (number !== null) {
    const chapter = STORY_CHAPTERS.find((entry) => entry.number === number);
    return chapter ? `Kapitel ${number} · ${chapter.title}` : `Kapitel ${number}`;
  }
  return story.finished ? 'Story abgeschlossen' : 'Kapitel 1';
}

/** Spielzeit kompakt: „2 Std. 14 Min.“, „14 Min.“ oder „unter 1 Min.“. */
export function formatPlayTime(secondsRaw: number): string {
  const seconds = Number.isFinite(secondsRaw) ? Math.max(0, Math.floor(secondsRaw)) : 0;
  if (seconds < 60) return 'unter 1 Min.';
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours} Std. ${minutes} Min.`;
  return `${minutes} Min.`;
}

/** Geld mit Tausenderpunkten, z. B. „12.345 $“. */
export function formatCash(cashRaw: number): string {
  const cash = Number.isFinite(cashRaw) ? Math.round(cashRaw) : 0;
  const sign = cash < 0 ? '-' : '';
  const digits = Math.abs(cash).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${digits} $`;
}

/** Datum/Uhrzeit der letzten Speicherung (lokal, kurz). */
export function formatLastSaved(savedAt: number): string {
  if (!Number.isFinite(savedAt) || savedAt <= 0) return 'noch nie';
  const date = new Date(savedAt);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function buildSlotInfo(
  id: SlotId,
  nameRaw: string,
  save: GameSave | null,
  active: boolean,
): SaveSlotInfo {
  const name = sanitizeSlotName(nameRaw, defaultSlotName(id));
  if (!save) {
    return {
      id,
      name,
      empty: true,
      active,
      savedAt: 0,
      playTimeSec: 0,
      cash: 0,
      chapterNumber: null,
      chapterLabel: '',
      savedLabel: 'noch nie',
      playTimeLabel: '–',
      cashLabel: '–',
    };
  }
  const chapterLabel = chapterLabelForSave(save);
  const chapterNumber = save.story ? getActiveChapterNumber(save.story) : 1;
  const playTimeSec = Math.max(0, Math.floor(save.stats?.playTimeSec ?? 0));
  const cash = Number.isFinite(save.player?.cash) ? save.player.cash : 0;
  return {
    id,
    name,
    empty: false,
    active,
    savedAt: Number.isFinite(save.savedAt) ? save.savedAt : 0,
    playTimeSec,
    cash,
    chapterNumber,
    chapterLabel,
    savedLabel: formatLastSaved(save.savedAt),
    playTimeLabel: formatPlayTime(playTimeSec),
    cashLabel: formatCash(cash),
  };
}

/** Dateiname für den Export, z. B. webgta-spielstand-1-20261219-1530.json. */
export function exportSaveFilename(slotName: string, nowMs: number): string {
  const slug =
    slotName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'spielstand';
  const date = new Date(nowMs);
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `webgta-${slug}-${stamp}.json`;
}
