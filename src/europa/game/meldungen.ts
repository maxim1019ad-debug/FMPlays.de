// Meldungen für den Spieler: Wichtiges bleibt groß (Banner), Routine läuft kurz im Ticker,
// gleiche Meldungen in kurzer Zeit werden zusammengefasst, der Verlauf zeigt die letzten 20.
import {totalUnits} from '../core/balance';
import type {GameEvent, GameState} from '../core/types';
import type {StorageLike} from './storage';

/** Einstufung einer Meldung: wichtig = Banner, routine = kurzer Ticker, normal = nur Verlauf. */
export type MeldungsStufe = 'wichtig' | 'routine' | 'normal';

export interface VerlaufEintrag {
  text: string;
  /** Erster Spieltag (Tick) der Meldung bzw. der Gruppe. */
  vonTick: number;
  /** Letzter Spieltag (Tick). */
  bisTick: number;
  /** Wie viele gleiche Meldungen zusammengefasst sind (1 = nicht zusammengefasst). */
  anzahl: number;
  stufe: MeldungsStufe;
  wichtig: boolean;
  /** v7.7: Eigene Stadt an die KI verloren (roter Rand in der Ereigniszeile). */
  verlust?: boolean;
  /** v7.8: Stimmung der Meldung fuer Farbe in der Ereigniszeile (gruen = gut, rot = schlecht). */
  stimmung?: 'gut' | 'schlecht';
  quelle: GameEvent[];
}

/** So viele Meldungen zeigt der Verlauf im Panel. */
export const MELDUNGEN_VERLAUF_ANZAHL = 20;
/** Gleiche Routine-Meldungen innerhalb dieser Zahl Spieltage werden zusammengefasst. */
export const MELDUNGEN_KOMBI_FENSTER = 2;
/** Browser-Speicher: Filter „Nur wichtige Meldungen“ (1 = an, sonst aus). */
export const NUR_WICHTIG_SPEICHER = 'europa-krone.meldungen.nur-wichtig';

/** Meldungstext, wenn einem Land die Truppen ausgehen (wichtig). */
export function ohneTruppenText(nationName: string): string {
  return `${nationName} hat keine Truppen mehr! Baue neue Truppen.`;
}

/**
 * Einstufung einer Meldung für den Spieler:
 * - wichtig: Angriff auf eigene Stadt, Stadt verloren/erobert, Forschung fertig, keine Truppen
 *   mehr, Krieg an/gegen uns, Annexion/Sieg, eigenes Zufallsereignis.
 * - routine: eigene Truppenbewegungen (Marsch, Angriff, Ankunft, Verstärkung) und eigener Bau.
 * - normal: alles andere (nur im Verlauf, wenn „Nur wichtige Meldungen“ aus ist).
 */
export function meldungsStufe(event: GameEvent, humanNationId: string | null): MeldungsStufe {
  const human = humanNationId;
  if (!human) return 'normal';
  const actor = event.actorId === human;
  const target = event.targetId === human;
  const beteiligt = actor || target || event.fuerNationId === human;
  const text = event.text;
  switch (event.type) {
    case 'capture':
      // Eigene Stadt erobert oder eigene Stadt verloren.
      return beteiligt ? 'wichtig' : 'normal';
    case 'combat':
      // Angriff auf eigene Stadt (Schlacht beginnt) oder eigene Stadt gehalten.
      if (text.includes('beginnt die Schlacht')) return beteiligt ? 'wichtig' : 'normal';
      if (text.includes(' hält ') && target) return 'wichtig';
      return 'normal';
    case 'research':
      return actor && text.endsWith(' erforscht.') ? 'wichtig' : 'normal';
    case 'war':
      return beteiligt ? 'wichtig' : 'normal';
    case 'alliance':
      return beteiligt ? 'wichtig' : 'normal';
    case 'peace':
      return beteiligt ? 'wichtig' : 'normal';
    case 'annex':
      return beteiligt ? 'wichtig' : 'normal';
    case 'victory':
      return actor ? 'wichtig' : 'normal';
    case 'betrayal':
      return beteiligt ? 'wichtig' : 'normal';
    case 'ereignis':
      return actor ? 'wichtig' : 'normal';
    case 'economy':
      // v7.4: eigener Shop-Kauf erscheint in der Ereigniszeile.
      if (actor && text.startsWith('Shop:')) return 'wichtig';
      // v7.8: Handelsangebote, Annahme, Ablehnung und Handelsabkommen sind wichtig.
      if (beteiligt && (text.includes('Handelsabkommen') || text.includes('Handelsangebot'))) return 'wichtig';
      return 'normal';
    case 'info':
      return actor && text.includes('keine Truppen mehr') ? 'wichtig' : 'normal';
    case 'movement':
      if (actor) return 'routine';
      // Anrücken eines Feindes auf eine eigene Stadt ("X greift Y (uns) mit ... an.") ist wichtig.
      return target && text.includes(' greift ') && text.endsWith(' an.') ? 'wichtig' : 'normal';
    case 'build':
      return actor ? 'routine' : 'normal';
    default:
      return 'normal';
  }
}

/** v7.8: Stimmung einer Meldung fuer die Ereigniszeile: gut = gruen, schlecht = rot. */
export function ereignisStimmung(event: GameEvent, humanNationId: string | null): 'gut' | 'schlecht' | null {
  if (!humanNationId) return null;
  if (event.actorId !== humanNationId && event.targetId !== humanNationId && event.fuerNationId !== humanNationId) {
    return null;
  }
  const text = event.text;
  if (istStadtVerlust(event, humanNationId)) return 'schlecht';
  if (/lehnt .* ab\.|bricht |Bruch des Bündnisses|Bündnisbruch|annektiert|erobert .* von dir|ist ausgelaufen/i.test(text)) return 'schlecht';
  if (/schließen (ein Bündnis|Frieden|einen Nichtangriffspakt|ein Handelsabkommen)|Handelsabkommen|bietet .* an\.|Frieden an\.|greift .* an\./i.test(text)) return 'gut';
  if (event.type === 'betrayal') return 'schlecht';
  return null;
}

/** v7.7: true, wenn die KI eine eigene Stadt zurueckholt (Meldung bekommt roten Rand). */
export function istStadtVerlust(event: GameEvent, humanNationId: string | null): boolean {
  return Boolean(
    humanNationId &&
      event.type === 'capture' &&
      event.actorId !== humanNationId &&
      event.targetId === humanNationId,
  );
}

/**
 * v7.7: Text fuer die Ereigniszeile. Holt die KI eine eigene Stadt zurueck, steht dort klar
 * "X hat Y von dir zurueckerobert." statt der neutralen Eroberungsmeldung.
 */
export function meldungsText(event: GameEvent, humanNationId: string | null): string {
  if (!istStadtVerlust(event, humanNationId)) return event.text;
  const treffer = /^(.+?) erobert (.+?) von (.+?)\.$/.exec(event.text);
  if (!treffer) return event.text;
  return `${treffer[1]} hat ${treffer[2]} von dir zurückerobert.`;
}

/** Zwischenmeldung einer Schlachtrunde (nur Protokoll, nicht im Verlauf). */
function istSchlachtRunde(event: GameEvent): boolean {
  return event.type === 'combat' && /^Schlacht um .+, Runde \d+:/.test(event.text);
}

type KombiArt = 'abgewehrt' | 'ankunft' | 'marsch' | 'angriff' | 'verstaerkung' | 'rekrutierung';

/** Art einer zusammenfassbaren Meldung (sonst null). */
function kombiArt(event: GameEvent, humanNationId: string | null): KombiArt | null {
  if (!humanNationId) return null;
  const text = event.text;
  if (event.type === 'combat' && event.targetId === humanNationId && text.includes(' hält ')) return 'abgewehrt';
  if (event.actorId !== humanNationId) return null;
  if (event.type === 'movement') {
    if (text.includes(' erreichen ')) return 'ankunft';
    if (text.includes(' verlegt ')) return 'marsch';
    if (text.includes(' greift ') && text.endsWith(' an.')) return 'angriff';
    if (text.includes(' zur Verstärkung ')) return 'verstaerkung';
  }
  if (event.type === 'build') {
    if (text.includes(': 1 ') && text.includes(' erreicht ')) return 'ankunft';
    if (text.endsWith(' fertig.')) return 'rekrutierung';
  }
  return null;
}

/** Zusammengefasster Text für mehrere gleiche Meldungen. */
function kombiText(art: KombiArt, anzahl: number): string {
  switch (art) {
    case 'abgewehrt':
      return `${anzahl} Angriffe abgewehrt`;
    case 'ankunft':
      return `${anzahl}× Verstärkung angekommen`;
    case 'marsch':
      return `${anzahl} Märsche gestartet`;
    case 'angriff':
      return `${anzahl} Angriffe gestartet`;
    case 'verstaerkung':
      return `${anzahl}× Verstärkung geschickt`;
    case 'rekrutierung':
      return `${anzahl} Einheiten fertiggestellt`;
  }
}

export interface VerlaufOptionen {
  /** Nur wichtige Meldungen zeigen (Filter-Schalter im Panel). */
  nurWichtig?: boolean;
  /** Höchstzahl der Einträge (die neuesten bleiben). */
  anzahl?: number;
  /** Zeitfenster in Spieltagen zum Zusammenfassen (Standard: MELDUNGEN_KOMBI_FENSTER). */
  fensterTicks?: number;
}

/**
 * Meldungsverlauf für den Spieler (alt -> neu): nur Meldungen, an denen das eigene Land
 * beteiligt ist; gleiche Meldungen in kurzer Zeit sind zu einem Eintrag zusammengefasst.
 */
export function erstelleVerlauf(
  events: readonly GameEvent[],
  humanNationId: string | null,
  optionen: VerlaufOptionen = {},
): VerlaufEintrag[] {
  const anzahl = Math.max(1, Math.floor(optionen.anzahl ?? MELDUNGEN_VERLAUF_ANZAHL));
  const fenster = Math.max(0, Math.floor(optionen.fensterTicks ?? MELDUNGEN_KOMBI_FENSTER));
  const eintraege: VerlaufEintrag[] = [];
  const offen = new Map<KombiArt, VerlaufEintrag>();
  for (const event of events) {
    if (istSchlachtRunde(event)) continue;
    const stufe = meldungsStufe(event, humanNationId);
    if (humanNationId !== null && event.actorId !== humanNationId && event.targetId !== humanNationId && event.fuerNationId !== humanNationId) continue;
    const art = kombiArt(event, humanNationId);
    if (art) {
      const vorhanden = offen.get(art);
      if (vorhanden && event.tick - vorhanden.bisTick <= fenster) {
        vorhanden.anzahl += 1;
        vorhanden.bisTick = event.tick;
        vorhanden.text = vorhanden.anzahl > 1 ? kombiText(art, vorhanden.anzahl) : vorhanden.text;
        vorhanden.quelle.push(event);
        // Der zusammengefasste Eintrag steht dort, wo seine neueste Meldung kam.
        eintraege.splice(eintraege.indexOf(vorhanden), 1);
        eintraege.push(vorhanden);
        continue;
      }
    }
    const verlust = istStadtVerlust(event, humanNationId);
    const stimmung = ereignisStimmung(event, humanNationId);
    const eintrag: VerlaufEintrag = {
      text: meldungsText(event, humanNationId),
      vonTick: event.tick,
      bisTick: event.tick,
      anzahl: 1,
      stufe,
      wichtig: stufe === 'wichtig',
      ...(verlust ? {verlust: true} : {}),
      ...(stimmung ? {stimmung} : {}),
      quelle: [event],
    };
    eintraege.push(eintrag);
    if (art) offen.set(art, eintrag);
  }
  const gefiltert = optionen.nurWichtig ? eintraege.filter((eintrag) => eintrag.wichtig) : eintraege;
  return gefiltert.slice(-anzahl);
}

/** Neueste wichtige Meldung von heute oder gestern (für News-Leiste und Ticker-Grundzeile). */
export function wichtigeMeldungAktuell(
  events: readonly GameEvent[],
  tick: number,
  humanNationId: string | null,
): GameEvent | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (event.tick < tick - 1) break;
    if (meldungsStufe(event, humanNationId) === 'wichtig') return event;
  }
  return null;
}

/** Hat das Land noch irgendwo Truppen (Städte, Märsche, Schlachten, laufende Einsätze)? */
export function hatTruppen(state: GameState, nationId: string): boolean {
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId && totalUnits(city.units) > 0) return true;
  }
  for (const mission of state.missions) {
    if (mission.nationId === nationId && totalUnits(mission.units) > 0) return true;
  }
  for (const battle of state.battles) {
    if (battle.attackerId === nationId && totalUnits(battle.attackerUnits) > 0) return true;
    if (battle.defenderId === nationId && totalUnits(battle.defenderUnits) > 0) return true;
  }
  for (const spawn of state.spawns ?? []) {
    if (spawn.nationId === nationId) return true;
  }
  return false;
}

/** Soll jetzt „keine Truppen mehr“ gemeldet werden? Nur beim Übergang von Truppen zu keinen Truppen. */
export function keineTruppenMeldungNoetig(state: GameState, nationId: string, hatteTruppen: boolean): boolean {
  if (!hatteTruppen) return false;
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return false;
  return !hatTruppen(state, nationId);
}

/** Beschriftung des Spieltags im Verlauf (z. B. „Tag 12“ oder „Tag 12–13“). */
export function verlaufTagText(eintrag: {vonTick: number; bisTick: number}): string {
  const von = eintrag.vonTick + 1;
  const bis = eintrag.bisTick + 1;
  return von === bis ? `Tag ${von}` : `Tag ${von}–${bis}`;
}

/** Filter „Nur wichtige Meldungen“ aus dem Browser-Speicher lesen (Standard: aus). */
export function ladeNurWichtigeMeldungen(storage: StorageLike | null): boolean {
  try {
    return storage?.getItem(NUR_WICHTIG_SPEICHER) === '1';
  } catch {
    return false;
  }
}

/** Filter „Nur wichtige Meldungen“ im Browser-Speicher merken. */
export function speichereNurWichtigeMeldungen(storage: StorageLike | null, an: boolean): void {
  try {
    storage?.setItem(NUR_WICHTIG_SPEICHER, an ? '1' : '0');
  } catch {
    // Speicher voll oder gesperrt: die Auswahl gilt dann nur für diese Sitzung.
  }
}
