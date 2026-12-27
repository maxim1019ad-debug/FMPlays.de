import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { getHoverboardById } from '../data/catalog';
import {
  DEFAULT_TRAINING_CONFIG,
  getMapById,
  getMagnetRadius,
  getModeById,
  getPowerUpDuration,
  normalizeTrainingConfig,
  type GameModeId,
  type MapId,
  type TrainingBoostKind,
  type TrainingConfig,
  type UpgradeLevels,
} from '../data/maps';
import {
  selectVisibleGhostPeers,
  type EmoteSymbol,
  type PodiumEntry,
  type RemotePlayerState,
} from '../utils/multiplayerProtocol';
import {
  DEFAULT_KEYBINDINGS,
  getEffectiveCameraAndFog,
  getGraphicsTierConfig,
  type GraphicsQuality,
  type KeyBindings,
  type ViewDistanceTier,
} from '../utils/portalLogic';
import {
  type CharacterRigBones,
  RUNNER_ASSET_CONFIG,
  RunnerAssetLoader,
} from './assetRegistry';
import {
  attachGraffitiDecal,
  attachTrainHeadlights,
  createCitySidePropsAndLandmarks,
  createCurvedTrackBedGroup,
  createEmoteSprite,
  createFmCoinGroup,
  createFriendNameSprite,
  createHighBarrierGroup,
  createHoverboardMesh,
  createIceCrownMesh,
  createIceRailMesh,
  createJetpackAttachment,
  createLaunchBarrierGroup,
  createLowBarrierGroup,
  createPowerUpMesh,
  createRampMesh,
  createRunnerRig,
  createShockwaveRingMesh,
  createSprayCanMesh,
  createSubwayTrainGroup,
  createSunlitSkyDome,
  createWinnerPodiumGroup,
  getSkinVisualTheme,
  updateSkyDomeColors,
  type CurvedSideProp,
  type RunnerRig,
} from './proceduralModels';
import {
  BASE_RUN_SPEED,
  COIN_SCORE_BONUS,
  COYOTE_DURATION,
  DEFAULT_LIVE_EVENTS,
  DEFAULT_TRACK_CURVE_STRENGTH,
  HOVERBOARD_COOLDOWN_DURATION,
  ICE_BOOST_DURATION,
  LAUNCH_BARRIER_VELOCITY,
  RAMP_DEPTH,
  SLIDE_DURATION,
  SPEED_RUSH_BASE_SPEED,
  TRAIN_DEPTH,
  TRAIN_TOP_Y,
  VAULT_BARRIER_VELOCITY,
  checkCoinPickup,
  checkPowerUpPickup,
  computeSupportHeight,
  createInitialRunnerState,
  createSeededRng,
  evaluateObstacleHit,
  filterClearedCoins,
  filterClearedObstacles,
  generateTrackWave,
  getTrackCurveAngle,
  getTrackCurveOffsetX,
  isPlayerActivelySliding,
  laneToX,
  stepObstacleZ,
  stepRunnerPhysics,
  triggerJump,
  triggerSlide,
  tryShiftLaneWithStumble,
  type CoinSpec,
  type LaneIndex,
  type LiveEventsConfig,
  type ObstacleKind,
  type ObstacleSpec,
  type PowerUpSpec,
  type RunnerPhysicsState,
  type TrainDensity,
} from './runnerRules';
import { RunnerSoundFx } from './soundFx';

export type GamePhase = 'title' | 'playing' | 'paused' | 'spectating' | 'gameover';

export interface RunnerHudSnapshot {
  phase: GamePhase;
  score: number;
  distance: number;
  runTimeSec: number;
  coinsCollected: number;
  fmDropsEarned: number;
  keysCollected: number;
  keysOwned: number;
  revivesUsedInRun: number;
  speedKmh: number;
  maxSpeedKmh: number;
  mapId: MapId;
  modeId: GameModeId;
  mapLoaded: boolean;
  mapError: string | null;
  hoverboardActive: boolean;
  hoverboardTimer: number;
  hoverboardMaxTimer: number;
  hoverboardCooldownTimer: number;
  hoverboardCooldownMax: number;
  hoverboardsOwned: number;
  reviveShieldActive: boolean;
  iceBoostTimer: number;
  jetpackTimer: number;
  jetpackVariant: 'none' | 'short' | 'long';
  jetpackMaxTimer: number;
  magnetTimer: number;
  magnetMaxTimer: number;
  sneakersTimer: number;
  sneakersMaxTimer: number;
  multiplierTimer: number;
  multiplierMaxTimer: number;
  stumbleActive: boolean;
  guardClose: boolean;
  staggerCountdownSec: number;
  turboActive: boolean;
  blizzardActive: boolean;
  statusBanner: string | null;
  gameOverReason: string;
  coinMistakes: number;
  coinsDodged: number;
  cleanStreak: number;
  bestCleanStreak: number;
  roofRolls: number;
  iceRailHits: number;
  hoverboardUses: number;
  mysteryBoxes: number;
  spectatingTargetName: string | null;
  trainingGodMode: boolean;
  liveX: number;
  liveY: number;
  liveLane: number;
}

export interface EngineRunConfig {
  mapId: MapId;
  modeId: GameModeId;
  upgradeLevels: UpgradeLevels;
  boardId?: string;
  seed?: number;
  graphicsQuality?: GraphicsQuality;
  viewDistance?: ViewDistanceTier;
  sensitivity?: number;
  audioEnabled?: boolean;
  snowParticlesEnabled?: boolean;
  winterMusicEnabled?: boolean;
  speedLimit?: number | null;
  keybindings?: KeyBindings;
  curveStrength?: number;
  liveEvents?: LiveEventsConfig;
  trainDensity?: TrainDensity;
  spawnRateMultiplier?: number;
  baseSpeed?: number;
  spawnDelaySec?: number;
  spawnLane?: LaneIndex;
  hasIceCrown?: boolean;
  trainingConfig?: TrainingConfig;
}

export interface SubwayRunnerCallbacks {
  onHudUpdate: (snapshot: RunnerHudSnapshot) => void;
  onGameOver: (snapshot: RunnerHudSnapshot) => void;
  onConsumeHoverboard: () => boolean;
  onCollectKey: () => void;
  onConsumeKey: (cost: number) => boolean;
  onEmote?: (emote: EmoteSymbol) => void;
}

interface ActiveObstacleEntry {
  spec: ObstacleSpec;
  mesh: THREE.Object3D;
  poolKey: string;
  mixer?: THREE.AnimationMixer;
}

interface ActiveCoinEntry {
  spec: CoinSpec;
  mesh: THREE.Object3D;
  phaseOffset: number;
  isDanger: boolean;
}

interface ActivePowerUpEntry {
  spec: PowerUpSpec;
  mesh: THREE.Object3D;
  phaseOffset: number;
}

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: THREE.Color;
}

interface SnowFlakeSlot {
  x: number;
  y: number;
  z: number;
  vy: number;
  vx: number;
  phase: number;
}

interface RemotePeerVisual {
  id: string;
  name: string;
  skinId: string;
  rig: RunnerRig;
  label: THREE.Sprite;
  crown: THREE.Group;
  emoteSprite: THREE.Sprite | null;
  emoteUntilMs: number;
  lastEmoteAt: number;
  targetX: number;
  targetY: number;
  targetDistance: number;
  alive: boolean;
  stumble: boolean;
  hasIceCrown: boolean;
}

const TRACK_TILE_LEN = 240;
const SNOW_FLAKE_COUNT = 220;

export class SubwayRunnerEngine {
  private container: HTMLElement;
  private callbacks: SubwayRunnerCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private skyMesh: THREE.Mesh;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private pmremGenerator?: THREE.PMREMGenerator;
  private envRT?: THREE.WebGLRenderTarget;
  private assetLoader: RunnerAssetLoader;
  private sound = new RunnerSoundFx();
  private isSoftwareGl = false;
  private lastFrameRenderMs = 0;

  private phase: GamePhase = 'title';
  private menuOpen = false;
  private physics: RunnerPhysicsState = createInitialRunnerState();
  private activeSkinId: string;
  private activeBoardId: string;
  private mapId: MapId;
  private modeId: GameModeId;
  private upgradeLevels: UpgradeLevels;
  private runRng: () => number = Math.random;

  private runnerRig: RunnerRig;
  private localIceCrown: THREE.Group;
  private localEmoteSprite: THREE.Sprite | null = null;
  private localEmoteUntilMs = 0;
  private customSkinModel: THREE.Group | null = null;
  private customRigBones: CharacterRigBones | null = null;
  private sprayCanMesh: THREE.Group;
  private jetpackAttachMesh: THREE.Group;

  private guardGroup: THREE.Group;
  private guardRigFallback: RunnerRig;
  private guardModel: THREE.Group | null = null;
  private titleGraffitiTrain: THREE.Group | null = null;
  private podiumGroup: THREE.Group | null = null;

  private customTrainTemplate: THREE.Group | null = null;
  private customTrainDepth = TRAIN_DEPTH;
  private customLowBarrierTemplate: THREE.Group | null = null;

  private hoverboardMesh: THREE.Group;
  private shockwaveRing: THREE.Group;
  private shockwaveTimer = 0;
  private hoverboardActive = false;
  private hoverboardTimer = 0;
  private hoverboardMaxTimer = 20;
  private hoverboardsOwned = 5;
  private keysOwned = 5;
  private revivesUsedInRun = 0;
  private hasIceCrown = false;

  private graphicsQuality: GraphicsQuality = 'high';
  private viewDistance: ViewDistanceTier = 'far';
  private snowParticlesEnabled = true;
  private winterMusicEnabled = true;
  private speedLimit: number | null = null;
  private keybindings: KeyBindings = { ...DEFAULT_KEYBINDINGS };
  private curveStrength = DEFAULT_TRACK_CURVE_STRENGTH;
  private liveEvents: LiveEventsConfig = { ...DEFAULT_LIVE_EVENTS };
  private trainDensity: TrainDensity = 'high';
  private spawnRateMultiplier = 1.0;
  private baseSpeed = BASE_RUN_SPEED;
  private staggerCountdownSec = 0;
  private trainingConfig: TrainingConfig = { ...DEFAULT_TRAINING_CONFIG };

  private magnetMaxTimer = 0;
  private sneakersMaxTimer = 0;
  private multiplierMaxTimer = 0;

  private sidePropsGroup = new THREE.Group();
  private sideProps: CurvedSideProp[] = [];
  private corridorLoopLength = TRACK_TILE_LEN;
  private mapBackdrop: THREE.Group | null = null;
  private mapLoaded = true;
  private mapError: string | null = null;

  private fallbackTrackGroup: THREE.Group | null = null;
  private ballastColorTex!: THREE.CanvasTexture;
  private ballastBumpTex!: THREE.CanvasTexture;
  private updateSleepersFn: ((scrollOffsetZ: number) => void) | null = null;
  private trackScrollOffset = 0;
  private sunOffset = new THREE.Vector3(16, 28, 18);
  private cameraRoll = 0;

  private obstacles: ActiveObstacleEntry[] = [];
  private coins: ActiveCoinEntry[] = [];
  private powerUps: ActivePowerUpEntry[] = [];

  // Object pools to keep frame-times rock solid (60 FPS on weak laptops)
  private coinPoolStandard: THREE.Object3D[] = [];
  private coinPoolDanger: THREE.Object3D[] = [];
  private obstaclePool = new Map<string, THREE.Object3D[]>();

  private latestRemotePeers: RemotePlayerState[] = [];
  private selfPeerId: string | null = null;
  private remotePeers = new Map<string, RemotePeerVisual>();
  private spectatingTargetId: string | null = null;
  private spectatingTargetName: string | null = null;

  private nextSpawnZ = -48;
  private nextEntityId = 1;
  private coinStreak = 0;
  private runTime = 0;
  private activePlayTimeSec = 0;
  private maxSpeedKmh = 58;
  private fmDropsEarned = 0;
  private roofRolls = 0;
  private iceRailHits = 0;
  private hoverboardUses = 0;
  private mysteryBoxes = 0;
  private countedCurrentSlideOnRoof = false;
  private lastIceRailHitId = -1;

  private blizzardUntilMs = 0;
  private lastHudPush = 0;
  private shakeTrauma = 0;
  private squashY = 1;
  private wasGrounded = true;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;
  private gameOverReason = 'Kollision auf der Strecke';
  private whistlePlayedForStumble = false;

  private particleCount = 220;
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  private snowMesh: THREE.InstancedMesh;
  private snowFlakes: SnowFlakeSlot[] = [];

  private scratchMatrix = new THREE.Matrix4();
  private scratchPos = new THREE.Vector3();
  private scratchScale = new THREE.Vector3();
  private scratchQuat = new THREE.Quaternion();
  private scratchColor = new THREE.Color();

  private rafId = 0;
  private softwareTimeoutId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private resizeObserver: ResizeObserver;

  private touchStartId: number | null = null;
  private touchStartX: number | null = null;
  private touchStartY: number | null = null;
  private lastTapTimeMs = 0;
  private swipeSensitivity = 2.5;

  constructor(
    container: HTMLElement,
    initialSkinId: string,
    initialHoverboards: number,
    initialKeys: number,
    initialConfig: EngineRunConfig,
    callbacks: SubwayRunnerCallbacks,
  ) {
    this.container = container;
    this.activeSkinId = initialSkinId;
    this.activeBoardId = initialConfig.boardId ?? 'standard-board';
    this.hoverboardsOwned = Math.max(0, initialHoverboards);
    this.keysOwned = Math.max(0, initialKeys);
    this.mapId = initialConfig.mapId;
    this.modeId = initialConfig.modeId;
    this.upgradeLevels = { ...initialConfig.upgradeLevels };
    this.graphicsQuality = initialConfig.graphicsQuality ?? 'high';
    this.viewDistance = initialConfig.viewDistance ?? 'far';
    this.snowParticlesEnabled =
      initialConfig.snowParticlesEnabled ?? getGraphicsTierConfig(this.graphicsQuality).snowParticlesEnabled;
    this.winterMusicEnabled = initialConfig.winterMusicEnabled ?? true;
    this.swipeSensitivity = initialConfig.sensitivity ?? 2.5;
    this.speedLimit = initialConfig.speedLimit ?? null;
    this.keybindings = initialConfig.keybindings
      ? { ...initialConfig.keybindings }
      : { ...DEFAULT_KEYBINDINGS };
    this.curveStrength = initialConfig.curveStrength ?? DEFAULT_TRACK_CURVE_STRENGTH;
    this.liveEvents = initialConfig.liveEvents
      ? { ...initialConfig.liveEvents }
      : { ...DEFAULT_LIVE_EVENTS };
    this.trainDensity = initialConfig.trainDensity ?? 'high';
    this.spawnRateMultiplier = initialConfig.spawnRateMultiplier ?? 1.0;
    this.baseSpeed =
      initialConfig.baseSpeed ??
      (this.modeId === 'speed-rush' ? SPEED_RUSH_BASE_SPEED : BASE_RUN_SPEED);
    this.trainingConfig = normalizeTrainingConfig(
      initialConfig.trainingConfig ?? DEFAULT_TRAINING_CONFIG,
    );
    this.hasIceCrown = Boolean(initialConfig.hasIceCrown);
    this.callbacks = callbacks;

    if (initialConfig.audioEnabled === false) {
      this.sound.setMuted(true);
    }
    this.sound.setWinterMusicEnabled(this.winterMusicEnabled);

    const probeCanvas = document.createElement('canvas');
    const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    let rendererStr = '';
    if (probeGl) {
      rendererStr += String(probeGl.getParameter(probeGl.RENDERER) || '');
      const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        rendererStr += ' ' + String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      }
    }
    this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Subzero/i.test(
      rendererStr,
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && getGraphicsTierConfig(this.graphicsQuality).antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const mapSpec = getMapById(this.mapId);
    const camFog = getEffectiveCameraAndFog(this.graphicsQuality, this.viewDistance);
    this.scene.background = new THREE.Color(mapSpec.fogHex);
    this.scene.fog = new THREE.FogExp2(
      mapSpec.fogHex,
      mapSpec.fogDensity * camFog.fogScale * (this.isSoftwareGl ? 1.1 : 1.0),
    );

    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.2, camFog.farPlane);
    this.camera.position.set(0, 4.4, 8.2);
    this.camera.lookAt(0, 1.4, -10);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.72;
    this.pmremGenerator.dispose();
    this.pmremGenerator = undefined;

    this.setupLights();
    this.skyMesh = createSunlitSkyDome();
    const initSun = mapSpec.sunPosition ?? [16, 28, 18];
    const initTier = getGraphicsTierConfig(this.graphicsQuality);
    updateSkyDomeColors(
      this.skyMesh,
      mapSpec.skyTopHex,
      mapSpec.skyMidHex,
      mapSpec.skyHorizonHex,
      mapSpec.fogHex,
      initSun,
      !this.isSoftwareGl && initTier.auroraEnabled && this.mapId === 'winter-wonderland' ? 1.0 : 0,
    );
    this.skyMesh.position.copy(this.camera.position);
    this.scene.add(this.skyMesh);
    this.scene.add(this.sidePropsGroup);

    // Runner Rig + Ice Crown + Spray Can + Hoverboard + Shockwave Ring + Jetpack
    this.runnerRig = createRunnerRig(this.activeSkinId);
    this.runnerRig.root.scale.setScalar(1.18);
    if (this.isSoftwareGl) {
      this.capSoftwareMetalness(this.runnerRig.root);
    }
    this.scene.add(this.runnerRig.root);

    this.localIceCrown = createIceCrownMesh();
    this.localIceCrown.visible = this.hasIceCrown;
    this.runnerRig.root.add(this.localIceCrown);

    this.hoverboardMesh = createHoverboardMesh(this.activeBoardId);
    this.hoverboardMesh.visible = false;
    this.runnerRig.root.add(this.hoverboardMesh);

    this.shockwaveRing = createShockwaveRingMesh();
    this.shockwaveRing.visible = false;
    this.scene.add(this.shockwaveRing);

    this.sprayCanMesh = createSprayCanMesh();
    this.sprayCanMesh.position.set(0.36, 1.18, -0.32);
    this.sprayCanMesh.rotation.x = -0.65;
    this.runnerRig.bodyPivot.add(this.sprayCanMesh);

    this.jetpackAttachMesh = createJetpackAttachment();
    this.jetpackAttachMesh.visible = false;
    this.runnerRig.bodyPivot.add(this.jetpackAttachMesh);

    // Bodyguard + Dog Chaser Group
    this.guardGroup = new THREE.Group();
    this.guardRigFallback = createRunnerRig('metro-guard');
    this.guardRigFallback.root.scale.setScalar(1.22);
    this.guardGroup.add(this.guardRigFallback.root);
    this.guardGroup.position.set(0.65, 0, 2.2);
    this.scene.add(this.guardGroup);

    this.buildTitleGraffitiTrain();

    // Particle Pool (Instanced)
    const pGeo = new THREE.OctahedronGeometry(0.1, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.particleCount);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 0.35,
        x: 0,
        y: -99,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        color: new THREE.Color(0xfbbf24),
      });
      this.scratchMatrix.makeTranslation(0, -99, 0);
      this.particleMesh.setMatrixAt(i, this.scratchMatrix);
      this.particleMesh.setColorAt(i, this.scratchColor.setHex(0xfbbf24));
    }
    this.scene.add(this.particleMesh);

    // 3D Snowfall Instanced Pool (disabled cleanly on Low/Medium quality or when user toggles snow off)
    const sGeo = new THREE.OctahedronGeometry(0.065, 0);
    const sMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.88 });
    this.snowMesh = new THREE.InstancedMesh(sGeo, sMat, SNOW_FLAKE_COUNT);
    this.snowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.snowMesh.frustumCulled = false;
    for (let i = 0; i < SNOW_FLAKE_COUNT; i++) {
      const fl: SnowFlakeSlot = {
        x: (Math.random() - 0.5) * 28,
        y: Math.random() * 14,
        z: 6 - Math.random() * 52,
        vy: 2.2 + Math.random() * 2.4,
        vx: (Math.random() - 0.5) * 1.1,
        phase: Math.random() * Math.PI * 2,
      };
      this.snowFlakes.push(fl);
      this.scratchMatrix.makeTranslation(fl.x, fl.y, fl.z);
      this.snowMesh.setMatrixAt(i, this.scratchMatrix);
    }
    this.scene.add(this.snowMesh);

    this.applyGraphicsTierToRenderer();

    const maxAniso = this.isSoftwareGl ? 1 : this.renderer.capabilities.getMaxAnisotropy();
    this.assetLoader = new RunnerAssetLoader(Math.min(8, maxAniso));

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.addEventListener('touchstart', this.handleTouchStart, {
      passive: true,
    });
    this.renderer.domElement.addEventListener('touchend', this.handleTouchEnd, {
      passive: true,
    });
    this.renderer.domElement.addEventListener('touchcancel', this.handleTouchCancel, {
      passive: true,
    });
    this.renderer.domElement.addEventListener('dblclick', this.handleDoubleClick);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.rebuildActiveMapEnvironment();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    void this.loadConfiguredAssets();

    this.lastTimeMs = performance.now();
    this.pushHud(true);
    this.scheduleNextFrame();
  }

  private getEffectiveAnisotropy(): number {
    if (this.isSoftwareGl) return 1;
    const hwMax = Math.max(1, this.renderer.capabilities.getMaxAnisotropy());
    return Math.min(getGraphicsTierConfig(this.graphicsQuality).maxAnisotropy, hwMax);
  }

  private setupLights(): void {
    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f362c, 1.25);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfffbe8, 2.4);
    this.keyLight.position.set(18, 32, 16);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 115;
    this.keyLight.shadow.camera.left = -16;
    this.keyLight.shadow.camera.right = 16;
    this.keyLight.shadow.camera.top = 24;
    this.keyLight.shadow.camera.bottom = -46;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.024;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.72);
    this.fillLight.position.set(-18, 12, 14);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xfde68a, 0.65);
    this.rimLight.position.set(-14, 18, -30);
    this.scene.add(this.rimLight);
  }

  private applyGraphicsTierToRenderer(): void {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const tier = getGraphicsTierConfig(this.graphicsQuality);
    const targetRatio = this.isSoftwareGl ? 0.75 : Math.min(dpr, tier.maxPixelRatio);
    this.renderer.setPixelRatio(targetRatio);
    // V1.3 Licht- & Farbstimmung pro Grafikstufe
    this.renderer.toneMappingExposure = 0.92 + tier.environmentIntensity * 0.12;
    if (this.scene) {
      this.scene.environmentIntensity = tier.environmentIntensity;
    }
    if (this.keyLight) this.keyLight.intensity = 2.15 + tier.environmentIntensity * 0.55;
    if (this.hemiLight) this.hemiLight.intensity = 1.1 + tier.environmentIntensity * 0.3;

    const shadowsOn = !this.isSoftwareGl && tier.shadowsEnabled;
    this.renderer.shadowMap.enabled = shadowsOn;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;

    if (this.keyLight) {
      this.keyLight.castShadow = shadowsOn;
      if (shadowsOn) {
        const sizeChanged = this.keyLight.shadow.mapSize.x !== tier.shadowMapSize;
        this.keyLight.shadow.mapSize.set(tier.shadowMapSize, tier.shadowMapSize);
        this.keyLight.shadow.radius = tier.shadowRadius;
        if (sizeChanged && this.keyLight.shadow.map) {
          this.keyLight.shadow.map.dispose();
          this.keyLight.shadow.map = null;
        }
      }
    }

    if (this.fillLight && this.rimLight) {
      this.fillLight.visible = tier.extraLightsEnabled;
      this.rimLight.visible = tier.extraLightsEnabled;
    }

    if (this.particleMesh) {
      const particlesOn = !this.isSoftwareGl && tier.particlesEnabled;
      this.particleMesh.visible = particlesOn;
      if (!particlesOn) {
        for (let i = 0; i < this.particleCount; i++) {
          this.particles[i].active = false;
          this.scratchMatrix.makeTranslation(0, -99, 0);
          this.particleMesh.setMatrixAt(i, this.scratchMatrix);
        }
        this.particleMesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (this.snowMesh) {
      const activeFlakes =
        !this.isSoftwareGl && tier.snowParticlesEnabled
          ? Math.min(SNOW_FLAKE_COUNT, Math.max(0, Math.round(SNOW_FLAKE_COUNT * tier.snowFlakeRatio)))
          : 0;
      this.snowMesh.count = activeFlakes;
    }

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height);
  }

  private enableShadowsOnObject(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.frustumCulled = false;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const isTransparentOverlay =
        mat instanceof THREE.Material && mat.transparent && mat.depthWrite === false;
      if (!isTransparentOverlay) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
  }

  private placeOnCurve(mesh: THREE.Object3D, laneX: number, y: number, z: number, extraYaw = 0): void {
    const cx = getTrackCurveOffsetX(z, this.curveStrength);
    const ang = getTrackCurveAngle(z, this.curveStrength);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    mesh.position.set(cx + laneX * cosA, y, z - laneX * sinA);
    mesh.rotation.y = ang + extraYaw;
  }

  private buildTitleGraffitiTrain(): void {
    if (this.titleGraffitiTrain) {
      this.scene.remove(this.titleGraffitiTrain);
    }
    const isWinter = this.mapId === 'winter-wonderland';
    const car =
      !isWinter && this.customTrainTemplate
        ? cloneSkeleton(this.customTrainTemplate)
        : createSubwayTrainGroup(1, this.getEffectiveAnisotropy(), isWinter);
    const root = new THREE.Group();
    root.add(car);
    attachGraffitiDecal(root);
    this.enableShadowsOnObject(root);
    this.placeOnCurve(root, -2.25, 0, -2.1);
    if (this.isSoftwareGl) {
      this.capSoftwareMetalness(root);
    }
    this.titleGraffitiTrain = root;
    this.scene.add(root);
  }

  private async loadConfiguredAssets(): Promise<void> {
    const skinConfig = RUNNER_ASSET_CONFIG.skins[this.activeSkinId];
    const [trainRes, lowRes, skinG, guardG] = await Promise.all([
      this.assetLoader.loadOptionalFittedSlot(RUNNER_ASSET_CONFIG.trains.standard, {
        targetHeight: TRAIN_TOP_Y,
        rotateY: Math.PI,
      }),
      this.assetLoader.loadOptionalFittedSlot(RUNNER_ASSET_CONFIG.obstacles.lowBarrier, {
        targetHeight: 1.08,
      }),
      skinConfig ? this.assetLoader.loadCharacterNode(skinConfig, 1.78, Math.PI, true) : Promise.resolve(null),
      this.assetLoader.loadCharacterNode(RUNNER_ASSET_CONFIG.guardSlot, 1.62, Math.PI, true),
    ]);

    if (this.disposed) return;

    this.mapLoaded = true;
    this.mapError = null;

    if (trainRes) {
      this.enableShadowsOnObject(trainRes.group);
      this.customTrainTemplate = trainRes.group;
      this.customTrainDepth = Math.max(4.8, trainRes.size.z);
      this.buildTitleGraffitiTrain();
    }
    if (lowRes) {
      lowRes.group.scale.x *= 1.32;
      this.enableShadowsOnObject(lowRes.group);
      this.customLowBarrierTemplate = lowRes.group;
    }
    if (skinG) {
      this.attachCustomSkin(skinG);
    }
    if (guardG) {
      this.attachGuardModel(guardG);
    }

    this.pushHud(true);
  }

  private attachGuardModel(guardModel: THREE.Group): void {
    if (this.guardModel) {
      this.guardGroup.remove(this.guardModel);
    }
    this.enableShadowsOnObject(guardModel);
    if (this.isSoftwareGl) {
      this.capSoftwareMetalness(guardModel);
    }
    this.guardModel = guardModel;
    this.guardRigFallback.root.visible = false;
    this.guardGroup.add(guardModel);
  }

  private rebuildActiveMapEnvironment(): void {
    if (this.fallbackTrackGroup) {
      this.scene.remove(this.fallbackTrackGroup);
      this.fallbackTrackGroup = null;
    }
    while (this.sidePropsGroup.children.length > 0) {
      this.sidePropsGroup.remove(this.sidePropsGroup.children[0]);
    }
    this.sideProps = [];
    if (this.mapBackdrop) {
      this.scene.remove(this.mapBackdrop);
      this.mapBackdrop = null;
    }

    const mapSpec = getMapById(this.mapId);
    const night = this.liveEvents.nightMode;
    const tier = getGraphicsTierConfig(this.graphicsQuality);

    const topHex = night ? 0x050816 : mapSpec.skyTopHex;
    const midHex = night ? 0x1e1b4b : mapSpec.skyMidHex;
    const horizonHex = night ? 0x4c1d95 : mapSpec.skyHorizonHex;
    const fogHex = night ? 0x161233 : mapSpec.fogHex;
    const trackTintHex = mapSpec.trackTintHex;
    const sunPos = mapSpec.sunPosition ?? [16, 28, 18];
    this.sunOffset.set(sunPos[0], sunPos[1], sunPos[2]);

    const camFog = getEffectiveCameraAndFog(this.graphicsQuality, this.viewDistance);
    this.camera.far = camFog.farPlane;
    this.camera.updateProjectionMatrix();

    const auroraStrength =
      !this.isSoftwareGl && tier.auroraEnabled && (this.mapId === 'winter-wonderland' || night)
        ? this.mapId === 'winter-wonderland'
          ? 1.0
          : 0.45
        : 0;
    updateSkyDomeColors(this.skyMesh, topHex, midHex, horizonHex, fogHex, sunPos, auroraStrength);
    this.scene.background = new THREE.Color(fogHex);
    this.scene.fog = new THREE.FogExp2(
      fogHex,
      mapSpec.fogDensity * camFog.fogScale * (this.isSoftwareGl ? 1.1 : 1.0),
    );
    this.hemiLight.color.setHex(night ? 0x6366f1 : mapSpec.hemiSkyHex);
    this.hemiLight.groundColor.setHex(night ? 0x0f172a : mapSpec.hemiGroundHex);
    this.hemiLight.intensity = night ? 0.78 : 0.96;
    this.keyLight.color.setHex(night ? 0xa5b4fc : mapSpec.sunColorHex);
    this.keyLight.intensity = night ? 1.4 : 2.15;
    this.keyLight.position.copy(this.sunOffset);
    this.keyLight.target.position.set(0, 0, -14);
    this.fillLight.color.setHex(night ? 0x4f46e5 : 0x93c5fd);
    this.fillLight.intensity = 0.58;
    this.rimLight.color.setHex(night ? 0x38bdf8 : mapSpec.skyHorizonHex);
    this.rimLight.intensity = night ? 0.88 : 0.58;
    const baseEnvIntensity = night ? 0.48 : 0.78;
    this.scene.environmentIntensity = tier.reflectionsEnabled
      ? baseEnvIntensity * tier.environmentIntensity
      : 0.22;

    const maxAniso = this.getEffectiveAnisotropy();
    const bedBundle = createCurvedTrackBedGroup(
      this.curveStrength,
      trackTintHex,
      mapSpec.wallColorHex,
      night ? 0x111827 : mapSpec.hemiGroundHex,
      maxAniso,
    );
    this.fallbackTrackGroup = bedBundle.group;
    this.ballastColorTex = bedBundle.ballastColorTex;
    this.ballastBumpTex = bedBundle.ballastBumpTex;
    this.updateSleepersFn = bedBundle.updateSleepers;
    this.trackScrollOffset = 0;
    this.scene.add(this.fallbackTrackGroup);

    const lowPerf = this.isSoftwareGl || this.graphicsQuality === 'low';
    const cityCorridor = createCitySidePropsAndLandmarks(
      this.mapId,
      mapSpec.buildingPalette,
      this.curveStrength,
      lowPerf,
      night,
      maxAniso,
    );
    this.sideProps = cityCorridor.props;
    this.corridorLoopLength = cityCorridor.loopLength;
    for (const p of this.sideProps) {
      this.placeOnCurve(p.mesh, p.baseX, p.baseY, p.z, p.yawOffset);
      this.sidePropsGroup.add(p.mesh);
    }

    this.mapBackdrop = cityCorridor.backdrop;
    const auroraOn = !this.isSoftwareGl && tier.auroraEnabled;
    this.mapBackdrop.traverse((obj) => {
      if (obj.name === 'aurora_ribbon') {
        obj.visible = auroraOn;
      }
    });
    this.scene.add(this.mapBackdrop);
    this.buildTitleGraffitiTrain();
    this.obstaclePool.clear();
    this.mapLoaded = true;
    this.mapError = null;
  }

  private capSoftwareMetalness(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) {
        if (mat instanceof THREE.MeshPhysicalMaterial) {
          mat.clearcoat = 0;
        }
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.metalness = Math.min(mat.metalness, 0.25);
          mat.roughness = Math.max(mat.roughness, 0.32);
        }
      }
    });
  }

  private setProceduralLimbsVisible(visible: boolean): void {
    this.runnerRig.torso.visible = visible;
    this.runnerRig.leftLeg.visible = visible;
    this.runnerRig.rightLeg.visible = visible;
  }

  private attachCustomSkin(skinModel: THREE.Group): void {
    if (this.customSkinModel) {
      this.runnerRig.bodyPivot.remove(this.customSkinModel);
    }
    this.enableShadowsOnObject(skinModel);
    if (this.isSoftwareGl) {
      this.capSoftwareMetalness(skinModel);
    }
    this.customSkinModel = skinModel;
    this.customRigBones = (skinModel.userData.rigBones as CharacterRigBones | undefined) ?? null;
    this.setProceduralLimbsVisible(false);
    this.runnerRig.bodyPivot.add(skinModel);
  }

  async setSkin(skinId: string): Promise<void> {
    this.activeSkinId = skinId;
    this.runnerRig.applyTheme(skinId);

    const customConfig = RUNNER_ASSET_CONFIG.skins[skinId];
    if (customConfig) {
      const loaded = await this.assetLoader.loadCharacterNode(customConfig, 1.78, Math.PI, true);
      if (!this.disposed && loaded && this.activeSkinId === skinId) {
        this.attachCustomSkin(loaded);
        return;
      }
    }

    if (this.customSkinModel) {
      this.runnerRig.bodyPivot.remove(this.customSkinModel);
      this.customSkinModel = null;
    }
    this.customRigBones = null;
    this.setProceduralLimbsVisible(true);
  }

  setHoverboard(boardId: string): void {
    if (boardId === this.activeBoardId) return;
    this.activeBoardId = boardId;
    const wasVisible = this.hoverboardMesh.visible;
    this.runnerRig.root.remove(this.hoverboardMesh);
    this.hoverboardMesh = createHoverboardMesh(boardId);
    this.hoverboardMesh.visible = wasVisible;
    this.runnerRig.root.add(this.hoverboardMesh);
  }

  setHasIceCrown(hasCrown: boolean): void {
    this.hasIceCrown = hasCrown;
    this.localIceCrown.visible = hasCrown;
  }

  triggerLocalEmote(emote: EmoteSymbol): void {
    if (this.localEmoteSprite) {
      this.runnerRig.root.remove(this.localEmoteSprite);
      this.localEmoteSprite = null;
    }
    this.localEmoteSprite = createEmoteSprite(emote);
    this.runnerRig.root.add(this.localEmoteSprite);
    this.localEmoteUntilMs = performance.now() + 2200;
    this.sound.playEmote();
    this.callbacks.onEmote?.(emote);
  }

  triggerBlizzard(untilMs: number, triggeredBy = 'Streamer'): void {
    this.blizzardUntilMs = Math.max(this.blizzardUntilMs, untilMs);
    this.setBanner(`Schneesturm-Event von ${triggeredBy}! +Mystery-Drop!`, 2.8);
    this.spawnBurst(this.physics.x, this.physics.y + 2.5, -4, 0xbae6fd, 22);
    this.pushHud(true);
  }

  showWinnerPodium(entries: PodiumEntry[]): void {
    if (this.podiumGroup) {
      this.scene.remove(this.podiumGroup);
      this.podiumGroup = null;
    }
    if (entries.length === 0) return;
    this.podiumGroup = createWinnerPodiumGroup(
      entries.map((e) => ({ rank: e.rank, name: e.name, skinId: e.skinId })),
    );
    this.podiumGroup.position.set(0, 0, -4.5);
    this.scene.add(this.podiumGroup);
    this.phase = 'gameover';
    this.pushHud(true);
  }

  enterSpectatorMode(): void {
    if (this.modeId !== 'last-runner') return;
    this.phase = 'spectating';
    this.cycleSpectatorTarget(true);
    this.setBanner('Zuschauer-Modus aktiv · Beobachte die letzten Runner!', 2.5);
    this.pushHud(true);
  }

  cycleSpectatorTarget(preferFirst = false): void {
    const alivePeers = this.latestRemotePeers.filter(
      (p) => p.alive && (!this.selfPeerId || p.id !== this.selfPeerId),
    );
    if (alivePeers.length === 0) {
      this.spectatingTargetId = null;
      this.spectatingTargetName = null;
      return;
    }
    if (preferFirst || !this.spectatingTargetId) {
      alivePeers.sort((a, b) => b.distance - a.distance);
      this.spectatingTargetId = alivePeers[0].id;
      this.spectatingTargetName = alivePeers[0].name;
    } else {
      const idx = alivePeers.findIndex((p) => p.id === this.spectatingTargetId);
      const next = alivePeers[(idx + 1) % alivePeers.length];
      this.spectatingTargetId = next.id;
      this.spectatingTargetName = next.name;
    }
    this.pushHud(true);
  }

  setRunConfig(config: Partial<EngineRunConfig>): void {
    let envNeedsRebuild = false;
    if (config.mapId && config.mapId !== this.mapId) {
      this.mapId = config.mapId;
      envNeedsRebuild = true;
    }
    if (config.modeId) {
      this.modeId = config.modeId;
    }
    if (config.boardId) {
      this.setHoverboard(config.boardId);
    }
    if (config.hasIceCrown !== undefined) {
      this.setHasIceCrown(config.hasIceCrown);
    }
    if (config.upgradeLevels) {
      this.upgradeLevels = { ...config.upgradeLevels };
    }
    if (config.graphicsQuality && config.graphicsQuality !== this.graphicsQuality) {
      this.graphicsQuality = config.graphicsQuality;
      this.applyGraphicsTierToRenderer();
      envNeedsRebuild = true;
    }
    if (config.viewDistance && config.viewDistance !== this.viewDistance) {
      this.viewDistance = config.viewDistance;
      envNeedsRebuild = true;
    }
    if (config.snowParticlesEnabled !== undefined) {
      this.snowParticlesEnabled = config.snowParticlesEnabled;
    }
    if (config.winterMusicEnabled !== undefined) {
      this.winterMusicEnabled = config.winterMusicEnabled;
      this.sound.setWinterMusicEnabled(config.winterMusicEnabled);
    }
    if (config.sensitivity !== undefined) {
      this.setSensitivity(config.sensitivity);
    }
    if (config.audioEnabled !== undefined) {
      this.sound.setMuted(!config.audioEnabled);
    }
    if (config.speedLimit !== undefined) {
      this.speedLimit = config.speedLimit;
    }
    if (config.keybindings) {
      this.keybindings = { ...config.keybindings };
    }
    if (config.curveStrength !== undefined && config.curveStrength !== this.curveStrength) {
      this.curveStrength = config.curveStrength;
      envNeedsRebuild = true;
    }
    if (config.liveEvents) {
      if (config.liveEvents.nightMode !== this.liveEvents.nightMode) {
        envNeedsRebuild = true;
      }
      this.liveEvents = { ...config.liveEvents };
    }
    if (config.trainDensity !== undefined) {
      this.trainDensity = config.trainDensity;
    }
    if (config.spawnRateMultiplier !== undefined) {
      this.spawnRateMultiplier = config.spawnRateMultiplier;
    }
    if (config.baseSpeed !== undefined) {
      this.baseSpeed = config.baseSpeed;
    }
    if (config.trainingConfig) {
      const prev = this.trainingConfig;
      const next = normalizeTrainingConfig(config.trainingConfig);
      const spawnLayoutChanged =
        prev.obstaclesEnabled !== next.obstaclesEnabled ||
        prev.coinsEnabled !== next.coinsEnabled ||
        prev.powerUpsEnabled !== next.powerUpsEnabled;
      this.trainingConfig = next;
      if (
        spawnLayoutChanged &&
        this.modeId === 'training' &&
        (this.phase === 'playing' || this.phase === 'paused')
      ) {
        this.clearWorldEntities();
        this.nextSpawnZ = -42;
        for (let i = 0; i < 4; i++) {
          this.spawnNextWave();
        }
      }
    }

    if (envNeedsRebuild) {
      this.rebuildActiveMapEnvironment();
    }
    this.pushHud(true);
  }

  private isTrainingMode(): boolean {
    return this.modeId === 'training';
  }

  private isGodModeActive(): boolean {
    return this.modeId === 'training' && this.trainingConfig.godMode;
  }

  /** Kostenlose Test-Boosts im Training-Modus (verbrauchen keine Vorräte). */
  applyTrainingBoost(kind: TrainingBoostKind): void {
    if ((this.phase !== 'playing' && this.phase !== 'paused') || !this.isTrainingMode()) return;
    const applyOne = (boost: Exclude<TrainingBoostKind, 'all'>): void => {
      const dur = getPowerUpDuration(
        boost === 'hoverboard'
          ? 'hoverboard'
          : boost === 'ice-boost'
            ? 'sneakers'
            : boost,
        this.upgradeLevels,
      );
      switch (boost) {
        case 'hoverboard': {
          this.hoverboardActive = true;
          this.hoverboardTimer = dur;
          this.hoverboardMaxTimer = dur;
          this.hoverboardMesh.visible = true;
          this.physics = { ...this.physics, hoverboardCooldownTimer: 0 };
          const boardSpec = getHoverboardById(this.activeBoardId);
          this.spawnBurst(this.physics.x, this.physics.y + 0.2, 0, boardSpec.trailHex, 16);
          this.setBanner(`${boardSpec.name} aktiv! (Training)`, 1.8);
          break;
        }
        case 'jetpack-short':
        case 'jetpack-long': {
          const isLong = boost === 'jetpack-long';
          this.physics = {
            ...this.physics,
            jetpackTimer: dur,
            jetpackVariant: isLong ? 'long' : 'short',
            jetpackMaxTimer: dur,
            grounded: false,
          };
          this.setBanner(isLong ? `XL-Jetpack (${Math.round(dur)}s)!` : `Jetpack (${Math.round(dur)}s)!`, 1.6);
          break;
        }
        case 'magnet':
          this.magnetMaxTimer = dur;
          this.physics = { ...this.physics, magnetTimer: dur };
          this.setBanner(`Münz-Magnet (${Math.round(dur)}s)!`, 1.6);
          break;
        case 'sneakers':
          this.sneakersMaxTimer = dur;
          this.physics = { ...this.physics, sneakersTimer: dur };
          this.setBanner(`Super-Sneakers (${Math.round(dur)}s)!`, 1.6);
          break;
        case 'multiplier':
          this.multiplierMaxTimer = dur;
          this.physics = { ...this.physics, multiplierTimer: dur };
          this.setBanner(`2x Multiplikator (${Math.round(dur)}s)!`, 1.6);
          break;
        case 'ice-boost':
          this.physics = { ...this.physics, iceBoostTimer: ICE_BOOST_DURATION };
          this.setBanner('Eis-Boost aktiv! (Training)', 1.6);
          break;
      }
    };

    if (kind === 'all') {
      (['hoverboard', 'jetpack-long', 'magnet', 'sneakers', 'multiplier', 'ice-boost'] as const).forEach(
        applyOne,
      );
    } else {
      applyOne(kind);
    }
    this.sound.unlock();
    this.sound.playPowerUp();
    this.spawnBurst(this.physics.x, this.physics.y + 0.8, 0, 0xfbbf24, 14, 1.1, 1.2);
    this.pushHud(true);
  }

  /** Sofortiger Respawn in der Training-Sandbox (ohne Rewards/Keys). */
  respawnTraining(): void {
    if (!this.isTrainingMode()) return;
    this.beforeRespawn();
  }

  private beforeRespawn(): void {
    this.startRun();
  }

  setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  setSensitivity(val: number): void {
    this.swipeSensitivity = Math.max(0.5, Math.min(5, val));
  }

  getSensitivity(): number {
    return this.swipeSensitivity;
  }

  updateRemotePlayers(peers: RemotePlayerState[], selfId: string | null): void {
    this.latestRemotePeers = peers;
    this.selfPeerId = selfId;

    // Ghost-Culling: render ONLY the closest 8 alive runners in 3D so 100+/1000 player lobbies stay 60 FPS!
    const visiblePeers = selectVisibleGhostPeers(peers, selfId, this.physics.distance, 8);
    const visibleIds = new Set<string>();

    for (const peer of visiblePeers) {
      visibleIds.add(peer.id);
      let visual = this.remotePeers.get(peer.id);
      if (!visual) {
        const rig = createRunnerRig(peer.skinId);
        rig.root.scale.setScalar(1.06);
        // Semi-transparent ghost rendering
        rig.root.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
            obj.material = obj.material.clone();
            obj.material.transparent = true;
            obj.material.opacity = 0.72;
          }
        });
        const label = createFriendNameSprite(peer.name);
        rig.root.add(label);
        const crown = createIceCrownMesh();
        crown.visible = Boolean(peer.hasIceCrown);
        rig.root.add(crown);
        this.scene.add(rig.root);

        visual = {
          id: peer.id,
          name: peer.name,
          skinId: peer.skinId,
          rig,
          label,
          crown,
          emoteSprite: null,
          emoteUntilMs: 0,
          lastEmoteAt: 0,
          targetX: peer.x,
          targetY: peer.y,
          targetDistance: peer.distance,
          alive: peer.alive,
          stumble: peer.stumble,
          hasIceCrown: Boolean(peer.hasIceCrown),
        };
        this.remotePeers.set(peer.id, visual);
      } else if (visual.skinId !== peer.skinId) {
        visual.skinId = peer.skinId;
        visual.rig.applyTheme(peer.skinId);
      }

      visual.targetX = peer.x;
      visual.targetY = peer.y;
      visual.targetDistance = peer.distance;
      visual.alive = peer.alive;
      visual.stumble = peer.stumble;
      visual.hasIceCrown = Boolean(peer.hasIceCrown);
      visual.crown.visible = visual.hasIceCrown;

      if (peer.emote && peer.emoteAt && peer.emoteAt > visual.lastEmoteAt) {
        visual.lastEmoteAt = peer.emoteAt;
        if (visual.emoteSprite) {
          visual.rig.root.remove(visual.emoteSprite);
        }
        visual.emoteSprite = createEmoteSprite(peer.emote);
        visual.rig.root.add(visual.emoteSprite);
        visual.emoteUntilMs = performance.now() + 2200;
      }
    }

    for (const [id, visual] of this.remotePeers.entries()) {
      if (!visibleIds.has(id)) {
        this.scene.remove(visual.rig.root);
        this.remotePeers.delete(id);
      }
    }
  }

  syncInventory(hoverboardsOwned: number, keysOwned: number): void {
    this.hoverboardsOwned = Math.max(0, hoverboardsOwned);
    this.keysOwned = Math.max(0, keysOwned);
    this.pushHud(true);
  }

  activateHoverboard(): void {
    if (this.phase !== 'playing') return;
    if (this.hoverboardActive || this.hoverboardTimer > 0) return;
    if (this.physics.hoverboardCooldownTimer > 0) {
      this.setBanner(
        `Hoverboard lädt noch (${this.physics.hoverboardCooldownTimer.toFixed(1)}s)!`,
        1.1,
      );
      return;
    }
    if (this.hoverboardsOwned <= 0) return;
    const consumed = this.callbacks.onConsumeHoverboard();
    if (!consumed) return;

    this.hoverboardsOwned = Math.max(0, this.hoverboardsOwned - 1);
    this.hoverboardUses += 1;
    const dur = getPowerUpDuration('hoverboard', this.upgradeLevels);
    this.hoverboardActive = true;
    this.hoverboardTimer = dur;
    this.hoverboardMaxTimer = dur;
    this.hoverboardMesh.visible = true;
    const boardSpec = getHoverboardById(this.activeBoardId);
    this.sound.playPowerUp();
    this.spawnBurst(this.physics.x, this.physics.y + 0.2, 0, boardSpec.trailHex, 16);
    this.setBanner(`${boardSpec.name} aktiv! Surfe & schütze vor Crash!`, 2.0);
    this.pushHud(true);
  }

  private releaseCoinToPool(entry: ActiveCoinEntry): void {
    entry.mesh.visible = false;
    this.scene.remove(entry.mesh);
    const pool = entry.isDanger ? this.coinPoolDanger : this.coinPoolStandard;
    if (pool.length < 180) {
      pool.push(entry.mesh);
    }
  }

  private acquireCoinMesh(isDanger: boolean): THREE.Object3D {
    const pool = isDanger ? this.coinPoolDanger : this.coinPoolStandard;
    const reused = pool.pop();
    if (reused) {
      reused.visible = true;
      return reused;
    }
    const mesh = createFmCoinGroup(isDanger);
    if (this.isSoftwareGl) this.capSoftwareMetalness(mesh);
    return mesh;
  }

  private releaseObstacleToPool(entry: ActiveObstacleEntry): void {
    entry.mixer?.stopAllAction();
    entry.mesh.visible = false;
    this.scene.remove(entry.mesh);
    const bucket = this.obstaclePool.get(entry.poolKey) ?? [];
    if (bucket.length < 36) {
      bucket.push(entry.mesh);
      this.obstaclePool.set(entry.poolKey, bucket);
    }
  }

  private clearSafetyZone(minZ: number, maxZ: number, clearCoinsToo: boolean): void {
    const specs = this.obstacles.map((o) => o.spec);
    const { removedIds } = filterClearedObstacles(specs, minZ, maxZ);
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const entry = this.obstacles[i];
      if (removedIds.has(entry.spec.id)) {
        this.releaseObstacleToPool(entry);
        this.obstacles.splice(i, 1);
      }
    }

    if (clearCoinsToo) {
      const coinSpecs = this.coins.map((c) => c.spec);
      const { removedIds: removedCoinIds } = filterClearedCoins(coinSpecs, -34, 12);
      for (let i = this.coins.length - 1; i >= 0; i--) {
        const cEntry = this.coins[i];
        if (removedCoinIds.has(cEntry.spec.id)) {
          this.releaseCoinToPool(cEntry);
          this.coins.splice(i, 1);
        }
      }
    }
  }

  reviveWithKey(keyCost: number): boolean {
    if (this.phase !== 'gameover') return false;
    if (!getModeById(this.modeId).allowRevives) return false;
    if (!this.callbacks.onConsumeKey(keyCost)) return false;

    this.keysOwned = Math.max(0, this.keysOwned - keyCost);
    this.revivesUsedInRun += 1;
    this.clearSafetyZone(-54, 16, false);

    this.physics = {
      ...this.physics,
      y: 0,
      vy: 0,
      grounded: true,
      slideTimer: 0,
      jumpBufferTimer: 0,
      stumbleTimer: 0,
      stumbleGraceTimer: 0,
      reviveShieldTimer: 2.4,
      guardDistance: 6.8,
      speed: Math.max(15.5, this.physics.speed * 0.9),
    };
    this.hoverboardActive = false;
    this.hoverboardTimer = 0;
    this.hoverboardMesh.visible = false;
    this.whistlePlayedForStumble = false;

    this.sound.unlock();
    this.sound.playPowerUp();
    this.sound.setMusicPlaying(true);
    this.spawnBurst(this.physics.x, 1.0, 0, 0x38bdf8, 28);
    this.setBanner(`Mit ${keyCost} Schlüssel gerettet! Freie Bahn!`, 2.2);
    this.phase = 'playing';
    this.lastTimeMs = performance.now();
    this.renderer.domElement.focus();
    this.pushHud(true);
    return true;
  }

  startRun(overrideConfig?: EngineRunConfig): void {
    if (overrideConfig) {
      this.setRunConfig(overrideConfig);
    }
    this.sound.unlock();
    this.sound.playWhistle();
    this.sound.setMusicPlaying(true);
    this.clearWorldEntities();

    if (this.podiumGroup) {
      this.scene.remove(this.podiumGroup);
      this.podiumGroup = null;
    }

    for (const peer of this.remotePeers.values()) {
      peer.targetDistance = 0;
      peer.targetY = 0;
      peer.alive = true;
      peer.stumble = false;
      peer.rig.root.position.set(peer.targetX, 0, 0);
    }

    this.runRng = overrideConfig?.seed ? createSeededRng(overrideConfig.seed) : Math.random;
    const startSpeed =
      this.modeId === 'training'
        ? this.trainingConfig.speed
        : this.modeId === 'speed-rush'
          ? SPEED_RUSH_BASE_SPEED
          : this.baseSpeed;
    const startLane: LaneIndex = overrideConfig?.spawnLane ?? 0;
    this.physics = createInitialRunnerState(startSpeed, true, startLane);

    this.staggerCountdownSec = Math.max(0, overrideConfig?.spawnDelaySec ?? 0);
    if (this.staggerCountdownSec > 0) {
      this.physics = {
        ...this.physics,
        reviveShieldTimer: 3.4,
      };
    }

    this.hoverboardActive = false;
    this.hoverboardTimer = 0;
    this.shockwaveTimer = 0;
    this.shockwaveRing.visible = false;
    this.magnetMaxTimer = 0;
    this.sneakersMaxTimer = 0;
    this.multiplierMaxTimer = 0;
    this.revivesUsedInRun = 0;
    this.hoverboardMesh.visible = false;
    this.jetpackAttachMesh.visible = false;
    this.sprayCanMesh.visible = true;

    this.nextSpawnZ = -48;
    this.nextEntityId = 1;
    this.coinStreak = 0;
    this.runTime = 0;
    this.activePlayTimeSec = 0;
    this.maxSpeedKmh = Math.round(startSpeed * 3.6);
    this.fmDropsEarned = 0;
    this.roofRolls = 0;
    this.iceRailHits = 0;
    this.hoverboardUses = 0;
    this.mysteryBoxes = 0;
    this.countedCurrentSlideOnRoof = false;
    this.lastIceRailHitId = -1;
    this.spectatingTargetId = null;
    this.spectatingTargetName = null;

    this.shakeTrauma = 0;
    this.squashY = 1;
    this.wasGrounded = true;
    this.whistlePlayedForStumble = false;
    this.gameOverReason = 'Kollision auf der Strecke';
    this.setBanner(
      this.staggerCountdownSec > 0
        ? `Multiplayer Start-Schutz (${this.staggerCountdownSec.toFixed(1)}s)`
        : this.modeId === 'training'
          ? this.trainingConfig.godMode
            ? 'Training-Sandbox · God-Mode aktiv (unverwundbar)!'
            : 'Training-Sandbox · Alles frei einstellbar im FM-Menü!'
          : this.modeId === 'no-coin'
            ? 'No-Coin-Modus · Keine Münze berühren (0 Revives)!'
            : this.modeId === 'speed-rush'
              ? 'Speed-Rush · Vollgas von Sekunde 1!'
              : this.modeId === 'last-runner'
                ? 'Last Runner Standing · Bleib am längsten am Leben!'
                : 'Graffiti-Alarm! Renn vor dem Bodyguard weg!',
      2.4,
    );
    this.phase = 'playing';

    if (this.titleGraffitiTrain) {
      this.titleGraffitiTrain.visible = true;
      this.placeOnCurve(this.titleGraffitiTrain, -2.25, 0, -2.1);
    }

    for (let i = 0; i < 4; i++) {
      this.spawnNextWave();
    }

    this.renderer.domElement.focus();
    this.pushHud(true);
  }

  setMenuOpen(open: boolean): void {
    this.menuOpen = open;
  }

  pauseRun(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.sound.setMusicPlaying(false);
    this.pushHud(true);
  }

  resumeRun(): void {
    if (this.phase !== 'paused') return;
    this.sound.unlock();
    this.sound.setMusicPlaying(true);
    this.lastTimeMs = performance.now();
    this.phase = 'playing';
    this.renderer.domElement.focus();
    this.pushHud(true);
  }

  returnToTitle(): void {
    this.clearWorldEntities();
    if (this.podiumGroup) {
      this.scene.remove(this.podiumGroup);
      this.podiumGroup = null;
    }
    this.sound.setMusicPlaying(false);
    this.physics = createInitialRunnerState(this.baseSpeed, false);
    this.hoverboardActive = false;
    this.hoverboardTimer = 0;
    this.staggerCountdownSec = 0;
    this.revivesUsedInRun = 0;
    this.hoverboardMesh.visible = false;
    this.jetpackAttachMesh.visible = false;
    this.shockwaveRing.visible = false;
    this.sprayCanMesh.visible = true;
    this.statusBanner = null;
    if (this.titleGraffitiTrain) {
      this.titleGraffitiTrain.visible = true;
      this.placeOnCurve(this.titleGraffitiTrain, -2.25, 0, -2.1);
    }
    this.phase = 'title';
    this.pushHud(true);
  }

  getSnapshot(): RunnerHudSnapshot {
    const effectiveJetpackMul =
      this.physics.jetpackTimer > 0
        ? this.physics.jetpackVariant === 'long'
          ? 1.42
          : 1.32
        : 1;
    const iceAdd = this.physics.iceBoostTimer > 0 ? 5.8 : 0;
    const speedKmh = Math.round((this.physics.speed * effectiveJetpackMul + iceAdd) * 3.6);
    if (speedKmh > this.maxSpeedKmh) {
      this.maxSpeedKmh = speedKmh;
    }
    return {
      phase: this.phase,
      score: Math.round(this.physics.score),
      distance: Math.round(this.physics.distance),
      runTimeSec: Number(this.activePlayTimeSec.toFixed(2)),
      coinsCollected: this.physics.coinsCollected,
      fmDropsEarned: this.fmDropsEarned,
      keysCollected: this.physics.keysCollected,
      keysOwned: this.keysOwned,
      revivesUsedInRun: this.revivesUsedInRun,
      speedKmh,
      maxSpeedKmh: this.maxSpeedKmh,
      mapId: this.mapId,
      modeId: this.modeId,
      mapLoaded: this.mapLoaded,
      mapError: this.mapError,
      hoverboardActive: this.hoverboardActive,
      hoverboardTimer: Math.ceil(this.hoverboardTimer),
      hoverboardMaxTimer: this.hoverboardMaxTimer,
      hoverboardCooldownTimer: Number(this.physics.hoverboardCooldownTimer.toFixed(1)),
      hoverboardCooldownMax: HOVERBOARD_COOLDOWN_DURATION,
      hoverboardsOwned: this.hoverboardsOwned,
      reviveShieldActive: this.physics.reviveShieldTimer > 0,
      iceBoostTimer: Number(this.physics.iceBoostTimer.toFixed(1)),
      jetpackTimer: Math.ceil(this.physics.jetpackTimer),
      jetpackVariant: this.physics.jetpackVariant,
      jetpackMaxTimer: this.physics.jetpackMaxTimer,
      magnetTimer: Math.ceil(this.physics.magnetTimer),
      magnetMaxTimer: this.magnetMaxTimer,
      sneakersTimer: Math.ceil(this.physics.sneakersTimer),
      sneakersMaxTimer: this.sneakersMaxTimer,
      multiplierTimer: Math.ceil(this.physics.multiplierTimer),
      multiplierMaxTimer: this.multiplierMaxTimer,
      stumbleActive: this.physics.stumbleTimer > 0,
      guardClose: this.physics.stumbleTimer > 0 && this.physics.guardDistance < 3.5,
      staggerCountdownSec: Number(this.staggerCountdownSec.toFixed(1)),
      turboActive: this.liveEvents.turboPhase,
      blizzardActive: this.blizzardUntilMs > Date.now(),
      statusBanner: this.statusBanner,
      gameOverReason: this.gameOverReason,
      coinMistakes: this.physics.coinMistakes,
      coinsDodged: this.physics.coinsDodged,
      cleanStreak: this.physics.cleanStreak,
      bestCleanStreak: this.physics.bestCleanStreak,
      roofRolls: this.roofRolls,
      iceRailHits: this.iceRailHits,
      hoverboardUses: this.hoverboardUses,
      mysteryBoxes: this.mysteryBoxes,
      spectatingTargetName: this.spectatingTargetName,
      trainingGodMode: this.isGodModeActive(),
      liveX: this.physics.x,
      liveY: this.physics.y,
      liveLane: this.physics.targetLane,
    };
  }

  private setBanner(msg: string, duration = 2.0): void {
    this.statusBanner = msg;
    this.statusBannerTimer = duration;
  }

  private clearWorldEntities(): void {
    for (const obs of this.obstacles) {
      this.releaseObstacleToPool(obs);
    }
    for (const coin of this.coins) {
      this.releaseCoinToPool(coin);
    }
    for (const pu of this.powerUps) {
      this.scene.remove(pu.mesh);
    }
    this.obstacles = [];
    this.coins = [];
    this.powerUps = [];
  }

  private spawnNextWave(): void {
    const isWinter = this.mapId === 'winter-wonderland';
    const effectiveTrainDepth =
      !isWinter && this.customTrainTemplate ? this.customTrainDepth : TRAIN_DEPTH;
    const wave = generateTrackWave(
      this.nextSpawnZ,
      this.physics.distance,
      this.nextEntityId,
      this.runRng,
      {
        mode: this.modeId,
        isWinterMap: isWinter,
        trainDepth: effectiveTrainDepth,
        trainDensity: this.trainDensity,
        moreTrainsEvent: this.liveEvents.moreTrains,
        spawnRateMultiplier: this.spawnRateMultiplier,
      },
    );

    if (this.modeId === 'training') {
      const tc = this.trainingConfig;
      if (!tc.obstaclesEnabled) wave.obstacles.length = 0;
      if (!tc.coinsEnabled) wave.coins.length = 0;
      if (!tc.powerUpsEnabled) wave.powerUps.length = 0;
      if (!tc.obstaclesEnabled && !tc.coinsEnabled && !tc.powerUpsEnabled) {
        wave.nextZOffset = 22;
      } else {
        const rate = Math.max(0.5, Math.min(2, tc.spawnRateMultiplier));
        wave.nextZOffset = Math.max(12, wave.nextZOffset / rate);
      }
      if (tc.powerUpsEnabled && wave.powerUps.length === 0) {
        const kinds = ['jetpack-short', 'jetpack-long', 'magnet', 'sneakers', 'multiplier'] as const;
        wave.powerUps.push({
          id: wave.nextId++,
          kind: kinds[Math.floor(Math.random() * kinds.length)],
          lane: 0,
          y: 0.95,
          z: this.nextSpawnZ + 5.5,
          collected: false,
        });
      }
      if (tc.coinsEnabled && wave.coins.length === 0) {
        for (let c = 0; c < 5; c++) {
          wave.coins.push({
            id: wave.nextId++,
            lane: 0,
            y: 0.85,
            z: this.nextSpawnZ + 3 - c * 2.2,
            collected: false,
          });
        }
      }
    }

    this.nextEntityId = wave.nextId;
    this.nextSpawnZ -= wave.nextZOffset;

    for (const spec of wave.obstacles) {
      const { mesh, mixer, resolvedDepth, poolKey } = this.createObstacleMesh(
        spec.kind,
        spec.id,
        spec.speedOffset > 0,
      );
      if (resolvedDepth !== undefined) {
        spec.depth = resolvedDepth;
      }
      this.placeOnCurve(mesh, laneToX(spec.lane), spec.minY > 0 ? spec.minY : 0, spec.z);
      this.scene.add(mesh);
      this.obstacles.push({ spec, mesh, mixer, poolKey });
    }

    const isDangerCoins = this.modeId === 'no-coin';
    for (const spec of wave.coins) {
      const mesh = this.acquireCoinMesh(isDangerCoins);
      this.placeOnCurve(mesh, laneToX(spec.lane), spec.y, spec.z);
      this.scene.add(mesh);
      this.coins.push({
        spec,
        mesh,
        phaseOffset: spec.id * 0.45,
        isDanger: isDangerCoins,
      });
    }

    for (const spec of wave.powerUps) {
      const mesh = createPowerUpMesh(spec.kind);
      if (this.isSoftwareGl) {
        this.capSoftwareMetalness(mesh);
      }
      this.placeOnCurve(mesh, laneToX(spec.lane), spec.y, spec.z);
      this.scene.add(mesh);
      this.powerUps.push({
        spec,
        mesh,
        phaseOffset: spec.id * 0.6,
      });
    }
  }

  private createObstacleMesh(
    kind: ObstacleKind,
    id: number,
    isMoving = false,
  ): { mesh: THREE.Object3D; mixer?: THREE.AnimationMixer; resolvedDepth?: number; poolKey: string } {
    const isWinter = this.mapId === 'winter-wonderland';
    const poolKey = `${kind}:${isWinter ? 'w' : 's'}:${isMoving ? 'm' : 'p'}:${id % 2}`;
    const pooledList = this.obstaclePool.get(poolKey);
    const resolvedDepth =
      kind === 'train'
        ? this.customTrainTemplate && !isWinter
          ? this.customTrainDepth
          : TRAIN_DEPTH
        : kind === 'ramp'
          ? RAMP_DEPTH
          : undefined;

    if (pooledList && pooledList.length > 0) {
      const reused = pooledList.pop()!;
      reused.visible = true;
      return { mesh: reused, resolvedDepth, poolKey };
    }

    let mesh: THREE.Object3D;
    const maxAniso = this.getEffectiveAnisotropy();

    if (kind === 'train') {
      if (!isWinter && this.customTrainTemplate) {
        const trainRoot = new THREE.Group();
        trainRoot.add(cloneSkeleton(this.customTrainTemplate));
        mesh = trainRoot;
        if (isMoving) {
          attachTrainHeadlights(trainRoot, this.customTrainDepth * 0.5 - 0.08);
        }
      } else {
        mesh = createSubwayTrainGroup(id, maxAniso, isWinter);
        if (isMoving) {
          attachTrainHeadlights(mesh, 3.12);
        }
      }
    } else if (kind === 'ramp') {
      mesh = createRampMesh(maxAniso);
    } else if (kind === 'ice-rail') {
      mesh = createIceRailMesh();
    } else if (kind === 'barrier-launch') {
      mesh = createLaunchBarrierGroup(maxAniso);
    } else if (kind === 'barrier-high') {
      mesh = createHighBarrierGroup(maxAniso, isWinter);
    } else {
      mesh =
        !isWinter && this.customLowBarrierTemplate
          ? this.customLowBarrierTemplate.clone(true)
          : createLowBarrierGroup(maxAniso, isWinter);
    }
    this.enableShadowsOnObject(mesh);
    if (this.isSoftwareGl) {
      this.capSoftwareMetalness(mesh);
    }
    return { mesh, resolvedDepth, poolKey };
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    spreadScale = 1,
    vyBoost = 0,
  ): void {
    const tier = getGraphicsTierConfig(this.graphicsQuality);
    if (this.isSoftwareGl || !tier.particlesEnabled) return;
    const mult = this.graphicsQuality === 'ultra' ? 1.3 : 1.0;
    const actualCount = Math.max(1, Math.round(count * mult));
    for (let i = 0; i < actualCount; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particleCount;
      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.28 + Math.random() * 0.28;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      const angle = (Math.PI * 2 * i) / actualCount + Math.random() * 0.45;
      const spd = (2.4 + Math.random() * 4.4) * spreadScale;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = (2.0 + Math.random() * 4.0) * spreadScale + vyBoost;
      slot.vz = Math.sin(angle) * spd;
      slot.color.setHex(colorHex);
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.render(this.scene, this.camera);
  }

  private resetTouch(): void {
    this.touchStartId = null;
    this.touchStartX = null;
    this.touchStartY = null;
  }

  private handleWindowBlur = (): void => {
    this.resetTouch();
  };

  private handleVisibilityChange = (): void => {
    if (!document.hidden) return;
    this.resetTouch();
    if (this.phase === 'playing') {
      this.pauseRun();
    }
  };

  private handleTouchStart = (e: TouchEvent): void => {
    // Nur der erste Finger steuert die Wisch-Geste; weitere Finger werden ignoriert,
    // damit ein zweiter Daumen die laufende Geste nicht überschreibt.
    if (this.touchStartId !== null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    this.touchStartId = touch.identifier;
    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
  };

  private handleTouchCancel = (e: TouchEvent): void => {
    if (this.touchStartId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.touchStartId) {
        this.resetTouch();
        return;
      }
    }
  };

  private handleTouchEnd = (e: TouchEvent): void => {
    if (this.touchStartId === null || this.touchStartX === null || this.touchStartY === null) {
      return;
    }
    let ended: Touch | null = null;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.touchStartId) {
        ended = e.changedTouches[i];
        break;
      }
    }
    if (!ended) return;
    const dx = ended.clientX - this.touchStartX;
    const dy = ended.clientY - this.touchStartY;
    this.resetTouch();

    if (this.phase !== 'playing') return;
    const threshold = Math.round(36 / this.swipeSensitivity);
    if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) {
      const now = performance.now();
      if (now - this.lastTapTimeMs < 320) {
        this.lastTapTimeMs = 0;
        this.sound.unlock();
        this.activateHoverboard();
      } else {
        this.lastTapTimeMs = now;
      }
      return;
    }

    this.sound.unlock();
    if (Math.abs(dx) > Math.abs(dy)) {
      this.moveLane(dx < 0 ? -1 : 1);
    } else if (dy < 0) {
      this.doJump();
    } else {
      this.doSlide();
    }
  };

  private handleDoubleClick = (): void => {
    if (this.phase === 'playing') {
      this.activateHoverboard();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (this.menuOpen) return;

    if (this.phase === 'playing' || this.phase === 'spectating') {
      // Quick Multiplayer Emotes on keys 1, 2, 3
      if (e.code === 'Digit1') {
        this.triggerLocalEmote('🎅');
        return;
      }
      if (e.code === 'Digit2') {
        this.triggerLocalEmote('❄️');
        return;
      }
      if (e.code === 'Digit3') {
        this.triggerLocalEmote('🔥');
        return;
      }
    }

    if (this.phase === 'spectating') {
      if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'Space') {
        e.preventDefault();
        this.cycleSpectatorTarget(false);
      }
      return;
    }

    if (this.phase === 'playing') {
      const kb = this.keybindings;
      if (e.code === kb.hoverboard || e.code === 'KeyH') {
        e.preventDefault();
        this.sound.unlock();
        this.activateHoverboard();
      } else if (e.code === kb.left || e.code === 'ArrowLeft' || (kb.left === 'KeyA' && e.code === 'KeyA')) {
        e.preventDefault();
        this.sound.unlock();
        this.moveLane(-1);
      } else if (e.code === kb.right || e.code === 'ArrowRight' || (kb.right === 'KeyD' && e.code === 'KeyD')) {
        e.preventDefault();
        this.sound.unlock();
        this.moveLane(1);
      } else if (e.code === kb.jump || e.code === 'ArrowUp' || (kb.jump === 'KeyW' && e.code === 'KeyW')) {
        e.preventDefault();
        this.sound.unlock();
        this.doJump();
      } else if (e.code === kb.slide || e.code === 'ArrowDown' || (kb.slide === 'KeyS' && e.code === 'KeyS')) {
        e.preventDefault();
        this.sound.unlock();
        this.doSlide();
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        this.pauseRun();
      }
    } else if (this.phase === 'paused') {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        this.resumeRun();
      }
    }
  };

  private moveLane(delta: -1 | 1): void {
    const activeSpecs = this.obstacles.map((o) => o.spec);
    const beforeShift = this.physics;
    const result = tryShiftLaneWithStumble(this.physics, delta, activeSpecs);
    this.physics = result.state;

    if (result.kind !== 'moved' && this.isGodModeActive()) {
      const nextLane = Math.max(-1, Math.min(1, beforeShift.targetLane + delta)) as LaneIndex;
      this.physics = { ...beforeShift, targetLane: nextLane };
      this.sound.playLaneSwitch();
      return;
    }

    if (result.kind === 'moved') {
      this.sound.playLaneSwitch();
      return;
    }

    if (result.kind === 'wall-stumble' || result.kind === 'side-stumble') {
      this.triggerStumbleFeedback(
        result.kind === 'wall-stumble'
          ? 'Gegen die Wand geprallt! Müde — Bodyguard direkt hinter dir!'
          : 'Zug gestreift! Müde — nicht nochmal stolpern!',
      );
      return;
    }

    if (result.kind === 'caught') {
      if (this.hoverboardActive) {
        this.absorbCrashWithHoverboard('Hoverboard-Schockwelle! Freie Bahn!');
      } else {
        this.finishRun('Vom Bodyguard nach erneutem Stolpern erwischt!');
      }
    }
  }

  private absorbCrashWithHoverboard(bannerText: string): void {
    const boardSpec = getHoverboardById(this.activeBoardId);
    this.hoverboardActive = false;
    this.hoverboardTimer = 0;
    this.hoverboardMesh.visible = false;
    this.clearSafetyZone(-52, 16, false);
    this.physics = {
      ...this.physics,
      y: Math.min(this.physics.y, 0.2),
      vy: 0,
      grounded: true,
      stumbleTimer: 0,
      stumbleGraceTimer: 0,
      reviveShieldTimer: 2.0,
      hoverboardCooldownTimer: HOVERBOARD_COOLDOWN_DURATION,
      guardDistance: 6.8,
    };
    this.shockwaveTimer = 0.55;
    this.shockwaveRing.visible = true;
    this.shockwaveRing.position.set(this.physics.x, this.physics.y + 0.15, 0);
    this.shockwaveRing.scale.setScalar(1);
    this.shockwaveRing.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshBasicMaterial) {
        obj.material.color.setHex(boardSpec.trailHex);
        obj.material.opacity = 0.92;
      }
    });

    this.shakeTrauma = 0.65;
    this.sound.playCrash();
    this.spawnBurst(this.physics.x, this.physics.y + 1.0, 0, boardSpec.trailHex, 28, 1.35, 1.5);
    this.setBanner(bannerText, 2.0);
    this.pushHud(true);
  }

  private triggerStumbleFeedback(bannerMsg: string): void {
    this.sound.playStumble();
    if (!this.whistlePlayedForStumble) {
      this.sound.playWhistle();
      this.whistlePlayedForStumble = true;
    }
    this.shakeTrauma = Math.max(this.shakeTrauma, 0.52);
    this.squashY = 0.78;
    this.spawnBurst(this.physics.x, this.physics.y + 0.9, 0, 0xf97316, 12);
    this.setBanner(bannerMsg, 2.2);
    this.pushHud(true);
  }

  private doJump(): void {
    const grounded = this.physics.grounded;
    this.physics = triggerJump(this.physics);
    this.sound.playJump();
    this.squashY = 1.18;
    if (grounded) {
      this.spawnBurst(this.physics.x, this.physics.y + 0.12, 0, 0x7dd3fc, 9, 0.85, 1.1);
    }
  }

  private doSlide(): void {
    this.physics = triggerSlide(this.physics);
    this.countedCurrentSlideOnRoof = false;
    if (this.physics.grounded && this.physics.y >= TRAIN_TOP_Y - 0.15) {
      this.roofRolls += 1;
      this.countedCurrentSlideOnRoof = true;
    }
    this.sound.playSlide();
    this.squashY = 0.72;
  }

  private finishRun(reason: string): void {
    this.gameOverReason = reason;
    this.sound.playCrash();
    this.sound.setMusicPlaying(false);
    this.shakeTrauma = 1.0;
    const theme = getSkinVisualTheme(this.activeSkinId);
    this.spawnBurst(this.physics.x, this.physics.y + 0.9, 0, theme.accentGlow, 20);

    if (this.modeId === 'last-runner') {
      const aliveOthers = this.latestRemotePeers.some(
        (p) => p.alive && (!this.selfPeerId || p.id !== this.selfPeerId),
      );
      if (aliveOthers) {
        this.phase = 'spectating';
        this.cycleSpectatorTarget(true);
        const snap = this.getSnapshot();
        this.callbacks.onHudUpdate(snap);
        this.callbacks.onGameOver(snap);
        return;
      }
    }

    this.phase = 'gameover';
    const snap = this.getSnapshot();
    this.callbacks.onHudUpdate(snap);
    this.callbacks.onGameOver(snap);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private afterDraw(cb: FrameRequestCallback): void {
    const needsYield = this.isSoftwareGl || this.lastFrameRenderMs > 30;
    if (!needsYield) {
      this.rafId = requestAnimationFrame(cb);
      return;
    }

    const yieldDelay = this.phase === 'playing' ? 20 : 50;
    const scheduleWithYield = () => {
      if (this.disposed) return;
      this.softwareTimeoutId = window.setTimeout(() => {
        if (!this.disposed) {
          this.rafId = requestAnimationFrame(cb);
        }
      }, yieldDelay);
    };

    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        const start = performance.now();
        const poll = () => {
          if (this.disposed) {
            gl.deleteSync(sync);
            return;
          }
          const status = gl.clientWaitSync(sync, 0, 0);
          if (
            status === gl.ALREADY_SIGNALED ||
            status === gl.CONDITION_SATISFIED ||
            performance.now() - start >= 80
          ) {
            gl.deleteSync(sync);
            scheduleWithYield();
          } else {
            this.softwareTimeoutId = window.setTimeout(poll, 4);
          }
        };
        this.softwareTimeoutId = window.setTimeout(poll, 0);
        return;
      }
    }
    scheduleWithYield();
  }

  private tick = (nowMs: number): void => {
    if (this.disposed) return;

    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    this.update(dt, nowMs);

    const renderStart = performance.now();
    this.renderer.render(this.scene, this.camera);
    this.lastFrameRenderMs = performance.now() - renderStart;

    this.afterDraw(this.tick);
  };

  private updateSnowflakes(dt: number): void {
    const tier = getGraphicsTierConfig(this.graphicsQuality);
    const blizzard = this.blizzardUntilMs > Date.now() || Boolean(this.liveEvents.blizzardActive);
    const activeFlakes = Math.min(
      SNOW_FLAKE_COUNT,
      Math.max(0, Math.round(SNOW_FLAKE_COUNT * tier.snowFlakeRatio)),
    );
    const shouldShow =
      (this.mapId === 'winter-wonderland' || blizzard) &&
      this.snowParticlesEnabled &&
      tier.snowParticlesEnabled &&
      activeFlakes > 0 &&
      !this.isSoftwareGl;

    this.snowMesh.visible = shouldShow;
    if (!shouldShow) return;
    this.snowMesh.count = activeFlakes;

    const speedZ = this.phase === 'playing' ? this.physics.speed * 0.45 : 0;
    const fallMult = blizzard ? 2.1 : 1.0;

    for (let i = 0; i < activeFlakes; i++) {
      const fl = this.snowFlakes[i];
      fl.y -= fl.vy * fallMult * dt;
      fl.x += Math.sin(this.runTime * 1.4 + fl.phase) * 0.6 * dt + fl.vx * (blizzard ? 3.2 : 1) * dt;
      fl.z += speedZ * dt;

      if (fl.y < 0 || fl.z > 9) {
        fl.y = 12 + Math.random() * 4;
        fl.x = (Math.random() - 0.5) * 28;
        fl.z = 5 - Math.random() * 52;
      }
      this.scratchMatrix.makeTranslation(fl.x, fl.y, fl.z);
      this.snowMesh.setMatrixAt(i, this.scratchMatrix);
    }
    this.snowMesh.instanceMatrix.needsUpdate = true;
  }

  private update(dt: number, nowMs: number): void {
    this.runTime += dt;

    if (this.skyMesh.material instanceof THREE.ShaderMaterial && this.skyMesh.material.uniforms?.uTime) {
      this.skyMesh.material.uniforms.uTime.value = this.runTime;
    }

    if (this.runnerRig.auraGroup.visible) {
      this.runnerRig.auraGroup.rotation.y += dt * 1.45;
      this.runnerRig.auraGroup.position.y = Math.sin(this.runTime * 4.2) * 0.04;
    }

    if (this.localEmoteSprite && nowMs > this.localEmoteUntilMs) {
      this.runnerRig.root.remove(this.localEmoteSprite);
      this.localEmoteSprite = null;
    }

    if (this.shockwaveTimer > 0) {
      this.shockwaveTimer = Math.max(0, this.shockwaveTimer - dt);
      const t = 1 - this.shockwaveTimer / 0.55;
      this.shockwaveRing.scale.set(1 + t * 14, 1 + t * 2.4, 1 + t * 14);
      const fade = Math.max(0, 0.92 * (1 - t));
      this.shockwaveRing.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshBasicMaterial) {
          obj.material.opacity = fade;
        }
      });
      if (this.shockwaveTimer <= 0) {
        this.shockwaveRing.visible = false;
      }
    }

    this.updateSnowflakes(dt);

    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer = Math.max(0, this.statusBannerTimer - dt);
      if (this.statusBannerTimer <= 0) {
        this.statusBanner = null;
      }
    }

    if (this.hoverboardActive) {
      this.hoverboardTimer = Math.max(0, this.hoverboardTimer - dt);
      if (this.hoverboardTimer <= 0) {
        this.hoverboardActive = false;
        this.hoverboardMesh.visible = false;
        this.physics = {
          ...this.physics,
          hoverboardCooldownTimer: HOVERBOARD_COOLDOWN_DURATION,
        };
      }
    }

    const wheel =
      this.mapBackdrop?.getObjectByName('london_eye') ??
      this.sidePropsGroup.getObjectByName('london_eye');
    if (wheel) {
      wheel.rotation.z += dt * 0.18;
    }

    if (this.mapBackdrop) {
      const auroraOn = !this.isSoftwareGl && getGraphicsTierConfig(this.graphicsQuality).auroraEnabled;
      let aIdx = 0;
      this.mapBackdrop.traverse((obj) => {
        if (obj.name === 'aurora_ribbon' && obj instanceof THREE.Mesh) {
          obj.visible = auroraOn;
          if (auroraOn && obj.material instanceof THREE.MeshBasicMaterial) {
            obj.material.opacity = 0.22 + 0.12 * Math.sin(this.runTime * 0.9 + aIdx * 1.4);
            obj.position.y = 52 + aIdx * 7 + Math.sin(this.runTime * 0.7 + aIdx) * 1.6;
          }
          aIdx++;
        }
      });
    }

    if (this.titleGraffitiTrain && this.phase === 'title') {
      this.sprayCanMesh.visible = true;
      this.titleGraffitiTrain.visible = true;
      this.placeOnCurve(this.titleGraffitiTrain, -2.25, 0, -2.1);
      const orbitX = Math.sin(this.runTime * 0.45) * 1.0 + 1.45;
      this.camera.position.set(orbitX, 2.55, 5.1);
      this.camera.lookAt(-0.55, 1.35, -1.8);
      this.skyMesh.position.copy(this.camera.position);
      this.animateRunnerTitleGraffiti(dt);
      this.animateGuardChaser(dt, 2.35, false);
      this.updateParticles(dt);
      return;
    }

    if (this.phase === 'spectating') {
      // Spectator mode follows leading alive peer smoothly!
      const targetPeer = this.spectatingTargetId ? this.remotePeers.get(this.spectatingTargetId) : null;
      if (targetPeer && targetPeer.alive) {
        const px = targetPeer.rig.root.position.x;
        const py = targetPeer.rig.root.position.y;
        const pz = targetPeer.rig.root.position.z;
        this.camera.position.set(px * 0.7, 3.8 + py * 0.4, pz + 7.2);
        this.camera.lookAt(px * 0.45, 1.3 + py * 0.4, pz - 12);
        this.skyMesh.position.copy(this.camera.position);
      } else {
        this.cycleSpectatorTarget(true);
      }
      this.scrollMapTiles(16 * dt);
      this.updateRemotePeerVisuals(dt);
      this.updateParticles(dt);
      return;
    }

    if (this.phase === 'paused' || this.phase === 'gameover') {
      if (this.podiumGroup) {
        this.camera.position.set(0, 3.2, 5.2);
        this.camera.lookAt(0, 1.5, -4.5);
        this.skyMesh.position.copy(this.camera.position);
      } else {
        this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.2);
        this.updateCamera(dt);
      }
      this.updateParticles(dt);
      return;
    }

    if (this.staggerCountdownSec > 0) {
      this.staggerCountdownSec = Math.max(0, this.staggerCountdownSec - dt);
      const targetX = laneToX(this.physics.targetLane);
      this.physics = {
        ...this.physics,
        x: this.physics.x + (targetX - this.physics.x) * (1 - Math.exp(-18 * dt)),
      };
      this.animateRunnerActive(dt);
      this.animateGuardChaser(dt, this.physics.guardDistance, false);
      this.updateRemotePeerVisuals(dt);
      this.updateParticles(dt);
      this.updateCamera(dt);
      if (nowMs - this.lastHudPush > 95) {
        this.pushHud(false);
      }
      return;
    }

    // === PLAYING SIMULATION ===
    this.activePlayTimeSec += dt;
    const prevY = this.physics.y;
    const activeSpecs = this.obstacles.map((o) => o.spec);
    const supportY = computeSupportHeight(this.physics, activeSpecs);

    const laneResp = Math.max(0.75, Math.min(1.6, 0.72 + this.swipeSensitivity * 0.17));
    const trainingActive = this.isTrainingMode();
    this.physics = stepRunnerPhysics(this.physics, dt, {
      supportY,
      modeId: this.modeId,
      fixedSpeed: trainingActive ? this.trainingConfig.speed : null,
      maxSpeedLimit: trainingActive ? null : this.speedLimit,
      gravity: trainingActive ? this.trainingConfig.gravity : undefined,
      jumpMultiplier: trainingActive ? this.trainingConfig.jumpMultiplier : undefined,
      laneResponsiveness: laneResp,
      turboActive: this.liveEvents.turboPhase,
    });

    if (
      !this.countedCurrentSlideOnRoof &&
      isPlayerActivelySliding(this.physics) &&
      this.physics.y >= TRAIN_TOP_Y - 0.15
    ) {
      this.roofRolls += 1;
      this.countedCurrentSlideOnRoof = true;
    }
    if (this.physics.slideTimer <= 0) {
      this.countedCurrentSlideOnRoof = false;
    }

    if (this.physics.stumbleTimer <= 0) {
      this.whistlePlayedForStumble = false;
    }

    if (this.physics.introTimer <= 1.1) {
      this.sprayCanMesh.visible = false;
    }

    const jetpackActive = this.physics.jetpackTimer > 0;
    this.jetpackAttachMesh.visible = jetpackActive;
    if (jetpackActive && Math.random() < dt * 36) {
      this.spawnBurst(
        this.physics.x + (Math.random() - 0.5) * 0.4,
        this.physics.y + 0.3,
        0.38,
        this.physics.jetpackVariant === 'long' ? 0x22d3ee : 0xf97316,
        2,
      );
    }

    if (!this.wasGrounded && this.physics.grounded && prevY > this.physics.y + 0.05) {
      this.squashY = 0.78;
      this.spawnBurst(this.physics.x, this.physics.y + 0.1, 0, 0x94a3b8, 5);
    }
    this.wasGrounded = this.physics.grounded;

    const jetpackMul =
      jetpackActive ? (this.physics.jetpackVariant === 'long' ? 1.42 : 1.32) : 1;
    const iceAdd = this.physics.iceBoostTimer > 0 ? 5.8 : 0;
    const effectiveSpeed = Math.min(46.0, this.physics.speed * jetpackMul + iceAdd);
    const advanceZ = effectiveSpeed * dt;
    this.scrollMapTiles(advanceZ);

    if (this.titleGraffitiTrain && this.titleGraffitiTrain.visible) {
      const nextTz = this.titleGraffitiTrain.position.z + advanceZ;
      this.placeOnCurve(this.titleGraffitiTrain, -2.25, 0, nextTz);
      if (nextTz > 18) {
        this.titleGraffitiTrain.visible = false;
      }
    }

    const isActivelySliding = isPlayerActivelySliding(this.physics);
    if (this.physics.iceBoostTimer > 0 && Math.random() < dt * 42) {
      this.spawnBurst(
        this.physics.x + (Math.random() - 0.5) * 0.5,
        this.physics.y + 0.16,
        0.35,
        Math.random() > 0.45 ? 0x7dd3fc : 0xffffff,
        2,
        1.1,
        1.2,
      );
    } else if (this.physics.grounded && Math.random() < dt * (isActivelySliding ? 28 : 14)) {
      this.spawnBurst(
        this.physics.x + (Math.random() - 0.5) * 0.34,
        this.physics.y + 0.14,
        0.34,
        isActivelySliding ? 0xfde68a : 0xd6b88d,
        1,
      );
    }

    if (this.hoverboardActive && Math.random() < dt * 34) {
      const boardTrail = getHoverboardById(this.activeBoardId).trailHex;
      this.spawnBurst(
        this.physics.x + (Math.random() - 0.5) * 0.52,
        this.physics.y + 0.18,
        0.55,
        boardTrail,
        2,
        0.95,
        0.5,
      );
    }

    // === V1.3 GRAFIK-UPGRADE: SPEED-LINEN, GRIND-FUNKEN & LUFT-TRAIL ===
    const fxTier = getGraphicsTierConfig(this.graphicsQuality);
    if (!this.isSoftwareGl && fxTier.particlesEnabled) {
      if (effectiveSpeed > 21 && Math.random() < dt * 22) {
        this.spawnBurst(
          this.physics.x + (Math.random() - 0.5) * 1.9,
          this.physics.y + 0.4 + Math.random() * 1.2,
          0.95,
          0x7dd3fc,
          1,
          1.5,
          0.1,
        );
      }
      const onTrainRoof = this.physics.grounded && this.physics.y >= TRAIN_TOP_Y - 0.25;
      if (onTrainRoof && Math.random() < dt * (isActivelySliding ? 46 : 20)) {
        this.spawnBurst(
          this.physics.x + (Math.random() - 0.5) * 0.5,
          this.physics.y + 0.08,
          0.35,
          isActivelySliding ? 0xfde68a : 0xfbbf24,
          2,
          0.85,
          1.6,
        );
      }
      if (!this.physics.grounded && this.physics.jetpackTimer <= 0 && Math.random() < dt * 28) {
        this.spawnBurst(
          this.physics.x + (Math.random() - 0.5) * 0.35,
          this.physics.y + 0.25,
          0.3,
          0xbae6fd,
          1,
          0.6,
          -0.4,
        );
      }
      if (this.hoverboardActive && Math.random() < dt * 26) {
        this.spawnBurst(
          this.physics.x + (Math.random() - 0.5) * 0.3,
          this.physics.y + 0.2,
          0.65,
          0xfef9c3,
          1,
          0.7,
          0.6,
        );
      }
    }

    // === OBSTACLES ADVANCE & POST-STEP SUPPORT SYNC ===
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const entry = this.obstacles[i];
      let nextZ = stepObstacleZ(entry.spec, effectiveSpeed, dt);

      if (entry.spec.kind === 'train' && entry.spec.speedOffset > 0) {
        for (let j = 0; j < this.obstacles.length; j++) {
          if (i === j) continue;
          const other = this.obstacles[j];
          if (other.spec.lane !== entry.spec.lane) continue;
          if (other.spec.setId && other.spec.setId === entry.spec.setId) continue;
          if (other.spec.z > entry.spec.z) {
            const minClearZ = other.spec.z - (other.spec.depth + entry.spec.depth) * 0.5 - 2.0;
            if (nextZ > minClearZ) {
              nextZ = Math.min(nextZ, minClearZ);
            }
          }
        }
      }

      entry.spec.z = nextZ;
      const baseY =
        entry.spec.kind === 'train' && entry.spec.speedOffset > 0
          ? Math.abs(Math.sin(this.runTime * 22 + entry.spec.id)) * 0.024
          : entry.spec.minY > 0
            ? entry.spec.minY
            : 0;
      this.placeOnCurve(entry.mesh, laneToX(entry.spec.lane), baseY, entry.spec.z);

      if (entry.spec.kind === 'train' && entry.spec.speedOffset > 0) {
        entry.mesh.rotation.z = Math.sin(this.runTime * 11 + entry.spec.id) * 0.008;
        if (Math.abs(entry.spec.z) < 2.6 && entry.spec.lane !== this.physics.targetLane) {
          this.shakeTrauma = Math.max(this.shakeTrauma, 0.14);
        }
      } else {
        entry.mesh.rotation.z = 0;
      }
    }

    const postSpecs = this.obstacles.map((o) => o.spec);
    if (this.physics.jetpackTimer <= 0) {
      const postSupportY = computeSupportHeight(this.physics, postSpecs);
      if (this.physics.grounded && postSupportY > this.physics.y) {
        this.physics = { ...this.physics, y: postSupportY };
      } else if (!this.physics.grounded && postSupportY > 0 && this.physics.y < postSupportY) {
        if (this.physics.vy <= 0) {
          this.physics = {
            ...this.physics,
            y: postSupportY,
            vy: 0,
            grounded: true,
            coyoteTimer: COYOTE_DURATION,
          };
        } else {
          this.physics = { ...this.physics, y: postSupportY };
        }
      }
    }

    // === COLLISION CHECK ===
    let fatalReason: string | null = null;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const entry = this.obstacles[i];
      const outcome = evaluateObstacleHit(this.physics, entry.spec, 0.11, postSpecs);
      if (outcome === 'ice-boost') {
        if (this.lastIceRailHitId !== entry.spec.id) {
          this.lastIceRailHitId = entry.spec.id;
          this.iceRailHits += 1;
          this.physics = { ...this.physics, iceBoostTimer: ICE_BOOST_DURATION };
          this.sound.playIceRail();
          this.spawnBurst(this.physics.x, this.physics.y + 0.25, 0, 0x38bdf8, 16);
          this.setBanner('Eis-Schiene! Rutsch-Boost aktiviert!', 1.5);
        }
      } else if (outcome === 'launch-air') {
        this.physics = {
          ...this.physics,
          vy: LAUNCH_BARRIER_VELOCITY,
          grounded: false,
          slideTimer: 0,
        };
        this.sound.playLaunch();
        this.squashY = 1.24;
        this.spawnBurst(this.physics.x, this.physics.y + 0.5, 0, 0x22d3ee, 14);
        this.setBanner('Barrikaden-Boost! Ab in die Luft!', 1.3);
      } else if (outcome === 'vault-air') {
        this.physics = {
          ...this.physics,
          vy: VAULT_BARRIER_VELOCITY,
          grounded: false,
          slideTimer: 0,
        };
        this.sound.playJump();
        this.squashY = 1.18;
        this.spawnBurst(this.physics.x, this.physics.y + 0.4, 0, 0xfbbf24, 10);
      } else if (outcome === 'roof-step') {
        const trainTop = entry.spec.minY + entry.spec.height;
        const stillRising = this.physics.vy > 0;
        this.physics = {
          ...this.physics,
          y: Math.max(this.physics.y, trainTop),
          vy: stillRising ? Math.max(4.5, Math.min(this.physics.vy * 0.65, 11.5)) : 0,
          grounded: !stillRising,
          coyoteTimer: COYOTE_DURATION,
        };
      } else if (outcome === 'stumble') {
        if (this.isGodModeActive()) continue;
        this.physics = {
          ...this.physics,
          stumbleTimer: 4.5,
          stumbleGraceTimer: 0.75,
          guardDistance: 1.35,
          speed: Math.max(12.5, this.physics.speed * 0.85),
        };
        this.triggerStumbleFeedback('Barrikade gestreift! Bodyguard holt auf!');
        this.releaseObstacleToPool(entry);
        this.obstacles.splice(i, 1);
        continue;
      } else if (outcome === 'crash') {
        if (this.hoverboardActive) {
          this.absorbCrashWithHoverboard('Hoverboard-Schockwelle! Alle Züge weggefegt!');
          break;
        } else if (this.isGodModeActive()) {
          // God-Mode im Training: einfach durchgleiten
        } else {
          fatalReason =
            entry.spec.kind === 'train'
              ? 'Frontal gegen einen Zug geprallt'
              : 'Gegen eine Barrikade geprallt';
        }
      }

      if (entry.spec.z > 18) {
        this.releaseObstacleToPool(entry);
        this.obstacles.splice(i, 1);
      }
    }

    // === COINS UPDATE (Supports moving train roof coins!) ===
    const magnetOn = this.physics.magnetTimer > 0 && getModeById(this.modeId).allowMagnet;
    const magnetRadius = magnetOn ? getMagnetRadius(this.upgradeLevels) : 0;
    const coinValueMultiplier = this.liveEvents.doubleCoins ? 2 : 1;

    for (let i = this.coins.length - 1; i >= 0; i--) {
      const entry = this.coins[i];
      const coinAdvance = (effectiveSpeed + (entry.spec.speedOffset ?? 0)) * dt;
      entry.spec.z += coinAdvance;
      const spin = this.runTime * 3.4 + entry.phaseOffset;

      if (magnetOn && !entry.spec.collected) {
        const cx = entry.mesh.position.x;
        const cy = entry.mesh.position.y;
        const cz = entry.spec.z;
        const dx = this.physics.x - cx;
        const dy = this.physics.y + 0.9 - cy;
        const dz = -cz;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < magnetRadius) {
          const pull = Math.min(1, dt * 14);
          entry.mesh.position.x += dx * pull;
          entry.mesh.position.y += dy * pull;
          entry.spec.z += dz * pull;
          entry.mesh.position.z = entry.spec.z;
          entry.mesh.rotation.y = spin;
          if (dist < 1.15) {
            entry.spec.collected = true;
          }
        } else {
          this.placeOnCurve(entry.mesh, laneToX(entry.spec.lane), entry.spec.y, entry.spec.z, spin);
        }
      } else {
        this.placeOnCurve(entry.mesh, laneToX(entry.spec.lane), entry.spec.y, entry.spec.z, spin);
      }

      const hitCoin = !entry.spec.collected && checkCoinPickup(this.physics, entry.spec);

      if (hitCoin || (magnetOn && entry.spec.collected)) {
        entry.spec.collected = true;
        if (this.modeId === 'no-coin') {
          fatalReason = 'Münze berührt! No-Coin Challenge beendet';
          this.sound.playMistake();
          this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y, 0, 0xef4444, 16);
        } else {
          const bonus =
            COIN_SCORE_BONUS * coinValueMultiplier * (this.physics.multiplierTimer > 0 ? 2 : 1);
          this.physics = {
            ...this.physics,
            coinsCollected: this.physics.coinsCollected + coinValueMultiplier,
            score: this.physics.score + bonus,
          };
          this.sound.playCoin(this.coinStreak++);
          this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y, 0, 0xfbbf24, 6, 0.9, 1.4);
          this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y + 0.1, 0, 0xfef9c3, 3, 0.7, 2.1);
          this.pushHud(true);
        }
      } else if (
        !entry.spec.collected &&
        !entry.spec.resolved &&
        entry.spec.z > 1.3 &&
        this.modeId === 'no-coin'
      ) {
        entry.spec.resolved = true;
        const nextClean = this.physics.cleanStreak + 1;
        this.physics = {
          ...this.physics,
          coinsDodged: this.physics.coinsDodged + 1,
          cleanStreak: nextClean,
          bestCleanStreak: Math.max(this.physics.bestCleanStreak, nextClean),
        };
      }

      if (entry.spec.z > 14 || entry.spec.collected) {
        this.releaseCoinToPool(entry);
        this.coins.splice(i, 1);
      }
    }

    // === POWER-UPS, KEYS & MYSTERY GIFT BOXES ===
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const entry = this.powerUps[i];
      entry.spec.z += (effectiveSpeed + (entry.spec.speedOffset ?? 0)) * dt;
      const bobY = entry.spec.y + Math.sin(this.runTime * 4 + entry.phaseOffset) * 0.14;
      this.placeOnCurve(entry.mesh, laneToX(entry.spec.lane), bobY, entry.spec.z, this.runTime * 2.5);

      if (!entry.spec.collected && checkPowerUpPickup(this.physics, entry.spec)) {
        entry.spec.collected = true;
        entry.mesh.visible = false;
        const kind = entry.spec.kind;
        if (kind === 'key') {
          this.physics = { ...this.physics, keysCollected: this.physics.keysCollected + 1 };
          this.keysOwned += 1;
          this.callbacks.onCollectKey();
          this.setBanner('+1 Schlüssel gefunden!', 1.8);
          this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y, 0, 0x38bdf8, 16);
          this.sound.playPowerUp();
        } else if (kind === 'mystery-box') {
          this.mysteryBoxes += 1;
          this.sound.playMysteryBox();
          const dropRoll = Math.random();
          // Ultra-rare < 0.2% drop for 1 FM Coin (max 2 per run)
          if (dropRoll < 0.0018 && this.fmDropsEarned < 2) {
            this.fmDropsEarned += 1;
            this.setBanner('ULTRA-SELTEN! +1 FM Münze aus Mystery-Geschenk!', 2.6);
            this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y, 0, 0xfacc15, 24);
          } else if (dropRoll < 0.35) {
            this.physics = { ...this.physics, reviveShieldTimer: 4.5 };
            this.setBanner('Mystery-Geschenk: Winter-Schild (4.5s)!', 2.0);
            this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y, 0, 0x22d3ee, 18);
          } else if (dropRoll < 0.68 && this.modeId !== 'no-coin') {
            this.physics = {
              ...this.physics,
              coinsCollected: this.physics.coinsCollected + 25,
              score: this.physics.score + 250,
            };
            this.setBanner('Mystery-Geschenk: +25 Spiel-Münzen!', 2.0);
            this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y, 0, 0xfbbf24, 18);
          } else {
            const dur = getPowerUpDuration('sneakers', this.upgradeLevels);
            this.sneakersMaxTimer = dur;
            this.physics = { ...this.physics, sneakersTimer: dur };
            this.setBanner(`Mystery-Geschenk: Super-Sneakers (${Math.round(dur)}s)!`, 2.0);
            this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y, 0, 0x4ade80, 18);
          }
        } else {
          const dur = getPowerUpDuration(kind, this.upgradeLevels);
          if (kind === 'jetpack-short' || kind === 'jetpack-long') {
            const isLong = kind === 'jetpack-long';
            this.physics = {
              ...this.physics,
              jetpackTimer: dur,
              jetpackVariant: isLong ? 'long' : 'short',
              jetpackMaxTimer: dur,
              grounded: false,
            };
            this.setBanner(
              isLong
                ? `Extra-Langer Jetpack (${Math.round(dur)}s)!`
                : `Kurz-Jetpack (${Math.round(dur)}s)!`,
              1.9,
            );
            this.spawnBurst(
              entry.mesh.position.x,
              entry.mesh.position.y,
              0,
              isLong ? 0x22d3ee : 0xf97316,
              16,
            );
          } else if (kind === 'magnet') {
            this.magnetMaxTimer = dur;
            this.physics = { ...this.physics, magnetTimer: dur };
            this.setBanner(`Münz-Magnet (${Math.round(dur)}s)!`, 1.8);
            this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y, 0, 0xef4444, 14);
          } else if (kind === 'sneakers') {
            this.sneakersMaxTimer = dur;
            this.physics = { ...this.physics, sneakersTimer: dur };
            this.setBanner(`Super-Sneakers (${Math.round(dur)}s)!`, 1.8);
            this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y, 0, 0x22c55e, 14);
          } else {
            this.multiplierMaxTimer = dur;
            this.physics = { ...this.physics, multiplierTimer: dur };
            this.setBanner(`2x Multiplikator (${Math.round(dur)}s)!`, 1.8);
            this.spawnBurst(entry.mesh.position.x, entry.mesh.position.y, 0, 0x38bdf8, 14);
          }
          this.sound.playPowerUp();
        }
        this.pushHud(true);
      }

      if (entry.spec.z > 14 || entry.spec.collected) {
        this.scene.remove(entry.mesh);
        this.powerUps.splice(i, 1);
      }
    }

    this.nextSpawnZ += advanceZ;
    while (this.nextSpawnZ > -120) {
      this.spawnNextWave();
    }

    this.animateRunnerActive(dt);
    this.animateGuardChaser(dt, this.physics.guardDistance, true);
    this.updateRemotePeerVisuals(dt);
    this.updateParticles(dt);

    if (fatalReason) {
      this.finishRun(fatalReason);
      return;
    }

    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.5);
    this.updateCamera(dt);

    if (nowMs - this.lastHudPush > 95) {
      this.pushHud(false);
    }
  }

  private updateRemotePeerVisuals(dt: number): void {
    const damp = 1 - Math.exp(-12 * dt);
    const stride = this.runTime * 14;
    const swing = Math.sin(stride) * 0.8;
    const now = performance.now();

    for (const peer of this.remotePeers.values()) {
      const relZ = -(peer.targetDistance - this.physics.distance);
      const visible = peer.alive && relZ > -85 && relZ < 14;
      peer.rig.root.visible = visible;
      if (!visible) continue;

      const curveX = getTrackCurveOffsetX(relZ, this.curveStrength);
      const curveAng = getTrackCurveAngle(relZ, this.curveStrength);
      const targetWorldX = curveX + peer.targetX * Math.cos(curveAng);
      const targetWorldZ = relZ - peer.targetX * Math.sin(curveAng);

      peer.rig.root.position.x += (targetWorldX - peer.rig.root.position.x) * damp;
      peer.rig.root.position.y += (peer.targetY - peer.rig.root.position.y) * damp;
      peer.rig.root.position.z += (targetWorldZ - peer.rig.root.position.z) * damp;
      peer.rig.root.rotation.y = curveAng;

      peer.rig.leftLeg.rotation.x = swing;
      peer.rig.rightLeg.rotation.x = -swing;
      peer.rig.leftArm.rotation.x = -swing * 0.8;
      peer.rig.rightArm.rotation.x = swing * 0.8;
      peer.rig.bodyPivot.rotation.z = peer.stumble ? Math.sin(this.runTime * 18) * 0.2 : 0;

      if (peer.emoteSprite && now > peer.emoteUntilMs) {
        peer.rig.root.remove(peer.emoteSprite);
        peer.emoteSprite = null;
      }
    }
  }

  private scrollMapTiles(advanceZ: number): void {
    this.trackScrollOffset += advanceZ;
    if (this.ballastColorTex && this.ballastBumpTex) {
      const uvDelta = advanceZ * 0.16;
      this.ballastColorTex.offset.y = (this.ballastColorTex.offset.y + uvDelta) % 1;
      this.ballastBumpTex.offset.y = (this.ballastBumpTex.offset.y + uvDelta) % 1;
    }
    this.updateSleepersFn?.(this.trackScrollOffset);

    for (const prop of this.sideProps) {
      prop.z += advanceZ;
      if (prop.z > 22) {
        prop.z -= this.corridorLoopLength;
      }
      this.placeOnCurve(prop.mesh, prop.baseX, prop.baseY, prop.z, prop.yawOffset);
    }
  }

  private animateRunnerTitleGraffiti(dt: number): void {
    this.runnerRig.root.position.set(-0.65, 0, -1.0);
    this.runnerRig.bodyPivot.position.set(0, 0, 0);
    this.runnerRig.bodyPivot.rotation.set(0, 1.05, 0);
    this.runnerRig.bodyPivot.scale.set(1, 1, 1);

    const sprayWave = Math.sin(this.runTime * 4.5);
    if (this.customSkinModel && this.customRigBones) {
      const b = this.customRigBones;
      this.customSkinModel.position.set(0, 0, 0);
      this.customSkinModel.rotation.set(0, 0, 0);
      b.hips.position.z = b.hipsRestZ + Math.sin(this.runTime * 2.4) * 0.02;
      b.hips.rotation.set(0, 0, 0);
      b.spine.rotation.set(0.08, 0.12, 0);
      b.head.rotation.set(-0.04, -0.15, 0);
      b.rightArm.rotation.set(-1.15 + sprayWave * 0.25, 0.1, 0);
      b.rightForearm.rotation.set(-0.45, 0, 0);
      b.leftArm.rotation.set(-0.2, -0.1, 0);
      b.leftForearm.rotation.set(-0.5, 0, 0);
      b.leftThigh.rotation.set(0, 0, 0);
      b.rightThigh.rotation.set(0, 0, 0);
      b.leftShin.rotation.set(0.05, 0, 0);
      b.rightShin.rotation.set(0.05, 0, 0);
      b.companion.position.z = -b.hipsRestZ;
      b.companion.rotation.set(0, 0, 0);
    } else {
      this.runnerRig.rightArm.rotation.x = -1.35 + sprayWave * 0.25;
      this.runnerRig.leftArm.rotation.x = 0.1;
      this.runnerRig.leftLeg.rotation.x = 0;
      this.runnerRig.rightLeg.rotation.x = 0;
    }
    this.runnerRig.contactShadow.scale.set(0.55, 1, 0.55);
    void dt;
  }

  private animateGuardChaser(dt: number, distanceBehind: number, chasing: boolean): void {
    const targetZ = chasing ? Math.max(2.15, distanceBehind + 0.9) : 1.05;
    const rawTargetX = chasing ? this.physics.x * 0.85 + 0.72 : 1.05;
    const targetX = THREE.MathUtils.clamp(rawTargetX, -3.3, 3.3);
    const damp = 1 - Math.exp(-8 * dt);

    this.guardGroup.position.x += (targetX - this.guardGroup.position.x) * damp;
    this.guardGroup.position.z += (targetZ - this.guardGroup.position.z) * damp;

    if (this.guardModel) {
      if (chasing) {
        const stride = this.runTime * this.physics.speed * 0.55;
        const bounce = Math.abs(Math.sin(stride)) * 0.16;
        this.guardGroup.position.y = Math.max(0, this.physics.y * 0.25) + bounce;
        this.guardGroup.rotation.set(0.14, Math.sin(stride) * 0.1, Math.cos(stride) * 0.08);
      } else {
        this.guardGroup.position.y = Math.abs(Math.sin(this.runTime * 2.2)) * 0.03;
        this.guardGroup.rotation.set(0.04, 0.34, Math.sin(this.runTime * 1.8) * 0.03);
      }
    } else if (chasing) {
      this.guardGroup.position.y = Math.max(0, this.physics.y * 0.35);
      this.guardGroup.rotation.set(0.1, 0, 0);
      const stride = this.physics.distance * 1.5;
      const swing = Math.sin(stride) * 0.9;
      this.guardRigFallback.leftLeg.rotation.x = swing;
      this.guardRigFallback.rightLeg.rotation.x = -swing;
      this.guardRigFallback.leftArm.rotation.x = -swing * 0.85;
      this.guardRigFallback.rightArm.rotation.x = swing * 0.85;
    } else {
      this.guardGroup.position.y = 0;
      this.guardGroup.rotation.set(0, 0.34, 0);
    }
  }

  private animateRunnerActive(dt: number): void {
    const isSliding = isPlayerActivelySliding(this.physics);
    const isJetpack = this.physics.jetpackTimer > 0;
    const isStumbling = this.physics.stumbleTimer > 0;

    if (this.physics.reviveShieldTimer > 0) {
      this.runnerRig.bodyPivot.visible = Math.floor(this.runTime * 18) % 2 === 0;
    } else {
      this.runnerRig.bodyPivot.visible = true;
    }

    this.runnerRig.root.position.set(this.physics.x, this.physics.y, 0);

    this.squashY += (1 - this.squashY) * (1 - Math.exp(-14 * dt));
    const xzScale = 1 / Math.sqrt(Math.max(0.55, this.squashY));
    this.runnerRig.bodyPivot.scale.set(xzScale, this.squashY, xzScale);

    const laneDiff = laneToX(this.physics.targetLane) - this.physics.x;
    const stumbleWobble = isStumbling ? Math.sin(this.runTime * 18) * 0.14 : 0;
    // Natural roll-tilt during smooth interpolated lane switching
    const bankZ = THREE.MathUtils.clamp(-laneDiff * 0.17 + stumbleWobble, -0.42, 0.42);
    const poseLerp = 1 - Math.exp(-20 * dt);

    if (this.hoverboardActive) {
      this.hoverboardMesh.position.y = Math.sin(this.runTime * 8) * 0.04;
      this.hoverboardMesh.rotation.z = bankZ * 0.85;
      const trail = this.hoverboardMesh.getObjectByName('board_trail');
      if (trail) {
        const speedNorm = THREE.MathUtils.clamp((this.physics.speed - 14) / 22, 0, 1);
        trail.scale.set(
          0.95 + Math.sin(this.runTime * 28) * 0.1,
          1,
          0.75 + speedNorm * 0.85 + Math.sin(this.runTime * 32) * 0.14,
        );
      }
    }

    if (this.customSkinModel && this.customRigBones) {
      const b = this.customRigBones;
      this.customSkinModel.position.set(0, 0, 0);
      this.customSkinModel.rotation.set(0, 0, 0);

      if (this.hoverboardActive) {
        // Sideways surf/skate stance on the hoverboard!
        this.runnerRig.bodyPivot.rotation.set(0.08, 0.56, bankZ * 0.9);
      } else if (isJetpack) {
        this.runnerRig.bodyPivot.rotation.set(-0.28, 0, bankZ);
      } else {
        this.runnerRig.bodyPivot.rotation.set(0, 0, bankZ);
      }

      if (isSliding) {
        const slideProgress = THREE.MathUtils.clamp(
          1 - this.physics.slideTimer / SLIDE_DURATION,
          0,
          1,
        );
        const rollShare = 0.62;
        const rollT = Math.min(1, slideProgress / rollShare);
        const isRolling = rollT < 1;
        const rollSpin = isRolling ? rollT * Math.PI * 2 : 0;

        this.runnerRig.bodyPivot.position.y = isRolling
          ? 0.04 + Math.sin(rollT * Math.PI) * 0.34
          : 0.04;

        const crouchDrop = isRolling
          ? 0
          : 0.22 * (1 - (slideProgress - rollShare) / (1 - rollShare));
        b.hips.position.z = b.hipsRestZ - crouchDrop;
        b.hips.rotation.set(rollSpin, 0, 0);

        b.spine.rotation.set(isRolling ? 0.92 : 0.88, 0, 0);
        b.head.rotation.set(isRolling ? 0.36 : -0.38, 0, 0);

        b.leftThigh.rotation.set(-1.32, 0, 0);
        b.leftShin.rotation.set(1.68, 0, 0);
        b.rightThigh.rotation.set(-1.12, 0, 0);
        b.rightShin.rotation.set(1.55, 0, 0);

        b.leftArm.rotation.set(isRolling ? 0.22 : 0.42, -0.1, 0);
        b.leftForearm.rotation.set(isRolling ? -1.45 : -0.95, 0, 0);
        b.rightArm.rotation.set(isRolling ? 0.22 : 0.42, 0.1, 0);
        b.rightForearm.rotation.set(isRolling ? -1.45 : -0.95, 0, 0);

        b.companion.position.z = -b.hipsRestZ + crouchDrop;
        b.companion.rotation.set(-rollSpin, 0, 0);
      } else if (this.hoverboardActive) {
        // Surfer skate crouch stance above deck
        this.runnerRig.bodyPivot.position.y = 0.16 + Math.sin(this.runTime * 8) * 0.04;
        b.hips.position.z += (b.hipsRestZ - 0.06 - b.hips.position.z) * poseLerp;
        b.hips.rotation.set(0, 0, 0);
        b.spine.rotation.x += (0.24 - b.spine.rotation.x) * poseLerp;
        b.head.rotation.y += (-0.42 - b.head.rotation.y) * poseLerp;
        b.leftThigh.rotation.x += (-0.36 - b.leftThigh.rotation.x) * poseLerp;
        b.leftShin.rotation.x += (0.55 - b.leftShin.rotation.x) * poseLerp;
        b.rightThigh.rotation.x += (0.22 - b.rightThigh.rotation.x) * poseLerp;
        b.rightShin.rotation.x += (0.42 - b.rightShin.rotation.x) * poseLerp;
        b.leftArm.rotation.set(-0.35, -0.25, -0.55);
        b.rightArm.rotation.set(0.35, 0.25, 0.55);
      } else if (!this.physics.grounded || isJetpack) {
        this.runnerRig.bodyPivot.position.y = 0;

        const isRising = this.physics.vy > 1.8 || isJetpack;
        b.hips.position.z += (b.hipsRestZ - b.hips.position.z) * poseLerp;
        b.hips.rotation.set(0, 0, 0);
        b.spine.rotation.x += ((isRising ? 0.1 : 0.26) - b.spine.rotation.x) * poseLerp;
        b.spine.rotation.y += (0 - b.spine.rotation.y) * poseLerp;
        b.head.rotation.x += (-0.1 - b.head.rotation.x) * poseLerp;
        b.head.rotation.y += (0 - b.head.rotation.y) * poseLerp;

        b.leftThigh.rotation.x += ((isRising ? -1.12 : -0.46) - b.leftThigh.rotation.x) * poseLerp;
        b.leftShin.rotation.x += ((isRising ? 1.4 : 0.78) - b.leftShin.rotation.x) * poseLerp;
        b.rightThigh.rotation.x += ((isRising ? 0.48 : -0.22) - b.rightThigh.rotation.x) * poseLerp;
        b.rightShin.rotation.x += ((isRising ? 0.56 : 0.84) - b.rightShin.rotation.x) * poseLerp;

        b.leftArm.rotation.x += ((isRising ? 0.52 : -0.48) - b.leftArm.rotation.x) * poseLerp;
        b.leftForearm.rotation.x += ((isRising ? -0.88 : -1.08) - b.leftForearm.rotation.x) * poseLerp;
        b.rightArm.rotation.x += ((isRising ? -0.82 : -0.52) - b.rightArm.rotation.x) * poseLerp;
        b.rightForearm.rotation.x += ((isRising ? -0.92 : -1.08) - b.rightForearm.rotation.x) * poseLerp;
        b.leftArm.rotation.y = -0.1;
        b.rightArm.rotation.y = 0.1;
        b.companion.position.z += (-b.hipsRestZ - b.companion.position.z) * poseLerp;
        b.companion.rotation.set(0, 0, 0);
      } else {
        this.runnerRig.bodyPivot.position.y = 0;

        const runCycle = this.runTime * this.physics.speed * 0.45;
        const sinVal = Math.sin(runCycle);
        const cosVal = Math.cos(runCycle);

        const targetTorsoRotX = isStumbling ? 0.34 : 0.18;
        const targetTorsoRotY = sinVal * 0.08;
        const targetHipsPosZ = b.hipsRestZ + Math.abs(sinVal) * 0.08;

        b.hips.position.z += (targetHipsPosZ - b.hips.position.z) * poseLerp;
        b.hips.rotation.y += (targetTorsoRotY - b.hips.rotation.y) * poseLerp;
        b.spine.rotation.x += (targetTorsoRotX - b.spine.rotation.x) * poseLerp;
        b.spine.rotation.y += (targetTorsoRotY * 0.5 - b.spine.rotation.y) * poseLerp;
        b.head.rotation.x += (-0.12 - b.head.rotation.x) * poseLerp;
        b.head.rotation.y += (-targetTorsoRotY - b.head.rotation.y) * poseLerp;

        b.leftThigh.rotation.x += (sinVal * 0.65 - b.leftThigh.rotation.x) * poseLerp;
        b.rightThigh.rotation.x += (-sinVal * 0.65 - b.rightThigh.rotation.x) * poseLerp;
        b.leftShin.rotation.x += ((0.2 + Math.max(0, cosVal) * 0.65) - b.leftShin.rotation.x) * poseLerp;
        b.rightShin.rotation.x += ((0.2 + Math.max(0, -cosVal) * 0.65) - b.rightShin.rotation.x) * poseLerp;

        b.leftArm.rotation.x += (-sinVal * 0.55 - b.leftArm.rotation.x) * poseLerp;
        b.leftArm.rotation.z += (-0.12 - b.leftArm.rotation.z) * poseLerp;
        b.leftForearm.rotation.x += ((-0.95 - Math.max(0, sinVal) * 0.25) - b.leftForearm.rotation.x) * poseLerp;

        b.rightArm.rotation.x += (sinVal * 0.55 - b.rightArm.rotation.x) * poseLerp;
        b.rightArm.rotation.z += (0.12 - b.rightArm.rotation.z) * poseLerp;
        b.rightForearm.rotation.x += ((-0.95 - Math.max(0, -sinVal) * 0.25) - b.rightForearm.rotation.x) * poseLerp;

        b.companion.position.z = -b.hipsRestZ + Math.abs(sinVal * 1.25) * 0.04;
        b.companion.rotation.set(0, 0, 0);
      }
    } else if (isSliding) {
      this.runnerRig.bodyPivot.rotation.set(0.65, 0, bankZ);
      this.runnerRig.bodyPivot.position.y = -0.12;
      this.runnerRig.leftLeg.rotation.x = -0.55;
      this.runnerRig.rightLeg.rotation.x = 0.35;
      this.runnerRig.leftArm.rotation.x = 0.8;
      this.runnerRig.rightArm.rotation.x = 0.8;
    } else if (this.hoverboardActive) {
      // Procedural Rig Hoverboard Sideways Surf Pose
      this.runnerRig.bodyPivot.rotation.set(0.08, 0.58, bankZ * 0.9);
      this.runnerRig.bodyPivot.position.y = 0.16 + Math.sin(this.runTime * 8) * 0.04;
      this.runnerRig.leftLeg.rotation.x = 0.22;
      this.runnerRig.rightLeg.rotation.x = -0.22;
      this.runnerRig.leftArm.rotation.set(-0.35, 0, -0.65);
      this.runnerRig.rightArm.rotation.set(0.35, 0, 0.65);
      this.runnerRig.torso.position.y = 0.92;
    } else if (!this.physics.grounded || isJetpack) {
      this.runnerRig.bodyPivot.rotation.set(isJetpack ? -0.32 : -0.14, 0, bankZ);
      this.runnerRig.bodyPivot.position.y = 0;
      this.runnerRig.leftLeg.rotation.x = 0.45;
      this.runnerRig.rightLeg.rotation.x = -0.55;
      this.runnerRig.leftArm.rotation.x = -1.0;
      this.runnerRig.rightArm.rotation.x = 0.6;
    } else {
      this.runnerRig.bodyPivot.rotation.set(isStumbling ? -0.26 : -0.12, 0, bankZ);
      this.runnerRig.bodyPivot.position.y = 0;
      const stride = this.physics.distance * 1.45;
      const swing = Math.sin(stride) * 0.95;
      this.runnerRig.leftLeg.rotation.x = swing;
      this.runnerRig.rightLeg.rotation.x = -swing;
      this.runnerRig.leftArm.rotation.x = -swing * 0.85;
      this.runnerRig.rightArm.rotation.x = swing * 0.85;
      this.runnerRig.torso.position.y = 0.92 + Math.abs(Math.cos(stride)) * 0.06;
    }

    const shadowScale = Math.max(0.28, (isSliding ? 0.68 : 0.55) - this.physics.y * 0.08);
    this.runnerRig.contactShadow.position.y = 0.015 - this.physics.y;
    this.runnerRig.contactShadow.scale.set(shadowScale, 1, shadowScale);
  }

  private updateCamera(dt: number): void {
    const damp = 1 - Math.exp(-8.5 * dt);
    const isSliding = isPlayerActivelySliding(this.physics);

    const introAlpha = Math.min(1, this.physics.introTimer / 1.65);
    const desiredX = this.physics.x * 0.68 + introAlpha * 1.35;
    const desiredY =
      3.72 + this.physics.y * 0.52 - (isSliding ? 0.25 : 0) - introAlpha * 0.45;
    const desiredZ = 6.95 + (this.physics.jetpackTimer > 0 ? 1.8 : 0) - introAlpha * 0.95;

    this.camera.position.x += (desiredX - this.camera.position.x) * damp;
    this.camera.position.y += (desiredY - this.camera.position.y) * damp;
    this.camera.position.z += (desiredZ - this.camera.position.z) * damp;

    const targetFov = Math.min(
      88,
      60 +
        ((this.physics.speed - 16) / 20) * 12 +
        (this.hoverboardActive ? 5 : 0) +
        (this.physics.iceBoostTimer > 0 ? 5 : 0) +
        (this.physics.jetpackTimer > 0 ? 7 : 0),
    );
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * damp;
      this.camera.updateProjectionMatrix();
    }

    // Track directional key light shadow frustum cleanly around the runner
    const shadowTargetX = this.physics.x * 0.5;
    this.keyLight.target.position.set(shadowTargetX, 0, -14);
    this.keyLight.position.set(
      shadowTargetX + this.sunOffset.x,
      this.sunOffset.y,
      -14 + this.sunOffset.z,
    );

    const laneDiff = laneToX(this.physics.targetLane) - this.physics.x;
    const targetRoll = THREE.MathUtils.clamp(-laneDiff * 0.028, -0.075, 0.075);
    this.cameraRoll += (targetRoll - this.cameraRoll) * (1 - Math.exp(-10 * dt));

    const traumaSq = this.shakeTrauma * this.shakeTrauma;
    const shake = traumaSq * 0.28;
    const sx = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;
    const traumaRoll = shake > 0.001 ? (Math.random() - 0.5) * traumaSq * 0.06 : 0;
    const curveLookX = getTrackCurveOffsetX(-18, this.curveStrength) * 0.55;
    this.camera.lookAt(
      this.physics.x * 0.42 + curveLookX + sx - introAlpha * 0.6,
      1.32 + this.physics.y * 0.4 + sy,
      -14 + introAlpha * 6,
    );
    this.camera.rotateZ(this.cameraRoll + traumaRoll);
    this.skyMesh.position.copy(this.camera.position);
  }

  private updateParticles(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.particleCount; i++) {
      const slot = this.particles[i];
      if (!slot.active) continue;
      dirty = true;
      slot.life += dt;
      if (slot.life >= slot.maxLife) {
        slot.active = false;
        this.scratchMatrix.makeTranslation(0, -99, 0);
        this.particleMesh.setMatrixAt(i, this.scratchMatrix);
        continue;
      }
      slot.vy -= 14 * dt;
      slot.x += slot.vx * dt;
      slot.y += slot.vy * dt;
      slot.z += slot.vz * dt;
      const scale = 1 - slot.life / slot.maxLife;
      this.scratchPos.set(slot.x, slot.y, slot.z);
      this.scratchScale.setScalar(Math.max(0.05, scale));
      this.scratchMatrix.compose(this.scratchPos, this.scratchQuat, this.scratchScale);
      this.particleMesh.setMatrixAt(i, this.scratchMatrix);
      this.particleMesh.setColorAt(i, slot.color);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private pushHud(force: boolean): void {
    void force;
    this.lastHudPush = performance.now();
    this.callbacks.onHudUpdate(this.getSnapshot());
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.softwareTimeoutId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.renderer.domElement.removeEventListener('touchstart', this.handleTouchStart);
    this.renderer.domElement.removeEventListener('touchend', this.handleTouchEnd);
    this.renderer.domElement.removeEventListener('touchcancel', this.handleTouchCancel);
    this.renderer.domElement.removeEventListener('dblclick', this.handleDoubleClick);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.sound.dispose();
    this.envRT?.dispose();
    this.pmremGenerator?.dispose();
    this.assetLoader.clear();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
