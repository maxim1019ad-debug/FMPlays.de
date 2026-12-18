import * as THREE from 'three';
import { rayBoxes, type WorldBox } from './collision';
import type { DamageTarget } from './targets';

export interface AimAssistConfig {
  /** Grundschalter (Standard true). */
  enabled: boolean;
  /** Touch-Bedienung: stärkere, aber weiterhin sanfte Hilfe. */
  touch: boolean;
  /** Spieler hält die Ziel-Taste. */
  aiming: boolean;
  /** Spieler schießt gerade (Hilfe etwas stärker). */
  firing: boolean;
}

export interface AimAssistResult {
  target: DamageTarget;
  /** Punkt, auf den gezogen wird (Körpermitte des Ziels). */
  point: THREE.Vector3;
  /** 0..1 – wie stark die Schussrichtung zum Ziel gezogen wird. */
  strength: number;
  /** Winkel zwischen Blickrichtung und Ziel in Radiant. */
  angle: number;
  distance: number;
}

const TOUCH_CONE_AIM = 0.2;
const TOUCH_CONE_FIRE = 0.16;
const TOUCH_CONE_IDLE = 0.11;
const MOUSE_CONE_AIM = 0.07;
const MOUSE_CONE_FIRE = 0.055;
const MOUSE_CONE_IDLE = 0.04;

const TOUCH_STRENGTH_AIM = 0.55;
const TOUCH_STRENGTH_FIRE = 0.45;
const TOUCH_STRENGTH_IDLE = 0.26;
const MOUSE_STRENGTH_AIM = 0.22;
const MOUSE_STRENGTH_FIRE = 0.12;
const MOUSE_STRENGTH_IDLE = 0.07;

const TOUCH_RANGE = 55;
const MOUSE_RANGE = 45;

/**
 * Sucht das nächste lebende Ziel innerhalb eines engen Kegels um die Blickrichtung.
 * Wände blockieren die Hilfe (kein Zielen durch Gebäude). Allokationsfrei bis auf das
 * Ergebnisobjekt; die Auswahl bevorzugt kleinen Winkelabstand, dann Nähe.
 */
export function pickAimAssistTarget(
  origin: THREE.Vector3,
  forward: THREE.Vector3,
  targets: readonly DamageTarget[],
  boxes: readonly WorldBox[],
  maxRange: number,
  maxAngle: number,
): AimAssistResult | null {
  let best: DamageTarget | null = null;
  let bestScore = Infinity;
  let bestAngle = 0;
  let bestDistance = 0;
  let bestPoint: THREE.Vector3 | null = null;

  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i]!;
    if (!target.alive) continue;
    const c = target.center;
    const dx = c.x - origin.x;
    const dy = c.y - origin.y;
    const dz = c.z - origin.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.5 || dist > maxRange) continue;
    const inv = 1 / dist;
    const dot = forward.x * dx * inv + forward.y * dy * inv + forward.z * dz * inv;
    if (dot <= 0) continue;
    const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
    if (angle > maxAngle) continue;
    // Wand zwischen Auge und Ziel? Dann keine Hilfe.
    // Nur bis kurz vor die Zieloberfläche prüfen: eine Wand direkt hinter dem Ziel
    // (z. B. NPC mit Rücken zur Wand) darf die Hilfe nicht blockieren.
    const wallT = rayBoxes(origin.x, origin.y, origin.z, dx * inv, dy * inv, dz * inv, boxes, Math.max(0, dist - target.radius - 0.02));
    if (Number.isFinite(wallT)) continue;
    const score = angle + dist * 0.0015;
    if (score < bestScore) {
      bestScore = score;
      best = target;
      bestAngle = angle;
      bestDistance = dist;
      bestPoint = c;
    }
  }

  if (!best || !bestPoint) return null;
  return { target: best, point: bestPoint, strength: 0, angle: bestAngle, distance: bestDistance };
}

/**
 * Berechnet die sanfte Zielhilfe für einen Frame. Touch zieht stärker und in einem
 * breiteren Kegel, Maus nur dezent. Kein Vollauto-Aim: die Stärke bleibt unter 0,6.
 */
export function computeAimAssist(
  origin: THREE.Vector3,
  forward: THREE.Vector3,
  targets: readonly DamageTarget[],
  boxes: readonly WorldBox[],
  config: AimAssistConfig,
): AimAssistResult | null {
  if (!config.enabled) return null;
  const touch = config.touch;
  const maxAngle = touch
    ? config.aiming
      ? TOUCH_CONE_AIM
      : config.firing
        ? TOUCH_CONE_FIRE
        : TOUCH_CONE_IDLE
    : config.aiming
      ? MOUSE_CONE_AIM
      : config.firing
        ? MOUSE_CONE_FIRE
        : MOUSE_CONE_IDLE;
  const maxRange = touch ? TOUCH_RANGE : MOUSE_RANGE;
  const result = pickAimAssistTarget(origin, forward, targets, boxes, maxRange, maxAngle);
  if (!result) return null;

  const base = touch
    ? config.aiming
      ? TOUCH_STRENGTH_AIM
      : config.firing
        ? TOUCH_STRENGTH_FIRE
        : TOUCH_STRENGTH_IDLE
    : config.aiming
      ? MOUSE_STRENGTH_AIM
      : config.firing
        ? MOUSE_STRENGTH_FIRE
        : MOUSE_STRENGTH_IDLE;
  // Am Rand des Kegels schwächer, in der Mitte am stärksten.
  const falloff = 1 - Math.min(1, result.angle / maxAngle);
  const smooth = falloff * falloff * (3 - 2 * falloff);
  result.strength = Math.min(0.6, base * (0.35 + 0.65 * smooth));
  return result;
}

/**
 * Zieht eine Schussrichtung sanft in Richtung Zielpunkt. Die Streuung wird danach
 * weiterhin normal angewendet; Schaden und Reichweite bleiben unverändert.
 */
export function applyAimAssistDirection(
  forward: THREE.Vector3,
  origin: THREE.Vector3,
  point: THREE.Vector3,
  strength: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  out.copy(forward);
  if (strength <= 0) return out;
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  const dz = point.z - origin.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.001) return out;
  const t = Math.max(0, Math.min(0.6, strength));
  out.x += (dx / len - out.x) * t;
  out.y += (dy / len - out.y) * t;
  out.z += (dz / len - out.z) * t;
  const outLen = Math.hypot(out.x, out.y, out.z);
  if (outLen > 0.0001) {
    out.x /= outLen;
    out.y /= outLen;
    out.z /= outLen;
  }
  return out;
}
