import * as THREE from 'three';
import { createRng, type RandomSource } from '../ai/figureLogic.ts';
import { createCountryProfiles, type AiCountryBehaviorProfile } from '../ai/profiles.ts';
import { WORLD_HALF_DEPTH, WORLD_HALF_WIDTH } from '../shared/constants.ts';
import type {
  CountryCode,
  EuropaModule,
  EuropaModuleContext,
  StrategyCountryState,
} from '../shared/types.ts';
import type { EuropeGrid } from '../world/grid.ts';
import { bunkerFor, bunkerProtectionPercent } from './bunkers.ts';
import {
  buildAdjacency,
  createInitialStrategyState,
  findLeader,
  gatherTroops,
  orderMove,
  playerCountryCount,
  STRATEGY_PLAYER,
  tickStrategy,
  storeInBunker,
  takeFromBunker,
  troopTotal,
  type ActionOutcome,
  type AdjacencyMap,
  type LeaderInfo,
  type StrategyEvent,
  type StrategyState,
  type StrategyStatus,
} from './strategyState.ts';

/** Baustein D: Strategie-Modus als EuropaModule (Karte von oben, Auswahl, Truppen, KI). */

export interface StrategyCountryView {
  code: CountryCode;
  name: string;
  owner: CountryCode;
  ownerName: string;
  ownerColor: string;
  troops: number;
  bunkerTroops: number;
  bunkerLevel: number;
  bunkerProtection: number;
  isPlayer: boolean;
  adjacent: boolean;
  selected: boolean;
  target: boolean;
}

export interface StrategySnapshot {
  status: StrategyStatus;
  elapsedSec: number;
  durationSec: number;
  goalCountries: number;
  playerCountries: number;
  playerTroops: number;
  leader: LeaderInfo;
  selected: CountryCode | null;
  target: CountryCode | null;
  info: CountryCode | null;
  countries: Record<CountryCode, StrategyCountryView>;
  targets: CountryCode[];
  events: StrategyEvent[];
  notice: string | null;
  canGather: boolean;
}

export interface StrategyModuleOptions {
  seed?: number;
  profiles?: Record<CountryCode, AiCountryBehaviorProfile>;
  /** Multiplayer-Brücke (Baustein F, v0.7): eigener Besitzer und geteilter Stand. */
  multiplayer?: StrategyMultiplayerBridge;
}

/**
 * Verbindet den Strategie-Modus mit dem Multiplayer (Baustein F).
 * Ohne Brücke bleibt der Einzelspieler-Modus unverändert.
 */
export interface StrategyMultiplayerBridge {
  /** Spieler-ID, der die eigenen Länder gehören (statt STRATEGY_PLAYER). */
  getLocalOwner(): string;
  /** Gemeinsamer Spielstand (vom Host abgeglichen). */
  getState(): StrategyState | null;
  ownerName(owner: CountryCode): string;
  ownerColor(owner: CountryCode): string;
  submit(
    kind: 'move' | 'gather' | 'bunkerIn' | 'bunkerOut',
    source: CountryCode,
    target: CountryCode | null,
    amount?: number,
  ): ActionOutcome;
  onChange(listener: () => void): () => void;
}

export interface StrategyModule extends EuropaModule {
  readonly id: 'strategy';
  subscribe(listener: (snapshot: StrategySnapshot) => void): () => void;
  getSnapshot(): StrategySnapshot;
  tapCountry(code: CountryCode | null): void;
  clearSelection(): void;
  gather(): void;
  storeInBunker(): void;
  takeFromBunker(): void;
  send(amount: number): void;
  /** Aktueller Besitzer je Land (für die KI-Figuren nach Eroberungen). */
  getOwnership(): Record<CountryCode, CountryCode> | null;
  reset(): void;
  zoomBy(factor: number): void;
}

const CAMERA_FOV = 55;
const MIN_CAMERA_HEIGHT = 22;
const BADGE_OFFSET_PX = 0;

const PLAYER_OVERLAY = new THREE.Color('#fbbf24');
const WHITE = new THREE.Color(0xffffff);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function emptyLeader(): LeaderInfo {
  return { owner: STRATEGY_PLAYER, name: 'Deutschland', color: '#fbbf24', count: 0, troops: 0, isPlayer: true };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

interface CellRef {
  code: CountryCode;
  col: number;
  row: number;
  x: number;
  z: number;
  y: number;
}

interface BadgeEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  sprite: THREE.Sprite;
  anchor: { x: number; y: number; z: number };
  drawnKey: string;
}

interface BunkerBadgeEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  sprite: THREE.Sprite;
  drawnKey: string;
}

export function createStrategyModule(options: StrategyModuleOptions = {}): StrategyModule {
  const seed = options.seed ?? 20261228;
  const bridge = options.multiplayer ?? null;
  let bridgeUnsub: (() => void) | null = null;
  const localOwner = (): CountryCode => (bridge ? bridge.getLocalOwner() : STRATEGY_PLAYER);

  let grid: EuropeGrid | null = null;
  let sceneRef: THREE.Scene | null = null;
  let viewCamera: THREE.PerspectiveCamera | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let profiles: Record<CountryCode, AiCountryBehaviorProfile> = {};
  let adjacency: AdjacencyMap = {};
  let state: StrategyState | null = null;
  let rng: RandomSource = createRng(seed ^ 0x51f15e);
  let initialized = false;
  let disposed = false;
  let active = false;

  let selected: CountryCode | null = null;
  let target: CountryCode | null = null;
  let info: CountryCode | null = null;
  let notice: string | null = null;

  const listeners = new Set<(snapshot: StrategySnapshot) => void>();

  // Sichtbare Ebene in der 3D-Szene.
  let root: THREE.Group | null = null;
  let ownershipMesh: THREE.InstancedMesh | null = null;
  let borderLines: THREE.LineSegments | null = null;
  let selectedOutline: THREE.LineSegments | null = null;
  let targetOutline: THREE.LineSegments | null = null;
  const badgeEntries: Record<CountryCode, BadgeEntry> = {};
  const bunkerBadges: Record<CountryCode, BunkerBadgeEntry> = {};
  const cells: CellRef[] = [];
  const cellsByCountry: Record<CountryCode, CellRef[]> = {};
  let ownershipDirty = true;
  let badgeDirty = true;
  let selectionDirty = true;

  // Kamera von oben.
  let camCenter = { x: 0, z: 0 };
  let camHeight = 80;
  let fitHeight = 80;
  let minHeight = 26;
  let maxHeight = 160;
  let lastFit = 0;

  // Zeiger: Tippen wählt, Ziehen verschiebt, zwei Finger zoomen.
  const pointers = new Map<number, { x: number; y: number }>();
  let dragPointerId: number | null = null;
  let dragStart: { x: number; y: number } | null = null;
  let dragMoved = false;
  let pinchDist = 0;

  let notifyTimer = 0;
  let notifyPending = false;

  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.2);
  const hitPoint = new THREE.Vector3();

  function emptySnapshot(): StrategySnapshot {
    return {
      status: 'running',
      elapsedSec: 0,
      durationSec: 180,
      goalCountries: 10,
      playerCountries: 0,
      playerTroops: 0,
      leader: emptyLeader(),
      selected: null,
      target: null,
      info: null,
      countries: {},
      targets: [],
      events: [],
      notice: null,
      canGather: false,
    };
  }

  function canGatherIn(code: CountryCode): boolean {
    if (!state) return false;
    const me = localOwner();
    const home = state.countries[code];
    if (!home || home.owner !== me) return false;
    return (adjacency[code] ?? []).some((neighbor) => {
      const n = state!.countries[neighbor];
      return n && n.owner === me && n.troops >= 2;
    });
  }

  function getSnapshot(): StrategySnapshot {
    if (!state || !grid) return emptySnapshot();
    const current = state;
    const selectedCode = selected;
    const targetCodes = selectedCode ? adjacency[selectedCode] ?? [] : [];
    const countries: Record<CountryCode, StrategyCountryView> = {};
    const me = localOwner();
    for (const code of Object.keys(current.countries)) {
      const country: StrategyCountryState = current.countries[code]!;
      const ownerDef = grid.countries[country.owner];
      countries[code] = {
        code,
        name: grid.countries[code]?.name ?? code,
        owner: country.owner,
        ownerName: bridge ? bridge.ownerName(country.owner) : ownerDef?.name ?? country.owner,
        ownerColor:
          country.owner === me
            ? '#fbbf24'
            : bridge
              ? bridge.ownerColor(country.owner)
              : ownerDef?.color ?? '#38bdf8',
        troops: country.troops,
        bunkerTroops: country.bunkerTroops ?? 0,
        bunkerLevel: bunkerFor(code).level,
        bunkerProtection: bunkerProtectionPercent(code),
        isPlayer: country.owner === me,
        adjacent: selectedCode ? targetCodes.includes(code) : false,
        selected: code === selectedCode,
        target: code === target,
      };
    }
    return {
      status: current.status,
      elapsedSec: current.elapsedSec,
      durationSec: current.durationSec,
      goalCountries: current.goalCountries,
      playerCountries: playerCountryCount(current, me),
      playerTroops: troopTotal(current, me),
      leader: findLeader(current, grid, me),
      selected: selectedCode,
      target,
      info,
      countries,
      targets: targetCodes.filter((code) => code !== selectedCode),
      events: current.events.slice(-4),
      notice,
      canGather: selectedCode ? canGatherIn(selectedCode) : false,
    };
  }

  function notify(): void {
    if (listeners.size === 0) return;
    const snapshot = getSnapshot();
    for (const listener of listeners) listener(snapshot);
  }

  // ---------- 3D-Aufbau ----------

  function cellTop(x: number, z: number): number {
    if (!grid) return 1;
    let top = grid.heightAt(x, z);
    for (const dx of [-0.8, 0.8]) {
      for (const dz of [-0.8, 0.8]) {
        const h = grid.heightAt(x + dx, z + dz);
        if (h > top) top = h;
      }
    }
    return top;
  }

  function overlayColor(owner: CountryCode): THREE.Color {
    if (owner === localOwner()) return PLAYER_OVERLAY;
    if (bridge) return new THREE.Color(bridge.ownerColor(owner)).lerp(WHITE, 0.22);
    if (!grid) return WHITE;
    const hex = grid.countries[owner]?.color ?? '#64748b';
    return new THREE.Color(hex).lerp(WHITE, 0.22);
  }

  function outlinePositions(code: CountryCode): Float32Array {
    if (!grid) return new Float32Array(0);
    const list = cellsByCountry[code] ?? [];
    const out: number[] = [];
    for (const cell of list) {
      const y = cell.y + 0.22;
      const sides: Array<[number, number, number, number, number, number]> = [
        [1, 0, cell.x + 1, cell.z - 1, cell.x + 1, cell.z + 1],
        [-1, 0, cell.x - 1, cell.z - 1, cell.x - 1, cell.z + 1],
        [0, 1, cell.x - 1, cell.z + 1, cell.x + 1, cell.z + 1],
        [0, -1, cell.x - 1, cell.z - 1, cell.x + 1, cell.z - 1],
      ];
      for (const [dc, dr, x1, z1, x2, z2] of sides) {
        const neighbor = grid.cellAt(cell.col + dc, cell.row + dr).code;
        if (neighbor === code) continue;
        out.push(x1, y, z1, x2, y, z2);
      }
    }
    return new Float32Array(out);
  }

  function updateOutline(mesh: THREE.LineSegments, code: CountryCode | null): void {
    const old = mesh.geometry;
    if (!code) {
      mesh.visible = false;
      old.dispose();
      mesh.geometry = new THREE.BufferGeometry();
      return;
    }
    const positions = outlinePositions(code);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    mesh.geometry = geometry;
    mesh.visible = positions.length > 0;
    old.dispose();
  }

  function drawBadge(
    entry: BadgeEntry,
    code: CountryCode,
    troops: number,
    bunkerTroops: number,
    owner: CountryCode,
  ): void {
    const key = `${owner}:${troops}:${bunkerTroops}`;
    if (entry.drawnKey === key) return;
    entry.drawnKey = key;
    const ctx = entry.ctx;
    const w = entry.canvas.width;
    const h = entry.canvas.height;
    const isPlayer = owner === localOwner();
    const ownerColor = bridge ? bridge.ownerColor(owner) : grid?.countries[owner]?.color ?? '#38bdf8';
    ctx.clearRect(0, 0, w, h);
    roundRect(ctx, 8, 8, w - 16, h - 16, 30);
    ctx.fillStyle = isPlayer ? '#fbbf24' : 'rgba(11,21,36,0.94)';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = isPlayer ? '#fff7d6' : ownerColor;
    ctx.stroke();
    const hasBunker = bunkerTroops > 0;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (hasBunker) {
      // Normale Truppen oben, Bunker-Truppen silbern darunter.
      ctx.font = '800 42px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = isPlayer ? '#08101c' : '#e0f2fe';
      ctx.fillText(String(troops), w / 2, 38);
      roundRect(ctx, w / 2 - 38, 56, 76, 30, 14);
      ctx.fillStyle = '#cbd5e1';
      ctx.fill();
      ctx.font = '800 24px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = '#08101c';
      ctx.fillText(`B${bunkerTroops}`, w / 2, 72);
    } else {
      ctx.font = '800 50px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = isPlayer ? '#08101c' : '#e0f2fe';
      ctx.fillText(String(troops), w / 2, h / 2 + 3);
    }
    entry.texture.needsUpdate = true;
    void code;
  }

  /** Kleines Bunker-Symbol mit Stufenzahl; höhere Stufe = kräftigere Farbe. */
  function drawBunkerBadge(entry: BunkerBadgeEntry, code: CountryCode): void {
    const spec = bunkerFor(code);
    const key = String(spec.level);
    if (entry.drawnKey === key) return;
    entry.drawnKey = key;
    const ctx = entry.ctx;
    const w = entry.canvas.width;
    const h = entry.canvas.height;
    ctx.clearRect(0, 0, w, h);
    const strong = spec.level >= 4;
    const mid = spec.level >= 2;
    // Blockiger Bunker: dunkler Körper, silberner Rand, Zinnen oben.
    ctx.fillStyle = strong ? 'rgba(226,232,240,0.96)' : mid ? 'rgba(148,163,184,0.95)' : 'rgba(71,85,105,0.92)';
    ctx.fillRect(18, 20, 20, 16);
    ctx.fillRect(46, 20, 20, 16);
    ctx.fillRect(74, 20, 20, 16);
    roundRect(ctx, 14, 32, 84, 52, 10);
    ctx.fillStyle = strong ? '#e2e8f0' : mid ? '#94a3b8' : '#475569';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#f8fafc';
    ctx.stroke();
    // Schießscharte
    ctx.fillStyle = '#08101c';
    ctx.fillRect(34, 44, 44, 10);
    ctx.font = '800 28px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#08101c';
    ctx.fillText(String(spec.level), w / 2, 72);
    entry.texture.needsUpdate = true;
  }

  function buildVisuals(scene: THREE.Scene, gridRef: EuropeGrid): void {
    root = new THREE.Group();
    root.name = 'strategy-overlay';
    scene.add(root);

    for (const code of Object.keys(gridRef.countries)) {
      cellsByCountry[code] = [];
    }

    // Zellen und Aufbau fuer Besitzfarben, Grenzen und Auswahl.
    for (let row = 0; row < gridRef.rows; row += 1) {
      for (let col = 0; col < gridRef.cols; col += 1) {
        const code = gridRef.cellAt(col, row).code;
        if (!code) continue;
        const p = gridRef.colRowToWorld(col, row);
        const cell: CellRef = {
          code,
          col,
          row,
          x: p.x,
          z: p.z,
          y: cellTop(p.x, p.z) + 0.12,
        };
        cells.push(cell);
        (cellsByCountry[code] ??= []).push(cell);
      }
    }

    for (const code of Object.keys(gridRef.countries)) {
      paintBadgeAnchor(code, gridRef);
    }

    const plane = new THREE.PlaneGeometry(1.97, 1.97);
    plane.rotateX(-Math.PI / 2);
    const ownershipMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    ownershipMesh = new THREE.InstancedMesh(plane, ownershipMat, cells.length);
    ownershipMesh.frustumCulled = false;
    ownershipMesh.renderOrder = 3;
    const matrix = new THREE.Matrix4();
    cells.forEach((cell, index) => {
      matrix.makeTranslation(cell.x, cell.y, cell.z);
      ownershipMesh!.setMatrixAt(index, matrix);
    });
    ownershipMesh.instanceMatrix.needsUpdate = true;
    root.add(ownershipMesh);

    // Klare dunkle Grenzlinien zwischen den Ländern.
    const borderPositions: number[] = [];
    const dirs: Array<[number, number]> = [
      [1, 0],
      [0, 1],
    ];
    for (const cell of cells) {
      for (const [dc, dr] of dirs) {
        const neighborCode = gridRef.cellAt(cell.col + dc, cell.row + dr).code;
        if (!neighborCode || neighborCode === cell.code) continue;
        const neighbor = gridRef.colRowToWorld(cell.col + dc, cell.row + dr);
        const neighborY = cellTop(neighbor.x, neighbor.z) + 0.12;
        const y = Math.max(cell.y, neighborY) + 0.08;
        if (dc === 1) borderPositions.push(cell.x + 1, y, cell.z - 1, cell.x + 1, y, cell.z + 1);
        else borderPositions.push(cell.x - 1, y, cell.z + 1, cell.x + 1, y, cell.z + 1);
      }
    }
    const borderGeo = new THREE.BufferGeometry();
    borderGeo.setAttribute('position', new THREE.Float32BufferAttribute(borderPositions, 3));
    const borderMat = new THREE.LineBasicMaterial({
      color: 0x08101c,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    borderLines = new THREE.LineSegments(borderGeo, borderMat);
    borderLines.renderOrder = 6;
    borderLines.frustumCulled = false;
    root.add(borderLines);

    const makeOutline = (color: number): THREE.LineSegments => {
      const mesh = new THREE.LineSegments(
        new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.98 }),
      );
      mesh.renderOrder = 25;
      mesh.frustumCulled = false;
      mesh.visible = false;
      root!.add(mesh);
      return mesh;
    };
    selectedOutline = makeOutline(0xfef08a);
    targetOutline = makeOutline(0xfb7185);

    // Truppenzahlen als scharfe Sprites ueber jedem Land.
    for (const code of Object.keys(gridRef.countries)) {
      const badge = badgeEntries[code];
      if (!badge) continue;
      badge.sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: badge.texture,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          fog: false,
        }),
      );
      badge.sprite.renderOrder = 30;
      root.add(badge.sprite);
    }

    // Bunker-Symbol mit Stufe ueber jedem Land.
    for (const code of Object.keys(gridRef.countries)) {
      const bunker = bunkerBadges[code];
      if (!bunker) continue;
      bunker.sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: bunker.texture,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          fog: false,
        }),
      );
      bunker.sprite.renderOrder = 29;
      root.add(bunker.sprite);
    }

    refreshOwnership();
    refreshBadges();
    refreshSelection();
    root.visible = false;
  }

  function paintBadgeAnchor(code: CountryCode, gridRef: EuropeGrid): void {
    const centroid = gridRef.labelAnchor(code) ?? { x: 0, z: 0 };
    // Bei Ländern mit Inseln liegt der Mittelpunkt manchmal im Meer: nächste echte Landzelle nehmen.
    let anchor = centroid;
    let bestDist = Infinity;
    for (const cell of cellsByCountry[code] ?? []) {
      const d = (cell.x - centroid.x) ** 2 + (cell.z - centroid.z) ** 2;
      if (d < bestDist) {
        bestDist = d;
        anchor = { x: cell.x, z: cell.z };
      }
    }
    const baseY = Math.max(gridRef.heightAt(anchor.x, anchor.z), gridRef.countries[code]?.height ?? 1) + 2.4;
    const canvasEl = document.createElement('canvas');
    canvasEl.width = 192;
    canvasEl.height = 96;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    const texture = new THREE.CanvasTexture(canvasEl);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    if (!badgeEntries[code]) {
      badgeEntries[code] = {
        canvas: canvasEl,
        ctx,
        texture,
        sprite: null as unknown as THREE.Sprite,
        anchor: { x: anchor.x, y: baseY, z: anchor.z },
        drawnKey: '',
      };
    }
    if (!bunkerBadges[code]) {
      const bunkerCanvas = document.createElement('canvas');
      bunkerCanvas.width = 112;
      bunkerCanvas.height = 96;
      const bunkerCtx = bunkerCanvas.getContext('2d');
      if (bunkerCtx) {
        const bunkerTexture = new THREE.CanvasTexture(bunkerCanvas);
        bunkerTexture.colorSpace = THREE.SRGBColorSpace;
        bunkerTexture.minFilter = THREE.LinearFilter;
        bunkerTexture.magFilter = THREE.LinearFilter;
        bunkerBadges[code] = {
          canvas: bunkerCanvas,
          ctx: bunkerCtx,
          texture: bunkerTexture,
          sprite: null as unknown as THREE.Sprite,
          drawnKey: '',
        };
        drawBunkerBadge(bunkerBadges[code]!, code);
      }
    }
  }

  function refreshOwnership(): void {
    if (!ownershipMesh || !state || !grid) return;
    const color = new THREE.Color();
    cells.forEach((cell, index) => {
      const owner = state!.countries[cell.code]?.owner ?? cell.code;
      color.copy(overlayColor(owner));
      ownershipMesh!.setColorAt(index, color);
    });
    if (ownershipMesh.instanceColor) ownershipMesh.instanceColor.needsUpdate = true;
    ownershipDirty = false;
  }

  function refreshBadges(): void {
    if (!state || !grid) return;
    for (const code of Object.keys(badgeEntries)) {
      const entry = badgeEntries[code];
      if (!entry || !entry.sprite) continue;
      const country = state.countries[code];
      if (!country) continue;
      drawBadge(entry, code, country.troops, country.bunkerTroops ?? 0, country.owner);
      entry.sprite.visible = true;
    }
    for (const code of Object.keys(bunkerBadges)) {
      const bunker = bunkerBadges[code];
      if (!bunker || !bunker.sprite) continue;
      drawBunkerBadge(bunker, code);
      bunker.sprite.visible = true;
    }
    badgeDirty = false;
  }

  function refreshSelection(): void {
    if (selectedOutline) updateOutline(selectedOutline, selected);
    if (targetOutline) updateOutline(targetOutline, target);
    selectionDirty = false;
  }

  // ---------- Kamera ----------

  function recomputeFit(adjustHeight: boolean): void {
    if (!canvas) return;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const aspect = Math.max(0.1, width / height);
    const tan = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
    const halfW = WORLD_HALF_WIDTH + 4;
    const halfH = WORLD_HALF_DEPTH + 6;
    const fit = Math.max(halfH, halfW / aspect) / tan;
    fitHeight = fit;
    minHeight = Math.min(fit, Math.max(MIN_CAMERA_HEIGHT, fit * 0.28));
    maxHeight = fit * 1.55;
    if (adjustHeight && lastFit > 0 && Math.abs(fit - lastFit) > 0.5) {
      camHeight = clamp((camHeight * fit) / lastFit, minHeight, maxHeight);
    }
    lastFit = fit;
    camHeight = clamp(camHeight, minHeight, maxHeight);
  }

  function clampCamera(): void {
    const limitX = Math.max(0, WORLD_HALF_WIDTH - 12);
    const limitZ = Math.max(0, WORLD_HALF_DEPTH - 10);
    camCenter.x = clamp(camCenter.x, -limitX, limitX);
    camCenter.z = clamp(camCenter.z, -limitZ, limitZ);
  }

  function worldPerPixel(): number {
    const height = canvas?.clientHeight ?? 600;
    return (2 * camHeight * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2))) / Math.max(1, height);
  }

  function applyCamera(): void {
    if (!viewCamera) return;
    viewCamera.up.set(0, 0, -1);
    viewCamera.position.set(camCenter.x, camHeight, camCenter.z + 0.001);
    viewCamera.lookAt(camCenter.x, 0, camCenter.z);
  }

  function updateBadgeLayout(): void {
    if (!canvas) return;
    const wpp = worldPerPixel();
    const compact = canvas.clientWidth < 480;
    const pxW = compact ? 34 : 42;
    const pxH = compact ? 21 : 26;
    const offsetZ = BADGE_OFFSET_PX * wpp;
    for (const entry of Object.values(badgeEntries)) {
      if (!entry.sprite) continue;
      entry.sprite.position.set(entry.anchor.x, entry.anchor.y, entry.anchor.z + offsetZ);
      entry.sprite.scale.set(pxW * wpp, pxH * wpp, 1);
    }
    for (const [code, bunker] of Object.entries(bunkerBadges)) {
      if (!bunker.sprite) continue;
      const anchor = badgeEntries[code]?.anchor;
      if (!anchor) continue;
      const bw = pxW * 0.62;
      const bh = pxH * 0.78;
      // Bunker-Symbol sitzt links neben der Truppenzahl.
      bunker.sprite.position.set(anchor.x - (pxW * 0.68) * wpp, anchor.y, anchor.z + offsetZ);
      bunker.sprite.scale.set(bw * wpp, bh * wpp, 1);
    }
  }

  // ---------- Eingabe auf der Karte ----------

  function pointerDistance(): number {
    const list = [...pointers.values()];
    if (list.length < 2) return 0;
    const a = list[0]!;
    const b = list[1]!;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function resetPointers(): void {
    pointers.clear();
    dragPointerId = null;
    dragStart = null;
    dragMoved = false;
    pinchDist = 0;
  }

  function selectAt(clientX: number, clientY: number): void {
    if (!canvas || !viewCamera || !grid) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, viewCamera);
    if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
      const code = grid.countryAt(hitPoint.x, hitPoint.z)?.code ?? null;
      tapCountry(code);
    } else {
      tapCountry(null);
    }
  }

  function handlePointerDown(event: PointerEvent): void {
    if (!active || !canvas) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      dragPointerId = event.pointerId;
      dragStart = { x: event.clientX, y: event.clientY };
      dragMoved = false;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Ohne Capture funktioniert das Ziehen trotzdem, solange der Finger auf der Karte bleibt.
      }
    } else if (pointers.size === 2) {
      dragMoved = true;
      pinchDist = pointerDistance();
    }
  }

  function handlePointerMove(event: PointerEvent): void {
    if (!active) return;
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const current = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, current);
    if (pointers.size >= 2) {
      const distance = pointerDistance();
      if (pinchDist > 0 && distance > 0) {
        camHeight = clamp(camHeight * (pinchDist / distance), minHeight, maxHeight);
        clampCamera();
      }
      pinchDist = distance;
      return;
    }
    if (event.pointerId !== dragPointerId || !dragStart) return;
    const totalDx = current.x - dragStart.x;
    const totalDy = current.y - dragStart.y;
    if (!dragMoved && Math.hypot(totalDx, totalDy) > 7) dragMoved = true;
    if (!dragMoved) return;
    const wpp = worldPerPixel();
    camCenter.x -= (current.x - previous.x) * wpp;
    camCenter.z -= (current.y - previous.y) * wpp;
    clampCamera();
  }

  function handlePointerUp(event: PointerEvent): void {
    const point = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    if (!active) {
      resetPointers();
      return;
    }
    if (event.pointerId === dragPointerId) {
      if (!dragMoved && dragStart && point) selectAt(point.x, point.y);
      dragPointerId = null;
      dragStart = null;
      dragMoved = false;
    }
    if (pointers.size < 2) pinchDist = 0;
    if (pointers.size === 1) {
      const remaining = [...pointers.entries()][0]!;
      dragPointerId = remaining[0];
      dragStart = { x: remaining[1].x, y: remaining[1].y };
      dragMoved = true;
    }
  }

  function handleWheel(event: WheelEvent): void {
    if (!active) return;
    event.preventDefault();
    const delta = clamp(event.deltaY, -240, 240);
    camHeight = clamp(camHeight * (1 + delta * 0.0012), minHeight, maxHeight);
    clampCamera();
  }

  function bindCanvas(canvasEl: HTMLCanvasElement): void {
    canvasEl.addEventListener('pointerdown', handlePointerDown);
    canvasEl.addEventListener('pointermove', handlePointerMove);
    canvasEl.addEventListener('pointerup', handlePointerUp);
    canvasEl.addEventListener('pointercancel', handlePointerUp);
    canvasEl.addEventListener('lostpointercapture', handlePointerUp);
    canvasEl.addEventListener('wheel', handleWheel, { passive: false });
  }

  function unbindCanvas(canvasEl: HTMLCanvasElement): void {
    canvasEl.removeEventListener('pointerdown', handlePointerDown);
    canvasEl.removeEventListener('pointermove', handlePointerMove);
    canvasEl.removeEventListener('pointerup', handlePointerUp);
    canvasEl.removeEventListener('pointercancel', handlePointerUp);
    canvasEl.removeEventListener('lostpointercapture', handlePointerUp);
    canvasEl.removeEventListener('wheel', handleWheel);
  }

  // ---------- Aktionen ----------

  function tapCountry(code: CountryCode | null): void {
    if (!state || !grid) return;
    notice = null;
    if (!code) {
      selected = null;
      target = null;
      info = null;
    } else if (selected && code !== selected && (adjacency[selected] ?? []).includes(code)) {
      target = target === code ? null : code;
      info = code;
    } else if (state.countries[code]?.owner === localOwner()) {
      selected = code;
      target = null;
      info = code;
    } else {
      selected = null;
      target = null;
      info = code;
    }
    selectionDirty = true;
    notify();
  }

  function clearSelection(): void {
    selected = null;
    target = null;
    info = null;
    notice = null;
    selectionDirty = true;
    notify();
  }

  function gather(): void {
    if (!state || !grid || !selected) return;
    if (bridge) {
      const outcome = bridge.submit('gather', selected, null);
      notice = outcome.ok ? null : outcome.message;
      notify();
      return;
    }
    const outcome = gatherTroops(state, selected, adjacency, grid);
    notice = outcome.ok ? null : outcome.message;
    ownershipDirty = true;
    badgeDirty = true;
    selectionDirty = true;
    notify();
  }

  function putInBunker(): void {
    if (!state || !grid || !selected) return;
    if (bridge) {
      const outcome = bridge.submit('bunkerIn', selected, null);
      notice = outcome.ok ? null : outcome.message;
      notify();
      return;
    }
    const outcome = storeInBunker(state, selected, undefined, grid, true);
    notice = outcome.ok ? null : outcome.message;
    badgeDirty = true;
    selectionDirty = true;
    notify();
  }

  function pullFromBunker(): void {
    if (!state || !grid || !selected) return;
    if (bridge) {
      const outcome = bridge.submit('bunkerOut', selected, null);
      notice = outcome.ok ? null : outcome.message;
      if (outcome.ok) {
        target = null;
        info = selected;
      }
      notify();
      return;
    }
    const outcome = takeFromBunker(state, selected, undefined, grid, true);
    notice = outcome.ok ? null : outcome.message;
    if (outcome.ok) {
      target = null;
      info = selected;
    }
    badgeDirty = true;
    selectionDirty = true;
    notify();
  }

  function send(amount: number): void {
    if (!state || !grid || !selected || !target) return;
    if (bridge) {
      const outcome = bridge.submit('move', selected, target, amount);
      notice = outcome.ok ? null : outcome.message;
      if (outcome.ok) {
        target = null;
        info = selected;
      }
      notify();
      return;
    }
    const outcome = orderMove(state, selected, target, amount, adjacency, grid, true);
    if (outcome.ok) {
      target = null;
      info = selected;
      notice = null;
      ownershipDirty = true;
      badgeDirty = true;
      selectionDirty = true;
    } else {
      notice = outcome.message;
    }
    notify();
  }

  function reset(): void {
    if (!grid) return;
    if (bridge) {
      applyBridgeState();
      notify();
      return;
    }
    state = createInitialStrategyState(grid, profiles, seed);
    rng = createRng(seed ^ 0x51f15e);
    selected = null;
    target = null;
    info = null;
    notice = null;
    camCenter = { x: 0, z: 0 };
    camHeight = fitHeight;
    lastFit = 0;
    recomputeFit(false);
    camHeight = fitHeight;
    ownershipDirty = true;
    badgeDirty = true;
    selectionDirty = true;
    refreshOwnership();
    refreshBadges();
    refreshSelection();
    notify();
  }

  function zoomBy(factor: number): void {
    camHeight = clamp(camHeight * factor, minHeight, maxHeight);
    clampCamera();
  }

  /** Blendet Wolken und die alten Welt-Beschriftungen im Strategie-Modus aus. */
  function setWorldHelpersHidden(hidden: boolean): void {
    if (!sceneRef) return;
    const clouds = sceneRef.getObjectByName('clouds');
    if (clouds) clouds.visible = !hidden;
    const labels = sceneRef.getObjectByName('labels');
    if (labels) labels.visible = !hidden;
  }

  function initialize(ctx: EuropaModuleContext): boolean {
    if (!ctx.grid || !ctx.scene || !ctx.viewCamera || !ctx.canvas) return false;
    grid = ctx.grid;
    sceneRef = ctx.scene;
    viewCamera = ctx.viewCamera;
    canvas = ctx.canvas;
    const codes = Object.keys(grid.countries);
    profiles = options.profiles ?? createCountryProfiles(codes);
    adjacency = buildAdjacency(grid);
    state = createInitialStrategyState(grid, profiles, seed);
    rng = createRng(seed ^ 0x51f15e);
    buildVisuals(ctx.scene, grid);
    bindCanvas(canvas);
    recomputeFit(false);
    camHeight = fitHeight;
    if (bridge) {
      bridgeUnsub = bridge.onChange(applyBridgeState);
      applyBridgeState();
    }
    initialized = true;
    return true;
  }

  /** Übernimmt den Stand aus der Multiplayer-Brücke und markiert die Anzeige neu. */
  function applyBridgeState(): void {
    if (!bridge) return;
    const next = bridge.getState();
    if (!next) {
      state = null;
      notify();
      return;
    }
    state = next;
    ownershipDirty = true;
    badgeDirty = true;
    selectionDirty = true;
    notifyPending = true;
    if (initialized) {
      refreshOwnership();
      refreshBadges();
      refreshSelection();
    }
    notify();
  }

  return {
    id: 'strategy',
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot,
    getOwnership: () => {
      if (!state) return null;
      const owners: Record<CountryCode, CountryCode> = {};
      for (const [code, country] of Object.entries(state.countries)) owners[code] = country.owner;
      return owners;
    },
    tapCountry,
    clearSelection,
    gather,
    storeInBunker: putInBunker,
    takeFromBunker: pullFromBunker,
    send,
    reset,
    zoomBy,
    update: (ctx) => {
      if (disposed) return;
      if (!initialized && !initialize(ctx)) return;
      if (!state || !grid) return;

      const shouldBeActive = ctx.mode === 'strategy';
      if (shouldBeActive !== active) {
        active = shouldBeActive;
        if (root) root.visible = active;
        setWorldHelpersHidden(active);
        resetPointers();
        if (active) {
          recomputeFit(true);
          applyCamera();
          notifyPending = true;
        }
      }
      if (!active) return;

      recomputeFit(true);
      const dt = Math.min(0.1, Math.max(0, ctx.dt));
      if (bridge) {
        // Im Multiplayer liefert der Host den Stand; hier nur Anzeige aktualisieren.
        const next = bridge.getState();
        if (next && next !== state) {
          state = next;
          ownershipDirty = true;
          badgeDirty = true;
          selectionDirty = true;
        }
        if (ownershipDirty) refreshOwnership();
        if (badgeDirty) refreshBadges();
        if (selectionDirty) refreshSelection();
        applyCamera();
        updateBadgeLayout();
        notifyTimer += dt;
        if (notifyPending || notifyTimer >= 0.25) {
          notifyTimer = 0;
          notifyPending = false;
          notify();
        }
        return;
      }
      if (state.status === 'running') {
        const result = tickStrategy(state, dt, grid, profiles, adjacency, rng);
        if (result.reinforced || result.aiActions > 0 || result.statusChanged) {
          ownershipDirty = ownershipDirty || result.aiActions > 0;
          badgeDirty = true;
          selectionDirty = selectionDirty || result.aiActions > 0;
          if (result.statusChanged) notifyPending = true;
          if (result.aiActions > 0) notice = null;
        }
      }
      applyCamera();
      updateBadgeLayout();
      if (ownershipDirty) refreshOwnership();
      if (badgeDirty) refreshBadges();
      if (selectionDirty) refreshSelection();

      notifyTimer += dt;
      if (notifyPending || notifyTimer >= 0.25) {
        notifyTimer = 0;
        notifyPending = false;
        notify();
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      bridgeUnsub?.();
      bridgeUnsub = null;
      if (canvas) unbindCanvas(canvas);
      listeners.clear();
      if (root) {
        root.removeFromParent();
        root.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          const material = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
          if (Array.isArray(material)) material.forEach((m) => m.dispose());
          else material?.dispose();
        });
        root.clear();
        root = null;
      }
      for (const code of Object.keys(badgeEntries)) {
        badgeEntries[code]?.texture.dispose();
        delete badgeEntries[code];
      }
      for (const code of Object.keys(bunkerBadges)) {
        bunkerBadges[code]?.texture.dispose();
        delete bunkerBadges[code];
      }
      ownershipMesh = null;
      borderLines = null;
      selectedOutline = null;
      targetOutline = null;
      cells.length = 0;
      for (const code of Object.keys(cellsByCountry)) delete cellsByCountry[code];
      setWorldHelpersHidden(false);
      state = null;
      grid = null;
      sceneRef = null;
      viewCamera = null;
      canvas = null;
    },
  };
}
