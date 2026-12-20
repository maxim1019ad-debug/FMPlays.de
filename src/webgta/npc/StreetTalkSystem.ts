import { NpcDialogueUi } from './NpcDialogueUi';
import type { PedestrianSim, Pedestrian } from '../traffic/pedestrianSim';
import { buildStreetTalk, makeStreetSpeaker, type StreetTalkContext, type StreetTalkResult } from '../traffic/streetTalk';

/** Reichweite für ein Gespräch mit einem Fußgänger zu Fuß (Meter). */
export const STREET_TALK_RANGE = 2.8;

export interface StreetTalkContextView {
  x: number;
  z: number;
  onFoot: boolean;
  hours: number;
}

export interface StreetTalkSystemOptions {
  root: HTMLElement;
  pedestrians: PedestrianSim;
  getContext(): StreetTalkContextView | null;
  isPaused(): boolean;
  isBlocked(): boolean;
  isTouch(): boolean;
  onDialogueChange?(open: boolean): void;
}

function talkContextFor(ped: Pedestrian, x: number, z: number, hours: number): StreetTalkContext {
  return {
    pedId: ped.id,
    x,
    z,
    hours,
    kind: ped.kind,
    drunk: ped.drunk,
    lookIndex: ped.lookIndex,
  };
}

/**
 * Kurze Gespräche mit Fußgängern auf der Straße (F oder Antippen des Reden-Knopfs).
 * Nutzt dieselbe Gesprächs-Oberfläche wie die Gebäude-NPCs, aber ohne Spielstand:
 * Antworten richten sich nach Ort und Tageszeit, manche geben Tipps oder Gerüchte.
 */
export class StreetTalkSystem {
  private readonly opts: StreetTalkSystemOptions;
  private readonly ui: NpcDialogueUi;
  private openFlag = false;
  private talk: StreetTalkResult | null = null;
  private talkPedId: string | null = null;
  private nodeId = 'start';
  private promptPedId: string | null = null;
  private disposed = false;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Escape' || !this.openFlag || event.repeat) return;
    event.preventDefault();
    this.close();
  };

  constructor(options: StreetTalkSystemOptions) {
    this.opts = options;
    this.ui = new NpcDialogueUi(options.root, {
      onChoose: (index) => this.choose(index),
      onEnd: () => this.close(),
      onPromptClick: () => {
        if (!this.openFlag) this.openNear();
      },
    });
    window.addEventListener('keydown', this.handleKeyDown);
  }

  get isOpen(): boolean {
    return this.openFlag;
  }

  get promptVisible(): boolean {
    return this.promptPedId !== null;
  }

  private nearestTalkPed(x: number, z: number): Pedestrian | null {
    let best: Pedestrian | null = null;
    let bestSq = STREET_TALK_RANGE * STREET_TALK_RANGE;
    for (const ped of this.opts.pedestrians.peds) {
      if (!ped.active) continue;
      if (ped.state === 'down' || ped.state === 'inside' || ped.state === 'enter' || ped.state === 'flee') continue;
      const dSq = (ped.x - x) ** 2 + (ped.z - z) ** 2;
      if (dSq <= bestSq) {
        bestSq = dSq;
        best = ped;
      }
    }
    return best;
  }

  private openNear(): boolean {
    if (this.openFlag || this.disposed) return false;
    const ctx = this.opts.getContext();
    if (!ctx || !ctx.onFoot) return false;
    const ped = this.nearestTalkPed(ctx.x, ctx.z);
    if (!ped) return false;
    this.talk = buildStreetTalk(talkContextFor(ped, ctx.x, ctx.z, ctx.hours));
    this.talkPedId = ped.id;
    this.nodeId = this.talk.start;
    this.openFlag = true;
    this.promptPedId = null;
    this.ui.setPrompt(null, this.opts.isTouch());
    this.opts.pedestrians.pauseForTalk(ped.id, 10);
    this.opts.onDialogueChange?.(true);
    this.render();
    return true;
  }

  /** F-Taste (aus main.ts): redet mit dem nächsten Fußgänger, wenn einer nah ist. */
  tryTalkNear(x: number, z: number): boolean {
    if (this.openFlag || this.disposed) return false;
    const ctx = this.opts.getContext();
    if (!ctx || !ctx.onFoot) return false;
    const ped = this.nearestTalkPed(x, z);
    if (!ped) return false;
    return this.openNear();
  }

  private choose(index: number): void {
    if (!this.openFlag || !this.talk) return;
    const node = this.talk.nodes[this.nodeId];
    const option = node?.options[index];
    if (!option) return;
    if (!this.talk.nodes[option.next]) return;
    this.nodeId = option.next;
    this.render();
  }

  private render(): void {
    if (!this.talk) return;
    const node = this.talk.nodes[this.nodeId];
    if (!node) return;
    this.ui.render({
      npc: this.talk.speaker,
      node,
      nodeId: this.nodeId,
      met: false,
      gift: null,
      giftAlreadyTaken: false,
      llmEnabled: false,
      llmStatusText: '',
      llmPending: false,
      llmAnswer: null,
      llmSource: null,
      llmNote: null,
    });
  }

  close(): void {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.talk = null;
    this.talkPedId = null;
    this.nodeId = 'start';
    this.ui.close();
    this.opts.onDialogueChange?.(false);
  }

  update(): void {
    if (this.disposed) return;
    if (this.openFlag) {
      if (this.opts.isPaused()) this.close();
      return;
    }
    const ctx = this.opts.getContext();
    if (!ctx || !ctx.onFoot || this.opts.isPaused() || this.opts.isBlocked()) {
      if (this.promptPedId !== null) {
        this.promptPedId = null;
        this.ui.setPrompt(null, this.opts.isTouch());
      }
      return;
    }
    const ped = this.nearestTalkPed(ctx.x, ctx.z);
    if (!ped) {
      if (this.promptPedId !== null) {
        this.promptPedId = null;
        this.ui.setPrompt(null, this.opts.isTouch());
      }
      return;
    }
    if (this.promptPedId !== ped.id) {
      this.promptPedId = ped.id;
      const speaker = makeStreetSpeaker(talkContextFor(ped, ctx.x, ctx.z, ctx.hours));
      this.ui.setPrompt(speaker, this.opts.isTouch(), 'F drücken zum Reden');
    }
  }

  /** Debug-Info für window.__webgta. */
  getDebugState(): { open: boolean; pedId: string | null; nodeId: string; prompt: string | null } {
    return { open: this.openFlag, pedId: this.talkPedId, nodeId: this.nodeId, prompt: this.promptPedId };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.handleKeyDown);
    this.ui.dispose();
  }
}
