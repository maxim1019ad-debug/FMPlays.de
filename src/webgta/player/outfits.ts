/**
 * Outfits für die Spielerfigur (v3.2): T-Shirt/Hoodie, Kapuze/Jacke, Hose und Kappe.
 * Reine Daten ohne Three/DOM – PlayerRig setzt die Farben, der Save merkt sich die Auswahl.
 */

export type OutfitId =
  | 'klassik'
  | 'neon'
  | 'sonnenuntergang'
  | 'wald'
  | 'nacht'
  | 'koenig'
  /** Weihnachts-Update (v3.6): Belohnung für alle 10 Fundstücke. */
  | 'weihnachtsmann'
  /** Weihnachts-Update (v3.6): Belohnung für die Geschenkelieferung. */
  | 'elf'
  /** Fest-Update (v6.5): Belohnung für das Fest-Event „Baum schmücken“. */
  | 'fest'
  /** Fest-Update (v6.5): besonderes Türchen 24 im Adventskalender. */
  | 'glitzer';

export interface OutfitDef {
  id: OutfitId;
  name: string;
  description: string;
  /** Hoodie / T-Shirt. */
  top: number;
  /** Kapuze, Bündchen, Taschen (dunklere Jackenfarbe). */
  topDark: number;
  /** Hose. */
  pants: number;
  /** Kappe. */
  cap: number;
}

export const OUTFITS: readonly OutfitDef[] = [
  {
    id: 'klassik',
    name: 'Klassik',
    description: 'Türkiser Hoodie, dunkle Jeans, rote Kappe',
    top: 0x1f6f78,
    topDark: 0x164f57,
    pants: 0x232a36,
    cap: 0xc4553f,
  },
  {
    id: 'neon',
    name: 'Neon',
    description: 'Neon-Pink, schwarz, cyanfarbene Kappe',
    top: 0xff2fd6,
    topDark: 0x8a1478,
    pants: 0x14161c,
    cap: 0x18e0ff,
  },
  {
    id: 'sonnenuntergang',
    name: 'Sonnenuntergang',
    description: 'Orange Jacke, dunkelblaue Hose, gelbe Kappe',
    top: 0xff7f11,
    topDark: 0x9a4406,
    pants: 0x1b2a4a,
    cap: 0xf2c200,
  },
  {
    id: 'wald',
    name: 'Wald',
    description: 'Waldgrüner Hoodie, khakifarbene Hose, braune Kappe',
    top: 0x2e8b3a,
    topDark: 0x1c5a23,
    pants: 0x5a4a32,
    cap: 0x6b4423,
  },
  {
    id: 'nacht',
    name: 'Nacht',
    description: 'Tiefschwarze Jacke, graue Hose, weiße Kappe',
    top: 0x1c2028,
    topDark: 0x0e1116,
    pants: 0x4a4f58,
    cap: 0xf2f2f0,
  },
  {
    id: 'koenig',
    name: 'König',
    description: 'Lila Jacke, goldene Kappe, dunkle Hose',
    top: 0x7b2cbf,
    topDark: 0x4a1678,
    pants: 0x1d1a24,
    cap: 0xc9a227,
  },
  {
    id: 'weihnachtsmann',
    name: 'Weihnachtsmann',
    description: 'Roter Mantel, weiße Kappe – Belohnung für alle 10 Geschenke & Glöckchen',
    top: 0xb01f24,
    topDark: 0x6e1116,
    pants: 0x8a1a20,
    cap: 0xf4f4f4,
  },
  {
    id: 'elf',
    name: 'Elf',
    description: 'Grüne Jacke, rote Kappe – Belohnung für die Weihnachtsmann-Lieferung',
    top: 0x1f7a3d,
    topDark: 0x145229,
    pants: 0x7a1f1f,
    cap: 0xd93a3a,
  },
  {
    id: 'fest',
    name: 'Festtag',
    description: 'Bordeauxrote Jacke, goldene Kappe – Belohnung für das Fest-Event „Baum schmücken“',
    top: 0x8a1f2c,
    topDark: 0x551018,
    pants: 0x1d2430,
    cap: 0xd4a437,
  },
  {
    id: 'glitzer',
    name: 'Silvester-Glitzer',
    description: 'Glänzende Silberjacke, goldene Kappe – besonderes Türchen 24 im Adventskalender',
    top: 0xb9c4d6,
    topDark: 0x6f7d95,
    pants: 0x14161c,
    cap: 0xffcf5a,
  },
];

export const OUTFIT_IDS: readonly OutfitId[] = OUTFITS.map((o) => o.id);

export function isOutfitId(value: unknown): value is OutfitId {
  return typeof value === 'string' && (OUTFIT_IDS as readonly string[]).includes(value);
}

/** Outfit nach ID; unbekannte IDs fallen auf "Klassik" zurück. */
export function outfitById(id: unknown): OutfitDef {
  return OUTFITS.find((o) => o.id === id) ?? OUTFITS[0]!;
}
