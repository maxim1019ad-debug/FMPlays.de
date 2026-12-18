import type { GraphicsPresetName } from '../gfx/GraphicsPresets';
import type { TouchMode } from '../save/SaveManager';
import { CONTROL_HELP, GAME_SUBTITLE, GAME_TAGLINE, GAME_TITLE } from './content';

export interface MenuSettings {
  preset: GraphicsPresetName;
  volume: number;
  touchControls: TouchMode;
}

export interface MenusCallbacks {
  onStartNew(): void;
  onContinue(): void;
  onResume(): void;
  onRestart(): void;
  onPreset(preset: GraphicsPresetName): void;
  onVolume(volume: number): void;
  onTouchMode(mode: TouchMode): void;
}

const PRESET_LABELS: ReadonlyArray<[GraphicsPresetName, string]> = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
];

const TOUCH_LABELS: ReadonlyArray<[TouchMode, string]> = [
  ['auto', 'Auto'],
  ['on', 'An'],
  ['off', 'Aus'],
];

function presetButtonsHtml(): string {
  return PRESET_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-preset-btn" data-wg-preset="${id}">${label}</button>`,
  ).join('');
}

function touchButtonsHtml(): string {
  return TOUCH_LABELS.map(
    ([id, label]) =>
      `<button type="button" class="wg-menu-btn wg-touchmode-btn" data-wg-touch="${id}">${label}</button>`,
  ).join('');
}

function settingsHtml(): string {
  return `
    <div class="wg-menu-settings">
      <div class="wg-menu-field">
        <span class="wg-menu-label">Grafik</span>
        <div class="wg-menu-row" role="group" aria-label="Grafik-Preset">${presetButtonsHtml()}</div>
      </div>
      <div class="wg-menu-field">
        <label class="wg-menu-label" for="wg-vol">Lautstärke <span class="wg-vol-value">70 %</span></label>
        <input type="range" class="wg-menu-slider wg-vol-slider" min="0" max="100" step="5" value="70" aria-label="Lautstärke" />
      </div>
      <div class="wg-menu-field">
        <span class="wg-menu-label">Touch-Steuerung</span>
        <div class="wg-menu-row" role="group" aria-label="Touch-Steuerung">${touchButtonsHtml()}</div>
      </div>
    </div>`;
}

function helpHtml(): string {
  const groups = CONTROL_HELP.map(
    (group) => `
      <div class="wg-help-group">
        <h4>${group.title}</h4>
        <dl>
          ${group.rows.map(([action, keys]) => `<dt>${action}</dt><dd>${keys}</dd>`).join('')}
        </dl>
      </div>`,
  ).join('');
  return `<div class="wg-help" hidden><button type="button" class="wg-menu-btn wg-help-toggle">Steuerungs-Hilfe</button><div class="wg-help-body">${groups}</div></div>`;
}

/**
 * Start- und Pausenmenü (reines DOM, keine Bibliothek). Maus- und Touch-bedienbar.
 */
export class Menus {
  private readonly root: HTMLDivElement;
  private readonly startEl: HTMLDivElement;
  private readonly pauseEl: HTMLDivElement;
  private readonly startContinueBtn: HTMLButtonElement;
  private readonly pauseHelpEl: HTMLDivElement;
  private readonly helpBodyEl: HTMLDivElement;
  private readonly confirmEl: HTMLDivElement;
  private readonly pausePanelEl: HTMLDivElement;

  private startOpen = false;
  private pauseOpen = false;
  private disposed = false;

  constructor(root: HTMLElement, callbacks: MenusCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'wg-menus';
    root.appendChild(this.root);

    // --- Startbildschirm
    this.startEl = document.createElement('div');
    this.startEl.className = 'wg-menu wg-menu--start';
    this.startEl.hidden = true;
    this.startEl.innerHTML = `
      <div class="wg-menu-panel wg-menu-panel--start" role="dialog" aria-modal="true" aria-label="Startbildschirm">
        <p class="wg-menu-logo">${GAME_TITLE}</p>
        <p class="wg-menu-sub">${GAME_SUBTITLE}</p>
        <p class="wg-menu-tagline">${GAME_TAGLINE}</p>
        <div class="wg-menu-actions">
          <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-start-new">Spielen</button>
          <button type="button" class="wg-menu-btn wg-start-continue" hidden>Weiter</button>
        </div>
        <p class="wg-menu-save-note" hidden>Spielstand gefunden – „Weiter“ lädt deinen letzten Stand.</p>
        ${settingsHtml()}
      </div>`;
    this.root.appendChild(this.startEl);
    this.startContinueBtn = this.query<HTMLButtonElement>(this.startEl, '.wg-start-continue');

    // --- Pausenmenü
    this.pauseEl = document.createElement('div');
    this.pauseEl.className = 'wg-menu wg-menu--pause';
    this.pauseEl.hidden = true;
    this.pauseEl.innerHTML = `
      <div class="wg-menu-panel wg-menu-panel--pause" role="dialog" aria-modal="true" aria-label="Pausenmenü">
        <p class="wg-menu-heading">Pause</p>
        <div class="wg-menu-actions">
          <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-pause-resume">Weiter</button>
          <button type="button" class="wg-menu-btn wg-pause-restart">Neustart</button>
        </div>
        <div class="wg-confirm" hidden>
          <p>Wirklich neu starten? Dein Fortschritt geht verloren.</p>
          <div class="wg-menu-row">
            <button type="button" class="wg-menu-btn wg-menu-btn--danger wg-confirm-yes">Ja, neu starten</button>
            <button type="button" class="wg-menu-btn wg-confirm-no">Abbrechen</button>
          </div>
        </div>
        ${settingsHtml()}
        ${helpHtml()}
      </div>`;
    this.root.appendChild(this.pauseEl);
    this.pausePanelEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-menu-panel');
    this.confirmEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-confirm');
    this.pauseHelpEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-help');
    this.helpBodyEl = this.query<HTMLDivElement>(this.pauseEl, '.wg-help-body');

    this.wireEvents(callbacks);
  }

  showStart(hasSave: boolean): void {
    this.pauseOpen = false;
    this.pauseEl.hidden = true;
    this.startOpen = true;
    this.startEl.hidden = false;
    this.setHasSave(hasSave);
  }

  hideStart(): void {
    this.startOpen = false;
    this.startEl.hidden = true;
  }

  showPause(): void {
    this.startOpen = false;
    this.startEl.hidden = true;
    this.pauseOpen = true;
    this.pauseEl.hidden = false;
    this.confirmEl.hidden = true;
    this.pauseHelpEl.classList.remove('is-open');
    this.helpBodyEl.hidden = true;
  }

  hidePause(): void {
    this.pauseOpen = false;
    this.pauseEl.hidden = true;
    this.confirmEl.hidden = true;
  }

  isOpen(): boolean {
    return this.startOpen || this.pauseOpen;
  }

  isStartOpen(): boolean {
    return this.startOpen;
  }

  isPauseOpen(): boolean {
    return this.pauseOpen;
  }

  setHasSave(hasSave: boolean): void {
    this.startContinueBtn.hidden = !hasSave;
    const note = this.startEl.querySelector<HTMLParagraphElement>('.wg-menu-save-note');
    if (note) note.hidden = !hasSave;
  }

  /** Synchronisiert Preset, Lautstärke und Touch-Modus in beiden Menüs. */
  setSettings(settings: MenuSettings): void {
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-preset]'))) {
      const active = btn.dataset.wgPreset === settings.preset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of Array.from(this.root.querySelectorAll<HTMLButtonElement>('[data-wg-touch]'))) {
      const active = btn.dataset.wgTouch === settings.touchControls;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    const percent = Math.round(settings.volume * 100);
    for (const slider of Array.from(this.root.querySelectorAll<HTMLInputElement>('.wg-vol-slider'))) {
      if (Number(slider.value) !== percent) slider.value = String(percent);
    }
    for (const label of Array.from(this.root.querySelectorAll<HTMLSpanElement>('.wg-vol-value'))) {
      label.textContent = `${percent} %`;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.remove();
  }

  // ------------------------------------------------------------ intern

  private query<T extends HTMLElement>(parent: HTMLElement, selector: string): T {
    const el = parent.querySelector<T>(selector);
    if (!el) throw new Error(`Web-GTA-Menü-Element ${selector} fehlt.`);
    return el;
  }

  private wireEvents(callbacks: MenusCallbacks): void {
    this.query<HTMLButtonElement>(this.startEl, '.wg-start-new').addEventListener('click', () => {
      callbacks.onStartNew();
    });
    this.startContinueBtn.addEventListener('click', () => callbacks.onContinue());

    this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-resume').addEventListener('click', () => {
      callbacks.onResume();
    });
    const restartBtn = this.query<HTMLButtonElement>(this.pauseEl, '.wg-pause-restart');
    const confirmYes = this.query<HTMLButtonElement>(this.pauseEl, '.wg-confirm-yes');
    const confirmNo = this.query<HTMLButtonElement>(this.pauseEl, '.wg-confirm-no');
    restartBtn.addEventListener('click', () => {
      this.confirmEl.hidden = false;
      this.pausePanelEl.classList.add('has-confirm');
      confirmNo.focus({ preventScroll: true });
    });
    confirmNo.addEventListener('click', () => {
      this.confirmEl.hidden = true;
      this.pausePanelEl.classList.remove('has-confirm');
    });
    confirmYes.addEventListener('click', () => {
      this.confirmEl.hidden = true;
      this.pausePanelEl.classList.remove('has-confirm');
      callbacks.onRestart();
    });

    const helpToggle = this.query<HTMLButtonElement>(this.pauseEl, '.wg-help-toggle');
    helpToggle.addEventListener('click', () => {
      const open = !this.pauseHelpEl.classList.contains('is-open');
      this.pauseHelpEl.classList.toggle('is-open', open);
      this.helpBodyEl.hidden = !open;
      helpToggle.setAttribute('aria-expanded', String(open));
    });

    this.root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const presetBtn = target.closest<HTMLButtonElement>('[data-wg-preset]');
      if (presetBtn) {
        const value = presetBtn.dataset.wgPreset;
        if (value === 'low' || value === 'medium' || value === 'high') {
          callbacks.onPreset(value);
        }
        return;
      }
      const touchBtn = target.closest<HTMLButtonElement>('[data-wg-touch]');
      if (touchBtn) {
        const value = touchBtn.dataset.wgTouch;
        if (value === 'auto' || value === 'on' || value === 'off') {
          callbacks.onTouchMode(value);
        }
      }
    });

    this.root.addEventListener('input', (event) => {
      const target = event.target as HTMLElement | null;
      if (target instanceof HTMLInputElement && target.classList.contains('wg-vol-slider')) {
        const value = Number(target.value);
        if (Number.isFinite(value)) callbacks.onVolume(Math.max(0, Math.min(1, value / 100)));
      }
    });
  }
}
