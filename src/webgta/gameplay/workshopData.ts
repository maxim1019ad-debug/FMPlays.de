import {
  BODY_KITS,
  BRAKE_STAGES,
  ENGINE_STAGES,
  HORNS,
  PAINT_FINISHES,
  PAINT_TONES,
  RIM_COLORS,
  TIRES,
  TURBO_STAGES,
  VEHICLE_OFFERS,
  WINDOW_TINTS,
  defaultTuning,
  paintPrice,
  vehiclePrice,
  type BodyKitId,
  type HornTone,
  type PaintFinish,
  type RimColorId,
  type TireKind,
  type VehicleTuning,
  type WindowTint,
} from '../vehicle/tuning';
import { REPAINT_MAX_HEAT, repaintHeatAfter, repairPrice } from './shopData';

/**
 * Reine Logik des großen Werkstatt-Panels "Schrauberei Kalle" (ohne Three/DOM).
 * Die kleine Laden-Logik in shopData.ts bleibt für Hinweis und alte Tests erhalten.
 */

export type WorkshopCategoryId =
  | 'repair'
  | 'paint'
  | 'engine'
  | 'turbo'
  | 'tires'
  | 'brakes'
  | 'windows'
  | 'body'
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
  { id: 'turbo', label: 'Turbo/Nitro' },
  { id: 'tires', label: 'Reifen & Felgen' },
  { id: 'brakes', label: 'Bremsen' },
  { id: 'windows', label: 'Scheiben' },
  { id: 'body', label: 'Spoiler' },
  { id: 'horn', label: 'Hupe' },
  { id: 'vehicles', label: 'Fahrzeuge' },
];

export interface WorkshopVehicleContext {
  specId: string;
  name: string;
  health: number;
  maxHealth: number;
  /** Aktuelle Lackfarbe (Hex). */
  color: number;
  tuning: VehicleTuning;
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
      const price = repairPrice(vehicle.health, vehicle.maxHealth);
      if (price <= 0) {
        return [
          { id: 'repair', label: 'Reparieren', detail: 'Auto ist wie neu', price: 0, enabled: false, reason: 'Auto ist wie neu' },
        ];
      }
      return [
        {
          id: 'repair',
          label: 'Reparieren',
          detail: `Auto auf 100 % · ${Math.round(vehicle.health)}/${Math.round(vehicle.maxHealth)} HP`,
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
      const tireActions: WorkshopAction[] = TIRES.map((tire) => {
        const isCurrent = tire.id === tuning.tires;
        return {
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
        };
      });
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
    const price = repairPrice(vehicle.health, vehicle.maxHealth);
    if (price <= 0) return { ok: false, message: 'Auto ist wie neu' };
    if (ctx.cash < price) return { ok: false, message: 'Zu wenig Geld' };
    return {
      ok: true,
      message: `Auto repariert${priceTag(price)}`,
      effect: { cashDelta: -price, vehicleHealth: vehicle.maxHealth, sound: 'repair', stat: 'repair' },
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
      break;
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

/** Für Tests/Hinweise: alle Preise sind positiv und Tuning-Kosten liegen im Rahmen. */
export const WORKSHOP_REPAINT_RANGE = { min: 100, max: 220 } as const;
export { REPAINT_MAX_HEAT };
