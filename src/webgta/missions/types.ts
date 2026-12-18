/**
 * Web-GTA-Missionen: reine Daten und Typen (ohne Three/DOM, dadurch testbar).
 * Fiktive Namen und Texte auf Deutsch.
 */

export type MissionId = 'race' | 'escape' | 'delivery' | 'shadow' | 'heist';
export type MissionKind = MissionId;
/** Zustand einer Mission: offen, aktiv, geschafft, fehlgeschlagen. */
export type MissionState = 'open' | 'active' | 'completed' | 'failed';

export type MissionFailReason =
  | 'timeout'
  | 'vehicle_destroyed'
  | 'vehicle_damaged'
  | 'package_destroyed'
  | 'escaped'
  | 'busted'
  | 'wasted';

export const MISSION_FAIL_TEXTS: Readonly<Record<MissionFailReason, string>> = {
  timeout: 'Zeit abgelaufen',
  vehicle_destroyed: 'Fahrzeug zerstört',
  vehicle_damaged: 'Fahrzeug zu stark beschädigt',
  package_destroyed: 'Paket zerstört',
  escaped: 'Ziel entwischt',
  busted: 'Verhaftet',
  wasted: 'Ausgeschieden',
};

export interface MissionCheckpointDef {
  x: number;
  z: number;
  /** Trigger-Radius in Metern. */
  radius: number;
  label: string;
  /** Letztes Ziel (Zielankunft) – nur zur Anzeige. */
  finish?: boolean;
}

export interface MissionStartDef {
  x: number;
  z: number;
  yaw: number;
  /** Trigger-Radius in Metern (Standard 6). */
  radius: number;
  label: string;
}

export interface MissionDef {
  id: MissionId;
  kind: MissionKind;
  title: string;
  tagline: string;
  description: string;
  /** Kurzer Auftrag für das HUD beim Start. */
  briefing: string;
  start: MissionStartDef;
  checkpoints: readonly MissionCheckpointDef[];
  timeLimitSec: number;
  /** Grundbelohnung (Rennen: Platz 1, Flucht: fest, Lieferung: Maximalwert). */
  reward: number;
}

export const MISSION_START_RADIUS = 6;
export const RACE_OPPONENT_COUNT = 4;
export const RACE_FIELD_SIZE = RACE_OPPONENT_COUNT + 1;
export const RACE_REWARDS: readonly number[] = [800, 650, 500];
export const ESCAPE_REWARD = 650;
// Lieferung dauert ~50–60 s (Kurzstrecke) → 300–500 $ statt bis 600 $, damit die Belohnung
// zur Dauer passt (Rennen/Flucht sind deutlich länger).
export const DELIVERY_MIN_REWARD = 300;
export const DELIVERY_MAX_REWARD = 500;
/** Auto-HP (Anteil), unter dem die Lieferung scheitert. */
export const DELIVERY_MIN_VEHICLE_HEALTH_FRAC = 0.3;
/** Paketzustand startet bei 100 und sinkt bei Unfällen. */
export const PACKAGE_START_CONDITION = 100;
// 0,85 statt 1,1: ein normaler Unfall kostet ~17 % statt ~22 % Paketzustand – mit
// Verkehrskollisionen jetzt spürbar, aber nicht sofort frustrierend.
export const PACKAGE_CRASH_FACTOR = 0.85;
/** Fahndungshitze beim Start der Flucht (3 Sterne ab 45). */
export const ESCAPE_START_HEAT = 48;
/** Zusätzliche Abkühlung im Tarnort (Hitze-Punkte pro Sekunde). */
// Tarnort kühlt deutlich schneller als freie Fahrt (dort 2,0/s): 3 Sterne (48 Hitze) sind
// nach dem Erreichen in ~2 s abgebaut, damit die 180-s-Fluchtmission sicher machbar bleibt.
export const ESCAPE_HIDEOUT_COOL_RATE = 6;
/** Beim Erreichen des Tarnorts sinkt die Hitze sofort auf höchstens diesen Wert (1 Stern). */
export const ESCAPE_HIDEOUT_HEAT_CAP = 12;

/* ------------------------------------------------------------------ Schattenfahrt (Verfolgung) */

export const SHADOW_REWARD = 700;
export const SHADOW_TIME_LIMIT_SEC = 140;
/** Ab diesem Abstand gilt der Spieler als zu weit weg vom Zielwagen. */
export const SHADOW_LEASH_DIST = 35;
/** So lange darf der Abstand > 35 m sein, bevor „Ziel entwischt“ auslöst. */
export const SHADOW_FAR_GRACE_SEC = 6;
/** Am Zielort: so nah muss der Spieler am gestoppten Zielwagen sein … */
export const SHADOW_FINISH_RADIUS = 8;
/** … und so lange dort bleiben, bis die Verfolgung gilt. */
export const SHADOW_HOLD_SEC = 3;
export const SHADOW_TARGET_SPEC_ID = 'neonVan';
export const SHADOW_TARGET_COLOR = 0x1c2330;
/** Zielwagen startet auf der Amselgasse (z = -240) östlich des Startmarkers. */
export const SHADOW_TARGET_START_X = -146;
export const SHADOW_TARGET_START_Z = -240;
export const SHADOW_TARGET_START_YAW = Math.PI / 2;
/** Mittleres Tempo des Zielwagens (ca. 43 km/h) → ~80 s für die ~950-m-Route. */
export const SHADOW_TARGET_SPEED = 12;
/** Erster Straßenknoten der Zielroute (Route startet dort, nicht rückwärts am Start). */
export const SHADOW_ROUTE_FROM_X = -80;
export const SHADOW_ROUTE_FROM_Z = -240;
/** Zielort des Zielwagens (Lagunenallee / Lagunenstraße in der Lagunenbucht). */
export const SHADOW_DEST_X = 240;
export const SHADOW_DEST_Z = 320;

/* ------------------------------------------------------------------ Heisse Ware (Autoklau) */

export const HEIST_REWARD = 750;
export const HEIST_TIME_LIMIT_SEC = 120;
/** Seltener Vipera RS in auffälligem Neongrün. */
export const HEIST_CAR_SPEC_ID = 'viperaRS';
export const HEIST_CAR_COLOR = 0x7dff3a;
export const HEIST_CAR_X = -240;
export const HEIST_CAR_Z = 512;
export const HEIST_CAR_YAW = 0;
/** Start der Fahndung beim Einsteigen: 2 Sterne (Schwelle 25). */
export const HEIST_START_HEAT = 28;
export const HEIST_GARAGE_X = 160;
export const HEIST_GARAGE_Z = 400;
export const HEIST_GARAGE_RADIUS = 8;

export const MISSION_DEFS: Readonly<Record<MissionId, MissionDef>> = {
  race: {
    id: 'race',
    kind: 'race',
    title: 'Küstenjagd',
    tagline: 'Illegales Straßenrennen',
    description:
      'Start am Parkplatz an der Lagunenbucht. Acht Checkpoints quer durch Strand, Ringautobahn, Palmenhain, Neon Heights und Eisenkai. Komme vor den vier Gegnern am Hafenkai an.',
    briefing: 'Rennen gestartet – 8 Checkpoints bis zum Hafenkai. Platz 1–3 bringt Preisgeld!',
    // Start auf dem südlichen Parkplatzteil nahe der Gartenstraße (x = 240), damit Fahrer
    // und Gegner direkt auf die Straße kommen statt quer über den Parkplatz zu wenden.
    start: { x: 220, z: 462, yaw: Math.PI / 2, radius: MISSION_START_RADIUS, label: 'Parkplatz Lagunenbucht' },
    checkpoints: [
      { x: 320, z: 400, radius: 9, label: 'Lagunenallee' },
      { x: 480, z: 480, radius: 9, label: 'Südallee' },
      { x: 560, z: 240, radius: 9, label: 'Ringautobahn Ost' },
      { x: 560, z: -160, radius: 9, label: 'Ringautobahn Nord' },
      { x: 320, z: -320, radius: 9, label: 'Palmenhain' },
      { x: 0, z: -160, radius: 9, label: 'Neon Heights' },
      { x: -320, z: 160, radius: 9, label: 'Eisenkai' },
      { x: -320, z: 480, radius: 10, label: 'Hafenkai – Ziel', finish: true },
    ],
    // ~3,1 km Strecke; ein normaler Fahrer braucht mit Kurven, Ampeln und Verkehr ~155–165 s.
    // 200 s = ca. 25 % Luft (vorher 170 s → Timer war zu knapp, Gegner kamen fast gleichzeitig).
    timeLimitSec: 200,
    reward: RACE_REWARDS[0]!,
  },
  escape: {
    id: 'escape',
    kind: 'escape',
    title: 'Schmutzige Fracht',
    tagline: 'Flucht vor der Fahndung',
    description:
      'Bei der Übergabe am Hafenkai Eisenkai läuft die Polizei auf. Die Fahndung startet mit drei Sternen. Fliehe zum Tarnort bei Aurora Park und bleibe dort, bis die Fahndung vollständig abgeklungen ist.',
    briefing: 'Fahndung! Fahre zum Tarnort bei Aurora Park und schüttle die Polizei ab.',
    start: { x: -240, z: 604, yaw: Math.PI, radius: MISSION_START_RADIUS, label: 'Hafenkai Eisenkai' },
    checkpoints: [{ x: 280, z: -280, radius: 11, label: 'Tarnort Aurora Park', finish: true }],
    timeLimitSec: 180,
    reward: ESCAPE_REWARD,
  },
  delivery: {
    id: 'delivery',
    kind: 'delivery',
    title: 'Nachtkurier',
    tagline: 'Paket durch die Nacht',
    description:
      'Bringe ein zerbrechliches Paket von Neon Heights über Eisenkai und die Lagunenbucht zum Grand Lagoon Hotel. Jeder Unfall setzt dem Paket zu, und das Auto darf nicht unter 30 % Zustand fallen. Riskante Fahrweise kann die Polizei auf den Plan rufen.',
    briefing: 'Paket ausliefern – Zustand 100 %. Vorsichtig fahren, die Uhr läuft!',
    start: { x: -160, z: -80, yaw: 0, radius: MISSION_START_RADIUS, label: 'Kurierstand Neon Heights' },
    checkpoints: [
      { x: -160, z: 240, radius: 9, label: 'Eisenkai' },
      { x: 160, z: 320, radius: 9, label: 'Lagunenallee' },
      // Ziel liegt auf der Lagunenallee (z = 320) direkt vor dem Hotel – der alte Punkt
      // (280, 280) lag mitten im Hotel-Gebäude und war mit Kollision nicht erreichbar.
      { x: 280, z: 320, radius: 11, label: 'Grand Lagoon Hotel – Ziel', finish: true },
    ],
    // Testfahrt mit normalem Tempo (~65 km/h): ~47–55 s für ~0,85 km. 75 s = ca. 30 % Luft
    // (vorher 125 s → Timer war mehr als doppelt so lang wie nötig).
    timeLimitSec: 75,
    reward: DELIVERY_MAX_REWARD,
  },
  shadow: {
    id: 'shadow',
    kind: 'shadow',
    title: 'Schattenfahrt',
    tagline: 'Verdächtiger Wagen',
    description:
      'Ein dunkler Van fährt in Neon Heights los. Bleibe mit deinem Auto dran (nicht weiter als 35 m weg), sonst entwischt er. Am Zielort in der Lagunenbucht hält er an – halte dich 3 Sekunden lang innerhalb von 8 m auf. Rammst du den Wagen bis zum Stillstand, ist die Verfolgung sofort gewonnen.',
    briefing: 'Zielwagen im Blick behalten – bleib dran, ohne ihn zu verlieren!',
    // Start neben der Kreuzung Skyline-Allee / Amselgasse in Neon Heights auf freier
    // Fahrbahnfläche (nicht auf den 4 Bordstein-Kollidern der Kreuzungsmitte -160,-240).
    start: { x: -156, z: -236, yaw: Math.PI / 2, radius: MISSION_START_RADIUS, label: 'Neon Heights – Amselgasse' },
    checkpoints: [
      { x: SHADOW_DEST_X, z: SHADOW_DEST_Z, radius: SHADOW_FINISH_RADIUS, label: 'Lagunenallee – Ziel', finish: true },
    ],
    timeLimitSec: SHADOW_TIME_LIMIT_SEC,
    reward: SHADOW_REWARD,
  },
  heist: {
    id: 'heist',
    kind: 'heist',
    title: 'Heisse Ware',
    tagline: 'Vipera RS mit Polizeirisiko',
    description:
      'Ein neongrüner Vipera RS steht an der Parkbucht am Hafenkai Eisenkai. Steig ein – sofort schrillt der Alarm und die Fahndung startet mit zwei Sternen. Bringe den Wagen zur Tiefgarage in der Lagunenbucht; dort endet die Fahndung sofort. Der Wagen darf nicht zerstört werden.',
    briefing: 'Vipera RS besteigen (F) und zur Tiefgarage Lagunenbucht fahren.',
    // Startmarker auf der Kesselgasse direkt neben der Parkbucht (Auto 3,5 m entfernt).
    start: { x: -243.5, z: 512, yaw: 0, radius: MISSION_START_RADIUS, label: 'Hafenkai Eisenkai – Parkbucht' },
    checkpoints: [
      { x: HEIST_GARAGE_X, z: HEIST_GARAGE_Z, radius: HEIST_GARAGE_RADIUS, label: 'Tiefgarage Lagunenbucht', finish: true },
    ],
    timeLimitSec: HEIST_TIME_LIMIT_SEC,
    reward: HEIST_REWARD,
  },
};

export const MISSION_ORDER: readonly MissionId[] = ['race', 'escape', 'delivery', 'shadow', 'heist'];

export function isMissionId(value: unknown): value is MissionId {
  return (
    value === 'race' ||
    value === 'escape' ||
    value === 'delivery' ||
    value === 'shadow' ||
    value === 'heist'
  );
}

/** Preisgeld für den Platz im Rennen (nur Platz 1–3 bringen Geld). */
export function raceRewardForPlace(place: number): number {
  if (!Number.isFinite(place)) return 0;
  const index = Math.round(place) - 1;
  if (index < 0 || index >= RACE_REWARDS.length) return 0;
  return RACE_REWARDS[index]!;
}

/** Lieferbelohnung nach Paketzustand (0..100 → 300..600 $). */
export function deliveryRewardForCondition(condition: number): number {
  const safe = Math.max(0, Math.min(100, Number.isFinite(condition) ? condition : 0));
  return DELIVERY_MIN_REWARD + Math.round((safe / 100) * (DELIVERY_MAX_REWARD - DELIVERY_MIN_REWARD));
}

export function distance2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/** Faltet einen Winkel auf [-PI, PI]. */
export function wrapAngle(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

/**
 * Lenkausschlag (-1..1) und Abstand zu einem Zielpunkt.
 * Positiver Lenkwinkel dreht in negative Heading-Richtung (siehe VehiclePhysics).
 */
export function steerToward(
  heading: number,
  x: number,
  z: number,
  targetX: number,
  targetZ: number,
): { steer: number; error: number; dist: number } {
  const dx = targetX - x;
  const dz = targetZ - z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001) return { steer: 0, error: 0, dist: 0 };
  const error = wrapAngle(Math.atan2(dx, dz) - heading);
  return { steer: Math.max(-1, Math.min(1, -error * 2.2)), error, dist };
}

export function formatMissionFail(reason: MissionFailReason): string {
  return MISSION_FAIL_TEXTS[reason];
}
