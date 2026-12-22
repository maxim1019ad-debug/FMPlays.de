// Europa-Krone – Vertrauen je Stadt: Wert 0..100, Tagesaenderung, Steuerstufe und Wirkung.
// Reine Logik ohne DOM. Wird von core/state.ts, core/economy.ts und der Anzeige benutzt.
import type {CityState, CommandResult, GameState, SteuerStufe} from '../core/types';
import {pushEvent} from '../core/types';

export type {SteuerStufe};

/** Untergrenze und Obergrenze des Vertrauens. */
export const VERTRAUEN_MIN = 0;
export const VERTRAUEN_MAX = 100;
/** Startwert fuer eigene Staedte und fuer alte Spielstaende. */
export const VERTRAUEN_START = 70;
/** Startwert einer frisch eroberten Stadt. */
export const VERTRAUEN_EROBERT = 40;
/** So viele Tage nach einer Eroberung gilt die Stadt als "juengst erobert". */
export const VERTRAUEN_EROBERUNG_TAGE = 5;
/** Ab so vielen Tagen Frieden mit Verteidigung >= 3 steigt das Vertrauen. */
export const VERTRAUEN_VERTEIDIGUNG_MIN = 3;
/** Unter diesem Wert wird in der Stadt nicht rekrutiert. */
export const VERTRAUEN_REKRUTIERUNG_MIN = 25;
/** Ab diesem Wert bringt die Stadt zusaetzlich Macht pro Tag. */
export const VERTRAUEN_MACHT_MIN = 85;
/** Unter diesem Wert ist ein Aufstand moeglich (nur in eroberten Staedten). */
export const VERTRAUEN_AUFSTAND_MAX = 30;
/** Macht-Bonus je Stadt ab VERTRAUEN_MACHT_MIN. */
export const VERTRAUEN_MACHT_BONUS = 1;
/** Einkommensfaktor: 0,6 + Vertrauen / 250 (0,6 bei 0, 1,0 bei 100). */
export const VERTRAUEN_FAKTOR_BASIS = 0.6;
export const VERTRAUEN_FAKTOR_TEILER = 250;

export const STEUER_STUFEN: readonly SteuerStufe[] = ['hoch', 'normal', 'niedrig'];

/** Vertrauensaenderung der Steuerstufe gegenueber normal. */
export const STEUER_VERTRAUEN: Record<SteuerStufe, number> = {
  hoch: -6,
  normal: 0,
  niedrig: 4,
};

/** Einkommensfaktor der Steuerstufe in Prozent (normal = 100). */
export const STEUER_ERTRAG_PCT: Record<SteuerStufe, number> = {
  hoch: 130,
  normal: 100,
  niedrig: 70,
};

export function steuerStufeGueltig(wert: unknown): wert is SteuerStufe {
  return wert === 'hoch' || wert === 'normal' || wert === 'niedrig';
}

export function clampVertrauen(wert: number): number {
  if (!Number.isFinite(wert)) return VERTRAUEN_START;
  return Math.min(VERTRAUEN_MAX, Math.max(VERTRAUEN_MIN, Math.round(wert)));
}

/** Faktor fuer Einkommen und Rekrutierung: 0,6 + Vertrauen / 250. */
export function vertrauenFaktor(vertrauen: number): number {
  return VERTRAUEN_FAKTOR_BASIS + clampVertrauen(vertrauen) / VERTRAUEN_FAKTOR_TEILER;
}

/** Einkommensfaktor der Steuerstufe (1 = normal). */
export function steuerErtragFaktor(stufe: SteuerStufe): number {
  return STEUER_ERTRAG_PCT[stufe] / 100;
}

/** Farbe fuer die Anzeige: rot unter 30, gelb 30 bis 69, gruen ab 70. */
export function vertrauenFarbe(vertrauen: number): 'rot' | 'gelb' | 'gruen' {
  if (vertrauen < 30) return 'rot';
  if (vertrauen < 70) return 'gelb';
  return 'gruen';
}

/** Alle Nationen, die gerade mit einer aktiven Nation im Krieg sind (einmal je Tag berechnet). */
export function kriegsNationen(state: GameState): Set<string> {
  const nationen = new Set<string>();
  for (const relation of Object.values(state.relations)) {
    if (relation.status !== 'war') continue;
    if (state.nations[relation.a]?.active && state.nations[relation.b]?.active) {
      nationen.add(relation.a);
      nationen.add(relation.b);
    } else if (state.nations[relation.a]?.active) {
      nationen.add(relation.a);
    } else if (state.nations[relation.b]?.active) {
      nationen.add(relation.b);
    }
  }
  return nationen;
}

/** true, wenn die Stadt in den ersten Tagen nach einer Eroberung steht. */
export function juengstErobert(state: GameState, city: CityState): boolean {
  const eintrag = state.wirtschaft?.occupation[city.id];
  if (!eintrag || eintrag.nationId !== city.ownerId) return false;
  const tage = state.tick - eintrag.capturedTick;
  return tage >= 1 && tage <= VERTRAUEN_EROBERUNG_TAGE;
}

/**
 * Tagesaenderung des Vertrauens einer Stadt:
 * +1 bei Frieden und Verteidigung >= 3, -2 in den ersten 5 Tagen nach Eroberung, -1 bei Krieg.
 */
export function tagVertrauen(state: GameState, city: CityState): number {
  const kaempfe = new Set(state.battles.map((battle) => battle.cityId));
  return tagVertrauenMit(state, city, kriegsNationen(state), kaempfe);
}

function tagVertrauenMit(state: GameState, city: CityState, krieg: Set<string>, kaempfe: Set<string>): number {
  const imKrieg = krieg.has(city.ownerId);
  const imKampf = kaempfe.has(city.id);
  let delta = 0;
  if (!imKrieg && !imKampf && city.defense >= VERTRAUEN_VERTEIDIGUNG_MIN) delta += 1;
  if (juengstErobert(state, city)) delta -= 2;
  if (imKrieg) delta -= 1;
  return delta;
}

/** Ein Spieltag: Vertrauen aller Staedte anpassen (auf 0..100 begrenzt). */
export function schrittVertrauen(state: GameState): void {
  const krieg = kriegsNationen(state);
  const kaempfe = new Set(state.battles.map((battle) => battle.cityId));
  for (const city of Object.values(state.cities)) {
    if (typeof city.vertrauen !== 'number' || !Number.isFinite(city.vertrauen)) {
      city.vertrauen = VERTRAUEN_START;
    }
    if (!steuerStufeGueltig(city.steuer)) {
      city.steuer = 'normal';
    }
    city.vertrauen = clampVertrauen(city.vertrauen + tagVertrauenMit(state, city, krieg, kaempfe));
  }
}

/** Zusaetzliche politische Macht pro Tag: +1 je eigener Stadt ab Vertrauen 85. */
export function vertrauenMachtBonus(state: GameState, nationId: string): number {
  let bonus = 0;
  for (const city of Object.values(state.cities)) {
    if (city.ownerId === nationId && city.vertrauen >= VERTRAUEN_MACHT_MIN) {
      bonus += VERTRAUEN_MACHT_BONUS;
    }
  }
  return bonus;
}

/** Steuerstufe einer eigenen Stadt setzen; Vertrauen aendert sich um die Differenz zur alten Stufe. */
export function setzeSteuer(state: GameState, nationId: string, cityId: string, stufe: SteuerStufe): CommandResult {
  const nation = state.nations[nationId];
  if (!nation || !nation.active) {
    return {ok: false, reason: 'Nation ist nicht aktiv.'};
  }
  const city = state.cities[cityId];
  if (!city || city.ownerId !== nationId) {
    return {ok: false, reason: 'Stadt gehört nicht dem Spieler.'};
  }
  if (!steuerStufeGueltig(stufe)) {
    return {ok: false, reason: 'Unbekannte Steuerstufe.'};
  }
  const alt: SteuerStufe = steuerStufeGueltig(city.steuer) ? city.steuer : 'normal';
  if (alt === stufe) {
    city.steuer = stufe;
    return {ok: true};
  }
  const delta = STEUER_VERTRAUEN[stufe] - STEUER_VERTRAUEN[alt];
  city.steuer = stufe;
  city.vertrauen = clampVertrauen(city.vertrauen + delta);
  pushEvent(state, 'economy', `${city.name}: Steuern ${stufe} (Vertrauen ${city.vertrauen}).`, {
    actorId: nationId,
    cityId,
  });
  return {ok: true};
}
