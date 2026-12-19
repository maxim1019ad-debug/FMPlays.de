/**
 * Reine Zusatz-Logik für neue Fahrzeugarten (ohne Three/DOM, testbar):
 * - Fahrrad-Trittausdauer (verbraucht beim Treten, erholt beim Rollen)
 * - Zweirad-Schräglage in Kurven
 * - Auflieger-Kinematik für den Sattelzug (Kuppeln/Abkuppeln)
 */

export interface PedalState {
  /** 0..1 Tritt-Ausdauer. */
  stamina: number;
  /** true, wenn leer getreten wurde und erst wieder erholt werden muss. */
  exhausted: boolean;
}

export const PEDAL_STAMINA_MAX = 1;
/** Verbrauch pro Sekunde bei Vollgas. */
export const PEDAL_DRAIN_PER_SEC = 0.055;
/** Erholung pro Sekunde, wenn nicht getreten wird. */
export const PEDAL_REGEN_PER_SEC = 0.075;
/** Ab dieser Erholung darf wieder getreten werden. */
export const PEDAL_RECOVER_THRESHOLD = 0.3;

export interface PedalStepResult {
  /** true, wenn in diesem Schritt effektiv getreten wird. */
  pedaling: boolean;
  /** Faktor 0..1 auf das Gas (0 = kein Antrieb, z. B. wenn Ausdauer leer). */
  powerScale: number;
  /** true, wenn die Ausdauer in diesem Schritt gerade leer wurde. */
  justExhausted: boolean;
}

/** Ein Physikschritt für die Fahrrad-Ausdauer. Verändert `state` direkt. */
export function stepPedalStamina(state: PedalState, dt: number, throttle: number): PedalStepResult {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const wantPedal = Number.isFinite(throttle) ? Math.max(0, Math.min(1, throttle)) : 0;
  let justExhausted = false;

  if (state.exhausted) {
    state.stamina = Math.min(PEDAL_STAMINA_MAX, state.stamina + PEDAL_REGEN_PER_SEC * safeDt);
    if (state.stamina >= PEDAL_RECOVER_THRESHOLD) state.exhausted = false;
    return { pedaling: false, powerScale: 0, justExhausted: false };
  }

  if (wantPedal > 0.05) {
    state.stamina = Math.max(0, state.stamina - PEDAL_DRAIN_PER_SEC * wantPedal * safeDt);
    if (state.stamina <= 0) {
      state.exhausted = true;
      justExhausted = true;
      return { pedaling: false, powerScale: 0, justExhausted };
    }
    return { pedaling: true, powerScale: wantPedal, justExhausted };
  }

  state.stamina = Math.min(PEDAL_STAMINA_MAX, state.stamina + PEDAL_REGEN_PER_SEC * safeDt);
  return { pedaling: false, powerScale: 0, justExhausted };
}

/**
 * Schräglage eines Zweirads in Radiant (negativ = nach rechts geneigt, passend zu rotation.z).
 * Bei Stillstand steht das Rad aufrecht, mit mehr Tempo legt es sich weiter in die Kurve.
 */
export function twoWheelerLean(steer: number, speed: number, maxLean: number, speedRef = 7): number {
  const s = Number.isFinite(steer) ? Math.max(-1, Math.min(1, steer / 0.58)) : 0;
  const v = Number.isFinite(speed) ? Math.max(0, speed) : 0;
  const speedFactor = Math.min(1, v / Math.max(0.1, speedRef));
  const lean = -s * maxLean * speedFactor;
  return lean === 0 ? 0 : lean;
}

export interface TrailerPose {
  x: number;
  z: number;
  heading: number;
}

/**
 * Kinematik eines Aufliegers: Der Auflieger richtet sich zur Sattelkupplung (Hitch) aus
 * und bleibt mit seinem Mittelpunkt im Abstand `halfLength` dahinter.
 */
export function stepTrailerPose(trailer: TrailerPose, hitchX: number, hitchZ: number, halfLength: number): void {
  const dx = hitchX - trailer.x;
  const dz = hitchZ - trailer.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001 || !Number.isFinite(dist)) return;
  trailer.heading = Math.atan2(dx, dz);
  trailer.x = hitchX - Math.sin(trailer.heading) * halfLength;
  trailer.z = hitchZ - Math.cos(trailer.heading) * halfLength;
}

/** Maximaler Abstand Sattelkupplung → Auflieger-Mitte zum Ankuppeln (Meter). */
export const COUPLE_RANGE = 13;

export function canCoupleTrailer(trailer: TrailerPose, hitchX: number, hitchZ: number): boolean {
  return Math.hypot(hitchX - trailer.x, hitchZ - trailer.z) <= COUPLE_RANGE;
}

/** Sattelzug: Auflieger bleibt beim Abkuppeln stehen (nur Kinematik, wenn gekuppelt). */
export function trailerFollows(hitchCoupled: boolean): boolean {
  return hitchCoupled;
}

/* ------------------------------------------------------------------ Fahrrad (Bunny-Hop) */

/** Senkrechter Absprung beim Bunny-Hop in m/s. */
export const BUNNY_HOP_VY = 4.4;
/** Schwerkraft beim Bunny-Hop in m/s². */
export const BUNNY_HOP_GRAVITY = 15;
/** Maximale Hop-Höhe (m) für Anzeige/Tests. */
export const BUNNY_HOP_MAX_HEIGHT = (BUNNY_HOP_VY * BUNNY_HOP_VY) / (2 * BUNNY_HOP_GRAVITY);

/* ------------------------------------------------------------------ Radlader-Schaufel */

/** Hebe-/Senkgeschwindigkeit der Schaufel (0..1 pro Sekunde, stufenlos). */
export const BUCKET_SPEED = 0.55;
/** Ab dieser Hubhöhe (0..1) nimmt die Schaufel Autos und Kisten auf. */
export const BUCKET_GRAB_MIN_LIFT = 0.12;
/** Maximales Fahrzeuggewicht, das der Radlader anheben kann (kg). */
export const BUCKET_MAX_CAR_MASS = 3000;
export const BUCKET_GRAB_RADIUS = 3.2;

/** Stufenloser Schaufel-Hub: halten hebt, loslassen senkt (weich begrenzt). */
export function stepBucketLift(lift: number, dt: number, hold: boolean): number {
  const safeLift = Number.isFinite(lift) ? Math.min(1, Math.max(0, lift)) : 0;
  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.05, dt) : 0;
  const dir = hold ? 1 : -1;
  return Math.min(1, Math.max(0, safeLift + dir * BUCKET_SPEED * safeDt));
}

/** Kann die Schaufel bei dieser Höhe und Nähe ein Objekt aufnehmen? */
export function canScoopObject(lift: number, distance: number, mass: number, maxMass = BUCKET_MAX_CAR_MASS): boolean {
  return lift >= BUCKET_GRAB_MIN_LIFT && distance <= BUCKET_GRAB_RADIUS && mass <= maxMass;
}

/** Tragepunkt der Schaufel in Weltkoordinaten (vor dem Radlader, mit Hubhöhe). */
export function bucketCarryPoint(
  x: number,
  z: number,
  heading: number,
  halfLength: number,
  lift: number,
): { x: number; z: number; y: number; heading: number } {
  const reach = halfLength + 1.5;
  const h = Math.min(1, Math.max(0, lift));
  return {
    x: x + Math.sin(heading) * reach,
    z: z + Math.cos(heading) * reach,
    y: 0.35 + h * 2.1,
    heading,
  };
}

/* ------------------------------------------------------------------ Schwere Nutzfahrzeuge */

/** LKW/Bus/Radlader mit hoher Masse fährt leichte Deko (Zäune, Schilder, Tonnen) ohne Tempo-Verlust um. */
export function canSmashLightProps(spec: { mass: number; category?: string }): boolean {
  if (spec.mass < 6000) return false;
  return spec.category === 'truck' || spec.category === 'bus' || spec.category === 'construction';
}

/** Bus nimmt Fußgänger auf, wenn er langsam steht und die Türen offen sind. */
export function canBoardPassengers(spec: { category?: string; seats?: number; doorCount?: number }, speed: number, doorsOpen: boolean): boolean {
  if (spec.category !== 'bus' || !spec.doorCount || (spec.seats ?? 0) <= 0) return false;
  return doorsOpen && Math.abs(speed) <= 1.5;
}
