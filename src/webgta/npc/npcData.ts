/**
 * Fußgänger-NPCs in Neon Bay: Figuren, Alltag, Aufenthaltsorte, Geschenke und Dialoge.
 * Reine Daten (ohne Three/DOM), dadurch in Tests und Simulation nutzbar.
 */

export type NpcModelId = 0 | 1 | 2 | 3;
export type NpcAccessory = 'none' | 'cap' | 'beanie' | 'backpack' | 'bag';
export type NpcMode = 'walk' | 'crossing' | 'group' | 'idle';
export type NpcGiftKind = 'code' | 'quest' | 'discount' | 'package';

export interface NpcGift {
  kind: NpcGiftKind;
  /** Kurzer Titel für Toast und Dialog-Badge. */
  title: string;
  /** Erklärung, die der Spieler nach dem Gespräch als Hinweis bekommt. */
  detail: string;
  /** Geheimcode (nur bei kind = 'code'). */
  code?: string;
  /** Kiezpaket-ID (nur bei kind = 'package'). */
  paketId?: string;
}

export interface NpcDialogueOption {
  label: string;
  /** ID des nächsten Knotens innerhalb desselben NPCs. */
  next: string;
}

export interface NpcDialogueNode {
  text: string;
  /** 2 bis 3 Antworten; der Beenden-Knopf ist immer zusätzlich sichtbar. */
  options: readonly NpcDialogueOption[];
}

export interface NpcDialogue {
  start: string;
  nodes: Readonly<Record<string, NpcDialogueNode>>;
}

/** Minimale Sprecher-Daten für Dialog-UI und Dialog-Zustand (Außen- und Innen-NPCs). */
export type NpcSpeaker = Pick<NpcDef, 'id' | 'name' | 'role' | 'district' | 'accent' | 'skin' | 'cloth' | 'accentColor' | 'gift' | 'dialogue'>;

export interface NpcDef {
  id: string;
  name: string;
  /** Beruf / Alltag. */
  role: string;
  district: string;
  /** Kurze Beschreibung für Porträt/Tooltip. */
  bio: string;
  /** Echtes Character-Modell aus pedestrians.glb (0..3). */
  model: NpcModelId;
  /** Farbtönung des Modells (Hex). */
  tint: number;
  /** Körpergröße in Metern. */
  height: number;
  /** Akzentfarbe für Porträt/UI (Hex). */
  accent: number;
  skin: number;
  cloth: number;
  accessory: NpcAccessory;
  accentColor: number;
  /** Block (bx, bz) in der 80-m-Stadtplanung; bestimmt den Gehweg-Rundweg. */
  block: readonly [number, number];
  mode: NpcMode;
  /** Ecke des Gehwegs (0 = NW, 1 = NO, 2 = SO, 3 = SW). */
  corner: 0 | 1 | 2 | 3;
  /** Gruppen-ID: Figuren mit gleicher ID stehen zusammen und unterhalten sich. */
  group?: string;
  /** Abends (ab 18 Uhr) laufen diese Figuren Richtung Kiez-Kneipe. */
  eveningTarget?: 'kiez';
  /** Bleibt an Ampeln/Ecken stehen. */
  waitsAtLights?: boolean;
  /** Startposition auf dem Rundweg (0..1) für Läufer. */
  startProgress: number;
  speed: number;
  gift?: NpcGift;
  dialogue: NpcDialogue;
}

/** Treffpunkt Kiez/Kneipe in Neon Heights (Ecke Kronenallee / Neon Bay Boulevard). */
export const NPC_KIEZ_TREFF = {
  name: 'Kiez an der Kronenallee',
  x: -13,
  z: -13,
  radius: 5,
} as const;

/** Ab dieser Uhrzeit (und vor 5 Uhr) laufen Kneipen-Gäste zum Kiez. */
export function isNpcEvening(hours: number): boolean {
  if (!Number.isFinite(hours)) return false;
  const h = ((hours % 24) + 24) % 24;
  return h >= 18 || h < 5;
}

export const NPCS: readonly NpcDef[] = [
  {
    id: 'rico',
    name: 'Rico Santos',
    role: 'Pizzabote & Kurierfahrer',
    district: 'Eisenkai',
    bio: 'Fährt seit drei Jahren Kurier in Neon Bay und kennt jede Abkürzung.',
    model: 0,
    tint: 0xffd8b8,
    height: 1.78,
    accent: 0xff8a3d,
    skin: 0xb97a55,
    cloth: 0xc0392b,
    accessory: 'cap',
    accentColor: 0xd7263d,
    block: [9, 10],
    mode: 'walk',
    corner: 0,
    eveningTarget: 'kiez',
    startProgress: 0.06,
    speed: 1.5,
    gift: {
      kind: 'package',
      title: 'Standort-Tipp: Kiezpaket am Kleeweg',
      detail: 'Geh zum Kleeweg in Neon Heights (Nähe x -260, z -74). Dort liegt ein Kiezpaket.',
      paketId: 'kiezpaket-05',
    },
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Hey! Pass auf, ich hab grad eine Pizza zu heiß aus dem Ofen geholt. Kennst du dich hier in der Ecke aus?',
          options: [
            { label: 'Erzähl mal von deinem Job.', next: 'story' },
            { label: 'Hast du ein Gerücht gehört?', next: 'rumor' },
            { label: 'Hast du einen Tipp für mich?', next: 'hint' },
          ],
        },
        story: {
          text: 'Früher bin ich Rennen gefahren. Jetzt fahre ich Pizza, weil ich dann wenigstens niemanden überhole, der mir wichtig ist.',
          options: [
            { label: 'Und dein Roller?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Im Kiez an der Kronenallee wird abends laut gesungen. Soll angeblich der beste Ort sein, um jemanden auszufragen.',
          options: [
            { label: 'Was gibt es dort?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Ich hab was verloren: ein Kiezpaket. Es liegt am Kleeweg bei Neon Heights. Willst du es holen?',
          options: [
            { label: 'Klar, sag mir die Stelle.', next: 'gift' },
            { label: 'Vielleicht später.', next: 'start' },
          ],
        },
        gift: {
          text: 'Nimm die Abkürzung über die Kesselgasse. Das Paket liegt am Gehweg, etwa bei (-260, -74). Bring es nicht zu mir, behalte es einfach.',
          options: [
            { label: 'Danke, Rico.', next: 'rumor' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'mara',
    name: 'Mara Vogt',
    role: 'Barista im Café Palmenhof',
    district: 'Neon Heights',
    bio: 'Steht morgens am Siebträger und abends an der Ampel an der Kronenallee.',
    model: 1,
    tint: 0xffe0d0,
    height: 1.68,
    accent: 0xf6b26b,
    skin: 0xf0c3a0,
    cloth: 0x2f6f7a,
    accessory: 'bag',
    accentColor: 0x8a4f2a,
    block: [9, 10],
    mode: 'crossing',
    corner: 1,
    waitsAtLights: true,
    startProgress: 0.55,
    speed: 1.32,
    gift: {
      kind: 'discount',
      title: 'Rabatt-Hinweis: Café & Werkstatt',
      detail: 'Sag an der Theke im Café Palmenhof, du kommst von Mara. Und in der Schrauberei Kalle fragst du nach dem Kaffee-Deal.',
    },
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Oh, hallo! Ich warte hier nur auf Grün. Der Kaffee im Café Palmenhof ist heute besonders stark.',
          options: [
            { label: 'Wie ist das Café so?', next: 'story' },
            { label: 'Weißt du was Neues?', next: 'rumor' },
            { label: 'Gibt es einen Rabatt?', next: 'hint' },
          ],
        },
        story: {
          text: 'Das Café Palmenhof liegt in Palmenhain. Ich kenne die Stammgäste beim Namen, und die Hälfte davon schuldet mir noch Geld für Latte.',
          options: [
            { label: 'Und die andere Hälfte?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Die Werkstatt Schrauberei Kalle in Eisenkai repariert Autos für kleines Geld. Angeblich nicht immer ganz legal, aber schnell.',
          options: [
            { label: 'Wo genau ist die?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Wenn du im Café vorbeikommst, sag, Mara schickt dich. Vielleicht gibt es einen Rabatt auf den Kaffee.',
          options: [
            { label: 'Das merke ich mir.', next: 'gift' },
            { label: 'Danke, Mara.', next: 'start' },
          ],
        },
        gift: {
          text: 'Das Café Palmenhof ist in Palmenhain. Und Kalle in Eisenkai macht dir vielleicht einen Sonderpreis, wenn du meinen Namen nennst.',
          options: [
            { label: 'Guter Tipp.', next: 'rumor' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'erwin',
    name: 'Opa Erwin',
    role: 'Rentner & Schachspieler',
    district: 'Neon Heights',
    bio: 'Spielt jeden Tag Schach auf dem Platz und beobachtet die ganze Straße.',
    model: 2,
    tint: 0xd8d8e8,
    height: 1.7,
    accent: 0x9fb0c8,
    skin: 0xe0b48f,
    cloth: 0x4a5a6a,
    accessory: 'beanie',
    accentColor: 0x3b4a5c,
    block: [9, 9],
    mode: 'idle',
    corner: 1,
    startProgress: 0,
    speed: 1.1,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Junger Mann, warte kurz. Ich hab den Turm gerade blöd verzogen. Was willst du wissen?',
          options: [
            { label: 'Wie lange spielst du schon?', next: 'story' },
            { label: 'Was tuscheln die Leute?', next: 'rumor' },
            { label: 'Kennst du einen Ort hier?', next: 'hint' },
          ],
        },
        story: {
          text: 'Seit vierzig Jahren. Früher an der Hafenpromenade, heute hier an der Kronenallee. Die Figuren sind dieselben, nur die Gegner werden jünger.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Man munkelt, die Kneipe Zum Rostigen Anker am Hafen hat einen Geheimraum. Aber das sagen die alten Männer über jede Kneipe.',
          options: [
            { label: 'Wo ist die Kneipe?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Der Kiez hier an der Kronenallee ist abends voll. Und im Grand Lagoon Hotel gibt es den besten Blick über die Lagune.',
          options: [
            { label: 'Danke, Erwin.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'lena',
    name: 'Lena Kowalski',
    role: 'Studentin & Nachtschwärmerin',
    district: 'Lagunenbucht',
    bio: 'Studiert Informatik, sammelt Geheimcodes wie andere Leute Kronkorken.',
    model: 2,
    tint: 0xcfe0ff,
    height: 1.66,
    accent: 0x35d7ff,
    skin: 0xf2cdb0,
    cloth: 0x6a4fa3,
    accessory: 'backpack',
    accentColor: 0x2f5d8a,
    block: [10, 10],
    mode: 'walk',
    corner: 0,
    eveningTarget: 'kiez',
    startProgress: 0.2,
    speed: 1.38,
    gift: {
      kind: 'code',
      title: 'Geheimcode: GELD',
      detail: 'Tippe im laufenden Spiel (nicht im Menü) einfach GELD. Das gibt +1000 $.',
      code: 'GELD',
    },
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Hi! Ich mach gerade eine Pause vom Lernen. In dieser Stadt gibt es überall seltsame Codes, weißt du das?',
          options: [
            { label: 'Was studierst du?', next: 'story' },
            { label: 'Welche Codes meinst du?', next: 'rumor' },
            { label: 'Sag mir einen Code!', next: 'hint' },
          ],
        },
        story: {
          text: 'Informatik. Meine Abschlussarbeit ist über Neon Bay selbst: Jede Tür, jeder Laden und jeder Geheimcode hat ein Muster.',
          options: [
            { label: 'Und das Muster bei Codes?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Ein Student aus dem Kurs hat drei Codes gefunden: GELD, STERNE und REGEN. Er meint, man muss sie nur schnell genug tippen.',
          options: [
            { label: 'Wie tippe ich die?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Ich verrate dir einen: GELD. Einfach tippen, wenn du spielst. Der Rest ist Übung.',
          options: [
            { label: 'Zeig mir, wie es geht.', next: 'gift' },
            { label: 'Danke, Lena.', next: 'start' },
          ],
        },
        gift: {
          text: 'Tippe G, E, L, D – ohne Menü, ohne Eingabefeld. Zwischen den Buchstaben nicht zu lange warten. Und nicht weitersagen, dass du es von mir hast!',
          options: [
            { label: 'Klar, danke!', next: 'rumor' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'tarek',
    name: 'Tarek El-Sayed',
    role: 'Taxifahrer (City Cab 90)',
    district: 'Neon Heights',
    bio: 'Macht Pause vom Taxi und kennt jede Baustelle und jeden Stau in Neon Bay.',
    model: 0,
    tint: 0xfff0c0,
    height: 1.8,
    accent: 0x35e8c9,
    skin: 0xa96f4a,
    cloth: 0xd9c7a0,
    accessory: 'none',
    accentColor: 0x222831,
    block: [9, 10],
    mode: 'idle',
    corner: 0,
    startProgress: 0,
    speed: 1.2,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Kurz mal die Beine vertreten. Willst du auch Taxi fahren oder suchst du nur eine Richtung?',
          options: [
            { label: 'Erzähl von der Nachtschicht.', next: 'story' },
            { label: 'Was gibt es Neues auf der Straße?', next: 'rumor' },
            { label: 'Wo ist der Taxistand?', next: 'hint' },
          ],
        },
        story: {
          text: 'Nachts fahre ich Leute vom Kiez nach Hause. Die besten Trinkgelder gibt es bei Regen, weil dann niemand laufen will.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Die Polizei sucht angeblich einen Fahrer mit neongrünem Wagen. Wenn du mich fragst: Finger weg von gestohlenen Autos.',
          options: [
            { label: 'Wo ist der Taxistand?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Der Taxistand ist in Neon Heights an der Kesselgasse, beim City Cab 90. Steig ein, wenn du eine Fahrt brauchst.',
          options: [
            { label: 'Danke, Tarek.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'naddy',
    name: 'Nadine „Naddy“ Krüger',
    role: 'Kellnerin im Kiez',
    district: 'Neon Heights',
    bio: 'Arbeitet abends im Kiez an der Kronenallee und weiß, wer mit wem redet.',
    model: 3,
    tint: 0xdff0d8,
    height: 1.72,
    accent: 0xff3fa4,
    skin: 0xd0a080,
    cloth: 0x2f2f34,
    accessory: 'bag',
    accentColor: 0xff3fa4,
    block: [9, 9],
    mode: 'group',
    corner: 2,
    group: 'kiez',
    eveningTarget: 'kiez',
    startProgress: 0,
    speed: 1.25,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Na, du! Ich hab grad Feierabend und warte auf Kai. Willst du was über den Kiez wissen?',
          options: [
            { label: 'Was machst du im Kiez?', next: 'story' },
            { label: 'Hast du ein Gerücht?', next: 'rumor' },
            { label: 'Was sollte ich abends machen?', next: 'hint' },
          ],
        },
        story: {
          text: 'Ich schleppe Gläser und höre zu. Die besten Geschichten bekommt man nicht, wenn man fragt, sondern wenn man einfach nachschenkt.',
          options: [
            { label: 'Und das beste Gerücht?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Ab acht Uhr abends zieht es alle Richtung Kiez. Wer da steht und zuhört, erfährt mehr als im ganzen Rathaus.',
          options: [
            { label: 'Wo genau ist der Kiez?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Der Kiez ist direkt hier an der Kronenallee. Abends treffen sich dort alle, die noch nicht nach Hause wollen. Komm einfach vorbei!',
          options: [
            { label: 'Werde ich machen.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'bo',
    name: 'Bo Chen',
    role: 'Lieferwagenfahrer',
    district: 'Palmenhain',
    bio: 'Unterhält sich im Park mit Rosie, bevor er wieder Pakete ausfährt.',
    model: 1,
    tint: 0xe8f0d0,
    height: 1.76,
    accent: 0x7dffb2,
    skin: 0xd9a07a,
    cloth: 0x4f8a5b,
    accessory: 'cap',
    accentColor: 0x2f5d8a,
    block: [10, 9],
    mode: 'group',
    corner: 3,
    group: 'park',
    startProgress: 0,
    speed: 1.3,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Puh, zwanzig Pakete ausgeliefert. Rosie und ich machen hier immer eine kurze Pause. Was gibt es?',
          options: [
            { label: 'Was fährst du aus?', next: 'story' },
            { label: 'Hast du was gehört?', next: 'rumor' },
            { label: 'Wo sind gute Läden?', next: 'hint' },
          ],
        },
        story: {
          text: 'Alles Mögliche: Hotdogs, Ersatzteile, Blumenerde. Ich fahre nur nachts nicht mehr, weil da alle wie verrückt über die Kreuzungen brettern.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Im 24/7 Späti in Palmenhain bekommst du rund um die Uhr alles. Angeblich werden dort auch Geheimcodes gehandelt.',
          options: [
            { label: 'Wo sind die Läden?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Werkstatt in Eisenkai, Waffenladen Eisen & Oel in Palmenhain, Hotdogs bei Kuestenwurst an der Promenade. Das sind die drei Adressen.',
          options: [
            { label: 'Danke, Bo.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'jule',
    name: 'Jule Brandt',
    role: 'Skateboarderin & Schülerin',
    district: 'Lagunenbucht',
    bio: 'Fährt Skateboard über den Platz und wartet an der Ampel auf ihre Clique.',
    model: 2,
    tint: 0xffd0e8,
    height: 1.6,
    accent: 0xff6fb5,
    skin: 0xd9a07a,
    cloth: 0x8a2f5a,
    accessory: 'cap',
    accentColor: 0xff6fb5,
    block: [10, 10],
    mode: 'crossing',
    corner: 0,
    waitsAtLights: true,
    startProgress: 0.4,
    speed: 1.55,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Hey! Wartest du auch auf Grün? Die Ampel hier braucht ewig.',
          options: [
            { label: 'Was machst du hier so?', next: 'story' },
            { label: 'Hast du ein Gerücht gehört?', next: 'rumor' },
            { label: 'Wo lohnt sich ein Ausflug?', next: 'hint' },
          ],
        },
        story: {
          text: 'Ich skate über den Platz und übe Kickflips. Meine Mutter arbeitet im Rathaus, sie sagt, ich soll lieber einen Helm tragen.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Auf der Promenade in Lagunenbucht gibt es einen Aussichtspunkt mit Riesenrad. Da soll abends jemand Pakete verstecken.',
          options: [
            { label: 'Wo ist die Promenade?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Im Süden liegt die Lagunenbucht mit Strand und Promenade. Mit dem Auto über die Lagunenallee, zu Fuß dauert es ein bisschen.',
          options: [
            { label: 'Danke, Jule.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'oeztuerk',
    name: 'Herr Öztürk',
    role: 'Späti-Besitzer',
    district: 'Neon Heights',
    bio: 'Steht vor seinem Viertel und beobachtet, wer morgens und abends vorbeikommt.',
    model: 0,
    tint: 0xffe8c8,
    height: 1.74,
    accent: 0xffd27a,
    skin: 0xc98f68,
    cloth: 0x6b7a5a,
    accessory: 'bag',
    accentColor: 0x3a3f4a,
    block: [9, 9],
    mode: 'idle',
    corner: 3,
    startProgress: 0,
    speed: 1.15,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Guten Tag! Du bist neu hier, oder? Ich sehe fast jeden, der an meinem Späti vorbeikommt.',
          options: [
            { label: 'Wie läuft das Geschäft?', next: 'story' },
            { label: 'Was gibt es Neues im Viertel?', next: 'rumor' },
            { label: 'Hast du einen Tipp?', next: 'hint' },
          ],
        },
        story: {
          text: 'Ich stehe hier seit zwanzig Jahren. Tagsüber Kaffee und Zeitungen, nachts Energy und Katerstimmung. Die Stadt hat sich verändert, die Kunden nicht.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Die Werkstatt soll Autos reparieren, ohne Fragen zu stellen. Praktisch, wenn man sein Auto nicht bei der Polizei vorzeigen will.',
          options: [
            { label: 'Hast du einen Tipp?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Wenn du essen willst, geh zu Kuestenwurst an die Promenade. Ein Hotdog kostet 15 $ und macht dich wieder munter.',
          options: [
            { label: 'Danke, Herr Öztürk.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'svenja',
    name: 'Svenja Petersen',
    role: 'Hafenarbeiterin',
    district: 'Eisenkai',
    bio: 'Schleppt Container am Hafenkai und läuft abends gern in den Kiez.',
    model: 3,
    tint: 0xfff2d8,
    height: 1.75,
    accent: 0xffb347,
    skin: 0xa96f4a,
    cloth: 0xd98a2b,
    accessory: 'beanie',
    accentColor: 0x2a3f5c,
    block: [10, 10],
    mode: 'walk',
    corner: 0,
    eveningTarget: 'kiez',
    startProgress: 0.65,
    speed: 1.42,
    gift: {
      kind: 'quest',
      title: 'Kleine Aufgabe: Hotdog bei Kuestenwurst',
      detail: 'Geh zur Kuestenwurst an die Promenade und iss einen Hotdog (15 $). Danach bist du hier ein Stammgast.',
    },
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Moin! Ich hab Rücken von den Containern. Hast du eine Minute? Dann erzähl ich dir was.',
          options: [
            { label: 'Wie ist die Arbeit am Hafen?', next: 'story' },
            { label: 'Hast du was gehört?', next: 'rumor' },
            { label: 'Hast du eine Aufgabe für mich?', next: 'hint' },
          ],
        },
        story: {
          text: 'Hart, aber ehrlich. Die Kräne quietschen, die Container stinken nach Salzwasser und abends tut mir alles weh. Dafür ist der Kiez nicht weit.',
          options: [
            { label: 'Was gibt es im Kiez?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Die Kneipe Zum Rostigen Anker am Hafenkai hat immer offen. Aber der Kiez hier in Neon Heights ist abends voller Leute, die mehr reden.',
          options: [
            { label: 'Und die Aufgabe?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Ich wett mit dir: Du traust dich nicht, bei Kuestenwurst einen Hotdog zu essen. Wenn doch, hast du dir den Stammgast-Titel verdient.',
          options: [
            { label: 'Das ist doch leicht!', next: 'gift' },
            { label: 'Lieber nicht.', next: 'start' },
          ],
        },
        gift: {
          text: 'Kuestenwurst steht an der Promenade in Lagunenbucht. Ein Hotdog kostet 15 $. Iss einen, dann hast du die Aufgabe erledigt – und dein Leben wird dabei auch wieder voll.',
          options: [
            { label: 'Abgemacht.', next: 'rumor' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'amira',
    name: 'Dr. Amira Hassan',
    role: 'Ärztin im Neon Medical Center',
    district: 'Neon Heights',
    bio: 'Macht Hausbesuche in der Stadt und bleibt an jeder roten Ampel stehen.',
    model: 1,
    tint: 0xe8f4ff,
    height: 1.7,
    accent: 0x7dd3fc,
    skin: 0xb97a55,
    cloth: 0x2f6f7a,
    accessory: 'none',
    accentColor: 0x1f6f78,
    block: [8, 9],
    mode: 'walk',
    corner: 1,
    waitsAtLights: true,
    startProgress: 0.3,
    speed: 1.48,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Entschuldige, ich bin auf dem Weg zur Klinik. Ist dir etwas passiert? Du siehst ganz munter aus.',
          options: [
            { label: 'Wie ist die Klinik so?', next: 'story' },
            { label: 'Hörst du Gerüchte im Krankenhaus?', next: 'rumor' },
            { label: 'Wie bleibe ich gesund?', next: 'hint' },
          ],
        },
        story: {
          text: 'Im Neon Medical Center in Neon Heights arbeiten wir rund um die Uhr. Die meisten kommen wegen zu schneller Autos, nicht wegen Krankheiten.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Ein Patient hat geschworen, dass an der Werkstatt ein Geheimcode hängt: REPARATUR. Er will ihn aber nur getippt haben, wenn sein Auto kaputt war.',
          options: [
            { label: 'Wie bleibe ich gesund?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Iss etwas Warmes, schlaf genug und trag einen Helm, wenn du zu schnell fährst. Medkits findest du übrigens an der Klinik und in Hinterhöfen.',
          options: [
            { label: 'Danke, Frau Doktor.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'kai',
    name: 'Kai Okafor',
    role: 'Straßenmusiker',
    district: 'Neon Heights',
    bio: 'Spielt abends mit seiner Gitarre am Kiez und kennt jeden Ton der Stadt.',
    model: 3,
    tint: 0xfff0d8,
    height: 1.82,
    accent: 0xb388ff,
    skin: 0x7a4e34,
    cloth: 0x3a8a8a,
    accessory: 'beanie',
    accentColor: 0xb388ff,
    block: [9, 9],
    mode: 'group',
    corner: 2,
    group: 'kiez',
    eveningTarget: 'kiez',
    startProgress: 0,
    speed: 1.28,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Hey, hast du einen Moment? Ich stimme gleich die Gitarre. Die Akustik hier an der Ecke ist großartig.',
          options: [
            { label: 'Spielst du jeden Abend?', next: 'story' },
            { label: 'Was erzählen die Leute so?', next: 'rumor' },
            { label: 'Wo ist heute was los?', next: 'hint' },
          ],
        },
        story: {
          text: 'Fast jeden Abend. Ich spiele drei Akkorde und die Leute werfen Münzen. Manchmal singt Naddy mit, wenn sie Pause hat.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Ein Gast hat mir zugeflüstert, dass die Kneipe am Hafen einen Hintereingang hat. Aber ich glaube, er hatte einfach zu viel Punsch.',
          options: [
            { label: 'Wo ist heute was los?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Abends ist der Kiez hier die erste Adresse. Und für Musik im Radio: Neonwelle 98.6, Hafenloft 87.9 und Stahl & Strom 104.5.',
          options: [
            { label: 'Danke, Kai.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'rosie',
    name: 'Rosa „Rosie“ Delgado',
    role: 'Blumenverkäuferin',
    district: 'Palmenhain',
    bio: 'Verkauft Blumen am Parkrand und kennt jedes Versteck in Palmenhain.',
    model: 2,
    tint: 0xffe8f0,
    height: 1.64,
    accent: 0x6fd36f,
    skin: 0xe0b48f,
    cloth: 0x4f8a5b,
    accessory: 'none',
    accentColor: 0x6fd36f,
    block: [10, 9],
    mode: 'group',
    corner: 3,
    group: 'park',
    startProgress: 0,
    speed: 1.22,
    gift: {
      kind: 'package',
      title: 'Standort-Tipp: Kiezpaket in Palmenhain',
      detail: 'Geh in Palmenhain zur Ecke bei (74, -140). Dort liegt ein Kiezpaket am Gehweg.',
      paketId: 'kiezpaket-09',
    },
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Oh, wie schön, Besuch! Bo und ich quatschen hier immer zwischen den Lieferungen. Suchst du Blumen oder etwas anderes?',
          options: [
            { label: 'Wie kamst du zu Blumen?', next: 'story' },
            { label: 'Hast du ein Gerücht?', next: 'rumor' },
            { label: 'Hast du einen Tipp für mich?', next: 'hint' },
          ],
        },
        story: {
          text: 'Meine Großmutter hatte einen Stand am Marktweg. Ich habe ihn übernommen und verkaufe jetzt Blumen an Leute, die sich gerade gestritten haben.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'In Palmenhain werden Pakete zwischen den Palmen versteckt. Die Kurierfahrer kennen jedes Versteck, sagen aber nichts.',
          options: [
            { label: 'Hast du einen Tipp?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Ich habe heute Morgen ein Paket gesehen, als ich Blumen für den Stand geholt habe. Willst du wissen, wo?',
          options: [
            { label: 'Ja, sag es mir.', next: 'gift' },
            { label: 'Vielleicht später.', next: 'start' },
          ],
        },
        gift: {
          text: 'Es liegt in Palmenhain am Gehweg, etwa bei (74, -140) – nicht weit vom Marktweg. Sieh dich zwischen den Palmen um.',
          options: [
            { label: 'Danke, Rosie.', next: 'rumor' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'milan',
    name: 'Milan Petrovic',
    role: 'Sicherheitsmann',
    district: 'Eisenkai',
    bio: 'Sichert nachts Baustellen und steht tagsüber an der Kreuzung bei der Ampel.',
    model: 0,
    tint: 0xd8e0f0,
    height: 1.86,
    accent: 0xc0c8d4,
    skin: 0xf0c3a0,
    cloth: 0x2f2f34,
    accessory: 'none',
    accentColor: 0x1b1d21,
    block: [9, 10],
    mode: 'crossing',
    corner: 0,
    waitsAtLights: true,
    startProgress: 0.85,
    speed: 1.3,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Bleib kurz stehen. Ich beobachte die Kreuzung hier. Alles ruhig – noch.',
          options: [
            { label: 'Worauf achtest du?', next: 'story' },
            { label: 'Was hast du beobachtet?', next: 'rumor' },
            { label: 'Hast du einen Sicherheitstipp?', next: 'hint' },
          ],
        },
        story: {
          text: 'Ich passe auf Baustellen und Lager auf. Nachts sind die Straßen ruhig, aber die Autos fahren trotzdem wie auf der Rennstrecke.',
          options: [
            { label: 'Und was hast du beobachtet?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Letzte Woche ist jemand mit einem neongrünen Sportwagen durch die Absperrung gebrettert. Die Polizei sucht ihn immer noch.',
          options: [
            { label: 'Hast du einen Tipp?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Wenn du Waffen ziehst, gehen die Leute hier in Deckung. Und wenn ein Auto zu schnell kommt, stell dich nicht mitten auf die Straße.',
          options: [
            { label: 'Danke, Milan.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'fynn',
    name: 'Fynn Nakamura',
    role: 'Neon-Schild-Maler',
    district: 'Lagunenbucht',
    bio: 'Malt Schilder für die Läden in Neon Bay und läuft abends gern zum Kiez.',
    model: 1,
    tint: 0xfff0e0,
    height: 1.73,
    accent: 0x38d9ff,
    skin: 0xf2cdb0,
    cloth: 0x4f8a8a,
    accessory: 'cap',
    accentColor: 0x38d9ff,
    block: [10, 10],
    mode: 'walk',
    corner: 0,
    eveningTarget: 'kiez',
    startProgress: 0.45,
    speed: 1.34,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Schau mal die Schilder da oben – die habe ich gemalt. Findest du Neon Bay schön?',
          options: [
            { label: 'Wie wird man Schildermaler?', next: 'story' },
            { label: 'Hast du ein Gerücht gehört?', next: 'rumor' },
            { label: 'Welche Orte lohnen sich?', next: 'hint' },
          ],
        },
        story: {
          text: 'Angefangen habe ich mit Kreide auf Gehwegen. Heute male ich Schilder für Kalle, das Café und die Kuestenwurst. Nachts leuchten sie am schönsten.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Im Kiez wird abends gefeiert, bis die Lichter flackern. Angeblich treffen sich dort Leute, die Aufträge für Fahrer vergeben.',
          options: [
            { label: 'Welche Orte lohnen sich?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Das Autohaus Neon Bay an der Skyline-Allee hat tolle Wagen. Und die Promenade in Lagunenbucht ist bei Sonnenuntergang am schönsten.',
          options: [
            { label: 'Danke, Fynn.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'frieda',
    name: 'Frieda Mahler',
    role: 'Bäckerin in der Altstadt',
    district: 'Altstadt Kronenviertel',
    bio: 'Steht morgens am Marktplatz und verkauft Brötchen an Handwerker und Pendler.',
    model: 2,
    tint: 0xfff0dc,
    height: 1.66,
    accent: 0xffc76b,
    skin: 0xf0c3a0,
    cloth: 0xd8a24a,
    accessory: 'none',
    accentColor: 0xb07a2a,
    block: [10, 1],
    mode: 'idle',
    corner: 0,
    startProgress: 0,
    speed: 1.2,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Guten Morgen! Ich bin Frieda, meine Backstube steht gleich am Marktplatz. Riechst du die frischen Brötchen?',
          options: [
            { label: 'Wie ist das Leben in der Altstadt?', next: 'story' },
            { label: 'Hast du ein Gerücht gehört?', next: 'rumor' },
            { label: 'Was sollte ich hier sehen?', next: 'hint' },
          ],
        },
        story: {
          text: 'Die Altstadt ist morgens ruhig und abends voll. Die Hochhäuser im Kronenviertel sind neu, die Gassen und der Marktplatz sind alt geblieben.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Im Restaurant Krone & Kelle gegenüber soll die Küche bis Mitternacht offen sein. Angeblich trifft sich dort nachts die halbe Stadt.',
          options: [
            { label: 'Was lohnt sich hier?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Kauf ein Brötchen bei mir, lauf über den Marktplatz und steig auf den Kronenturm. Von oben siehst du die Altstadt, den Ring und den Neon Strip.',
          options: [
            { label: 'Danke, Frieda.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'hendrik',
    name: 'Hendrik Lohmann',
    role: 'Gärtner im Lindenpark',
    district: 'Lindenpark',
    bio: 'Pflegt die Beete am Teich und fegt im Herbst die Wege rund um den Park.',
    model: 0,
    tint: 0xe8f0d8,
    height: 1.8,
    accent: 0xb6e388,
    skin: 0xd9a07a,
    cloth: 0x4f8a5b,
    accessory: 'beanie',
    accentColor: 0x4f7a3a,
    block: [1, 9],
    mode: 'walk',
    corner: 1,
    startProgress: 0.3,
    speed: 1.25,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Hallo! Ich bin Hendrik, ich kümmere mich um den Lindenpark. Der Teich braucht jeden Tag Pflege.',
          options: [
            { label: 'Was machst du hier so?', next: 'story' },
            { label: 'Hast du etwas gehört?', next: 'rumor' },
            { label: 'Wo lohnt sich ein Spaziergang?', next: 'hint' },
          ],
        },
        story: {
          text: 'Morgens gieße ich die Beete, mittags sitze ich am Brunnen. Die Reihenhäuser ringsum sind alle bewohnt, nur die Ecke am Stadion ist laut.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Im Lindenstadion soll bald ein großes Spiel steigen. Bei so viel Andrang stehen angeblich sogar die Straßen am Ring still.',
          options: [
            { label: 'Wo lohnt sich ein Spaziergang?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Geh einmal um den Teich und dann zur Tankstelle Lindenhof an der Ostseite. Dort gibt es Kaffee und den besten Blick auf die Reihenhäuser.',
          options: [
            { label: 'Danke, Hendrik.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
  {
    id: 'vince',
    name: 'Vince Kowal',
    role: 'Türsteher am Casino Neon Bay',
    district: 'Neon Strip',
    bio: 'Steht vor dem Casino, begrüßt Gäste und schaut sich jedes Auto auf der Meile an.',
    model: 3,
    tint: 0xffe0f0,
    height: 1.86,
    accent: 0xff5fd2,
    skin: 0xb97a55,
    cloth: 0x2f1f3a,
    accessory: 'none',
    accentColor: 0xffd23f,
    block: [18, 8],
    mode: 'idle',
    corner: 0,
    startProgress: 0,
    speed: 1.2,
    dialogue: {
      start: 'start',
      nodes: {
        start: {
          text: 'Abend! Ich bin Vince vom Casino Neon Bay. Drinnen leuchtet es heller als draußen, willst du rein?',
          options: [
            { label: 'Was geht hier abends ab?', next: 'story' },
            { label: 'Hast du ein Gerücht gehört?', next: 'rumor' },
            { label: 'Was sollte ich auf dem Strip sehen?', next: 'hint' },
          ],
        },
        story: {
          text: 'Der Neon Strip lebt nachts. Erst kommen die Gäste ins Kino, dann ins Casino, und gegen Mitternacht stehen alle unterm Riesenrad.',
          options: [
            { label: 'Und die Gerüchte?', next: 'rumor' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        rumor: {
          text: 'Angeblich fährt nachts ein schneller Wagen ohne Licht über die Neon-Strip-Allee. Die Polizei von der Altstadt schaut schon genauer hin.',
          options: [
            { label: 'Was sollte ich sehen?', next: 'hint' },
            { label: 'Zurück zum Anfang.', next: 'start' },
          ],
        },
        hint: {
          text: 'Schau im Lichtspielhaus vorbei und fahr danach mit dem Auto die Neon-Strip-Allee hinauf bis zum Riesenrad. Nachts ist das die beste Strecke der Stadt.',
          options: [
            { label: 'Danke, Vince.', next: 'story' },
            { label: 'Bis später.', next: 'start' },
          ],
        },
      },
    },
  },
];

export const NPCS_BY_ID: Readonly<Record<string, NpcDef>> = Object.fromEntries(
  NPCS.map((npc) => [npc.id, npc]),
);

const NPC_IDS: ReadonlySet<string> = new Set(NPCS.map((npc) => npc.id));

export function getNpcById(id: string): NpcDef | null {
  return NPCS_BY_ID[id] ?? null;
}

export function isKnownNpcId(id: unknown): id is string {
  return typeof id === 'string' && NPC_IDS.has(id);
}
