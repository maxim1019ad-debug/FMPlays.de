import * as THREE from 'three';
import { AudioEngine } from './core/AudioEngine';
import { EventBus } from './core/EventBus';
import type { WebGtaEvents } from './core/events';
import { GameLoop } from './core/GameLoop';
import { InputManager } from './core/InputManager';
import { ShowcaseControls } from './demo/ShowcaseControls';
import { VehicleShowcase } from './vehicle/VehicleShowcase';
import { World } from './world';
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
import './styles.css';

const SETTINGS_KEY = 'webgta.settings.v1';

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
  const controls = new ShowcaseControls(renderer.camera, canvas);
  const vehicles = new VehicleShowcase({ renderer, input, audioEngine: audio, bus, controls });
  // Optionaler Debug-Blickwinkel (nur für Tests/Debug über window.__webgta.setDebugCamera).
  let debugCamera: { px: number; py: number; pz: number; tx: number; ty: number; tz: number } | null = null;

  let hours = 17.5;
  let autoCycle = true;
  let dayState: DayCycleState = evaluateDayCycle(hours);
  let elapsedSeconds = 0;
  let lastEmittedHour = Math.floor(hours);
  let lastEmittedPhase = dayState.phase;
  let hudAccumulator = 0;

  // Fokus für die Schattenkamera: Stadtmitte.
  renderer.updateShadowFollow(new THREE.Vector3(0, 0, 0));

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

  const loop = new GameLoop();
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
    },
    update(dt) {
      elapsedSeconds += dt;
      if (autoCycle) {
        renderer.setDayState(dayState);
        emitTimeIfChanged();
      }
      controls.update(dt);
      vehicles.update(dt);
      if (debugCamera) {
        renderer.camera.position.set(debugCamera.px, debugCamera.py, debugCamera.pz);
        renderer.camera.lookAt(debugCamera.tx, debugCamera.ty, debugCamera.tz);
      }
      const cam = renderer.camera.position;
      world.update(dt, elapsedSeconds, cam.x, cam.z);
      renderer.updateShadowFollow(new THREE.Vector3(cam.x, 0, cam.z));

      hudAccumulator += dt;
      if (hudAccumulator >= 0.2) {
        hudAccumulator = 0;
        fpsEl.textContent = String(Math.round(loop.fps));
        frameEl.textContent = `${loop.frameTimeMs.toFixed(1)} ms`;
        syncTimeUi();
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
      world: world.getState(),
    }),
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
      storePreset(name);
      syncPresetUi();
    },
    vfx: renderer.vfx,
    rain: renderer.rain,
    damageVehicle: (amount: number) => vehicles.damageActive(amount),
    getDayPhase,
  };

  const cleanup = (): void => {
    loop.stop();
    window.removeEventListener('resize', resize);
    window.removeEventListener('orientationchange', resize);
    document.removeEventListener('visibilitychange', onVisibility);
    controls.dispose();
    vehicles.dispose();
    world.dispose();
    renderer.dispose();
    input.dispose();
    audio.dispose();
    bus.clear();
  };
  window.addEventListener('pagehide', cleanup, { once: true });

  // Bus-Verdrahtung für HUD/Telemetrie (Demonstration der Event-Verträge).
  bus.on('onPresetChange', ({ preset }) => {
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
