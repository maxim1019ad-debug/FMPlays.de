/**
 * Freizeitangebot „Mini-Spiele“ (ab v4.4): Neon Bowl, Dart & Anker, Billiardclub Alte Münze, Pixel-Palast.
 * Reine Daten/Logik ohne DOM/Three – vollständig testbar.
 *
 * - Definitionen der 4 Orte/Mini-Spiele, Einsatz-/Deckel-/Rekordregeln, Save-Teil `minigames`.
 * - Bowling: 3 Frames, Strike/Spare-Wertung, Ziel/Kraft/Spin-Wurfberechnung, NPC „Lena“.
 * - Darts: 301 herunterwerfen, 3 Darts je Aufnahme, Doppel/Triple/Bull, Bust/Checkout, NPC „Kai“.
 * - Billard-Physik liegt in billiardsPhysics.ts, Arcade in arcadeGame.ts.
 */
import { INTERIOR_BY_ID } from '../gameplay/interiorData.ts';

export type MiniGameId = 'bowling' | 'darts' | 'billiards' | 'arcade';
export const MINIGAME_ORDER: readonly MiniGameId[] = ['bowling', 'darts', 'billiards', 'arcade'];
export type MiniGameInteriorId = 'neonBowl' | 'harborBar' | 'billiardClub' | 'arcadeHall';

export interface MiniGameDef {
  id: MiniGameId;
  title: string;
  venue: string;
  interior: MiniGameInteriorId;
  district: string;
  tagline: string;
  rules: readonly string[];
  controlsPc: string;
  controlsTouch: string;
  recordLabel: string;
  higherIsBetter: boolean;
  stakeOptions: readonly number[];
  dailyProfitCap: number;
  maxPayout: number;
  color: string;
  accentColor: number;
}

export const MINIGAME_FREE_STAKE = 0;
const DEFAULT_STAKES: readonly number[] = [MINIGAME_FREE_STAKE, 20, 50, 100];

export const MINIGAME_DEFS: Readonly<Record<MiniGameId, MiniGameDef>> = {
  bowling: {
    id: 'bowling',
    title: 'Neon Bowl',
    venue: 'Neon Bowl',
    interior: 'neonBowl',
    district: 'Neon Strip · Vergnügungsmeile',
    tagline: '3 Frames Bowling gegen Lena – Strike- und Spare-Bonus!',
    rules: [
      '3 Frames pro Spiel, pro Frame 2 Würfe (Strike = 1 Wurf).',
      'Zielen mit Schwenk-Regler, Kraft am laufenden Balken stoppen, Spin mit dem Spin-Regler.',
      'Strike: 10 + die nächsten zwei Würfe. Spare: 10 + der nächste Wurf.',
      'Gegen Lena (NPC): Wer nach 3 Frames mehr Punkte hat, gewinnt den Einsatz.',
      'Runden ca. 30–90 Sekunden. Abbruch erstattet den Einsatz.',
    ],
    controlsPc: 'A/D oder ←/→: zielen · Q/E: Spin · Leertaste: werfen (Kraftbalken)',
    controlsTouch: 'Ziel-Regler & Spin-Regler schieben · großer WURF-Knopf',
    recordLabel: 'Beste Punkte',
    higherIsBetter: true,
    stakeOptions: DEFAULT_STAKES,
    dailyProfitCap: 300,
    maxPayout: 200,
    color: '#ff5fd2',
    accentColor: 0xff5fd2,
  },
  darts: {
    id: 'darts',
    title: 'Dart & Anker',
    venue: 'Dart & Anker',
    interior: 'harborBar',
    district: 'Eisenkai · Kneipe Zum Rostigen Anker',
    tagline: '301 herunterwerfen gegen Kai – Doppel, Triple und Bull zählen!',
    rules: [
      'Beide starten bei 301 Punkten. Pro Aufnahme 3 Darts, maximal 7 Aufnahmen.',
      'Fadenkreuz bewegt sich – tippen bzw. Leertaste wirft genau dorthin.',
      'Exakt 0 = Checkout (Sieg). Unter 0 oder Rest 1 = Bust, Aufnahme zählt nicht.',
      'Doppelfeld = ×2, Triple = ×3, Bull = 25 bzw. 50.',
      'Rekord: schnellster Checkout (wenigste Darts).',
    ],
    controlsPc: 'Leertaste oder Klick auf die Scheibe: werfen',
    controlsTouch: 'Auf die Scheibe tippen oder WERFEN-Knopf',
    recordLabel: 'Schnellster Checkout (Darts)',
    higherIsBetter: false,
    stakeOptions: DEFAULT_STAKES,
    dailyProfitCap: 300,
    maxPayout: 200,
    color: '#ff5a5f',
    accentColor: 0xff5a5f,
  },
  billiards: {
    id: 'billiards',
    title: 'Billiardclub Alte Münze',
    venue: 'Billiardclub Alte Münze',
    interior: 'billiardClub',
    district: 'Altstadt · Kronenviertel',
    tagline: '6 Kugeln in 75 Sekunden einlochen – mit echter Tischphysik!',
    rules: [
      '75 Sekunden Zeit. Jede eingelochte Kugel bringt 10 Punkte.',
      'Ziehen (Maus/Finger) bestimmt Richtung und Kraft, Loslassen stößt.',
      'Banden prallen ab, Kugeln stoßen sich elastisch. Weiße Kugel eingelocht = −5 Punkte, sie kommt zurück.',
      'Ziel: alle 6 Kugeln einlochen und den Rekord brechen.',
    ],
    controlsPc: 'Maus ziehen (Richtung/Kraft), loslassen · ←/→ zielen, Leertaste halten & loslassen',
    controlsTouch: 'Auf dem Tisch ziehen und loslassen',
    recordLabel: 'Meiste Kugeln',
    higherIsBetter: true,
    stakeOptions: DEFAULT_STAKES,
    dailyProfitCap: 300,
    maxPayout: 200,
    color: '#2fbf71',
    accentColor: 0x2fbf71,
  },
  arcade: {
    id: 'arcade',
    title: 'Pixel-Palast',
    venue: 'Pixel-Palast',
    interior: 'arcadeHall',
    district: 'Neon Strip · Spielhalle',
    tagline: '60 Sekunden Ufo- und Asteroiden-Jagd – Highscore auf dem Automaten!',
    rules: [
      '60 Sekunden Zeit. Ufos (+10/+20) und Asteroiden (+5/+10) abschießen.',
      'Schiff nach links/rechts bewegen und feuern (max. 3 Schüsse gleichzeitig).',
      'Die Highscore-Liste (Top 5) steht am Automaten und im Handy.',
      'Geschafft ist geschafft: Punkte = Rekord, keine Gegner-Treffer auf dich.',
    ],
    controlsPc: 'A/D oder ←/→: bewegen · Leertaste: feuern',
    controlsTouch: '◀ ▶ bewegen · FEUER halten',
    recordLabel: 'Highscore',
    higherIsBetter: true,
    stakeOptions: DEFAULT_STAKES,
    dailyProfitCap: 200,
    maxPayout: 150,
    color: '#35d7ff',
    accentColor: 0x35d7ff,
  },
};

export function isMiniGameId(value: unknown): value is MiniGameId {
  return typeof value === 'string' && (MINIGAME_ORDER as readonly string[]).includes(value);
}

/* ------------------------------------------------------------------ Spielstand (additiv) */

export interface MinigamesSave {
  records: Record<MiniGameId, number>;
  plays: Record<MiniGameId, number>;
  wins: Record<MiniGameId, number>;
  totalNet: number;
  daily: { day: number; profit: Record<MiniGameId, number> };
  arcadeHighscores: number[];
}

function zeroMap(): Record<MiniGameId, number> {
  return { bowling: 0, darts: 0, billiards: 0, arcade: 0 };
}

export function createDefaultMinigamesSave(): MinigamesSave {
  return {
    records: zeroMap(),
    plays: zeroMap(),
    wins: zeroMap(),
    totalNet: 0,
    daily: { day: 0, profit: zeroMap() },
    arcadeHighscores: [],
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

/** Bereinigt den minigames-Teil eines Spielstands; alte Stände ohne minigames bekommen Standardwerte. */
export function sanitizeMinigamesSave(raw: unknown): MinigamesSave {
  const out = createDefaultMinigamesSave();
  const root = asRecord(raw);
  const records = asRecord(root.records);
  const plays = asRecord(root.plays);
  const wins = asRecord(root.wins);
  const daily = asRecord(root.daily);
  const dailyProfit = asRecord(daily.profit);
  for (const id of MINIGAME_ORDER) {
    const def = MINIGAME_DEFS[id];
    const rec = clampInt(records[id], 0, 1e9, 0);
    if (id === 'darts') {
      out.records[id] = rec > 0 && rec <= 1e6 ? rec : 0;
    } else {
      out.records[id] = rec;
    }
    out.plays[id] = clampInt(plays[id], 0, 1e7, 0);
    out.wins[id] = Math.min(out.plays[id], clampInt(wins[id], 0, 1e7, 0));
    out.daily.profit[id] = clampInt(dailyProfit[id], 0, def.dailyProfitCap, 0);
  }
  out.totalNet = clampInt(root.totalNet, -1e9, 1e9, 0);
  out.daily.day = clampInt(daily.day, 0, 1e7, 0);
  if (Array.isArray(root.arcadeHighscores)) {
    const list: number[] = [];
    for (const item of root.arcadeHighscores) {
      if (typeof item === 'number' && Number.isFinite(item)) list.push(Math.max(0, Math.round(item)));
    }
    list.sort((a, b) => b - a);
    out.arcadeHighscores = list.slice(0, 5);
  }
  return out;
}

export function countMinigamePlays(save: MinigamesSave | undefined | null): number {
  if (!save) return 0;
  let total = 0;
  for (const id of MINIGAME_ORDER) total += Math.max(0, Math.round(save.plays?.[id] ?? 0));
  return total;
}

/* ------------------------------------------------------------------ Einsatz / Gewinn / Deckel */

export interface MinigameRoundInput {
  game: MiniGameId;
  stake: number;
  outcome: 'win' | 'draw' | 'loss';
  /** bowling = Punkte; darts = benötigte Darts beim Checkout (0 = kein Checkout); billiards = Kugeln; arcade = Punkte. */
  score: number;
  day: number;
}

export interface MinigameSettlement {
  game: MiniGameId;
  stake: number;
  outcome: 'win' | 'draw' | 'loss';
  profitRaw: number;
  profitCapped: number;
  net: number;
  gross: number;
  recordBefore: number;
  recordAfter: number;
  newRecord: boolean;
  dailyCapReached: boolean;
  plays: number;
  wins: number;
}

export function settleMinigameRound(
  save: MinigamesSave,
  input: MinigameRoundInput,
): { save: MinigamesSave; settlement: MinigameSettlement } {
  const base = sanitizeMinigamesSave(save);
  const def = MINIGAME_DEFS[input.game];
  const day = clampInt(input.day, 0, 1e7, 0);
  const stake = def.stakeOptions.includes(input.stake) ? input.stake : MINIGAME_FREE_STAKE;
  const outcome: MinigameRoundInput['outcome'] =
    input.outcome === 'win' || input.outcome === 'draw' || input.outcome === 'loss' ? input.outcome : 'loss';
  const score = clampInt(input.score, 0, 1e9, 0);
  const recordBefore = base.records[input.game];

  // Tageswechsel: Tagesgewinn zurücksetzen.
  const dailyProfit: Record<MiniGameId, number> = { ...base.daily.profit };
  const dailyDay = base.daily.day === day ? day : day;
  if (base.daily.day !== day) {
    for (const id of MINIGAME_ORDER) dailyProfit[id] = 0;
  }

  // Roher Gewinn/Verlust.
  let profitRaw = 0;
  if (stake > 0) {
    if (outcome === 'win') {
      // Brutto-Deckel: Auszahlung höchstens maxPayout (und höchstens 2 × Einsatz).
      const maxProfit = Math.max(0, Math.min(stake, def.maxPayout - stake));
      profitRaw = maxProfit;
    } else if (outcome === 'draw') {
      profitRaw = 0;
    } else {
      profitRaw = -stake;
    }
  }

  // Tagesdeckel nur auf positive Gewinne; Verluste bleiben voll.
  let profitCapped = profitRaw;
  let dailyCapReached = false;
  if (profitRaw > 0) {
    const already = dailyProfit[input.game] ?? 0;
    const room = Math.max(0, def.dailyProfitCap - already);
    profitCapped = Math.min(profitRaw, room);
    if (profitCapped < profitRaw) dailyCapReached = true;
    dailyProfit[input.game] = already + profitCapped;
  }
  const net = profitCapped;
  const gross = stake > 0 ? stake + net : 0;

  // Rekord.
  let recordAfter = recordBefore;
  let newRecord = false;
  if (def.higherIsBetter) {
    if (score > recordBefore) {
      recordAfter = score;
      newRecord = true;
    }
  } else if (score > 0 && (recordBefore === 0 || score < recordBefore)) {
    recordAfter = score;
    newRecord = true;
  }

  // Arcade-Highscores (Top 5 absteigend).
  let arcadeHighscores = [...base.arcadeHighscores];
  if (input.game === 'arcade' && score > 0) {
    arcadeHighscores = [...arcadeHighscores, score].sort((a, b) => b - a).slice(0, 5);
  }

  const records = { ...base.records, [input.game]: recordAfter };
  const plays = { ...base.plays, [input.game]: (base.plays[input.game] ?? 0) + 1 };
  const wins = { ...base.wins, [input.game]: (base.wins[input.game] ?? 0) + (outcome === 'win' ? 1 : 0) };
  const totalNet = clampInt(base.totalNet + net, -1e9, 1e9, 0);

  const nextSave: MinigamesSave = {
    records,
    plays,
    wins,
    totalNet,
    daily: { day: dailyDay, profit: dailyProfit },
    arcadeHighscores,
  };

  return {
    save: nextSave,
    settlement: {
      game: input.game,
      stake,
      outcome,
      profitRaw,
      profitCapped,
      net,
      gross,
      recordBefore,
      recordAfter,
      newRecord,
      dailyCapReached,
      plays: plays[input.game]!,
      wins: wins[input.game]!,
    },
  };
}

export function formatMinigameRecord(game: MiniGameId, value: number): string {
  const v = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  switch (game) {
    case 'bowling':
      return `${v} Punkte`;
    case 'darts':
      return v > 0 ? `${v} Darts` : '—';
    case 'billiards':
      return `${v} ${v === 1 ? 'Kugel' : 'Kugeln'}`;
    case 'arcade':
      return `${v} Pkt.`;
  }
}

export interface MinigamePhoneItem {
  id: MiniGameId;
  title: string;
  venue: string;
  tagline: string;
  recordLabel: string;
  recordText: string;
  plays: number;
  wins: number;
  x: number;
  z: number;
}

/** Handy-Liste aller Mini-Spiele mit Rekord und Türposition (für Wegpunkt). */
export function minigamesPhoneList(save: MinigamesSave | undefined | null): MinigamePhoneItem[] {
  const data = save ?? createDefaultMinigamesSave();
  const interiors = INTERIOR_BY_ID as unknown as Record<string, { doorX?: number; doorZ?: number } | undefined>;
  return MINIGAME_ORDER.map((id) => {
    const def = MINIGAME_DEFS[id];
    const interior = interiors[def.interior];
    const record = data.records?.[id] ?? 0;
    return {
      id,
      title: def.title,
      venue: def.venue,
      tagline: def.tagline,
      recordLabel: def.recordLabel,
      recordText: formatMinigameRecord(id, record),
      plays: Math.max(0, Math.round(data.plays?.[id] ?? 0)),
      wins: Math.max(0, Math.round(data.wins?.[id] ?? 0)),
      x: typeof interior?.doorX === 'number' ? interior.doorX : 0,
      z: typeof interior?.doorZ === 'number' ? interior.doorZ : 0,
    };
  });
}

/* ------------------------------------------------------------------ Zufall (deterministisch mit Seed) */

function makeRng(seed: number): () => number {
  let a = (Math.floor(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value: number, min: number, max: number): number {
  const n = Number.isFinite(value) ? value : 0;
  return Math.max(min, Math.min(max, n));
}

/* ------------------------------------------------------------------ Bowling */

export const BOWLING_FRAMES = 3;
export const BOWLING_NPC_NAME = 'Lena';

export interface BowlingThrowInput {
  /** -1..1 (links..rechts). */
  aim: number;
  /** 0..1. */
  power: number;
  /** -1..1. */
  spin: number;
}

export interface BowlingThrowResult {
  knocked: number;
  pinsBefore: number;
  pinsAfter: number;
  strike: boolean;
  spare: boolean;
  frameIndex: number;
  frameComplete: boolean;
  phase: 'player' | 'npc' | 'finished';
}

export interface BowlingNpcFrameResult {
  rolls: number[];
  knocked: number[];
  strike: boolean;
  spare: boolean;
}

/**
 * Standard-10-Pin-Wertung für eine Frame-Liste (Frame = Würfe dieses Frames).
 * Bonuswürfe eines Strikes/Spares im letzten Frame stehen im letzten Frame.
 * Unvollständige Frames zählen erst, wenn ihre Wertung feststeht.
 */
export function calculateBowlingScore(frames: readonly (readonly number[])[]): number {
  let total = 0;
  for (let i = 0; i < frames.length; i += 1) {
    const frame = frames[i] ?? [];
    if (frame.length === 0) break;
    const isLast = i === frames.length - 1;
    if (isLast) {
      const first = frame[0] ?? 0;
      const second = frame[1] ?? 0;
      const third = frame[2] ?? 0;
      if (first === 10) {
        if (frame.length >= 3) total += 10 + second + third;
      } else if (first + second === 10) {
        if (frame.length >= 3) total += 10 + third;
      } else if (frame.length >= 2) {
        total += first + second;
      }
      break;
    }
    const first = frame[0] ?? 0;
    if (first === 10) {
      const next = frames[i + 1] ?? [];
      const after = frames[i + 2] ?? [];
      const bonus1 = next[0];
      const bonus2 = next.length >= 2 ? next[1] : after[0];
      if (bonus1 === undefined || bonus2 === undefined) break;
      total += 10 + bonus1 + bonus2;
    } else if (frame.length >= 2) {
      if (first + (frame[1] ?? 0) === 10) {
        const next = frames[i + 1] ?? [];
        const bonus = next[0];
        if (bonus === undefined) break;
        total += 10 + bonus;
      } else {
        total += first + (frame[1] ?? 0);
      }
    } else {
      break;
    }
  }
  return total;
}

/**
 * Wurfberechnung: liefert 0..pinsStanding.
 * Gutes Ziel (|aim| < 0.12) und Kraft 0.65..0.95 geben hohe Strike-Chance.
 */
export function simulateBowlingThrow(
  input: BowlingThrowInput,
  pinsStanding: number,
  rng: () => number = Math.random,
): number {
  const standing = clamp(Math.round(pinsStanding), 0, 10);
  if (standing <= 0) return 0;
  const aim = clamp(input.aim, -1, 1);
  const power = clamp(input.power, 0, 1);
  const spin = clamp(input.spin, -1, 1);
  // Perfekter Wurf (Mitte, Kraft im Sweetspot, kaum Spin) → Strike-Chance.
  if (standing === 10 && Math.abs(aim) < 0.12 && power >= 0.65 && power <= 0.95 && Math.abs(spin) < 0.35) {
    if (rng() < 0.45) return 10;
  }
  let quality = power * (1 - 0.55 * Math.abs(aim));
  quality *= 1 - 0.15 * Math.abs(spin);
  if (power < 0.3) quality *= 0.55;
  if (power > 0.98) quality *= 0.85;
  const variance = 0.55 + 0.6 * rng();
  const knocked = Math.round(quality * standing * variance);
  return clamp(knocked, 0, standing);
}

export class BowlingGame {
  private readonly rng: () => number;
  private readonly pFrames: number[][] = [];
  private readonly nFrames: number[][] = [];
  private currentFrame = 0;
  private currentThrow = 0;
  private currentPhase: 'player' | 'npc' | 'finished' = 'player';
  private currentWinner: 'player' | 'npc' | 'draw' | null = null;

  constructor(seed = 1) {
    this.rng = makeRng(seed);
    for (let i = 0; i < BOWLING_FRAMES; i += 1) {
      this.pFrames.push([]);
      this.nFrames.push([]);
    }
  }

  get phase(): 'player' | 'npc' | 'finished' {
    return this.currentPhase;
  }

  get frameIndex(): number {
    return this.currentFrame;
  }

  get throwIndex(): number {
    return this.currentThrow;
  }

  get standingPins(): number {
    return this.pinsStandingIn(this.pFrames[this.currentFrame] ?? []);
  }

  get playerRolls(): readonly number[] {
    return this.pFrames.flat();
  }

  get npcRolls(): readonly number[] {
    return this.nFrames.flat();
  }

  get playerScore(): number {
    return calculateBowlingScore(this.pFrames);
  }

  get npcScore(): number {
    return calculateBowlingScore(this.nFrames);
  }

  get winner(): 'player' | 'npc' | 'draw' | null {
    return this.currentWinner;
  }

  get frameScores(): { player: number[]; npc: number[] } {
    const out = { player: [] as number[], npc: [] as number[] };
    for (let f = 0; f < BOWLING_FRAMES; f += 1) {
      const pFrames = this.pFrames.slice(0, f + 1);
      const nFrames = this.nFrames.slice(0, f + 1);
      const pIncomplete = (this.pFrames[f]?.length ?? 0) === 0;
      const nIncomplete = (this.nFrames[f]?.length ?? 0) === 0;
      if (!pIncomplete) out.player.push(calculateBowlingScore(pFrames));
      if (!nIncomplete) out.npc.push(calculateBowlingScore(nFrames));
    }
    return out;
  }

  /** Nur phase === 'player': Wurf für den Spieler. */
  throwBall(input: BowlingThrowInput): BowlingThrowResult {
    if (this.currentPhase !== 'player') {
      return {
        knocked: 0,
        pinsBefore: 0,
        pinsAfter: 0,
        strike: false,
        spare: false,
        frameIndex: this.currentFrame,
        frameComplete: false,
        phase: this.currentPhase,
      };
    }
    const frame = this.pFrames[this.currentFrame]!;
    const pinsBefore = this.pinsStandingIn(frame);
    const knocked = simulateBowlingThrow(input, pinsBefore, this.rng);
    frame.push(knocked);
    const frameComplete = this.isFrameComplete(frame, this.currentFrame);
    const strike = knocked === 10 && pinsBefore === 10;
    const spare = frameComplete && !strike && this.frameBasePins(frame) >= 10;
    let phase: BowlingThrowResult['phase'] = 'player';
    if (frameComplete) {
      // Auch im letzten Frame wirft zuerst noch der NPC seinen Frame.
      this.currentPhase = 'npc';
      phase = 'npc';
    } else {
      this.currentThrow += 1;
    }
    return {
      knocked,
      pinsBefore,
      pinsAfter: this.pinsStandingIn(frame),
      strike,
      spare,
      frameIndex: this.currentFrame,
      frameComplete,
      phase,
    };
  }

  /** Nur phase === 'npc': spielt den kompletten NPC-Frame. */
  playNpcFrame(): BowlingNpcFrameResult {
    const empty: BowlingNpcFrameResult = { rolls: [], knocked: [], strike: false, spare: false };
    if (this.currentPhase !== 'npc') return empty;
    const frame = this.nFrames[this.currentFrame]!;
    const rolls: number[] = [];
    const knocked: number[] = [];
    let guard = 0;
    while (!this.isFrameComplete(frame, this.currentFrame) && guard < 4) {
      guard += 1;
      const pins = this.pinsStandingIn(frame);
      const input: BowlingThrowInput = {
        aim: clamp((this.rng() * 2 - 1) * 0.28, -1, 1),
        power: 0.52 + this.rng() * 0.4,
        spin: (this.rng() - 0.5) * 0.4,
      };
      const k = simulateBowlingThrow(input, pins, this.rng);
      frame.push(k);
      rolls.push(k);
      knocked.push(k);
    }
    const strike = frame.length > 0 && frame[0] === 10;
    const spare = !strike && this.isFrameComplete(frame, this.currentFrame) && this.frameBasePins(frame) >= 10;
    if (this.currentFrame >= BOWLING_FRAMES - 1) {
      this.finish();
    } else {
      this.currentFrame += 1;
      this.currentThrow = 0;
      this.currentPhase = 'player';
    }
    return { rolls, knocked, strike, spare };
  }

  private pinsStandingIn(frame: readonly number[]): number {
    const isLast = this.currentFrame >= BOWLING_FRAMES - 1;
    if (frame.length === 0) return 10;
    if (!isLast) {
      if (frame[0] === 10) return 10;
      return Math.max(0, 10 - frame.reduce((sum, v) => sum + v, 0));
    }
    const first = frame[0] ?? 0;
    if (frame.length === 1) return first === 10 ? 10 : 10 - first;
    const second = frame[1] ?? 0;
    if (frame.length === 2) {
      if (first === 10) return second === 10 ? 10 : 10 - second;
      if (first + second === 10) return 10;
      return 0;
    }
    // Dritter Bonuswurf: nach Strike+Strike neu, sonst Rest.
    if (first === 10 && second === 10) return 10;
    if (first === 10) return 10 - second;
    return 10;
  }

  private isFrameComplete(frame: readonly number[], frameIndex: number): boolean {
    const isLast = frameIndex >= BOWLING_FRAMES - 1;
    if (frame.length === 0) return false;
    if (!isLast) {
      return frame[0] === 10 || frame.length >= 2;
    }
    const first = frame[0] ?? 0;
    const second = frame[1] ?? 0;
    if (first === 10 || first + second === 10) return frame.length >= 3;
    return frame.length >= 2;
  }

  private frameBasePins(frame: readonly number[]): number {
    const first = frame[0] ?? 0;
    if (first === 10) return 10;
    return first + (frame[1] ?? 0);
  }

  private finish(): void {
    this.currentPhase = 'finished';
    const p = this.playerScore;
    const n = this.npcScore;
    this.currentWinner = p > n ? 'player' : n > p ? 'npc' : 'draw';
  }
}

/* ------------------------------------------------------------------ Darts */

export const DARTS_START = 301;
export const DARTS_MAX_TURNS = 7;
export const DARTS_NPC_NAME = 'Kai';

export type DartRing = 'single' | 'double' | 'triple' | 'outerBull' | 'innerBull' | 'miss';

export interface DartHit {
  score: number;
  ring: DartRing;
  segment: number | null;
  label: string;
}

/** Zahlenreihenfolge der Dartscheibe im Uhrzeigersinn, 20 oben. */
export const DARTS_NUMBERS: readonly number[] = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

const DART_RING_RADII = {
  innerBull: 0.037,
  outerBull: 0.094,
  tripleInner: 0.55,
  tripleOuter: 0.63,
  doubleInner: 0.9,
} as const;

/** Wertet einen Dart-Treffer aus. x,y in [-1,1]; Ursprung = Scheibenmitte, +y = oben (20). */
export function scoreDart(x: number, y: number): DartHit {
  const px = Number.isFinite(x) ? x : 99;
  const py = Number.isFinite(y) ? y : 99;
  const r = Math.hypot(px, py);
  if (r > 1) return { score: 0, ring: 'miss', segment: null, label: 'Daneben' };
  if (r <= DART_RING_RADII.innerBull) {
    return { score: 50, ring: 'innerBull', segment: null, label: '50' };
  }
  if (r <= DART_RING_RADII.outerBull) {
    return { score: 25, ring: 'outerBull', segment: null, label: '25' };
  }
  const sector = (Math.PI * 2) / 20;
  let angle = Math.atan2(px, py);
  if (angle < 0) angle += Math.PI * 2;
  const index = Math.floor((angle + sector / 2) / sector) % 20;
  const number = DARTS_NUMBERS[index]!;
  if (r >= DART_RING_RADII.tripleInner && r <= DART_RING_RADII.tripleOuter) {
    return { score: number * 3, ring: 'triple', segment: number, label: `T${number}` };
  }
  if (r >= DART_RING_RADII.doubleInner) {
    return { score: number * 2, ring: 'double', segment: number, label: `D${number}` };
  }
  return { score: number, ring: 'single', segment: number, label: `S${number}` };
}

/** 301 herunterwerfen: exakt 0 = Checkout; unter 0 oder Rest 1 = Bust (zurück auf turnStart). */
export function applyDartsThrow(
  remaining: number,
  turnStartRemaining: number,
  score: number,
): { remaining: number; bust: boolean; checkout: boolean } {
  const safeRemaining = Number.isFinite(remaining) ? remaining : 0;
  const safeStart = Number.isFinite(turnStartRemaining) ? turnStartRemaining : safeRemaining;
  const s = Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0;
  const next = safeRemaining - s;
  if (next === 0) return { remaining: 0, bust: false, checkout: true };
  if (next < 0 || next === 1) return { remaining: safeStart, bust: true, checkout: false };
  return { remaining: next, bust: false, checkout: false };
}

export class DartsGame {
  private readonly rng: () => number;
  private pRemaining = DARTS_START;
  private nRemaining = DARTS_START;
  private currentTurn = 0;
  private currentDart = 0;
  private currentPhase: 'player' | 'npc' | 'finished' = 'player';
  private currentWinner: 'player' | 'npc' | 'draw' | null = null;
  private checkoutDarts: number | null = null;
  private pTurnStart = DARTS_START;
  private nTurnStart = DARTS_START;
  private last: DartHit | null = null;
  private npcHits: DartHit[] = [];
  private statusMessage = 'Du beginnst bei 301. Viel Glück!';
  private pDartsThrown = 0;

  constructor(seed = 1) {
    this.rng = makeRng(seed);
  }

  get playerRemaining(): number {
    return this.pRemaining;
  }

  get npcRemaining(): number {
    return this.nRemaining;
  }

  get turn(): number {
    return this.currentTurn;
  }

  get dartIndex(): number {
    return this.currentDart;
  }

  get phase(): 'player' | 'npc' | 'finished' {
    return this.currentPhase;
  }

  get winner(): 'player' | 'npc' | 'draw' | null {
    return this.currentWinner;
  }

  get playerCheckoutDarts(): number | null {
    return this.checkoutDarts;
  }

  get playerTurnStart(): number {
    return this.pTurnStart;
  }

  get npcTurnStart(): number {
    return this.nTurnStart;
  }

  get lastHit(): DartHit | null {
    return this.last;
  }

  get playerDartsThrown(): number {
    return this.pDartsThrown;
  }

  get lastNpcHits(): readonly DartHit[] {
    return this.npcHits;
  }

  get message(): string {
    return this.statusMessage;
  }

  /** Nur phase === 'player': wirft einen Dart auf (x,y). */
  throwDart(
    x: number,
    y: number,
  ): { hit: DartHit; bust: boolean; checkout: boolean; turnEnded: boolean; phase: 'player' | 'npc' | 'finished' } {
    if (this.currentPhase !== 'player') {
      const dummy: DartHit = { score: 0, ring: 'miss', segment: null, label: 'Daneben' };
      return { hit: dummy, bust: false, checkout: false, turnEnded: false, phase: this.currentPhase };
    }
    const hit = scoreDart(x, y);
    this.last = hit;
    this.pDartsThrown += 1;
    const res = applyDartsThrow(this.pRemaining, this.pTurnStart, hit.score);
    let turnEnded = false;
    let checkout = false;
    let bust = false;
    if (res.checkout) {
      this.pRemaining = 0;
      this.checkoutDarts = this.pDartsThrown;
      this.currentWinner = 'player';
      this.currentPhase = 'finished';
      this.statusMessage = `Checkout! ${hit.label} – 0 Rest mit ${this.pDartsThrown} Darts!`;
      turnEnded = true;
      checkout = true;
    } else if (res.bust) {
      this.pRemaining = this.pTurnStart;
      this.statusMessage = `Bust! ${hit.label} – Rest bleibt ${this.pRemaining}.`;
      turnEnded = true;
      bust = true;
    } else {
      this.pRemaining = res.remaining;
      this.statusMessage = `${hit.label} · ${hit.score} Punkte · Rest ${this.pRemaining}.`;
      this.currentDart += 1;
      if (this.currentDart >= 3) {
        turnEnded = true;
      }
    }
    if (turnEnded && !checkout) {
      this.currentPhase = 'npc';
      this.currentDart = 0;
      this.statusMessage += ' Kai ist dran.';
    }
    return { hit, bust, checkout, turnEnded, phase: this.currentPhase };
  }

  /** Nur phase === 'npc': einfache KI wirft bis zu 3 Darts, dann nächste Aufnahme. */
  playNpcTurn(): DartHit[] {
    if (this.currentPhase !== 'npc') return [];
    const hits: DartHit[] = [];
    for (let i = 0; i < 3; i += 1) {
      const target = DartsGame.targetFor(this.rng);
      const hit = scoreDart(target.x, target.y);
      hits.push(hit);
      this.last = hit;
      const res = applyDartsThrow(this.nRemaining, this.nTurnStart, hit.score);
      if (res.checkout) {
        this.nRemaining = 0;
        this.currentWinner = 'npc';
        this.currentPhase = 'finished';
        this.statusMessage = `Kai checkt aus (${hit.label}) – Knapp verloren!`;
        break;
      }
      if (res.bust) {
        this.nRemaining = this.nTurnStart;
        this.statusMessage = `Kai bustet (${hit.label}) – Rest ${this.nRemaining}. Du bist dran!`;
        break;
      }
      this.nRemaining = res.remaining;
      if (i === 2) {
        this.statusMessage = `Kai wirft ${hits.map((h) => h.label).join(' · ')} – Rest ${this.nRemaining}. Du bist dran!`;
      }
    }
    this.npcHits = hits;
    if (this.currentPhase !== 'finished') {
      this.currentTurn += 1;
      this.pTurnStart = this.pRemaining;
      this.nTurnStart = this.nRemaining;
      this.currentDart = 0;
      if (this.currentTurn >= DARTS_MAX_TURNS) {
        this.currentPhase = 'finished';
        if (this.pRemaining < this.nRemaining) {
          this.currentWinner = 'player';
          this.statusMessage = `Zeit vorbei – Sieg nach Restpunkten (${this.pRemaining} zu ${this.nRemaining})!`;
        } else if (this.nRemaining < this.pRemaining) {
          this.currentWinner = 'npc';
          this.statusMessage = `Zeit vorbei – Kai gewinnt nach Restpunkten (${this.nRemaining} zu ${this.pRemaining}).`;
        } else {
          this.currentWinner = 'draw';
          this.statusMessage = `Zeit vorbei – Unentschieden bei ${this.pRemaining} Restpunkten.`;
        }
      } else {
        this.currentPhase = 'player';
      }
    }
    return hits;
  }

  /** Zufälliges Ziel eines NPC-Darts (leicht unpräzise, aber meist auf der Scheibe). */
  static targetFor(rng: () => number = Math.random): { x: number; y: number } {
    const roll = rng();
    const sector = (Math.PI * 2) / 20;
    const angle = Math.floor(rng() * 20) * sector;
    let radius: number;
    let jitter: number;
    if (roll < 0.05) {
      radius = rng() < 0.5 ? 0.015 : 0.065;
      const a = rng() * Math.PI * 2;
      const rr = radius + (rng() - 0.5) * 0.012;
      return { x: Math.cos(a) * rr, y: Math.sin(a) * rr };
    }
    if (roll < 0.25) {
      radius = 0.59;
      jitter = 0.025;
    } else if (roll < 0.42) {
      radius = 0.95;
      jitter = 0.03;
    } else {
      radius = 0.72;
      jitter = 0.1;
    }
    const a = angle + (rng() - 0.5) * jitter * 2;
    const rr = radius + (rng() - 0.5) * jitter;
    return { x: Math.sin(a) * rr, y: Math.cos(a) * rr };
  }
}
