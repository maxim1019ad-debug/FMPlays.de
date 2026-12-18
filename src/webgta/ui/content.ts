import type { WeaponId } from '../core/events';

/**
 * Texte, Tutorial-Hinweise und Standardwerte für HUD/Menüs.
 * (Der Inhalte-Plan-Chat war nicht verfügbar – alle Texte sind hier zentral
 * gebündelt und können später an einer Stelle angepasst werden.)
 */

export const GAME_TITLE = 'WEB GTA';
export const GAME_SUBTITLE = 'NEON BAY';
/** Spielversion (sichtbar im Start- und Pausenmenü); pro Update-Chat +0.1. */
export const WEBGTA_VERSION = 'v2.7';
export const GAME_TAGLINE = 'Open-World-Action in Neon Bay';

/** Fiktive Waffennamen – identisch mit player/playerConfig.ts. */
export const WEAPON_LABELS: Readonly<Record<WeaponId, string>> = {
  fists: 'Fäuste',
  pistol: 'Kestrel 9',
  smg: 'Vesper MK-2',
  shotgun: 'Bellwether 12',
};

export const TUTORIAL_DESKTOP =
  'Laufen: WASD · Sprint (Ausdauer): Shift · Springen/Klettern: Leertaste · ' +
  'Ducken/Tauchen: C oder Strg · Kamera: Maus (Doppelklick sperrt den Zeiger) · Zielen (ADS): Rechtsklick · ' +
  'Kamera im Auto: V (Nah/Mittel/Fern/Ego/Kino) · Fahrzeug ein/aus: F · ' +
  'Mission/Interaktion/Reden (bei Fußgängern): E · Deckung: G · Waffe ziehen: Q oder 1–4 · ' +
  'Schießen: Linksklick · ' +
  'Nachladen: R (zu Fuß) · Hupe: H (im Auto) · Radio-Sender: R (im Auto) · Radio stumm: M (im Auto) · ' +
  'Medkit: M · Fallschirm: K · Handy: H (zu Fuß) oder Handy-Knopf oben links · Foto: F10 · ' +
  'Sonderfunktion im Fahrzeug (Gabel, Mulde, Türen, Auflieger): X · U-Bahn an Stationen: F · Pause: ESC';

export const TUTORIAL_TOUCH =
  'Laufen/Lenken: Joystick links (analog) · Kamera: rechte Bildschirmhälfte wischen (nicht auf Buttons) · ' +
  'Gas, Bremse, Sprint/Nitro, Handbremse, Sprung, Ducken, Schießen, Nachladen, Zielen: Buttons rechts · ' +
  'Ein-/Aussteigen & Interagieren/Mission: EIN/AUS · Reden mit Fußgängern: großer Knopf „Reden mit …“ · Waffe wechseln: WAFFE · ' +
  'Deckung: Button DECKUNG · Tauchen/Ducken: Button TAUCHEN · ' +
  'Medkit: Button MEDKIT · Fallschirm: Button SCHIRM · ' +
  'Im Auto: Buttons HUPE und RADIO rechts · Kamera Nah/Mittel/Fern/Ego/Kino: Button KAMERA · ' +
  'Handy: Knopf Handy oben links (Badge bei neuen Nachrichten) · Hilfe: ? oben links · Foto: Kamera-Knopf · Pause: Button oben links';

export const TUTORIAL_DURATION_SEC = 12;

export const MISSION_START_HINT =
  'Gelbe Marker auf der Karte = Missionen · E startet eine Mission';

export const CONTROL_HELP: ReadonlyArray<{ title: string; rows: ReadonlyArray<[string, string]> }> = [
  {
    title: 'Zu Fuß',
    rows: [
      ['Laufen', 'W A S D / Pfeiltasten'],
      ['Sprint (verbraucht Ausdauer)', 'Shift – leer = Pause bis erholt'],
      ['Sprung / Klettern', 'Leertaste (Klettern: Leertaste gegen Mauer, Geländer, Auto, Kiste, Zaun)'],
      ['Ducken / Schleichen / Tauchen', 'C / Strg halten (in Pause: Halten / Umschalten)'],
      ['Deckung', 'G'],
      ['Deckungswechsel', 'in Deckung Sprint + Richtung'],
      ['Kamera', 'Maus (Doppelklick = Zeiger sperren), 360° frei'],
      ['Zielen (ADS)', 'Rechte Maustaste – über die rechte Schulter, Fadenkreuz, Ziel-Zoom'],
      ['Scharfschützen-Zielfernrohr', 'Rechte Maustaste – starker Zoom (sobald ein Scharfschützengewehr ausgerüstet ist)'],
      ['Interagieren / Mission starten', 'E'],
      ['Mit Fußgänger reden (wenn nah)', 'E – öffnet das Gesprächs-Panel'],
      ['Fahrzeug ein/aus', 'F'],
      ['Waffe ziehen / wechseln', 'Q oder 1–4'],
      ['Schießen / Zielen', 'Linke / Rechte Maustaste'],
      ['Nachladen', 'R'],
      ['Medkit benutzen', 'M'],
      ['Fallschirm öffnen', 'K (in der Luft ab 6 m)'],
      ['Handy öffnen', 'H (zu Fuß) oder Handy-Knopf oben links – im Auto ist H die Hupe'],
      ['Hilfe / Tutorial', '? oben links'],
    ],
  },
  {
    title: 'Fahrzeug',
    rows: [
      ['Ein-/Aussteigen', 'F'],
      ['Gas / Bremse', 'W / S'],
      ['Lenken', 'A / D'],
      ['Handbremse', 'Leertaste'],
      ['Nitro', 'Shift / N'],
      ['Hupe', 'H'],
      ['Radio-Sender weiter', 'R'],
      ['Radio stumm / an', 'M'],
      ['Kamera umschalten', 'V – Nah / Mittel / Fern / Ego (Cockpit) / Kino'],
      ['Sonderfunktion (Gabel, Mulde, Türen, Auflieger)', 'X'],
      ['U-Bahn ein-/aussteigen (an Stationen, Türen offen)', 'F'],
      ['Fahrrad treten', 'W / Gas – verbraucht Tritt-Ausdauer, Rollen erholt sie'],
    ],
  },
  {
    title: 'Kampf',
    rows: [
      ['Waffe ziehen / wechseln', 'Q oder 1–4'],
      ['Schießen', 'Linke Maustaste'],
      ['Zielen', 'Rechte Maustaste'],
      ['Nachladen', 'R'],
    ],
  },
  {
    title: 'Handy (Touch)',
    rows: [
      ['Joystick links', 'Laufen (360°) / im Auto lenken'],
      ['Rechte Bildschirmhälfte wischen', 'Kamera 360° drehen (nicht auf den Touch-Knöpfen)'],
      ['Buttons rechts', 'Gas, Bremse, Handbremse, Sprint/Nitro, Sprung, Ducken, EIN/AUS, Waffe, Feuer, Nachladen, Zielen, DECKUNG, TAUCHEN, MEDKIT, SCHIRM'],
      ['Sprint-Button', 'Rechte Spalte, mind. 44 px – halten zum Sprinten'],
      ['Ducken-Button', 'Tippen (Umschalten) oder halten (Einstellung Pause: Ducken)'],
      ['HUPE / RADIO (im Auto)', 'Buttons rechts oben'],
      ['Kamera im Auto (Nah/Mittel/Fern/Ego/Kino)', 'Button KAMERA rechts oben (mind. 44 px)'],
      ['Handy', 'Knopf Handy oben links (mit Badge für neue Nachrichten)'],
      ['Hilfe / Pause', '? bzw. Button oben links'],
      ['Fotomodus', 'Kamera-Knopf oben links'],
      ['Mit Fußgänger reden', 'großer Knopf „Reden mit …“ unten, wenn du nah bist (mind. 44 px)'],
      ['Mit NPC in Gebäuden reden', 'großer Knopf „Reden mit …“; an der Theke öffnet der Knopf „Theke“ bzw. „Laden öffnen“ das Ladenpanel'],
    ],
  },
  {
    title: 'Fotomodus',
    rows: [
      ['PC: Start / Ende', 'F10 oder Kamera-Knopf im HUD'],
      ['PC: Drehen / Zoomen', 'Maus ziehen / Mausrad'],
      ['PC: Beenden', 'ESC oder F10'],
      ['Handy: Start / Ende', 'Kamera-Knopf / „Beenden“'],
      ['Handy: Drehen / Zoomen', '1 Finger ziehen / 2 Finger'],
    ],
  },
  {
    title: 'Pausenmenü',
    rows: [
      ['Zielhilfe', 'An / Aus'],
      ['Kamera-Empfindlichkeit', 'Niedrig / Normal / Hoch'],
      ['Kamera Y invertieren', 'An / Aus'],
      ['Kamera-Wackeln', 'An / Aus'],
      ['Kamera im Auto', 'Nah / Mittel / Weit / Ego / Kino'],
      ['Kamera-Rückzentrierung', 'Aus / Niedrig / Normal / Stark'],
      ['Lenk-Empfindlichkeit', 'Niedrig / Normal / Hoch'],
      ['Joystick (Touch)', 'Analog / Digital'],
      ['Ducken', 'Halten / Umschalten'],
      ['Vibration (Touch)', 'An / Aus'],
      ['Grafik-Preset', 'Low / Medium / High'],
      ['Lautstärke', 'Regler 0–100 %'],
      ['Touch-Steuerung', 'Auto / An / Aus'],
      ['Ansicht im Auto', 'Außen / Innen (auch Taste V)'],
    ],
  },
  {
    title: 'Freies Spiel',
    rows: [
      ['Missionen', 'E am gelben Marker (5 Stück)'],
      ['Läden', 'E am Marker: Werkstatt, Waffenladen, Imbiss'],
      ['Taxi „Nachtfahrt“', 'E am Taxistand Neon Heights (City Cab 90)'],
      ['Kiezpakete', '25 Stück – einfach einsammeln'],
      ['Fußgänger & Dialoge', 'E in der Nähe (am Handy großer Reden-Knopf) – Tipps, Gerüchte, Aufgaben, Geheimcodes'],
      ['NPCs in Gebäuden', 'In den 8 begehbaren Gebäuden stehen NPCs mit Dialogen (Herr Brandt im Autohaus). Reden-Knopf vs. Theke trennen: E an der Theke öffnet den Laden, E beim NPC öffnet das Gespräch.'],
      ['Erfolge / Statistik', 'Pausenmenü (ESC / P)'],
      ['Radio (im Auto)', 'R = Sender, M = stumm'],
      ['Speichern', 'automatisch · „Weiter“ im Startmenü'],
      ['Geheimcodes', 'Es gibt Geheimcodes: Tippe z.B. GELD, STERNE, REGEN oder REPARATUR im laufenden Spiel (nicht in Menüs).'],
    ],
  },
  {
    title: 'System',
    rows: [
      ['Pause', 'ESC / P / Button oben links'],
      ['Handy', 'H (zu Fuß) / Handy-Knopf oben links'],
      ['Hilfe / Tutorial', '? oben links'],
      ['Hupe', 'H (im Auto)'],
      ['Fotomodus', 'F10 / Kamera-Knopf im HUD'],
      ['Mission starten', 'E am gelben Marker'],
    ],
  },
];

export const TOAST_TEXTS = {
  busted: 'Verhaftet',
  wasted: 'Ausgeraubt',
  missionCompleted: 'Mission geschafft',
  missionFailed: 'Mission fehlgeschlagen',
  missionStarted: 'Mission gestartet',
  newGame: 'Neues Spiel gestartet',
  restarted: 'Neustart – viel Glück!',
  saveCorrupt: 'Spielstand war defekt – neu gestartet',
  saveVersion: 'Alte Spielstand-Version – neu gestartet',
} as const;

export const MISSION_STATUS_LABELS: Readonly<Record<string, string>> = {
  started: 'Mission',
  checkpoint: 'Checkpoint',
  completed: 'Geschafft',
  failed: 'Fehlgeschlagen',
  cancelled: 'Abgebrochen',
};

export const TOUCH_BUTTON_LABELS = {
  gas: 'Gas',
  brake: 'Bremse',
  handbrake: 'Handbremse',
  nitro: 'Sprint',
  jump: 'Sprung',
  crouch: 'Ducken',
  action: 'Ein/Aus',
  weapon: 'Waffe',
  fire: 'Feuer',
  reload: 'Nachladen',
  aim: 'Zielen',
  view: 'Kamera',
  dive: 'Tauchen',
  cover: 'Deckung',
  heal: 'Medkit',
  parachute: 'Schirm',
  vehicleAction: 'AKTION',
} as const;
