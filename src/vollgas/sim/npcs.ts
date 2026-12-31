import type { MoodId } from './vehicles.ts';

/**
 * Leute, mit denen man reden kann (v1.12): reine Logik ohne Three.js.
 * Jede Figur steht an einem festen Ort, hat eigene Tag- und Nacht-Sprüche,
 * zwei Antworten und eine Reaktion. Jedes vierte Gespräch bringt etwas.
 */

export type NpcRewardKind = 'tip' | 'money' | 'station' | 'race';

export interface NpcReward {
  kind: NpcRewardKind;
  text: string;
  /** Bei 'money': Betrag in Euro (20 bis 50). */
  amount?: number;
}

export interface NpcAnswer {
  label: string;
  reaction: string;
}

export interface NpcDef {
  id: string;
  name: string;
  /** Eigene Art (Tankwart, Bäckerin ...). */
  role: string;
  /** Ort, an dem die Person steht. */
  place: string;
  x: number;
  z: number;
  /** Blickrichtung (0 = nach +Z). */
  yaw: number;
  /** Figur (Index in die GLB-Liste) und Größe. */
  charIndex: number;
  scale: number;
  day: readonly string[];
  night: readonly string[];
  answers: readonly [NpcAnswer, NpcAnswer];
  /** Persönlicher Tipp, wenn die Person etwas springen lässt. */
  tip: string;
}

export const NPC_TALK_RANGE = 3.6;
export const NPC_STORAGE_KEY = 'fmplays_vollgas_npc_v1';
/** Jedes vierte Gespräch gibt etwas. */
export const NPC_REWARD_EVERY = 4;

export const NPCS: readonly NpcDef[] = [
  {
    id: 'tankwart-nord',
    name: 'Erich Zapf',
    role: 'Tankwart',
    place: 'Tankstelle Rast Nord',
    x: 132,
    z: 157,
    yaw: -2.2,
    charIndex: 1,
    scale: 2.1,
    day: ['Moin! Der Kaffee hier ist heiß und der Sprit teuer.', 'Die Scheibenwaschanlage ist leer – aber ich hab Wasser da.'],
    night: ['Nachts ist hier kaum was los. Nur ich und die Laternen.', 'Pass auf der Autobahn auf, im Dunkeln sieht man Tiere erst spät.'],
    answers: [
      { label: 'Alles klar, danke.', reaction: 'Erich nickt und wischt die Theke. „Gute Fahrt!“' },
      { label: 'Wo lohnt sich das Tanken?', reaction: '„Hier im Norden am besten früh, da ist es noch ruhig.“' },
    ],
    tip: 'Auf der Autobahn zahlt sich das Fahren am meisten aus.',
  },
  {
    id: 'tankwart-dorf',
    name: 'Petra Zapf',
    role: 'Tankwartin',
    place: 'Tankstelle Dorfrast',
    x: 316,
    z: 543,
    yaw: 0.7,
    charIndex: 0,
    scale: 2.08,
    day: ['Na, durchgefahren bis ins Dorf? Hier ist es gemütlicher.', 'Der Dorfplatz ist gleich um die Ecke. Da trifft sich alles.'],
    night: ['Abends wird es hier schnell still. Die Lichter vom Dorf sind schön.', 'Wenn du nachts tankst, pass auf den Weg durchs Dorf auf.'],
    answers: [
      { label: 'Ich schau mich um.', reaction: 'Petra lacht. „Dann grüß die Bäckerei von mir.“' },
      { label: 'Was gibt es im Dorf?', reaction: '„Frisches Brot, gute Leute und eine Menge Land drumherum.“' },
    ],
    tip: 'Im Dorf machen die Leute gern ein Schwätzchen. Frag ruhig alle.',
  },
  {
    id: 'autohaendler',
    name: 'Hanna Kurven',
    role: 'Autohändlerin',
    place: 'Autohaus Kurvenwerk',
    x: 32,
    z: 190,
    yaw: 1.2,
    charIndex: 2,
    scale: 2.1,
    day: ['Willkommen bei Kurvenwerk! Schau dich gern auf dem Hof um.', 'Jedes Auto hier hat schon Kurven gesehen, die es liebt.'],
    night: ['Auch nachts steht der Hof offen. Die Autos schlafen ja nicht.', 'Im Scheinwerferlicht sehen die Wagen noch besser aus, finde ich.'],
    answers: [
      { label: 'Nur gucken!', reaction: '„Gucken ist der Anfang vom Kaufen“, sagt Hanna und zwinkert.' },
      { label: 'Was ist dein Liebling?', reaction: '„Der, der die Kurven am besten nimmt. Fahr mal Probe!“' },
    ],
    tip: 'Fahr ruhig eine Probefahrt. 45 Sekunden kosten nichts.',
  },
  {
    id: 'mechaniker',
    name: 'Bruno Schraub',
    role: 'Mechaniker',
    place: 'Werkstatt am Kurvenwerk',
    x: 40.5,
    z: 189.5,
    yaw: -1.6,
    charIndex: 3,
    scale: 2.12,
    day: ['Ölwechsel, Bremsen, Reifen – alles kein Problem.', 'Ein Auto hört man fahren, bevor man es sieht. Meistens.'],
    night: ['Wer nachts schraubt, liebt seinen Job. Oder die Ruhe.', 'Meine Werkstatt ist im Moment am Autohaus – da, wo die Autos stehen.'],
    answers: [
      { label: 'Gutes Schrauben!', reaction: 'Bruno hebt den Daumen. „Läuft bei dir auch rund?“' },
      { label: 'Kannst du mein Auto tunen?', reaction: '„Motor, Reifen, Getriebe, Bremsen – sag mir, was du willst.“' },
    ],
    tip: 'Tunen bringt mehr Beschleunigung und Tempo – kostet aber Geld.',
  },
  {
    id: 'polizist',
    name: 'Bernd Wacht',
    role: 'Polizist im Dienst',
    place: 'Marktplatz',
    x: -56,
    z: 27,
    yaw: 2.4,
    charIndex: 5,
    scale: 2.14,
    day: ['Immer schön die Augen auf. Ich bin heute nur auf Streife.', 'Zu schnelles Fahren kostet Geld. Und bei zu viel gibt es Ärger.'],
    night: ['Um diese Uhrzeit fallen die Schnellfahrer auf. Also: Füße vom Gas.', 'Nachts brauchen wir keine Helden, nur sichere Fahrer.'],
    answers: [
      { label: 'Alles klar, Herr Wacht.', reaction: '„Gut. Und immer anschnallen.“' },
      { label: 'Wie vermeide ich Ärger?', reaction: '„Tempolimit beachten, rote Ampeln stehen lassen. Ganz einfach.“' },
    ],
    tip: 'In der Stadt gilt ein milderes Tempolimit als auf der Autobahn.',
  },
  {
    id: 'passant',
    name: 'Timo Lauf',
    role: 'Passant',
    place: 'Tankstelle Ost',
    x: 407,
    z: 258,
    yaw: 2.9,
    charIndex: 4,
    scale: 2.1,
    day: ['Ich lauf jeden Tag hier vorbei. Die Stadt ist nie langweilig.', 'Hast du die Rennen gesehen? Die fahren da drüben ihre Runden.'],
    night: ['Im Dunkeln sind die Lichter der Tankstelle fast gemütlich.', 'Spät unterwegs? Ich auch. Die Stadt schläft nie ganz.'],
    answers: [
      { label: 'Viel Spaß beim Laufen.', reaction: 'Timo winkt. „Danke, dir gute Fahrt!“' },
      { label: 'Was ist hier so los?', reaction: '„Abends treffen sich alle am Hafen oder in der Altstadt.“' },
    ],
    tip: 'Auf der Autobahn kannst du richtig Tempo machen.',
  },
  {
    id: 'kind',
    name: 'Lina Klein',
    role: 'Kind',
    place: 'Altstadt',
    x: -327,
    z: 4,
    yaw: 1.9,
    charIndex: 1,
    scale: 1.45,
    day: ['Der Brunnen ist mein Lieblingsplatz! Schau mal, wie das Wasser springt.', 'Erwachsene rennen immer so. Ich geh lieber schauen.'],
    night: ['Jetzt ist alles blau draußen. Die Laternen sehen aus wie kleine Sterne.', 'Ich darf noch kurz hier stehen, dann muss ich heim.'],
    answers: [
      { label: 'Schöner Brunnen!', reaction: 'Lina strahlt. „Gell? Und ganz kalt ist das Wasser!“' },
      { label: 'Weißt du was Spannendes?', reaction: '„In der Bäckerei gibt es frische Brötchen. Meine Mama arbeitet da.“' },
    ],
    tip: 'Die Bäckerin in der Altstadt kennt bestimmt ein gutes Rennen.',
  },
  {
    id: 'baeckerin',
    name: 'Rosa Mehl',
    role: 'Bäckerin',
    place: 'Altstadt',
    x: -337,
    z: 4,
    yaw: 0.8,
    charIndex: 0,
    scale: 2.06,
    day: ['Frisch aus dem Ofen! Die Altstadt riecht nach Brot und Kaffee.', 'Die Leute kommen wegen der Brötchen, nicht wegen des Brunnens.'],
    night: ['Der Teig für morgen ruht schon. Ich genieße die kühle Luft.', 'Nachts backe ich vor, damit morgens alles frisch ist.'],
    answers: [
      { label: 'Riecht lecker!', reaction: 'Rosa reicht dir ein Probierstück. „Frisch ist frisch!“' },
      { label: 'Lange gearbeitet?', reaction: '„Seit vier Uhr früh. Der Ofen kennt keine Pause.“' },
    ],
    tip: 'Leute ansprechen lohnt sich – manchmal ist was Geldiges dabei.',
  },
  {
    id: 'tourist',
    name: 'Mia Fernweh',
    role: 'Touristin',
    place: 'Altstadt',
    x: -334,
    z: 16,
    yaw: 2.6,
    charIndex: 2,
    scale: 2.08,
    day: ['So alte Gassen gibt es bei uns zu Hause nicht. Ich bin ganz begeistert!', 'Ich habe schon Fotos von jeder Ecke gemacht.'],
    night: ['Die Altstadt bei Nacht ist wie ein Bild aus einem alten Film.', 'So ruhig! Ich glaube, ich bleibe noch ein bisschen.'],
    answers: [
      { label: 'Viel Spaß in der Altstadt.', reaction: 'Mia hebt die Kamera. „Danke, das ist der schönste Ort bisher!“' },
      { label: 'Was hast du schon gesehen?', reaction: '„Den Brunnen, den Hafen und einen Marktplatz mit ganz freundlichen Leuten.“' },
    ],
    tip: 'Am Hafen soll ein Rennen starten. Das wollte ich mir eigentlich ansehen.',
  },
  {
    id: 'hafenarbeiter',
    name: 'Olaf Kran',
    role: 'Hafenarbeiter',
    place: 'Hafen',
    x: 331,
    z: 108,
    yaw: -1.4,
    charIndex: 3,
    scale: 2.14,
    day: ['Container hier hin, Container da hin. Der Kai gehört mir fast.', 'Wenn du am Wasser parkst, zieh die Handbremse. Sicher ist sicher.'],
    night: ['Nachts ist der Hafen meine Lieblingszeit. Die Kräne, das Wasser, die Ruhe.', 'Die Schiffe leuchten drüben. Schau mal, wie das glitzert.'],
    answers: [
      { label: 'Harte Arbeit, was?', reaction: 'Olaf lacht. „Solange die Kiste leer bleibt, geht’s.“' },
      { label: 'Gibt es hier Rennen?', reaction: '„Am Kai wird oft Gas gegeben. Die Strecke ist kurz und knapp.“' },
    ],
    tip: 'Am Hafen starten Rennen mit Preisgeld. Da lohnt das Mitfahren.',
  },
  {
    id: 'motorradfahrer',
    name: 'Rocco Kurve',
    role: 'Motorradfahrer',
    place: 'Hafen',
    x: 331,
    z: 146,
    yaw: 0.9,
    charIndex: 5,
    scale: 2.1,
    day: ['Zwei Räder, ein Lächeln. Mehr braucht man nicht.', 'Auf der Geraden lasse ich die Dosen gern ein Stück hinter mir.'],
    night: ['Nachts zu fahren ist etwas für Leute mit guten Nerven. Und Reflektoren.', 'Die Straßen sind jetzt frei. Perfekt für eine Runde.'],
    answers: [
      { label: 'Schöne Maschine.', reaction: 'Rocco klopft auf den Tank. „Sie ist mein ganzer Stolz.“' },
      { label: 'Hast du einen Tipp?', reaction: '„Kurven kommen weich rein, dann sauber rausbeschleunigen.“' },
    ],
    tip: 'Ein Motorrad ist sparsam – und auf kurvigen Strecken richtig flott.',
  },
  {
    id: 'dorfbewohner',
    name: 'Greta Feld',
    role: 'Dorfbewohnerin',
    place: 'Dorf',
    x: 300,
    z: 534,
    yaw: 0.5,
    charIndex: 4,
    scale: 2.06,
    day: ['Im Dorf kennen sich alle. Du bist neu hier, oder?', 'Die Dorfstraße runter, dann kommst du zur Tankstelle.'],
    night: ['Abends sitzen wir auf der Bank und schauen dem Himmel zu.', 'Die Dorfstraße ist nachts dunkel – fahr schön langsam.'],
    answers: [
      { label: 'Bin nur auf der Durchreise.', reaction: 'Greta nickt. „Dann schau wenigstens kurz am Dorfplatz vorbei.“' },
      { label: 'Was macht man hier so?', reaction: '„Reden, ernten, und mit dem Traktor eine Runde drehen.“' },
    ],
    tip: 'Die Tankstelle im Dorf ist klein, aber der Kaffee ist großartig.',
  },
  {
    id: 'landwirt',
    name: 'Karl Acker',
    role: 'Landwirt',
    place: 'Landstraße',
    x: 248,
    z: 522,
    yaw: 2.1,
    charIndex: 0,
    scale: 2.12,
    day: ['Die Felder da draußen brauchen jeden Sonnenstrahl.', 'Mit dem Traktor ist man langsam, aber man sieht alles.'],
    night: ['Nachts riecht das Feld nach Erde und Gras. Das ist mein Feierabend.', 'Die Sterne über dem Land sind heller als in der Stadt.'],
    answers: [
      { label: 'Schöne Felder hier.', reaction: 'Karl schaut zufrieden. „Das sag ich auch immer.“' },
      { label: 'Wie komme ich in die Stadt?', reaction: '„Der Straße nach Norden folgen. Das dauert ein Stück.“' },
    ],
    tip: 'Auf dem Land gibt es Abkürzungen, die auf der Karte nicht stehen.',
  },
];

/** Ist es gerade Nacht (eigene Sprüche)? */
export function isNpcNight(mood: MoodId, timeOfDay: number): boolean {
  if (mood === 'night') return true;
  // Tagesphase 0..1: Nacht beginnt bei 0,5 (Tag 0,08, Abend 0,42, Regen 0,45).
  return timeOfDay >= 0.5;
}

export interface NpcDialogView {
  npcId: string;
  name: string;
  role: string;
  place: string;
  /** Aktueller Spruch (Begrüßung). */
  text: string;
  /** Zwei Antwortmöglichkeiten (nur solange noch keine gewählt wurde). */
  answers: [string, string] | null;
  /** Reaktion nach der Antwort. */
  reaction: string | null;
  /** Belohnung dieses Gesprächs (nur bei jedem vierten). */
  reward: NpcReward | null;
}

export interface NpcNearest {
  id: string;
  name: string;
  role: string;
  place: string;
  distance: number;
}

const REWARD_CYCLE: readonly NpcRewardKind[] = ['tip', 'money', 'station', 'tip', 'money', 'race'];

const STATION_HINTS: ReadonlyArray<{ name: string; where: string }> = [
  { name: 'Rast Nord', where: 'an der Nordgeraden' },
  { name: 'Dorfrast', where: 'im Dorf an der Dorfstraße' },
  { name: 'Ost', where: 'an der Oststraße' },
  { name: 'West', where: 'am westlichen Ring' },
  { name: 'Süd', where: 'an der Südstraße' },
];

const RACE_HINTS: readonly string[] = [
  'Am Hafen startet ein Rennen. Da gibt es Preisgeld für die ersten Plätze.',
  'Frag mal am Marktplatz nach dem Stadtrennen – das lohnt sich.',
  'Auf der Autobahn gibt es schnelle Rennen mit guter Belohnung.',
];

/** Belohnung für das n-te abgeschlossene Gespräch (n zählt ab 1). Nur jedes 4. gibt etwas. */
export function rewardForTalk(talkNumber: number, npc: NpcDef): NpcReward | null {
  if (talkNumber <= 0 || talkNumber % NPC_REWARD_EVERY !== 0) return null;
  const round = talkNumber / NPC_REWARD_EVERY - 1;
  const kind = REWARD_CYCLE[round % REWARD_CYCLE.length]!;
  if (kind === 'tip') {
    return { kind, text: npc.tip };
  }
  if (kind === 'money') {
    const amount = 20 + ((round * 9 + talkNumber * 3) % 31);
    return { kind, amount, text: `${npc.name} drückt dir ${amount} € Trinkgeld in die Hand. „Dafür, dass du zugehört hast.“` };
  }
  if (kind === 'station') {
    const hint = STATION_HINTS[Math.floor(round / REWARD_CYCLE.length) % STATION_HINTS.length]!;
    return { kind, text: `Tipp: Die Tankstelle ${hint.name} liegt ${hint.where}. Dort bekommst du Sprit.` };
  }
  const race = RACE_HINTS[Math.floor(round / REWARD_CYCLE.length) % RACE_HINTS.length]!;
  return { kind: 'race', text: `Tipp: ${race}` };
}

function loadTalks(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(NPC_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { talks?: unknown };
    const n = Number(parsed.talks);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function saveTalks(talks: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NPC_STORAGE_KEY, JSON.stringify({ talks }));
  } catch {
    // Speicher voll oder gesperrt: Zähler gilt nur für diese Sitzung.
  }
}

export class NpcSystem {
  readonly npcs: readonly NpcDef[];
  /** Abgeschlossene Gespräche (jedes vierte gibt etwas). */
  talks: number;
  private dialog: {
    npc: NpcDef;
    text: string;
    reaction: string | null;
    reward: NpcReward | null;
  } | null = null;

  constructor(talks = loadTalks()) {
    this.npcs = NPCS;
    this.talks = Math.max(0, Math.floor(talks) || 0);
  }

  /** Nächste Person in Reichweite (oder null). */
  nearest(x: number, z: number, range = NPC_TALK_RANGE): NpcNearest | null {
    let best: NpcDef | null = null;
    let bestDist = range;
    for (const npc of this.npcs) {
      const d = Math.hypot(npc.x - x, npc.z - z);
      if (d <= bestDist) {
        best = npc;
        bestDist = d;
      }
    }
    if (!best) return null;
    return { id: best.id, name: best.name, role: best.role, place: best.place, distance: Math.round(bestDist * 10) / 10 };
  }

  getNpc(id: string): NpcDef | null {
    return this.npcs.find((n) => n.id === id) ?? null;
  }

  /** Öffnet das Gespräch mit einer Person. */
  open(npcId: string, night: boolean): NpcDialogView | null {
    const npc = this.getNpc(npcId);
    if (!npc) return null;
    const lines = night ? npc.night : npc.day;
    const text = lines[this.talks % lines.length] ?? lines[0]!;
    this.dialog = { npc, text, reaction: null, reward: null };
    return this.view();
  }

  /** Wählt eine der beiden Antworten; danach kommt die Reaktion (und ggf. die Belohnung). */
  answer(index: number, night: boolean): NpcReward | null {
    if (!this.dialog || this.dialog.reaction !== null) return null;
    const npc = this.dialog.npc;
    const reply = npc.answers[index === 1 ? 1 : 0];
    this.dialog.reaction = reply.reaction;
    this.talks += 1;
    const reward = rewardForTalk(this.talks, npc);
    this.dialog.reward = reward;
    saveTalks(this.talks);
    void night;
    return reward;
  }

  close(): void {
    this.dialog = null;
  }

  isOpen(): boolean {
    return this.dialog !== null;
  }

  view(): NpcDialogView | null {
    if (!this.dialog) return null;
    const { npc, text, reaction, reward } = this.dialog;
    return {
      npcId: npc.id,
      name: npc.name,
      role: npc.role,
      place: npc.place,
      text,
      answers: reaction === null ? [npc.answers[0].label, npc.answers[1].label] : null,
      reaction,
      reward,
    };
  }

  debug(): Array<{ id: string; name: string; role: string; x: number; z: number }> {
    return this.npcs.map((n) => ({ id: n.id, name: n.name, role: n.role, x: n.x, z: n.z }));
  }
}
