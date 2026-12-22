// Europa-Krone – Wirtschaft: Handelsrouten, Hafen-Einkommen, Eroberungs-Dämpfung
// und der kurze Wirtschaftsbericht alle 25 Tage. Reine Logik, ohne DOM und ohne Netz.
import type {CityState, CommandResult, GameState} from '../core/types';
import {nextId, pushEvent} from '../core/types';
import {cityIncome} from '../core/balance';
import {atWar} from '../core/diplomacy';

/** Hoechstens so viele aktive Handelsrouten je Nation. */
export const MAX_HANDELSROUTEN = 8;
/** Baukosten einer Handelsroute in Geld. */
export const HANDELSROUTE_KOSTEN = 120;
/** Geld pro Tag und Endpunkt einer ungestoerten Route. */
export const HANDELSROUTE_ERTRAG_JE_ENDPUNKT = 8;
/** Extra-Einkommen pro Tag fuer eine eigene Stadt mit Hafen. */
export const HAFEN_EINKOMMEN = 4;
/** Eroberte Staedte zahlen so viele Tage lang nur den halben Betrag. */
export const EROBERUNG_DAMPFUNG_TAGE = 5;
/** Alle so vielen Tage kommt eine kurze Wirtschaftsmeldung. */
export const WIRTSCHAFTSBERICHT_TAGE = 25;

export interface Handelsroute {
  id: string;
  nationId: string;
  fromCityId: string;
  toCityId: string;
  builtTick: number;
}

export interface EroberungsDämpfung {
  nationId: string;
  capturedTick: number;
}

export interface Wirtschaftsstand {
  routes: Handelsroute[];
  /** Stadt-Id -> Dämpfung nach Eroberung (gilt nur fuer den Besitzer beim Eintrag). */
  occupation: Record<string, EroberungsDämpfung>;
}

function leererStand(): Wirtschaftsstand {
  return {routes: [], occupation: {}};
}

/** Ergänzt fehlende oder kaputte Wirtschaftsdaten (alte Spielstände: keine Routen). */
export function sanitizeWirtschaft(raw: unknown): Wirtschaftsstand {
  const stand = leererStand();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return stand;
  const record = raw as {routes?: unknown; occupation?: unknown};
  if (Array.isArray(record.routes)) {
    for (const entry of record.routes) {
      if (typeof entry !== 'object' || entry === null) continue;
      const route = entry as Partial<Handelsroute>;
      if (
        typeof route.id !== 'string' ||
        typeof route.nationId !== 'string' ||
        typeof route.fromCityId !== 'string' ||
        typeof route.toCityId !== 'string'
      ) {
        continue;
      }
      stand.routes.push({
        id: route.id,
        nationId: route.nationId,
        fromCityId: route.fromCityId,
        toCityId: route.toCityId,
        builtTick: typeof route.builtTick === 'number' && Number.isFinite(route.builtTick) ? Math.floor(route.builtTick) : 0,
      });
    }
  }
  if (typeof record.occupation === 'object' && record.occupation !== null && !Array.isArray(record.occupation)) {
    for (const [cityId, value] of Object.entries(record.occupation as Record<string, unknown>)) {
      if (typeof value !== 'object' || value === null) continue;
      const eintrag = value as Partial<EroberungsDämpfung>;
      if (typeof eintrag.nationId !== 'string') continue;
      if (typeof eintrag.capturedTick !== 'number' || !Number.isFinite(eintrag.capturedTick)) continue;
      stand.occupation[cityId] = {nationId: eintrag.nationId, capturedTick: Math.floor(eintrag.capturedTick)};
    }
  }
  return stand;
}

/** Stellt sicher, dass der Spielstand einen Wirtschaftsstand hat (alt: leer). */
export function ensureWirtschaft(state: GameState): Wirtschaftsstand {
  if (!state.wirtschaft) {
    state.wirtschaft = leererStand();
  }
  return state.wirtschaft;
}

// --- Betriebe, Bevoelkerung, Hafen ---

/** Betriebe einer Stadt: fest aus Bevölkerung und Stufe, ohne Zufall. */
export function betriebeJeStadt(city: CityState): number {
  return 5 + city.level * 3 + Math.floor(city.population / 100000);
}

export function betriebeJeNation(state: GameState, nationId: string): number {
  let sum = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) sum += betriebeJeStadt(city);
  }
  return sum;
}

export function einwohnerJeNation(state: GameState, nationId: string): number {
  let sum = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) sum += Math.max(0, city.population);
  }
  return sum;
}

/** Hafen-Einkommen einer Stadt pro Tag (0 ohne Hafen). */
export function hafenEinkommenFuerStadt(city: CityState): number {
  return city.harbor ? HAFEN_EINKOMMEN : 0;
}

// --- Eroberungs-Dämpfung ---

/** Wird bei der Eroberung gerufen: Stadt zahlt fuer 5 Tage nur halbes Einkommen. */
export function recordOccupation(state: GameState, cityId: string, nationId: string): void {
  const stand = ensureWirtschaft(state);
  stand.occupation[cityId] = {nationId, capturedTick: state.tick};
}

/** Restlaufzeit der Dämpfung 0..5 Tage (0 = volle Einnahmen). */
export function daempfungRestTage(state: GameState, city: CityState): number {
  const eintrag = state.wirtschaft?.occupation[city.id];
  if (!eintrag || eintrag.nationId !== city.ownerId) return 0;
  const diff = state.tick - eintrag.capturedTick;
  if (diff < 0 || diff > EROBERUNG_DAMPFUNG_TAGE) return 0;
  return Math.max(0, Math.min(EROBERUNG_DAMPFUNG_TAGE, EROBERUNG_DAMPFUNG_TAGE - diff + (diff === 0 ? 0 : 1)));
}

/** true, wenn die Stadt gerade nach einer Eroberung nur halb zahlt. */
export function stadtIstGedaempft(state: GameState, city: CityState): boolean {
  return daempfungRestTage(state, city) > 0;
}

/** Tages-Einkommen einer einzelnen Stadt: Stufe + Hafen, bei Eroberung halbiert. */
export function stadtTagesEinkommen(state: GameState, city: CityState): number {
  let betrag = cityIncome(city.level) + hafenEinkommenFuerStadt(city);
  if (stadtIstGedaempft(state, city)) betrag = Math.floor(betrag / 2);
  return betrag;
}

// --- Handelsrouten ---


/**
 * Pfad zwischen zwei eigenen Staedten nur ueber eigene Staedte (Strasse).
 * Gibt es keinen Landweg, ist aber an beiden Enden ein Hafen (Kueste), gilt [von, nach].
 * null = keine Strasse und keine Kueste.
 */
export function findeRoutePfad(state: GameState, nationId: string, fromCityId: string, toCityId: string): string[] | null {
  if (fromCityId === toCityId) return null;
  const from = state.cities[fromCityId];
  const to = state.cities[toCityId];
  if (!from || !to) return null;
  if (from.ownerId !== nationId || to.ownerId !== nationId) return null;

  const previous = new Map<string, string>();
  const visited = new Set<string>([fromCityId]);
  const queue: string[] = [fromCityId];
  while (queue.length > 0) {
    const currentId = queue.shift() as string;
    const current = state.cities[currentId];
    if (!current) continue;
    for (const neighborId of current.neighbors) {
      const neighbor = state.cities[neighborId];
      if (!neighbor || neighbor.ownerId !== nationId || visited.has(neighborId)) continue;
      previous.set(neighborId, currentId);
      if (neighborId === toCityId) {
        const pfad = [neighborId];
        let step = neighborId;
        while (previous.has(step)) {
          step = previous.get(step) as string;
          pfad.unshift(step);
        }
        return pfad;
      }
      visited.add(neighborId);
      queue.push(neighborId);
    }
  }
  // Kueste: beide Staedte haben einen Hafen.
  if (from.harbor && to.harbor) return [fromCityId, toCityId];
  return null;
}

/** Warum eine Route gerade gestoert ist (Krieg/Feind auf dem Weg); null = frei. */
export function routeStoergrund(state: GameState, route: Handelsroute): string | null {
  const pfad = findeRoutePfad(state, route.nationId, route.fromCityId, route.toCityId) ?? [route.fromCityId, route.toCityId];
  const aufDemWeg = new Set(pfad);
  for (const cityId of aufDemWeg) {
    const city = state.cities[cityId];
    if (!city) continue;
    if (state.battles.some((battle) => battle.cityId === cityId)) return 'Kampf auf der Route';
  }
  for (const mission of state.missions) {
    if (mission.kind !== 'attack' || mission.nationId === route.nationId) continue;
    if (aufDemWeg.has(mission.toCityId) && atWar(state, route.nationId, mission.nationId)) {
      return 'Feindliche Truppen auf dem Weg';
    }
  }
  for (const cityId of aufDemWeg) {
    const city = state.cities[cityId];
    if (!city) continue;
    for (const neighborId of city.neighbors) {
      const neighbor = state.cities[neighborId];
      if (!neighbor || neighbor.ownerId === route.nationId) continue;
      if (atWar(state, route.nationId, neighbor.ownerId)) return 'Krieg auf dem Weg';
    }
  }
  return null;
}

export function routeIstHalbiert(state: GameState, route: Handelsroute): boolean {
  return routeStoergrund(state, route) !== null;
}

/** Ertrag einer Route pro Tag fuer den Besitzer (beide Endpunkte zusammen). */
export function handelsrouteErtrag(state: GameState, route: Handelsroute): number {
  const jeEndpunkt = routeIstHalbiert(state, route)
    ? Math.floor(HANDELSROUTE_ERTRAG_JE_ENDPUNKT / 2)
    : HANDELSROUTE_ERTRAG_JE_ENDPUNKT;
  return jeEndpunkt * 2;
}

/** Summe aller Routen-Einnahmen einer Nation pro Tag. */
export function handelsrouteErtragFuerNation(state: GameState, nationId: string): number {
  const stand = ensureWirtschaft(state);
  let sum = 0;
  for (const route of stand.routes) {
    if (route.nationId === nationId) sum += handelsrouteErtrag(state, route);
  }
  return sum;
}

export function routenAnzahl(state: GameState, nationId: string): number {
  const stand = ensureWirtschaft(state);
  return stand.routes.filter((route) => route.nationId === nationId).length;
}

/** Prueft, ob eine Route gebaut werden darf; null = erlaubt, sonst Grund. */
export function routeBauenGrund(state: GameState, nationId: string, fromCityId: string, toCityId: string): string | null {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) return 'Nation ist nicht aktiv.';
  const from = state.cities[fromCityId];
  const to = state.cities[toCityId];
  if (!from || !to) return 'Stadt existiert nicht.';
  if (from.id === to.id) return 'Start und Ziel sind dieselbe Stadt.';
  if (from.ownerId !== nationId || to.ownerId !== nationId) return 'Beide Städte müssen dir gehören.';
  if (routenAnzahl(state, nationId) >= MAX_HANDELSROUTEN) return `Höchstens ${MAX_HANDELSROUTEN} aktive Routen.`;
  const stand = ensureWirtschaft(state);
  const doppelt = stand.routes.some(
    (route) =>
      route.nationId === nationId &&
      ((route.fromCityId === fromCityId && route.toCityId === toCityId) ||
        (route.fromCityId === toCityId && route.toCityId === fromCityId)),
  );
  if (doppelt) return 'Diese Route gibt es schon.';
  if (!findeRoutePfad(state, nationId, fromCityId, toCityId)) return 'Keine Straße und keine Küste zwischen den Städten (nur eigenes Land).';
  if (nation.money < HANDELSROUTE_KOSTEN) return `Nicht genug Geld (${HANDELSROUTE_KOSTEN} nötig).`;
  return null;
}

/** Handelsroute zwischen zwei eigenen Staedten bauen. */
export function handleRouteBauen(state: GameState, nationId: string, fromCityId: string, toCityId: string): CommandResult {
  const grund = routeBauenGrund(state, nationId, fromCityId, toCityId);
  if (grund) return {ok: false, reason: grund};
  const nation = state.nations[nationId];
  const from = state.cities[fromCityId];
  const to = state.cities[toCityId];
  const stand = ensureWirtschaft(state);
  nation.money -= HANDELSROUTE_KOSTEN;
  stand.routes.push({
    id: nextId(state, 'route'),
    nationId,
    fromCityId,
    toCityId,
    builtTick: state.tick,
  });
  pushEvent(state, 'economy', `${nation.name} baut Handelsroute ${from.name} – ${to.name} (${HANDELSROUTE_KOSTEN} Geld).`, {
    actorId: nationId,
    cityId: toCityId,
  });
  return {ok: true};
}

/** Eigene Handelsroute entfernen (kein Geld zurueck). */
export function handleRouteEntfernen(state: GameState, nationId: string, routeId: string): CommandResult {
  const stand = ensureWirtschaft(state);
  const index = stand.routes.findIndex((route) => route.id === routeId && route.nationId === nationId);
  if (index < 0) return {ok: false, reason: 'Route nicht gefunden.'};
  const route = stand.routes[index];
  stand.routes.splice(index, 1);
  const from = state.cities[route.fromCityId];
  const to = state.cities[route.toCityId];
  const nation = state.nations[nationId];
  pushEvent(
    state,
    'economy',
    `${nation ? nation.name : nationId} entfernt Handelsroute ${from ? from.name : route.fromCityId} – ${to ? to.name : route.toCityId}.`,
    {actorId: nationId},
  );
  return {ok: true};
}

// --- Wirtschaftsbericht alle 25 Tage ---

export function wirtschaftsberichtFaellig(state: GameState): boolean {
  return state.tick > 0 && state.tick % WIRTSCHAFTSBERICHT_TAGE === 0;
}

/** Kurze Meldung: wo das Reich am staerksten ist und wo es Verluste macht. */
export function wirtschaftsbericht(state: GameState): void {
  const stand = ensureWirtschaft(state);
  for (const nation of Object.values(state.nations)) {
    if (!nation.active) continue;
    const player = state.players[nation.playerId];
    if (!player || player.kind !== 'human') continue;
    const eigene = Object.values(state.cities).filter((city) => city.ownerId === nation.id);
    if (eigene.length === 0) continue;

    let staerkste: CityState | null = null;
    let staerksterWert = -1;
    for (const city of eigene) {
      const wert = cityIncome(city.level) + hafenEinkommenFuerStadt(city);
      if (wert > staerksterWert) {
        staerksterWert = wert;
        staerkste = city;
      }
    }

    const verluste: string[] = [];
    for (const city of eigene) {
      if (!stadtIstGedaempft(state, city)) continue;
      const voll = cityIncome(city.level) + hafenEinkommenFuerStadt(city);
      const verlust = voll - Math.floor(voll / 2);
      if (verlust > 0) verluste.push(`${city.name} (Eroberung, -${verlust}/Tag)`);
    }
    for (const route of stand.routes) {
      if (route.nationId !== nation.id || !routeIstHalbiert(state, route)) continue;
      const from = state.cities[route.fromCityId];
      const to = state.cities[route.toCityId];
      const verlust = HANDELSROUTE_ERTRAG_JE_ENDPUNKT;
      verluste.push(`Route ${from ? from.name : route.fromCityId}–${to ? to.name : route.toCityId} (-${verlust}/Tag)`);
    }
    const verlustText = verluste.length > 0 ? verluste.join(', ') : 'keine';
    const starkText = staerkste ? `${staerkste.name} (+${staerksterWert}/Tag)` : 'keine Stadt';
    pushEvent(state, 'economy', `Wirtschaftsbericht Tag ${state.tick}: ${nation.name} am stärksten in ${starkText}. Verluste: ${verlustText}.`, {
      actorId: nation.id,
    });
  }
}
