import type { AudioEngine } from '../core/AudioEngine';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { GameRenderer } from '../gfx/GameRenderer';
import type { PlayerModule } from '../player/PlayerModule';
import type { TrafficSystem } from '../traffic/TrafficSystem';
import type { VehicleShowcase } from '../vehicle/VehicleShowcase';
import { PROMENADE_START_Z, RING_COORD, isOnRoad } from '../world/cityPlan';
import type { InteriorId } from '../gameplay/interiorData';
import { AmbientAudio } from './AmbientAudio';
import { BackgroundMusic } from './BackgroundMusic';
import { CitySoundscape, type SoundscapePoliceInfo, type SoundscapeTrafficCar } from './CitySoundscape';
import { HornAudio, type HornKind } from './HornAudio';
import { RADIO_STATIONS, RadioAudio } from './RadioAudio';
import { SfxAudio, type FootstepSurface } from './SfxAudio';
import { selectAmbientPlan } from './soundscape';
import {
  engineSoundClassForSpec,
  lakeDistanceAt,
  roomDampingFor,
  voiceBudgetForPreset,
  waterDistanceAt,
} from './urbanAudioLogic';

export interface GameAudioOptions {
  audio: AudioEngine;
  input: InputManager;
  bus: EventBus<WebGtaEvents>;
  player: PlayerModule;
  vehicles: VehicleShowcase;
  traffic: TrafficSystem;
  renderer: GameRenderer;
  /** Container für Radio-Einblendung und Touch-Hupe (z. B. #webgta-app). */
  root: HTMLElement;
  /** Touch-Gerät: zeigt den Hupe-Button im Fahrzeug. */
  touchDevice?: boolean;
  /** Startmenü-/Pause-Zustand der UI (Menü-Musik, Absenken in der Pause). */
  getUiMode?: () => { startMenu: boolean; paused: boolean };
  /** Low-End-Gerät: weniger Stimmen und Effekte. */
  lowQuality?: boolean;
  /** true, solange der Spieler in einem Gebäude ist (harter Boden, keine Stadt-Ambience). */
  isInterior?: () => boolean;
  /** Aktives Gebäude (für passende Innenraum-Klänge); null = draußen. */
  getInteriorId?: () => InteriorId | null;
  /** true, solange der Spieler in einer Wohnung ist. */
  getInSafehouse?: () => boolean;
  /** true, solange der Spieler in Tunnel / U-Bahn fährt (Dämpfung + U-Bahn-Klang). */
  getInTunnel?: () => boolean;
  /** true = Hintergrundmusik in den Einstellungen aktiviert. */
  getMusicEnabled?: () => boolean;
  /** Polizei-Audio-Zustand (Sirene/Heli) für Position und Nähe. */
  getPoliceAudio?: (listenerX: number, listenerZ: number) => SoundscapePoliceInfo | null;
  /** Jahreszeit-Fest (ab v9.1): aktuelle Nachrichtensender-Zeile oder ''. */
  getFestivalHeadline?: () => string;
  /** Aktuelle Fahndungsstufe 0..5: Radio wird leiser bzw. aus. */
  getWantedLevel?: () => number;
  /** Gespeicherter Radio-Zustand (Sender/Stumm) beim Start. */
  initialRadio?: { stationIndex: number; muted: boolean };
  /** Sender oder Stumm geändert: zum Speichern melden. */
  onRadioStateChange?: (state: { stationIndex: number; muted: boolean }) => void;
}

/** Bodenbelag für Schritte nach Stadtlage. */
function surfaceAt(x: number, z: number): FootstepSurface {
  if (isOnRoad(x, z)) return 'asphalt';
  if (z >= PROMENADE_START_Z) return 'sand';
  if (Math.abs(x) > RING_COORD || Math.abs(z) > RING_COORD) return 'grass';
  return 'concrete';
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}


/**
 * Koordiniert das komplette Web-GTA-Audio (Hupe, Radio, Ambience, Zusatz-Effekte).
 * Alles läuft über die bestehende AudioEngine (Master-Gain + Kompressor) und startet
 * erst nach deren unlock() durch die erste Nutzer-Eingabe.
 *
 * Tasten im Fahrzeug: H = Hupe, R = Radio-Sender weiter.
 * Taste M schaltet im Auto den Ton (Master-Mute); zu Fuss ist M das Medkit.
 * Zu Fuss bleibt H die Tutorial-Hilfe und R das Nachladen.
 */
export class GameAudio {
  private readonly audio: AudioEngine;
  private readonly input: InputManager;
  private readonly bus: EventBus<WebGtaEvents>;
  private readonly player: PlayerModule;
  private readonly vehicles: VehicleShowcase;
  private readonly traffic: TrafficSystem;
  private readonly renderer: GameRenderer;
  private touchDevice: boolean;
  private readonly lowQuality: boolean;
  private readonly getUiMode: (() => { startMenu: boolean; paused: boolean }) | null;
  private readonly isInteriorCheck: (() => boolean) | null;
  private readonly getInTunnel: (() => boolean) | null;

  private readonly horn: HornAudio;
  private readonly radio: RadioAudio;
  private readonly ambient: AmbientAudio;
  private readonly sfx: SfxAudio;
  private readonly city: CitySoundscape;
  private readonly bgm: BackgroundMusic;
  private readonly getInteriorId: (() => InteriorId | null) | null;
  private readonly getInSafehouse: (() => boolean) | null;
  private readonly getMusicEnabled: (() => boolean) | null;
  private readonly getPoliceAudio:
    | ((listenerX: number, listenerZ: number) => SoundscapePoliceInfo | null)
    | null;
  private readonly getWantedLevel: (() => number) | null;
  private readonly getFestivalHeadline: (() => string) | null;
  private readonly onRadioStateChange:
    | ((state: { stationIndex: number; muted: boolean }) => void)
    | null;
  private festivalHeadlineSignal = '';
  private lastBadgeText = '';
  private lastSubtitleText = '';

  private readonly overlay: HTMLDivElement;
  private readonly radioBadge: HTMLDivElement;
  private readonly radioSubtitle: HTMLDivElement;
  private readonly hornButton: HTMLButtonElement;
  private readonly radioButton: HTMLButtonElement;
  private overlayTimer: number | null = null;
  private hornButtonVisible = false;
  private radioButtonVisible = false;
  private menuOverlayHidden = false;

  private readonly unsubscribers: Array<() => void> = [];
  private hornHeld = false;
  private hornButtonHeld = false;
  /** Touch-Hupe: wartet auf kurzes Halten, damit Lenken nicht versehentlich hupt. */
  private hornTouchTimer: number | null = null;
  private hornTouchPointer: number | null = null;
  // Hinweis: Touch-Hupe sitzt oberhalb der Touch-Buttons; Radio-Badge oberhalb der Fahrzeuganzeige.
  private stepTimer = 0;
  private prevGrounded = true;
  private prevVy = 0;
  private prevReloading = false;
  private lastHonks = 0;
  private honkPollTimer = 0;
  private honkCooldown = 0;
  private pumpHandle: number | null = null;
  private pausedEngineSilenced = false;
  private lastCashSoundAt = 0;
  private lastCash: number | null = null;
  private prevVehicleSpeed = 0;
  private brakeCooldown = 0;
  private prevInteriorId: InteriorId | null = null;
  private disposed = false;
  private prevSprinting = false;
  private prevCrouching = false;
  private prevVaulting = false;
  private prevParachute = false;
  private prevParachuteLanded = false;
  private prevMedkits: number | null = null;
  private prevWeaponId: string | null = null;
  private startMenuOpen = false;
  private pausedState = false;
  private readonly trafficCarsRef: readonly SoundscapeTrafficCar[];

  constructor(options: GameAudioOptions) {
    this.audio = options.audio;
    this.input = options.input;
    this.bus = options.bus;
    this.player = options.player;
    this.vehicles = options.vehicles;
    this.traffic = options.traffic;
    this.renderer = options.renderer;
    this.touchDevice = options.touchDevice ?? false;
    this.lowQuality = options.lowQuality ?? false;
    this.getUiMode = options.getUiMode ?? null;
    this.isInteriorCheck = options.isInterior ?? null;
    this.getInTunnel = options.getInTunnel ?? null;
    this.getInteriorId = options.getInteriorId ?? null;
    this.getInSafehouse = options.getInSafehouse ?? null;
    this.getMusicEnabled = options.getMusicEnabled ?? null;
    this.getPoliceAudio = options.getPoliceAudio ?? null;
    this.getWantedLevel = options.getWantedLevel ?? null;
    this.getFestivalHeadline = options.getFestivalHeadline ?? null;
    this.onRadioStateChange = options.onRadioStateChange ?? null;

    this.horn = new HornAudio(this.audio);
    this.radio = new RadioAudio(this.audio);
    this.ambient = new AmbientAudio(this.audio);
    this.sfx = new SfxAudio(this.audio);
    this.city = new CitySoundscape(this.audio);
    this.bgm = new BackgroundMusic(this.audio);
    this.trafficCarsRef = this.traffic?.cars?.cars ?? [];
    this.radio.setLowQuality(this.lowQuality);
    this.ambient.setLowQuality(this.lowQuality);
    this.radio.setInVehicle(this.vehicles.manager.active !== null);
    if (options.initialRadio) {
      this.radio.setStation(options.initialRadio.stationIndex);
      this.radio.setMuted(options.initialRadio.muted === true);
    }

    // Radio-Einblendung (eigenes DOM-Element, nur ~2 s sichtbar).
    this.overlay = document.createElement('div');
    this.overlay.className = 'wg-audio-radio';
    this.overlay.setAttribute('role', 'status');
    this.overlay.setAttribute('aria-live', 'polite');
    this.overlay.style.cssText =
      'position:fixed;left:50%;bottom:158px;transform:translateX(-50%);' +
      'padding:8px 16px;border-radius:10px;background:rgba(8,12,20,0.8);color:#eaf6ff;' +
      'font:600 14px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:0.04em;' +
      'text-align:center;white-space:nowrap;pointer-events:none;opacity:0;' +
      'transition:opacity 0.25s ease;z-index:40;border:1px solid rgba(120,220,255,0.35);' +
      'box-shadow:0 4px 18px rgba(0,0,0,0.45);';
    options.root.appendChild(this.overlay);

    // Dauerhafte Radio-Anzeige im Fahrzeug (Sender bzw. „Radio aus“).
    this.radioBadge = document.createElement('div');
    this.radioBadge.className = 'wg-audio-radio-badge';
    this.radioBadge.setAttribute('aria-live', 'off');
    this.radioBadge.style.cssText =
      'position:fixed;left:50%;bottom:122px;transform:translateX(-50%);' +
      'padding:4px 12px;border-radius:8px;background:rgba(8,12,20,0.66);color:#cfe8ff;' +
      'font:600 11px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:0.04em;' +
      'white-space:nowrap;pointer-events:none;display:none;z-index:39;' +
      'border:1px solid rgba(120,220,255,0.22);';
    options.root.appendChild(this.radioBadge);

    // Untertitel für Nachrichten-/Labersender (nur im Auto sichtbar).
    this.radioSubtitle = document.createElement('div');
    this.radioSubtitle.className = 'wg-audio-radio-subtitle';
    this.radioSubtitle.setAttribute('aria-live', 'polite');
    this.radioSubtitle.style.cssText =
      'position:fixed;left:50%;transform:translateX(-50%);bottom:158px;max-width:min(76vw,520px);' +
      'padding:7px 14px;border-radius:10px;background:rgba(8,12,20,0.82);color:#fff3d0;' +
      'font:600 13px/1.35 system-ui,-apple-system,Segoe UI,sans-serif;text-align:center;' +
      'pointer-events:none;display:none;z-index:40;border:1px solid rgba(255,210,120,0.4);' +
      'box-shadow:0 4px 18px rgba(0,0,0,0.45);';
    options.root.appendChild(this.radioSubtitle);

    // Touch-Hupe (nur im Fahrzeug auf Touch-Geräten sichtbar, oberhalb der Touch-Buttons).
    this.hornButton = document.createElement('button');
    this.hornButton.type = 'button';
    this.hornButton.className = 'wg-audio-horn-btn';
    this.hornButton.textContent = 'HUPE';
    this.hornButton.setAttribute('aria-label', 'Hupe');
    this.hornButton.style.cssText =
      'position:fixed;right:16px;bottom:246px;width:70px;height:50px;border-radius:14px;' +
      'display:none;align-items:center;justify-content:center;padding:0;' +
      'background:rgba(18,28,44,0.82);color:#eaf6ff;border:2px solid rgba(120,220,255,0.5);' +
      'font:700 12px/1 system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:0.05em;' +
      'touch-action:none;user-select:none;-webkit-user-select:none;z-index:41;cursor:pointer;';
    this.hornButton.addEventListener('pointerdown', this.onHornButtonDown);
    this.hornButton.addEventListener('pointerup', this.onHornButtonUp);
    this.hornButton.addEventListener('pointercancel', this.onHornButtonUp);
    this.hornButton.addEventListener('lostpointercapture', this.onHornButtonUp);
    this.hornButton.addEventListener('contextmenu', this.preventDefault);
    options.root.appendChild(this.hornButton);

    // Touch-Radio (nur im Fahrzeug auf Touch-Geräten, oberhalb der Hupe).
    this.radioButton = document.createElement('button');
    this.radioButton.type = 'button';
    this.radioButton.className = 'wg-audio-radio-btn';
    this.radioButton.textContent = 'RADIO';
    this.radioButton.setAttribute('aria-label', 'Radio-Sender wechseln');
    this.radioButton.style.cssText =
      'position:fixed;right:16px;bottom:302px;width:70px;height:50px;border-radius:14px;' +
      'display:none;align-items:center;justify-content:center;padding:0;' +
      'background:rgba(18,28,44,0.82);color:#eaf6ff;border:2px solid rgba(120,220,255,0.5);' +
      'font:700 12px/1 system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:0.05em;' +
      'touch-action:none;user-select:none;-webkit-user-select:none;z-index:41;cursor:pointer;';
    this.radioButton.addEventListener('pointerdown', this.onRadioButtonDown);
    this.radioButton.addEventListener('contextmenu', this.preventDefault);
    options.root.appendChild(this.radioButton);

    window.addEventListener('keydown', this.onKeyDown, { capture: true });
    window.addEventListener('pointerdown', this.onTouchDetected, { capture: true });
    window.addEventListener('touchstart', this.onTouchDetected, { capture: true, passive: true });
    window.addEventListener('keyup', this.onKeyUp, { capture: true });
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }

    this.unsubscribers.push(
      this.bus.on('onVehicleEnter', () => {
        this.sfx.playDoor(false);
        this.radio.setInVehicle(true);
        this.radio.setNearVehicle(false);
        // Im Auto läuft das Radio: ohne gewählten Sender startet Sender 1.
        if (this.radio.currentStationIndex < 0) {
          this.radio.setStation(0);
          this.notifyRadioState();
        }
        this.hornHeld = false;
        this.hornButtonHeld = false;
        this.stepTimer = 0;
        this.updateRadioBadge();
        this.showRadioToast();
      }),
      this.bus.on('onVehicleExit', () => {
        this.sfx.playDoor(true);
        this.radio.setInVehicle(false);
        this.radio.setNearVehicle(false);
        this.hornHeld = false;
        this.hornButtonHeld = false;
        this.horn.stop();
        this.stepTimer = 0;
        this.prevGrounded = true;
        this.updateRadioBadge();
      }),
      this.bus.on('onVehicleNitro', ({ active }) => {
        if (active) this.sfx.playNitroIgnite();
      }),
      this.bus.on('onWeaponFire', ({ weaponId, hit }) => {
        if (weaponId === 'fists') return;
        this.sfx.playShellDrop();
        if (hit) this.sfx.playHitMarker();
      }),
      this.bus.on('onPickup', ({ kind }) => {
        if (kind === 'cash') this.playCashSound();
        // Ammo-Pickups spielen ihren Pickup-Sound bereits selbst (AmmoPickups).
        else if (kind !== 'ammo') this.audio.playPickup();
      }),
      this.bus.on('onMissionUpdate', ({ status }) => {
        if (status === 'completed') this.sfx.playMissionSuccess();
        else if (status === 'failed') this.sfx.playMissionFail();
      }),
      this.bus.on('onPlayerStatsChange', ({ cash }) => {
        if (this.lastCash !== null && cash > this.lastCash + 0.5) this.playCashSound();
        this.lastCash = cash;
      }),
      this.bus.on('onPhoneCue', ({ kind }) => {
        if (kind === 'ring') this.sfx.playPhoneRing();
        else this.sfx.playPhoneVibrate();
      }),
      this.bus.on('onWeaponChange', ({ weaponId }) => {
        // Erster Stand beim Laden ist kein „Waffe ziehen“; jeder Wechsel danach schon.
        if (this.prevWeaponId !== null && this.prevWeaponId !== weaponId) {
          this.sfx.playWeaponDraw();
        }
        this.prevWeaponId = weaponId;
      }),
    );

    this.startPump();
  }

  /** Jeden Frame nach dem Spiel-Update aufrufen. */
  update(dt: number): void {
    if (this.disposed) return;
    const step = clamp(dt, 0, 0.1);
    const active = this.vehicles.manager.active;
    const inVehicle = active !== null;
    const controller = this.player.controller;
    const interior = this.isInteriorCheck?.() === true;

    // --- Grafikstufe bestimmt das Stimmenbudget (low = wenig Stimmen, ultra = voll).
    // Fällt auf die alte Mobile-Erkennung zurück, wenn (noch) kein Preset gelesen werden kann.
    const presetName = this.renderer.preset?.name ?? (this.lowQuality ? 'low' : 'high');
    const budget = voiceBudgetForPreset(presetName);
    const low = budget.lowQuality;
    const inTunnel = this.getInTunnel?.() === true;

    // --- Umgebung: Stadt, Wind (Tempo), Regen (renderer.rain), Meer/See in der Nähe
    // Im Gebäude/Tunnel: keine direkte Stadt-Ambience (drinnen ist es ruhig).
    const vehicleAlive = active !== null && !active.physics.destroyed;
    const speed = active ? Math.abs(active.physics.speed) : 0;
    const listenerX = vehicleAlive ? active.physics.x : controller.position.x;
    const listenerZ = vehicleAlive ? active.physics.z : controller.position.z;
    const listenerYaw = this.player.camera?.yaw ?? (vehicleAlive ? active.physics.heading : 0);
    const interiorId = this.getInteriorId?.() ?? null;
    const inSafehouse = this.getInSafehouse?.() === true;
    const soundInside = interior || inTunnel;
    const dayState = this.renderer.dayState;
    const nightFactor = clamp(dayState?.nightFactor ?? 0, 0, 1);
    const rain = soundInside ? 0 : this.renderer.rain.currentIntensity;
    const waterDistance = soundInside ? 999 : waterDistanceAt(listenerX, listenerZ);
    const lakeDistance = soundInside ? 999 : lakeDistanceAt(listenerX, listenerZ);
    this.ambient.setLowQuality(low);
    this.ambient.update(
      step,
      speed,
      rain,
      waterDistance,
      soundInside
        ? { nightFactor: 0, dayFactor: 0, lakeDistance: 999 }
        : { nightFactor, dayFactor: 1 - nightFactor, lakeDistance },
    );
    // Raumhall: Gebäude, Garagen und Tunnel dumpfer.
    const roomKind = inTunnel ? 'tunnel' : interior ? (interiorId ? 'interior' : 'garage') : 'outside';
    this.audio.setRoomDamping(roomDampingFor(roomKind));

    // --- Stadt-Sound überall: Ortsklänge, Stimmen, Positional-Audio, Hintergrundmusik
    const musicEnabled = this.getMusicEnabled?.() !== false;
    const hours = dayState?.timeHours ?? 12;
    this.city.setVoiceBudget(budget.oneShots);
    const plan = selectAmbientPlan({
      x: listenerX,
      z: listenerZ,
      hours,
      nightFactor,
      rain,
      interior: interiorId,
      inSafehouse,
      lowQuality: low,
      ambientLayers: budget.ambientLayers,
      musicEnabled,
    });
    const policeAudio = this.getPoliceAudio ? this.getPoliceAudio(listenerX, listenerZ) : null;
    this.city.update(
      step,
      {
        listenerX,
        listenerZ,
        listenerYaw,
        hours,
        nightFactor,
        rain,
        interiorId,
        inSafehouse,
        inVehicle: vehicleAlive,
        lowQuality: low,
        musicEnabled,
        inTunnel,
        activeVehicleSpeed: vehicleAlive ? Math.abs(active.physics.speed) : 0,
        activeFlatTireMask: vehicleAlive ? active.physics.tireMask : 0,
        trafficCars: this.trafficCarsRef,
        police: policeAudio,
      },
      plan,
    );
    this.bgm.update(step, !this.startMenuOpen && !this.pausedState, plan.music);

    // --- Motorsound: Schadensgrad und Fahrzeugklasse (eigene Motor-Aufnahmen je Klasse).
    if (active) {
      const maxHealth = Math.max(1, active.physics.spec.maxHealth);
      this.vehicles.vehicleAudio?.setDamage?.(active.physics.health / maxHealth);
      this.vehicles.vehicleAudio?.setVehicleClass?.(engineSoundClassForSpec(active.physics.spec));
    } else {
      this.vehicles.vehicleAudio?.setVehicleClass?.(null);
    }

    // --- Bremsen: starkes Verzögern spielt die Brems-Aufnahme (mit Cooldown).
    this.brakeCooldown = Math.max(0, this.brakeCooldown - step);
    if (vehicleAlive && step > 0) {
      const decel = (this.prevVehicleSpeed - speed) / step;
      if (decel > 10 && speed > 2 && this.brakeCooldown <= 0) {
        this.sfx.playBrake(clamp(decel / 22, 0.4, 1));
        this.brakeCooldown = 3.5;
      }
    }
    this.prevVehicleSpeed = speed;

    // --- Aufzug in der Lobby: Ankunft beim Hereinkommen, Tür beim Verlassen.
    if (interiorId !== this.prevInteriorId) {
      if (interiorId === 'lobby') this.sfx.playElevatorArrive();
      else if (this.prevInteriorId === 'lobby') this.sfx.playElevatorDoor();
      this.prevInteriorId = interiorId;
    }

    // --- Radio (Sequencer über AudioContext-Zeit) inkl. Menü/Pause/Fahndung
    this.syncRadioState();
    this.radio.update(step);

    // --- Hupe (Taste H im Fahrzeug oder Touch-Button)
    const hornWanted = inVehicle && (this.hornHeld || this.hornButtonHeld || this.input.isDown('horn'));
    if (hornWanted && !this.horn.isPlaying) {
      const spec = active.physics.spec;
      const tone = active.physics.tuning?.horn ?? 'standard';
      const kind: HornKind =
        tone === 'deep'
          ? 'truck'
          : tone === 'high'
            ? 'carHigh'
            : spec.id === 'terraHauler' || /truck|lkw|hauler/i.test(spec.name)
              ? 'truck'
              : 'car';
      this.horn.start(kind);
    } else if (!hornWanted && this.horn.isPlaying) {
      this.horn.stop();
    }

    // Touch-Hupe/-Radio nur im Fahrzeug zeigen, nie über Start-/Pausenmenüs.
    const showHornButton = inVehicle && this.touchDevice && !this.menuOverlayHidden;
    if (showHornButton !== this.hornButtonVisible) {
      this.hornButtonVisible = showHornButton;
      this.hornButton.style.display = showHornButton ? 'flex' : 'none';
    }
    if (showHornButton !== this.radioButtonVisible) {
      this.radioButtonVisible = showHornButton;
      this.radioButton.style.display = showHornButton ? 'flex' : 'none';
    }

    // --- Schritte, Sprung, Landung (nur zu Fuss)
    if (!inVehicle && !controller.dead) {
      const vx = controller.velocity.x;
      const vz = controller.velocity.z;
      const moveSpeed = Math.hypot(vx, vz);
      if (controller.grounded) {
        if (!this.prevGrounded && this.prevVy < -2.5) {
          this.sfx.playLand(clamp(-this.prevVy / 8, 0.25, 1));
        }
        if (moveSpeed > 0.6) {
          this.stepTimer -= step;
          if (this.stepTimer <= 0) {
            const surface: FootstepSurface = interior
              ? 'hard'
              : controller.inWater === true
                ? 'water'
                : surfaceAt(controller.position.x, controller.position.z);
            // Ducken ist leise, Sprinten etwas lauter.
            const stealthVolume = controller.crouching ? 0.3 : controller.sprinting ? 1.05 : 0.85;
            this.sfx.playFootstep(surface, clamp(0.55 + moveSpeed / 9, 0.5, 1.1) * stealthVolume);
            const stride = controller.crouching ? 1.5 : controller.sprinting ? 2.5 : 1.9;
            this.stepTimer = clamp(stride / moveSpeed, 0.24, 0.62);
          }
        } else if (this.stepTimer > 0.12) {
          this.stepTimer = 0.12;
        }
      } else {
        if (this.prevGrounded && controller.velocity.y > 2) this.sfx.playJump();
        this.stepTimer = 0;
      }
      // Eigene Sounds: Sprint, Ducken, Vaulten, Fallschirm, Medkit.
      if (controller.sprinting && !this.prevSprinting) this.sfx.playSprint();
      this.prevSprinting = controller.sprinting;
      if (controller.crouching !== this.prevCrouching) {
        this.sfx.playCrouch(controller.crouching);
        this.prevCrouching = controller.crouching;
      }
      if (controller.vaulting && !this.prevVaulting) this.sfx.playVault();
      this.prevVaulting = controller.vaulting;
      if (controller.parachuteDeployed && !this.prevParachute) this.sfx.playParachuteOpen();
      this.prevParachute = controller.parachuteDeployed;
      if (controller.parachuteLanded && !this.prevParachuteLanded) this.sfx.playParachuteLand();
      this.prevParachuteLanded = controller.parachuteLanded;
      if (this.prevMedkits !== null && controller.medkits < this.prevMedkits) {
        this.sfx.playMedkit();
      }
      this.prevMedkits = controller.medkits;
      this.prevGrounded = controller.grounded;
      this.prevVy = controller.velocity.y;

      // Nachlade-Klick (steigende Flanke) und leeres Magazin.
      const reloading = this.player.combat.isReloading;
      if (reloading && !this.prevReloading) this.sfx.playReloadClick();
      this.prevReloading = reloading;
      if (this.input.wasPressed('fire') && !reloading) {
        const hud = this.player.combat.getHudState();
        if (hud.magazine === 0 && hud.reserve > 0) this.sfx.playEmptyClick();
      }
    } else {
      this.stepTimer = 0;
      this.prevGrounded = controller.grounded;
      this.prevVy = controller.velocity.y;
      this.prevReloading = false;
      this.prevSprinting = false;
      this.prevCrouching = controller.crouching;
      this.prevVaulting = controller.vaulting;
      this.prevParachute = controller.parachuteDeployed;
      this.prevParachuteLanded = controller.parachuteLanded;
      this.prevMedkits = controller.medkits;
    }

    // --- Verkehrs-KI hupt (Honk-Zähler des TrafficSystem, alle 0,5 s geprüft)
    this.honkCooldown = Math.max(0, this.honkCooldown - step);
    this.honkPollTimer -= step;
    if (this.honkPollTimer <= 0) {
      this.honkPollTimer = 0.5;
      const honks = this.traffic.getDebugState().honks;
      if (honks > this.lastHonks) {
        this.lastHonks = honks;
        if (this.honkCooldown <= 0) {
          this.horn.playBlip('car', 0.5);
          this.honkCooldown = 0.7;
        }
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.pumpHandle !== null) {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(this.pumpHandle);
      }
      this.pumpHandle = null;
    }
    window.removeEventListener('keydown', this.onKeyDown, { capture: true });
    window.removeEventListener('keyup', this.onKeyUp, { capture: true });
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    window.removeEventListener('pointerdown', this.onTouchDetected, { capture: true });
    window.removeEventListener('touchstart', this.onTouchDetected, { capture: true });
    this.radioButton.removeEventListener('pointerdown', this.onRadioButtonDown);
    this.radioButton.removeEventListener('contextmenu', this.preventDefault);
    this.hornButton.removeEventListener('pointerdown', this.onHornButtonDown);
    this.hornButton.removeEventListener('pointerup', this.onHornButtonUp);
    this.hornButton.removeEventListener('pointercancel', this.onHornButtonUp);
    this.hornButton.removeEventListener('lostpointercapture', this.onHornButtonUp);
    this.hornButton.removeEventListener('contextmenu', this.preventDefault);
    if (this.overlayTimer !== null) {
      window.clearTimeout(this.overlayTimer);
      this.overlayTimer = null;
    }
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.horn.dispose();
    this.radio.dispose();
    this.ambient.dispose();
    this.city.dispose();
    this.bgm.dispose();
    this.sfx.dispose();
    this.overlay.remove();
    this.radioBadge.remove();
    this.radioSubtitle.remove();
    this.hornButton.remove();
    this.radioButton.remove();
  }

  // ------------------------------------------------------------ Radio-/Menü-Zustand

  /** Hält Radio-Modus (Fahrzeug/Nähe/Pause/Menü) und Motor-Stille synchron, auch wenn der Loop pausiert. */
  private syncRadioState(): void {
    const active = this.vehicles.manager.active;
    const inVehicle = active !== null;
    // Beim Aussteigen geht das Radio aus (kein Leise-Weiterlaufen am Auto).
    const near = false;
    let startMenu = false;
    let paused = false;
    if (this.getUiMode) {
      try {
        const mode = this.getUiMode();
        startMenu = mode.startMenu;
        paused = mode.paused;
      } catch {
        // UI noch nicht bereit: normal weiterspielen.
      }
    }
    const presetName = this.renderer.preset?.name ?? (this.lowQuality ? 'low' : 'high');
    const low = voiceBudgetForPreset(presetName).lowQuality;
    this.startMenuOpen = startMenu;
    this.pausedState = paused;
    this.radio.setLowQuality(low);
    this.ambient.setLowQuality(low);
    // Stadt-Ambience und Hintergrundmusik in Menü/Pause weich absenken.
    this.city.setDucked(startMenu || paused);
    this.bgm.setSuspended(startMenu || paused);
    const wanted = Math.max(0, Math.min(5, Math.round(this.getWantedLevel?.() ?? 0)));
    this.radio.setWantedLevel(wanted);
    this.radio.setWeatherKind(this.renderer.weather?.state?.kind ?? 'clear');
    const festivalHeadline = this.getFestivalHeadline?.() ?? '';
    if (festivalHeadline !== this.festivalHeadlineSignal) {
      this.festivalHeadlineSignal = festivalHeadline;
      this.radio.setFestivalHeadline(festivalHeadline);
    }
    this.radio.setInVehicle(inVehicle);
    this.radio.setNearVehicle(near);
    this.radio.setPaused(paused);
    const radioAudible = this.radio.currentStationIndex >= 0 && !this.radio.isMuted && inVehicle;
    this.radio.setMenuMode(startMenu || (paused && !radioAudible));
    // Radio-Einblendung, Badge und Touch-Radio/Hupe nicht über Start-/Pausen-Menüs legen.
    this.setMenuOverlayHidden(startMenu || paused);

    if (paused && !this.pausedEngineSilenced) {
      this.pausedEngineSilenced = true;
      this.vehicles.vehicleAudio?.silenceEngine();
    } else if (!paused) {
      this.pausedEngineSilenced = false;
    }
  }

  /** Blendet Radio-Overlay/Badge (und Touch-Radio/Hupe) in Menüs aus; beim Zurück ins Spiel wieder normal. */
  private setMenuOverlayHidden(hidden: boolean): void {
    if (hidden === this.menuOverlayHidden) return;
    this.menuOverlayHidden = hidden;
    if (hidden) {
      this.overlay.style.display = 'none';
      this.overlay.style.opacity = '0';
      if (this.overlayTimer !== null) {
        window.clearTimeout(this.overlayTimer);
        this.overlayTimer = null;
      }
      this.radioBadge.style.display = 'none';
      this.radioSubtitle.style.display = 'none';
      this.lastSubtitleText = '';
      this.hornButton.style.display = 'none';
      this.radioButton.style.display = 'none';
      this.hornButtonVisible = false;
      this.radioButtonVisible = false;
    } else {
      this.overlay.style.display = 'block';
      this.updateRadioBadge();
    }
  }

  /** Eigener rAF-Pump für die Radio-/Menü-Planung, damit Musik auch im Menü/Pause läuft. */
  private startPump(): void {
    if (this.pumpHandle !== null) return;
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
    const tick = (): void => {
      if (this.disposed) return;
      this.syncRadioState();
      this.radio.update(0);
      if (this.vehicles.manager.active !== null && !this.menuOverlayHidden) this.updateRadioBadge();
      this.pumpHandle = window.requestAnimationFrame(tick);
    };
    this.pumpHandle = window.requestAnimationFrame(tick);
  }

  private readonly onVisibilityChange = (): void => {
    if (this.disposed) return;
    if (typeof document !== 'undefined' && document.hidden) {
      this.audio.suspend();
    } else {
      this.audio.resume();
    }
  };

  private playCashSound(): void {
    const now = Date.now();
    if (now - this.lastCashSoundAt < 220) return;
    this.lastCashSoundAt = now;
    this.sfx.playCash();
  }

  private readonly onTouchDetected = (event: Event): void => {
    if (event.type === 'pointerdown' && (event as PointerEvent).pointerType !== 'touch') return;
    this.touchDevice = true;
  };

  private readonly onRadioButtonDown = (event: PointerEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    this.cycleRadio();
  };

  // ------------------------------------------------------------ Eingabe

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.disposed || !this.input.isEnabled) return;
    const code = event.code;
    if (code === 'KeyM') {
      // M nur im Auto abfangen (Radio/Master stumm). Zu Fuss ist M das Medkit
      // (InputManager-Aktion 'heal') und darf nicht hier verschluckt werden.
      if (this.vehicles.manager.active === null) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) this.toggleGlobalMute();
      return;
    }
    if (this.vehicles.manager.active === null) return;
    if (code === 'KeyH') {
      // Im Fahrzeug ist H die Hupe (nicht die Tutorial-Hilfe).
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) this.hornHeld = true;
    } else if (code === 'KeyR') {
      // Im Fahrzeug schaltet R den Radiosender weiter (nicht Nachladen).
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) this.cycleRadio();
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'KeyH') this.hornHeld = false;
  };

  private readonly onHornButtonDown = (event: PointerEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    // Linke Bildschirmhälfte gehört der Lenkung – dort nie hupen.
    if (event.pointerType === 'touch' && event.clientX < (typeof window !== 'undefined' ? window.innerWidth : 0) * 0.45) {
      return;
    }
    try {
      this.hornButton.setPointerCapture(event.pointerId);
    } catch {
      // Pointer-Capture ist optional.
    }
    if (this.hornTouchTimer !== null) window.clearTimeout(this.hornTouchTimer);
    this.hornTouchPointer = event.pointerId;
    // Kurz halten (110 ms): ein Streiftouch beim Lenken hupt nicht.
    this.hornTouchTimer = window.setTimeout(() => {
      this.hornTouchTimer = null;
      if (this.hornTouchPointer !== event.pointerId) return;
      this.hornButtonHeld = true;
      this.hornButton.style.background = 'rgba(60,140,200,0.9)';
    }, 110);
  };

  private readonly onHornButtonUp = (event: PointerEvent): void => {
    event.preventDefault();
    if (this.hornTouchTimer !== null) {
      window.clearTimeout(this.hornTouchTimer);
      this.hornTouchTimer = null;
    }
    this.hornTouchPointer = null;
    this.hornButtonHeld = false;
    this.hornButton.style.background = 'rgba(18,28,44,0.82)';
  };

  private readonly preventDefault = (event: Event): void => {
    event.preventDefault();
  };

  private cycleRadio(): void {
    this.radio.cycleStation();
    this.showRadioToast();
    this.updateRadioBadge();
    this.notifyRadioState();
  }

  private notifyRadioState(): void {
    this.onRadioStateChange?.({
      stationIndex: this.radio.currentStationIndex,
      muted: this.radio.isMuted,
    });
  }

  /** Handy-App „Radio“: aktueller Sender und Stumm-Zustand. */
  getRadioStateForPhone(): { stationIndex: number; muted: boolean } {
    return { stationIndex: this.radio.currentStationIndex, muted: this.radio.isMuted };
  }

  /** Handy-App „Radio“: Sender direkt wählen (-1 = aus, 0..2 = Sender). */
  setRadioStationForPhone(index: number): { stationIndex: number; muted: boolean } {
    this.radio.setStation(index);
    this.showRadioToast();
    this.updateRadioBadge();
    this.notifyRadioState();
    return this.getRadioStateForPhone();
  }

  /** Handy-App „Radio“: Radio stumm oder an schalten. */
  setRadioMutedForPhone(muted: boolean): { stationIndex: number; muted: boolean } {
    this.radio.setMuted(muted);
    this.showRadioToast();
    this.updateRadioBadge();
    this.notifyRadioState();
    return this.getRadioStateForPhone();
  }

  /** M: gesamten Ton stumm/an (Master-Gain der AudioEngine). */
  private toggleGlobalMute(): void {
    const nextMuted = !this.audio.isMuted;
    this.audio.setMuted(nextMuted);
    this.updateRadioBadge();
    this.flashOverlay(nextMuted ? 'Ton stumm' : 'Ton an');
  }

  /** Kurze Einblendung oben (Radio-Overlay wird wiederverwendet). */
  private flashOverlay(text: string): void {
    this.overlay.textContent = text;
    if (this.menuOverlayHidden) {
      this.overlay.style.opacity = '0';
      return;
    }
    this.overlay.style.opacity = '1';
    if (this.overlayTimer !== null) window.clearTimeout(this.overlayTimer);
    this.overlayTimer = window.setTimeout(() => {
      this.overlay.style.opacity = '0';
      this.overlayTimer = null;
    }, 1400);
  }

  private radioBadgeText(): string {
    if (this.audio.isMuted) return 'Ton stumm · M';
    const index = this.radio.currentStationIndex;
    const station = RADIO_STATIONS[index];
    if (!station) return 'Radio aus · R = Sender';
    if (this.radio.isMuted) return `Radio stumm · ${station.name}`;
    const title = this.radio.currentTrackTitle;
    return title ? `Radio · ${station.name} · ${title}` : `Radio · ${station.name}`;
  }

  private updateRadioBadge(): void {
    const inVehicle = this.vehicles.manager.active !== null;
    const show = inVehicle && !this.menuOverlayHidden;
    const text = this.radioBadgeText();
    if (text !== this.lastBadgeText) {
      this.lastBadgeText = text;
      this.radioBadge.textContent = text;
    }
    this.radioBadge.style.display = show ? 'block' : 'none';
    this.radioBadge.style.bottom = this.touchDevice ? '260px' : '122px';
    // Untertitel des Nachrichtensenders (nur wenn hörbar und vorhanden).
    const subtitle =
      show && !this.audio.isMuted && !this.radio.isMuted ? (this.radio.currentSubtitle ?? '') : '';
    if (subtitle !== this.lastSubtitleText) {
      this.lastSubtitleText = subtitle;
      this.radioSubtitle.textContent = subtitle;
    }
    this.radioSubtitle.style.display = subtitle ? 'block' : 'none';
    this.radioSubtitle.style.bottom = this.touchDevice ? '358px' : '158px';
  }

  private showRadioToast(): void {
    const index = this.radio.currentStationIndex;
    const station = RADIO_STATIONS[index];
    let text: string;
    if (!station) text = 'Radio aus · R = Sender wechseln';
    else if (this.radio.isMuted) text = `Radio stumm · ${station.name}`;
    else {
      const title = this.radio.currentTrackTitle;
      text = `Radio · ${station.name} – ${title ?? station.tagline}`;
    }
    this.overlay.textContent = text;
    if (this.menuOverlayHidden) {
      // Im Start-/Pausenmenü bleibt die Einblendung unsichtbar.
      this.overlay.style.opacity = '0';
      return;
    }
    this.overlay.style.opacity = '1';
    if (this.overlayTimer !== null) window.clearTimeout(this.overlayTimer);
    this.overlayTimer = window.setTimeout(() => {
      this.overlay.style.opacity = '0';
      this.overlayTimer = null;
    }, 2000);
  }
}
