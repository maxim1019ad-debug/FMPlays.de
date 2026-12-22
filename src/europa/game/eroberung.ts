// Europa-Krone – Eroberung einer Stadt: Besitzerwechsel, Hauptstadt (Goldring), abbrechende
// Auftraege, Meldung und Ton. Reine Logik ohne DOM.
// Wird beim Stadtwechsel von core/state.ts aufgerufen und von Anzeige/Ton mitgenutzt.
import type {CityState, GameEvent, GameState, UnitCount, UnitType} from '../core/types';
import {pushEvent} from '../core/types';
import {UNIT_DEFS, totalUnits} from '../core/balance';
import {describeUnits} from '../core/combat';
import {countNationCities} from '../core/economy';
import {VERTRAUEN_EROBERT} from './vertrauen';

/** Ton einer Eroberung: Angriff im Kampf, Frieden wenn die Eroberung den Krieg beendet (Annexion). */
export type EroberungsTon = 'angriff' | 'frieden';

export interface AuftragsAbbruch {
  /** 'bau' = Bau-/Armeeauftrag (Rekrutierung), 'armee' = laufender Truppenauftrag aus der Stadt. */
  art: 'bau' | 'armee';
  cityId: string;
  einheit: UnitType | null;
  anzahl: number;
  text: string;
}

export interface Eroberung {
  cityId: string;
  cityName: string;
  attackerId: string;
  attackerName: string;
  defenderId: string;
  defenderName: string;
  /** Die Stadt war die Hauptstadt des alten Besitzers. */
  hauptstadtErobert: boolean;
  /** Bisherige Hauptstadt des Verlierers (nur bei hauptstadtErobert gesetzt). */
  alteHauptstadtId: string | null;
  /** Neue Hauptstadt des Verlierers; null, wenn er keine Stadt mehr hat. */
  neueHauptstadtId: string | null;
  neueHauptstadtName: string | null;
  /** Der Verlierer hat danach keine Staedte mehr und wird annektiert. */
  annexion: boolean;
  /** Kurzmeldung: "Deutschland erobert Svendborg" */
  meldung: string;
  /** Ereignistext: "Deutschland erobert Svendborg von Dänemark." */
  ereignisText: string;
  abgebrochen: AuftragsAbbruch[];
}

/** Naechste Hauptstadt einer Nation: hoechste Stufe, dann groesste Bevoelkerung, dann Id. */
export function waehleNeueHauptstadt(state: GameState, nationId: string): CityState | null {
  const eigene = Object.values(state.cities).filter((city) => city.ownerId === nationId);
  if (eigene.length === 0) return null;
  eigene.sort(
    (a, b) =>
      b.level - a.level ||
      b.population - a.population ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return eigene[0];
}

/** Ist diese Stadt gerade die Hauptstadt ihres Besitzers? (Goldring in 2D und 3D) */
export function istHauptstadtDesBesitzers(state: GameState, cityId: string): boolean {
  const city = state.cities[cityId];
  if (!city) return false;
  const owner = state.nations[city.ownerId];
  return Boolean(owner && owner.capitalCityId === city.id);
}

/**
 * Laesst eine Stadt den Besitzer wechseln (nach gewonnenem Kampf) und zieht alle Folgen nach:
 * - Hauptstadt verloren: neue Hauptstadt des Verlierers waehlen (Goldring wandert mit).
 * - Bauauftraege (Bau- und Armee-Panel) des alten Besitzers in der Stadt brechen ab.
 * - Truppenauftraege (Angriffe/Zuege), die aus der Stadt kamen, brechen ab.
 * - Eroberungs-Meldung in die Ereignisliste.
 * Die Annexion selbst macht der Aufrufer (core/state.ts), wenn `annexion` true ist.
 */
export function erobereStadt(
  state: GameState,
  cityId: string,
  attackerId: string,
  remainingUnits: UnitCount,
  defenderId: string,
): Eroberung | null {
  const city = state.cities[cityId];
  const attacker = state.nations[attackerId];
  const defender = state.nations[defenderId];
  if (!city || !attacker || !defender || city.ownerId !== defenderId) return null;

  const hauptstadtErobert = defender.capitalCityId === city.id;
  city.ownerId = attackerId;
  city.units = {...remainingUnits};
  // Eroberte Stadt startet mit wenig Vertrauen und normalen Steuern.
  city.vertrauen = VERTRAUEN_EROBERT;
  city.steuer = 'normal';
  const abgebrochen: AuftragsAbbruch[] = [];

  // Bauauftraege des alten Besitzers in dieser Stadt verfallen (Bau- und Armee-Panel).
  const offeneBauten = state.builds.filter((order) => order.cityId === city.id && order.nationId === defenderId);
  if (offeneBauten.length > 0) {
    state.builds = state.builds.filter((order) => !(order.cityId === city.id && order.nationId === defenderId));
    const jeEinheit = new Map<UnitType, number>();
    for (const order of offeneBauten) {
      jeEinheit.set(order.unit, (jeEinheit.get(order.unit) ?? 0) + 1);
    }
    for (const [einheit, anzahl] of jeEinheit) {
      const text = `Bauauftrag in ${city.name} bricht ab: ${anzahl}× ${UNIT_DEFS[einheit].name} geht verloren (Stadt an ${attacker.name} verloren).`;
      pushEvent(state, 'cancelled', text, {actorId: defenderId, targetId: attackerId, cityId: city.id});
      abgebrochen.push({art: 'bau', cityId: city.id, einheit, anzahl, text});
    }
  }

  // Truppenauftraege, die aus der verlorenen Stadt kamen, brechen ab.
  const offeneMissionen = state.missions.filter(
    (mission) => mission.fromCityId === city.id && mission.nationId === defenderId,
  );
  if (offeneMissionen.length > 0) {
    state.missions = state.missions.filter(
      (mission) => !(mission.fromCityId === city.id && mission.nationId === defenderId),
    );
    for (const mission of offeneMissionen) {
      const was = mission.kind === 'attack' ? 'Angriff' : 'Truppenzug';
      const text = `${was} aus ${city.name} bricht ab: ${describeUnits(mission.units)} gehen verloren (Stadt an ${attacker.name} verloren).`;
      pushEvent(state, 'cancelled', text, {actorId: defenderId, targetId: attackerId, cityId: city.id});
      abgebrochen.push({
        art: 'armee',
        cityId: city.id,
        einheit: null,
        anzahl: totalUnits(mission.units),
        text,
      });
    }
  }

  // Hauptstadt: Goldring wandert zur naechsten verbliebenen Stadt des Verlierers.
  let neueHauptstadt: CityState | null = null;
  if (hauptstadtErobert) {
    neueHauptstadt = waehleNeueHauptstadt(state, defenderId);
    if (neueHauptstadt) defender.capitalCityId = neueHauptstadt.id;
  }

  const annexion = defender.active && countNationCities(state, defenderId) === 0;
  const meldung = `${attacker.name} erobert ${city.name}`;
  const ereignisText = `${meldung} von ${defender.name}.`;
  pushEvent(state, 'capture', ereignisText, {actorId: attackerId, targetId: defenderId, cityId: city.id});

  return {
    cityId: city.id,
    cityName: city.name,
    attackerId,
    attackerName: attacker.name,
    defenderId,
    defenderName: defender.name,
    hauptstadtErobert,
    alteHauptstadtId: hauptstadtErobert ? city.id : null,
    neueHauptstadtId: neueHauptstadt ? neueHauptstadt.id : null,
    neueHauptstadtName: neueHauptstadt ? neueHauptstadt.name : null,
    annexion,
    meldung,
    ereignisText,
    abgebrochen,
  };
}

/**
 * Ton fuer eine Eroberung aus Sicht des Spielers:
 * - nicht beteiligt: still (null)
 * - beteiligt und Annexion (letzte Stadt, Krieg endet): Frieden
 * - beteiligt im Kampf: Angriff
 */
export function tonFuerEroberung(
  eroberung: Pick<Eroberung, 'attackerId' | 'defenderId' | 'annexion'>,
  humanNationId: string | null,
): EroberungsTon | null {
  if (!humanNationId) return null;
  const beteiligt = eroberung.attackerId === humanNationId || eroberung.defenderId === humanNationId;
  if (!beteiligt) return null;
  return eroberung.annexion ? 'frieden' : 'angriff';
}

/** Ton zu einem einzelnen Eroberungs-Ereignis (fuer die Ereignisliste, ohne Annexions-Wissen). */
export function tonFuerEroberungsEreignis(event: GameEvent, humanNationId: string | null): EroberungsTon | null {
  if (!humanNationId || event.type !== 'capture') return null;
  const beteiligt = event.actorId === humanNationId || event.targetId === humanNationId;
  return beteiligt ? 'angriff' : null;
}
