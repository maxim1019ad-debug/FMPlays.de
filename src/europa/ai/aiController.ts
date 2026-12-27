import * as THREE from 'three';
import type {
  AiFigureState,
  CountryCode,
  EuropaModule,
  EuropaModuleContext,
} from '../shared/types.ts';
import type { EuropeGrid } from '../world/grid.ts';
import { createAiFigureVisual, type AiFigureVisual } from './aiFigures.ts';
import {
  buildTerritories,
  createCountryFigures,
  createRng,
  stepFigure,
  type CountryTerritory,
  type FigureRuntime,
  type TerritoryMap,
} from './figureLogic.ts';
import { createCountryProfiles, type AiCountryBehaviorProfile } from './profiles.ts';

export interface AiControllerOptions {
  /** Startwert für den Zufall. Gleicher Wert = gleicher Ablauf. */
  seed?: number;
  /** Aktueller Besitzer je Land (aus dem Strategie-Modus). Fehlt es, gilt jedes Land sich selbst. */
  ownership?: () => Record<CountryCode, CountryCode> | null;
}

/** Weidegebiet eines Besitzers: alle Länder, die ihm gerade gehören. */
function buildOwnerTerritories(base: TerritoryMap, owners: Record<CountryCode, CountryCode>): TerritoryMap {
  const merged: TerritoryMap = {};
  for (const territory of Object.values(base)) {
    const owner = owners[territory.country] ?? territory.country;
    let target = merged[owner];
    if (!target) {
      target = { country: owner, waypoints: [], cellsByComponent: [[]], mainComponent: 0 };
      merged[owner] = target;
    }
    for (const wp of territory.waypoints) {
      target.waypoints.push({ ...wp, component: 0 });
    }
    for (const cells of territory.cellsByComponent) {
      target.cellsByComponent[0]!.push(...cells);
    }
  }
  return merged;
}

/**
 * Baustein C: KI-Länder und Figuren als EuropaModule.
 * Beim ersten Bild werden alle Länder mit Profil und Figuren angelegt,
 * danach laufen die Figuren sichtbar über ihr eigenes Land.
 */
export interface AiController extends EuropaModule {
  /** Aktuelle Figuren (auch für den späteren Strategie-Modus und MatchState). */
  getFigures(): AiFigureState[];
  /** Profile aller Länder (Schwierigkeit, Angriffslust, Vorsicht, Ausbreitung). */
  getProfiles(): Record<CountryCode, AiCountryBehaviorProfile>;
  /** Profil eines einzelnen Landes. */
  getProfile(country: CountryCode): AiCountryBehaviorProfile | null;
  /** Anzahl aller Figuren (alle Länder). */
  getFigureCount(): number;
  /** Figuren eines Landes als reine Zustandskopie. */
  getFiguresOf(country: CountryCode): AiFigureState[];
  /** Sichtbare 3D-Gruppe, sobald die Engine sie in die Szene gehängt hat. */
  readonly group: THREE.Group | null;
}

function toFigureState(fig: FigureRuntime): AiFigureState {
  return {
    id: fig.id,
    country: fig.country,
    x: fig.x,
    z: fig.z,
    yaw: fig.yaw,
    targetX: fig.targetX,
    targetZ: fig.targetZ,
  };
}

export function createAiController(options: AiControllerOptions = {}): AiController {
  const seed = options.seed ?? 20261227;

  let grid: EuropeGrid | null = null;
  let visual: AiFigureVisual | null = null;
  let profiles: Record<CountryCode, AiCountryBehaviorProfile> = {};
  let territories: TerritoryMap = {};
  let ownerTerritories: TerritoryMap | null = null;
  let ownershipSignature = '';
  let figures: FigureRuntime[] = [];
  let disposed = false;

  function initialize(ctx: EuropaModuleContext): boolean {
    const ctxGrid = ctx.grid;
    const ctxScene = ctx.scene;
    if (!ctxGrid || !ctxScene) return false;

    grid = ctxGrid;
    const codes = Object.keys(ctxGrid.countries);
    profiles = createCountryProfiles(codes);
    territories = buildTerritories(ctxGrid);

    const rng = createRng(seed);
    figures = [];
    for (const code of [...codes].sort()) {
      const territory = territories[code];
      const profile = profiles[code];
      if (!territory || !profile) continue;
      figures.push(...createCountryFigures(territory, profile, rng, ctxGrid));
    }

    visual = createAiFigureVisual(
      figures.length,
      figures.map((f) => f.country),
      { colors: Object.fromEntries(codes.map((code) => [code, ctxGrid.countries[code]!.color])) },
    );
    ctxScene.add(visual.group);
    return true;
  }

  // Index der Figur über die Id, damit die Leitfigur schnell gefunden wird.
  const figureById = new Map<string, FigureRuntime>();

  return {
    id: 'ai-controller',
    get group() {
      return visual ? visual.group : null;
    },
    getProfiles: () => profiles,
    getProfile: (country) => profiles[country] ?? null,
    getFigureCount: () => figures.length,
    getFigures: () => figures.map(toFigureState),
    getFiguresOf: (country) => figures.filter((f) => f.country === country).map(toFigureState),
    update: (ctx) => {
      if (disposed) return;
      if (!visual && !initialize(ctx)) return;
      if (!grid || !visual) return;

      // Leitfiguren einmal je Bild nachschlagen.
      figureById.clear();
      for (const fig of figures) figureById.set(fig.id, fig);

      // Besitz aus dem Strategie-Modus: nach einer Eroberung wechselt die Figur
      // den Besitzer und läuft im neuen Besitz weiter, nie auf altem Land.
      const owners = options.ownership?.() ?? null;
      if (owners) {
        const signature = Object.keys(owners)
          .sort()
          .map((code) => `${code}:${owners[code] ?? code}`)
          .join(',');
        if (signature !== ownershipSignature || !ownerTerritories) {
          ownershipSignature = signature;
          ownerTerritories = buildOwnerTerritories(territories, owners);
        }
      }
      const merged = owners ? ownerTerritories : null;

      const dt = Math.max(0, Math.min(0.1, ctx.dt));
      for (let index = 0; index < figures.length; index += 1) {
        const fig = figures[index]!;
        let canWalk: ((x: number, z: number) => boolean) | undefined;
        if (owners) {
          const owner = owners[fig.country] ?? fig.country;
          if (owner !== fig.country) {
            fig.country = owner;
            fig.component = 0;
            visual.setFigureColor(index, grid.countries[owner]?.color ?? '#38bdf8');
          } else if (fig.component !== 0) {
            fig.component = 0;
          }
          const current = fig.country;
          canWalk = (x, z) => {
            const land = grid!.countryAt(x, z)?.code;
            if (!land) return false;
            return (owners[land] ?? land) === current;
          };
        }
        const territory = (merged?.[fig.country] ?? territories[fig.country]) as CountryTerritory | undefined;
        const profile = profiles[fig.country];
        if (!territory || !profile) continue;
        stepFigure(fig, dt, {
          grid,
          territory,
          profile,
          rng: figRng(fig),
          leader: fig.leaderId ? figureById.get(fig.leaderId) ?? null : null,
          canWalk,
        });
      }

      visual.sync(figures, (x, z) => grid!.heightAt(x, z), ctx.player.x, ctx.player.z, dt);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (visual) {
        visual.group.removeFromParent();
        visual.dispose();
        visual = null;
      }
      figureById.clear();
      figures = [];
    },
  };
}

// Jede Figur bekommt einen eigenen, stabilen Zufallsstrom.
const figureRngs = new WeakMap<FigureRuntime, () => number>();
let rngCounter = 0;

function figRng(fig: FigureRuntime): () => number {
  let rng = figureRngs.get(fig);
  if (!rng) {
    rngCounter += 1;
    // Seed aus Id und Zähler, damit der Ablauf reproduzierbar bleibt.
    let h = 0x811c9dc5 ^ rngCounter;
    for (let i = 0; i < fig.id.length; i += 1) {
      h ^= fig.id.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    rng = createRng(h >>> 0);
    figureRngs.set(fig, rng);
  }
  return rng;
}
