/**
 * Straßenaufträge (ab v9.9): acht kurze Aufträge, die Leute auf der Straße
 * oder in Läden geben, wenn man sie anspricht oder sie einen ansprechen.
 * Reine Daten/Typen ohne Three/DOM – vollständig testbar.
 */

export type StreetJobId =
  | 'fahrradkurier'
  | 'autoschluessel'
  | 'opa-werkstatt'
  | 'hund-park'
  | 'strom-konzert'
  | 'medikament'
  | 'werkzeug-bus'
  | 'portemonnaie';

export type StreetJobStepKind = 'reach' | 'interact';
export type StreetJobMode = 'any' | 'car' | 'foot';
export type StreetJobOutcome = 'returned' | 'kept';

export interface StreetJobStepDef {
  kind: StreetJobStepKind;
  x: number;
  z: number;
  radius: number;
  label: string;
  hint: string;
  /** Nur für interact: Sekunden im Zielbereich (Standard 2). */
  holdSec?: number;
  mode?: StreetJobMode;
}

export interface StreetJobContactDef {
  x: number;
  z: number;
  yaw: number;
  radius: number;
  label: string;
}

export interface StreetJobDef {
  id: StreetJobId;
  title: string;
  category: string;
  giverName: string;
  giverRole: string;
  contact: StreetJobContactDef;
  /** Satz, mit dem die Person dich von sich aus anspricht. */
  hailLine: string;
  /** Kurzer Dialog, wenn du die Person ansprichst. */
  offerLine: string;
  acceptLine: string;
  doneLine: string;
  steps: readonly StreetJobStepDef[];
  timeLimitSec: number;
  reward: number;
  color: number;
  accent: string;
  /** Auto darf während der Fahrt nicht zerstört werden (sonst Fehlschlag). */
  failOnVehicleDestroyed?: boolean;
  /** Portemonnaie: zwei Ausgänge statt eines festen Lohns. */
  wallet?: {
    prompt: string;
    returnReward: number;
    keepReward: number;
    returnLine: string;
    keepLine: string;
  };
}

export const STREET_JOB_PHONE_PREFIX = 'sj-';
/** Bonus auf den nächsten Straßenauftrag, wenn die Nachbarin später hilft. */
export const STREET_JOB_NEIGHBOR_BONUS = 20;
/** Bonus auf den nächsten Straßenauftrag, wenn der Tourist dich empfiehlt. */
export const STREET_JOB_TOURIST_BONUS = 25;
/** Fahndungshitze, wenn du das gefundene Portemonnaie behältst (1 Stern). */
export const STREET_JOB_FRAUD_HEAT = 15;
/** Reichweite, in der eine Person dich von sich aus anspricht (Meter). */
export const STREET_JOB_HAIL_RANGE = 6.5;

export const STREET_JOB_DEFS: Readonly<Record<StreetJobId, StreetJobDef>> = {
  fahrradkurier: {
    id: 'fahrradkurier',
    title: 'Paket in fünf Minuten',
    category: 'Kurier',
    giverName: 'Lennart',
    giverRole: 'Fahrradkurier',
    contact: { x: -100, z: 220, yaw: 0, radius: 4.5, label: 'Lennart (Fahrradkurier) an der Lagunenallee' },
    hailLine: 'Hey! Kannst du kurz ein Paket für mich abholen? Mein Rad ist hin.',
    offerLine: 'Mein Paket liegt im Hinterhof an der Kesselgasse. Ich schaffe es nicht rechtzeitig – bring es in fünf Minuten zum Grand Lagoon Hotel, dann teilen wir das Trinkgeld.',
    acceptLine: 'Danke! Hinterhof Kesselgasse, dann sofort zum Grand Lagoon Hotel. Die Uhr läuft.',
    doneLine: 'Perfekt, genau rechtzeitig! Hier ist dein Anteil.',
    steps: [
      {
        kind: 'interact',
        x: -160,
        z: 360,
        radius: 6,
        holdSec: 2,
        label: 'Paket im Hinterhof nehmen',
        hint: 'Hol das Paket im Hinterhof an der Kesselgasse ab (2 s warten).',
        mode: 'any',
      },
      {
        kind: 'reach',
        x: 280,
        z: 250,
        radius: 8,
        label: 'Paket am Grand Lagoon Hotel abgeben',
        hint: 'Bring das Paket zum Grand Lagoon Hotel – fünf Minuten ab Start.',
        mode: 'any',
      },
    ],
    timeLimitSec: 300,
    reward: 60,
    color: 0xffd23f,
    accent: '#ffd23f',
  },
  autoschluessel: {
    id: 'autoschluessel',
    title: 'Schlüssel eingeschlossen',
    category: 'Autohilfe',
    giverName: 'Frau Berger',
    giverRole: 'Anwohnerin Palmenhain',
    contact: { x: 200, z: -150, yaw: Math.PI, radius: 4.5, label: 'Frau Berger am Café Palmenhof' },
    hailLine: 'Entschuldigung, kannst du mir helfen? Mein Schlüssel liegt im Auto!',
    offerLine: 'Ich habe meinen Autoschlüssel im Wagen eingeschlossen. Der steht gleich um die Ecke. Du hast doch bestimmt einen Dietrich – hol ihn raus?',
    acceptLine: 'Oh danke! Der Wagen steht an der Palmenallee, gleich die nächste Ecke.',
    doneLine: 'Geschafft! Endlich kann ich wieder los. Hier, für deine Mühe.',
    steps: [
      {
        kind: 'reach',
        x: 150,
        z: -110,
        radius: 6,
        label: 'Eingeschlossenes Auto finden',
        hint: 'Geh zum Auto an der Palmenallee.',
        mode: 'any',
      },
      {
        kind: 'interact',
        x: 150,
        z: -110,
        radius: 4,
        holdSec: 2.5,
        label: 'Auto mit dem Dietrich öffnen',
        hint: 'Öffne das Auto mit dem Dietrich (2,5 s warten).',
        mode: 'foot',
      },
      {
        kind: 'reach',
        x: 200,
        z: -150,
        radius: 5,
        label: 'Schlüssel zurückbringen',
        hint: 'Bring den Schlüssel zu Frau Berger zurück.',
        mode: 'any',
      },
    ],
    timeLimitSec: 150,
    reward: 50,
    color: 0x6bd6ff,
    accent: '#6bd6ff',
  },
  'opa-werkstatt': {
    id: 'opa-werkstatt',
    title: 'Alter Mann, alte Karre',
    category: 'Fahrdienst',
    giverName: 'Herr Alfred',
    giverRole: 'Rentner',
    contact: { x: 80, z: 180, yaw: Math.PI, radius: 4.5, label: 'Herr Alfred an der Südallee' },
    hailLine: 'Junger Mann! Kannst du mich und meinen alten Wagen zur Werkstatt bringen?',
    offerLine: 'Meine Karre qualmt wie ein Schlot. Bring mich zur Schrauberei Kalle – aber bitte, dass das Auto unterwegs nicht den Geist aufgibt!',
    acceptLine: 'Sehr freundlich! Los, steig ein, wir fahren zur Schrauberei Kalle an der Kesselgasse.',
    doneLine: 'Sie steht wieder in der Werkstatt, kein Kolben hat geklagt. Danke, mein Junge!',
    steps: [
      {
        kind: 'reach',
        x: -234,
        z: 200,
        radius: 10,
        label: 'Herrn Alfred zur Werkstatt fahren',
        hint: 'Fahr Herrn Alfred im Auto zur Schrauberei Kalle – das Auto darf unterwegs nicht zerstört werden.',
        mode: 'car',
      },
    ],
    timeLimitSec: 150,
    reward: 70,
    color: 0xb48cff,
    accent: '#b48cff',
    failOnVehicleDestroyed: true,
  },
  'hund-park': {
    id: 'hund-park',
    title: 'Hund im Park gesucht',
    category: 'Tierhilfe',
    giverName: 'Mila',
    giverRole: 'Kind',
    contact: { x: 230, z: -240, yaw: Math.PI, radius: 4.5, label: 'Mila am Aurora Park' },
    hailLine: 'Hast du meinen Hund gesehen? Bello ist im Park weggelaufen!',
    offerLine: 'Bello ist im Aurora Park weggelaufen und will nicht kommen. Kannst du ihn einfangen und mir zurückbringen?',
    acceptLine: 'Danke! Er ist irgendwo hinten im Park, bei den Bäumen.',
    doneLine: 'Bello! Du hast ihn gefunden! Mama gibt dir bestimmt ein paar Dollar.',
    steps: [
      {
        kind: 'reach',
        x: 310,
        z: -350,
        radius: 8,
        label: 'Bello im Aurora Park finden',
        hint: 'Such den Hund hinten im Aurora Park.',
        mode: 'any',
      },
      {
        kind: 'interact',
        x: 310,
        z: -350,
        radius: 5,
        holdSec: 2,
        label: 'Bello einfangen',
        hint: 'Fang Bello ein (2 s warten).',
        mode: 'foot',
      },
      {
        kind: 'reach',
        x: 230,
        z: -240,
        radius: 6,
        label: 'Bello zu Mila zurückbringen',
        hint: 'Bring Bello zurück zu Mila am Parkrand.',
        mode: 'any',
      },
    ],
    timeLimitSec: 180,
    reward: 45,
    color: 0x9fe06a,
    accent: '#9fe06a',
  },
  'strom-konzert': {
    id: 'strom-konzert',
    title: 'Strom für die Nacht',
    category: 'Transport',
    giverName: 'Dex',
    giverRole: 'Straßenmusiker',
    contact: { x: 620, z: -20, yaw: Math.PI, radius: 4.5, label: 'Dex am Neon Strip' },
    hailLine: 'Hey, hast du ein Auto? Meine Box hat keinen Saft mehr!',
    offerLine: 'Mein Konzert startet gleich, aber der Strom fehlt. Hol mir einen Generator aus dem Industriegebiet Ost und bring ihn zur Bühne!',
    acceptLine: 'Genial! Der Generator steht am Containerhof im Industriegebiet. Bring ihn schnell her, das Publikum wartet.',
    doneLine: 'BÄM! Die Anlage läuft! Hier, dein Anteil von der Session.',
    steps: [
      {
        kind: 'interact',
        x: 420,
        z: 420,
        radius: 9,
        holdSec: 2.5,
        label: 'Generator im Industriegebiet laden',
        hint: 'Lad den Generator am Containerhof im Industriegebiet Ost (2,5 s warten).',
        mode: 'any',
      },
      {
        kind: 'reach',
        x: 620,
        z: -20,
        radius: 8,
        label: 'Generator zur Bühne bringen',
        hint: 'Bring den Generator zurück zur Bühne am Neon Strip.',
        mode: 'any',
      },
    ],
    timeLimitSec: 240,
    reward: 80,
    color: 0xff5fd2,
    accent: '#ff5fd2',
  },
  medikament: {
    id: 'medikament',
    title: 'Medikament in Eile',
    category: 'Eilkurier',
    giverName: 'Frau Kowalski',
    giverRole: 'Nachbarin',
    contact: { x: -110, z: -500, yaw: Math.PI, radius: 4.5, label: 'Frau Kowalski in der Altstadt' },
    hailLine: 'Bitte, kannst du mir helfen? Ich brauche dringend meine Tabletten!',
    offerLine: 'Mein Rezept liegt in der Apotheke am Kronenmarkt. Hol die Tabletten und bring sie mir schnell – ich fühle mich gar nicht gut.',
    acceptLine: 'Danke, bitte beeil dich! Die Apotheke ist am Kronenmarkt in der Altstadt.',
    doneLine: 'Gott sei Dank! Du hast mir sehr geholfen – ich stehe bei dir in der Schuld.',
    steps: [
      {
        kind: 'interact',
        x: -30,
        z: -660,
        radius: 8,
        holdSec: 1.5,
        label: 'Medikament in der Apotheke abholen',
        hint: 'Hol das Medikament in der Apotheke am Kronenmarkt ab (1,5 s warten).',
        mode: 'any',
      },
      {
        kind: 'reach',
        x: -110,
        z: -500,
        radius: 7,
        label: 'Medikament zur Nachbarin bringen',
        hint: 'Bring das Medikament sofort zu Frau Kowalski zurück.',
        mode: 'any',
      },
    ],
    timeLimitSec: 110,
    reward: 60,
    color: 0x35e8c9,
    accent: '#35e8c9',
  },
  'werkzeug-bus': {
    id: 'werkzeug-bus',
    title: 'Werkzeug im Bus',
    category: 'Fundsache',
    giverName: 'Ralf',
    giverRole: 'Handwerker',
    contact: { x: 100, z: 60, yaw: Math.PI, radius: 4.5, label: 'Ralf an der Kronenallee' },
    hailLine: 'Mensch, ich hab meine ganze Werkzeugtasche im Bus liegen lassen!',
    offerLine: 'Meine Werkzeugtasche liegt noch im Bus, der endet an der Haltestelle Kronenallee Süd. Hol sie mir, ja?',
    acceptLine: 'Super! Die Endhaltestelle Kronenallee Süd ist gleich um die Ecke. Die Tasche steht im Bus.',
    doneLine: 'Meine Tasche! Ohne die wäre der Tag gelaufen. Hier, kleines Dankeschön.',
    steps: [
      {
        kind: 'interact',
        x: 2,
        z: 120,
        radius: 9,
        holdSec: 2.5,
        label: 'Werkzeug im Bus an der Endhaltestelle suchen',
        hint: 'Such die Werkzeugtasche an der Endhaltestelle Kronenallee Süd (2,5 s).',
        mode: 'any',
      },
      {
        kind: 'reach',
        x: 100,
        z: 60,
        radius: 7,
        label: 'Werkzeug zu Ralf bringen',
        hint: 'Bring die Werkzeugtasche zurück zu Ralf.',
        mode: 'any',
      },
    ],
    timeLimitSec: 150,
    reward: 55,
    color: 0xff8a3d,
    accent: '#ff8a3d',
  },
  portemonnaie: {
    id: 'portemonnaie',
    title: 'Verlorenes Portemonnaie',
    category: 'Fundsache',
    giverName: 'Marco',
    giverRole: 'Tourist',
    contact: { x: 200, z: 100, yaw: Math.PI, radius: 4.5, label: 'Marco am Palmenhain' },
    hailLine: 'Sorry, ich bin Tourist – hast du irgendwo ein braunes Portemonnaie gesehen?',
    offerLine: 'Ich habe mein Portemonnaie verloren, irgendwo am Aurora Park. Wenn du es findest: Bring es mir zurück, bitte!',
    acceptLine: 'Danke! Schau am Aurora Park nach, bei den Bänken.',
    doneLine: 'Gefunden! Du bist ein Ehrenmann – ich erzähle es jedem in der Stadt.',
    steps: [
      {
        kind: 'reach',
        x: 300,
        z: -250,
        radius: 9,
        label: 'Portemonnaie am Aurora Park suchen',
        hint: 'Such das Portemonnaie am Aurora Park.',
        mode: 'any',
      },
      {
        kind: 'interact',
        x: 300,
        z: -250,
        radius: 6,
        holdSec: 2,
        label: 'Portemonnaie aufheben',
        hint: 'Heb das Portemonnaie auf (2 s warten).',
        mode: 'foot',
      },
    ],
    timeLimitSec: 240,
    reward: 40,
    color: 0xf2d14b,
    accent: '#f2d14b',
    wallet: {
      prompt: 'Marco traut dir. Das Portemonnaie ist prall gefüllt. Was machst du?',
      returnReward: 40,
      keepReward: 120,
      returnLine: 'Alles drin, wie es war! Hier, Finderlohn – und ich empfehle dich weiter.',
      keepLine: 'Schon komisch … es war doch voller. Na gut, danke trotzdem.',
    },
  },
};

export const STREET_JOB_ORDER: readonly StreetJobId[] = [
  'fahrradkurier',
  'autoschluessel',
  'opa-werkstatt',
  'hund-park',
  'strom-konzert',
  'medikament',
  'werkzeug-bus',
  'portemonnaie',
];

const STREET_JOB_IDS = new Set<string>(STREET_JOB_ORDER);

export function isStreetJobId(value: unknown): value is StreetJobId {
  return typeof value === 'string' && STREET_JOB_IDS.has(value);
}

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface StreetJobsSave {
  /** Erfolgreich abgeschlossene Straßenaufträge je Auftrag (wiederholbar). */
  completed: Record<StreetJobId, number>;
  /** Ausgang beim Portemonnaie (zurückgegeben oder behalten). */
  walletOutcome: StreetJobOutcome | null;
  /** Offene Nachbarschaftshilfen: +20 $ auf den nächsten Straßenauftrag. */
  neighborFavor: number;
  /** Offene Empfehlungen: +25 $ auf den nächsten Straßenauftrag. */
  touristRecommend: number;
}

export function createDefaultStreetJobsSave(): StreetJobsSave {
  return {
    completed: {
      fahrradkurier: 0,
      autoschluessel: 0,
      'opa-werkstatt': 0,
      'hund-park': 0,
      'strom-konzert': 0,
      medikament: 0,
      'werkzeug-bus': 0,
      portemonnaie: 0,
    },
    walletOutcome: null,
    neighborFavor: 0,
    touristRecommend: 0,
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

/** Bereinigt den streetJobs-Teil eines Spielstands; alte Stände ohne Feld bekommen Standardwerte. */
export function sanitizeStreetJobsSave(raw: unknown): StreetJobsSave {
  const out = createDefaultStreetJobsSave();
  const src = asRecord(raw);
  const completedRaw = asRecord(src.completed);
  for (const id of STREET_JOB_ORDER) {
    out.completed[id] = clampInt(completedRaw[id], 0, 100000, 0);
  }
  out.walletOutcome = src.walletOutcome === 'returned' || src.walletOutcome === 'kept' ? src.walletOutcome : null;
  out.neighborFavor = clampInt(src.neighborFavor, 0, 5, 0);
  out.touristRecommend = clampInt(src.touristRecommend, 0, 5, 0);
  return out;
}

export function countStreetJobsCompleted(save: StreetJobsSave | undefined | null): number {
  if (!save) return 0;
  let total = 0;
  for (const id of STREET_JOB_ORDER) total += Math.max(0, Math.round(save.completed?.[id] ?? 0));
  return total;
}

/** Kartenmarker der Straßenaufträge (Kategorie Jobs auf Minimap, großer Karte, Handy- und Pause-Karte). */
export function streetJobMapMarkers(
  activeId: StreetJobId | null = null,
): { id: string; title: string; x: number; z: number; color: string; active: boolean }[] {
  return STREET_JOB_ORDER.map((id) => {
    const def = STREET_JOB_DEFS[id];
    return {
      id: `${STREET_JOB_PHONE_PREFIX}${id}`,
      title: `Straßenauftrag: ${def.title}`,
      x: def.contact.x,
      z: def.contact.z,
      color: def.accent,
      active: activeId === id,
    };
  });
}

/* ------------------------------------------------------------------ Handy-Modell */

export interface StreetJobPhoneEntry {
  id: string;
  title: string;
  tagline: string;
  category: 'street';
  status: 'open' | 'active' | 'completed';
  rewardLabel: string;
  bestTimeSec: null;
  completedCount: number;
}

/** Handy-Einträge (IDs mit Präfix „sj-“) für die Auftragsliste. */
export function streetJobPhoneJobList(
  save: StreetJobsSave | undefined | null,
  activeId: StreetJobId | null = null,
): StreetJobPhoneEntry[] {
  const data = save ?? createDefaultStreetJobsSave();
  return STREET_JOB_ORDER.map((id) => {
    const def = STREET_JOB_DEFS[id];
    const completedCount = Math.max(0, Math.round(data.completed?.[id] ?? 0));
    const status: StreetJobPhoneEntry['status'] =
      activeId === id ? 'active' : completedCount > 0 ? 'completed' : 'open';
    const rewardLabel = def.wallet ? `$${def.wallet.returnReward} / $${def.wallet.keepReward}` : `$${def.reward}`;
    return {
      id: `${STREET_JOB_PHONE_PREFIX}${id}`,
      title: def.title,
      tagline: `${def.category} · ${def.giverName} · ${def.giverRole}`,
      category: 'street',
      status,
      rewardLabel,
      bestTimeSec: null,
      completedCount,
    };
  });
}
