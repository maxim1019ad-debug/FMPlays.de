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
