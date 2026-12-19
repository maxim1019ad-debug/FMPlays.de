import type {
  LandChaseDef,
  LandCollectPoint,
  LandDecisionStepDef,
  LandMissionDef,
  LandMissionId,
  LandStepCheckpoint,
  LandStepDef,
  LandTravelMode,
} from './landStoryTypes';

/**
 * Nebenstory „Landluft“ – 8 Missionen rund um Kiefernbrunn (Start am Bauernhof
 * bei Hannes Brandl). Lose aneinander gereiht, unabhängig von der Hauptstory.
 * Alle Koordinaten liegen in der Landregion (x −1500..−800, z −800..800).
 */

export const LAND_CONTACT = {
  id: 'hannes',
  name: 'Hannes Brandl',
  role: 'Bauernhof Kiefernbrunn',
  info: 'Bauer am Hof bei Kiefernbrunn. Gibt dir die Nebenstory „Landluft“ mit acht Aufträgen rund um Dorf, See, Wald und Küste.',
} as const;

export const LAND_STORY_START = { x: -1006, z: -644, yaw: 0, radius: 8, label: 'Bauernhof Kiefernbrunn' } as const;

function reach(x: number, z: number, radius: number, label: string, hint: string, mode: LandTravelMode = 'any'): LandStepDef {
  return { kind: 'reach', x, z, radius, label, hint, mode };
}

function interact(
  x: number,
  z: number,
  radius: number,
  holdSec: number,
  label: string,
  hint: string,
  mode: LandTravelMode = 'any',
): LandStepDef {
  return { kind: 'interact', x, z, radius, holdSec, label, hint, mode };
}

function collect(
  points: readonly LandCollectPoint[],
  label: string,
  hint: string,
  timeLimitSec: number,
  mode: LandTravelMode,
): LandStepDef {
  return { kind: 'collect', points, label, hint, timeLimitSec, mode };
}

function shoot(x: number, z: number, radius: number, enemies: number, waveSize: number, label: string, hint: string): LandStepDef {
  return { kind: 'shoot', x, z, radius, enemies, waveSize, label, hint, mode: 'foot' };
}

function race(
  label: string,
  hint: string,
  timeLimitSec: number,
  checkpoints: readonly LandStepCheckpoint[],
  mode: LandTravelMode = 'car',
): LandStepDef {
  return { kind: 'race', label, hint, mode, timeLimitSec, checkpoints };
}

function chase(mode: LandTravelMode, label: string, hint: string, def: LandChaseDef): LandStepDef {
  return { kind: 'chase', mode, label, hint, chase: def };
}

function escape(x: number, z: number, radius: number, mode: LandTravelMode, heat: number, label: string, hint: string): LandStepDef {
  return { kind: 'escape', x, z, radius, mode, heat, label, hint };
}

function decision(key: string, prompt: string, options: LandDecisionStepDef['options']): LandStepDef {
  return { kind: 'decision', label: 'Entscheidung', hint: prompt, decision: { key, prompt, options } };
}

export const LAND_MISSION_DEFS: Readonly<Record<LandMissionId, LandMissionDef>> = {
  'land-ernte': {
    id: 'land-ernte',
    order: 0,
    contactId: LAND_CONTACT.id,
    contactName: LAND_CONTACT.name,
    title: 'Ernte auf dem Hof',
    tagline: 'Mit dem Traktor übers Feld zum Hofladen',
    dialog: [
      'Moin! Ich bin Hannes vom Hof hier in Kiefernbrunn.',
      'Der Traktor steht startklar, aber die Ernte muss vor dem Regen zum Hofladen.',
      'Fahr über die Felder und liefer die Ladung an der Scheune ab. Die Uhr läuft!',
    ],
    briefing: 'Fahr mit dem Traktor über die Felder und bring die Ernte zum Hofladen – bevor die Zeit abläuft.',
    start: LAND_STORY_START,
    spawnVehicleSpecId: 'traktor',
    steps: [
      race(
        'Erntefahrt',
        'Fahr mit dem Traktor durch alle Feldpunkte bis zum Hofladen.',
        115,
        [
          { x: -930, z: -410, radius: 13, label: 'Weizenfeld' },
          { x: -920, z: -250, radius: 13, label: 'Feldrain' },
          { x: -1000, z: -380, radius: 13, label: 'Feldweg' },
          { x: -992, z: -656, radius: 12, label: 'Hofladen' },
        ],
        'car',
      ),
    ],
    timeLimitSec: 200,
    reward: { cash: 700 },
    poi: 'Bauernhof / Weizenfeld / Hofladen',
  },
  'land-schmuggler': {
    id: 'land-schmuggler',
    order: 1,
    contactId: LAND_CONTACT.id,
    contactName: LAND_CONTACT.name,
    title: 'Schmuggler am Kiefernsee',
    tagline: 'Kiste am Steg sichern, Pickup verfolgen, beim Hofladen abliefern',
    dialog: [
      'Am Kiefernsee hat nachts jemand Kisten am Steg abgeladen.',
      'Der Pickup ist mir eben entwischt – der fährt über die Feldwege Richtung Hof.',
      'Sicher die Kiste am Steg, bleib am Pickup dran und bring die Ware zum Hofladen.',
    ],
    briefing: 'Sichere die Kiste am Steg, verfolge den Schmuggler-Pickup über die Landstraßen und liefere beim Hofladen ab.',
    start: LAND_STORY_START,
    spawnVehicleSpecId: 'pickup90',
    steps: [
      reach(-1250, -308, 9, 'Steg am Kiefernsee', 'Fahr zum Steg am Kiefernsee und steig aus.', 'any'),
      interact(-1250, -296, 7, 2, 'Kiste am Steg', 'Sichere die Schmuggler-Kiste am Steg (2 s).', 'any'),
      chase('car', 'Schmuggler-Pickup verfolgen', 'Schnapp dir den Pickup und bleib am Schmuggler dran – nicht weiter als 42 m weg.', {
        x: -1240,
        z: -345,
        yaw: 0,
        routeFromX: -1240,
        routeFromZ: -345,
        destX: -1000,
        destZ: -648,
        speed: 10.5,
        specId: 'pickup90',
        color: 0xc23b2e,
        leashDist: 42,
        farGraceSec: 6,
        finishRadius: 12,
        finishHoldSec: 2,
      }),
      interact(-992, -672, 9, 2, 'Lieferung am Hofladen', 'Trag die Kiste zum Hofladen (2 s).', 'any'),
    ],
    timeLimitSec: 210,
    reward: { cash: 900 },
    poi: 'Kiefernsee / Hofladen',
  },
  'land-feldbrand': {
    id: 'land-feldbrand',
    order: 2,
    contactId: LAND_CONTACT.id,
    contactName: LAND_CONTACT.name,
    title: 'Feldbrand',
    tagline: 'Feuerstellen löschen und Anwohner evakuieren',
    dialog: [
      'Feuer im Weizenfeld! Der Wind dreht gleich.',
      'Lösch die Brandherde mit dem Feuerlöscher, bevor das Feld lichterloh brennt.',
      'Und schick die Leute am Dorfplatz in Sicherheit. Beeil dich!',
    ],
    briefing: 'Lösch die Feuerstellen im Weizenfeld, bevor die Zeit abläuft, und evakuiere die Anwohner am Dorfplatz.',
    start: LAND_STORY_START,
    spawnVehicleSpecId: null,
    steps: [
      reach(-915, -405, 14, 'Brandfeld', 'Lauf zum Weizenfeld – es brennt!', 'any'),
      collect(
        [
          { x: -935, z: -410, radius: 4, holdSec: 1.2, label: 'Feuerstelle West' },
          { x: -905, z: -385, radius: 4, holdSec: 1.2, label: 'Feuerstelle Mitte' },
          { x: -890, z: -350, radius: 4, holdSec: 1.2, label: 'Feuerstelle Ost' },
          { x: -930, z: -340, radius: 4, holdSec: 1.2, label: 'Feuerstelle Süd' },
        ],
        'Feuer löschen',
        'Lösch jede Feuerstelle – bleib kurz am Brandherd stehen.',
        70,
        'any',
      ),
      reach(-1108, -462, 12, 'Evakuierung Dorfplatz', 'Bring die Anwohner am Dorfplatz in Sicherheit.', 'any'),
    ],
    timeLimitSec: 150,
    reward: { cash: 650 },
    poi: 'Weizenfeld / Dorfplatz',
  },
  'land-vieh': {
    id: 'land-vieh',
    order: 3,
    contactId: LAND_CONTACT.id,
    contactName: LAND_CONTACT.name,
    title: 'Vieh entlaufen',
    tagline: 'Kühe und Schafe zurück auf die Weide treiben',
    dialog: [
      'Mist! Der Zaun an der Seewiese ist aufgegangen.',
      'Die Schafe und eine Kuh sind ausgebüxt und treiben am See herum.',
      'Treibe sie alle wieder ein und flick den Zaun. Zur Not mit dem Pickup.',
    ],
    briefing: 'Treibe die entlaufenen Tiere an der Seewiese ein – jedes Tier zählt – und repariere den Zaun.',
    start: LAND_STORY_START,
    spawnVehicleSpecId: null,
    steps: [
      collect(
        [
          { x: -1198, z: -412, radius: 5, holdSec: 0, label: 'Schaf 1' },
          { x: -1212, z: -398, radius: 5, holdSec: 0, label: 'Schaf 2' },
          { x: -1184, z: -388, radius: 5, holdSec: 0, label: 'Schaf 3' },
          { x: -1210, z: -378, radius: 5, holdSec: 0, label: 'Schaf 4' },
        ],
        'Tiere eintreiben',
        'Geh zu jedem Tier auf der Seewiese und treib es zurück zur Weide.',
        75,
        'any',
      ),
      interact(-1188, -420, 7, 2, 'Zaun flicken', 'Repariere das Zaunstück am Weiderand (2 s).', 'any'),
    ],
    timeLimitSec: 150,
    reward: { cash: 600 },
    poi: 'Seewiese',
  },
  'land-wilderer': {
    id: 'land-wilderer',
    order: 4,
    contactId: LAND_CONTACT.id,
    contactName: LAND_CONTACT.name,
    title: 'Wilderer im Wald',
    tagline: 'Schleichen, Beweis sichern, überreden oder festnehmen',
    dialog: [
      'Im Westwald treibt eine Bande Wilderer ihr Unwesen.',
      'Sie haben Fallen gestellt und schon zwei Rehe geschossen.',
      'Schleich hin, sichere ein Beweisstück und stell sie zur Rede – oder nimm sie fest.',
    ],
    briefing: 'Schleich zum Waldrand West, sichere das Beweisstück und entscheide, ob du die Wilderer überredest oder festnimmst.',
    start: LAND_STORY_START,
    spawnVehicleSpecId: null,
    steps: [
      reach(-1382, -470, 12, 'Waldrand West', 'Schleich zum Waldrand und finde die Wilderer.', 'any'),
      interact(-1390, -470, 7, 2.5, 'Beweisstück', 'Sichere das Beweisstück im Unterholz (2,5 s).', 'foot'),
      decision('wilderer', 'Die Wilderer haben dich entdeckt. Wie gehst du vor?', [
        {
          id: 'ueberreden',
          label: 'Überreden',
          hint: 'Ruhig bleiben und reden – vielleicht geben sie auf.',
          consequence: 'Du redest auf sie ein. Zwei legen die Gewehre weg und verschwinden.',
          nextStep: 4,
        },
        {
          id: 'festnehmen',
          label: 'Festnehmen',
          hint: 'Sie wollen nicht reden. Wehr dich.',
          consequence: 'Sie greifen an. Wehr dich, bis sie aufgeben.',
        },
      ]),
      shoot(-1388, -470, 26, 3, 3, 'Kampf im Wald', 'Wehr dich gegen die Wilderer.'),
      interact(-996, -656, 9, 2, 'Beweis abgeben', 'Bring das Beweisstück zu Hannes auf den Hof (2 s).', 'any'),
    ],
    timeLimitSec: 190,
    reward: { cash: 800 },
    poi: 'Westwald / Bauernhof',
  },
  'land-kutter': {
    id: 'land-kutter',
    order: 5,
    contactId: LAND_CONTACT.id,
    contactName: LAND_CONTACT.name,
    title: 'Sturm an der Klippenküste',
    tagline: 'Gestrandeten Schmuggler-Kutter bergen, bevor der Sturm kommt',
    dialog: [
      'Ein Schmuggler-Kutter ist an der Klippenküste aufgelaufen.',
      'Der Wetterfunk warnt vor einem Sturm – in einer Minute ist die Fracht weg.',
      'Fahr runter, berg die Kisten vom Strand und bring sie in Sicherheit.',
    ],
    briefing: 'Fahr zur Klippenküste, berg die Fracht vom gestrandeten Kutter, bevor der Sturm sie fortreißt, und bring dich in Sicherheit.',
    start: LAND_STORY_START,
    spawnVehicleSpecId: 'pickup90',
    steps: [
      reach(-1318, 634, 14, 'Parkplatz Klippenküste', 'Fahr zur Klippenküste – ein Sturm zieht auf!', 'any'),
      collect(
        [
          { x: -1302, z: 662, radius: 5, holdSec: 2.2, label: 'Fracht am Bug' },
          { x: -1338, z: 668, radius: 5, holdSec: 2.2, label: 'Fracht am Heck' },
        ],
        'Fracht bergen',
        'Berg die Fracht vom gestrandeten Kutter, bevor der Sturm sie fortreißt.',
        55,
        'foot',
      ),
      reach(-1318, 634, 12, 'Rückweg zum Pickup', 'Bring dich und die Bergung in Sicherheit.', 'any'),
    ],
    timeLimitSec: 210,
    reward: { cash: 1000 },
    poi: 'Klippenküste',
  },
  'land-verfolgung': {
    id: 'land-verfolgung',
    order: 6,
    contactId: LAND_CONTACT.id,
    contactName: LAND_CONTACT.name,
    title: 'Verfolgungsjagd auf der Landstraße',
    tagline: 'Mit dem Pickup über die Landstraßen zur Raststätte',
    dialog: [
      'Die Schmuggler sind wieder da – und diesmal fliehen sie über die Landstraße.',
      'Nimm den Pickup und bleib dran. Die Polizei ist schon alarmiert.',
      'Schüttle die Fahndung ab und park an der Raststätte.',
    ],
    briefing: 'Jag den Schmuggler-Pickup über die Landstraßen durch alle Checkpoints und entkomme zur Raststätte.',
    start: LAND_STORY_START,
    spawnVehicleSpecId: 'pickup90',
    steps: [
      {
        ...race(
          'Verfolgungsjagd',
          'Fahr durch alle Checkpoints auf den Landstraßen, bevor die Zeit abläuft.',
          100,
          [
            { x: -1120, z: -470, radius: 13, label: 'Dorfstraße' },
            { x: -1240, z: -360, radius: 13, label: 'Seestraße' },
            { x: -1300, z: -200, radius: 13, label: 'Klippenstraße' },
            { x: -1280, z: 160, radius: 13, label: 'Kreuzung Küstenstraße' },
            { x: -1140, z: 160, radius: 13, label: 'Küstenstraße' },
            { x: -1000, z: 160, radius: 13, label: 'Waldstraße' },
            { x: -800, z: 160, radius: 13, label: 'Stadtrand' },
          ],
          'car',
        ),
        heat: 30,
      },
      escape(-938, -580, 14, 'car', 20, 'Flucht zur Raststätte', 'Schüttle die Fahndung ab und park an der Raststätte.'),
    ],
    timeLimitSec: 180,
    reward: { cash: 1200 },
    poi: 'Landstraßen / Raststätte',
  },
  'land-finale': {
    id: 'land-finale',
    order: 7,
    contactId: LAND_CONTACT.id,
    contactName: LAND_CONTACT.name,
    title: 'Showdown am Aussichtspunkt',
    tagline: 'Die Schmugglerbande stellen – und entscheiden, was mit der Beute passiert',
    dialog: [
      'Wir haben sie! Die Schmugglerbande versteckt sich oben am Aussichtspunkt.',
      'Steig den Hügel hinauf und stell sie zur Rede.',
      'Was danach mit der Beute passiert, liegt bei dir. Dann komm zurück auf den Hof!',
    ],
    briefing: 'Steig zum Aussichtspunkt, stelle die Schmugglerbande und entscheide, ob du sie verpfeifst oder die Beute selbst einsackst.',
    start: LAND_STORY_START,
    spawnVehicleSpecId: null,
    steps: [
      reach(-1125, -742, 13, 'Aussichtspunkt', 'Steig zum Aussichtspunkt über dem Dorf hinauf.', 'any'),
      decision('landfinale', 'Die Schmugglerbande ist geschlagen. Was machst du mit ihr und der Beute?', [
        {
          id: 'verpfeifen',
          label: 'Verpfeifen',
          hint: 'Ruf die Polizei und übergib die Bande. Hannes bekommt seine Ware zurück.',
          consequence: 'Du rufst die Polizei. Die Bande wandert ins Gefängnis.',
          bonusCash: 0,
        },
        {
          id: 'einsacken',
          label: 'Selbst einsacken',
          hint: 'Nimm das Schmuggelgeld und schweig.',
          consequence: 'Du steckst das Geld ein. Hannes ahnt nichts – vorerst.',
          bonusCash: 1000,
        },
      ]),
      reach(-1006, -644, 10, 'Bauernhof Kiefernbrunn', 'Kehr auf den Hof zurück und stoß mit Hannes an.', 'any'),
    ],
    timeLimitSec: 190,
    reward: {
      cash: 2500,
      vehicles: [
        { specId: 'pickup90', name: 'Pickup „Grimm“' },
        { specId: 'traktor', name: 'Hof-Traktor' },
      ],
    },
    poi: 'Aussichtspunkt / Bauernhof',
  },
};

export const LAND_MISSION_ORDER: readonly LandMissionId[] = [
  'land-ernte',
  'land-schmuggler',
  'land-feldbrand',
  'land-vieh',
  'land-wilderer',
  'land-kutter',
  'land-verfolgung',
  'land-finale',
];

const LAND_MISSION_IDS = new Set<string>(LAND_MISSION_ORDER);

export function isLandMissionId(value: unknown): value is LandMissionId {
  return typeof value === 'string' && LAND_MISSION_IDS.has(value);
}

/** Nächste Mission nach `id` (oder null am Ende). */
export function nextLandMissionId(id: LandMissionId): LandMissionId | null {
  const index = LAND_MISSION_ORDER.indexOf(id);
  if (index < 0 || index + 1 >= LAND_MISSION_ORDER.length) return null;
  return LAND_MISSION_ORDER[index + 1]!;
}

/** Zielposition eines Schritts (ohne Verfolgungs-Zielwagen / Sammelpunkte). */
export function getLandStepPoint(step: LandStepDef): { x: number; z: number; label: string } | null {
  if (step.kind === 'chase') {
    if (!step.chase) return null;
    return { x: step.chase.destX, z: step.chase.destZ, label: step.label };
  }
  if (step.kind === 'race') {
    const last = step.checkpoints?.[step.checkpoints.length - 1];
    return last ? { x: last.x, z: last.z, label: step.label } : null;
  }
  if (step.kind === 'collect') {
    const first = step.points?.[0];
    return first ? { x: first.x, z: first.z, label: first.label } : null;
  }
  if (typeof step.x === 'number' && typeof step.z === 'number') {
    return { x: step.x, z: step.z, label: step.label };
  }
  return null;
}
