// Europa-Krone – Geheimdienst-Logik: Kosten, Dauer, Entdeckung, Ergebnisse (ohne DOM).
import type {CityState, CommandResult, GameState, NationState} from '../core/types';
import {nextId, pushEvent} from '../core/types';
import {clampCityLevel, clampDefenseLevel, totalUnits} from '../core/balance';
import {declareWar, getRelation, istKiNation} from '../core/diplomacy';
import {rufWert} from '../statistik/lage';
import {mulberry32, seedZahl} from '../ai/zufall';
import {
  AKTION_KOSTEN,
  AUFKLAERUNG_TICKS,
  AUFHETZEN_KRIEG_SCHWELLE,
  AUFHETZEN_VERTRAUEN,
  BESTECHUNG_MAX_EINWOHNER,
  BESTECHUNG_MAX_STADT_STUFE,
  BESTECHUNG_MAX_STAEDTE_ZIEL,
  BESTECHUNG_RUF_MIN,
  ENTDECKUNG_BASIS,
  ENTDECKUNG_MAX,
  ENTDECKUNG_ZUSATZ_SCHLECHTER_RUF,
  OPFER_KRIEG_CHANCE,
  SABOTAGE_SCHADEN_TICKS,
  SCHLECHTER_RUF_GRENZE,
  STRAFE_ANDERE_VERTRAUEN,
  STRAFE_OPFER_VERTRAUEN,
  type AufklaerungsBericht,
  type GeheimdienstAktion,
  type GeheimdienstAuftrag,
  type GeheimdienstMoeglichkeit,
  type GeheimdienstState,
  type GeheimdienstZiel,
  type SabotageZiel,
  type StadtSchaden,
} from './typen';

/** Leerer Geheimdienst-Zustand. */
export function leererGeheimdienst(): GeheimdienstState {
  return {auftraege: [], berichte: [], schaeden: [], letzteKiAktionTick: -1000};
}

/** Liefert den Geheimdienst-Zustand und legt ihn bei alten Staenden leer an. */
export function stelleGeheimdienstSicher(state: GameState): GeheimdienstState {
  const roh = state.geheimdienst as Partial<GeheimdienstState> | undefined;
  if (!roh || typeof roh !== 'object') {
    state.geheimdienst = leererGeheimdienst();
    return state.geheimdienst;
  }
  if (!Array.isArray(roh.auftraege)) roh.auftraege = [];
  if (!Array.isArray(roh.berichte)) roh.berichte = [];
  if (!Array.isArray(roh.schaeden)) roh.schaeden = [];
  if (typeof roh.letzteKiAktionTick !== 'number' || !Number.isFinite(roh.letzteKiAktionTick)) {
    roh.letzteKiAktionTick = -1000;
  }
  return roh as GeheimdienstState;
}

/** Nur lesen: Zustand ohne Seiteneffekt (alte Staende = leer). */
export function geheimdienstLesen(state: GameState): GeheimdienstState {
  const roh = state.geheimdienst;
  if (!roh || typeof roh !== 'object') return leererGeheimdienst();
  return {
    auftraege: Array.isArray(roh.auftraege) ? roh.auftraege : [],
    berichte: Array.isArray(roh.berichte) ? roh.berichte : [],
    schaeden: Array.isArray(roh.schaeden) ? roh.schaeden : [],
    letzteKiAktionTick: typeof roh.letzteKiAktionTick === 'number' ? roh.letzteKiAktionTick : -1000,
  };
}

/** Preis fuer eine Bestechung: billig, steigt mit der Stadtstufe. */
export function bestechungPreis(city: Pick<CityState, 'level'>): number {
  return 120 + 90 * clampCityLevel(city.level);
}

/** Kosten und Dauer einer Aktion (Bestechen braucht die Stadt). */
export function aktionKosten(
  aktion: GeheimdienstAktion,
  city?: Pick<CityState, 'level'>,
): {geld: number; macht: number; tage: number} {
  const basis = AKTION_KOSTEN[aktion];
  const geld = aktion === 'bestechen' ? bestechungPreis(city ?? {level: 1}) : basis.geld;
  return {geld, macht: basis.macht, tage: basis.tage};
}

/** Kostenfelder fuer GeheimdienstMoeglichkeit (Kosten + Dauer). */
function kostenFelder(
  aktion: GeheimdienstAktion,
  city?: Pick<CityState, 'level'>,
): {kostenGeld: number; kostenMacht: number; tage: number} {
  const k = aktionKosten(aktion, city);
  return {kostenGeld: k.geld, kostenMacht: k.macht, tage: k.tage};
}

/**
 * Reine Entdeckungschance (0..1): Grundwert je Aktion, plus Zuschlag bei schlechtem Ruf.
 * sabotageZiel aendert die Chance nicht, bleibt aber als Parameter fuer Erweiterungen.
 */
export function entdeckungsChance(
  aktion: GeheimdienstAktion,
  ruf: number | null = null,
  _sabotageZiel: SabotageZiel = 'verteidigung',
): number {
  let chance = ENTDECKUNG_BASIS[aktion];
  if (ruf !== null && ruf < SCHLECHTER_RUF_GRENZE) {
    chance += ENTDECKUNG_ZUSATZ_SCHLECHTER_RUF;
  }
  return Math.max(0, Math.min(ENTDECKUNG_MAX, chance));
}

/** Reine Wurf-Auswertung: entdeckt, wenn der Wurf (0..1) unter der Chance liegt. */
export function istEntdeckt(chance: number, wurf: number): boolean {
  return wurf < chance;
}

/** Hat die Nation insgesamt weniger Truppen als der Kaeufer? */
function truppenGesamt(state: GameState, nationId: string): number {
  let summe = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) summe += totalUnits(city.units);
  }
  return summe;
}

/** Anzahl Staedte einer Nation. */
function staedteAnzahl(state: GameState, nationId: string): number {
  let anzahl = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) anzahl += 1;
  }
  return anzahl;
}

/** Ist das Ziel-Land schwach (wenige Staedte und weniger Truppen als der Kaeufer)? */
export function istZielSchwach(state: GameState, kaeuferId: string, zielId: string): boolean {
  const anzahl = staedteAnzahl(state, zielId);
  if (anzahl === 0 || anzahl > BESTECHUNG_MAX_STAEDTE_ZIEL) return false;
  return truppenGesamt(state, zielId) < truppenGesamt(state, kaeuferId);
}

/** Ruf einer Nation (0..100, Durchschnitt des Vertrauens der anderen Laender). */
export function rufVon(state: GameState, nationId: string): number | null {
  return rufWert(state, nationId);
}

function zielPruefen(
  state: GameState,
  nationId: string,
  ziel: GeheimdienstZiel,
): string | null {
  if (state.winnerId) return 'Das Spiel ist beendet.';
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return 'Nation ist nicht aktiv.';
  if (!ziel || typeof ziel.nationId !== 'string') return 'Ziel-Land fehlt.';
  if (ziel.nationId === nationId) return 'Ein Land kann nicht gegen sich selbst arbeiten.';
  const zielNation = state.nations[ziel.nationId];
  if (!zielNation) return 'Ziel-Land existiert nicht.';
  if (!zielNation.active) return `${zielNation.name} ist ausgeschieden.`;
  return null;
}

/** Prueft eine Aktion samt Ziel und liefert Kosten, Dauer und Grund (falls gesperrt). */
export function geheimdienstMoeglichkeit(
  state: GameState,
  nationId: string,
  aktion: GeheimdienstAktion,
  ziel: GeheimdienstZiel,
): GeheimdienstMoeglichkeit {
  const fehler = zielPruefen(state, nationId, ziel);
  if (fehler) return {enabled: false, reason: fehler, ...kostenFelder(aktion)};
  const nation = state.nations[nationId];
  const zielNation = state.nations[ziel.nationId];

  if (aktion === 'aufhetzen') {
    if (!ziel.nationB) return {enabled: false, reason: 'Zweites Land fehlt.', ...kostenFelder(aktion)};
    if (ziel.nationB === nationId || ziel.nationB === ziel.nationId) {
      return {enabled: false, reason: 'Für Aufhetzen brauchst du zwei andere Länder.', ...kostenFelder(aktion)};
    }
    const b = state.nations[ziel.nationB];
    if (!b || !b.active) return {enabled: false, reason: 'Zweites Land existiert nicht oder ist ausgeschieden.', ...kostenFelder(aktion)};
    const relation = getRelation(state, ziel.nationId, ziel.nationB);
    if (relation.status === 'war') {
      return {enabled: false, reason: `${zielNation.name} und ${b.name} führen bereits Krieg.`, ...kostenFelder(aktion)};
    }
    if (relation.trust <= 0) {
      return {enabled: false, reason: `${zielNation.name} und ${b.name} vertrauen sich schon nicht mehr.`, ...kostenFelder(aktion)};
    }
  } else {
    if (!ziel.cityId) return {enabled: false, reason: 'Ziel-Stadt fehlt.', ...kostenFelder(aktion)};
    const city = state.cities[ziel.cityId];
    if (!city) return {enabled: false, reason: 'Ziel-Stadt existiert nicht.', ...kostenFelder(aktion)};
    if (city.ownerId !== ziel.nationId) {
      return {enabled: false, reason: `${city.name} gehört nicht zu ${zielNation.name}.`, ...kostenFelder(aktion)};
    }
    if (aktion === 'sabotage') {
      const art = ziel.sabotageZiel ?? 'verteidigung';
      if (art === 'verteidigung' && city.defense <= 1) {
        return {enabled: false, reason: `${city.name} hat schon die niedrigste Verteidigung.`, ...kostenFelder(aktion, city)};
      }
      if (art === 'betrieb' && city.level <= 1) {
        return {enabled: false, reason: `${city.name} hat keinen ausgebauten Betrieb (Stufe 1).`, ...kostenFelder(aktion, city)};
      }
    }
    if (aktion === 'bestechen') {
      const relation = getRelation(state, nationId, ziel.nationId);
      if (relation.status !== 'peace') {
        return {enabled: false, reason: `Bestechen geht nur im Frieden (Beziehung zu ${zielNation.name}: ${relation.status === 'war' ? 'Krieg' : 'Bündnis'}).`, ...kostenFelder(aktion, city)};
      }
      if (staedteAnzahl(state, ziel.nationId) < 2) {
        return {enabled: false, reason: `${zielNation.name} hat nur diese eine Stadt.`, ...kostenFelder(aktion, city)};
      }
      if (zielNation.capitalCityId === city.id) {
        return {enabled: false, reason: `Die Hauptstadt ${city.name} ist nicht bestechlich.`, ...kostenFelder(aktion, city)};
      }
      if (city.level > BESTECHUNG_MAX_STADT_STUFE) {
        return {enabled: false, reason: `${city.name} ist zu groß (Stufe ${city.level}, höchstens ${BESTECHUNG_MAX_STADT_STUFE}).`, ...kostenFelder(aktion, city)};
      }
      if (city.population > BESTECHUNG_MAX_EINWOHNER) {
        return {enabled: false, reason: `${city.name} ist zu groß für eine Bestechung.`, ...kostenFelder(aktion, city)};
      }
      if (!istZielSchwach(state, nationId, ziel.nationId)) {
        return {enabled: false, reason: `${zielNation.name} ist nicht schwach genug (höchstens ${BESTECHUNG_MAX_STAEDTE_ZIEL} Städte und weniger Truppen als du).`, ...kostenFelder(aktion, city)};
      }
      const ruf = rufVon(state, nationId);
      if (ruf === null || ruf < BESTECHUNG_RUF_MIN) {
        return {enabled: false, reason: `Dein Ruf ist zu niedrig (${ruf ?? 0} von ${BESTECHUNG_RUF_MIN} nötig).`, ...kostenFelder(aktion, city)};
      }
    }
  }

  const kosten = aktionKosten(aktion, ziel.cityId ? state.cities[ziel.cityId] : undefined);
  if (nation.money < kosten.geld) {
    return {enabled: false, reason: `Nicht genug Geld (${kosten.geld} nötig).`, kostenGeld: kosten.geld, kostenMacht: kosten.macht, tage: kosten.tage};
  }
  if (nation.politicalPower < kosten.macht) {
    return {enabled: false, reason: `Nicht genug politische Macht (${kosten.macht} nötig).`, kostenGeld: kosten.geld, kostenMacht: kosten.macht, tage: kosten.tage};
  }
  return {enabled: true, reason: null, kostenGeld: kosten.geld, kostenMacht: kosten.macht, tage: kosten.tage};
}

/** Startet einen Geheimdienst-Auftrag: kostet sofort Geld und Macht, Ergebnis nach einigen Tagen. */
export function starteGeheimdienstAktion(
  state: GameState,
  nationId: string,
  aktion: GeheimdienstAktion,
  ziel: GeheimdienstZiel,
): CommandResult {
  const moeglichkeit = geheimdienstMoeglichkeit(state, nationId, aktion, ziel);
  if (!moeglichkeit.enabled) {
    return {ok: false, reason: moeglichkeit.reason ?? 'Das geht gerade nicht.'};
  }
  const nation = state.nations[nationId];
  const gd = stelleGeheimdienstSicher(state);
  nation.money -= moeglichkeit.kostenGeld;
  nation.politicalPower -= moeglichkeit.kostenMacht;
  gd.auftraege.push({
    id: nextId(state, 'geheim'),
    nationId,
    aktion,
    zielNationId: ziel.nationId,
    ...(ziel.nationB ? {zielNationB: ziel.nationB} : {}),
    ...(ziel.cityId ? {zielStadtId: ziel.cityId} : {}),
    ...(aktion === 'sabotage' ? {sabotageZiel: ziel.sabotageZiel ?? 'verteidigung'} : {}),
    ticksLeft: moeglichkeit.tage,
    totalTicks: moeglichkeit.tage,
    kostenGeld: moeglichkeit.kostenGeld,
    kostenMacht: moeglichkeit.kostenMacht,
  });
  return {ok: true};
}

// --- Ergebnisse ---

function wendeSabotageAn(state: GameState, auftrag: GeheimdienstAuftrag, stadtId: string): string | null {
  const city = state.cities[stadtId];
  const gd = stelleGeheimdienstSicher(state);
  if (!city) return null;
  const art: SabotageZiel = auftrag.sabotageZiel ?? 'verteidigung';
  // Laufenden gleichen Schaden verlaengern statt doppelt zu senken.
  const laufend = gd.schaeden.find((s) => s.stadtId === stadtId && s.art === art);
  if (laufend) {
    laufend.bisTick = Math.max(laufend.bisTick, state.tick + SABOTAGE_SCHADEN_TICKS);
    return art;
  }
  if (art === 'verteidigung') {
    if (city.defense <= 1) return null;
    const schaden: StadtSchaden = {
      id: nextId(state, 'schaden'),
      stadtId,
      nationId: auftrag.nationId,
      besitzerId: city.ownerId,
      art,
      original: city.defense,
      bisTick: state.tick + SABOTAGE_SCHADEN_TICKS,
    };
    gd.schaeden.push(schaden);
    city.defense = clampDefenseLevel(city.defense - 1);
    return art;
  }
  if (city.level <= 1) return null;
  const schaden: StadtSchaden = {
    id: nextId(state, 'schaden'),
    stadtId,
    nationId: auftrag.nationId,
    besitzerId: city.ownerId,
    art,
    original: city.level,
    bisTick: state.tick + SABOTAGE_SCHADEN_TICKS,
  };
  gd.schaeden.push(schaden);
  city.level = clampCityLevel(city.level - 1);
  return art;
}

function wendeAufhetzenAn(state: GameState, auftrag: GeheimdienstAuftrag): {a: string; b: string; krieg: boolean} | null {
  const a = auftrag.zielNationId;
  const b = auftrag.zielNationB;
  if (!b) return null;
  const na = state.nations[a];
  const nb = state.nations[b];
  if (!na || !nb || !na.active || !nb.active) return null;
  const relation = getRelation(state, a, b);
  if (relation.status === 'war') return null;
  relation.trust = Math.max(0, relation.trust - AUFHETZEN_VERTRAUEN);
  let krieg = false;
  if (
    relation.status === 'peace' &&
    relation.trust <= AUFHETZEN_KRIEG_SCHWELLE &&
    !(relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick)
  ) {
    // Das staerkere Land (mehr Staedte, bei Gleichstand kleinere Id) erklaert den Krieg.
    const staedteA = staedteAnzahl(state, a);
    const staedteB = staedteAnzahl(state, b);
    const angreifer = staedteA > staedteB || (staedteA === staedteB && a < b) ? a : b;
    const verteidiger = angreifer === a ? b : a;
    relation.status = 'war';
    relation.warStartTick = state.tick;
    relation.sinceTick = state.tick;
    relation.allianceOffer = null;
    relation.peaceOffers = [];
    krieg = true;
    const angreiferName = state.nations[angreifer]?.name ?? angreifer;
    const verteidigerName = state.nations[verteidiger]?.name ?? verteidiger;
    pushEvent(state, 'war', `${angreiferName} erklärt ${verteidigerName} den Krieg (aufgehetzt).`, {
      actorId: angreifer,
      targetId: verteidiger,
    });
  }
  return {a, b, krieg};
}

function wendeBestechungAn(state: GameState, auftrag: GeheimdienstAuftrag): {city: CityState; preis: number} | null {
  const cityId = auftrag.zielStadtId;
  if (!cityId) return null;
  const city = state.cities[cityId];
  const kaeufer = state.nations[auftrag.nationId];
  const verkaeufer = state.nations[auftrag.zielNationId];
  if (!city || !kaeufer || !verkaeufer || !kaeufer.active || !verkaeufer.active) return null;
  if (city.ownerId !== verkaeufer.id) return null;
  if (staedteAnzahl(state, verkaeufer.id) < 2) return null;
  // Bestechung scheitert, wenn der Kaeufer das Ziel nicht mehr erfuellt.
  if (!geheimdienstMoeglichkeit(state, kaeufer.id, 'bestechen', {nationId: verkaeufer.id, cityId}).enabled) return null;
  const preis = bestechungPreis(city);
  city.ownerId = kaeufer.id;
  // Bauauftraege des Verkaeufers in der Stadt verfallen, Truppenauftraege daraus brechen ab.
  state.builds = state.builds.filter((order) => !(order.cityId === city.id && order.nationId === verkaeufer.id));
  state.missions = state.missions.filter((mission) => !(mission.fromCityId === city.id && mission.nationId === verkaeufer.id));
  pushEvent(state, 'info', `${kaeufer.name} kauft ${city.name} von ${verkaeufer.name} für ${preis} Geld.`, {
    actorId: kaeufer.id,
    targetId: verkaeufer.id,
    cityId: city.id,
  });
  return {city, preis};
}

function beiEntdeckung(
  state: GameState,
  auftrag: GeheimdienstAuftrag,
  text: string,
  rng: () => number,
): void {
  const taeter = state.nations[auftrag.nationId];
  if (!taeter) return;
  const opferId = auftrag.zielNationId;
  const opfer = state.nations[opferId];
  pushEvent(state, 'info', text, {
    actorId: auftrag.nationId,
    targetId: opferId,
    ...(auftrag.zielStadtId ? {cityId: auftrag.zielStadtId} : {}),
  });
  // Ruf sinkt: das Opfer verliert mehr Vertrauen, alle anderen werden vorsichtiger.
  for (const key of Object.keys(state.relations).sort()) {
    const relation = state.relations[key];
    if (relation.a !== taeter.id && relation.b !== taeter.id) continue;
    const otherId = relation.a === taeter.id ? relation.b : relation.a;
    if (otherId === opferId) continue;
    const other = state.nations[otherId];
    if (!other || !other.active) continue;
    relation.trust = Math.max(0, relation.trust - STRAFE_ANDERE_VERTRAUEN);
  }
  if (opfer && opfer.active && opferId !== taeter.id) {
    const relation = getRelation(state, taeter.id, opferId);
    relation.trust = Math.max(0, relation.trust - STRAFE_OPFER_VERTRAUEN);
    // Das Opfer erklaert vielleicht Krieg (nur KI-Laender; ein Mensch entscheidet selbst).
    if (
      relation.status === 'peace' &&
      istKiNation(state, opferId) &&
      !(relation.truceUntilTick > 0 && state.tick <= relation.truceUntilTick)
    ) {
      if (rng() < OPFER_KRIEG_CHANCE) {
        declareWar(state, opferId, taeter.id);
      }
    }
  }
}

function entdeckungstext(
  state: GameState,
  auftrag: GeheimdienstAuftrag,
  taeterName: string,
  zielName: string,
  stadtName: string | undefined,
): string {
  switch (auftrag.aktion) {
    case 'ausspaehen':
      return `${taeterName} hat in ${stadtName ?? zielName} ausgespäht – die Tat wurde entdeckt.`;
    case 'sabotage':
      return `${taeterName} hat in ${stadtName ?? zielName} sabotiert – die Tat wurde entdeckt.`;
    case 'bestechen':
      return `${taeterName} wollte ${stadtName ?? zielName} bestechen – die Tat wurde entdeckt.`;
    default: {
      const bName = auftrag.zielNationB ? state.nations[auftrag.zielNationB]?.name ?? auftrag.zielNationB : zielName;
      return `${taeterName} hat zwischen ${zielName} und ${bName} aufgehetzt – die Tat wurde entdeckt.`;
    }
  }
}

function auftragAbschliessen(state: GameState, auftrag: GeheimdienstAuftrag, rng: () => number): void {
  const taeter = state.nations[auftrag.nationId];
  if (!taeter || !taeter.active) return;
  const gd = stelleGeheimdienstSicher(state);
  const ziel = state.nations[auftrag.zielNationId];
  const stadt = auftrag.zielStadtId ? state.cities[auftrag.zielStadtId] : undefined;
  const taeterName = taeter.name;
  const zielName = ziel?.name ?? auftrag.zielNationId;
  const stadtName = stadt?.name;

  let ergebnisText: string | null = null;
  switch (auftrag.aktion) {
    case 'ausspaehen': {
      if (stadt && stadt.ownerId === auftrag.zielNationId) {
        const bericht: AufklaerungsBericht = {
          stadtId: stadt.id,
          stadtName: stadt.name,
          nationId: taeter.id,
          besitzerName: zielName,
          truppen: {...stadt.units},
          verteidigung: stadt.defense,
          tick: state.tick,
          bisTick: state.tick + AUFKLAERUNG_TICKS - 1,
        };
        gd.berichte = gd.berichte.filter((b) => !(b.nationId === taeter.id && b.stadtId === stadt.id));
        gd.berichte.push(bericht);
        ergebnisText = `${taeterName}: Ausspähung in ${stadt.name} abgeschlossen. Bericht ${AUFKLAERUNG_TICKS} Tage sichtbar.`;
      }
      break;
    }
    case 'sabotage': {
      if (stadt && stadt.ownerId === auftrag.zielNationId) {
        const art = wendeSabotageAn(state, auftrag, stadt.id);
        if (art) {
          ergebnisText =
            art === 'verteidigung'
              ? `${taeterName}: Sabotage in ${stadt.name} gelungen. Verteidigung sinkt für ${SABOTAGE_SCHADEN_TICKS} Tage.`
              : `${taeterName}: Sabotage in ${stadt.name} gelungen. Ein Betrieb steht für ${SABOTAGE_SCHADEN_TICKS} Tage still.`;
        }
      }
      break;
    }
    case 'aufhetzen': {
      const ergebnis = wendeAufhetzenAn(state, auftrag);
      if (ergebnis) {
        ergebnisText = `${taeterName}: Aufhetzen zwischen ${state.nations[ergebnis.a]?.name ?? ergebnis.a} und ${state.nations[ergebnis.b]?.name ?? ergebnis.b} gelungen.`;
      }
      break;
    }
    case 'bestechen': {
      const ergebnis = wendeBestechungAn(state, auftrag);
      if (!ergebnis) {
        ergebnisText = `${taeterName}: Die Bestechung von ${stadtName ?? 'der Stadt'} ist geplatzt.`;
      }
      break;
    }
  }
  if (ergebnisText) {
    // Eigene Ergebnisse nur als Meldung, wenn der Auftraggeber ein Mensch ist;
    // KI-Ergebnisse bleiben geheim, bis sie entdeckt werden.
    if (!istKiNation(state, taeter.id)) {
      pushEvent(state, 'info', ergebnisText, {
        actorId: taeter.id,
        targetId: auftrag.zielNationId,
        ...(auftrag.zielStadtId ? {cityId: auftrag.zielStadtId} : {}),
      });
    }
  }

  // Entdeckung pruefen (auch wenn das Ergebnis geplatzt ist).
  const ruf = rufVon(state, taeter.id);
  const chance = entdeckungsChance(auftrag.aktion, ruf, auftrag.sabotageZiel);
  const wurf = rng();
  if (istEntdeckt(chance, wurf)) {
    const text = entdeckungstext(state, auftrag, taeterName, zielName, stadtName);
    beiEntdeckung(state, auftrag, text, rng);
  }
}

/** Ein Tag Geheimdienst: Auftraege laufen, Ergebnisse werden ausgewertet, Schäden enden. */
export function geheimdienstTick(state: GameState, zufall?: () => number): void {
  if (state.winnerId) return;
  const roh = state.geheimdienst;
  // Schneller Weg: nichts laeuft, nichts ist aktiv -> nichts zu tun.
  if (
    !zufall &&
    (!roh ||
      ((roh.auftraege?.length ?? 0) === 0 && (roh.berichte?.length ?? 0) === 0 && (roh.schaeden?.length ?? 0) === 0))
  ) {
    return;
  }
  const gd = stelleGeheimdienstSicher(state);

  // Berichte und Schäden ablaufen lassen.
  gd.berichte = gd.berichte.filter((bericht) => bericht.bisTick >= state.tick);
  const verbleibendeSchaeden: StadtSchaden[] = [];
  for (const schaden of gd.schaeden) {
    if (schaden.bisTick > state.tick) {
      verbleibendeSchaeden.push(schaden);
      continue;
    }
    const city = state.cities[schaden.stadtId];
    // Nur wiederherstellen, wenn die Stadt noch dem damaligen Besitzer gehoert.
    if (city && city.ownerId === schaden.besitzerId) {
      if (schaden.art === 'verteidigung') {
        city.defense = clampDefenseLevel(Math.max(city.defense, schaden.original));
      } else {
        city.level = clampCityLevel(Math.max(city.level, schaden.original));
      }
    }
  }
  gd.schaeden = verbleibendeSchaeden;

  // Auftraege herunterzaehlen und faellige ausfuehren.
  const offen: typeof gd.auftraege = [];
  const faellig: typeof gd.auftraege = [];
  for (const auftrag of gd.auftraege) {
    auftrag.ticksLeft -= 1;
    if (auftrag.ticksLeft > 0) {
      offen.push(auftrag);
    } else {
      faellig.push(auftrag);
    }
  }
  gd.auftraege = offen;
  faellig.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const auftrag of faellig) {
    const rng = zufall ?? mulberry32(seedZahl('geheimdienst', state.tick, auftrag.id, auftrag.nationId));
    auftragAbschliessen(state, auftrag, rng);
  }
}

/** Sichtbarer Bericht fuer eine Stadt (nur fuer den Auftraggeber, nur solange gueltig). */
export function berichtFuer(state: GameState, nationId: string, cityId: string): AufklaerungsBericht | null {
  const gd = geheimdienstLesen(state);
  const bericht = gd.berichte.find((b) => b.nationId === nationId && b.stadtId === cityId);
  if (!bericht || bericht.bisTick < state.tick) return null;
  return bericht;
}

/** Laufender Sabotage-Schaden in einer Stadt (fuer Anzeige). */
export function schadenInStadt(state: GameState, cityId: string): StadtSchaden | null {
  const gd = geheimdienstLesen(state);
  return gd.schaeden.find((s) => s.stadtId === cityId && s.bisTick >= state.tick) ?? null;
}

/** Beziehungen fuer eine Anzeige: alle aktiven fremden Laender (sortiert nach Name). */
export function fremdeLaender(state: GameState, nationId: string): NationState[] {
  return Object.values(state.nations)
    .filter((nation) => nation.active && nation.id !== nationId)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Staedte eines Landes, sortiert nach Name. */
export function staedteVonLand(state: GameState, nationId: string): CityState[] {
  return Object.values(state.cities)
    .filter((city) => city.ownerId === nationId)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

