/**
 * Reine Ueberlebens-Logik fuer den Spieler zu Fuss (ohne Three/DOM, testbar):
 * Gesundheit/Ruestung, Regeneration, Medkits, Sturzschaden, Sauerstoff,
 * Wasted-Geldverlust und eine ragdoll-artige Taumel-Physik.
 */

export interface DamageResult {
  health: number;
  armor: number;
  /** Wirklich von der Gesundheit abgezogener Schaden. */
  healthLost: number;
  /** Vom Panzer aufgefangener Schaden. */
  armorLost: number;
}

/** Ruestung faengt Schaden zuerst ab, danach sinkt die Gesundheit. */
export function applyArmorFirst(health: number, armor: number, amount: number): DamageResult {
  const h = Number.isFinite(health) ? Math.max(0, health) : 0;
  const a = Number.isFinite(armor) ? Math.max(0, armor) : 0;
  if (!Number.isFinite(amount) || amount <= 0) {
    return { health: h, armor: a, healthLost: 0, armorLost: 0 };
  }
  const armorLost = Math.min(a, amount);
  const rest = amount - armorLost;
  const healthLost = Math.min(h, rest);
  return {
    health: h - healthLost,
    armor: a - armorLost,
    healthLost,
    armorLost,
  };
}

export interface RegenConfig {
  cap: number;
  rate: number;
  delay: number;
}

/**
 * Langsame Regeneration: erst nach `delay` Sekunden ohne Schaden und nur bis `cap`.
 * Oberhalb von `cap` heilt nichts von allein (Medkits noetig).
 */
export function regenerateHealth(
  health: number,
  timeSinceDamage: number,
  dt: number,
  cfg: RegenConfig,
): number {
  if (!Number.isFinite(health) || !Number.isFinite(dt) || dt <= 0) return health;
  if (timeSinceDamage < cfg.delay) return health;
  if (health >= cfg.cap) return health;
  const step = Math.min(dt, 0.25);
  return Math.min(cfg.cap, health + cfg.rate * step);
}

export interface MedkitResult {
  health: number;
  medkits: number;
  used: boolean;
}

/** Benutzt ein Medkit: nur wenn vorhanden, nicht tot und Gesundheit nicht voll. */
export function useMedkit(
  health: number,
  medkits: number,
  maxHealth: number,
  healAmount: number,
): MedkitResult {
  if (!Number.isFinite(health) || !Number.isFinite(medkits) || medkits <= 0) {
    return { health, medkits: Math.max(0, medkits), used: false };
  }
  if (health >= maxHealth) return { health, medkits, used: false };
  return {
    health: Math.min(maxHealth, health + Math.max(0, healAmount)),
    medkits: medkits - 1,
    used: true,
  };
}

/** Sturzschaden aus der Fallhoehe in Metern (0 unterhalb der sicheren Hoehe). */
export function fallDamageFor(fallDistance: number, safeHeight: number, perMeter: number, maxDamage: number): number {
  if (!Number.isFinite(fallDistance) || fallDistance <= safeHeight) return 0;
  const damage = (fallDistance - safeHeight) * perMeter;
  return Math.min(maxDamage, Math.max(0, Math.round(damage)));
}

export interface OxygenUpdate {
  oxygen: number;
  /** Schaden in diesem Schritt durch Ertrinken (0, wenn noch Sauerstoff da ist). */
  damage: number;
}

/** Sauerstoff: unter Wasser sinkt er, an der Luft fuellt er sich wieder auf. */
export function updateOxygen(
  oxygen: number,
  submerged: boolean,
  dt: number,
  cfg: { max: number; drain: number; regen: number; drownRate: number },
): OxygenUpdate {
  if (!Number.isFinite(oxygen) || !Number.isFinite(dt) || dt <= 0) {
    return { oxygen: Math.max(0, oxygen), damage: 0 };
  }
  const step = Math.min(dt, 0.25);
  if (!submerged) {
    return { oxygen: Math.min(cfg.max, oxygen + cfg.regen * step), damage: 0 };
  }
  const next = Math.max(0, oxygen - cfg.drain * step);
  const damage = next <= 0 ? cfg.drownRate * step : 0;
  return { oxygen: next, damage };
}

/** Geldverlust beim "Wasted": Anteil des Bargelds (gerundet, nie negativ). */
export function wastedCashLoss(cash: number, fraction: number): number {
  if (!Number.isFinite(cash) || cash <= 0) return 0;
  return Math.max(0, Math.min(Math.round(cash), Math.round(cash * Math.max(0, Math.min(1, fraction)))));
}

/** Strafe beim "Busted": mindestens 100 $, sonst 100 $ pro Stern. */
export function bustedFineFor(level: number): number {
  const lvl = Number.isFinite(level) ? Math.max(0, Math.round(level)) : 0;
  return Math.max(100, lvl * 100);
}

export interface ParachuteDeployCheck {
  grounded: boolean;
  dead: boolean;
  deployed: boolean;
  heightAboveGround: number;
  vy: number;
  minHeight: number;
  maxVy: number;
}

/** Darf der Fallschirm jetzt geoeffnet werden? (Mindesthoehe + im Fallen) */
export function canDeployParachute(check: ParachuteDeployCheck): boolean {
  if (check.grounded || check.dead || check.deployed) return false;
  if (!Number.isFinite(check.heightAboveGround) || check.heightAboveGround < check.minHeight) return false;
  return check.vy <= check.maxVy;
}

// ---------------------------------------------------------------- Ragdoll

export interface RagdollSnapshot {
  active: boolean;
  /** 0..1 – voller Taumel, 0 = normale Haltung (waehrend Aufstehen ausblenden). */
  weight: number;
  /** 0..1 – Fortschritt der Aufstehen-Animation. */
  getUp: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  time: number;
}

/**
 * Leichte ragdoll-artige Physik ohne Engine: der Koerper wird angestossen,
 * fliegt/taumelt mit Schwerkraft, landet auf dem Boden (Abpraller) und richtet
 * sich danach mit einer Aufstehen-Animation wieder auf.
 */
export class RagdollMotion {
  active = false;
  tumbling = false;
  private phase: 'idle' | 'tumble' | 'getup' = 'idle';
  private time = 0;
  private tumbleDuration = 1.05;
  private getUpDuration = 0.55;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private spin = 1;
  private spin2 = 1;
  private landY = 0;

  /** Loest einen Taumel aus. `strength` 0..1 steuert Wurfweite und Dauer. */
  trigger(strength: number, dirX = 0, dirZ = 0): void {
    const s = Math.max(0.15, Math.min(1.4, Number.isFinite(strength) ? strength : 1));
    this.phase = 'tumble';
    this.active = true;
    this.tumbling = true;
    this.time = 0;
    this.tumbleDuration = 0.7 + 0.45 * s;
    this.getUpDuration = 0.45 + 0.2 * s;
    const len = Math.hypot(dirX, dirZ);
    const nx = len > 0.001 ? dirX / len : 0;
    const nz = len > 0.001 ? dirZ / len : 0;
    this.vx = nx * (2.2 + 2.6 * s);
    this.vz = nz * (2.2 + 2.6 * s);
    this.vy = 1.6 + 1.8 * Math.min(1, s);
    this.ox = 0;
    this.oy = 0;
    this.oz = 0;
    this.spin = 5.5 + s * 4.5;
    this.spin2 = 7.5 + s * 5.0;
    this.landY = 0.12;
  }

  /** Bricht den Taumel ab (z. B. beim Respawn). */
  cancel(): void {
    this.phase = 'idle';
    this.active = false;
    this.tumbling = false;
    this.time = 0;
    this.ox = 0;
    this.oy = 0;
    this.oz = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
  }

  update(dt: number): void {
    if (!this.active) return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.time += step;
    if (this.phase === 'tumble') {
      this.vy -= 16 * step;
      this.ox += this.vx * step;
      this.oy += this.vy * step;
      this.oz += this.vz * step;
      // Bodenkontakt: Koerper bleibt an der Bodenhoehe, etwas abprallen.
      if (this.oy < this.landY) {
        this.oy = this.landY;
        if (this.vy < -1.6) {
          this.vy = -this.vy * 0.28;
          this.vx *= 0.55;
          this.vz *= 0.55;
        } else {
          this.vy = 0;
          this.vx *= Math.max(0, 1 - 9 * step);
          this.vz *= Math.max(0, 1 - 9 * step);
        }
      }
      if (this.time >= this.tumbleDuration) {
        this.phase = 'getup';
        this.time = 0;
        this.tumbling = false;
      }
      return;
    }
    // Aufstehen: Koerper richtet sich wieder auf.
    if (this.time >= this.getUpDuration) {
      this.cancel();
    }
  }

  get snapshot(): RagdollSnapshot {
    if (!this.active) {
      return { active: false, weight: 0, getUp: 1, offsetX: 0, offsetY: 0, offsetZ: 0, rotX: 0, rotY: 0, rotZ: 0, time: 0 };
    }
    if (this.phase === 'tumble') {
      const decay = Math.max(0, 1 - (this.time / this.tumbleDuration) * 0.55);
      return {
        active: true,
        weight: 1,
        getUp: 0,
        offsetX: this.ox,
        offsetY: this.oy,
        offsetZ: this.oz,
        rotX: Math.sin(this.time * this.spin) * 0.95 * decay,
        rotY: this.time * this.spin2 * 0.45 * decay,
        rotZ: Math.cos(this.time * this.spin * 0.83) * 0.85 * decay,
        time: this.time,
      };
    }
    const p = Math.min(1, this.time / this.getUpDuration);
    const smooth = p * p * (3 - 2 * p);
    return {
      active: true,
      weight: 1 - smooth,
      getUp: smooth,
      offsetX: this.ox * (1 - smooth),
      offsetY: this.oy * (1 - smooth),
      offsetZ: this.oz * (1 - smooth),
      rotX: 0,
      rotY: 0,
      rotZ: 0,
      time: this.time,
    };
  }
}
