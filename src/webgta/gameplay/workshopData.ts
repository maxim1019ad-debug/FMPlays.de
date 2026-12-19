import {
  ACCENT_PAINT_PRICE,
  BODY_KITS,
  BRAKE_STAGES,
  DECALS,
  ENGINE_STAGES,
  EXHAUST_STAGES,
  EXHAUST_TIPS,
  GEARBOX_STAGES,
  HORNS,
  INTERIOR_STYLES,
  PAINT_FINISHES,
  PAINT_TONES,
  RIM_COLORS,
  RIM_DESIGNS,
  RIM_SIZES,
  SCOOPS,
  SKIRTS,
  SPOILERS,
  SUSPENSION_STAGES,
  TIRES,
  TURBO_STAGES,
  UNDERGLOWS,
  VEHICLE_OFFERS,
  WINDOW_TINTS,
  defaultTuning,
  paintPrice,
  vehiclePrice,
  type BodyKitId,
  type DecalId,
  type ExhaustTipId,
  type HornTone,
  type InteriorStyleId,
  type PaintFinish,
  type RimColorId,
  type RimDesignId,
  type ScoopId,
  type SkirtId,
  type SpoilerId,
  type TireKind,
  type UnderglowId,
  type VehicleTuning,
  type WindowTint,
} from '../vehicle/tuning';
import { flatTireCount } from '../vehicle/tires';
import { REPAINT_MAX_HEAT, repaintHeatAfter, repairPrice } from './shopData';

/** Preis für einen Ersatzreifen-Wechsel (alle platten Reifen wieder heil). */
export const SPARE_TIRE_PRICE = 60;
/** Zuschlag pro plattem Reifen bei der normalen Reparatur. */
export const FLAT_TIRE_REPAIR_PRICE = 15;

/**
 * Reine Logik des großen Werkstatt-Panels "Schrauberei Kalle" (ohne Three/DOM).
 * Die kleine Laden-Logik in shopData.ts bleibt für Hinweis und alte Tests erhalten.
 */

export type WorkshopCategoryId =
  | 'repair'
  | 'paint'
  | 'engine'
  | 'exhaust'
  | 'gearbox'
  | 'suspension'
  | 'turbo'
  | 'tires'
  | 'rims'
  | 'brakes'
  | 'windows'
  | 'body'
  | 'spoiler'
  | 'skirts'
  | 'scoop'
  | 'underglow'
  | 'exhaustTip'
  | 'decals'
  | 'interior'
  | 'horn'
  | 'vehicles';

export interface WorkshopCategoryDef {
  id: WorkshopCategoryId;
  label: string;
}

export const WORKSHOP_CATEGORIES: readonly WorkshopCategoryDef[] = [
  { id: 'repair', label: 'Reparatur' },
  { id: 'paint', label: 'Lack' },
  { id: 'engine', label: 'Motor' },
  { id: 'exhaust', label: 'Auspuff' },
  { id: 'gearbox', label: 'Getriebe' },
  { id: 'suspension', label: 'Fahrwerk' },
  { id: 'turbo', label: 'Turbo/Nitro' },
  { id: 'tires', label: 'Reifen' },
  { id: 'rims', label: 'Felgen' },
  { id: 'brakes', label: 'Bremsen' },
  { id: 'windows', label: 'Scheiben' },
  { id: 'body', label: 'Bodykit' },
  { id: 'spoiler', label: 'Spoiler' },
  { id: 'skirts', label: 'Schweller' },
  { id: 'scoop', label: 'Hutze' },
  { id: 'underglow', label: 'Unterbodenlicht' },
  { id: 'exhaustTip', label: 'Endrohre' },
  { id: 'decals', label: 'Aufkleber' },
  { id: 'interior', label: 'Innenraum' },
  { id: 'horn', label: 'Hupe' },
  { id: 'vehicles', label: 'Fahrzeuge' },
];

/** Kurze Tipps von Mechaniker Kalle (werden im Panel angezeigt). */
export const WORKSHOP_TIPS: readonly string[] = [
  'Kalle: „Motor, Auspuff und Getriebe zusammen bringen maximal +35 % Antritt – mehr lässt die Physik nicht zu.“',
  'Kalle: „Bremsen und Fahrwerk verkürzen den Bremsweg und halten die Kiste in Kurven straff.“',
  'Kalle: „Sportreifen greifen auf Schotter und Gras besser, Offroad-Reifen auf losem Untergrund.“',
  'Kalle: „Nitro mit Shift bzw. dem Nitro-Knopf zünden – der Balken füllt sich beim Rollen wieder auf.“',
  'Kalle: „Unterbodenlicht sieht bei Nacht am besten aus. Auf Niedrig-Grafik bleibt es sparsam.“',
  'Kalle: „Felgengröße und -design ändern Optik und ein wenig den Grip – Zweifarben-Lack setzt Akzente.“',
];

export interface WorkshopVehicleContext {
  specId: string;
  name: string;
  health: number;
  maxHealth: number;
  /** Aktuelle Lackfarbe (Hex). */
  color: number;
  tuning: VehicleTuning;
  /** Platte Reifen als Bit-Maske (fl=1, fr=2, rl=4, rr=8). */
  flatTireMask?: number;
}

export interface WorkshopContext {
  cash: number;
  vehicle: WorkshopVehicleContext | null;
  ownedVehicles: readonly string[];
  /** Spec-ID des Autos, in dem der Spieler gerade sitzt (null = zu Fuß). */
  currentSpecId: string | null;
  wantedHeat: number;
}

export interface WorkshopAction {
  id: string;
  label: string;
  detail: string;
  price: number;
  enabled: boolean;
  /** true = aktuell schon so verbaut/lackiert. */
  current?: boolean;
  /** Farbfeld für Lack/Felgen. */
  swatch?: number;
  reason?: string;
}

function unavailable(category: WorkshopCategoryId): WorkshopAction[] {
  if (category === 'vehicles') return [];
  return [
    {
      id: 'none',
      label: 'Kein Auto in der Nähe',
      detail: 'Stell dich mit einem Auto an die Werkstatt',
      price: 0,
      enabled: false,
      reason: 'Kein Auto in der Nähe',
    },
  ];
}

/** Aktionen einer Kategorie mit Preisen und aktuellem Stand. */
export function getWorkshopActions(category: WorkshopCategoryId, ctx: WorkshopContext): WorkshopAction[] {
  const vehicle = ctx.vehicle;
  if (!vehicle && category !== 'vehicles') return unavailable(category);
  const tuning = vehicle?.tuning ?? defaultTuning();

  switch (category) {
    case 'repair': {
      if (!vehicle) return unavailable(category);
      const flatCount = flatTireCount(vehicle.flatTireMask ?? 0);
      const basePrice = repairPrice(vehicle.health, vehicle.maxHealth);
      const price = basePrice + flatCount * FLAT_TIRE_REPAIR_PRICE;
      if (basePrice <= 0 && flatCount === 0) {
        return [
          { id: 'repair', label: 'Reparieren', detail: 'Auto ist wie neu', price: 0, enabled: false, reason: 'Auto ist wie neu' },
        ];
      }
      const details: string[] = [];
      if (basePrice > 0) details.push(`Auto auf 100 % · ${Math.round(vehicle.health)}/${Math.round(vehicle.maxHealth)} HP`);
      if (flatCount > 0) details.push(`Reifen flicken (${flatCount}/4 platt)`);
      return [
        {
          id: 'repair',
          label: flatCount > 0 && basePrice <= 0 ? 'Reifen reparieren' : 'Reparieren',
          detail: details.join(' · '),
          price,
          enabled: true,
        },
      ];
    }

    case 'paint': {
      if (!vehicle) return unavailable(category);
      const actions: WorkshopAction[] = [];
      const finish = PAINT_FINISHES.find((f) => f.id === tuning.finish) ?? PAINT_FINISHES[0]!;
      const activeFinish = finish;
      for (const def of PAINT_FINISHES) {
        const isCurrent = def.id === activeFinish.id;
        actions.push({
          id: `finish:${def.id}`,
          label: def.name,
          detail: isCurrent ? `Aktuell: ${def.name}` : `${def.description} · umlackieren (${def.price} $)`,
          price: isCurrent ? 0 : def.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon lackiert',
        });
      }
      for (const tone of PAINT_TONES) {
        const isCurrent = vehicle.color === tone.hex;
        actions.push({
          id: `paint:${tone.hex}`,
          label: tone.name,
          detail: isCurrent
            ? `Aktuell: ${tone.name} (${finish.name})`
            : `${finish.name} (${paintPrice(finish.id)} $)`,
          price: isCurrent ? 0 : paintPrice(finish.id),
          enabled: !isCurrent,
          current: isCurrent,
          swatch: tone.hex,
          reason: 'Schon lackiert',
        });
      }
      // Zweifarben-Lack: Akzentfarbe für Streifen/Dach (additiv zum Hauptlack).
      actions.push({
        id: 'accent:off',
        label: 'Zweifarbe entfernen',
        detail: tuning.accentColor === null ? 'Keine Zweitfarbe aktiv' : 'Akzentfarbe entfernen (kostenlos)',
        price: 0,
        enabled: tuning.accentColor !== null,
        current: tuning.accentColor === null,
        reason: 'Keine Zweitfarbe aktiv',
      });
      for (const tone of PAINT_TONES) {
        const isCurrent = tuning.accentColor === tone.hex;
        actions.push({
          id: `accent:${tone.hex}`,
          label: `Zweitfarbe ${tone.name}`,
          detail: isCurrent ? `Aktuell: ${tone.name}` : `Zweifarben-Lack (${ACCENT_PAINT_PRICE} $)`,
          price: isCurrent ? 0 : ACCENT_PAINT_PRICE,
          enabled: !isCurrent,
          current: isCurrent,
          swatch: tone.hex,
          reason: 'Schon lackiert',
        });
      }
      return actions;
    }

    case 'engine': {
      return ENGINE_STAGES.map((stage) => {
        const isCurrent = stage.level === tuning.engine;
        const weaker = stage.level < tuning.engine;
        return {
          id: `engine:${stage.level}`,
          label: stage.name,
          detail: isCurrent
            ? 'Aktuell verbaut'
            : weaker
              ? 'Schwächere Stufe – nicht einbaubar'
              : `+${Math.round((stage.accelMul - 1) * 100)} % Beschleunigung · +${stage.topSpeedKmh} km/h Spitze`,
          price: isCurrent ? 0 : stage.price,
          enabled: !isCurrent && !weaker,
          current: isCurrent,
          reason: weaker ? 'Stärkere Stufe ist schon verbaut' : 'Schon verbaut',
        };
      });
    }

    case 'exhaust': {
      return EXHAUST_STAGES.map((stage) => {
        const isCurrent = stage.level === (tuning.exhaust ?? 0);
        const weaker = stage.level < (tuning.exhaust ?? 0);
        return {
          id: `exhaust:${stage.level}`,
          label: stage.name,
          detail: isCurrent
            ? 'Aktuell verbaut'
            : weaker
              ? 'Schwächere Stufe – nicht einbaubar'
              : `${stage.description}`,
          price: isCurrent ? 0 : stage.price,
          enabled: !isCurrent && !weaker,
          current: isCurrent,
          reason: weaker ? 'Stärkere Stufe ist schon verbaut' : 'Schon verbaut',
        };
      });
    }

    case 'gearbox': {
      return GEARBOX_STAGES.map((stage) => {
        const isCurrent = stage.level === (tuning.gearbox ?? 0);
        const weaker = stage.level < (tuning.gearbox ?? 0);
        return {
          id: `gearbox:${stage.level}`,
          label: stage.name,
          detail: isCurrent
            ? 'Aktuell verbaut'
            : weaker
              ? 'Schwächere Stufe – nicht einbaubar'
              : `${stage.description}`,
          price: isCurrent ? 0 : stage.price,
          enabled: !isCurrent && !weaker,
          current: isCurrent,
          reason: weaker ? 'Stärkere Stufe ist schon verbaut' : 'Schon verbaut',
        };
      });
    }

    case 'suspension': {
      return SUSPENSION_STAGES.map((stage) => {
        const isCurrent = stage.level === (tuning.suspension ?? 0);
        const weaker = stage.level < (tuning.suspension ?? 0);
        return {
          id: `suspension:${stage.level}`,
          label: stage.name,
          detail: isCurrent
            ? 'Aktuell verbaut'
            : weaker
              ? 'Schwächere Stufe – nicht einbaubar'
              : `${stage.description}`,
          price: isCurrent ? 0 : stage.price,
          enabled: !isCurrent && !weaker,
          current: isCurrent,
          reason: weaker ? 'Stärkere Stufe ist schon verbaut' : 'Schon verbaut',
        };
      });
    }

    case 'rims': {
      const actions: WorkshopAction[] = [];
      for (const design of RIM_DESIGNS) {
        const isCurrent = design.id === (tuning.rimStyle ?? 'stock');
        actions.push({
          id: `rimStyle:${design.id}`,
          label: design.name,
          detail: isCurrent ? 'Aktuell montiert' : design.description,
          price: isCurrent ? 0 : design.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon montiert',
        });
      }
      for (const size of RIM_SIZES) {
        const isCurrent = size.level === (tuning.rimSize ?? 0);
        actions.push({
          id: `rimSize:${size.level}`,
          label: size.name,
          detail: isCurrent ? 'Aktuell montiert' : `Größere Felgen · Grip ×${size.gripMul.toFixed(2)}`,
          price: isCurrent ? 0 : size.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon montiert',
        });
      }
      return actions;
    }

    case 'spoiler': {
      return SPOILERS.map((def) => {
        const isCurrent = def.id === (tuning.spoiler ?? 'none');
        return {
          id: `spoiler:${def.id}`,
          label: def.name,
          detail: isCurrent ? 'Aktuell montiert' : def.description,
          price: isCurrent ? 0 : def.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon montiert',
        };
      });
    }

    case 'skirts': {
      return SKIRTS.map((def) => {
        const isCurrent = def.id === (tuning.skirts ?? 'none');
        return {
          id: `skirts:${def.id}`,
          label: def.name,
          detail: isCurrent ? 'Aktuell montiert' : def.description,
          price: isCurrent ? 0 : def.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon montiert',
        };
      });
    }

    case 'scoop': {
      return SCOOPS.map((def) => {
        const isCurrent = def.id === (tuning.scoop ?? 'none');
        return {
          id: `scoop:${def.id}`,
          label: def.name,
          detail: isCurrent ? 'Aktuell montiert' : def.description,
          price: isCurrent ? 0 : def.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon montiert',
        };
      });
    }

    case 'underglow': {
      return UNDERGLOWS.map((def) => {
        const isCurrent = def.id === (tuning.underglow ?? 'off');
        return {
          id: `underglow:${def.id}`,
          label: def.name,
          detail: isCurrent ? 'Aktuell verbaut' : `Unterbodenlicht ${def.name}`,
          price: isCurrent ? 0 : def.price,
          enabled: !isCurrent,
          current: isCurrent,
          swatch: def.hex ?? 0x22252a,
          reason: 'Schon verbaut',
        };
      });
    }

    case 'exhaustTip': {
      return EXHAUST_TIPS.map((def) => {
        const isCurrent = def.id === (tuning.exhaustTip ?? 'stock');
        return {
          id: `exhaustTip:${def.id}`,
          label: def.name,
          detail: isCurrent ? 'Aktuell verbaut' : def.description,
          price: isCurrent ? 0 : def.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon verbaut',
        };
      });
    }

    case 'decals': {
      return DECALS.map((def) => {
        const isCurrent = def.id === (tuning.decal ?? 'none');
        return {
          id: `decal:${def.id}`,
          label: def.name,
          detail: isCurrent ? 'Aktuell montiert' : def.description,
          price: isCurrent ? 0 : def.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon montiert',
        };
      });
    }

    case 'interior': {
      return INTERIOR_STYLES.map((def) => {
        const isCurrent = def.id === (tuning.interior ?? 'stock');
        return {
          id: `interior:${def.id}`,
          label: def.name,
          detail: isCurrent ? 'Aktuell verbaut' : def.description,
          price: isCurrent ? 0 : def.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon verbaut',
        };
      });
    }

    case 'turbo': {
      return TURBO_STAGES.map((stage) => {
        const isCurrent = stage.level === tuning.turbo;
        const weaker = stage.level < tuning.turbo;
        return {
          id: `turbo:${stage.level}`,
          label: stage.name,
          detail: isCurrent
            ? 'Aktuell verbaut'
            : weaker
              ? 'Schwächere Stufe – nicht einbaubar'
              : `Mehr Schub · kürzere Ladedauer · längerer Vorrat`,
          price: isCurrent ? 0 : stage.price,
          enabled: !isCurrent && !weaker,
          current: isCurrent,
          reason: weaker ? 'Stärkere Stufe ist schon verbaut' : 'Schon verbaut',
        };
      });
    }

    case 'tires': {
      const flatCount = flatTireCount(vehicle?.flatTireMask ?? 0);
      const tireActions: WorkshopAction[] = [
        {
          id: 'spare:tires',
          label: 'Ersatzreifen montieren',
          detail: flatCount > 0 ? `${flatCount} Reifen platt · alle Reifen wieder heil` : 'Alle Reifen heil',
          price: flatCount > 0 ? SPARE_TIRE_PRICE : 0,
          enabled: flatCount > 0,
          reason: 'Alle Reifen heil',
        },
      ];
      for (const tire of TIRES) {
        const isCurrent = tire.id === tuning.tires;
        tireActions.push({
          id: `tires:${tire.id}`,
          label: tire.name,
          detail: isCurrent
            ? `Aktuell montiert · Grip ×${tire.gripMul.toFixed(2)}`
            : `${tire.description} · Grip ×${tire.gripMul.toFixed(2)}`,
          price: isCurrent ? 0 : tire.price,
          enabled: !isCurrent,
          current: isCurrent,
          swatch: 0x15171b,
          reason: 'Schon montiert',
        });
      }
      for (const rim of RIM_COLORS) {
        const isCurrent = rim.id === tuning.rims;
        tireActions.push({
          id: `rims:${rim.id}`,
          label: `Felgen ${rim.name}`,
          detail: isCurrent ? 'Aktuell montiert' : `Felgenfarbe ${rim.name}`,
          price: isCurrent ? 0 : rim.price,
          enabled: !isCurrent,
          current: isCurrent,
          swatch: rim.hex,
          reason: 'Schon montiert',
        });
      }
      return tireActions;
    }

    case 'brakes': {
      return BRAKE_STAGES.map((stage) => {
        const isCurrent = stage.level === tuning.brakes;
        const weaker = stage.level < tuning.brakes;
        return {
          id: `brakes:${stage.level}`,
          label: stage.name,
          detail: isCurrent
            ? 'Aktuell verbaut'
            : weaker
              ? 'Schwächere Stufe – nicht einbaubar'
              : `Bremsweg −${Math.round((1 - 1 / stage.brakeMul) * 100)} % · stabilere Kurven`,
          price: isCurrent ? 0 : stage.price,
          enabled: !isCurrent && !weaker,
          current: isCurrent,
          reason: weaker ? 'Stärkere Stufe ist schon verbaut' : 'Schon verbaut',
        };
      });
    }

    case 'windows': {
      return WINDOW_TINTS.map((tint) => {
        const isCurrent = tint.id === tuning.tint;
        return {
          id: `tint:${tint.id}`,
          label: `Tönung ${tint.name}`,
          detail: isCurrent ? 'Aktuell montiert' : `Scheiben ${tint.name.toLowerCase()} tönen`,
          price: isCurrent ? 0 : tint.price,
          enabled: !isCurrent,
          current: isCurrent,
          swatch: tint.color,
          reason: 'Schon montiert',
        };
      });
    }

    case 'body': {
      return BODY_KITS.map((kit) => {
        const isCurrent = kit.id === tuning.bodyKit;
        return {
          id: `body:${kit.id}`,
          label: kit.name,
          detail: isCurrent ? 'Aktuell montiert' : kit.description,
          price: isCurrent ? 0 : kit.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon montiert',
        };
      });
    }

    case 'horn': {
      return HORNS.map((horn) => {
        const isCurrent = horn.id === tuning.horn;
        return {
          id: `horn:${horn.id}`,
          label: horn.name,
          detail: isCurrent ? 'Aktuell eingebaut' : horn.description,
          price: isCurrent ? 0 : horn.price,
          enabled: !isCurrent,
          current: isCurrent,
          reason: 'Schon eingebaut',
        };
      });
    }

    case 'vehicles': {
      const actions: WorkshopAction[] = [];
      for (const offer of VEHICLE_OFFERS) {
        const owned = ctx.ownedVehicles.includes(offer.specId);
        const active = ctx.currentSpecId === offer.specId;
        if (owned) {
          actions.push({
            id: `drive:${offer.specId}`,
            label: offer.name,
            detail: active ? 'Aktuell gefahrenes Auto' : `${offer.classLabel} · im Besitz – wechseln`,
            price: 0,
            enabled: !active,
            current: active,
            reason: 'Aktives Auto',
          });
        } else {
          actions.push({
            id: `buy:${offer.specId}`,
            label: offer.name,
            detail: `${offer.classLabel} · kaufen und sofort einsteigen`,
            price: offer.price,
            enabled: true,
          });
        }
      }
      return actions;
    }
  }
}

export interface WorkshopEffect {
  cashDelta: number;
  /** Neues Tuning des Ziel-Autos. */
  tuning?: VehicleTuning;
  /** Neue Lackfarbe (Hex) für Sprayn Effekt/Anzeige. */
  paintColor?: number;
  vehicleHealth?: number;
  /** Alle platten Reifen wieder heil (Werkstatt-Reparatur oder Ersatzreifen). */
  repairTires?: boolean;
  wantedHeat?: number;
  boughtVehicle?: string;
  switchVehicle?: string;
  sound: 'repair' | 'spray' | 'buy';
  stat?: 'repair' | 'repaint' | 'tune';
}

export type WorkshopResult =
  | { ok: true; message: string; effect: WorkshopEffect }
  | { ok: false; message: string };

function parseArg(actionId: string): { kind: string; arg: string } | null {
  const idx = actionId.indexOf(':');
  if (idx <= 0) return null;
  return { kind: actionId.slice(0, idx), arg: actionId.slice(idx + 1) };
}

function priceTag(cash: number): string {
  return ` (${cash} $)`;
}

/** Prüft eine Aktion (Preis, Stand, Geld) und liefert die Wirkung. */
export function evaluateWorkshopAction(
  category: WorkshopCategoryId,
  actionId: string,
  ctx: WorkshopContext,
): WorkshopResult {
  const actions = getWorkshopActions(category, ctx);
  const action = actions.find((candidate) => candidate.id === actionId);
  if (!action) return { ok: false, message: 'Unbekannte Aktion' };
  if (!action.enabled) return { ok: false, message: action.reason ?? 'Nicht verfügbar' };
  if (ctx.cash < action.price) return { ok: false, message: 'Zu wenig Geld' };

  const vehicle = ctx.vehicle;
  const parsed = parseArg(actionId);

  if (category === 'vehicles' && parsed) {
    if (parsed.kind === 'drive') {
      const specId = parsed.arg;
      if (!ctx.ownedVehicles.includes(specId)) return { ok: false, message: 'Auto nicht im Besitz' };
      if (ctx.currentSpecId === specId) return { ok: false, message: 'Aktives Auto' };
      const offer = VEHICLE_OFFERS.find((candidate) => candidate.specId === specId);
      if (!offer || vehiclePrice(specId) === null) return { ok: false, message: 'Unbekanntes Auto' };
      return {
        ok: true,
        message: `Fahrzeug gewechselt: ${offer.name}`,
        effect: { cashDelta: 0, switchVehicle: specId, sound: 'buy' },
      };
    }
    if (parsed.kind === 'buy') {
      const specId = parsed.arg;
      const price = vehiclePrice(specId);
      if (price === null) return { ok: false, message: 'Unbekanntes Auto' };
      if (ctx.ownedVehicles.includes(specId)) return { ok: false, message: 'Schon im Besitz' };
      if (ctx.cash < price) return { ok: false, message: 'Zu wenig Geld' };
      const offer = VEHICLE_OFFERS.find((candidate) => candidate.specId === specId);
      if (!offer) return { ok: false, message: 'Unbekanntes Auto' };
      return {
        ok: true,
        message: `${offer.name} gekauft${priceTag(price)}`,
        effect: { cashDelta: -price, boughtVehicle: specId, switchVehicle: specId, sound: 'buy' },
      };
    }
  }

  if (!vehicle) return { ok: false, message: 'Kein Auto in der Nähe' };
  const tuning: VehicleTuning = { ...vehicle.tuning };

  if (category === 'repair') {
    const flatCount = flatTireCount(vehicle.flatTireMask ?? 0);
    const basePrice = repairPrice(vehicle.health, vehicle.maxHealth);
    const price = basePrice + flatCount * FLAT_TIRE_REPAIR_PRICE;
    if (basePrice <= 0 && flatCount === 0) return { ok: false, message: 'Auto ist wie neu' };
    if (ctx.cash < price) return { ok: false, message: 'Zu wenig Geld' };
    const fixed = flatCount > 0 ? ' · Reifen wieder heil' : '';
    return {
      ok: true,
      message: `Auto repariert${fixed}${priceTag(price)}`,
      effect: {
        cashDelta: -price,
        vehicleHealth: vehicle.maxHealth,
        repairTires: true,
        sound: 'repair',
        stat: 'repair',
      },
    };
  }

  if (!parsed) return { ok: false, message: 'Unbekannte Aktion' };

  switch (category) {
    case 'paint': {
      if (parsed.kind === 'finish') {
        const def = PAINT_FINISHES.find((candidate) => candidate.id === parsed.arg);
        if (!def) return { ok: false, message: 'Unbekannte Lackart' };
        if (tuning.finish === def.id) return { ok: false, message: 'Schon lackiert' };
        const price = paintPrice(def.id);
        if (ctx.cash < price) return { ok: false, message: 'Zu wenig Geld' };
        tuning.finish = def.id as PaintFinish;
        const newHeat = repaintHeatAfter(ctx.wantedHeat);
        const lowered = newHeat < ctx.wantedHeat;
        return {
          ok: true,
          message: lowered
            ? `${def.name} lackiert · Fahndung -1 Stern${priceTag(price)}`
            : `${def.name} lackiert${priceTag(price)}`,
          effect: {
            cashDelta: -price,
            tuning,
            paintColor: tuning.color ?? vehicle.color,
            wantedHeat: newHeat,
            sound: 'spray',
            stat: 'repaint',
          },
        };
      }
      if (parsed.kind === 'paint') {
        const hex = Number.parseInt(parsed.arg, 10);
        if (!Number.isFinite(hex) || hex < 0 || hex > 0xffffff) return { ok: false, message: 'Unbekannte Farbe' };
        const tone = PAINT_TONES.find((candidate) => candidate.hex === hex);
        if (!tone) return { ok: false, message: 'Unbekannte Farbe' };
        const finishDef = PAINT_FINISHES.find((f) => f.id === tuning.finish) ?? PAINT_FINISHES[0]!;
        const price = paintPrice(finishDef.id);
        if (ctx.cash < price) return { ok: false, message: 'Zu wenig Geld' };
        tuning.color = hex;
        const newHeat = repaintHeatAfter(ctx.wantedHeat);
        const lowered = newHeat < ctx.wantedHeat;
        return {
          ok: true,
          message: lowered
            ? `${tone.name} lackiert (${finishDef.name}) · Fahndung -1 Stern${priceTag(price)}`
            : `${tone.name} lackiert (${finishDef.name})${priceTag(price)}`,
          effect: {
            cashDelta: -price,
            tuning,
            paintColor: hex,
            wantedHeat: newHeat,
            sound: 'spray',
            stat: 'repaint',
          },
        };
      }
      if (parsed.kind === 'accent') {
        if (parsed.arg === 'off') {
          if (tuning.accentColor === null) return { ok: false, message: 'Keine Zweitfarbe aktiv' };
          tuning.accentColor = null;
          return {
            ok: true,
            message: 'Zweifarbe entfernt',
            effect: { cashDelta: 0, tuning, sound: 'spray', stat: 'repaint' },
          };
        }
        const hex = Number.parseInt(parsed.arg, 10);
        if (!Number.isFinite(hex) || hex < 0 || hex > 0xffffff) return { ok: false, message: 'Unbekannte Farbe' };
        const tone = PAINT_TONES.find((candidate) => candidate.hex === hex);
        if (!tone) return { ok: false, message: 'Unbekannte Farbe' };
        if (tuning.accentColor === hex) return { ok: false, message: 'Schon lackiert' };
        if (ctx.cash < ACCENT_PAINT_PRICE) return { ok: false, message: 'Zu wenig Geld' };
        tuning.accentColor = hex;
        const newHeat = repaintHeatAfter(ctx.wantedHeat);
        return {
          ok: true,
          message: `Zweitfarbe ${tone.name} lackiert${priceTag(ACCENT_PAINT_PRICE)}`,
          effect: {
            cashDelta: -ACCENT_PAINT_PRICE,
            tuning,
            paintColor: tuning.color ?? vehicle.color,
            wantedHeat: newHeat,
            sound: 'spray',
            stat: 'repaint',
          },
        };
      }
      break;
    }
    case 'exhaust': {
      const level = Number.parseInt(parsed.arg, 10);
      const stage = EXHAUST_STAGES.find((candidate) => candidate.level === level);
      if (!stage) return { ok: false, message: 'Unbekannte Auspuffstufe' };
      if ((tuning.exhaust ?? 0) === level) return { ok: false, message: 'Schon verbaut' };
      if (level < (tuning.exhaust ?? 0)) return { ok: false, message: 'Stärkere Stufe ist schon verbaut' };
      if (ctx.cash < stage.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.exhaust = level;
      return {
        ok: true,
        message: `${stage.name} montiert${priceTag(stage.price)}`,
        effect: { cashDelta: -stage.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'gearbox': {
      const level = Number.parseInt(parsed.arg, 10);
      const stage = GEARBOX_STAGES.find((candidate) => candidate.level === level);
      if (!stage) return { ok: false, message: 'Unbekannte Getriebestufe' };
      if ((tuning.gearbox ?? 0) === level) return { ok: false, message: 'Schon verbaut' };
      if (level < (tuning.gearbox ?? 0)) return { ok: false, message: 'Stärkere Stufe ist schon verbaut' };
      if (ctx.cash < stage.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.gearbox = level;
      return {
        ok: true,
        message: `${stage.name} eingebaut${priceTag(stage.price)}`,
        effect: { cashDelta: -stage.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'suspension': {
      const level = Number.parseInt(parsed.arg, 10);
      const stage = SUSPENSION_STAGES.find((candidate) => candidate.level === level);
      if (!stage) return { ok: false, message: 'Unbekannte Fahrwerksstufe' };
      if ((tuning.suspension ?? 0) === level) return { ok: false, message: 'Schon verbaut' };
      if (level < (tuning.suspension ?? 0)) return { ok: false, message: 'Stärkere Stufe ist schon verbaut' };
      if (ctx.cash < stage.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.suspension = level;
      return {
        ok: true,
        message: `${stage.name} eingebaut${priceTag(stage.price)}`,
        effect: { cashDelta: -stage.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'rims': {
      if (parsed.kind === 'rimStyle') {
        const design = RIM_DESIGNS.find((candidate) => candidate.id === parsed.arg);
        if (!design) return { ok: false, message: 'Unbekanntes Felgendesign' };
        if ((tuning.rimStyle ?? 'stock') === design.id) return { ok: false, message: 'Schon montiert' };
        if (ctx.cash < design.price) return { ok: false, message: 'Zu wenig Geld' };
        tuning.rimStyle = design.id as RimDesignId;
        return {
          ok: true,
          message: `${design.name} montiert${priceTag(design.price)}`,
          effect: { cashDelta: design.price === 0 ? 0 : -design.price, tuning, sound: 'buy', stat: 'tune' },
        };
      }
      if (parsed.kind === 'rimSize') {
        const level = Number.parseInt(parsed.arg, 10);
        const size = RIM_SIZES.find((candidate) => candidate.level === level);
        if (!size) return { ok: false, message: 'Unbekannte Felgengröße' };
        if ((tuning.rimSize ?? 0) === level) return { ok: false, message: 'Schon montiert' };
        if (ctx.cash < size.price) return { ok: false, message: 'Zu wenig Geld' };
        tuning.rimSize = level;
        return {
          ok: true,
          message: `${size.name} montiert${priceTag(size.price)}`,
          effect: { cashDelta: size.price === 0 ? 0 : -size.price, tuning, sound: 'buy', stat: 'tune' },
        };
      }
      break;
    }
    case 'spoiler': {
      const def = SPOILERS.find((candidate) => candidate.id === parsed.arg);
      if (!def) return { ok: false, message: 'Unbekannter Spoiler' };
      if ((tuning.spoiler ?? 'none') === def.id) return { ok: false, message: 'Schon montiert' };
      if (ctx.cash < def.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.spoiler = def.id as SpoilerId;
      return {
        ok: true,
        message: def.price === 0 ? 'Spoiler entfernt' : `${def.name} montiert${priceTag(def.price)}`,
        effect: { cashDelta: def.price === 0 ? 0 : -def.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'skirts': {
      const def = SKIRTS.find((candidate) => candidate.id === parsed.arg);
      if (!def) return { ok: false, message: 'Unbekannte Schweller' };
      if ((tuning.skirts ?? 'none') === def.id) return { ok: false, message: 'Schon montiert' };
      if (ctx.cash < def.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.skirts = def.id as SkirtId;
      return {
        ok: true,
        message: def.price === 0 ? 'Seitenschweller entfernt' : `${def.name} montiert${priceTag(def.price)}`,
        effect: { cashDelta: def.price === 0 ? 0 : -def.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'scoop': {
      const def = SCOOPS.find((candidate) => candidate.id === parsed.arg);
      if (!def) return { ok: false, message: 'Unbekannte Lufthutze' };
      if ((tuning.scoop ?? 'none') === def.id) return { ok: false, message: 'Schon montiert' };
      if (ctx.cash < def.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.scoop = def.id as ScoopId;
      return {
        ok: true,
        message: def.price === 0 ? 'Lufthutze entfernt' : `${def.name} montiert${priceTag(def.price)}`,
        effect: { cashDelta: def.price === 0 ? 0 : -def.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'underglow': {
      const def = UNDERGLOWS.find((candidate) => candidate.id === parsed.arg);
      if (!def) return { ok: false, message: 'Unbekanntes Unterbodenlicht' };
      if ((tuning.underglow ?? 'off') === def.id) return { ok: false, message: 'Schon verbaut' };
      if (ctx.cash < def.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.underglow = def.id as UnderglowId;
      return {
        ok: true,
        message: def.price === 0 ? 'Unterbodenlicht ausgebaut' : `${def.name} verbaut${priceTag(def.price)}`,
        effect: { cashDelta: def.price === 0 ? 0 : -def.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'exhaustTip': {
      const def = EXHAUST_TIPS.find((candidate) => candidate.id === parsed.arg);
      if (!def) return { ok: false, message: 'Unbekannte Endrohre' };
      if ((tuning.exhaustTip ?? 'stock') === def.id) return { ok: false, message: 'Schon verbaut' };
      if (ctx.cash < def.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.exhaustTip = def.id as ExhaustTipId;
      return {
        ok: true,
        message: def.price === 0 ? 'Serien-Endrohr montiert' : `${def.name} montiert${priceTag(def.price)}`,
        effect: { cashDelta: def.price === 0 ? 0 : -def.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'decals': {
      const def = DECALS.find((candidate) => candidate.id === parsed.arg);
      if (!def) return { ok: false, message: 'Unbekannter Aufkleber' };
      if ((tuning.decal ?? 'none') === def.id) return { ok: false, message: 'Schon montiert' };
      if (ctx.cash < def.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.decal = def.id as DecalId;
      return {
        ok: true,
        message: def.price === 0 ? 'Aufkleber entfernt' : `${def.name} aufgeklebt${priceTag(def.price)}`,
        effect: { cashDelta: def.price === 0 ? 0 : -def.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'interior': {
      const def = INTERIOR_STYLES.find((candidate) => candidate.id === parsed.arg);
      if (!def) return { ok: false, message: 'Unbekannter Innenraum' };
      if ((tuning.interior ?? 'stock') === def.id) return { ok: false, message: 'Schon verbaut' };
      if (ctx.cash < def.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.interior = def.id as InteriorStyleId;
      return {
        ok: true,
        message: def.price === 0 ? 'Serien-Innenraum eingebaut' : `${def.name} eingebaut${priceTag(def.price)}`,
        effect: { cashDelta: def.price === 0 ? 0 : -def.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'engine': {
      const level = Number.parseInt(parsed.arg, 10);
      const stage = ENGINE_STAGES.find((candidate) => candidate.level === level);
      if (!stage) return { ok: false, message: 'Unbekannte Motorstufe' };
      if (tuning.engine === level) return { ok: false, message: 'Schon verbaut' };
      if (level < tuning.engine) return { ok: false, message: 'Stärkere Stufe ist schon verbaut' };
      if (ctx.cash < stage.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.engine = level;
      return {
        ok: true,
        message: `${stage.name} eingebaut (+${Math.round((stage.accelMul - 1) * 100)} % Beschleunigung, +${stage.topSpeedKmh} km/h)${priceTag(stage.price)}`,
        effect: { cashDelta: -stage.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'turbo': {
      const level = Number.parseInt(parsed.arg, 10);
      const stage = TURBO_STAGES.find((candidate) => candidate.level === level);
      if (!stage) return { ok: false, message: 'Unbekannte Turbostufe' };
      if (tuning.turbo === level) return { ok: false, message: 'Schon verbaut' };
      if (level < tuning.turbo) return { ok: false, message: 'Stärkere Stufe ist schon verbaut' };
      if (ctx.cash < stage.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.turbo = level;
      return {
        ok: true,
        message: `${stage.name} eingebaut${priceTag(stage.price)}`,
        effect: { cashDelta: -stage.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'tires': {
      if (parsed.kind === 'spare') {
        const flatCount = flatTireCount(vehicle.flatTireMask ?? 0);
        if (flatCount === 0) return { ok: false, message: 'Alle Reifen heil' };
        if (ctx.cash < SPARE_TIRE_PRICE) return { ok: false, message: 'Zu wenig Geld' };
        return {
          ok: true,
          message: `Ersatzreifen montiert – alle Reifen wieder heil${priceTag(SPARE_TIRE_PRICE)}`,
          effect: { cashDelta: -SPARE_TIRE_PRICE, repairTires: true, sound: 'repair', stat: 'repair' },
        };
      }
      if (parsed.kind === 'rims') {
        const rim = RIM_COLORS.find((candidate) => candidate.id === parsed.arg);
        if (!rim) return { ok: false, message: 'Unbekannte Felgenfarbe' };
        if (tuning.rims === rim.id) return { ok: false, message: 'Schon montiert' };
        if (ctx.cash < rim.price) return { ok: false, message: 'Zu wenig Geld' };
        tuning.rims = rim.id as RimColorId;
        return {
          ok: true,
          message: `Felgen in ${rim.name} montiert${priceTag(rim.price)}`,
          effect: { cashDelta: rim.price === 0 ? 0 : -rim.price, tuning, sound: 'buy', stat: 'tune' },
        };
      }
      const tire = TIRES.find((candidate) => candidate.id === parsed.arg);
      if (!tire) return { ok: false, message: 'Unbekannter Reifentyp' };
      if (tuning.tires === tire.id) return { ok: false, message: 'Schon montiert' };
      if (ctx.cash < tire.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.tires = tire.id as TireKind;
      return {
        ok: true,
        message: `${tire.name} montiert${priceTag(tire.price)}`,
        effect: { cashDelta: -tire.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'brakes': {
      const level = Number.parseInt(parsed.arg, 10);
      const stage = BRAKE_STAGES.find((candidate) => candidate.level === level);
      if (!stage) return { ok: false, message: 'Unbekannte Bremsstufe' };
      if (tuning.brakes === level) return { ok: false, message: 'Schon verbaut' };
      if (level < tuning.brakes) return { ok: false, message: 'Stärkere Stufe ist schon verbaut' };
      if (ctx.cash < stage.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.brakes = level;
      return {
        ok: true,
        message: `${stage.name} eingebaut${priceTag(stage.price)}`,
        effect: { cashDelta: -stage.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'windows': {
      const tint = WINDOW_TINTS.find((candidate) => candidate.id === parsed.arg);
      if (!tint) return { ok: false, message: 'Unbekannte Tönung' };
      if (tuning.tint === tint.id) return { ok: false, message: 'Schon montiert' };
      if (ctx.cash < tint.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.tint = tint.id as WindowTint;
      return {
        ok: true,
        message: `Scheiben ${tint.name.toLowerCase()} getönt${priceTag(tint.price)}`,
        effect: { cashDelta: -tint.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'body': {
      const kit = BODY_KITS.find((candidate) => candidate.id === parsed.arg);
      if (!kit) return { ok: false, message: 'Unbekanntes Anbauteil' };
      if (tuning.bodyKit === kit.id) return { ok: false, message: 'Schon montiert' };
      if (ctx.cash < kit.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.bodyKit = kit.id as BodyKitId;
      return {
        ok: true,
        message:
          kit.id === 'none'
            ? 'Anbauteile abmontiert'
            : `${kit.name} montiert${priceTag(kit.price)}`,
        effect: { cashDelta: kit.price === 0 ? 0 : -kit.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    case 'horn': {
      const horn = HORNS.find((candidate) => candidate.id === parsed.arg);
      if (!horn) return { ok: false, message: 'Unbekannte Hupe' };
      if (tuning.horn === horn.id) return { ok: false, message: 'Schon eingebaut' };
      if (ctx.cash < horn.price) return { ok: false, message: 'Zu wenig Geld' };
      tuning.horn = horn.id as HornTone;
      return {
        ok: true,
        message: `${horn.name} eingebaut${priceTag(horn.price)}`,
        effect: { cashDelta: -horn.price, tuning, sound: 'buy', stat: 'tune' },
      };
    }
    default:
      break;
  }
  return { ok: false, message: 'Unbekannte Aktion' };
}

/** Effekt eines Werkstatt-Teils in klaren Worten, z. B. "+8 % Leistung · +10 km/h Spitze". */
export function workshopEffectText(category: WorkshopCategoryId, actionId: string): string {
  const parsed = parseArg(actionId);
  if (!parsed) return '';
  const pct = (mul: number): number => Math.round((mul - 1) * 100);
  if (category === 'engine') {
    const stage = ENGINE_STAGES.find((s) => s.level === Number(parsed.arg));
    if (stage) return `+${pct(stage.accelMul)} % Leistung · +${stage.topSpeedKmh} km/h Spitze`;
  }
  if (category === 'exhaust') {
    const stage = EXHAUST_STAGES.find((s) => s.level === Number(parsed.arg));
    if (stage) return `+${pct(stage.accelMul)} % Leistung · +${stage.topSpeedKmh} km/h · sportlicherer Klang`;
  }
  if (category === 'gearbox') {
    const stage = GEARBOX_STAGES.find((s) => s.level === Number(parsed.arg));
    if (stage) return `+${pct(stage.accelMul)} % Leistung · ${Math.round((1 - stage.shiftTimeMul) * 100)} % kürzere Schaltpausen`;
  }
  if (category === 'turbo') {
    const stage = TURBO_STAGES.find((s) => s.level === Number(parsed.arg));
    if (stage) return `+${pct(stage.thrustMul)} % Nitro-Schub · +${pct(stage.topMul)} % Nitro-Spitze · längerer Vorrat`;
  }
  if (category === 'suspension') {
    const stage = SUSPENSION_STAGES.find((s) => s.level === Number(parsed.arg));
    if (stage) {
      const harder = Math.round((1 - stage.bodyRollMul) * 100);
      const lower = stage.level === 0 ? 0 : stage.level === 1 ? 3 : 6;
      return `${lower > 0 ? `ca. ${lower} cm tiefer · ` : ''}${harder > 0 ? `${harder} % härter · ` : ''}+${pct(stage.gripMul)} % Grip · +${pct(stage.steerMul)} % Lenkung`;
    }
  }
  if (category === 'tires') {
    if (parsed.kind === 'tires') {
      const tire = TIRES.find((t) => t.id === parsed.arg);
      if (tire) {
        if (tire.id === 'standard') return 'Serienreifen (100 % Grip)';
        const extra = tire.id === 'offroad' ? ' · besser auf Schotter und Gras' : ' · mehr Seitenhalt in Kurven';
        return `${tire.gripMul >= 1 ? '+' : ''}${pct(tire.gripMul)} % Grip${extra}`;
      }
    }
    if (parsed.kind === 'rims') {
      const rim = RIM_COLORS.find((r) => r.id === parsed.arg);
      if (rim) return `Felgenfarbe ${rim.name} (Optik)`;
    }
    if (parsed.kind === 'spare') return 'Alle platten Reifen wieder heil';
  }
  if (category === 'brakes') {
    const stage = BRAKE_STAGES.find((s) => s.level === Number(parsed.arg));
    if (stage) return `+${pct(stage.brakeMul)} % Bremskraft · +${pct(stage.steerMul)} % Lenkung`;
  }
  if (category === 'rims') {
    if (parsed.kind === 'rimStyle') {
      const design = RIM_DESIGNS.find((d) => d.id === parsed.arg);
      if (design) return `${design.name} (Optik)`;
    }
    if (parsed.kind === 'rimSize') {
      const size = RIM_SIZES.find((s) => s.level === Number(parsed.arg));
      if (size) return `+${Math.round((size.scale - 1) * 100)} % Felgengröße · +${pct(size.gripMul)} % Grip`;
    }
  }
  if (category === 'windows') {
    const tint = WINDOW_TINTS.find((t) => t.id === parsed.arg);
    if (tint) return `Scheiben ${Math.round(tint.opacity * 100)} % abgedunkelt (Optik)`;
  }
  if (category === 'spoiler') {
    const def = SPOILERS.find((s) => s.id === parsed.arg);
    if (def) return def.id === 'none' ? 'Ohne Spoiler (Optik)' : `${def.name}: Heckflügel-Optik`;
  }
  if (category === 'paint') {
    if (parsed.kind === 'finish') {
      const def = PAINT_FINISHES.find((f) => f.id === parsed.arg);
      if (def) return `Lackart ${def.name} (Optik)`;
    }
    if (parsed.kind === 'paint') {
      const tone = PAINT_TONES.find((t) => t.hex === Number(parsed.arg));
      if (tone) return `Farbe ${tone.name} (Optik)`;
    }
    if (parsed.kind === 'accent') return parsed.arg === 'off' ? 'Zweifarbe entfernen' : 'Zweifarben-Lack (Optik)';
  }
  if (category === 'body') {
    const kit = BODY_KITS.find((k) => k.id === parsed.arg);
    if (kit) return kit.id === 'none' ? 'Anbauteile abmontieren' : `${kit.name} (Optik)`;
  }
  if (category === 'exhaustTip') {
    const tip = EXHAUST_TIPS.find((e) => e.id === parsed.arg);
    if (tip) return `${tip.name} (Optik)`;
  }
  if (category === 'decals') {
    const def = DECALS.find((d) => d.id === parsed.arg);
    if (def) return def.id === 'none' ? 'Aufkleber entfernen (Optik)' : `${def.name} (Optik)`;
  }
  if (category === 'interior') {
    const def = INTERIOR_STYLES.find((i) => i.id === parsed.arg);
    if (def) return `${def.name} (Optik)`;
  }
  if (category === 'underglow') {
    const def = UNDERGLOWS.find((u) => u.id === parsed.arg);
    if (def) return def.id === 'off' ? 'Unterbodenlicht aus' : `${def.name} (Optik)`;
  }
  if (category === 'skirts') {
    const def = SKIRTS.find((s) => s.id === parsed.arg);
    if (def) return def.id === 'none' ? 'Schweller abmontieren' : `${def.name} (Optik)`;
  }
  if (category === 'scoop') {
    const def = SCOOPS.find((s) => s.id === parsed.arg);
    if (def) return def.id === 'none' ? 'Hutze abmontieren' : `${def.name} (Optik)`;
  }
  if (category === 'horn') {
    const def = HORNS.find((h) => h.id === parsed.arg);
    if (def) return def.id === 'standard' ? 'Serien-Hupe' : `${def.name}: ${def.description}`;
  }
  if (category === 'repair') return 'Auto auf 100 % · Reifen wieder heil';
  return '';
}

/** Für Tests/Hinweise: alle Preise sind positiv und Tuning-Kosten liegen im Rahmen. */
export const WORKSHOP_REPAINT_RANGE = { min: 100, max: 220 } as const;
export { REPAINT_MAX_HEAT };
