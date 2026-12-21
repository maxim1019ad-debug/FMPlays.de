// Europa-Krone – heisse Laender ermitteln und Lagebericht fuer die echte KI bauen.
import type {GameState, RelationStatus, UnitCount} from '../core/types';
import {
  CITY_UPGRADE_MANPOWER_COST,
  PP_COST_DECLARE_WAR,
  PP_COST_OFFER_ALLIANCE,
  PP_COST_OFFER_PEACE,
  UNIT_DEFS,
  cityUpgradeCost,
  defenseUpgradeCost,
  totalUnits,
  unitCost,
} from '../core/balance';
import {
  angriffskraft,
  eigeneStaedte,
  istGrenzstadt,
  nationGesamtkraft,
  relationZwischen,
  stadtVerteidigungskraft,
  truppenGesamt,
  waehleTruppen,
} from '../ai';
import type {Lagebericht, LageKampf, LageNachbar, LageSchwach, LageStadt} from './typen';

/** Hoechstens so viele heisse Laender werden je Tick an die echte KI gegeben. */
export const ECHTE_KI_MAX_HEISSE = 4;
/** So viele Ticks nach einem Stadtverlust gilt ein Land noch als heiss. */
export const ECHTE_KI_STADTVERLUST_TICKS = 15;

function statusDeutsch(status: RelationStatus): 'krieg' | 'frieden' | 'buendnis' {
  if (status === 'war') return 'krieg';
  if (status === 'allied') return 'buendnis';
  return 'frieden';
}

function statusZwischen(state: GameState, a: string, b: string): RelationStatus {
  return relationZwischen(state, a, b)?.status ?? 'peace';
}

/**
 * Heisse Laender: in einer laufenden Schlacht, im Krieg oder frisch von einem
 * Stadtverlust getroffen. Hoechstens `maximum` Stueck, wichtigste zuerst.
 */
export function heisseLaender(state: GameState, maximum: number = ECHTE_KI_MAX_HEISSE): string[] {
  if (state.winnerId) return [];
  const kriegsNationen = new Set<string>();
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'war') continue;
    if (state.nations[relation.a]?.active) kriegsNationen.add(relation.a);
    if (state.nations[relation.b]?.active) kriegsNationen.add(relation.b);
  }
  const schlachtNationen = new Set<string>();
  for (const battle of state.battles) {
    schlachtNationen.add(battle.attackerId);
    schlachtNationen.add(battle.defenderId);
    const city = state.cities[battle.cityId];
    if (city) schlachtNationen.add(city.ownerId);
  }
  // Stadtverlust: Eroberungs-Ereignis der letzten Ticks, Verlierer ist targetId.
  const verlustNationen = new Set<string>();
  for (const event of state.events) {
    if (event.type !== 'capture') continue;
    if (event.tick < state.tick - ECHTE_KI_STADTVERLUST_TICKS) continue;
    if (event.targetId && state.nations[event.targetId]?.active) verlustNationen.add(event.targetId);
    if (event.actorId && state.nations[event.actorId]?.active) kriegsNationen.add(event.actorId);
  }

  const eintraege: {landId: string; rang: number}[] = [];
  for (const landId of Object.keys(state.nations).sort()) {
    const nation = state.nations[landId];
    if (!nation || !nation.active) continue;
    let rang = 0;
    if (schlachtNationen.has(landId)) {
      rang = 4;
    } else if (verlustNationen.has(landId)) {
      rang = 3;
    } else if (kriegsNationen.has(landId)) {
      rang = 2;
    }
    if (rang > 0) eintraege.push({landId, rang});
  }
  eintraege.sort((a, b) => b.rang - a.rang || (a.landId < b.landId ? -1 : a.landId > b.landId ? 1 : 0));
  return eintraege.slice(0, Math.max(0, maximum)).map((eintrag) => eintrag.landId);
}

/** Baut den kurzen Lagebericht inkl. klarer Hinweise fuer ein Land. */
export function erstelleLagebericht(state: GameState, landId: string): Lagebericht {
  const nation = state.nations[landId];
  const eigene = eigeneStaedte(state, landId);
  const macht = nationGesamtkraft(state, landId);
  const truppen = truppenGesamt(state, landId);

  const staedte: LageStadt[] = eigene.map((city) => ({
    id: city.id,
    name: city.name,
    stufe: city.level,
    verteidigung: city.defense,
    truppen: totalUnits(city.units),
    einheiten: {...city.units},
    hauptstadt: city.id === nation?.capitalCityId,
    grenzstadt: istGrenzstadt(state, city),
    ausbauKosten: cityUpgradeCost(city.level),
    verteidigungKosten: defenseUpgradeCost(city.defense),
  }));

  // Nachbarn: aktive Nationen mit einer Stadt direkt neben einer eigenen Stadt.
  const nachbarStaedte = new Map<string, Set<string>>();
  for (const city of eigene) {
    for (const neighborId of city.neighbors) {
      const neighbor = state.cities[neighborId];
      if (!neighbor || neighbor.ownerId === landId) continue;
      const owner = state.nations[neighbor.ownerId];
      if (!owner || !owner.active) continue;
      let set = nachbarStaedte.get(owner.id);
      if (!set) {
        set = new Set();
        nachbarStaedte.set(owner.id, set);
      }
      set.add(city.name);
    }
  }
  const nachbarn: LageNachbar[] = [...nachbarStaedte.keys()]
    .sort()
    .map((otherId) => {
      const other = state.nations[otherId];
      const otherCities = Object.values(state.cities).filter((city) => city.ownerId === otherId).length;
      return {
        landId: otherId,
        name: other.name,
        status: statusDeutsch(statusZwischen(state, landId, otherId)),
        truppen: truppenGesamt(state, otherId),
        macht: nationGesamtkraft(state, otherId),
        staedte: otherCities,
        angrenzendeEigeneStaedte: [...(nachbarStaedte.get(otherId) ?? [])].sort(),
      };
    });

  const kriegsgegner = Object.keys(state.nations)
    .filter((otherId) => otherId !== landId && state.nations[otherId]?.active)
    .filter((otherId) => statusZwischen(state, landId, otherId) === 'war')
    .sort();

  const kaempfe: LageKampf[] = state.battles
    .filter(
      (battle) =>
        battle.attackerId === landId ||
        battle.defenderId === landId ||
        state.cities[battle.cityId]?.ownerId === landId,
    )
    .map((battle) => {
      const city = state.cities[battle.cityId];
      return {
        stadtId: battle.cityId,
        stadtName: city ? city.name : battle.cityId,
        angreiferId: battle.attackerId,
        angreifer: state.nations[battle.attackerId]?.name ?? battle.attackerId,
        verteidigerId: battle.defenderId,
        verteidiger: state.nations[battle.defenderId]?.name ?? battle.defenderId,
        angreiferTruppen: totalUnits(battle.attackerUnits),
        verteidigerTruppen: totalUnits(battle.defenderUnits),
      };
    });

  // --- Schwache Nachbarn (Angriff lohnt sich) ---
  const schwachEintraege: (LageSchwach & {verhaeltnis: number})[] = [];
  for (const city of eigene) {
    if (totalUnits(city.units) === 0) continue;
    for (const neighborId of city.neighbors) {
      const ziel = state.cities[neighborId];
      if (!ziel || ziel.ownerId === landId) continue;
      const owner = state.nations[ziel.ownerId];
      if (!owner || !owner.active) continue;
      const status = statusZwischen(state, landId, ziel.ownerId);
      if (status === 'allied') continue;
      const auswahl = waehleTruppen(state, city, ziel, false);
      const meine = angriffskraft(state, landId, auswahl);
      const ihre = stadtVerteidigungskraft(state, ziel);
      if (meine <= 0) continue;
      const verhaeltnis = ihre <= 0 ? 99 : meine / ihre;
      if (verhaeltnis < 1.15) continue;
      schwachEintraege.push({
        landId: owner.id,
        name: owner.name,
        vonStadtId: city.id,
        vonStadtName: city.name,
        zielStadtId: ziel.id,
        zielStadtName: ziel.name,
        eigeneKraft: Math.round(meine),
        zielKraft: Math.round(ihre),
        krieg: status === 'war',
        verhaeltnis,
      });
    }
  }
  schwachEintraege.sort((a, b) => b.verhaeltnis - a.verhaeltnis);
  const schwach: LageSchwach[] = schwachEintraege
    .slice(0, 3)
    .map(({verhaeltnis: _verhaeltnis, ...eintrag}) => eintrag);

  // --- Klare, kurze Hinweise fuer die KI ---
  const hinweise: string[] = [];
  hinweise.push(
    `Du führst ${nation?.name ?? landId} im Spiel Europa-Krone und willst Europa beherrschen. Spiele klug und gewinnorientiert.`,
  );
  hinweise.push(
    `Deine Lage: Macht ${Math.round(macht)}, ${truppen} Einheiten, ${Math.round(nation?.money ?? 0)} Geld, ${Math.round(nation?.manpower ?? 0)} Mannstärke, ${Math.round(nation?.politicalPower ?? 0)} politische Macht, ${staedte.length} Städte.`,
  );
  for (const eintrag of schwach.slice(0, 2)) {
    const kriegHinweis = eintrag.krieg ? '' : ` (dafür zuerst Krieg erklären, kostet ${PP_COST_DECLARE_WAR} politische Macht)`;
    hinweise.push(
      `${eintrag.name} ist schwach: ${eintrag.zielStadtName} (Verteidigung ${eintrag.zielKraft}) ist angreifbar aus ${eintrag.vonStadtName} (Kraft ${eintrag.eigeneKraft})${kriegHinweis}.`,
    );
  }

  // Knapp verteidigte eigene Staedte erkennen.
  const gefahrHinweise: {text: string; gefahr: number}[] = [];
  for (const city of eigene) {
    let staerksterFeind = 0;
    let feindName = '';
    let feindStadt = '';
    for (const neighborId of city.neighbors) {
      const neighbor = state.cities[neighborId];
      if (!neighbor || neighbor.ownerId === landId) continue;
      const owner = state.nations[neighbor.ownerId];
      if (!owner || !owner.active) continue;
      if (statusZwischen(state, landId, neighbor.ownerId) !== 'war') continue;
      const kraft = angriffskraft(state, neighbor.ownerId, neighbor.units);
      if (kraft > staerksterFeind) {
        staerksterFeind = kraft;
        feindName = owner.name;
        feindStadt = neighbor.name;
      }
    }
    if (staerksterFeind <= 0) continue;
    const eigeneKraft = stadtVerteidigungskraft(state, city);
    if (eigeneKraft >= staerksterFeind * 1.05) continue;
    gefahrHinweise.push({
      gefahr: staerksterFeind - eigeneKraft,
      text: `${city.name} ist knapp verteidigt: ${Math.round(eigeneKraft)} gegen Angriffskraft ${Math.round(staerksterFeind)} aus ${feindStadt} (${feindName}). Baue Einheiten oder Verteidigung.`,
    });
  }
  gefahrHinweise.sort((a, b) => b.gefahr - a.gefahr);
  for (const hinweis of gefahrHinweise.slice(0, 2)) hinweise.push(hinweis.text);

  // Geld fuer Ausbau / Verteidigung / Einheiten.
  const geld = nation?.money ?? 0;
  const mannschaft = nation?.manpower ?? 0;
  const ausbauKandidaten = staedte
    .filter((stadt) => stadt.ausbauKosten !== null)
    .sort((a, b) => (a.ausbauKosten ?? 0) - (b.ausbauKosten ?? 0) || a.stufe - b.stufe);
  if (ausbauKandidaten.length > 0) {
    const billigste = ausbauKandidaten[0];
    const kosten = billigste.ausbauKosten ?? 0;
    if (geld >= kosten && mannschaft >= CITY_UPGRADE_MANPOWER_COST) {
      hinweise.push(`Ausbau möglich: ${billigste.name} auf Stufe ${billigste.stufe + 1} für ${kosten} Geld und ${CITY_UPGRADE_MANPOWER_COST} Mannstärke.`);
    }
  }
  const verteidigungKandidaten = staedte
    .filter((stadt) => stadt.verteidigungKosten !== null)
    .sort((a, b) => (a.verteidigungKosten ?? 0) - (b.verteidigungKosten ?? 0) || a.verteidigung - b.verteidigung);
  if (verteidigungKandidaten.length > 0) {
    const billigste = verteidigungKandidaten[0];
    const kosten = billigste.verteidigungKosten ?? 0;
    if (geld >= kosten) {
      hinweise.push(`Verteidigung möglich: ${billigste.name} auf Verteidigung ${billigste.verteidigung + 1} für ${kosten} Geld.`);
    }
  }
  if (nation) {
    const baukosten = (['infantry', 'tank', 'artillery'] as const)
      .map((typ) => ({typ, kosten: unitCost(nation.technologies, typ)}))
      .filter((eintrag) => geld >= eintrag.kosten.money && mannschaft >= eintrag.kosten.manpower);
    if (baukosten.length > 0) {
      const bester = baukosten[baukosten.length - 1];
      hinweise.push(
        `Einheiten baubar, z. B. ${UNIT_DEFS[bester.typ].name} (${bester.kosten.money} Geld, ${bester.kosten.manpower} Mannstärke pro Stück).`,
      );
    }
  }

  // Krieg / Frieden / Buendnis.
  if (kriegsgegner.length > 0 && macht > 0) {
    const staerksterGegner = Math.max(...kriegsgegner.map((id) => nationGesamtkraft(state, id)));
    if (staerksterGegner > macht * 1.4 && (nation?.politicalPower ?? 0) >= PP_COST_OFFER_PEACE) {
      hinweise.push(
        `Du bist im Krieg klar unterlegen; Frieden anbieten (kostet ${PP_COST_OFFER_PEACE} politische Macht) kann dir Zeit verschaffen.`,
      );
    }
  }
  if ((nation?.politicalPower ?? 0) >= PP_COST_OFFER_ALLIANCE) {
    const freund = nachbarn.find((nachbar) => nachbar.status === 'frieden');
    if (freund) {
      hinweise.push(`Bündnis mit ${freund.name} (kostet ${PP_COST_OFFER_ALLIANCE} politische Macht) sichert dir die Flanke.`);
    }
  }
  if (kaempfe.length > 0) {
    hinweise.push('Es läuft eine Schlacht um eine Stadt. Schicke Verstärkung oder beende den Kampf schnell.');
  }

  return {
    spiel: 'Europa-Krone',
    tick: state.tick,
    landId,
    name: nation?.name ?? landId,
    geld: Math.round(geld),
    mannstaerke: Math.round(mannschaft),
    politischeMacht: Math.round(nation?.politicalPower ?? 0),
    macht: Math.round(macht),
    truppen,
    eigeneStaedte: staedte,
    nachbarn,
    kriegsgegner,
    kaempfe,
    schwach,
    hinweise,
  };
}

/** Macht aus dem Lagebericht den Text fuer die echte KI (kurz, klare Regeln, feste Aktionsliste). */
export function lageZuPrompt(lage: Lagebericht): string {
  const einheitenListe = (['infantry', 'tank', 'artillery', 'aircraft', 'battleship'] as const)
    .map((typ) => `${typ} (${UNIT_DEFS[typ].name})`)
    .join(', ');
  return [
    `Du bist der Oberbefehlshaber von ${lage.name} im Strategiespiel "Europa-Krone". Ziel: Europa beherrschen und alle anderen Nationen ausschalten.`,
    '',
    'Lagebericht (JSON):',
    JSON.stringify(lage),
    '',
    'Erlaubte Aktionen (genau eine wählen):',
    '- rekrutieren: Einheiten in einer eigenen Stadt bauen; Felder: stadt (eigene Stadt-ID), typ, anzahl (1 bis 100)',
    `- angreifen: fremde Stadt angreifen; Felder: von (eigene Stadt-ID mit genug Einheiten), ziel (fremde Stadt-ID), typ, anzahl (1 bis vorhandene Einheiten). Bei Frieden wird zuerst Krieg erklärt (kostet ${PP_COST_DECLARE_WAR} politische Macht)`,
    '- verteidigen: Verteidigung einer eigenen Stadt ausbauen; Felder: stadt (eigene Stadt-ID)',
    '- frieden: einem Kriegsgegner Frieden anbieten; Feld: ziel (Land-ID)',
    '- buendnis: einem Land im Frieden ein Bündnis anbieten; Feld: ziel (Land-ID)',
    '- nichts: nichts tun',
    '',
    `Einheitentypen: ${einheitenListe}.`,
    'Regeln:',
    '- Nutze nur IDs aus dem Lagebericht. Städte immer als Stadt-ID angeben, Länder als Land-ID.',
    '- Greife nur an, wenn deine Kraft reicht (siehe schwach und hinweise). Verteidige bedrohte Städte zuerst.',
    '- Rekrutiere nur, wenn Geld und Mannstärke reichen. Baue nicht sinnlos, wenn du im Krieg unterlegen bist.',
    '- Antworte NUR mit genau einem JSON-Objekt, ohne Erklärung und ohne Codeblock.',
    '- Die optionale Begründung "begruendung" ist höchstens 200 Zeichen lang und ein kurzer Satz.',
    '',
    'Beispiele:',
    '{"aktion":"rekrutieren","stadt":"<eigene-stadt-id>","typ":"tank","anzahl":2,"begruendung":"Wir brauchen Panzer an der Front."}',
    '{"aktion":"angreifen","von":"<eigene-stadt-id>","ziel":"<fremde-stadt-id>","typ":"infantry","anzahl":8,"begruendung":"Der Nachbar ist schwach."}',
    '{"aktion":"verteidigen","stadt":"<eigene-stadt-id>","begruendung":"Die Stadt ist bedroht."}',
    '{"aktion":"frieden","ziel":"<land-id>","begruendung":"Wir sind unterlegen."}',
    '{"aktion":"buendnis","ziel":"<land-id>","begruendung":"Sichert unsere Flanke."}',
    '{"aktion":"nichts","begruendung":"Kein sinnvoller Zug."}',
  ].join('\n');
}

export type {UnitCount};
