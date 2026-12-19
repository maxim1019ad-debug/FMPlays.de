import * as THREE from 'three';
import type { WeaponId } from '../core/events';
import { pickAimAssistTarget } from './aimAssist';
import type { WorldBox } from './collision';
import { WEAPONS, isGun } from './playerConfig';
import type { DamageTarget } from './targets';

/**
 * Reine Drive-by-Regeln (ohne Three-Szene/DOM, testbar):
 * - Welche Waffen sind aus dem Fahrzeug erlaubt (Pistole, Revolver, SMG, PDW)?
 * - Welche Fahrzeuge erlauben Drive-by (Autos, Pickups, LKW, Busse, Baustelle)?
 * - Zielauswahl (Auto-Ziel) und Schadensfaktor.
 * Schrotflinte, Scharfschützengewehr, Wurfwaffen und Nahkampf sind nicht erlaubt.
 */
export const DRIVE_BY_WEAPONS: readonly WeaponId[] = ['pistol', 'revolver', 'smg', 'pdw'];

/** Schadensfaktor aus dem Fahrzeug (etwas ungenauer als zu Fuß). */
export const DRIVE_BY_DAMAGE_MULTIPLIER = 0.85;
/** Maximale Reichweite des Auto-Ziels im Fahrzeug. */
export const DRIVE_BY_TARGET_RANGE = 32;
/** Halber Öffnungswinkel (Radiant) um die Fahrtrichtung für das Auto-Ziel. */
export const DRIVE_BY_TARGET_HALF_ANGLE = 1.9;
/** Zusätzliche Streuung in Grad je m/s Eigengeschwindigkeit. */
export const DRIVE_BY_SPEED_SPREAD = 0.02;

/** Kategorien der Fahrzeugspezifikation, die Drive-by erlauben. */
export const DRIVE_BY_VEHICLE_CATEGORIES: readonly string[] = ['car', 'pickup', 'truck', 'bus', 'construction', 'undefined'];

export function canDriveByWeapon(weaponId: WeaponId): boolean {
  return DRIVE_BY_WEAPONS.includes(weaponId) && isGun(weaponId);
}

/**
 * Fahrzeugkategorie → Drive-by erlaubt?
 * Standardkategorie (`undefined`/`null`) gilt als Auto. Motorrad, Fahrrad, Anhänger, Zug,
 * Boote und Fluggeräte sind ausgeschlossen.
 */
export function canDriveByVehicle(category: string | null | undefined): boolean {
  if (category === undefined || category === null) return true;
  if (category === 'bike' || category === 'bicycle' || category === 'trailer' || category === 'train') return false;
  if (category === 'boat' || category === 'aircraft' || category === 'heli' || category === 'plane') return false;
  return DRIVE_BY_VEHICLE_CATEGORIES.includes(category);
}

/** Nächste erlaubte, besessene Drive-by-Waffe (zyklisch), oder null. */
export function nextDriveByWeapon(owned: readonly WeaponId[], current: WeaponId): WeaponId | null {
  const allowed = DRIVE_BY_WEAPONS.filter((id) => owned.includes(id));
  if (allowed.length === 0) return null;
  const index = allowed.indexOf(current);
  if (index < 0) return allowed[0]!;
  return allowed[(index + 1) % allowed.length]!;
}

/** Erste erlaubte Drive-by-Waffe (für Auto-Ausrüstung oder Hinweise), oder null. */
export function firstDriveByWeapon(owned: readonly WeaponId[]): WeaponId | null {
  for (const id of DRIVE_BY_WEAPONS) {
    if (owned.includes(id)) return id;
  }
  return null;
}

/** Streuung in Radiant für einen Drive-by-Schuss (Basiswaffe + Tempo). */
export function driveBySpreadAngle(weaponId: WeaponId, vmSpeed: number, aiming: boolean): number {
  const def = WEAPONS[weaponId];
  const baseDeg = aiming ? def.spreadAim : def.spreadHip;
  const speed = Number.isFinite(vmSpeed) ? Math.max(0, vmSpeed) : 0;
  return ((baseDeg + speed * DRIVE_BY_SPEED_SPREAD) * Math.PI) / 180;
}

/**
 * Auto-Ziel für Drive-by: nächstes lebendes Ziel im weiten Kegel um die Fahrtrichtung.
 * Wände blockieren. Gibt null zurück, wenn kein Ziel in Reichweite ist.
 */
export function pickDriveByTarget(
  origin: THREE.Vector3,
  forward: THREE.Vector3,
  targets: readonly DamageTarget[],
  boxes: readonly WorldBox[],
  maxRange = DRIVE_BY_TARGET_RANGE,
  halfAngle = DRIVE_BY_TARGET_HALF_ANGLE,
): { target: DamageTarget; point: THREE.Vector3; angle: number; distance: number } | null {
  const hit = pickAimAssistTarget(origin, forward, targets, boxes, maxRange, halfAngle);
  if (!hit) return null;
  return { target: hit.target, point: hit.point, angle: hit.angle, distance: hit.distance };
}

/** Zielpunkt aus Fahrzeugpose/Mündung (reine Rechnung, testbar): normalisiert oder null. */
export function driveByAimDirection(
  from: { x: number; y: number; z: number },
  point: { x: number; y: number; z: number } | null,
  forward: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  if (point) {
    const dx = point.x - from.x;
    const dy = point.y - from.y;
    const dz = point.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len > 0.001) return { x: dx / len, y: dy / len, z: dz / len };
  }
  const len = Math.hypot(forward.x, forward.y, forward.z) || 1;
  return { x: forward.x / len, y: forward.y / len, z: forward.z / len };
}
