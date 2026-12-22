// Armeen auf dem Brett (v4.1): reine Rechenfunktionen ohne DOM und ohne Three.js.
// Je 100 Mann ein Figuren-Paar, hoechstens 6 Paare je Stadt; laufende Bewegungen als
// kleine marschierende Gruppe (2 x 2 Figuren).

/** So viele Mann sind ein Figuren-Paar. */
export const TRUPPEN_JE_PAAR = 100;
/** Hoechstens so viele Paare (12 Figuren) je Stadt. */
export const PAARE_MAX_STADT = 6;
/** So viele Figuren stehen in einem Paar. */
export const FIGUREN_JE_PAAR = 2;
/** So viele Figuren marschieren in einer Bewegungsgruppe. */
export const BEWEGUNG_FIGUREN = 4;
/** Hoehe einer Figur in Metern (8 bis 12 px aus 5 bis 8 m Entfernung, der Blickhoehe auf dem Brett). */
export const FIGUR_HOEHE_M = 0.085;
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

/** Truppenzahl in Klammern fuer das Schild in der Karte, z. B. "(6)"; null bei 0 oder ohne Angabe. */
export function truppenKlammer(truppen: number | undefined | null): string | null {
  if (typeof truppen !== 'number' || !Number.isFinite(truppen) || truppen <= 0) return null;
  return `(${Math.round(truppen)})`;
}
