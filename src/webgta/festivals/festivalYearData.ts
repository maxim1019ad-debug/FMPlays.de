/**
 * Jahreszeit-Feste (v9.1): reine Daten und Logik ohne Three/DOM.
 *
 * Fünf Feste verteilt über das Spieljahr (ein Spieltag = 1200 s, Jahreszeit im
 * 4-Tage-Rhythmus). Jedes Fest startet an einem Tag seiner Jahreszeit, steht
 * zwei Spieltage, wird dann abgebaut und kommt nach 20 Spieltagen wieder.
 *
 * Enthalten: Zeitplan, Save (additiv), Wettbewerb (Checkpoint-Rallye),
 * kleine Stand-Einnahmen und ein Erfolg.
 */
import type { Season } from '../gfx/weather.ts';

export type SeasonalFestivalId =
  | 'fruehlingsfest'
  | 'sommerfest'
  | 'erntedank'
  | 'lichterfest'
  | 'karneval';

/** Ein kompletter Fest-Zyklus in Spieltagen (jedes Fest kommt einmal vor). */
export const FESTIVAL_CYCLE_DAYS = 20;
/** Ein Fest steht zwei Spieltage lang (Starttag + Folgetag). */
export const FESTIVAL_DURATION_DAYS = 2;

export interface FestivalStallDef {
  id: string;
  label: string;
  kind: 'flowers' | 'bar' | 'farm' | 'sweets' | 'gluehwein' | 'lanterns' | 'drinks';
  x: number;
  z: number;
  yaw: number;
  roof: number;
  wood: number;
  /** Kleine Einnahme, wenn der Spieler am Stand aushilft (einmal pro Spieltag). */
  incomeCash: number;
}

export interface FestivalVisitorDef {
  x: number;
  z: number;
  yaw: number;
  coat: number;
  hat: number;
  costume?: boolean;
}

export interface FestivalContestCheckpoint {
  label: string;
  x: number;
  z: number;
  radius: number;
}

export interface FestivalContestDef {
  id: string;
  title: string;
  verb: string;
  description: string;
  timeLimitSec: number;
  rewardCash: number;
  startX: number;
  startZ: number;
  startRadius: number;
  checkpoints: readonly FestivalContestCheckpoint[];
}

export interface FestivalDef {
  id: SeasonalFestivalId;
  name: string;
  season: Season;
  /** Erster Spieltag im 20-Tage-Zyklus (Tag 1 = Frühling, 6 = Sommer, 11 = Herbst, 16 = Winter). */
  startDay: number;
  durationDays: number;
  icon: string;
  color: string;
  place: string;
  /** Mittelpunkt für Marker und Deko. */
  centerX: number;
  centerZ: number;
  radius: number;
  description: string;
  /** Ankündigung im Handy (Nachricht + Fest-App). */
  announcement: string;
  /** Eine Zeile für den Nachrichtensender im Autoradio. */
  newsHeadline: string;
  /** Kleine Beschäftigung vor Ort. */
  activity: string;
  contest: FestivalContestDef;
  stalls: readonly FestivalStallDef[];
  visitors: readonly FestivalVisitorDef[];
}

const FLOWER_STALL_INCOME = 11;
const BEACH_STALL_INCOME = 12;
const FARM_STALL_INCOME = 10;
const LIGHT_STALL_INCOME = 11;
const CARNIVAL_STALL_INCOME = 12;

export const SEASONAL_FESTIVALS: readonly FestivalDef[] = [
  {
    id: 'fruehlingsfest',
    name: 'Frühlingsfest am Lindenpark',
    season: 'spring',
    startDay: 1,
    durationDays: FESTIVAL_DURATION_DAYS,
    icon: '🌸',
    color: '#ff8ec7',
    place: 'Lindenpark (Teich)',
    centerX: -680,
    centerZ: -22,
    radius: 24,
    description: 'Blumenmarkt, Karussell und Eierlauf rund um den Teich im Lindenpark.',
    announcement:
      'Frühlingsfest am Lindenpark! Blumenmarkt, Karussell und Eierlauf warten auf euch – heute und morgen rund um den Teich.',
    newsHeadline: 'Frühlingsfest am Lindenpark: Blumenmarkt, Karussell und Eierlauf bis morgen Abend.',
    activity: 'Eierlauf am Teich',
    contest: {
      id: 'eierlauf',
      title: 'Eierlauf',
      verb: 'Eierlauf starten',
      description: 'Lauf mit dem Löffel-Ei drei Stationen rund um den Teich ab, bevor die Zeit abläuft.',
      timeLimitSec: 55,
      rewardCash: 70,
      startX: -680,
      startZ: -21,
      startRadius: 4.2,
      checkpoints: [
        { label: 'Blumenstand', x: -658, z: -25, radius: 3.2 },
        { label: 'Karussell', x: -680, z: -60, radius: 3.6 },
        { label: 'Ziel am Teich', x: -680, z: -22, radius: 4.2 },
      ],
    },
    stalls: [
      { id: 'frueh-blumen', label: 'Blumenstand', kind: 'flowers', x: -660, z: -16, yaw: 2.1, roof: 0xe8578f, wood: 0x7a5a3a, incomeCash: FLOWER_STALL_INCOME },
      { id: 'frueh-pflanzen', label: 'Pflanzenmarkt', kind: 'flowers', x: -700, z: -16, yaw: 1.05, roof: 0x4fa85a, wood: 0x6b4a2e, incomeCash: FLOWER_STALL_INCOME },
      { id: 'frueh-kuchen', label: 'Kuchenstand', kind: 'sweets', x: -658, z: -56, yaw: -2.2, roof: 0xe6a23a, wood: 0x7a5a3a, incomeCash: FLOWER_STALL_INCOME },
    ],
    visitors: [
      { x: -672, z: -18, yaw: 2.4, coat: 0xe86a9a, hat: 0xfff0c0 },
      { x: -688, z: -17, yaw: 0.7, coat: 0x6ab0e8, hat: 0xf4f4f0 },
      { x: -664, z: -30, yaw: -1.6, coat: 0x8ac86a, hat: 0xffd9e8 },
      { x: -695, z: -27, yaw: 1.2, coat: 0xe8c85a, hat: 0x5a7a4a },
      { x: -690, z: -34, yaw: 0.4, coat: 0xc77ad8, hat: 0xfff0c0 },
      { x: -668, z: -50, yaw: 2.9, coat: 0xf08a5a, hat: 0xf4f4f0 },
      { x: -694, z: -52, yaw: -0.8, coat: 0x5a8ad8, hat: 0xffd0a0 },
      { x: -682, z: -64, yaw: 0.1, coat: 0xe86a7a, hat: 0x3a5a3a },
      { x: -670, z: -46, yaw: 1.8, coat: 0x7ad8c0, hat: 0xfff0c0 },
      { x: -689, z: -45, yaw: -2.4, coat: 0xd8a86a, hat: 0xe85a8a },
    ],
  },
  {
    id: 'sommerfest',
    name: 'Sommerfest am Kiefernsee',
    season: 'summer',
    startDay: 6,
    durationDays: FESTIVAL_DURATION_DAYS,
    icon: '☀️',
    color: '#35d7ff',
    place: 'Kiefernsee (Badestelle)',
    centerX: -1198,
    centerZ: -322,
    radius: 30,
    description: 'Strandbar, Live-Musik auf der Bühne, Bootsverleih und Feuerwerk am Abend.',
    announcement:
      'Sommerfest am Kiefernsee! Strandbar, Live-Musik, Bootsverleih und ein Feuerwerk am Abend – heute und morgen am See.',
    newsHeadline: 'Sommerfest am Kiefernsee: Strandbar, Live-Musik, Bootsverleih und Feuerwerk am Abend.',
    activity: 'Live-Musik und Feuerwerk am Abend',
    contest: {
      id: 'strandrallye',
      title: 'Strandrallye',
      verb: 'Strandrallye starten',
      description: 'Besuche Strandbar, Bühne und Bootsverleih der Reihe nach, bevor die Zeit abläuft.',
      timeLimitSec: 55,
      rewardCash: 80,
      startX: -1198,
      startZ: -320,
      startRadius: 4.2,
      checkpoints: [
        { label: 'Strandbar', x: -1182, z: -330, radius: 3.4 },
        { label: 'Musikbühne', x: -1188, z: -340, radius: 3.6 },
        { label: 'Bootsverleih', x: -1262, z: -316, radius: 3.6 },
      ],
    },
    stalls: [
      { id: 'sommer-bar', label: 'Strandbar', kind: 'bar', x: -1180, z: -330, yaw: -2.2, roof: 0x2f9ad8, wood: 0xb08a5a, incomeCash: BEACH_STALL_INCOME },
      { id: 'sommer-imbiss', label: 'Fischbrötchen-Stand', kind: 'bar', x: -1212, z: -328, yaw: 2.3, roof: 0xe8a03a, wood: 0xa07a4a, incomeCash: BEACH_STALL_INCOME },
      { id: 'sommer-boote', label: 'Bootsverleih', kind: 'drinks', x: -1264, z: -316, yaw: 1.5, roof: 0x3a8a7a, wood: 0x8a6a4a, incomeCash: BEACH_STALL_INCOME },
    ],
    visitors: [
      { x: -1198, z: -314, yaw: 0.2, coat: 0x2fb8d8, hat: 0xfff0d0 },
      { x: -1188, z: -318, yaw: 2.4, coat: 0xe86a5a, hat: 0xf4f4f0 },
      { x: -1208, z: -318, yaw: -0.6, coat: 0xffd23f, hat: 0x2f6f8a },
      { x: -1176, z: -322, yaw: 1.4, coat: 0x6ad8a0, hat: 0xfff0d0 },
      { x: -1222, z: -320, yaw: -1.8, coat: 0xd87ac0, hat: 0xf4f4f0 },
      { x: -1192, z: -334, yaw: 0.8, coat: 0x5a8ad8, hat: 0xffe0a0 },
      { x: -1206, z: -336, yaw: -2.6, coat: 0xe8a85a, hat: 0x2f4f6a },
      { x: -1248, z: -310, yaw: 1.1, coat: 0x3ac8b8, hat: 0xfff0d0 },
      { x: -1170, z: -334, yaw: 2.8, coat: 0xf07a9a, hat: 0xf4f4f0 },
      { x: -1216, z: -340, yaw: 0.4, coat: 0x8ac86a, hat: 0xffd23f },
    ],
  },
  {
    id: 'erntedank',
    name: 'Erntedank in Kiefernbrunn',
    season: 'autumn',
    startDay: 11,
    durationDays: FESTIVAL_DURATION_DAYS,
    icon: '🎃',
    color: '#ff9a3c',
    place: 'Dorfplatz Kiefernbrunn',
    centerX: -1098,
    centerZ: -485,
    radius: 24,
    description: 'Markt mit Bauernständen, Kürbisse, Mosterei und der Wettbewerb um die Erntekrone.',
    announcement:
      'Erntedank in Kiefernbrunn! Bauernstände, Kürbisse und der Wettbewerb um Kürbiswaage und Erntekrone – heute und morgen am Dorfplatz.',
    newsHeadline: 'Erntedank in Kiefernbrunn: Bauernmarkt, Kürbisse und Erntekrone am Dorfplatz.',
    activity: 'Kürbis wiegen und Erntekrone',
    contest: {
      id: 'kuerbiswiegen',
      title: 'Kürbis wiegen & Erntekrone',
      verb: 'Wettbewerb starten',
      description: 'Roll den Kürbis zur Waage, bring die Erntekrone zum Stand und lauf zum Ziel.',
      timeLimitSec: 55,
      rewardCash: 75,
      startX: -1098,
      startZ: -486,
      startRadius: 4.2,
      checkpoints: [
        { label: 'Kürbiswaage', x: -1086, z: -474, radius: 3.4 },
        { label: 'Bauernstand', x: -1108, z: -500, radius: 3.4 },
        { label: 'Erntekrone', x: -1086, z: -498, radius: 3.4 },
      ],
    },
    stalls: [
      { id: 'ernte-bauern', label: 'Bauernstand', kind: 'farm', x: -1110, z: -500, yaw: 2.4, roof: 0x8a5a2a, wood: 0x6b4a2e, incomeCash: FARM_STALL_INCOME },
      { id: 'ernte-hofladen', label: 'Hofladen-Stand', kind: 'farm', x: -1086, z: -500, yaw: -2.4, roof: 0x9a6a3a, wood: 0x7a5a3a, incomeCash: FARM_STALL_INCOME },
      { id: 'ernte-kuerbis', label: 'Kürbisstand', kind: 'farm', x: -1086, z: -472, yaw: -0.8, roof: 0xc26a1a, wood: 0x6b4a2e, incomeCash: FARM_STALL_INCOME },
      { id: 'ernte-most', label: 'Mosterei', kind: 'drinks', x: -1110, z: -472, yaw: 0.8, roof: 0xa83a2a, wood: 0x7a5a3a, incomeCash: FARM_STALL_INCOME },
    ],
    visitors: [
      { x: -1098, z: -482, yaw: 0.1, coat: 0xb8763a, hat: 0x5a4a2a },
      { x: -1090, z: -478, yaw: 2.2, coat: 0x7a9a3a, hat: 0xd8c08a },
      { x: -1106, z: -478, yaw: -1.8, coat: 0xc26a2a, hat: 0x6b4a2e },
      { x: -1098, z: -492, yaw: 0.7, coat: 0x9a5a4a, hat: 0xe8d8b0 },
      { x: -1089, z: -466, yaw: -2.6, coat: 0x6a8a4a, hat: 0x8a5a2a },
      { x: -1104, z: -466, yaw: 2.9, coat: 0xd8a85a, hat: 0x4a3a2a },
      { x: -1078, z: -486, yaw: 1.5, coat: 0xa85a2a, hat: 0xd8c08a },
      { x: -1118, z: -486, yaw: -1.2, coat: 0x8a6a3a, hat: 0x5a4a2a },
      { x: -1094, z: -508, yaw: 0.3, coat: 0x7a5a8a, hat: 0xe8d8b0 },
      { x: -1104, z: -510, yaw: 2.1, coat: 0xb85a3a, hat: 0x4a3a2a },
    ],
  },
  {
    id: 'lichterfest',
    name: 'Lichterfest in der Altstadt',
    season: 'autumn',
    startDay: 11,
    durationDays: FESTIVAL_DURATION_DAYS,
    icon: '🏮',
    color: '#ffd27a',
    place: 'Marktplatz Altstadt',
    centerX: -41.5,
    centerZ: -680,
    radius: 26,
    description: 'Lichterketten, Laternenumzug, Glühwein und Musik auf dem Altstadt-Markt.',
    announcement:
      'Lichterfest in der Altstadt! Lichterketten, Laternenumzug, Glühwein und Musik auf dem Marktplatz – heute und morgen.',
    newsHeadline: 'Lichterfest in der Altstadt: Laternenumzug, Glühwein und Musik auf dem Marktplatz.',
    activity: 'Laternenumzug und Musik',
    contest: {
      id: 'laternenlauf',
      title: 'Laternenlauf',
      verb: 'Laternenlauf starten',
      description: 'Trag die Laterne drei Stationen durch die Altstadt, bevor die Zeit abläuft.',
      timeLimitSec: 55,
      rewardCash: 70,
      startX: -41.5,
      startZ: -676,
      startRadius: 4.2,
      checkpoints: [
        { label: 'Laternenstand', x: -31, z: -680, radius: 3.2 },
        { label: 'Glühweinstand', x: -52, z: -680, radius: 3.2 },
        { label: 'Musikpavillon', x: -41.5, z: -692, radius: 3.6 },
      ],
    },
    stalls: [
      { id: 'licht-gluehwein', label: 'Glühweinstand', kind: 'gluehwein', x: -52, z: -680, yaw: 1.5, roof: 0x8a1f2c, wood: 0x5e3a20, incomeCash: LIGHT_STALL_INCOME },
      { id: 'licht-laternen', label: 'Laternenstand', kind: 'lanterns', x: -31, z: -680, yaw: -1.5, roof: 0xd8a03a, wood: 0x6b4a2e, incomeCash: LIGHT_STALL_INCOME },
      { id: 'licht-punsch', label: 'Kinderpunsch-Stand', kind: 'gluehwein', x: -41.5, z: -688, yaw: 0, roof: 0xa83a2a, wood: 0x6b4a2e, incomeCash: LIGHT_STALL_INCOME },
    ],
    visitors: [
      { x: -41.5, z: -674, yaw: 0.1, coat: 0xa83a2a, hat: 0xffd27a },
      { x: -36, z: -678, yaw: 2.5, coat: 0x6a4a8a, hat: 0xf4e0b0 },
      { x: -47, z: -678, yaw: -2.2, coat: 0x2f5a7a, hat: 0xffd27a },
      { x: -41.5, z: -684, yaw: 0.6, coat: 0x3a6a4a, hat: 0xe8c07a },
      { x: -58, z: -676, yaw: 1.2, coat: 0xb86a3a, hat: 0xfff0c0 },
      { x: -25, z: -676, yaw: -1.4, coat: 0x7a3a5a, hat: 0xffd27a },
      { x: -36, z: -694, yaw: 2.9, coat: 0x5a6a8a, hat: 0xf4e0b0 },
      { x: -47, z: -694, yaw: -0.9, coat: 0x8a5a2a, hat: 0xffd27a },
      { x: -62, z: -688, yaw: 0.4, coat: 0x4a7a6a, hat: 0xfff0c0 },
      { x: -22, z: -688, yaw: 2.0, coat: 0xc86a5a, hat: 0xe8c07a },
    ],
  },
  {
    id: 'karneval',
    name: 'Karneval im Kronenviertel',
    season: 'winter',
    startDay: 16,
    durationDays: FESTIVAL_DURATION_DAYS,
    icon: '🎭',
    color: '#c77dff',
    place: 'Platz am Kronenturm (Kronenviertel)',
    centerX: 120,
    centerZ: -680,
    radius: 34,
    description: 'Umzug mit Wagen, Konfetti, Buden und verkleideten Passanten am Kronenturm.',
    announcement:
      'Karneval im Kronenviertel! Umzug mit Wagen, Konfetti, Buden und Kostümen am Kronenturm – heute und morgen.',
    newsHeadline: 'Karneval im Kronenviertel: Umzug mit Wagen, Konfetti und Kostümen am Kronenturm.',
    activity: 'Umzug mit Wagen und Konfetti',
    contest: {
      id: 'maskenrallye',
      title: 'Maskenrallye',
      verb: 'Maskenrallye starten',
      description: 'Finde drei Karnevalsstationen rund um den Umzug, bevor die Zeit abläuft.',
      timeLimitSec: 55,
      rewardCash: 75,
      startX: 120,
      startZ: -660,
      startRadius: 4.2,
      checkpoints: [
        { label: 'Süßwarenstand', x: 140, z: -694, radius: 3.4 },
        { label: 'Karnevalsbude', x: 100, z: -694, radius: 3.4 },
        { label: 'Umzugswagen', x: 136, z: -672, radius: 3.6 },
      ],
    },
    stalls: [
      { id: 'karneval-bude', label: 'Karnevalsbude', kind: 'sweets', x: 100, z: -694, yaw: 1.0, roof: 0x7a3ac8, wood: 0x6b4a2e, incomeCash: CARNIVAL_STALL_INCOME },
      { id: 'karneval-suess', label: 'Süßwarenstand', kind: 'sweets', x: 140, z: -694, yaw: -1.0, roof: 0xe85a8a, wood: 0x6b4a2e, incomeCash: CARNIVAL_STALL_INCOME },
      { id: 'karneval-getraenke', label: 'Getränkestand', kind: 'drinks', x: 100, z: -664, yaw: 1.8, roof: 0x3a8ad8, wood: 0x7a5a3a, incomeCash: CARNIVAL_STALL_INCOME },
    ],
    visitors: [
      { x: 120, z: -664, yaw: 0.1, coat: 0xe83a8a, hat: 0xffd23f, costume: true },
      { x: 112, z: -668, yaw: 2.4, coat: 0x3ad8c8, hat: 0xe85a5a, costume: true },
      { x: 128, z: -668, yaw: -2.2, coat: 0xffd23f, hat: 0x7a3ac8, costume: true },
      { x: 108, z: -676, yaw: 1.3, coat: 0x8a5ad8, hat: 0xff8a3a, costume: true },
      { x: 132, z: -676, yaw: -1.5, coat: 0xe85a3a, hat: 0x3ad8c8, costume: true },
      { x: 102, z: -686, yaw: 0.7, coat: 0x3a8ad8, hat: 0xffd23f, costume: true },
      { x: 138, z: -686, yaw: -0.8, coat: 0x7ad84a, hat: 0xe83a8a, costume: true },
      { x: 120, z: -700, yaw: 2.8, coat: 0xf0a03a, hat: 0x3a3ac8, costume: true },
      { x: 110, z: -700, yaw: 0.4, coat: 0xd83a5a, hat: 0xf4f4f0, costume: true },
      { x: 130, z: -700, yaw: -0.4, coat: 0x3ac86a, hat: 0xffd23f, costume: true },
    ],
  },
];

export function seasonalFestivalById(id: string): FestivalDef | null {
  return SEASONAL_FESTIVALS.find((festival) => festival.id === id) ?? null;
}

/* ------------------------------------------------------------------ Zeitplan */

export type FestivalPhase = 'aufbau' | 'aktiv' | 'abbau' | 'keins';

export interface FestivalDayStatus {
  day: number;
  /** Tag im 20-Tage-Zyklus (1..20). */
  dayInCycle: number;
  /** Nummer des Zyklus (0 = erstes Spieljahr). */
  cycle: number;
  phase: FestivalPhase;
  festival: FestivalDef | null;
  active: boolean;
  /** 1..durationDays, solange das Fest steht; sonst 0. */
  dayOfFestival: number;
  /** Verbleibende Spieltage inklusive heute, solange es aktiv ist. */
  daysLeft: number;
}

const NO_STATUS_BASE = { festival: null, active: false, dayOfFestival: 0, daysLeft: 0 } as const;

/**
 * Zeitplan für einen Spieltag: welches Fest steht (oder auf-/abgebaut wird).
 * Tag 1–2 Frühling, 6–7 Sommer, 11–12 Herbst (Erntedank), 16–17 Winter (Karneval).
 * Lichterfest teilt sich die Herbsttage mit Erntedank (zwei Orte gleichzeitig).
 */
export function festivalStatusForDay(day: number): FestivalDayStatus {
  const safeDay = Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1;
  const cycle = Math.floor((safeDay - 1) / FESTIVAL_CYCLE_DAYS);
  const dayInCycle = ((safeDay - 1) % FESTIVAL_CYCLE_DAYS) + 1;

  for (const festival of SEASONAL_FESTIVALS) {
    const start = festival.startDay;
    const end = start + festival.durationDays - 1;
    if (dayInCycle >= start && dayInCycle <= end) {
      const dayOfFestival = dayInCycle - start + 1;
      return {
        day: safeDay,
        dayInCycle,
        cycle,
        phase: 'aktiv',
        festival,
        active: true,
        dayOfFestival,
        daysLeft: festival.durationDays - dayOfFestival + 1,
      };
    }
    // Vortag = Aufbau, Tag nach dem letzten Festtag = Abbau.
    if (dayInCycle === (start === 1 ? FESTIVAL_CYCLE_DAYS : start - 1)) {
      return { day: safeDay, dayInCycle, cycle, phase: 'aufbau', festival, active: false, dayOfFestival: 0, daysLeft: 0 };
    }
    if (dayInCycle === end + 1) {
      return { day: safeDay, dayInCycle, cycle, phase: 'abbau', festival, active: false, dayOfFestival: 0, daysLeft: 0 };
    }
  }
  return { day: safeDay, dayInCycle, cycle, phase: 'keins', ...NO_STATUS_BASE };
}

/** Alle aktiven Feste an einem Spieltag (Herbst: Erntedank und Lichterfest parallel). */
export function activeFestivalsForDay(day: number): FestivalDef[] {
  const safeDay = Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1;
  const dayInCycle = ((safeDay - 1) % FESTIVAL_CYCLE_DAYS) + 1;
  return SEASONAL_FESTIVALS.filter(
    (festival) => dayInCycle >= festival.startDay && dayInCycle < festival.startDay + festival.durationDays,
  );
}

export function nextFestivalStart(day: number): { festival: FestivalDef; inDays: number } {
  const safeDay = Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1;
  const dayInCycle = ((safeDay - 1) % FESTIVAL_CYCLE_DAYS) + 1;
  let best: { festival: FestivalDef; inDays: number } | null = null;
  for (const festival of SEASONAL_FESTIVALS) {
    let delta = festival.startDay - dayInCycle;
    if (delta <= 0) delta += FESTIVAL_CYCLE_DAYS;
    if (!best || delta < best.inDays) best = { festival, inDays: delta };
  }
  return best ?? { festival: SEASONAL_FESTIVALS[0]!, inDays: 0 };
}

/* ------------------------------------------------------------------ Speicher (additiv) */

export interface FestivalYearSave {
  /** Freigeschaltete Erfolge (z. B. 'festival-goer'). */
  achievements: string[];
  /** Gewonnene Wettbewerbe je Fest-ID (einmalig für den vollen Lohn). */
  completedFestivals: string[];
  /** Stand-Einnahmen je Fest und Spieltag ('id:tag'), damit nur einmal pro Tag. */
  incomeDays: string[];
  /** Summe aller Stand-Einnahmen. */
  incomeTotal: number;
  /** Zuletzt angekündigtes Fest ('id:zyklus'), verhindert doppelte Handy-Nachrichten. */
  announcedKey: string;
}

export function createDefaultFestivalYearSave(): FestivalYearSave {
  return { achievements: [], completedFestivals: [], incomeDays: [], incomeTotal: 0, announcedKey: '' };
}

function asRecord(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function cleanStringList(value: unknown, maxItems: number): string[] {
  const out: string[] = [];
  if (!Array.isArray(value)) return out;
  for (const item of value) {
    if (typeof item !== 'string' || item.length === 0 || item.length > 80) continue;
    if (!out.includes(item)) out.push(item);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function sanitizeFestivalYearSave(raw: unknown): FestivalYearSave {
  const source = asRecord(raw);
  const knownAchievements = new Set(FESTIVAL_ACHIEVEMENTS.map((entry) => entry.id));
  const knownFestivals = new Set<string>(SEASONAL_FESTIVALS.map((entry) => entry.id));
  const achievements = cleanStringList(source.achievements, 20).filter((id) => knownAchievements.has(id));
  const completedFestivals = cleanStringList(source.completedFestivals, 20).filter((id) => knownFestivals.has(id));
  const incomeDays = cleanStringList(source.incomeDays, 60).filter((key) => /^[a-z]+:\d+$/.test(key));
  const total = typeof source.incomeTotal === 'number' && Number.isFinite(source.incomeTotal)
    ? Math.max(0, Math.min(1e9, Math.round(source.incomeTotal)))
    : 0;
  const announcedKey = typeof source.announcedKey === 'string' ? source.announcedKey.slice(0, 80) : '';
  return { achievements, completedFestivals, incomeDays, incomeTotal: total, announcedKey };
}

/* ------------------------------------------------------------------ Erfolg */

export interface FestivalAchievementDef {
  id: string;
  title: string;
  description: string;
}

export const FESTIVAL_ACHIEVEMENTS: readonly FestivalAchievementDef[] = [
  {
    id: 'festival-goer',
    title: 'Festfreund',
    description: 'Bei einem Jahreszeit-Fest in Neon Bay mitgemacht.',
  },
];

export function hasFestivalAchievement(save: FestivalYearSave, id: string): boolean {
  return save.achievements.includes(id);
}

function unlockFestivalAchievement(save: FestivalYearSave, id = 'festival-goer'): { save: FestivalYearSave; unlocked: boolean } {
  if (save.achievements.includes(id)) return { save, unlocked: false };
  return { save: { ...save, achievements: [...save.achievements, id] }, unlocked: true };
}

/* ------------------------------------------------------------------ Stand-Einnahmen */

export interface StallIncomeResult {
  ok: boolean;
  cash: number;
  reason: 'ok' | 'already' | 'inactive' | 'invalid';
  save: FestivalYearSave;
  achievementUnlocked: boolean;
}

export function stallIncomeKey(festivalId: SeasonalFestivalId, day: number): string {
  return `${festivalId}:${Math.max(1, Math.floor(day))}`;
}

/** Kleine Einnahme an einem Stand: einmal pro Fest und Spieltag. */
export function claimStallIncome(save: FestivalYearSave, festivalId: string, stallId: string, day: number): StallIncomeResult {
  const festival = seasonalFestivalById(festivalId);
  if (!festival) return { ok: false, cash: 0, reason: 'invalid', save, achievementUnlocked: false };
  const stall = festival.stalls.find((entry) => entry.id === stallId);
  if (!stall) return { ok: false, cash: 0, reason: 'invalid', save, achievementUnlocked: false };
  if (!activeFestivalsForDay(day).some((entry) => entry.id === festival.id)) {
    return { ok: false, cash: 0, reason: 'inactive', save, achievementUnlocked: false };
  }
  const key = stallIncomeKey(festival.id, day);
  if (save.incomeDays.includes(key)) return { ok: false, cash: 0, reason: 'already', save, achievementUnlocked: false };
  const unlocked = unlockFestivalAchievement(save);
  const incomeDays = [...save.incomeDays, key].slice(-60);
  const next: FestivalYearSave = {
    ...unlocked.save,
    incomeDays,
    incomeTotal: save.incomeTotal + stall.incomeCash,
  };
  return { ok: true, cash: stall.incomeCash, reason: 'ok', save: next, achievementUnlocked: unlocked.unlocked };
}

/* ------------------------------------------------------------------ Wettbewerb (Checkpoint-Rallye) */

export interface ContestState {
  checkpointIndex: number;
  timeLeft: number;
}

export function createContestState(festival: FestivalDef): ContestState {
  return { checkpointIndex: 0, timeLeft: festival.contest.timeLimitSec };
}

export type ContestTickResult = 'running' | 'checkpoint' | 'completed' | 'failed';

export interface ContestTick {
  result: ContestTickResult;
  checkpoint: FestivalContestCheckpoint | null;
}

/**
 * Ein Frame des Wettbewerbs: Stationen der Reihe nach erreichen, bevor die Zeit abläuft.
 * Rein und deterministisch, ohne Three/DOM.
 */
export function tickFestivalContest(
  festival: FestivalDef,
  state: ContestState,
  dt: number,
  x: number,
  z: number,
): ContestTick {
  const checkpoints = festival.contest.checkpoints;
  if (state.checkpointIndex >= checkpoints.length) return { result: 'completed', checkpoint: null };
  const cp = checkpoints[state.checkpointIndex]!;
  if (Math.hypot(x - cp.x, z - cp.z) <= cp.radius) {
    state.checkpointIndex += 1;
    if (state.checkpointIndex >= checkpoints.length) return { result: 'completed', checkpoint: cp };
    return { result: 'checkpoint', checkpoint: cp };
  }
  state.timeLeft = Math.max(0, state.timeLeft - Math.max(0, Number.isFinite(dt) ? dt : 0));
  if (state.timeLeft <= 0) return { result: 'failed', checkpoint: null };
  return { result: 'running', checkpoint: null };
}

export interface ContestWinResult {
  save: FestivalYearSave;
  cash: number;
  firstWin: boolean;
  achievementUnlocked: boolean;
}

/** Belohnt einen gewonnenen Wettbewerb (erster Sieg je Fest voll, danach kleiner Trostpreis). */
export function recordContestWin(save: FestivalYearSave, festival: FestivalDef): ContestWinResult {
  const firstWin = !save.completedFestivals.includes(festival.id);
  const cash = firstWin ? festival.contest.rewardCash : Math.round(festival.contest.rewardCash * 0.25);
  const unlocked = unlockFestivalAchievement(save);
  const completedFestivals = firstWin ? [...save.completedFestivals, festival.id] : [...save.completedFestivals];
  return {
    save: { ...unlocked.save, completedFestivals },
    cash,
    firstWin,
    achievementUnlocked: unlocked.unlocked,
  };
}

export function contestHudText(festival: FestivalDef, state: ContestState): string {
  const next = festival.contest.checkpoints[state.checkpointIndex];
  const minutes = Math.floor(Math.max(0, state.timeLeft) / 60);
  const seconds = Math.floor(Math.max(0, state.timeLeft) % 60);
  const time = `${minutes}:${String(seconds).padStart(2, '0')}`;
  if (!next) return `${festival.icon} ${festival.contest.title} · Ziel erreicht!`;
  return `${festival.icon} ${festival.contest.title} · Ziel: ${next.label} · ${time}`;
}

/** Eine Zeile für den Nachrichtensender (leer, wenn gerade kein Fest aktiv ist). */
export function festivalNewsHeadline(day: number): string {
  const active = activeFestivalsForDay(day);
  if (active.length === 0) return '';
  return active.map((festival) => festival.newsHeadline).join(' ');
}
