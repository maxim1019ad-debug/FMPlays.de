// Europa-Krone – kleine Erfolge (reine Logik, ohne DOM).
// Ein Erfolg wird einmal gutgeschrieben: als Ereignis mit `erfolgId` im Spielstand
// (wie bei den Aufgaben). So erscheint die Meldung nur einmal, auch nach Speichern und Laden.
import {UNIT_DEFS} from '../core/balance';
import {pushEvent, type GameEvent, type GameState} from '../core/types';
import {staedteAnzahl, truppenAnzahl} from '../game/spielende';

export type ErfolgId =
  | 'erste-eroberung'
  | 'zehn-staedte'
  | 'hauptstadt-stufe-10'
  | 'drei-kriege'
  | 'tausend-truppen'
  | 'flugzeug-gebaut'
  | 'frieden-nach-langem-krieg'
  | 'tag-50'
  | 'tag-100'
  | 'volle-kasse'
  | 'erstes-buendnis'
  | 'technik-meister';

export interface ErfolgDefinition {
  id: ErfolgId;
  titel: string;
  beschreibung: string;
  /** Zielwert fuer die Fortschrittsanzeige. */
  ziel: number;
  fortschritt: (state: GameState, nationId: string) => number;
}

/** Ereignis mit Erfolgs-Kennung (additives Feld, alte Spielstaende kennen es nicht). */
export type ErfolgEreignis = GameEvent & {erfolgId?: ErfolgId};

export interface ErfolgAnzeige {
  id: ErfolgId;
  titel: string;
  beschreibung: string;
  erreicht: boolean;
  fortschritt: number;
  ziel: number;
  fortschrittText: string;
}

/** Ab so vielen Spieltagen Krieg gilt ein Frieden als "Frieden nach langem Krieg". */
export const LANGLER_KRIEG_TAGE = 10;
/** So viele Techniken fuer "Forscher". */
export const TECHNIK_ZIEL = 3;
/** So viel Geld fuer "Volle Kasse". */
export const KASSE_ZIEL = 1000;

// --- Messungen aus dem Spielstand -------------------------------------------

interface KriegsLage {
  /** Hoechste Zahl gleichzeitig gefuehrter Kriege der eigenen Nation. */
  maxGleichzeitig: number;
  /** Kriege, in denen eine Stadt erobert und der Krieg beendet wurde. */
  gewonnen: number;
  /** Es gab einen Frieden nach mindestens LANGLER_KRIEG_TAGE Tagen Krieg. */
  friedenNachLangemKrieg: boolean;
}

function betrifftNation(event: GameEvent, nationId: string): string | null {
  if (event.actorId === nationId && event.targetId && event.targetId !== nationId) return event.targetId;
  if (event.targetId === nationId && event.actorId && event.actorId !== nationId) return event.actorId;
  return null;
}

/** Wertet Kriegs-, Friedens- und Eroberungs-Ereignisse der Reihe nach aus. */
function kriegsLage(state: GameState, nationId: string): KriegsLage {
  const laufende = new Map<string, number>();
  const erobertVon = new Set<string>();
  const beendet = new Set<string>();
  const annektiert = new Set<string>();
  let maxGleichzeitig = 0;
  let friedenNachLangemKrieg = false;

  for (const event of state.events) {
    if (event.type === 'war' && event.text.includes('den Krieg')) {
      const gegner = betrifftNation(event, nationId);
      if (gegner) {
        laufende.set(gegner, event.tick);
        maxGleichzeitig = Math.max(maxGleichzeitig, laufende.size);
      }
      continue;
    }
    if (event.type === 'capture' && event.actorId === nationId && event.targetId && event.targetId !== nationId) {
      erobertVon.add(event.targetId);
      continue;
    }
    if (event.type === 'peace' && event.text.includes('schließen Frieden')) {
      const gegner = betrifftNation(event, nationId);
      if (gegner) {
        const start = laufende.get(gegner);
        if (start !== undefined && event.tick - start >= LANGLER_KRIEG_TAGE) {
          friedenNachLangemKrieg = true;
        }
        laufende.delete(gegner);
        beendet.add(gegner);
      }
      continue;
    }
    if (event.type === 'annex' && event.targetId) {
      if (event.actorId === nationId) {
        annektiert.add(event.targetId);
        laufende.delete(event.targetId);
        beendet.add(event.targetId);
      } else if (event.targetId === nationId && event.actorId) {
        laufende.delete(event.actorId);
      }
    }
  }

  let gewonnen = 0;
  for (const gegner of erobertVon) {
    if (beendet.has(gegner) || annektiert.has(gegner)) gewonnen += 1;
  }
  return {maxGleichzeitig, gewonnen, friedenNachLangemKrieg};
}

function hatEroberung(state: GameState, nationId: string): boolean {
  return state.events.some(
    (event) => event.type === 'capture' && event.actorId === nationId && event.targetId !== undefined && event.targetId !== nationId,
  );
}

function hatFlugzeugGebaut(state: GameState, nationId: string): boolean {
  const name = UNIT_DEFS.aircraft.name;
  return state.events.some(
    (event) =>
      event.type === 'build' &&
      event.actorId === nationId &&
      event.text.includes('stellt') &&
      event.text.includes(name),
  );
}

function hatBuendnis(state: GameState, nationId: string): boolean {
  return state.events.some(
    (event) =>
      event.type === 'alliance' &&
      event.text.includes('schließen ein Bündnis') &&
      (event.actorId === nationId || event.targetId === nationId),
  );
}

function hauptstadtStufe(state: GameState, nationId: string): number {
  const nation = state.nations[nationId];
  const stadt = nation ? state.cities[nation.capitalCityId] : undefined;
  if (!stadt || stadt.ownerId !== nationId) return 0;
  return stadt.level;
}

function geldstand(state: GameState, nationId: string): number {
  const nation = state.nations[nationId];
  return nation ? Math.max(0, Math.floor(nation.money)) : 0;
}

function technikAnzahl(state: GameState, nationId: string): number {
  return state.nations[nationId]?.technologies.length ?? 0;
}

function kriegsGewonnen(state: GameState, nationId: string): number {
  return kriegsLage(state, nationId).gewonnen;
}

function kriegsGleichzeitig(state: GameState, nationId: string): number {
  return kriegsLage(state, nationId).maxGleichzeitig;
}

function dreiKriegeFortschritt(state: GameState, nationId: string): number {
  const lage = kriegsLage(state, nationId);
  return Math.min(lage.maxGleichzeitig, lage.gewonnen);
}

function tag(state: GameState): number {
  return state.tick + 1;
}

// --- Die 12 Erfolge -----------------------------------------------------------

export const ERFOLGE: readonly ErfolgDefinition[] = [
  {
    id: 'erste-eroberung',
    titel: 'Erste Eroberung',
    beschreibung: 'Nimm eine fremde Stadt ein.',
    ziel: 1,
    fortschritt: (state, nationId) => (hatEroberung(state, nationId) ? 1 : 0),
  },
  {
    id: 'zehn-staedte',
    titel: '10 Städte',
    beschreibung: 'Halte mindestens 10 Städte.',
    ziel: 10,
    fortschritt: (state, nationId) => staedteAnzahl(state, nationId),
  },
  {
    id: 'hauptstadt-stufe-10',
    titel: 'Bundeshauptstadt auf Stufe 10',
    beschreibung: 'Baue deine Hauptstadt bis auf Stufe 10 aus.',
    ziel: 10,
    fortschritt: (state, nationId) => hauptstadtStufe(state, nationId),
  },
  {
    id: 'drei-kriege',
    titel: '3 Kriege gleichzeitig gewonnen',
    beschreibung: 'Führe gleichzeitig gegen 3 Länder Krieg und gewinne alle drei.',
    ziel: 3,
    fortschritt: dreiKriegeFortschritt,
  },
  {
    id: 'tausend-truppen',
    titel: '1000 Truppen',
    beschreibung: 'Stelle insgesamt mindestens 1.000 Truppen auf.',
    ziel: 1000,
    fortschritt: (state, nationId) => truppenAnzahl(state, nationId),
  },
  {
    id: 'flugzeug-gebaut',
    titel: 'Flugzeug gebaut',
    beschreibung: 'Baue dein erstes Flugzeug.',
    ziel: 1,
    fortschritt: (state, nationId) => (hatFlugzeugGebaut(state, nationId) ? 1 : 0),
  },
  {
    id: 'frieden-nach-langem-krieg',
    titel: 'Frieden nach langem Krieg',
    beschreibung: `Schließe Frieden, nachdem ein Krieg mindestens ${LANGLER_KRIEG_TAGE} Tage lief.`,
    ziel: 1,
    fortschritt: (state, nationId) => (kriegsLage(state, nationId).friedenNachLangemKrieg ? 1 : 0),
  },
  {
    id: 'tag-50',
    titel: 'Tag 50 erreicht',
    beschreibung: 'Spiele bis zum 50. Spieltag.',
    ziel: 50,
    fortschritt: (state) => tag(state),
  },
  {
    id: 'tag-100',
    titel: 'Tag 100 erreicht',
    beschreibung: 'Spiele bis zum 100. Spieltag.',
    ziel: 100,
    fortschritt: (state) => tag(state),
  },
  {
    id: 'volle-kasse',
    titel: 'Volle Kasse',
    beschreibung: `Halte mindestens ${KASSE_ZIEL.toLocaleString('de-DE')} Geld.`,
    ziel: KASSE_ZIEL,
    fortschritt: (state, nationId) => geldstand(state, nationId),
  },
  {
    id: 'erstes-buendnis',
    titel: 'Erstes Bündnis',
    beschreibung: 'Schließe mit einem anderen Land ein Bündnis.',
    ziel: 1,
    fortschritt: (state, nationId) => (hatBuendnis(state, nationId) ? 1 : 0),
  },
  {
    id: 'technik-meister',
    titel: 'Forscher',
    beschreibung: `Erforsche ${TECHNIK_ZIEL} Techniken.`,
    ziel: TECHNIK_ZIEL,
    fortschritt: (state, nationId) => technikAnzahl(state, nationId),
  },
];

const ERFOLG_BY_ID: Record<ErfolgId, ErfolgDefinition> = Object.fromEntries(
  ERFOLGE.map((erfolg) => [erfolg.id, erfolg]),
) as Record<ErfolgId, ErfolgDefinition>;

/** Alle gueltigen Erfolgs-Ids (fuer Tests und Anzeige). */
export const ERFOLG_IDS: readonly ErfolgId[] = ERFOLGE.map((erfolg) => erfolg.id);

/** Ist die Bedingung dieses Erfolgs gerade erfuellt? (unabhaengig davon, ob er schon gutgeschrieben ist) */
export function erfolgErfuellt(state: GameState, nationId: string, erfolgId: ErfolgId): boolean {
  const definition = ERFOLG_BY_ID[erfolgId];
  if (!definition || !state.nations[nationId]) return false;
  return definition.fortschritt(state, nationId) >= definition.ziel;
}

/** Kennung eines Erfolgs-Ereignisses oder null. */
export function erfolgIdVonEreignis(event: GameEvent): ErfolgId | null {
  const id = (event as ErfolgEreignis).erfolgId;
  if (typeof id === 'string' && id in ERFOLG_BY_ID) return id as ErfolgId;
  return null;
}

/** Traegt dieses Ereignis eine Erfolgs-Kennung? (wird beim Speichern immer behalten) */
export function hatErfolgsKennung(event: GameEvent): boolean {
  return (event as ErfolgEreignis).erfolgId !== undefined;
}

/** Bereits gutgeschriebene Erfolge der Nation. */
export function erreichteErfolge(state: GameState, nationId: string): ErfolgId[] {
  const ids: ErfolgId[] = [];
  for (const event of state.events) {
    const id = erfolgIdVonEreignis(event);
    if (id && event.actorId === nationId && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Alle 12 Erfolge mit Stand (erreicht oder nicht) fuer das Panel. */
export function erfolgEintraege(state: GameState, nationId: string): ErfolgAnzeige[] {
  const erreicht = new Set(erreichteErfolge(state, nationId));
  return ERFOLGE.map((erfolg) => {
    const wert = state.nations[nationId] ? erfolg.fortschritt(state, nationId) : 0;
    const fortschritt = Math.max(0, Math.min(erfolg.ziel, Math.floor(wert)));
    return {
      id: erfolg.id,
      titel: erfolg.titel,
      beschreibung: erfolg.beschreibung,
      erreicht: erreicht.has(erfolg.id),
      fortschritt,
      ziel: erfolg.ziel,
      fortschrittText: `${fortschritt}/${erfolg.ziel}`,
    };
  });
}

/**
 * Schreibt alle neu erfuellten Erfolge gut: je Erfolg ein Ereignis "Erfolg erreicht: ..."
 * mit erfolgId. Bereits gutgeschriebene Erfolge werden nie erneut gemeldet.
 */
export function pruefeErfolge(state: GameState, nationId: string): ErfolgDefinition[] {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return [];
  const erreicht = new Set(erreichteErfolge(state, nationId));
  const neu: ErfolgDefinition[] = [];
  for (const erfolg of ERFOLGE) {
    if (erreicht.has(erfolg.id)) continue;
    if (!erfolgErfuellt(state, nationId, erfolg.id)) continue;
    const event = pushEvent(state, 'info', `Erfolg erreicht: ${erfolg.titel}`, {actorId: nationId}) as ErfolgEreignis;
    event.erfolgId = erfolg.id;
    erreicht.add(erfolg.id);
    neu.push(erfolg);
  }
  return neu;
}

/** Kurzer Text fuer Meldungen (z. B. "Erfolg erreicht: Erste Eroberung"). */
export function erfolgMeldung(erfolg: Pick<ErfolgDefinition, 'titel'>): string {
  return `Erfolg erreicht: ${erfolg.titel}`;
}

// Nur fuer Anzeige-Zwecke exportiert, damit die Panel-Anzeige dieselben Namen nutzt.
export {kriegsGewonnen, kriegsGleichzeitig};
