// Reine Rechen-Helfer fuer das Militaer-Panel (ohne DOM).
// Nutzt dieselben Regeln wie Stadtpanel und actions/truppen.ts (keine neuen Kosten oder Regeln).
import type {GameState, UnitCount, UnitType} from '../core/types';
import {MILITAER_TECH_IDS, TECH_BY_ID, UNIT_DEFS, UNIT_TYPES, totalUnits} from '../core/balance';
import {attackMultsFor, attackPowerAgainst, defenseMultsFor, defensePowerAgainst} from '../core/combat';
import {truppenZielPruefen, truppenZiele} from '../actions/truppen';
import {forschungsLage, type ForschungsLage} from '../actions/forschung';
import {eigeneStaedte, laufendeBauauftraege} from './panelModel';

/** Hoechstens so viele angreifbare Ziele zeigt der Abschnitt "Front". */
export const MAX_FRONT_ZIELE = 5;

export interface MilitaerEinheitAnzeige {
  unit: UnitType;
  name: string;
  anzahl: number;
}

export interface MilitaerStadtAnzeige {
  cityId: string;
  name: string;
  isCapital: boolean;
  /** Alle fuenf Einheitenarten, auch mit 0 Bestand. */
  einheiten: MilitaerEinheitAnzeige[];
  gesamt: number;
}

export interface MilitaerFrontZiel {
  fromCityId: string;
  fromName: string;
  toCityId: string;
  toName: string;
  ownerId: string;
  ownerName: string;
  /** Verteidigungsstufe der Zielstadt. */
  verteidigung: number;
  /** Gerundete Angriffskraft der entsandten Truppen. */
  meineStaerke: number;
  /** Gerundete Verteidigungskraft der Zielstadt. */
  gegnerStaerke: number;
  /** meineStaerke / gegnerStaerke; null, wenn die Stadt keine Kampfkraft hat. */
  verhaeltnis: number | null;
  verhaeltnisText: string;
  /** Einheiten, die der Knopf "Angreifen" schickt (nur Einheiten, die das Ziel erreichen). */
  angriffsTruppen: UnitCount;
}

export interface MilitaerBaustelle {
  cityId: string;
  cityName: string;
  art: 'rekrutierung';
  unit: UnitType;
  name: string;
  anzahl: number;
  ticksLeft: number;
  totalTicks: number;
  prozent: number;
}

export interface MilitaerLage {
  gesamtzahl: number;
  arten: MilitaerEinheitAnzeige[];
  staedte: MilitaerStadtAnzeige[];
  front: MilitaerFrontZiel[];
  baustellen: MilitaerBaustelle[];
}

/** Verhaeltnis als Text mit deutschem Komma, z.B. "1,4x" (ohne Gegner: "—"). */
export function formatVerhaeltnis(wert: number | null): string {
  if (wert === null || !Number.isFinite(wert)) return '—';
  return `${wert.toFixed(1).replace('.', ',')}x`;
}

/** Eigene Staedte mit allen fuenf Einheitenarten und Gesamtzahl je Stadt. */
export function militaerStaedte(state: GameState, nationId: string): MilitaerStadtAnzeige[] {
  const nation = state.nations[nationId];
  if (!nation) return [];
  return eigeneStaedte(state, nationId).map((city) => {
    const einheiten: MilitaerEinheitAnzeige[] = UNIT_TYPES.map((unit) => ({
      unit,
      name: UNIT_DEFS[unit].name,
      anzahl: city.units[unit] ?? 0,
    }));
    return {
      cityId: city.id,
      name: city.name,
      isCapital: city.id === nation.capitalCityId,
      einheiten,
      gesamt: totalUnits(city.units),
    };
  });
}

/** Summe je Einheitenart ueber alle eigenen Staedte. */
export function militaerArten(staedte: readonly MilitaerStadtAnzeige[]): MilitaerEinheitAnzeige[] {
  return UNIT_TYPES.map((unit) => {
    let anzahl = 0;
    for (const stadt of staedte) {
      const eintrag = stadt.einheiten.find((e) => e.unit === unit);
      anzahl += eintrag ? eintrag.anzahl : 0;
    }
    return {unit, name: UNIT_DEFS[unit].name, anzahl};
  });
}

/** Laufende Rekrutierungen aller eigenen Staedte mit Resttagen und Fortschritt. */
export function militaerBaustellen(state: GameState, nationId: string): MilitaerBaustelle[] {
  const nation = state.nations[nationId];
  if (!nation) return [];
  const result: MilitaerBaustelle[] = [];
  for (const city of eigeneStaedte(state, nationId)) {
    for (const auftrag of laufendeBauauftraege(state, nationId, city.id)) {
      result.push({
        cityId: city.id,
        cityName: city.name,
        art: 'rekrutierung',
        unit: auftrag.unit,
        name: auftrag.name,
        anzahl: auftrag.anzahl,
        ticksLeft: auftrag.ticksLeft,
        totalTicks: auftrag.totalTicks,
        prozent: auftrag.prozent,
      });
    }
  }
  return result;
}

/**
 * Truppen einer Stadt, die ein Angriffsziel tatsaechlich erreichen.
 * Jede Art wird einzeln mit truppenZielPruefen geprueft (gleiche Regel wie im Stadtpanel).
 * Ergebnis ist leer, wenn kein Angriff moeglich ist.
 */
export function angriffsTruppen(state: GameState, nationId: string, fromCityId: string, toCityId: string): UnitCount {
  const fromCity = state.cities[fromCityId];
  if (!fromCity || fromCity.ownerId !== nationId) return {};
  const auswahl: UnitCount = {};
  for (const type of UNIT_TYPES) {
    const anzahl = fromCity.units[type] ?? 0;
    if (anzahl <= 0) continue;
    if (truppenZielPruefen(state, nationId, fromCityId, toCityId, {[type]: anzahl}).ok) {
      auswahl[type] = anzahl;
    }
  }
  if (totalUnits(auswahl) <= 0) return {};
  const gesamt = truppenZielPruefen(state, nationId, fromCityId, toCityId, auswahl);
  if (!gesamt.ok || gesamt.art !== 'attack') return {};
  return auswahl;
}

function vergleicheFront(a: MilitaerFrontZiel, b: MilitaerFrontZiel): number {
  if (a.verhaeltnis === null && b.verhaeltnis !== null) return 1;
  if (a.verhaeltnis !== null && b.verhaeltnis === null) return -1;
  if (a.verhaeltnis !== null && b.verhaeltnis !== null && b.verhaeltnis !== a.verhaeltnis) {
    return b.verhaeltnis - a.verhaeltnis;
  }
  return a.toName.localeCompare(b.toName, 'de') || a.fromCityId.localeCompare(b.fromCityId);
}

/**
 * Bis zu 5 angreifbare Ziele: nur Staedte im Krieg, die von einer eigenen Stadt
 * mit Truppen erreichbar sind (truppenZiele/erreichbar wie im Stadtpanel).
 * Sortiert nach Verhaeltnis (beste Aussicht zuerst). Je Ziel zaehlt die beste eigene Stadt.
 */
export function frontLage(state: GameState, nationId: string, maxZiele = MAX_FRONT_ZIELE): MilitaerFrontZiel[] {
  const nation = state.nations[nationId];
  if (!nation) return [];
  const beste = new Map<string, MilitaerFrontZiel>();
  for (const city of eigeneStaedte(state, nationId)) {
    for (const ziel of truppenZiele(state, nationId, city.id)) {
      if (ziel.art !== 'attack' || !ziel.erreichbar) continue;
      const toCity = state.cities[ziel.toCityId];
      if (!toCity) continue;
      const owner = state.nations[toCity.ownerId];
      if (!owner || !owner.active) continue;
      const truppen = angriffsTruppen(state, nationId, city.id, toCity.id);
      if (totalUnits(truppen) <= 0) continue;
      // Laeuft schon eine Belagerung, stehen die Verteidiger in der Schlacht statt in der Stadt.
      const belagerung = state.battles.find((battle) => battle.cityId === toCity.id && battle.defenderId === toCity.ownerId);
      const verteidiger = belagerung ? belagerung.defenderUnits : toCity.units;
      const meineStaerke = Math.round(
        attackPowerAgainst(truppen, verteidiger, attackMultsFor(nation.technologies), {inCity: true}),
      );
      const gegnerStaerke = Math.round(
        defensePowerAgainst(verteidiger, truppen, defenseMultsFor(owner.technologies, toCity), {inCity: true}),
      );
      const verhaeltnis = gegnerStaerke > 0 ? meineStaerke / gegnerStaerke : null;
      const eintrag: MilitaerFrontZiel = {
        fromCityId: city.id,
        fromName: city.name,
        toCityId: toCity.id,
        toName: toCity.name,
        ownerId: owner.id,
        ownerName: owner.name,
        verteidigung: toCity.defense,
        meineStaerke,
        gegnerStaerke,
        verhaeltnis,
        verhaeltnisText: formatVerhaeltnis(verhaeltnis),
        angriffsTruppen: truppen,
      };
      const vorhanden = beste.get(toCity.id);
      if (!vorhanden || vergleicheFront(eintrag, vorhanden) < 0) beste.set(toCity.id, eintrag);
    }
  }
  return [...beste.values()].sort(vergleicheFront).slice(0, Math.max(0, maxZiele));
}

/** Angriff auf genau eine Stadt (v4.2, Knopf "Angreifen" im Stadt-Panel im Laufmodus). */
export interface MilitaerStadtAngriff extends MilitaerFrontZiel {
  /** Fahrtdauer in Spieltagen bis zur Ankunft (null, wenn nicht berechenbar). */
  ticks: number | null;
}

export type AngriffAufStadtErgebnis = {ok: true; angriff: MilitaerStadtAngriff} | {ok: false; grund: string};

/**
 * Prueft den Angriff auf eine fremde Stadt mit demselben Weg wie Militaer-Panel und Stadtpanel
 * (frontLage -> angriffsTruppen -> truppenZielPruefen). Liefert die Staerken beider Seiten
 * oder einen kurzen Grund, warum gerade kein Angriff geht.
 */
export function angriffAufStadt(state: GameState, nationId: string, toCityId: string): AngriffAufStadtErgebnis {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return {ok: false, grund: 'Eigenes Land ist nicht aktiv.'};
  const toCity = state.cities[toCityId];
  if (!toCity) return {ok: false, grund: 'Stadt gibt es nicht.'};
  if (toCity.ownerId === nationId) return {ok: false, grund: 'Eigene Stadt, kein Angriff nötig.'};
  const owner = state.nations[toCity.ownerId];
  if (!owner || !owner.active) return {ok: false, grund: 'Die Stadt gehört keinem aktiven Land.'};
  const ziel = frontLage(state, nationId, Number.MAX_SAFE_INTEGER).find((z) => z.toCityId === toCityId);
  if (!ziel) return {ok: false, grund: angriffGrund(state, nationId, toCity, owner.name)};
  const pruefung = truppenZielPruefen(state, nationId, ziel.fromCityId, toCityId, ziel.angriffsTruppen);
  return {ok: true, angriff: {...ziel, ticks: pruefung.ok ? pruefung.ticks : null}};
}

/** Kurzer Grund, warum kein Angriff auf die Stadt moeglich ist (wie im Stadtpanel). */
function angriffGrund(state: GameState, nationId: string, toCity: {id: string; name: string}, ownerName: string): string {
  let ersterGrund: string | null = null;
  for (const city of eigeneStaedte(state, nationId)) {
    const pruefung = truppenZielPruefen(state, nationId, city.id, toCity.id, {...city.units});
    if (!pruefung.reason) continue;
    if (pruefung.reason.startsWith('Kein Krieg')) return pruefung.reason;
    if (!ersterGrund) ersterGrund = pruefung.reason;
  }
  return ersterGrund ?? `Kein Angriff auf ${toCity.name} möglich (keine Truppen in Reichweite oder kein Krieg mit ${ownerName}).`;
}

/** v5.16: Militaer-Technologien fuer das Militaer-Panel (gleiche Forschungsregeln wie im Forschungs-Panel). */
export function militaerForschungsLage(state: GameState, nationId: string): ForschungsLage {
  const lage = forschungsLage(state, nationId);
  const erlaubt = new Set(MILITAER_TECH_IDS);
  return {
    laufend: lage.laufend && erlaubt.has(lage.laufend.techId) ? lage.laufend : null,
    techniken: lage.techniken.filter((tech) => erlaubt.has(tech.techId)),
    erforscht: lage.erforscht.filter((name) => MILITAER_TECH_IDS.some((id) => (TECH_BY_ID[id]?.name ?? id) === name)),
  };
}

/** Alle Angaben fuer das Militaer-Panel: Einheiten nach Art und Stadt, Front, Baustellen. */
export function militaerLage(state: GameState, nationId: string): MilitaerLage {
  const staedte = militaerStaedte(state, nationId);
  const arten = militaerArten(staedte);
  const gesamtzahl = staedte.reduce((sum, stadt) => sum + stadt.gesamt, 0);
  return {
    gesamtzahl,
    arten,
    staedte,
    front: frontLage(state, nationId),
    baustellen: militaerBaustellen(state, nationId),
  };
}
