import type { NpcChatMessage, NpcEngineLike } from './llmDialogue';

/**
 * Lädt ein kleines Sprachmodell direkt im Browser über WebLLM + WebGPU.
 * Nichts läuft auf einem Server: Die Bibliothek kommt per dynamischem Import
 * von jsDelivr (freies CDN), die Modellgewichte lädt WebLLM von Hugging Face.
 * Schlägt Laden oder WebGPU fehl, bleibt der Status bei Fehler/Unsupported und
 * die Dialoge nutzen weiter die festen Antworten.
 */

export const WEBLLM_CDN_URL = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm';
export const WEBLLM_MODEL_ID = 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
export const WEBLLM_MODEL_LABEL = 'Llama 3.2 1B Instruct (4 Bit)';
export const WEBLLM_DOWNLOAD_HINT = 'ca. 0,7 GB Download, viel Grafikspeicher (VRAM)';

export type LlmEngineState = 'idle' | 'loading' | 'ready' | 'unsupported' | 'error';

interface WebLlmCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

interface WebLlmEngineLike {
  chat: {
    completions: {
      create(request: Record<string, unknown>): Promise<WebLlmCompletionResponse>;
    };
  };
}

interface WebLlmModuleLike {
  CreateMLCEngine(
    modelId: string,
    options?: { initProgressCallback?: (report: { progress?: number; text?: string }) => void },
  ): Promise<WebLlmEngineLike>;
}

function hasWebGpu(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as unknown as { gpu?: unknown };
  return nav.gpu !== undefined && nav.gpu !== null;
}

export class WebLlmNpcEngine implements NpcEngineLike {
  private stateValue: LlmEngineState = 'idle';
  private progressValue = 0;
  private progressTextValue = '';
  private errorValue = '';
  private engine: WebLlmEngineLike | null = null;
  private loading: Promise<boolean> | null = null;
  private readonly listeners = new Set<() => void>();

  get state(): LlmEngineState {
    return this.stateValue;
  }

  get progress(): number {
    return this.progressValue;
  }

  get progressText(): string {
    return this.progressTextValue;
  }

  get error(): string {
    return this.errorValue;
  }

  isSupported(): boolean {
    return hasWebGpu();
  }

  isReady(): boolean {
    return this.stateValue === 'ready' && this.engine !== null;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of Array.from(this.listeners)) {
      try {
        listener();
      } catch {
        // Ein UI-Listener darf das Laden nicht abbrechen.
      }
    }
  }

  /**
   * Lädt Bibliothek + Modell einmalig. Liefert true, wenn das Modell bereit ist.
   * Wirft nie; Fehler landen im Status und im Fehlertext.
   */
  ensureLoaded(): Promise<boolean> {
    if (this.stateValue === 'ready' && this.engine) return Promise.resolve(true);
    if (this.loading) return this.loading;
    if (!hasWebGpu()) {
      this.stateValue = 'unsupported';
      this.progressTextValue = 'WebGPU nicht verfügbar';
      this.emit();
      return Promise.resolve(false);
    }
    this.stateValue = 'loading';
    this.progressValue = 0;
    this.progressTextValue = 'KI-Bibliothek wird geladen …';
    this.errorValue = '';
    this.emit();
    this.loading = (async (): Promise<boolean> => {
      try {
        // Bibliothek bewusst zur Laufzeit vom freien CDN laden (kein Bundle, kein Server).
        const mod = (await import(/* @vite-ignore */ WEBLLM_CDN_URL)) as unknown as WebLlmModuleLike;
        if (typeof mod.CreateMLCEngine !== 'function') throw new Error('WebLLM-Funktion fehlt');
        const engine = await mod.CreateMLCEngine(WEBLLM_MODEL_ID, {
          initProgressCallback: (report) => {
            const progress = typeof report.progress === 'number' && Number.isFinite(report.progress)
              ? Math.max(0, Math.min(1, report.progress))
              : this.progressValue;
            this.progressValue = progress;
            this.progressTextValue =
              progress >= 1 ? 'KI-Modell wird gestartet …' : `KI-Modell lädt … ${Math.round(progress * 100)} %`;
            this.emit();
          },
        });
        this.engine = engine;
        this.stateValue = 'ready';
        this.progressValue = 1;
        this.progressTextValue = 'KI-Gespräch bereit';
        this.emit();
        return true;
      } catch (error) {
        this.engine = null;
        this.stateValue = 'error';
        this.errorValue = error instanceof Error ? error.message : String(error);
        this.progressTextValue = 'KI nicht verfügbar – feste Antworten bleiben';
        this.emit();
        return false;
      } finally {
        this.loading = null;
      }
    })();
    return this.loading;
  }

  async ask(messages: readonly NpcChatMessage[], _signal?: AbortSignal): Promise<string> {
    const engine = this.engine;
    if (this.stateValue !== 'ready' || !engine) throw new Error('KI-Modell ist nicht bereit');
    const response = await engine.chat.completions.create({
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      temperature: 0.7,
      top_p: 0.9,
      max_tokens: 90,
      stream: false,
    });
    return response?.choices?.[0]?.message?.content ?? '';
  }

  /** Status für Menü/Debug (ohne DOM). */
  getStatus(): { state: LlmEngineState; progress: number; text: string; error: string } {
    return {
      state: this.stateValue,
      progress: this.progressValue,
      text: this.progressTextValue,
      error: this.errorValue,
    };
  }
}
