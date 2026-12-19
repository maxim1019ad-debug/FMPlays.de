/**
 * Reine Daten und Logik für das Winter-/Weihnachts-Update (v3.6):
 * - Weihnachtsmarkt Altstadt (Stände, Bäume, Deko, sprechende NPCs)
 * - 10 verlorene Geschenke/Rentier-Glöckchen in Stadt und Dorf Kiefernbrunn
 * - Weihnachtsmann-Geschenkelieferung mit Zeitlimit
 * - Wintermodus (längerer Abend, Schnee-Mengen je Qualitätsstufe)
 * - Additiver Spielstand (alte Stände bekommen die Felder automatisch)
 * Ohne Three/DOM, dadurch deterministisch testbar.
 */

/* ------------------------------------------------------------------ Speicher (additiv) */

export interface ChristmasSave {
  /** IDs der eingesammelten Geschenke/Glöckchen (einmalig). */
  collected: string[];
  /** Weihnachtsmann-Lieferung mindestens einmal geschafft. */
  missionCompleted: boolean;
  /** Anzahl abgeschlossener Lieferungen (für Statistik). */
  missionRuns: number;
  /** Bereits angesprochene Markt-NPCs. */
  talkedNpcs: string[];
}

export function createDefaultChristmasSave(): ChristmasSave {
  return { collected: [], missionCompleted: false, missionRuns: 0, talkedNpcs: [] };
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** Bereinigt alte/fehlerhafte Weihnachtsdaten; unbekannte IDs werden verworfen. */
export function sanitizeChristmasSave(raw: unknown): ChristmasSave {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const known = new Set(CHRISTMAS_ITEMS.map((item) => item.id));
  const collected: string[] = [];
  if (Array.isArray(source.collected)) {
    for (const id of source.collected) {
      if (typeof id === 'string' && known.has(id) && !collected.includes(id)) collected.push(id);
    }
  }
  const knownNpcs = new Set(CHRISTMAS_NPCS.map((npc) => npc.id));
  const talkedNpcs: string[] = [];
  if (Array.isArray(source.talkedNpcs)) {
    for (const id of source.talkedNpcs) {
      if (typeof id === 'string' && knownNpcs.has(id) && !talkedNpcs.includes(id)) talkedNpcs.push(id);
    }
  }
  return {
    collected,
    missionCompleted: source.missionCompleted === true,
    missionRuns: Math.round(clampNumber(source.missionRuns, 0, 0, 1e6)),
    talkedNpcs,
  };
}

/* ------------------------------------------------------------------ Markt & Orte */

export interface ChristmasPlace {
  x: number;
  z: number;
}

/** Weihnachtsmarkt auf dem Marktplatz Altstadt (Block 9,1; Brunnen in der Mitte). */
export const CHRISTMAS_MARKET = {
  id: 'weihnachtsmarkt',
  name: 'Weihnachtsmarkt Altstadt',
  x: -41.5,
  z: -680,
  /** Radius, in dem der Markt auf der Karte hervorgehoben wird. */
  radius: 30,
  taxiX: -41.5,
  taxiZ: -668,
  taxiPrice: 20,
} as const;

/** Weihnachtsdorf in Kiefernbrunn (Dorfplatz). */
export const CHRISTMAS_VILLAGE = {
  id: 'weihnachtsdorf',
  name: 'Weihnachtsdorf Kiefernbrunn',
  x: -1108,
  z: -462,
  taxiX: -1108,
  taxiZ: -470,
} as const;

/** Großer geschmückter Baum auf dem Markt. */
export const MARKET_TREE = { x: -41.5, z: -700.5, height: 13.5, radius: 3.2 } as const;

export type StallKind = 'bratwurst' | 'gluehwein' | 'geschenke' | 'lebkuchen' | 'crepe';

export interface ChristmasStallDef {
  id: string;
  kind: StallKind;
  label: string;
  x: number;
  z: number;
  /** Blickrichtung des Stands (Front zeigt in -Z-Richtung bei yaw = 0). */
  yaw: number;
  roof: number;
  wood: number;
}

/** Holzbuden rund um den Altstadt-Markt (Brunnen in der Mitte, bestehende Stände bleiben). */
export const CHRISTMAS_STALLS: readonly ChristmasStallDef[] = [
  { id: 'bude-bratwurst', kind: 'bratwurst', label: 'Bratwurstbude', x: -62, z: -696, yaw: 0.75, roof: 0x9a2222, wood: 0x6b4426 },
  { id: 'bude-gluehwein', kind: 'gluehwein', label: 'Glühweinbude', x: -21, z: -696, yaw: -0.75, roof: 0x8a1f2c, wood: 0x5e3a20 },
  { id: 'bude-geschenke', kind: 'geschenke', label: 'Geschenkestand', x: -64, z: -658, yaw: 2.35, roof: 0x1f6b3a, wood: 0x6b4426 },
  { id: 'bude-lebkuchen', kind: 'lebkuchen', label: 'Lebkuchenstand', x: -19, z: -662, yaw: -2.35, roof: 0xb8862b, wood: 0x5e3a20 },
  // Fest-Update (v6.5): Crêpe-Stand mit warmem Gebäck.
  { id: 'bude-crepe', kind: 'crepe', label: 'Crêpe-Stand', x: -56, z: -664, yaw: 2.25, roof: 0xc46a2a, wood: 0x6b4426 },
];

/** Sprechende NPCs am Markt (3–4 plus Weihnachtsmann für die Mission). */
export interface ChristmasNpcDef {
  id: string;
  name: string;
  role: string;
  x: number;
  z: number;
  yaw: number;
  /** Outfit-Farben der Figur. */
  coat: number;
  hat: number;
  lines: readonly string[];
  /** Wiederkehrender Tipp (jedes Mal eine andere Zeile). */
  tips: readonly string[];
}

export const CHRISTMAS_NPCS: readonly ChristmasNpcDef[] = [
  {
    id: 'bruno',
    name: 'Bruno',
    role: 'Bratwurstbude',
    x: -60.8,
    z: -694.6,
    yaw: 0.75,
    coat: 0x7a2a1e,
    hat: 0xe8e2d2,
    lines: [
      'Frohe Weihnachten! Die Bratwurst ist frisch vom Grill – mit oder ohne Zwiebeln?',
      'Auf dem Markt gibt es heute Glühwein, Geschenke und Lebkuchen. Schau dich um!',
    ],
    tips: [
      'Tipp: In Lindenpark und in Kiefernbrunn liegen noch verlorene Geschenke.',
      'Tipp: Der Weihnachtsmann am großen Baum braucht Hilfe beim Geschenkeverteilen.',
      'Tipp: Mit dem Taxi im Pausenmenü kommst du direkt zum Weihnachtsmarkt.',
    ],
  },
  {
    id: 'greta',
    name: 'Greta',
    role: 'Glühweinbude',
    x: -23.2,
    z: -694.6,
    yaw: -0.75,
    coat: 0x8a1f2c,
    hat: 0xf2e8d8,
    lines: [
      'Frohe Weihnachten! Ein heißer Glühwein wärmt die Hände – nur für Erwachsene, klar.',
      'Die Lichterketten über der Altstadt habe ich selbst aufgehängt. Sieht schön aus, oder?',
    ],
    tips: [
      'Tipp: Rentier-Glöckchen klingeln leise, wenn du in ihre Nähe kommst.',
      'Tipp: Alle 10 Sachen zusammen geben ein besonderes Outfit für den Kleiderschrank.',
      'Tipp: Auf niedriger Grafikstufe bleiben die Lichter sparsam – das Handy läuft flüssig.',
    ],
  },
  {
    id: 'paul',
    name: 'Paul',
    role: 'Geschenkestand',
    x: -62.2,
    z: -660.2,
    yaw: 2.35,
    coat: 0x1f6b3a,
    hat: 0xd93a3a,
    lines: [
      'Frohe Weihnachten! Suchst du ein Geschenk für jemanden, der schon alles hat?',
      'Die schönsten Geschenke sind die, die man verliert – und jemand findet sie wieder.',
    ],
    tips: [
      'Tipp: Schau beim Hofladen in Kiefernbrunn und am Kronenturm vorbei.',
      'Tipp: Im Handy unter Missionen siehst du, was du schon gefunden hast.',
      'Tipp: Der Markt steht auf der Karte – auch im Pausenmenü und auf dem Handy.',
    ],
  },
  {
    id: 'lotte',
    name: 'Lotte',
    role: 'Lebkuchenstand',
    x: -21.2,
    z: -660.2,
    yaw: -2.35,
    coat: 0xb8862b,
    hat: 0x2f6b4a,
    lines: [
      'Frohe Weihnachten! Probiere einen Lebkuchen in Herzform – der geht immer.',
      'Wenn es dunkel wird, glühen die Stände und der große Baum am schönsten.',
    ],
    tips: [
      'Tipp: Mit dem Weihnachtsmodus in den Einstellungen kommt oder geht der Schnee.',
      'Tipp: Der Schnee fällt auf Niedrig dünner – schalte bei Bedarf die Grafik hoch.',
      'Tipp: Am Lagunenstrand und am Hafenkai warten auch Glöckchen auf dich.',
    ],
  },
  {
    id: 'emil',
    name: 'Emil',
    role: 'Crêpe-Stand',
    x: -53.4,
    z: -663.8,
    yaw: 2.25,
    coat: 0xc46a2a,
    hat: 0xf2e8d8,
    lines: [
      'Frohe Weihnachten! Frische Crêpes mit Zucker und Zimt – noch warm, direkt vom Blech.',
      'Ein Crêpe mitten in der Kälte heilt kleine Wehwehchen. Guten Appetit!',
    ],
    tips: [
      'Tipp: Geh nah an den Stand und drücke E/AKTION, um einen Crêpe zu kaufen.',
      'Tipp: Neben der Bude liegt die Schlittschuhbahn – dort kann man eine Runde drehen.',
      'Tipp: Am Glühweinstand bekommst du etwas Warmes für kalte Hände.',
    ],
  },
  {
    id: 'mira',
    name: 'Mira',
    role: 'Fest-Event: Baum schmücken',
    x: -37.5,
    z: -690.5,
    yaw: 0.2,
    coat: 0x2f6b4a,
    hat: 0xd93a3a,
    lines: [
      'Hallo! Unser großer Baum steht noch ganz ohne Schmuck da. Hilfst du uns?',
      'Fünf Kugeln liegen rund um den Marktplatz. Sammle sie ein und bring sie zum Baum!',
    ],
    tips: [
      'Tipp: Für das Schmücken gibt es 450 $ und ein Fest-Outfit für den Kleiderschrank.',
      'Tipp: Die Kugeln findest du auf der Karte und in der Nähe der Buden.',
      'Tipp: Beeil dich – das Schmücken hat ein Zeitlimit von 3:30 Minuten.',
    ],
  },
  {
    id: 'santa',
    name: 'Weihnachtsmann',
    role: 'Geschenkelieferung',
    x: -41.5,
    z: -693.5,
    yaw: 0,
    coat: 0xb01f24,
    hat: 0xf4f4f4,
    lines: [
      'Ho ho ho! Frohe Weihnachten, mein Freund. Ich habe zu viele Geschenke dabei!',
      'Kannst du drei Geschenke für mich ausliefern? Die Route ist auf der Karte markiert.',
    ],
    tips: [
      'Tipp: Die Lieferung läuft gegen die Zeit – nimm ein Auto oder das Taxi zum Start.',
      'Tipp: Drei Stationen warten: Lindenpark, Kronenturm und der Dorfplatz Kiefernbrunn.',
      'Tipp: Für jede geschaffte Lieferung gibt es Lohn und ein Elf-Outfit für den Kleiderschrank.',
    ],
  },
];

export function npcById(id: string): ChristmasNpcDef | null {
  return CHRISTMAS_NPCS.find((npc) => npc.id === id) ?? null;
}

/* ------------------------------------------------------------------ Sammelobjekte */

export type ChristmasItemKind = 'gift' | 'bell';

export interface ChristmasItemDef {
  id: string;
  kind: ChristmasItemKind;
  label: string;
  x: number;
  z: number;
  /** Belohnung in Dollar. */
  cash: number;
  /** Ort auf der Karte (Stadt oder Dorf). */
  region: 'city' | 'village';
}

export const GIFT_CASH = 40;
export const BELL_CASH = 30;
/** Bonus, wenn alle 10 Sachen gefunden sind. */
export const ALL_ITEMS_BONUS_CASH = 300;

/** 6 Geschenke + 4 Rentier-Glöckchen in Stadt und Dorf Kiefernbrunn. */
export const CHRISTMAS_ITEMS: readonly ChristmasItemDef[] = [
  { id: 'geschenk-lindenpark', kind: 'gift', label: 'Geschenk am Lindenpark', x: -650, z: -30, cash: GIFT_CASH, region: 'city' },
  { id: 'geschenk-kronenturm', kind: 'gift', label: 'Geschenk am Kronenturm', x: 128, z: -660, cash: GIFT_CASH, region: 'city' },
  { id: 'geschenk-neonrad', kind: 'gift', label: 'Geschenk am Neonrad', x: 655, z: -425, cash: GIFT_CASH, region: 'city' },
  { id: 'geschenk-markt', kind: 'gift', label: 'Geschenk am Marktplatz', x: -41.5, z: -666, cash: GIFT_CASH, region: 'city' },
  { id: 'geschenk-hofladen', kind: 'gift', label: 'Geschenk am Hofladen', x: -982, z: -682, cash: GIFT_CASH, region: 'village' },
  { id: 'geschenk-stube', kind: 'gift', label: 'Geschenk an der Kiefernbrunner Stube', x: -1142, z: -444, cash: GIFT_CASH, region: 'village' },
  { id: 'glocke-hafenkai', kind: 'bell', label: 'Rentier-Glöckchen am Hafenkai', x: -236, z: 672, cash: BELL_CASH, region: 'city' },
  { id: 'glocke-lagune', kind: 'bell', label: 'Rentier-Glöckchen am Lagunenstrand', x: 300, z: 648, cash: BELL_CASH, region: 'city' },
  { id: 'glocke-dorfplatz', kind: 'bell', label: 'Rentier-Glöckchen am Dorfplatz', x: -1104, z: -464, cash: BELL_CASH, region: 'village' },
  { id: 'glocke-kapelle', kind: 'bell', label: 'Rentier-Glöckchen an der Waldkapelle', x: -1074, z: -618, cash: BELL_CASH, region: 'village' },
];

export const CHRISTMAS_ITEM_COUNT = CHRISTMAS_ITEMS.length;
/** Radius, in dem ein Geschenk/Glöckchen eingesammelt wird. */
export const ITEM_PICKUP_RADIUS = 2.8;
export const ITEM_PICKUP_RADIUS_VEHICLE = 4.2;
/** Bonus-Outfit für alle 10 Fundstücke. */
export const COLLECT_ALL_OUTFIT = 'weihnachtsmann' as const;
/** Outfit-Belohnung für die erste geschaffte Geschenkelieferung. */
export const MISSION_OUTFIT = 'elf' as const;

export interface CollectResult {
  ok: boolean;
  item: ChristmasItemDef | null;
  /** Anzahl gesammelter Sachen nach dem Aufruf. */
  count: number;
  total: number;
  /** Bonus, wenn gerade alle 10 voll geworden sind. */
  allDoneBonus: number;
  /** Gesamtes Geld (Item + evtl. Bonus). */
  cash: number;
}

/** Verwaltet den Sammelfortschritt (gespiegelt aus dem Save). */
export class ChristmasItemsState {
  private collected = new Set<string>();

  syncFromSave(ids: readonly string[]): void {
    this.collected = new Set(ids.filter((id) => CHRISTMAS_ITEMS.some((item) => item.id === id)));
  }

  has(id: string): boolean {
    return this.collected.has(id);
  }

  get count(): number {
    return this.collected.size;
  }

  get total(): number {
    return CHRISTMAS_ITEM_COUNT;
  }

  get ids(): string[] {
    return CHRISTMAS_ITEMS.filter((item) => this.collected.has(item.id)).map((item) => item.id);
  }

  allCollected(): boolean {
    return this.collected.size >= CHRISTMAS_ITEM_COUNT;
  }

  collect(id: string): CollectResult {
    const item = CHRISTMAS_ITEMS.find((entry) => entry.id === id) ?? null;
    if (!item || this.collected.has(id)) {
      return { ok: false, item, count: this.collected.size, total: this.total, allDoneBonus: 0, cash: 0 };
    }
    const wasAll = this.allCollected();
    this.collected.add(id);
    const allDone = !wasAll && this.allCollected();
    const bonus = allDone ? ALL_ITEMS_BONUS_CASH : 0;
    return { ok: true, item, count: this.collected.size, total: this.total, allDoneBonus: bonus, cash: item.cash + bonus };
  }
}

/* ------------------------------------------------------------------ Mission */

export interface ChristmasMissionStop {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
}

export interface ChristmasMissionDef {
  id: string;
  title: string;
  timeLimitSec: number;
  rewardCash: number;
  start: ChristmasPlace;
  stops: readonly ChristmasMissionStop[];
}

/** Weihnachtsmann-Geschenkelieferung: 3 Stationen in 240 Sekunden. */
export const CHRISTMAS_MISSION: ChristmasMissionDef = {
  id: 'santa-delivery',
  title: 'Weihnachtsmann-Geschenkelieferung',
  timeLimitSec: 240,
  rewardCash: 350,
  start: { x: -41.5, z: -693.5 },
  stops: [
    { id: 'lindenpark', label: 'Lindenpark', x: -655, z: -30, radius: 6 },
    { id: 'kronenturm', label: 'Kronenturm', x: 140, z: -655, radius: 6 },
    { id: 'dorfplatz', label: 'Dorfplatz Kiefernbrunn', x: -1108, z: -462, radius: 7 },
  ],
};

export type MissionTickResult = 'running' | 'delivered' | 'completed' | 'failed';

export interface MissionTickState {
  stopIndex: number;
  timeLeft: number;
}

/** Prüft einen Frame der Lieferung (rein, ohne Three/DOM). */
export function tickChristmasMission(state: MissionTickState, dt: number, x: number, z: number): MissionTickResult {
  const def = CHRISTMAS_MISSION;
  if (state.stopIndex >= def.stops.length) return 'failed';
  state.timeLeft = Math.max(0, state.timeLeft - Math.max(0, Number.isFinite(dt) ? dt : 0));
  const stop = def.stops[state.stopIndex]!;
  if (Math.hypot(x - stop.x, z - stop.z) <= stop.radius) {
    state.stopIndex += 1;
    if (state.stopIndex >= def.stops.length) return 'completed';
    return 'delivered';
  }
  if (state.timeLeft <= 0) return 'failed';
  return 'running';
}

export function formatMissionTime(seconds: number): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ Wintermodus */

export type ChristmasQuality = 'low' | 'medium' | 'high' | 'ultra';

/**
 * Schneepartikel je Qualitätsstufe. Niedrig bleibt bewusst sparsam,
 * damit Handys flüssig bleiben.
 */
export const SNOW_FLAKES: Readonly<Record<ChristmasQuality, number>> = {
  low: 140,
  medium: 360,
  high: 700,
  ultra: 1000,
};

/** Anzahl gleichzeitig blinkender Lichtergruppen (Niedrig: nur eine ruhige Gruppe). */
export function christmasLightGroups(quality: ChristmasQuality): 1 | 2 | 3 {
  if (quality === 'low') return 1;
  if (quality === 'medium') return 2;
  return 3;
}

/** Ob echte Punktlichter am Markt aktiv sind (Niedrig: aus, spart Füllrate). */
export function christmasPointLightsEnabled(quality: ChristmasQuality): boolean {
  return quality !== 'low';
}

/** Standard-Startzeit im Weihnachtsmodus (früher Abend, Lichter an). */
export const WINTER_START_HOUR = 17.5;

/**
 * Verschiebt die Uhrzeit für den Wintermodus: kürzere Tage, längere Abende.
 * 12 Uhr bleibt Mittag; morgens wird es später hell, abends früher dunkel.
 */
export function winterShiftHours(hours: number): number {
  const h = ((hours % 24) + 24) % 24;
  return ((12 + (h - 12) * 1.16) % 24 + 24) % 24;
}

/* ------------------------------------------------------------------ Outfit-Freischaltung */

/** Outfits, die immer verfügbar sind (Basis-Garderobe). */
export const BASE_OUTFIT_IDS: readonly string[] = ['klassik', 'neon', 'sonnenuntergang', 'wald', 'nacht', 'koenig'];

/** Prüft, ob ein Outfit im Kleiderschrank freigeschaltet ist. */
export function isChristmasOutfitUnlocked(outfitId: string, christmas: ChristmasSave): boolean {
  if (BASE_OUTFIT_IDS.includes(outfitId)) return true;
  if (outfitId === COLLECT_ALL_OUTFIT) return christmas.collected.length >= CHRISTMAS_ITEM_COUNT;
  if (outfitId === MISSION_OUTFIT) return christmas.missionCompleted;
  return false;
}

/** Kurzer Hinweistext, wie ein gesperrtes Outfit freigeschaltet wird. */
export function outfitUnlockHint(outfitId: string): string {
  if (outfitId === COLLECT_ALL_OUTFIT) return 'Alle 10 Geschenke und Glöckchen finden';
  if (outfitId === MISSION_OUTFIT) return 'Weihnachtsmann-Geschenkelieferung schaffen';
  return '';
}
