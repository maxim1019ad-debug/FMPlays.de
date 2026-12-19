/**
 * Billard (Freizeit-Update ab v4.4): reine 2D-Tischphysik ohne DOM/Three.
 * Tisch 2,0 × 1,0 m, 6 Objektkugeln + weiße Kugel, 6 Taschen (4 Ecken + 2 Mitten).
 * Kugel-Kugel-Stoß (gleiche Masse, elastisch), Bandenreflexion, Reibung.
 */

export const BILLIARDS_TABLE = {
  width: 2.0,
  height: 1.0,
  ballRadius: 0.032,
  pocketRadius: 0.075,
} as const;

/** Zeitlimit einer Partie in Sekunden. */
export const BILLIARDS_SHOT_SECONDS = 75;

export const BILLIARDS_COLORS: readonly string[] = [
  '#f2c230', // 1 gelb
  '#2f6fe0', // 2 blau
  '#e04b3a', // 3 rot
  '#7a4bd6', // 4 lila
  '#f08a24', // 5 orange
  '#2f9a5a', // 6 grün
];

export interface BilliardBall {
  /** 'cue' oder '1'..'6'. */
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  pocketed: boolean;
}

export interface BilliardsState {
  balls: BilliardBall[];
  shotActive: boolean;
  pocketedCount: number;
  scratchCount: number;
  score: number;
}

export interface BilliardsStepResult {
  pocketed: string[];
  scratch: boolean;
  stopped: boolean;
}

const CUE_START = { x: BILLIARDS_TABLE.width * 0.25, y: BILLIARDS_TABLE.height * 0.78 };
const MAX_CUE_SPEED = 3.2;
const ROLL_FRICTION = 0.62;
const MIN_SPEED = 0.02;
const WALL_RESTITUTION = 0.82;
const BALL_RESTITUTION = 0.97;

const POCKETS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 0, y: 0 },
  { x: BILLIARDS_TABLE.width, y: 0 },
  { x: 0, y: BILLIARDS_TABLE.height },
  { x: BILLIARDS_TABLE.width, y: BILLIARDS_TABLE.height },
  { x: 0, y: BILLIARDS_TABLE.height / 2 },
  { x: BILLIARDS_TABLE.width, y: BILLIARDS_TABLE.height / 2 },
];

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

export function createBilliardsState(seed = 1): BilliardsState {
  const r = BILLIARDS_TABLE.ballRadius;
  const rng = makeRng(seed);
  const balls: BilliardBall[] = [
    {
      id: 'cue',
      x: CUE_START.x + (rng() - 0.5) * 0.002,
      y: CUE_START.y,
      vx: 0,
      vy: 0,
      radius: r,
      color: '#f6f3ea',
      pocketed: false,
    },
  ];
  // Dreieck aus 6 Objektkugeln (Reihen 1+2+3) mit Spitze Richtung Cue (links).
  const apexX = BILLIARDS_TABLE.width * 0.62;
  const apexY = BILLIARDS_TABLE.height * 0.5;
  const gap = r * 2 + 0.004;
  const rows = [1, 2, 3];
  let id = 1;
  for (let row = 0; row < rows.length; row += 1) {
    const count = rows[row]!;
    const x = apexX + row * gap * 0.87 + (rng() - 0.5) * 0.001;
    for (let i = 0; i < count; i += 1) {
      const y = apexY + (i - (count - 1) / 2) * gap;
      balls.push({
        id: String(id),
        x,
        y,
        vx: 0,
        vy: 0,
        radius: r,
        color: BILLIARDS_COLORS[(id - 1) % BILLIARDS_COLORS.length]!,
        pocketed: false,
      });
      id += 1;
    }
  }
  return { balls, shotActive: false, pocketedCount: 0, scratchCount: 0, score: 0 };
}

export function allBallsStopped(state: BilliardsState): boolean {
  for (const ball of state.balls) {
    if (ball.pocketed) continue;
    if (Math.hypot(ball.vx, ball.vy) > MIN_SPEED) return false;
  }
  return true;
}

export function aimCue(state: BilliardsState, angle: number, power: number): boolean {
  if (state.shotActive) return false;
  const cue = state.balls.find((ball) => ball.id === 'cue');
  if (!cue || cue.pocketed) return false;
  if (!Number.isFinite(angle) || !Number.isFinite(power)) return false;
  const p = Math.max(0.05, Math.min(1, power));
  const speed = MAX_CUE_SPEED * p;
  cue.vx = Math.cos(angle) * speed;
  cue.vy = Math.sin(angle) * speed;
  state.shotActive = true;
  return true;
}

function nearestPocket(x: number, y: number): { x: number; y: number } | null {
  for (const pocket of POCKETS) {
    if (Math.hypot(x - pocket.x, y - pocket.y) <= BILLIARDS_TABLE.pocketRadius) return pocket;
  }
  return null;
}

/** Ein Physik-Subschritt (feste kleine Schrittweite, damit nichts durchläuft). */
function substep(state: BilliardsState, dt: number, events: BilliardsStepResult): void {
  const { width: W, height: H } = BILLIARDS_TABLE;
  const balls = state.balls;
  // Bewegung + Reibung
  for (const ball of balls) {
    if (ball.pocketed) continue;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const damp = Math.exp(-ROLL_FRICTION * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    if (Math.hypot(ball.vx, ball.vy) < MIN_SPEED) {
      ball.vx = 0;
      ball.vy = 0;
    }
  }
  // Banden
  for (const ball of balls) {
    if (ball.pocketed) continue;
    const r = ball.radius;
    if (ball.x < r) {
      ball.x = r;
      ball.vx = Math.abs(ball.vx) * WALL_RESTITUTION;
    } else if (ball.x > W - r) {
      ball.x = W - r;
      ball.vx = -Math.abs(ball.vx) * WALL_RESTITUTION;
    }
    if (ball.y < r) {
      ball.y = r;
      ball.vy = Math.abs(ball.vy) * WALL_RESTITUTION;
    } else if (ball.y > H - r) {
      ball.y = H - r;
      ball.vy = -Math.abs(ball.vy) * WALL_RESTITUTION;
    }
  }
  // Kugel-Kugel-Stöße (gleiche Masse, elastisch, nicht überlappend)
  for (let i = 0; i < balls.length; i += 1) {
    const a = balls[i]!;
    if (a.pocketed) continue;
    for (let j = i + 1; j < balls.length; j += 1) {
      const b = balls[j]!;
      if (b.pocketed) continue;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dist = Math.hypot(dx, dy);
      const minDist = a.radius + b.radius;
      if (dist >= minDist) continue;
      if (dist < 1e-9) {
        dx = 1;
        dy = 0;
        dist = 1;
      }
      const nx = dx / dist;
      const ny = dy / dist;
      // Positionskorrektur
      const overlap = (minDist - dist) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      // Relativgeschwindigkeit entlang der Normale
      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const vn = rvx * nx + rvy * ny;
      if (vn >= 0) continue;
      const impulse = (-(1 + BALL_RESTITUTION) * vn) / 2;
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;
    }
  }
  // Taschen
  for (const ball of balls) {
    if (ball.pocketed) continue;
    const pocket = nearestPocket(ball.x, ball.y);
    if (!pocket) continue;
    ball.pocketed = true;
    ball.vx = 0;
    ball.vy = 0;
    ball.x = pocket.x;
    ball.y = pocket.y;
    if (ball.id === 'cue') {
      state.scratchCount += 1;
      state.score = Math.max(0, state.score - 5);
      events.scratch = true;
    } else {
      state.pocketedCount += 1;
      state.score += 10;
      events.pocketed.push(ball.id);
    }
  }
  // Cue-Scratch: weiße Kugel nach dem Stoß neu aufsetzen (sobald sie „eingelocht“ ist).
  const cue = balls.find((ball) => ball.id === 'cue');
  if (cue && cue.pocketed) {
    let free = false;
    for (let tries = 0; tries < 40 && !free; tries += 1) {
      const cx = CUE_START.x + (tries % 5) * cue.radius * 2.2;
      const cy = CUE_START.y - Math.floor(tries / 5) * cue.radius * 2.2;
      free = balls.every(
        (other) => other === cue || other.pocketed || Math.hypot(other.x - cx, other.y - cy) > other.radius + cue.radius + 0.002,
      );
      if (free) {
        cue.x = cx;
        cue.y = cy;
      }
    }
    cue.pocketed = false;
    cue.vx = 0;
    cue.vy = 0;
  }
}

export function stepBilliards(state: BilliardsState, dt: number): BilliardsStepResult {
  const events: BilliardsStepResult = { pocketed: [], scratch: false, stopped: false };
  const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.05, dt)) : 0;
  if (!state.shotActive || safeDt <= 0) return events;
  const SUB = 1 / 240;
  let remaining = safeDt;
  while (remaining > 1e-9) {
    const h = Math.min(SUB, remaining);
    substep(state, h, events);
    remaining -= h;
  }
  if (allBallsStopped(state)) {
    for (const ball of state.balls) {
      ball.vx = 0;
      ball.vy = 0;
    }
    state.shotActive = false;
    events.stopped = true;
  }
  return events;
}
