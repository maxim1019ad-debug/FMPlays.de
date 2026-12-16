import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ArrowLeft,
  Check,
  Compass,
  MapPin,
  Radio,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  GTA_BUILDINGS,
  GTA_COLLIDERS,
  GTA_FM_VERSION,
  GTA_PROPS,
  GTA_RADIO_STATIONS,
  GTA_SPOTS,
  computeGtaCameraPosition,
  createInitialGtaPlayerState,
  getNearestGtaSpot,
  interactWithGtaSpot,
  loadStoredGtaProgress,
  saveStoredGtaProgress,
  stepGtaPlayer,
  type GtaPlayerState,
  type GtaProgress,
  type GtaSpot,
} from '../data/gtaFm';
import { GtaFmAudio } from '../game/gtaFmAudio';
import type { GraphicsQuality, PortalSettings as PortalSettingsConfig } from '../utils/portalLogic';

interface GtaFmGameProps {
  playerName: string;
  audioEnabled: boolean;
  audioVolume: number;
  graphicsQuality: GraphicsQuality;
  lowSpecMode: boolean;
  onUpdatePortalSettings: (next: Partial<PortalSettingsConfig>) => void;
  onExit: () => void;
}

interface DialogueState {
  title: string;
  body: string;
  accentHex: number;
}

const MOVEMENT_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ShiftLeft',
  'ShiftRight',
  'Space',
]);

function createWindowTexture(baseHex: number, accentHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const base = new THREE.Color(baseHex);
    ctx.fillStyle = `#${base.getHexString()}`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // subtle facade bands
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < canvas.height; y += 32) {
      ctx.fillRect(0, y, canvas.width, 4);
    }

    const accent = new THREE.Color(accentHex);
    const cols = 4;
    const rows = 8;
    const cellW = canvas.width / cols;
    const cellH = canvas.height / rows;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const lit = Math.random() > 0.42;
        if (lit) {
          const warm = Math.random() > 0.5 ? accent : new THREE.Color(0xffe2a8);
          ctx.fillStyle = `#${warm.getHexString()}`;
          ctx.globalAlpha = 0.75 + Math.random() * 0.25;
        } else {
          ctx.fillStyle = '#0b1220';
          ctx.globalAlpha = 0.85;
        }
        const x = col * cellW + 4;
        const y = row * cellH + 7;
        ctx.fillRect(x, y, cellW - 8, cellH - 14);
      }
    }
    ctx.globalAlpha = 1;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export function GtaFmGame({
  playerName,
  audioEnabled,
  audioVolume,
  graphicsQuality,
  lowSpecMode,
  onUpdatePortalSettings,
  onExit,
}: GtaFmGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<GtaFmAudio | null>(null);
  const progressRef = useRef<GtaProgress>(loadStoredGtaProgress());
  const stateRef = useRef<GtaPlayerState>(createInitialGtaPlayerState());
  const nearestSpotRef = useRef<GtaSpot | null>(null);
  const dialogueOpenRef = useRef(false);
  const interactHandlerRef = useRef<() => void>(() => {});

  const [progress, setProgress] = useState<GtaProgress>(progressRef.current);
  const [nearbySpot, setNearbySpot] = useState<GtaSpot | null>(null);
  const [dialogue, setDialogue] = useState<DialogueState | null>(null);
  const [muted, setMuted] = useState(!audioEnabled);
  const [volume, setVolume] = useState(Math.max(0, Math.min(1, audioVolume)));
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [radioStationIndex, setRadioStationIndex] = useState(
    progressRef.current.radioStationIndex,
  );

  dialogueOpenRef.current = dialogue !== null;
  const activeStation = GTA_RADIO_STATIONS[radioStationIndex] ?? GTA_RADIO_STATIONS[0];

  useEffect(() => {
    const audio = new GtaFmAudio();
    audio.setMuted(muted);
    audio.setVolume(volume);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    audioRef.current?.setVolume(volume);
  }, [volume]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      onUpdatePortalSettings({ audioEnabled: !next });
      if (!next) {
        audioRef.current?.unlock();
        audioRef.current?.playUnlockChime();
      }
      return next;
    });
  }, [onUpdatePortalSettings]);

  const handleVolumeChange = useCallback(
    (nextVolume: number) => {
      const clamped = Math.max(0, Math.min(1, nextVolume));
      setVolume(clamped);
      onUpdatePortalSettings({ audioVolume: clamped });
    },
    [onUpdatePortalSettings],
  );

  const handleInteract = useCallback(() => {
    if (dialogueOpenRef.current) {
      setDialogue(null);
      return;
    }
    const spot = nearestSpotRef.current;
    if (!spot) return;
    const result = interactWithGtaSpot(spot, progressRef.current);
    progressRef.current = result.progress;
    setProgress(result.progress);
    saveStoredGtaProgress(result.progress);
    setDialogue({ title: result.title, body: result.body, accentHex: spot.accentHex });
    const audio = audioRef.current;
    audio?.playInteract();
    if (result.radioStation) {
      setRadioStationIndex(result.progress.radioStationIndex);
      audio?.playRadioTune(result.radioStation);
    } else if (spot.kind === 'mission') {
      audio?.playMissionAccept();
    } else if (result.firstVisit) {
      audio?.playSpotDiscovered();
    }
  }, []);
  interactHandlerRef.current = handleInteract;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const shadowsEnabled =
      !lowSpecMode && graphicsQuality !== 'low' && graphicsQuality !== 'medium';
    const renderer = new THREE.WebGLRenderer({
      antialias: !lowSpecMode,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowSpecMode ? 1 : 1.75));
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    renderer.shadowMap.enabled = shadowsEnabled;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b18);
    scene.fog = new THREE.FogExp2(0x070b18, 0.0115);

    const camera = new THREE.PerspectiveCamera(
      60,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.1,
      400,
    );

    const hemi = new THREE.HemisphereLight(0x7aa2ff, 0x1a1024, 1.2);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffb37a, 1.6);
    sun.position.set(28, 46, 22);
    if (shadowsEnabled) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -55;
      sun.shadow.camera.right = 55;
      sun.shadow.camera.top = 55;
      sun.shadow.camera.bottom = -55;
      sun.shadow.camera.far = 140;
    }
    scene.add(sun);

    // Ground + asphalt
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x0d1424, roughness: 1, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = shadowsEnabled;
    scene.add(ground);

    const roadMat = new THREE.MeshStandardMaterial({ color: 0x1b2334, roughness: 0.92 });
    const roadH = new THREE.Mesh(new THREE.PlaneGeometry(78, 8), roadMat);
    roadH.rotation.x = -Math.PI / 2;
    roadH.position.set(0, 0.02, 0);
    roadH.receiveShadow = shadowsEnabled;
    scene.add(roadH);
    const roadV = new THREE.Mesh(new THREE.PlaneGeometry(8, 78), roadMat);
    roadV.rotation.x = -Math.PI / 2;
    roadV.position.set(0, 0.021, 0);
    roadV.receiveShadow = shadowsEnabled;
    scene.add(roadV);

    // Sidewalks
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x2a3145, roughness: 0.95 });
    addBox(scene, 78, 0.14, 3, sidewalkMat, 0, 0.07, 5.6);
    addBox(scene, 78, 0.14, 3, sidewalkMat, 0, 0.07, -5.6);
    addBox(scene, 3, 0.14, 78, sidewalkMat, 5.6, 0.07, 0);
    addBox(scene, 3, 0.14, 78, sidewalkMat, -5.6, 0.07, 0);

    // Lane markings
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let i = -36; i <= 36; i += 5) {
      if (Math.abs(i) < 6) continue;
      addBox(scene, 1.5, 0.02, 0.16, lineMat, i, 0.05, 0);
      addBox(scene, 0.16, 0.02, 1.5, lineMat, 0, 0.05, i);
    }
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
    for (let i = -3; i <= 3; i += 1) {
      if (Math.abs(i) < 0.6) continue;
      addBox(scene, 0.5, 0.02, 1.4, stripeMat, i * 1.15, 0.05, 4.8);
      addBox(scene, 0.5, 0.02, 1.4, stripeMat, i * 1.15, 0.05, -4.8);
      addBox(scene, 1.4, 0.02, 0.5, stripeMat, 4.8, 0.05, i * 1.15);
      addBox(scene, 1.4, 0.02, 0.5, stripeMat, -4.8, 0.05, i * 1.15);
    }

    // Harbor water in the north
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 30),
      new THREE.MeshStandardMaterial({
        color: 0x0a2a45,
        roughness: 0.25,
        metalness: 0.7,
        emissive: 0x052138,
        emissiveIntensity: 0.6,
      }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.01, -55);
    scene.add(water);

    // Buildings with procedural lit-window facades
    const windowTextureCache = new Map<string, THREE.CanvasTexture>();
    for (const b of GTA_BUILDINGS) {
      const key = `${b.colorHex}-${b.accentHex}`;
      let texture = windowTextureCache.get(key);
      if (!texture) {
        texture = createWindowTexture(b.colorHex, b.accentHex);
        windowTextureCache.set(key, texture);
      }
      texture.repeat.set(Math.max(1, Math.round(b.width / 7)), Math.max(1, Math.round(b.height / 5)));
      const material = new THREE.MeshStandardMaterial({
        map: texture,
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.1,
        emissive: 0xffffff,
        emissiveMap: texture,
        emissiveIntensity: 0.4,
      });
      const mesh = addBox(scene, b.width, b.height, b.depth, material, b.x, b.height / 2 + 0.1, b.z);
      mesh.castShadow = shadowsEnabled;
      mesh.receiveShadow = shadowsEnabled;

      const accentMat = new THREE.MeshStandardMaterial({
        color: b.accentHex,
        emissive: b.accentHex,
        emissiveIntensity: 1.1,
        roughness: 0.4,
      });
      addBox(scene, b.width + 0.5, 0.32, b.depth + 0.5, accentMat, b.x, b.height + 0.25, b.z);
      // Rooftop unit for silhouette variety
      addBox(
        scene,
        b.width * 0.28,
        1.2,
        b.depth * 0.28,
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 }),
        b.x - b.width * 0.2,
        b.height + 1.0,
        b.z + b.depth * 0.15,
      );
    }

    // Props
    for (const prop of GTA_PROPS) {
      if (prop.kind === 'lamp') {
        const group = new THREE.Group();
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.07, 0.09, 4.2, 8),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 }),
        );
        pole.position.y = 2.1;
        group.add(pole);
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 12, 12),
          new THREE.MeshStandardMaterial({
            color: 0xffd28a,
            emissive: 0xffb347,
            emissiveIntensity: 1.6,
          }),
        );
        bulb.position.y = 4.25;
        group.add(bulb);
        group.position.set(prop.x, 0.14, prop.z);
        scene.add(group);
      } else if (prop.kind === 'palm') {
        const group = new THREE.Group();
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.22, 3.6, 8),
          new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 }),
        );
        trunk.position.y = 1.8;
        group.add(trunk);
        const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
        for (let i = 0; i < 5; i++) {
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), leafMat);
          leaf.scale.set(2.4, 0.18, 0.7);
          leaf.position.set(
            Math.cos((i / 5) * Math.PI * 2) * 0.85,
            3.65,
            Math.sin((i / 5) * Math.PI * 2) * 0.85,
          );
          leaf.rotation.y = (i / 5) * Math.PI * 2;
          leaf.rotation.z = 0.28;
          group.add(leaf);
        }
        group.position.set(prop.x, 0.14, prop.z);
        scene.add(group);
      } else if (prop.kind === 'car') {
        const group = new THREE.Group();
        const bodyColor = prop.colorHex ?? 0xf43f5e;
        const bodyMat = new THREE.MeshStandardMaterial({
          color: bodyColor,
          roughness: 0.35,
          metalness: 0.55,
        });
        const body = addBox(group, 1.9, 0.55, 4.0, bodyMat, 0, 0.72, 0);
        body.castShadow = shadowsEnabled;
        const cabin = addBox(
          group,
          1.62,
          0.52,
          1.9,
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.6 }),
          0,
          1.24,
          -0.15,
        );
        cabin.castShadow = shadowsEnabled;
        const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0b0f18, roughness: 0.85 });
        const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12);
        for (const [wx, wz] of [
          [-0.95, 1.25],
          [0.95, 1.25],
          [-0.95, -1.25],
          [0.95, -1.25],
        ]) {
          const wheel = new THREE.Mesh(wheelGeo, wheelMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(wx, 0.36, wz);
          group.add(wheel);
        }
        const headMat = new THREE.MeshStandardMaterial({
          color: 0xfff7cc,
          emissive: 0xffe28a,
          emissiveIntensity: 1.5,
        });
        addBox(group, 0.38, 0.16, 0.08, headMat, -0.62, 0.78, 2.02);
        addBox(group, 0.38, 0.16, 0.08, headMat, 0.62, 0.78, 2.02);
        const tailMat = new THREE.MeshStandardMaterial({
          color: 0xff4d5e,
          emissive: 0xff2d45,
          emissiveIntensity: 1.2,
        });
        addBox(group, 0.38, 0.14, 0.08, tailMat, -0.62, 0.8, -2.02);
        addBox(group, 0.38, 0.14, 0.08, tailMat, 0.62, 0.8, -2.02);
        group.position.set(prop.x, 0.02, prop.z);
        group.rotation.y = prop.rotation ?? 0;
        scene.add(group);
      } else if (prop.kind === 'tower') {
        const towerMat = new THREE.MeshStandardMaterial({
          color: prop.colorHex ?? 0x22d3ee,
          emissive: prop.colorHex ?? 0x22d3ee,
          emissiveIntensity: 0.9,
          metalness: 0.5,
          roughness: 0.35,
        });
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.7, 26, 8), towerMat);
        mast.position.set(prop.x, 6.2 + 13, prop.z);
        scene.add(mast);
        for (const ringY of [12, 18, 24]) {
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(1.0 - (ringY - 12) * 0.04, 0.07, 6, 20),
            towerMat,
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.set(prop.x, ringY, prop.z);
          scene.add(ring);
        }
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(0.4, 12, 12),
          new THREE.MeshStandardMaterial({
            color: 0xff3b5c,
            emissive: 0xff2244,
            emissiveIntensity: 2,
          }),
        );
        beacon.position.set(prop.x, 32.5, prop.z);
        scene.add(beacon);
      }
    }

    // Spot markers
    const spotMarkers = new Map<
      string,
      { group: THREE.Group; ring: THREE.Mesh; crystal: THREE.Mesh; glow: THREE.Mesh }
    >();
    for (const spot of GTA_SPOTS) {
      const group = new THREE.Group();
      group.position.set(spot.x, 0.16, spot.z);
      const ringMat = new THREE.MeshBasicMaterial({ color: spot.accentHex });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.075, 8, 32), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06;
      group.add(ring);
      const glowMat = new THREE.MeshBasicMaterial({
        color: spot.accentHex,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
      });
      const glow = new THREE.Mesh(new THREE.CircleGeometry(1.12, 32), glowMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.04;
      group.add(glow);
      const crystalMat = new THREE.MeshStandardMaterial({
        color: spot.accentHex,
        emissive: spot.accentHex,
        emissiveIntensity: 1.4,
        roughness: 0.2,
        metalness: 0.3,
      });
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), crystalMat);
      crystal.position.y = 2.3;
      group.add(crystal);
      const light = new THREE.PointLight(spot.accentHex, 1.4, 7);
      light.position.y = 1.4;
      group.add(light);
      scene.add(group);
      spotMarkers.set(spot.id, { group, ring, crystal, glow });
    }

    // Player model
    const playerGroup = new THREE.Group();
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.55 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2c18b, roughness: 0.7 });
    const backpackMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.6 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.62, 6, 12), jacketMat);
    torso.position.y = 1.12;
    torso.castShadow = shadowsEnabled;
    playerGroup.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), skinMat);
    head.position.y = 1.78;
    head.castShadow = shadowsEnabled;
    playerGroup.add(head);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      backpackMat,
    );
    cap.position.y = 1.84;
    playerGroup.add(cap);
    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.2), backpackMat);
    backpack.position.set(0, 1.15, -0.32);
    playerGroup.add(backpack);

    const legLeft = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.62, 0.2), pantsMat);
    legLeft.position.set(-0.16, 0.48, 0);
    legLeft.castShadow = shadowsEnabled;
    playerGroup.add(legLeft);
    const legRight = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.62, 0.2), pantsMat);
    legRight.position.set(0.16, 0.48, 0);
    legRight.castShadow = shadowsEnabled;
    playerGroup.add(legRight);
    const armLeft = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.52, 0.15), jacketMat);
    armLeft.position.set(-0.4, 1.16, 0);
    playerGroup.add(armLeft);
    const armRight = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.52, 0.15), jacketMat);
    armRight.position.set(0.4, 1.16, 0);
    playerGroup.add(armRight);
    scene.add(playerGroup);

    const blobShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.56, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38 }),
    );
    blobShadow.rotation.x = -Math.PI / 2;
    blobShadow.position.y = 0.03;
    scene.add(blobShadow);

    // Camera orbit state
    const camState = {
      yaw: 0,
      pitch: 0.34,
      distance: 7.4,
      dragging: false,
      lastX: 0,
      lastY: 0,
    };
    const targetVec = new THREE.Vector3();
    const desiredCam = new THREE.Vector3();
    camera.position.set(0, 4, 34);
    camera.lookAt(0, 1.7, 26);

    const keys = new Set<string>();
    let rafId = 0;
    let lastTime = performance.now();
    let stepAccumulator = 0;
    let elapsed = 0;

    const unlockAudio = () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.unlock();
      setAudioUnlocked(audio.isUnlocked);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (MOVEMENT_KEYS.has(event.code)) event.preventDefault();
      unlockAudio();
      if (event.repeat) return;
      keys.add(event.code);
      if (event.code === 'KeyE' || event.code === 'Enter') {
        interactHandlerRef.current();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      keys.delete(event.code);
    };
    const onWindowBlur = () => keys.clear();

    const onPointerDown = (event: PointerEvent) => {
      unlockAudio();
      camState.dragging = true;
      camState.lastX = event.clientX;
      camState.lastY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!camState.dragging) return;
      const dx = event.clientX - camState.lastX;
      const dy = event.clientY - camState.lastY;
      camState.lastX = event.clientX;
      camState.lastY = event.clientY;
      camState.yaw -= dx * 0.0055;
      camState.pitch = Math.max(0.1, Math.min(1.05, camState.pitch + dy * 0.004));
    };
    const onPointerUp = (event: PointerEvent) => {
      camState.dragging = false;
      if (renderer.domElement.hasPointerCapture(event.pointerId)) {
        renderer.domElement.releasePointerCapture(event.pointerId);
      }
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      camState.distance = Math.max(4.2, Math.min(12, camState.distance + event.deltaY * 0.004));
    };
    const onContextMenu = (event: Event) => event.preventDefault();
    const onResize = () => {
      const w = container.clientWidth || 1280;
      const h = container.clientHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('resize', onResize);

    const isPressed = (...codes: string[]) => codes.some((code) => keys.has(code));

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      const input = {
        forward: isPressed('KeyW', 'ArrowUp'),
        back: isPressed('KeyS', 'ArrowDown'),
        left: isPressed('KeyA', 'ArrowLeft'),
        right: isPressed('KeyD', 'ArrowRight'),
        sprint: isPressed('ShiftLeft', 'ShiftRight'),
        cameraYaw: camState.yaw,
      };
      const next = stepGtaPlayer(stateRef.current, input, dt, GTA_COLLIDERS);
      stateRef.current = next;

      playerGroup.position.set(next.x, 0.16, next.z);
      playerGroup.rotation.y = next.yaw;
      const swing = next.moving ? Math.sin(next.bobTime * 4.6) : 0;
      legLeft.rotation.x = swing * 0.75;
      legRight.rotation.x = -swing * 0.75;
      armLeft.rotation.x = -swing * 0.55;
      armRight.rotation.x = swing * 0.55;
      torso.position.y = 1.12 + Math.abs(swing) * 0.035;
      blobShadow.position.set(next.x, 0.035, next.z);

      // Footsteps sound
      const speed = Math.hypot(next.vx, next.vz);
      if (speed > 0.6) {
        stepAccumulator += speed * dt;
        const stride = next.sprinting ? 2.35 : 1.7;
        if (stepAccumulator >= stride) {
          stepAccumulator = 0;
          audioRef.current?.playFootstep(next.sprinting);
        }
      } else {
        stepAccumulator = Math.min(stepAccumulator, 0.8);
      }

      // Spot proximity
      const nearest = getNearestGtaSpot(next.x, next.z, GTA_SPOTS);
      const nearestId = nearest?.id ?? null;
      const currentNearestId = nearestSpotRef.current?.id ?? null;
      if (nearestId !== currentNearestId) {
        nearestSpotRef.current = nearest;
        setNearbySpot(nearest);
      }

      // Animate spot markers
      let idx = 0;
      for (const spot of GTA_SPOTS) {
        const marker = spotMarkers.get(spot.id);
        if (!marker) continue;
        const visited = progressRef.current.visitedSpotIds.includes(spot.id);
        marker.crystal.position.y = 2.25 + Math.sin(elapsed * 2 + idx * 1.3) * 0.18;
        marker.crystal.rotation.y = elapsed * 1.2 + idx;
        marker.ring.rotation.z = elapsed * 0.5 * (idx % 2 === 0 ? 1 : -1);
        const ringMat = marker.ring.material as THREE.MeshBasicMaterial;
        const glowMat = marker.glow.material as THREE.MeshBasicMaterial;
        const crystalMat = marker.crystal.material as THREE.MeshStandardMaterial;
        const targetColor = visited ? 0x34d399 : spot.accentHex;
        ringMat.color.setHex(targetColor);
        glowMat.color.setHex(targetColor);
        glowMat.opacity = visited ? 0.1 : 0.22;
        crystalMat.emissive.setHex(targetColor);
        crystalMat.emissiveIntensity = visited ? 0.65 : 1.4;
        idx++;
      }

      // Third-person camera follow
      targetVec.set(next.x, 1.7, next.z);
      const camPos = computeGtaCameraPosition(
        { x: targetVec.x, y: targetVec.y, z: targetVec.z },
        camState.yaw,
        camState.pitch,
        camState.distance,
      );
      desiredCam.set(camPos.x, Math.max(1.1, camPos.y), camPos.z);
      const lerpFactor = 1 - Math.exp(-9 * dt);
      camera.position.lerp(desiredCam, lerpFactor);
      camera.lookAt(targetVec);

      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      for (const texture of windowTextureCache.values()) texture.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) {
          material.forEach((m) => m.dispose());
        } else {
          material?.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowSpecMode, graphicsQuality]);

  return (
    <div
      data-testid="gta-fm-game"
      className="relative h-[100dvh] w-full overflow-hidden bg-[#070b18] text-white select-none"
    >
      <div ref={mountRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />

      {/* HUD */}
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="pointer-events-auto max-w-[280px] rounded-2xl border border-sky-400/30 bg-[#08101c]/85 p-3.5 sm:p-4 backdrop-blur">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-gradient-to-r from-fuchsia-500 to-amber-400 px-2 py-0.5 text-[10px] font-black text-[#08101c] uppercase">
                GTA FM · Etappe 1 · {GTA_FM_VERSION}
              </span>
            </div>
            <h1 className="mt-2 font-display text-lg sm:text-xl font-extrabold leading-tight text-white">
              Neon Bay · Hafenblock
            </h1>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Spieler: {playerName || 'Runner'} · Startbereich für Fahrzeuge, Story &amp; neue Stadtteile
            </p>

            <div className="mt-3 flex items-center justify-between text-[11px] font-bold text-sky-200 uppercase">
              <span className="flex items-center gap-1.5">
                <Compass className="h-3.5 w-3.5" /> Orte erkundet
              </span>
              <span className="font-mono text-white">
                {progress.visitedSpotIds.length}/{GTA_SPOTS.length}
              </span>
            </div>
            <ul className="mt-2 space-y-1">
              {GTA_SPOTS.map((spot) => {
                const visited = progress.visitedSpotIds.includes(spot.id);
                return (
                  <li
                    key={spot.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      nearbySpot?.id === spot.id
                        ? 'border-sky-300/70 bg-[#152946] text-white'
                        : 'border-sky-400/15 bg-[#0b1524] text-slate-300'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: `#${spot.accentHex.toString(16).padStart(6, '0')}` }}
                      />
                      <span className="truncate">{spot.name}</span>
                    </span>
                    {visited ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    )}
                  </li>
                );
              })}
            </ul>
            {progress.activeMissionId === 'first-contact' && (
              <p className="mt-2 rounded-lg border border-amber-400/40 bg-amber-950/40 px-2.5 py-1.5 text-[11px] font-bold text-amber-200">
                Aktive Story: Paket zur Hafen-Promenade bringen (Etappe 2)
              </p>
            )}
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={onExit}
              data-testid="gta-fm-exit-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-[#08101c]/90 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-[#122033] hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Zurück zum Portal
            </button>

            <div className="w-[210px] rounded-2xl border border-sky-400/30 bg-[#08101c]/90 p-3 backdrop-blur">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-sky-200 uppercase">Sound</span>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  data-testid="gta-fm-mute-btn"
                  aria-pressed={muted}
                  aria-label={muted ? 'Sound einschalten' : 'Sound stummschalten'}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-extrabold ${
                    muted
                      ? 'border-rose-400/50 bg-rose-950/60 text-rose-200'
                      : 'border-emerald-400/40 bg-emerald-950/40 text-emerald-200'
                  }`}
                >
                  {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  {muted ? 'Stumm' : 'An'}
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Volume2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="GTA FM Lautstärke"
                  data-testid="gta-fm-volume-slider"
                  className="h-1.5 w-full accent-sky-400"
                />
                <span className="w-9 shrink-0 text-right font-mono text-[10px] text-slate-300">
                  {Math.round(volume * 100)}%
                </span>
              </div>
              <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-sky-400/15 bg-[#0b1524] px-2.5 py-1.5">
                <Radio className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-bold text-white">{activeStation.name}</p>
                  <p className="truncate text-[10px] text-slate-400">
                    {activeStation.frequency} MHz · {activeStation.tagline}
                  </p>
                </div>
              </div>
              {!audioUnlocked && (
                <p className="mt-2 text-[10px] leading-snug text-amber-200/90">
                  Klicke ins Spiel oder drücke eine Taste, um Stadt-Sound zu aktivieren.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center gap-2">
          {dialogue && (
            <div
              data-testid="gta-fm-dialogue"
              className="pointer-events-auto w-full max-w-xl rounded-2xl border bg-[#08101c]/95 p-4 shadow-2xl backdrop-blur"
              style={{
                borderColor: `#${dialogue.accentHex.toString(16).padStart(6, '0')}88`,
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-display text-base sm:text-lg font-extrabold text-white">
                  {dialogue.title}
                </h2>
                <button
                  type="button"
                  onClick={() => setDialogue(null)}
                  aria-label="Dialog schließen"
                  className="rounded-lg border border-slate-700 bg-[#122033] p-1.5 text-slate-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-200">{dialogue.body}</p>
              <p className="mt-2 text-[10px] font-bold text-sky-300/80 uppercase">
                [E] oder Button zum Schließen
              </p>
            </div>
          )}

          {!dialogue && nearbySpot && (
            <button
              type="button"
              onClick={handleInteract}
              data-testid="gta-fm-interact-btn"
              className="pointer-events-auto flex items-center gap-2 rounded-xl border border-sky-300/60 bg-[#08101c]/90 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-xl backdrop-blur hover:bg-[#122033]"
            >
              <span className="rounded-md bg-sky-400 px-1.5 py-0.5 font-mono text-[11px] font-black text-[#08101c]">
                E
              </span>
              <span>
                {nearbySpot.prompt} · {nearbySpot.name}
              </span>
            </button>
          )}

          <div className="rounded-xl border border-sky-400/15 bg-[#08101c]/75 px-3 py-1.5 text-center text-[10px] sm:text-[11px] text-slate-300 backdrop-blur">
            <span className="font-mono font-bold text-white">WASD / Pfeile</span> Bewegen ·{' '}
            <span className="font-mono font-bold text-white">Shift</span> Sprint ·{' '}
            <span className="font-mono font-bold text-white">Maus ziehen</span> Kamera ·{' '}
            <span className="font-mono font-bold text-white">Mausrad</span> Zoom ·{' '}
            <span className="font-mono font-bold text-white">E</span> Interagieren
          </div>
        </div>
      </div>
    </div>
  );
}
