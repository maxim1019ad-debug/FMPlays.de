import { EMOTE_IDS, EMOTE_LABELS, type ChatEntry, type EmoteId } from './protocol.ts';

/** Schnellnachrichten für Chat (im Spiel und in der Lobby). */
export const QUICK_CHAT_MESSAGES: readonly string[] = ['Hallo', 'Folge mir', 'Rennen?', 'Coop?', 'Hilfe!', 'Danke'];

/** Kurze Emote-Auswahl für die HUD-Leiste: winken, hupen, tanzen. */
export const QUICK_EMOTE_IDS: readonly EmoteId[] = ['wave', 'horn', 'dance'];

export function isQuickEmote(id: string): boolean {
  return (QUICK_EMOTE_IDS as readonly string[]).includes(id) && (EMOTE_IDS as readonly string[]).includes(id);
}

/** Entfernt Chat-Nachrichten stummgeschalteter Spieler. */
export function filterMutedChat(entries: readonly ChatEntry[], mutedIds: readonly string[]): ChatEntry[] {
  if (mutedIds.length === 0) return entries.map((entry) => ({ ...entry }));
  const muted = new Set(mutedIds);
  return entries.filter((entry) => !muted.has(entry.from)).map((entry) => ({ ...entry }));
}

/** Label für die Emote-Anzeige (Fallback auf die rohe ID). */
export function emoteLabel(id: EmoteId): string {
  return EMOTE_LABELS[id] ?? id;
}
