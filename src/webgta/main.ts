import * as THREE from 'three';
import { GameAudio } from './audio/GameAudio';
import { AudioEngine } from './core/AudioEngine';
import { EventBus } from './core/EventBus';
import type { WebGtaEvents } from './core/events';
import { GameLoop } from './core/GameLoop';
import { InputManager } from './core/InputManager';
import { MissionSystem } from './missions/MissionSystem';
import {
  advanceTime,
  evaluateDayCycle,
  formatClock,
  getDayPhase,
  type DayCycleState,
} from './gfx/dayCycle';
import { GameRenderer } from './gfx/GameRenderer';
import {
  GRAPHICS_PRESET_NAMES,
  detectDefaultPreset,
  isValidPresetName,
  readDeviceInfo,
  type GraphicsPresetName,
} from './gfx/GraphicsPresets';
import type { WorldBox } from './player/collision';
import { PLAYER_START } from './player/playerConfig';
import { PlayerModule } from './player/PlayerModule';
import { PoliceSystem } from './police';
import { SaveManager } from './save/SaveManager';
import { TrafficSystem, type PlayerVehicleInfo, type TrafficCarKind } from './traffic';
import { GameUi } from './ui/GameUi';
import { VehicleShowcase } from './vehicle/VehicleShowcase';
import { World } from './world';
import './styles.css';

const SETTINGS_KEY = 'webgta.settings.v1';
/** Reichweite, in der der Spieler ein Fahrzeug mit F betreten kann. */
const VEHICLE_ENTER_RANGE = 5;
/** Zuordnung NPC-Fahrzeugart → Fahrzeug-Spec des Spielermoduls (fürs Kavern). */
const NPC_KIND_TO_SPEC: Record<TrafficCarKind, string> = {
  sedan: 'kestrel240',
  taxi: 'cityCab90',
  suv: 'bronto440',
  sport: 'viperaRS',
  van: 'bronto440',
  truck: 'terraHauler',
};

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Web-GTA-Element #${id} fehlt im HTML.`);
  }
  return element as T;
}

function readStoredPreset(): GraphicsPresetName | null {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && 'preset' in parsed) {
      const value = (parsed as { preset?: unknown }).preset;
      if (isValidPresetName(value)) return value;
    }
  } catch {
    // LocalStorage kann blockiert sein (Privatmodus) – dann Standarderkennung nutzen.
  }
  return null;
}

function storePreset(preset: GraphicsPresetName): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ preset }));
  } catch {
    // Speichern ist optional; das Spiel läuft auch ohne.
  }
}

function showFatalError(message: string): void {
  const loading = document.getElementById('webgta-loading');
  const error = document.getElementById('webgta-error');
  const text = document.getElementById('webgta-error-text');
  if (loading) loading.hidden = true;
  if (text && message) text.textContent = message;
  if (error) error.hidden = false;
}

async function boot(): Promise<void> {
  const canvas = byId<HTMLCanvasElement>('webgta-canvas');
  const loading = byId<HTMLDivElement>('webgta-loading');
  const loadingText = byId<HTMLParagraphElement>('webgta-loading-text');
  const fpsEl = byId<HTMLSpanElement>('wg-fps');
  const frameEl = byId<HTMLSpanElement>('wg-frame-ms');
  const qualityEl = byId<HTMLSpanElement>('wg-quality');
  const presetNoteEl = byId<HTMLParagraphElement>('wg-preset-note');
  const phaseEl = byId<HTMLSpanElement>('wg-phase');
  const clockEl = byId<HTMLSpanElement>('wg-clock');
  const slider = byId<HTMLInputElement>('wg-time-slider');
  const autoButton = byId<HTMLButtonElement>('wg-time-auto');
  const audioButton = byId<HTMLButtonElement>('wg-audio-test');
  const presetButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-preset]'));
  const hud = byId<HTMLDivElement>('webgta-hud');
  const appElement = byId<HTMLDivElement>('webgta-app');

  // WebGL2-Verfügbarkeit früh und verständlich prüfen.
  const probe = canvas.getContext('webgl2');
  if (!probe) {
    showFatalError(
      'Dieses Spiel braucht WebGL2. Bitte aktiviere die Hardwarebeschleunigung oder nutze einen aktuellen Browser (Chrome, Edge, Firefox, Safari).',
    );
    return;
  }

  loadingText.textContent = 'Prozedurale Texturen werden erzeugt …';

  const device = readDeviceInfo();
  const initialPreset: GraphicsPresetName = readStoredPreset() ?? detectDefaultPreset(device);
  const bus = new EventBus<WebGtaEvents>();
  const input = new InputManager(window, { pointerLockElement: canvas });
  const audio = new AudioEngine();

  let renderer: GameRenderer;
  try {
    renderer = new GameRenderer({
      canvas,
      preset: initialPreset,
      startHours: 17.5,
      onPresetChange: (preset) => {
        bus.emit('onPresetChange', { preset: preset.name });
      },
    });
  } catch (error) {
    console.error('[WebGTA] Renderer-Start fehlgeschlagen:', error);
    showFatalError(
      'Der WebGL2-Renderer konnte nicht gestartet werden. Bitte schließe andere 3D-Tabs und lade die Seite neu.',
    );
    return;
  }

  loadingText.textContent = 'Stadt, Straßen und Assets werden geladen …';
  let world: World;
  try {
    world = await World.create({
      scene: renderer.scene,
      textures: renderer.textures,
      renderer: renderer.renderer,
      preset: initialPreset,
      onProgress: (loaded, total) => {
        loadingText.textContent = `Stadt-Assets werden geladen … ${loaded}/${total}`;
      },
    });
  } catch (error) {
    console.error('[WebGTA] Welt-Aufbau fehlgeschlagen:', error);
    showFatalError('Die Stadt konnte nicht aufgebaut werden. Bitte lade die Seite neu.');
    return;
  }

  // ---------------------------------------------------------------- Spieler zu Fuss

  // Kollisionsboxen der Welt im Umkreis des Spielers (wiederverwendetes Array, kein Frame-Alloc).
  const playerBoxes: WorldBox[] = [];
  const refreshPlayerBoxes = (fx: number, fz: number): WorldBox[] => {
    playerBoxes.length = 0;
    const boxes = world.colliders.queryAABB(fx - 75, fz - 75, fx + 75, fz + 75);
    for (let i = 0; i < boxes.length; i += 1) playerBoxes.push(boxes[i]!);
    return playerBoxes;
  };

  // Echte Straßenmaterialien werden bei Regen nass und glänzend.
  world.attachRain(renderer.rain);

  const spawnPoint = PLAYER_START;
  const spawnGround = world.getGroundHeight(spawnPoint.x, spawnPoint.z);
  refreshPlayerBoxes(spawnPoint.x, spawnPoint.z);

  let vehicles: VehicleShowcase;
  let police: PoliceSystem;
  let traffic: TrafficSystem;
  // Verkehr & Fußgänger: schmale Brücke zum Spielerauto/Spieler (Fahrzeuge, Position, Schaden).
  const playerVehicleInfo: PlayerVehicleInfo = {
    id: '',
    x: 0,
    z: 0,
    heading: 0,
    vx: 0,
    vz: 0,
    speed: 0,
    halfWidth: 1,
    halfLength: 2.3,
    destroyed: false,
  };
  const playerPositionInfo = { x: 0, z: 0 };
  const player = new PlayerModule({
    scene: renderer.scene,
    camera: renderer.camera,
    input,
    bus,
    audio,
    vfx: renderer.vfx,
    colliders: playerBoxes,
    dynamicColliders: () => {
      const pos = player.controller.position;
      return refreshPlayerBoxes(pos.x, pos.z);
    },
    groundHeight: (x, z) => world.getGroundHeight(x, z),
    parentElement: appElement,
    spawn: { x: spawnPoint.x, y: spawnGround, z: spawnPoint.z, yaw: spawnPoint.yaw },
    onEnterVehicle: () => {
      if (police.tryHijackVehicle(vehicles.manager)) {
        player.touch.reset();
        player.setOnFoot(false);
        return;
      }
      let best: (typeof vehicles.manager.vehicles)[number] | null = null;
      let bestDist = VEHICLE_ENTER_RANGE;
      for (const entry of vehicles.manager.vehicles) {
        if (entry.physics.destroyed) continue;
        const dist = Math.hypot(
          entry.physics.x - player.controller.position.x,
          entry.physics.z - player.controller.position.z,
        );
        if (dist <= bestDist) {
          best = entry;
          bestDist = dist;
        }
      }
      // NPC-Auto in der Nähe? Dann Verkehrsfahrzeug kavern (nächstes gewinnt).
      const npcInfo = traffic.getVehicleAt(player.controller.position.x, player.controller.position.z, VEHICLE_ENTER_RANGE + 0.8);
      if (npcInfo) {
        const npcDist = Math.hypot(npcInfo.x - player.controller.position.x, npcInfo.z - player.controller.position.z);
        if (npcDist < bestDist) {
          const hijacked = traffic.hijackNearestVehicle(player.controller.position.x, player.controller.position.z, VEHICLE_ENTER_RANGE + 0.8);
          if (hijacked) {
            const entry = vehicles.manager.spawnVehicle(NPC_KIND_TO_SPEC[hijacked.kind], hijacked.x, hijacked.z, hijacked.heading);
            if (vehicles.manager.enterVehicle(entry)) {
              player.touch.reset();
              player.setOnFoot(false);
              bus.emit('onNotification', {
                text: `${hijacked.label} übernommen.`,
                tone: 'info',
                durationMs: 1800,
              });
              return;
            }
          }
        }
      }
      if (best && vehicles.manager.enterVehicle(best)) {
        player.touch.reset();
        player.setOnFoot(false);
      } else {
        bus.emit('onNotification', {
          text: 'Kein Fahrzeug in der Nähe.',
          tone: 'info',
          durationMs: 1500,
        });
      }
    },
  });

  // Fahrzeuge: Startauto bleibt stehen, der Spieler beginnt zu Fuss und steigt mit F ein.
  vehicles = new VehicleShowcase({ renderer, input, audioEngine: audio, bus, controls: null });
  if (vehicles.manager.active) {
    vehicles.manager.exitVehicle();
  }
  player.setOnFoot(true);

  // Polizei, Fahndung und Verhaftung.
  police = new PoliceSystem({
    scene: renderer.scene,
    bus,
    audio,
    vfx: renderer.vfx,
    world,
    player,
    vehicles: vehicles.manager,
    preset: renderer.preset.name,
  });

  // Verkehr & Fußgänger (NPC-Autos auf dem Straßengraph, Fußgänger auf Gehwegen).
  traffic = new TrafficSystem({
    scene: renderer.scene,
    graph: world.graph,
    vfx: renderer.vfx,
    bus,
    preset: renderer.preset.name,
    camera: renderer.camera,
    targets: player.targets,
    player: {
      getPlayerVehicle: () => {
        const active = vehicles.manager.active;
        if (!active || active.physics.destroyed) return null;
        const p = active.physics;
        playerVehicleInfo.id = active.id;
        playerVehicleInfo.x = p.x;
        playerVehicleInfo.z = p.z;
        playerVehicleInfo.heading = p.heading;
        playerVehicleInfo.vx = p.vx;
        playerVehicleInfo.vz = p.vz;
        playerVehicleInfo.speed = p.speed;
        playerVehicleInfo.halfWidth = p.spec.halfWidth;
        playerVehicleInfo.halfLength = p.spec.halfLength;
        playerVehicleInfo.destroyed = p.destroyed;
        return playerVehicleInfo;
      },
      damagePlayerVehicle: (amount) => {
        const active = vehicles.manager.active;
        if (active && !active.physics.destroyed) active.physics.applyDamage(amount);
      },
      getPlayerPosition: () => {
        const active = vehicles.manager.active;
        if (active && !active.physics.destroyed) {
          playerPositionInfo.x = active.physics.x;
          playerPositionInfo.z = active.physics.z;
        } else {
          const pos = player.controller.position;
          playerPositionInfo.x = pos.x;
          playerPositionInfo.z = pos.z;
        }
        return playerPositionInfo;
      },
    },
  });

  // HUD, Minimap, Menüs und Touch-Steuerung kommen aus ui/ – das kleine Spieler-HUD
  // und die einfache Spieler-Touch-Leiste werden ausgeblendet/entfernt.
  player.hud.root.style.display = 'none';
  player.touch.dispose();

  // Nach dem Aussteigen den Spieler an die freie Stelle neben dem Auto setzen.
  bus.on('onVehicleExit', ({ vehicleId }) => {
    const entry = vehicles.manager.vehicles.find((candidate) => candidate.id === vehicleId);
    if (!entry) return;
    const physics = entry.physics;
    const spec = physics.spec;
    const sinH = Math.sin(physics.heading);
    const cosH = Math.cos(physics.heading);
    const offsets: ReadonlyArray<readonly [number, number]> = [
      [spec.halfWidth + 1.3, 0],
      [-(spec.halfWidth + 1.3), 0],
      [0, -(spec.halfLength + 1.1)],
      [0, spec.halfLength + 1.1],
    ];
    let exitX = physics.x + offsets[0]![0] * cosH;
    let exitZ = physics.z - offsets[0]![0] * sinH;
    for (const [lx, lz] of offsets) {
      const cx = physics.x + lx * cosH + lz * sinH;
      const cz = physics.z - lx * sinH + lz * cosH;
      if (world.colliders.queryCircle(cx, cz, 0.5).length === 0) {
        exitX = cx;
        exitZ = cz;
        break;
      }
    }
    const exitY = world.getGroundHeight(exitX, exitZ);
    player.controller.teleport(exitX, exitY, exitZ, physics.heading);
    player.camera.setYaw(physics.heading);
    player.setOnFoot(true);
  });

  // Optionaler Debug-Blickwinkel (nur für Tests/Debug über window.__webgta.setDebugCamera).
  let debugCamera: { px: number; py: number; pz: number; tx: number; ty: number; tz: number } | null = null;
  const shadowFocus = new THREE.Vector3();

  let hours = 17.5;
  let autoCycle = true;
  let dayState: DayCycleState = evaluateDayCycle(hours);
  let elapsedSeconds = 0;
  let lastEmittedHour = Math.floor(hours);
  let lastEmittedPhase = dayState.phase;
  let hudAccumulator = 0;
  let sirenTimer = 0;

  // Fokus für die Schattenkamera: Startpunkt des Spielers.
  renderer.updateShadowFollow(player.focusPoint);

  const emitTimeIfChanged = (): void => {
    const hourFloor = Math.floor(dayState.timeHours);
    if (hourFloor !== lastEmittedHour || dayState.phase !== lastEmittedPhase) {
      lastEmittedHour = hourFloor;
      lastEmittedPhase = dayState.phase;
      bus.emit('onTimeChange', {
        hours: dayState.timeHours,
        phase: dayState.phase,
        nightFactor: dayState.nightFactor,
        day: Math.floor(elapsedSeconds / 1200) + 1,
      });
    }
  };
  emitTimeIfChanged();

  const syncPresetUi = (): void => {
    const preset = renderer.preset;
    qualityEl.textContent = preset.label;
    presetNoteEl.textContent = preset.summary;
    for (const button of presetButtons) {
      button.classList.toggle('wg-btn--active', button.dataset.preset === preset.name);
      button.setAttribute('aria-pressed', String(button.dataset.preset === preset.name));
    }
  };
  syncPresetUi();

  const syncTimeUi = (): void => {
    phaseEl.textContent = dayState.phaseLabel;
    clockEl.textContent = formatClock(dayState.timeHours);
    if (autoCycle && document.activeElement !== slider) {
      slider.value = dayState.timeHours.toFixed(2);
    }
    autoButton.classList.toggle('wg-btn--active', autoCycle);
    autoButton.setAttribute('aria-pressed', String(autoCycle));
  };
  syncTimeUi();

  const unlockAudio = async (): Promise<boolean> => {
    const ready = await audio.unlock();
    if (ready) {
      audio.setVolume(0.7);
      bus.emit('onAudioUnlock', { ready: true });
    }
    return ready;
  };

  // Audio darf erst nach einer Nutzer-Geste starten (Autoplay-Regel).
  const unlockFromGesture = (): void => {
    void unlockAudio().then((ready) => {
      if (ready) {
        audioButton.textContent = 'Audio aktiv';
        audioButton.classList.add('wg-btn--active');
      }
    });
  };
  window.addEventListener('pointerdown', unlockFromGesture, { once: true, capture: true });
  window.addEventListener('keydown', unlockFromGesture, { once: true, capture: true });

  // ---------------------------------------------------------------- HUD-Ereignisse

  for (const button of presetButtons) {
    button.addEventListener('click', () => {
      const name = button.dataset.preset;
      if (!isValidPresetName(name)) return;
      renderer.applyPreset(name);
      world.setPreset(name);
      police.setPreset(name);
      traffic.setPreset(name);
      storePreset(name);
      syncPresetUi();
      void unlockAudio().then(() => audio.playUiClick(760));
    });
  }

  slider.addEventListener('input', () => {
    autoCycle = false;
    const value = Number.parseFloat(slider.value);
    if (!Number.isFinite(value)) return;
    hours = ((value % 24) + 24) % 24;
    dayState = evaluateDayCycle(hours);
    renderer.setDayState(dayState);
    emitTimeIfChanged();
    syncTimeUi();
  });

  autoButton.addEventListener('click', () => {
    autoCycle = !autoCycle;
    if (autoCycle) {
      hours = dayState.timeHours;
    }
    syncTimeUi();
    void unlockAudio().then(() => audio.playUiClick(620));
  });

  audioButton.addEventListener('click', () => {
    void (async () => {
      const ready = await unlockAudio();
      if (!ready) return;
      audioButton.textContent = 'Audio aktiv';
      audioButton.classList.add('wg-btn--active');
      audio.playUiClick(880);
      window.setTimeout(() => audio.playPickup(), 140);
      window.setTimeout(() => audio.playGunshot('pistol'), 420);
      window.setTimeout(() => audio.playGunshot('shotgun'), 700);
      const siren = audio.createSirenVoice('wail');
      if (siren) {
        siren.setState(0.85, 18);
        window.setTimeout(() => siren.setKind('yelp'), 900);
        window.setTimeout(() => siren.stop(), 2000);
      }
      window.setTimeout(() => audio.playImpact(1.1, true), 2100);
      window.setTimeout(() => audio.playExplosion(1), 2400);
    })();
  });

  // Doppelklick auf Canvas: Pointer-Lock anfordern (Kamera per Maus drehen).
  canvas.addEventListener('dblclick', () => {
    input.requestPointerLock();
  });

  // ---------------------------------------------------------------- Loop

  const save = new SaveManager();
  const loop = new GameLoop();
  let ui: GameUi | null = null;
  let gameAudio: GameAudio | null = null;
  let missions: MissionSystem | null = null;
  loop.setCallbacks({
    fixedUpdate(dt) {
      if (autoCycle) {
        hours = advanceTime(hours, dt);
        dayState = evaluateDayCycle(hours);
      }
      // 1-4 sind für Waffen reserviert; Pause-Taste pausiert den Auto-Zyklus.
      if (input.wasPressed('pause')) {
        autoCycle = !autoCycle;
        syncTimeUi();
      }
      vehicles.fixedUpdate(dt);
      police.fixedUpdate(dt);
      traffic.fixedUpdate(dt);
      missions?.fixedUpdate(dt);
    },
    update(dt) {
      elapsedSeconds += dt;
      if (autoCycle) {
        renderer.setDayState(dayState);
        emitTimeIfChanged();
      }
      const activeVehicle = vehicles.manager.active;
      if (activeVehicle) {
        vehicles.update(dt);
      } else {
        player.update(dt);
      }
      // Debug-Kamera streamt die Chunks um ihren Blickpunkt (nur für Tests/Screenshots).
      const playerPos = player.controller.position;
      const focusX = debugCamera ? debugCamera.px : activeVehicle ? activeVehicle.physics.x : playerPos.x;
      const focusZ = debugCamera ? debugCamera.pz : activeVehicle ? activeVehicle.physics.z : playerPos.z;
      world.update(dt, elapsedSeconds, focusX, focusZ);
      shadowFocus.set(focusX, 0, focusZ);
      renderer.updateShadowFollow(shadowFocus);
      police.update(dt);
      traffic.update(dt);
      missions?.update(dt);
      // Sirene bei laufender Fahndung: Fußgänger in der Nähe geraten in Panik.
      sirenTimer -= dt;
      if (sirenTimer <= 0 && police.getDebugState().inPursuit) {
        sirenTimer = 0.8;
        const activeForSiren = vehicles.manager.active;
        const bx = activeForSiren && !activeForSiren.physics.destroyed ? activeForSiren.physics.x : player.controller.position.x;
        const bz = activeForSiren && !activeForSiren.physics.destroyed ? activeForSiren.physics.z : player.controller.position.z;
        traffic.reportSiren(bx, bz, 75);
      }
      gameAudio?.update(dt);
      world.setNightGlow(dayState.windowGlow);
      if (debugCamera) {
        renderer.camera.position.set(debugCamera.px, debugCamera.py, debugCamera.pz);
        renderer.camera.lookAt(debugCamera.tx, debugCamera.ty, debugCamera.tz);
      }
      ui?.update(dt, performance.now());

      hudAccumulator += dt;
      if (hudAccumulator >= 0.1) {
        hudAccumulator = 0;
        fpsEl.textContent = String(Math.round(loop.fps));
        frameEl.textContent = `${loop.frameTimeMs.toFixed(1)} ms`;
        syncTimeUi();
        // Fahrzeug-/Spielerdaten für HUD, Minimap und Spielstand (max. 10×/s, ohne HUD-DOM-Spam).
        if (ui) {
          const active = vehicles.manager.active;
          if (active) {
            const p = active.physics;
            ui.setTelemetry(true, p.speed * 3.6, active.gear, p.nitro);
            ui.setPlayerPose(p.x, p.z, p.heading);
          } else {
            ui.setTelemetry(false, 0, 0, 0);
            const pos = player.controller.position;
            const yaw = player.camera.yaw;
            ui.setPlayerPose(pos.x, pos.z, yaw);
            save.updatePlayer({ x: pos.x, y: pos.y, z: pos.z, heading: yaw });
          }
        }
      }
    },
    render() {
      renderer.render(loop.timeScale >= 0 ? loop.fixedStep : 0, elapsedSeconds);
      input.endFrame();
    },
  });

  const resize = (): void => {
    renderer.resize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  const onVisibility = (): void => {
    if (!document.hidden) loop.resetClock();
  };
  document.addEventListener('visibilitychange', onVisibility);

  resize();
  // Startzeitpunkt aus der echten Uhrzeit ableiten, damit die Vorschau atmosphärisch startet.
  hours = 17.5;
  dayState = evaluateDayCycle(hours);
  renderer.setDayState(dayState);

  // Erster Frame synchron, danach Schleife starten und Ladeoverlay ausblenden.
  loop.advance(0);
  loading.hidden = true;
  hud.dataset.ready = 'true';
  loop.start();

  // Spiel-UI: HUD, Minimap, Menüs, Touch-Steuerung und Speichern (Startbildschirm zuerst).
  const teleportPlayerToSpawn = (): void => {
    player.controller.teleport(spawnPoint.x, spawnGround, spawnPoint.z, Math.PI);
    player.camera.setYaw(Math.PI);
    save.updatePlayer({ x: spawnPoint.x, y: spawnGround, z: spawnPoint.z, heading: Math.PI });
  };
  ui = new GameUi({
    root: byId<HTMLDivElement>('wg-ui-root'),
    canvas,
    bus,
    input,
    audio,
    loop,
    save,
    initialPreset: renderer.preset.name,
    applyPreset: (name) => {
      renderer.applyPreset(name);
      world.setPreset(name);
      police.setPreset(name);
      traffic.setPreset(name);
      storePreset(name);
      syncPresetUi();
    },
    touchDevice: device.mobile,
    onStartNew: () => {
      teleportPlayerToSpawn();
      missions?.syncFromSave();
    },
    onContinue: (state) => {
      if (Number.isFinite(state.player.x) && Number.isFinite(state.player.z)) {
        const groundY = world.getGroundHeight(state.player.x, state.player.z);
        player.controller.teleport(state.player.x, groundY, state.player.z, state.player.heading);
        player.camera.setYaw(state.player.heading);
      }
      hours = state.time.hours;
      dayState = evaluateDayCycle(hours);
      renderer.setDayState(dayState);
      syncTimeUi();
      missions?.syncFromSave();
    },
    onRestart: () => {
      teleportPlayerToSpawn();
      hours = 17.5;
      dayState = evaluateDayCycle(hours);
      renderer.setDayState(dayState);
      syncTimeUi();
      missions?.syncFromSave();
    },
  });
  ui.setMinimapData(world.minimap);

  // Komplettes Audio (Hupe, Radio, Ambience, Zusatz-Effekte) – nutzt die bestehende AudioEngine.
  gameAudio = new GameAudio({
    audio,
    input,
    bus,
    player,
    vehicles,
    traffic,
    renderer,
    root: appElement,
    touchDevice: device.mobile,
  });

  missions = new MissionSystem({
    scene: renderer.scene,
    bus,
    input,
    world,
    player,
    vehicles: vehicles.manager,
    police,
    save,
    ui,
  });

  // Kleine Debug-Schnittstelle für die Konsole (nur lesend/Steuerung, kein Spielzustand).
  (window as unknown as { __webgta?: unknown }).__webgta = {
    getState: () => ({
      phase: dayState.phase,
      hours: dayState.timeHours,
      preset: renderer.preset.name,
      fps: loop.fps,
      phaseLabel: dayState.phaseLabel,
      nightFactor: dayState.nightFactor,
      textures: renderer.textures.textureCount,
      drawCalls: renderer.renderer.info.render.calls,
      triangles: renderer.renderer.info.render.triangles,
      vehicle: vehicles.getDebugState(),
      traffic: traffic.getDebugState(),
      world: world.getState(),
      police: police.getDebugState(),
    }),
    trafficSystem: traffic,
    police,
    missions,
    wanted: () => police.wanted,
    getWorldState: () => world.getState(),
    ramProps: (x: number, z: number, dirX: number, dirZ: number, strength: number, radius = 2.4) =>
      world.ram(x, z, dirX, dirZ, strength, radius),
    setDebugCamera: (px: number, py: number, pz: number, tx: number, ty: number, tz: number) => {
      debugCamera = { px, py, pz, tx, ty, tz };
    },
    clearDebugCamera: () => {
      debugCamera = null;
    },
    setTime: (value: number) => {
      autoCycle = false;
      hours = ((value % 24) + 24) % 24;
      dayState = evaluateDayCycle(hours);
      renderer.setDayState(dayState);
      emitTimeIfChanged();
      syncTimeUi();
    },
    setPreset: (name: GraphicsPresetName) => {
      if (!isValidPresetName(name)) return;
      renderer.applyPreset(name);
      world.setPreset(name);
      police.setPreset(name);
      traffic.setPreset(name);
      storePreset(name);
      syncPresetUi();
    },
    vfx: renderer.vfx,
    rain: renderer.rain,
    player,
    damageVehicle: (amount: number) => vehicles.damageActive(amount),
    getDayPhase,
    ui,
    save,
    bus,
    input,
  };

  const cleanup = (): void => {
    loop.stop();
    window.removeEventListener('resize', resize);
    window.removeEventListener('orientationchange', resize);
    document.removeEventListener('visibilitychange', onVisibility);
    traffic.dispose();
    police.dispose();
    missions?.dispose();
    player.dispose();
    ui?.dispose();
    save.dispose();
    vehicles.dispose();
    world.dispose();
    renderer.dispose();
    input.dispose();
    gameAudio?.dispose();
    audio.dispose();
    bus.clear();
  };
  window.addEventListener('pagehide', cleanup, { once: true });

  // Bus-Verdrahtung für HUD/Telemetrie (Demonstration der Event-Verträge).
  bus.on('onPresetChange', ({ preset }) => {
    traffic.setPreset(preset);
    if (presetButtons.some((button) => button.dataset.preset === preset)) {
      qualityEl.textContent = renderer.preset.label;
    }
  });
  bus.on('onAudioUnlock', ({ ready }) => {
    if (ready) {
      audioButton.classList.add('wg-btn--active');
    }
  });
}

boot().catch((error) => {
  console.error('[WebGTA] Startfehler:', error);
  showFatalError(
    error instanceof Error && error.message
      ? `Startfehler: ${error.message}`
      : 'Die Engine konnte nicht gestartet werden. Bitte lade die Seite neu.',
  );
});

export { GRAPHICS_PRESET_NAMES };
