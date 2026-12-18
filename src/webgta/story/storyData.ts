import type {
  StoryBeat,
  StoryChapter,
  StoryDecisionBeat,
  StoryDecisionId,
  StoryEndingDef,
  StoryEndingId,
  StoryMissionBeat,
} from './storyTypes';

/**
 * Datengetriebener Story-Inhalt für Web GTA (Neon Bay).
 * Kapitel 1: Ankunft in Neon Bay – Nachtkurier (Mara).
 * Kapitel 2: Offene Rechnungen – Schattenfahrt, Heisse Ware, Entscheidung bei Kalle.
 * Kapitel 3: Letzte Runde – Kuestenjagd, Schmutzige Fracht, finale Entscheidung.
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
        id: 'ch3-ending',
        kind: 'ending',
      },
    ],
  },
];

export const STORY_ENDING_ORDER: readonly StoryEndingId[] = ['kronzeuge', 'neon-koenig', 'nachtfalter'];

export const STORY_ENDINGS: Readonly<Record<StoryEndingId, StoryEndingDef>> = {
  kronzeuge: {
    id: 'kronzeuge',
    title: 'Kronzeuge',
    subtitle: 'Du hast ausgepackt.',
    description:
      'Deine Aussage bringt Kalle und seine Bande hinter Gitter. Die Polizei lässt dich laufen – und Neon Bay hat einen neuen Namen auf der Zeugenliste.',
  },
  'neon-koenig': {
    id: 'neon-koenig',
    title: 'Neon-Koenig',
    subtitle: 'Die Stadt gehört dir.',
    description:
      'Du hast Kalle gedeckt und die Krone genommen. Von der Lagunenbucht bis zum Hafenkai läuft alles über dich. Neon Bay nennt dich den Neon-Koenig.',
  },
  nachtfalter: {
    id: 'nachtfalter',
    title: 'Nachtfalter',
    subtitle: 'Du bist verschwunden.',
    description:
      'Kein Deal, keine Krone, kein Ruhm. Du tauchst unter und lässt Neon Bay mit offenen Rechnungen zurück. Vielleicht sieht man dich wieder – vielleicht auch nicht.',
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
