import type { AiDifficulty, CountryCode, Vec2 } from '../shared/types.ts';
import type { EuropeGrid } from '../world/grid.ts';
import type { AiCountryBehaviorProfile } from './profiles.ts';

export type RandomSource = () => number;

export type WaypointKind = 'city' | 'border' | 'cell';

export interface AiWaypoint extends Vec2 {
  kind: WaypointKind;
  component: number;
}

/** Wege und Zellen eines Landes, aufgeteilt in zusammenhängende Gebiete. */
export interface CountryTerritory {
  country: CountryCode;
  waypoints: AiWaypoint[];
  /** Zellmittelpunkte je Gebiet (Index = component). */
  cellsByComponent: Vec2[][];
  /** Größtes zusammenhängendes Gebiet (Startgebiet für neue Figuren). */
  mainComponent: number;
}

export type TerritoryMap = Record<CountryCode, CountryTerritory>;

export interface FigureRuntime {
  id: string;
  country: CountryCode;
  difficulty: AiDifficulty;
  x: number;
  z: number;
  yaw: number;
  targetX: number;
  targetZ: number;
  /** Persönliches Tempo (Profilwert mit kleiner Streuung). */
  speed: number;
  state: 'walk' | 'pause';
  /** Restzeit der Pause in Sekunden. */
  timer: number;
  /** Kurze Bedenkzeit, bevor die Figur losläuft. */
  reactionTimer: number;
  /** Zeit ohne Fortschritt, damit niemand an einer Ecke hängen bleibt. */
  stuckTimer: number;
  moving: boolean;
  component: number;
  leaderId: string | null;
  /** Versatz zur Leitfigur der Gruppe. */
  offsetX: number;
  offsetZ: number;
  /** Läuft die Figur gerade auf ein eigenes Ziel (Umweg)? */
  wandering: boolean;
}

/** Einfacher, deterministischer Zufallsgenerator (mulberry32). */
export function createRng(seed: number): RandomSource {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shortestAngle(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Liest aus der Karte je Land die zusammenhängenden Gebiete, Städte,
 * Grenzpunkte und Innenzellen. Ohne Three.js, damit es testbar bleibt.
 */
export function buildTerritories(grid: EuropeGrid): TerritoryMap {
  const cellKey = (col: number, row: number) => `${col},${row}`;
  const visited = new Set<string>();
  const byCountry: Record<CountryCode, CountryTerritory> = {};

  const ensure = (code: CountryCode): CountryTerritory => {
    let territory = byCountry[code];
    if (!territory) {
      territory = { country: code, waypoints: [], cellsByComponent: [], mainComponent: 0 };
      byCountry[code] = territory;
    }
    return territory;
  };

  for (const code of Object.keys(grid.countries)) ensure(code);

  // Zusammenhängende Gebiete über 4-Nachbarn suchen.
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const cell = grid.cellAt(col, row);
      if (!cell.code || visited.has(cellKey(col, row))) continue;
      const code = cell.code;
      const territory = ensure(code);
      const component = territory.cellsByComponent.length;
      const cells: Vec2[] = [];
      const queue: Array<{ col: number; row: number }> = [{ col, row }];
      visited.add(cellKey(col, row));
      while (queue.length > 0) {
        const cur = queue.pop()!;
        cells.push(grid.colRowToWorld(cur.col, cur.row));
        const neighbors: Array<[number, number]> = [
          [cur.col + 1, cur.row],
          [cur.col - 1, cur.row],
          [cur.col, cur.row + 1],
          [cur.col, cur.row - 1],
        ];
        for (const [nc, nr] of neighbors) {
          if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
          const key = cellKey(nc, nr);
          if (visited.has(key)) continue;
          if (grid.cellAt(nc, nr).code !== code) continue;
          visited.add(key);
          queue.push({ col: nc, row: nr });
        }
      }
      territory.cellsByComponent.push(cells);
    }
  }

  // Startgebiet: das größte zusammenhängende Gebiet.
  for (const territory of Object.values(byCountry)) {
    let best = 0;
    let bestSize = -1;
    territory.cellsByComponent.forEach((cells, index) => {
      if (cells.length > bestSize) {
        bestSize = cells.length;
        best = index;
      }
    });
    territory.mainComponent = best;
  }

  // Hilfsfunktion: Gebiet einer Weltposition suchen.
  const componentAt = (code: CountryCode, x: number, z: number): number | null => {
    const territory = byCountry[code];
    if (!territory) return null;
    if (grid.countryAt(x, z)?.code !== code) return null;
    const { col, row } = grid.worldToColRow(x, z);
    const key = cellKey(col, row);
    // Zelle über Nachbarzellen dem Gebiet zuordnen.
    for (let index = 0; index < territory.cellsByComponent.length; index += 1) {
      for (const p of territory.cellsByComponent[index]!) {
        const cr = grid.worldToColRow(p.x, p.z);
        if (cellKey(cr.col, cr.row) === key) return index;
      }
    }
    return null;
  };

  // Grenzpunkte: eigene Zellen mit fremdem Land als Nachbar.
  const foreignNeighbor = (col: number, row: number, code: CountryCode): boolean => {
    const neighbors: Array<[number, number]> = [
      [col + 1, row],
      [col - 1, row],
      [col, row + 1],
      [col, row - 1],
    ];
    for (const [nc, nr] of neighbors) {
      const neighbor = grid.cellAt(nc, nr).code;
      if (neighbor && neighbor !== code) return true;
    }
    return false;
  };

  for (const territory of Object.values(byCountry)) {
    const code = territory.country;
    const cellsByComp = territory.cellsByComponent;
    // Grenzpunkte und Innenzellen je Gebiet.
    for (let component = 0; component < cellsByComp.length; component += 1) {
      const cells = cellsByComp[component]!;
      const step = Math.max(1, Math.floor(cells.length / 8));
      cells.forEach((p, index) => {
        const cr = grid.worldToColRow(p.x, p.z);
        if (foreignNeighbor(cr.col, cr.row, code)) {
          territory.waypoints.push({ x: p.x, z: p.z, kind: 'border', component });
        }
        if (index % step === 0) {
          territory.waypoints.push({ x: p.x, z: p.z, kind: 'cell', component });
        }
      });
    }

    // Städte: auf das eigene Gebiet schnappen, falls die Gradangabe knapp daneben liegt.
    for (const city of grid.cityDefsOf(code)) {
      const raw = grid.lonLatToWorld(city.lon, city.lat);
      let component = componentAt(code, raw.x, raw.z);
      let point = raw;
      if (component === null) {
        let bestDist = Infinity;
        let bestPoint: Vec2 | null = null;
        let bestComponent = territory.mainComponent;
        cellsByComp.forEach((cells, index) => {
          for (const p of cells) {
            const d = (p.x - raw.x) ** 2 + (p.z - raw.z) ** 2;
            if (d < bestDist) {
              bestDist = d;
              bestPoint = p;
              bestComponent = index;
            }
          }
        });
        if (!bestPoint) continue;
        point = bestPoint;
        component = bestComponent;
      }
      territory.waypoints.push({ x: point.x, z: point.z, kind: 'city', component });
    }
  }

  return byCountry;
}

function waypointWeights(profile: AiCountryBehaviorProfile, kind: WaypointKind): number {
  if (kind === 'city') return 40 + profile.caution * 40;
  if (kind === 'border') return 20 + profile.expansion * 35 + profile.aggression * 25;
  return 25;
}

/** Wählt ein neues Ziel im gleichen Gebiet, gewichtet nach Profil. */
export function chooseTarget(
  figure: FigureRuntime,
  territory: CountryTerritory,
  profile: AiCountryBehaviorProfile,
  rng: RandomSource,
): Vec2 {
  const candidates = territory.waypoints.filter(
    (w) =>
      w.component === figure.component &&
      Math.hypot(w.x - figure.x, w.z - figure.z) > 0.6 &&
      Math.hypot(w.x - figure.targetX, w.z - figure.targetZ) > 0.4,
  );
  const pool = candidates.length > 0 ? candidates : territory.waypoints.filter((w) => w.component === figure.component);
  if (pool.length === 0) {
    const cells = territory.cellsByComponent[figure.component] ?? [];
    const fallback = cells[0] ?? { x: figure.x, z: figure.z };
    return { x: fallback.x, z: fallback.z };
  }
  let total = 0;
  const weights = pool.map((w) => {
    const weight = waypointWeights(profile, w.kind);
    total += weight;
    return weight;
  });
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i += 1) {
    roll -= weights[i]!;
    if (roll <= 0) return { x: pool[i]!.x, z: pool[i]!.z };
  }
  const last = pool[pool.length - 1]!;
  return { x: last.x, z: last.z };
}

export interface StepContext {
  grid: EuropeGrid;
  territory: CountryTerritory;
  profile: AiCountryBehaviorProfile;
  rng: RandomSource;
  leader: FigureRuntime | null;
  /** Darf die Figur hier laufen? Fehlt es, gilt ihr eigenes Land. */
  canWalk?: (x: number, z: number) => boolean;
}

function setOwnTarget(figure: FigureRuntime, territory: CountryTerritory, profile: AiCountryBehaviorProfile, rng: RandomSource): void {
  const target = chooseTarget(figure, territory, profile, rng);
  figure.targetX = target.x;
  figure.targetZ = target.z;
}

/** Ziel für eine Figur in der Gruppe: läuft versetzt hinter der Leitfigur. */
function setFollowTarget(
  figure: FigureRuntime,
  leader: FigureRuntime,
  grid: EuropeGrid,
  canWalk?: (x: number, z: number) => boolean,
): void {
  const cos = Math.cos(leader.yaw);
  const sin = Math.sin(leader.yaw);
  // Versatz in Blickrichtung der Leitfigur drehen, damit die Gruppe zusammen bleibt.
  const ox = figure.offsetX * cos + figure.offsetZ * sin;
  const oz = -figure.offsetX * sin + figure.offsetZ * cos;
  const tx = leader.x + ox;
  const tz = leader.z + oz;
  const allowed = canWalk ? canWalk(tx, tz) : grid.countryAt(tx, tz)?.code === figure.country;
  if (allowed) {
    figure.targetX = tx;
    figure.targetZ = tz;
  } else {
    figure.targetX = leader.x;
    figure.targetZ = leader.z;
  }
}

function startPause(figure: FigureRuntime, profile: AiCountryBehaviorProfile, rng: RandomSource, minScale = 1): void {
  const span = profile.pauseMaxSec - profile.pauseMinSec;
  figure.state = 'pause';
  figure.timer = (profile.pauseMinSec + rng() * span) * minScale;
  figure.moving = false;
  figure.stuckTimer = 0;
}

function pickNewGoal(figure: FigureRuntime, ctx: StepContext): void {
  const { territory, profile, rng, leader, grid } = ctx;
  if (leader && figure.leaderId) {
    const wander = rng() < profile.errorChance + 0.15;
    figure.wandering = wander;
    if (wander) {
      setOwnTarget(figure, territory, profile, rng);
    } else {
      setFollowTarget(figure, leader, grid, ctx.canWalk);
    }
  } else {
    figure.wandering = true;
    setOwnTarget(figure, territory, profile, rng);
  }
  figure.reactionTimer = profile.reactionSec * (0.7 + rng() * 0.6);
}

/**
 * Ein Bewegungsschritt einer Figur. Sie bleibt auf ihrem eigenen Land, macht
 * an Grenzen und Zielen Pausen, folgt der Leitfigur und reagiert mit kleinen
 * Fehlern. Reine Rechenfunktion ohne Three.js.
 */
export function stepFigure(figure: FigureRuntime, dt: number, ctx: StepContext): void {
  const { grid, territory, profile, rng, leader } = ctx;
  figure.moving = false;
  if (!(dt > 0)) return;

  // Gruppe: Leitfigur ist zu weit weg → Anschluss suchen.
  if (leader && figure.leaderId) {
    const far = Math.hypot(leader.x - figure.x, leader.z - figure.z) > 5.5;
    if (figure.wandering && far && rng() < dt * 0.8) {
      figure.wandering = false;
      pickNewGoal(figure, ctx);
    } else if (!figure.wandering) {
      // Laufziel der Gruppe folgt der Leitfigur.
      const beforeX = figure.targetX;
      const beforeZ = figure.targetZ;
      setFollowTarget(figure, leader, grid, ctx.canWalk);
      if (Math.hypot(beforeX - figure.targetX, beforeZ - figure.targetZ) > 0.4) {
        figure.stuckTimer = 0;
      }
    }
  }

  if (figure.reactionTimer > 0) {
    figure.reactionTimer -= dt;
    return;
  }

  if (figure.state === 'pause') {
    figure.timer -= dt;
    if (figure.timer > 0) return;
    figure.state = 'walk';
    // Manchmal bleibt die Figur nach der Pause stehen und schaut sich um.
    if (rng() < profile.errorChance * 0.3) {
      pickNewGoal(figure, ctx);
      return;
    }
  }

  const following = Boolean(leader && figure.leaderId && !figure.wandering);
  const dx = figure.targetX - figure.x;
  const dz = figure.targetZ - figure.z;
  const dist = Math.hypot(dx, dz);

  // Ziel erreicht.
  if (dist < 0.16) {
    if (following) {
      // Bei der Gruppe bleiben: steht die Leitfigur, steht die Gruppe.
      if (leader && leader.state === 'pause') {
        figure.timer = 0.2 + rng() * 0.6;
        figure.state = 'pause';
      }
      return;
    }
    if (rng() < profile.pauseChance) {
      startPause(figure, profile, rng);
      pickNewGoal(figure, ctx);
    } else {
      pickNewGoal(figure, ctx);
    }
    return;
  }

  const stepLength = figure.speed * (following && dist > 3.5 ? 1.15 : 1) * dt;
  const nx = figure.x + (dx / dist) * stepLength;
  const nz = figure.z + (dz / dist) * stepLength;

  // Nicht durchs Wasser und nicht über die Grenze: an der Grenze Halt machen.
  const allowed = ctx.canWalk ? ctx.canWalk(nx, nz) : grid.countryAt(nx, nz)?.code === figure.country;
  if (!allowed) {
    startPause(figure, profile, rng, 0.8);
    if (!following) pickNewGoal(figure, ctx);
    else if (leader) setFollowTarget(figure, leader, grid, ctx.canWalk);
    return;
  }

  figure.x = nx;
  figure.z = nz;
  figure.moving = true;

  const wantedYaw = Math.atan2(dx, dz);
  const maxTurn = 7.5 * dt;
  const turn = shortestAngle(figure.yaw, wantedYaw);
  figure.yaw += Math.max(-maxTurn, Math.min(maxTurn, turn));

  // Fortschritt prüfen, damit keine Figur an einer Ecke festhängt.
  figure.stuckTimer += dt;
  if (figure.stuckTimer > 2.6) {
    const remaining = Math.hypot(figure.targetX - figure.x, figure.targetZ - figure.z);
    if (remaining > Math.max(1.4, figure.speed * 2.2)) {
      startPause(figure, profile, rng, 0.6);
      pickNewGoal(figure, ctx);
    } else {
      figure.stuckTimer = 0;
    }
  }
}

/** Legt die Startfiguren eines Landes an: eine Leitfigur und ihre Gruppe. */
export function createCountryFigures(
  territory: CountryTerritory,
  profile: AiCountryBehaviorProfile,
  rng: RandomSource,
  grid: EuropeGrid,
): FigureRuntime[] {
  const country = territory.country;
  const cells = territory.cellsByComponent[territory.mainComponent] ?? [];
  const cityAnchors = territory.waypoints.filter(
    (w) => w.kind === 'city' && w.component === territory.mainComponent,
  );
  const anchor = cityAnchors.length > 0 ? cityAnchors[Math.floor(rng() * cityAnchors.length)]! : cells[Math.floor(rng() * Math.max(1, cells.length))]!;
  const startX = anchor?.x ?? 0;
  const startZ = anchor?.z ?? 0;

  const figures: FigureRuntime[] = [];
  const count = Math.max(1, Math.min(6, profile.figureCount));
  const ownedLand = (x: number, z: number): boolean => grid.countryAt(x, z)?.code === country;
  for (let i = 0; i < count; i += 1) {
    const isLeader = i === 0;
    let x = startX;
    let z = startZ;
    // Jede Figur bekommt einen eigenen Platz rund um den Startpunkt (v0.7:
    // nicht mehr alle aufeinander), aber nur auf eigenem Land.
    const baseAngle = (i / count) * Math.PI * 2 + rng() * 0.3;
    const angle = baseAngle;
    if (!isLeader) {
      let placed = false;
      // Mehrere Radien und Richtungen testen, damit auch schmale Länder
      // (z. B. die Slowakei) ihre Figuren sauber verteilen und keine Figur
      // auf einer anderen steht (mindestens 0.9 Abstand).
      const minSpawnGap = 0.9;
      outer: for (const radius of [0.9, 1.15, 1.4, 1.65]) {
        for (let turn = 0; turn < 16; turn += 1) {
          const a = baseAngle + turn * (Math.PI / 8);
          const tryX = startX + Math.cos(a) * radius;
          const tryZ = startZ + Math.sin(a) * radius;
          if (!ownedLand(tryX, tryZ)) continue;
          if (figures.some((f) => Math.hypot(f.x - tryX, f.z - tryZ) < minSpawnGap)) continue;
          x = tryX;
          z = tryZ;
          placed = true;
          break outer;
        }
      }
      if (!placed) {
        // Notlösung: Raster rund um den Startpunkt absuchen, nur auf eigener Seite.
        for (const radius of [0.9, 1.3, 1.7]) {
          for (let step = 0; step < 12; step += 1) {
            const a = baseAngle + step * (Math.PI / 6) + Math.PI / 2;
            const tryX = startX + Math.cos(a) * radius;
            const tryZ = startZ + Math.sin(a) * radius;
            if (!ownedLand(tryX, tryZ)) continue;
            if (figures.some((f) => Math.hypot(f.x - tryX, f.z - tryZ) < 0.75)) continue;
            x = tryX;
            z = tryZ;
            placed = true;
            break;
          }
          if (placed) break;
        }
      }
    }
    const figure: FigureRuntime = {
      id: `${country}-${i}`,
      country,
      difficulty: profile.difficulty,
      x,
      z,
      yaw: rng() * Math.PI * 2,
      targetX: x,
      targetZ: z,
      speed: profile.speed * (0.86 + rng() * 0.28),
      state: 'walk',
      timer: 0,
      reactionTimer: rng() * profile.reactionSec,
      stuckTimer: 0,
      moving: false,
      component: territory.mainComponent,
      leaderId: isLeader ? null : `${country}-0`,
      offsetX: isLeader ? 0 : Math.cos(angle) * 1.35,
      offsetZ: isLeader ? 0 : Math.sin(angle) * 1.35,
      wandering: isLeader,
    };
    if (isLeader) {
      setOwnTarget(figure, territory, profile, rng);
    } else {
      figure.targetX = x;
      figure.targetZ = z;
    }
    figures.push(figure);
  }
  return figures;
}
