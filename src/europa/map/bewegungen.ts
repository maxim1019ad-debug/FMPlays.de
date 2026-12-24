// Strecken laufender Truppenbewegungen fuer die 2D-Karte und die 3D-Welt.
// Reine Rechenfunktionen (ohne DOM): Umrechnung uebernehmen die Aufrufer je Ansicht.
import type {BewegungEintrag} from '../game/bewegungen';
import type {UnitType} from '../core/types';
import {UNIT_TYPES} from '../core/balance';

export interface BewegungsStadt {
  lon: number;
  lat: number;
}

export interface BewegungsStrecke {
  id: string;
  missionId: string;
  eigen: boolean;
  farbe: string;
  /** Startstadt (Laenge/Breite). */
  von: {lon: number; lat: number};
  /** Zielstadt (Laenge/Breite). */
  nach: {lon: number; lat: number};
  /** Punkt auf der Linie aus den Resttagen (ohne Timer, nur Rechnung). */
  punkt: {lon: number; lat: number};
  /** Ankunft in mehr als 1 Tag: gestrichelt zeichnen. */
  gestrichelt: boolean;
  /** Zurueckgelegter Anteil 0..1 aus den Resttagen (Stand am Spieltag). */
  fortschritt: number;
  /** v5.15: Gesamtzahl der unterwegs befindlichen Einheiten (fuer das Anzahl-Schild). */
  anzahl: number;
  /** v5.16: Haupt-Einheitenart (bei gemischten Truppen der groesste Anteil) und alle Arten. */
  einheit: UnitType | null;
  einheiten: {unit: UnitType; anzahl: number}[];
  /** Verbleibende Spieltage und gesamte Fahrtdauer (v4.2: fuer die stetige Bewegung). */
  resttage: number;
  gesamtTage: number;
  startTag: number;
}

/**
 * Baut aus der Bewegungsliste und den Stadtkoordinaten die Strecken.
 * Eintraege ohne beide Staedte werden uebersprungen.
 */
export function baueBewegungsStrecken(
  eintraege: readonly BewegungEintrag[],
  staedte: Readonly<Record<string, BewegungsStadt>>,
): BewegungsStrecke[] {
  const strecken: BewegungsStrecke[] = [];
  for (const e of eintraege) {
    const von = staedte[e.vonCityId];
    const nach = staedte[e.zielCityId];
    if (!von || !nach) continue;
    const f = Math.max(0, Math.min(1, e.fortschritt));
    const einheiten: {unit: UnitType; anzahl: number}[] = [];
    const quelle = Array.isArray(e.einheiten) ? e.einheiten : [];
    for (const art of UNIT_TYPES) {
      const anzahl = quelle.find((x) => x.unit === art)?.anzahl ?? 0;
      if (anzahl > 0) einheiten.push({unit: art, anzahl});
    }
    let einheit: UnitType | null = e.einheit ?? (einheiten[0]?.unit ?? null);
    if (einheiten.length > 0) {
      let haupt = einheiten[0];
      for (const x of einheiten) if (x.anzahl > haupt.anzahl) haupt = x;
      einheit = haupt.unit;
    }
    strecken.push({
      id: e.id,
      missionId: e.missionId,
      eigen: e.eigen,
      farbe: e.farbe,
      von: {lon: von.lon, lat: von.lat},
      nach: {lon: nach.lon, lat: nach.lat},
      punkt: {lon: von.lon + (nach.lon - von.lon) * f, lat: von.lat + (nach.lat - von.lat) * f},
      gestrichelt: e.resttage > 1,
      fortschritt: f,
      anzahl: Math.max(0, Math.round(e.anzahl)),
      einheit,
      einheiten,
      resttage: e.resttage,
      gesamtTage: e.gesamtTage,
      startTag: e.startTag,
    });
  }
  return strecken;
}
