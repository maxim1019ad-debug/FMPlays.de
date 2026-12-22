// Bewegung für die 3D-Laufwelt von "Europa-Krone". Reine Rechenfunktionen (ohne DOM):
// Tempo, Anfahren, Abbremsen, Drehen, Sprung. Die Kollision macht der Rapier-Charakter-Controller
// in `physik.ts`.

/** Laufgeschwindigkeit in m/s (Spec 5,0 bis 5,6). */
export const LAUF_TEMPO = 5.4;
/** Zeit bis zum vollen Tempo in s (Spec 0,15 bis 0,20). */
export const START_ZEIT = 0.18;
/** Zeit vom vollen Tempo bis zum Stand in s (Spec 0,3 bis 0,4). */
export const STOPP_ZEIT = 0.35;
/** Anfahren in m/s². */
export const BESCHLEUNIGUNG = LAUF_TEMPO / START_ZEIT;
/** Abbremsen in m/s². */
export const ABBREMSUNG = LAUF_TEMPO / STOPP_ZEIT;
/** Drehtempo der Figur in rad/s (Spec 10). */
export const DREH_TEMPO = 10;
/** Schwerkraft in m/s². */
export const SCHWERKRAFT = 24;
/** Sprunghöhe in Metern (niedrig, die Figur bleibt nah am Boden). */
export const SPRUNG_HOEHE = 1.1;
/** Radius der Figur (Kapsel) in Metern. */
export const FIGUR_RADIUS = 0.35;
/** Höhe der Figur in Metern. */
export const FIGUR_HOEHE = 1.8;
/** Halbe Höhe des Zylinderteils der Kapsel: Figur = 2 * (HALB + RADIUS). */
export const KAPSEL_HALBHOEHE = (FIGUR_HOEHE - 2 * FIGUR_RADIUS) / 2;
/** Höhe, die die Figur automatisch hochsteigt (Spec 0,30 m). */
export const STUFEN_HOEHE = 0.30;
/** Größte Steigung, die die Figur hochläuft (Spec 45 Grad). */
export const HAENGE_GRAD = 45;

/** Absprunggeschwindigkeit für eine Sprunghöhe h bei Schwerkraft g. */
export function sprungGeschwindigkeit(hoehe = SPRUNG_HOEHE, g = SCHWERKRAFT): number {
  return Math.sqrt(2 * g * Math.max(0, hoehe));
}

/** Maximal erreichte Sprunghöhe (zur Kontrolle/Test). */
export function maximaleSprunghoehe(startGeschwindigkeit: number, g = SCHWERKRAFT): number {
  if (g <= 0) return Infinity;
  return (startGeschwindigkeit * startGeschwindigkeit) / (2 * g);
}

export interface EingabeVektor {
  /** -1 zurück bis +1 vorwärts (relativ zur Kamera). */
  vor: number;
  /** -1 links bis +1 rechts (relativ zur Kamera). */
  rechts: number;
}

/** Bewegungsrichtung in der XZ-Ebene relativ zur Kamera (yaw). */
export function richtungAusEingabe(eingabe: EingabeVektor, yaw: number): {x: number; z: number; laenge: number} {
  let vor = clamp(eingabe.vor, -1, 1);
  let rechts = clamp(eingabe.rechts, -1, 1);
  const laenge = Math.hypot(vor, rechts);
  if (laenge > 1) {
    vor /= laenge;
    rechts /= laenge;
  }
  // Kamera schaut bei yaw=0 nach Norden (-z); vorwärts = (-sin(yaw), -cos(yaw)), rechts = (cos(yaw), -sin(yaw)).
  const vx = -Math.sin(yaw) * vor + Math.cos(yaw) * rechts;
  const vz = -Math.cos(yaw) * vor - Math.sin(yaw) * rechts;
  return {x: vx, z: vz, laenge: Math.min(1, laenge)};
}

export interface Geschwindigkeit {
  x: number;
  z: number;
}

/**
 * Beschleunigt oder bremst die waagerechte Geschwindigkeit zum Ziel:
 * Anfahren mit BESCHLEUNIGUNG (voller Speed in 0,18 s), Bremsen mit ABBREMSUNG (Stand in 0,35 s).
 */
export function beschleunigeGeschwindigkeit(
  vel: Geschwindigkeit,
  ziel: Geschwindigkeit,
  dt: number,
  tempoFaktor = 1,
): Geschwindigkeit {
  const dtS = clamp(dt, 0, 0.05);
  const dx = ziel.x - vel.x;
  const dz = ziel.z - vel.z;
  const abstand = Math.hypot(dx, dz);
  if (abstand < 1e-6) return {x: ziel.x, z: ziel.z};
  const tempoIst = Math.hypot(vel.x, vel.z);
  const tempoZiel = Math.hypot(ziel.x, ziel.z);
  // Gleiche Richtung und schneller werden: anfahren. Sonst (loslassen oder Richtung wechseln): abbremsen.
  const gleicheRichtung = vel.x * ziel.x + vel.z * ziel.z >= 0;
  const rate = tempoZiel >= tempoIst && gleicheRichtung ? BESCHLEUNIGUNG : ABBREMSUNG;
  const schritt = rate * dtS * clamp(tempoFaktor, 0.05, 1);
  if (abstand <= schritt) return {x: ziel.x, z: ziel.z};
  const f = schritt / abstand;
  return {x: vel.x + dx * f, z: vel.z + dz * f};
}

/** Dreht die Blickrichtung mit höchstens DREH_TEMPO (10 rad/s) zum Ziel. */
export function naechsterBlickYaw(aktuell: number, ziel: number, dt: number): number {
  let diff = ziel - aktuell;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const maxSchritt = DREH_TEMPO * Math.max(0, dt);
  if (Math.abs(diff) <= maxSchritt) return ziel;
  return aktuell + Math.sign(diff) * maxSchritt;
}

export function clamp(wert: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, wert));
}
