// Europa-Krone – die 5 Schritte des Einstiegs (reine Logik ohne DOM).
// Jeder Schritt gilt erst als fertig, wenn die Handlung im Spielstand wirklich
// passiert ist (Stadt angetippt, Ausbau/Truppen fertig, Krieg erklaert,
// Angriff gestartet, Stadt erobert). Danach geht es genau einen Schritt weiter.
import type {CityState, GameState, GameEvent, UnitCount} from '../core/types';
import {MAX_COMBAT_ROUNDS, MAX_CITY_LEVEL, cityUpgradeCost, totalUnits} from '../core/balance';
import {attackMultsFor, combatRound, defenseMultsFor} from '../core/combat';
import {istSeeVerbindung} from '../core/economy';
import {
  TUTORIAL_SCHRITT_GESAMT,
  neuerStand,
  type TutorialPlan,
  type TutorialStand,
} from './stand';
import {tippAbstand} from './tipps';

export interface TutorialZiel {
  quelleStadtId: string;
  zielStadtId: string;
  zielNationId: string;
  plan: TutorialPlan;
}

/** Simuliert einen Angriff ohne den Spielstand zu veraendern (gleiche Regeln wie core). */
export function angriffGewinnt(
  state: GameState,
  nationId: string,
  quelle: CityState,
  ziel: CityState,
  extraInfanterie = 0,
): boolean {
  const angreifer = state.nations[nationId];
  const verteidiger = state.nations[ziel.ownerId];
  if (!angreifer || !verteidiger) return false;
  const a: UnitCount = {...quelle.units};
  if (extraInfanterie > 0) a.infantry = (a.infantry ?? 0) + extraInfanterie;
  const d: UnitCount = {...ziel.units};
  if (totalUnits(a) <= 0) return false;
  if (totalUnits(d) <= 0) return true;
  const am = attackMultsFor(angreifer.technologies);
  const dm = defenseMultsFor(verteidiger.technologies, ziel);
  let ac = 0;
  let dc = 0;
  let runde = 0;
  while (runde < MAX_COMBAT_ROUNDS) {
    const res = combatRound({...a}, {...d}, am, dm, ac, dc, {inCity: true});
    for (const key of Object.keys(a)) delete a[key as keyof UnitCount];
    for (const key of Object.keys(d)) delete d[key as keyof UnitCount];
    Object.assign(a, res.attackerLeft);
    Object.assign(d, res.defenderLeft);
    ac = res.attackerCarry;
    dc = res.defenderCarry;
    runde += 1;
    const angreiferUebrig = totalUnits(a);
    const verteidigerUebrig = totalUnits(d);
    if (verteidigerUebrig === 0) return angreiferUebrig > 0;
    if (angreiferUebrig === 0) return false;
  }
  return false;
}

/**
 * Wie viele zusaetzliche Infanterien in der Quellstadt noetig sind, damit ein
 * Angriff die Zielstadt sicher erobert. 0 = die vorhandenen Truppen reichen.
 * Wird direkt aus der Stadtverteidigung und den Kampfregeln berechnet.
 */
export const TUTORIAL_MAX_INFANTERIE = 60;

export function benoetigteInfanterie(
  state: GameState,
  nationId: string,
  quelle: CityState,
  ziel: CityState,
): number {
  if (angriffGewinnt(state, nationId, quelle, ziel, 0)) return 0;
  for (let anzahl = 1; anzahl <= TUTORIAL_MAX_INFANTERIE; anzahl++) {
    if (angriffGewinnt(state, nationId, quelle, ziel, anzahl)) return anzahl;
  }
  return TUTORIAL_MAX_INFANTERIE + 1;
}

/**
 * Waehlt ein moeglichst leichtes Ziel fuer den Einstieg: eine eigene Stadt mit
 * fremdem Nachbarn, das mit den eigenen Truppen oder mit genau der berechneten
 * Zahl gebauter Infanterien erobert werden kann. Bei starken Nachbarn gewinnt
 * das schwaechere Nachbarland (weniger noetige Truppen). Bevorzugt wird ein Ziel,
 * das ohne Truppenbau geht.
 */
export function findeTutorialZiel(state: GameState, nationId: string): TutorialZiel | null {
  const nation = state.nations[nationId];
  if (!nation) return null;
  const eigene = Object.values(state.cities).filter((city) => city.ownerId === nationId);
  interface Paar {
    quelle: CityState;
    ziel: CityState;
    plan: TutorialPlan;
    noetig: number;
    score: number;
    istHauptstadt: boolean;
    machbar: boolean;
  }
  const kandidaten: Paar[] = [];
  for (const quelle of eigene) {
    for (const nachbarId of quelle.neighbors) {
      const ziel = state.cities[nachbarId];
      if (!ziel || ziel.ownerId === nationId) continue;
      // v6.9: Nur Nachbarn mit Landweg; ueber See tragen Landtruppen keinen Angriff (z. B. Malta).
      if (istSeeVerbindung(state, quelle.id, ziel.id)) continue;
      const verteidiger = state.nations[ziel.ownerId];
      if (!verteidiger || !verteidiger.active) continue;
      const angreifer = totalUnits(quelle.units);
      const verteidigerAnzahl = totalUnits(ziel.units);
      const noetig = benoetigteInfanterie(state, nationId, quelle, ziel);
      const ohneBau = noetig === 0;
      // Ausbau nur, wenn die Stadt noch ausgebaut werden kann.
      const ausbauMoeglich = cityUpgradeCost(quelle.level) !== null && quelle.level < MAX_CITY_LEVEL;
      const plan: TutorialPlan = ohneBau && ausbauMoeglich ? 'ausbau' : 'truppen';
      const machbar = noetig <= TUTORIAL_MAX_INFANTERIE;
      const kraft = angreifer + (plan === 'truppen' ? noetig : 0);
      kandidaten.push({
        quelle,
        ziel,
        plan,
        noetig,
        score: machbar ? kraft / Math.max(1, verteidigerAnzahl) : -1 / Math.max(1, verteidigerAnzahl),
        istHauptstadt: quelle.id === nation.capitalCityId,
        machbar,
      });
    }
  }
  if (kandidaten.length === 0) return null;
  kandidaten.sort((a, b) => {
    // Machbare Ziele zuerst; 'ausbau' (ohne Wartezeit) vor 'truppen'; dann das Ziel
    // mit der kleinsten noetigen Truppenzahl (schwaecheres Nachbarland), dann
    // bester Kraft-Abstand, dann Hauptstadt, dann Id.
    const machbarWert = Number(b.machbar) - Number(a.machbar);
    if (machbarWert !== 0) return machbarWert;
    const planWert = Number(b.plan === 'ausbau') - Number(a.plan === 'ausbau');
    if (planWert !== 0) return planWert;
    if (a.noetig !== b.noetig) return a.noetig - b.noetig;
    if (Math.abs(b.score - a.score) > 1e-9) return b.score - a.score;
    const hauptWert = Number(b.istHauptstadt) - Number(a.istHauptstadt);
    if (hauptWert !== 0) return hauptWert;
    return a.ziel.id.localeCompare(b.ziel.id);
  });
  const beste = kandidaten[0];
  return {
    quelleStadtId: beste.quelle.id,
    zielStadtId: beste.ziel.id,
    zielNationId: beste.ziel.ownerId,
    plan: beste.plan,
  };
}

/** Beginnt den Einstieg fuer eine neue Partie. Ohne Ziel gilt er sofort als fertig. */
export function starteTutorial(state: GameState, nationId: string): TutorialStand {
  const stand = neuerStand(state.tick, state.events.length);
  const ziel = findeTutorialZiel(state, nationId);
  if (!ziel) {
    return {...stand, schritt: TUTORIAL_SCHRITT_GESAMT, fertig: true, naechsterTippTag: state.tick + 1 + 3};
  }
  return {...stand, ...ziel};
}

/**
 * "Nochmal zeigen": startet den Einstieg neu, behaelt aber die Tipp-Historie
 * (kein Tipp doppelt) und waehlt ein Ziel fuer den aktuellen Spielstand.
 */
export function tutorialNeuStarten(state: GameState, nationId: string, alt: TutorialStand | null): TutorialStand {
  const basis = neuerStand(state.tick, state.events.length);
  const ziel = findeTutorialZiel(state, nationId);
  const behalten = alt
    ? {
        tippIds: [...alt.tippIds],
        naechsterTippTag: alt.naechsterTippTag,
        aktuellerTippId: alt.aktuellerTippId,
        tippBisTag: alt.tippBisTag,
      }
    : {};
  if (!ziel) {
    return {...basis, ...behalten, schritt: TUTORIAL_SCHRITT_GESAMT, fertig: true, naechsterTippTag: state.tick + 1 + 3};
  }
  return {...basis, ...behalten, ...ziel};
}

/** Merkt sich das Antippen einer eigenen Stadt fuer Schritt 1. */
export function tutorialStadtGetippt(
  state: GameState,
  nationId: string,
  stand: TutorialStand,
  cityId: string,
): TutorialStand {
  if (stand.fertig || stand.schritt !== 0) return stand;
  const city = state.cities[cityId];
  if (!city || city.ownerId !== nationId) return stand;
  if (stand.getippteStadtId === cityId) return stand;
  return {...stand, getippteStadtId: cityId};
}

/** Ereignisse, die seit dem Start des Einstiegs dazugekommen sind. */
function ereignisseSeitStart(state: GameState, stand: TutorialStand): GameEvent[] {
  if (stand.startEventIndex >= 0 && stand.startEventIndex <= state.events.length) {
    return state.events.slice(stand.startEventIndex);
  }
  return state.events.filter((event) => event.tick >= stand.startTick);
}

function quellenName(state: GameState, stand: TutorialStand): string {
  return (stand.quelleStadtId ? state.cities[stand.quelleStadtId]?.name : undefined) ?? 'deine Stadt';
}

function zielStadtName(state: GameState, stand: TutorialStand): string {
  return (stand.zielStadtId ? state.cities[stand.zielStadtId]?.name : undefined) ?? 'die Stadt';
}

function zielNationName(state: GameState, stand: TutorialStand): string {
  return (stand.zielNationId ? state.nations[stand.zielNationId]?.name : undefined) ?? 'das Nachbarland';
}

/** Wie viele bestellte Infanterien in der Quellstadt schon fertig sind. */
export function gelieferteInfanterie(state: GameState, nationId: string, stand: TutorialStand): number {
  if (!stand.quelleStadtId) return 0;
  const name = quellenName(state, stand);
  const marke = `stellt 1 Infanterie in ${name} fertig`;
  return ereignisseSeitStart(state, stand).filter(
    (event) =>
      event.type === 'build' &&
      event.actorId === nationId &&
      event.cityId === stand.quelleStadtId &&
      event.text.includes(marke),
  ).length;
}

/** Noetige Infanterien fuer das aktuelle Ziel (mindestens 1 beim Plan 'truppen'). */
export function benoetigteTruppen(state: GameState, nationId: string, stand: TutorialStand): number {
  if (!stand.quelleStadtId || !stand.zielStadtId) return 0;
  const quelle = state.cities[stand.quelleStadtId];
  const ziel = state.cities[stand.zielStadtId];
  if (!quelle || !ziel) return 0;
  if (stand.plan !== 'truppen') return 0;
  return Math.max(1, benoetigteInfanterie(state, nationId, quelle, ziel));
}

/** Prueft fuer einen einzelnen Schritt, ob die Handlung wirklich passiert ist. */
export function schrittErfuellt(
  state: GameState,
  nationId: string,
  stand: TutorialStand,
  schritt: number,
): boolean {
  const seitStart = ereignisseSeitStart(state, stand);
  switch (schritt) {
    case 0:
      return stand.getippteStadtId !== null;
    case 1: {
      if (!stand.quelleStadtId) return false;
      if (stand.plan === 'truppen') {
        return gelieferteInfanterie(state, nationId, stand) >= benoetigteTruppen(state, nationId, stand);
      }
      return seitStart.some(
        (event) =>
          event.type === 'build' &&
          event.actorId === nationId &&
          event.cityId === stand.quelleStadtId &&
          event.text.includes(' auf Stufe ') &&
          event.text.includes(' aus.'),
      );
    }
    case 2:
      if (!stand.zielNationId) return false;
      return seitStart.some(
        (event) =>
          event.type === 'war' &&
          event.actorId === nationId &&
          (event.targetId === stand.zielNationId || event.targetId === undefined),
      );
    case 3: {
      if (!stand.zielStadtId || !stand.quelleStadtId) return false;
      const aktiv =
        state.missions.some(
          (mission) =>
            mission.nationId === nationId &&
            mission.kind === 'attack' &&
            mission.toCityId === stand.zielStadtId &&
            mission.fromCityId === stand.quelleStadtId,
        ) ||
        state.battles.some((battle) => battle.cityId === stand.zielStadtId && battle.attackerId === nationId);
      if (aktiv) return true;
      return seitStart.some(
        (event) =>
          (event.type === 'movement' || event.type === 'combat') &&
          event.actorId === nationId &&
          event.cityId === stand.zielStadtId &&
          (event.text.includes(' greift ') ||
            event.text.includes(' beginnt die Schlacht') ||
            event.text.includes(' verstärkt die Belagerung')),
      );
    }
    case 4: {
      const ziel = stand.zielStadtId ? state.cities[stand.zielStadtId] : undefined;
      return Boolean(ziel && ziel.ownerId === nationId);
    }
    default:
      return true;
  }
}

/** Ein Satz fuer den aktuellen Schritt (nur einer sichtbar). */
export function tutorialSchrittText(state: GameState, nationId: string, stand: TutorialStand): string {
  const quelle = quellenName(state, stand);
  const zielStadt = zielStadtName(state, stand);
  const zielNation = zielNationName(state, stand);
  switch (stand.schritt) {
    case 0:
      return `Tippe auf deine Stadt ${quelle}.`;
    case 1:
      if (stand.plan === 'truppen') {
        const noetig = benoetigteTruppen(state, nationId, stand);
        const fertig = Math.min(noetig, gelieferteInfanterie(state, nationId, stand));
        return `Baue in ${quelle} ${noetig}× Infanterie (${fertig}/${noetig}).`;
      }
      return `Baue in ${quelle} einen Ausbau.`;
    case 2:
      return `Erkläre ${zielNation} den Krieg.`;
    case 3:
      return `Greife ${zielStadt} von ${quelle} an.`;
    case 4:
      return `Erobere ${zielStadt}.`;
    default:
      return '';
  }
}

/**
 * Bringt den Einstieg einen oder mehrere Schritte weiter, wenn die Handlung
 * wirklich passiert ist. Gibt einen neuen Stand zurueck.
 */
export function tutorialFortschritt(state: GameState, nationId: string, stand: TutorialStand): TutorialStand {
  if (stand.fertig) return stand;
  let aktuell = stand;
  let schritt = stand.schritt;
  while (schritt < TUTORIAL_SCHRITT_GESAMT && schrittErfuellt(state, nationId, aktuell, schritt)) {
    schritt += 1;
  }
  if (schritt === stand.schritt) return stand;
  if (schritt >= TUTORIAL_SCHRITT_GESAMT) {
    const tag = state.tick + 1;
    const naechster = aktuell.naechsterTippTag > tag ? aktuell.naechsterTippTag : tag + tippAbstand(0);
    return {...aktuell, schritt: TUTORIAL_SCHRITT_GESAMT, fertig: true, naechsterTippTag: naechster};
  }
  return {...aktuell, schritt};
}

/** "Überspringen": Einstieg sofort beenden, Tipps laufen danach weiter. */
export function tutorialUeberspringen(state: GameState, stand: TutorialStand): TutorialStand {
  if (stand.fertig) return stand;
  const tag = state.tick + 1;
  const naechster = stand.tippIds.length === 0 || stand.naechsterTippTag <= tag ? tag + tippAbstand(0) : stand.naechsterTippTag;
  return {...stand, schritt: TUTORIAL_SCHRITT_GESAMT, fertig: true, naechsterTippTag: naechster};
}
