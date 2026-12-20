import { STORY_ENDINGS, STORY_ENDING_ORDER } from '../storyData';
import type {
  StoryChapterCardBeat,
  StoryChapterStats,
  StoryChapterSummaryBeat,
  StoryDecisionBeat,
  StoryDecisionOptionId,
  StoryDialogueBeat,
  StoryEndingDef,
  StoryEndingId,
  StoryMissionBeat,
  StoryRadioBeat,
  StoryRewardBeat,
  StoryStoryMissionBeat,
} from '../storyTypes';

/** Missions-Karte: alte Missionen (Kapitel 1–3) und Story-Missionen (Kapitel 4–6). */
export type StoryMissionPanelBeat = StoryMissionBeat | StoryStoryMissionBeat;

/** Schnittstelle zwischen StoryDirector und Darstellung (für Tests austauschbar). */
export interface StoryUiPort {
  showDialogue(beat: StoryDialogueBeat | StoryRadioBeat, lineIndex: number): void;
  showChapterCard(beat: StoryChapterCardBeat): void;
  showMission(beat: StoryMissionPanelBeat, attempts: number): void;
  showMissionPill(beat: StoryMissionPanelBeat): void;
  showDecision(beat: StoryDecisionBeat): void;
  showReward(beat: StoryRewardBeat): void;
  showChapterSummary(beat: StoryChapterSummaryBeat, stats: StoryChapterStats): void;
  showEnding(ending: StoryEndingDef, isNew: boolean): void;
  showGallery(endingsSeen: readonly StoryEndingId[], highlight: StoryEndingId | null, canRestart?: boolean): void;
  hideAll(): void;
  isGalleryOpen(): boolean;
  dispose(): void;
}

export interface StoryUiCallbacks {
  onNext(): void;
  onSkip(): void;
  onStartMission(): void;
  onHideMission(): void;
  onReopenMission(): void;
  onSkipMission(): void;
  onChoose(optionId: StoryDecisionOptionId): void;
  onCloseGallery(): void;
  onRestartStory(): void;
  onTeleport(): void;
  /** Echte Stimme erneut abspielen (nur wenn hasVoice true liefert). */
  onReplayVoice?(speaker: string, line: string): void;
  /** Gibt es für diesen Sprecher eine echte Sprachaufnahme? */
  hasVoice?(speaker: string): boolean;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * HTML-Dialoge, Kapitelkarten, Missions-Panel, Entscheidungen, Endkarte und
 * Enden-Galerie für den Story-Modus. Reines DOM, keine Bibliothek.
 * Buttons sind mindestens 44 px groß (Touch-Bedienung, Handy quer/hoch).
 */
export class StoryUi implements StoryUiPort {
  private readonly root: HTMLDivElement;
  private readonly callbacks: StoryUiCallbacks;
  private galleryOpen = false;
  private disposed = false;
  private currentVoice: { speaker: string; line: string } | null = null;

  private readonly handleClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const btn = target.closest<HTMLButtonElement>('[data-wg-story-action]');
    if (!btn) return;
    event.preventDefault();
    event.stopPropagation();
    const action = btn.dataset.wgStoryAction;
    switch (action) {
      case 'next':
        this.callbacks.onNext();
        break;
      case 'skip':
        this.callbacks.onSkip();
        break;
      case 'start-mission':
        this.callbacks.onStartMission();
        break;
      case 'hide-mission':
        this.callbacks.onHideMission();
        break;
      case 'reopen-mission':
        this.callbacks.onReopenMission();
        break;
      case 'skip-mission':
        this.callbacks.onSkipMission();
        break;
      case 'choose': {
        const option = btn.dataset.wgStoryOption;
        if (option) this.callbacks.onChoose(option as StoryDecisionOptionId);
        break;
      }
      case 'close-gallery':
        this.callbacks.onCloseGallery();
        break;
      case 'restart-story':
        this.callbacks.onRestartStory();
        break;
      case 'teleport-target':
        this.callbacks.onTeleport();
        break;
      case 'voice':
        if (this.currentVoice) {
          this.callbacks.onReplayVoice?.(this.currentVoice.speaker, this.currentVoice.line);
        }
        break;
      default:
        break;
    }
  };

  constructor(root: HTMLElement, callbacks: StoryUiCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'wg-story-root';
    this.root.hidden = true;
    this.root.addEventListener('click', this.handleClick);
    root.appendChild(this.root);
  }

  isGalleryOpen(): boolean {
    return this.galleryOpen;
  }

  hideAll(): void {
    if (this.disposed) return;
    this.galleryOpen = false;
    this.currentVoice = null;
    this.root.hidden = true;
    this.root.innerHTML = '';
  }

  showDialogue(beat: StoryDialogueBeat | StoryRadioBeat, lineIndex: number): void {
    if (this.disposed) return;
    const radio = beat.kind === 'radio';
    const line = beat.lines[lineIndex] ?? '';
    const total = beat.lines.length;
    const hasVoice = this.callbacks.hasVoice?.(beat.speaker) === true;
    this.currentVoice = hasVoice ? { speaker: beat.speaker, line } : null;
    this.galleryOpen = false;
    this.root.hidden = false;
    this.root.innerHTML = `
      <div class="wg-story wg-story--dialogue${radio ? ' wg-story--radio' : ''}" role="dialog" aria-modal="false" aria-label="${radio ? 'Funk-Dialog' : 'Dialog'}">
        <div class="wg-story-box">
          <div class="wg-story-head">
            ${beat.portrait ? `<span class="wg-story-portrait" aria-hidden="true">${escapeHtml(beat.portrait)}</span>` : ''}
            <span class="wg-story-speaker">${escapeHtml(beat.speaker)}</span>
            ${radio ? `<span class="wg-story-channel">${escapeHtml(beat.channel)}</span>` : ''}
            <span class="wg-story-progress">${lineIndex + 1}/${total}</span>
          </div>
          <p class="wg-story-text">${escapeHtml(line)}</p>
          <div class="wg-story-actions">
            <button type="button" class="wg-story-btn wg-story-btn--primary" data-wg-story-action="next">Weiter</button>
            ${hasVoice ? '<button type="button" class="wg-story-btn wg-story-btn--voice" data-wg-story-action="voice" aria-label="Stimme erneut abspielen">▶ Stimme</button>' : ''}
            <button type="button" class="wg-story-btn" data-wg-story-action="skip">Überspringen</button>
          </div>
        </div>
      </div>`;
  }

  showChapterCard(beat: StoryChapterCardBeat): void {
    if (this.disposed) return;
    this.galleryOpen = false;
    this.root.hidden = false;
    this.root.innerHTML = `
      <div class="wg-story wg-story--card" role="dialog" aria-modal="false" aria-label="Kapitelkarte">
        <div class="wg-story-box wg-story-box--card">
          <p class="wg-story-kicker">${escapeHtml(beat.chapterLabel)}</p>
          <h2 class="wg-story-title">${escapeHtml(beat.title)}</h2>
          <p class="wg-story-sub">${escapeHtml(beat.subtitle)}</p>
          <div class="wg-story-actions">
            <button type="button" class="wg-story-btn" data-wg-story-action="skip">Überspringen</button>
          </div>
        </div>
      </div>`;
  }

  showMission(beat: StoryMissionPanelBeat, attempts: number): void {
    if (this.disposed) return;
    const fails = Math.max(0, Math.min(2, attempts));
    const canSkip = attempts >= 2;
    this.galleryOpen = false;
    this.root.hidden = false;
    this.root.innerHTML = `
      <div class="wg-story wg-story--mission" role="dialog" aria-modal="false" aria-label="Story-Mission">
        <div class="wg-story-box">
          <p class="wg-story-kicker">Story-Mission</p>
          <h3 class="wg-story-title">${escapeHtml(beat.title)}</h3>
          <p class="wg-story-text">${escapeHtml(beat.briefing)}</p>
          ${fails > 0 ? `<p class="wg-story-attempts">Fehlversuche: ${fails}/2${canSkip ? ' – du darfst die Mission jetzt überspringen.' : ''}</p>` : ''}
          <div class="wg-story-actions">
            <button type="button" class="wg-story-btn wg-story-btn--primary" data-wg-story-action="start-mission">Mission starten</button>
            <button type="button" class="wg-story-btn wg-story-btn--nav" data-wg-story-action="teleport-target">Zum Missionsstart</button>
            <button type="button" class="wg-story-btn" data-wg-story-action="hide-mission">Später (Free Roam)</button>
            <button type="button" class="wg-story-btn wg-story-btn--warn" data-wg-story-action="skip-mission"${canSkip ? '' : ' hidden'}>Mission überspringen</button>
          </div>
        </div>
      </div>`;
  }

  showMissionPill(beat: StoryMissionPanelBeat): void {
    if (this.disposed) return;
    this.galleryOpen = false;
    this.root.hidden = false;
    this.root.innerHTML = `
      <button type="button" class="wg-story-pill" data-wg-story-action="reopen-mission">
        Story: ${escapeHtml(beat.title)} · Mission öffnen
      </button>`;
  }

  showDecision(beat: StoryDecisionBeat): void {
    if (this.disposed) return;
    this.galleryOpen = false;
    this.root.hidden = false;
    const options = beat.options
      .map(
        (option) => `
          <button type="button" class="wg-story-btn wg-story-option" data-wg-story-action="choose" data-wg-story-option="${escapeHtml(option.id)}">
            <span class="wg-story-option-label">${escapeHtml(option.label)}</span>
            <span class="wg-story-option-hint">${escapeHtml(option.hint)}</span>
          </button>`,
      )
      .join('');
    this.root.innerHTML = `
      <div class="wg-story wg-story--decision" role="dialog" aria-modal="false" aria-label="Entscheidung">
        <div class="wg-story-box">
          <p class="wg-story-kicker">Entscheidung</p>
          <p class="wg-story-text wg-story-text--prompt">${escapeHtml(beat.prompt)}</p>
          <div class="wg-story-options">${options}</div>
        </div>
      </div>`;
  }

  showReward(beat: StoryRewardBeat): void {
    if (this.disposed) return;
    this.galleryOpen = false;
    this.root.hidden = false;
    const extras: string[] = [];
    if (beat.vehicleName) extras.push(`<li class="wg-story-reward-item">Fahrzeug: <strong>${escapeHtml(beat.vehicleName)}</strong></li>`);
    if (beat.weaponName) extras.push(`<li class="wg-story-reward-item">Waffe: <strong>${escapeHtml(beat.weaponName)}</strong></li>`);
    this.root.innerHTML = `
      <div class="wg-story wg-story--reward" role="dialog" aria-modal="false" aria-label="Belohnung">
        <div class="wg-story-box wg-story-box--reward">
          <p class="wg-story-kicker">Belohnung</p>
          <h3 class="wg-story-title">${escapeHtml(beat.title)}</h3>
          <p class="wg-story-text">${escapeHtml(beat.text)}</p>
          <ul class="wg-story-rewards">
            <li class="wg-story-reward-item">Geld: <strong>+$${Math.max(0, Math.round(beat.cash))}</strong></li>
            ${extras.join('')}
          </ul>
          <div class="wg-story-actions">
            <button type="button" class="wg-story-btn wg-story-btn--primary" data-wg-story-action="next">Weiter</button>
          </div>
        </div>
      </div>`;
  }

  showChapterSummary(beat: StoryChapterSummaryBeat, stats: StoryChapterStats): void {
    if (this.disposed) return;
    this.galleryOpen = false;
    this.root.hidden = false;
    this.root.innerHTML = `
      <div class="wg-story wg-story--summary" role="dialog" aria-modal="false" aria-label="Kapitel-Abschluss">
        <div class="wg-story-box wg-story-box--summary">
          <p class="wg-story-kicker">${escapeHtml(beat.chapterLabel)} abgeschlossen</p>
          <h2 class="wg-story-title">${escapeHtml(beat.title)}</h2>
          <p class="wg-story-sub">${escapeHtml(beat.text)}</p>
          <dl class="wg-story-stats">
            <div><dt>Zeit</dt><dd>${Math.floor(stats.timeSec / 60)}:${String(stats.timeSec % 60).padStart(2, '0')}</dd></div>
            <div><dt>Fehlversuche</dt><dd>${stats.failures}</dd></div>
            <div><dt>Missionen</dt><dd>${stats.missionsDone}/${stats.missionsTotal}</dd></div>
          </dl>
          <div class="wg-story-actions">
            <button type="button" class="wg-story-btn wg-story-btn--primary" data-wg-story-action="next">Weiter</button>
          </div>
        </div>
      </div>`;
  }

  showEnding(ending: StoryEndingDef, isNew: boolean): void {
    if (this.disposed) return;
    this.galleryOpen = false;
    this.root.hidden = false;
    this.root.innerHTML = `
      <div class="wg-story wg-story--ending" role="dialog" aria-modal="false" aria-label="Ende">
        <div class="wg-story-box wg-story-box--ending">
          <p class="wg-story-kicker">${isNew ? 'Neues Ende freigeschaltet' : 'Ende'}</p>
          <h2 class="wg-story-title">${escapeHtml(ending.title)}</h2>
          <p class="wg-story-sub">${escapeHtml(ending.subtitle)}</p>
          <p class="wg-story-text">${escapeHtml(ending.description)}</p>
          ${ending.epilogue ? `<p class="wg-story-text wg-story-ending-epilogue">${escapeHtml(ending.epilogue)}</p>` : ''}
          <ul class="wg-story-rewards wg-story-ending-scene">
            ${ending.scene.map((line) => `<li class="wg-story-reward-item">${escapeHtml(line)}</li>`).join('')}
          </ul>
          <p class="wg-story-sub">Im freien Spiel: ${escapeHtml(ending.effectText)}</p>
          <div class="wg-story-actions">
            <button type="button" class="wg-story-btn wg-story-btn--primary" data-wg-story-action="next">Weiter</button>
          </div>
        </div>
      </div>`;
  }

  showGallery(
    endingsSeen: readonly StoryEndingId[],
    highlight: StoryEndingId | null,
    canRestart = false,
  ): void {
    if (this.disposed) return;
    this.galleryOpen = true;
    this.root.hidden = false;
    const cards = STORY_ENDING_ORDER.map((id) => {
      const def = STORY_ENDINGS[id];
      const unlocked = endingsSeen.includes(id);
      const isHighlight = unlocked && highlight === id;
      if (!unlocked) {
        return `
          <li class="wg-story-gallery-card is-locked" data-wg-ending="${id}">
            <span class="wg-story-gallery-mark" aria-hidden="true">?</span>
            <strong class="wg-story-gallery-title">???</strong>
            <span class="wg-story-gallery-sub">Noch nicht freigeschaltet</span>
          </li>`;
      }
      return `
        <li class="wg-story-gallery-card${isHighlight ? ' is-highlight' : ''}" data-wg-ending="${id}">
          <span class="wg-story-gallery-mark" aria-hidden="true">★</span>
          <strong class="wg-story-gallery-title">${escapeHtml(def.title)}</strong>
          <span class="wg-story-gallery-sub">${escapeHtml(def.subtitle)}</span>
          <span class="wg-story-gallery-desc">${escapeHtml(def.description)}</span>
          ${def.epilogue ? `<span class="wg-story-gallery-epilogue">${escapeHtml(def.epilogue)}</span>` : ''}
          <span class="wg-story-gallery-scene">${def.scene.map((line) => escapeHtml(line)).join(' ')}</span>
          <span class="wg-story-gallery-effect">Freies Spiel: ${escapeHtml(def.effectText)}</span>
        </li>`;
    }).join('');
    this.root.innerHTML = `
      <div class="wg-story wg-story--gallery" role="dialog" aria-modal="true" aria-label="Enden-Galerie">
        <div class="wg-story-box wg-story-box--gallery">
          <p class="wg-story-kicker">Enden-Galerie</p>
          <h2 class="wg-story-title">Deine Enden</h2>
          <p class="wg-story-sub">${endingsSeen.length}/${STORY_ENDING_ORDER.length} Enden freigeschaltet</p>
          <ul class="wg-story-gallery">${cards}</ul>
          <div class="wg-story-actions">
            <button type="button" class="wg-story-btn wg-story-btn--primary" data-wg-story-action="close-gallery">Schließen</button>
            ${canRestart ? '<button type="button" class="wg-story-btn" data-wg-story-action="restart-story">Story neu spielen</button>' : ''}
          </div>
        </div>
      </div>`;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.removeEventListener('click', this.handleClick);
    this.root.remove();
  }
}
