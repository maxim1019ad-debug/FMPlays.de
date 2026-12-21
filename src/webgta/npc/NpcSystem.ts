import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { EventBus } from '../core/EventBus';
import type { WebGtaEvents } from '../core/events';
import type { InputManager } from '../core/InputManager';
import type { SaveManager } from '../save/SaveManager';
import {
  chooseDialogueOption,
  currentDialogueGift,
  currentDialogueNode,
  startDialogue,
  type DialogueSession,
} from './dialogueState';
import { NPCS, getNpcById, type NpcDef, type NpcSpeaker } from './npcData';
import { NpcDialogueUi } from './NpcDialogueUi';
import type { NpcLlmChat } from './NpcLlmChat';
import { NpcSim, type NpcAgent } from './npcSim';

/** Modell der echten Charaktere aus pedestrians.glb (4 Figuren, ohne Skelett). */
export const NPC_MODEL_URL = '/assets/webgta/characters/pedestrians.glb';
/** Sprech-Reichweite zu Fuß in Metern. */
export const NPC_TALK_RANGE = 3.0;
/** Drehung des GLB-Modells auf die Vorwärtsrichtung (+Z) der Simulation. */
const MODEL_YAW = 0;
/** Arme der GLB-Figuren hängen in T-Pose – werden um die Schulter nach unten gedreht. */
const ARM_DOWN_ANGLE = 1.15;
const ARM_SHOULDER_X = 0.17;
const ARM_SHOULDER_Y = 0.655;

export interface NpcWorldView {
  getGroundHeight(x: number, z: number): number;
}

export interface NpcPlayerContext {
  playerX: number;
  playerZ: number;
  onFoot: boolean;
  weaponDrawn: boolean;
  vehicleX: number;
  vehicleZ: number;
  vehicleSpeed: number;
  hours: number;
}

export interface NpcSystemOptions {
  scene: THREE.Scene;
  root: HTMLElement;
  world: NpcWorldView;
  input: InputManager;
  bus: EventBus<WebGtaEvents>;
  save: SaveManager;
  getContext(): NpcPlayerContext;
  /** true, solange Laden/Tür/Innenraum E für sich braucht. */
  isInteractionBlocked(): boolean;
  /** true, wenn Pause/Menü offen ist – ein Gespräch wird dann geschlossen. */
  isPaused?(): boolean;
  isTouch(): boolean;
  /** Wird beim Öffnen/Schließen eines Gesprächs gerufen (Touch/Input umschalten). */
  onDialogueChange?(open: boolean): void;
  /** Optionaler KI-Gesprächs-Dienst (WebLLM/WebGPU); ohne ihn bleiben feste Antworten. */
  llm?: NpcLlmChat;
  /** Spielt die echte Stimme eines wichtigen NPCs (öffentlich-rechtliche Aufnahme). */
  playNpcVoice?(npc: NpcSpeaker): void;
  /** Aktuelle Spielzeit in Stunden (für den KI-Prompt). */
  getHours?(): number;
  /** Aktuelle Fahndungsstufe (für den KI-Prompt). */
  getWantedLevel?(): number;
}

interface NpcTemplate {
  geometry: THREE.BufferGeometry;
  map: THREE.Texture | null;
}

/**
 * Dreht die T-Pose-Arme der statischen GLB-Figuren um die Schulter nach unten
 * (annähernd natürliche Armhaltung; die Modelle haben kein Skelett).
 */
function lowerArms(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  const cos = Math.cos(ARM_DOWN_ANGLE);
  const sin = Math.sin(ARM_DOWN_ANGLE);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(x);
    if (ax <= ARM_SHOULDER_X) continue;
    const blend = Math.min(1, (ax - ARM_SHOULDER_X) / 0.07);
    const vx = ax - ARM_SHOULDER_X;
    const vy = y - ARM_SHOULDER_Y;
    const nx = ARM_SHOULDER_X + vx * cos + vy * sin;
    const ny = ARM_SHOULDER_Y - vx * sin + vy * cos;
    const fx = x < 0 ? -nx : nx;
    pos.setXYZ(i, x + (fx - x) * blend, y + (ny - y) * blend, z);
  }
  pos.needsUpdate = true;
}

interface NpcVisual {
  def: NpcDef;
  group: THREE.Group;
  pivot: THREE.Group;
  mesh: THREE.Mesh | null;
  fallbackMesh: THREE.Mesh | null;
  material: THREE.MeshStandardMaterial | null;
}

export class NpcSystem {
  readonly root = new THREE.Group();
  readonly sim: NpcSim;

  private readonly opts: NpcSystemOptions;
  private readonly ui: NpcDialogueUi;
  private readonly visuals: NpcVisual[] = [];
  private readonly templates: Array<NpcTemplate | null> = [null, null, null, null];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly unsubscribers: Array<() => void> = [];

  private session: DialogueSession | null = null;
  private dialogueOpen = false;
  private wasMet = false;
  private nearNpc: NpcDef | null = null;
  private modelsLoaded = false;
  private disposed = false;
  private llmAnswer: string | null = null;
  private llmPending = false;
  private llmSource: 'llm' | 'fallback' | null = null;
  private llmNote: string | null = null;
  private llmRequestSeq = 0;
  private readonly unsubLlm: (() => void) | null = null;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Escape' || !this.dialogueOpen || event.repeat) return;
    event.preventDefault();
    this.closeDialogue(true);
  };

  constructor(options: NpcSystemOptions) {
    this.opts = options;
    this.root.name = 'NpcSystem';
    this.sim = new NpcSim(NPCS);
    options.scene.add(this.root);

    this.ui = new NpcDialogueUi(options.root, {
      onChoose: (index) => this.choose(index),
      onEnd: () => this.closeDialogue(true),
      onPromptClick: () => {
        if (this.nearNpc && !this.dialogueOpen) this.openDialogue(this.nearNpc.id);
      },
      onFreeText: (text) => this.sendFreeText(text),
    });
    if (options.llm) {
      const llm = options.llm;
      this.unsubLlm = llm.subscribe(() => {
        if (this.dialogueOpen) this.ui.setLlmStatus(llm.getStatus().text);
      });
    }

    for (const agent of this.sim.agents) {
      const visual = this.createVisual(agent.def);
      this.visuals.push(visual);
    }

    window.addEventListener('keydown', this.handleKeyDown);
    this.unsubscribers.push(
      options.bus.on('onWeaponFire', ({ origin, silenced }) => {
        this.sim.panicWave(origin.x, origin.z, silenced === true ? 10 : 30);
      }),
    );
    this.unsubscribers.push(
      options.bus.on('onVehicleExplode', ({ position }) => {
        this.sim.panicWave(position.x, position.z, 34);
      }),
    );
  }

  // ------------------------------------------------------------------ Modelle

  /** Lädt die echten Character-Modelle (Fallback bleibt eine einfache Figur). */
  async loadModels(): Promise<void> {
    if (this.modelsLoaded || this.disposed) return;
    this.modelsLoaded = true;
    let gltf: { scene: THREE.Group } | null = null;
    try {
      const loader = new GLTFLoader();
      gltf = (await loader.loadAsync(NPC_MODEL_URL)) as unknown as { scene: THREE.Group };
    } catch (error) {
      console.warn('[WebGTA NPC] Character-Modell konnte nicht geladen werden, nutze Fallback.', error);
      return;
    }
    if (this.disposed || !gltf) return;
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) meshes.push(mesh);
    });
    // Reihenfolge der Figuren = Mesh-Reihenfolge (Object_0..Object_3).
    meshes.sort((a, b) => a.name.localeCompare(b.name));
    for (let i = 0; i < 4 && i < meshes.length; i += 1) {
      const src = meshes[i]!;
      const geo = src.geometry.clone();
      geo.applyMatrix4(src.matrixWorld);
      geo.computeBoundingBox();
      const box = geo.boundingBox;
      if (!box) continue;
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const height = Math.max(0.1, size.y);
      // Auf Fußposition zentrieren und auf Höhe 1 normieren (Skalierung je NPC).
      const normalize = new THREE.Matrix4()
        .makeScale(1 / height, 1 / height, 1 / height)
        .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
      geo.applyMatrix4(normalize);
      lowerArms(geo);
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      const material = Array.isArray(src.material) ? src.material[0] : src.material;
      const map =
        material && 'map' in material && (material as THREE.MeshStandardMaterial).map
          ? (material as THREE.MeshStandardMaterial).map
          : null;
      const template: NpcTemplate = { geometry: geo, map };
      this.templates[i] = template;
      this.geometries.push(geo);
    }
    for (const visual of this.visuals) this.applyTemplate(visual);
  }

  private createVisual(def: NpcDef): NpcVisual {
    const group = new THREE.Group();
    group.name = `Npc:${def.id}`;
    const pivot = new THREE.Group();
    group.add(pivot);

    const fallbackGeo = new THREE.CapsuleGeometry(0.21, 0.78, 4, 8);
    fallbackGeo.translate(0, 0.6, 0);
    this.geometries.push(fallbackGeo);
    const fallbackMat = new THREE.MeshStandardMaterial({ color: def.tint, roughness: 0.85, metalness: 0 });
    this.materials.push(fallbackMat);
    const fallbackMesh = new THREE.Mesh(fallbackGeo, fallbackMat);
    fallbackMesh.name = 'NpcFallback';
    fallbackMesh.position.y = 0.02;
    pivot.add(fallbackMesh);

    pivot.add(this.createAccessory(def));
    this.root.add(group);
    return { def, group, pivot, mesh: null, fallbackMesh, material: null };
  }

  private applyTemplate(visual: NpcVisual): void {
    const template = this.templates[visual.def.model];
    if (!template || visual.mesh) return;
    const material = new THREE.MeshStandardMaterial({
      color: visual.def.tint,
      map: template.map,
      roughness: 0.82,
      metalness: 0.02,
    });
    this.materials.push(material);
    const mesh = new THREE.Mesh(template.geometry, material);
    mesh.name = 'NpcBody';
    mesh.scale.setScalar(1);
    const holder = new THREE.Group();
    holder.rotation.y = MODEL_YAW;
    holder.add(mesh);
    visual.pivot.add(holder);
    visual.mesh = mesh;
    visual.material = material;
    if (visual.fallbackMesh) {
      visual.fallbackMesh.visible = false;
      visual.fallbackMesh.removeFromParent();
    }
    visual.pivot.scale.setScalar(visual.def.height);
    visual.group.updateMatrixWorld(true);
  }

  private createAccessory(def: NpcDef): THREE.Group {
    const group = new THREE.Group();
    group.name = `NpcAccessory:${def.id}`;
    if (def.accessory === 'none') return group;
    const mat = new THREE.MeshStandardMaterial({ color: def.accentColor, roughness: 0.75, metalness: 0.02 });
    this.materials.push(mat);
    const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number): void => {
      this.geometries.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      group.add(mesh);
    };
    if (def.accessory === 'cap') {
      add(new THREE.BoxGeometry(0.27, 0.09, 0.27), 0, 0.93, 0);
      add(new THREE.BoxGeometry(0.25, 0.03, 0.15), 0, 0.9, 0.16);
    } else if (def.accessory === 'beanie') {
      const geo = new THREE.CylinderGeometry(0.13, 0.145, 0.14, 10);
      add(geo, 0, 0.92, 0);
    } else if (def.accessory === 'backpack') {
      add(new THREE.BoxGeometry(0.24, 0.3, 0.12), 0, 0.55, -0.17);
    } else if (def.accessory === 'bag') {
      add(new THREE.BoxGeometry(0.2, 0.22, 0.1), 0.22, 0.4, 0.02);
      add(new THREE.BoxGeometry(0.03, 0.5, 0.04), 0.18, 0.62, 0.02);
    }
    return group;
  }

  // ------------------------------------------------------------------ Gespräch

  get isDialogueOpen(): boolean {
    return this.dialogueOpen;
  }

  get currentSession(): DialogueSession | null {
    return this.session;
  }

  openDialogue(id: string): boolean {
    if (this.disposed || this.dialogueOpen) return false;
    const npc = getNpcById(id);
    if (!npc) return false;
    if (!this.sim.startTalking(id)) return false;
    this.session = startDialogue(npc);
    this.wasMet = this.opts.save.state.npcs.met.includes(id);
    this.opts.save.markNpcMet(id);
    this.dialogueOpen = true;
    this.nearNpc = npc;
    this.llmRequestSeq += 1;
    this.llmAnswer = null;
    this.llmPending = false;
    this.llmSource = null;
    this.llmNote = null;
    this.opts.llm?.resetConversation(id);
    this.opts.llm?.onDialogueOpen();
    this.opts.playNpcVoice?.(npc);
    this.ui.setPrompt(null, this.opts.isTouch());
    this.opts.onDialogueChange?.(true);
    this.renderSession();
    return true;
  }

  private choose(index: number): void {
    if (!this.dialogueOpen || !this.session) return;
    const npc = getNpcById(this.session.npcId);
    if (!npc) return;
    const next = chooseDialogueOption(npc, this.session, index);
    if (next === this.session || next.nodeId === this.session.nodeId) return;
    this.llmRequestSeq += 1;
    this.llmAnswer = null;
    this.llmPending = false;
    this.llmSource = null;
    this.llmNote = null;
    this.session = next;
    this.renderSession();
  }

  /** Freie Antwort im KI-Modus; bei Timeout/Fehler kommt der feste Satz des Knotens. */
  private sendFreeText(text: string): void {
    if (!this.dialogueOpen || !this.session) return;
    const llm = this.opts.llm;
    const npc = getNpcById(this.session.npcId);
    if (!llm || !npc) return;
    const node = currentDialogueNode(npc, this.session);
    const fallbackText = node?.text ?? '';
    const seq = this.llmRequestSeq + 1;
    this.llmRequestSeq = seq;
    this.llmPending = true;
    this.llmAnswer = null;
    this.llmSource = null;
    this.llmNote = null;
    this.renderSession();
    const ctx = {
      npcName: npc.name,
      role: npc.role,
      district: npc.district,
      bio: npc.bio,
      locationLabel: npc.district,
      hours: this.opts.getHours?.() ?? this.opts.getContext().hours,
      wantedLevel: this.opts.getWantedLevel?.() ?? this.opts.save.state.wanted.level,
    };
    void llm.reply(npc.id, ctx, text, fallbackText).then(({ result, note }) => {
      if (seq !== this.llmRequestSeq || !this.dialogueOpen || !this.session || this.session.npcId !== npc.id) return;
      this.llmPending = false;
      this.llmAnswer = result.text;
      this.llmSource = result.source;
      this.llmNote = note || null;
      this.renderSession();
    });
  }

  private renderSession(): void {
    if (!this.session) return;
    const npc = getNpcById(this.session.npcId);
    if (!npc) return;
    const node = currentDialogueNode(npc, this.session);
    if (!node) return;
    const gift = currentDialogueGift(npc, this.session);
    const already = gift !== null && this.opts.save.hasNpcGift(npc.id);
    if (gift && !already) {
      this.opts.save.markNpcGift(npc.id);
      this.opts.save.save('auto');
      this.opts.bus.emit('onNotification', {
        text: `Tipp von ${npc.name}: ${gift.title}`,
        tone: 'success',
        durationMs: 4200,
      });
    }
    const llmStatus = this.opts.llm?.getStatus() ?? null;
    this.ui.render({
      npc,
      node,
      nodeId: this.session.nodeId,
      met: this.wasMet,
      gift,
      giftAlreadyTaken: already,
      llmEnabled: llmStatus?.enabled === true,
      llmStatusText: llmStatus?.text ?? '',
      llmPending: this.llmPending,
      llmAnswer: this.llmAnswer,
      llmSource: this.llmSource,
      llmNote: this.llmNote,
    });
  }

  /** Schließt das Gespräch (Beenden-Knopf, ESC oder Pause). */
  closeDialogue(markCompleted: boolean): void {
    if (!this.dialogueOpen) return;
    const npcId = this.session?.npcId ?? null;
    this.llmRequestSeq += 1;
    this.llmPending = false;
    this.llmAnswer = null;
    this.llmSource = null;
    this.llmNote = null;
    this.dialogueOpen = false;
    this.session = null;
    this.sim.stopTalking();
    this.ui.close();
    if (markCompleted && npcId) {
      const changed = this.opts.save.markNpcCompleted(npcId);
      this.opts.save.save('auto');
      if (changed) {
        this.opts.bus.emit('onNotification', {
          text: 'Gespräch gespeichert.',
          tone: 'info',
          durationMs: 1600,
        });
      }
    }
    this.opts.onDialogueChange?.(false);
  }

  /** Nach Neustart / Laden: laufendes Gespräch schließen. */
  syncFromSave(): void {
    if (this.dialogueOpen) this.closeDialogue(false);
  }

  // ------------------------------------------------------------------ Frame-Update

  update(dt: number): void {
    if (this.disposed) return;
    const step = Math.min(0.05, Math.max(0.0001, dt));
    const ctx = this.opts.getContext();
    const paused = this.opts.isPaused?.() === true;
    this.sim.update(step, {
      playerX: ctx.playerX,
      playerZ: ctx.playerZ,
      onFoot: ctx.onFoot,
      weaponDrawn: ctx.weaponDrawn,
      vehicleX: ctx.vehicleX,
      vehicleZ: ctx.vehicleZ,
      vehicleSpeed: ctx.vehicleSpeed,
      hours: ctx.hours,
    });
    this.updateVisuals(step);

    if (this.dialogueOpen) {
      if (paused) this.closeDialogue(false);
      return;
    }
    if (paused || !ctx.onFoot || this.opts.isInteractionBlocked()) {
      this.nearNpc = null;
      this.ui.setPrompt(null, this.opts.isTouch());
      return;
    }
    const near = this.sim.nearest(ctx.playerX, ctx.playerZ, NPC_TALK_RANGE);
    this.nearNpc = near ? near.agent.def : null;
    this.ui.setPrompt(this.nearNpc, this.opts.isTouch());
    if (this.nearNpc && this.opts.input.wasPressed('interact')) {
      this.openDialogue(this.nearNpc.id);
    }
  }

  private updateVisuals(step: number): void {
    for (let i = 0; i < this.visuals.length; i += 1) {
      const visual = this.visuals[i]!;
      const agent = this.sim.agents[i]!;
      this.applyPose(visual, agent, step);
    }
  }

  private applyPose(visual: NpcVisual, agent: NpcAgent, _step: number): void {
    const ground = this.opts.world.getGroundHeight(agent.x, agent.z);
    const state = agent.state;
    const moving = state === 'walk' || state === 'toKiez' || state === 'scared' || state === 'dodge';
    const t = agent.phase;
    let bob = 0;
    let lean = 0;
    let sway = 0;
    let nod = 0;

    if (state === 'talk') {
      const talking = agent.chatter ? 1 : 0.35;
      bob = Math.abs(Math.sin(t * 3.1)) * 0.015 * talking;
      nod = Math.sin(t * 3.4) * 0.055 * talking;
      sway = Math.sin(t * 2.1) * 0.035 * talking;
      lean = 0.035;
    } else if (moving) {
      const intensity = state === 'scared' ? 1.6 : state === 'dodge' ? 1.2 : agent.baseSpeed / 1.4;
      bob = Math.abs(Math.sin(t * 2.6)) * 0.045 * intensity;
      sway = Math.sin(t * 2.6) * 0.065 * intensity;
      lean = state === 'scared' ? 0.16 : 0.05 + 0.02 * intensity;
    } else if (state === 'idle' || state === 'group' || state === 'atKiez' || state === 'wait') {
      const chatter = agent.chatter ? 1 : 0.3;
      bob = Math.sin(t * 0.9) * 0.008;
      nod = Math.sin(t * 2.6) * 0.035 * chatter;
      sway = Math.sin(t * 1.3) * 0.018 * chatter;
    }

    visual.group.position.set(agent.x, ground, agent.z);
    visual.group.rotation.y = agent.heading;
    visual.pivot.position.y = bob;
    visual.pivot.rotation.x = lean + nod;
    visual.pivot.rotation.z = sway;
  }

  // ------------------------------------------------------------------ Debug / Dispose

  getDebugState(): {
    dialogueOpen: boolean;
    talkingId: string | null;
    nearNpc: string | null;
    modelsLoaded: boolean;
    agents: Array<{ id: string; name: string; state: string; x: number; z: number; gift: string | null }>;
  } {
    return {
      dialogueOpen: this.dialogueOpen,
      talkingId: this.sim.talkingNpcId,
      nearNpc: this.nearNpc?.id ?? null,
      modelsLoaded: this.templates.some((template) => template !== null),
      agents: this.sim.agents.map((agent) => ({
        id: agent.def.id,
        name: agent.def.name,
        state: agent.state,
        x: Math.round(agent.x * 100) / 100,
        z: Math.round(agent.z * 100) / 100,
        gift: agent.def.gift ? agent.def.gift.kind : null,
      })),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    this.unsubLlm?.();
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    this.ui.dispose();
    this.root.removeFromParent();
    this.root.clear();
    for (const geo of this.geometries) geo.dispose();
    this.geometries.length = 0;
    for (const mat of this.materials) mat.dispose();
    this.materials.length = 0;
    for (const visual of this.visuals) {
      if (visual.material) visual.material.dispose();
    }
    this.visuals.length = 0;
  }
}

