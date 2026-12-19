/**
 * Pixel-Palast (Arcade-Automat, Freizeit-Update ab v4.4): reines 60-Sekunden-Weltraumspiel
 * ohne DOM/Three. Spielfeld 100 × 100 (y = 0 oben, Schiff unten bei y ≈ 85).
 * Eigene Namen/Formen (Ufos + Asteroiden), keine geschützten Marken.
 */

export const ARCADE_DURATION_SEC = 60;
export const ARCADE_MAX_HIGHSCORES = 5;

export const ARCADE_FIELD = {
  width: 100,
  height: 100,
  shipY: 85,
  shipRadius: 3.2,
  shipSpeed: 62,
  bulletSpeed: 88,
  bulletRadius: 1.4,
  fireCooldownSec: 0.22,
  maxBullets: 3,
} as const;

export interface ArcadeInput {
  /** -1 links, +1 rechts. */
  move: number;
  fire: boolean;
}

export interface ArcadeBullet {
  x: number;
  y: number;
  vy: number;
}

export interface ArcadeEnemy {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  points: number;
  kind: 'ufo' | 'asteroid';
}

export interface ArcadeState {
  shipX: number;
  bullets: readonly ArcadeBullet[];
  enemies: readonly ArcadeEnemy[];
  score: number;
  timeLeft: number;
  finished: boolean;
  hits: number;
  shots: number;
}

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

/** Fügt einen Highscore ein: absteigend, höchstens 5 Einträge, ganze Zahlen >= 0. */
export function addArcadeHighscore(list: readonly number[], score: number): number[] {
  const clean = (value: number): number =>
    Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  const out = list.filter((value) => Number.isFinite(value)).map(clean);
  out.push(clean(score));
  out.sort((a, b) => b - a);
  return out.slice(0, ARCADE_MAX_HIGHSCORES);
}

export class ArcadeGame {
  private readonly rng: () => number;
  private shipX = ARCADE_FIELD.width / 2;
  private bullets: ArcadeBullet[] = [];
  private enemies: ArcadeEnemy[] = [];
  private score = 0;
  private timeLeft = ARCADE_DURATION_SEC;
  private finished = false;
  private hits = 0;
  private shots = 0;
  private cooldown = 0;
  private spawnTimer = 0.6;
  private nextId = 1;

  constructor(seed?: number) {
    this.rng = makeRng(seed ?? Math.floor(Math.random() * 0xffffffff) + 1);
  }

  get state(): ArcadeState {
    return {
      shipX: this.shipX,
      bullets: this.bullets.map((b) => ({ ...b })),
      enemies: this.enemies.map((e) => ({ ...e })),
      score: this.score,
      timeLeft: this.timeLeft,
      finished: this.finished,
      hits: this.hits,
      shots: this.shots,
    };
  }

  restart(): void {
    this.shipX = ARCADE_FIELD.width / 2;
    this.bullets = [];
    this.enemies = [];
    this.score = 0;
    this.timeLeft = ARCADE_DURATION_SEC;
    this.finished = false;
    this.hits = 0;
    this.shots = 0;
    this.cooldown = 0;
    this.spawnTimer = 0.6;
    this.nextId = 1;
  }

  update(dt: number, input: ArcadeInput): void {
    if (this.finished) return;
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    if (step <= 0) return;
    this.timeLeft = Math.max(0, this.timeLeft - step);

    // Schiff bewegen (x 4..96)
    const move = Number.isFinite(input.move) ? Math.max(-1, Math.min(1, input.move)) : 0;
    this.shipX = Math.max(4, Math.min(ARCADE_FIELD.width - 4, this.shipX + move * ARCADE_FIELD.shipSpeed * step));

    // Schießen mit Abklingzeit und maximal 3 Kugeln
    this.cooldown = Math.max(0, this.cooldown - step);
    if (input.fire && this.cooldown <= 0 && this.bullets.length < ARCADE_FIELD.maxBullets) {
      this.bullets.push({ x: this.shipX, y: ARCADE_FIELD.shipY - ARCADE_FIELD.shipRadius, vy: -ARCADE_FIELD.bulletSpeed });
      this.shots += 1;
      this.cooldown = ARCADE_FIELD.fireCooldownSec;
    }

    // Kugeln
    for (const bullet of this.bullets) bullet.y += bullet.vy * step;
    this.bullets = this.bullets.filter((b) => b.y > -3);

    // Gegner spawnen (Rate steigt mit der Zeit)
    const elapsed = ARCADE_DURATION_SEC - this.timeLeft;
    const progress = Math.max(0, Math.min(1, elapsed / ARCADE_DURATION_SEC));
    const interval = 1.1 - 0.55 * progress;
    this.spawnTimer -= step;
    while (this.spawnTimer <= 0 && this.timeLeft > 0) {
      this.spawnTimer += interval * (0.85 + this.rng() * 0.3);
      this.spawnEnemy(progress);
    }

    // Gegner bewegen
    for (const enemy of this.enemies) {
      enemy.x += enemy.vx * step;
      enemy.y += enemy.vy * step;
      if (enemy.x < enemy.radius) {
        enemy.x = enemy.radius;
        enemy.vx = Math.abs(enemy.vx);
      } else if (enemy.x > ARCADE_FIELD.width - enemy.radius) {
        enemy.x = ARCADE_FIELD.width - enemy.radius;
        enemy.vx = -Math.abs(enemy.vx);
      }
    }
    this.enemies = this.enemies.filter((e) => e.y < ARCADE_FIELD.height + 8);

    // Kugel-Gegner-Treffer
    for (const bullet of this.bullets) {
      for (const enemy of this.enemies) {
        if (bullet.y > -1000 && Math.hypot(bullet.x - enemy.x, bullet.y - enemy.y) <= enemy.radius + ARCADE_FIELD.bulletRadius) {
          this.score += enemy.points;
          this.hits += 1;
          bullet.y = -1000;
          enemy.y = 9999;
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.y > -3);
    this.enemies = this.enemies.filter((e) => e.y < ARCADE_FIELD.height + 8);

    if (this.timeLeft <= 0) {
      this.finished = true;
      this.timeLeft = 0;
    }
  }

  private spawnEnemy(progress: number): void {
    const isUfo = this.rng() < 0.45;
    const radius = isUfo ? 3.4 + this.rng() * 1.2 : 3.0 + this.rng() * 2.6;
    const x = radius + 2 + this.rng() * (ARCADE_FIELD.width - radius * 2 - 4);
    const speed = 16 + this.rng() * 10 + progress * 10;
    const drift = (this.rng() - 0.5) * (isUfo ? 26 : 8);
    const points = isUfo ? 10 + Math.round(this.rng() * 2) * 5 : 5 + Math.round(this.rng() * 2) * 2.5;
    this.enemies.push({
      id: this.nextId++,
      x,
      y: -radius - 1,
      vx: drift,
      vy: speed,
      radius,
      points: Math.round(points),
      kind: isUfo ? 'ufo' : 'asteroid',
    });
  }
}
