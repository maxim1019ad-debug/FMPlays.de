/**
 * Kurze Straßengespräche mit Fußgängern (rein rechnerisch, ohne Three/DOM, testbar):
 * - Begrüßung und Antworten passend zu Stadtteil und Tageszeit.
 * - Ein paar Leute geben Tipps zu Orten in der Stadt.
 * - Manche kennen Gerüchte über den Hehler oder über Rennen.
 * Keine Abhängigkeit vom Spielstand.
 */

import { DISTRICTS, districtAt, type DistrictId } from '../world/cityPlan';
import { PED_LOOKS } from './trafficTypes';
import { dayPhaseFor, type DayPhase, type PedGroupKind } from './pedestrianLife';
import type { NpcDialogueNode, NpcSpeaker } from '../npc/npcData';

export interface StreetTalkContext {
  pedId: string;
  x: number;
  z: number;
  hours: number;
  kind: PedGroupKind;
  drunk: boolean;
  lookIndex: number;
}

export interface StreetTalkResult {
  speaker: NpcSpeaker;
  nodes: Record<string, NpcDialogueNode>;
  start: 'start';
  hasTip: boolean;
  knowsRumor: boolean;
  rumorKind: 'fence' | 'race';
}

const FIRST_NAMES = [
  'Mia', 'Jonas', 'Lena', 'Finn', 'Emma', 'Lukas', 'Sofia', 'Noah', 'Lea', 'Ben',
  'Hannah', 'Paul', 'Clara', 'Felix', 'Nora', 'Tim', 'Ida', 'Oskar', 'Maja', 'Emil',
];

const ROLE_BY_KIND: Record<PedGroupKind, string> = {
  single: 'Fußgänger:in',
  couple: 'Paar',
  friends: 'Freunde',
  family: 'Familie',
  dog: 'Hundemensch',
  jogger: 'Jogger:in',
  cyclist: 'Radfahrer:in',
};

const ACTIVITY_LABEL: Record<DayPhase, string> = {
  morning: 'auf dem Weg zur Arbeit',
  midday: 'in der Mittagspause',
  evening: 'im Feierabend',
  night: 'noch unterwegs',
};

const GREETINGS: Record<DayPhase, readonly string[]> = {
  morning: ['Morgen! Ich muss gleich zur Arbeit.', 'Guten Morgen! Früh unterwegs, was?', 'Morgen – die Stadt wacht gerade auf.'],
  midday: ['Mahlzeit! Ich hol mir gleich was vom Imbiss.', 'Hallo! Kurze Mittagspause, Kaffee steht an.', 'Tag! Zeit für eine Pause im Café.'],
  evening: ['Feierabend! Gleich noch auf ein Bier in die Kneipe?', 'Guten Abend! Ich geh noch eine Runde in den Park.', 'Abend! Endlich Feierabend.'],
  night: ['Hicks … bist du auch noch wach?', 'Na, Nachtschwärmer! Die nächste Kneipe ist nicht weit.', 'Prost … ich mein, hallo!'],
};

const SMALLTALK: Record<DayPhase, readonly string[]> = {
  morning: ['Läuft. Die Arbeit ruft, aber erst mal Kaffee.', 'Ganz gut, nur die Straßen sind morgens voll.', 'Passt schon. Bus kommt gleich, hoffe ich.'],
  midday: ['Gut! Der Imbiss um die Ecke ist heute richtig gut.', 'Läuft. Nach dem Essen wird es ruhiger.', 'Nicht schlecht. Die Sonne tut gut.'],
  evening: ['Super, endlich frei! Die Kneipe wartet schon.', 'Ganz gut. Der Park ist abends richtig schön.', 'Läuft. Noch ein bisschen durch die Straßen ziehen.'],
  night: ['Alles dreht sich ein bisschen … aber sonst gut.', 'Hicks … der Abend war lang, der ist noch nicht vorbei.', 'Ganz gut. Die Nacht ist jung!'],
};

const TIPS_BY_DISTRICT: Readonly<Record<DistrictId, Partial<Record<DayPhase, string>>>> = {
  industrie: {
    morning: 'Frühschicht im Industriegebiet Ost – die Fabrikhalle läuft seit sechs Uhr.',
    midday: 'Am Containerhof wird wieder umgeladen, die Kräne drehen den ganzen Tag.',
    evening: 'Schichtwechsel am Industriegebiet: Jetzt strömen die Arbeiter zur U2 Industrie Ost.',
    night: 'Nachts ist es ruhig im Industriegebiet – nur die Wachen sind in den Hallen unterwegs.',
  },
  downtown: {
    morning: 'In Neon Heights gibt es morgens an jeder Ecke einen Kaffeestand – und die Werkstatt im Süden hat früh offen.',
    midday: 'Mittags lohnt sich der Imbiss am Kronenmarkt, da bekommst du schnell etwas Warmes.',
    evening: 'Abends würde ich im Neon Strip vorbeischauen, da ist immer was los.',
    night: 'Nachts: Imbiss in der Altstadt, danach Taxi oder U-Bahn.',
  },
  residential: {
    morning: 'Der Bäcker an der Palmenallee hat morgens frische Brötchen.',
    midday: 'Ein Café findest du am Marktweg – ruhig und günstig.',
    evening: 'Der Lindenpark ist abends schön für eine Runde.',
    night: 'Nachts ist hier kaum noch was offen – fahr lieber Richtung Zentrum.',
  },
  industrial: {
    morning: 'Am Eisenkai fahren früh die Busse im Takt, die Werft macht früh auf.',
    midday: 'Mittags gibt es am Hafenkai einen guten Imbiss für die Arbeiter.',
    evening: 'Abends lohnt sich die Kneipe „Zum Rostigen Anker“ in der Altstadt.',
    night: 'Nachts stehen am Kai oft ein paar Leute und schauen aufs Wasser.',
  },
  beach: {
    morning: 'An der Lagunenbucht ist morgens der Strand noch leer – perfekt für einen Spaziergang.',
    midday: 'Der Imbiss an der Lagunenbucht ist mittags super, direkt an der Promenade.',
    evening: 'Abends auf der Promenade entlang, dann Kneipe in der Altstadt.',
    night: 'Nachts ist die Promenade schön beleuchtet – bleib in Ufernähe.',
  },
  altstadt: {
    morning: 'Im Kronenviertel gibt es morgens Märkte und gute Bäckereien.',
    midday: 'Imbiss am Kronenmarkt oder Café in der Altstadt – beides lohnt sich.',
    evening: 'Die Kneipe „Zum Rostigen Anker“ ist abends immer gut besucht.',
    night: 'Im Neon Bowl in der Altstadt geht es auch nachts rund.',
  },
  wohnpark: {
    morning: 'Im Lindenpark joggen morgens viele – die Wege sind frei.',
    midday: 'Ein Café gibt es an der Westseite des Parks.',
    evening: 'Abends in den Lindenpark oder auf ein Getränk in die Altstadt.',
    night: 'Nachts lieber Richtung U2-Station – die fährt lange.',
  },
  neonstrip: {
    morning: 'Am Neon Strip ist morgens alles noch still, das öffnet erst gegen Abend.',
    midday: 'Mittags gibt es hier ein paar Imbisse zwischen den Casinos.',
    evening: 'Abends ist der Neon Strip der beste Ort für Kneipen und Kino.',
    night: 'Nachts: Casino, Kino, Riesenrad – guck dich um!',
  },
  land: {
    morning: 'Im Landkreis Kiefernbrunn ist morgens der Bauernhof aktiv.',
    midday: 'Mittags gibt es im Dorf eine kleine Gaststätte.',
    evening: 'Abends ist am Kiefernsee schön für einen Spaziergang.',
    night: 'Nachts ist auf dem Land kaum was los – Vorsicht auf den Straßen.',
  },
};

const FENCE_RUMORS: readonly string[] = [
  'Gerücht: Der Hehler am Hafenkai kauft alles, was nicht niet- und nagelfest ist – aber nur bei Nacht.',
  'Man munkelt, der Hehler im Eisenkai versteckt seine Ware in einem Container.',
  'Hörte, der Hehler zahlt für gestohlene Autos deutlich mehr als die Werkstatt.',
];

const RACE_RUMORS: readonly string[] = [
  'Gerücht: Auf der Neon Strip treffen sich nachts ein paar Rennfahrer zu illegalen Rennen.',
  'In der Altstadt erzählen sie von Straßenrennen bis in die Berge – Einsatz ist echtes Geld.',
  'Ich hab gehört, die Renn-Szene trifft sich irgendwo am Stadtrand, wenn es dunkel ist.',
];

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick<T>(list: readonly T[], hash: number, salt: number): T {
  return list[(hash + salt * 2654435761) % list.length]!;
}

function districtOf(x: number, z: number): DistrictId {
  return districtAt(x, z);
}

function optionNode(text: string, includeReturn: boolean): NpcDialogueNode {
  return {
    text,
    options: includeReturn
      ? [
          { label: 'Noch etwas fragen', next: 'start' },
          { label: 'Bis dann!', next: 'bye' },
        ]
      : [],
  };
}

/** Baut Sprecher infos + Dialogknoten für ein Straßengespräch. */
export function buildStreetTalk(ctx: StreetTalkContext): StreetTalkResult {
  const phase = dayPhaseFor(ctx.hours);
  const districtId = districtOf(ctx.x, ctx.z);
  const district = DISTRICTS[districtId];
  const hash = hashString(`${ctx.pedId}|${Math.floor(ctx.x)}|${Math.floor(ctx.z)}`);
  const name = pick(FIRST_NAMES, hash, 1);
  const look = PED_LOOKS[((ctx.lookIndex % PED_LOOKS.length) + PED_LOOKS.length) % PED_LOOKS.length]!;
  const hasTip = hash % 3 === 0;
  const knowsRumor = hash % 4 === 1;
  const rumorKind: 'fence' | 'race' = hash % 8 === 1 ? 'fence' : 'race';
  const drunk = ctx.drunk;
  const role = drunk ? `${ROLE_BY_KIND[ctx.kind]} · angeheitert` : `${ROLE_BY_KIND[ctx.kind]} · ${ACTIVITY_LABEL[phase]}`;
  const accentColor = parseInt(district.accent.replace('#', ''), 16);
  const greeting = pick(GREETINGS[phase], hash, 2);
  const options: Array<{ label: string; next: string }> = [
    { label: 'Wie läuft der Tag?', next: 'smalltalk' },
  ];
  if (hasTip) options.push({ label: `Tipp für ${district.name}?`, next: 'tip' });
  if (knowsRumor) options.push({ label: 'Hast du was gehört?', next: 'rumor' });
  options.push({ label: 'Bis dann!', next: 'bye' });

  const nodes: Record<string, NpcDialogueNode> = {
    start: { text: greeting, options },
    smalltalk: optionNode(pick(SMALLTALK[phase], hash, 3), true),
    bye: {
      text: phase === 'night' ? 'Hicks … mach dir einen schönen Abend.' : 'Dir auch einen schönen Tag!',
      options: [],
    },
  };
  if (hasTip) {
    const tip = TIPS_BY_DISTRICT[districtId][phase] ?? TIPS_BY_DISTRICT[districtId].midday ?? 'Frag am besten die Leute hier in der Nähe.';
    nodes.tip = optionNode(tip, true);
  }
  if (knowsRumor) {
    const rumor = rumorKind === 'fence' ? pick(FENCE_RUMORS, hash, 4) : pick(RACE_RUMORS, hash, 5);
    nodes.rumor = optionNode(rumor, true);
  }
  const speaker: NpcSpeaker = {
    id: `street-${ctx.pedId}`,
    name,
    role,
    district: district.name,
    accent: accentColor,
    skin: look.skin,
    cloth: look.top,
    accentColor: look.hair,
    dialogue: { start: 'start', nodes },
  };
  return { speaker, nodes, start: 'start', hasTip, knowsRumor, rumorKind };
}

/** Sprecherdaten nur für den Reden-Knopf (ohne Dialogknoten). */
export function makeStreetSpeaker(ctx: StreetTalkContext): NpcSpeaker {
  return buildStreetTalk(ctx).speaker;
}
