// Strecken laufender Truppenbewegungen fuer die 2D-Karte und die 3D-Welt.
// Reine Rechenfunktionen (ohne DOM): Umrechnung uebernehmen die Aufrufer je Ansicht.
// v6.5: Landwege (Pfad nur ueber Land) statt Luftlinie, wenn ein Weg vorhanden ist.
import type {BewegungEintrag} from '../game/bewegungen';
import type {UnitType} from '../core/types';
import {UNIT_TYPES} from '../core/balance';
import {METER_PRO_LAENGE, WELT_SKALA} from '../world/welt';

export interface BewegungsStadt {
  lon: number;
  lat: number;
}

export interface BewegungsPunkt {
  lon: number;
  lat: number;
}

export interface BewegungsStrecke {
  id: string;
  missionId: string;
  eigen: boolean;
  farbe: string;
  /** Startstadt (Laenge/Breite). */
  von: BewegungsPunkt;
  /** Zielstadt (Laenge/Breite). */
  nach: BewegungsPunkt;
  /** v6.5: Landweg (Stuetzpunkte von Start bis Ziel) oder nicht gesetzt = Luftlinie. */
  pfad?: BewegungsPunkt[];
  /** Punkt auf der Strecke aus den Resttagen (ohne Timer, nur Rechnung). */
  punkt: BewegungsPunkt;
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
 * v6.5: Punkt auf der Strecke zum Anteil f (0..1). Mit Landweg (pfad) wird entlang der
 * Stuetzpunkte gelaufen (Laengen in Metern), sonst gerade von Start nach Ziel.
 */
export function punktAufWeg(
  von: BewegungsPunkt,
  nach: BewegungsPunkt,
  pfad: readonly BewegungsPunkt[] | null | undefined,
  f: number,
): BewegungsPunkt {
  const t = Math.max(0, Math.min(1, Number.isFinite(f) ? f : 0));
  if (!pfad || pfad.length < 2) {
    return {lon: von.lon + (nach.lon - von.lon) * t, lat: von.lat + (nach.lat - von.lat) * t};
  }
  const laengen: number[] = [];
  let gesamt = 0;
  for (let i = 1; i < pfad.length; i++) {
    const dx = (pfad[i].lon - pfad[i - 1].lon) * METER_PRO_LAENGE;
    const dz = (pfad[i].lat - pfad[i - 1].lat) * WELT_SKALA;
    const l = Math.hypot(dx, dz);
    laengen.push(l);
    gesamt += l;
  }
  if (gesamt <= 0) return {lon: pfad[0].lon, lat: pfad[0].lat};
  let rest = t * gesamt;
  for (let i = 0; i < laengen.length; i++) {
    if (rest <= laengen[i] || i === laengen.length - 1) {
      const u = laengen[i] > 0 ? Math.max(0, Math.min(1, rest / laengen[i])) : 0;
      return {
        lon: pfad[i].lon + (pfad[i + 1].lon - pfad[i].lon) * u,
        lat: pfad[i].lat + (pfad[i + 1].lat - pfad[i].lat) * u,
      };
    }
    rest -= laengen[i];
  }
  return {lon: pfad[pfad.length - 1].lon, lat: pfad[pfad.length - 1].lat};
}

/**
 * Baut aus der Bewegungsliste und den Stadtkoordinaten die Strecken.
 * Eintraege ohne beide Staedte werden uebersprungen.
 * v6.5: `wege` liefert je Bewegung (Schluessel "vonStadt>zielStadt") einen Landweg.
 */
export function baueBewegungsStrecken(
  eintraege: readonly BewegungEintrag[],
  staedte: Readonly<Record<string, BewegungsStadt>>,
  wege?: Readonly<Record<string, readonly BewegungsPunkt[] | null | undefined>>,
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
    const roh = wege ? wege[`${e.vonCityId}>${e.zielCityId}`] : undefined;
    const pfad = roh && roh.length >= 2 ? roh.map((p) => ({lon: p.lon, lat: p.lat})) : undefined;
    strecken.push({
      id: e.id,
      missionId: e.missionId,
      eigen: e.eigen,
      farbe: e.farbe,
      von: {lon: von.lon, lat: von.lat},
      nach: {lon: nach.lon, lat: nach.lat},
      ...(pfad ? {pfad} : {}),
      punkt: punktAufWeg(von, nach, pfad, f),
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
