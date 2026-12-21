import * as THREE from 'three';
import { GRAPHICS_PRESETS, type GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { TextureLibrary } from '../gfx/ProceduralTextures';
import { AssetLibrary, MODEL_BASE, MODEL_FILES } from './assets';
import {
  buildChunk,
  disposeChunk,
  setChunkBuildingLod,
  setChunkLod,
  updateChunkSignals,
  type ChunkResources,
  type LoadedChunk,
} from './chunkBuilder';
import {
  CHUNKS_PER_SIDE,
  CHUNK_SIZE,
  PLAYER_SPAWN,
  WATERLINE_Z,
  WORLD_HALF,
  chunkKey,
  getBlockPlansInChunk,
  getGroundHeight,
  type Vec2,
} from './cityPlan';
import { RuralWorld } from '../rural/RuralWorld';
import { OutskirtsWorld } from '../outskirts/OutskirtsWorld';
import { OUTSKIRTS_MIN_Z } from '../outskirts/mountainPlan';
import { LAND_MIN_X, RURAL_SEA_BLOCK_Z } from '../rural/ruralPlan';
import { ColliderWorld } from './colliders';
import { createWorldMaterials, type WorldMaterials } from './materials';
import { seasonFoliageColor, type Season } from '../gfx/weather';
import { getMinimapData, type MinimapData } from './minimapData';
import { DestructiblePropSystem, PropLibrary, type PropStats } from './props';
import { getRoadGraph, type RoadGraph } from './roadGraph';
import { REAL_TEXTURE_NAMES, RealTextureStore } from './realAssets';
import { ChunkStreamer } from './streamer';
import { getRampHeight } from './cityPlan';
import { WindFlags } from '../vfx/WindFlags';

/**
 * Die komplette Web-GTA-Welt "Neon Bay":
 * - 10×10 Chunks à 160 m, rund um den Fokus gestreamt (ChunkStreamer), entladen mit dispose()
 * - Kollisionswelt (nur dicke AABB-Kästen) für Fahrzeuge, Spieler, Polizei
 * - Straßengraph mit Spuren, Haltelinien und Ampeln (Licht wechselt sichtbar mit der Zeit)
 * - zerstörbare Straßenmöbel (Laternen, Mülltonnen, Container, Zäune)
 * - Minimap-Daten für den HUD-Chat
 *
 * Schnittstelle für andere Systeme (siehe src/webgta/world/index.ts):
 *   world.colliders  – ColliderWorld (queryAABB/queryCircle/queryPoint/resolveCircle)
 *   world.graph      – RoadGraph (nodes, edges, lanes, getSignalPhase)
 *   world.minimap    – MinimapData
 *   world.props      – DestructiblePropSystem (hit, hitAt, hitCollider)
 *   world.ram(x,z,dirX,dirZ,strength,radius) – Rammstoß auf Props in der Nähe
 *   world.getGroundHeight(x,z), world.spawnPoint
 */

export interface WorldOptions {
  scene: THREE.Scene;
  textures: TextureLibrary;
  /** Optional: Renderer, damit getState() renderer.info.memory (Geometrien/Texturen) melden kann. */
  renderer?: THREE.WebGLRenderer;
  /** Grafik-Preset (bestimmt die Sichtweite der Chunks). Standard: 'medium'. */
  preset?: GraphicsPresetName;
  /** Basis-URL der GLB-Assets. Standard: /assets/webgta */
  assetBase?: string;
  /** Wird beim Laden der GLBs aufgerufen (für das Ladeoverlay). */
  onProgress?: (loaded: number, total: number) => void;
  /** Klare Ladephasen für den Ladebildschirm (Assets laden → Welt aufbauen). */
  onStage?: (stage: WorldLoadStage) => void;
  /** Genauer Ladefortschritt getrennt nach Texturen und Modellen (v9.10). */
  onDetail?: (detail: WorldLoadDetail) => void;
  /** Eine Textur oder ein Modell konnte nicht geladen werden (Spiel läuft mit Ersatz weiter). */
  onAssetFailed?: (name: string, kind: 'texture' | 'model') => void;
}

export type WorldLoadStage = 'assets' | 'build';

export interface WorldLoadDetail {
  stage: WorldLoadStage;
  texturesDone: number;
  texturesTotal: number;
  modelsDone: number;
  modelsTotal: number;
}

export interface WorldLoadTimings {
  /** Dauer aller Assets (Texturen und Modelle liefen parallel), ms. */
  assetsMs: number;
  texturesMs: number;
  modelsMs: number;
  buildMs: number;
  totalMs: number;
}

export interface WorldState {
  chunksLoaded: number;
  chunkKeys: string[];
  radiusChunks: number;
  viewDistance: number;
  colliders: number;
  props: PropStats;
  assetsLoaded: number;
  assetsTotal: number;
  assetsFailed: string[];
  /** Ladezeiten der letzten Initialisierung (für Debug/Doku). */
  loadTimings: WorldLoadTimings;
  /** Nachgeladene Modell-Assets (Gebäude ferner Stadtteile), die erst nach „spielbar“ geladen werden. */
  deferredAssets: { loaded: number; total: number; done: boolean; chunkRebuilds: number };
  meshes: number;
  graphNodes: number;
  graphEdges: number;
  focus: Vec2;
  memory: { geometries: number; textures: number };
}

export class World {
  readonly root = new THREE.Group();
  readonly assets = new AssetLibrary();
  readonly colliders = new ColliderWorld();
  readonly graph: RoadGraph;
  readonly minimap: MinimapData;
  /** Landregion Kiefernbrunn westlich der Stadt. */
  rural!: RuralWorld;
  /** Berggebiet östlich der Stadt (Bergtunnel, Bergstraße, Schotterpiste, Aussichtspunkte). */
  outskirts!: OutskirtsWorld;

  props!: DestructiblePropSystem;
  private materials!: WorldMaterials;
  private realTextures: RealTextureStore | null = null;
  private rain: { registerSurface(material: THREE.MeshStandardMaterial): void; unregisterSurface(material: THREE.MeshStandardMaterial): void } | null = null;
  private propLibrary!: PropLibrary;
  private resources!: ChunkResources;
  private streamer!: ChunkStreamer<LoadedChunk>;
  private readonly globalGeometries: THREE.BufferGeometry[] = [];
  private readonly globalMeshes: THREE.Mesh[] = [];
  private readonly options: WorldOptions;
  private viewDistance = 170;
  private radiusChunks = 2;
  private presetName: GraphicsPresetName = 'medium';
  private focusX = 0;
  private focusZ = 0;
  private disposed = false;
  private weatherWind = 0.2;
  private readonly windUniforms = { time: { value: 0 }, strength: { value: 0.2 } };
  private readonly windPatched = new WeakSet<THREE.Material>();
  private windSwayInstalled = false;
  private readonly windFlags = new WindFlags();
  private initialBuildMs = 0;
  private loadTimings: WorldLoadTimings = { assetsMs: 0, texturesMs: 0, modelsMs: 0, buildMs: 0, totalMs: 0 };
  private lastLodFocusCx = Number.NaN;
  private lastLodFocusCz = Number.NaN;
  /** Chunks, die mit prozeduralem Fallback gebaut wurden, weil ein Gebäude-Modell noch nachgeladen wird. */
  private readonly chunksMissingModels = new WeakSet<LoadedChunk>();
  private deferredAssetsLoaded = 0;
  private deferredAssetsTotal = 0;
  private deferredAssetsDone = false;
  private deferredChunkRebuilds = 0;

  private constructor(options: WorldOptions) {
    this.options = options;
    this.assets.onFailed = (key) => this.options.onAssetFailed?.(key, 'model');
    this.root.name = 'WebGtaWorld';
    this.root.add(this.windFlags.root);
    this.graph = getRoadGraph();
    this.minimap = getMinimapData();
  }

  /** Lädt die GLB-Assets und baut die Welt auf. Wirft nicht bei fehlenden Assets (Fallback). */
  static async create(options: WorldOptions): Promise<World> {
    const world = new World(options);
    await world.init();
    return world;
  }

  private async init(): Promise<void> {
    const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0);
    const started = now();
    const preset = GRAPHICS_PRESETS[this.options.preset ?? 'medium'];
    const base = this.options.assetBase ?? MODEL_BASE;
    const store = new RealTextureStore();
    // Texturen: 512-px-Varianten für Niedrig, 1K für Mittel, 2K für Hoch/Ultra.
    const maxTextureSize = preset.textureSize <= 512 ? 512 : preset.textureSize <= 1024 ? 1024 : 2048;
    // Gestaffeltes Laden: Kern-Assets + Gebäude der ersten Chunks zuerst; Gebäude ferner
    // Stadtteile (Häuser, Industrie, Strand usw.) werden erst nach „spielbar“ im Hintergrund geladen.
    const initialKeys = this.initialModelKeys(preset.chunkRadius);
    const deferredKeys = Object.keys(MODEL_FILES).filter((key) => !initialKeys.includes(key));
    const modelTotal = initialKeys.length;
    const textureTotal = REAL_TEXTURE_NAMES.length;
    const combinedTotal = modelTotal + textureTotal;
    let texturesDone = 0;
    const reportProgress = (): void => {
      this.options.onProgress?.(Math.min(combinedTotal, this.assets.loadedCount + texturesDone), combinedTotal);
    };
    this.options.onStage?.('assets');
    let modelsDone = 0;
    const reportDetail = (stage: WorldLoadStage): void => {
      this.options.onDetail?.({
        stage,
        texturesDone,
        texturesTotal: textureTotal,
        modelsDone,
        modelsTotal: modelTotal,
      });
    };
    reportDetail('assets');

    // Texturen und 3D-Modelle parallel laden (früher nacheinander → längerer Start).
    const progressTimer = this.options.onProgress ? setInterval(reportProgress, 80) : null;
    let texturesMs = 0;
    let modelsMs = 0;
    const texturesPromise = store
      .load({
        base,
        maxSize: maxTextureSize,
        anisotropy: preset.anisotropy,
        onEach: (done) => {
          texturesDone = done;
          reportProgress();
          reportDetail('assets');
        },
        onFail: (name) => this.options.onAssetFailed?.(name, 'texture'),
      })
      .then(() => {
        texturesMs = now() - started;
      });
    const modelsPromise = this.assets
      .loadKeys(base, initialKeys, 12, (done) => {
        modelsDone = done;
        reportProgress();
        reportDetail('assets');
      })
      .then(() => {
        modelsMs = now() - started;
      });
    try {
      await Promise.all([texturesPromise, modelsPromise]);
    } finally {
      if (progressTimer !== null) clearInterval(progressTimer);
      reportProgress();
    }
    this.realTextures = store;
    this.materials = createWorldMaterials(this.options.textures, store);
    this.materials.setWindowGlow(0.3);
    this.materials.setReflectionScale(preset.materialReflection);
    const assetsMs = now() - started;

    // Klarer Schritt „Welt aufbauen“ – kurz malen lassen, bevor synchron gebaut wird.
    const buildStart = now();
    this.options.onStage?.('build');
    if (this.options.onStage && typeof requestAnimationFrame === 'function') {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    this.propLibrary = new PropLibrary(this.assets);
    this.props = new DestructiblePropSystem(this.colliders, this.propLibrary);
    this.root.add(this.props.root);
    this.resources = {
      assets: this.assets,
      materials: this.materials,
      props: this.propLibrary,
      colliders: this.colliders,
      propSystem: this.props,
      preset: this.options.preset ?? 'medium',
    };

    this.buildGlobalSurfaces();
    this.buildBoundaryColliders();
    this.rural = new RuralWorld({ colliders: this.colliders, parent: this.root, preset: this.options.preset ?? 'medium' });
    this.root.add(this.rural.root);
    this.outskirts = new OutskirtsWorld({ colliders: this.colliders, parent: this.root, preset: this.options.preset ?? 'medium' });
    this.root.add(this.outskirts.root);

    this.streamer = new ChunkStreamer<LoadedChunk>({
      build: (cx, cz) => this.buildChunk(cx, cz),
      dispose: (chunk) => disposeChunk(chunk, this.resources),
      keyOf: chunkKey,
    });

    const initialPreset = GRAPHICS_PRESETS[this.options.preset ?? 'medium'];
    this.presetName = initialPreset.name;
    this.setViewDistance(initialPreset.chunkViewDistance);
    this.setChunkRadius(initialPreset.chunkRadius);
    // Erste Ansicht komplett und synchron aufbauen (Ladeoverlay ist noch sichtbar).
    this.streamer.update(this.focusX, this.focusZ, this.radiusChunks, CHUNKS_PER_SIDE - 1, 999, this.focusX, this.focusZ);
    this.updateSignals(0);

    this.options.scene.add(this.root);
    const finished = now();
    this.initialBuildMs = finished - started;
    this.loadTimings = {
      assetsMs: Math.round(assetsMs),
      texturesMs: Math.round(texturesMs),
      modelsMs: Math.round(modelsMs),
      buildMs: Math.round(finished - buildStart),
      totalMs: Math.round(finished - started),
    };
    this.deferredAssetsTotal = deferredKeys.length;
    this.deferredAssetsDone = deferredKeys.length === 0;
    this.startDeferredModels(base, deferredKeys);
  }

  /**
   * Modell-Schlüssel, die vor „spielbar“ geladen werden: alle Nicht-Gebäude-Assets sowie die
   * Gebäude-Modelle der Chunks, die beim Start (und an der Spielerposition) sichtbar sind.
   */
  private initialModelKeys(radius: number): string[] {
    const all = Object.keys(MODEL_FILES);
    const wanted = new Set<string>(all.filter((key) => !key.startsWith('bld-')));
    const last = CHUNKS_PER_SIDE - 1;
    const r = Math.max(1, Math.round(radius));
    const addAround = (fx: number, fz: number): void => {
      const fcx = Math.max(0, Math.min(last, Math.floor((fx + WORLD_HALF) / CHUNK_SIZE)));
      const fcz = Math.max(0, Math.min(last, Math.floor((fz + WORLD_HALF) / CHUNK_SIZE)));
      for (let cx = Math.max(0, fcx - r); cx <= Math.min(last, fcx + r); cx += 1) {
        for (let cz = Math.max(0, fcz - r); cz <= Math.min(last, fcz + r); cz += 1) {
          for (const plan of getBlockPlansInChunk(cx, cz)) {
            for (const building of plan.buildings) {
              const key = `bld-${building.key}`;
              if (MODEL_FILES[key]) wanted.add(key);
            }
            if (plan.containers.length > 0 && MODEL_FILES['bld-container']) wanted.add('bld-container');
          }
        }
      }
    };
    addAround(this.focusX, this.focusZ);
    // Spieler startet nahe der Startkreuzung (nicht exakt am Stream-Fokus 0/0).
    addAround(PLAYER_SPAWN.x, PLAYER_SPAWN.z);
    return all.filter((key) => wanted.has(key));
  }

  /** Lädt die übrigen Gebäude-Modelle im Hintergrund nach und baut betroffene Chunks neu. */
  private startDeferredModels(base: string, keys: string[]): void {
    if (keys.length === 0) return;
    const start = (): void => {
      if (this.disposed) return;
      void this.assets
        .loadKeys(base, keys, 4, (done) => {
          this.deferredAssetsLoaded = done;
        })
        .then(() => {
          if (this.disposed) return;
          this.deferredAssetsLoaded = this.deferredAssetsTotal;
          this.deferredAssetsDone = true;
          this.rebuildChunksMissingModels();
        });
    };
    // Erst nach dem ersten Frame starten, damit „spielbar“ nicht auf die restlichen Modelle wartet.
    setTimeout(start, 80);
  }

  /** Baut geladene Chunks neu, die zu früh (ohne nachgeladenes Gebäude-Modell) gebaut wurden. */
  private rebuildChunksMissingModels(): void {
    if (!this.streamer) return;
    let any = false;
    this.streamer.forEach((chunk) => {
      if (this.chunksMissingModels.has(chunk)) any = true;
    });
    if (!any) return;
    this.deferredChunkRebuilds += 1;
    this.streamer.disposeAll();
    this.streamer.invalidate();
    this.streamer.update(
      this.focusX,
      this.focusZ,
      this.radiusChunks,
      CHUNKS_PER_SIDE - 1,
      999,
      this.focusX,
      this.focusZ,
    );
    this.lastLodFocusCx = Number.NaN;
    this.lastLodFocusCz = Number.NaN;
  }

  /** true, wenn ein Chunk ein Gebäude-Modell braucht, das noch nicht geladen ist (Fallback aktiv). */
  private chunkAwaitsModels(cx: number, cz: number): boolean {
    for (const plan of getBlockPlansInChunk(cx, cz)) {
      for (const building of plan.buildings) {
        const key = `bld-${building.key}`;
        if (MODEL_FILES[key] && !this.assets.get(key)) return true;
      }
      if (plan.containers.length > 0 && MODEL_FILES['bld-container'] && !this.assets.get('bld-container')) return true;
    }
    return false;
  }

  private buildChunk(cx: number, cz: number): LoadedChunk {
    // Chunks weiter als ~1 Chunk vom Fokus entfernt nutzen leichte Vegetations-LODs.
    const focusCx = Math.floor((this.focusX + WORLD_HALF) / CHUNK_SIZE);
    const focusCz = Math.floor((this.focusZ + WORLD_HALF) / CHUNK_SIZE);
    const far = Math.hypot(cx - focusCx, cz - focusCz) > 1.15;
    const awaitsModels = !this.deferredAssetsDone && this.chunkAwaitsModels(cx, cz);
    const chunk = buildChunk(cx, cz, { ...this.resources, lod: far ? 'far' : 'near' });
    if (awaitsModels) this.chunksMissingModels.add(chunk);
    this.root.add(chunk.root);
    return chunk;
  }

  private buildGlobalSurfaces(): void {
    // Außenland nördlich der Bucht (unter den Chunk-Grundflächen, füllt den Rand bis zum Nebel).
    const landLength = WORLD_HALF + WATERLINE_Z;
    const landGeometry = new THREE.PlaneGeometry(WORLD_HALF * 4, landLength);
    landGeometry.rotateX(-Math.PI / 2);
    landGeometry.translate(0, -0.22, (WATERLINE_Z - WORLD_HALF) / 2);
    const land = new THREE.Mesh(landGeometry, this.materials.outerLand);
    land.name = 'OuterLand';
    land.receiveShadow = false;
    this.globalGeometries.push(landGeometry);
    this.globalMeshes.push(land);
    this.root.add(land);

    // Bucht im Süden (Wasserfläche bis in den Nebel).
    const waterGeometry = new THREE.PlaneGeometry(WORLD_HALF * 4, 2400);
    waterGeometry.rotateX(-Math.PI / 2);
    waterGeometry.translate(0, -0.35, WATERLINE_Z + 1200);
    const water = new THREE.Mesh(waterGeometry, this.materials.water);
    water.name = 'BayWater';
    water.receiveShadow = true;
    this.globalGeometries.push(waterGeometry);
    this.globalMeshes.push(water);
    this.root.add(water);

    // Gischt-/Schaumstreifen entlang der Wasserlinie (scrollt, bei Regen stärker).
    const foamGeometry = new THREE.PlaneGeometry(WORLD_HALF * 4, 12);
    foamGeometry.rotateX(-Math.PI / 2);
    foamGeometry.translate(0, -0.318, WATERLINE_Z + 2.0);
    const foam = new THREE.Mesh(foamGeometry, this.materials.foam);
    foam.name = 'BayFoam';
    foam.renderOrder = 1;
    this.globalGeometries.push(foamGeometry);
    this.globalMeshes.push(foam);
    this.root.add(foam);

    // Breiterer, weicherer Schaum-Saum davor (Wasser-Schaukante, 1 zusätzlicher Draw Call).
    const foamWideGeometry = new THREE.PlaneGeometry(WORLD_HALF * 4, 26);
    foamWideGeometry.rotateX(-Math.PI / 2);
    foamWideGeometry.translate(0, -0.324, WATERLINE_Z + 10.5);
    const foamWide = new THREE.Mesh(foamWideGeometry, this.materials.foamWide);
    foamWide.name = 'BayFoamWide';
    foamWide.renderOrder = 1;
    this.globalGeometries.push(foamWideGeometry);
    this.globalMeshes.push(foamWide);
    this.root.add(foamWide);
  }

  private buildBoundaryColliders(): void {
    const half = WORLD_HALF;
    const t = 8;
    const h = 20;
    const minX = LAND_MIN_X;
    const add = (x0: number, x1: number, z0: number, z1: number): void => {
      this.colliders.add({ minX: x0, maxX: x1, minY: -2, maxY: h, minZ: z0, maxZ: z1 }, 'boundary', 'world', { id: `boundary-${x0}-${z0}` });
    };
    // Westgrenze liegt jetzt am Rand der Landregion (früher bei -800, Westausfahrt ist offen).
    add(minX - t, minX, -half - t, half + t);
    // Ostgrenze: Das Berggebiet (x 800..1240, z -620..420) ist östlich offen;
    // der Flughafen (z 430..700) reicht bis x=1240 und hat dort seine eigene Wand (ab v3.7).
    const airportMaxX = 1240;
    add(airportMaxX, airportMaxX + t, -half - t, half + t);
    add(half, airportMaxX, 700, 700 + t);
    add(half, airportMaxX, half, half + t);
    add(minX, airportMaxX, -half - t, -half);
    // Nordrand des Berggebiets (Terrain endet bei z = -620).
    add(half, airportMaxX, OUTSKIRTS_MIN_Z - t, OUTSKIRTS_MIN_Z);
    // Meeresschutz vor der Klippenküste (Landregion): Spieler bleibt am Strand.
    add(-half, LAND_MIN_X, RURAL_SEA_BLOCK_Z, half + t);
  }

  /** Sichtweite in Metern setzen (Chunk-Radius wird daraus abgeleitet). */
  setViewDistance(meters: number): void {
    this.viewDistance = Math.max(CHUNK_SIZE, meters);
    const radius = meters <= 130 ? 1 : meters <= 300 ? 2 : 3;
    this.setChunkRadius(radius);
  }

  /** Chunk-Radius direkt setzen (Preset kann enger streamen als die Sichtweite). */
  setChunkRadius(radius: number): void {
    const clamped = Math.max(1, Math.min(6, Math.round(radius)));
    if (clamped !== this.radiusChunks) {
      this.radiusChunks = clamped;
      this.streamer?.invalidate();
    }
  }

  /** Grafik-Preset wechseln (Sichtweite/Chunk-Radius, Detailgrad der Chunks). */
  setPreset(preset: GraphicsPresetName): void {
    const cfg = GRAPHICS_PRESETS[preset];
    this.presetName = preset;
    this.setViewDistance(cfg.chunkViewDistance);
    this.setChunkRadius(cfg.chunkRadius);
    // Textur-Anisotropie wirkt sofort auf alle geladenen Straßen-/Gebäude-Texturen.
    this.realTextures?.setAnisotropy(cfg.anisotropy);
    this.materials?.setAnisotropy(cfg.anisotropy);
    this.materials?.setReflectionScale(cfg.materialReflection);
    this.options.textures.setAnisotropy(cfg.anisotropy);
    this.rural?.setPreset(preset);
    this.outskirts?.setPreset(preset);
    const detailChanged = !!this.resources && this.resources.preset !== preset;
    if (this.resources) this.resources.preset = preset;
    if (detailChanged && this.streamer) {
      // Detailgrad (Low/Medium/High) steckt in der gebackenen Geometrie → Chunks neu aufbauen.
      this.streamer.disposeAll();
      this.streamer.invalidate();
      this.streamer.update(
        this.focusX,
        this.focusZ,
        this.radiusChunks,
        CHUNKS_PER_SIDE - 1,
        999,
        this.focusX,
        this.focusZ,
      );
      // Neue Chunks nutzen die LOD schon beim Bau; Bewertung beim nächsten Fokuswechsel bleibt gültig.
      this.lastLodFocusCx = Number.NaN;
      this.lastLodFocusCz = Number.NaN;
    }
  }

  get viewDistanceMeters(): number {
    return this.viewDistance;
  }

  get chunkRadius(): number {
    return this.radiusChunks;
  }

  get spawnPoint(): Vec2 {
    return { x: PLAYER_SPAWN.x, z: PLAYER_SPAWN.z };
  }

  get initialBuildDurationMs(): number {
    return this.initialBuildMs;
  }

  /** Bodenhöhe (Straßen 0, Gehwege 0.16, Strand geneigt, Stege, Rampen). */
  getGroundHeight(x: number, z: number): number {
    return getGroundHeight(x, z);
  }

  getRampHeight(x: number, z: number): number | null {
    return getRampHeight(x, z);
  }

  /** Nachtfenster/Leuchtreklamen/Laternen steuern (0 = Tag, 1 = volle Nacht). */
  setNightGlow(glow: number): void {
    this.materials?.setWindowGlow(glow);
    this.rural?.setNightGlow(glow);
    this.outskirts?.setNightGlow(glow);
  }

  /** Wetter auf Straße, Pfützen, Wasser, Schnee und Gischt anwenden (weiche Werte 0..1). */
  setWeather(weather: {
    wetness: number;
    cloudiness: number;
    rain: number;
    wind: number;
    groundSnow?: number;
    season?: Season;
  }): void {
    if (this.disposed || !this.materials) return;
    this.weatherWind = weather.wind;
    const season = weather.season ?? 'spring';
    this.materials.setWeather(weather.wetness, weather.cloudiness, weather.rain, weather.groundSnow ?? 0, season);
    this.applyFoliageSeason(season);
    this.installWindSway();
  }

  /**
   * Wind im Blattwerk: Bäume, Palmen und Büsche biegen sich im Vertex-Shader mit der
   * Windstärke (0 = Windstille, 1 = Sturm). Kein zusätzlicher Draw Call, keine CPU-Arbeit
   * pro Instanz, funktioniert auch für die LOD-Modelle.
   */
  private installWindSway(): void {
    if (this.windSwayInstalled) return;
    this.windSwayInstalled = true;
    const leafy = /tree|bush|palm|leaf|foliage/i;
    for (const [key, template] of this.assets.templates) {
      if (!leafy.test(key) || key.includes('rock')) continue;
      for (const part of template.parts) {
        const material = part.material as THREE.MeshStandardMaterial;
        if (!material || !('onBeforeCompile' in material) || this.windPatched.has(material)) continue;
        this.windPatched.add(material);
        const uniforms = this.windUniforms;
        material.onBeforeCompile = (shader) => {
          shader.uniforms.uWindTime = uniforms.time;
          shader.uniforms.uWindStrength = uniforms.strength;
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              '#include <common>\nuniform float uWindTime;\nuniform float uWindStrength;',
            )
            .replace(
              '#include <begin_vertex>',
              /* glsl */ `#include <begin_vertex>
{
  vec3 windBase = vec3(0.0);
  #ifdef USE_INSTANCING
    windBase = instanceMatrix[3].xyz;
  #endif
  float windPhase = windBase.x * 0.13 + windBase.z * 0.17;
  float windSway = sin(uWindTime * 1.35 + windPhase) + 0.45 * sin(uWindTime * 2.3 + windPhase * 1.7);
  float windBend = max(transformed.y, 0.0);
  windBend = windBend * windBend * 0.22 * (0.1 + uWindStrength * 0.9);
  transformed.x += windSway * windBend;
  transformed.z += cos(uWindTime * 1.05 + windPhase * 1.3) * windBend * 0.6;
}`,
            );
        };
        material.customProgramCacheKey = () => 'webgta-wind-v1';
        material.needsUpdate = true;
      }
    }
  }

  private foliageSeason: Season | null = null;
  private readonly foliageBases = new Map<THREE.MeshStandardMaterial, THREE.Color>();

  /** Baum-/Buschfarben je Jahreszeit (Herbst gelb/rot, Winter kahl, Frühling frisch) – nur Farbtöne, kein Draw Call. */
  private applyFoliageSeason(season: Season): void {
    if (this.foliageSeason === season) return;
    this.foliageSeason = season;
    const leafy = /tree|bush|palm/i;
    let variant = 0;
    for (const [key, template] of this.assets.templates) {
      if (!leafy.test(key) || key.includes('pine') || key.includes('cone')) continue;
      for (const part of template.parts) {
        const material = part.material as THREE.MeshStandardMaterial;
        if (!material || !material.color) continue;
        let base = this.foliageBases.get(material);
        if (!base) {
          base = material.color.clone();
          this.foliageBases.set(material, base);
        }
        material.color.copy(base);
        if (season === 'autumn') {
          const tint = seasonFoliageColor('autumn', variant);
          material.color.lerp(new THREE.Color(tint.r, tint.g, tint.b), 0.72);
        } else if (season === 'winter') {
          material.color.lerp(new THREE.Color(0.5, 0.54, 0.58), 0.55);
        } else if (season === 'spring') {
          material.color.lerp(new THREE.Color(0.34, 0.66, 0.24), 0.16);
        }
        variant += 1;
      }
    }
  }

  /** Registriert Straßen-/Gehwegmaterialien beim Regen-System (nasse, glänzende Oberflächen). */
  attachRain(rain: {
    registerSurface(material: THREE.MeshStandardMaterial): void;
    unregisterSurface(material: THREE.MeshStandardMaterial): void;
  }): void {
    if (this.rain) return;
    this.rain = rain;
    // Nur asphaltierte und gepflasterte Flächen werden nass und glänzend;
    // Sand, Gras und Dächer bleiben matt.
    rain.registerSurface(this.materials.road);
    rain.registerSurface(this.materials.sidewalk);
    rain.registerSurface(this.materials.concreteGround);
  }

  /** Rammstoß: trifft alle stehenden Props im Umkreis und lässt sie in Stoßrichtung umfallen. */
  ram(x: number, z: number, dirX: number, dirZ: number, strength: number, radius = 2.4): number {
    if (this.disposed) return 0;
    return this.props.hitAt(x, z, radius, dirX, dirZ, strength);
  }

  /**
   * Pro Frame aufrufen: streamt Chunks um den Fokus, aktualisiert Ampeln und Props.
   * `elapsedSeconds` ist die Spielzeit (treibt die Ampelphasen).
   */
  update(dt: number, elapsedSeconds: number, focusX = this.focusX, focusZ = this.focusZ): void {
    if (this.disposed) return;
    this.focusX = focusX;
    this.focusZ = focusZ;
    this.streamer.update(focusX, focusZ, this.radiusChunks, CHUNKS_PER_SIDE - 1, 1, focusX, focusZ);
    const focusCx = Math.floor((focusX + WORLD_HALF) / CHUNK_SIZE);
    const focusCz = Math.floor((focusZ + WORLD_HALF) / CHUNK_SIZE);
    // LOD nur neu bewerten, wenn der Fokus-Chunk wechselt (spart Arbeit + Allokationen pro Frame).
    if (focusCx !== this.lastLodFocusCx || focusCz !== this.lastLodFocusCz) {
      this.lastLodFocusCx = focusCx;
      this.lastLodFocusCz = focusCz;
      this.updateBuildingLods(focusCx, focusCz);
    }
    this.updateSignals(elapsedSeconds);
    // Weit entfernte Regionen (Land im Westen, Berge im Osten) erst zeichnen, wenn der Spieler
    // in ihre Nähe kommt – spart dauerhaft ~84k Dreiecke (Terrain) in der Stadt.
    if (this.rural?.root) this.rural.root.visible = focusX < LAND_MIN_X + 420;
    if (this.outskirts?.root) this.outskirts.root.visible = focusX > 420;
    this.rural?.update(dt, elapsedSeconds, focusX, focusZ);
    this.outskirts?.update(dt);
    this.props.update(dt);
    this.materials.updateWater(elapsedSeconds, this.weatherWind);
    // Wind: Bäume biegen sich, Fahnen schwingen (nur wenn die Simulation läuft).
    this.windUniforms.time.value = elapsedSeconds;
    this.windUniforms.strength.value = Math.max(0, Math.min(1, this.weatherWind));
    this.windFlags.update(elapsedSeconds, this.weatherWind);
  }

  /** Volle Gebäude-Modelle nur in Fokusnähe, sonst die leichte Kasten-LOD (auch nach Chunk-Wechsel). */
  private updateBuildingLods(focusCx: number, focusCz: number): void {
    this.streamer.forEach((chunk) => {
      const dist = Math.hypot(chunk.cx - focusCx, chunk.cz - focusCz);
      const far = dist > 1.15;
      setChunkLod(chunk, far);
      // Niedrig (Handy): nur der Fokus-Chunk zeigt volle Gebäude-Modelle, Nachbar-Chunks die
      // leichte Kasten-LOD – spart in der Innenstadt >50 % der Dreiecke.
      setChunkBuildingLod(chunk, this.presetName === 'low' ? dist > 0.6 : far);
    });
  }

  private updateSignals(elapsedSeconds: number): void {
    const nodes = this.graph.nodeById;
    this.streamer.forEach((chunk) => {
      if (chunk.signals) updateChunkSignals(chunk.signals, elapsedSeconds, nodes);
    });
  }

  /** Alle aktuell geladenen Chunk-Schlüssel (für Debug/HUD). */
  loadedChunkKeys(): string[] {
    return this.streamer ? this.streamer.loadedKeys : [];
  }

  getState(): WorldState {
    let meshes = 0;
    this.root.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) meshes += 1;
    });
    const renderer = this.options.renderer;
    return {
      chunksLoaded: this.streamer ? this.streamer.loadedCount : 0,
      chunkKeys: this.loadedChunkKeys(),
      radiusChunks: this.radiusChunks,
      viewDistance: this.viewDistance,
      colliders: this.colliders.size,
      props: this.props.stats(),
      assetsLoaded: this.assets.templates.size,
      assetsTotal: this.assets.totalCount,
      assetsFailed: [...this.assets.failed],
      loadTimings: { ...this.loadTimings },
      deferredAssets: {
        loaded: this.deferredAssetsLoaded,
        total: this.deferredAssetsTotal,
        done: this.deferredAssetsDone,
        chunkRebuilds: this.deferredChunkRebuilds,
      },
      meshes,
      graphNodes: this.graph.nodes.length,
      graphEdges: this.graph.edges.length,
      focus: { x: this.focusX, z: this.focusZ },
      memory: {
        geometries: renderer ? renderer.info.memory.geometries : -1,
        textures: renderer ? renderer.info.memory.textures : -1,
      },
    };
  }

  /** Gibt alle Chunks, globalen Flächen, Materialien und Asset-Vorlagen frei. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rural?.dispose();
    this.outskirts?.dispose();
    this.streamer?.dispose();
    this.props?.dispose();
    this.colliders.clear();
    for (const mesh of this.globalMeshes) mesh.removeFromParent();
    for (const geometry of this.globalGeometries) geometry.dispose();
    this.globalMeshes.length = 0;
    this.globalGeometries.length = 0;
    this.root.removeFromParent();
    this.root.clear();
    if (this.rain && this.materials) {
      this.rain.unregisterSurface(this.materials.road);
      this.rain.unregisterSurface(this.materials.sidewalk);
      this.rain.unregisterSurface(this.materials.concreteGround);
    }
    this.rain = null;
    this.windFlags.dispose();
    this.propLibrary?.dispose();
    this.materials?.dispose();
    this.realTextures?.dispose();
    this.realTextures = null;
    this.assets.dispose();
  }
}
