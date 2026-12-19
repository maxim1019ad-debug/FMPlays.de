import {
  fallbackReasonText,
  requestNpcReply,
  type NpcChatMessage,
  type NpcPromptContext,
  type NpcReplyResult,
} from './llmDialogue';
import { WebLlmNpcEngine, type LlmEngineState } from './WebLlmNpcEngine';

/**
 * Gemeinsamer KI-Gesprächs-Dienst für Fußgänger- und Innenraum-NPCs.
 * Ist die Funktion in den Einstellungen aus, wird nie ein Modell geladen und
 * jeder Dialog bleibt bei den festen Antworten. Ein Modell wird erst beim
 * Öffnen eines Gesprächs (oder beim Einschalten) geladen.
 */
export interface NpcLlmStatus {
  enabled: boolean;
  supported: boolean;
  state: LlmEngineState;
  ready: boolean;
  /** Kurzer Statustext für die Dialog-UI (leer, wenn deaktiviert). */
  text: string;
}

export interface NpcLlmChatOptions {
  isEnabled(): boolean;
  engine?: WebLlmNpcEngine;
  timeoutMs?: number;
}

export class NpcLlmChat {
  readonly engine: WebLlmNpcEngine;
  private readonly isEnabledFn: () => boolean;
  private readonly timeoutMs?: number;
  private readonly histories = new Map<string, NpcChatMessage[]>();

  constructor(options: NpcLlmChatOptions) {
    this.isEnabledFn = options.isEnabled;
    this.engine = options.engine ?? new WebLlmNpcEngine();
    this.timeoutMs = options.timeoutMs;
  }

  get enabled(): boolean {
    return this.isEnabledFn() === true;
  }

  subscribe(listener: () => void): () => void {
    return this.engine.subscribe(listener);
  }

  getStatus(): NpcLlmStatus {
    const enabled = this.enabled;
    const supported = this.engine.isSupported();
    const state = this.engine.state;
    let text = '';
    if (enabled) {
      if (!supported || state === 'unsupported') {
        text = 'WebGPU fehlt in diesem Browser – feste Antworten bleiben aktiv.';
      } else if (state === 'ready') {
        text = 'KI-Gespräch bereit – schreib frei oder nutze die festen Antworten.';
      } else if (state === 'loading') {
        text = this.engine.progressText || 'KI-Modell lädt …';
      } else if (state === 'error') {
        text = 'KI nicht verfügbar – feste Antworten bleiben.';
      } else {
        text = 'KI-Gespräche an – Modell wird beim ersten Gespräch geladen.';
      }
    }
    return { enabled, supported, state, ready: enabled && this.engine.isReady(), text };
  }

  /** Beim Öffnen eines Gesprächs: Modell im Hintergrund laden, wenn eingeschaltet. */
  onDialogueOpen(): void {
    if (!this.enabled) return;
    if (!this.engine.isSupported()) return;
    if (!this.engine.isReady()) void this.engine.ensureLoaded();
  }

  /** Beim Einschalten in den Einstellungen: Laden sofort starten. */
  prepare(): Promise<boolean> {
    if (!this.enabled) return Promise.resolve(false);
    return this.engine.ensureLoaded();
  }

  resetConversation(npcId: string): void {
    this.histories.delete(npcId);
  }

  /**
   * Freie Spielerfrage beantworten. Gibt IMMER einen Text zurück:
   * Modellantwort (source 'llm') oder den festen Text (source 'fallback').
   * Lädt das Modell noch oder ist WebGPU nicht da, wird sofort der feste Text
   * genommen, damit das Gespräch nie hängt. Nach 10 s ohne Antwort kommt
   * ebenfalls der feste Text.
   */
  async reply(
    npcId: string,
    ctx: NpcPromptContext,
    playerText: string,
    fallbackText: string,
  ): Promise<{ result: NpcReplyResult; note: string }> {
    const fallback = (reason: NpcReplyResult['reason']): { result: NpcReplyResult; note: string } => ({
      result: { text: fallbackText, source: 'fallback', reason },
      note: fallbackReasonText(reason),
    });
    if (!this.enabled) return fallback('disabled');
    if (!this.engine.isSupported()) return fallback('unsupported');
    if (!this.engine.isReady()) {
      const state = this.engine.state;
      if (state === 'error') return fallback('error');
      if (state !== 'loading') void this.engine.ensureLoaded();
      return fallback('loading');
    }
    const history = this.histories.get(npcId) ?? [];
    const { result, history: next } = await requestNpcReply({
      engine: this.engine,
      ctx,
      history,
      playerText,
      fallbackText,
      timeoutMs: this.timeoutMs,
    });
    if (result.source === 'llm') {
      this.histories.set(npcId, [...next]);
      return { result, note: '' };
    }
    return fallback(result.reason);
  }
}
