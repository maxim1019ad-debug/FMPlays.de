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
  type FigureRuntime,
  type TerritoryMap,
} from './figureLogic.ts';
import { createCountryProfiles, type AiCountryBehaviorProfile } from './profiles.ts';

export interface AiControllerOptions {
  /** Startwert für den Zufall. Gleicher Wert = gleicher Ablauf. */
  seed?: number;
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

      const dt = Math.max(0, Math.min(0.1, ctx.dt));
      for (const fig of figures) {
        const territory = territories[fig.country];
        const profile = profiles[fig.country];
        if (!territory || !profile) continue;
        stepFigure(fig, dt, {
          grid,
          territory,
          profile,
          rng: figRng(fig),
          leader: fig.leaderId ? figureById.get(fig.leaderId) ?? null : null,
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
