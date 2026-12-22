// Trägheit (Auslaufen) fürs Verschieben der 2D-Karte von "Europa-Krone".
// Reine Rechenfunktionen (ohne DOM): Tempo aus den letzten Finger-/Mausbewegungen
// schätzen und das Auslaufen Bild für Bild verkleinern.

export interface BewegungProbe {
  x: number;
  y: number;
  /** Zeitpunkt in ms (z. B. performance.now()). */
  t: number;
}

export interface Tempo {
  /** Pixel pro Millisekunde. */
  vx: number;
  vy: number;
}

export interface TraegheitSchritt {
  vx: number;
  vy: number;
  /** Verschiebung in Bildschirm-Pixeln für diesen Schritt. */
  dx: number;
  dy: number;
  /** true, solange die Karte noch weiterläuft. */
  aktiv: boolean;
}

/** Ab diesem Tempo (px/ms) gilt die Bewegung als ausgelaufen. */
export const TRAEGHEIT_MIN_TEMPO = 0.025;
/** Abklingrate pro Millisekunde (exponentiell). */
export const TRAEGHEIT_ABKLINGEN = 0.0052;
/** Nur Bewegungen der letzten 90 ms zählen für das Tempo. */
export const TRAEGHEIT_FENSTER_MS = 90;

/** Tempo aus den letzten Bewegungsproben (nur Proben im Zeitfenster, max. 90 ms alt). */
export function tempoAusProben(proben: readonly BewegungProbe[], fensterMs = TRAEGHEIT_FENSTER_MS): Tempo {
  if (proben.length < 2) return {vx: 0, vy: 0};
  const letzte = proben[proben.length - 1];
  let erste = letzte;
  for (let i = proben.length - 2; i >= 0; i--) {
    if (letzte.t - proben[i].t > fensterMs) break;
    erste = proben[i];
  }
  const dt = letzte.t - erste.t;
  if (dt <= 0) return {vx: 0, vy: 0};
  return {vx: (letzte.x - erste.x) / dt, vy: (letzte.y - erste.y) / dt};
}

/**
 * Ein Bild des Auslaufens: Tempo klingt exponentiell ab, die Verschiebung ist das
 * Mittel aus alter und neuer Geschwindigkeit mal Zeit. Zu langsame Bewegung stoppt.
 */
export function schrittTraegheit(
  tempo: Tempo,
  dtMs: number,
  abklingen = TRAEGHEIT_ABKLINGEN,
  minTempo = TRAEGHEIT_MIN_TEMPO,
): TraegheitSchritt {
  const dt = Math.min(50, Math.max(0, dtMs));
  if (dt === 0) return {vx: tempo.vx, vy: tempo.vy, dx: 0, dy: 0, aktiv: Math.hypot(tempo.vx, tempo.vy) >= minTempo};
  const faktor = Math.exp(-abklingen * dt);
  const vx = tempo.vx * faktor;
  const vy = tempo.vy * faktor;
  const dx = ((tempo.vx + vx) / 2) * dt;
  const dy = ((tempo.vy + vy) / 2) * dt;
  return {vx, vy, dx, dy, aktiv: Math.hypot(vx, vy) >= minTempo};
}
