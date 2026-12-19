/**
 * Steuerungstafel (ab v5.8): kompakte Übersicht der Tasten (Desktop) und
 * Touch-Knöpfe (Handy), erreichbar aus Start- und Pausenmenü.
 */

export interface ControlsBoardSection {
  title: string;
  rows: ReadonlyArray<[action: string, keys: string]>;
}

export const CONTROLS_BOARD_DESKTOP: readonly ControlsBoardSection[] = [
  {
    title: 'Zu Fuß',
    rows: [
      ['Laufen', 'W A S D / Pfeiltasten'],
      ['Umsehen', 'Maus (Doppelklick sperrt den Zeiger)'],
      ['Sprint', 'Shift'],
      ['Springen', 'Leertaste'],
      ['Ducken / Tauchen', 'C / Strg'],
      ['Deckung', 'G'],
      ['Zielen / Schießen', 'Rechte / Linke Maustaste'],
      ['Waffe wechseln', 'Q oder 1–4'],
      ['Nachladen', 'R'],
      ['Interaktion / Mission / Reden', 'E'],
      ['Medkit', 'M'],
      ['Fallschirm', 'K'],
    ],
  },
  {
    title: 'Fahrzeug',
    rows: [
      ['Ein- / Aussteigen', 'F'],
      ['Gas / Bremse', 'W / S'],
      ['Lenken', 'A / D'],
      ['Handbremse', 'Leertaste'],
      ['Nitro', 'Shift / N'],
      ['Hupe', 'H'],
      ['Radio / stumm', 'R / M'],
      ['Kamera', 'V'],
      ['Sonderfunktion', 'X'],
    ],
  },
  {
    title: 'Handy, Karte & System',
    rows: [
      ['Handy öffnen', 'H oder Handy-Knopf oben links'],
      ['Karte öffnen', 'B oder Karte-Knopf oben links'],
      ['Route setzen', 'Pause (ESC) → Karte → Ziel antippen'],
      ['Pause', 'ESC / P'],
      ['Fotomodus', 'F10'],
      ['Hilfe', '? oben links'],
    ],
  },
];

export const CONTROLS_BOARD_TOUCH: readonly ControlsBoardSection[] = [
  {
    title: 'Zu Fuß',
    rows: [
      ['Laufen', 'Linker Joystick'],
      ['Umsehen', 'Rechte Bildschirmhälfte wischen'],
      ['Sprint', 'Knopf „Sprint“ halten'],
      ['Springen', 'Knopf „Sprung“'],
      ['Ducken / Tauchen', 'Knopf „Ducken“ / „Tauchen“'],
      ['Deckung', 'Knopf „Deckung“'],
      ['Zielen / Schießen', 'Knopf „Zielen“ / „Feuer“'],
      ['Waffe wechseln', 'Knopf „Waffe“ oder „RAD“'],
      ['Nachladen', 'Knopf „Nachladen“'],
      ['Interaktion / Mission', 'Knopf „EIN/AUS“'],
      ['Reden mit Fußgängern', 'Knopf „Reden mit …“'],
      ['Medkit / Schirm', 'Knopf „MEDKIT“ / „SCHIRM“'],
    ],
  },
  {
    title: 'Fahrzeug',
    rows: [
      ['Ein- / Aussteigen', 'Knopf „EIN/AUS“'],
      ['Gas / Bremse', 'Knopf „Gas“ / „Bremse“'],
      ['Lenken', 'Linker Joystick'],
      ['Handbremse', 'Knopf „Handbremse“'],
      ['Nitro', 'Knopf „Sprint“'],
      ['Hupe', 'Knopf „HUPE“'],
      ['Radio', 'Knopf „RADIO“'],
      ['Kamera', 'Knopf „KAMERA“'],
    ],
  },
  {
    title: 'Handy, Karte & System',
    rows: [
      ['Handy öffnen', 'Knopf „Handy“ oben links'],
      ['Karte öffnen', 'Knopf „Karte“ oben links'],
      ['Route setzen', 'Pause → Karte oder Handy → Karte → Ziel antippen'],
      ['Pause', 'Knopf „II“ oben links'],
      ['Hilfe', 'Knopf „?“ oben links'],
      ['Foto', 'Kamera-Knopf oben links'],
    ],
  },
];

export function controlsBoardFor(touch: boolean): readonly ControlsBoardSection[] {
  return touch ? CONTROLS_BOARD_TOUCH : CONTROLS_BOARD_DESKTOP;
}

export function controlsBoardLabel(touch: boolean): string {
  return touch ? 'Handy-Steuerung' : 'PC-Steuerung (Tastatur & Maus)';
}
