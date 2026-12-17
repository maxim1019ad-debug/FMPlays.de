const subwayCoverThumb = new URL(
  '../assets/images/subway_surfers_cover_1797110354367.jpg',
  import.meta.url,
).href;

export interface MainGameItem {
  id: string;
  title: string;
  statusLabel: string;
  genre: string;
  studio: string;
  thumbnail: string;
  description: string;
  roadmapTarget: string;
  highlights: string[];
}

export type CurrencyKind = 'coins' | 'fm';

export interface SkinOutfitItem {
  id: string;
  name: string;
  rarityLabel: string;
  description: string;
  /** Currency required to unlock: 'coins' (normale Spiel-Münzen) or 'fm' (seltene FM Münzen) */
  currency: CurrencyKind;
  price: number;
  /** True for exclusive event unlocks (e.g. Heiligabend Mega-Geschenk) */
  eventExclusive?: boolean;
  accentHex: string;
  auraHex?: string;
  /** Node name inside /subway_surfers_characters.glb for standard skins, or procedural premium */
  modelNodeName: string;
  image: string;
}

export interface HoverboardItem {
  id: string;
  name: string;
  rarityLabel: string;
  description: string;
  currency: CurrencyKind;
  price: number;
  eventExclusive?: boolean;
  deckHex: number;
  railHex: number;
  trailHex: number;
  accentHex: string;
}

export interface ChangelogEntry {
  version: string;
  dateLabel: string;
  title: string;
  items: string[];
}

export const CHANGELOG_V13: ChangelogEntry = {
  version: 'V1.3',
  dateLabel: 'Update Heute',
  title: 'Silvester-Event, Grafik-Upgrade, Training-Sandbox & Map-Builder',
  items: [
    'Silvester-Vibe: Jahreswechsel-Countdown, Feuerwerk, Konfetti & festliche Akzente + Low-Spec-Schalter',
    'Subway Surfers Grafik-Upgrade: bessere Lichtstimmung, Speed-FX, Sprung-/Grind-Funken & Hoverboard-Trails',
    'Neue Training-Sandbox: Tempo, Schwerkraft, Sprungkraft, Spawns, God-Mode, Respawn & alle Boosts testen',
    'Silvester-Geschenk (ab 31.12.2026): exklusiver Skin, Feuerwerk-Board, 1500 Münzen, 350 FM, 5 Boards & 3 Schlüssel',
    'Roblox-Style Map-Builder für jedes Game: Teile setzen, verschieben, drehen, löschen, speichern, laden & testen',
  ],
};

export const CHANGELOG_V14: ChangelogEntry = {
  version: 'V1.4',
  dateLabel: 'Update Heute',
  title: 'GTA FM Etappe 1 (Stadt-Startblock) & stabiler HTTP-Multiplayer',
  items: [
    'GTA FM Stadt, Drift & Speedway (Admin-Beta): BMR 336i (E36-Klasse), Volt E (Tesla-Stil) & MX 450 (Motocross) im Menü wählbar, Drift-Gelände, Speedway mit Rundenzeit, Checkpoint-Rennen mit Bestenliste, Kamera-Ansichten & Motorsounds',
    'GTA FM Etappe 1: spielbarer Stadt-Startblock „Neon Bay“ mit WASD-/Pfeil-Steuerung, Sprint, 3D-Kamera, Kollisionen & 5 interaktiven Orten',
    'GTA FM Sound: Stadt-Atmosphäre, Schritte, Interaktions-Sounds, Radio-Jingles + Lautstärke- & Mute-Schalter',
    'Multiplayer auf Vercel gefixt: Räume laufen über HTTP-API + Neon-DB (ohne WebSockets/wss://) mit sauberen Fehlermeldungen',
    'Lobby-, Host- und Sync-Fixes: Beitreten, Verlassen, Host-Wechsel, Emotes, Schneesturm, Kick & Payout zuverlässig',
    'Alle V1.3-Features bleiben erhalten: Subway Surfers, Silvester, Adventskalender, Map-Builder, Profile, Login & Admin',
  ],
};

export const MAIN_GAME: MainGameItem = {
  id: 'subway-surfers-fm',
  title: 'Subway Surfers: FM Winter V1.4',
  statusLabel: 'V1.4',
  genre: 'Endless Runner & Mega-Multiplayer',
  studio: 'FMPlays',
  thumbnail: subwayCoverThumb,
  description:
    'Rase durch Winter Wonderland (Nordpol-Express), Berlin, Barcelona, Paris, New York, London & München. Meistere die Training-Sandbox, feiere Silvester mit Feuerwerk & Geschenk und baue eigene Maps im Roblox-Style Map-Builder. Neu in V1.4: stabiler HTTP-Multiplayer.',
  roadmapTarget: 'Jetzt spielbar · Tägliche Updates',
  highlights: [
    '7 Maps inkl. Winter Wonderland (Eis-Schienen, Aurora & Nordpol-Express) + Strand in Barcelona',
    '5 Modi: Klassik, No-Coin-Modus, Last Runner Standing, Speed-Rush & freie Training-Sandbox',
    'Grafik-Upgrade mit Speed-FX, Grind-Funken & Hoverboard-Trails + Low-Spec-Schalter für 60 FPS',
    'Silvester-Geschenk & Roblox-Style Map-Builder für jedes Game auf FMPlays.de',
  ],
};

export const GTA_FM_GAME: MainGameItem = {
  id: 'gta-fm',
  title: 'GTA FM – Neon Bay (Admin-Beta)',
  statusLabel: 'Admin-Beta',
  genre: 'Open-World Stadt-Action',
  studio: 'FMPlays',
  thumbnail: '',
  description:
    'GTA FM ist aktuell eine geschlossene Admin-Beta: Nur verifizierte Admins betreten Neon Bay. Die Stadt hat breite Straßen mit Markierungen, Hochhäuser, NPC-Verkehr auf dem Südring und den Innenstraßen x = 0 / z = 0 (parkende Autos stehen in Parkbuchten), Industriehalle, ein Drift-Gelände und den Neon-Bay-Speedway mit Rundenzeit und Checkpoint-Rennen samt Bestenliste. Wählbar sind der BMR 336i (BMW-E36-Klasse, Heckantrieb, Drift), der Volt E (Tesla-Stil, sofortiges Drehmoment) und die MX 450 (Motocross, leicht und handlich). Am Kontakt-HQ startet die Kurierfahrt: 3 Pakete in 150 Sekunden durch die Stadt liefern.',
  roadmapTarget: 'Admin-Beta · Stadt, Verkehr, Missionen, Drift, Speedway & Rennen',
  highlights: [
    'Nur für Admins spielbar: Zugang über Anmeldung und serverseitige Admin-Prüfung',
                'Neon Bay: Straßenraster mit Markierungen, Gehwegen, Kreuzungen und echten CC0-GLB-Gebäuden; PBR-Texturen (Asphalt, Gehweg, Beton, Gras), Sonnenuntergangs-HDRI, Umgebungs-Assets (Laternen, Bäume, Zäune, Schilder, Leitplanken, Reifenstapel), Industriehalle, Drift-Gelände & Speedway',
    'Drei Fahrzeuge im Menü wählbar: BMR 336i (BMW-E36-Klasse, Heckantrieb, Drift), Volt E (Tesla-Stil, E-Antrieb, Allrad-Grip) und MX 450 (Motocross, Einzylinder, 118 kg)',
    'NPC-Verkehr: Autos fahren im Rechtsverkehr über den Südring und die Innenringe (x = 0, z = 0), bremsen vor Kurven, anderen Autos und dem Spieler; parkende Autos stehen in Parkbuchten',
    'Kurierfahrt am Kontakt-HQ: 3 Lieferstopps (Hafen-Promenade, East Mall, Speedway), 150 s Zeitlimit, HUD mit Timer & Distanz, 3D-Zielmarker und lokale Bestzeit',
    'Checkpoint-Rennen auf dem Speedway: 2 Runden, 8 Checkpoints, Countdown, Rundenzeit & Bestenliste (Server mit Neon-DB, lokaler Fallback)',
    'Realistische Fahrphysik: Beschleunigung, Bremsen, Trägheit, Grip/Drift, Federung, Kollisionen mit Gebäuden & Leitplanken',
    'Kamera-Ansichten: dynamische Verfolger-Cam, weite Cam und Hauben-/Helm-Cam (Taste C), dazu Speedway-Rundenzeit mit Bestzeit',
    'Sound: kerniger Sechszylinder mit Auspuff-Pops, futuristisches E-Motor-Surren, röhriger Einzylinder-Thumper, Reifenquietschen, Bremsen & Crashs mit Mute-/Lautstärke-Regler',
    'Grafikstufen Low / Normal / High im Spiel umschaltbar; Handy & Desktop mit Touch-Steuerung',
  ],
};

export const SKINS_CATALOG: SkinOutfitItem[] = [
  {
    id: 'old-school',
    name: 'Old School',
    rarityLabel: 'Klassiker',
    description:
      'Der originale Old-School-Subway-Runner mit klassischem Street-Look und roter Kappe.',
    currency: 'coins',
    price: 0,
    accentHex: '#ffffff',
    modelNodeName: 'Object_4',
    image: '',
  },
  {
    id: 'street-classic',
    name: 'Street Classic',
    rarityLabel: 'Standard',
    description:
      'Klassischer Metro-Runner für deinen Alltagslauf durch Berlin und Barcelona.',
    currency: 'coins',
    price: 300,
    accentHex: '#e4e4d7',
    modelNodeName: 'Object_2',
    image: '',
  },
  {
    id: 'freestyle-retro',
    name: 'Retro Freestyle',
    rarityLabel: 'Selten',
    description:
      'Urbaner Retro-Charakter im Original-Subway-Stil für schnelle Gleiswechsel.',
    currency: 'coins',
    price: 450,
    accentHex: '#d4d4d8',
    modelNodeName: 'Object_3',
    image: '',
  },
  {
    id: 'metro-guard',
    name: 'Metro Guard',
    rarityLabel: 'Spezial',
    description:
      'Der klassische Bahn-Aufseher jetzt selbst als spielbarer Runner auf den Gleisen.',
    currency: 'coins',
    price: 650,
    accentHex: '#a1a1aa',
    modelNodeName: 'Object_5',
    image: '',
  },
  // === PREMIUM FM MÜNZEN SHOP (Roblox / Fortnite Vibe) ===
  {
    id: 'cyber-santa',
    name: 'Cyber-Santa',
    rarityLabel: 'Premium · Episch',
    description:
      'Futuristischer Weihnachtsmann mit leuchtendem Neon-Mantel, Visier und Holo-Bart (Roblox/Fortnite-Style).',
    currency: 'fm',
    price: 180,
    accentHex: '#ef4444',
    auraHex: '#22d3ee',
    modelNodeName: 'procedural',
    image: '',
  },
  {
    id: 'frost-ninja',
    name: 'Frost-Ninja',
    rarityLabel: 'Premium · Episch',
    description:
      'Eiskalter Schatten-Ninja mit kristallblauer Rüstung, Stirnband und frostiger Aura.',
    currency: 'fm',
    price: 220,
    accentHex: '#38bdf8',
    auraHex: '#bae6fd',
    modelNodeName: 'procedural',
    image: '',
  },
  {
    id: 'yeti-streetwear',
    name: 'Yeti-Streetwear',
    rarityLabel: 'Premium · Legendär',
    description:
      'Schnee-Yeti im stylischen Winter-Hoodie mit Goldkette und eisigen Sneakern.',
    currency: 'fm',
    price: 260,
    accentHex: '#93c5fd',
    auraHex: '#facc15',
    modelNodeName: 'procedural',
    image: '',
  },
  {
    id: 'neon-hoodie-runner',
    name: 'Neon-Hoodie-Runner',
    rarityLabel: 'Premium · Episch',
    description:
      'Leuchtender Cyber-Hoodie mit reaktiven Neon-Streifen und getönter Arena-Maske.',
    currency: 'fm',
    price: 200,
    accentHex: '#ec4899',
    auraHex: '#a855f7',
    modelNodeName: 'procedural',
    image: '',
  },
  {
    id: 'galaxy-knight',
    name: 'Galaxy-Knight',
    rarityLabel: 'Premium · Mythisch',
    description:
      'Kosmischer Ritter mit Sternennebel-Rüstung, Plasma-Helm und violettem Licht-Schweif.',
    currency: 'fm',
    price: 350,
    accentHex: '#a855f7',
    auraHex: '#38bdf8',
    modelNodeName: 'procedural',
    image: '',
  },
  {
    id: 'heiligabend-legendaer',
    name: 'Heiligabend-Legendär',
    rarityLabel: 'Heiligabend-Exklusiv',
    description:
      'Nur über das Heiligabend-Mega-Geschenk (24.12., 18:00 Uhr) freischaltbar: Gold-Eis-Krone & Polarlicht-Rüstung.',
    currency: 'fm',
    price: 9999,
    eventExclusive: true,
    accentHex: '#facc15',
    auraHex: '#38bdf8',
    modelNodeName: 'procedural',
    image: '',
  },
  {
    id: 'silvester-koenig',
    name: 'Silvester-König',
    rarityLabel: 'Silvester-Exklusiv',
    description:
      'Nur über das Silvester-Geschenk freischaltbar: Gold-Rot-Mantel, Feuerwerks-Krone und leuchtende Funken-Aura.',
    currency: 'fm',
    price: 9999,
    eventExclusive: true,
    accentHex: '#facc15',
    auraHex: '#f43f5e',
    modelNodeName: 'procedural',
    image: '',
  },
];

export const HOVERBOARDS_CATALOG: HoverboardItem[] = [
  {
    id: 'standard-board',
    name: 'FM Standard-Board',
    rarityLabel: 'Basis',
    description: 'Zuverlässiges Allround-Hoverboard mit blauem Plasma-Antrieb.',
    currency: 'coins',
    price: 0,
    deckHex: 0x0f172a,
    railHex: 0x38bdf8,
    trailHex: 0x38bdf8,
    accentHex: '#38bdf8',
  },
  {
    id: 'sled-board',
    name: 'Schlitten-Board',
    rarityLabel: 'Premium · Winter',
    description:
      'Rot-goldenes Weihnachtsschlitten-Hoverboard mit funkelnden Kufen und Turbo-Spur.',
    currency: 'fm',
    price: 120,
    deckHex: 0xdc2626,
    railHex: 0xfacc15,
    trailHex: 0xfbbf24,
    accentHex: '#ef4444',
  },
  {
    id: 'candy-cane-board',
    name: 'Candy-Cane-Board',
    rarityLabel: 'Premium · Winter',
    description:
      'Zuckerstangen-Design in Rot-Weiß mit süßem Glitzer-Trail beim Surfen.',
    currency: 'fm',
    price: 140,
    deckHex: 0xf8fafc,
    railHex: 0xef4444,
    trailHex: 0xf43f5e,
    accentHex: '#f43f5e',
  },
  {
    id: 'ice-crystal-board',
    name: 'Eiskristall-Board',
    rarityLabel: 'Legendär · Eis',
    description:
      'Funkelndes Eiskristall-Hoverboard mit Gletscher-Aura und Frost-Schockwelle.',
    currency: 'fm',
    price: 240,
    deckHex: 0x7dd3fc,
    railHex: 0xe0f2fe,
    trailHex: 0x22d3ee,
    accentHex: '#22d3ee',
  },
  {
    id: 'feuerwerk-board',
    name: 'Feuerwerk-Board',
    rarityLabel: 'Silvester-Exklusiv',
    description:
      'Gold-rotes Show-Board mit Feuerwerks-Raketen an den Kufen und Funken-Trail — nur aus dem Silvester-Geschenk.',
    currency: 'fm',
    price: 9999,
    eventExclusive: true,
    deckHex: 0x1e1b4b,
    railHex: 0xfacc15,
    trailHex: 0xf43f5e,
    accentHex: '#f43f5e',
  },
];

export function getHoverboardById(boardId: string): HoverboardItem {
  return HOVERBOARDS_CATALOG.find((b) => b.id === boardId) ?? HOVERBOARDS_CATALOG[0];
}

export type RankTierName = 'Bronze' | 'Silber' | 'Gold' | 'Diamant' | 'FM-Champion';

export function getRankTier(rankPoints: number): {
  name: RankTierName;
  colorHex: string;
  minPoints: number;
  nextPoints: number | null;
} {
  const pts = Math.max(0, Math.floor(rankPoints));
  if (pts >= 2500) {
    return { name: 'FM-Champion', colorHex: '#22d3ee', minPoints: 2500, nextPoints: null };
  }
  if (pts >= 1400) {
    return { name: 'Diamant', colorHex: '#a855f7', minPoints: 1400, nextPoints: 2500 };
  }
  if (pts >= 700) {
    return { name: 'Gold', colorHex: '#facc15', minPoints: 700, nextPoints: 1400 };
  }
  if (pts >= 250) {
    return { name: 'Silber', colorHex: '#cbd5e1', minPoints: 250, nextPoints: 700 };
  }
  return { name: 'Bronze', colorHex: '#d97706', minPoints: 0, nextPoints: 250 };
}
