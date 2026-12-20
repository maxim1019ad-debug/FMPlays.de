import { MISSION_DEFS, type MissionId } from '../missions/types';
import type { NavTarget } from '../nav/navTypes';
import type { StoryBeat } from './storyTypes';

/**
 * Story-Ziele für Navigation und Teleport (Kapitel-/Beat-Ziele).
 * Reine Daten ohne Three/DOM, dadurch testbar.
 */

export interface StoryChapterAnchor {
  x: number;
  z: number;
  label: string;
}

/** Ortsanker je Kapitel, wenn gerade kein Missionsziel aktiv ist. */
export const STORY_CHAPTER_ANCHORS: readonly StoryChapterAnchor[] = [
  { x: -160, z: -80, label: 'Neon Heights – Kurierstand' },
  { x: -234, z: 200, label: 'Schrauberei Kalle' },
  { x: -240, z: 604, label: 'Hafenkai Eisenkai' },
  { x: 169, z: -680, label: 'Polizeiwache Altstadt' },
  { x: 646, z: -120, label: 'Casino Neon Bay' },
  { x: 120, z: -672, label: 'Kronenturm – Finale' },
  { x: -240, z: 560, label: 'Lagerhaus Hafenkai' },
  { x: 150, z: -662, label: 'Polizeiwache Altstadt' },
  { x: -160, z: -80, label: 'Neon Heights – Stille Nacht' },
  { x: -240, z: 560, label: 'Hafenkai – Abrechnung' },
  { x: -240, z: 560, label: 'Eisenkai – Neuer Besitzer' },
  { x: 416, z: 425, label: 'Industriegebiet Ost – Finale' },
];

/** Fahr-Missionen: Teleport setzt den Spieler in ein passendes Auto am Start. */
export function missionRequiresVehicle(missionId: MissionId): boolean {
  return missionId === 'race' || missionId === 'escape' || missionId === 'delivery' || missionId === 'shadow';
}

export function missionTeleportVehicleSpec(missionId: MissionId): string | null {
  if (missionId === 'race' || missionId === 'heist') return 'viperaRS';
  if (missionRequiresVehicle(missionId)) return 'kestrel240';
  return null;
}

/**
 * Ziel eines Story-Beats:
 * - Missions-Beat: Startpunkt der Mission (zu Fuß, E startet sie), Fahrzeug-Spec je Mission.
 * - Andere Beats: Kapitel-Anker.
 */
export function getStoryBeatTarget(beat: StoryBeat, chapterIndex: number): NavTarget | null {
  if (beat.kind === 'mission') {
    const def = MISSION_DEFS[beat.missionId];
    if (!def) return null;
    return {
      id: `story-${beat.id}`,
      x: def.start.x,
      z: def.start.z,
      label: def.start.label,
      requiresVehicle: false,
      vehicleSpecId: missionTeleportVehicleSpec(beat.missionId),
      vehicleId: null,
      missionId: beat.missionId,
      kind: 'story',
      start: {
        x: def.start.x,
        z: def.start.z,
        label: def.start.label,
        requiresVehicle: false,
        heading: def.start.yaw,
      },
    };
  }
  if (beat.kind === 'storyMission') {
    // Wird normalerweise vom StoryDirector über die Story-Mission aufgelöst; Fallback: Kapitelanker.
    const anchor = STORY_CHAPTER_ANCHORS[chapterIndex] ?? STORY_CHAPTER_ANCHORS[0]!;
    return {
      id: `story-${beat.id}`,
      x: anchor.x,
      z: anchor.z,
      label: anchor.label,
      requiresVehicle: false,
      kind: 'story',
      start: { x: anchor.x, z: anchor.z, label: anchor.label, requiresVehicle: false },
    };
  }
  if (beat.kind === 'ending') {
    const anchor = STORY_CHAPTER_ANCHORS[STORY_CHAPTER_ANCHORS.length - 1]!;
    return {
      id: `story-${beat.id}`,
      x: anchor.x,
      z: anchor.z,
      label: anchor.label,
      requiresVehicle: false,
      kind: 'story',
      start: { x: anchor.x, z: anchor.z, label: anchor.label, requiresVehicle: false },
    };
  }
  const anchor = STORY_CHAPTER_ANCHORS[chapterIndex] ?? STORY_CHAPTER_ANCHORS[0]!;
  return {
    id: `story-${beat.id}`,
    x: anchor.x,
    z: anchor.z,
    label: anchor.label,
    requiresVehicle: false,
    kind: 'story',
    start: { x: anchor.x, z: anchor.z, label: anchor.label, requiresVehicle: false },
  };
}
