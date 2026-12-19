import type { MultiplayerView } from '../multiplayer/MultiplayerManager.ts';
import {
  activityLabel,
  activityPlaces,
  activityStatusText,
  totalProgress,
  type ActivityKind,
} from '../multiplayer/activities.ts';
import {
  CHAT_MAX_LENGTH,
  DRIVER_COLOR_PALETTE,
  EMOTE_IDS,
  EMOTE_LABELS,
  MULTIPLAYER_VEHICLE_IDS,
  NAME_MAX_LENGTH,
  sanitizeProfile,
  type ChatEntry,
  type DriverProfile,
  type EmoteId,
  type MultiplayerVehicleId,
  type RoomAccess,
} from '../multiplayer/protocol.ts';
import {
  PUBLIC_ROOMS,
  otherPublicRooms,
  pingQuality,
  pingQualityLabel,
  publicRoomByCode,
  type PublicRoomDef,
  type PublicRoomInfo,
} from '../multiplayer/publicRooms.ts';
import { buildInviteUrl, normalizeRoomCode } from '../multiplayer/roomCode.ts';
import { TURN_MISSING_HINT } from '../multiplayer/turn.ts';
import './multiplayer.css';

export interface MultiplayerPanelCallbacks {
  createRoom(profile: DriverProfile): Promise<void>;
  joinRoom(code: string, profile: DriverProfile): Promise<void>;
  joinPublicRoom(roomId: string, profile: DriverProfile): Promise<void>;
  setProfile(profile: DriverProfile): void;
  setReady(ready: boolean): void;
  startGame(): boolean;
  kick(peerId: string): void;
  setAccess(access: RoomAccess): void;
  sendChat(text: string): void;
  probePublicRooms(): Promise<Record<string, PublicRoomInfo | null>>;
  quickJoin(profile: DriverProfile): Promise<void>;
  switchPublicRoom(roomId: string, profile: DriverProfile): Promise<void>;
  toggleMuted(): void;
  startActivity(kind: ActivityKind): void;
  cancelActivity(): void;
  joinActivity(kind: ActivityKind): void;
  sendEmote(emote: EmoteId): void;
  /** Overlay aus dem HUD öffnen (Eingaben pausieren, Spiel läuft weiter). */
  openOverlay(): void;
  leave(): void;
  /** Zurück aus dem Hauptbildschirm (ohne Sitzung). */
  close(): void;
}

const PROFILE_STORAGE_KEY = 'webgta.mp.profile.v1';

/** Vorgefertigte Schnellnachrichten für öffentliche Räume. */
export const QUICK_CHAT_MESSAGES: readonly string[] = ['Hallo', 'Folge mir', 'Rennen?'];

const VEHICLE_LABELS: Record<MultiplayerVehicleId, string> = {
  kestrel240: 'Kestrel 240',
  viperaRS: 'Vipera RS',
  bronto440: 'Bronto 440',
  terraHauler: 'Terra Hauler',
  cityCab90: 'City Cab 90',
  precinct9: 'Precinct 9',
  neonVan: 'Neon Van',
};

export function buildVehicleLabel(id: MultiplayerVehicleId): string {
  return VEHICLE_LABELS[id] ?? id;
}

interface StoredProfile {
  name?: unknown;
  model?: unknown;
  color?: unknown;
}

function loadStoredProfile(): DriverProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const stored = parsed as StoredProfile;
        return sanitizeProfile({ name: stored.name, model: stored.model, color: stored.color });
      }
    }
  } catch {
    // LocalStorage kann blockiert sein – Standardprofil nutzen.
  }
  return sanitizeProfile({});
}

function storeProfile(profile: DriverProfile): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // optional
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hexColor(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}

function modelOptionsHtml(selected: string): string {
  return MULTIPLAYER_VEHICLE_IDS.map(
    (id) =>
      `<option value="${id}"${id === selected ? ' selected' : ''}>${escapeHtml(buildVehicleLabel(id))}</option>`,
  ).join('');
}

function colorOptionsHtml(selected: number): string {
  return DRIVER_COLOR_PALETTE.map(
    ({ name, color }) =>
      `<option value="${color}"${color === selected ? ' selected' : ''}>${escapeHtml(name)}</option>`,
  ).join('');
}

function profileFieldsHtml(profile: DriverProfile, disabled: boolean): string {
  const dis = disabled ? ' disabled' : '';
  return `
    <div class="wg-mp-fields">
      <label class="wg-mp-field">
        <span class="wg-mp-label">Name</span>
        <input type="text" class="wg-mp-input" data-mp-name maxlength="${NAME_MAX_LENGTH}" value="${escapeHtml(profile.name)}" autocomplete="off" enterkeyhint="done"${dis} />
      </label>
      <label class="wg-mp-field">
        <span class="wg-mp-label">Auto</span>
        <select class="wg-mp-input" data-mp-model${dis}>${modelOptionsHtml(profile.model)}</select>
      </label>
      <label class="wg-mp-field">
        <span class="wg-mp-label">Lack</span>
        <select class="wg-mp-input" data-mp-color${dis}>${colorOptionsHtml(profile.color)}</select>
      </label>
    </div>`;
}

/**
 * Overlay für Multiplayer: öffentliche Server ohne Code, privater Raum mit Code,
 * Lobby mit Bereit-Status/Fahrzeugwahl, Chat für öffentliche Räume, laufende Runde mit
 * Beenden-Knopf, plus kleine Verbindungsanzeige im HUD.
 * Große Knöpfe (≥44 px), kein Querscrollen auf schmalen Handys.
 */
export class MultiplayerPanel {
  private readonly callbacks: MultiplayerPanelCallbacks;
  private readonly el: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private readonly chip: HTMLButtonElement;
  private readonly chipDot: HTMLSpanElement;
  private readonly chipText: HTMLSpanElement;
  private readonly bar: HTMLDivElement;
  private readonly barStatus: HTMLSpanElement;

  private view: MultiplayerView = {
    phase: 'idle',
    role: null,
    code: '',
    selfId: '',
    players: [],
    latencyMs: null,
    maxPlayers: 4,
    roomKind: 'private',
    roomName: '',
    publicRoomId: null,
    access: 'open',
    chat: [],
    hostInBackground: false,
    muted: false,
    turnReady: false,
    activity: null,
    myEmote: null,
  };
  /** Nach dem Öffnen automatisch zum Chat/Emote-Bereich scrollen. */
  private pendingFocus: 'chat' | 'emote' | null = null;
  private profile: DriverProfile = loadStoredProfile();
  private openState = false;
  private busy = false;
  private error: string | null = null;
  private joinCode = '';
  private lastSignature = '';
  private copyFeedback = '';
  private disposed = false;
  private roomCounts: Record<string, PublicRoomInfo | null> | null = null;
  private roomsLoading = false;
  private joiningRoomId: string | null = null;

  private readonly handleClick = (event: Event): void => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const actionEl = target.closest<HTMLElement>('[data-mp-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.mpAction;
    if (action === 'create') {
      void this.startCreate();
    } else if (action === 'join') {
      void this.startJoin();
    } else if (action === 'join-public') {
      const roomId = actionEl.dataset.mpRoom;
      if (roomId) void this.startJoinPublic(roomId);
    } else if (action === 'quick-join') {
      void this.startQuickJoin();
    } else if (action === 'switch-room') {
      const roomId = actionEl.dataset.mpRoom;
      if (roomId) void this.startSwitchRoom(roomId);
    } else if (action === 'toggle-mute') {
      this.callbacks.toggleMuted();
    } else if (action === 'emote') {
      const emote = actionEl.dataset.mpEmote as EmoteId | undefined;
      if (emote) this.callbacks.sendEmote(emote);
    } else if (action === 'start-race') {
      this.callbacks.startActivity('race');
    } else if (action === 'start-coop') {
      this.callbacks.startActivity('coop');
    } else if (action === 'cancel-activity') {
      this.callbacks.cancelActivity();
    } else if (action === 'join-activity') {
      const kind = actionEl.dataset.mpKind;
      if (kind === 'race' || kind === 'coop') this.callbacks.joinActivity(kind);
    } else if (action === 'bar-chat') {
      this.pendingFocus = 'chat';
      this.callbacks.openOverlay();
    } else if (action === 'bar-emote') {
      this.pendingFocus = 'emote';
      this.callbacks.openOverlay();
    } else if (action === 'bar-menu') {
      this.callbacks.openOverlay();
    } else if (action === 'refresh-rooms') {
      void this.refreshPublicRooms();
    } else if (action === 'set-access') {
      const access = actionEl.dataset.mpAccess;
      if (access === 'open' || access === 'code') this.callbacks.setAccess(access);
    } else if (action === 'quick-chat') {
      const text = actionEl.dataset.mpText;
      if (text) this.callbacks.sendChat(text);
    } else if (action === 'chat-send') {
      this.sendChatFromInput();
    } else if (action === 'back') {
      this.callbacks.close();
    } else if (action === 'ready') {
      const self = this.view.players.find((player) => player.id === this.view.selfId);
      this.callbacks.setReady(!(self?.ready ?? false));
    } else if (action === 'start') {
      this.callbacks.startGame();
    } else if (action === 'leave') {
      this.callbacks.leave();
    } else if (action === 'copy') {
      void this.copyInvite(false);
    } else if (action === 'share') {
      void this.copyInvite(true);
    } else if (action === 'kick') {
      const peerId = actionEl.dataset.mpPeer;
      if (peerId) this.callbacks.kick(peerId);
    }
  };

  private readonly handleChange = (event: Event): void => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target instanceof HTMLInputElement && target.matches('[data-mp-name]')) {
      this.updateProfile({ name: target.value });
      return;
    }
    if (target instanceof HTMLSelectElement && target.matches('[data-mp-model]')) {
      this.updateProfile({ model: target.value });
      return;
    }
    if (target instanceof HTMLSelectElement && target.matches('[data-mp-color]')) {
      this.updateProfile({ color: Number(target.value) });
      return;
    }
    if (target instanceof HTMLInputElement && target.matches('[data-mp-code]')) {
      const normalized = normalizeRoomCode(target.value);
      if (target.value !== normalized) target.value = normalized;
      this.joinCode = normalized;
    }
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter') return;
    const target = event.target as HTMLElement | null;
    if (target instanceof HTMLInputElement && target.matches('[data-mp-code]')) {
      event.preventDefault();
      void this.startJoin();
    } else if (target instanceof HTMLInputElement && target.matches('[data-mp-chat-input]')) {
      event.preventDefault();
      this.sendChatFromInput();
    } else if (target instanceof HTMLInputElement && target.matches('[data-mp-name]')) {
      event.preventDefault();
      target.blur();
    }
  };

  constructor(root: HTMLElement, callbacks: MultiplayerPanelCallbacks) {
    this.callbacks = callbacks;

    this.el = document.createElement('div');
    this.el.className = 'wg-mp';
    this.el.hidden = true;
    this.el.innerHTML = '<div class="wg-mp-card" role="dialog" aria-modal="true" aria-label="Multiplayer"></div>';
    root.appendChild(this.el);
    this.card = this.el.querySelector<HTMLDivElement>('.wg-mp-card')!;
    this.el.addEventListener('click', this.handleClick);
    this.el.addEventListener('change', this.handleChange);
    this.el.addEventListener('keydown', this.handleKeyDown);

    // Verbindungsanzeige im HUD (oben links neben Pause/Hilfe).
    this.chip = document.createElement('button');
    this.chip.type = 'button';
    this.chip.className = 'wg-mp-chip';
    this.chip.hidden = true;
    this.chip.setAttribute('aria-label', 'Multiplayer-Status');
    this.chipDot = document.createElement('span');
    this.chipDot.className = 'wg-mp-chip__dot';
    this.chipText = document.createElement('span');
    this.chipText.className = 'wg-mp-chip__text';
    this.chip.append(this.chipDot, this.chipText);
    const hudTopLeft = root.querySelector<HTMLElement>('.wg-hud__topleft');
    if (hudTopLeft) hudTopLeft.appendChild(this.chip);
    else root.appendChild(this.chip);

    // Kleine Multiplayer-Leiste im HUD (Handy-freundlich): Chat, Emotes, Menü.
    this.bar = document.createElement('div');
    this.bar.className = 'wg-mp-bar';
    this.bar.hidden = true;
    this.bar.innerHTML = `
      <span class="wg-mp-bar__status" data-mp-bar-status></span>
      <button type="button" class="wg-mp-bar__btn" data-mp-action="bar-chat" aria-label="Chat öffnen">Chat</button>
      <button type="button" class="wg-mp-bar__btn" data-mp-action="bar-emote" aria-label="Emotes öffnen">Emotes</button>
      <button type="button" class="wg-mp-bar__btn" data-mp-action="bar-menu" aria-label="Multiplayer-Menü öffnen">Menü</button>`;
    this.bar.addEventListener('click', this.handleClick);
    this.barStatus = this.bar.querySelector<HTMLSpanElement>('[data-mp-bar-status]')!;
    root.appendChild(this.bar);
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(autoJoinCode?: string): void {
    if (this.disposed) return;
    this.openState = true;
    this.el.hidden = false;
    this.error = null;
    this.copyFeedback = '';
    this.busy = false;
    this.joiningRoomId = null;
    this.lastSignature = '';
    this.render();
    this.applyPendingFocus();
    void this.refreshPublicRooms();
    if (autoJoinCode) {
      const publicRoom = publicRoomByCode(autoJoinCode);
      if (publicRoom) {
        void this.startJoinPublic(publicRoom.id);
      } else {
        const normalized = normalizeRoomCode(autoJoinCode);
        this.joinCode = normalized;
        if (normalized.length === 6) {
          void this.startJoin();
        }
      }
    }
  }

  close(): void {
    this.openState = false;
    this.el.hidden = true;
    this.error = null;
    this.pendingFocus = null;
    // HUD-Leiste/Chip sofort wieder zeigen (ohne Neuaufbau des Overlays).
    this.renderChip();
  }

  /** Scrollt nach dem Öffnen zum Chat/Emote-Bereich (aus der HUD-Leiste). */
  private applyPendingFocus(): void {
    const mode = this.pendingFocus;
    this.pendingFocus = null;
    if (!mode) return;
    if (mode === 'chat') {
      const input = this.card.querySelector<HTMLInputElement>('[data-mp-chat-input]');
      if (input) {
        input.scrollIntoView({ block: 'center' });
        input.focus();
        return;
      }
    }
    const emotes = this.card.querySelector<HTMLElement>('[data-mp-emotes]');
    emotes?.scrollIntoView({ block: 'center' });
  }

  /** ESC: schließt nur den Hauptbildschirm ohne Sitzung; in Lobby/Spiel ignorieren. */
  handleEscape(): boolean {
    if (!this.openState) return false;
    if (this.view.phase === 'idle' && !this.busy) {
      this.callbacks.close();
      return true;
    }
    return true;
  }

  setView(view: MultiplayerView): void {
    this.view = view;
    this.render();
  }

  /** Desktop-Taste: beim nächsten Öffnen Chat oder Emotes fokussieren. */
  focusShortcut(mode: 'chat' | 'emote'): void {
    this.pendingFocus = mode;
    if (this.openState) this.applyPendingFocus();
  }

  /** Fehler von außen anzeigen (z. B. wenn der Manager beim Beitritt scheitert). */
  showError(message: string): void {
    this.error = message;
    this.busy = false;
    this.joiningRoomId = null;
    this.lastSignature = '';
    this.render();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.el.removeEventListener('click', this.handleClick);
    this.el.removeEventListener('change', this.handleChange);
    this.el.removeEventListener('keydown', this.handleKeyDown);
    this.el.remove();
    this.chip.remove();
    this.bar.removeEventListener('click', this.handleClick);
    this.bar.remove();
  }

  // ------------------------------------------------------------ Aktionen

  private updateProfile(patch: { name?: unknown; model?: unknown; color?: unknown }): void {
    this.profile = sanitizeProfile({ ...this.profile, ...patch });
    storeProfile(this.profile);
    this.callbacks.setProfile(this.profile);
  }

  private async startCreate(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    this.lastSignature = '';
    this.render();
    try {
      await this.callbacks.createRoom(this.profile);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Raum konnte nicht erstellt werden.';
    } finally {
      this.busy = false;
      this.lastSignature = '';
      this.render();
    }
  }

  private async startJoin(): Promise<void> {
    if (this.busy) return;
    const codeInput = this.card.querySelector<HTMLInputElement>('[data-mp-code]');
    if (codeInput) this.joinCode = normalizeRoomCode(codeInput.value);
    if (this.joinCode.length !== 6) {
      this.error = 'Bitte einen 6-stelligen Raumcode eingeben.';
      this.render();
      return;
    }
    this.busy = true;
    this.error = null;
    this.lastSignature = '';
    this.render();
    try {
      await this.callbacks.joinRoom(this.joinCode, this.profile);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Beitritt fehlgeschlagen.';
    } finally {
      this.busy = false;
      this.lastSignature = '';
      this.render();
    }
  }

  private async startJoinPublic(roomId: string): Promise<void> {
    if (this.busy) return;
    const room = PUBLIC_ROOMS.find((entry) => entry.id === roomId);
    if (!room) {
      this.error = 'Dieser öffentliche Server ist unbekannt.';
      this.render();
      return;
    }
    this.busy = true;
    this.joiningRoomId = room.id;
    this.error = null;
    this.lastSignature = '';
    this.render();
    try {
      await this.callbacks.joinPublicRoom(room.id, this.profile);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Beitritt fehlgeschlagen.';
    } finally {
      this.busy = false;
      this.joiningRoomId = null;
      this.lastSignature = '';
      this.render();
    }
  }

  private async startQuickJoin(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    this.joiningRoomId = 'auto';
    this.lastSignature = '';
    this.render();
    try {
      await this.callbacks.quickJoin(this.profile);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Beitritt fehlgeschlagen.';
    } finally {
      this.busy = false;
      this.joiningRoomId = null;
      this.lastSignature = '';
      this.render();
    }
  }

  private async startSwitchRoom(roomId: string): Promise<void> {
    if (this.busy) return;
    const room = PUBLIC_ROOMS.find((entry) => entry.id === roomId);
    if (!room) return;
    this.busy = true;
    this.joiningRoomId = room.id;
    this.error = null;
    this.lastSignature = '';
    this.render();
    try {
      await this.callbacks.switchPublicRoom(room.id, this.profile);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Raumwechsel fehlgeschlagen.';
    } finally {
      this.busy = false;
      this.joiningRoomId = null;
      this.lastSignature = '';
      this.render();
    }
  }

  private async refreshPublicRooms(): Promise<void> {
    if (this.roomsLoading) return;
    this.roomsLoading = true;
    this.lastSignature = '';
    this.render();
    try {
      this.roomCounts = await this.callbacks.probePublicRooms();
    } catch {
      this.roomCounts = null;
    } finally {
      this.roomsLoading = false;
      this.lastSignature = '';
      this.render();
    }
  }

  private sendChatFromInput(): void {
    const input = this.card.querySelector<HTMLInputElement>('[data-mp-chat-input]');
    if (!input) return;
    const text = input.value.trim().slice(0, CHAT_MAX_LENGTH);
    if (!text) return;
    this.callbacks.sendChat(text);
    input.value = '';
  }

  private async copyInvite(share: boolean): Promise<void> {
    const url = buildInviteUrl(window.location.href || 'https://fmplays.de/webgta', this.view.code);
    const shareApi = typeof navigator !== 'undefined' ? navigator.share?.bind(navigator) : undefined;
    if (share) {
      if (shareApi) {
        try {
          await shareApi({
            title: 'Web GTA Multiplayer',
            text: `Spiel mit mir Web GTA! Raumcode: ${this.view.code}`,
            url,
          });
          return;
        } catch (error) {
          if ((error as { name?: string })?.name === 'AbortError') return;
        }
      }
    }
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const area = document.createElement('textarea');
        area.value = url;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        this.el.appendChild(area);
        area.select();
        copied = document.execCommand('copy');
        area.remove();
      } catch {
        copied = false;
      }
    }
    this.copyFeedback = copied ? 'Link kopiert!' : `Link: ${url}`;
    this.lastSignature = '';
    this.render();
  }

  // ------------------------------------------------------------ Darstellung

  private render(): void {
    if (this.disposed) return;
    this.renderChip();
    if (!this.openState) return;

    const screen = this.currentScreen();
    const playersKey = this.view.players
      .map((p) => `${p.id}:${p.name}:${p.model}:${p.color}:${p.ready}`)
      .join('|');
    const chatKey = this.view.chat.map((c) => `${c.from}:${c.name}:${c.text}:${c.at}`).join('|');
    const countsKey = this.roomCounts
      ? PUBLIC_ROOMS.map((room) => {
          const info = this.roomCounts?.[room.id];
          return info ? `${info.players}/${info.maxPlayers}/${info.access}` : 'frei';
        }).join(',')
      : '–';
    const signature = [
      screen,
      this.busy ? '1' : '0',
      this.error ?? '',
      this.view.phase,
      this.view.role ?? '',
      this.view.code,
      this.view.selfId,
      this.view.hostInBackground ? '1' : '0',
      this.view.maxPlayers,
      this.view.roomKind,
      this.view.roomName,
      this.view.publicRoomId ?? '',
      this.view.access,
      playersKey,
      chatKey,
      countsKey,
      this.roomsLoading ? '1' : '0',
      this.joiningRoomId ?? '',
      this.copyFeedback,
      this.joinCode,
      this.view.muted ? '1' : '0',
      this.view.turnReady ? '1' : '0',
      this.view.myEmote ?? '',
      JSON.stringify(this.view.activity ?? null),
      this.view.latencyMs ?? '',
      screen === 'main' ? this.profile.name : '',
      screen === 'main' ? this.profile.model : '',
      screen === 'main' ? this.profile.color : '',
    ].join('\u0001');
    if (signature === this.lastSignature) return;
    this.lastSignature = signature;

    const scrollTop = this.el.scrollTop;
    // Chat-Eingabe beim Neuzeichnen nicht verlieren.
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    const chatDraft =
      active instanceof HTMLInputElement && active.matches('[data-mp-chat-input]')
        ? { value: active.value, start: active.selectionStart, end: active.selectionEnd }
        : null;
    if (screen === 'main') this.card.innerHTML = this.renderMain();
    else if (screen === 'lobby') this.card.innerHTML = this.renderLobby();
    else this.card.innerHTML = this.renderGame();
    this.el.scrollTop = scrollTop;
    if (chatDraft) {
      const input = this.card.querySelector<HTMLInputElement>('[data-mp-chat-input]');
      if (input) {
        input.value = chatDraft.value;
        input.focus();
        try {
          input.setSelectionRange(chatDraft.start, chatDraft.end);
        } catch {
          // optional
        }
      }
    }
  }

  private currentScreen(): 'main' | 'lobby' | 'game' {
    if (this.view.phase === 'lobby') return 'lobby';
    if (this.view.phase === 'playing') return 'game';
    return 'main';
  }

  private renderChip(): void {
    const playing = this.view.phase === 'playing' || (this.view.phase === 'lobby' && this.view.role !== null);
    if (!playing) {
      this.chip.hidden = true;
      this.bar.hidden = true;
      return;
    }
    this.chip.hidden = false;
    const count = `${this.view.players.length}/${this.view.maxPlayers}`;
    const quality = pingQuality(this.view.latencyMs, this.view.role);
    let latencyText = '';
    let tone = 'ok';
    if (quality === 'host') {
      latencyText = 'Host';
    } else if (this.view.latencyMs !== null) {
      latencyText = `${this.view.latencyMs} ms · ${pingQualityLabel(quality)}`;
      if (quality === 'bad') tone = 'bad';
      else if (quality === 'ok') tone = 'warn';
    } else {
      latencyText = '…';
    }
    this.chipDot.dataset.tone = tone;
    this.chipText.textContent = `MP ${count} · ${latencyText}${this.view.muted ? ' · stumm' : ''}`;

    // HUD-Leiste nur im laufenden Spiel und nur, wenn das Overlay zu ist.
    const showBar = this.view.phase === 'playing' && !this.openState;
    this.bar.hidden = !showBar;
    if (showBar) {
      const activity = this.view.activity;
      const parts: string[] = [];
      if (activity && activity.phase !== 'finished') {
        parts.push(activityStatusText(activity, this.view.selfId));
      }
      if (this.view.myEmote) parts.push(`Du: ${EMOTE_LABELS[this.view.myEmote]}`);
      this.barStatus.textContent = parts.join(' · ');
      this.barStatus.hidden = parts.length === 0;
    }
  }

  private renderTurnHintHtml(): string {
    if (this.view.turnReady) return '';
    return `<p class="wg-mp-warn" data-mp-turn-hint>${escapeHtml(TURN_MISSING_HINT)}</p>`;
  }

  private renderMuteButton(): string {
    return `<button type="button" class="wg-menu-btn wg-mp-btn wg-mp-mute" data-mp-action="toggle-mute" aria-pressed="${this.view.muted ? 'true' : 'false'}">${this.view.muted ? 'Stumm: an (Ton/Hinweise aus)' : 'Stumm: aus'}</button>`;
  }

  private renderEmotesHtml(): string {
    const buttons = EMOTE_IDS.map(
      (id) =>
        `<button type="button" class="wg-menu-btn wg-mp-emote" data-mp-action="emote" data-mp-emote="${id}" aria-label="${escapeHtml(EMOTE_LABELS[id])}">${escapeHtml(EMOTE_LABELS[id])}</button>`,
    ).join('');
    return `<div class="wg-mp-emotes" data-mp-emotes><p class="wg-mp-label">Gesten</p><div class="wg-mp-emoterow">${buttons}</div></div>`;
  }

  private renderRoomSwitchHtml(): string {
    if (this.view.roomKind !== 'public') return '';
    const rooms = otherPublicRooms(this.view.publicRoomId);
    const buttons = rooms
      .map((room) => {
        const busy = this.joiningRoomId === room.id;
        return `<button type="button" class="wg-menu-btn wg-mp-switch" data-mp-action="switch-room" data-mp-room="${room.id}"${this.busy ? ' disabled' : ''}>${busy ? 'Wechsle …' : `Wechsel zu ${escapeHtml(room.name)}`}</button>`;
      })
      .join('');
    return `<div class="wg-mp-switchrow"><p class="wg-mp-label">Raum wechseln</p>${buttons}</div>`;
  }

  private renderActivityHtml(): string {
    const activity = this.view.activity;
    const isHost = this.view.role === 'host';
    const status = activity ? activityStatusText(activity, this.view.selfId) : '';
    const self = activity?.participants.find((p) => p.id === this.view.selfId);
    const running = activity !== null && activity.phase !== 'finished';
    let places = '';
    if (activity && (activity.phase === 'finished' || activity.kind === 'race')) {
      const rows = activityPlaces(activity)
        .map((p) => `<li>${p.place ? `${p.place}. ` : ''}${escapeHtml(p.name)} · ${p.progress}/${activity.total}</li>`)
        .join('');
      places = `<ol class="wg-mp-places">${rows}</ol>`;
    }
    let actions = '';
    if (isHost) {
      if (running) {
        actions = `<button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="cancel-activity">Aktivität abbrechen</button>`;
      } else {
        actions = `
          <div class="wg-mp-row">
            <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn" data-mp-action="start-race">Stadtrennen starten</button>
            <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn" data-mp-action="start-coop">Coop-Paketjagd starten</button>
          </div>`;
      }
    } else if (activity) {
      if (running && !self) {
        actions = `<button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn" data-mp-action="join-activity" data-mp-kind="${activity.kind}">Mitmachen: ${escapeHtml(activityLabel(activity.kind))}</button>`;
      } else if (activity.phase === 'finished') {
        actions = `<p class="wg-mp-note">Der Host kann ein neues Rennen oder eine neue Paketjagd starten.</p>`;
      } else {
        actions = `<p class="wg-mp-note">Du bist dabei. Folge den leuchtenden Markern.</p>`;
      }
    } else {
      actions = `<p class="wg-mp-note">Warte auf den Host: Er kann ein Stadtrennen oder eine Coop-Paketjagd starten.</p>`;
    }
    const coopInfo = activity?.kind === 'coop' ? ` · Pakete im Team: ${totalProgress(activity)}/${activity.total}` : '';
    return `
      <div class="wg-mp-activity" data-mp-activity>
        <p class="wg-mp-label">Gemeinsam spielen</p>
        ${activity ? `<p class="wg-mp-status" data-mp-activity-status>${escapeHtml(status)}${coopInfo}</p>` : '<p class="wg-mp-note">Noch keine Aktivität. Der Host startet ein Stadtrennen oder eine Coop-Paketjagd.</p>'}
        ${places}
        ${actions}
      </div>`;
  }

  private renderErrorHtml(): string {
    return this.error ? `<p class="wg-mp-error" role="alert">${escapeHtml(this.error)}</p>` : '';
  }

  private publicRoomCountText(room: PublicRoomDef): string {
    if (this.roomsLoading && !this.roomCounts) return 'Spieler werden geladen …';
    const info = this.roomCounts?.[room.id];
    if (info) {
      const access = info.access === 'code' ? 'nur mit Code' : 'offen für alle';
      return `${info.players}/${info.maxPlayers} Spieler · ${access}`;
    }
    return `0/${room.maxPlayers} Spieler · frei`;
  }

  private renderMain(): string {
    const connecting = this.view.phase === 'connecting' || this.busy;
    const dis = connecting ? ' disabled' : '';
    const role = this.view.role;
    let statusText = '';
    if (this.joiningRoomId) {
      const room = PUBLIC_ROOMS.find((entry) => entry.id === this.joiningRoomId);
      statusText = `Verbinde mit ${escapeHtml(room?.title ?? this.joiningRoomId)} …`;
    } else if (connecting) {
      statusText =
        role === 'client'
          ? `Verbinde mit Raum ${escapeHtml(this.view.code)} …`
          : role === 'host'
            ? 'Raum wird erstellt …'
            : '';
    }
    const roomCards = PUBLIC_ROOMS.map((room) => {
      const joining = this.joiningRoomId === room.id;
      return `
        <li class="wg-mp-room" data-mp-room-card="${room.id}">
          <span class="wg-mp-room__body">
            <span class="wg-mp-room__title">${escapeHtml(room.title)}</span>
            <span class="wg-mp-room__count" data-mp-room-count="${room.id}">${escapeHtml(this.publicRoomCountText(room))}</span>
          </span>
          <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn wg-mp-room__join" data-mp-action="join-public" data-mp-room="${room.id}"${dis}>${joining ? 'Verbinde …' : 'Beitreten'}</button>
        </li>`;
    }).join('');
    return `
      <p class="wg-mp-heading">Multiplayer</p>
      <p class="wg-mp-hint">Spielt zusammen in Neon Bay. Öffentliche Server brauchen keinen Code (bis zu 8 Spieler). Ein privater Raum geht mit Code (bis zu 4 Spieler). Verkehr und Fußgänger laufen bei jedem lokal.</p>
      ${profileFieldsHtml(this.profile, connecting)}
      <div class="wg-mp-sectionhead">
        <p class="wg-mp-label">Öffentliche Server</p>
        <button type="button" class="wg-menu-btn wg-mp-refresh" data-mp-action="refresh-rooms"${this.roomsLoading ? ' disabled' : ''}>${this.roomsLoading ? 'Lade …' : 'Aktualisieren'}</button>
      </div>
      <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn wg-mp-quickjoin" data-mp-action="quick-join"${dis}>${this.joiningRoomId === 'auto' ? 'Suche freien Server …' : 'Schnell beitreten (nächster freier Server)'}</button>
      <ul class="wg-mp-rooms">${roomCards}</ul>
      <p class="wg-mp-note">Räume sind nicht dauerhaft: Sie bestehen, solange ein Host online ist. Der erste Spieler wird Host. Fällt der Host weg, übernimmt ein anderer Spieler den Raum.</p>
      <p class="wg-mp-label">Privater Raum: Code eingeben &amp; beitreten</p>
      <div class="wg-mp-joinrow">
        <input type="text" class="wg-mp-input wg-mp-codeinput" data-mp-code maxlength="6" placeholder="z. B. K7M2QX" value="${escapeHtml(this.joinCode)}" autocapitalize="characters" autocomplete="off" spellcheck="false" enterkeyhint="go" aria-label="Raumcode"${dis} />
        <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="join"${dis}>Beitreten</button>
      </div>
      <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn" data-mp-action="create"${dis}>Privaten Raum erstellen</button>
      ${statusText ? `<p class="wg-mp-status" role="status">${statusText}</p>` : ''}
      ${this.renderErrorHtml()}
      ${this.renderTurnHintHtml()}
      ${this.renderMuteButton()}
      <p class="wg-mp-note">Im WLAN klappt die Verbindung direkt. Im Mobilfunk (LTE/5G) braucht das Spiel ein TURN-Relais. Sobald der Server TURN-Daten liefert, wird es automatisch genutzt.</p>
      <button type="button" class="wg-menu-btn wg-mp-btn wg-mp-back" data-mp-action="back">Zurück</button>`;
  }

  private renderChatHtml(): string {
    const entries: ChatEntry[] = this.view.chat;
    const rows = entries.length
      ? entries
          .map((entry) => {
            const isSelf = entry.from === this.view.selfId;
            return `<li class="wg-mp-chat__msg${isSelf ? ' is-self' : ''}"><span class="wg-mp-chat__name">${escapeHtml(isSelf ? 'Du' : entry.name)}</span> ${escapeHtml(entry.text)}</li>`;
          })
          .join('')
      : '<li class="wg-mp-chat__empty">Noch keine Nachrichten.</li>';
    const quick = QUICK_CHAT_MESSAGES.map(
      (text) =>
        `<button type="button" class="wg-menu-btn wg-mp-quick" data-mp-action="quick-chat" data-mp-text="${escapeHtml(text)}">${escapeHtml(text)}</button>`,
    ).join('');
    return `
      <div class="wg-mp-chat">
        <p class="wg-mp-label">Chat</p>
        <ul class="wg-mp-chat__list" aria-live="polite">${rows}</ul>
        <div class="wg-mp-quickrow">${quick}</div>
        <div class="wg-mp-chatrow">
          <input type="text" class="wg-mp-input" data-mp-chat-input maxlength="${CHAT_MAX_LENGTH}" placeholder="Kurze Nachricht …" autocomplete="off" enterkeyhint="send" aria-label="Chat-Nachricht" />
          <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="chat-send">Senden</button>
        </div>
      </div>`;
  }

  private renderLobby(): string {
    const code = this.view.code;
    const isHost = this.view.role === 'host';
    const isPublic = this.view.roomKind === 'public';
    const self = this.view.players.find((player) => player.id === this.view.selfId);
    const ready = self?.ready ?? false;
    const others = this.view.players.filter((player) => player.id !== this.view.selfId);
    const allReady = others.every((player) => player.ready);
    const inviteUrl = buildInviteUrl(window.location.href || 'https://fmplays.de/webgta', code);
    const shareApi = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    const rows = this.view.players
      .map((player) => {
        const isSelf = player.id === this.view.selfId;
        const isHostPlayer = player.id === this.view.players[0]?.id;
        const kickBtn =
          isHost && !isSelf
            ? `<button type="button" class="wg-menu-btn wg-mp-kick" data-mp-action="kick" data-mp-peer="${escapeHtml(player.id)}">Entfernen</button>`
            : '';
        const badge = isSelf ? '<span class="wg-mp-badge">Du</span>' : '';
        const hostBadge = isHostPlayer ? '<span class="wg-mp-badge wg-mp-badge--host">Host</span>' : '';
        const readyText = player.ready ? 'Bereit' : 'Nicht bereit';
        return `
          <li class="wg-mp-player${player.ready ? ' is-ready' : ''}">
            <span class="wg-mp-swatch" style="background:${hexColor(player.color)}" aria-hidden="true"></span>
            <span class="wg-mp-player__body">
              <span class="wg-mp-player__name">${escapeHtml(player.name)} ${badge}${hostBadge}</span>
              <span class="wg-mp-player__car">${escapeHtml(buildVehicleLabel(player.model))} · ${readyText}</span>
            </span>
            ${kickBtn}
          </li>`;
      })
      .join('');
    const access = this.view.access;
    const roomBlock = isPublic
      ? `
      <div class="wg-mp-codewrap wg-mp-roominfo">
        <span class="wg-mp-label">Öffentlicher Server</span>
        <p class="wg-mp-roomname" data-mp-room-name>${escapeHtml(this.view.roomName || 'Public')}</p>
        <p class="wg-mp-link">${escapeHtml(publicRoomByCode(code)?.title ?? this.view.roomName)}</p>
        <p class="wg-mp-status">Kein Code nötig – jeder kann über die Serverliste beitreten.</p>
      </div>
      <p class="wg-mp-label">Zugriff</p>
      <div class="wg-mp-access" role="group" aria-label="Zugriff">
        <button type="button" class="wg-menu-btn wg-mp-access__btn${access === 'open' ? ' is-active' : ''}" data-mp-action="set-access" data-mp-access="open" aria-pressed="${access === 'open' ? 'true' : 'false'}"${isHost ? '' : ' disabled'}>Offen für alle</button>
        <button type="button" class="wg-menu-btn wg-mp-access__btn${access === 'code' ? ' is-active' : ''}" data-mp-action="set-access" data-mp-access="code" aria-pressed="${access === 'code' ? 'true' : 'false'}"${isHost ? '' : ' disabled'}>Nur mit Code</button>
      </div>
      <p class="wg-mp-note">${access === 'code' ? 'Neue Spieler kommen nur über den Raumcode rein.' : 'Jeder kann über die Serverliste beitreten.'}${isHost ? '' : ' Der Host stellt das ein.'}</p>`
      : `
      <div class="wg-mp-codewrap">
        <span class="wg-mp-label">Raumcode</span>
        <p class="wg-mp-code" aria-label="Raumcode ${escapeHtml(code)}">${escapeHtml(code)}</p>
        <p class="wg-mp-link">${escapeHtml(inviteUrl)}</p>
        <div class="wg-mp-row">
          <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="copy">Link kopieren</button>
          <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="share">${shareApi ? 'Teilen' : 'Link kopieren'}</button>
        </div>
        ${this.copyFeedback ? `<p class="wg-mp-status" role="status">${escapeHtml(this.copyFeedback)}</p>` : ''}
      </div>`;
    const quality = pingQuality(this.view.latencyMs, this.view.role);
    const pingText =
      quality === 'host'
        ? 'Host (kein Ping nötig)'
        : this.view.latencyMs !== null
          ? `${this.view.latencyMs} ms · ${pingQualityLabel(quality)}`
          : 'wird gemessen …';
    return `
      <p class="wg-mp-heading">Lobby${isPublic ? ` · ${escapeHtml(this.view.roomName)}` : ''}</p>
      ${roomBlock}
      <p class="wg-mp-status" data-mp-ping>Verbindung: ${escapeHtml(pingText)}</p>
      ${this.view.hostInBackground ? '<p class="wg-mp-warn">Hinweis: Der Host-Tab ist im Hintergrund – das Spiel pausiert. Lass den Tab offen!</p>' : ''}
      <p class="wg-mp-label">Spieler (${this.view.players.length}/${this.view.maxPlayers})</p>
      <ul class="wg-mp-players">${rows}</ul>
      ${this.renderRoomSwitchHtml()}
      ${isPublic ? this.renderChatHtml() : ''}
      ${this.renderEmotesHtml()}
      <p class="wg-mp-label">Dein Name, Auto &amp; Lack</p>
      ${profileFieldsHtml(this.profile, false)}
      ${
        isHost
          ? `<p class="wg-mp-note">${allReady ? 'Alle sind bereit – du kannst starten.' : 'Warte, bis alle „Bereit“ gedrückt haben.'}</p>
             <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn" data-mp-action="start"${allReady ? '' : ' disabled'}>Spiel starten</button>`
          : `<button type="button" class="wg-menu-btn ${ready ? '' : 'wg-menu-btn--primary'} wg-mp-btn" data-mp-action="ready">${ready ? 'Nicht mehr bereit' : 'Bereit'}</button>
             <p class="wg-mp-note">${ready ? 'Du bist bereit. Der Host startet das Spiel.' : 'Drücke „Bereit“, wenn du loslegen willst.'}</p>`
      }
      ${this.renderErrorHtml()}
      ${this.renderTurnHintHtml()}
      ${this.renderMuteButton()}
      <button type="button" class="wg-menu-btn wg-menu-btn--danger wg-mp-btn wg-mp-back" data-mp-action="leave">${isHost ? (isPublic ? 'Raum verlassen' : 'Raum schließen') : 'Raum verlassen'}</button>`;
  }

  private renderGame(): string {
    const isHost = this.view.role === 'host';
    const isPublic = this.view.roomKind === 'public';
    const rows = this.view.players
      .map((player) => {
        const isSelf = player.id === this.view.selfId;
        const hostBadge = player.id === this.view.players[0]?.id ? '<span class="wg-mp-badge wg-mp-badge--host">Host</span>' : '';
        const kickBtn =
          isHost && !isSelf && isPublic
            ? `<button type="button" class="wg-menu-btn wg-mp-kick" data-mp-action="kick" data-mp-peer="${escapeHtml(player.id)}">Entfernen</button>`
            : '';
        return `
          <li class="wg-mp-player is-ready">
            <span class="wg-mp-swatch" style="background:${hexColor(player.color)}" aria-hidden="true"></span>
            <span class="wg-mp-player__body">
              <span class="wg-mp-player__name">${escapeHtml(player.name)} ${isSelf ? '<span class="wg-mp-badge">Du</span>' : ''}${hostBadge}</span>
              <span class="wg-mp-player__car">${escapeHtml(buildVehicleLabel(player.model))}</span>
            </span>
            ${kickBtn}
          </li>`;
      })
      .join('');
    const quality = pingQuality(this.view.latencyMs, this.view.role);
    const latency =
      quality === 'host'
        ? 'Du bist Host.'
        : this.view.latencyMs !== null
          ? `Verbindung: ${this.view.latencyMs} ms (${pingQualityLabel(quality)})`
          : 'Verbindung wird gemessen …';
    const roomText = isPublic
      ? `Server <b data-mp-room-name>${escapeHtml(this.view.roomName || 'Public')}</b>`
      : `Raumcode <b>${escapeHtml(this.view.code)}</b>`;
    return `
      <p class="wg-mp-heading">Multiplayer läuft</p>
      <p class="wg-mp-status" data-mp-ping>${roomText} · Spieler ${this.view.players.length}/${this.view.maxPlayers} · ${escapeHtml(latency)}</p>
      ${this.view.hostInBackground ? '<p class="wg-mp-warn">Der Host-Tab ist im Hintergrund – das Spiel pausiert für alle.</p>' : ''}
      <ul class="wg-mp-players">${rows}</ul>
      ${this.renderActivityHtml()}
      ${this.renderChatHtml()}
      ${this.renderEmotesHtml()}
      ${this.renderRoomSwitchHtml()}
      ${this.renderErrorHtml()}
      ${this.renderTurnHintHtml()}
      ${this.renderMuteButton()}
      <p class="wg-mp-note">„Multiplayer beenden“ bringt dich zurück in den Einzelspieler. Dein Fortschritt bleibt erhalten.</p>
      <button type="button" class="wg-menu-btn wg-menu-btn--danger wg-mp-btn" data-mp-action="leave">Multiplayer beenden</button>
      <button type="button" class="wg-menu-btn wg-mp-btn wg-mp-back" data-mp-action="back">Weiter spielen</button>`;
  }
}
