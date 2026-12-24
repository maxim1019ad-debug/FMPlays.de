// v5.16: Auswahl der Anzahl-Schilder fuer laufende Truppenbewegungen (reine Rechnung, ohne DOM).
// Wenn viel gleichzeitig passiert, sollen moeglichst viele Schilder lesbar bleiben:
// eigene und grosse Trupps zuerst, Schilder ausserhalb des Bildes und Ueberlappungen werden
// uebersprungen statt alles unlesbar zu machen.

export interface SchilderFlaeche {
  breite: number;
  hoehe: number;
  /** Rand oben/unten, den HUD und Ticker freilassen (Pixel). */
  randOben?: number;
  randUnten?: number;
}

export interface SchildKandidat {
  id: string;
  /** Bildschirmposition des Trupps (Pixel, oben links = 0,0). */
  x: number;
  y: number;
  /** Groesse des Schilds in Pixeln. */
  breitePx: number;
  hoehePx: number;
  /** Groesser = wichtiger (eigene Trupps, grosse Anzahl, neue Bewegung). */
  wichtigkeit: number;
}

export interface SchildPlatz {
  id: string;
  /** Linke obere Ecke des Schilds in Bildschirm-Pixeln. */
  links: number;
  oben: number;
  rechts: number;
  unten: number;
}

/** Hoechstens so viele Bewegungs-Schilder gleichzeitig. */
export const BEWEGUNGS_SCHILDER_MAX = 24;

/** Ueberlappen sich zwei Rechtecke (mit kleinem Abstand)? */
export function rechteckeUeberlappen(a: SchildPlatz, b: SchildPlatz, abstand = 3): boolean {
  return a.links < b.rechts + abstand && a.rechts > b.links - abstand && a.oben < b.unten + abstand && a.unten > b.oben - abstand;
}

/**
 * Waehlt die sichtbaren Schilder: wichtigste zuerst, mittig ueber dem Trupp, nach oben
 * aufsteigend (Unterkante am Trupp). Wer aus dem Bild ragt oder ein schon gesetztes Schild
 * ueberlappt, wird uebersprungen. Gibt die Plaetze in Rangfolge zurueck.
 */
export function waehleBewegungsSchilder(
  kandidaten: readonly SchildKandidat[],
  flaeche: SchilderFlaeche,
  maxAnzahl: number = BEWEGUNGS_SCHILDER_MAX,
): SchildPlatz[] {
  const breite = Math.max(1, Number.isFinite(flaeche.breite) ? flaeche.breite : 1);
  const hoehe = Math.max(1, Number.isFinite(flaeche.hoehe) ? flaeche.hoehe : 1);
  const randOben = Math.max(0, flaeche.randOben ?? 8);
  const randUnten = Math.max(0, flaeche.randUnten ?? 8);
  const grenze = Math.max(0, Math.floor(Number.isFinite(maxAnzahl) ? maxAnzahl : BEWEGUNGS_SCHILDER_MAX));
  const sortiert = kandidaten
    .filter((k) => Number.isFinite(k.x) && Number.isFinite(k.y) && k.breitePx > 0 && k.hoehePx > 0)
    .slice()
    .sort((a, b) => b.wichtigkeit - a.wichtigkeit || a.id.localeCompare(b.id));
  const plaetze: SchildPlatz[] = [];
  for (const k of sortiert) {
    if (plaetze.length >= grenze) break;
    const links = k.x - k.breitePx / 2;
    const rechts = k.x + k.breitePx / 2;
    const unten = k.y - 2;
    const oben = unten - k.hoehePx;
    if (links < 2 || rechts > breite - 2 || oben < randOben || unten > hoehe - randUnten) continue;
    const platz: SchildPlatz = {id: k.id, links, oben, rechts, unten};
    if (plaetze.some((p) => rechteckeUeberlappen(p, platz))) continue;
    plaetze.push(platz);
  }
  return plaetze;
}
