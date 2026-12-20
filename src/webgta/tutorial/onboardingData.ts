/**
 * Onboarding-Daten (ab v9.5): Startziele, Hilfe-Themen und einmalige Hinweise.
 * Reine Daten ohne DOM/Three – direkt testbar.
 */

/* ------------------------------------------------------------------ Einmalige Hinweise */

export const HINT_IDS = [
  'weaponShop',
  'fence',
  'auction',
  'job',
  'map',
  'phone',
  'prison',
  'touchDrive',
  'touchAim',
  'firstFight',
  'firstEnter',
] as const;

export type HintId = (typeof HINT_IDS)[number];
export const ALL_HINT_IDS: readonly HintId[] = HINT_IDS;

export function isHintId(value: unknown): value is HintId {
  return typeof value === 'string' && (HINT_IDS as readonly string[]).includes(value);
}

export interface HintDef {
  title: string;
  /** Text für PC (Tastatur/Maus). */
  text: string;
  /** Text für Handy (Touch); fällt auf `text` zurück. */
  touchText?: string;
}

export const HINTS: Readonly<Record<HintId, HintDef>> = {
  weaponShop: {
    title: 'Waffenladen',
    text: 'Waffenladen: Waffen, Munition und Westen kaufst du hier an der Theke. Mit E öffnest du das Angebot.',
    touchText: 'Waffenladen: Waffen, Munition und Westen kaufst du hier an der Theke. Tippe EIN/AUS, um das Angebot zu öffnen.',
  },
  fence: {
    title: 'Hehler',
    text: 'Hehlerwerkstatt: Hier verkaufst du Beute und Sammelobjekte – ohne Fragen, aber die Polizei schaut manchmal hin.',
    touchText: 'Hehlerwerkstatt: Hier verkaufst du Beute und Sammelobjekte – ohne Fragen, aber die Polizei schaut manchmal hin.',
  },
  auction: {
    title: 'Auktion',
    text: 'Auktionshaus: Gebrauchtwagen werden im Bieterstreit versteigert. Achte auf dein Geld und bleib beim Gebot dran.',
    touchText: 'Auktionshaus: Gebrauchtwagen werden im Bieterstreit versteigert. Tippe zum Bieten auf den Knopf am Fahrzeug.',
  },
  job: {
    title: 'Job',
    text: 'Job gestartet: Folge dem Ziel-Marker. Auf der Karte siehst du das Ziel und die Restzeit im HUD.',
    touchText: 'Job gestartet: Folge dem Ziel-Marker. Das Handy zeigt dir das Ziel, die Restzeit steht oben im HUD.',
  },
  map: {
    title: 'Karte',
    text: 'Große Karte: Tippe auf ein Ziel, um einen Wegpunkt zu setzen. Die Route erscheint auf der Minimap unten links.',
    touchText: 'Große Karte: Tippe auf ein Ziel, um einen Wegpunkt zu setzen. Die Route erscheint auf der kleinen Karte unten links.',
  },
  phone: {
    title: 'Handy',
    text: 'Handy: Missionen, Karte, Kontakte und Notruf findest du in den Apps. Die Karte ist auch hier direkt dabei.',
    touchText: 'Handy: Missionen, Karte, Kontakte und Notruf findest du in den Apps. Wische oder tippe die App-Symbole an.',
  },
  prison: {
    title: 'Gefängnis',
    text: 'Im Gefängnis: Schleiche mit C, verstecke dich in Schränken oder unter der Pritsche. Oben links läuft die Haftzeit.',
    touchText: 'Im Gefängnis: Schleichen mit dem Knopf Ducken, verstecken in Schränken oder unter der Pritsche. Oben läuft die Haftzeit.',
  },
  touchDrive: {
    title: 'Erste Fahrt',
    text: 'Fahren: W und S für Gas und Bremse, A und D lenken, Leertaste ist die Handbremse.',
    touchText: 'Fahren am Handy: Halte den Gas-Knopf gedrückt und lenke mit dem linken Joystick. Bremsen mit Bremse.',
  },
  touchAim: {
    title: 'Zielen mit Zielhilfe',
    text: 'Zielen: Rechte Maustaste hält das Ziel im Fokus, mit der linken Maustaste schießt du.',
    touchText: 'Zielen am Handy: Halte den Zielen-Knopf. Die Zielhilfe zieht den Schuss leicht zum nächsten Ziel. Ausschalten in den Einstellungen.',
  },
  firstFight: {
    title: 'Erster Kampf',
    text: 'Kampf: Waffe mit Q ziehen, R lädt nach, G geht in Deckung, M nutzt ein Medkit.',
    touchText: 'Kampf am Handy: FEUER schießt, NACHLADEN lädt nach, der Medkit-Knopf heilt dich. Deckung schützt.',
  },
  firstEnter: {
    title: 'Einsteigen',
    text: 'Einsteigen: Gehe zu einem Auto und drücke F. Mit demselben Knopf steigst du wieder aus.',
    touchText: 'Einsteigen am Handy: Gehe zu einem Auto und tippe EIN/AUS. Mit demselben Knopf steigst du wieder aus.',
  },
};

/** Dauer eines einmaligen Hinweises in Sekunden. */
export const HINT_DURATION_SEC = 10;

export function hintText(id: HintId, touch: boolean): string {
  const def = HINTS[id];
  return touch ? def.touchText ?? def.text : def.text;
}

/* ------------------------------------------------------------------ Offener Startbildschirm */

export const START_GOAL_IDS = ['story', 'job', 'explore'] as const;
export type StartGoalId = (typeof START_GOAL_IDS)[number];

export function isStartGoalId(value: unknown): value is StartGoalId {
  return typeof value === 'string' && (START_GOAL_IDS as readonly string[]).includes(value);
}

export interface StartGoalCard {
  id: StartGoalId;
  kicker: string;
  title: string;
  /** Ein Satz, was man dort machen kann. */
  text: string;
  /** Ein Satz, wie man dorthin kommt. */
  path: string;
}

export const START_GOAL_CARDS: readonly StartGoalCard[] = [
  {
    id: 'story',
    kicker: 'Story',
    title: 'Erste Story-Mission',
    text: 'Starte die Story in Neon Heights und verdiene dein erstes Geld mit einer Mission.',
    path: 'Weg: Handy → Missionen → Story, oder folge dem gelben Marker.',
  },
  {
    id: 'job',
    kicker: 'Geld',
    title: 'Geld verdienen: Job',
    text: 'Ein Taxi-, Kurier- oder Abschleppjob bringt dir schnell Bargeld.',
    path: 'Weg: Handy → Missionen → Jobs, oder zum Job-Marker.',
  },
  {
    id: 'explore',
    kicker: 'Frei',
    title: 'Umsehen: Stadt und Karte',
    text: 'Entdecke Neon Bay zu Fuß oder mit dem Auto und öffne die große Karte.',
    path: 'Weg: Karte-Knopf oben links, Taste B oder Pause → Karte.',
  },
];

/* ------------------------------------------------------------------ Hilfe-Themen */

export const HELP_TOPIC_IDS = [
  'steuern',
  'kaempfen',
  'auto',
  'geld',
  'karte',
  'handy',
  'speichern',
] as const;
export type HelpTopicId = (typeof HELP_TOPIC_IDS)[number];

export interface HelpTopicDef {
  id: HelpTopicId;
  title: string;
  summary: string;
  desktop: ReadonlyArray<readonly [string, string]>;
  touch: ReadonlyArray<readonly [string, string]>;
}

export const HELP_TOPICS: readonly HelpTopicDef[] = [
  {
    id: 'steuern',
    title: 'Steuern',
    summary: 'Laufen, umsehen, springen und interagieren.',
    desktop: [
      ['Laufen', 'W A S D oder Pfeiltasten'],
      ['Umsehen', 'Maus (Doppelklick sperrt den Zeiger)'],
      ['Sprint / Springen', 'Shift / Leertaste'],
      ['Interagieren / Mission', 'E'],
      ['Pause', 'ESC oder P'],
    ],
    touch: [
      ['Laufen', 'Linker Joystick'],
      ['Umsehen', 'Rechte Bildschirmhälfte wischen'],
      ['Sprint / Springen', 'Knopf „Sprint“ / „Sprung“'],
      ['Interagieren / Mission', 'Knopf „EIN/AUS“'],
      ['Pause', 'Knopf „II“ oben links'],
    ],
  },
  {
    id: 'kaempfen',
    title: 'Kämpfen',
    summary: 'Waffe ziehen, zielen, schießen und in Deckung gehen.',
    desktop: [
      ['Waffe ziehen / wechseln', 'Q oder 1–4'],
      ['Zielen / Schießen', 'Rechte / linke Maustaste'],
      ['Nachladen', 'R'],
      ['Deckung', 'G'],
      ['Medkit', 'M'],
    ],
    touch: [
      ['Waffe ziehen / wechseln', 'Knopf „Waffe“ oder „RAD“'],
      ['Zielen / Schießen', 'Knopf „Zielen“ / „Feuer“'],
      ['Nachladen', 'Knopf „Nachladen“'],
      ['Deckung', 'Knopf „Deckung“'],
      ['Medkit', 'Knopf „MEDKIT“'],
    ],
  },
  {
    id: 'auto',
    title: 'Auto',
    summary: 'Einsteigen, fahren, aussteigen.',
    desktop: [
      ['Ein- / Aussteigen', 'F'],
      ['Gas / Bremse', 'W / S'],
      ['Lenken', 'A / D'],
      ['Handbremse', 'Leertaste'],
      ['Kamera / Hupe', 'V / H'],
    ],
    touch: [
      ['Ein- / Aussteigen', 'Knopf „EIN/AUS“'],
      ['Gas / Bremse', 'Knopf „Gas“ / „Bremse“'],
      ['Lenken', 'Linker Joystick'],
      ['Handbremse', 'Knopf „Handbremse“'],
      ['Kamera / Hupe', 'Knopf „KAMERA“ / „HUPE“'],
    ],
  },
  {
    id: 'geld',
    title: 'Geld',
    summary: 'Jobs, Missionen, Läden und Hehler.',
    desktop: [
      ['Missionen', 'Gelber Marker, mit E starten'],
      ['Jobs', 'Handy → Missionen → Jobs oder Job-Marker'],
      ['Läden', 'E an der Theke: Waffenladen, Werkstatt, Imbiss'],
      ['Hehler / Auktion', 'Hinterhof Eisenkai / Auktionshalle Hafenkai'],
      ['Bargeld', 'Anzeige oben rechts im HUD'],
    ],
    touch: [
      ['Missionen', 'Gelber Marker, mit „EIN/AUS“ starten'],
      ['Jobs', 'Handy → Missionen → Jobs oder Job-Marker'],
      ['Läden', '„EIN/AUS“ an der Theke: Waffenladen, Werkstatt, Imbiss'],
      ['Hehler / Auktion', 'Hinterhof Eisenkai / Auktionshalle Hafenkai'],
      ['Bargeld', 'Anzeige oben rechts im HUD'],
    ],
  },
  {
    id: 'karte',
    title: 'Karte',
    summary: 'Große Karte, Wegpunkt und Route.',
    desktop: [
      ['Große Karte', 'B oder Karte-Knopf oben links'],
      ['Route setzen', 'Pause (ESC) → Karte → Ziel antippen'],
      ['Wegpunkt', 'Handy → Karte → Ziel antippen'],
      ['Karte schließen', 'ESC oder B'],
    ],
    touch: [
      ['Große Karte', 'Knopf „Karte“ oben links'],
      ['Route setzen', 'Pause → Karte → Ziel antippen'],
      ['Wegpunkt', 'Handy → Karte → Ziel antippen'],
      ['Karte schließen', '„Schließen“ oder erneut „Karte“'],
    ],
  },
  {
    id: 'handy',
    title: 'Handy',
    summary: 'Nachrichten, Karte, Missionen und Notruf.',
    desktop: [
      ['Öffnen', 'H (zu Fuß) oder Handy-Knopf oben links'],
      ['Apps', 'Missionen, Karte, Polizei, Kontakte, Notruf'],
      ['Schließen', 'H oder ESC'],
    ],
    touch: [
      ['Öffnen', 'Knopf „Handy“ oben links'],
      ['Apps', 'Missionen, Karte, Polizei, Kontakte, Notruf'],
      ['Schließen', 'Schließen-Knopf im Handy'],
    ],
  },
  {
    id: 'speichern',
    title: 'Speichern',
    summary: 'Automatisch im aktiven Slot, Export und Import.',
    desktop: [
      ['Automatisch', 'Alle 30 Sekunden und beim Pausieren'],
      ['Manuell', 'Pause → Speichern/Laden → Jetzt speichern'],
      ['Slots', '3 Spielstände im Startmenü'],
      ['Export / Import', 'Pause → Speichern/Laden (Datei oder Code)'],
    ],
    touch: [
      ['Automatisch', 'Alle 30 Sekunden und beim Pausieren'],
      ['Manuell', 'Knopf „II“ oben links → Speichern/Laden → Jetzt speichern'],
      ['Slots', '3 Spielstände im Startmenü'],
      ['Export / Import', 'Pause → Speichern/Laden (Datei oder Code)'],
    ],
  },
];

export function helpTopicById(id: HelpTopicId): HelpTopicDef {
  const found = HELP_TOPICS.find((topic) => topic.id === id);
  return found ?? HELP_TOPICS[0]!;
}
