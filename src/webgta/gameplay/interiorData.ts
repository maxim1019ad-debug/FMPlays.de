import { MILITARY_ONLY_SPEC_IDS, VEHICLE_OFFERS, vehiclePrice } from '../vehicle/tuning';
import type { ShopId } from './shopData';

/**
 * Reine Daten und Logik für begehbare Gebäude und das Autohaus "Autohaus Neon Bay"
 * (ohne Three/DOM, damit testbar). Die 3D-/DOM-Umsetzung liegt in Interiors.ts und Autohaus.ts.
 */

export type InteriorId =
  | 'workshop'
  | 'weaponShop'
  | 'ammuNeon'
  | 'foodStand'
  | 'autohaus'
  | 'lobby'
  | 'cafe'
  | 'harborBar'
  | 'shop247'
  | 'restaurant'
  | 'policeStation'
  | 'gasStation'
  | 'casino'
  | 'cinema'
  | 'neonBowl'
  | 'billiardClub'
  | 'arcadeHall'
  | 'clothingShop'
  | 'barberShop'
  | 'moebelhaus'
  | 'landBarn'
  | 'landInn'
  | 'landRast'
  | 'airportTerminal'
  | 'bank';

export type InteriorTheme =
  | 'garage'
  | 'gunshop'
  | 'ammuNeon'
  | 'imbiss'
  | 'showroom'
  | 'lobby'
  | 'cafe'
  | 'bar'
  | 'store'
  | 'restaurant'
  | 'police'
  | 'gas'
  | 'casino'
  | 'cinema'
  | 'bowling'
  | 'billiard'
  | 'arcade'
  | 'clothing'
  | 'barber'
  | 'moebel'
  | 'barn'
  | 'inn'
  | 'rasthof'
  | 'airport'
  | 'bank';

export interface InteriorDef {
  id: InteriorId;
  /** Name am Schild / auf der Minimap. */
  name: string;
  /** Kurzname für das Schild auf der Minimap. */
  shortName: string;
  district: string;
  /** Türposition in der Welt (auf dem Gehweg / der Promenade). */
  doorX: number;
  doorZ: number;
  /** Blickrichtung der Tür nach draußen (Spieler schaut beim Verlassen in diese Richtung). */
  doorYaw: number;
  /** Radius in Metern, in dem der Betreten-Hinweis erscheint. */
  radius: number;
  color: number;
  accent: string;
  /** Öffnet an der Theke das bestehende Ladenpanel (Werkstatt, Waffen, Imbiss). */
  shopId?: ShopId;
  /** Öffnet an der Theke das Autohaus-Panel. */
  autohaus?: boolean;
  /** Öffnet an der Theke das Flughafen-Panel (Flugschule, Hangar, Herausforderungen, ab v3.7). */
  flightSchool?: boolean;
  /** Öffnet am Schalter die Handy-App „Bank“ (Konten, Kredit, Immobilien, ab v9.9). */
  bankBranch?: boolean;
  /** Öffnet an der Theke das Freizeit-Mini-Spiel (ab v4.4). */
  minigame?: 'bowling' | 'darts' | 'billiards' | 'arcade';
  /** Öffnet an der Theke Bekleidungsgeschäft bzw. Friseur (ab v5.6). */
  appearanceShop?: 'clothing' | 'barber';
  /** Öffnet an der Theke den Möbelkatalog für die eigene Wohnung (ab v6.3). */
  furnitureStore?: boolean;
  npcName: string;
  npcRole: string;
  npcLine: string;
  theme: InteriorTheme;
  /** Innenraum-Maße in Metern. */
  width: number;
  depth: number;
  height: number;
}

export const AUTOHAUS_ID: InteriorId = 'autohaus';
export const AUTOHAUS_NAME = 'Autohaus Neon Bay';
export const AUTOHAUS_OWNER = 'Herr Brandt';
/** Verkauf bringt 60 % des Kaufpreises. */
export const SELL_RATE = 0.6;
/** Abstand vor der Tür, an dem der Spieler nach dem Verlassen steht. */
export const DOOR_EXIT_OFFSET = 1.3;

export const INTERIORS: readonly InteriorDef[] = [
  {
    id: 'workshop',
    name: 'Schrauberei Kalle',
    shortName: 'Kalle',
    district: 'Eisenkai',
    doorX: -234,
    doorZ: 200,
    doorYaw: Math.PI / 2,
    radius: 3.4,
    color: 0xff8a3d,
    accent: '#ff8a3d',
    shopId: 'workshop',
    npcName: 'Kalle',
    npcRole: 'Werkstattmeister',
    npcLine: '„Stell dein Auto rein – Tuning, Lack und Reparatur laufen über die Theke.“',
    theme: 'garage',
    width: 15,
    depth: 12,
    height: 4.4,
  },
  {
    id: 'weaponShop',
    name: 'Eisen & Oel',
    shortName: 'E&O',
    district: 'Palmenhain',
    doorX: 246,
    doorZ: -196,
    doorYaw: -Math.PI / 2,
    radius: 3.4,
    color: 0xb388ff,
    accent: '#b388ff',
    shopId: 'weaponShop',
    npcName: 'Herr Voss',
    npcRole: 'Waffenhändler',
    npcLine: '„Munition und Waffen gibt es an der Theke.“',
    theme: 'gunshop',
    width: 13,
    depth: 11,
    height: 3.4,
  },
  {
    id: 'ammuNeon',
    name: 'Ammu-Neon',
    shortName: 'Ammu',
    district: 'Marktweg · Neon Bay',
    doorX: -24,
    doorZ: 16,
    doorYaw: Math.PI,
    radius: 3.6,
    color: 0x7dffb2,
    accent: '#7dffb2',
    shopId: 'weaponShop',
    npcName: 'Mara Voss',
    npcRole: 'Waffenmeisterin',
    npcLine: '„Waffen, Munition, Upgrades und Schutzausrüstung gibt es an der Theke. Der Schießstand ist hinten links.“',
    theme: 'ammuNeon',
    width: 17,
    depth: 14,
    height: 3.6,
  },
  {
    id: 'foodStand',
    name: 'Kuestenwurst',
    shortName: 'Wurst',
    district: 'Lagunenbucht',
    doorX: 300,
    doorZ: 648,
    doorYaw: Math.PI,
    radius: 3.4,
    color: 0xff6fb5,
    accent: '#ff6fb5',
    shopId: 'foodStand',
    npcName: 'Frau Petersen',
    npcRole: 'Imbiss-Chefin',
    npcLine: '„Der Grill läuft – Hotdogs gibt es an der Theke.“',
    theme: 'imbiss',
    width: 12,
    depth: 10,
    height: 3.2,
  },
  {
    id: 'autohaus',
    name: AUTOHAUS_NAME,
    shortName: 'Autohaus',
    district: 'Neon Heights · Skyline-Allee',
    doorX: -150.4,
    doorZ: -280,
    doorYaw: -Math.PI / 2,
    radius: 3.6,
    color: 0x35d7ff,
    accent: '#35d7ff',
    autohaus: true,
    npcName: AUTOHAUS_OWNER,
    npcRole: 'Inhaber',
    npcLine: '„Willkommen bei Autohaus Neon Bay. Die Ausstellung steht vor der Tür.“',
    theme: 'showroom',
    width: 16,
    depth: 13,
    height: 4.6,
  },
  {
    id: 'lobby',
    name: 'Neon Heights Tower',
    shortName: 'Lobby',
    district: 'Neon Heights',
    doorX: -169.5,
    doorZ: -200,
    doorYaw: Math.PI / 2,
    radius: 3.4,
    color: 0xffd27a,
    accent: '#ffd27a',
    npcName: 'Frau Yilmaz',
    npcRole: 'Empfang',
    npcLine: '„Willkommen im Neon Heights Tower. Der Aufzug ist gerade außer Betrieb.“',
    theme: 'lobby',
    width: 14,
    depth: 12,
    height: 4.8,
  },
  {
    id: 'cafe',
    name: 'Café Palmenhof',
    shortName: 'Café',
    district: 'Palmenhain',
    doorX: 168.8,
    doorZ: -180,
    doorYaw: -Math.PI / 2,
    radius: 3.2,
    color: 0xf6b26b,
    accent: '#f6b26b',
    npcName: 'Luca',
    npcRole: 'Barista',
    npcLine: '„Frischer Kaffee und Kuchen – setz dich gern.“',
    theme: 'cafe',
    width: 13,
    depth: 11,
    height: 3.4,
  },
  {
    id: 'harborBar',
    name: 'Kneipe Zum Rostigen Anker',
    shortName: 'Kneipe',
    district: 'Eisenkai · Hafen',
    doorX: -200,
    doorZ: 648,
    doorYaw: Math.PI,
    radius: 3.4,
    color: 0xff5a5f,
    accent: '#ff5a5f',
    npcName: 'Wirtin Ria',
    npcRole: 'Wirtin',
    npcLine: '„Setz dich an die Theke, der Anker hat immer offen.“',
    theme: 'bar',
    width: 13,
    depth: 11,
    height: 3.6,
  },
  {
    id: 'shop247',
    name: '24/7 Späti Palmenhain',
    shortName: '24/7',
    district: 'Palmenhain',
    doorX: 40,
    doorZ: -86.2,
    doorYaw: 0,
    radius: 3.2,
    color: 0x7dffb2,
    accent: '#7dffb2',
    npcName: 'Tim',
    npcRole: 'Kassierer',
    npcLine: '„Offen rund um die Uhr – Regale sind links und rechts.“',
    theme: 'store',
    width: 13,
    depth: 11,
    height: 3.2,
  },
  {
    id: 'restaurant',
    name: 'Restaurant Krone & Kelle',
    shortName: 'Krone',
    district: 'Altstadt · Kronenviertel',
    doorX: -169.2,
    doorZ: -680,
    doorYaw: Math.PI / 2,
    radius: 3.4,
    color: 0xffb86b,
    accent: '#ffb86b',
    npcName: 'Sonja Lindqvist',
    npcRole: 'Kellnerin',
    npcLine: '„Nimm Platz, die Küche hat bis Mitternacht offen.“',
    theme: 'restaurant',
    width: 15,
    depth: 12,
    height: 4.2,
  },
  {
    id: 'policeStation',
    name: 'Polizeiwache Altstadt',
    shortName: 'Polizei',
    district: 'Altstadt · Kronenviertel',
    doorX: 169.2,
    doorZ: -680,
    doorYaw: -Math.PI / 2,
    radius: 3.4,
    color: 0x4d8cff,
    accent: '#4d8cff',
    npcName: 'Wachtmeisterin Berg',
    npcRole: 'Wachdienst',
    npcLine: '„Anzeigen und Führerscheine bitte an die Theke.“',
    theme: 'police',
    width: 14,
    depth: 12,
    height: 4.0,
  },
  {
    id: 'gasStation',
    name: 'Tankstelle Lindenhof',
    shortName: 'Tanke',
    district: 'Lindenpark',
    doorX: -646.2,
    doorZ: 40,
    doorYaw: Math.PI / 2,
    radius: 3.4,
    color: 0x7dffb2,
    accent: '#7dffb2',
    npcName: 'Onur Yildirim',
    npcRole: 'Pächter',
    npcLine: '„Sprit gibt es draußen an der Säule, im Shop Snacks und Kaffee.“',
    theme: 'gas',
    width: 13,
    depth: 11,
    height: 3.6,
  },
  {
    id: 'casino',
    name: 'Casino Neon Bay',
    shortName: 'Casino',
    district: 'Neon Strip · Vergnügungsmeile',
    doorX: 646.2,
    doorZ: -120,
    doorYaw: -Math.PI / 2,
    radius: 3.6,
    color: 0xffd23f,
    accent: '#ffd23f',
    npcName: 'Marco Ferrari',
    npcRole: 'Saalchef',
    npcLine: '„Willkommen im Casino Neon Bay – setz dich, die Karten liegen bereit.“',
    theme: 'casino',
    width: 17,
    depth: 13,
    height: 5.0,
  },
  {
    id: 'cinema',
    name: 'Lichtspielhaus',
    shortName: 'Kino',
    district: 'Neon Strip · Vergnügungsmeile',
    doorX: 646.2,
    doorZ: 40,
    doorYaw: -Math.PI / 2,
    radius: 3.4,
    color: 0xff8a5c,
    accent: '#ff8a5c',
    npcName: 'Eda Kaya',
    npcRole: 'Kassiererin',
    npcLine: '„Popcorn links, Kinokassen an der Theke – der Saal läuft gleich.“',
    theme: 'cinema',
    width: 15,
    depth: 12,
    height: 4.4,
  },
  {
    id: 'neonBowl',
    name: 'Neon Bowl',
    shortName: 'Bowling',
    district: 'Neon Strip · Vergnügungsmeile',
    doorX: 646.2,
    doorZ: -200,
    doorYaw: -Math.PI / 2,
    radius: 3.6,
    color: 0xff4fd8,
    accent: '#ff4fd8',
    minigame: 'bowling',
    npcName: 'Lena',
    npcRole: 'Bahnmeisterin',
    npcLine: '„Willkommen im Neon Bowl – die Bahnen glänzen, ein Queue brauchst du nicht.“',
    theme: 'bowling',
    width: 20,
    depth: 16,
    height: 4.4,
  },
  {
    id: 'billiardClub',
    name: 'Billiardclub Alte Münze',
    shortName: 'Billard',
    district: 'Altstadt · Kronenviertel',
    doorX: -169.2,
    doorZ: -600,
    doorYaw: Math.PI / 2,
    radius: 3.6,
    color: 0x2fbf71,
    accent: '#2fbf71',
    minigame: 'billiards',
    npcName: 'Herr Falk',
    npcRole: 'Clubbesitzer',
    npcLine: '„Ein Tisch ist frei – die Tücher sind frisch gewachst.“',
    theme: 'billiard',
    width: 16,
    depth: 13,
    height: 3.8,
  },
  {
    id: 'arcadeHall',
    name: 'Pixel-Palast Spielhalle',
    shortName: 'Arcade',
    district: 'Neon Strip · Vergnügungsmeile',
    doorX: 646.2,
    doorZ: 120,
    doorYaw: -Math.PI / 2,
    radius: 3.6,
    color: 0x35d7ff,
    accent: '#35d7ff',
    minigame: 'arcade',
    npcName: 'Mika',
    npcRole: 'Spielhallen-Chef',
    npcLine: '„Der Automat läuft – 60 Sekunden für den Highscore.“',
    theme: 'arcade',
    width: 17,
    depth: 14,
    height: 4.0,
  },
  {
    id: 'clothingShop',
    name: 'Faden & Form',
    shortName: 'Mode',
    district: 'Neon Strip · Vergnügungsmeile',
    doorX: 646.2,
    doorZ: -40,
    doorYaw: -Math.PI / 2,
    radius: 3.4,
    color: 0xff8fd1,
    accent: '#ff8fd1',
    appearanceShop: 'clothing',
    npcName: 'Alina Reim',
    npcRole: 'Verkäuferin',
    npcLine: '„Schau dich um – Oberteile, Hosen, Schuhe, Jacken und Hüte gibt es an der Theke.“',
    theme: 'clothing',
    width: 15,
    depth: 12,
    height: 3.8,
  },
  {
    id: 'barberShop',
    name: 'Schere & Stil',
    shortName: 'Friseur',
    district: 'Palmenhain',
    doorX: 168.8,
    doorZ: -250,
    doorYaw: -Math.PI / 2,
    radius: 3.4,
    color: 0x9fd8ff,
    accent: '#9fd8ff',
    appearanceShop: 'barber',
    npcName: 'Samir Oval',
    npcRole: 'Friseurmeister',
    npcLine: '„Nimm Platz – Haarschnitte und Haarfarben gibt es an der Theke.“',
    theme: 'barber',
    width: 13,
    depth: 11,
    height: 3.6,
  },
  {
    id: 'moebelhaus',
    name: 'Möbelhaus Wohnraum',
    shortName: 'Möbel',
    district: 'Eisenkai',
    doorX: -234,
    doorZ: 252,
    doorYaw: Math.PI / 2,
    radius: 3.4,
    color: 0xffb36b,
    accent: '#ffb36b',
    furnitureStore: true,
    npcName: 'Herr Lehmann',
    npcRole: 'Einrichtungsberater',
    npcLine: '„Sofa, Tisch, Bett und mehr – bestell an der Theke für deine Wohnung.“',
    theme: 'moebel',
    width: 16,
    depth: 13,
    height: 4.4,
  },
  {
    id: 'landBarn',
    name: 'Hofladen & Scheune Kiefernbrunn',
    shortName: 'Hofladen',
    district: 'Land · Kiefernbrunn',
    doorX: -992,
    doorZ: -686,
    doorYaw: 0,
    radius: 3.8,
    color: 0xd9a441,
    accent: '#d9a441',
    npcName: 'Bäuerin Marta',
    npcRole: 'Hofladen-Chefin',
    npcLine: '„Frisches Brot, Milch und Eier – im Hofladen an der Theke gibt es alles vom Hof.“',
    theme: 'barn',
    width: 17,
    depth: 13,
    height: 5.2,
  },
  {
    id: 'landInn',
    name: 'Kiefernbrunner Stube',
    shortName: 'Stube',
    district: 'Land · Kiefernbrunn',
    doorX: -1134,
    doorZ: -452,
    doorYaw: Math.PI / 2,
    radius: 3.6,
    color: 0xffb347,
    accent: '#ffb347',
    npcName: 'Wirt Otto',
    npcRole: 'Dorfwirt',
    npcLine: '„Setz dich an die Theke, ein Radler und eine Bauernsuppe stehen bereit.“',
    theme: 'inn',
    width: 14,
    depth: 11,
    height: 3.8,
  },
  {
    id: 'landRast',
    name: 'Raststätte Kiefernbrunn',
    shortName: 'Rast',
    district: 'Land · Landstraße',
    doorX: -938,
    doorZ: -601,
    doorYaw: 0,
    radius: 3.6,
    color: 0x7dffb2,
    accent: '#7dffb2',
    npcName: 'Pächterin Nele',
    npcRole: 'Raststätten-Chefin',
    npcLine: '„Kaffee, Snacks und eine Landkarte für unterwegs – frag einfach an der Theke.“',
    theme: 'rasthof',
    width: 15,
    depth: 11,
    height: 3.8,
  },
  {
    id: 'airportTerminal',
    name: 'Flughafen Neon Bay Regional',
    shortName: 'Flughafen',
    district: 'Neon Bay · Südosten',
    doorX: 990,
    doorZ: 506.4,
    doorYaw: 0,
    radius: 4.0,
    color: 0x35d7ff,
    accent: '#35d7ff',
    flightSchool: true,
    npcName: 'Ticketschalter',
    npcRole: 'Tickets & Auskunft',
    npcLine: '„Flugstunden, Hangar-Käufe und Ring-Herausforderungen gibt es an der Theke.“',
    theme: 'airport',
    width: 22,
    depth: 15,
    height: 4.8,
  },
  {
    id: 'bank',
    name: 'Kronenbank Altstadt',
    shortName: 'Bank',
    district: 'Altstadt · Kronenviertel',
    doorX: -118.5,
    doorZ: -743.5,
    doorYaw: 0,
    radius: 3.4,
    color: 0x2f6fb3,
    accent: '#4f9fe0',
    bankBranch: true,
    npcName: 'Frau Albrecht',
    npcRole: 'Bankberaterin',
    npcLine: '„Willkommen in der Kronenbank. Konten, Kredit und Immobilien gibt es am Schalter, der Tresorraum ist rechts.“',
    theme: 'bank',
    width: 22,
    depth: 16,
    height: 4.4,
  },
];

export const INTERIOR_BY_ID: Readonly<Record<InteriorId, InteriorDef>> = Object.fromEntries(
  INTERIORS.map((def) => [def.id, def]),
) as Record<InteriorId, InteriorDef>;

/** Position vor der Tür nach dem Verlassen. */
export function doorExitPosition(def: InteriorDef): { x: number; z: number; yaw: number } {
  return {
    x: def.doorX + Math.sin(def.doorYaw) * DOOR_EXIT_OFFSET,
    z: def.doorZ + Math.cos(def.doorYaw) * DOOR_EXIT_OFFSET,
    yaw: def.doorYaw,
  };
}

/** Nächstes Gebäude, dessen Tür in Reichweite ist (null = keine Tür in der Nähe). */
export function findNearbyDoor(x: number, z: number): InteriorDef | null {
  let best: InteriorDef | null = null;
  let bestDist = Infinity;
  for (const def of INTERIORS) {
    const dist = Math.hypot(def.doorX - x, def.doorZ - z);
    if (dist <= def.radius && dist < bestDist) {
      best = def;
      bestDist = dist;
    }
  }
  return best;
}

/** Innenraum-Startpunkt: direkt an der Innentür, Blick in den Raum (-z). */
export function interiorSpawn(def: InteriorDef): { x: number; y: number; z: number; yaw: number } {
  return { x: 0, y: 0, z: def.depth / 2 - 2.4, yaw: Math.PI };
}

/** Reiner Innen/Außen-Zustand: drinnen ist immer genau ein Gebäude aktiv. */
export class InteriorSession {
  private current: InteriorId | null = null;

  get insideId(): InteriorId | null {
    return this.current;
  }

  get isInside(): boolean {
    return this.current !== null;
  }

  enter(id: InteriorId): boolean {
    if (this.current !== null) return false;
    if (!INTERIOR_BY_ID[id]) return false;
    this.current = id;
    return true;
  }

  leave(): InteriorId | null {
    const previous = this.current;
    this.current = null;
    return previous;
  }
}

/* ------------------------------------------------------------------ Autohaus */

/** Verkaufspreis: 60 % des Kaufpreises, kaufmännisch gerundet. */
export function sellPrice(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  return Math.round(price * SELL_RATE);
}

export interface AutohausContext {
  cash: number;
  /** Fahrzeuge in der Garage (Spec-IDs). */
  owned: readonly string[];
}

export interface AutohausAction {
  id: string;
  kind: 'buy' | 'sell';
  specId: string;
  label: string;
  detail: string;
  price: number;
  enabled: boolean;
  reason?: string;
}

/** Alle kaufbaren und verkaufbaren Autos mit Preisen und Verfügbarkeit. */
export function getAutohausActions(ctx: AutohausContext): AutohausAction[] {
  const actions: AutohausAction[] = [];
  const safeCash = Number.isFinite(ctx.cash) ? ctx.cash : 0;

  for (const offer of VEHICLE_OFFERS) {
    // Militärfahrzeuge laufen über den Militaria-Bunker (Kaufbestätigung + Fahndungshinweis).
    if (MILITARY_ONLY_SPEC_IDS.includes(offer.specId)) continue;
    if (ctx.owned.includes(offer.specId)) continue;
    const price = vehiclePrice(offer.specId) ?? offer.price;
    const affordable = safeCash >= price;
    actions.push({
      id: `buy:${offer.specId}`,
      kind: 'buy',
      specId: offer.specId,
      label: `${offer.name} kaufen`,
      detail: `${offer.classLabel} · landet in deiner Garage`,
      price,
      enabled: affordable,
      reason: affordable ? undefined : 'Zu wenig Geld',
    });
  }

  for (const offer of VEHICLE_OFFERS) {
    if (MILITARY_ONLY_SPEC_IDS.includes(offer.specId)) continue;
    if (!ctx.owned.includes(offer.specId)) continue;
    const price = vehiclePrice(offer.specId) ?? offer.price;
    const payout = sellPrice(price);
    const lastCar = ctx.owned.length <= 1;
    actions.push({
      id: `sell:${offer.specId}`,
      kind: 'sell',
      specId: offer.specId,
      label: `${offer.name} verkaufen`,
      detail: lastCar ? 'Das letzte Auto darf nicht verkauft werden' : `60 % des Kaufpreises · +${payout} $`,
      price: payout,
      enabled: !lastCar,
      reason: lastCar ? 'Das letzte Auto darf nicht verkauft werden' : undefined,
    });
  }

  return actions;
}

export interface AutohausEffect {
  /** Positiv beim Verkauf, negativ beim Kauf. */
  cashDelta: number;
  addOwned?: string;
  removeOwned?: string;
  sound: 'buy' | 'sell';
}

export type AutohausResult =
  | { ok: true; message: string; effect: AutohausEffect }
  | { ok: false; message: string };

/** Prüft eine Autohaus-Aktion (Geld, Garage, letztes Auto) und liefert die Wirkung. */
export function evaluateAutohausAction(actionId: string, ctx: AutohausContext): AutohausResult {
  const actions = getAutohausActions(ctx);
  const action = actions.find((candidate) => candidate.id === actionId);
  if (!action) return { ok: false, message: 'Unbekannte Aktion' };
  if (!action.enabled) return { ok: false, message: action.reason ?? 'Nicht verfügbar' };
  if (action.kind === 'buy') {
    if (ctx.owned.includes(action.specId)) return { ok: false, message: 'Schon in der Garage' };
    if (ctx.cash < action.price) return { ok: false, message: 'Zu wenig Geld' };
    return {
      ok: true,
      message: `${action.label.replace(/ kaufen$/, '')} gekauft – ab in die Garage (${action.price} $)`,
      effect: { cashDelta: -action.price, addOwned: action.specId, sound: 'buy' },
    };
  }
  if (ctx.owned.length <= 1) return { ok: false, message: 'Das letzte Auto darf nicht verkauft werden' };
  if (!ctx.owned.includes(action.specId)) return { ok: false, message: 'Auto nicht im Besitz' };
  return {
    ok: true,
    message: `${action.label.replace(/ verkaufen$/, '')} verkauft (+${action.price} $)`,
    effect: { cashDelta: action.price, removeOwned: action.specId, sound: 'sell' },
  };
}

export interface AutohausDisplayCar {
  specId: string;
  x: number;
  z: number;
  heading: number;
}

/** Ausstellung vor dem Autohaus: 6 echte Autos auf dem Parkplatz an der Skyline-Allee. */
export const AUTOHAUS_DISPLAY_IDS: readonly string[] = [
  'kestrel240',
  'cityCab90',
  'viperaRS',
  'bronto440',
  'terraHauler',
  'neonVan',
];

export const AUTOHAUS_DISPLAY: readonly AutohausDisplayCar[] = AUTOHAUS_DISPLAY_IDS.map((specId, index) => ({
  specId,
  x: -136,
  z: -296 + index * 8,
  heading: -Math.PI / 2,
}));
