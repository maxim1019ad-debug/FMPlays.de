// Reine Rechen-Helfer fuer laufende Truppenbewegungen (ohne DOM).
// Liest nur state.missions; Militaer-Regeln bleiben in militaer.ts und actions/truppen.ts.
import type {GameState, Mission, UnitType} from '../core/types';
import {UNIT_DEFS, UNIT_TYPES, addUnits, totalUnits} from '../core/balance';
import {pushEvent} from '../core/types';

export interface BewegungEinheitAnzeige {
  unit: UnitType;
  name: string;
  anzahl: number;
}

export interface BewegungEintrag {
  /** Missions-Id (eindeutig je Bewegung). */
  id: string;
  missionId: string;
  nationId: string;
  nationName: string;
  farbe: string;
  art: Mission['kind'];
  vonCityId: string;
  vonName: string;
  zielCityId: string;
  zielName: string;
  /** Gesamtzahl der unterwegs befindlichen Einheiten. */
  anzahl: number;
  /** Haupt-Einheitentyp (bei gemischten Truppen der groesste Anteil). */
  einheit: UnitType | null;
  /** Anzeigename: Einheitenart oder "Einheiten" bei gemischten Truppen. */
  einheitName: string;
  einheiten: BewegungEinheitAnzeige[];
  /** true = gehoert der eigenen Nation (nicht abbrechbar, wenn fremd). */
  eigen: boolean;
  /** Tag der Ankunft (aktueller Tag + Resttage). */
  ankunftstag: number;
  /** Verbleibende Spieltage bis zur Ankunft. */
  resttage: number;
  gesamtTage: number;
  /** Tag, an dem die Bewegung gestartet ist. */
  startTag: number;
  /** Zurueckgelegter Anteil 0..1 (fuer den Punkt auf der Linie). */
  fortschritt: number;
  /** Nur eigene Bewegungen mit Resttagen > 0 lassen sich zurueckholen. */
  abbrechbar: boolean;
  /** Fertiger Listentext, z. B. "3 Infanterie Berlin -> Hamburg, an Tag 2, noch 1 Tag". */
  text: string;
}

function tageText(resttage: number): string {
  return `${resttage} ${resttage === 1 ? 'Tag' : 'Tage'}`;
}

function standardNationId(state: GameState): string | null {
  const human = Object.values(state.players).find((player) => player.kind === 'human');
  if (human) return human.nationId;
  return state.playerNation['p-human'] ?? null;
}

function bewegungsText(
  anzahl: number,
  einheitName: string,
  einheiten: readonly BewegungEinheitAnzeige[],
  vonName: string,
  zielName: string,
  ankunftstag: number,
  resttage: number,
): string {
  const truppen =
    einheiten.length === 1
      ? `${anzahl} ${einheitName}`
      : `${anzahl} Einheiten (${einheiten.map((e) => `${e.anzahl} ${e.name}`).join(', ')})`;
  return `${truppen} ${vonName} -> ${zielName}, an Tag ${ankunftstag}, noch ${tageText(resttage)}`;
}

/**
 * Alle laufenden Truppenbewegungen (Verschiebungen und Angriffe) mit eigenen zuerst.
 * Eigene Nation = uebergebene nationId, sonst der menschliche Spieler.
 */
export function bewegungenLage(state: GameState, nationId?: string | null): BewegungEintrag[] {
  const eigeneId = nationId ?? standardNationId(state);
  const result: BewegungEintrag[] = [];
  for (const mission of state.missions) {
    const von = state.cities[mission.fromCityId];
    const ziel = state.cities[mission.toCityId];
    const nation = state.nations[mission.nationId];
    const resttage = Math.max(0, Math.floor(mission.ticksLeft));
    const gesamtTage = Math.max(1, Math.floor(mission.totalTicks));
    // Anzeige-Tag wie in der Kopfzeile (Tag 1 = tick 0) plus Resttage.
    const ankunftstag = state.tick + 1 + resttage;
    const startTag = state.tick - Math.max(0, gesamtTage - resttage);
    const fortschritt = Math.max(0, Math.min(1, (gesamtTage - resttage) / gesamtTage));

    const einheiten: BewegungEinheitAnzeige[] = [];
    for (const unit of UNIT_TYPES) {
      const anzahl = mission.units[unit] ?? 0;
      if (anzahl > 0) einheiten.push({unit, name: UNIT_DEFS[unit].name, anzahl});
    }
    const anzahl = totalUnits(mission.units);
    let haupt = einheiten.length > 0 ? einheiten[0] : null;
    for (const e of einheiten) {
      if (haupt === null || e.anzahl > haupt.anzahl) haupt = e;
    }
    const einheit = haupt ? haupt.unit : null;
    const einheitName = einheiten.length === 1 ? haupt!.name : 'Einheiten';
    const vonName = von ? von.name : mission.fromCityId;
    const zielName = ziel ? ziel.name : mission.toCityId;
    const eigen = mission.nationId === eigeneId;

    result.push({
      id: mission.id,
      missionId: mission.id,
      nationId: mission.nationId,
      nationName: nation ? nation.name : mission.nationId,
      farbe: nation ? nation.color : '#f8fafc',
      art: mission.kind,
      vonCityId: mission.fromCityId,
      vonName,
      zielCityId: mission.toCityId,
      zielName,
      anzahl,
      einheit,
      einheitName,
      einheiten,
      eigen,
      ankunftstag,
      resttage,
      gesamtTage,
      startTag,
      fortschritt,
      abbrechbar: eigen && resttage > 0,
      text: bewegungsText(anzahl, einheitName, einheiten, vonName, zielName, ankunftstag, resttage),
    });
  }
  // Eigene zuerst, danach naeherer Ankunftstag, dann Id (deterministisch).
  result.sort((a, b) => {
    if (a.eigen !== b.eigen) return a.eigen ? -1 : 1;
    if (a.ankunftstag !== b.ankunftstag) return a.ankunftstag - b.ankunftstag;
    return a.id.localeCompare(b.id);
  });
  return result;
}

export interface BewegungsAbbruch {
  ok: boolean;
  reason?: string;
}

/**
 * Holt eine eigene, noch laufende Bewegung zurueck: Truppen landen wieder in der Startstadt,
 * der Eintrag verschwindet. Fremde oder abgelaufene Bewegungen werden verweigert.
 */
export function bewegungAbbrechen(state: GameState, nationId: string, missionId: string): BewegungsAbbruch {
  const mission = state.missions.find((m) => m.id === missionId);
  if (!mission) {
    return {ok: false, reason: 'Diese Bewegung gibt es nicht mehr.'};
  }
  if (mission.nationId !== nationId) {
    return {ok: false, reason: 'Nur eigene Bewegungen können zurückgeholt werden.'};
  }
  if (mission.ticksLeft <= 0) {
    return {ok: false, reason: 'Die Bewegung ist bereits angekommen.'};
  }
  const fromCity = state.cities[mission.fromCityId];
  if (!fromCity || fromCity.ownerId !== nationId) {
    return {ok: false, reason: 'Die Startstadt gehört nicht mehr dir.'};
  }
  state.missions = state.missions.filter((m) => m.id !== missionId);
  // Belagerung der Startstadt: zurueckgeholte Truppen verstaerken die Verteidiger.
  const belagerung = state.battles.find((battle) => battle.cityId === fromCity.id && battle.defenderId === nationId);
  addUnits(belagerung ? belagerung.defenderUnits : fromCity.units, mission.units);
  const nation = state.nations[nationId];
  pushEvent(
    state,
    'cancelled',
    `${nation ? nation.name : nationId}: Truppen aus ${fromCity.name} zurückgeholt.`,
    {actorId: nationId, cityId: fromCity.id},
  );
  return {ok: true};
}
