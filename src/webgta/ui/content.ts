import type { WeaponId } from '../core/events';

/**
 * Texte, Tutorial-Hinweise und Standardwerte für HUD/Menüs.
 * (Der Inhalte-Plan-Chat war nicht verfügbar – alle Texte sind hier zentral
 * gebündelt und können später an einer Stelle angepasst werden.)
 */

export const GAME_TITLE = 'WEB GTA';
export const GAME_SUBTITLE = 'NEBELHAFEN';
export const GAME_TAGLINE = 'Open-World-Action im Browser';

export const WEAPON_LABELS: Readonly<Record<WeaponId, string>> = {
  fists: 'Fäuste',
  pistol: 'Pistole',
  smg: 'Maschinenpistole',
  shotgun: 'Schrotflinte',
};

export const TUTORIAL_DESKTOP =
  'Laufen: WASD · Kamera: Maus (Doppelklick sperrt den Zeiger) · Fahrzeug ein/aus: F · ' +
  'Nitro: Shift · Schießen: Linksklick · Zielen: Rechtsklick · Nachladen: R · Waffe: Q / 1–4 · ' +
  'Pause: ESC · Hinweis erneut: H';

export const TUTORIAL_TOUCH =
  'Laufen/Lenken: Joystick links · Kamera: über die Szene wischen · ' +
  'Gas, Bremse, Nitro, Handbremse, Sprung, Schießen, Nachladen, Zielen: Buttons rechts · ' +
  'Ein-/Aussteigen & Interagieren: EIN/AUS · Pause: Button oben links';

export const TUTORIAL_DURATION_SEC = 12;

export const CONTROL_HELP: ReadonlyArray<{ title: string; rows: ReadonlyArray<[string, string]> }> = [
  {
    title: 'Zu Fuß',
    rows: [
      ['Laufen', 'W A S D / Pfeiltasten'],
      ['Sprint', 'Shift'],
      ['Sprung', 'Leertaste'],
      ['Kamera', 'Maus (Doppelklick = Zeiger sperren)'],
      ['Interagieren', 'E'],
      ['Fahrzeug ein/aus', 'F'],
    ],
  },
  {
    title: 'Fahrzeug',
    rows: [
      ['Gas / Bremse', 'W / S'],
      ['Lenken', 'A / D'],
      ['Handbremse', 'Leertaste'],
      ['Nitro', 'Shift'],
      ['Hupe', 'H'],
    ],
  },
  {
    title: 'Kampf',
    rows: [
      ['Schießen', 'Linke Maustaste'],
      ['Zielen', 'Rechte Maustaste'],
      ['Nachladen', 'R'],
      ['Waffe wechseln', 'Q oder 1–4'],
    ],
  },
  {
    title: 'Handy (Touch)',
    rows: [
      ['Joystick links', 'Laufen und Lenken'],
      ['Szene wischen', 'Kamera drehen'],
      ['Buttons rechts', 'Gas, Bremse, Handbremse, Nitro, Sprung, Ein/Aus, Waffe, Feuer, Nachladen, Zielen'],
    ],
  },
  {
    title: 'System',
    rows: [
      ['Pause', 'ESC / P / Button oben links'],
      ['Tutorial', 'H'],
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
  nitro: 'Nitro',
  jump: 'Sprung',
  action: 'Ein/Aus',
  weapon: 'Waffe',
  fire: 'Feuer',
  reload: 'Nachladen',
  aim: 'Zielen',
} as const;
