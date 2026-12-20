import type { StoryMissionId } from './missions/storyMissionTypes';
import type {
  StoryBeat,
  StoryChapter,
  StoryChapterSummaryBeat,
  StoryDecisionBeat,
  StoryDecisionId,
  StoryEndingDef,
  StoryEndingId,
  StoryMissionBeat,
  StoryRewardBeat,
  StoryStoryMissionBeat,
} from './storyTypes';

/**
 * Datengetriebener Story-Inhalt für Web GTA (Neon Bay).
 * Kapitel 1: Ankunft in Neon Bay – Nachtkurier (Mara).
 * Kapitel 2: Offene Rechnungen – Schattenfahrt, Heisse Ware, Entscheidung bei Kalle.
 * Kapitel 3: Letzte Runde – Kuestenjagd, Schmutzige Fracht, finale Entscheidung.
 * Kapitel 4: Kronen und Kugeln – Altstadt Kronenviertel (Kommissarin Ida Kern).
 * Kapitel 5: Neon Strip – Casino, Rennen, Vince (Vince Marlow).
 * Kapitel 6: Finale Lindenpark – Stadion, Kronenturm, Lagune, mehrere Enden.
 * Kapitel 7: Stille Beute – Verfolgungsjagd und stiller Einbruch am Hafenkai.
 * Kapitel 8: Showdown an der Wache – Fahndung, Showdown mit der Polizei und letzte Entscheidung.
 * Kapitel 9: Stille Nacht – ruhiger Auftakt, Figuren reagieren auf die Entscheidung aus Kapitel 8.
 * Kapitel 10: Das letzte Spiel – große Finalmission in mehreren Phasen, drei Enden.
 * Kapitel 11: Neues Eisenkai – der neue Besitzer will die Stadt umbauen, drei Missionen.
 * Kapitel 12: Finale Industriegebiet Ost – Konfrontation und Entscheidung mit zwei Ausgängen.
 */

export const STORY_CHAPTERS: readonly StoryChapter[] = [
  {
    id: 'ankunft',
    number: 1,
    title: 'Ankunft in Neon Bay',
    subtitle: 'Ein Paket, eine Fremde, eine lange Nacht.',
    beats: [
      {
        id: 'ch1-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 1',
        title: 'Ankunft in Neon Bay',
        subtitle: 'Neon Bay schläft nie. Du bist neu hier.',
        durationSec: 2.6,
      },
      {
        id: 'ch1-mara-intro',
        kind: 'dialogue',
        speaker: 'Mara',
        lines: [
          'Du bist neu hier? Willkommen in Neon Bay.',
          'Ich bin Mara. Ich brauche jemanden, der nachts fährt und nicht zu viele Fragen stellt.',
        ],
        camera: {
          id: 'cam-ch1-intro',
          durationSec: 6,
          from: { x: -28, y: 12, z: -34, tx: 0, ty: 2, tz: 0 },
          to: { x: -8, y: 6, z: -16, tx: 0, ty: 1.5, tz: 0 },
        },
      },
      {
        id: 'ch1-mara-brief',
        kind: 'radio',
        speaker: 'Mara',
        channel: 'FUNK',
        lines: [
          'Erste Aufgabe: Ein Paket von Neon Heights zum Grand Lagoon Hotel.',
          'Fahr vorsichtig. Das Paket ist zerbrechlich, und die Uhr läuft.',
        ],
        camera: {
          id: 'cam-ch1-brief',
          durationSec: 5,
          from: { x: 18, y: 9, z: -24, tx: 0, ty: 1.5, tz: 0 },
          to: { x: 6, y: 4.5, z: -12, tx: 0, ty: 1.5, tz: 0 },
        },
      },
      {
        id: 'ch1-mission-delivery',
        kind: 'mission',
        missionId: 'delivery',
        title: 'Nachtkurier',
        briefing: 'Bring das Paket zum Grand Lagoon Hotel. Jeder Unfall setzt dem Paket zu.',
      },
      {
        id: 'ch1-mara-outro',
        kind: 'dialogue',
        speaker: 'Mara',
        lines: [
          'Sauber geliefert. Vielleicht taugst du doch was.',
          'Ruh dich aus. Morgen wird es ernster.',
        ],
        camera: {
          id: 'cam-ch1-outro',
          durationSec: 5,
          from: { x: -12, y: 7, z: 14, tx: 0, ty: 1.5, tz: 0 },
          to: { x: -4, y: 3.5, z: 8, tx: 0, ty: 1.5, tz: 0 },
        },
      },
    ],
  },
  {
    id: 'rechnungen',
    number: 2,
    title: 'Offene Rechnungen',
    subtitle: 'Alte Freunde, neue Feinde.',
    beats: [
      {
        id: 'ch2-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 2',
        title: 'Offene Rechnungen',
        subtitle: 'Jeder in Neon Bay will etwas von dir.',
        durationSec: 2.8,
      },
      {
        id: 'ch2-mara-radio',
        kind: 'radio',
        speaker: 'Mara',
        channel: 'FUNK',
        lines: [
          'Ein dunkler Van fährt in Neon Heights los.',
          'Bleib dran, aber verliere ihn nicht aus den Augen.',
        ],
        camera: {
          id: 'cam-ch2-shadow',
          durationSec: 5,
          from: { x: -34, y: 10, z: -28, tx: -10, ty: 1.5, tz: -6 },
          to: { x: -18, y: 5, z: -14, tx: -10, ty: 1.5, tz: -6 },
        },
      },
      {
        id: 'ch2-mission-shadow',
        kind: 'mission',
        missionId: 'shadow',
        title: 'Schattenfahrt',
        briefing: 'Folge dem dunklen Van. Bleib näher als 35 Meter dran.',
      },
      {
        id: 'ch2-kalle-intro',
        kind: 'dialogue',
        speaker: 'Kalle',
        lines: [
          'Du bist Maras Neuer? Ich bin Kalle. Meine Werkstatt steht in der Lagunenbucht.',
          'Ein neongrüner Vipera RS steht am Hafenkai. Hol ihn zu meiner Tiefgarage.',
        ],
        camera: {
          id: 'cam-ch2-kalle',
          durationSec: 6,
          from: { x: 26, y: 11, z: 22, tx: 4, ty: 1.5, tz: 4 },
          to: { x: 10, y: 5.5, z: 12, tx: 4, ty: 1.5, tz: 4 },
        },
      },
      {
        id: 'ch2-mission-heist',
        kind: 'mission',
        missionId: 'heist',
        title: 'Heisse Ware',
        briefing: 'Steig in den Vipera RS und bring ihn zur Tiefgarage. Die Polizei ist schnell.',
      },
      {
        id: 'ch2-decision-kalle',
        kind: 'decision',
        decisionId: 'kalle',
        prompt: 'Kalle will wissen, wo du stehst. Was sagst du?',
        options: [
          { id: 'decken', label: 'Kalle decken', hint: 'Du hältst zu ihm – und steigst mit ihm ins Geschäft ein.' },
          { id: 'verpfeifen', label: 'Kalle verpfeifen', hint: 'Du redest mit der Polizei und sicherst dir einen Deal.' },
        ],
      },
      {
        id: 'ch2-outro',
        kind: 'dialogue',
        speaker: 'Mara',
        lines: [
          'Kalle ist nicht dumm. Er merkt, was du getan hast.',
          'Bereite dich vor. Die letzte Nacht wird laut.',
        ],
        camera: {
          id: 'cam-ch2-outro',
          durationSec: 5,
          from: { x: -16, y: 8, z: 20, tx: 0, ty: 1.5, tz: 0 },
          to: { x: -6, y: 4, z: 10, tx: 0, ty: 1.5, tz: 0 },
        },
      },
    ],
  },
  {
    id: 'letzte-runde',
    number: 3,
    title: 'Letzte Runde',
    subtitle: 'Eine Nacht, drei Wege.',
    beats: [
      {
        id: 'ch3-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 3',
        title: 'Letzte Runde',
        subtitle: 'Heute Nacht entscheidet sich alles.',
        durationSec: 3,
      },
      {
        id: 'ch3-mara-radio',
        kind: 'radio',
        speaker: 'Mara',
        channel: 'FUNK',
        lines: [
          'Ein illegales Rennen an der Lagunenbucht.',
          'Fahr mit und zeig allen, was du kannst.',
        ],
        camera: {
          id: 'cam-ch3-race',
          durationSec: 5,
          from: { x: 30, y: 12, z: -26, tx: 6, ty: 1.5, tz: -4 },
          to: { x: 14, y: 6, z: -14, tx: 6, ty: 1.5, tz: -4 },
        },
      },
      {
        id: 'ch3-mission-race',
        kind: 'mission',
        missionId: 'race',
        title: 'Kuestenjagd',
        briefing: 'Gewinne das Rennen durch die Stadt bis zum Hafenkai.',
      },
      {
        id: 'ch3-kalle-radio',
        kind: 'radio',
        speaker: 'Kalle',
        channel: 'FUNK',
        lines: [
          'Die Übergabe am Hafenkai ist geplatzt. Die Polizei ist hinter dir her.',
          'Bring die Fracht zum Tarnort bei Aurora Park und schüttle sie ab!',
        ],
        camera: {
          id: 'cam-ch3-escape',
          durationSec: 5,
          from: { x: -30, y: 10, z: 26, tx: -6, ty: 1.5, tz: 6 },
          to: { x: -14, y: 5, z: 14, tx: -6, ty: 1.5, tz: 6 },
        },
      },
      {
        id: 'ch3-mission-escape',
        kind: 'mission',
        missionId: 'escape',
        title: 'Schmutzige Fracht',
        briefing: 'Fliehe zum Tarnort bei Aurora Park und warte, bis die Fahndung abklingt.',
      },
      {
        id: 'ch3-decision-finale',
        kind: 'decision',
        decisionId: 'finale',
        prompt: 'Alles steht auf dem Spiel. Wie endet deine Nacht?',
        options: [
          { id: 'aussage', label: 'Aussage bei der Polizei', hint: 'Du packst aus und bringst alle ins Gefängnis.' },
          { id: 'krone', label: 'Die Krone nehmen', hint: 'Du übernimmst Neon Bay – mit Kalle an deiner Seite.' },
          { id: 'flucht', label: 'Untertauchen', hint: 'Du verschwindest in der Nacht.' },
        ],
      },
      {
        id: 'ch3-summary',
        kind: 'chapterSummary',
        chapterLabel: 'Kapitel 3',
        title: 'Letzte Runde',
        text: 'Kapitel 3 abgeschlossen. In der Altstadt wartet ein neuer Fall auf dich.',
      },
    ],
  },
  {
    id: 'kronen-und-kugeln',
    number: 4,
    title: 'Kronen und Kugeln',
    subtitle: 'Intrigen, ein Mordfall und eine Anklage in der Altstadt.',
    beats: [
      {
        id: 'ch4-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 4',
        title: 'Kronen und Kugeln',
        subtitle: 'Die Altstadt schweigt. Aber nicht mehr lange.',
        durationSec: 3,
      },
      {
        id: 'ch4-ida-intro',
        kind: 'dialogue',
        speaker: 'Kommissarin Ida Kern',
        portrait: 'IK',
        lines: [
          'Ich bin Ida Kern von der Polizeiwache Altstadt. Du bist neu hier – gut.',
          'Am Marktplatz ist ein Mann verschwunden. Die Spuren führen durch das Rathaus und das Restaurant Krone & Kelle.',
          'Hör dich um, aber mach kein Aufsehen. Die halbe Altstadt steckt mit drin.',
        ],
        camera: {
          id: 'cam-ch4-intro',
          durationSec: 6,
          from: { x: -70, y: 14, z: -700, tx: -40, ty: 2, tz: -680 },
          to: { x: -20, y: 7, z: -672, tx: -40, ty: 1.5, tz: -680 },
        },
      },
      {
        id: 'ch4-ida-radio',
        kind: 'radio',
        speaker: 'Ida Kern',
        channel: 'FUNK',
        lines: [
          'Erste Spur: Der Zeuge sitzt im Krone & Kelle. Sei vorsichtig, die Wache beobachtet den Marktplatz.',
          'Bring mir die Notiz. Dann sehen wir weiter.',
        ],
      },
      {
        id: 'ch4-mission-fluesterpost',
        kind: 'storyMission',
        missionId: 'ch4-fluesterpost',
        title: 'Flüsterpost',
        briefing: 'Marktplatz → Restaurant Krone & Kelle (schleichen) → Polizeiwache Altstadt.',
      },
      {
        id: 'ch4-reward-fluesterpost',
        kind: 'reward',
        title: 'Belohnung: Flüsterpost',
        text: 'Ida legt dir einen Umschlag auf den Tresen. Die Spur ist heiß.',
        cash: 450,
      },
      {
        id: 'ch4-mara-radio',
        kind: 'radio',
        speaker: 'Mara',
        channel: 'FUNK',
        lines: [
          'Am Marktplatz ist es eskaliert. Ein Mordfall – und die Schützen sind noch da.',
          'Schieß zurück, aber bleib in Deckung. Und sichere die Beweise am Kronenturm.',
        ],
        camera: {
          id: 'cam-ch4-spur',
          durationSec: 5,
          from: { x: -50, y: 16, z: -704, tx: -40, ty: 1.5, tz: -680 },
          to: { x: 30, y: 9, z: -690, tx: 60, ty: 3, tz: -680 },
        },
      },
      {
        id: 'ch4-mission-kalte-spur',
        kind: 'storyMission',
        missionId: 'ch4-kalte-spur',
        title: 'Kalte Spur',
        briefing: 'Geh in Deckung, schalte die Schützen am Markt aus und sichere die Beweise am Kronenturm.',
      },
      {
        id: 'ch4-reward-kalte-spur',
        kind: 'reward',
        title: 'Belohnung: Kalte Spur',
        text: 'Die Beweise sind gesichert. Jetzt fehlt nur noch der Zeuge.',
        cash: 550,
      },
      {
        id: 'ch4-mission-fussjagd',
        kind: 'storyMission',
        missionId: 'ch4-fussjagd',
        title: 'Verfolgung zu Fuß',
        briefing: 'Verfolg den Zeugen zu Fuß über den Kronenring und bring ihn zur Wache.',
      },
      {
        id: 'ch4-mission-motorradjagd',
        kind: 'storyMission',
        missionId: 'ch4-motorradjagd',
        title: 'Motorradjagd',
        briefing: 'Schnapp dir das Motorrad und jag den Fluchtwagen durch fünf Checkpoints der Altstadt.',
      },
      {
        id: 'ch4-reward-motorradjagd',
        kind: 'reward',
        title: 'Belohnung: Motorradjagd',
        text: 'Der Fluchtwagen steht. Das Motorrad gehört jetzt dir – samt Garage-Platz.',
        cash: 650,
        vehicleSpecId: 'roadRebel',
        vehicleName: 'Road Rebel',
      },
      {
        id: 'ch4-kalle-radio',
        kind: 'radio',
        speaker: 'Kalle',
        channel: 'FUNK',
        lines: [
          'Die Wache Altstadt wird gestürmt. Die wollen die Beweise verschwinden lassen!',
          'Halt sie auf. Im Waffenschrank liegt eine Schrotflinte – die kannste gebrauchen.',
        ],
        camera: {
          id: 'cam-ch4-wache',
          durationSec: 5,
          from: { x: 210, y: 12, z: -700, tx: 169, ty: 2, tz: -680 },
          to: { x: 185, y: 6, z: -690, tx: 169, ty: 1.5, tz: -680 },
        },
      },
      {
        id: 'ch4-mission-schrotflinte',
        kind: 'storyMission',
        missionId: 'ch4-schrotflinte',
        title: 'Überfall mit der Schrotflinte',
        briefing: 'Deckung vor der Wache, zwei Wellen Angreifer aufhalten, Schrotflinte aus dem Waffenschrank holen.',
      },
      {
        id: 'ch4-reward-schrotflinte',
        kind: 'reward',
        title: 'Belohnung: Schrotflinte',
        text: 'Die Wache hält. Die Schrotflinte ist ab jetzt in deinem Waffenslot (Taste 4).',
        cash: 700,
        weaponId: 'shotgun',
        weaponName: 'Schrotflinte',
      },
      {
        id: 'ch4-mission-anklage',
        kind: 'storyMission',
        missionId: 'ch4-anklage',
        title: 'Wen beschuldigst du?',
        briefing: 'Geh zur Polizeiwache Altstadt und entscheide, wen du im Fall am Marktplatz beschuldigst.',
      },
      {
        id: 'ch4-reward-anklage',
        kind: 'reward',
        title: 'Belohnung: Anklage',
        text: 'Die Akte ist geschlossen. Deine Anklage wird Neon Bay noch verfolgen.',
        cash: 750,
      },
      {
        id: 'ch4-outro',
        kind: 'dialogue',
        speaker: 'Kommissarin Ida Kern',
        portrait: 'IK',
        lines: [
          'Das war erst der Anfang. Auf dem Neon Strip zieht jemand ganz eigene Fäden.',
          'Ein Kontakt namens Vince hat nach dir gefragt. Sei vorsichtig – er spielt gern doppelt.',
        ],
        camera: {
          id: 'cam-ch4-outro',
          durationSec: 5,
          from: { x: 190, y: 9, z: -668, tx: 169, ty: 1.5, tz: -680 },
          to: { x: 176, y: 4, z: -674, tx: 169, ty: 1.5, tz: -680 },
        },
      },
      {
        id: 'ch4-summary',
        kind: 'chapterSummary',
        chapterLabel: 'Kapitel 4',
        title: 'Kronen und Kugeln',
        text: 'Kapitel 4 abgeschlossen. Der Neon Strip ruft – Vince wartet am Kino.',
      },
    ],
  },
  {
    id: 'neon-strip',
    number: 5,
    title: 'Neon Strip',
    subtitle: 'Casino, Rennen und ein Kontakt, der doppelt spielt.',
    beats: [
      {
        id: 'ch5-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 5',
        title: 'Neon Strip',
        subtitle: 'Hier leuchtet alles – auch die Lügen.',
        durationSec: 3,
      },
      {
        id: 'ch5-vince-intro',
        kind: 'dialogue',
        speaker: 'Vince Marlow',
        portrait: 'VM',
        lines: [
          'Vince Marlow. Türen, Karten, Autos – ich bin der Mann für den Neon Strip.',
          'Im Casino Neon Bay liegt genug auf dem Tisch, dass sich ein kleiner Überfall lohnt.',
          'Ein Tipp: Wer am Tisch die Nerven verliert, verliert alles. Also bleib ruhig.',
        ],
        camera: {
          id: 'cam-ch5-intro',
          durationSec: 6,
          from: { x: 608, y: 15, z: -150, tx: 646, ty: 3, tz: -120 },
          to: { x: 626, y: 7, z: -134, tx: 646, ty: 2, tz: -120 },
        },
      },
      {
        id: 'ch5-vince-radio',
        kind: 'radio',
        speaker: 'Vince',
        channel: 'FUNK',
        lines: [
          'Kopfhörer rein: Erst rein ins Casino, dann den Einsatz am Tisch verdoppeln.',
          'Und wenn die Wachen kommen – nicht zimperlich.',
        ],
      },
      {
        id: 'ch5-mission-casino-glueck',
        kind: 'storyMission',
        missionId: 'ch5-casino-glueck',
        title: 'Casino-Ueberfall',
        briefing: 'Casino Neon Bay: am Tisch die Nerven behalten, Foyer sichern, Tresor leeren.',
      },
      {
        id: 'ch5-reward-casino-glueck',
        kind: 'reward',
        title: 'Belohnung: Casino-Ueberfall',
        text: 'Der Tresor ist leer und Vince grinst. Der Einsatz ist deiner.',
        cash: 900,
      },
      {
        id: 'ch5-mission-neon-rennen',
        kind: 'storyMission',
        missionId: 'ch5-neon-rennen',
        title: 'Neon-Rennen',
        briefing: 'Rennen auf dem Neon Strip: fünf Checkpoints mit dem Vipera RS, bevor die Zeit abläuft.',
      },
      {
        id: 'ch5-reward-neon-rennen',
        kind: 'reward',
        title: 'Belohnung: Neon-Rennen',
        text: 'Die Menge tobt. Auf dem Neon Strip kennt dich jetzt jeder.',
        cash: 1000,
      },
      {
        id: 'ch5-vince-radio2',
        kind: 'radio',
        speaker: 'Vince',
        channel: 'FUNK',
        lines: [
          'Ein Kurier fährt vom Kino zum Riesenrad. Fahr hinterher und schau dir die Übergabe an.',
          'Was du dort siehst, gefällt dir vielleicht nicht.',
        ],
        camera: {
          id: 'cam-ch5-rad',
          durationSec: 5,
          from: { x: 620, y: 14, z: -470, tx: 680, ty: 14, tz: -440 },
          to: { x: 650, y: 8, z: -456, tx: 680, ty: 10, tz: -440 },
        },
      },
      {
        id: 'ch5-mission-vince-auftrag',
        kind: 'storyMission',
        missionId: 'ch5-vince-auftrag',
        title: 'Vinces Kurier',
        briefing: 'Fahr zum Kino, verfolg den Kurier zum Riesenrad und beobachte die Übergabe.',
      },
      {
        id: 'ch5-mission-verrat',
        kind: 'storyMission',
        missionId: 'ch5-verrat',
        title: 'Verrat',
        briefing: 'Am Neonrad warten Vinces Leute. Entscheide, wie du mit dem Verrat umgehst, und wehr dich.',
      },
      {
        id: 'ch5-reward-verrat',
        kind: 'reward',
        title: 'Belohnung: Verrat',
        text: 'Der Hinterhalt ist vorbei. Vince wird sich an deine Entscheidung erinnern.',
        cash: 1100,
      },
      {
        id: 'ch5-mara-radio',
        kind: 'radio',
        speaker: 'Mara',
        channel: 'FUNK',
        lines: [
          'Der Alarm im Casino hat die ganze Stadt geweckt. Die Fahndung läuft heiß – vier Sterne!',
          'Bring den Vipera RS in die Tiefgarage in der Lagunenbucht. Beeil dich!',
        ],
        camera: {
          id: 'cam-ch5-escape',
          durationSec: 5,
          from: { x: 600, y: 13, z: -380, tx: 640, ty: 2, tz: -400 },
          to: { x: 622, y: 6, z: -392, tx: 640, ty: 2, tz: -400 },
        },
      },
      {
        id: 'ch5-mission-fahndungsspitze',
        kind: 'storyMission',
        missionId: 'ch5-fahndungsspitze',
        title: 'Flucht mit Fahndungsspitze',
        briefing: 'Fahndung läuft heiß: Bring den Vipera RS in die Lagunenbucht und verschwinde in der Tiefgarage.',
      },
      {
        id: 'ch5-reward-fahndungsspitze',
        kind: 'reward',
        title: 'Belohnung: Flucht',
        text: 'Motor aus, Licht aus. Die Fahndung verliert deine Spur.',
        cash: 1200,
      },
      {
        id: 'ch5-mission-doppelspiel',
        kind: 'storyMission',
        missionId: 'ch5-doppelspiel',
        title: 'Doppelspiel',
        briefing: 'Triff Vince im Kino, halte den Hinterhalt auf und fliehe zum Anleger an der Lagune.',
      },
      {
        id: 'ch5-reward-doppelspiel',
        kind: 'reward',
        title: 'Belohnung: Doppelspiel',
        text: 'Vince ist raus – der Vipera RS steht jetzt in deiner Garage.',
        cash: 1300,
        vehicleSpecId: 'viperaRS',
        vehicleName: 'Vipera RS',
      },
      {
        id: 'ch5-outro',
        kind: 'dialogue',
        speaker: 'Vince Marlow',
        portrait: 'VM',
        lines: [
          'Ich gebe zu: Ich habe falsch gespielt. Aber jetzt spielen wir auf derselben Seite.',
          'Ida hat herausgefunden, wo die Gegenseite steckt: im Lindenstadion. Das Finale gehört dir.',
        ],
        camera: {
          id: 'cam-ch5-outro',
          durationSec: 5,
          from: { x: 620, y: 9, z: 54, tx: 646, ty: 1.5, tz: 40 },
          to: { x: 634, y: 4, z: 46, tx: 646, ty: 1.5, tz: 40 },
        },
      },
      {
        id: 'ch5-summary',
        kind: 'chapterSummary',
        chapterLabel: 'Kapitel 5',
        title: 'Neon Strip',
        text: 'Kapitel 5 abgeschlossen. Das Finale wartet in Lindenpark und am Kronenturm.',
      },
    ],
  },
  {
    id: 'finale-lindenpark',
    number: 6,
    title: 'Finale Lindenpark',
    subtitle: 'Stadion, Kronenturm, Lagune – und dein Ende.',
    beats: [
      {
        id: 'ch6-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 6',
        title: 'Finale Lindenpark',
        subtitle: 'Alles läuft auf eine letzte Nacht hinaus.',
        durationSec: 3,
      },
      {
        id: 'ch6-ida-intro',
        kind: 'dialogue',
        speaker: 'Kommissarin Ida Kern',
        portrait: 'IK',
        lines: [
          'Wir haben sie: Die Zentrale liegt im Lindenstadion. SWAT hält den Vorplatz.',
          'Hol die Akte. Danach entscheidest du, wie Neon Bay ausgeht – und ich stehe daneben.',
        ],
        camera: {
          id: 'cam-ch6-intro',
          durationSec: 6,
          from: { x: -670, y: 16, z: -340, tx: -680, ty: 4, tz: -360 },
          to: { x: -652, y: 8, z: -368, tx: -680, ty: 3, tz: -360 },
        },
      },
      {
        id: 'ch6-ida-radio',
        kind: 'radio',
        speaker: 'Ida Kern',
        channel: 'FUNK',
        lines: [
          'Stadion-Vorplatz: SWAT in zwei Wellen. Bleib in Deckung und hol die Akte aus dem Stadion.',
          'Wir zählen auf dich.',
        ],
      },
      {
        id: 'ch6-mission-stadion-sturm',
        kind: 'storyMission',
        missionId: 'ch6-stadion-sturm',
        title: 'Sturm aufs Lindenstadion',
        briefing: 'Vorplatz sicherm, SWAT in zwei Wellen aufhalten, Akte aus dem Stadion holen.',
      },
      {
        id: 'ch6-reward-stadion-sturm',
        kind: 'reward',
        title: 'Belohnung: Lindenstadion',
        text: 'Die Akte nennt einen Ort: den Kronenturm in der Altstadt.',
        cash: 1400,
      },
      {
        id: 'ch6-kalle-radio',
        kind: 'radio',
        speaker: 'Kalle',
        channel: 'FUNK',
        lines: [
          'Der Kronenturm ist ihre letzte Festung. Oben warten Schützen.',
          'Ersteig den Turm und räum die Plattform. Ich schick dir Verstärkung, sobald ich kann.',
        ],
        camera: {
          id: 'cam-ch6-turm',
          durationSec: 5,
          from: { x: 70, y: 26, z: -650, tx: 120, ty: 22, tz: -680 },
          to: { x: 100, y: 14, z: -664, tx: 120, ty: 16, tz: -680 },
        },
      },
      {
        id: 'ch6-mission-kronenturm',
        kind: 'storyMission',
        missionId: 'ch6-kronenturm',
        title: 'Der Kronenturm',
        briefing: 'Turm ersteigen und die Schützen auf der Plattform in zwei Wellen ausschalten.',
      },
      {
        id: 'ch6-reward-kronenturm',
        kind: 'reward',
        title: 'Belohnung: Kronenturm',
        text: 'Die Plattform ist gesichert. Doch die Fahndung schickt ihren Heli.',
        cash: 1500,
      },
      {
        id: 'ch6-mission-heli-flucht',
        kind: 'storyMission',
        missionId: 'ch6-heli-flucht',
        title: 'Heli über Lindenpark',
        briefing: 'Helikopter am Helipad Lagune nehmen und unter Fahndung zum Kronenturm fliegen.',
      },
      {
        id: 'ch6-reward-heli-flucht',
        kind: 'reward',
        title: 'Belohnung: Heli-Flucht',
        text: 'Der Heli setzt auf. Der Weg zurück ist abgeschnitten – der Landweg ist dicht.',
        cash: 1600,
      },
      {
        id: 'ch6-mission-lagunenflucht',
        kind: 'storyMission',
        missionId: 'ch6-lagunenflucht',
        title: 'Lagunenflucht',
        briefing: 'Rennboot am Anleger Lagunenbucht nehmen und auf die offene Lagune fliehen.',
      },
      {
        id: 'ch6-reward-lagunenflucht',
        kind: 'reward',
        title: 'Belohnung: Lagunenflucht',
        text: 'Das Boot schneidet durch die Lagune. Jetzt liegt es nur noch an dir.',
        cash: 1700,
      },
      {
        id: 'ch6-mara-radio',
        kind: 'radio',
        speaker: 'Mara',
        channel: 'FUNK',
        lines: [
          'Das ist er, der Kronenturm. Alles, was du getan hast, führt genau hierher.',
          'Was du jetzt entscheidest, schreibt die Geschichte von Neon Bay.',
        ],
        camera: {
          id: 'cam-ch6-finale',
          durationSec: 5,
          from: { x: 60, y: 30, z: -660, tx: 120, ty: 24, tz: -680 },
          to: { x: 108, y: 18, z: -668, tx: 120, ty: 18, tz: -680 },
        },
      },
      {
        id: 'ch6-mission-letzte-entscheidung',
        kind: 'storyMission',
        missionId: 'ch6-letzte-entscheidung',
        title: 'Letzte Entscheidung',
        briefing: 'Geh zum Kronenturm und entscheide, wie Neon Bay endet.',
      },
      {
        id: 'ch6-reward-letzte-entscheidung',
        kind: 'reward',
        title: 'Belohnung: Finale',
        text: 'Die Nacht ist vorbei. Deine Entscheidung gilt.',
        cash: 2000,
      },
      {
        id: 'ch6-summary',
        kind: 'chapterSummary',
        chapterLabel: 'Kapitel 6',
        title: 'Finale Lindenpark',
        text: 'Kapitel 6 abgeschlossen. Eine letzte Spur führt zurück in die Altstadt und an den Hafenkai.',
      },
    ],
  },
  {
    id: 'stille-beute',
    number: 7,
    title: 'Stille Beute',
    subtitle: 'Eine Verfolgung, ein Einbruch, keine Zeugen.',
    beats: [
      {
        id: 'ch7-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 7',
        title: 'Stille Beute',
        subtitle: 'Erst jagen, dann schleichen – ganz leise.',
        durationSec: 3,
      },
      {
        id: 'ch7-ida-intro',
        kind: 'dialogue',
        speaker: 'Kommissarin Ida Kern',
        portrait: 'IK',
        lines: [
          'Ein Kurier fährt mit einem gestohlenen Schlüssel vom Marktplatz zum Hafenkai.',
          'Bleib an ihm dran – er führt uns direkt zum Lagerhaus. Und danach wird es still.',
        ],
        camera: {
          id: 'cam-ch7-intro',
          durationSec: 6,
          from: { x: -150, y: 14, z: -704, tx: -100, ty: 2, tz: -668 },
          to: { x: -88, y: 7, z: -688, tx: -100, ty: 1.5, tz: -668 },
        },
      },
      {
        id: 'ch7-ida-radio',
        kind: 'radio',
        speaker: 'Ida Kern',
        channel: 'FUNK',
        lines: [
          'Der Kurier startet am Marktplatz in Richtung Hafenkai. Verliere ihn nicht aus den Augen.',
          'Fahr nah genug dran, aber mach kein Aufsehen. Die Streifen schauen genau hin.',
        ],
        camera: {
          id: 'cam-ch7-chase',
          durationSec: 5,
          from: { x: -28, y: 12, z: -626, tx: -40, ty: 1.5, tz: -680 },
          to: { x: -64, y: 6, z: -650, tx: -40, ty: 1.5, tz: -680 },
        },
      },
      {
        id: 'ch7-mission-verfolgung',
        kind: 'storyMission',
        missionId: 'ch7-verfolgung',
        title: 'Verfolgungsjagd',
        briefing: 'Verfolg den Kurier vom Marktplatz bis zum Hafenkai – bleib dran, ohne ihn zu verlieren.',
      },
      {
        id: 'ch7-reward-verfolgung',
        kind: 'reward',
        title: 'Belohnung: Verfolgungsjagd',
        text: 'Der Kurier hat den Schlüssel im Lagerhaus Hafenkai versteckt. Jetzt wird es leise.',
        cash: 850,
      },
      {
        id: 'ch7-mara-radio',
        kind: 'radio',
        speaker: 'Mara',
        channel: 'FUNK',
        lines: [
          'Das Lagerhaus am Hafenkai ist bewacht. Ein Alarm und der ganze Einbruch ist geplatzt.',
          'Schleich rein, öffne den Schrank und verschwinde, ohne dass dich jemand sieht.',
        ],
        camera: {
          id: 'cam-ch7-break',
          durationSec: 5,
          from: { x: -206, y: 12, z: 584, tx: -244, ty: 2, tz: 552 },
          to: { x: -226, y: 6, z: 566, tx: -244, ty: 1.5, tz: 552 },
        },
      },
      {
        id: 'ch7-mission-einbruch',
        kind: 'storyMission',
        missionId: 'ch7-einbruch',
        title: 'Stiller Einbruch',
        briefing: 'Schleich ins Lagerhaus am Hafenkai, öffne den Schrank und komm unentdeckt wieder raus.',
      },
      {
        id: 'ch7-reward-einbruch',
        kind: 'reward',
        title: 'Belohnung: Stiller Einbruch',
        text: 'Der Schlüssel ist deiner, kein Alarm, keine Zeugen. Doch draußen werden die Lichter mehr.',
        cash: 950,
      },
      {
        id: 'ch7-ida-radio2',
        kind: 'radio',
        speaker: 'Ida Kern',
        channel: 'FUNK',
        lines: [
          'Die Fahndung ist wach! Bring den Schlüssel zum Tarnort bei Aurora Park.',
          'Schüttle die Streifen ab, bevor sie dich in der Altstadt einkreisen.',
        ],
      },
      {
        id: 'ch7-mission-flucht',
        kind: 'storyMission',
        missionId: 'ch7-flucht',
        title: 'Ab durch die Nacht',
        briefing: 'Bring den Schlüssel unter Fahndungsdruck zum Tarnort bei Aurora Park.',
      },
      {
        id: 'ch7-reward-flucht',
        kind: 'reward',
        title: 'Belohnung: Flucht',
        text: 'Der Wagen steht am Tarnort. Der Schlüssel öffnet mehr als nur ein Lager.',
        cash: 1050,
      },
      {
        id: 'ch7-outro',
        kind: 'dialogue',
        speaker: 'Kommissarin Ida Kern',
        portrait: 'IK',
        lines: [
          'Der Schlüssel passt zur Polizeiwache Altstadt. Dort wartet der Ursprung von allem.',
          'Wenn du wirklich ein Ende willst, dann ist es Zeit für einen Showdown.',
        ],
        camera: {
          id: 'cam-ch7-outro',
          durationSec: 5,
          from: { x: 260, y: 10, z: -264, tx: 280, ty: 2, tz: -280 },
          to: { x: 272, y: 5, z: -272, tx: 280, ty: 1.5, tz: -280 },
        },
      },
      {
        id: 'ch7-summary',
        kind: 'chapterSummary',
        chapterLabel: 'Kapitel 7',
        title: 'Stille Beute',
        text: 'Kapitel 7 abgeschlossen. Der Schlüssel führt direkt zur Polizeiwache Altstadt.',
      },
    ],
  },
  {
    id: 'showdown',
    number: 8,
    title: 'Showdown an der Wache',
    subtitle: 'Fahndung, Showdown und eine letzte Entscheidung.',
    beats: [
      {
        id: 'ch8-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 8',
        title: 'Showdown an der Wache',
        subtitle: 'Die Fahndung läuft heiß. Die Nacht hat keine Ausreden mehr.',
        durationSec: 3,
      },
      {
        id: 'ch8-ida-intro',
        kind: 'dialogue',
        speaker: 'Kommissarin Ida Kern',
        portrait: 'IK',
        lines: [
          'Vor der Wache sammeln sich meine eigenen Leute – jemand hat sie gegen dich aufgehetzt.',
          'Die Fahndung läuft auf Hochtouren. Wir treffen uns am Marktplatz und kämpfen uns bis zur Wache durch.',
        ],
        camera: {
          id: 'cam-ch8-intro',
          durationSec: 6,
          from: { x: -110, y: 14, z: -704, tx: -70, ty: 2, tz: -668 },
          to: { x: -68, y: 7, z: -686, tx: -70, ty: 1.5, tz: -668 },
        },
      },
      {
        id: 'ch8-ida-radio',
        kind: 'radio',
        speaker: 'Ida Kern',
        channel: 'FUNK',
        lines: [
          'Die Fahndung ist heiß. Bring Abstand zwischen dich und die Streifen.',
          'Komm mit dem Wagen zum Marktplatz Altstadt – hier ist der Treffpunkt.',
        ],
        camera: {
          id: 'cam-ch8-fahndung',
          durationSec: 5,
          from: { x: -252, y: 13, z: 536, tx: -240, ty: 2, tz: 560 },
          to: { x: -242, y: 6, z: 548, tx: -240, ty: 1.5, tz: 560 },
        },
      },
      {
        id: 'ch8-mission-fahndung',
        kind: 'storyMission',
        missionId: 'ch8-fahndung',
        title: 'Fahndung',
        briefing: 'Entkomme der Fahndung und bring dich zum Marktplatz Altstadt.',
      },
      {
        id: 'ch8-reward-fahndung',
        kind: 'reward',
        title: 'Belohnung: Fahndung',
        text: 'Du hast die Streifen abgehängt. Am Marktplatz wartet Ida mit einem Plan.',
        cash: 1150,
      },
      {
        id: 'ch8-ida-radio2',
        kind: 'radio',
        speaker: 'Ida Kern',
        channel: 'FUNK',
        lines: [
          'Vor der Wache warten sie in zwei Wellen. Hol dir Deckung und halte durch.',
          'Danach musst du entscheiden, wie diese Nacht endet.',
        ],
        camera: {
          id: 'cam-ch8-showdown',
          durationSec: 5,
          from: { x: 96, y: 14, z: -690, tx: 150, ty: 2, tz: -668 },
          to: { x: 128, y: 7, z: -678, tx: 150, ty: 1.5, tz: -668 },
        },
      },
      {
        id: 'ch8-mission-showdown',
        kind: 'storyMission',
        missionId: 'ch8-showdown',
        title: 'Showdown an der Wache',
        briefing: 'Stell dich der Polizei vor der Wache Altstadt, halte durch und triff deine letzte Entscheidung.',
      },
      {
        id: 'ch8-reward-showdown',
        kind: 'reward',
        title: 'Belohnung: Showdown',
        text: 'Der Platz vor der Wache ist still. Deine Entscheidung gilt.',
        cash: 1250,
      },
      {
        id: 'ch8-outro',
        kind: 'dialogue',
        speaker: 'Mara',
        lines: [
          'Egal wie du dich entschieden hast: Neon Bay wird sich an dich erinnern.',
          'Die Nacht ist vorbei. Sieh dir an, welches Ende du erreicht hast.',
        ],
        camera: {
          id: 'cam-ch8-outro',
          durationSec: 5,
          from: { x: 190, y: 11, z: -660, tx: 169, ty: 2, tz: -680 },
          to: { x: 178, y: 6, z: -670, tx: 169, ty: 1.5, tz: -680 },
        },
      },
      {
        id: 'ch8-summary',
        kind: 'chapterSummary',
        chapterLabel: 'Kapitel 8',
        title: 'Showdown an der Wache',
        text: 'Kapitel 8 abgeschlossen. Die Straße ist still – aber noch nicht leer.',
      },
    ],
  },
  {
    id: 'stille-nacht',
    number: 9,
    title: 'Stille Nacht',
    subtitle: 'Kein Schuss, kein Blaulicht. Nur offene Rechnungen.',
    beats: [
      {
        id: 'ch9-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 9',
        title: 'Stille Nacht',
        subtitle: 'Die Nacht ist vorbei. Die Folgen nicht.',
        durationSec: 3,
      },
      {
        id: 'ch9-ida-radio',
        kind: 'radio',
        speaker: 'Kommissarin Ida Kern',
        channel: 'FUNK',
        portrait: 'IK',
        lines: [
          'Die Wache Altstadt ist still. Zu still.',
          'Ruh dich aus. Aber bleib erreichbar.',
        ],
        variants: {
          stellen: [
            'Du hast die Waffe fallen gelassen. Die Akte liegt bei mir.',
            'Die Wache Altstadt ist still. Aber die Straße redet.',
          ],
          deal: [
            'Der Deal steht. Auf Papier bist du frei.',
            'Die Wache Altstadt ist still. Zu still.',
          ],
          flucht: [
            'Du bist weg aus der Altstadt. Die Streifen suchen dich noch.',
            'Bleib unter dem Radar. Ein Fehler reicht.',
          ],
        },
        camera: {
          id: 'cam-ch9-ida',
          durationSec: 6,
          from: { x: 130, y: 14, z: -700, tx: 169, ty: 2, tz: -680 },
          to: { x: 152, y: 7, z: -686, tx: 169, ty: 1.5, tz: -680 },
        },
      },
      {
        id: 'ch9-mara',
        kind: 'dialogue',
        speaker: 'Mara',
        lines: [
          'Sitzt du noch. Gut. Ich bau dir was Neues auf.',
          'Kein Sturmangriff. Erst schauen, dann handeln.',
        ],
        variants: {
          stellen: [
            'Du hast dich gestellt. Ich hätte es nicht getan.',
            'Aber die Straße respektiert es. Das ist auch was wert.',
          ],
          deal: [
            'Ein Deal mit der Staatsanwaltschaft. Schläuer, als ich dachte.',
            'Die Straße nennt dich einen Verräter. Die Straße redet viel.',
          ],
          flucht: [
            'Du bist abgehauen. Ich hab dich gedeckt, so gut es geht.',
            'Jetzt schulden uns beide was. Wir zahlen es zurück.',
          ],
        },
        camera: {
          id: 'cam-ch9-mara',
          durationSec: 6,
          from: { x: -180, y: 12, z: -60, tx: -160, ty: 2, tz: -80 },
          to: { x: -166, y: 6, z: -72, tx: -160, ty: 1.5, tz: -80 },
        },
      },
      {
        id: 'ch9-kalle',
        kind: 'dialogue',
        speaker: 'Kalle',
        portrait: 'KA',
        lines: [
          'Meine Werkstatt läuft. Die Stadt atmet durch.',
          'Aber irgendwer räumt gerade auf. Und zwar nicht wir.',
        ],
        variants: {
          stellen: [
            'Du hast dich stellen wollen. Ich hab nichts gesagt. Kein Wort.',
            'Und ich sag dir was: Es war die richtige Wahl.',
          ],
          deal: [
            'Du hast geredet. Die Staatsanwaltschaft hat alles mitschrieben.',
            'Pass auf, dass mein Name nicht in dem Papier auftaucht.',
          ],
          flucht: [
            'Du bist abgehauen. Ich hab deine Spuren verwischt.',
            'Das kostet extra. Und irgendwann kassiere ich.',
          ],
        },
      },
      {
        id: 'ch9-vince',
        kind: 'dialogue',
        speaker: 'Vince Marlow',
        portrait: 'VM',
        lines: [
          'Neon Strip schläft nie. Aber heute ist es ruhig.',
          'Das gefällt mir nicht. Jemand zieht Fäden im Hintergrund.',
        ],
        variants: {
          stellen: [
            'Du hast dich gestellt. Mutig. Dumm, aber mutig.',
            'Die Leute an den Tischen reden schon von dir.',
          ],
          deal: [
            'Dein Deal mit der Wache macht mir Sorgen.',
            'Wenn du singst, singst du besser schön. Verstehst du?',
          ],
          flucht: [
            'Du tauchst unter und kommst zu mir? Gewagt.',
            'Die Fahndung sucht dich. Und ich hab ein Foto von dir.',
          ],
        },
      },
      {
        id: 'ch9-summary',
        kind: 'chapterSummary',
        chapterLabel: 'Kapitel 9',
        title: 'Stille Nacht',
        text: 'Kapitel 9 abgeschlossen. Morgen geht keiner mehr nach Hause, wie er gekommen ist.',
      },
    ],
  },
  {
    id: 'letztes-spiel',
    number: 10,
    title: 'Das letzte Spiel',
    subtitle: 'Vorbereitung, Durchführung, Abrechnung.',
    beats: [
      {
        id: 'ch10-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 10',
        title: 'Das letzte Spiel',
        subtitle: 'Heute endet alles. Diesmal wirklich.',
        durationSec: 3,
      },
      {
        id: 'ch10-ida-radio',
        kind: 'radio',
        speaker: 'Kommissarin Ida Kern',
        channel: 'FUNK',
        portrait: 'IK',
        lines: [
          'Wir schlagen zu. Erst die Vorbereitung, dann der Schlag.',
          'Die Wache gibt dir den Schlüssel zum Waffenschrank. Danach bist du auf dich gestellt.',
        ],
        camera: {
          id: 'cam-ch10-vorbereitung',
          durationSec: 6,
          from: { x: 140, y: 14, z: -702, tx: 169, ty: 2, tz: -680 },
          to: { x: 160, y: 7, z: -688, tx: 169, ty: 1.5, tz: -680 },
        },
      },
      {
        id: 'ch10-mara-radio',
        kind: 'radio',
        speaker: 'Mara',
        channel: 'FUNK',
        lines: [
          'Ich geb dir das Signal. Aber diesmal führt der Weg nicht nur in die Stadt.',
          'Kalle hält die Schrauben fest, Vince hält die Leute ruhig. Und Ida hält die Akte.',
        ],
        camera: {
          id: 'cam-ch10-vorbereitung2',
          durationSec: 5,
          from: { x: 100, y: 12, z: -660, tx: 130, ty: 2, tz: -672 },
          to: { x: 118, y: 6, z: -668, tx: 130, ty: 1.5, tz: -672 },
        },
      },
      {
        id: 'ch10-mission-vorbereitung',
        kind: 'storyMission',
        missionId: 'ch10-vorbereitung',
        title: 'Vorbereitung',
        briefing: 'Hol dir an der Wache Altstadt die Ausrüstung, triff Kalle in seiner Werkstatt und Vince am Neonrad. Bleib unauffällig.',
      },
      {
        id: 'ch10-reward-vorbereitung',
        kind: 'reward',
        title: 'Belohnung: Vorbereitung',
        text: 'Ausrüstung, Wagen, Rückendeckung. Es fehlt nur noch der Schlag.',
        cash: 1500,
      },
      {
        id: 'ch10-kalle-radio',
        kind: 'radio',
        speaker: 'Kalle',
        channel: 'FUNK',
        lines: [
          'Der Wagen steht warm. Motor nicht abwürgen, das ist mein Ernst.',
          'Und wenn es schiefgeht: Der Hinterausgang am Hafenkai ist offen.',
        ],
      },
      {
        id: 'ch10-mission-durchfuehrung',
        kind: 'storyMission',
        missionId: 'ch10-durchfuehrung',
        title: 'Das letzte Spiel',
        briefing: 'Sturm auf den Kronenturm, zwei Wellen ausschalten, die Akte sichern, der Fahndung entkommen und sich am Hafenkai zur Abrechnung treffen.',
      },
      {
        id: 'ch10-reward-durchfuehrung',
        kind: 'reward',
        title: 'Belohnung: Das letzte Spiel',
        text: 'Der Staub legt sich. Alle stehen am Hafenkai. Jetzt entscheidest du.',
        cash: 3000,
      },
      {
        id: 'ch10-vince-radio',
        kind: 'radio',
        speaker: 'Vince Marlow',
        channel: 'FUNK',
        portrait: 'VM',
        lines: [
          'Alle warten auf dich. Ida mit der Akte, Kalle mit dem Wagen, Mara mit dem Funkgerät.',
          'Ein Wort von dir, und Neon Bay gehört dir. Oder du machst reinen Tisch. Deine Wahl.',
        ],
        camera: {
          id: 'cam-ch10-abrechnung',
          durationSec: 6,
          from: { x: -220, y: 14, z: 580, tx: -240, ty: 2, tz: 560 },
          to: { x: -232, y: 7, z: 568, tx: -240, ty: 1.5, tz: 560 },
        },
      },
      {
        id: 'ch10-decision',
        kind: 'decision',
        decisionId: 'finale10',
        prompt: 'Die Abrechnung am Hafenkai. Wie endet deine Geschichte in Neon Bay?',
        options: [
          { id: 'sauber', label: 'Sauber raus', hint: 'Übergib Akte und Waffe. Reinen Tisch machen, ohne Deal, ohne Krone.' },
          { id: 'krone', label: 'Die Stadt gehört dir', hint: 'Nimm die Krone. Von der Lagune bis zum Hafen läuft alles über dich.' },
          { id: 'untertauchen', label: 'Untertauchen', hint: 'Verschwinde in der Nacht. Kein Name, kein Gesicht, keine Spur.' },
        ],
      },
      {
        id: 'ch10-summary',
        kind: 'chapterSummary',
        chapterLabel: 'Kapitel 10',
        title: 'Das letzte Spiel',
        text: 'Alle Kapitel abgeschlossen. Neon Bay gehört dir – oder du bist raus.',
      },
      {
        id: 'ch10-ending',
        kind: 'ending',
      },
    ],
  },
  {
    id: 'neues-eisenkai',
    number: 11,
    title: 'Neues Eisenkai',
    subtitle: 'Ein neuer Besitzer, drei Aufträge, ein altes Gesicht.',
    beats: [
      {
        id: 'ch11-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 11',
        title: 'Neues Eisenkai',
        subtitle: 'Die Stadt soll neu gebaut werden. Ob du willst oder nicht.',
        durationSec: 3,
      },
      {
        id: 'ch11-intro',
        kind: 'dialogue',
        speaker: 'Mara',
        lines: [
          'Eisenkai hat einen neuen Besitzer. Er heißt Elias Dorn und kauft gerade alles auf.',
          'Er will die Stadt umbauen. Und er hat sich ausgerechnet dich dafür ausgesucht.',
        ],
        variants: {
          sauber: [
            'Du bist sauber raus. Deshalb traut Dorn dir: Ein Mann ohne Krone ist leicht zu kaufen.',
            'Eisenkai hat einen neuen Besitzer. Er heißt Elias Dorn und will die Stadt umbauen.',
          ],
          krone: [
            'Die Stadt gehört dir – noch. Jetzt tritt Elias Dorn auf den Plan und will sie umbauen.',
            'Er hat Geld wie Wasser und duldet neben sich keinen zweiten Herrn.',
          ],
          untertauchen: [
            'Du wolltest verschwinden. Dorn hat dich trotzdem gefunden.',
            'Eisenkai hat einen neuen Besitzer. Er heißt Elias Dorn und will die Stadt umbauen.',
          ],
        },
        camera: {
          id: 'cam-ch11-intro',
          durationSec: 6,
          from: { x: -300, y: 16, z: 620, tx: -240, ty: 3, tz: 560 },
          to: { x: -270, y: 8, z: 590, tx: -240, ty: 2, tz: 560 },
        },
      },
      {
        id: 'ch11-dorn-radio',
        kind: 'radio',
        speaker: 'Elias Dorn',
        channel: 'FUNK',
        portrait: 'ED',
        lines: [
          'Guten Abend. Ich bin Elias Dorn, der neue Besitzer von Eisenkai.',
          'Meine Leute fahren gleich mit den Bauplänen los. Fahr hinterher und sieh zu, wohin sie gehören.',
        ],
        camera: {
          id: 'cam-ch11-dorn',
          durationSec: 5,
          from: { x: -200, y: 14, z: 520, tx: -240, ty: 2, tz: 480 },
          to: { x: -220, y: 7, z: 500, tx: -240, ty: 1.5, tz: 480 },
        },
      },
      {
        id: 'ch11-mission-verfolgung',
        kind: 'storyMission',
        missionId: 'ch11-verfolgung',
        title: 'Verfolgung durch Eisenkai',
        briefing: 'Dorns Wagen fährt mit den Bauplänen los. Bleib mit dem Auto dran, ohne ihn zu verlieren.',
      },
      {
        id: 'ch11-reward-verfolgung',
        kind: 'reward',
        title: 'Belohnung: Verfolgung',
        text: 'Der Wagen hält am Werksparkplatz im Industriegebiet Ost. Dort liegen die Pläne in einem Büro.',
        cash: 2200,
      },
      {
        id: 'ch11-kalle-radio',
        kind: 'radio',
        speaker: 'Kalle',
        channel: 'FUNK',
        lines: [
          'Ich hab mir den Wagen angesehen. Die Pläne wandern in den Bürocontainer am Werksparkplatz.',
          'Wenn du sie willst, musst du leise rein. Danach komm zu mir in die Schrauberei.',
        ],
        camera: {
          id: 'cam-ch11-kalle',
          durationSec: 5,
          from: { x: 470, y: 12, z: 400, tx: 518, ty: 2, tz: 344 },
          to: { x: 496, y: 6, z: 370, tx: 518, ty: 1.5, tz: 344 },
        },
      },
      {
        id: 'ch11-mission-einbruch',
        kind: 'storyMission',
        missionId: 'ch11-einbruch',
        title: 'Einbruch ins Büro',
        briefing: 'Schleich zum Bürocontainer am Werksparkplatz und sichere Dorns Baupläne, ohne gesehen zu werden.',
      },
      {
        id: 'ch11-reward-einbruch',
        kind: 'reward',
        title: 'Belohnung: Einbruch',
        text: 'Die Pläne zeigen: Dorn will ganz Eisenkai und das Industriegebiet Ost platt machen. Kalle kennt mehr.',
        cash: 2400,
      },
      {
        id: 'ch11-mission-gespraech',
        kind: 'storyMission',
        missionId: 'ch11-gespraech',
        title: 'Gespräch mit Kalle',
        briefing: 'Fahr zurück nach Eisenkai und sprich in der Schrauberei mit einem alten Bekannten: Kalle.',
      },
      {
        id: 'ch11-reward-gespraech',
        kind: 'reward',
        title: 'Belohnung: Gespräch',
        text: 'Kalle weiß, wo Dorn als Nächstes zuschlägt: im Industriegebiet Ost.',
        cash: 2000,
      },
      {
        id: 'ch11-outro',
        kind: 'dialogue',
        speaker: 'Kalle',
        portrait: 'KA',
        lines: [
          'Dorn trifft sich morgen mit seinen Leuten im Industriegebiet Ost.',
          'Mara und Ida sind dabei. Diesmal entscheidest du, wie es mit der Stadt weitergeht.',
        ],
      },
      {
        id: 'ch11-summary',
        kind: 'chapterSummary',
        chapterLabel: 'Kapitel 11',
        title: 'Neues Eisenkai',
        text: 'Kapitel 11 abgeschlossen. Dorn wartet im Industriegebiet Ost.',
      },
    ],
  },
  {
    id: 'finale-ost',
    number: 12,
    title: 'Finale Industriegebiet Ost',
    subtitle: 'Konfrontation und die letzte Entscheidung.',
    beats: [
      {
        id: 'ch12-card',
        kind: 'chapterCard',
        chapterLabel: 'Kapitel 12',
        title: 'Finale Industriegebiet Ost',
        subtitle: 'Zwischen Fabrikhallen und Containern endet alles.',
        durationSec: 3,
      },
      {
        id: 'ch12-ida-radio',
        kind: 'radio',
        speaker: 'Kommissarin Ida Kern',
        channel: 'FUNK',
        portrait: 'IK',
        lines: [
          'Dorn steht mit seinen Leuten am Containerhof im Industriegebiet Ost.',
          'Wir stellen ihn. Diesmal ist die Polizei auf deiner Seite – aber töten will Dorn jeden, der sich ihm in den Weg stellt.',
        ],
        camera: {
          id: 'cam-ch12-ida',
          durationSec: 6,
          from: { x: 360, y: 16, z: 470, tx: 416, ty: 3, tz: 425 },
          to: { x: 390, y: 8, z: 448, tx: 416, ty: 2, tz: 425 },
        },
      },
      {
        id: 'ch12-mission-konfrontation',
        kind: 'storyMission',
        missionId: 'ch12-konfrontation',
        title: 'Konfrontation im Industriegebiet Ost',
        briefing: 'Stell dich Dorns Leuten am Containerhof, halte in Deckung durch und stell den neuen Besitzer im Bürocontainer zur Rede.',
      },
      {
        id: 'ch12-reward-konfrontation',
        kind: 'reward',
        title: 'Belohnung: Konfrontation',
        text: 'Dorns Leute sind geschlagen. Im Büro liegt ein Koffer mit dem Geld für den Umbau. Und Dorn wartet auf dein Wort.',
        cash: 5000,
      },
      {
        id: 'ch12-mara-radio',
        kind: 'radio',
        speaker: 'Mara',
        channel: 'FUNK',
        lines: [
          'Der Koffer liegt offen. Dorn sagt, das Geld gehört dem, der es nimmt.',
          'Aber Ida und Kalle stehen draußen. Die Stadt braucht immer noch jemanden, der bleibt.',
        ],
        camera: {
          id: 'cam-ch12-mara',
          durationSec: 5,
          from: { x: 500, y: 12, z: 370, tx: 518, ty: 2, tz: 342 },
          to: { x: 508, y: 6, z: 356, tx: 518, ty: 1.5, tz: 342 },
        },
      },
      {
        id: 'ch12-decision',
        kind: 'decision',
        decisionId: 'finale12',
        prompt: 'Dorn wartet. Der Koffer liegt offen. Was tust du?',
        options: [
          { id: 'geld', label: 'Geld nehmen und verschwinden', hint: 'Nimm Dorns Koffer und verlasse Neon Bay für immer.' },
          { id: 'bleiben', label: 'Bleiben und die Stadt beschützen', hint: 'Lass das Geld liegen und stell dich zu Ida und Kalle.' },
        ],
      },
      {
        id: 'ch12-schluss',
        kind: 'dialogue',
        speaker: 'Mara',
        lines: [
          'Der Wind dreht über dem Industriegebiet Ost.',
          'Was du jetzt tust, bleibt.',
        ],
        variants: {
          geld: [
            'Du nimmst den Koffer. Dorn lacht nicht – er nickt nur.',
            'Mara funkt: „Der Wagen steht am Südtor. Keine Spur. Kein Name.“',
            'Hinter dir gehen im Industriegebiet Ost die Lichter aus.',
          ],
          bleiben: [
            'Du lässt den Koffer liegen und stellst dich neben Ida und Kalle.',
            'Dorn begreift, dass sich die Stadt diesmal nicht kaufen lässt.',
            'Über dem Industriegebiet Ost geht die Sonne auf.',
          ],
        },
        camera: {
          id: 'cam-ch12-schluss',
          durationSec: 6,
          from: { x: 430, y: 20, z: 520, tx: 440, ty: 3, tz: 425 },
          to: { x: 400, y: 10, z: 470, tx: 440, ty: 2, tz: 425 },
        },
      },
      {
        id: 'ch12-summary',
        kind: 'chapterSummary',
        chapterLabel: 'Kapitel 12',
        title: 'Finale Industriegebiet Ost',
        text: 'Alle Kapitel abgeschlossen. Du hast entschieden, was aus Neon Bay wird.',
      },
      {
        id: 'ch12-ending',
        kind: 'ending',
      },
    ],
  },
];

export const STORY_ENDING_ORDER: readonly StoryEndingId[] = [
  'kronenwaechter',
  'neon-koenig',
  'kronzeuge',
  'lagunenlegende',
  'nachtfalter',
  'sauber',
  'stadt',
  'untergetaucht',
  'beute',
  'waechter',
];

export const STORY_ENDINGS: Readonly<Record<StoryEndingId, StoryEndingDef>> = {
  kronenwaechter: {
    id: 'kronenwaechter',
    title: 'Kronenwaechter',
    subtitle: 'Die Krone bleibt, wo sie hingehört.',
    description:
      'Du hast den richtigen Namen genannt, die Akte übergeben und nebenbei genug Nebenjobs erledigt, dass ganz Neon Bay hinter dir steht. Der Kronenturm leuchtet wieder – als Wahrzeichen einer Stadt, die aufgeräumt hat.',
    scene: [
      'Der Kronenturm leuchtet. Die Akte liegt bei Ida.',
      'Zum ersten Mal seit Jahren schläft die Altstadt ruhig.',
    ],
    effectText: 'Kein besonderer Effekt im freien Spiel.',
  },
  'neon-koenig': {
    id: 'neon-koenig',
    title: 'Neon-Koenig',
    subtitle: 'Die Stadt gehört dir.',
    description:
      'Du hast am Kronenturm die Krone genommen. Von der Lagunenbucht bis zum Hafenkai läuft alles über dich. Neon Bay nennt dich den Neon-Koenig.',
    scene: [
      'Die Krone sitzt. Der Neon Strip verneigt sich.',
      'Wer in Neon Bay etwas will, fragt ab jetzt zuerst dich.',
    ],
    effectText: 'Kein besonderer Effekt im freien Spiel.',
  },
  kronzeuge: {
    id: 'kronzeuge',
    title: 'Kronzeuge',
    subtitle: 'Du hast ausgepackt.',
    description:
      'Deine Aussage bringt die Bande hinter Gitter. Die Polizei lässt dich laufen – und Neon Bay hat einen neuen Namen auf der Zeugenliste.',
    scene: [
      'Du sitzt im Verhörraum. Ein letztes Mal.',
      'Danach gehst du durch die Hintertür hinaus in die Nacht.',
    ],
    effectText: 'Kein besonderer Effekt im freien Spiel.',
  },
  lagunenlegende: {
    id: 'lagunenlegende',
    title: 'Lagunenlegende',
    subtitle: 'Du bist raus aufs Wasser.',
    description:
      'Mit dem Boot bist du raus auf die offene Lagune gefahren, die Beute im Rücken und die Fahndung im Rückspiegel. Neon Bay erzählt sich noch lange von dem Fahrer, der einfach verschwand.',
    scene: [
      'Das Boot schneidet durch die dunkle Lagune.',
      'Hinter dir schrumpfen die Lichter von Neon Bay zu Punkten.',
    ],
    effectText: 'Kein besonderer Effekt im freien Spiel.',
  },
  nachtfalter: {
    id: 'nachtfalter',
    title: 'Nachtfalter',
    subtitle: 'Du bist verschwunden.',
    description:
      'Kein Deal, keine Krone, kein Ruhm. Du tauchst unter und lässt Neon Bay mit offenen Rechnungen zurück. Vielleicht sieht man dich wieder – vielleicht auch nicht.',
    scene: [
      'Kein Name, kein Gesicht. Nur eine Jacke im Schatten.',
      'Neon Bay hat eine Rechnung mehr, die offen bleibt.',
    ],
    effectText: 'Kein besonderer Effekt im freien Spiel.',
  },
  sauber: {
    id: 'sauber',
    title: 'Sauber raus',
    subtitle: 'Reiner Tisch. Kein Deal, keine Krone.',
    description:
      'Am Hafenkai legst du die Akte auf den Tisch und die Waffe daneben. Ida nickt nur. Kein Deal, keine Forderung, keine Krone. Du gehst zu Fuß nach Hause, und zum ersten Mal seit Langem dreht sich niemand nach dir um.',
    scene: [
      'Das letzte Licht am Hafen geht aus.',
      'Du legst die Akte hin. Und die Waffe daneben.',
      'Ida sagt kein Wort. Sie muss nicht.',
      'Du gehst zu Fuß nach Hause. Niemand folgt dir.',
    ],
    effectText: 'Die Polizei bleibt gelassen: neue Fahndung steigt 25 % langsamer.',
  },
  stadt: {
    id: 'stadt',
    title: 'Die Stadt gehört dir',
    subtitle: 'Von der Lagune bis zum Hafen läuft alles über dich.',
    description:
      'Mara legt das Funkgerät weg, Kalle lässt den Motor laufen, Vince grinst. Am Hafenkai nimmst du die Krone nicht aus Idas Hand – du nimmst sie dir einfach. Ab morgen kassiert jeder auf dem Neon Strip für dich.',
    scene: [
      'Kalle startet den Wagen. Vince nickt dir zu.',
      'Ida legt die Akte hin und geht. Sie weiß, wem die Stadt gehört.',
      'Auf dem Kronenturm brennt ein Licht. Dein Licht.',
      'Neon Bay schläft nie. Und jetzt schläft es für dich.',
    ],
    effectText: 'Deine Firmen bringen 25 % mehr Einnahmen. Dazu das Krone-Outfit.',
  },
  untergetaucht: {
    id: 'untergetaucht',
    title: 'Untergetaucht',
    subtitle: 'Kein Name, kein Gesicht, keine Spur.',
    description:
      'Während Ida und Vince am Hafenkai noch reden, bist du schon im Schatten des Lagerhauses verschwunden. Mara deckt dich, Kalle verwischt die Spuren. Neon Bay sucht einen Namen, der morgen keiner mehr ist.',
    scene: [
      'Du hörst Vince lachen. Dann hörst du nichts mehr.',
      'Der Hinterausgang am Hafenkai schließt sich hinter dir.',
      'Mara funkt: „Keine Spur. Kein Name.“',
      'Irgendwo in der Nacht zieht jemand eine neue Jacke an.',
    ],
    effectText: 'Die Polizei ist angespannt (Fahndung 15 % schneller). Dazu das Nacht-Outfit.',
  },
  beute: {
    id: 'beute',
    title: 'Beute und raus',
    subtitle: 'Geld genommen. Stadt gelassen.',
    description:
      'Du nimmst Dorns Koffer und lässt Neon Bay ohne ein Wort zurück. Das Industriegebiet Ost bleibt zurück, wie es war – und Dorn sucht einen Namen, den er nicht mehr findet.',
    epilogue:
      'Später erzählt man sich am Hafenkai von einem Fahrer, der mit einem Koffer im Kofferraum verschwand. Wer in Neon Bay bleibt, zahlt weiter Miete an Leute, die nie gefragt haben. Du nicht. Dein Geld liegt sicher, dein Name nicht mehr in der Stadt.',
    scene: [
      'Du nimmst den Koffer und steigst in den Wagen.',
      'Am Südtor wartet Mara mit laufendem Motor.',
      'Hinter dir gehen im Industriegebiet Ost die Lichter aus.',
      'Neon Bay sieht dich nicht mehr.',
    ],
    effectText: 'Dein Geld arbeitet weiter: Einnahmen +10 %, Fahndung 10 % schneller.',
  },
  waechter: {
    id: 'waechter',
    title: 'Wächter der Stadt',
    subtitle: 'Geblieben, als die Stadt dich brauchte.',
    description:
      'Du lässt Dorns Koffer liegen und stellst dich neben Ida und Kalle. Dorn wird abgeführt, und das Industriegebiet Ost bleibt in der Hand derer, die dort arbeiten.',
    epilogue:
      'Der Umbau von Eisenkai kommt nie so, wie Dorn ihn geplant hat. Statt Bürocontainern baut die Stadt bezahlbare Wohnungen, und am Werksparkplatz hängt ein Schild mit deinem Namen. Ida bringt dir jeden Monat eine neue Akte vorbei. Du bleibst diesmal. Die Stadt braucht jemanden, der nicht geht, wenn es schwer wird.',
    scene: [
      'Du lässt den Koffer liegen und stellst dich neben Ida.',
      'Kalle legt dir eine Hand auf die Schulter.',
      'Dorn wird abgeführt. Von seinen Bauplänen bleibt nur Papier.',
      'Über dem Industriegebiet Ost geht die Sonne auf.',
    ],
    effectText: 'Die Stadt steht hinter dir: neue Fahndung steigt 15 % langsamer.',
  },
};

/** Alle Missions-Beats mit ihrer Mission-ID (für Migration und Tests). */
export function getMissionBeats(): StoryMissionBeat[] {
  const out: StoryMissionBeat[] = [];
  for (const chapter of STORY_CHAPTERS) {
    for (const beat of chapter.beats) {
      if (beat.kind === 'mission') out.push(beat);
    }
  }
  return out;
}

/** Alle Story-Missions-Beats (Kapitel 4–6). */
export function getStoryMissionBeats(): StoryStoryMissionBeat[] {
  const out: StoryStoryMissionBeat[] = [];
  for (const chapter of STORY_CHAPTERS) {
    for (const beat of chapter.beats) {
      if (beat.kind === 'storyMission') out.push(beat);
    }
  }
  return out;
}

/** Alle Belohnungs-Beats. */
export function getRewardBeats(): StoryRewardBeat[] {
  const out: StoryRewardBeat[] = [];
  for (const chapter of STORY_CHAPTERS) {
    for (const beat of chapter.beats) {
      if (beat.kind === 'reward') out.push(beat);
    }
  }
  return out;
}

/** Alle Kapitel-Abschluss-Beats. */
export function getChapterSummaryBeats(): StoryChapterSummaryBeat[] {
  const out: StoryChapterSummaryBeat[] = [];
  for (const chapter of STORY_CHAPTERS) {
    for (const beat of chapter.beats) {
      if (beat.kind === 'chapterSummary') out.push(beat);
    }
  }
  return out;
}

/** Alle Entscheidungs-Beats. */
export function getDecisionBeats(): StoryDecisionBeat[] {
  const out: StoryDecisionBeat[] = [];
  for (const chapter of STORY_CHAPTERS) {
    for (const beat of chapter.beats) {
      if (beat.kind === 'decision') out.push(beat);
    }
  }
  return out;
}

export function getDecisionBeat(decisionId: StoryDecisionId): StoryDecisionBeat | null {
  return getDecisionBeats().find((beat) => beat.decisionId === decisionId) ?? null;
}

/** Mission-ID eines Story-Missions-Beats (oder null). */
export function getStoryMissionBeatMissionId(beatId: string): StoryMissionId | null {
  const found = findStoryBeat(beatId);
  if (!found || found.beat.kind !== 'storyMission') return null;
  return found.beat.missionId;
}

export function findStoryBeat(
  beatId: string,
): { chapterIndex: number; beatIndex: number; beat: StoryBeat } | null {
  for (let c = 0; c < STORY_CHAPTERS.length; c += 1) {
    const chapter = STORY_CHAPTERS[c]!;
    for (let b = 0; b < chapter.beats.length; b += 1) {
      const beat = chapter.beats[b]!;
      if (beat.id === beatId) return { chapterIndex: c, beatIndex: b, beat };
    }
  }
  return null;
}
