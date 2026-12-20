import type { MultiplayerView } from '../multiplayer/MultiplayerManager.ts';
import {
  activityLabel,
  activityPlaces,
  activityStatusText,
  isGroupActivity,
  totalProgress,
  type ActivityKind,
} from '../multiplayer/activities.ts';
import {
  BIO_MAX_LENGTH,
  FAV_CAR_MAX_LENGTH,
  crewInviteUrl,
  lookLabel,
  normalizeCrewCode,
  sanitizePlayerProfile,
  type CrewView,
  type PlayerProfile,
} from '../multiplayer/social.ts';
import { HAIR_COLORS, HAIR_STYLES } from '../appearance/clothingData.ts';
import { OUTFITS } from '../player/outfits.ts';
import {
  CHAT_MAX_LENGTH,
  DRIVER_COLOR_PALETTE,
  EMOTE_IDS,
  EMOTE_LABELS,
  MULTIPLAYER_VEHICLE_IDS,
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  ROOM_NAME_MAX_LENGTH,
  sanitizeProfile,
  type ChatEntry,
  type DriverProfile,
  type EmoteId,
  type MultiplayerVehicleId,
  type PlayerInfo,
  type RoomAccess,
} from '../multiplayer/protocol.ts';
import {
  PUBLIC_ROOMS,
  describePublicRoomRow,
  otherPublicRooms,
  pingQuality,
  pingQualityLabel,
  publicRoomByCode,
  type PublicRoomDef,
  type PublicRoomInfo,
} from '../multiplayer/publicRooms.ts';
import { QUICK_CHAT_MESSAGES, QUICK_EMOTE_IDS } from '../multiplayer/chat.ts';
import { playerPingText } from '../multiplayer/playerList.ts';
import { RACE_TRACK_DEFS, RACE_TRACK_ORDER, isRaceTrackId, type RaceTrackId } from '../races/raceData.ts';
import { buildInviteUrl, normalizeRoomCode } from '../multiplayer/roomCode.ts';
import { TURN_MISSING_HINT, connectionPathText } from '../multiplayer/turn.ts';
import './multiplayer.css';

export { QUICK_CHAT_MESSAGES };

export interface MultiplayerPanelCallbacks {
  createRoom(profile: DriverProfile, options?: { name?: string; password?: string }): Promise<void>;
  joinRoom(code: string, profile: DriverProfile, password?: string): Promise<void>;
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
  startActivity(kind: ActivityKind, trackId?: RaceTrackId): void;
  cancelActivity(): void;
  joinActivity(kind: ActivityKind): void;
  leaveActivity(kind: ActivityKind): void;
  setPlayerProfile(profile: PlayerProfile): void;
  createCrew(name?: string): CrewView | null;
  joinCrew(code: string): { ok: boolean; error?: string };
  leaveCrew(): void;
  sendEmote(emote: EmoteId): void;
  togglePlayerMute(peerId: string): void;
  reportPlayer(peerId: string): void;
  /** Overlay aus dem HUD öffnen (Eingaben pausieren, Spiel läuft weiter). */
  openOverlay(): void;
  leave(): void;
  /** Zurück aus dem Hauptbildschirm (ohne Sitzung). */
  close(): void;
}

const PROFILE_STORAGE_KEY = 'webgta.mp.profile.v1';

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

function optionsHtml(entries: ReadonlyArray<{ id: string; name: string }>, selected: string): string {
  return entries
    .map(({ id, name }) => `<option value="${escapeHtml(id)}"${id === selected ? ' selected' : ''}>${escapeHtml(name)}</option>`)
    .join('');
}

/** Profilfelder: Aussehen (vorhandene Outfits/Frisuren), Lieblingsauto, kurzer Text. */
function socialProfileFieldsHtml(profile: PlayerProfile, disabled: boolean): string {
  const dis = disabled ? ' disabled' : '';
  return `
    <div class="wg-mp-fields" data-mp-social-profile>
      <p class="wg-mp-label">Aussehen · ${escapeHtml(lookLabel(profile.look))}</p>
      <div class="wg-mp-fields">
        <label class="wg-mp-field">
          <span class="wg-mp-label">Outfit</span>
          <select class="wg-mp-input" data-mp-outfit${dis}>${optionsHtml(OUTFITS, profile.look.outfit)}</select>
        </label>
        <label class="wg-mp-field">
          <span class="wg-mp-label">Frisur</span>
          <select class="wg-mp-input" data-mp-hairstyle${dis}>${optionsHtml(HAIR_STYLES, profile.look.hairStyle)}</select>
        </label>
        <label class="wg-mp-field">
          <span class="wg-mp-label">Haarfarbe</span>
          <select class="wg-mp-input" data-mp-haircolor${dis}>${optionsHtml(HAIR_COLORS, profile.look.hairColor)}</select>
        </label>
      </div>
      <label class="wg-mp-field">
        <span class="wg-mp-label">Lieblingsauto</span>
        <input type="text" class="wg-mp-input" data-mp-favcar maxlength="${FAV_CAR_MAX_LENGTH}" value="${escapeHtml(profile.favCar)}" autocomplete="off" enterkeyhint="done"${dis} />
      </label>
      <label class="wg-mp-field">
        <span class="wg-mp-label">Kurzer Text (${profile.bio.length}/${BIO_MAX_LENGTH})</span>
        <input type="text" class="wg-mp-input" data-mp-bio maxlength="${BIO_MAX_LENGTH}" placeholder="z. B. Immer für eine Spazierfahrt zu haben" value="${escapeHtml(profile.bio)}" autocomplete="off" enterkeyhint="done"${dis} />
      </label>
    </div>`;
}

function crewConnectionText(crew: CrewView): string {
  if (crew.connection === 'local') return 'Lokal verbunden (zweiter Tab im selben Browser).';
  if (crew.connection === 'p2p') return 'Verbunden über Internet (PeerJS/WebRTC).';
  if (crew.connection === 'connecting') return 'Verbinde mit der Crew …';
  return 'Crew-Leiter offline – Namen bleiben gespeichert.';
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
  private readonly chatBox: HTMLDivElement;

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
    mutedPlayers: [],
    reportedPlayers: [],
    connectionPath: 'unknown',
    playerProfile: sanitizePlayerProfile({}),
    crew: null,
  };
  private playerProfile: PlayerProfile = sanitizePlayerProfile({});
  private crewNameInput = '';
  private crewCodeInput = '';
  private crewFeedback = '';
  private dismissedActivityKey = '';
  /** Nach dem Öffnen automatisch zum Chat/Emote-Bereich scrollen. */
  private pendingFocus: 'chat' | 'emote' | null = null;
  private profile: DriverProfile = loadStoredProfile();
  private openState = false;
  private busy = false;
  private error: string | null = null;
  private joinCode = '';
  private roomNameInput = '';
  private roomPasswordInput = '';
  private joinPassword = '';
  private activityTrackId: RaceTrackId = RACE_TRACK_ORDER[0]!;
  private smallChatOpen = false;
  private smallChatDraft = '';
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
      this.callbacks.startActivity('race', this.activityTrackId);
    } else if (action === 'start-coop') {
      this.callbacks.startActivity('coop');
    } else if (action === 'start-heist') {
      this.callbacks.startActivity('heist');
    } else if (action === 'start-cruise') {
      this.callbacks.startActivity('cruise');
    } else if (action === 'cancel-activity') {
      this.callbacks.cancelActivity();
    } else if (action === 'join-activity') {
      const kind = actionEl.dataset.mpKind as ActivityKind | undefined;
      if (kind) {
        this.dismissedActivityKey = '';
        this.callbacks.joinActivity(kind);
      }
    } else if (action === 'leave-activity') {
      const kind = actionEl.dataset.mpKind as ActivityKind | undefined;
      if (kind) this.callbacks.leaveActivity(kind);
    } else if (action === 'dismiss-activity') {
      const activity = this.view.activity;
      if (activity) this.dismissedActivityKey = `${activity.kind}:${activity.startedAt}`;
      this.lastSignature = '';
      this.render();
    } else if (action === 'crew-create') {
      this.startCreateCrew();
    } else if (action === 'crew-join') {
      this.startJoinCrew();
    } else if (action === 'crew-leave') {
      this.crewFeedback = '';
      this.callbacks.leaveCrew();
    } else if (action === 'crew-copy') {
      void this.copyCrewInvite();
    } else if (action === 'toggle-player-mute') {
      const peerId = actionEl.dataset.mpPeer;
      if (peerId) this.callbacks.togglePlayerMute(peerId);
    } else if (action === 'report-player') {
      const peerId = actionEl.dataset.mpPeer;
      if (peerId) this.callbacks.reportPlayer(peerId);
    } else if (action === 'small-chat-send') {
      this.sendSmallChat();
    } else if (action === 'small-chat-close') {
      this.smallChatOpen = false;
      this.lastSignature = '';
      this.render();
    } else if (action === 'bar-chat') {
      this.smallChatOpen = !this.smallChatOpen;
      this.lastSignature = '';
      this.render();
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
    if (target instanceof HTMLSelectElement && target.matches('[data-mp-outfit]')) {
      this.updateSocial({ look: { ...this.playerProfile.look, outfit: target.value } });
      return;
    }
    if (target instanceof HTMLSelectElement && target.matches('[data-mp-hairstyle]')) {
      this.updateSocial({ look: { ...this.playerProfile.look, hairStyle: target.value } });
      return;
    }
    if (target instanceof HTMLSelectElement && target.matches('[data-mp-haircolor]')) {
      this.updateSocial({ look: { ...this.playerProfile.look, hairColor: target.value } });
      return;
    }
    if (target instanceof HTMLInputElement && target.matches('[data-mp-favcar]')) {
      this.updateSocial({ favCar: target.value });
      return;
    }
    if (target instanceof HTMLInputElement && target.matches('[data-mp-bio]')) {
      this.updateSocial({ bio: target.value });
      return;
    }
    if (target instanceof HTMLInputElement && target.matches('[data-mp-crew-code]')) {
      const normalized = normalizeCrewCode(target.value);
      if (target.value !== normalized) target.value = normalized;
      this.crewCodeInput = normalized;
      return;
    }
    if (target instanceof HTMLInputElement && target.matches('[data-mp-crew-name]')) {
      this.crewNameInput = target.value.slice(0, 24);
      return;
    }
    if (target instanceof HTMLInputElement && target.matches('[data-mp-code]')) {
      const normalized = normalizeRoomCode(target.value);
      if (target.value !== normalized) target.value = normalized;
      this.joinCode = normalized;
    }
    if (target instanceof HTMLInputElement && target.matches('[data-mp-room-name-input]')) {
      this.roomNameInput = target.value.slice(0, ROOM_NAME_MAX_LENGTH);
    }
    if (target instanceof HTMLInputElement && target.matches('[data-mp-room-password]')) {
      this.roomPasswordInput = target.value.slice(0, PASSWORD_MAX_LENGTH);
    }
    if (target instanceof HTMLInputElement && target.matches('[data-mp-join-password]')) {
      this.joinPassword = target.value.slice(0, PASSWORD_MAX_LENGTH);
    }
    if (target instanceof HTMLSelectElement && target.matches('[data-mp-track]')) {
      if (isRaceTrackId(target.value)) {
        this.activityTrackId = target.value;
        this.lastSignature = '';
        this.render();
      }
    }
  };

  private readonly handleInput = (event: Event): void => {
    const target = event.target as HTMLElement | null;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.matches('[data-mp-small-chat-input]')) {
      this.smallChatDraft = target.value;
    } else if (target.matches('[data-mp-crew-code]')) {
      const normalized = normalizeCrewCode(target.value);
      if (target.value !== normalized) target.value = normalized;
      this.crewCodeInput = normalized;
    } else if (target.matches('[data-mp-crew-name]')) {
      this.crewNameInput = target.value.slice(0, 24);
    } else if (target.matches('[data-mp-room-name-input]')) {
      this.roomNameInput = target.value.slice(0, ROOM_NAME_MAX_LENGTH);
    } else if (target.matches('[data-mp-room-password]')) {
      this.roomPasswordInput = target.value.slice(0, PASSWORD_MAX_LENGTH);
    } else if (target.matches('[data-mp-join-password]')) {
      this.joinPassword = target.value.slice(0, PASSWORD_MAX_LENGTH);
    } else if (target.matches('[data-mp-code]')) {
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
    } else if (target instanceof HTMLInputElement && target.matches('[data-mp-small-chat-input]')) {
      event.preventDefault();
      this.sendSmallChat();
    } else if (target instanceof HTMLInputElement && target.matches('[data-mp-crew-code]')) {
      event.preventDefault();
      this.startJoinCrew();
    } else if (target instanceof HTMLInputElement && target.matches('[data-mp-name], [data-mp-bio], [data-mp-favcar], [data-mp-crew-name]')) {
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

    // Kleines Chat-Fenster im Spiel (unabhängig vom großen Overlay).
    this.chatBox = document.createElement('div');
    this.chatBox.className = 'wg-mp-smallchat';
    this.chatBox.hidden = true;
    this.chatBox.addEventListener('click', this.handleClick);
    this.chatBox.addEventListener('keydown', this.handleKeyDown);
    this.chatBox.addEventListener('input', this.handleInput);
    root.appendChild(this.chatBox);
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
    this.smallChatOpen = false;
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
    if (view.playerProfile) this.playerProfile = view.playerProfile;
    if (view.phase !== 'playing') this.smallChatOpen = false;
    // Neue Aktivität: eine frühere Ablehnung gilt nicht mehr.
    const nextKey = view.activity && view.activity.phase !== 'finished' ? `${view.activity.kind}:${view.activity.startedAt}` : '';
    const prevKey = this.view.activity && this.view.activity.phase !== 'finished' ? `${this.view.activity.kind}:${this.view.activity.startedAt}` : '';
    if (nextKey !== prevKey) this.dismissedActivityKey = '';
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
    this.chatBox.removeEventListener('click', this.handleClick);
    this.chatBox.removeEventListener('keydown', this.handleKeyDown);
    this.chatBox.removeEventListener('input', this.handleInput);
    this.chatBox.remove();
  }

  // ------------------------------------------------------------ Aktionen

  private updateProfile(patch: { name?: unknown; model?: unknown; color?: unknown }): void {
    this.profile = sanitizeProfile({ ...this.profile, ...patch });
    storeProfile(this.profile);
    this.callbacks.setProfile(this.profile);
    if (patch.name !== undefined) this.updateSocial({ name: this.profile.name });
  }

  private updateSocial(patch: Partial<PlayerProfile>): void {
    this.playerProfile = sanitizePlayerProfile({ ...this.playerProfile, ...patch });
    this.callbacks.setPlayerProfile(this.playerProfile);
    this.lastSignature = '';
    this.render();
  }

  private startCreateCrew(): void {
    const crew = this.callbacks.createCrew(this.crewNameInput.trim());
    this.crewNameInput = '';
    this.crewFeedback = crew ? 'Crew erstellt. Teile den Einladungscode.' : 'Crew konnte nicht erstellt werden.';
    this.lastSignature = '';
    this.render();
  }

  private startJoinCrew(): void {
    const input = this.card.querySelector<HTMLInputElement>('[data-mp-crew-code]');
    if (input) this.crewCodeInput = normalizeCrewCode(input.value);
    const code = this.crewCodeInput;
    if (code.length !== 6) {
      this.crewFeedback = 'Bitte einen gültigen 6-stelligen Crew-Code eingeben.';
      this.lastSignature = '';
      this.render();
      return;
    }
    const result = this.callbacks.joinCrew(code);
    this.crewFeedback = result.ok ? 'Crew-Code eingelöst – suche Crew-Leiter …' : (result.error ?? 'Code ungültig.');
    this.lastSignature = '';
    this.render();
  }

  private async copyCrewInvite(): Promise<void> {
    const crew = this.view.crew;
    if (!crew) return;
    const url = crewInviteUrl(window.location.href || 'https://fmplays.de/webgta', crew.code);
    const text = `Komm in meine Web-GTA-Crew! Crew-Code: ${crew.code} · ${url}`;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    this.crewFeedback = copied ? `Crew-Code ${crew.code} kopiert!` : `Crew-Code: ${crew.code} · ${url}`;
    this.lastSignature = '';
    this.render();
  }

  private async startCreate(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    this.lastSignature = '';
    this.render();
    try {
      await this.callbacks.createRoom(this.profile, {
        name: this.roomNameInput,
        password: this.roomPasswordInput,
      });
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
      await this.callbacks.joinRoom(this.joinCode, this.profile, this.joinPassword);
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

  private sendSmallChat(): void {
    const input = this.chatBox.querySelector<HTMLInputElement>('[data-mp-small-chat-input]');
    const text = (input?.value ?? this.smallChatDraft).trim().slice(0, CHAT_MAX_LENGTH);
    if (!text) return;
    this.callbacks.sendChat(text);
    this.smallChatDraft = '';
    if (input) input.value = '';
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
    this.renderSmallChat();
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
      (this.view.mutedPlayers ?? []).join(','),
      (this.view.reportedPlayers ?? []).join(','),
      this.view.connectionPath ?? 'unknown',
      this.smallChatOpen ? '1' : '0',
      this.activityTrackId,
      JSON.stringify(this.view.activity ?? null),
      this.view.latencyMs ?? '',
      screen === 'main' ? this.profile.name : '',
      screen === 'main' ? this.profile.model : '',
      screen === 'main' ? this.profile.color : '',
      this.playerProfile.name,
      this.playerProfile.look.outfit,
      this.playerProfile.look.hairStyle,
      this.playerProfile.look.hairColor,
      this.playerProfile.favCar,
      this.playerProfile.bio,
      JSON.stringify(this.view.crew ?? null),
      this.crewNameInput,
      this.crewCodeInput,
      this.crewFeedback,
      this.dismissedActivityKey,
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

  /** Ehrliche Anzeige, welcher Verbindungsweg gerade läuft. */
  private renderPathHtml(): string {
    const text = connectionPathText(this.view.connectionPath ?? 'unknown', { serverTurn: this.view.turnReady });
    return `<p class="wg-mp-path" data-mp-path>${escapeHtml(text)}</p>`;
  }

  private playerPingLabel(player: PlayerInfo): string {
    return playerPingText(player, this.view.selfId, this.view.role, this.view.latencyMs);
  }

  private renderPlayerControlsHtml(player: PlayerInfo): string {
    if (player.id === this.view.selfId) return '';
    const muted = (this.view.mutedPlayers ?? []).includes(player.id);
    const reported = (this.view.reportedPlayers ?? []).includes(player.id);
    return `
      <span class="wg-mp-player__actions">
        <button type="button" class="wg-menu-btn wg-mp-pbtn" data-mp-action="toggle-player-mute" data-mp-peer="${escapeHtml(player.id)}" aria-pressed="${muted ? 'true' : 'false'}">${muted ? 'Laut' : 'Stumm'}</button>
        <button type="button" class="wg-menu-btn wg-mp-pbtn" data-mp-action="report-player" data-mp-peer="${escapeHtml(player.id)}"${reported ? ' disabled' : ''}>${reported ? 'Gemeldet' : 'Melden'}</button>
      </span>`;
  }

  /** Kleines Chat-Fenster im laufenden Spiel (ohne großes Overlay). */
  private renderSmallChat(): void {
    const show = this.view.phase === 'playing' && !this.openState && this.smallChatOpen;
    this.chatBox.hidden = !show;
    if (!show) {
      if (this.chatBox.innerHTML) this.chatBox.innerHTML = '';
      return;
    }
    const entries: ChatEntry[] = this.view.chat.slice(-4);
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
        `<button type="button" class="wg-mp-quick" data-mp-action="quick-chat" data-mp-text="${escapeHtml(text)}">${escapeHtml(text)}</button>`,
    ).join('');
    const emotes = QUICK_EMOTE_IDS.map(
      (id) =>
        `<button type="button" class="wg-mp-quick wg-mp-quick--emote" data-mp-action="emote" data-mp-emote="${id}" aria-label="${escapeHtml(EMOTE_LABELS[id])}">${escapeHtml(EMOTE_LABELS[id])}</button>`,
    ).join('');
    const focused = typeof document !== 'undefined' && document.activeElement === this.chatBox.querySelector('[data-mp-small-chat-input]');
    this.chatBox.innerHTML = `
      <div class="wg-mp-smallchat__head">
        <span class="wg-mp-label">Chat</span>
        <button type="button" class="wg-mp-smallchat__close" data-mp-action="small-chat-close" aria-label="Chat schließen">×</button>
      </div>
      <ul class="wg-mp-chat__list" aria-live="polite">${rows}</ul>
      <div class="wg-mp-quickrow">${emotes}${quick}</div>
      <div class="wg-mp-chatrow">
        <input type="text" class="wg-mp-input" data-mp-small-chat-input maxlength="${CHAT_MAX_LENGTH}" placeholder="Nachricht …" autocomplete="off" enterkeyhint="send" inputmode="text" aria-label="Chat-Nachricht" value="${escapeHtml(this.smallChatDraft)}" />
        <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="small-chat-send">Senden</button>
      </div>`;
    if (focused) {
      const input = this.chatBox.querySelector<HTMLInputElement>('[data-mp-small-chat-input]');
      input?.focus();
    }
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
    const activityKey = activity ? `${activity.kind}:${activity.startedAt}` : '';
    const dismissed = activityKey !== '' && this.dismissedActivityKey === activityKey;
    const hostName = this.view.players.find((p) => p.id === this.view.players[0]?.id)?.name ?? 'Host';
    const trackOptions = RACE_TRACK_ORDER.map(
      (id) => `<option value="${id}"${id === this.activityTrackId ? ' selected' : ''}>${escapeHtml(RACE_TRACK_DEFS[id].name)}</option>`,
    ).join('');
    let places = '';
    if (activity && (activity.phase === 'finished' || activity.kind === 'race')) {
      const rows = activityPlaces(activity)
        .map(
          (p) =>
            `<li>${p.place ? `${p.place}. ` : ''}${escapeHtml(p.name)} · ${p.progress}/${activity.total} · ${p.points} P</li>`,
        )
        .join('');
      places = `<ol class="wg-mp-places">${rows}</ol>`;
    }
    const participants = activity
      ? `<p class="wg-mp-participants" data-mp-participants>Macht mit (${activity.participants.length}/${this.view.players.length}): ${activity.participants
          .map((p) => `${escapeHtml(p.name)}${p.id === this.view.selfId ? ' (Du)' : ''}`)
          .join(', ')}</p>`
      : '';
    let actions = '';
    if (isHost) {
      if (running) {
        actions = `<button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="cancel-activity">Aktivität abbrechen</button>`;
      } else {
        actions = `
          <label class="wg-mp-field">
            <span class="wg-mp-label">Rennstrecke</span>
            <select class="wg-mp-input" data-mp-track${this.busy ? ' disabled' : ''}>${trackOptions}</select>
          </label>
          <div class="wg-mp-row">
            <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn" data-mp-action="start-race">Rennen einladen</button>
            <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn" data-mp-action="start-heist">Heist einladen</button>
            <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn" data-mp-action="start-cruise">Spazierfahrt einladen</button>
            <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="start-coop">Coop-Beutezug starten</button>
          </div>`;
      }
    } else if (activity) {
      if (running && !self) {
        if (dismissed) {
          actions = `<p class="wg-mp-note">Einladung abgelehnt. Du kannst später im Menü noch mitmachen.</p>`;
        } else {
          actions = `
            <p class="wg-mp-invite" data-mp-invite>Einladung von ${escapeHtml(hostName)}: ${escapeHtml(activityLabel(activity.kind, activity.trackName))}</p>
            <div class="wg-mp-row">
              <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn" data-mp-action="join-activity" data-mp-kind="${activity.kind}">Mitmachen</button>
              <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="dismiss-activity">Ablehnen</button>
            </div>`;
        }
      } else if (activity.phase === 'finished') {
        actions = `<p class="wg-mp-note">Der Host kann eine neue Aktivität starten.</p>`;
      } else {
        actions = `
          <p class="wg-mp-note">Du bist dabei. Folge den leuchtenden Markern.</p>
          <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="leave-activity" data-mp-kind="${activity.kind}">Aktivität verlassen</button>`;
      }
    } else {
      actions = `<p class="wg-mp-note">Warte auf den Host: Er kann zu einem Rennen, Heist, einer Spazierfahrt oder einem Coop-Beutezug einladen.</p>`;
    }
    const coopInfo = activity && isGroupActivity(activity.kind) ? ` · Team-Ziel: ${totalProgress(activity)}/${activity.total}` : '';
    const teamInfo = activity ? ` · Team-Punkte: ${activity.teamPoints ?? 0}` : '';
    return `
      <div class="wg-mp-activity" data-mp-activity>
        <p class="wg-mp-label">Gemeinsam spielen</p>
        ${activity ? `<p class="wg-mp-status" data-mp-activity-status>${escapeHtml(status)}${coopInfo}${teamInfo}</p>` : '<p class="wg-mp-note">Noch keine Aktivität. Der Host lädt zu Rennen, Heist, Spazierfahrt oder Coop-Beutezug ein.</p>'}
        ${participants}
        ${places}
        ${actions}
      </div>`;
  }

  /** Crew/Freundesliste: Einladungscode erzeugen/einlösen, Mitglieder mit Online-Status, verlassen. */
  private renderCrewHtml(): string {
    const crew = this.view.crew;
    const dis = this.busy ? ' disabled' : '';
    if (!crew) {
      return `
        <div class="wg-mp-crew" data-mp-crew>
          <p class="wg-mp-label">Crew / Freundesliste</p>
          <p class="wg-mp-note">Erstelle eine Crew und teile den Einladungscode. Wer den Code eingibt, landet in der Crew und sieht, wer online ist. Zwei Tabs im selben Browser finden sich ohne Internet.</p>
          <div class="wg-mp-joinrow">
            <input type="text" class="wg-mp-input" data-mp-crew-name maxlength="24" placeholder="Crew-Name (optional)" value="${escapeHtml(this.crewNameInput)}" autocomplete="off"${dis} />
            <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="crew-create"${dis}>Crew erstellen</button>
          </div>
          <div class="wg-mp-joinrow">
            <input type="text" class="wg-mp-input wg-mp-codeinput" data-mp-crew-code maxlength="6" placeholder="Einladungscode" value="${escapeHtml(this.crewCodeInput)}" autocapitalize="characters" autocomplete="off" spellcheck="false" enterkeyhint="go" aria-label="Crew-Einladungscode"${dis} />
            <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="crew-join"${dis}>Code einlösen</button>
          </div>
          ${this.crewFeedback ? `<p class="wg-mp-status" role="status">${escapeHtml(this.crewFeedback)}</p>` : ''}
        </div>`;
    }
    const rows = crew.members
      .map(
        (member) => `
          <li class="wg-mp-player wg-mp-crew__member${member.online ? ' is-ready' : ''}" data-mp-crew-member="${escapeHtml(member.id)}" data-online="${member.online ? '1' : '0'}">
            <span class="wg-mp-swatch" style="background:${hexColor(member.color)}" aria-hidden="true"></span>
            <span class="wg-mp-player__body">
              <span class="wg-mp-player__name">${escapeHtml(member.name)}${member.isSelf ? ' <span class="wg-mp-badge">Du</span>' : ''}${member.isLeader ? ' <span class="wg-mp-badge wg-mp-badge--host">Leiter</span>' : ''}</span>
              <span class="wg-mp-player__car">${member.online ? 'Online' : 'Offline'} · ${escapeHtml(lookLabel(member.look))}${member.favCar ? ` · ${escapeHtml(member.favCar)}` : ''}${member.bio ? ` · „${escapeHtml(member.bio)}“` : ''}</span>
            </span>
          </li>`,
      )
      .join('');
    return `
      <div class="wg-mp-crew" data-mp-crew data-mp-crew-code="${escapeHtml(crew.code)}">
        <p class="wg-mp-label">Crew / Freundesliste · ${escapeHtml(crew.name)}</p>
        <div class="wg-mp-codewrap">
          <span class="wg-mp-label">Einladungscode</span>
          <p class="wg-mp-code" aria-label="Crew-Code ${escapeHtml(crew.code)}">${escapeHtml(crew.code)}</p>
          <p class="wg-mp-note">Wer den Code eingibt (Crew → Code einlösen), landet in der Crew.</p>
          <button type="button" class="wg-menu-btn wg-mp-btn" data-mp-action="crew-copy">Code kopieren</button>
        </div>
        <p class="wg-mp-path" data-mp-crew-connection>${escapeHtml(crewConnectionText(crew))}</p>
        ${crew.error ? `<p class="wg-mp-error" role="alert" data-mp-crew-error>${escapeHtml(crew.error)}</p>` : ''}
        ${this.crewFeedback ? `<p class="wg-mp-status" role="status">${escapeHtml(this.crewFeedback)}</p>` : ''}
        <p class="wg-mp-label">Mitglieder (${crew.members.length}) · Online: ${crew.members.filter((m) => m.online).length}</p>
        <ul class="wg-mp-players wg-mp-crew__list">${rows}</ul>
        <button type="button" class="wg-menu-btn wg-menu-btn--danger wg-mp-btn" data-mp-action="crew-leave">Crew verlassen</button>
      </div>`;
  }

  private renderErrorHtml(): string {
    return this.error ? `<p class="wg-mp-error" role="alert">${escapeHtml(this.error)}</p>` : '';
  }

  private renderMain(): string {
    const roomRows = (room: PublicRoomDef): { name: string; mode: string; players: string; ping: string; canJoin: boolean } =>
      describePublicRoomRow(room, this.roomCounts?.[room.id] ?? null, this.roomsLoading);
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
      const row = roomRows(room);
      return `
        <li class="wg-mp-room" data-mp-room-card="${room.id}" data-mp-action="join-public" data-mp-room="${room.id}" role="button" tabindex="0" aria-label="${escapeHtml(row.name)} beitreten">
          <span class="wg-mp-room__body">
            <span class="wg-mp-room__title">${escapeHtml(row.name)}</span>
            <span class="wg-mp-room__mode">Modus: ${escapeHtml(row.mode)}</span>
            <span class="wg-mp-room__count" data-mp-room-count="${room.id}">${escapeHtml(row.players)} · Ping: ${escapeHtml(row.ping)}</span>
          </span>
          <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn wg-mp-room__join" data-mp-action="join-public" data-mp-room="${room.id}"${dis}>${joining ? 'Verbinde …' : 'Beitreten'}</button>
        </li>`;
    }).join('');
    return `
      <p class="wg-mp-heading">Multiplayer</p>
      <p class="wg-mp-hint">Spielt zusammen in Neon Bay. Öffentliche Server brauchen keinen Code (bis zu 8 Spieler). Ein privater Raum geht mit Code (bis zu 4 Spieler). Verkehr und Fußgänger laufen bei jedem lokal.</p>
      ${profileFieldsHtml(this.profile, connecting)}
      ${socialProfileFieldsHtml(this.playerProfile, connecting)}
      ${this.renderCrewHtml()}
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
      <input type="password" class="wg-mp-input wg-mp-password" data-mp-join-password maxlength="${PASSWORD_MAX_LENGTH}" placeholder="Passwort (falls der Raum geschützt ist)" value="${escapeHtml(this.joinPassword)}" autocomplete="off" aria-label="Raum-Passwort"${dis} />
      <p class="wg-mp-label">Eigenen Raum erstellen (Name &amp; Passwort optional)</p>
      <div class="wg-mp-fields">
        <label class="wg-mp-field">
          <span class="wg-mp-label">Raumname</span>
          <input type="text" class="wg-mp-input" data-mp-room-name-input maxlength="${ROOM_NAME_MAX_LENGTH}" placeholder="z. B. Feierabendrunde" value="${escapeHtml(this.roomNameInput)}" autocomplete="off"${dis} />
        </label>
        <label class="wg-mp-field">
          <span class="wg-mp-label">Passwort (optional)</span>
          <input type="password" class="wg-mp-input" data-mp-room-password maxlength="${PASSWORD_MAX_LENGTH}" placeholder="Leer = offen für alle mit Code" value="${escapeHtml(this.roomPasswordInput)}" autocomplete="new-password"${dis} />
        </label>
      </div>
      <button type="button" class="wg-menu-btn wg-menu-btn--primary wg-mp-btn" data-mp-action="create"${dis}>Eigenen Raum erstellen</button>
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
        const muted = (this.view.mutedPlayers ?? []).includes(player.id);
        return `
          <li class="wg-mp-player${player.ready ? ' is-ready' : ''}">
            <span class="wg-mp-swatch" style="background:${hexColor(player.color)}" aria-hidden="true"></span>
            <span class="wg-mp-player__body">
              <span class="wg-mp-player__name">${escapeHtml(player.name)} ${badge}${hostBadge}</span>
              <span class="wg-mp-player__car">${escapeHtml(buildVehicleLabel(player.model))} · ${readyText} · Ping: ${escapeHtml(this.playerPingLabel(player))}${muted ? ' · stumm' : ''}</span>
            </span>
            ${this.renderPlayerControlsHtml(player)}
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
      <p class="wg-mp-heading">Lobby${this.view.roomName ? ` · ${escapeHtml(this.view.roomName)}` : ''}</p>
      ${roomBlock}
      <p class="wg-mp-status" data-mp-ping>Verbindung: ${escapeHtml(pingText)}</p>
      ${this.renderPathHtml()}
      ${this.view.hostInBackground ? '<p class="wg-mp-warn">Hinweis: Der Host-Tab ist im Hintergrund – das Spiel pausiert. Lass den Tab offen!</p>' : ''}
      <p class="wg-mp-label">Spieler (${this.view.players.length}/${this.view.maxPlayers}) · Stummschalten und Melden wirken lokal auf diesem Gerät.</p>
      <ul class="wg-mp-players">${rows}</ul>
      ${this.renderRoomSwitchHtml()}
      ${this.renderChatHtml()}
      ${this.renderEmotesHtml()}
      <p class="wg-mp-label">Dein Name, Auto &amp; Lack</p>
      ${profileFieldsHtml(this.profile, false)}
      ${socialProfileFieldsHtml(this.playerProfile, false)}
      ${this.renderCrewHtml()}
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
        const muted = (this.view.mutedPlayers ?? []).includes(player.id);
        return `
          <li class="wg-mp-player is-ready">
            <span class="wg-mp-swatch" style="background:${hexColor(player.color)}" aria-hidden="true"></span>
            <span class="wg-mp-player__body">
              <span class="wg-mp-player__name">${escapeHtml(player.name)} ${isSelf ? '<span class="wg-mp-badge">Du</span>' : ''}${hostBadge}</span>
              <span class="wg-mp-player__car">${escapeHtml(buildVehicleLabel(player.model))} · Ping: ${escapeHtml(this.playerPingLabel(player))}${muted ? ' · stumm' : ''}</span>
            </span>
            ${this.renderPlayerControlsHtml(player)}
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
      ${this.renderPathHtml()}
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
