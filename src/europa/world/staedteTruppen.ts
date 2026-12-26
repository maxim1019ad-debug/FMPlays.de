// Armeen auf dem Brett (v4.1, v4.2): reine Rechenfunktionen ohne DOM und ohne Three.js.
// Je 100 Mann ein Figuren-Paar, hoechstens 6 Paare je Stadt; laufende Bewegungen als
// kleine marschierende Gruppe (2 x 2 Figuren), die stetig auf der Linie weitergeht.
// v5.16: Truppenarten sind unterscheidbar (Infanterie, Panzer, Artillerie, Flugzeug, Schlachtschiff),
// Flugzeuge fliegen immer oben, grosse Zahlen werden kompakt und lesbar dargestellt.
import {UNIT_DEFS} from '../core/balance';
import type {UnitCount, UnitType} from '../core/types';

/** Alle Truppenarten in fester Reihenfolge. */
export const EINHEIT_ARTEN: readonly UnitType[] = ['infantry', 'tank', 'artillery', 'aircraft', 'battleship'];

/** v5.16: Flughoehe der Flugzeuge ueber dem Boden (Meter). Flugzeuge sinken nie auf den Boden. */
export const FLUG_HOEHE_M = 1.9;

/** v5.16: Groessenfaktor je Truppenart (auf FIGUR_HOEHE_M angewendet), damit die Arten verschieden wirken. */
export const EINHEIT_SKALIERUNG: Readonly<Record<UnitType, number>> = {
  infantry: 1,
  tank: 1.35,
  artillery: 1.35,
  aircraft: 1.9,
  battleship: 1.5,
};

/** So viele Mann sind ein Figuren-Paar. */
export const TRUPPEN_JE_PAAR = 100;
/** Hoechstens so viele Paare (12 Figuren) je Stadt. */
export const PAARE_MAX_STADT = 6;
/** So viele Figuren stehen in einem Paar. */
export const FIGUREN_JE_PAAR = 2;
/** So viele Figuren marschieren in einer Bewegungsgruppe. */
export const BEWEGUNG_FIGUREN = 4;
/** Hoehe einer Figur in Metern (v4.2: 12 bis 16 px aus 6 bis 7,5 m Entfernung, der Blickhoehe auf dem Brett). */
export const FIGUR_HOEHE_M = 0.125;
/** Heller Rand um jede Figur (Inverted Hull): etwas breiter und nur wenig hoeher als die Figur. */
export const FIGUR_RAND_BREITE = 1.38;
export const FIGUR_RAND_HOEHE = 1.1;
/** Ab diesem Abstand (Meter) werden die Figuren durch ein billiges Farbklecks-Band ersetzt (Laufmodus). */
export const FIGUR_LOD_NAH_M = 40;
/** Farbklecks-Band je Stadt (flaches Viereck, Meter) und sein Versatz nach Sueden. */
export const FIGUR_BAND_BREITE = 1.0;
export const FIGUR_BAND_TIEFE = 0.34;
export const FIGUR_BAND_Z_M = 0.8;
/** Fusshoehe der Figuren: auf dem Stadtscheibchen (Oberkante 0,16 m) bzw. knapp ueber dem Brett. */
export const FIGUR_BODEN_Y = 0.17;
/** Abstand der zwei Figuren eines Paares (Meter). */
export const PAAR_ABSTAND_M = 0.075;
/** Abstand der Paare nebeneinander / hintereinander (Meter). */
export const PAAR_SPALTE_M = 0.36;
export const PAAR_ZEILE_M = 0.34;
/** Erste Reihe steht so weit suedlich (in +z) der Stadtmitte. */
export const PAAR_REIHE_Z_M = 0.62;
/** Abstand der Figuren in der marschierenden Gruppe (Meter). */
export const BEWEGUNG_ABSTAND_M = 0.11;

/**
 * Figuren-Paare einer Stadt: je 100 Mann (Truppenstaerke) ein Paar, hoechstens 6 Paare.
 * Die Mann-Zahl kommt aus der Einheitentabelle (1 Infanterie = 1000 Mann usw.).
 */
export function figurenPaare(maenner: number): number {
  if (!Number.isFinite(maenner) || maenner < TRUPPEN_JE_PAAR) return 0;
  return Math.min(PAARE_MAX_STADT, Math.floor(maenner / TRUPPEN_JE_PAAR));
}

export interface FigurVersatz {
  dx: number;
  dz: number;
}

/**
 * Versatz der Figuren einer Stadt in der Bodenebene (Meter): Paare in bis zu 2 Reihen
 * zu 3 Paaren auf der Suedseite der Stadtmitte. Deterministisch, je Paar zwei Figuren.
 */
export function stadtFigurenVersatz(paare: number): FigurVersatz[] {
  const anzahl = Math.max(0, Math.min(PAARE_MAX_STADT, Math.floor(Number.isFinite(paare) ? paare : 0)));
  if (anzahl === 0) return [];
  const spalten = Math.min(3, anzahl);
  const aus: FigurVersatz[] = [];
  for (let p = 0; p < anzahl; p++) {
    const reihe = Math.floor(p / 3);
    const spalte = p % 3;
    const cx = (spalte - (spalten - 1) / 2) * PAAR_SPALTE_M;
    const cz = PAAR_REIHE_Z_M + reihe * PAAR_ZEILE_M;
    aus.push({dx: cx - PAAR_ABSTAND_M, dz: cz});
    aus.push({dx: cx + PAAR_ABSTAND_M, dz: cz});
  }
  return aus;
}

/** Versatz der marschierenden Gruppe (2 x 2 Figuren) um den Punkt auf der Linie (Meter). */
export function bewegungGruppenVersatz(): FigurVersatz[] {
  const a = BEWEGUNG_ABSTAND_M;
  return [
    {dx: -a, dz: -a},
    {dx: a, dz: -a},
    {dx: -a, dz: a},
    {dx: a, dz: a},
  ];
}

/**
 * Figurfarbe aus der Landesfarbe: dunkle Farben werden aufgehellt, helle leicht abgedunkelt,
 * damit die Figuren auf dem Scheibchen in derselben Landesfarbe sichtbar bleiben.
 */
export function figurenFarbe(farbe: string | null | undefined): string {
  const hex = typeof farbe === 'string' && /^#[0-9a-f]{6}$/i.test(farbe) ? farbe : '#f5f7fa';
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const ziel = lum < 0.55 ? 1 : 0.18;
  const t = lum < 0.55 ? 0.45 : 0.3;
  const mix = (c: number): number => Math.round(Math.min(1, Math.max(0, c + (ziel - c) * t)) * 255);
  const h = (n: number): string => n.toString(16).padStart(2, '0');
  return `#${h(mix(r))}${h(mix(g))}${h(mix(b))}`;
}

/**
 * Figuren oder Farbklecks-Band? Im Laufmodus nur bis FIGUR_LOD_NAH_M als Figuren,
 * weiter weg (und in der Karte) das billige Band. In der Karte ist beides aus.
 */
export function figurenNah(karteAktiv: boolean, abstand: number): boolean {
  return !karteAktiv && Number.isFinite(abstand) && abstand <= FIGUR_LOD_NAH_M;
}

/**
 * Stetiger Fortschritt 0..1 einer laufenden Bewegung aus den Resttagen (game/bewegungen.ts)
 * und dem Anteil des laufenden Spieltags (0 = Tag beginnt, 1 = Tag ist um; ein Tag = 75 s).
 * Bei Resttag 0 oder Anteil 1 ist der Fortschritt 1 (Ankunft am Ziel).
 */
export function bewegungsFortschritt(resttage: number, gesamtTage: number, tagesAnteil: number): number {
  const gesamt = Math.max(1, Number.isFinite(gesamtTage) ? gesamtTage : 1);
  const rest = Number.isFinite(resttage) ? Math.max(0, resttage) : 0;
  const anteil = Number.isFinite(tagesAnteil) ? Math.max(0, Math.min(1, tagesAnteil)) : 0;
  return Math.max(0, Math.min(1, (gesamt - rest + anteil) / gesamt));
}

/** v5.16: Kurzer Name der Truppenart fuer kompakte Schilder. */
export function einheitKurz(art: UnitType): string {
  switch (art) {
    case 'infantry':
      return 'Inf';
    case 'tank':
      return 'Panzer';
    case 'artillery':
      return 'Art';
    case 'aircraft':
      return 'Flug';
    case 'battleship':
      return 'Schiff';
    default:
      return 'Truppe';
  }
}

/** v5.16: Voller Name der Truppenart (deutsch). */
export function einheitName(art: UnitType): string {
  return UNIT_DEFS[art]?.name ?? 'Truppe';
}

/** v5.16: Hoehe einer Figur ueber dem Boden: Flugzeuge fliegen immer oben, der Rest steht auf dem Boden. */
export function figurHoeheUeberBoden(art: UnitType, kartenAktiv = false): number {
  if (art !== 'aircraft') return 0;
  // In der Kartenansicht bleiben Flugzeuge sichtbar ueber dem Boden (etwas tiefer, damit sie im Bild bleiben).
  return kartenAktiv ? FLUG_HOEHE_M * 0.6 : FLUG_HOEHE_M;
}

/** v5.16: Skalierung einer Figur (FIGUR_HOEHE_M mal Artenfaktor). */
export function figurSkalierung(art: UnitType): number {
  return FIGUR_HOEHE_M * (EINHEIT_SKALIERUNG[art] ?? 1);
}

/**
 * v5.16: Grosse Zahlen kompakt und lesbar: 950 -> "950", 1200 -> "1,2k", 50.000 -> "50k",
 * 1.250.000 -> "1,3M", 2.000.000.000 -> "2Mrd".
 */
export function kompakteZahl(wert: number): string {
  if (typeof wert !== 'number' || !Number.isFinite(wert)) return '0';
  const n = Math.max(0, Math.round(wert));
  if (n < 1000) return String(n);
  const glatt = (v: number): string => {
    const r = Math.round(v * 10) / 10;
    return Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ',');
  };
  if (n < 10_000) return `${glatt(n / 1000)}k`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}k`;
  if (n < 10_000_000) return `${glatt(n / 1_000_000)}M`;
  if (n < 1_000_000_000) return `${Math.round(n / 1_000_000)}M`;
  return `${glatt(n / 1_000_000_000)}Mrd`;
}

/**
 * v5.16: Verteilt die Figurplaetze einer Stadt auf die vorhandenen Truppenarten.
 * Jede vorhandene Art bekommt mindestens eine Figur (wenn Plaetze reichen), der Rest wird
 * nach Anzahl aufgeteilt (groesste Reste, deterministisch). Ohne Angaben: alles Infanterie.
 */
export function verteileFiguren(einheiten: UnitCount | null | undefined, anzahl: number): UnitType[] {
  const plaetze = Math.max(0, Math.floor(Number.isFinite(anzahl) ? anzahl : 0));
  if (plaetze === 0) return [];
  const vorhanden = EINHEIT_ARTEN.map((art) => ({art, anzahl: Math.max(0, Number(einheiten?.[art] ?? 0) || 0)}))
    .filter((e) => e.anzahl > 0)
    .sort((a, b) => b.anzahl - a.anzahl || EINHEIT_ARTEN.indexOf(a.art) - EINHEIT_ARTEN.indexOf(b.art));
  if (vorhanden.length === 0) return new Array<UnitType>(plaetze).fill('infantry');
  if (plaetze <= vorhanden.length) {
    return vorhanden
      .slice(0, plaetze)
      .map((e) => e.art)
      .sort((a, b) => EINHEIT_ARTEN.indexOf(a) - EINHEIT_ARTEN.indexOf(b));
  }
  const aus: UnitType[] = vorhanden.map((e) => e.art);
  const rest = plaetze - vorhanden.length;
  const summe = vorhanden.reduce((s, e) => s + e.anzahl, 0);
  const zusatz = vorhanden.map((e) => ({art: e.art, genau: (rest * e.anzahl) / summe, ganz: Math.floor((rest * e.anzahl) / summe)}));
  let verteilt = zusatz.reduce((s, e) => s + e.ganz, 0);
  for (const e of zusatz) {
    for (let i = 0; i < e.ganz; i++) aus.push(e.art);
  }
  // Groesste Reste zuerst, bei Gleichstand feste Reihenfolge (deterministisch).
  const reihenfolge = zusatz
    .map((e, i) => ({art: e.art, restWert: e.genau - e.ganz, i}))
    .sort((a, b) => b.restWert - a.restWert || a.i - b.i);
  for (let i = 0; verteilt < rest && i < reihenfolge.length * 4; i++) {
    aus.push(reihenfolge[i % reihenfolge.length].art);
    verteilt += 1;
  }
  // Feste Reihenfolge der Arten, damit die Aufstellung ruhig aussieht.
  const rang = (art: UnitType): number => EINHEIT_ARTEN.indexOf(art);
  return aus.map((art, i) => ({art, i})).sort((a, b) => rang(a.art) - rang(b.art) || a.i - b.i).map((e) => e.art);
}

/** v7.5: So viele Figuren hat ein Trupp-Symbol je Stadt hoechstens (eine kleine Gruppe). */
export const TRUPP_GRUPPE_MAX = 3;

/** v7.5: Ein Trupp-Symbol je Stadt: hoechstens 3 Figuren als eine Gruppe statt vieler Paare. */
export function truppFiguren(einheiten: UnitCount | null | undefined, vorhanden: boolean): UnitType[] {
  if (!vorhanden) return [];
  let arten = 0;
  for (const art of EINHEIT_ARTEN) {
    if ((einheiten?.[art] ?? 0) > 0) arten += 1;
  }
  const anzahl = Math.max(1, Math.min(TRUPP_GRUPPE_MAX, arten));
  return verteileFiguren(einheiten, anzahl);
}

/** v7.5: Versatz der kompakten Trupp-Gruppe (1 bis 3 Figuren) eng an der Stadt.
 *  Eine Figur steht mittig, zwei nebeneinander, drei als kleines Dreieck. */
export function truppGruppeVersatz(anzahl: number): FigurVersatz[] {
  const n = Math.max(0, Math.min(TRUPP_GRUPPE_MAX, Math.floor(Number.isFinite(anzahl) ? anzahl : 0)));
  const z = PAAR_REIHE_Z_M;
  if (n === 0) return [];
  if (n === 1) return [{dx: 0, dz: z}];
  if (n === 2) return [{dx: -PAAR_ABSTAND_M, dz: z}, {dx: PAAR_ABSTAND_M, dz: z}];
  return [
    {dx: -PAAR_ABSTAND_M * 1.6, dz: z},
    {dx: PAAR_ABSTAND_M * 1.6, dz: z},
    {dx: 0, dz: z + PAAR_ABSTAND_M * 1.3},
  ];
}

/** Truppenzahl in Klammern fuer das Schild in der Karte, z. B. "(6)" oder "(50k)"; null bei 0 oder ohne Angabe. */
export function truppenKlammer(truppen: number | undefined | null): string | null {
  if (typeof truppen !== 'number' || !Number.isFinite(truppen) || truppen <= 0) return null;
  return `(${kompakteZahl(truppen)})`;
}
