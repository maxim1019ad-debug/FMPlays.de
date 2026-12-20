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
  | 'u-bahn-kurier'
  | 'vieh-einfangen'
  | 'traktorrennen'
  | 'holzlieferung'
  | 'sturmwarnung'
  | 'nachtwache-see'
  | 'heuernte';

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
  /** Spieltage Pause nach erfolgreichem Abschluss (nur für Aufträge mit Abklingzeit). */
  cooldownDays?: number;
  /** Ab diesem Schritt darf das Fahrzeug höchstens `cargoGraceSec` Sekunden verlassen werden, sonst ist die Ladung verloren. */
  cargoFromStep?: number;
  cargoGraceSec?: number;
  /** Wilde Punkte (z. B. Wilderer): kommt der Spieler näher als `radius`, ist der Auftrag gescheitert. */
  avoid?: { x: number; z: number; radius: number; label: string };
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
  'vieh-einfangen': {
    id: 'vieh-einfangen',
    title: 'Bauer sucht Hilfe',
    tagline: 'Ausgerissenes Vieh einfangen und zum Hof bringen',
    category: 'Landwirtschaft',
    contactName: 'Bauer Bernd',
    contactRole: 'Hof Kiefernbrunn',
    start: { x: -975, z: -648, yaw: 0, radius: 6, label: 'Hofeinfahrt Kiefernbrunn' },
    steps: [
      {
        kind: 'interact',
        x: -928,
        z: -472,
        radius: 8,
        holdSec: 3,
        label: 'Ausgerissene Kuh einfangen',
        hint: 'Finde die Kuh auf der Weide und halte dich 3 s bei ihr auf.',
        mode: 'any',
      },
      {
        kind: 'reach',
        x: -1000,
        z: -655,
        radius: 12,
        label: 'Vieh zum Hof bringen',
        hint: 'Fahr die eingefangene Kuh mit dem Auto zum Hof.',
        mode: 'car',
      },
    ],
    timeLimitSec: 200,
    reward: 220,
    color: 0x7fd16b,
    accent: '#7fd16b',
    startLine: 'Moin! Die Kuh ist mir heute Morgen ausgebüxt. Fang sie ein und bring sie mit dem Auto zurück auf den Hof.',
    doneLine: 'Na endlich, die Kuh ist wieder im Stall. Hier, für deine Mühe.',
    repeatable: true,
    cooldownDays: 3,
  },
  traktorrennen: {
    id: 'traktorrennen',
    title: 'Traktorrennen',
    tagline: 'Rundkurs durch Kiefernbrunn gegen den alten Nachbarn',
    category: 'Traktorfahren',
    contactName: 'Nachbar Willi',
    contactRole: 'Altbauer, Traktorfreund',
    start: { x: -1108, z: -462, yaw: 0, radius: 6, label: 'Dorfplatz Kiefernbrunn' },
    steps: [
      {
        kind: 'checkpoint',
        x: -1300,
        z: -200,
        radius: 13,
        label: 'Checkpoint Klippenstraße',
        hint: 'Fahr über die Seestraße auf die Klippenstraße.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: -1280,
        z: 160,
        radius: 13,
        label: 'Checkpoint Kreuzung Küstenstraße',
        hint: 'Weiter zur Kreuzung an der Küstenstraße.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: -1000,
        z: 160,
        radius: 13,
        label: 'Checkpoint Waldstraße',
        hint: 'Bleib auf der Küstenstraße bis zur Waldstraße.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: -960,
        z: -560,
        radius: 13,
        label: 'Checkpoint Landstraße',
        hint: 'Zurück über die Waldstraße zur Landstraße.',
        mode: 'car',
      },
      {
        kind: 'reach',
        x: -1108,
        z: -470,
        radius: 14,
        label: 'Ziel am Dorfplatz',
        hint: 'Letzter Sprint zurück zum Dorfplatz!',
        mode: 'car',
      },
    ],
    timeLimitSec: 210,
    reward: 320,
    color: 0xffb347,
    accent: '#ffb347',
    startLine: 'Mein Traktor ist frisch poliert. Traust du dich gegen mich auf den Rundkurs?',
    doneLine: 'Haha, du fährst ja wie ein Junger. Der Sieg ist deiner.',
    repeatable: true,
    cooldownDays: 3,
  },
  holzlieferung: {
    id: 'holzlieferung',
    title: 'Holzlieferung',
    tagline: 'Anhänger im Wald beladen und zur Sägemühle fahren',
    category: 'Holztransport',
    contactName: 'Försterin Ella',
    contactRole: 'Waldrevier Kiefernbrunn',
    start: { x: -990, z: -200, yaw: 0, radius: 7, label: 'Waldstraße (Försterhütte)' },
    steps: [
      {
        kind: 'interact',
        x: -1085,
        z: 230,
        radius: 10,
        holdSec: 4,
        label: 'Anhänger im Wald beladen',
        hint: 'Fahr zum Holzplatz am Waldrand und lade 4 s lang Holz auf.',
        mode: 'car',
      },
      {
        kind: 'reach',
        x: -1070,
        z: 160,
        radius: 14,
        label: 'Holz zur Sägemühle fahren',
        hint: 'Bring die Ladung zur Sägemühle an der Küstenstraße – bleib im Auto, sonst geht das Holz verloren.',
        mode: 'car',
      },
    ],
    timeLimitSec: 200,
    reward: 260,
    color: 0xc98a4a,
    accent: '#c98a4a',
    startLine: 'Der Anhänger steht am Waldrand. Lade das Holz auf und bring es zur Sägemühle, ohne etwas zu verlieren.',
    doneLine: 'Die ganze Ladung ist da, kein Stamm fehlt. Stark gefahren!',
    repeatable: true,
    cooldownDays: 3,
    cargoFromStep: 1,
    cargoGraceSec: 8,
  },
  sturmwarnung: {
    id: 'sturmwarnung',
    title: 'Sturmwarnung',
    tagline: 'Nach dem Unwetter Bäume räumen und einen Mast reparieren',
    category: 'Aufräumen',
    contactName: 'Dorfhelfer Anton',
    contactRole: 'Kiefernbrunn Dorfhilfe',
    start: { x: -1140, z: -560, yaw: 0, radius: 7, label: 'Dorfstraße nach dem Sturm' },
    steps: [
      {
        kind: 'interact',
        x: -1120,
        z: -620,
        radius: 7,
        holdSec: 3,
        label: 'Baum von der Dorfstraße räumen',
        hint: 'Räum den umgestürzten Baum am nördlichen Dorfstraßenrand weg (3 s).',
        mode: 'any',
      },
      {
        kind: 'interact',
        x: -1120,
        z: -390,
        radius: 7,
        holdSec: 3,
        label: 'Zweiten Baum an der Seestraße räumen',
        hint: 'Räum den zweiten Baum an der Abzweigung Seestraße weg (3 s).',
        mode: 'any',
      },
      {
        kind: 'interact',
        x: -1108,
        z: -470,
        radius: 7,
        holdSec: 4,
        label: 'Umgestürzten Mast reparieren',
        hint: 'Richte den Strommast am Dorfplatz wieder auf (4 s).',
        mode: 'any',
      },
    ],
    timeLimitSec: 200,
    reward: 290,
    color: 0x8fb8ff,
    accent: '#8fb8ff',
    startLine: 'Das Unwetter hat Bäume umgeworfen und einen Mast geknickt. Hilf mir, die Straße wieder frei zu bekommen.',
    doneLine: 'Straße frei, Strom läuft wieder. Das Dorf dankt dir!',
    repeatable: true,
    cooldownDays: 3,
  },
  'nachtwache-see': {
    id: 'nachtwache-see',
    title: 'Nachtwache am See',
    tagline: 'Wilderer am Kiefernsee beobachten und melden',
    category: 'Nachtwache',
    contactName: 'Nachtwächterin Greta',
    contactRole: 'Kiefernsee-Nachtwache',
    start: { x: -1240, z: -348, yaw: 0, radius: 7, label: 'Parkplatz Kiefernsee' },
    steps: [
      {
        kind: 'reach',
        x: -1160,
        z: -232,
        radius: 7,
        label: 'Versteck am Schilfrand erreichen',
        hint: 'Schleich zu Fuß zum Versteck am Ostufer – nicht zu nah an die Wilderer!',
        mode: 'foot',
      },
      {
        kind: 'interact',
        x: -1160,
        z: -232,
        radius: 7,
        holdSec: 5,
        label: 'Wilderer beobachten',
        hint: 'Beobachte die Wilderer 5 s lang aus dem Versteck.',
        mode: 'foot',
      },
      {
        kind: 'reach',
        x: -1240,
        z: -345,
        radius: 9,
        label: 'Wilderer melden',
        hint: 'Bring die Beobachtung zum Parkplatz und melde sie Greta.',
        mode: 'any',
      },
    ],
    timeLimitSec: 200,
    reward: 240,
    color: 0x9a8cff,
    accent: '#9a8cff',
    startLine: 'Am Ostufer schleichen Wilderer herum. Beobachte sie aus dem Versteck und melde dich, ohne erwischt zu werden.',
    doneLine: 'Gut gemacht, die Wilderer sind aufgeflogen. Hier ist dein Lohn.',
    repeatable: true,
    cooldownDays: 3,
    avoid: { x: -1186, z: -252, radius: 11, label: 'Wilderer-Lager' },
  },
  heuernte: {
    id: 'heuernte',
    title: 'Heuernte',
    tagline: 'Feld abfahren und Ballen vor dem Regen zum Hof bringen',
    category: 'Ernte',
    contactName: 'Bäuerin Marta',
    contactRole: 'Heuernte Südfeld',
    start: { x: -1160, z: 230, yaw: 0, radius: 8, label: 'Südfeld (Heuernte)' },
    steps: [
      {
        kind: 'checkpoint',
        x: -1200,
        z: 260,
        radius: 12,
        label: 'Feld-Ecke Nordwest abfahren',
        hint: 'Fahr das Südfeld ab – zuerst zur Nordwest-Ecke.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: -1115,
        z: 260,
        radius: 12,
        label: 'Feld-Ecke Nordost abfahren',
        hint: 'Weiter zur Nordost-Ecke des Feldes.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: -1115,
        z: 380,
        radius: 12,
        label: 'Feld-Ecke Südost abfahren',
        hint: 'Weiter zur Südost-Ecke des Feldes.',
        mode: 'car',
      },
      {
        kind: 'checkpoint',
        x: -1200,
        z: 380,
        radius: 12,
        label: 'Feld-Ecke Südwest abfahren',
        hint: 'Weiter zur Südwest-Ecke des Feldes.',
        mode: 'car',
      },
      {
        kind: 'reach',
        x: -1000,
        z: -655,
        radius: 12,
        label: 'Ballen zum Hof bringen',
        hint: 'Fahr die Ballen schnell zum Hof, bevor der Regen kommt!',
        mode: 'car',
      },
    ],
    timeLimitSec: 180,
    reward: 280,
    color: 0xf2d14b,
    accent: '#f2d14b',
    startLine: 'Das Südfeld muss vor dem Regen rein! Fahr das Feld ab und bring die Ballen zum Hof.',
    doneLine: 'Trocken eingefahren! Der Regen kann jetzt kommen.',
    repeatable: true,
    cooldownDays: 3,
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
  'vieh-einfangen',
  'traktorrennen',
  'holzlieferung',
  'sturmwarnung',
  'nachtwache-see',
  'heuernte',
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
  /** Spieltag des letzten Erfolgs je Mission (für die Pause nach ein paar Spieltagen). */
  lastCompletedDay?: Partial<Record<SideMissionId, number>>;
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
      'vieh-einfangen': 0,
      traktorrennen: 0,
      holzlieferung: 0,
      sturmwarnung: 0,
      'nachtwache-see': 0,
      heuernte: 0,
    },
    lastPlayed: null,
    lastCompletedDay: {},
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
  const daysRaw = asRecord(src.lastCompletedDay);
  const days: Partial<Record<SideMissionId, number>> = {};
  for (const id of SIDE_MISSION_ORDER) {
    const value = daysRaw[id];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 1) {
      days[id] = Math.min(100000, Math.round(value));
    }
  }
  out.lastCompletedDay = days;
  return out;
}

/** Verbleibende Spieltage Pause für eine Mission (0 = sofort startbar). */
export function sideMissionCooldownLeft(
  save: SideMissionsSave | undefined | null,
  id: SideMissionId,
  currentDay: number,
): number {
  const def = SIDE_MISSION_DEFS[id];
  const cooldown = def?.cooldownDays ?? 0;
  if (cooldown <= 0) return 0;
  const lastDay = save?.lastCompletedDay?.[id];
  if (typeof lastDay !== 'number' || !Number.isFinite(lastDay) || lastDay <= 0) return 0;
  const day = Number.isFinite(currentDay) ? Math.max(1, Math.round(currentDay)) : 1;
  return Math.max(0, Math.round(lastDay) + cooldown - day);
}

export function countSideMissionsCompleted(save: SideMissionsSave | undefined | null): number {
  if (!save) return 0;
  let total = 0;
  for (const id of SIDE_MISSION_ORDER) total += Math.max(0, Math.round(save.completed?.[id] ?? 0));
  return total;
}

/** Kartenmarker der Nebenmissionen (Kategorie Jobs auf Minimap, großer Karte, Handy- und Pause-Karte). */
export function sideMissionMapMarkers(
  activeId: SideMissionId | null = null,
): { id: string; title: string; x: number; z: number; color: string; active: boolean }[] {
  return SIDE_MISSION_ORDER.map((id) => {
    const def = SIDE_MISSION_DEFS[id];
    return {
      id: `${SIDE_MISSION_PHONE_PREFIX}${id}`,
      title: `Nebenmission: ${def.title}`,
      x: def.start.x,
      z: def.start.z,
      color: def.accent,
      active: activeId === id,
    };
  });
}

/* ------------------------------------------------------------------ Handy-Modell */

export interface SideMissionPhoneJob {
  id: string;
  title: string;
  tagline: string;
  category: string;
  status: 'open' | 'active' | 'completed' | 'cooldown';
  rewardLabel: string;
  bestTimeSec: number | null;
  completedCount: number;
}

/** Handy-Einträge (IDs mit Präfix „sm-“) für die Missionsliste. */
export function sideMissionPhoneJobList(
  save: SideMissionsSave | undefined | null,
  activeId: SideMissionId | null = null,
  currentDay = 0,
): SideMissionPhoneJob[] {
  const data = save ?? createDefaultSideMissionsSave();
  return SIDE_MISSION_ORDER.map((id) => {
    const def = SIDE_MISSION_DEFS[id];
    const completedCount = Math.max(0, Math.round(data.completed?.[id] ?? 0));
    const cooldownLeft = currentDay > 0 ? sideMissionCooldownLeft(data, id, currentDay) : 0;
    const status: SideMissionPhoneJob['status'] =
      activeId === id ? 'active' : cooldownLeft > 0 ? 'cooldown' : completedCount > 0 ? 'completed' : 'open';
    const repeatText =
      def.cooldownDays && def.cooldownDays > 0
        ? cooldownLeft > 0
          ? `wiederholbar in ${cooldownLeft} Spieltag${cooldownLeft === 1 ? '' : 'en'}`
          : `wiederholbar · Pause ${def.cooldownDays} Spieltage`
        : 'wiederholbar';
    return {
      id: `${SIDE_MISSION_PHONE_PREFIX}${id}`,
      title: def.title,
      tagline: `${def.category} · ${def.contactName} · ${repeatText}`,
      category: 'side',
      status,
      rewardLabel: `$${def.reward}`,
      bestTimeSec: null,
      completedCount,
    };
  });
}
