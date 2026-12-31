/**
 * Reifenmodell Pacejka-lite, Radlasten und Federung für Vollgas v0.5.
 * Reine Funktionen ohne Three.js, damit sie in Tests und Sim gleich laufen.
 */

export interface TireConfig {
  /** Haftbeiwert (Start 1,35). */
  mu: number;
  /** Steifigkeitsfaktor längs (12 bis 18) und quer (10 bis 15). */
  bLong: number;
  bLat: number;
  /** Formfaktor längs/quer (1,3 bis 1,9). */
  cLong: number;
  cLat: number;
  /** Krümmung, etwa 1,0. */
  e: number;
}

export const TIRE_START: TireConfig = {
  mu: 1.35,
  bLong: 16,
  bLat: 12,
  cLong: 1.6,
  cLat: 1.5,
  e: 1.0,
};

/** Vorgaben aus der Recherche: Federweg 0,12 m, Dämpfung 0,6 (Verhältnis), Anti-Roll 0,6. */
export const SUSPENSION = {
  travel: 0.12,
  damping: 0.6,
  antiRoll: 0.6,
  /** Eigenfrequenz der Karosserie in rad/s (kurz und straff, nicht schaukelig). */
  omegaRoll: 11,
  omegaPitch: 10,
} as const;

export const GRAVITY = 9.81;

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));

/**
 * Pacejka-lite: F = D * sin(C * atan(B*s - E*(B*s - atan(B*s)))).
 * D = mu * Radlast. Ungerade Funktion: negatives Rutschen ergibt negative Kraft.
 * Für s >= 0 steigt die Kraft, sättigt und bleibt immer >= 0.
 */
export function pacejka(slip: number, D: number, B: number, C: number, E: number): number {
  if (!Number.isFinite(slip) || !Number.isFinite(D) || D <= 0) return 0;
  const s = Math.abs(slip);
  const x = B * s;
  const shape = x - E * (x - Math.atan(x));
  const force = D * Math.sin(C * Math.atan(shape));
  // sin(C*atan(...)) kann bei großem C und riesigem Schlupf nie negativ werden,
  // weil C <= 1,9 < 2 ist (C*atan < C*pi/2 < pi). Sicherheitshalber deckeln.
  const mag = clamp(force, 0, D);
  return slip >= 0 ? mag : -mag;
}

export interface AxleLoads {
  /** Radlast vorn in Newton. */
  front: number;
  /** Radlast hinten in Newton. */
  rear: number;
  total: number;
}

/** Ruhende Radlasten aus der Gewichtsverteilung. frontShare = Anteil auf der Vorderachse (0..1). */
export function staticLoads(mass: number, frontShare: number): AxleLoads {
  const total = mass * GRAVITY;
  const share = clamp(frontShare, 0.2, 0.8);
  return { front: total * share, rear: total * (1 - share), total };
}

/**
 * Radlasten mit Lastverlagerung: aLong > 0 (Beschleunigen) entlastet vorn,
 * aLong < 0 (Bremsen) belastet vorn. Keine Achse fällt unter 12 % des Gewichts.
 */
export function axleLoads(
  mass: number,
  frontShare: number,
  cgHeight: number,
  wheelBase: number,
  aLong: number,
): AxleLoads {
  const total = mass * GRAVITY;
  const base = staticLoads(mass, frontShare);
  const accel = Number.isFinite(aLong) ? clamp(aLong, -30, 30) : 0;
  const transfer = (mass * accel * cgHeight) / Math.max(wheelBase, 0.5);
  const min = total * 0.12;
  const front = clamp(base.front - transfer, min, total - min);
  return { front, rear: total - front, total };
}

/** Baut die Radlast nur aus Beschleunigung und Gewicht (ohne optionale Extras). */
export function cornerLoad(load: AxleLoads, mu: number, side: 'front' | 'rear'): number {
  return load[side] * mu;
}

export interface SpringResult {
  value: number;
  velocity: number;
}

/**
 * Feder-Dämpfer-Schritt für Wanken oder Nicken.
 * value/velocity werden halb-implizit integriert (stabil bei 1/60 s).
 */
export function springStep(
  value: number,
  velocity: number,
  target: number,
  dt: number,
  omega: number,
  damping: number,
): SpringResult {
  const step = clamp(dt, 0, 0.05);
  const accel = omega * omega * (target - value) - 2 * damping * omega * velocity;
  const nextVel = velocity + accel * step;
  return { value: value + nextVel * step, velocity: nextVel };
}
