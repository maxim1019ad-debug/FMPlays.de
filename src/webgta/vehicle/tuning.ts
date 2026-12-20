/**
 * Fahrzeug-Tuning: reine Daten, Preise, Wirkung und Sanitizing (ohne Three/DOM).
 * Wird von Physik, Rig, SaveManager, Shops und Tests genutzt.
 */

export type PaintFinish = 'gloss' | 'matte' | 'metallic';
export type TireKind = 'standard' | 'sport' | 'offroad';
export type RimColorId = 'silver' | 'black' | 'white' | 'gold' | 'red';
export type WindowTint = 'light' | 'medium' | 'dark';
export type BodyKitId = 'none' | 'wing' | 'frontLip' | 'roofRack';
export type HornTone = 'standard' | 'deep' | 'high';
export type RimDesignId = 'stock' | 'spoke' | 'mesh' | 'dish';
export type SpoilerId = 'none' | 'lip' | 'gt';
export type SkirtId = 'none' | 'sport';
export type ScoopId = 'none' | 'roof' | 'hood';
export type UnderglowId = 'off' | 'white' | 'cyan' | 'pink' | 'green' | 'red' | 'amber';
export type ExhaustTipId = 'stock' | 'dual' | 'quad';
export type DecalId = 'none' | 'stripes' | 'sideStripes' | 'number' | 'carbon';
export type InteriorStyleId = 'stock' | 'sport' | 'luxury' | 'race';

/** Maximalwerte: Tuning bleibt spürbar, wird aber nie absurd stark. */
export const MAX_TOTAL_ACCEL_MUL = 1.35;
export const MAX_TOTAL_TOP_SPEED_KMH = 40;
export const MAX_TOTAL_GRIP_MUL = 1.45;
export const MAX_TOTAL_BRAKE_MUL = 1.5;
export const MAX_TOTAL_STEER_MUL = 1.4;

export interface VehicleTuning {
  /** Lackfarbe (Hex); null = Werksfarbe des Fahrzeugs. */
  color: number | null;
  finish: PaintFinish;
  /** Motorstufe 0..3. */
  engine: number;
  /** Turbo-/Nitro-Stufe 0..2. */
  turbo: number;
  tires: TireKind;
  rims: RimColorId;
  /** Bremsen-/Fahrwerkstufe 0..2. */
  brakes: number;
  tint: WindowTint;
  bodyKit: BodyKitId;
  horn: HornTone;
  /** Getriebe-Stufe 0..2 (schnellere Schaltpausen). */
  gearbox: number;
  /** Auspuff-/Abgasanlage 0..2 (Leistung + Sound). */
  exhaust: number;
  /** Fahrwerk/Federung 0..2 (Bremsen, Lenkung, Grip, weniger Wanken). */
  suspension: number;
  /** Felgen-Design. */
  rimStyle: RimDesignId;
  /** Felgengröße 0..2 (Serie/Sport/Renn, optisch größer + etwas Grip). */
  rimSize: number;
  spoiler: SpoilerId;
  skirts: SkirtId;
  scoop: ScoopId;
  underglow: UnderglowId;
  exhaustTip: ExhaustTipId;
  decal: DecalId;
  /** Zweitfarbe für Zweifarben-Lack/Akzente (Hex); null = keine. */
  accentColor: number | null;
  interior: InteriorStyleId;
}

export const DEFAULT_TUNING: Readonly<VehicleTuning> = {
  color: null,
  finish: 'gloss',
  engine: 0,
  turbo: 0,
  tires: 'standard',
  rims: 'silver',
  brakes: 0,
  tint: 'medium',
  bodyKit: 'none',
  horn: 'standard',
  gearbox: 0,
  exhaust: 0,
  suspension: 0,
  rimStyle: 'stock',
  rimSize: 0,
  spoiler: 'none',
  skirts: 'none',
  scoop: 'none',
  underglow: 'off',
  exhaustTip: 'stock',
  decal: 'none',
  accentColor: null,
  interior: 'stock',
};

export function defaultTuning(): VehicleTuning {
  return { ...DEFAULT_TUNING };
}

// ------------------------------------------------------------ Kataloge + Preise

export interface PaintFinishDef {
  id: PaintFinish;
  name: string;
  price: number;
  description: string;
}

/** Umlackieren kostet je nach Lackart 100–220 $ (Auftrag: 100–250 $). */
export const PAINT_FINISHES: readonly PaintFinishDef[] = [
  { id: 'gloss', name: 'Glanzlack', price: 100, description: 'Klassisch glänzend' },
  { id: 'matte', name: 'Mattlack', price: 160, description: 'Matt, ohne Glanz' },
  { id: 'metallic', name: 'Metallic', price: 220, description: 'Starker Metallglanz' },
];

export function paintPrice(finish: PaintFinish): number {
  return PAINT_FINISHES.find((candidate) => candidate.id === finish)?.price ?? PAINT_FINISHES[0]!.price;
}

export interface PaintTone {
  id: string;
  name: string;
  hex: number;
}

/** 22 Lacktöne von Matt-/Decklack über Metallic bis Neon. */
export const PAINT_TONES: readonly PaintTone[] = [
  { id: 'white', name: 'Reinweiß', hex: 0xf2f2f0 },
  { id: 'black', name: 'Tiefschwarz', hex: 0x121316 },
  { id: 'grey', name: 'Stahlgrau', hex: 0x6e7480 },
  { id: 'silver', name: 'Metallic-Silber', hex: 0xc4cad3 },
  { id: 'red', name: 'Rennrot', hex: 0xd7263d },
  { id: 'darkred', name: 'Dunkelrot', hex: 0x7a1220 },
  { id: 'orange', name: 'Orange', hex: 0xff7f11 },
  { id: 'yellow', name: 'Sonnen-Gelb', hex: 0xf2c200 },
  { id: 'gold', name: 'Gold', hex: 0xc9a227 },
  { id: 'green', name: 'Waldgrün', hex: 0x2e8b3a },
  { id: 'darkgreen', name: 'Dunkelgrün', hex: 0x1f4a2c },
  { id: 'turquoise', name: 'Türkis', hex: 0x18b7b0 },
  { id: 'blue', name: 'Königsblau', hex: 0x1b4fa8 },
  { id: 'lightblue', name: 'Himmelblau', hex: 0x41a7ff },
  { id: 'purple', name: 'Violett', hex: 0x7b2cbf },
  { id: 'pink', name: 'Pink', hex: 0xff5fa2 },
  { id: 'brown', name: 'Braun', hex: 0x6b4423 },
  { id: 'neonGreen', name: 'Neon-Grün', hex: 0x39ff14 },
  { id: 'neonPink', name: 'Neon-Pink', hex: 0xff2fd6 },
  { id: 'neonCyan', name: 'Neon-Cyan', hex: 0x18e0ff },
  { id: 'neonYellow', name: 'Neon-Gelb', hex: 0xf6ff2e },
  { id: 'neonOrange', name: 'Neon-Orange', hex: 0xff5a1f },
];

export interface EngineStage {
  level: number;
  name: string;
  price: number;
  accelMul: number;
  topSpeedKmh: number;
}

/** Motor/Leistung: +8/+16/+25 % Beschleunigung und +10/+20/+30 km/h Spitze. */
export const ENGINE_STAGES: readonly EngineStage[] = [
  { level: 0, name: 'Serie', price: 0, accelMul: 1, topSpeedKmh: 0 },
  { level: 1, name: 'Stufe 1 – Chip + Sportluftfilter', price: 250, accelMul: 1.08, topSpeedKmh: 10 },
  { level: 2, name: 'Stufe 2 – Turbolader', price: 650, accelMul: 1.16, topSpeedKmh: 20 },
  { level: 3, name: 'Stufe 3 – Rennmotor', price: 1100, accelMul: 1.25, topSpeedKmh: 30 },
];

export interface TurboStage {
  level: number;
  name: string;
  price: number;
  thrustMul: number;
  topMul: number;
  drainMul: number;
  regenMul: number;
  cooldownMul: number;
}

/** Turbo/Nitro: mehr Schub, kürzere Ladedauer, langsamerer Verbrauch. */
export const TURBO_STAGES: readonly TurboStage[] = [
  { level: 0, name: 'Serie', price: 0, thrustMul: 1, topMul: 1, drainMul: 1, regenMul: 1, cooldownMul: 1 },
  { level: 1, name: 'Turbo Stufe 1', price: 300, thrustMul: 1.19, topMul: 1.05, drainMul: 0.85, regenMul: 1.25, cooldownMul: 0.85 },
  { level: 2, name: 'Turbo Stufe 2 – Doppelturbo', price: 750, thrustMul: 1.39, topMul: 1.1, drainMul: 0.7, regenMul: 1.6, cooldownMul: 0.65 },
];

export interface TireDef {
  id: TireKind;
  name: string;
  price: number;
  gripMul: number;
  description: string;
}

export const TIRES: readonly TireDef[] = [
  { id: 'standard', name: 'Serienreifen', price: 80, gripMul: 1, description: 'Alltagskosten' },
  { id: 'sport', name: 'Sportreifen', price: 220, gripMul: 1.18, description: 'Mehr Grip, breitere Optik' },
  { id: 'offroad', name: 'Offroad-Reifen', price: 180, gripMul: 1.12, description: 'Mehr Grip, grobere Optik' },
];

export interface RimColorDef {
  id: RimColorId;
  name: string;
  hex: number;
  price: number;
}

export const RIM_COLORS: readonly RimColorDef[] = [
  { id: 'silver', name: 'Silber', hex: 0xd8dde3, price: 0 },
  { id: 'black', name: 'Schwarz', hex: 0x1a1c20, price: 120 },
  { id: 'white', name: 'Weiß', hex: 0xf2f2f0, price: 140 },
  { id: 'gold', name: 'Gold', hex: 0xd4a72c, price: 180 },
  { id: 'red', name: 'Rot', hex: 0xc41f2b, price: 160 },
];

export const RIM_HEX: Readonly<Record<RimColorId, number>> = {
  silver: 0xd8dde3,
  black: 0x1a1c20,
  white: 0xf2f2f0,
  gold: 0xd4a72c,
  red: 0xc41f2b,
};

export interface BrakeStage {
  level: number;
  name: string;
  price: number;
  brakeMul: number;
  steerMul: number;
}

/** Bremsen/Fahrwerk: kürzerer Bremsweg und stabileres Kurvenfahren. */
export const BRAKE_STAGES: readonly BrakeStage[] = [
  { level: 0, name: 'Serie', price: 0, brakeMul: 1, steerMul: 1 },
  { level: 1, name: 'Sportbremsen', price: 220, brakeMul: 1.15, steerMul: 1.08 },
  { level: 2, name: 'Rennbremsen + Gewindefahrwerk', price: 520, brakeMul: 1.32, steerMul: 1.18 },
];

export interface WindowTintDef {
  id: WindowTint;
  name: string;
  price: number;
  opacity: number;
  color: number;
}

export const WINDOW_TINTS: readonly WindowTintDef[] = [
  { id: 'light', name: 'Hell', price: 80, opacity: 0.48, color: 0x1d2a34 },
  { id: 'medium', name: 'Mittel', price: 100, opacity: 0.78, color: 0x0a1219 },
  { id: 'dark', name: 'Dunkel', price: 160, opacity: 0.94, color: 0x03060a },
];

export const WINDOW_TINT_VALUES: Readonly<Record<WindowTint, { opacity: number; color: number }>> = {
  light: { opacity: 0.48, color: 0x1d2a34 },
  medium: { opacity: 0.78, color: 0x0a1219 },
  dark: { opacity: 0.94, color: 0x03060a },
};

export interface BodyKitDef {
  id: BodyKitId;
  name: string;
  price: number;
  description: string;
}

export const BODY_KITS: readonly BodyKitDef[] = [
  { id: 'none', name: 'Serie (ohne Anbauteile)', price: 0, description: 'Anbauteile abmontieren' },
  { id: 'wing', name: 'Heckflügel', price: 350, description: 'Großer Flügel auf dem Kofferraum' },
  { id: 'frontLip', name: 'Frontspoiler', price: 250, description: 'Splitter vorn' },
  { id: 'roofRack', name: 'Dachgepäckträger', price: 180, description: 'Reling + Querträger auf dem Dach' },
];

export interface HornDef {
  id: HornTone;
  name: string;
  price: number;
  description: string;
}

export const HORNS: readonly HornDef[] = [
  { id: 'standard', name: 'Serien-Hupe', price: 0, description: 'Normaler Ton' },
  { id: 'deep', name: 'Tiefton-Hupe', price: 70, description: 'Tiefer, kräftiger Ton' },
  { id: 'high', name: 'Hochton-Fanfare', price: 90, description: 'Heller, hoher Ton' },
];

export interface ExhaustStage {
  level: number;
  name: string;
  price: number;
  accelMul: number;
  topSpeedKmh: number;
  description: string;
}

/** Auspuff: drei Stufen (Straßen, Sport, Renn) mit kleiner Leistungsspritze und eigenem Klang. */
export const EXHAUST_STAGES: readonly ExhaustStage[] = [
  { level: 0, name: 'Serienauspuff', price: 0, accelMul: 1, topSpeedKmh: 0, description: 'Leise und serienmäßig' },
  { level: 1, name: 'Straßen-Sportauspuff', price: 300, accelMul: 1.02, topSpeedKmh: 3, description: 'Kräftigerer Klang, +2 % Antritt' },
  { level: 2, name: 'Rennauspuff-Edelstahl', price: 650, accelMul: 1.04, topSpeedKmh: 6, description: 'Freier Durchzug, +4 % Antritt, +6 km/h' },
];

export interface GearboxStage {
  level: number;
  name: string;
  price: number;
  accelMul: number;
  shiftTimeMul: number;
  description: string;
}

/** Getriebe: kürzere Schaltpausen und flottere Beschleunigung. */
export const GEARBOX_STAGES: readonly GearboxStage[] = [
  { level: 0, name: 'Seriengetriebe', price: 0, accelMul: 1, shiftTimeMul: 1, description: 'Ab Werk' },
  { level: 1, name: 'Sportgetriebe', price: 400, accelMul: 1.03, shiftTimeMul: 0.75, description: 'Kürzere Schaltpausen, +3 % Antritt' },
  { level: 2, name: 'Sequenzielles Renngetriebe', price: 850, accelMul: 1.06, shiftTimeMul: 0.55, description: 'Sehr schnelle Schaltvorgänge, +6 % Antritt' },
];

export interface SuspensionStage {
  level: number;
  name: string;
  price: number;
  brakeMul: number;
  steerMul: number;
  gripMul: number;
  bodyRollMul: number;
  description: string;
}

/** Fahrwerk: stabileres Kurvenfahren, kürzerer Bremsweg, weniger Wanken. */
export const SUSPENSION_STAGES: readonly SuspensionStage[] = [
  { level: 0, name: 'Serienfahrwerk', price: 0, brakeMul: 1, steerMul: 1, gripMul: 1, bodyRollMul: 1, description: 'Komfortabel' },
  { level: 1, name: 'Sportfahrwerk', price: 350, brakeMul: 1.04, steerMul: 1.05, gripMul: 1.03, bodyRollMul: 0.8, description: '+5 % Lenkung, +3 % Grip, weniger Wanken' },
  { level: 2, name: 'Gewindefahrwerk Rennsport', price: 750, brakeMul: 1.09, steerMul: 1.1, gripMul: 1.06, bodyRollMul: 0.62, description: '+10 % Lenkung, +6 % Grip, straffe Dämpfung' },
];

export interface RimDesignDef {
  id: RimDesignId;
  name: string;
  price: number;
  description: string;
}

export const RIM_DESIGNS: readonly RimDesignDef[] = [
  { id: 'stock', name: 'Werksfelgen', price: 0, description: 'Serienfelgen' },
  { id: 'spoke', name: 'Sport-Speichenfelgen', price: 180, description: 'Fünf kräftige Speichen' },
  { id: 'mesh', name: 'Renn-Mesh-Felgen', price: 320, description: 'Feines Netz, Motorsport-Look' },
  { id: 'dish', name: 'Tiefbettfelgen', price: 280, description: 'Große Felgenlippe, satter Stand' },
];

export interface RimSizeDef {
  level: number;
  name: string;
  price: number;
  scale: number;
  gripMul: number;
}

export const RIM_SIZES: readonly RimSizeDef[] = [
  { level: 0, name: 'Seriengröße', price: 0, scale: 1, gripMul: 1 },
  { level: 1, name: 'Sportgröße (+5 %)', price: 160, scale: 1.05, gripMul: 1.02 },
  { level: 2, name: 'Rennformat (+10 %)', price: 320, scale: 1.1, gripMul: 1.04 },
];

export interface SpoilerDef {
  id: SpoilerId;
  name: string;
  price: number;
  description: string;
}

export const SPOILERS: readonly SpoilerDef[] = [
  { id: 'none', name: 'Ohne Spoiler', price: 0, description: 'Glattes Heck' },
  { id: 'lip', name: 'Lippen-Spoiler', price: 180, description: 'Dezente Hecklippe' },
  { id: 'gt', name: 'GT-Flügel', price: 380, description: 'Großer Flügel mit Endplatten' },
];

export interface SkirtDef {
  id: SkirtId;
  name: string;
  price: number;
  description: string;
}

export const SKIRTS: readonly SkirtDef[] = [
  { id: 'none', name: 'Ohne Seitenschweller', price: 0, description: 'Serienseite' },
  { id: 'sport', name: 'Seitenschweller Sport', price: 220, description: 'Tiefere Schweller links und rechts' },
];

export interface ScoopDef {
  id: ScoopId;
  name: string;
  price: number;
  description: string;
}

export const SCOOPS: readonly ScoopDef[] = [
  { id: 'none', name: 'Ohne Lufthutze', price: 0, description: 'Glatte Haube und Dach' },
  { id: 'roof', name: 'Dachaufsatz / Lufthutze', price: 190, description: 'Lufteinlass auf dem Dach' },
  { id: 'hood', name: 'Motorhauben-Hutze', price: 210, description: 'Lufthutze auf der Haube' },
];

export interface UnderglowDef {
  id: UnderglowId;
  name: string;
  price: number;
  hex: number | null;
}

export const UNDERGLOWS: readonly UnderglowDef[] = [
  { id: 'off', name: 'Aus', price: 0, hex: null },
  { id: 'white', name: 'Neon Weiß', price: 140, hex: 0xf2f6ff },
  { id: 'cyan', name: 'Neon Cyan', price: 160, hex: 0x18e0ff },
  { id: 'pink', name: 'Neon Pink', price: 170, hex: 0xff2fd6 },
  { id: 'green', name: 'Neon Grün', price: 160, hex: 0x39ff14 },
  { id: 'red', name: 'Neon Rot', price: 160, hex: 0xff2a2a },
  { id: 'amber', name: 'Neon Amber', price: 150, hex: 0xffa21a },
];

export const UNDERGLOW_HEX: Readonly<Record<UnderglowId, number | null>> = {
  off: null,
  white: 0xf2f6ff,
  cyan: 0x18e0ff,
  pink: 0xff2fd6,
  green: 0x39ff14,
  red: 0xff2a2a,
  amber: 0xffa21a,
};

export interface ExhaustTipDef {
  id: ExhaustTipId;
  name: string;
  price: number;
  description: string;
}

export const EXHAUST_TIPS: readonly ExhaustTipDef[] = [
  { id: 'stock', name: 'Serien-Endrohr', price: 0, description: 'Werksauspuffblende' },
  { id: 'dual', name: 'Doppel-Endrohre', price: 160, description: 'Zwei verchromte Blenden' },
  { id: 'quad', name: 'Vier-Endrohre Sport', price: 280, description: 'Vier Blenden, breiter Look' },
];

export interface DecalDef {
  id: DecalId;
  name: string;
  price: number;
  description: string;
}

export const DECALS: readonly DecalDef[] = [
  { id: 'none', name: 'Ohne Aufkleber', price: 0, description: 'Werkslack' },
  { id: 'stripes', name: 'Rennstreifen', price: 150, description: 'Zwei Streifen über Haube und Dach' },
  { id: 'sideStripes', name: 'Seitenstreifen', price: 130, description: 'Akzentstreifen an beiden Seiten' },
  { id: 'number', name: 'Startnummer', price: 140, description: 'Runde Startnummern an den Türen' },
  { id: 'carbon', name: 'Carbon-Akzente', price: 240, description: 'Haube und Dach in Carbon-Optik' },
];

export interface InteriorStyleDef {
  id: InteriorStyleId;
  name: string;
  price: number;
  description: string;
}

export const INTERIOR_STYLES: readonly InteriorStyleDef[] = [
  { id: 'stock', name: 'Serien-Innenraum', price: 0, description: 'Werksausstattung' },
  { id: 'sport', name: 'Sport-Lenkrad & Sitze', price: 220, description: 'Rotes Lenkrad, dunkle Sportsitze' },
  { id: 'luxury', name: 'Luxus-Leder', price: 340, description: 'Beige Ledersitze, Holzlenkrad' },
  { id: 'race', name: 'Renn-Innenraum', price: 300, description: 'Schalensitze, Alcantara-Lenkrad' },
];

export const ACCENT_PAINT_PRICE = 120;

export function exhaustStage(level: number): ExhaustStage {
  return EXHAUST_STAGES.find((stage) => stage.level === level) ?? EXHAUST_STAGES[0]!;
}

export function gearboxStage(level: number): GearboxStage {
  return GEARBOX_STAGES.find((stage) => stage.level === level) ?? GEARBOX_STAGES[0]!;
}

export function suspensionStage(level: number): SuspensionStage {
  return SUSPENSION_STAGES.find((stage) => stage.level === level) ?? SUSPENSION_STAGES[0]!;
}

export function rimDesignDef(id: RimDesignId): RimDesignDef {
  return RIM_DESIGNS.find((d) => d.id === id) ?? RIM_DESIGNS[0]!;
}

export function rimSizeDef(level: number): RimSizeDef {
  return RIM_SIZES.find((s) => s.level === level) ?? RIM_SIZES[0]!;
}

export interface VehicleOffer {
  specId: string;
  name: string;
  classLabel: string;
  price: number;
}

/** Kaufbare Fahrzeuge in Autohaus und Werkstatt (Preise 300–10.500 $).
 *  neonVan wird in main.ts zur Laufzeit als Spec registriert.
 *  Auflieger (semiTrailer) und U-Bahn (ubahn) sind keine Kauf-Fahrzeuge. */
export const VEHICLE_OFFERS: readonly VehicleOffer[] = [
  { specId: 'kestrel240', name: 'Kestrel 240', classLabel: '90er-Limousine', price: 800 },
  { specId: 'viperaRS', name: 'Vipera RS', classLabel: 'Sportwagen', price: 4000 },
  { specId: 'bronto440', name: 'Bronto 440', classLabel: 'Muscle Car', price: 2600 },
  { specId: 'terraHauler', name: 'Terra Hauler', classLabel: 'SUV', price: 2200 },
  { specId: 'cityCab90', name: 'City Cab 90', classLabel: 'Taxi', price: 1400 },
  { specId: 'precinct9', name: 'Precinct 9', classLabel: 'Polizeiauto', price: 3200 },
  { specId: 'neonVan', name: 'Neon Van', classLabel: 'Van', price: 1200 },
  { specId: 'falkeGP', name: 'Falke GP', classLabel: 'Superbike', price: 3800 },
  { specId: 'roadRebel', name: 'Road Rebel', classLabel: 'Chopper', price: 2600 },
  { specId: 'trailHog', name: 'Trail Hog', classLabel: 'Enduro', price: 2300 },
  { specId: 'cityRoller', name: 'City Roller', classLabel: 'Roller', price: 900 },
  { specId: 'stadtrad', name: 'Stadtrad', classLabel: 'Fahrrad', price: 300 },
  { specId: 'kastenLkw', name: 'Kasten-LKW', classLabel: 'Kasten-LKW', price: 4500 },
  { specId: 'sattelzug', name: 'Sattelzug', classLabel: 'Sattelzug', price: 9000 },
  { specId: 'stadtbus', name: 'Stadtbus', classLabel: 'Stadtbus', price: 7500 },
  { specId: 'reisebus', name: 'Reisebus', classLabel: 'Reisebus', price: 10500 },
  { specId: 'pickup90', name: 'Pickup 90', classLabel: 'Pickup', price: 2800 },
  { specId: 'muellwagen', name: 'Müllwagen', classLabel: 'Müllwagen', price: 8500 },
  { specId: 'kipplaster', name: 'Kipplaster', classLabel: 'Kipplaster', price: 8000 },
  { specId: 'traktor', name: 'Traktor', classLabel: 'Traktor', price: 4200 },
  { specId: 'gabelstapler', name: 'Gabelstapler', classLabel: 'Gabelstapler', price: 2500 },
  { specId: 'radlader', name: 'Radlader', classLabel: 'Radlader', price: 6800 },
  // Neue Fahrzeuge (v3.9): Coupé, Pickup, Lieferwagen, Kleinbus, Naked Bike – komplett aus Code-Geometrie.
  { specId: 'piratGT', name: 'Pirat GT', classLabel: 'Sport-Coupé', price: 4200 },
  { specId: 'ranger250', name: 'Ranger 250', classLabel: 'Pickup', price: 3000 },
  { specId: 'kurier300', name: 'Kurier 300', classLabel: 'Lieferwagen', price: 2600 },
  { specId: 'cityliner', name: 'Cityliner', classLabel: 'Kleinbus', price: 5200 },
  { specId: 'hornet750', name: 'Hornet 750', classLabel: 'Naked Bike', price: 3400 },
  // Neue Fahrzeuge (v5.2): Kleinwagen, Kombi, Pickup, Van, Bus, zwei Sportwagen, Muscle Car, Motorrad, Quad.
  { specId: 'flitzer130', name: 'Flitzer 130', classLabel: 'Kleinwagen', price: 950 },
  { specId: 'fernweh240', name: 'Fernweh 240', classLabel: 'Kombi', price: 1900 },
  { specId: 'kompass280', name: 'Kompass 280', classLabel: 'Pickup', price: 3100 },
  { specId: 'nomade300', name: 'Nomade 300', classLabel: 'Van', price: 2600 },
  { specId: 'kolibri45', name: 'Kolibri 45', classLabel: 'Bus', price: 4200 },
  { specId: 'kometRS', name: 'Komet RS', classLabel: 'Sportwagen', price: 3900 },
  { specId: 'phantomX', name: 'Phantom X', classLabel: 'Supersportwagen', price: 6500 },
  { specId: 'vulkan460', name: 'Vulkan 460', classLabel: 'Muscle Car', price: 2900 },
  { specId: 'rabe600', name: 'Rabe 600', classLabel: 'Motorrad', price: 2400 },
  { specId: 'sandfloh400', name: 'Sandfloh 400', classLabel: 'Quad', price: 2100 },
  // Neue Fahrzeuge (v8.7): Kleintransporter, Pick-up mit Ladefläche, Kehrmaschine, Funk-Taxi, zwei Motorräder.
  { specId: 'kleintransporter', name: 'Kleintransporter', classLabel: 'Kleintransporter', price: 2300 },
  { specId: 'pritsche250', name: 'Pritsche 250', classLabel: 'Pick-up mit Ladefläche', price: 3300 },
  { specId: 'kehrmaschine', name: 'Kehrmaschine', classLabel: 'Kehrmaschine', price: 7200 },
  { specId: 'funkTaxi', name: 'Funk-Taxi 68', classLabel: 'Taxi mit Dachschild', price: 1500 },
  { specId: 'leichtkraft125', name: 'Leichtkraft 125', classLabel: 'Leichtkraftrad', price: 1400 },
  { specId: 'donner850', name: 'Donner 850', classLabel: 'Sporttourer', price: 3300 },
  // Militärfahrzeuge (v3.4): nur im Militaria-Bunker kaufbar/mietbar, nicht im Autohaus.
  { specId: 'wolf', name: 'Wolf 4x4', classLabel: 'Militär-Jeep', price: 12000 },
  { specId: 'mule', name: 'Mule LKW', classLabel: 'Militär-LKW', price: 9000 },
  { specId: 'rhino', name: 'Rhino KPz', classLabel: 'Kampfpanzer', price: 45000 },
];

/** Fahrzeuge, die nur über den Militaria-Bunker laufen (nicht im Autohaus). */
export const MILITARY_ONLY_SPEC_IDS: readonly string[] = ['wolf', 'mule', 'rhino'];

/** Alle gültigen Fahrzeug-IDs für Garage/Save (inkl. Laufzeit-Van). */
export const GARAGE_VEHICLE_IDS: readonly string[] = VEHICLE_OFFERS.map((offer) => offer.specId);

export function vehiclePrice(specId: string): number | null {
  return VEHICLE_OFFERS.find((offer) => offer.specId === specId)?.price ?? null;
}

// ------------------------------------------------------------ Optik-Werte (für den Rig)

export interface PaintFinishVisual {
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  beadScale: number;
}

export const PAINT_FINISH_VALUES: Readonly<Record<PaintFinish, PaintFinishVisual>> = {
  gloss: { metalness: 0.58, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.7, beadScale: 0.55 },
  matte: { metalness: 0.18, roughness: 0.78, clearcoat: 0.08, clearcoatRoughness: 0.85, envMapIntensity: 0.9, beadScale: 0.05 },
  metallic: { metalness: 0.95, roughness: 0.17, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.15, beadScale: 0.55 },
};

export const TIRE_VISUAL: Readonly<Record<TireKind, { width: number; size: number }>> = {
  standard: { width: 1, size: 1 },
  sport: { width: 1.12, size: 1.0 },
  offroad: { width: 1.08, size: 1.08 },
};

// ------------------------------------------------------------ Leistung

export interface VehiclePerformance {
  accelMul: number;
  topSpeedMul: number;
  gripMul: number;
  brakeMul: number;
  steerMul: number;
  nitroThrustMul: number;
  nitroTopMul: number;
  nitroDrainMul: number;
  nitroRegenMul: number;
  nitroCooldownMul: number;
  /** Schaltpause-Faktor (Getriebe-Tuning). */
  shiftTimeMul: number;
  /** Wank-Faktor der Karosserie (Fahrwerk-Tuning). */
  bodyRollMul: number;
}

export const DEFAULT_PERFORMANCE: Readonly<VehiclePerformance> = {
  accelMul: 1,
  topSpeedMul: 1,
  gripMul: 1,
  brakeMul: 1,
  steerMul: 1,
  nitroThrustMul: 1,
  nitroTopMul: 1,
  nitroDrainMul: 1,
  nitroRegenMul: 1,
  nitroCooldownMul: 1,
  shiftTimeMul: 1,
  bodyRollMul: 1,
};

export function engineStage(level: number): EngineStage {
  return ENGINE_STAGES.find((stage) => stage.level === level) ?? ENGINE_STAGES[0]!;
}

export function turboStage(level: number): TurboStage {
  return TURBO_STAGES.find((stage) => stage.level === level) ?? TURBO_STAGES[0]!;
}

export function brakeStage(level: number): BrakeStage {
  return BRAKE_STAGES.find((stage) => stage.level === level) ?? BRAKE_STAGES[0]!;
}

export function tireDef(kind: TireKind): TireDef {
  return TIRES.find((tire) => tire.id === kind) ?? TIRES[0]!;
}

/** Rechnet das Tuning eines Fahrzeugs in Fahrphysik-Faktoren um. */
export function computePerformance(tuning: VehicleTuning, baseMaxSpeed: number): VehiclePerformance {
  const engine = engineStage(tuning.engine);
  const turbo = turboStage(tuning.turbo);
  const tires = tireDef(tuning.tires);
  const brakes = brakeStage(tuning.brakes);
  const exhaust = exhaustStage(tuning.exhaust ?? 0);
  const gearbox = gearboxStage(tuning.gearbox ?? 0);
  const suspension = suspensionStage(tuning.suspension ?? 0);
  const rimSize = rimSizeDef(tuning.rimSize ?? 0);
  // Gesamtleistung deckeln: maximal +35 % Antritt und +40 km/h Spitze.
  const accelMul = Math.min(MAX_TOTAL_ACCEL_MUL, engine.accelMul * exhaust.accelMul * gearbox.accelMul);
  const addKmh = Math.min(MAX_TOTAL_TOP_SPEED_KMH, engine.topSpeedKmh + exhaust.topSpeedKmh);
  // Die Physik fährt Serie bis 1,16 × maxSpeed aus; die Stufe addiert km/h auf diese reale Spitze.
  const topSpeedMul =
    baseMaxSpeed > 0 ? 1 + addKmh / 3.6 / (baseMaxSpeed * 1.16) : 1;
  return {
    accelMul,
    topSpeedMul,
    gripMul: Math.min(MAX_TOTAL_GRIP_MUL, tires.gripMul * rimSize.gripMul * suspension.gripMul),
    brakeMul: Math.min(MAX_TOTAL_BRAKE_MUL, brakes.brakeMul * suspension.brakeMul),
    steerMul: Math.min(MAX_TOTAL_STEER_MUL, brakes.steerMul * suspension.steerMul),
    shiftTimeMul: gearbox.shiftTimeMul,
    bodyRollMul: suspension.bodyRollMul,
    nitroThrustMul: turbo.thrustMul,
    nitroTopMul: turbo.topMul,
    nitroDrainMul: turbo.drainMul,
    nitroRegenMul: turbo.regenMul,
    nitroCooldownMul: turbo.cooldownMul,
  };
}

// ------------------------------------------------------------ Sanitizing (Save)

const FINISH_IDS: readonly PaintFinish[] = ['gloss', 'matte', 'metallic'];
const TIRE_IDS: readonly TireKind[] = ['standard', 'sport', 'offroad'];
const RIM_IDS: readonly RimColorId[] = ['silver', 'black', 'white', 'gold', 'red'];
const TINT_IDS: readonly WindowTint[] = ['light', 'medium', 'dark'];
const BODY_KIT_IDS: readonly BodyKitId[] = ['none', 'wing', 'frontLip', 'roofRack'];
const HORN_IDS: readonly HornTone[] = ['standard', 'deep', 'high'];
const RIM_STYLE_IDS: readonly RimDesignId[] = ['stock', 'spoke', 'mesh', 'dish'];
const SPOILER_IDS: readonly SpoilerId[] = ['none', 'lip', 'gt'];
const SKIRT_IDS: readonly SkirtId[] = ['none', 'sport'];
const SCOOP_IDS: readonly ScoopId[] = ['none', 'roof', 'hood'];
const UNDERGLOW_IDS: readonly UnderglowId[] = ['off', 'white', 'cyan', 'pink', 'green', 'red', 'amber'];
const EXHAUST_TIP_IDS: readonly ExhaustTipId[] = ['stock', 'dual', 'quad'];
const DECAL_IDS: readonly DecalId[] = ['none', 'stripes', 'sideStripes', 'number', 'carbon'];
const INTERIOR_IDS: readonly InteriorStyleId[] = ['stock', 'sport', 'luxury', 'race'];

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function clampLevel(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

export function sanitizeTuning(raw: unknown): VehicleTuning {
  const r = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const color =
    typeof r.color === 'number' && Number.isFinite(r.color)
      ? Math.round(Math.min(0xffffff, Math.max(0, r.color)))
      : null;
  return {
    color,
    finish: pick(r.finish, FINISH_IDS, DEFAULT_TUNING.finish),
    engine: clampLevel(r.engine, ENGINE_STAGES.length - 1),
    turbo: clampLevel(r.turbo, TURBO_STAGES.length - 1),
    tires: pick(r.tires, TIRE_IDS, DEFAULT_TUNING.tires),
    rims: pick(r.rims, RIM_IDS, DEFAULT_TUNING.rims),
    brakes: clampLevel(r.brakes, BRAKE_STAGES.length - 1),
    tint: pick(r.tint, TINT_IDS, DEFAULT_TUNING.tint),
    bodyKit: pick(r.bodyKit, BODY_KIT_IDS, DEFAULT_TUNING.bodyKit),
    horn: pick(r.horn, HORN_IDS, DEFAULT_TUNING.horn),
    gearbox: clampLevel(r.gearbox, GEARBOX_STAGES.length - 1),
    exhaust: clampLevel(r.exhaust, EXHAUST_STAGES.length - 1),
    suspension: clampLevel(r.suspension, SUSPENSION_STAGES.length - 1),
    rimStyle: pick(r.rimStyle, RIM_STYLE_IDS, DEFAULT_TUNING.rimStyle),
    rimSize: clampLevel(r.rimSize, RIM_SIZES.length - 1),
    spoiler: pick(r.spoiler, SPOILER_IDS, DEFAULT_TUNING.spoiler),
    skirts: pick(r.skirts, SKIRT_IDS, DEFAULT_TUNING.skirts),
    scoop: pick(r.scoop, SCOOP_IDS, DEFAULT_TUNING.scoop),
    underglow: pick(r.underglow, UNDERGLOW_IDS, DEFAULT_TUNING.underglow),
    exhaustTip: pick(r.exhaustTip, EXHAUST_TIP_IDS, DEFAULT_TUNING.exhaustTip),
    decal: pick(r.decal, DECAL_IDS, DEFAULT_TUNING.decal),
    accentColor:
      typeof r.accentColor === 'number' && Number.isFinite(r.accentColor)
        ? Math.round(Math.min(0xffffff, Math.max(0, r.accentColor)))
        : null,
    interior: pick(r.interior, INTERIOR_IDS, DEFAULT_TUNING.interior),
  };
}

/** Kurzbeschreibung des aktuellen Tunings (für das Panel). */
export function describeTuning(tuning: VehicleTuning): string {
  const parts: string[] = [];
  const finish = PAINT_FINISHES.find((f) => f.id === tuning.finish)?.name.replace('lack', '') ?? tuning.finish;
  parts.push(finish);
  if (tuning.engine > 0) parts.push(`Motor ${tuning.engine}`);
  if (tuning.turbo > 0) parts.push(`Turbo ${tuning.turbo}`);
  if (tuning.tires !== 'standard') parts.push(tireDef(tuning.tires).name);
  if (tuning.rims !== 'silver') parts.push(`${RIM_COLORS.find((c) => c.id === tuning.rims)?.name ?? tuning.rims}-Felgen`);
  if (tuning.brakes > 0) parts.push(brakeStage(tuning.brakes).name);
  if (tuning.tint !== 'medium') parts.push(`Scheiben ${WINDOW_TINTS.find((t) => t.id === tuning.tint)?.name.toLowerCase() ?? tuning.tint}`);
  if (tuning.bodyKit !== 'none') parts.push(BODY_KITS.find((k) => k.id === tuning.bodyKit)?.name ?? tuning.bodyKit);
  if (tuning.horn !== 'standard') parts.push(HORNS.find((h) => h.id === tuning.horn)?.name ?? tuning.horn);
  if ((tuning.gearbox ?? 0) > 0) parts.push(`Getriebe ${tuning.gearbox}`);
  if ((tuning.exhaust ?? 0) > 0) parts.push(`Auspuff ${tuning.exhaust}`);
  if ((tuning.suspension ?? 0) > 0) parts.push(`Fahrwerk ${tuning.suspension}`);
  if ((tuning.rimStyle ?? 'stock') !== 'stock') parts.push(rimDesignDef(tuning.rimStyle).name);
  if ((tuning.rimSize ?? 0) > 0) parts.push(rimSizeDef(tuning.rimSize).name);
  if ((tuning.spoiler ?? 'none') !== 'none') parts.push(SPOILERS.find((s) => s.id === tuning.spoiler)?.name ?? tuning.spoiler!);
  if ((tuning.skirts ?? 'none') !== 'none') parts.push(SKIRTS.find((s) => s.id === tuning.skirts)?.name ?? tuning.skirts!);
  if ((tuning.scoop ?? 'none') !== 'none') parts.push(SCOOPS.find((s) => s.id === tuning.scoop)?.name ?? tuning.scoop!);
  if ((tuning.underglow ?? 'off') !== 'off') parts.push(UNDERGLOWS.find((u) => u.id === tuning.underglow)?.name ?? tuning.underglow!);
  if ((tuning.exhaustTip ?? 'stock') !== 'stock') parts.push(EXHAUST_TIPS.find((e) => e.id === tuning.exhaustTip)?.name ?? tuning.exhaustTip!);
  if ((tuning.decal ?? 'none') !== 'none') parts.push(DECALS.find((d) => d.id === tuning.decal)?.name ?? tuning.decal!);
  if (tuning.accentColor != null) parts.push('Zweifarben-Lack');
  if ((tuning.interior ?? 'stock') !== 'stock') parts.push(INTERIOR_STYLES.find((i) => i.id === tuning.interior)?.name ?? tuning.interior!);
  return parts.join(' · ');
}
