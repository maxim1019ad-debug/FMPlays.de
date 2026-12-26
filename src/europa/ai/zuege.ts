// Europa-Krone – Zugplanung der KI: plant Befehle (reine Funktion, kein Zustandswechsel).
import type {CityState, Command, UnitCount} from '../core/types';
import {
  CITY_UPGRADE_MANPOWER_COST,
  MIN_TRUST_FOR_ALLIANCE,
  PP_COST_BREAK_ALLIANCE,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_ALLIANCE,
  PP_COST_OFFER_PEACE,
  MIN_TRUST_FOR_TRADE,
  TECH_BY_ID,
  UNIT_DEFS,
  cityUpgradeCost,
  defenseUpgradeCost,
  totalUnits,
  unitCost,
} from '../core/balance';
import {attackMultsFor, powerOf} from '../core/combat';
import {kiAngebotGesperrt} from '../core/diplomacy';
import {VERTRAUEN_REKRUTIERUNG_MIN} from '../game/vertrauen';
import {hashText} from './zufall';
import {technikReihenfolge} from './staerken';
import {
  aktiveAndereNationen,
  angriffskraft,
  eigeneStaedte,
  gesamtkraftFuer,
  istGrenzstadt,
  kriegsGegner,
  kriegsNationenFuer,
  nachbarNationen,
  relationZwischen,
  setzeStatus,
  staedteFuer,
  stadtVerteidigungskraft,
  statusZwischen,
  truppenGesamt,
  waehleTruppen,
  type BotKontext,
} from './bot';

/** Plant alle Befehle fuer einen Tick und ein Land. Veraendert den Spielstand nicht. */
export function planeZug(k: BotKontext): Command[] {
  if (k.state.winnerId) return [];
  if (!k.nation.active) return [];
  if (staedteFuer(k).length === 0) return [];

  planeAngeboteBeantworten(k);
  planeDiplomatie(k);
  planeWirtschaft(k);
  planeMilitaer(k);
  return k.befehle;
}

// --- Diplomatie: eingehende Angebote beantworten ---

function planeAngeboteBeantworten(k: BotKontext): void {
  let gesperrt: Set<string> | null = null;
  for (const key of Object.keys(k.state.relations).sort()) {
    const relation = k.state.relations[key];

    // Eingehendes Buendnisangebot
    const angebot = relation.allianceOffer;
    if (angebot && angebot.toNationId === k.landId && angebot.fromNationId !== k.landId) {
      const fromId = angebot.fromNationId;
      const from = k.state.nations[fromId];
      if (from && from.active) {
        const accept = relation.trust >= 15 && k.rng() < k.regeln.buendnisAnnehmen;
        k.befehle.push({type: 'respondAlliance', targetNationId: fromId, accept});
        if (accept) {
          k.neuVerbuendet.add(fromId);
          setzeStatus(k, fromId, 'allied');
        }
      }
    }

    // v7.8: Eingehendes Handelsangebot
    const handelsAngebot = relation.tradeOffer;
    if (handelsAngebot && handelsAngebot.toNationId === k.landId && handelsAngebot.fromNationId !== k.landId) {
      const fromId = handelsAngebot.fromNationId;
      const from = k.state.nations[fromId];
      if (from && from.active) {
        const accept = relation.status !== 'war' && relation.trust >= MIN_TRUST_FOR_TRADE;
        k.befehle.push({type: 'respondTrade', targetNationId: fromId, accept});
      }
    }

    // Eingehende Friedensangebote
    if (relation.peaceOffers.length === 0) continue;
    if (!gesperrt) gesperrt = new Set<string>();
    for (const offer of relation.peaceOffers) {
      if (offer.toNationId !== k.landId || offer.fromNationId === k.landId) continue;
      const fromId = offer.fromNationId;
      if (gesperrt.has(fromId)) continue;
      const from = k.state.nations[fromId];
      if (!from || !from.active) continue;
      gesperrt.add(fromId);
      const accept = entscheideFrieden(k, fromId, offer.reparationsPct);
      k.befehle.push({type: 'respondPeace', targetNationId: fromId, accept});
      if (accept) setzeStatus(k, fromId, 'peace');
    }
  }
}

function entscheideFrieden(k: BotKontext, gegnerId: string, reparationsPct: number): boolean {
  const meine = gesamtkraftFuer(k, k.landId);
  const ihre = gesamtkraftFuer(k, gegnerId);
  let chance = k.regeln.friedenAnnehmen;
  if (ihre > meine * 1.25) chance += 0.3;
  if (meine > ihre * 1.5) chance -= 0.25;
  if (reparationsPct >= 25) chance += 0.2;
  chance = Math.max(0, Math.min(1, chance));
  return k.rng() < chance;
}

// --- Diplomatie: eigene Aktionen ---

function planeDiplomatie(k: BotKontext): void {
  // 1. Frieden anbieten, wenn wir klar unterlegen sind.
  if (k.pp >= PP_COST_OFFER_PEACE) {
    for (const gegnerId of kriegsGegner(k)) {
      const relation = relationZwischen(k.state, k.landId, gegnerId);
      if (!relation || relation.status !== 'war') continue;
      if (relation.peaceOffers.some((o) => o.fromNationId === k.landId)) continue;
      if (relation.peaceOffers.some((o) => o.toNationId === k.landId)) continue;
      const meine = gesamtkraftFuer(k, k.landId);
      const ihre = gesamtkraftFuer(k, gegnerId);
      if (meine > 0 && ihre > meine * 2.2 && k.rng() < 0.25) {
        const rep = k.profil.persoenlichkeit === 'gierig' ? 0 : k.profil.staerke === 'schwach' ? 15 : 5;
        k.befehle.push({type: 'offerPeace', targetNationId: gegnerId, reparationsPct: rep});
        k.pp -= PP_COST_OFFER_PEACE;
        return;
      }
    }
  }

  // 2. Buendnis brechen, aber nur wenn es sich lohnt (deutliche Uebermacht).
  if (k.pp >= PP_COST_BREAK_ALLIANCE) {
    const partner = aktiveAndereNationen(k).filter((id) => statusZwischen(k, id) === 'allied');
    for (const partnerId of partner) {
      if (k.neuVerbuendet.has(partnerId)) continue;
      const relation = relationZwischen(k.state, k.landId, partnerId);
      if (!relation || relation.betrayal) continue;
      const meine = gesamtkraftFuer(k, k.landId);
      const ihre = gesamtkraftFuer(k, partnerId);
      if (ihre <= 0) continue;
      const lohnt = meine > ihre * 1.6 + 30;
      if (lohnt && k.rng() < k.regeln.bruchChance) {
        k.befehle.push({type: 'breakAlliance', targetNationId: partnerId});
        k.pp -= PP_COST_BREAK_ALLIANCE;
        return;
      }
    }
  }

  // 3. Buendnis anbieten (stark/freundlich haeufiger, schwach selten).
  if (k.pp >= PP_COST_OFFER_ALLIANCE && k.rng() < k.regeln.buendnisChance) {
    const kandidaten = aktiveAndereNationen(k).filter((id) => {
      if (statusZwischen(k, id) !== 'peace') return false;
      const relation = relationZwischen(k.state, k.landId, id);
      if (!relation) return false;
      if (relation.allianceOffer) return false;
      if (relation.allianceCooldownUntilTick > k.state.tick) return false;
      if (relation.trust < MIN_TRUST_FOR_ALLIANCE) return false;
      if (kiAngebotGesperrt(k.state, k.landId, id)) return false;
      return true;
    });
    if (kandidaten.length > 0) {
      const nachbarn = nachbarNationen(k.state, k.landId);
      kandidaten.sort((a, b) => {
        const na = nachbarn.has(a) ? 0 : 1;
        const nb = nachbarn.has(b) ? 0 : 1;
        if (na !== nb) return na - nb;
        const ta = relationZwischen(k.state, k.landId, a)?.trust ?? 0;
        const tb = relationZwischen(k.state, k.landId, b)?.trust ?? 0;
        if (ta !== tb) return tb - ta;
        return a < b ? -1 : a > b ? 1 : 0;
      });
      k.befehle.push({type: 'offerAlliance', targetNationId: kandidaten[0]});
      k.pp -= PP_COST_OFFER_ALLIANCE;
    }
  }
}

// --- Wirtschaft: Forschung, Stadtausbau, Verteidigung, Einheiten ---

function planeWirtschaft(k: BotKontext): void {
  const staerke = k.profil.staerke;
  if (staerke === 'stark') {
    // Zuerst Wirtschaft und Forschung ausbauen.
    planeStadtAusbau(k);
    planeForschung(k);
    planeVerteidigung(k);
    planeEinheiten(k);
  } else if (staerke === 'mittel') {
    planeStadtAusbau(k);
    planeVerteidigung(k);
    planeForschung(k);
    planeEinheiten(k);
  } else {
    // schwach: baut oft (und oft unnoetig) Truppen, alles andere selten.
    planeEinheiten(k);
    planeStadtAusbau(k);
    planeVerteidigung(k);
    planeForschung(k);
  }
}

function planeStadtAusbau(k: BotKontext): void {
  if (k.rng() >= k.regeln.stadtAusbauChance) return;
  const staedte = staedteFuer(k)
    .slice()
    .sort((a, b) => a.level - b.level || b.population - a.population || (a.id < b.id ? -1 : 1));
  for (const city of staedte) {
    const cost = cityUpgradeCost(city.level);
    if (cost === null) continue;
    if (k.geld < cost + k.regeln.stadtAusbauReserve) return;
    if (k.mannschaft < CITY_UPGRADE_MANPOWER_COST + k.regeln.mannschaftsPuffer) return;
    k.befehle.push({type: 'upgradeCity', cityId: city.id});
    k.geld -= cost;
    k.mannschaft -= CITY_UPGRADE_MANPOWER_COST;
    return;
  }
}

function planeForschung(k: BotKontext): void {
  if (k.forschungLaeuft || k.nation.research) return;
  if (k.rng() >= k.regeln.forschungChance) return;
  const verfuegbar = k.geld - k.regeln.forschungReserve;
  if (verfuegbar <= 0) return;
  for (const techId of technikReihenfolge(k.profil.staerke)) {
    const tech = TECH_BY_ID[techId];
    if (!tech || k.nation.technologies.includes(techId)) continue;
    if (tech.cost <= verfuegbar) {
      k.befehle.push({type: 'startResearch', techId});
      k.geld -= tech.cost;
      k.forschungLaeuft = true;
      return;
    }
  }
}

function planeVerteidigung(k: BotKontext): void {
  if (k.rng() >= k.regeln.verteidigungChance) return;
  const staedte = staedteFuer(k);
  let kandidaten = staedte.filter((city) => city.defense < k.regeln.verteidigungMaxStufe);
  if (kandidaten.length === 0) return;
  if (k.profil.staerke === 'stark') {
    // Verteidigung an der Grenze ausbauen.
    const grenz = kandidaten.filter((city) => istGrenzstadt(k.state, city));
    if (grenz.length > 0) kandidaten = grenz;
    kandidaten.sort((a, b) => a.defense - b.defense || b.population - a.population || (a.id < b.id ? -1 : 1));
  } else if (k.profil.staerke === 'mittel') {
    kandidaten.sort(
      (a, b) =>
        Number(istGrenzstadt(k.state, b)) - Number(istGrenzstadt(k.state, a)) ||
        a.defense - b.defense ||
        b.population - a.population ||
        (a.id < b.id ? -1 : 1),
    );
  } else {
    kandidaten.sort((a, b) => a.defense - b.defense || b.population - a.population || (a.id < b.id ? -1 : 1));
  }
  const city = kandidaten[0];
  const cost = defenseUpgradeCost(city.defense);
  if (cost === null) return;
  if (k.geld >= cost + k.regeln.verteidigungReserve) {
    k.befehle.push({type: 'upgradeDefense', cityId: city.id});
    k.geld -= cost;
  }
}

function planeEinheiten(k: BotKontext): void {
  if (k.rng() >= k.regeln.einheitenChance) return;
  const staedte = staedteFuer(k);
  if (staedte.length === 0) return;
  const krieg = kriegsGegner(k).length > 0;
  if (!krieg && k.profil.staerke !== 'schwach') {
    const grenze = k.regeln.einheitenObergrenzeProStadt * staedte.length;
    if (truppenGesamt(k.state, k.landId) >= grenze) return;
  }
  const aktive = k.state.builds.filter((order) => order.nationId === k.landId).length;
  if (aktive >= k.regeln.maxGleichzeitigBauten) return;

  const praeferenz = krieg ? k.regeln.kriegsEinheiten : k.regeln.bevorzugteEinheiten;
  if (praeferenz.length === 0) return;
  const versatz = (k.state.tick + hashText(k.landId)) % praeferenz.length;
  const reihenfolge = [...praeferenz.slice(versatz), ...praeferenz.slice(0, versatz)];
  // In Staedten unter 25 Vertrauen wird nicht rekrutiert.
  const baustaedte = staedte.filter((c) => c.vertrauen >= VERTRAUEN_REKRUTIERUNG_MIN).sort((a, b) => {
    const ca = a.id === k.nation.capitalCityId ? 0 : 1;
    const cb = b.id === k.nation.capitalCityId ? 0 : 1;
    if (ca !== cb) return ca - cb;
    if (b.population !== a.population) return b.population - a.population;
    return a.id < b.id ? -1 : 1;
  });
  for (const unit of reihenfolge) {
    const def = UNIT_DEFS[unit];
    const cost = unitCost(k.nation.technologies, unit);
    if (k.geld < cost.money + k.regeln.moneyReserve) continue;
    if (k.mannschaft < cost.manpower) continue;
    const city = baustaedte.find((c) => (!def.needsHarbor || c.harbor) && (!def.needsAirport || c.airport));
    if (!city) continue;
    k.befehle.push({type: 'buildUnit', cityId: city.id, unit, count: 1});
    k.geld -= cost.money;
    k.mannschaft -= cost.manpower;
    return;
  }
}

// --- Militaer: Angriff, Kriegserklaerung, Verlegung ---

interface Angriffsziel {
  from: CityState;
  to: CityState;
  units: UnitCount;
  meineKraft: number;
  ihreKraft: number;
  verhaeltnis: number;
  status: 'peace' | 'war';
  ownerId: string;
  wert: number;
}

function sammleAngriffe(k: BotKontext): Angriffsziel[] {
  const ziele: Angriffsziel[] = [];
  const aggressiv = k.regeln.angriffVerhaeltnis < 1;
  const kriegsNationen = k.regeln.gelegenheitKriegBonus > 0 ? kriegsNationenFuer(k) : null;
  for (const from of staedteFuer(k)) {
    if (totalUnits(from.units) === 0) continue;
    for (const neighborId of from.neighbors) {
      const to = k.state.cities[neighborId];
      if (!to || to.ownerId === k.landId) continue;
      const owner = k.state.nations[to.ownerId];
      if (!owner || !owner.active) continue;
      const status = statusZwischen(k, to.ownerId);
      if (status === 'allied' || status === 'pact') continue;
      const units = waehleTruppen(k.state, from, to, aggressiv);
      if (totalUnits(units) === 0) continue;
      const meineKraft = angriffskraft(k.state, k.landId, units);
      if (meineKraft <= 0) continue;
      const ihreKraft = stadtVerteidigungskraft(k.state, to);
      const verhaeltnis = ihreKraft <= 0 ? Number.POSITIVE_INFINITY : meineKraft / ihreKraft;

      let schwelle = k.regeln.angriffVerhaeltnis;
      if (kriegsNationen && kriegsNationen.has(to.ownerId)) {
        schwelle *= 1 - k.regeln.gelegenheitKriegBonus;
      }
      if (k.regeln.gelegenheitWenigTruppenBonus > 0 && totalUnits(to.units) <= 3) {
        schwelle *= 1 - k.regeln.gelegenheitWenigTruppenBonus;
      }
      if (verhaeltnis < schwelle) continue;
      ziele.push({
        from,
        to,
        units,
        meineKraft,
        ihreKraft,
        verhaeltnis,
        status: status === 'war' ? 'war' : 'peace',
        ownerId: to.ownerId,
        wert: meineKraft - ihreKraft,
      });
    }
  }
  return ziele;
}

function vergleicheZiele(a: Angriffsziel, b: Angriffsziel): number {
  if (a.verhaeltnis !== b.verhaeltnis) return b.verhaeltnis - a.verhaeltnis;
  if (a.wert !== b.wert) return b.wert - a.wert;
  if (a.from.id !== b.from.id) return a.from.id < b.from.id ? -1 : 1;
  return a.to.id < b.to.id ? -1 : a.to.id > b.to.id ? 1 : 0;
}

function planeMilitaer(k: BotKontext): void {
  const angriffe = sammleAngriffe(k);
  const kriegsAngriffe = angriffe.filter((ziel) => ziel.status === 'war').sort(vergleicheZiele);
  if (kriegsAngriffe.length > 0 && k.rng() < k.regeln.angriffChance) {
    const ziel = kriegsAngriffe[0];
    k.befehle.push({type: 'attackCity', fromCityId: ziel.from.id, toCityId: ziel.to.id, units: ziel.units});
    return;
  }
  if (kriegsAngriffe.length === 0 && planeKriegserklaerung(k, angriffe)) return;
  planeVerlegung(k);
}

function planeKriegserklaerung(k: BotKontext, angriffe: Angriffsziel[]): boolean {
  if (k.state.tick < k.regeln.ersteKriegTick) return false;
  if (k.pp < PP_COST_DECLARE_WAR) return false;
  const kandidaten = angriffe
    .filter((ziel) => ziel.status === 'peace')
    .filter((ziel) => {
      const relation = relationZwischen(k.state, k.landId, ziel.ownerId);
      if (!relation) return false;
      if (relation.truceUntilTick > 0 && k.state.tick <= relation.truceUntilTick) return false;
      if (relation.allianceOffer && relation.allianceOffer.fromNationId === k.landId) return false;
      return true;
    })
    .sort(vergleicheZiele);
  if (kandidaten.length === 0) return false;

  if (k.rng() >= k.regeln.kriegChance) return false;
  const ziel = kandidaten[0];
  k.befehle.push({type: 'declareWar', targetNationId: ziel.ownerId});
  k.pp -= PP_COST_DECLARE_WAR;
  setzeStatus(k, ziel.ownerId, 'war');
  k.befehle.push({type: 'attackCity', fromCityId: ziel.from.id, toCityId: ziel.to.id, units: ziel.units});
  return true;
}

/** Verstaerkt eine bedrohte Grenzstadt aus einer Nachbarstadt. */
function planeVerlegung(k: BotKontext): void {
  if (k.profil.staerke === 'schwach') return;
  const staedte = staedteFuer(k);
  let ziel: {city: CityState; gefahr: number} | null = null;
  for (const city of staedte) {
    let feindKraft = 0;
    for (const neighborId of city.neighbors) {
      const neighbor = k.state.cities[neighborId];
      if (!neighbor || neighbor.ownerId === k.landId) continue;
      if (statusZwischen(k, neighbor.ownerId) !== 'war') continue;
      const owner = k.state.nations[neighbor.ownerId];
      if (!owner || !owner.active) continue;
      const kraft = powerOf(neighbor.units, attackMultsFor(owner.technologies));
      if (kraft > feindKraft) feindKraft = kraft;
    }
    if (feindKraft <= 0) continue;
    const eigene = stadtVerteidigungskraft(k.state, city);
    const gefahr = feindKraft - eigene;
    if (gefahr > 0 && (!ziel || gefahr > ziel.gefahr)) {
      ziel = {city, gefahr};
    }
  }
  if (!ziel) return;
  const zielStadt = ziel.city;
  const quellen = staedte
    .filter((city) => city.id !== zielStadt.id && city.neighbors.includes(zielStadt.id) && totalUnits(city.units) > 1)
    .sort((a, b) => totalUnits(b.units) - totalUnits(a.units) || (a.id < b.id ? -1 : 1));
  for (const quelle of quellen) {
    const units = waehleTruppen(k.state, quelle, zielStadt, false);
    if (totalUnits(units) === 0) continue;
    k.befehle.push({type: 'moveUnits', fromCityId: quelle.id, toCityId: zielStadt.id, units});
    return;
  }
}
