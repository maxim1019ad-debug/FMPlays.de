// Europa-Krone v7.5: Truppen per Karten-Tipp verschicken (reine Logik ohne DOM).
// Regeln: Start nur im eigenen oder verbuendeten Land, Anzahl 1..Bestand,
// Zielstadt oder Zielpunkt (naechste Stadt im angetippten Land).
import type {GameState, UnitCount, UnitType} from '../core/types';
import {areAllied} from '../core/diplomacy';
import {UNIT_DEFS, UNIT_TYPES} from '../core/balance';

/** Hinweis, wenn ein fremdes Land ohne eigenes/verbuendetes Startland angetippt wird. */
export const TRUPP_FREMD_HINWEIS = 'Nur im eigenen oder verbündeten Land möglich';

/** Darf in diesem Land ein Trupp starten? Eigenes Land oder Land eines Verbuendeten. */
export function truppStartErlaubt(state: GameState, nationId: string, landId: string | null | undefined): boolean {
  if (!landId) return false;
  if (landId === nationId) return true;
  const nation = state.nations[nationId];
  const ziel = state.nations[landId];
  if (!nation || !ziel || !ziel.active) return false;
  return areAllied(state, nationId, landId);
}

export interface TruppQuelle {
  id: string;
  /** Karten-Land der Stadt (z. B. "DE"). */
  countryId: string;
  x: number;
  z: number;
}

export type TruppQuelleErgebnis = {ok: true; fromCityId: string} | {ok: false; reason: string};

/**
 * Waehlt die Startstadt fuer einen Karten-Tipp: angetippte eigene Stadt, sonst die naechste
 * eigene Stadt im angetippten eigenen/verbuendeten Land, sonst die naechste eigene Stadt.
 */
export function truppQuelleWaehlen(
  state: GameState,
  nationId: string,
  landId: string | null | undefined,
  stadtId: string | null,
  eigene: readonly TruppQuelle[],
  tipp: {x: number; z: number} | null,
): TruppQuelleErgebnis {
  if (!truppStartErlaubt(state, nationId, landId)) {
    return {ok: false, reason: TRUPP_FREMD_HINWEIS};
  }
  if (stadtId) {
    const feld = state.cities[stadtId];
    if (feld && feld.ownerId === nationId) return {ok: true, fromCityId: stadtId};
  }
  const imLand = eigene.filter((stadt) => stadt.countryId === landId);
  let pool: readonly TruppQuelle[] = imLand.length > 0 ? imLand : eigene;
  if (pool.length === 0) return {ok: false, reason: 'Du hast keine eigene Stadt als Start.'};
  if (tipp) {
    let beste = pool[0];
    let besterAbstand = Infinity;
    for (const stadt of pool) {
      const d = (stadt.x - tipp.x) * (stadt.x - tipp.x) + (stadt.z - tipp.z) * (stadt.z - tipp.z);
      if (d < besterAbstand) {
        besterAbstand = d;
        beste = stadt;
      }
    }
    return {ok: true, fromCityId: beste.id};
  }
  return {ok: true, fromCityId: pool[0].id};
}

/** Anzahl auf 1..Bestand begrenzen (0, wenn nichts vorhanden ist). */
export function truppAnzahl(max: number, wert: number): number {
  const bestand = Math.max(0, Math.floor(Number.isFinite(max) ? max : 0));
  if (bestand <= 0) return 0;
  const zahl = Number.isFinite(wert) ? Math.round(wert) : 1;
  return Math.max(1, Math.min(bestand, zahl));
}

/** Gewuenschte Einheitenart, falls vorhanden, sonst die erste Art mit Bestand. */
export function truppEinheitWaehlen(
  city: {units: UnitCount},
  wunsch?: UnitType | null,
): {unit: UnitType; max: number} {
  if (wunsch && (city.units[wunsch] ?? 0) > 0) {
    return {unit: wunsch, max: city.units[wunsch] ?? 0};
  }
  for (const unit of UNIT_TYPES) {
    const anzahl = city.units[unit] ?? 0;
    if (anzahl > 0) return {unit, max: anzahl};
  }
  return {unit: wunsch ?? 'infantry', max: 0};
}

/** Kurzer Einheitentext fuer Knoepfe, z. B. "Infanterie (12)". */
export function truppEinheitText(unit: UnitType, bestand: number): string {
  return `${UNIT_DEFS[unit].name} (${bestand})`;
}

export interface BildStadt {
  id: string;
  x: number;
  y: number;
}

/**
 * v7.7: Waehlt aus den Staedten im Bild die, die der Bildmitte am naechsten liegt.
 * Staedte ausserhalb des Bildes (oder ohne gueltige Koordinaten) zaehlen nicht; sonst null.
 */
export function stadtInBildmitte<T extends BildStadt>(
  kandidaten: readonly T[],
  breite: number,
  hoehe: number,
): T | null {
  if (!Number.isFinite(breite) || !Number.isFinite(hoehe) || breite <= 0 || hoehe <= 0) return null;
  const mitteX = breite / 2;
  const mitteY = hoehe / 2;
  let beste: T | null = null;
  let besterAbstand = Infinity;
  for (const stadt of kandidaten) {
    if (!Number.isFinite(stadt.x) || !Number.isFinite(stadt.y)) continue;
    if (stadt.x < 0 || stadt.y < 0 || stadt.x > breite || stadt.y > hoehe) continue;
    const abstand = (stadt.x - mitteX) * (stadt.x - mitteX) + (stadt.y - mitteY) * (stadt.y - mitteY);
    if (abstand < besterAbstand) {
      besterAbstand = abstand;
      beste = stadt;
    }
  }
  return beste;
}
