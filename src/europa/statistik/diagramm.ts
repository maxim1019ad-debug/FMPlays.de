// Europa-Krone – Skalierung fuer das Liniendiagramm (reine Funktion, ohne DOM).
// Rechnet Werte einer Verlaufsreihe in Bildkoordinaten um (x nach Tag, y nach Wert).

export interface DiagrammWert {
  tag: number;
  wert: number;
}

export interface DiagrammOptionen {
  breite: number;
  hoehe: number;
  /** Abstand links/rechts (Standard 8). */
  randX?: number;
  /** Abstand oben/unten (Standard 8). */
  randY?: number;
  /** Fester linker/rechter Rand der x-Achse (z. B. 30-Tage-Fenster). */
  tagMin?: number;
  tagMax?: number;
}

export interface DiagrammPunkt {
  tag: number;
  wert: number;
  x: number;
  y: number;
}

export interface DiagrammSkalierung {
  breite: number;
  hoehe: number;
  /** Kleinster/ groesster Wert auf der y-Achse (bei gleichen Werten erweitert). */
  min: number;
  max: number;
  /** y der unteren und oberen Achse. */
  unten: number;
  oben: number;
  punkte: DiagrammPunkt[];
  /** Linienpfad "M x y L x y ...", leer ohne Punkte. */
  pfad: string;
  /** Geschlossene Flaeche unter der Linie bis zur unteren Achse, leer ohne Punkte. */
  flaeche: string;
}

function runde(wert: number): number {
  return Math.round(wert * 100) / 100;
}

function saubererRahmen(wert: number, standard: number): number {
  if (!Number.isFinite(wert) || wert <= 0) return standard;
  return wert;
}

/**
 * Skaliert die Werte in den Zeichenbereich.
 * - x laeuft gleichmaessig nach Tag (optional festes Fenster tagMin..tagMax).
 * - y laeuft von unten (min) nach oben (max).
 * - Sind alle Werte gleich, wird der Bereich etwas erweitert, damit die Linie in der Mitte liegt.
 */
export function skaliereDiagramm(werte: readonly DiagrammWert[], optionen: DiagrammOptionen): DiagrammSkalierung {
  const breite = Math.max(1, saubererRahmen(optionen.breite, 300));
  const hoehe = Math.max(1, saubererRahmen(optionen.hoehe, 120));
  const randX = Math.min(Math.max(0, optionen.randX ?? 8), breite * 0.4);
  const randY = Math.min(Math.max(0, optionen.randY ?? 8), hoehe * 0.4);
  const links = randX;
  const rechts = breite - randX;
  const oben = randY;
  const unten = hoehe - randY;

  const gueltig = werte.filter((eintrag) => Number.isFinite(eintrag.tag) && Number.isFinite(eintrag.wert));
  if (gueltig.length === 0) {
    return {breite, hoehe, min: 0, max: 1, unten, oben, punkte: [], pfad: '', flaeche: ''};
  }

  const werteListe = gueltig.map((eintrag) => eintrag.wert);
  let min = Math.min(...werteListe);
  let max = Math.max(...werteListe);
  if (min === max) {
    // Gleiche Werte: Bereich erweitern, damit keine Division durch 0 entsteht.
    if (max === 0) {
      min = 0;
      max = 1;
    } else {
      const spanne = Math.max(1, Math.abs(max) * 0.1);
      min = min - spanne;
      max = max + spanne;
    }
  }
  const spanne = max - min;

  const tags = gueltig.map((eintrag) => eintrag.tag);
  const tagMin = Number.isFinite(optionen.tagMin) ? (optionen.tagMin as number) : Math.min(...tags);
  const tagMax = Number.isFinite(optionen.tagMax) ? (optionen.tagMax as number) : Math.max(...tags);
  const tagSpanne = tagMax - tagMin;

  const punkte: DiagrammPunkt[] = gueltig.map((eintrag) => {
    let x: number;
    if (tagSpanne > 0) {
      const anteil = Math.min(1, Math.max(0, (eintrag.tag - tagMin) / tagSpanne));
      x = links + anteil * (rechts - links);
    } else {
      x = (links + rechts) / 2;
    }
    const y = unten - ((eintrag.wert - min) / spanne) * (unten - oben);
    return {
      tag: eintrag.tag,
      wert: eintrag.wert,
      x: runde(x),
      y: runde(Math.min(unten, Math.max(oben, y))),
    };
  });

  const pfad = punkte.map((punkt, index) => `${index === 0 ? 'M' : 'L'} ${punkt.x} ${punkt.y}`).join(' ');
  const erster = punkte[0];
  const letzter = punkte[punkte.length - 1];
  const flaeche = `${pfad} L ${letzter.x} ${runde(unten)} L ${erster.x} ${runde(unten)} Z`;

  return {breite, hoehe, min, max, unten, oben, punkte, pfad, flaeche};
}
