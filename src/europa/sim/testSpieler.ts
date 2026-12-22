// Europa-Krone – Test-Spieler als reine Logik (ohne DOM, ohne Netz).
// Er spielt wie ein Mensch: baut, forscht, erklaert nach einfacher Regel Krieg,
// greift an und schliesst Frieden. Alle Entscheidungen sind deterministisch
// (fester Zufall ueber seed), damit der Sim-Test nicht wackelt.
import type {CityState, GameState, UnitCount, UnitType} from '../core/types';
import {applyCommand} from '../core/state';
import {
  CITY_UPGRADE_MANPOWER_COST,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_PEACE,
  TECH_BY_ID,
  UNIT_DEFS,
  cityUpgradeCost,
  defenseUpgradeCost,
  totalUnits,
  unitCost,
} from '../core/balance';
import {attackMultsFor, attackPowerAgainst, defenseMultsFor, defensePowerAgainst} from '../core/combat';
import {getRelation} from '../core/diplomacy';
import {waehleTruppen} from '../ai/bot';

export interface SpielerOptionen {
  /** Frieden ist erlaubt (Standard true). Bei false wird nie Frieden angeboten oder angenommen. */
  friedenErlaubt?: boolean;
}

export interface SpielerZugErgebnis {
  kriegeErklaert: number;
  angriffe: number;
  friedenAngebote: number;
  friedenAngenommen: number;
  verlegungen: number;
}

/** Einfache TECH-Reihenfolge des Test-Spielers. */
const TECHNIK_REIHENFOLGE = [
  'agriculture',
  'conscription',
  'infantryDoctrine',
  'logistics',
  'statecraft',
  'radar',
  'steel',
  'airDoctrine',
  'totalWar',
  'navalDoctrine',
] as const;

function eigeneStaedte(state: GameState, nationId: string): CityState[] {
  return Object.values(state.cities)
    .filter((city) => city.ownerId === nationId)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function nationPower(state: GameState, nationId: string): number {
  const nation = state.nations[nationId];
  if (!nation) return 0;
  const mults = attackMultsFor(nation.technologies);
  let sum = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) sum += totalUnits(city.units) * 10 * mults.infantry;
  }
  return sum;
}

/** Kann diese Stadt die Stadt `to` mit diesen Truppen erreichen? (vereinfacht, ein Land-Hop) */
function erreichbar(from: CityState, to: CityState): UnitCount {
  const units: UnitCount = {};
  for (const type of Object.keys(from.units) as UnitType[]) {
    const count = from.units[type] ?? 0;
    if (count <= 0) continue;
    const def = UNIT_DEFS[type];
    if (def.harborToHarbor) {
      if (from.harbor && to.harbor) units[type] = count;
      continue;
    }
    if (def.maxHops < 1) continue;
    if (def.needsAirport && !to.airport) continue;
    units[type] = count;
  }
  return units;
}

function angriffsVerhaeltnis(state: GameState, nationId: string, to: CityState, units: UnitCount): number {
  const angreifer = state.nations[nationId];
  const verteidiger = state.nations[to.ownerId];
  if (!angreifer || !verteidiger || totalUnits(units) === 0) return 0;
  const meine = attackPowerAgainst(units, to.units, attackMultsFor(angreifer.technologies), {inCity: true});
  const ihre =
    totalUnits(to.units) === 0
      ? 0
      : defensePowerAgainst(to.units, units, defenseMultsFor(verteidiger.technologies, to), {inCity: true});
  if (ihre <= 0) return meine > 0 ? Number.POSITIVE_INFINITY : 0;
  return meine / ihre;
}

interface Angriff {
  from: CityState;
  to: CityState;
  units: UnitCount;
  ratio: number;
  status: 'war' | 'peace';
  otherId: string;
}

function besteAngriffe(state: GameState, nationId: string): Angriff[] {
  const liste: Angriff[] = [];
  for (const from of eigeneStaedte(state, nationId)) {
    if (totalUnits(from.units) === 0) continue;
    for (const neighborId of [...from.neighbors].sort()) {
      const to = state.cities[neighborId];
      if (!to || to.ownerId === nationId) continue;
      const owner = state.nations[to.ownerId];
      if (!owner || !owner.active) continue;
      if (state.battles.some((battle) => battle.cityId === to.id)) continue;
      const relation = getRelation(state, nationId, to.ownerId);
      if (relation.status === 'allied') continue;
      const pactAktiv = relation.status === 'pact' && (relation.pactUntilTick === 0 || state.tick <= relation.pactUntilTick);
      if (pactAktiv) continue;
      if (relation.status === 'peace' && relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick) continue;
      const units = waehleTruppen(state, from, to, false);
      if (totalUnits(units) === 0) continue;
      const ratio = angriffsVerhaeltnis(state, nationId, to, units);
      liste.push({
        from,
        to,
        units,
        ratio,
        status: relation.status === 'war' ? 'war' : 'peace',
        otherId: to.ownerId,
      });
    }
  }
  return liste.sort((a, b) => {
    if (b.ratio !== a.ratio) return b.ratio - a.ratio;
    if (a.from.id !== b.from.id) return a.from.id < b.from.id ? -1 : 1;
    return a.to.id < b.to.id ? -1 : a.to.id > b.to.id ? 1 : 0;
  });
}

function kriegsGegner(state: GameState, nationId: string): string[] {
  const gegner: string[] = [];
  for (const key of Object.keys(state.relations).sort()) {
    const relation = state.relations[key];
    if (relation.status !== 'war') continue;
    if (relation.a !== nationId && relation.b !== nationId) continue;
    const otherId = relation.a === nationId ? relation.b : relation.a;
    if (state.nations[otherId]?.active) gegner.push(otherId);
  }
  return gegner;
}

/** Frieden: Angebote beantworten und eigene Angebote machen. */
function planeFrieden(state: GameState, nationId: string, playerId: string, rng: () => number, erlaubt: boolean, ergebnis: SpielerZugErgebnis): void {
  if (!erlaubt) return;
  for (const key of Object.keys(state.relations).sort()) {
    const relation = state.relations[key];
    if (relation.a !== nationId && relation.b !== nationId) continue;
    if (relation.status !== 'war') continue;
    const otherId = relation.a === nationId ? relation.b : relation.a;
    const other = state.nations[otherId];
    if (!other || !other.active) continue;
    const warLen = state.tick - (relation.warStartTick ?? state.tick);
    const meine = nationPower(state, nationId);
    const ihre = nationPower(state, otherId);

    // Eingehendes Friedensangebot beantworten.
    const angebot = relation.peaceOffers.find((o) => o.fromNationId === otherId && o.toNationId === nationId);
    if (angebot) {
      const accept = warLen >= 6 || ihre > meine * 1.15 || angebot.reparationsPct >= 10 || meine <= 0;
      if (applyCommand(state, playerId, {type: 'respondPeace', targetNationId: otherId, accept}).ok && accept) {
        ergebnis.friedenAngenommen += 1;
      }
      continue;
    }

    // Eigenes Angebot: bei klarer Unterlegenheit oder nach laengerem Krieg.
    if (relation.noPeaceUntilTick > state.tick || relation.peaceCooldownUntilTick > state.tick) continue;
    if (relation.peaceOffers.some((o) => o.fromNationId === nationId)) continue;
    if (state.nations[nationId].politicalPower < PP_COST_OFFER_PEACE) continue;
    const verliere = meine <= 0 || ihre > meine * 1.15;
    const muede = warLen >= 10 && rng() < 0.5;
    if (!verliere && !muede) continue;
    const reparationsPct = verliere ? 5 : 0;
    if (applyCommand(state, playerId, {type: 'offerPeace', targetNationId: otherId, reparationsPct}).ok) {
      ergebnis.friedenAngebote += 1;
    }
  }
}

/** Wirtschaft: Forschung, Stadtausbau, Verteidigung und Einheiten. */
function planeWirtschaft(state: GameState, nationId: string, playerId: string): void {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return;
  const staedte = eigeneStaedte(state, nationId);
  if (staedte.length === 0) return;
  const imKrieg = kriegsGegner(state, nationId).length > 0;

  // 1) Forschung, wenn kein Projekt laeuft.
  if (!nation.research) {
    for (const techId of TECHNIK_REIHENFOLGE) {
      const tech = TECH_BY_ID[techId];
      if (!tech || nation.technologies.includes(techId)) continue;
      if (nation.money >= tech.cost + 150) {
        if (applyCommand(state, playerId, {type: 'startResearch', techId}).ok) break;
      }
    }
  }

  // 2) Stadtausbau: niedrigste Stufe zuerst.
  const ausbau = staedte.slice().sort((a, b) => a.level - b.level || b.population - a.population)[0];
  const ausbauKosten = cityUpgradeCost(ausbau.level);
  if (
    ausbauKosten !== null &&
    nation.money >= ausbauKosten + 180 &&
    nation.manpower >= CITY_UPGRADE_MANPOWER_COST + 250
  ) {
    applyCommand(state, playerId, {type: 'upgradeCity', cityId: ausbau.id});
  }

  // 3) Verteidigung: alle drei Tage die schwachste Grenzstadt.
  if (state.tick % 3 === 0) {
    const grenz = staedte
      .filter((city) => city.neighbors.some((n) => state.cities[n] && state.cities[n].ownerId !== nationId))
      .sort((a, b) => a.defense - b.defense || b.population - a.population)[0];
    if (grenz) {
      const kosten = defenseUpgradeCost(grenz.defense);
      if (kosten !== null && nation.money >= kosten + 120) {
        applyCommand(state, playerId, {type: 'upgradeDefense', cityId: grenz.id});
      }
    }
  }

  // 4) Einheiten bauen (hoechstens 4 gleichzeitig, hoechstens 2 je Tag).
  const praeferenz: readonly UnitType[] = imKrieg
    ? ['tank', 'artillery', 'infantry']
    : ['infantry', 'artillery', 'tank'];
  for (let runde = 0; runde < 2; runde++) {
    const aktiveBauten = state.builds.filter((order) => order.nationId === nationId).length;
    if (aktiveBauten >= 4) break;
    let gebaut = false;
    for (const unit of praeferenz) {
      const def = UNIT_DEFS[unit];
      const kosten = unitCost(nation.technologies, unit);
      const reserve = runde === 0 ? 80 : 220;
      if (nation.money < kosten.money + reserve || nation.manpower < kosten.manpower) continue;
      const baustadt =
        staedte.find((city) => city.id === nation.capitalCityId && (!def.needsHarbor || city.harbor) && (!def.needsAirport || city.airport)) ??
        staedte
          .slice()
          .sort((a, b) => b.population - a.population)[0];
      if (!baustadt) continue;
      if (
        (def.needsHarbor && !baustadt.harbor) ||
        (def.needsAirport && !baustadt.airport)
      ) {
        continue;
      }
      if (applyCommand(state, playerId, {type: 'buildUnit', cityId: baustadt.id, unit, count: 1}).ok) {
        gebaut = true;
        break;
      }
    }
    if (!gebaut) break;
  }
}

/** Militaer: Krieg erklaeren (einfache Regel), angreifen, Truppen an die Front verlegen. */
function planeMilitaer(state: GameState, nationId: string, playerId: string, ergebnis: SpielerZugErgebnis): void {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return;
  const angriffe = besteAngriffe(state, nationId);
  let aktiveKriege = kriegsGegner(state, nationId);

  // Kriegserklaerung: hoechstens ein eigener Krieg gleichzeitig, ab Tag 3,
  // nur gegen ein Land im Frieden (kein Pakt, kein Buendnis, keine Waffenruhe)
  // und nur bei klarer Ueberlegenheit an der Grenze.
  if (aktiveKriege.length === 0 && state.tick >= 3 && nation.politicalPower >= PP_COST_DECLARE_WAR) {
    const kandidat = angriffe.find((ziel) => {
      if (ziel.status !== 'peace') return false;
      if (ziel.ratio < 1.5) return false;
      const relation = getRelation(state, nationId, ziel.otherId);
      if (relation.status === 'allied' || relation.status === 'pact') return false;
      if (relation.allianceOffer) return false;
      // Nicht in einen laufenden Krieg eines Dritten einsteigen.
      const andereKriege = Object.values(state.relations).filter(
        (r) => r.status === 'war' && (r.a === ziel.otherId || r.b === ziel.otherId),
      );
      if (andereKriege.length > 0) return false;
      return true;
    });
    if (kandidat) {
      if (applyCommand(state, playerId, {type: 'declareWar', targetNationId: kandidat.otherId}).ok) {
        ergebnis.kriegeErklaert += 1;
        aktiveKriege = kriegsGegner(state, nationId);
        if (applyCommand(state, playerId, {type: 'attackCity', fromCityId: kandidat.from.id, toCityId: kandidat.to.id, units: kandidat.units}).ok) {
          ergebnis.angriffe += 1;
        }
        return;
      }
    }
  }

  // Laufende Kriege: die besten Angriffe ausfuehren (hoechstens 3 je Tag).
  const kriegsZiele = angriffe.filter((ziel) => ziel.status === 'war' && aktiveKriege.includes(ziel.otherId));
  let ausgefuehrt = 0;
  for (const ziel of kriegsZiele) {
    if (ausgefuehrt >= 3) break;
    if (ziel.ratio < 1.2) continue;
    // Einheiten koennen sich seit dem Sammeln geaendert haben: erneut pruefen.
    const from = state.cities[ziel.from.id];
    const to = state.cities[ziel.to.id];
    if (!from || !to || from.ownerId !== nationId) continue;
    const units: UnitCount = {};
    for (const type of Object.keys(ziel.units) as UnitType[]) {
      const frei = Math.min(ziel.units[type] ?? 0, from.units[type] ?? 0);
      if (frei > 0) units[type] = frei;
    }
    if (totalUnits(units) === 0) continue;
    if (applyCommand(state, playerId, {type: 'attackCity', fromCityId: from.id, toCityId: to.id, units}).ok) {
      ergebnis.angriffe += 1;
      ausgefuehrt += 1;
    }
  }
  if (ausgefuehrt > 0) return;

  // Kein Angriff moeglich: Truppen aus dem Inneren an die Grenze verlegen.
  if (aktiveKriege.length === 0) return;
  const staedte = eigeneStaedte(state, nationId);
  const istGrenze = (city: CityState): boolean =>
    city.neighbors.some((n) => {
      const nb = state.cities[n];
      return nb && nb.ownerId !== nationId && aktiveKriege.includes(nb.ownerId);
    });
  const front = staedte.find((city) => istGrenze(city) && totalUnits(city.units) <= 2);
  if (!front) return;
  const quelle = staedte
    .filter((city) => city.id !== front.id && city.neighbors.includes(front.id) && totalUnits(city.units) > 2)
    .sort((a, b) => totalUnits(b.units) - totalUnits(a.units) || (a.id < b.id ? -1 : 1))[0];
  if (!quelle) return;
  const units = waehleTruppen(state, quelle, front, false);
  if (totalUnits(units) === 0) return;
  if (applyCommand(state, playerId, {type: 'moveUnits', fromCityId: quelle.id, toCityId: front.id, units}).ok) {
    ergebnis.verlegungen += 1;
  }
}

/** Ein kompletter Zug des Test-Spielers fuer den naechsten Spieltag. */
export function spieleTestSpielerZug(
  state: GameState,
  nationId: string,
  rng: () => number,
  optionen: SpielerOptionen = {},
): SpielerZugErgebnis {
  const ergebnis: SpielerZugErgebnis = {
    kriegeErklaert: 0,
    angriffe: 0,
    friedenAngebote: 0,
    friedenAngenommen: 0,
    verlegungen: 0,
  };
  const nation = state.nations[nationId];
  if (!nation || !nation.active || state.winnerId) return ergebnis;
  const playerId = nation.playerId;
  planeFrieden(state, nationId, playerId, rng, optionen.friedenErlaubt !== false, ergebnis);
  planeWirtschaft(state, nationId, playerId);
  planeMilitaer(state, nationId, playerId, ergebnis);
  return ergebnis;
}
