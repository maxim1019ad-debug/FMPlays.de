// Europa-Krone – KI-Nutzung des Geheimdiensts: selten, deterministisch, nachvollziehbar.
// Die KI handelt vor allem gegen den Spieler: Ausspähen im Frieden, Sabotage im Krieg,
// Aufhetzen gegen Verbuendete des Spielers und Bestechen, wenn der Spieler schwach ist.
import type {CityState, GameState} from '../core/types';
import {getRelation, istKiNation} from '../core/diplomacy';
import {totalUnits} from '../core/balance';
import {mulberry32, seedZahl} from '../ai/zufall';
import {
  geheimdienstMoeglichkeit,
  staedteVonLand,
  starteGeheimdienstAktion,
  stelleGeheimdienstSicher,
} from './logik';
import type {GeheimdienstAktion, GeheimdienstZiel} from './typen';

/** Ab diesem Spieltag nutzt die KI den Geheimdienst. */
export const KI_GEHEIM_START_TAG = 6;
/** Mindestabstand zwischen zwei KI-Aktionen in Tagen. */
export const KI_GEHEIM_INTERVALL_TICKS = 25;
/** Wahrscheinlichkeit, dass die KI beim faelligen Tag ueberhaupt handelt. */
export const KI_GEHEIM_CHANCE = 0.35;
/** Ab diesem Vertrauen gilt ein Land als misstrauisch und spaet aus. */
export const KI_MISSTRAUEN_GRENZE = 35;

function spielerNationId(state: GameState): string | null {
  for (const player of Object.values(state.players)) {
    if (player.kind === 'human' && state.nations[player.nationId]?.active) {
      return player.nationId;
    }
  }
  return null;
}

/** Hauptaktion der KI gegen den Spieler, je nach Lage. */
function waehleAktion(
  state: GameState,
  kiId: string,
  spielerId: string,
  spielerStaedte: CityState[],
): {aktion: GeheimdienstAktion; ziel: GeheimdienstZiel} | null {
  const relation = getRelation(state, kiId, spielerId);
  const spieler = state.nations[spielerId];

  if (relation.status === 'war') {
    // Im Krieg: Sabotage an einer Spielerstadt mit Verteidigung.
    const stadt = spielerStaedte.find((c) => c.defense > 1) ?? spielerStaedte.find((c) => c.level > 1);
    if (!stadt) return null;
    const sabotageZiel = stadt.defense > 1 ? 'verteidigung' : 'betrieb';
    return {aktion: 'sabotage', ziel: {nationId: spielerId, cityId: stadt.id, sabotageZiel}};
  }

  // Schwacher Spieler: Bestechung einer kleinen Stadt versuchen (nur mit hohem Ruf).
  if (spielerStaedte.length <= 3 && spielerStaedte.length >= 2) {
    for (const stadt of spielerStaedte) {
      const ziel: GeheimdienstZiel = {nationId: spielerId, cityId: stadt.id};
      if (geheimdienstMoeglichkeit(state, kiId, 'bestechen', ziel).enabled) {
        return {aktion: 'bestechen', ziel};
      }
    }
  }

  // Verbuendeter des Spielers vorhanden: zwischen beiden aufhetzen.
  const verbaendete = Object.values(state.nations)
    .filter((nation) => nation.active && nation.id !== spielerId && nation.id !== kiId)
    .filter((nation) => getRelation(state, spielerId, nation.id).status === 'allied')
    .map((nation) => nation.id)
    .sort();
  for (const partnerId of verbaendete) {
    const ziel: GeheimdienstZiel = {nationId: spielerId, nationB: partnerId};
    if (relation.trust < 50 && geheimdienstMoeglichkeit(state, kiId, 'aufhetzen', ziel).enabled) {
      return {aktion: 'aufhetzen', ziel};
    }
  }

  // Misstrauische Laender: die Hauptstadt des Spielers ausspähen.
  if (relation.trust >= KI_MISSTRAUEN_GRENZE) return null;
  const hauptstadt = spielerStaedte.find((c) => c.id === spieler?.capitalCityId) ?? spielerStaedte[0];
  if (!hauptstadt) return null;
  const ziel: GeheimdienstZiel = {nationId: spielerId, cityId: hauptstadt.id};
  if (geheimdienstMoeglichkeit(state, kiId, 'ausspaehen', ziel).enabled) {
    return {aktion: 'ausspaehen', ziel};
  }
  return null;
}

/**
 * Ein Tag KI-Geheimdienst. Handelt hoechstens alle KI_GEHEIM_INTERVALL_TICKS Tage
 * und nur mit Chance KI_GEHEIM_CHANCE; alles deterministisch aus dem Tick abgeleitet.
 * Liefert den gestarteten Auftrag (oder null) fuer Tests.
 */
export function kiGeheimdienst(state: GameState): {nationId: string; aktion: GeheimdienstAktion; ziel: GeheimdienstZiel} | null {
  if (state.winnerId) return null;
  if (state.tick < KI_GEHEIM_START_TAG) return null;
  const letzte = state.geheimdienst?.letzteKiAktionTick ?? -1000;
  if (state.tick - letzte < KI_GEHEIM_INTERVALL_TICKS) return null;
  const gd = stelleGeheimdienstSicher(state);
  const spielerId = spielerNationId(state);
  if (!spielerId) return null;
  const rng = mulberry32(seedZahl('ki-geheim', state.tick));
  if (rng() >= KI_GEHEIM_CHANCE) return null;
  const spielerStaedte = staedteVonLand(state, spielerId);
  if (spielerStaedte.length === 0) return null;

  const kiIds = Object.keys(state.nations)
    .sort()
    .filter((id) => id !== spielerId && state.nations[id]?.active && istKiNation(state, id));
  if (kiIds.length === 0) return null;
  // Startpunkt deterministisch mischen, damit nicht immer dasselbe Land handelt.
  const start = Math.floor(rng() * kiIds.length) % kiIds.length;
  for (let i = 0; i < kiIds.length; i++) {
    const kiId = kiIds[(start + i) % kiIds.length];
    const ki = state.nations[kiId];
    if (!ki || !ki.active) continue;
    // Nur ein laufender Auftrag je KI-Land.
    if (gd.auftraege.some((auftrag) => auftrag.nationId === kiId)) continue;
    // Laender im Krieg mit dem Spieler oder mit niedrigem Vertrauen handeln zuerst;
    // sonst nur, wenn sie genug Geld und Macht haben.
    const wahl = waehleAktion(state, kiId, spielerId, spielerStaedte);
    if (!wahl) continue;
    const ergebnis = starteGeheimdienstAktion(state, kiId, wahl.aktion, wahl.ziel);
    if (!ergebnis.ok) continue;
    gd.letzteKiAktionTick = state.tick;
    return {nationId: kiId, aktion: wahl.aktion, ziel: wahl.ziel};
  }
  return null;
}

/** Nur fuer Anzeige/Tests: gesamte Truppenzahl einer Nation. */
export function gesamtTruppen(state: GameState, nationId: string): number {
  let summe = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId) summe += totalUnits(city.units);
  }
  return summe;
}
