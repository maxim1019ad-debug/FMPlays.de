import type { NpcDialogueNode, NpcGift, NpcSpeaker } from './npcData';
import './npcDialogue.css';

export interface NpcDialogueUiCallbacks {
  onChoose(optionIndex: number): void;
  onEnd(): void;
  onPromptClick(): void;
  /** Freie Antwort im KI-Modus (WebLLM). Fehlt sie, bleibt der feste Dialog. */
  onFreeText?(text: string): void;
}

export interface NpcDialogueView {
  npc: NpcSpeaker;
  node: NpcDialogueNode;
  /** NPC wurde in diesem Spielstand schon einmal angesprochen. */
  met: boolean;
  /** Geschenk, das dieser Knoten gibt (falls noch nicht erhalten). */
  gift: NpcGift | null;
  /** Dieses Geschenk wurde bereits erhalten. */
  giftAlreadyTaken: boolean;
  /** Knoten-ID des aktuellen Satzes (für Tests/Debug). */
  nodeId: string;
  /** KI-Gespräche in den Einstellungen aktiv? Dann erscheint das Eingabefeld. */
  llmEnabled?: boolean;
  /** Kurzer Statustext unter dem Eingabefeld (z. B. „KI-Modell lädt … 42 %“). */
  llmStatusText?: string;
  /** Wartet gerade auf eine Modellantwort. */
  llmPending?: boolean;
  /** Letzte freie Antwort (ersetzt den festen Satz des Knotens). */
  llmAnswer?: string | null;
  /** Quelle der angezeigten Antwort. */
  llmSource?: 'llm' | 'fallback' | null;
  /** Hinweis, warum auf den festen Satz zurückgefallen wurde. */
  llmNote?: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hex(color: number): string {
  return `#${(color >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
}

function initials(name: string): string {
  const parts = name.replace(/[„“"]/g, '').split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '?';
  const last = parts.length > 1 ? parts[parts.length - 1]![0] ?? '' : '';
  return (first + last).toUpperCase();
}

/** Einfaches SVG-Porträt (Kopf + Schultern) in den Farben der Figur – kein KI-Bild. */
function portraitSvg(npc: NpcSpeaker, small = false): string {
  const size = small ? 36 : 52;
  return `<svg viewBox="0 0 56 56" width="${size}" height="${size}" aria-hidden="true" focusable="false">
    <circle cx="28" cy="28" r="28" fill="${hex(npc.accent)}" opacity="0.22"/>
    <circle cx="28" cy="28" r="26" fill="none" stroke="${hex(npc.accent)}" stroke-width="2"/>
    <path d="M8 52c2-11 10-16 20-16s18 5 20 16z" fill="${hex(npc.cloth)}"/>
    <circle cx="28" cy="23" r="11" fill="${hex(npc.skin)}"/>
    <path d="M17 21c1-8 6-11 11-11s10 3 11 11c-3-4-7-5-11-5s-8 1-11 5z" fill="${hex(npc.accentColor)}"/>
    <text x="28" y="53" text-anchor="middle" font-size="9" font-weight="800" fill="#fff" font-family="system-ui, sans-serif">${escapeHtml(initials(npc.name))}</text>
  </svg>`;
}

/**
 * Dialog-Oberfläche für Fußgänger-NPCs: Sprech-Hinweis (Button mind. 44 px) und
 * Gesprächspanel mit Porträt, Name, Satz, 2–3 Antworten und Beenden-Knopf.
 * Reines DOM, keine Bibliothek. Am Handy wird die Touch-Steuerung während des
 * Gesprächs ausgeblendet, damit sich nichts überlappt.
 */
export class NpcDialogueUi {
  private readonly root: HTMLDivElement;
  private readonly callbacks: NpcDialogueUiCallbacks;
  private readonly promptEl: HTMLDivElement;
  private readonly promptInner: HTMLDivElement;
  private readonly dialogEl: HTMLDivElement;
  private openFlag = false;
  private promptNpcId: string | null = null;
  private renderedKey = '';
  private disposed = false;

  private submitFreeText(): void {
    const input = this.dialogEl.querySelector<HTMLInputElement>('.wg-npc-free__input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    this.callbacks.onFreeText?.(text);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (!target || !target.classList.contains('wg-npc-free__input')) return;
    if (event.key === 'Escape') return;
    // Im Eingabefeld keine Spiel-Tasten (E/AKTION, Leertaste …) auslösen.
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      this.submitFreeText();
    }
  };

  private readonly handleClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const btn = target.closest<HTMLButtonElement>('[data-wg-npc-action]');
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    const action = btn.dataset.wgNpcAction;
    if (action === 'prompt') {
      this.callbacks.onPromptClick();
    } else if (action === 'choose') {
      const idx = Number(btn.dataset.wgNpcOption);
      if (Number.isInteger(idx) && idx >= 0) this.callbacks.onChoose(idx);
    } else if (action === 'end') {
      this.callbacks.onEnd();
    } else if (action === 'send') {
      this.submitFreeText();
    }
  };

  constructor(root: HTMLElement, callbacks: NpcDialogueUiCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'wg-npc-root';
    this.root.addEventListener('click', this.handleClick);

    this.promptEl = document.createElement('div');
    this.promptEl.className = 'wg-npc-prompt';
    this.promptEl.hidden = true;
    this.promptInner = document.createElement('div');
    this.promptInner.className = 'wg-npc-prompt__inner';
    this.promptEl.appendChild(this.promptInner);
    this.root.appendChild(this.promptEl);

    this.dialogEl = document.createElement('div');
    this.dialogEl.className = 'wg-npc-dialog';
    this.dialogEl.hidden = true;
    this.dialogEl.addEventListener('keydown', this.handleKeyDown);
    this.root.appendChild(this.dialogEl);

    root.appendChild(this.root);
  }

  get isOpen(): boolean {
    return this.openFlag;
  }

  get promptVisible(): boolean {
    return this.promptNpcId !== null && !this.promptEl.hidden;
  }

  /** Zeigt den Sprech-Button für den nächsten NPC (oder blendet ihn aus). */
  setPrompt(npc: NpcSpeaker | null, touch: boolean, desktopHint = 'E drücken zum Reden'): void {
    if (this.disposed) return;
    if (this.openFlag || !npc) {
      if (this.promptNpcId !== null || !this.promptEl.hidden) {
        this.promptNpcId = null;
        this.promptEl.hidden = true;
        this.promptInner.innerHTML = '';
      }
      return;
    }
    this.root.classList.toggle('wg-npc-root--touch', touch);
    if (this.promptNpcId === npc.id && !this.promptEl.hidden) return;
    this.promptNpcId = npc.id;
    this.promptEl.hidden = false;
    const hint = touch ? 'Tippen zum Reden' : desktopHint;
    this.promptInner.innerHTML = `
      <button type="button" class="wg-npc-prompt__btn" data-wg-npc-action="prompt" aria-label="Reden mit ${escapeHtml(npc.name)}">
        <span class="wg-npc-portrait wg-npc-portrait--sm">${portraitSvg(npc, true)}</span>
        <span class="wg-npc-prompt__text">
          <strong>Reden mit ${escapeHtml(npc.name)}</strong>
          <small>${escapeHtml(npc.role)} · ${escapeHtml(hint)}</small>
        </span>
      </button>`;
  }

  /** Aktualisiert nur den KI-Statustext, ohne das Eingabefeld neu aufzubauen. */
  setLlmStatus(text: string): void {
    if (this.disposed) return;
    const status = this.dialogEl.querySelector<HTMLParagraphElement>('.wg-npc-llm-status');
    if (!status) return;
    status.textContent = text;
    status.hidden = !text;
  }

  /** Öffnet bzw. aktualisiert das Gesprächspanel. */
  render(view: NpcDialogueView): void {
    if (this.disposed) return;
    this.openFlag = true;
    this.promptEl.hidden = true;
    this.promptInner.innerHTML = '';
    this.promptNpcId = null;
    this.dialogEl.hidden = false;

    const { npc, node, met, gift, giftAlreadyTaken, nodeId } = view;
    const llmEnabled = view.llmEnabled === true;
    const llmAnswer = view.llmAnswer?.trim() ? view.llmAnswer.trim() : null;
    const llmPending = view.llmPending === true;
    const key = `${npc.id}|${nodeId}|${met ? 1 : 0}|${gift ? 1 : 0}|${giftAlreadyTaken ? 1 : 0}|${llmEnabled ? 1 : 0}|${llmPending ? 1 : 0}|${llmAnswer ?? ''}|${view.llmSource ?? ''}|${view.llmNote ?? ''}`;
    if (key === this.renderedKey) return;
    this.renderedKey = key;
    const shownText = llmPending && !llmAnswer ? '…' : llmAnswer ?? node.text;
    const llmNote = view.llmNote?.trim() || (view.llmSource === 'llm' ? 'KI-Antwort' : '');

    const optionButtons = node.options
      .map((option, index) => {
        const leadsToGift = npc.gift !== undefined && option.next === 'gift';
        const targetNode = npc.dialogue.nodes[option.next];
        const label = targetNode && leadsToGift && giftAlreadyTaken ? `${option.label} (Tipp nochmal)` : option.label;
        return `<button type="button" class="wg-npc-option${leadsToGift ? ' wg-npc-option--gift' : ''}" data-wg-npc-action="choose" data-wg-npc-option="${index}">
          <span class="wg-npc-option__num" aria-hidden="true">${index + 1}</span>
          <span class="wg-npc-option__label">${escapeHtml(label)}</span>
        </button>`;
      })
      .join('');

    const giftBadge = gift
      ? `<span class="wg-npc-badge wg-npc-badge--gift">${giftAlreadyTaken ? 'Tipp bekannt' : `Tipp: ${escapeHtml(gift.title)}`}</span>`
      : '';
    const metBadge = met ? '<span class="wg-npc-badge">Schon bekannt</span>' : '';

    this.dialogEl.innerHTML = `
      <div class="wg-npc-dialog__box" role="dialog" aria-modal="false" aria-label="Gespräch mit ${escapeHtml(npc.name)}">
        <div class="wg-npc-dialog__head">
          <span class="wg-npc-portrait">${portraitSvg(npc)}</span>
          <div class="wg-npc-dialog__who">
            <strong class="wg-npc-dialog__name">${escapeHtml(npc.name)}</strong>
            <span class="wg-npc-dialog__role">${escapeHtml(npc.role)} · ${escapeHtml(npc.district)}</span>
            <span class="wg-npc-dialog__badges">${metBadge}${giftBadge}</span>
          </div>
        </div>
        <p class="wg-npc-dialog__text">${escapeHtml(shownText)}</p>
        ${llmNote ? `<p class="wg-npc-llm-note">${escapeHtml(llmNote)}</p>` : ''}
        ${
          llmEnabled
            ? `<div class="wg-npc-free">
          <input type="text" class="wg-npc-free__input" maxlength="180" placeholder="Eigene Antwort schreiben …" aria-label="Eigene Antwort an ${escapeHtml(npc.name)}" autocomplete="off" ${llmPending ? 'disabled' : ''} />
          <button type="button" class="wg-npc-free__send" data-wg-npc-action="send" ${llmPending ? 'disabled' : ''}>${llmPending ? '…' : 'Senden'}</button>
        </div>
        <p class="wg-npc-llm-status"${view.llmStatusText ? '' : ' hidden'}>${escapeHtml(view.llmStatusText ?? '')}</p>`
            : ''
        }
        <div class="wg-npc-dialog__options" role="group" aria-label="Antworten">${optionButtons}</div>
        <div class="wg-npc-dialog__footer">
          <button type="button" class="wg-npc-end" data-wg-npc-action="end">Beenden</button>
        </div>
      </div>`;
  }

  close(): void {
    if (this.disposed) return;
    this.openFlag = false;
    this.renderedKey = '';
    this.dialogEl.hidden = true;
    this.dialogEl.innerHTML = '';
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeEventListener('click', this.handleClick);
    this.dialogEl.removeEventListener('keydown', this.handleKeyDown);
    this.root.remove();
  }
}
