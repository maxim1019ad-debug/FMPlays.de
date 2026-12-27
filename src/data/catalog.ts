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
  title: 'Stabiler HTTP-Multiplayer & alle V1.3-Features',
  items: [
    'Multiplayer auf Vercel gefixt: Räume laufen über HTTP-API + Neon-DB (ohne WebSockets/wss://) mit sauberen Fehlermeldungen',
    'Lobby-, Host- und Sync-Fixes: Beitreten, Verlassen, Host-Wechsel, Emotes, Schneesturm, Kick & Payout zuverlässig',
    'Alle V1.3-Features bleiben erhalten: Subway Surfers, Silvester, Adventskalender, Map-Builder, Profile, Login & Admin',
  ],
};

export const CHANGELOG_V15: ChangelogEntry = {
  version: 'V1.5',
  dateLabel: 'Update Heute',
  title: 'Handy-Feinschliff & Stabilität für Subway Surfers',
  items: [
    'Handy-Navigation ab 360 px aufgeräumt: kein sichtbarer Scrollbalken mehr, Tabs bleiben erreichbar',
    'Subway Surfers: Mehrfinger-Wischen und Touch-Abbruch stabil, automatische Pause beim Tab-Wechsel, mobiler Board-Hinweis „Doppeltipp“',
    'Einstellungen: Steuerungsempfindlichkeit schon ab 0,5x wie im FM-Menü, kleinere Text- und Tippfehler behoben',
    'Alle V1.4-Features bleiben erhalten: stabiler HTTP-Multiplayer, Silvester-Event, Adventskalender, Map-Builder, Profile, Login & Admin',
  ],
};

export const CHANGELOG_V16: ChangelogEntry = {
  version: 'V1.6',
  dateLabel: 'Update V1.6',
  title: 'Bug-Fix-Runde für Portal, Shop & Spiele',
  items: [
    'Shop & Lobby zeigen Silvester-Exklusivware korrekt an (Skin & Feuerwerk-Board statt „Zu wenig FM“ oder „24.12.“)',
    'Runner: FM-Menü-Pause, Doppeltipp-Zoom am Handy, No-Coin-Bestzeit und doppelter Lobby-Knopf behoben',
    'Adventskalender, Silvester-Countdown, Europa-Krone-Anzeige und Download-Seite mit richtiger Version und Daten',
    'Server & Cache: lokaler Admin-Verifizieren-Knopf funktioniert, Service Worker lädt neue Builds sauber nach',
    'Alle V1.5-Features bleiben erhalten: Handy-Feinschliff, stabiler HTTP-Multiplayer, Silvester-Event, Adventskalender, Map-Builder, Profile, Login & Admin',
  ],
};

export const CHANGELOG_V17: ChangelogEntry = {
  version: 'V1.7',
  dateLabel: 'Update Heute',
  title: 'Neustart: Alte Spiele entfernt, neue Spiele kommen bald',
  items: [
    'Alle bisherigen Spiele, Downloads und Spiel-Links sind entfernt',
    'Startseite, Login, Konto, Einstellungen und Admin-Bereich bleiben erhalten',
    'Die Spieleliste ist leer: Neue Spiele kommen bald',
  ],
};

export const CHANGELOG_V18: ChangelogEntry = {
  version: 'V1.8',
  dateLabel: 'Update Heute',
  title: 'Europa-Krone v0.1 ist da: die Spieleliste ist nicht mehr leer',
  items: [
    'Neues Spiel Europa-Krone (v0.1): eigene Seite /europa mit blockiger 3D-Karte von Europa',
    'Länder mit klaren Grenzen und Namen, Städte wie Hamburg, Kiel und Magdeburg auf einen Blick',
    'Eigener Avatar in dritter Person: WASD oder Pfeiltasten laufen, Maus oder Finger dreht die Kamera, Joystick am Handy',
    'Spieleliste auf der Startseite zeigt Europa-Krone mit Version v0.1 und einem Spielen-Knopf',
    'Alle bisherigen Bereiche bleiben: Login, Konto, Einstellungen, Admin und PWA',
  ],
};

export const CHANGELOG_V19: ChangelogEntry = {
  version: 'V1.9',
  dateLabel: 'Update Heute',
  title: 'Europa-Krone v0.2: KI-Länder und Figuren laufen über die Karte',
  items: [
    'Europa-Krone (v0.2): In allen 35 Ländern laufen jetzt eigene KI-Figuren im gleichen blockigen Klötzchen-Stil wie dein Avatar',
    'Jedes Land hat ein Profil von leicht bis profi: Tempo, Pausen, Fehler und Angriffslust unterscheiden sich',
    'Figuren laufen durch ihre Städte, bleiben auf eigenem Land, machen an Grenzen Halt und bewegen sich in kleinen Gruppen',
    'Für Handys optimiert: wenige Draw-Calls, nur Figuren in der Nähe werden voll animiert',
    'Spieleliste auf der Startseite zeigt Europa-Krone mit Version v0.2',
  ],
};

export const CHANGELOG_V20: ChangelogEntry = {
  version: 'V2.0',
  dateLabel: 'Update Heute',
  title: 'Europa-Krone v0.3: neues HUD, klares Menü und Vollbild',
  items: [
    'Europa-Krone (v0.3): Aufgeräumtes HUD mit Land, Stadt, Version und Menü-Knopf, alles passt ab 360 px',
    'Pausenmenü mit Weiter, Zurück zum Portal und Vollbild an oder aus; im Vollbild gibt es einen Knopf zum Verlassen',
    'Startmenü sagt jetzt klar, was schon da ist: Karte mit 35 Ländern, Avatar und KI-Figuren; nächstes Ziel sind Strategie-Modus und Multiplayer',
    'Handy: Joystick links, Kamera-Ziehen rechts, große Knöpfe und Abstand zu Notch und Leiste unten',
    'Spieleliste auf der Startseite zeigt Europa-Krone mit Version v0.3',
  ],
};

export const CHANGELOG_V21: ChangelogEntry = {
  version: 'V2.1',
  dateLabel: 'Update Heute',
  title: 'Europa-Krone v0.4: Strategie-Modus mit Truppen und Ziel',
  items: [
    'Europa-Krone (v0.4): Neuer Strategie-Modus, Knopf „Karte“ oben rechts oder Taste K schaltet zwischen Laufen und Karte von oben um',
    'Länder antippen, eigenes Land gold markiert, Truppenzahl über jedem Land, Grenzen klar sichtbar, Karte am Handy zoombar',
    'Truppen sammeln, in Nachbarländer schicken und angreifen; mehr Truppen gewinnen mit Verlusten, eigene und KI-Truppen in verschiedenen Farben',
    'KI-Länder nutzen ihre Profile von leicht bis profi: leichte greifen selten an, profi schnell und aggressiv, mit Zögern und Vorpreschen',
    'Ziel: 10 Länder in 3 Minuten erobern; Anzeige zeigt Ziel, Zeit und wer führt; Sieg oder Niederlage erscheint klar',
    'Spieleliste auf der Startseite zeigt Europa-Krone mit Version v0.4',
  ],
};

export const CHANGELOG_V22: ChangelogEntry = {
  version: 'V2.2',
  dateLabel: 'Update Heute',
  title: 'Europa-Krone v0.5: Bunker und Schutz im Strategie-Modus',
  items: [
    'Europa-Krone (v0.5): Jedes Land hat einen Bunker mit Stufe und Schutz, die Schweiz hat den höchsten Schutz (60 %)',
    'Bunker-Symbol mit Zahl über jedem Land und Zeile „Bunker: Stufe · Schutz %“ im Länder-Panel',
    'Truppen im Panel in den Bunker stecken („In Bunker“) oder zurückholen („Aus Bunker“); Bunker-Truppen verteidigen nur und greifen nicht mit an',
    'Kampf: normale Truppen verteidigen zuerst, dann die Bunker-Truppen mit Schutzbonus; Angreifer brauchen deutlich mehr Truppen und verlieren mehr',
    'KI nutzt Bunker nach Profil: vorsichtige stecken Truppen hinein, aggressive lassen sie draußen; Bunker-Truppen sind silbern markiert',
    'Spieleliste auf der Startseite zeigt Europa-Krone mit Version v0.5',
  ],
};

export const CHANGELOG_V23: ChangelogEntry = {
  version: 'V2.3',
  dateLabel: 'Update Heute',
  title: 'Europa-Krone v0.6: Spieler und Kamera neu',
  items: [
    'Europa-Krone (v0.6): Avatar läuft, rennt (Shift oder Knopf am Handy) und springt (Leertaste oder Knopf), Arme und Beine schwingen in Klötzchen-Optik',
    'Kamera: Am Desktop rechte Maustaste halten und Maus bewegen (fester Mauszeiger), am Handy auf der rechten Bildschirmhälfte wischen',
    'Kamera stößt nicht durch Berge oder Häuser, sondern rückt näher heran',
    'Kollision: nicht durch Häuser, Bäume oder steile Hänge laufen, nicht im Boden einsinken, Wasser bleibt begehbar',
    'KI-Figuren wechseln nach einer Eroberung den Besitz und laufen im neuen Besitz weiter',
    'Spieleliste auf der Startseite zeigt Europa-Krone mit Version v0.6',
  ],
};

export const CHANGELOG_V24: ChangelogEntry = {
  version: 'V2.4',
  dateLabel: 'Update Heute',
  title: 'Europa-Krone v0.7: flacheres Gelände, dicke Grenzen und Island',
  items: [
    'Europa-Krone (v0.7): Gelände ist flacher und weicher, Berge nur noch in echten Gebirgen und überall begehbar',
    'Küsten mit Sandstrand und flachem Übergang ins Wasser, keine Felswände mehr am Meer',
    'Dicke dunkle Ländergrenzen auf dem Boden, in der Lauf-Sicht gut sichtbar (mindestens 2 Blöcke breit)',
    'Bäume sind durchlaufbar, Häuser und steile Hänge blockieren weiter',
    'Island mit Reykjavík ist neu und über Wasser erreichbar',
    'Großbritannien und Irland liegen weiter vom Festland weg, der Ärmelkanal ist breiter',
    'KI-Figuren spawnen versetzt und halten beim Laufen etwas Abstand',
    'Spieleliste auf der Startseite zeigt Europa-Krone mit Version v0.7',
  ],
};

export const CHANGELOG_V25: ChangelogEntry = {
  version: 'V2.5',
  dateLabel: 'Update Heute',
  title: 'Europa-Krone v0.8: Multiplayer mit Raumcode',
  items: [
    'Europa-Krone (v0.8): Mehrspieler für bis zu 4 Spieler mit 4-stelligem Raumcode erstellen und beitreten',
    'Spieler sehen sich in der Lauf-Sicht als Figuren mit Namen und wechselnder Avatar-Farbe',
    'Position und Blickrichtung werden über Supabase Realtime abgeglichen',
    'Eroberte Länder und Bunker bleiben beim Besitzer und sind für alle im Raum in der Spielerliste sichtbar',
    'Verbindungsabbruch: Figur verschwindet, der Raum bleibt für die anderen nutzbar',
    'Ohne Internet oder ohne Supabase-Tabellen läuft der Einzelspieler normal weiter, mit klarem Hinweis',
    'Handyfreundliche Mehrspieler-Oberfläche ab 360 px Breite',
    'Spieleliste auf der Startseite zeigt Europa-Krone mit Version v0.8',
  ],
};

export const MAIN_GAME: MainGameItem = {
  id: 'fmplays-portal',
  title: 'FMPlays Portal V2.5',
  statusLabel: 'V2.5',
  genre: 'Portal',
  studio: 'FMPlays',
  thumbnail: '',
  description: 'FMPlays Startseite mit Konto, Einstellungen und Admin-Bereich. Europa-Krone v0.8 bringt Multiplayer mit Raumcode, Figuren mit Namen und Besitz-Anzeige.',
  roadmapTarget: 'Europa-Krone: weitere Feinarbeit',
  highlights: ['Europa-Krone v0.8', 'Multiplayer', 'Raumcode'],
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
