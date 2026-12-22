// Kartenansicht "Karte" der 3D-Welt von "Europa-Krone" (v4.0): die ganze Karte von oben
// als Brett, ohne Figur, feste Kamera, nur Ziehen (Pan) und Zwei-Finger-Zoom zwischen
// "ganz raus" und "halb nah". Reine Rechenfunktionen (ohne DOM).

/** Blickwinkel der Kartenansicht (Grad, senkrecht von oben). */
export const KARTE_FOV = 50;
/** Zoomstufen: 1 = ganze Karte im Bild, 2,4 = etwa halb nah. */
export const KARTE_ZOOM_MIN = 1;
export const KARTE_ZOOM_MAX = 2.4;
/** Rand um die Karte im Bild (6 %). */
export const KARTE_RAND = 1.06;

export function begrenzeKartenZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return KARTE_ZOOM_MIN;
  return Math.min(KARTE_ZOOM_MAX, Math.max(KARTE_ZOOM_MIN, zoom));
}

/** Sichtbare Größe (Meter) in der Kartenansicht bei gegebener Kamerahöhe. */
export function kartenSichtGroesse(
  breite: number,
  hoehe: number,
  kameraHoehe: number,
  fov: number = KARTE_FOV,
): {breite: number; tiefe: number} {
  const tan = Math.tan((fov * Math.PI) / 360);
  const tiefe = 2 * tan * Math.max(0.1, kameraHoehe);
  return {breite: tiefe * (Math.max(1, breite) / Math.max(1, hoehe)), tiefe};
}

/**
 * Kamerahöhe über dem Brett, damit bei Zoom 1 die ganze Karte (plus Rand) ins Bild passt
 * und bei höherem Zoom genau der Zoomfaktor näher herangeht.
 */
export function kartenKameraHoehe(
  breite: number,
  hoehe: number,
  kartenBreite: number,
  kartenTiefe: number,
  zoom: number,
  fov: number = KARTE_FOV,
  rand: number = KARTE_RAND,
): number {
  const tan = Math.tan((fov * Math.PI) / 360);
  const seitenverhaeltnis = Math.max(1, breite) / Math.max(1, hoehe);
  const nachTiefe = (kartenTiefe * rand * 0.5) / tan;
  const nachBreite = (kartenBreite * rand * 0.5) / (tan * seitenverhaeltnis);
  return Math.max(nachTiefe, nachBreite) / begrenzeKartenZoom(zoom);
}

/** Hält den Kartenmittelpunkt so, dass das Brett nicht aus dem Bild wandert. */
export function begrenzeKartenMitte(
  x: number,
  z: number,
  sichtBreite: number,
  sichtTiefe: number,
  halbBreite: number,
  halbTiefe: number,
): {x: number; z: number} {
  const spielraumX = Math.max(0, halbBreite - sichtBreite / 2);
  const spielraumZ = Math.max(0, halbTiefe - sichtTiefe / 2);
  const sx = Number.isFinite(x) ? Math.max(-spielraumX, Math.min(spielraumX, x)) : 0;
  const sz = Number.isFinite(z) ? Math.max(-spielraumZ, Math.min(spielraumZ, z)) : 0;
  return {x: sx + 0, z: sz + 0};
}
