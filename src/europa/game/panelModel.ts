// Reine Rechen-Helfer fuer die Panels Bau, Armee und Aufgaben (ohne DOM).
// Nutzt dieselben Kosten- und Zeitregeln wie core/ und uiModel.ts.
import type {CityState, GameEvent, GameState, UnitType} from '../core/types';
import {UNIT_DEFS, UNIT_TYPES, totalUnits} from '../core/balance';
import {cityUpgradeOffer, unitBuildOffers, type CityUpgradeOffer, type UnitBuildOffer} from './uiModel';

export interface BauauftragAnzeige {
  id: string;
  unit: UnitType;
  name: string;
  anzahl: number;
  ticksLeft: number;
  totalTicks: number;
  prozent: number;
}

export interface BauStadtAnzeige {
  cityId: string;
  name: string;
  level: number;
  isCapital: boolean;
  upgrade: CityUpgradeOffer;
  auftraege: BauauftragAnzeige[];
}

export interface BauLage {
  staedte: BauStadtAnzeige[];
  auftraegeGesamt: number;
}

export interface ArmeeEinheitAnzeige {
  unit: UnitType;
  name: string;
  anzahl: number;
}

export interface ArmeeStadtAnzeige {
  cityId: string;
  name: string;
  isCapital: boolean;
  einheiten: ArmeeEinheitAnzeige[];
  gesamt: number;
  auftraege: BauauftragAnzeige[];
  offers: UnitBuildOffer[];
}

export interface ArmeeLage {
  staedte: ArmeeStadtAnzeige[];
  gesamt: number;
}

export interface AufgabeAnzeige {
  id: string;
  titel: string;
  beschreibung: string;
  fortschritt: number;
  ziel: number;
  fortschrittText: string;
  erfuellt: boolean;
}

/** Eigene Staedte: Hauptstadt zuerst, danach nach Name. */
export function eigeneStaedte(state: GameState, nationId: string): CityState[] {
  const nation = state.nations[nationId];
  const capitalId = nation ? nation.capitalCityId : '';
  return Object.values(state.cities)
    .filter((city) => city.ownerId === nationId)
    .sort((a, b) => {
      if (a.id === capitalId && b.id !== capitalId) return -1;
      if (b.id === capitalId && a.id !== capitalId) return 1;
      return a.name.localeCompare(b.name, 'de');
    });
}

/** Laufende Bauauftraege einer Stadt, je Einheitentyp zusammengefasst. */
export function laufendeBauauftraege(state: GameState, nationId: string, cityId: string): BauauftragAnzeige[] {
  const orders = state.builds.filter((order) => order.nationId === nationId && order.cityId === cityId);
  const result: BauauftragAnzeige[] = [];
  for (const unit of UNIT_TYPES) {
    const eigene = orders.filter((order) => order.unit === unit);
    if (eigene.length === 0) continue;
    // Der Auftrag mit der laengsten Restzeit bestimmt die Anzeige (Balken des letzten fertigen Auftrags).
    let longest = eigene[0];
    for (const order of eigene) {
      if (order.ticksLeft > longest.ticksLeft) longest = order;
    }
    const total = Math.max(1, longest.totalTicks);
    const left = Math.max(0, longest.ticksLeft);
    result.push({
      id: `${cityId}-${unit}`,
      unit,
      name: UNIT_DEFS[unit].name,
      anzahl: eigene.length,
      ticksLeft: left,
      totalTicks: total,
      prozent: Math.max(0, Math.min(100, Math.round(((total - left) / total) * 100))),
    });
  }
  return result;
}

/** Alle Angaben fuer das Bau-Panel: eigene Staedte, Ausbaukosten, laufende Baustellen. */
export function bauLage(state: GameState, nationId: string): BauLage {
  const nation = state.nations[nationId];
  if (!nation) return {staedte: [], auftraegeGesamt: 0};
  const staedte: BauStadtAnzeige[] = eigeneStaedte(state, nationId).map((city) => ({
    cityId: city.id,
    name: city.name,
    level: city.level,
    isCapital: city.id === nation.capitalCityId,
    upgrade: cityUpgradeOffer(nation, city),
    auftraege: laufendeBauauftraege(state, nationId, city.id),
  }));
  const auftraegeGesamt = state.builds.filter((order) => order.nationId === nationId).length;
  return {staedte, auftraegeGesamt};
}

/** Alle Angaben fuer das Armee-Panel: Truppen je Stadt und Typ, Rekrutierung, Baubuttons. */
export function armeeStadtAnzeige(state: GameState, nationId: string, city: CityState): ArmeeStadtAnzeige {
  const nation = state.nations[nationId];
  const einheiten: ArmeeEinheitAnzeige[] = [];
  for (const type of UNIT_TYPES) {
    const anzahl = city.units[type] ?? 0;
    if (anzahl > 0) einheiten.push({unit: type, name: UNIT_DEFS[type].name, anzahl});
  }
  return {
    cityId: city.id,
    name: city.name,
    isCapital: Boolean(nation && city.id === nation.capitalCityId),
    einheiten,
    gesamt: totalUnits(city.units),
    auftraege: laufendeBauauftraege(state, nationId, city.id),
    offers: nation ? unitBuildOffers(nation, city) : [],
  };
}

export function armeLage(state: GameState, nationId: string): ArmeeLage {
  const nation = state.nations[nationId];
  if (!nation) return {staedte: [], gesamt: 0};
  const staedte = eigeneStaedte(state, nationId).map((city) => armeeStadtAnzeige(state, nationId, city));
  const gesamt = staedte.reduce((sum, stadt) => sum + stadt.gesamt, 0);
  return {staedte, gesamt};
}

/** Zaehlt Friedensschluesse der eigenen Nation (ohne abgelehnte Angebote). */
function friedensschluesse(state: GameState, nationId: string): number {
  const partner = new Set<string>();
  for (const ereignis of state.events as GameEvent[]) {
    if (ereignis.type !== 'peace') continue;
    if (!ereignis.text.includes('schließen Frieden')) continue;
    if (ereignis.actorId === nationId && ereignis.targetId && ereignis.targetId !== nationId) {
      partner.add(ereignis.targetId);
    } else if (ereignis.targetId === nationId && ereignis.actorId && ereignis.actorId !== nationId) {
      partner.add(ereignis.actorId);
    }
  }
  return partner.size;
}

/** Aufgaben, die sich direkt aus dem Spielstand ergeben (nur Anzeige, keine Belohnung). */
export function aufgabenLage(state: GameState, nationId: string): AufgabeAnzeige[] {
  const nation = state.nations[nationId];
  const eigene = eigeneStaedte(state, nationId);

  const ausgebaut = eigene.filter((city) => city.level >= 2).length;
  const staedteZiel = 3;

  const frieden = friedensschluesse(state, nationId);
  const friedenZiel = 2;

  const kriegGewonnen =
    state.winnerId === nationId ||
    state.events.some(
      (ereignis) => ereignis.type === 'annex' && ereignis.actorId === nationId && ereignis.targetId !== nationId,
    );

  const truppen = eigene.reduce((sum, city) => sum + totalUnits(city.units), 0);
  const truppenZiel = 40;

  const forschung = nation ? nation.technologies.length : 0;

  const eintraege: {id: string; titel: string; beschreibung: string; fortschritt: number; ziel: number}[] = [
    {
      id: 'staedte',
      titel: '3 Städte ausbauen',
      beschreibung: 'Bringe 3 eigene Städte auf mindestens Stufe 2.',
      fortschritt: Math.min(ausgebaut, staedteZiel),
      ziel: staedteZiel,
    },
    {
      id: 'frieden',
      titel: 'Frieden mit 2 Ländern schließen',
      beschreibung: 'Schließe mit 2 Ländern einen Friedensvertrag.',
      fortschritt: Math.min(frieden, friedenZiel),
      ziel: friedenZiel,
    },
    {
      id: 'krieg',
      titel: 'Krieg gewinnen',
      beschreibung: 'Beherrsche Europa oder annexiere ein gegnerisches Land.',
      fortschritt: kriegGewonnen ? 1 : 0,
      ziel: 1,
    },
    {
      id: 'armee',
      titel: 'Armee auf 40 Einheiten ausbauen',
      beschreibung: 'Stationiere insgesamt 40 Einheiten in deinen Städten.',
      fortschritt: Math.min(truppen, truppenZiel),
      ziel: truppenZiel,
    },
    {
      id: 'forschung',
      titel: 'Eine Technologie erforschen',
      beschreibung: 'Schließe eine Forschung ab.',
      fortschritt: Math.min(forschung, 1),
      ziel: 1,
    },
  ];

  return eintraege.map((eintrag) => ({
    ...eintrag,
    fortschrittText: `${eintrag.fortschritt}/${eintrag.ziel}`,
    erfuellt: eintrag.fortschritt >= eintrag.ziel,
  }));
}
