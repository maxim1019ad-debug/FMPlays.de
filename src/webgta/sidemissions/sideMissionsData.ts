/**
 * Nebenmissionen (ab v5.1): zehn wiederholbare Aufträge über Neon Bay.
 * Reine Daten/Typen ohne Three/DOM – vollständig testbar.
 */

export type SideMissionId =
  | 'kurier-nacht'
  | 'abschleppen'
  | 'personenschutz'
  | 'foto-auftrag'
  | 'wettlauf-hafen'
  | 'lieferung-altstadt'
  | 'pannenhilfe'
  | 'stadtfuehrer'
  | 'rennen-neon'
  | 'beobachtung'
  | 'u-bahn-kurier';

export type SideMissionStepKind = 'reach' | 'interact' | 'checkpoint';
export type SideMissionTravelMode = 'any' | 'car' | 'foot' | 'train';

export interface SideMissionStepDef {
  kind: SideMissionStepKind;
  x: number;
  z: number;
  radius: number;
  label: string;
  hint: string;
  /** Nur für interact: Sekunden im Zielbereich (Standard 2). */
  holdSec?: number;
  /** Fortbewegungsart: any = egal, foot = zu Fuß, car = im Fahrzeug. */
  mode?: SideMissionTravelMode;
}

export interface SideMissionStartDef {
  x: number;
  z: number;
  yaw: number;
  radius: number;
  label: string;
}

export interface SideMissionDef {
  id: SideMissionId;
  title: string;
  tagline: string;
  category: string;
  contactName: string;
  contactRole: string;
  start: SideMissionStartDef;
  steps: readonly SideMissionStepDef[];
  timeLimitSec: number;
  reward: number;
  color: number;
  accent: string;
  startLine: string;
  doneLine: string;
  repeatable: true;
}

export const SIDE_MISSION_PHONE_PREFIX = 'sm-';

export const SIDE_MISSION_DEFS: Readonly<Record<SideMissionId, SideMissionDef>> = {
  'kurier-nacht': {
    id: 'kurier-nacht',
    title: 'Nachtkurier',
    tagline: 'Ein Paket von Neon Heights zur Lagune',
    category: 'Kurier',
    contactName: 'Rico',
    contactRole: 'Kurierdienst Neon',
    start: { x: -130, z: -70, yaw: 0, radius: 6, label: 'Kurierstand Neon Heights' },
    steps: [
      {
        kind: 'interact',
        x: -160,
        z: 240,
        radius: 8,
        holdSec: 2,
        label: 'Paket am Eisenkai abholen',
        hint: 'Hol das Paket am Eisenkai ab (2 s warten).',
        mode: 'any',
      },
      {
        kind: 'reach',
        x: 280,
        z: 300,
        radius: 10,
        label: 'Paket am Grand Lagoon Hotel abgeben',
        hint: 'Bring das Paket zum Grand Lagoon Hotel.',
        mode: 'any',
      },
    ],
    timeLimitSec: 130,
    reward: 180,
    color: 0xffd23f,
    accent: '#ffd23f',
    startLine: 'Paket ist gepackt – bring es zügig zum Grand Lagoon Hotel.',
    doneLine: 'Paket angekommen. Saubere Fahrt, hier ist dein Lohn.',
    repeatable: true,
  },
  abschleppen: {
    id: 'abschleppen',
    title: 'Abschleppen',
    tagline: 'Liegengebliebener Wagen zum Abschlepphof',
    category: 'Abschleppen',
    contactName: 'Mira',
    contactRole: 'Abschlepphof Eisenkai',
    start: { x: -300, z: 520, yaw: Math.PI, radius: 7, label: 'Abschlepphof Eisenkai' },
    steps: [
      {
        kind: 'reach',
        x: -200,
        z: 480,
        radius: 9,
        label: 'Pannenwagen anfahren',
        hint: 'Fahr mit deinem Auto zum liegengebliebenen Wagen.',
        mode: 'car',
      },
      {
        kind: 'reach',
        x: -234,
        z: 200,
        radius: 10,
        label: 'Wagen zur Schrauberei ziehen',
        hint: 'Zieh den Wagen zur Schrauberei Kalle.',
        mode: 'car',
      },
    ],
    timeLimitSec: 130,
    reward: 220,
    color: 0xff8a3d,
    accent: '#ff8a3d',
    startLine: 'Der Wagen steht an der Kesselgasse. Hol ihn und bring ihn zur Schrauberei.',
    doneLine: 'Wagen steht heil in der Werkstatt. Gute Arbeit.',
    repeatable: true,
  },
  personenschutz: {
    id: 'personenschutz',
    title: 'Personenschutz',
    tagline: 'Schützling sicher durch die Stadt bringen',
    category: 'Personenschutz',
    contactName: 'Nora',
    contactRole: 'Begleitschutz Lagune',
    start: { x: 300, z: 300, yaw: Math.PI, radius: 7, label: 'Hotellobby Grand Lagoon' },
    steps: [
      {
        kind: 'reach',
        x: 280,
        z: 320,
        radius: 9,
        label: 'Schützling abholen',
        hint: 'Hol den Schützling an der Hotelauffahrt ab.',
        mode: 'any',
      },
      {
        kind: 'reach',
        x: 240,
        z: 160,
        radius: 10,
        label: 'Schützling nach Palmenhain bringen',
        hint: 'Bring den Schützling sicher nach Palmenhain.',
        mode: 'any',
      },
    ],
    timeLimitSec: 120,
    reward: 180,
    color: 0x6bd6ff,
    accent: '#6bd6ff',
    startLine: 'Der Schützling wartet an der Hotelauffahrt. Kein Umweg, kein Risiko.',
    doneLine: 'Der Schützling ist in Sicherheit. Danke, das hat gut getan.',
    repeatable: true,
  },
  'foto-auftrag': {
    id: 'foto-auftrag',
    title: 'Foto-Auftrag',
    tagline: 'Drei Motive für das Stadtmagazin',
    category: 'Foto-Auftrag',
    contactName: 'Lutz',
    contactRole: 'Stadtmagazin Neon',
    start: { x: -190, z: -100, yaw: 0, radius: 6, label: 'Fotostudio Neon Heights' },
    steps: [
      {
        kind: 'interact',
        x: 240,
        z: 160,
        radius: 9,
        holdSec: 2,
        label: 'Foto im Palmenhain',
        hint: 'Fotografiere die Palmen im Palmenhain (2 s).',
        mode: 'any',
      },
      {
        kind: 'interact',
        x: 640,
        z: -120,
        radius: 9,
        holdSec: 2,
        label: 'Foto am Neon Strip',
        hint: 'Fotografiere die Neonreklamen am Strip (2 s).',
        mode: 'any',
      },
      {
        kind: 'interact',
        x: 120,
        z: -660,
        radius: 9,
        holdSec: 2,
        label: 'Foto am Kronenturm',
        hint: 'Fotografiere den Kronenturm in der Altstadt (2 s).',
        mode: 'any',
      },
    ],
    timeLimitSec: 200,
    reward: 300,
    color: 0xb48cff,
    accent: '#b48cff',
    startLine: 'Drei Motive: Palmenhain, Neon Strip, Kronenturm. Bring mir die Bilder.',
    doneLine: 'Perfekte Ausbeute! Die Titelseite ist dir sicher.',
    repeatable: true,
  },
  'wettlauf-hafen': {
    id: 'wettlauf-hafen',
    title: 'Wettlauf Hafen',
    tagline: 'Kurzer Sprint vom Kai in die Innenstadt',
    category: 'Wettlauf',
    contactName: 'Tarek',
    contactRole: 'Hafenkai-Renngruppe',
    start: { x: -280, z: 560, yaw: Math.PI, radius: 7, label: 'Hafenkai Startlinie' },
    steps: [
      {
        kind: 'checkpoint',
        x: -240,
        z: 400,
        radius: 11,
        label: 'Checkpoint Kesselgasse',
        hint: 'Fahr durch den ersten Checkpoint an der Kesselgasse.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: -80,
        z: 320,
        radius: 11,
        label: 'Checkpoint Lagunenallee',
        hint: 'Weiter zur Lagunenallee.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: 80,
        z: 240,
        radius: 11,
        label: 'Checkpoint Gartenstraße',
        hint: 'Weiter zur Gartenstraße.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: -80,
        z: 160,
        radius: 11,
        label: 'Ziel Innenstadt',
        hint: 'Letzter Sprint zur Innenstadt!',
        mode: 'car',
      },
    ],
    timeLimitSec: 90,
    reward: 300,
    color: 0x7dff3a,
    accent: '#7dff3a',
    startLine: 'Die Uhr läuft ab jetzt. Vier Checkpoints bis in die Innenstadt!',
    doneLine: 'Starke Zeit! Die Jungs am Kai reden noch morgen davon.',
    repeatable: true,
  },
  'lieferung-altstadt': {
    id: 'lieferung-altstadt',
    title: 'Lieferschein Altstadt',
    tagline: 'Frisches Gebäck vom Markt zur Wache',
    category: 'Lieferung',
    contactName: 'Erna',
    contactRole: 'Marktbäckerei Altstadt',
    start: { x: -60, z: -620, yaw: Math.PI, radius: 6, label: 'Marktbäckerei Nebengasse' },
    steps: [
      {
        kind: 'interact',
        x: -40,
        z: -680,
        radius: 8,
        holdSec: 2,
        label: 'Gebäck am Marktplatz holen',
        hint: 'Hol die Tüte am Marktplatz ab (2 s).',
        mode: 'any',
      },
      {
        kind: 'reach',
        x: 150,
        z: -660,
        radius: 9,
        label: 'Gebäck zur Polizeiwache bringen',
        hint: 'Bring die Tüte zur Polizeiwache Altstadt.',
        mode: 'any',
      },
    ],
    timeLimitSec: 90,
    reward: 150,
    color: 0xffb347,
    accent: '#ffb347',
    startLine: 'Die Tüte ist noch warm. Bring sie schnell zur Wache, bevor sie kalt wird.',
    doneLine: 'Die Wache hat sich bedankt. Hier ist dein Lohn – und ein Brötchen.',
    repeatable: true,
  },
  pannenhilfe: {
    id: 'pannenhilfe',
    title: 'Pannenhilfe',
    tagline: 'Liegengebliebener Wagen an der Ringautobahn',
    category: 'Pannenhilfe',
    contactName: 'Timo',
    contactRole: 'Pannendienst Ring',
    start: { x: 560, z: 160, yaw: Math.PI, radius: 7, label: 'Rastplatz Ringautobahn Süd' },
    steps: [
      {
        kind: 'reach',
        x: 480,
        z: 480,
        radius: 10,
        label: 'Pannenwagen an der Südallee finden',
        hint: 'Fahr zur Südallee und finde den liegengebliebenen Wagen.',
        mode: 'any',
      },
      {
        kind: 'interact',
        x: 480,
        z: 480,
        radius: 8,
        holdSec: 3,
        label: 'Wagen notreparieren',
        hint: 'Reparier den Wagen (3 s warten).',
        mode: 'foot',
      },
      {
        kind: 'reach',
        x: 560,
        z: 240,
        radius: 10,
        label: 'Meldung an der Raststätte abgeben',
        hint: 'Bring die Meldung zur Raststätte an der Ringautobahn.',
        mode: 'any',
      },
    ],
    timeLimitSec: 140,
    reward: 200,
    color: 0xff5d6c,
    accent: '#ff5d6c',
    startLine: 'Ein Wagen liegt an der Südallee. Schau nach ihm und melde dich zurück.',
    doneLine: 'Der Fahrer ist wieder unterwegs. Danke fürs Kümmern.',
    repeatable: true,
  },
  stadtfuehrer: {
    id: 'stadtfuehrer',
    title: 'Stadtführer',
    tagline: 'Besucher durch Innenstadt und Palmenhain führen',
    category: 'Stadtfuehrer',
    contactName: 'Hanna',
    contactRole: 'Stadtführungen Neon Bay',
    start: { x: -140, z: 260, yaw: 0, radius: 6, label: 'Touristeninfo Innenstadt' },
    steps: [
      {
        kind: 'reach',
        x: -40,
        z: 240,
        radius: 9,
        label: 'Gruppe am Rathaus abholen',
        hint: 'Hol die Besuchergruppe am Rathaus ab.',
        mode: 'any',
      },
      {
        kind: 'interact',
        x: -160,
        z: 240,
        radius: 8,
        holdSec: 2,
        label: 'Stadtgeschichte am Eisenkai erklären',
        hint: 'Erklär die Stadtgeschichte am Eisenkai (2 s).',
        mode: 'any',
      },
      {
        kind: 'reach',
        x: 240,
        z: 160,
        radius: 10,
        label: 'Gruppe zum Palmenhain bringen',
        hint: 'Bring die Gruppe zum Palmenhain.',
        mode: 'any',
      },
    ],
    timeLimitSec: 150,
    reward: 190,
    color: 0x35e8c9,
    accent: '#35e8c9',
    startLine: 'Die Gruppe wartet am Rathaus. Zeig ihnen die schönsten Ecken von Neon Bay.',
    doneLine: 'Die Besucher sind begeistert. Fünf Sterne für den Guide!',
    repeatable: true,
  },
  'rennen-neon': {
    id: 'rennen-neon',
    title: 'Neon-Rennen',
    tagline: 'Fünf Checkpoints über den Strip',
    category: 'Rennen',
    contactName: 'Vince',
    contactRole: 'Neon Strip Rennszene',
    start: { x: 680, z: -80, yaw: Math.PI, radius: 7, label: 'Neon Strip Rennstart' },
    steps: [
      {
        kind: 'checkpoint',
        x: 720,
        z: -320,
        radius: 11,
        label: 'Checkpoint Ostufer-Allee',
        hint: 'Fahr durch den Checkpoint an der Ostufer-Allee.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: 640,
        z: -480,
        radius: 11,
        label: 'Checkpoint Neonrad',
        hint: 'Weiter zum Riesenrad.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: 400,
        z: -560,
        radius: 11,
        label: 'Checkpoint Ringautobahn',
        hint: 'Weiter zur Ringautobahn.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: 400,
        z: -160,
        radius: 11,
        label: 'Checkpoint Palmenhain',
        hint: 'Weiter nach Palmenhain.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: 680,
        z: -80,
        radius: 11,
        label: 'Ziel Neon Strip',
        hint: 'Letzter Sprint zurück zum Neon Strip!',
        mode: 'car',
      },
    ],
    timeLimitSec: 130,
    reward: 350,
    color: 0xff5fd2,
    accent: '#ff5fd2',
    startLine: 'Der Strip ist frei. Zeig mir, ob du das Rennen wirklich verdienst.',
    doneLine: 'Nicht schlecht. Das nächste Mal fahren wir um mehr.',
    repeatable: true,
  },
  beobachtung: {
    id: 'beobachtung',
    title: 'Beobachtung',
    tagline: 'Verdächtige Übergabe am Aurora Park',
    category: 'Observation',
    contactName: 'Benno',
    contactRole: 'Aurora-Nachbarn',
    start: { x: 260, z: -300, yaw: Math.PI, radius: 6, label: 'Aurora Park Bank' },
    steps: [
      {
        kind: 'reach',
        x: 280,
        z: -280,
        radius: 8,
        label: 'Beobachtungspunkt am Parkrand',
        hint: 'Geh unauffällig zum Beobachtungspunkt am Parkrand.',
        mode: 'foot',
      },
      {
        kind: 'interact',
        x: 280,
        z: -280,
        radius: 7,
        holdSec: 3,
        label: 'Übergabe beobachten',
        hint: 'Beobachte die Übergabe im Gebüsch (3 s).',
        mode: 'foot',
      },
      {
        kind: 'reach',
        x: 240,
        z: -240,
        radius: 9,
        label: 'Beobachtung melden',
        hint: 'Melde dich bei Benno an der Parkecke.',
        mode: 'any',
      },
    ],
    timeLimitSec: 120,
    reward: 150,
    color: 0x9fe06a,
    accent: '#9fe06a',
    startLine: 'Am Parkrand treffen sich zwei komische Gestalten. Schau genau hin.',
    doneLine: 'Das war ein wichtiger Hinweis. Hier, für deine Mühe.',
    repeatable: true,
  },
  'u-bahn-kurier': {
    id: 'u-bahn-kurier',
    title: 'U-Bahn-Kurier',
    tagline: 'Ein Paket mit der U1 zum Südbahnhof',
    category: 'Nahverkehr',
    contactName: 'Bahnsteig-Service',
    contactRole: 'U-Bahn-Kurier Ostbahnhof',
    start: { x: 596.9, z: 0, yaw: 0, radius: 8, label: 'U-Bahnsteig Ostbahnhof (U1)' },
    steps: [
      {
        kind: 'reach',
        x: 0,
        z: 600,
        radius: 14,
        label: 'Mit der U1 zum Südbahnhof fahren',
        hint: 'Steig in die U1 Richtung Südbahnhof ein und fahre als Fahrgast mit (Türen offen, F).',
        mode: 'train',
      },
      {
        kind: 'interact',
        x: 0,
        z: 596.9,
        radius: 8,
        holdSec: 1.5,
        label: 'Paket am Bahnsteig Südbahnhof abgeben',
        hint: 'Steig am Südbahnhof aus und gib das Paket am Bahnsteig ab (1,5 s).',
        mode: 'any',
      },
    ],
    timeLimitSec: 210,
    reward: 240,
    color: 0xffd24a,
    accent: '#ffd24a',
    startLine: 'Der Kurierdienst ist im Zug unterwegs – bring das Paket mit der U1 zum Südbahnhof.',
    doneLine: 'Paket am Bahnsteig angekommen. Die U-Bahn war die schnellste Wahl.',
    repeatable: true,
  },
};

export const SIDE_MISSION_ORDER: readonly SideMissionId[] = [
  'kurier-nacht',
  'abschleppen',
  'personenschutz',
  'foto-auftrag',
  'wettlauf-hafen',
  'lieferung-altstadt',
  'pannenhilfe',
  'stadtfuehrer',
  'rennen-neon',
  'beobachtung',
  'u-bahn-kurier',
];

const SIDE_MISSION_IDS = new Set<string>(SIDE_MISSION_ORDER);

export function isSideMissionId(value: unknown): value is SideMissionId {
  return typeof value === 'string' && SIDE_MISSION_IDS.has(value);
}

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface SideMissionsSave {
  /** Erfolgreich abgeschlossene Aufträge je Mission (wiederholbar). */
  completed: Record<SideMissionId, number>;
  /** Zuletzt gespielte Mission (nur Info). */
  lastPlayed: SideMissionId | null;
}

export function createDefaultSideMissionsSave(): SideMissionsSave {
  return {
    completed: {
      'kurier-nacht': 0,
      abschleppen: 0,
      personenschutz: 0,
      'foto-auftrag': 0,
      'wettlauf-hafen': 0,
      'lieferung-altstadt': 0,
      pannenhilfe: 0,
      stadtfuehrer: 0,
      'rennen-neon': 0,
      beobachtung: 0,
      'u-bahn-kurier': 0,
    },
    lastPlayed: null,
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function clampInt(value: unknown, min: number, max: number, fallback = min): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, n));
}

/** Bereinigt den sideMissions-Teil eines Spielstands; alte Stände ohne Feld bekommen Standardwerte. */
export function sanitizeSideMissionsSave(raw: unknown): SideMissionsSave {
  const out = createDefaultSideMissionsSave();
  const src = asRecord(raw);
  const completedRaw = asRecord(src.completed);
  for (const id of SIDE_MISSION_ORDER) {
    out.completed[id] = clampInt(completedRaw[id], 0, 100000, 0);
  }
  out.lastPlayed = isSideMissionId(src.lastPlayed) ? src.lastPlayed : null;
  return out;
}

export function countSideMissionsCompleted(save: SideMissionsSave | undefined | null): number {
  if (!save) return 0;
  let total = 0;
  for (const id of SIDE_MISSION_ORDER) total += Math.max(0, Math.round(save.completed?.[id] ?? 0));
  return total;
}

/* ------------------------------------------------------------------ Handy-Modell */

export interface SideMissionPhoneJob {
  id: string;
  title: string;
  tagline: string;
  category: string;
  status: 'open' | 'active' | 'completed';
  rewardLabel: string;
  bestTimeSec: number | null;
  completedCount: number;
}

/** Handy-Einträge (IDs mit Präfix „sm-“) für die Missionsliste. */
export function sideMissionPhoneJobList(
  save: SideMissionsSave | undefined | null,
  activeId: SideMissionId | null = null,
): SideMissionPhoneJob[] {
  const data = save ?? createDefaultSideMissionsSave();
  return SIDE_MISSION_ORDER.map((id) => {
    const def = SIDE_MISSION_DEFS[id];
    const completedCount = Math.max(0, Math.round(data.completed?.[id] ?? 0));
    const status: SideMissionPhoneJob['status'] =
      activeId === id ? 'active' : completedCount > 0 ? 'completed' : 'open';
    return {
      id: `${SIDE_MISSION_PHONE_PREFIX}${id}`,
      title: def.title,
      tagline: `${def.category} · ${def.contactName} · wiederholbar`,
      category: 'side',
      status,
      rewardLabel: `$${def.reward}`,
      bestTimeSec: null,
      completedCount,
    };
  });
}
