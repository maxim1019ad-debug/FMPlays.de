// Europa-Krone v5.16: Auto-Angriff je Trupp oder Gruppe.
// Regel-KI ohne Netz: schickt nur Angriffe mit klarer Uebermacht, waehlt nahe und
// guenstige Ziele, verheizt keine Truppen und laesst die eigene Verteidigung vor.
import type {AutoAngriffAuftrag, CommandResult, GameState, UnitCount} from '../core/types';
import {UNIT_TYPES, normalizeUnitSelection, totalUnits} from '../core/balance';
import {attackMultsFor, attackPowerAgainst, defenseMultsFor, defensePowerAgainst, describeUnits} from '../core/combat';
import {nextId, pushEvent} from '../core/types';
import {attackCity} from '../core/economy';
import {truppenZielPruefen, truppenZiele} from '../actions/truppen';

/** So viel staerker muss der Trupp sein, bevor die Regel-KI angreift. */
export const AUTO_ANGRIFF_MIN_VERHAELTNIS = 1.3;
export const AUTO_ANGRIFF_NAME_MAX = 40;

export interface AutoAngriffZiel {
  fromCityId: string;
  toCityId: string;
  toName: string;
  meineStaerke: number;
  gegnerStaerke: number;
  verhaeltnis: number | null;
  verhaeltnisText: string;
  ticks: number;
  units: UnitCount;
}

export interface AutoAngriffAnzeige {
  id: string;
  cityId: string;
  cityName: string;
  name: string;
  units: UnitCount;
  anzahl: number;
  /** Bestes Ziel fuer den naechsten Angriff (null = gerade keins). */
  ziel: AutoAngriffZiel | null;
  grund: string | null;
}

function formatVerhaeltnis(wert: number | null): string {
  if (wert === null || !Number.isFinite(wert)) return '—';
  return `${wert.toFixed(1).replace('.', ',')}x`;
}

/** Bestes Ziel fuer einen Auftrag suchen (ohne den Spielstand zu aendern). */
function besterAutoAngriff(
  state: GameState,
  nationId: string,
  order: AutoAngriffAuftrag,
): {ziel: AutoAngriffZiel | null; grund: string} {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return {ziel: null, grund: 'Nation ist nicht aktiv.'};
  const city = state.cities[order.cityId];
  if (!city || city.ownerId !== nationId) return {ziel: null, grund: 'Stadt ist nicht mehr in eigener Hand.'};
  // Eigene Stadt wird belagert: Truppen bleiben zur Verteidigung.
  if (state.battles.some((battle) => battle.cityId === city.id && battle.defenderId === city.ownerId)) {
    return {ziel: null, grund: 'Stadt wird belagert – Truppen bleiben zur Verteidigung.'};
  }
  if (state.missions.some((mission) => mission.nationId === nationId && mission.fromCityId === city.id && mission.kind === 'attack')) {
    return {ziel: null, grund: 'Trupp ist schon unterwegs.'};
  }
  // Verfuegbar sind nur die Einheiten des Trupps, die wirklich in der Stadt stehen.
  const verfuegbar: UnitCount = {};
  for (const type of UNIT_TYPES) {
    const anzahl = Math.min(order.units[type] ?? 0, city.units[type] ?? 0);
    if (anzahl > 0) verfuegbar[type] = anzahl;
  }
  if (totalUnits(verfuegbar) <= 0) return {ziel: null, grund: 'Keine Truppen des Trupps in der Stadt.'};

  const kandidaten = truppenZiele(state, nationId, city.id).filter((ziel) => ziel.art === 'attack' && ziel.erreichbar);
  if (kandidaten.length === 0) return {ziel: null, grund: 'Kein erreichbares Angriffsziel in der Nähe.'};

  let bester: {ziel: AutoAngriffZiel; score: number} | null = null;
  for (const kandidat of kandidaten) {
    const toCity = state.cities[kandidat.toCityId];
    if (!toCity) continue;
    const owner = state.nations[toCity.ownerId];
    if (!owner || !owner.active) continue;
    // Nur Einheiten nehmen, die dieses Ziel wirklich erreichen (z. B. kein Schiff auf dem Landweg).
    const auswahl: UnitCount = {};
    for (const type of UNIT_TYPES) {
      const anzahl = verfuegbar[type] ?? 0;
      if (anzahl <= 0) continue;
      if (truppenZielPruefen(state, nationId, city.id, toCity.id, {[type]: anzahl}).ok) auswahl[type] = anzahl;
    }
    if (totalUnits(auswahl) <= 0) continue;
    const pruefung = truppenZielPruefen(state, nationId, city.id, toCity.id, auswahl);
    if (!pruefung.ok || pruefung.art !== 'attack') continue;
    const belagerung = state.battles.find((battle) => battle.cityId === toCity.id && battle.defenderId === toCity.ownerId);
    const verteidiger = belagerung ? belagerung.defenderUnits : toCity.units;
    const meineStaerke = Math.round(
      attackPowerAgainst(auswahl, verteidiger, attackMultsFor(nation.technologies), {inCity: true}),
    );
    const gegnerStaerke = Math.round(
      defensePowerAgainst(verteidiger, auswahl, defenseMultsFor(owner.technologies, toCity), {inCity: true}),
    );
    if (meineStaerke <= 0) continue;
    const verhaeltnis = gegnerStaerke > 0 ? meineStaerke / gegnerStaerke : null;
    // Nicht sinnlos in Uebermacht laufen: klare Uebermacht noetig (wehrlose Stadt ist immer ein Ziel).
    if (verhaeltnis !== null && verhaeltnis < AUTO_ANGRIFF_MIN_VERHAELTNIS) continue;
    const effektiv = verhaeltnis === null ? 10 : verhaeltnis;
    const ticks = Math.max(1, pruefung.ticks ?? 1);
    // Naehe zaehlt: weit entfernte Ziele brauchen deutlich mehr Uebermacht fuer denselben Vorrang.
    const score = effektiv / (1 + 0.5 * ticks);
    const eintrag: AutoAngriffZiel = {
      fromCityId: city.id,
      toCityId: toCity.id,
      toName: toCity.name,
      meineStaerke,
      gegnerStaerke,
      verhaeltnis,
      verhaeltnisText: formatVerhaeltnis(verhaeltnis),
      ticks,
      units: auswahl,
    };
    if (
      !bester ||
      score > bester.score + 1e-9 ||
      (Math.abs(score - bester.score) <= 1e-9 &&
        (eintrag.toName.localeCompare(bester.ziel.toName, 'de') < 0 ||
          (eintrag.toName === bester.ziel.toName && eintrag.toCityId < bester.ziel.toCityId)))
    ) {
      bester = {ziel: eintrag, score};
    }
  }
  if (!bester) {
    return {ziel: null, grund: `Kein günstiges Ziel (mindestens ${AUTO_ANGRIFF_MIN_VERHAELTNIS.toFixed(1).replace('.', ',')}-fache Stärke nötig).`};
  }
  return {ziel: bester.ziel, grund: ''};
}

/** Schaltet den Auto-Angriff fuer einen Trupp oder eine Gruppe an oder aus. */
export function setzeAutoAngriff(
  state: GameState,
  nationId: string,
  cityId: string,
  roherName: string,
  rawUnits: UnitCount,
  an: boolean,
): CommandResult {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return {ok: false, reason: 'Nation ist nicht aktiv.'};
  const city = state.cities[cityId];
  if (!city || city.ownerId !== nationId) return {ok: false, reason: 'Stadt gehört nicht dem Spieler.'};
  const name = (typeof roherName === 'string' ? roherName.trim() : '').slice(0, AUTO_ANGRIFF_NAME_MAX) || 'Trupp';
  if (!Array.isArray(state.autoAngriffe)) state.autoAngriffe = [];
  const index = state.autoAngriffe.findIndex(
    (auftrag) => auftrag.nationId === nationId && auftrag.cityId === cityId && auftrag.name === name,
  );
  if (!an) {
    if (index < 0) return {ok: true};
    state.autoAngriffe.splice(index, 1);
    pushEvent(state, 'info', `${nation.name}: Auto-Angriff für ${name} in ${city.name} aus.`, {actorId: nationId});
    return {ok: true};
  }
  const selection = normalizeUnitSelection(rawUnits);
  if (!selection.ok) return {ok: false, reason: selection.reason};
  if (totalUnits(city.units) <= 0) return {ok: false, reason: `Keine Truppen in ${city.name}.`};
  if (index >= 0) {
    state.autoAngriffe[index].units = selection.units;
  } else {
    state.autoAngriffe.push({
      id: nextId(state, 'auto'),
      nationId,
      cityId,
      name,
      units: selection.units,
    });
  }
  pushEvent(state, 'info', `${nation.name}: Auto-Angriff für ${name} in ${city.name} an.`, {actorId: nationId});
  return {ok: true};
}

/** Ein Tick Auto-Angriff: jeder aktive Auftrag prueft Ziele und schickt den Trupp bei Uebermacht los. */
export function stepAutoAngriff(state: GameState): void {
  const auftraege = state.autoAngriffe ?? [];
  if (auftraege.length === 0) return;
  for (const order of [...auftraege]) {
    const nation = state.nations[order.nationId];
    const stadt = state.cities[order.cityId];
    // Stadt verloren oder Land ausgeschieden: Auftrag sauber entfernen.
    if (!nation || !nation.active || !stadt || stadt.ownerId !== nation.id) {
      state.autoAngriffe = (state.autoAngriffe ?? []).filter((auftrag) => auftrag !== order);
      continue;
    }
    const plan = besterAutoAngriff(state, nation.id, order);
    if (!plan.ziel) continue;
    const ziel = plan.ziel;
    const result = attackCity(state, nation.id, ziel.fromCityId, ziel.toCityId, ziel.units);
    if (!result.ok) continue;
    pushEvent(
      state,
      'movement',
      `Auto-Angriff: ${nation.name} schickt ${describeUnits(ziel.units)} nach ${ziel.toName} (Verhältnis ${ziel.verhaeltnisText}).`,
      {actorId: nation.id, targetId: state.cities[ziel.toCityId]?.ownerId, cityId: ziel.toCityId},
    );
  }
}

/** Anzeige aller Auto-Angriffe einer Nation inklusive naechstem Ziel fuer das Militaer-Panel. */
export function autoAngriffLage(state: GameState, nationId: string): AutoAngriffAnzeige[] {
  const result: AutoAngriffAnzeige[] = [];
  for (const order of state.autoAngriffe ?? []) {
    if (order.nationId !== nationId) continue;
    const city = state.cities[order.cityId];
    const plan = besterAutoAngriff(state, nationId, order);
    result.push({
      id: order.id,
      cityId: order.cityId,
      cityName: city ? city.name : order.cityId,
      name: order.name,
      units: {...order.units},
      anzahl: totalUnits(order.units),
      ziel: plan.ziel,
      grund: plan.ziel ? null : plan.grund,
    });
  }
  return result;
}
