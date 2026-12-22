// Europa-Krone – Aufgaben (reine Logik, ohne DOM).
// Alle Ziele werden aus dem Spielstand berechnet: Staedte, Truppen, Forschung,
// Ereignisse und Tag. Es gibt kein eigenes Fortschritts-Feld im Spielstand.
// Belohnungen stehen als Ereignis im Spielstand (aufgabeId + belohnungGeld/Macht)
// und werden deshalb nur einmal ausgezahlt, auch nach Speichern und Laden.
import type {GameState} from '../core/types';
import {pushEvent} from '../core/types';
import {MAX_POLITICAL_POWER, totalUnits} from '../core/balance';

export type AufgabeId =
  | 'start-stadt'
  | 'start-verlegen'
  | 'start-krieg'
  | 'stadt-stufe3'
  | 'staedte3'
  | 'technik'
  | 'schlacht'
  | 'frieden'
  | 'eroberung'
  | 'tag10';

export interface AufgabeBelohnung {
  geld?: number;
  macht?: number;
}

export interface AufgabeDefinition {
  id: AufgabeId;
  titel: string;
  beschreibung: string;
  starter: boolean;
  belohnung: AufgabeBelohnung;
}

export interface AufgabeAnzeige {
  id: AufgabeId;
  titel: string;
  beschreibung: string;
  fortschritt: number;
  ziel: number;
  fortschrittText: string;
  erfuellt: boolean;
  belohnt: boolean;
  belohnungText: string;
  starter: boolean;
}

/** Belohnung als kurzer Text, z. B. "+150 Geld" oder "+20 Macht". */
export function belohnungText(belohnung: AufgabeBelohnung): string {
  const teile: string[] = [];
  if (belohnung.geld) teile.push(`+${belohnung.geld} Geld`);
  if (belohnung.macht) teile.push(`+${belohnung.macht} Macht`);
  return teile.join(' und ');
}

export const STARTER_AUFGABEN: readonly AufgabeDefinition[] = [
  {
    id: 'start-stadt',
    titel: '1. Stadt antippen',
    beschreibung: 'Tippe auf eine eigene Stadt auf der Karte.',
    starter: true,
    belohnung: {geld: 50},
  },
  {
    id: 'start-verlegen',
    titel: '2. Truppen verlegen',
    beschreibung: 'Öffne eine Stadt, tippe auf „Truppen schicken“ und verlege Einheiten in eine eigene Nachbarstadt.',
    starter: true,
    belohnung: {geld: 60},
  },
  {
    id: 'start-krieg',
    titel: '3. Krieg erklären und angreifen',
    beschreibung: 'Erkläre einem Nachbarland den Krieg und schicke Truppen auf eine fremde Stadt.',
    starter: true,
    belohnung: {macht: 20},
  },
];

export const NORMALE_AUFGABEN: readonly AufgabeDefinition[] = [
  {
    id: 'stadt-stufe3',
    titel: 'Baue eine Stadt auf Stufe 3',
    beschreibung: 'Baue eine eigene Stadt zweimal aus, bis sie Stufe 3 erreicht.',
    starter: false,
    belohnung: {geld: 150},
  },
  {
    id: 'staedte3',
    titel: 'Halte 3 Städte',
    beschreibung: 'Besitze mindestens 3 Städte.',
    starter: false,
    belohnung: {geld: 100},
  },
  {
    id: 'technik',
    titel: 'Forsche eine Technik',
    beschreibung: 'Schließe in der Forschung eine Technik ab.',
    starter: false,
    belohnung: {macht: 20},
  },
  {
    id: 'schlacht',
    titel: 'Gewinne eine Schlacht',
    beschreibung: 'Gewinne eine Schlacht als Angreifer oder als Verteidiger.',
    starter: false,
    belohnung: {geld: 80},
  },
  {
    id: 'frieden',
    titel: 'Schließe Frieden',
    beschreibung: 'Schließe mit einem anderen Land einen Friedensvertrag.',
    starter: false,
    belohnung: {macht: 25},
  },
  {
    id: 'eroberung',
    titel: 'Erobere eine Stadt',
    beschreibung: 'Nimm eine fremde Stadt ein.',
    starter: false,
    belohnung: {geld: 120},
  },
  {
    id: 'tag10',
    titel: 'Erreiche Tag 10',
    beschreibung: 'Spiele bis zum 10. Spieltag.',
    starter: false,
    belohnung: {geld: 150},
  },
];

const ALLE_AUFGABEN: readonly AufgabeDefinition[] = [...STARTER_AUFGABEN, ...NORMALE_AUFGABEN];
const AUFGABE_BY_ID: Record<AufgabeId, AufgabeDefinition> = Object.fromEntries(
  ALLE_AUFGABEN.map((aufgabe) => [aufgabe.id, aufgabe]),
) as Record<AufgabeId, AufgabeDefinition>;

function eigeneStaedte(state: GameState, nationId: string) {
  return Object.values(state.cities).filter((city) => city.ownerId === nationId);
}

function hatEreignis(state: GameState, nationId: string, aufgabeId: AufgabeId): boolean {
  return state.events.some((event) => event.aufgabeId === aufgabeId && event.actorId === nationId);
}

function hatBelohnung(state: GameState, nationId: string, aufgabeId: AufgabeId): boolean {
  return state.events.some(
    (event) =>
      event.aufgabeId === aufgabeId &&
      event.actorId === nationId &&
      (event.belohnungGeld !== undefined || event.belohnungMacht !== undefined),
  );
}

function truppenVerlegt(state: GameState, nationId: string): boolean {
  return state.events.some(
    (event) => event.type === 'movement' && event.actorId === nationId && event.text.includes(' verlegt '),
  );
}

function kriegErklaert(state: GameState, nationId: string): boolean {
  return state.events.some(
    (event) =>
      event.type === 'war' &&
      event.actorId === nationId &&
      (event.targetId === undefined || event.targetId !== nationId),
  );
}

function hatAngegriffen(state: GameState, nationId: string): boolean {
  return state.events.some(
    (event) =>
      (event.type === 'movement' || event.type === 'combat') &&
      event.actorId === nationId &&
      (event.text.includes(' greift ') || event.text.includes(' beginnt die Schlacht')),
  );
}

/** Friedensvertrag der eigenen Nation (abgelehnte Angebote zaehlen nicht). */
function friedenGeschlossen(state: GameState, nationId: string): boolean {
  return state.events.some((event) => {
    if (event.type !== 'peace') return false;
    if (!event.text.includes('schließen Frieden')) return false;
    const beteiligt =
      (event.actorId === nationId && event.targetId !== undefined && event.targetId !== nationId) ||
      (event.targetId === nationId && event.actorId !== undefined && event.actorId !== nationId);
    return beteiligt;
  });
}

function stadtErobert(state: GameState, nationId: string): boolean {
  return state.events.some(
    (event) =>
      event.type === 'capture' &&
      event.actorId === nationId &&
      (event.targetId === undefined || event.targetId !== nationId),
  );
}

/** Schlacht gewonnen: als Angreifer (Schlacht begonnen, Stadt danach erobert) oder als Verteidiger (Stadt gehalten). */
function schlachtGewonnen(state: GameState, nationId: string): boolean {
  const begonneneSchlachten = new Set<string>();
  for (const event of state.events) {
    if (event.type === 'combat' && event.actorId === nationId && event.text.includes('beginnt die Schlacht')) {
      if (event.cityId) begonneneSchlachten.add(event.cityId);
      continue;
    }
    if (event.type === 'capture' && event.actorId === nationId && event.cityId && begonneneSchlachten.has(event.cityId)) {
      return true;
    }
    if (event.type === 'combat' && event.text.includes(' hält ') && event.targetId === nationId) {
      return true;
    }
  }
  return false;
}

/** Prueft, ob die Anfangs-Kette noch laeuft (nur fuer neue Spieler). */
export function starterAktiv(state: GameState, nationId: string): boolean {
  const nation = state.nations[nationId];
  if (!nation) return false;
  // Kette endet, sobald alle 3 Ziele erfuellt UND belohnt sind (danach normale Liste).
  const alleStarterFertig = STARTER_AUFGABEN.every((aufgabe) => hatBelohnung(state, nationId, aufgabe.id));
  if (alleStarterFertig) return false;
  // Erfahrene Spielstaende (Weiterspielen) bekommen keine Anfangs-Kette mehr.
  if (state.tick >= 3) return false;
  if (nation.technologies.length > 0) return false;
  const eigene = eigeneStaedte(state, nationId);
  if (eigene.some((city) => city.level >= 3)) return false;
  if (stadtErobert(state, nationId) || friedenGeschlossen(state, nationId) || schlachtGewonnen(state, nationId)) {
    return false;
  }
  return true;
}

function aufgabeErfuellt(state: GameState, nationId: string, aufgabeId: AufgabeId): boolean {
  const eigene = eigeneStaedte(state, nationId);
  switch (aufgabeId) {
    case 'start-stadt':
      return hatEreignis(state, nationId, 'start-stadt');
    case 'start-verlegen':
      return truppenVerlegt(state, nationId);
    case 'start-krieg':
      return kriegErklaert(state, nationId) && hatAngegriffen(state, nationId);
    case 'stadt-stufe3':
      return eigene.some((city) => city.level >= 3);
    case 'staedte3':
      return eigene.length >= 3;
    case 'technik': {
      const nation = state.nations[nationId];
      return Boolean(nation && nation.technologies.length >= 1);
    }
    case 'schlacht':
      return schlachtGewonnen(state, nationId);
    case 'frieden':
      return friedenGeschlossen(state, nationId);
    case 'eroberung':
      return stadtErobert(state, nationId);
    case 'tag10':
      return state.tick + 1 >= 10;
  }
}

function fortschrittFuer(
  state: GameState,
  nationId: string,
  aufgabeId: AufgabeId,
): {fortschritt: number; ziel: number} {
  const eigene = eigeneStaedte(state, nationId);
  const nation = state.nations[nationId];
  switch (aufgabeId) {
    case 'start-stadt':
      return {fortschritt: hatEreignis(state, nationId, 'start-stadt') ? 1 : 0, ziel: 1};
    case 'start-verlegen':
      return {fortschritt: truppenVerlegt(state, nationId) ? 1 : 0, ziel: 1};
    case 'start-krieg': {
      const teile = (kriegErklaert(state, nationId) ? 1 : 0) + (hatAngegriffen(state, nationId) ? 1 : 0);
      return {fortschritt: teile, ziel: 2};
    }
    case 'stadt-stufe3': {
      const maxStufe = eigene.reduce((max, city) => Math.max(max, city.level), 0);
      return {fortschritt: Math.min(3, maxStufe), ziel: 3};
    }
    case 'staedte3':
      return {fortschritt: Math.min(3, eigene.length), ziel: 3};
    case 'technik':
      return {fortschritt: Math.min(1, nation ? nation.technologies.length : 0), ziel: 1};
    case 'schlacht':
      return {fortschritt: schlachtGewonnen(state, nationId) ? 1 : 0, ziel: 1};
    case 'frieden':
      return {fortschritt: friedenGeschlossen(state, nationId) ? 1 : 0, ziel: 1};
    case 'eroberung':
      return {fortschritt: stadtErobert(state, nationId) ? 1 : 0, ziel: 1};
    case 'tag10': {
      const tag = state.tick + 1;
      return {fortschritt: Math.min(10, tag), ziel: 10};
    }
  }
}

function anzeigeFuer(state: GameState, nationId: string, definition: AufgabeDefinition): AufgabeAnzeige {
  const {fortschritt, ziel} = fortschrittFuer(state, nationId, definition.id);
  const erfuellt =
    fortschritt >= ziel || aufgabeErfuellt(state, nationId, definition.id) || hatBelohnung(state, nationId, definition.id);
  return {
    id: definition.id,
    titel: definition.titel,
    beschreibung: definition.beschreibung,
    fortschritt: Math.min(fortschritt, ziel),
    ziel,
    fortschrittText: `${Math.min(fortschritt, ziel)}/${ziel}`,
    erfuellt,
    belohnt: hatBelohnung(state, nationId, definition.id),
    belohnungText: belohnungText(definition.belohnung),
    starter: definition.starter,
  };
}

/** Aktive Aufgabenliste: Anfangs-Kette fuer neue Spieler, danach die normale Liste. */
export function aufgabenLage(state: GameState, nationId: string): AufgabeAnzeige[] {
  if (!state.nations[nationId]) return [];
  const definitionen = starterAktiv(state, nationId) ? STARTER_AUFGABEN : NORMALE_AUFGABEN;
  return definitionen.map((definition) => anzeigeFuer(state, nationId, definition));
}

/** Merkt sich das Antippen einer eigenen Stadt fuer die Anfangs-Kette (als Ereignis im Spielstand). */
export function merkeStadtAntippen(state: GameState, nationId: string, cityId: string): boolean {
  const city = state.cities[cityId];
  if (!city || city.ownerId !== nationId) return false;
  if (!starterAktiv(state, nationId)) return false;
  if (hatEreignis(state, nationId, 'start-stadt')) return false;
  pushEvent(state, 'info', `Stadt ${city.name} angetippt.`, {
    actorId: nationId,
    cityId,
    aufgabeId: 'start-stadt',
  });
  return true;
}

/**
 * Zahlt die Belohnung fuer alle erfuellten, noch nicht belohnten Aufgaben aus.
 * Jede Aufgabe wird nur einmal belohnt; die Belohnung steht als Ereignis im Spielstand.
 * Liefert die neu belohnten Aufgaben.
 */
export function belohneErfuellteAufgaben(state: GameState, nationId: string): AufgabeAnzeige[] {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return [];
  const neuBelohnt: AufgabeAnzeige[] = [];
  for (const aufgabe of aufgabenLage(state, nationId)) {
    if (!aufgabe.erfuellt || aufgabe.belohnt) continue;
    const definition = AUFGABE_BY_ID[aufgabe.id];
    const belohnung = definition.belohnung;
    if (belohnung.geld) {
      nation.money += belohnung.geld;
      pushEvent(state, 'info', `Aufgabe erfüllt: ${definition.titel}. Belohnung: +${belohnung.geld} Geld.`, {
        actorId: nationId,
        aufgabeId: definition.id,
        belohnungGeld: belohnung.geld,
      });
    } else if (belohnung.macht) {
      nation.politicalPower = Math.min(MAX_POLITICAL_POWER, nation.politicalPower + belohnung.macht);
      pushEvent(state, 'info', `Aufgabe erfüllt: ${definition.titel}. Belohnung: +${belohnung.macht} Macht.`, {
        actorId: nationId,
        aufgabeId: definition.id,
        belohnungMacht: belohnung.macht,
      });
    }
    neuBelohnt.push({...aufgabe, belohnt: true});
  }
  return neuBelohnt;
}

/** Gesamtzahl der Einheiten einer Nation (für Anzeige/Tests). */
export function aufgabenTruppen(state: GameState, nationId: string): number {
  return eigeneStaedte(state, nationId).reduce((sum, city) => sum + totalUnits(city.units), 0);
}
