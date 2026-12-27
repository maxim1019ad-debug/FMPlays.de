import * as THREE from 'three';
import type { InputState } from '../controls/inputState.ts';
import { cameraPose, createCameraState, turnCamera } from '../player/cameraRig.ts';
import { createAvatar } from '../player/avatar.ts';
import { buildCollisionFromWorld, findFreeSpot, type CollisionWorld } from '../player/collision.ts';
import { stepPlayer } from '../player/movement.ts';
import {
  EUROPA_VERSION,
  LOOK_SENSITIVITY,
  SPAWN_COL,
  SPAWN_ROW,
  SPAWN_YAW,
} from '../shared/constants.ts';
import type {
  CameraState,
  EuropaGameSnapshot,
  EuropaModule,
  EuropaModuleContext,
  GameMode,
  PlayerState,
  RegionInfo,
} from '../shared/types.ts';
import { buildWorld } from '../world/buildWorld.ts';
import type { EuropeGrid } from '../world/grid.ts';

export interface EuropaEngineOptions {
  canvas: HTMLCanvasElement;
  input: InputState;
  onSnapshot: (snapshot: EuropaGameSnapshot) => void;
  /** Optionale Bausteine (KI, Strategie, Multiplayer). */
  modules?: EuropaModule[];
}

export interface EuropaEngine {
  /** Pausiert die Simulation, rendert aber weiter. */
  setPaused(paused: boolean): void;
  /** Setzt Spieler und Kamera an den Startpunkt zurück. */
  resetPlayer(): void;
  /** Schaltet zwischen Laufen (dritte Person) und Strategie (Karte von oben) um. */
  setMode(mode: GameMode): void;
  getMode(): GameMode;
  dispose(): void;
  readonly grid: EuropeGrid;
  getPlayer(): PlayerState;
}

function isCoarsePointer(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(pointer: coarse)').matches
    : false;
}

/**
 * Verbindet Welt, Avatar, Kamera und Eingabe zu einer lauffähigen Szene.
 * Die Render-Schleife läuft nur auf Anforderung des Browsers und endet bei dispose().
 */
export function createEuropaEngine(options: EuropaEngineOptions): EuropaEngine {
  const { canvas, input, onSnapshot, modules = [] } = options;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarsePointer() ? 1.5 : 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbfe4ff);
  const walkFog = new THREE.Fog(0xbfe4ff, 55, 150);
  scene.fog = walkFog;

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 420);

  const world = buildWorld();
  scene.add(world.group);
  const grid = world.grid;

  const avatar = createAvatar();
  scene.add(avatar.group);

  let collision: CollisionWorld = buildCollisionFromWorld(world.group);
  let worldSignature = worldSignatureOf();
  const spawn = spawnPoint();
  let player: PlayerState = {
    x: spawn.x,
    y: grid.heightAt(spawn.x, spawn.z),
    z: spawn.z,
    yaw: SPAWN_YAW,
    moving: false,
    vy: 0,
    grounded: true,
  };
  let cameraState: CameraState = createCameraState();
  let paused = true;
  let mode: GameMode = 'walk';
  let disposed = false;
  let elapsedSec = 0;
  let snapshotTimer = 0;
  let lastRegionKey = '';

  /** Startplatz bei Magdeburg, aber auf freier Fläche (nicht in einem Haus oder Baum). */
  function spawnPoint(): { x: number; z: number } {
    return findFreeSpot(grid.colRowToWorld(SPAWN_COL, SPAWN_ROW), grid, collision);
  }

  function worldSignatureOf(): string {
    return world.group.children.map((child) => `${child.uuid}:${child.children.length}`).join('|');
  }

  /** Nach einem Qualitätswechsel wird die Welt neu gebaut; Kollision dann neu lesen. */
  function refreshCollisionIfWorldChanged(): void {
    const next = worldSignatureOf();
    if (next === worldSignature) return;
    worldSignature = next;
    collision = buildCollisionFromWorld(world.group);
  }

  function applyPlayerToScene(): void {
    avatar.group.position.set(player.x, player.y, player.z);
    avatar.group.rotation.y = player.yaw;
    const pose = cameraPose(cameraState, player, grid, collision.cameraBlocked);
    camera.up.set(0, 1, 0);
    camera.position.set(pose.x, pose.y, pose.z);
    camera.lookAt(pose.targetX, pose.targetY, pose.targetZ);
  }

  function emitSnapshot(force: boolean): void {
    const region: RegionInfo = grid.regionAt(player.x, player.z);
    const key = `${region.countryName}|${region.cityName ?? ''}|${region.nearCityName ?? ''}`;
    if (!force && key === lastRegionKey) return;
    lastRegionKey = key;
    onSnapshot({
      version: EUROPA_VERSION,
      mode,
      player: { ...player },
      camera: { ...cameraState },
      region,
    });
  }

  function resize(): void {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  let rafId = 0;
  let lastTime = performance.now();

  function frame(now: number): void {
    if (disposed) return;
    rafId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (!paused) {
      if (mode === 'walk') {
        refreshCollisionIfWorldChanged();
        const look = input.consumeLook();
        if (look.dx !== 0 || look.dy !== 0) {
          cameraState = turnCamera(cameraState, look.dx, look.dy, LOOK_SENSITIVITY);
        }
        const move = input.readMove();
        const sprint = input.readSprint();
        const jump = input.consumeJump();
        player = stepPlayer(player, { ...move, sprint, jump }, cameraState.yaw, dt, grid, collision);
        avatar.update(dt, player.moving, { sprint, airborne: player.grounded === false });
        elapsedSec += dt;

        const context: EuropaModuleContext = {
          dt,
          elapsedSec,
          mode: 'walk',
          input: move,
          player,
          camera: cameraState,
          scene,
          grid,
          viewCamera: camera,
          canvas,
        };
        for (const mod of modules) mod.update(context);

        world.update(dt, elapsedSec);
        applyPlayerToScene();
      } else {
        // Strategie-Modus: Kamera und Auswahl gehören dem Strategie-Modul.
        input.consumeLook();
        input.consumeJump();
        avatar.update(dt, false);
        elapsedSec += dt;
        const context: EuropaModuleContext = {
          dt,
          elapsedSec,
          mode,
          input: { forward: 0, right: 0 },
          player,
          camera: cameraState,
          scene,
          grid,
          viewCamera: camera,
          canvas,
        };
        for (const mod of modules) mod.update(context);
        world.update(dt, elapsedSec);
      }

      snapshotTimer += dt;
      if (snapshotTimer >= 0.12) {
        snapshotTimer = 0;
        emitSnapshot(false);
      }
    } else {
      // Blick-Zug im Menü verwerfen, damit die Kamera nicht springt.
      input.consumeLook();
      avatar.update(dt, false);
    }

    renderer.render(scene, camera);
  }

  const handleResize = () => resize();
  window.addEventListener('resize', handleResize);
  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(canvas);
  }

  resize();
  applyPlayerToScene();
  emitSnapshot(true);
  rafId = requestAnimationFrame(frame);

  return {
    grid,
    getPlayer: () => ({ ...player }),
    getMode: () => mode,
    setMode: (next: GameMode) => {
      if (next === mode) return;
      mode = next;
      input.reset();
      scene.fog = mode === 'walk' ? walkFog : null;
      if (mode === 'walk') applyPlayerToScene();
      emitSnapshot(true);
    },
    setPaused: (next: boolean) => {
      paused = next;
      lastTime = performance.now();
      if (!next) emitSnapshot(false);
    },
    resetPlayer: () => {
      const start = spawnPoint();
      player = {
        x: start.x,
        y: grid.heightAt(start.x, start.z),
        z: start.z,
        yaw: SPAWN_YAW,
        moving: false,
        vy: 0,
        grounded: true,
      };
      cameraState = createCameraState();
      applyPlayerToScene();
      emitSnapshot(true);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
      for (const mod of modules) mod.dispose();
      avatar.dispose();
      world.dispose();
      renderer.dispose();
    },
  };
}
