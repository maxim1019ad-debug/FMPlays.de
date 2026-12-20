import type {
  StoryChaseDef,
  StoryDecisionStepDef,
  StoryMissionDef,
  StoryMissionId,
  StoryRewardWeaponId,
  StoryStepCheckpoint,
  StoryStepDef,
  StoryTravelMode,
} from './storyMissionTypes';

/**
 * Story-Missionen für Kapitel 4–12 (28 Missionen, 6/6/5 + 3/2 + 2 + 3/1).
 * Schauplätze: Altstadt Kronenviertel, Neon Strip, Lindenpark, Kronenturm, Lagune,
 * Hafenkai, Polizeiwache Altstadt, Eisenkai und Industriegebiet Ost.
 */

function reach(x: number, z: number, radius: number, label: string, hint: string, mode: StoryTravelMode = 'foot'): StoryStepDef {
  return { kind: 'reach', x, z, radius, label, hint, mode };
}

function stealth(x: number, z: number, radius: number, label: string, hint: string, mode: StoryTravelMode = 'foot'): StoryStepDef {
  return { kind: 'stealth', x, z, radius, label, hint, mode, maxWanted: 0 };
}

function interact(x: number, z: number, radius: number, holdSec: number, label: string, hint: string, mode: StoryTravelMode = 'foot'): StoryStepDef {
  return { kind: 'interact', x, z, radius, holdSec, label, hint, mode };
}

function shoot(x: number, z: number, radius: number, enemies: number, waveSize: number, label: string, hint: string): StoryStepDef {
  return { kind: 'shoot', x, z, radius, enemies, waveSize, label, hint, mode: 'foot' };
}

function race(
  label: string,
  hint: string,
  timeLimitSec: number,
  checkpoints: readonly StoryStepCheckpoint[],
  mode: StoryTravelMode = 'car',
): StoryStepDef {
  return { kind: 'race', label, hint, mode, timeLimitSec, checkpoints };
}

function chase(mode: StoryTravelMode, label: string, hint: string, def: StoryChaseDef): StoryStepDef {
  return { kind: 'chase', mode, label, hint, chase: def };
}

function escape(x: number, z: number, radius: number, mode: StoryTravelMode, heat: number, label: string, hint: string): StoryStepDef {
  return { kind: 'escape', x, z, radius, mode, heat, label, hint };
}

function decision(key: string, prompt: string, options: StoryDecisionStepDef['options']): StoryStepDef {
  return { kind: 'decision', label: 'Entscheidung', hint: prompt, decision: { key, prompt, options } };
}

function reward(cash: number, extra: Partial<{ vehicleSpecId: string; vehicleName: string; weaponId: StoryRewardWeaponId; weaponName: string }> = {}) {
  return { cash, ...extra };
}

export const STORY_MISSION_DEFS: Readonly<Record<StoryMissionId, StoryMissionDef>> = {
  /* ------------------------------------------------------------------ Kapitel 4 – Altstadt */

  'ch4-fluesterpost': {
    id: 'ch4-fluesterpost',
    chapter: 4,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Flüsterpost',
    tagline: 'Ein Zeuge, eine Notiz, eine lange Nacht',
    briefing:
      'Am Marktplatz Altstadt kursiert ein Gerücht über einen Mord. Hör dich um, triff den Zeugen im Restaurant Krone & Kelle und bring die Notiz zur Polizeiwache Altstadt – unauffällig.',
    start: { x: -80, z: -640, yaw: Math.PI / 2, radius: 7, label: 'Marktplatz Altstadt' },
    spawnVehicleSpecId: null,
    steps: [
      reach(-40, -680, 10, 'Marktplatz', 'Geh auf den Marktplatz und hör dich um.'),
      stealth(-169.2, -680, 6, 'Zeuge im Krone & Kelle', 'Schleich zum Restaurant und sprich mit dem Zeugen, ohne Aufsehen zu erregen.'),
      reach(169.2, -680, 7, 'Polizeiwache Altstadt', 'Bring die Notiz zur Polizeiwache Altstadt.'),
    ],
    timeLimitSec: 180,
    reward: reward(450),
    poi: 'Marktplatz Altstadt',
  },
  'ch4-kalte-spur': {
    id: 'ch4-kalte-spur',
    chapter: 4,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Kalte Spur',
    tagline: 'Mordfall am Marktplatz',
    briefing:
      'Der Mordfall ist echt. Am Marktplatz warten Schützen auf dich. Geh in Deckung, schalte sie in zwei Wellen aus und sichere die Beweise am Kronenturm.',
    start: { x: -80, z: -640, yaw: Math.PI / 2, radius: 7, label: 'Marktplatz Altstadt' },
    spawnVehicleSpecId: null,
    steps: [
      reach(-40, -680, 10, 'Tatort Marktplatz', 'Geh zum Tatort am Marktplatz.'),
      shoot(-40, -680, 24, 4, 2, 'Schützen am Markt', 'Bleib in Deckung und schalte die Schützen aus (2 Wellen).'),
      interact(120, -672, 9, 4, 'Beweis am Kronenturm', 'Sichere die Beweise am Fuß des Kronenturms (4 s).'),
    ],
    timeLimitSec: 170,
    reward: reward(550),
    poi: 'Marktplatz / Kronenturm',
  },
  'ch4-fussjagd': {
    id: 'ch4-fussjagd',
    chapter: 4,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Verfolgung zu Fuß',
    tagline: 'Der Zeuge rennt',
    briefing:
      'Der Zeuge ist verschwunden – ein dunkler Van wartet vor dem Krone & Kelle. Verfolg ihn zu Fuß über den Kronenring, bleib dran und bring den Zeugen zur Wache.',
    start: { x: -80, z: -640, yaw: Math.PI / 2, radius: 7, label: 'Marktplatz Altstadt' },
    spawnVehicleSpecId: null,
    steps: [
      chase('foot', 'Verfolgung zu Fuß', 'Bleib hinter dem Zeugen her – nicht weiter als 26 m weg.', {
        x: -72,
        z: -640,
        yaw: Math.PI / 2,
        routeFromX: -80,
        routeFromZ: -640,
        destX: 160,
        destZ: -640,
        speed: 5.2,
        specId: 'neonVan',
        color: 0x2b3140,
        leashDist: 26,
        farGraceSec: 5,
        finishRadius: 8,
        finishHoldSec: 2,
      }),
      reach(169.2, -680, 7, 'Polizeiwache Altstadt', 'Bring den Zeugen zur Polizeiwache Altstadt.'),
    ],
    timeLimitSec: 140,
    reward: reward(600),
    poi: 'Kronenring / Polizeiwache',
  },
  'ch4-motorradjagd': {
    id: 'ch4-motorradjagd',
    chapter: 4,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Motorradjagd',
    tagline: 'Heiße Kurven durch die Altstadt',
    briefing:
      'Der Fluchtwagen nimmt die Kurven des Kronenrings. Schnapp dir das Motorrad und jag ihn durch die Altstadt – fünf Checkpoints, ein Zeitlimit.',
    start: { x: -80, z: -640, yaw: Math.PI / 2, radius: 8, label: 'Kronenring West' },
    spawnVehicleSpecId: 'roadRebel',
    steps: [
      race(
        'Motorradjagd',
        'Fahr durch alle Checkpoints, bevor die Zeit abläuft.',
        90,
        [
          { x: -160, z: -640, radius: 11, label: 'Kronenring' },
          { x: -400, z: -640, radius: 11, label: 'Nordwall' },
          { x: -560, z: -400, radius: 11, label: 'Ringautobahn Nord' },
          { x: -320, z: -400, radius: 11, label: 'Westliche Altstadt' },
          { x: -160, z: -560, radius: 11, label: 'Kronenring Ziel' },
        ],
      ),
    ],
    timeLimitSec: 130,
    reward: reward(650, { vehicleSpecId: 'roadRebel', vehicleName: 'Road Rebel' }),
    poi: 'Kronenring',
  },
  'ch4-schrotflinte': {
    id: 'ch4-schrotflinte',
    chapter: 4,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Überfall mit der Schrotflinte',
    tagline: 'Die Wache wird gestürmt',
    briefing:
      'Bewaffnete stürmen die Polizeiwache Altstadt. Geh in Deckung, halte zwei Wellen auf und hol dir die Schrotflinte aus dem Waffenschrank.',
    start: { x: -80, z: -640, yaw: Math.PI / 2, radius: 8, label: 'Marktplatz Altstadt' },
    spawnVehicleSpecId: null,
    steps: [
      reach(150, -660, 9, 'Deckung vor der Wache', 'Geh vor der Polizeiwache in Deckung.'),
      shoot(169, -668, 26, 6, 3, 'Überfall auf die Wache', 'Bleib in Deckung und halte 2 Wellen Angreifer auf.'),
      interact(169.2, -680, 8, 3, 'Waffenschrank', 'Durchsuch die Wache nach der Schrotflinte (3 s).'),
    ],
    timeLimitSec: 170,
    reward: reward(700, { weaponId: 'shotgun', weaponName: 'Schrotflinte' }),
    poi: 'Polizeiwache Altstadt',
  },
  'ch4-anklage': {
    id: 'ch4-anklage',
    chapter: 4,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Wen beschuldigst du?',
    tagline: 'Eine Anklage, drei Namen',
    briefing:
      'Die Beweise liegen auf dem Tisch. Geh zur Polizeiwache Altstadt und entscheide, wen du im Fall am Marktplatz beschuldigst. Deine Wahl hat Folgen bis zum Finale.',
    start: { x: -80, z: -640, yaw: Math.PI / 2, radius: 8, label: 'Marktplatz Altstadt' },
    spawnVehicleSpecId: null,
    steps: [
      reach(169.2, -680, 8, 'Polizeiwache Altstadt', 'Geh zur Polizeiwache Altstadt.'),
      decision('anklage', 'Wen beschuldigst du im Fall am Marktplatz?', [
        {
          id: 'buergermeister',
          label: 'Bürgermeister Krone',
          hint: 'Er hat die Aufträge verteilt. Riskant, aber die Stadt schaut hin.',
          consequence: 'Du nennst den Bürgermeister. Die Presse stürzt sich auf den Fall.',
        },
        {
          id: 'kommissar',
          label: 'Kommissar Hartmann',
          hint: 'Er deckt die Wache. Damit machst du dir mächtige Feinde.',
          consequence: 'Du nennst den Kommissar. Ida sichert dir Schutz zu.',
        },
        {
          id: 'vince',
          label: 'Vince vom Casino',
          hint: 'Praktisch – aber Vince ist unschuldig und wird sich erinnern.',
          consequence: 'Du schiebst es Vince in die Schuhe. Der Neon Strip vergisst nichts.',
        },
      ]),
      reach(-40, -680, 10, 'Marktplatz', 'Bring die Anklage am Marktplatz zu Ende.'),
    ],
    timeLimitSec: 150,
    reward: reward(750),
    poi: 'Polizeiwache Altstadt',
  },

  /* ------------------------------------------------------------------ Kapitel 5 – Neon Strip */

  'ch5-casino-glueck': {
    id: 'ch5-casino-glueck',
    chapter: 5,
    contactId: 'vince',
    contactName: 'Vince Marlow',
    title: 'Casino-Ueberfall',
    tagline: 'Glücksspiel mit doppeltem Boden',
    briefing:
      'Vince hat einen Plan für das Casino Neon Bay: erst am Tisch die Nerven bewahren, dann das Foyer sichern und den Tresor leeren. Die Wachen spielen nicht fair.',
    start: { x: 640, z: -136, yaw: 0, radius: 7, label: 'Neon-Strip-Allee' },
    spawnVehicleSpecId: null,
    steps: [
      reach(646.2, -120, 6, 'Casino Neon Bay', 'Betritt das Casino Neon Bay.'),
      interact(646.2, -120, 8, 5, 'Glücksspiel am Tisch', 'Setz dich an den Tisch und halte dich bedeckt (5 s).'),
      shoot(646.2, -120, 26, 4, 2, 'Überfall im Casino', 'Sichere das Foyer und schalte die Wachen aus (2 Wellen).'),
      interact(646, -104, 11, 4, 'Tresor leeren', 'Kassiere den Einsatz aus dem Tresor (4 s).'),
    ],
    timeLimitSec: 190,
    reward: reward(900),
    poi: 'Casino Neon Bay',
  },
  'ch5-neon-rennen': {
    id: 'ch5-neon-rennen',
    chapter: 5,
    contactId: 'vince',
    contactName: 'Vince Marlow',
    title: 'Neon-Rennen',
    tagline: 'Rennen auf dem Neon Strip',
    briefing:
      'Auf der Vergnügungsmeile läuft ein illegales Rennen. Fahr den Vipera RS durch fünf Checkpoints bis zum Neon Strip – die Uhr läuft.',
    start: { x: 640, z: -160, yaw: Math.PI, radius: 8, label: 'Neon-Strip-Allee' },
    spawnVehicleSpecId: 'viperaRS',
    steps: [
      race(
        'Neon-Rennen',
        'Fahr durch alle Checkpoints auf dem Neon Strip, bevor die Zeit abläuft.',
        85,
        [
          { x: 720, z: -320, radius: 11, label: 'Ostufer-Allee' },
          { x: 640, z: -480, radius: 11, label: 'Neonrad' },
          { x: 400, z: -560, radius: 11, label: 'Ringautobahn' },
          { x: 400, z: -160, radius: 11, label: 'Palmenhain' },
          { x: 640, z: -80, radius: 11, label: 'Neon Strip Ziel' },
        ],
      ),
    ],
    timeLimitSec: 120,
    reward: reward(1000),
    poi: 'Neon Strip',
  },
  'ch5-vince-auftrag': {
    id: 'ch5-vince-auftrag',
    chapter: 5,
    contactId: 'vince',
    contactName: 'Vince Marlow',
    title: 'Vinces Kurier',
    tagline: 'Ein Van, ein Riesenrad, eine Übergabe',
    briefing:
      'Vince schickt dich zum Kino Lichtspielhaus. Von dort fährt ein Kurier zum Riesenrad Neonrad. Bleib dran und beobachte die Übergabe.',
    start: { x: 640, z: 24, yaw: 0, radius: 8, label: 'Lichtspielhaus' },
    spawnVehicleSpecId: 'kestrel240',
    steps: [
      reach(646.2, 40, 12, 'Kino Lichtspielhaus', 'Fahr mit dem Auto zum Kino Lichtspielhaus.'),
      chase('car', 'Kurier verfolgen', 'Bleib am Kurier dran – nicht weiter als 38 m weg.', {
        x: 640,
        z: 40,
        yaw: Math.PI,
        routeFromX: 640,
        routeFromZ: 80,
        destX: 640,
        destZ: -400,
        speed: 12,
        specId: 'neonVan',
        color: 0x4b2a6b,
        leashDist: 38,
        farGraceSec: 6,
        finishRadius: 10,
        finishHoldSec: 2,
      }),
      interact(680, -440, 14, 3, 'Übergabe am Neonrad', 'Sieh dir die Übergabe am Riesenrad an (3 s).'),
    ],
    timeLimitSec: 160,
    reward: reward(1050),
    poi: 'Lichtspielhaus / Neonrad',
  },
  'ch5-verrat': {
    id: 'ch5-verrat',
    chapter: 5,
    contactId: 'vince',
    contactName: 'Vince Marlow',
    title: 'Verrat',
    tagline: 'Vince spielt falsch',
    briefing:
      'Am Neonrad ist Vince verschwunden – stattdessen warten seine Leute. Entscheide, wie du mit dem Verrat umgehst, und wehr dich gegen den Hinterhalt.',
    start: { x: 640, z: -420, yaw: 0, radius: 8, label: 'Neon Strip' },
    spawnVehicleSpecId: null,
    steps: [
      reach(680, -440, 14, 'Neonrad', 'Geh zum Neonrad – Vince ist verschwunden.'),
      decision('verrat', 'Vince hat dich verraten. Was tust du?', [
        {
          id: 'vince-warnen',
          label: 'Vince warnen',
          hint: 'Du rufst ihn an – er schuldet dir jetzt einen Gefallen.',
          consequence: 'Vince verspricht, dir im Finale beizustehen.',
        },
        {
          id: 'vince-ausliefern',
          label: 'Vince ausliefern',
          hint: 'Die Polizei zahlt für jeden Namen.',
          consequence: 'Vince landet in Haft. Die Straße nennt dich einen Verräter.',
        },
        {
          id: 'selbst-kassieren',
          label: 'Selbst kassieren',
          hint: 'Nimm das Geld und verschwinde.',
          consequence: 'Du behältst die Beute – und Vince hat dich auf der Liste.',
        },
      ]),
      shoot(680, -440, 28, 4, 2, 'Hinterhalt am Neonrad', 'Wehr dich gegen Vinces Leute (2 Wellen).'),
    ],
    timeLimitSec: 160,
    reward: reward(1100),
    poi: 'Neonrad',
  },
  'ch5-fahndungsspitze': {
    id: 'ch5-fahndungsspitze',
    chapter: 5,
    contactId: 'vince',
    contactName: 'Vince Marlow',
    title: 'Flucht mit Fahndungsspitze',
    tagline: 'Vier Sterne und kein Rückweg',
    briefing:
      'Der Alarm im Casino hat die ganze Stadt geweckt. Die Fahndung läuft heiß. Bring den Vipera RS in die Lagunenbucht und verschwinde in der Tiefgarage.',
    start: { x: 640, z: -400, yaw: Math.PI, radius: 8, label: 'Neon Strip' },
    spawnVehicleSpecId: 'viperaRS',
    steps: [
      escape(240, 320, 14, 'car', 78, 'Flucht in die Lagunenbucht', 'Die Fahndung läuft heiß – bring dich in die Lagunenbucht.'),
      reach(160, 400, 12, 'Tiefgarage', 'Ab in die Tiefgarage und Motor aus.', 'car'),
    ],
    timeLimitSec: 190,
    reward: reward(1200),
    poi: 'Neon Strip → Lagunenbucht',
  },
  'ch5-doppelspiel': {
    id: 'ch5-doppelspiel',
    chapter: 5,
    contactId: 'vince',
    contactName: 'Vince Marlow',
    title: 'Doppelspiel',
    tagline: 'Letzter Auftrag auf dem Strip',
    briefing:
      'Vince hat noch eine Rechnung offen. Triff ihn im Kino, halte den Hinterhalt im Foyer auf und fliehe zum Anleger an der Lagune.',
    start: { x: 640, z: 24, yaw: 0, radius: 8, label: 'Lichtspielhaus' },
    spawnVehicleSpecId: null,
    steps: [
      reach(646.2, 40, 6, 'Kino Lichtspielhaus', 'Triff deinen Kontakt im Kino.'),
      shoot(646.2, 40, 26, 6, 3, 'Hinterhalt im Foyer', 'Schalte die Häscher aus (2 Wellen).'),
      escape(250, 700, 16, 'any', 30, 'Flucht zum Anleger', 'Renn zum Anleger Lagunenbucht und verschwinde.'),
    ],
    timeLimitSec: 210,
    reward: reward(1300, { vehicleSpecId: 'viperaRS', vehicleName: 'Vipera RS' }),
    poi: 'Lichtspielhaus → Lagune',
  },

  /* ------------------------------------------------------------------ Kapitel 6 – Finale Lindenpark */

  'ch6-stadion-sturm': {
    id: 'ch6-stadion-sturm',
    chapter: 6,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Sturm aufs Lindenstadion',
    tagline: 'SWAT am Tor',
    briefing:
      'Im Lindenstadion versteckt sich die Zentrale der Gegenseite. Der Vorplatz wird von SWAT gehalten. Geh in Deckung, halte zwei Wellen auf und hol die Akte.',
    start: { x: -640, z: -360, yaw: Math.PI, radius: 9, label: 'Lindenstadion' },
    spawnVehicleSpecId: null,
    steps: [
      reach(-640, -400, 12, 'Stadion-Vorplatz', 'Geh zum Lindenstadion.'),
      shoot(-640, -400, 30, 8, 4, 'SWAT am Tor', 'Bleib in Deckung und halte 2 Wellen SWAT auf.'),
      interact(-640, -400, 14, 4, 'Akte im Stadion', 'Hol die Akte aus dem Stadion (4 s).'),
    ],
    timeLimitSec: 200,
    reward: reward(1400),
    poi: 'Lindenstadion',
  },
  'ch6-kronenturm': {
    id: 'ch6-kronenturm',
    chapter: 6,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Der Kronenturm',
    tagline: 'Die letzte Festung',
    briefing:
      'Die Akte führt zum Kronenturm in der Altstadt. Ersteige den Turm und schalte die Schützen auf der Plattform aus.',
    start: { x: 100, z: -640, yaw: Math.PI, radius: 9, label: 'Kronenturm' },
    spawnVehicleSpecId: null,
    steps: [
      reach(120, -672, 10, 'Kronenturm', 'Geh zum Fuß des Kronenturms.'),
      interact(120, -672, 10, 5, 'Turm ersteigen', 'Erreiche die Aussichtsplattform (5 s).'),
      shoot(120, -672, 32, 6, 3, 'Luftabwehr', 'Schalte die Schützen auf der Plattform aus (2 Wellen).'),
    ],
    timeLimitSec: 190,
    reward: reward(1500),
    poi: 'Kronenturm',
  },
  'ch6-heli-flucht': {
    id: 'ch6-heli-flucht',
    chapter: 6,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Heli über Lindenpark',
    tagline: 'Flucht in der Luft',
    briefing:
      'Die Fahndung schickt ihren Heli. Schnapp dir den Helikopter am Helipad Lagune und flieg über Lindenpark zum Kronenturm, bevor sie dich einholen.',
    start: { x: 280, z: 650, yaw: Math.PI, radius: 10, label: 'Helipad Lagune' },
    spawnVehicleSpecId: null,
    steps: [
      reach(280, 650, 10, 'Helipad Lagune', 'Steig in den Helikopter am Helipad Lagune (F).'),
      escape(120, -672, 38, 'air', 55, 'Flug zum Kronenturm', 'Flieg mit dem Heli zum Kronenturm – die Fahndung ist hinter dir her.'),
    ],
    timeLimitSec: 200,
    reward: reward(1600),
    poi: 'Helipad Lagune → Kronenturm',
  },
  'ch6-lagunenflucht': {
    id: 'ch6-lagunenflucht',
    chapter: 6,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Lagunenflucht',
    tagline: 'Raus aufs Wasser',
    briefing:
      'Der Landweg ist dicht. Am Anleger Lagunenbucht wartet ein Rennboot. Bring es auf die offene Lagune und schüttle die Fahndung ab.',
    start: { x: 250, z: 700, yaw: 0, radius: 10, label: 'Anleger Lagunenbucht' },
    spawnVehicleSpecId: null,
    steps: [
      reach(248, 724, 12, 'Anleger Lagunenbucht', 'Steig ins Boot am Anleger Lagunenbucht (F).'),
      escape(60, 770, 42, 'boat', 70, 'Raus auf die Lagune', 'Bring das Boot auf die offene Lagune und schüttle die Fahndung ab.'),
    ],
    timeLimitSec: 170,
    reward: reward(1700),
    poi: 'Anleger Lagunenbucht',
  },
  'ch6-letzte-entscheidung': {
    id: 'ch6-letzte-entscheidung',
    chapter: 6,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Letzte Entscheidung',
    tagline: 'Was wird aus Neon Bay?',
    briefing:
      'Am Kronenturm laufen alle Fäden zusammen. Was du jetzt entscheidest – und was du auf dem Weg hierher getan hast – bestimmt das Ende von Neon Bay.',
    start: { x: 100, z: -640, yaw: Math.PI, radius: 9, label: 'Kronenturm' },
    spawnVehicleSpecId: null,
    steps: [
      reach(120, -672, 12, 'Kronenturm', 'Geh zum Kronenturm – hier endet alles.'),
      decision('finale6', 'Die Stadt wartet auf deine Entscheidung. Was tust du?', [
        {
          id: 'stellen',
          label: 'Alles übergeben',
          hint: 'Beweise, Krone und dich selbst – die Stadt soll sauber werden.',
          consequence: 'Du übergibst die Akte. Was jetzt kommt, hängt von deinen Taten ab.',
        },
        {
          id: 'krone',
          label: 'Die Krone nehmen',
          hint: 'Übernimm, was übrig ist – mit allen Mitteln.',
          consequence: 'Du setzt dich auf den Thron von Neon Bay.',
        },
        {
          id: 'flucht',
          label: 'Auf die Lagune fliehen',
          hint: 'Nimm die Beute und verschwinde mit dem Boot.',
          consequence: 'Du lässt Neon Bay hinter dir.',
        },
      ]),
    ],
    timeLimitSec: 150,
    reward: reward(2000),
    poi: 'Kronenturm',
  },
  'ch7-verfolgung': {
    id: 'ch7-verfolgung',
    chapter: 7,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Verfolgungsjagd',
    tagline: 'Ein Kurier mit einem Schlüssel',
    briefing:
      'Vom Marktplatz Altstadt fährt ein Kurier mit einem gestohlenen Schlüssel zum Hafenkai. Bleib an seinem Van dran, ohne ihn zu verlieren – er führt dich zu unserem Einbruchsziel.',
    start: { x: -80, z: -640, yaw: Math.PI / 2, radius: 8, label: 'Marktplatz Altstadt' },
    spawnVehicleSpecId: 'kestrel240',
    steps: [
      reach(-40, -680, 10, 'Marktplatz', 'Geh zum Marktplatz und halt nach dem Kurier Ausschau.'),
      chase('car', 'Kurier verfolgen', 'Bleib am Kurier dran – nicht weiter als 36 m weg.', {
        x: -40,
        z: -680,
        yaw: 0,
        routeFromX: -40,
        routeFromZ: -640,
        destX: -240,
        destZ: 560,
        speed: 12,
        specId: 'neonVan',
        color: 0x2b3140,
        leashDist: 36,
        farGraceSec: 6,
        finishRadius: 10,
        finishHoldSec: 2,
      }),
    ],
    timeLimitSec: 190,
    reward: reward(850),
    poi: 'Marktplatz → Hafenkai',
  },
  'ch7-einbruch': {
    id: 'ch7-einbruch',
    chapter: 7,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Stiller Einbruch',
    tagline: 'Kein Alarm, keine Zeugen',
    briefing:
      'Am Lagerhaus Hafenkai liegt der Schlüssel im Schrank. Schleich unentdeckt hinein, öffne den Schrank leise und verschwinde wieder – sobald die Fahndung aufleuchtet, ist der Einbruch geplatzt.',
    start: { x: -240, z: 560, yaw: Math.PI, radius: 8, label: 'Lagerhaus Hafenkai' },
    spawnVehicleSpecId: null,
    steps: [
      stealth(-240, 560, 8, 'Lagerhaus Hafenkai', 'Schleich unentdeckt zum Lagerhaus am Hafenkai.'),
      stealth(-252, 544, 6, 'Hintereingang', 'Bleib im Schatten und erreich den Hintereingang.'),
      interact(-252, 544, 6, 4, 'Schlüsselschrank', 'Öffne den Schrank leise und nimm den Schlüssel (4 s).'),
      stealth(-240, 568, 8, 'Fluchtweg', 'Verschwinde unentdeckt vom Lagerhaus.'),
    ],
    timeLimitSec: 200,
    reward: reward(950),
    poi: 'Lagerhaus Hafenkai',
  },
  'ch7-flucht': {
    id: 'ch7-flucht',
    chapter: 7,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Ab durch die Nacht',
    tagline: 'Schlüssel im Gepäck, Fahndung im Nacken',
    briefing:
      'Der Schlüssel ist gemacht, aber die Fahndung ist wach. Bring den Wagen zum Tarnort bei Aurora Park und schüttle die Streifen ab, bevor die Nacht zu Ende ist.',
    start: { x: -240, z: 560, yaw: 0, radius: 8, label: 'Hafenkai Eisenkai' },
    spawnVehicleSpecId: 'kestrel240',
    steps: [
      escape(280, -280, 18, 'car', 45, 'Flucht zum Tarnort', 'Fahr zum Tarnort bei Aurora Park und schüttle die Fahndung ab.'),
    ],
    timeLimitSec: 180,
    reward: reward(1050),
    poi: 'Hafenkai → Aurora Park',
  },

  /* ------------------------------------------------------------------ Kapitel 8 – Showdown an der Wache */

  'ch8-fahndung': {
    id: 'ch8-fahndung',
    chapter: 8,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Fahndung',
    tagline: 'Heiße Sterne über Altstadt',
    briefing:
      'Die Fahndung läuft heiß und der Weg zur Wache ist versperrt. Halte Abstand zu den Streifen und komm mit dem Vipera RS zum Marktplatz Altstadt – dort wartet der Treffpunkt.',
    start: { x: -240, z: 560, yaw: Math.PI, radius: 8, label: 'Hafenkai Eisenkai' },
    spawnVehicleSpecId: 'viperaRS',
    steps: [
      escape(-40, -680, 16, 'car', 65, 'Fahndung abschütteln', 'Die Fahndung läuft heiß – bring dich zum Marktplatz Altstadt.'),
    ],
    timeLimitSec: 190,
    reward: reward(1150),
    poi: 'Hafenkai → Marktplatz',
  },
  'ch8-showdown': {
    id: 'ch8-showdown',
    chapter: 8,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Showdown an der Wache',
    tagline: 'Die letzte Entscheidung',
    briefing:
      'Vor der Polizeiwache Altstadt warten zwei Wellen. Halte in Deckung durch und entscheide danach, wie deine Nacht endet: stellen, einen Deal aushandeln oder fliehen.',
    start: { x: -80, z: -640, yaw: Math.PI / 2, radius: 8, label: 'Marktplatz Altstadt' },
    spawnVehicleSpecId: null,
    steps: [
      reach(130, -662, 10, 'Vor der Wache', 'Geh vor die Polizeiwache Altstadt.'),
      shoot(169, -668, 28, 6, 3, 'Showdown an der Wache', 'Bleib in Deckung und halte die beiden Wellen auf.'),
      decision('finale8', 'Die Wache ist umstellt. Wie entscheidest du?', [
        {
          id: 'stellen',
          label: 'Stellen',
          hint: 'Übergib dich der Polizei und nimm die Strafe an.',
          consequence: 'Du legst die Waffe nieder. Die Polizei führt dich ab – Neon Bay atmet auf.',
        },
        {
          id: 'deal',
          label: 'Deal aushandeln',
          hint: 'Verhandle mit der Staatsanwaltschaft und liefere die Hintermänner.',
          consequence: 'Du machst einen Deal. Die Wache lässt dich gehen – unter Auflagen.',
        },
        {
          id: 'flucht',
          label: 'Fliehen',
          hint: 'Nutze das Chaos und verschwinde aus der Altstadt.',
          consequence: 'Du tauchst in der Nacht unter. Neon Bay sucht dich weiter.',
        },
      ]),
    ],
    timeLimitSec: 200,
    reward: reward(1250),
    poi: 'Polizeiwache Altstadt',
  },

  /* ------------------------------------------------------------------ Kapitel 10 – Das letzte Spiel */

  'ch10-vorbereitung': {
    id: 'ch10-vorbereitung',
    chapter: 10,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Vorbereitung',
    tagline: 'Erst ruhig, dann bereit',
    briefing:
      'Bevor der Schlag kommt, wird vorbereitet: Hol an der Wache Altstadt die Ausrüstung, triff Kalle in der Schrauberei und Vince am Neonrad. Bleib unauffällig, noch läuft keine Fahndung.',
    start: { x: 130, z: -662, yaw: Math.PI / 2, radius: 8, label: 'Vor der Wache Altstadt' },
    spawnVehicleSpecId: null,
    steps: [
      interact(169, -668, 9, 4, 'Ausrüstung an der Wache', 'Hol die Ausrüstung aus dem Waffenschrank der Wache (4 s).'),
      reach(-234, 200, 12, 'Schrauberei Kalle', 'Fahr zu Kalle in die Schrauberei und lass den Wagen vorbereiten.', 'any'),
      stealth(680, -440, 14, 'Neonrad – Vince', 'Triff Vince am Neonrad, ohne Aufsehen zu erregen.', 'any'),
    ],
    timeLimitSec: 220,
    reward: reward(1500),
    poi: 'Wache Altstadt → Schrauberei → Neonrad',
  },
  'ch10-durchfuehrung': {
    id: 'ch10-durchfuehrung',
    chapter: 10,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Das letzte Spiel',
    tagline: 'Sturm, Akte, Flucht, Abrechnung',
    briefing:
      'Jetzt zählt es: Sturm auf den Kronenturm, zwei Wellen ausschalten, die Akte sichern, der Fahndung entkommen und am Hafenkai zur Abrechnung erscheinen. Alle sind dabei.',
    start: { x: 100, z: -640, yaw: Math.PI, radius: 9, label: 'Kronenturm' },
    spawnVehicleSpecId: 'viperaRS',
    steps: [
      reach(120, -672, 12, 'Kronenturm', 'Fahr zum Fuß des Kronenturms.'),
      interact(120, -672, 10, 4, 'Turm ersteigen', 'Erreiche die Plattform des Kronenturms (4 s).'),
      shoot(120, -672, 34, 8, 4, 'Die letzte Wache', 'Schalte die Schützen am Turm in zwei Wellen aus.'),
      interact(120, -672, 12, 5, 'Die Akte', 'Sichere die Akte auf der Plattform (5 s).'),
      escape(-240, 560, 16, 'car', 55, 'Flucht zum Hafenkai', 'Bring die Akte unter Fahndung zum Hafenkai.'),
      reach(-240, 560, 14, 'Abrechnung am Hafenkai', 'Triff alle zur Abrechnung am Hafenkai.', 'any'),
    ],
    timeLimitSec: 300,
    reward: reward(3000),
    poi: 'Kronenturm → Hafenkai',
  },

  /* ------------------------------------------------------------------ Kapitel 11 – Neues Eisenkai */

  'ch11-verfolgung': {
    id: 'ch11-verfolgung',
    chapter: 11,
    contactId: 'mara',
    contactName: 'Mara',
    title: 'Verfolgung durch Eisenkai',
    tagline: 'Dorns Wagen hat die Baupläne',
    briefing:
      'Dorns Leute fahren mit den Bauplänen los. Schnapp dir den Wagen und bleib dran – verliere den Wagen nicht aus den Augen.',
    start: { x: -240, z: 560, yaw: 0, radius: 8, label: 'Hafenkai Eisenkai' },
    spawnVehicleSpecId: 'kestrel240',
    steps: [
      chase('car', 'Auto-Verfolgung', 'Bleib mit dem Auto hinter Dorns Wagen – nicht weiter als 45 m weg.', {
        x: -240,
        z: 520,
        yaw: Math.PI,
        routeFromX: -240,
        routeFromZ: 560,
        destX: -240,
        destZ: 200,
        speed: 13,
        specId: 'neonVan',
        color: 0x3a4650,
        leashDist: 45,
        farGraceSec: 6,
        finishRadius: 12,
        finishHoldSec: 3,
      }),
    ],
    timeLimitSec: 180,
    reward: reward(2200),
    poi: 'Eisenkai → Wache am Hafen',
  },
  'ch11-einbruch': {
    id: 'ch11-einbruch',
    chapter: 11,
    contactId: 'kalle',
    contactName: 'Kalle',
    title: 'Einbruch ins Büro',
    tagline: 'Leise in den Bürocontainer',
    briefing:
      'Die Baupläne liegen im Bürocontainer am Werksparkplatz Industriegebiet Ost. Schleich hinein, ohne Aufsehen zu erregen, und sichere die Unterlagen.',
    start: { x: 460, z: 380, yaw: -Math.PI / 2, radius: 8, label: 'Werksparkplatz Industriegebiet Ost' },
    spawnVehicleSpecId: null,
    steps: [
      stealth(518, 350, 9, 'Bürocontainer', 'Schleich zum Bürocontainer am Werksparkplatz, ohne gesehen zu werden.'),
      interact(518, 338.5, 7, 5, 'Baupläne sichern', 'Öffne den Schrank im Büro und sichere die Baupläne (5 s).'),
    ],
    timeLimitSec: 180,
    reward: reward(2400),
    poi: 'Bürocontainer Industriegebiet Ost',
  },
  'ch11-gespraech': {
    id: 'ch11-gespraech',
    chapter: 11,
    contactId: 'kalle',
    contactName: 'Kalle',
    title: 'Gespräch mit Kalle',
    tagline: 'Ein alter Bekannter weiß mehr',
    briefing:
      'Fahr von Industriegebiet Ost zurück nach Eisenkai in die Schrauberei und sprich mit Kalle. Er kennt Dorn und weiß, was der Plan ist.',
    start: { x: 460, z: 380, yaw: Math.PI, radius: 8, label: 'Werksparkplatz Industriegebiet Ost' },
    spawnVehicleSpecId: 'kestrel240',
    steps: [
      reach(-234, 200, 12, 'Schrauberei Kalle', 'Fahr zu Kalle in die Schrauberei nach Eisenkai.', 'any'),
      interact(-234, 200, 10, 4, 'Gespräch mit Kalle', 'Hör dir an, was Kalle über den neuen Besitzer weiß (4 s).'),
    ],
    timeLimitSec: 200,
    reward: reward(2000),
    poi: 'Schrauberei Eisenkai',
  },

  /* ------------------------------------------------------------------ Kapitel 12 – Finale Industriegebiet Ost */

  'ch12-konfrontation': {
    id: 'ch12-konfrontation',
    chapter: 12,
    contactId: 'ida',
    contactName: 'Kommissarin Ida Kern',
    title: 'Konfrontation im Industriegebiet Ost',
    tagline: 'Dorn und seine Leute am Containerhof',
    briefing:
      'Dorn wartet mit seinen Leuten am Containerhof im Industriegebiet Ost. Stell dich ihnen, halte in Deckung durch und stell den neuen Besitzer im Bürocontainer zur Rede.',
    start: { x: 416, z: 425, yaw: 0, radius: 9, label: 'Containerhof Industriegebiet Ost' },
    spawnVehicleSpecId: 'viperaRS',
    steps: [
      reach(416, 425, 12, 'Containerhof', 'Fahr zum Containerhof im Industriegebiet Ost.'),
      shoot(416, 425, 30, 6, 3, 'Konfrontation', 'Bleib in Deckung und stell dich Dorns Leuten (2 Wellen).'),
      interact(518, 338.5, 8, 4, 'Dorn im Büro stellen', 'Stell den neuen Besitzer im Bürocontainer zur Rede (4 s).'),
    ],
    timeLimitSec: 280,
    reward: reward(5000),
    poi: 'Containerhof / Bürocontainer Industriegebiet Ost',
  },
};

export const STORY_MISSION_ORDER: readonly StoryMissionId[] = [
  'ch4-fluesterpost',
  'ch4-kalte-spur',
  'ch4-fussjagd',
  'ch4-motorradjagd',
  'ch4-schrotflinte',
  'ch4-anklage',
  'ch5-casino-glueck',
  'ch5-neon-rennen',
  'ch5-vince-auftrag',
  'ch5-verrat',
  'ch5-fahndungsspitze',
  'ch5-doppelspiel',
  'ch6-stadion-sturm',
  'ch6-kronenturm',
  'ch6-heli-flucht',
  'ch6-lagunenflucht',
  'ch6-letzte-entscheidung',
  'ch7-verfolgung',
  'ch7-einbruch',
  'ch7-flucht',
  'ch8-fahndung',
  'ch8-showdown',
  'ch10-vorbereitung',
  'ch10-durchfuehrung',
  'ch11-verfolgung',
  'ch11-einbruch',
  'ch11-gespraech',
  'ch12-konfrontation',
];

const STORY_MISSION_IDS = new Set<string>(STORY_MISSION_ORDER);

export function isStoryMissionId(value: unknown): value is StoryMissionId {
  return typeof value === 'string' && STORY_MISSION_IDS.has(value);
}

export function getStoryMissionsForChapter(chapter: number): StoryMissionDef[] {
  return STORY_MISSION_ORDER.map((id) => STORY_MISSION_DEFS[id]).filter((def) => def.chapter === chapter);
}

/** Zielposition eines Schritts (ohne Verfolgungs-Zielwagen). */
export function getStoryStepPoint(step: StoryStepDef): { x: number; z: number; label: string } | null {
  if (step.kind === 'chase') {
    if (!step.chase) return null;
    return { x: step.chase.destX, z: step.chase.destZ, label: step.label };
  }
  if (step.kind === 'race') {
    const last = step.checkpoints?.[step.checkpoints.length - 1];
    return last ? { x: last.x, z: last.z, label: step.label } : null;
  }
  if (typeof step.x === 'number' && typeof step.z === 'number') {
    return { x: step.x, z: step.z, label: step.label };
  }
  return null;
}
