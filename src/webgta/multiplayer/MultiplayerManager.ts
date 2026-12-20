import type * as THREE from 'three';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import { PLAYER_TUNING } from '../player/playerConfig.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import type { RaceTrackId } from '../races/raceData.ts';
import {
  activityLabel,
  activityRewardFor,
  activityTargetRadius,
  nextActivityTarget,
  type ActivityKind,
  type ActivitySnapshot,
} from './activities.ts';
import { ActivityLayer } from './activityLayer.ts';
import { filterMutedChat } from './chat.ts';
import { PlayerModeration } from './playerList.ts';
import { RemoteAvatars } from './gameMultiplayer.ts';
import {
  RECONNECT_DELAYS_MS,
  hostGoneMessage,
  recoverStatusText,
  resumePlayersForHost,
  shouldAttemptHostRecovery,
  shouldTakeOverHost,
} from './hostMigration.ts';
import { openClientTransport, openHostTransport, hostPeerIdForCode, probePublicRoom } from './peerTransport.ts';
import {
  EMOTE_LABELS,
  MAX_PLAYERS,
  encodeHello,
  sanitizeColor,
  sanitizePassword,
  sanitizeProfile,
  sanitizeRoomName,
  sanitizeVehicle,
  type ChatEntry,
  type ClosedCode,
  type DriverProfile,
  type DriverState,
  type EmoteId,
  type FxEvent,
  type PlayerInfo,
  type RoomAccess,
} from './protocol.ts';
import {
  CombinedHostTransport,
  LocalClientTransport,
  LocalHostTransport,
  probeLocalHost,
} from './broadcastTransport.ts';
import { CrewService } from './crewService.ts';
import {
  loadPlayerProfile,
  sanitizePlayerProfile,
  savePlayerProfile,
  type CrewView,
  type PlayerProfile,
} from './social.ts';
import {
  PUBLIC_MAX_PLAYERS,
  PUBLIC_ROOMS,
  isPublicRoomCode,
  pickAutoJoinRoom,
  publicRoomByCode,
  publicRoomById,
  type PublicRoomDef,
  type PublicRoomId,
  type PublicRoomInfo,
} from './publicRooms.ts';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from './roomCode.ts';
import { MultiplayerSession, type SessionSnapshot } from './session.ts';
import type { MultiplayerTransport } from './transport.ts';
import {
  describeConnectError,
  loadIceServerConfig,
  type ConnectionPathKind,
  type TurnConfig,
} from './turn.ts';

export type MultiplayerPhase = 'idle' | 'connecting' | 'lobby' | 'playing';

export interface MultiplayerView {
  phase: MultiplayerPhase;
  role: 'host' | 'client' | null;
  code: string;
  selfId: string;
  players: PlayerInfo[];
  latencyMs: number | null;
  maxPlayers: number;
  /** Privater Raum mit Code oder fester öffentlicher Raum. */
  roomKind: 'private' | 'public';
  /** Anzeigename in der Lobby („Public 1“) – leer bei privaten Räumen. */
  roomName: string;
  publicRoomId: PublicRoomId | null;
  /** Host-Einstellung: offen für alle oder nur mit Code. */
  access: RoomAccess;
  /** Letzte Chat-Nachrichten (öffentliche Räume). */
  chat: ChatEntry[];
  /** Host-Tab ist im Hintergrund – Spiel pausiert dann (Hinweis in der Lobby). */
  hostInBackground: boolean;
  /** Stummer Modus: keine MP-Hinweis-Toasts (Chat/Emotes) und keine MP-Sounds. */
  muted: boolean;
  /** /api?mp=turn liefert echte TURN-Daten (Mobilfunk-Relay verfügbar). */
  turnReady: boolean;
  /** Laufende/letzte Aktivität (Rennen/Coop). */
  activity: ActivitySnapshot | null;
  /** Eigene aktive Geste (für HUD/Anzeige). */
  myEmote: EmoteId | null;
  /** Lokal stummgeschaltete Spieler-IDs. */
  mutedPlayers?: string[];
  /** Lokal gemeldete Spieler-IDs. */
  reportedPlayers?: string[];
  /** Aktiver Verbindungsweg (LAN, STUN, TURN oder unbekannt). */
  connectionPath?: ConnectionPathKind;
  /** Lokal gespeichertes Spielerprofil (Name, Aussehen, Lieblingsauto, Text). */
  playerProfile?: PlayerProfile;
  /** Crew/Freundesliste mit Online-Status oder null. */
  crew?: CrewView | null;
}

export interface MultiplayerManagerOptions {
  scene: THREE.Scene;
  player: PlayerModule;
  vehicles: VehicleManager;
  getGroundHeight: (x: number, z: number) => number;
  bus: EventBus<WebGtaEvents>;
  onViewChange?(view: MultiplayerView): void;
  /** Eigenes Auto/Position für den Multiplayer-Start vorbereiten. */
  onSetupStart(profile: DriverProfile): void;
  /** Sitzung beendet (Verlassen, Kick, Host weg, Fehler). */
  onEnded?(reason: string, wasPlaying: boolean): void;
  /** Kameraposition für Sichtweiten-Begrenzung (Performance). */
  getCameraPosition?(): THREE.Vector3 | null;
  /** Hupe gedrückt? Wird an andere Spieler gesendet (Hupen-Sync). */
  isHornActive?(): boolean;
  /** Belohnung aus Rennen/Coop für den eigenen Spieler (Spiel-Dollar). */
  onReward?(amount: number, label: string): void;
}

const IDLE_VIEW: MultiplayerView = {
  phase: 'idle',
  role: null,
  code: '',
  selfId: '',
  players: [],
  latencyMs: null,
  maxPlayers: MAX_PLAYERS,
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

const MUTED_STORAGE_KEY = 'webgta.mp.muted.v1';

function loadMuted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function storeMuted(muted: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(MUTED_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // optional
  }
}

/** Zeit, die der alte Host-Peer braucht, bis seine feste ID wieder frei ist. */
const HOST_TAKEOVER_DELAY_MS = 600;
const RECOVERY_CONNECT_TIMEOUT_MS = 4000;

interface SessionToken {
  active: boolean;
}

/**
 * Verbindet Multiplayer-Sitzung, 3D-Darstellung fremder Spieler und die lokale Spiellogik.
 * Der eigene Wagen wird lokal simuliert; fremde Autos kommen interpoliert über den Stern-Host.
 * Fällt der Host unerwartet weg, übernimmt ein verbleibender Client den Raum (Host-Wechsel),
 * die anderen verbinden sich automatisch neu.
 */
export class MultiplayerManager {
  private readonly opts: MultiplayerManagerOptions;
  private readonly avatars: RemoteAvatars;
  private readonly activityLayer: ActivityLayer;
  private muted = loadMuted();
  private turnConfig: TurnConfig | null = null;
  private localEmote: EmoteId | null = null;
  private localEmoteUntil = 0;
  /** Verhindert doppelte Belohnungsanzeige für dieselbe beendete Aktivität. */
  private rewardedActivityKey = '';
  private session: MultiplayerSession | null = null;
  private sessionToken: SessionToken | null = null;
  private profile: DriverProfile = sanitizeProfile({});
  private view: MultiplayerView = { ...IDLE_VIEW, muted: loadMuted() };
  private ticker: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  /** Zählt Beitritts-/Recovery-Vorgänge; ältere asynchrone Schritte brechen ab. */
  private opSeq = 0;
  private lastHostId: string | null = null;
  private lastPlayers: PlayerInfo[] = [];
  /** Beim Wiederverbinden nicht nochmal am Startpunkt spawnen. */
  private adoptStarted = false;
  /** Aktiver öffentlicher Raum (bleibt beim Host-Wechsel erhalten). */
  private activePublicRoom: PublicRoomDef | null = null;
  private readonly moderation = new PlayerModeration();
  private lastChat: ChatEntry[] = [];
  /** Eigener Raumname/Passwort für private Räume (Host). */
  private hostRoomName = '';
  private hostRoomPassword = '';
  /** Passwort des zuletzt betretenen Raums (für Wiederverbinden). */
  private lastJoinPassword = '';
  private lastPathCheckAt = 0;
  private playerProfile: PlayerProfile = sanitizePlayerProfile({});
  /** Letzter Raum für „Erneut verbinden“ nach einem Netzabbruch (v9.10). */
  private lastRoomCode = '';
  private lastRoomPublicId: PublicRoomId | null = null;
  private lastRoomWasHost = false;
  private readonly crewService: CrewService;
  private crewView: CrewView | null = null;

  private readonly handleVisibility = (): void => {
    if (this.view.phase === 'idle') return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    const hostInBackground = this.view.role === 'host' && hidden;
    if (hostInBackground !== this.view.hostInBackground) {
      this.setView({ ...this.view, hostInBackground });
    }
  };

  constructor(options: MultiplayerManagerOptions) {
    this.opts = options;
    this.avatars = new RemoteAvatars({
      scene: options.scene,
      getGroundHeight: options.getGroundHeight,
    });
    this.activityLayer = new ActivityLayer(options.scene, options.getGroundHeight);
    this.playerProfile = loadPlayerProfile(undefined, this.profile.name);
    this.view = { ...this.view, playerProfile: { ...this.playerProfile, look: { ...this.playerProfile.look } } };
    this.crewService = new CrewService(this.playerProfile, {
      onCrewChange: () => this.handleCrewChange(),
    });
    if (typeof window !== 'undefined') this.crewService.restore();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibility);
    }
  }

  getMapMarkers(): Array<{ x: number; z: number; color: string; label: string }> {
    return this.avatars.getMapMarkers();
  }

  getPlayerProfile(): PlayerProfile {
    return { ...this.playerProfile, look: { ...this.playerProfile.look } };
  }

  /** Profil lokal speichern und (falls verbunden) Name/Crew-Farbe an die Sitzung geben. */
  setPlayerProfile(input: PlayerProfile): PlayerProfile {
    const clean = sanitizePlayerProfile(input);
    this.playerProfile = clean;
    savePlayerProfile(typeof localStorage !== 'undefined' ? localStorage : null, clean);
    this.profile = this.withCrewColor({ ...this.profile, name: clean.name });
    try {
      this.session?.setProfile(this.profile);
    } catch {
      // Profil muss die Sitzung nie abbrechen.
    }
    this.crewService.syncProfile(clean);
    this.setView({ ...this.view, playerProfile: { ...clean, look: { ...clean.look } } });
    return clean;
  }

  createCrew(name = ''): CrewView | null {
    this.crewService.create(this.playerProfile, name);
    this.handleCrewChange();
    return this.crewView;
  }

  joinCrew(code: string): { ok: boolean; error?: string } {
    const result = this.crewService.redeem(code, this.playerProfile);
    this.handleCrewChange();
    return result;
  }

  leaveCrew(): void {
    this.crewService.leave();
    this.handleCrewChange();
  }

  private handleCrewChange(): void {
    this.crewView = this.crewService.getView();
    const withColor = this.withCrewColor({ ...this.profile, name: this.playerProfile.name });
    const changed = withColor.crewColor !== this.profile.crewColor || withColor.name !== this.profile.name;
    this.profile = withColor;
    if (changed) {
      try {
        this.session?.setProfile(this.profile);
      } catch {
        // ignorieren
      }
    }
    this.setView({ ...this.view, crew: this.crewView });
  }

  private withCrewColor(profile: DriverProfile): DriverProfile {
    const crewColor = this.crewService.getOwnColor();
    const next: DriverProfile = { ...profile };
    if (crewColor !== null) next.crewColor = crewColor;
    else delete next.crewColor;
    return next;
  }

  getView(): MultiplayerView {
    return this.view;
  }

  isPlaying(): boolean {
    return this.view.phase === 'playing' && this.session !== null;
  }

  getProfile(): DriverProfile {
    return { ...this.profile };
  }

  /** Kurze Spielerzahl-Abfrage für alle festen öffentlichen Räume (Serverliste). */
  async probePublicRooms(): Promise<Record<string, PublicRoomInfo | null>> {
    const entries = await Promise.all(
      PUBLIC_ROOMS.map(async (room) => {
        try {
          const info = await probePublicRoom(room.code);
          return [room.id, info ? { ...info, mode: room.mode } : null] as const;
        } catch {
          return [room.id, null] as const;
        }
      }),
    );
    const result: Record<string, PublicRoomInfo | null> = {};
    for (const [id, info] of entries) result[id] = info;
    return result;
  }

  /** Schnell beitreten: nächsten freien öffentlichen Raum wählen und ohne Code beitreten. */
  async quickJoin(profileInput: DriverProfile): Promise<void> {
    const counts = await this.probePublicRooms();
    const room = pickAutoJoinRoom(counts);
    if (!room) {
      throw new Error('Alle öffentlichen Server sind gerade voll oder nur mit Code offen. Bitte nochmal versuchen.');
    }
    await this.joinPublicRoom(room.id, profileInput);
  }

  /** Stummer Modus: keine MP-Hinweis-Toasts (Chat/Emotes) mehr. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    storeMuted(muted);
    this.setView({ ...this.view, muted });
  }

  toggleMuted(): void {
    this.setMuted(!this.muted);
  }

  /** Aktuelle TURN-Konfiguration (für Tests/Diagnose). */
  getTurnConfig(): TurnConfig | null {
    return this.turnConfig;
  }

  /** Nur Host: Rennen starten (auf Wunsch auf einer vorhandenen Strecke). */
  startRace(trackId?: RaceTrackId): boolean {
    return this.startActivity('race', trackId);
  }

  /** Nur Host: Coop-Beutezug starten. */
  startCoop(): boolean {
    return this.startActivity('coop');
  }

  /** Nur Host: Heist-Beutezug starten. */
  startHeist(): boolean {
    return this.startActivity('heist');
  }

  /** Nur Host: Spazierfahrt starten. */
  startCruise(): boolean {
    return this.startActivity('cruise');
  }

  startActivity(kind: ActivityKind, trackId?: RaceTrackId): boolean {
    if (!this.session || this.session.isClosed()) return false;
    const ok = this.session.startActivity(kind, trackId);
    if (!ok) this.notify('Es läuft schon eine Aktivität. Erst beenden oder abwarten.', 'warning');
    return ok;
  }

  /** Spieler lokal stummschalten (Chat, Gesten-Hinweise und Emotes aus). */
  togglePlayerMute(peerId: string): void {
    if (!peerId || peerId === this.view.selfId) return;
    const muted = this.moderation.toggleMute(peerId);
    const target = this.view.players.find((player) => player.id === peerId);
    this.applyModerationToView();
    this.notify(`${target?.name ?? 'Spieler'} ${muted ? 'stummgeschaltet' : 'wieder hörbar'}.`, 'info');
  }

  /** Spieler lokal melden (wird auf diesem Gerät gemerkt). */
  reportPlayer(peerId: string): void {
    if (!peerId || peerId === this.view.selfId) return;
    const target = this.view.players.find((player) => player.id === peerId) ?? {
      id: peerId,
      name: peerId,
    };
    this.moderation.report(target);
    this.applyModerationToView();
    this.notify(`${target.name} wurde gemeldet (lokal gemerkt).`, 'success');
  }

  private applyModerationToView(): void {
    const mutedPlayers = this.moderation.mutedIds();
    this.setView({
      ...this.view,
      mutedPlayers,
      reportedPlayers: this.moderation.reportedIds(),
      chat: filterMutedChat(this.lastChat, mutedPlayers),
    });
  }

  cancelActivity(): void {
    this.session?.cancelActivity();
  }

  /** Client: laufender Aktivität beitreten. */
  joinActivity(kind: ActivityKind): void {
    this.session?.joinActivity(kind);
  }

  /** Client: laufende Aktivität verlassen. */
  leaveActivity(kind: ActivityKind): void {
    this.session?.leaveActivity(kind);
  }

  /** Geste senden (eigene Anzeige + an alle). */
  sendEmote(emote: EmoteId): void {
    if (!this.session || this.session.isClosed()) return;
    this.localEmote = emote;
    this.localEmoteUntil = performance.now() + 3600;
    this.session.sendEmote(emote);
    this.setView({ ...this.view, myEmote: emote });
    this.notify(`Du: ${EMOTE_LABELS[emote]}`, 'info');
  }

  /** Darstellungs-Ereignis (Schuss/Explosion/Feuerwerk) an andere senden. */
  sendFx(fx: FxEvent): void {
    if (!this.session || this.session.isClosed() || this.view.phase !== 'playing') return;
    try {
      this.session.sendFx(fx);
    } catch {
      // Darstellungs-Ereignisse dürfen das Spiel nie abbrechen.
    }
  }

  /**
   * Nach einem Netzabbruch (v9.10): bestehende Sitzung weiterführen oder den letzten
   * Raum erneut betreten. Läuft im Hintergrund und wirft nie.
   */
  retryConnection(): boolean {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (this.session && !this.session.isClosed()) {
      try {
        this.session.tick();
      } catch {
        // Tick-Fehler beendet die Sitzung selbst.
      }
      return true;
    }
    if (!this.lastRoomCode || this.lastRoomWasHost) return false;
    const profile = this.profile;
    const retry = this.lastRoomPublicId
      ? this.joinPublicRoom(this.lastRoomPublicId, profile)
      : this.joinRoom(this.lastRoomCode, profile, this.lastJoinPassword || undefined);
    void retry.catch((error) => {
      this.notify(describeConnectError(error, this.turnConfig), 'warning');
    });
    return true;
  }

  /** Nur für Tests/Diagnose: Sitzungsansicht und dargestellte fremde Spieler. */
  getDebugState(): {
    view: MultiplayerView;
    remote: ReturnType<RemoteAvatars['getDebugState']>;
    self: { x: number; z: number; inCar: boolean };
  } {
    const self = this.buildLocalState(null);
    return {
      view: { ...this.view, players: this.view.players.map((p) => ({ ...p })) },
      remote: this.avatars.getDebugState(),
      self: { x: self.x, z: self.z, inCar: self.inCar },
    };
  }

  // ------------------------------------------------------------ Raum erstellen / beitreten

  async createRoom(
    profileInput: DriverProfile,
    options: { name?: string; password?: string } = {},
  ): Promise<void> {
    const profile = this.withCrewColor(sanitizeProfile(profileInput));
    const seq = this.cancelPending();
    await this.closeCurrent();
    if (seq !== this.opSeq) return;
    this.profile = profile;
    this.adoptStarted = false;
    this.hostRoomName = sanitizeRoomName(options.name);
    this.hostRoomPassword = sanitizePassword(options.password);
    this.lastJoinPassword = '';
    this.setView({
      ...this.baseView(),
      phase: 'connecting',
      role: 'host',
      roomKind: 'private',
      roomName: this.hostRoomName,
      hostInBackground: typeof document !== 'undefined' && document.hidden,
    });
    try {
      const iceServers = await this.loadIce(seq);
      if (iceServers === null || seq !== this.opSeq) return;
      let lastError: unknown = new Error('Raum konnte nicht erstellt werden.');
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (seq !== this.opSeq) return;
        const code = generateRoomCode();
        const local = new LocalHostTransport(code);
        try {
          let transport: MultiplayerTransport;
          try {
            const remote = await openHostTransport(code, iceServers);
            transport = local.available ? new CombinedHostTransport(remote, local) : remote;
            if (!local.available) local.close();
          } catch (remoteError) {
            // Ohne Vermittlungsserver (offline/blockiert): lokaler Raum über BroadcastChannel
            // bleibt nutzbar, damit zwei Tabs auf demselben Rechner sich trotzdem finden.
            const message = remoteError instanceof Error ? remoteError.message : '';
            if (local.available && !message.includes('belegt')) {
              transport = local;
            } else {
              local.close();
              throw remoteError;
            }
          }
          if (seq !== this.opSeq) {
            transport.close();
            return;
          }
          this.lastRoomCode = code;
          this.lastRoomPublicId = null;
          this.lastRoomWasHost = true;
          this.attachSession(code, profile, transport);
          this.setView({
            ...this.baseView(),
            phase: 'lobby',
            role: 'host',
            code,
            selfId: transport.localId,
            players: this.session?.getSnapshot().players ?? [],
            roomKind: 'private',
            roomName: this.hostRoomName,
            hostInBackground: typeof document !== 'undefined' && document.hidden,
          });
          return;
        } catch (error) {
          local.close();
          lastError = error;
          const message = error instanceof Error ? error.message : '';
          // Nur bei belegtem Code (Kollision) mit neuem Code erneut versuchen.
          if (!message.includes('belegt')) break;
        }
      }
      if (seq !== this.opSeq) return;
      this.setView(this.baseView());
      throw new Error(describeConnectError(lastError, this.turnConfig));
    } catch (error) {
      if (seq === this.opSeq) this.setView(this.baseView());
      throw error instanceof Error ? error : new Error(describeConnectError(error, this.turnConfig));
    }
  }

  /** Lädt /api?mp=turn einmal und merkt sich den TURN-Status für die Oberfläche. */
  private async loadIce(seq: number): Promise<Awaited<ReturnType<typeof loadIceServerConfig>>['iceServers'] | null> {
    const config = await loadIceServerConfig();
    this.turnConfig = config;
    if (seq !== this.opSeq) return null;
    if (this.view.turnReady !== config.serverTurn) {
      this.setView({ ...this.view, turnReady: config.serverTurn });
    }
    return config.iceServers;
  }

  async joinRoom(codeInput: string, profileInput: DriverProfile, passwordInput = ''): Promise<void> {
    if (isPublicRoomCode(codeInput)) {
      const publicRoom = publicRoomByCode(codeInput);
      if (publicRoom) return this.joinPublicRoom(publicRoom.id, profileInput);
    }
    const code = normalizeRoomCode(codeInput);
    if (!isValidRoomCode(code)) {
      throw new Error('Bitte einen gültigen 6-stelligen Raumcode eingeben.');
    }
    const profile = this.withCrewColor(sanitizeProfile(profileInput));
    const password = sanitizePassword(passwordInput);
    const seq = this.cancelPending();
    await this.closeCurrent();
    if (seq !== this.opSeq) return;
    this.profile = profile;
    this.adoptStarted = false;
    this.lastJoinPassword = password;
    this.lastRoomCode = code;
    this.lastRoomPublicId = null;
    this.lastRoomWasHost = false;
    this.setView({
      ...this.baseView(),
      phase: 'connecting',
      role: 'client',
      code,
      maxPlayers: MAX_PLAYERS,
    });
    try {
      const iceServers = await this.loadIce(seq);
      if (iceServers === null || seq !== this.opSeq) return;
      // 1) Läuft der Raum im gleichen Browser (zweiter Tab)? Dann lokaler Weg ohne Internet.
      if (await probeLocalHost(code)) {
        if (seq !== this.opSeq) return;
        try {
          const local = new LocalClientTransport(code);
          await local.open(encodeHello(profile, 'code', password));
          if (seq !== this.opSeq) {
            local.close();
            return;
          }
          this.attachSession(code, profile, local);
          return;
        } catch {
          // Kein lokaler Host mehr erreichbar → normal über PeerJS versuchen.
        }
      }
      if (seq !== this.opSeq) return;
      const transport = await openClientTransport(code, profile, iceServers, { password });
      if (seq !== this.opSeq) {
        transport.close();
        return;
      }
      this.attachSession(code, profile, transport);
    } catch (error) {
      if (seq !== this.opSeq) return;
      this.setView(this.baseView());
      throw new Error(describeConnectError(error, this.turnConfig));
    }
  }

  /**
   * Öffentlichen Raum ohne Code betreten: zuerst als Client beim festen Host versuchen,
   * sonst den Raum selbst als Host öffnen (erster Spieler wird Host).
   */
  async joinPublicRoom(roomId: string, profileInput: DriverProfile): Promise<void> {
    const room = publicRoomById(roomId);
    if (!room) {
      throw new Error('Dieser öffentliche Server ist unbekannt.');
    }
    const profile = this.withCrewColor(sanitizeProfile(profileInput));
    const seq = this.cancelPending();
    await this.closeCurrent();
    if (seq !== this.opSeq) return;
    this.profile = profile;
    this.adoptStarted = false;
    this.activePublicRoom = room;
    this.lastJoinPassword = '';
    this.lastRoomCode = room.code;
    this.lastRoomPublicId = room.id;
    this.lastRoomWasHost = false;
    this.setView({
      ...this.baseView(),
      phase: 'connecting',
      role: 'client',
      code: room.code,
      maxPlayers: PUBLIC_MAX_PLAYERS,
      roomKind: 'public',
      roomName: room.name,
      publicRoomId: room.id,
    });
    try {
      const iceServers = await this.loadIce(seq);
      if (iceServers === null || seq !== this.opSeq) return;

      // 0) Host im gleichen Browser (zweiter Tab): lokaler Weg über BroadcastChannel.
      if (await probeLocalHost(room.code)) {
        if (seq !== this.opSeq) return;
        try {
          const local = new LocalClientTransport(room.code);
          await local.open(encodeHello(profile, 'public'));
          if (seq !== this.opSeq) {
            local.close();
            return;
          }
          this.attachSession(room.code, profile, local);
          return;
        } catch {
          // normal über PeerJS versuchen
        }
      }
      if (seq !== this.opSeq) return;

      // 1) Läuft schon ein Host? Dann als Client beitreten.
      try {
        const transport = await openClientTransport(room.code, profile, iceServers, { via: 'public' });
        if (seq !== this.opSeq) {
          transport.close();
          return;
        }
        this.attachSession(room.code, profile, transport);
        return;
      } catch (joinError) {
        if (seq !== this.opSeq) return;
        const joinMessage = joinError instanceof Error ? joinError.message : '';
        // Nur wenn kein Host da ist, selbst hosten. Netzwerkfehler direkt melden.
        const noHost = /nicht gefunden|nicht erreichbar|belegt/i.test(joinMessage);
        if (!noHost) throw joinError;
      }

      // 2) Kein Host da: Raum selbst öffnen. Ist der Code inzwischen belegt, nochmal beitreten.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (seq !== this.opSeq) return;
        try {
          const transport = await openHostTransport(room.code, iceServers);
          if (seq !== this.opSeq) {
            transport.close();
            return;
          }
          this.attachSession(room.code, profile, transport);
          return;
        } catch (hostError) {
          if (seq !== this.opSeq) return;
          const message = hostError instanceof Error ? hostError.message : '';
          if (!/belegt/i.test(message)) throw hostError;
          await sleep(400);
          if (seq !== this.opSeq) return;
          try {
            const transport = await openClientTransport(room.code, profile, iceServers, { via: 'public' });
            if (seq !== this.opSeq) {
              transport.close();
              return;
            }
            this.attachSession(room.code, profile, transport);
            return;
          } catch {
            // Host ist wieder weg – nächster Versuch.
          }
        }
      }
      throw new Error('Der öffentliche Server ist gerade belegt. Bitte nochmal versuchen.');
    } catch (error) {
      if (seq !== this.opSeq) return;
      this.activePublicRoom = null;
      this.setView(this.baseView());
      throw new Error(describeConnectError(error, this.turnConfig));
    }
  }

  // ------------------------------------------------------------ Lobby-Aktionen

  /** Nur Host: Zugriff umschalten („offen für alle“ / „nur mit Code“). */
  setAccess(access: RoomAccess): void {
    this.session?.setAccess(access);
  }

  /** Chat-Nachricht senden (in jedem Raum). */
  sendChat(text: string): void {
    this.session?.sendChat(text);
  }

  private baseView(): MultiplayerView {
    return {
      ...IDLE_VIEW,
      muted: this.muted,
      turnReady: this.turnConfig?.serverTurn === true,
      mutedPlayers: this.moderation.mutedIds(),
      reportedPlayers: this.moderation.reportedIds(),
      playerProfile: { ...this.playerProfile, look: { ...this.playerProfile.look } },
      crew: this.crewView,
    };
  }

  setProfile(profileInput: DriverProfile): void {
    const profile = this.withCrewColor(sanitizeProfile(profileInput));
    this.profile = profile;
    this.session?.setProfile(profile);
  }

  setReady(ready: boolean): void {
    this.session?.setReady(ready);
  }

  /** Nur Host: Spiel starten. */
  startGame(): boolean {
    if (!this.session || this.session.isClosed()) return false;
    const ok = this.session.start();
    if (!ok) {
      this.notify('Alle Spieler müssen zuerst „Bereit“ drücken.', 'warning');
    }
    return ok;
  }

  kick(peerId: string): void {
    this.session?.kick(peerId);
  }

  leave(): void {
    this.cancelPending();
    const session = this.session;
    if (!session || session.isClosed()) {
      this.session = null;
      this.sessionToken = null;
      this.stopTicker();
      this.avatars.clear();
      this.activityLayer.update(0, null, -1);
      this.activePublicRoom = null;
      this.hostRoomName = '';
      this.hostRoomPassword = '';
      this.lastJoinPassword = '';
      this.lastChat = [];
      this.setView(this.baseView());
      return;
    }
    session.leave();
  }

  // ------------------------------------------------------------ Frame-Update

  /** Jeden Frame aufrufen, solange das Spiel läuft. */
  update(dt: number): void {
    if (!this.session || this.view.phase !== 'playing') {
      if (this.view.activity || this.activityLayerVisible()) {
        this.activityLayer.update(dt, null, -1);
      }
      return;
    }
    try {
      const now = performance.now();
      // Eigene Geste läuft ab.
      let emote: EmoteId | null = null;
      if (this.localEmote && now < this.localEmoteUntil) {
        emote = this.localEmote;
      } else if (this.localEmote) {
        this.localEmote = null;
        this.setView({ ...this.view, myEmote: null });
      }
      this.session.setLocalState(this.buildLocalState(emote));
      const camera = this.opts.getCameraPosition?.() ?? undefined;
      this.avatars.update(dt, now, camera ?? undefined);
      this.updateActivity(dt);
    } catch (error) {
      console.warn('[WebGTA] Multiplayer-Update-Fehler:', error);
    }
  }

  private activityLayerVisible(): boolean {
    return this.view.activity !== null && this.view.activity.phase !== 'finished';
  }

  /** Prüft lokal, ob der eigene Spieler am nächsten Ziel ist, und meldet das dem Host. */
  private updateActivity(dt: number): void {
    const activity = this.view.activity;
    if (!activity || activity.phase === 'finished' || !this.session || this.session.isClosed()) {
      this.activityLayer.update(dt, null, -1);
      return;
    }
    const selfId = this.view.selfId;
    const target = nextActivityTarget(activity, selfId);
    const nextIndex = target ? activity.participants.find((p) => p.id === selfId)?.progress ?? -1 : -1;
    if (activity.phase === 'running' && target) {
      const state = this.buildLocalState(null);
      const radius = activityTargetRadius(activity.kind, activity.trackId, nextIndex);
      if (Math.hypot(state.x - target.x, state.z - target.z) <= radius) {
        this.session.reportActivityProgress(activity.kind, nextIndex, state.x, state.z);
      }
    }
    this.activityLayer.update(dt, activity, nextIndex);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelPending();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibility);
    }
    this.activityLayer.dispose();
    const token = this.sessionToken;
    this.sessionToken = null;
    if (token) token.active = false;
    if (this.session) {
      try {
        this.session.leave();
      } catch {
        // ignorieren
      }
      this.session = null;
    }
    this.stopTicker();
    this.avatars.dispose();
    this.crewService.dispose();
  }

  // ------------------------------------------------------------ intern

  /** Bricht laufende Verbindungs-/Recovery-Vorgänge ab und liefert die neue Sequenznummer. */
  private cancelPending(): number {
    this.opSeq += 1;
    this.adoptStarted = false;
    return this.opSeq;
  }

  private attachSession(
    code: string,
    profile: DriverProfile,
    transport: MultiplayerTransport,
    resume?: { players: PlayerInfo[]; started: boolean; access?: RoomAccess },
  ): void {
    const token: SessionToken = { active: true };
    this.sessionToken = token;
    this.lastHostId = transport.hostId;
    const publicRoom = this.activePublicRoom;
    const isPublicHost = publicRoom !== null && transport.role === 'host';
    let session: MultiplayerSession | null = null;
    session = new MultiplayerSession({
      code,
      profile,
      transport,
      maxPlayers: publicRoom ? PUBLIC_MAX_PLAYERS : MAX_PLAYERS,
      access: resume?.access ?? 'open',
      roomName: publicRoom ? publicRoom.name : this.hostRoomName,
      password: publicRoom ? '' : this.hostRoomPassword,
      migrateOnLeave: isPublicHost,
      resume,
      events: {
        onUpdate: (snapshot) => {
          if (token.active) this.applySnapshot(snapshot);
        },
        onStarted: () => {
          if (token.active) this.handleStarted();
        },
        onRemoteState: (id, state) => {
          if (token.active && session) this.handleRemoteState(id, state, session);
        },
        onEmote: (from, name, emote, at) => {
          if (token.active) this.handleRemoteEmote(from, name, emote, at);
        },
        onFx: (fx) => {
          if (token.active) this.handleRemoteFx(fx);
        },
        onActivity: (activity) => {
          if (token.active) this.handleActivity(activity);
        },
        onError: (message) => {
          if (token.active) this.notify(message, 'warning');
        },
        onClosed: (reason, closedCode) => {
          if (!token.active) return;
          token.active = false;
          if (session) this.handleClosed(session, reason, closedCode);
        },
      },
    });
    if (session.isClosed()) {
      // Sitzung wurde schon während des Verbindungsaufbaus beendet.
      this.session = null;
      this.sessionToken = null;
      return;
    }
    this.session = session;
    this.startTicker();
    // Falls gepufferte Nachrichten (z. B. "welcome") schon während des Konstruktors kamen.
    this.applySnapshot(session.getSnapshot());
  }

  /** Geste eines anderen Spielers: über seinem Auto anzeigen (stumm = kein Toast). */
  private handleRemoteEmote(from: string, name: string, emote: EmoteId, _at: number): void {
    if (!from || from === this.view.selfId) return;
    if (this.moderation.isMuted(from)) return;
    this.avatars.showEmote(from, emote, performance.now());
    if (!this.muted) this.notify(`${name}: ${EMOTE_LABELS[emote]}`, 'info');
  }

  /** Darstellungs-Ereignis eines anderen Spielers (nur Optik). */
  private handleRemoteFx(fx: FxEvent & { from: string; at: number }): void {
    if (!fx.from || fx.from === this.view.selfId) return;
    this.avatars.pushFx(fx);
  }

  /** Aktivitätszustand vom Host: anzeigen und Belohnung genau einmal auszahlen. */
  private handleActivity(activity: ActivitySnapshot | null): void {
    if (activity && activity.phase === 'finished') {
      const key = `${activity.kind}:${activity.startedAt}:${activity.updatedAt}`;
      if (key !== this.rewardedActivityKey) {
        this.rewardedActivityKey = key;
        const reward = activityRewardFor(activity, this.view.selfId);
        const label = activityLabel(activity.kind, activity.trackName);
        if (reward > 0) {
          try {
            this.opts.onReward?.(reward, label);
          } catch {
            // Belohnung darf das Spiel nicht abbrechen.
          }
          this.notify(`${label}: +${reward} $ Belohnung!`, 'success');
        }
        if (activity.kind === 'race' && activity.winnerName) {
          this.notify(`Sieger: ${activity.winnerName}`, 'info');
        }
      }
    }
    this.setView({ ...this.view, activity });
  }

  private handleRemoteState(id: string, state: DriverState, session: MultiplayerSession): void {
    const snapshot = session.getSnapshot();
    // Eigene ID nie als Geist darstellen, unbekannte/ausgeschiedene Spieler ignorieren.
    if (!id || id === snapshot.selfId) return;
    if (snapshot.players.length > 0 && !snapshot.players.some((player) => player.id === id)) return;
    this.avatars.pushState(id, state, performance.now());
  }

  private applySnapshot(snapshot: SessionSnapshot): void {
    let phase: MultiplayerPhase;
    if (snapshot.phase === 'playing') {
      phase = 'playing';
    } else if (snapshot.phase === 'closed') {
      phase = 'idle';
    } else if (snapshot.role === 'client' && snapshot.players.length === 0) {
      phase = 'connecting';
    } else {
      phase = 'lobby';
    }
    if (phase === 'playing' && snapshot.players.length > 0) {
      this.syncAvatars(snapshot);
    }
    this.lastPlayers = snapshot.players;
    this.lastChat = snapshot.chat;
    const publicRoom = this.activePublicRoom;
    const mutedPlayers = this.moderation.mutedIds();
    this.setView({
      ...this.view,
      phase,
      role: snapshot.role,
      code: snapshot.code,
      selfId: snapshot.selfId,
      players: snapshot.players,
      latencyMs: snapshot.latencyMs,
      maxPlayers: snapshot.maxPlayers,
      roomKind: publicRoom ? 'public' : 'private',
      roomName: publicRoom?.name ?? (snapshot.roomName || this.hostRoomName || ''),
      publicRoomId: publicRoom?.id ?? null,
      access: snapshot.access,
      chat: filterMutedChat(snapshot.chat, mutedPlayers),
      activity: snapshot.activity,
      muted: this.muted,
      turnReady: this.turnConfig?.serverTurn === true,
      mutedPlayers,
      reportedPlayers: this.moderation.reportedIds(),
    });
  }

  private handleStarted(): void {
    const adopt = this.adoptStarted;
    this.adoptStarted = false;
    if (!adopt) {
      try {
        this.opts.onSetupStart(this.profile);
      } catch (error) {
        console.warn('[WebGTA] Multiplayer-Start fehlgeschlagen:', error);
      }
    }
    const snapshot = this.session?.getSnapshot();
    if (snapshot) {
      this.syncAvatars(snapshot);
      this.lastPlayers = snapshot.players;
      this.setView({ ...this.view, phase: 'playing', selfId: snapshot.selfId, role: snapshot.role });
    } else {
      this.setView({ ...this.view, phase: 'playing' });
    }
  }

  private syncAvatars(snapshot: SessionSnapshot): void {
    this.avatars.syncPlayers(
      snapshot.players
        .filter((player) => player.id !== snapshot.selfId)
        .map((player) => ({ id: player.id, name: player.name, crewColor: player.crewColor })),
    );
  }

  private handleClosed(session: MultiplayerSession, reason: string, code: ClosedCode): void {
    // Veraltete Sitzung (z. B. nach Wechsel) → ignorieren.
    if (this.session !== null && this.session !== session) return;
    const wasPlaying = this.view.phase === 'playing';
    const role = this.view.role;
    const roomCode = this.view.code;
    const selfId = this.view.selfId;
    const players = this.lastPlayers.length > 0 ? this.lastPlayers : this.view.players;
    const oldHostId = this.lastHostId;
    this.session = null;
    this.sessionToken = null;
    this.stopTicker();
    this.avatars.clear();
    if (shouldAttemptHostRecovery(code, role ?? 'client', players.length) && role === 'client') {
      void this.recoverHost(roomCode, players, selfId, oldHostId, wasPlaying);
      return;
    }
    this.activePublicRoom = null;
    this.hostRoomName = '';
    this.hostRoomPassword = '';
    this.lastJoinPassword = '';
    this.lastChat = [];
    this.rewardedActivityKey = '';
    this.localEmote = null;
    this.setView(this.baseView());
    this.opts.onEnded?.(reason, wasPlaying);
  }

  /**
   * Host unerwartet weg: kleinster verbliebener Peer übernimmt den Raum, alle anderen
   * verbinden sich automatisch neu. Klappt es nicht, endet die Sitzung mit der Meldung.
   */
  private async recoverHost(
    roomCode: string,
    players: PlayerInfo[],
    selfId: string,
    oldHostId: string | null,
    wasPlaying: boolean,
  ): Promise<void> {
    const seq = this.opSeq;
    const willHost = shouldTakeOverHost(selfId, players, oldHostId);
    const remaining = players.filter((player) => player.id !== oldHostId);
    const publicRoom = this.activePublicRoom;
    this.setView({
      ...this.baseView(),
      phase: 'connecting',
      role: 'client',
      code: roomCode,
      selfId,
      players: remaining,
      maxPlayers: publicRoom ? PUBLIC_MAX_PLAYERS : MAX_PLAYERS,
      roomKind: publicRoom ? 'public' : 'private',
      roomName: publicRoom?.name ?? this.hostRoomName,
      publicRoomId: publicRoom?.id ?? null,
      access: this.view.access,
      chat: this.view.chat,
    });
    this.notify(recoverStatusText(willHost), 'info');
    const iceServers = (await this.loadIce(seq)) ?? [];
    if (seq !== this.opSeq || this.disposed) return;

    if (willHost) {
      await sleep(HOST_TAKEOVER_DELAY_MS);
      if (seq !== this.opSeq || this.disposed) return;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        if (seq !== this.opSeq || this.disposed) return;
        try {
          const transport = await openHostTransport(roomCode, iceServers, {
            timeoutMs: RECOVERY_CONNECT_TIMEOUT_MS,
          });
          if (seq !== this.opSeq || this.disposed) {
            transport.close();
            return;
          }
          const newHostId = transport.localId;
          const resumePlayers = resumePlayersForHost(players, oldHostId, selfId, newHostId, this.profile);
          this.adoptStarted = wasPlaying;
          this.attachSession(roomCode, this.profile, transport, {
            players: resumePlayers,
            started: wasPlaying,
            access: this.view.access,
          });
          if (this.session) this.applySnapshot(this.session.getSnapshot());
          this.notify('Du bist jetzt Host des Raums.', 'success');
          return;
        } catch {
          // Vielleicht lebt der alte Host noch (nur wir waren kurz getrennt): als Client zurück.
          try {
            const transport = await openClientTransport(roomCode, this.profile, iceServers, {
              timeoutMs: RECOVERY_CONNECT_TIMEOUT_MS,
              localId: selfId || undefined,
              password: this.lastJoinPassword || undefined,
            });
            if (seq !== this.opSeq || this.disposed) {
              transport.close();
              return;
            }
            this.adoptStarted = wasPlaying;
            this.attachSession(roomCode, this.profile, transport);
            return;
          } catch {
            // weiter versuchen
          }
          await sleep(700);
        }
      }
    } else {
      for (const delay of [...RECONNECT_DELAYS_MS, 2500, 2500, 3000]) {
        await sleep(delay);
        if (seq !== this.opSeq || this.disposed) return;
        try {
          const transport = await openClientTransport(roomCode, this.profile, iceServers, {
            timeoutMs: RECOVERY_CONNECT_TIMEOUT_MS,
            localId: selfId || undefined,
            password: this.lastJoinPassword || undefined,
          });
          if (seq !== this.opSeq || this.disposed) {
            transport.close();
            return;
          }
          this.adoptStarted = wasPlaying;
          this.attachSession(roomCode, this.profile, transport);
          return;
        } catch {
          // weiter versuchen
        }
      }
    }

    if (seq !== this.opSeq || this.disposed) return;
    this.activePublicRoom = null;
    this.hostRoomName = '';
    this.hostRoomPassword = '';
    this.lastJoinPassword = '';
    this.lastChat = [];
    this.rewardedActivityKey = '';
    this.localEmote = null;
    this.setView(this.baseView());
    this.opts.onEnded?.(hostGoneMessage(), wasPlaying);
  }

  private async closeCurrent(): Promise<void> {
    const session = this.session;
    const token = this.sessionToken;
    this.session = null;
    this.sessionToken = null;
    this.activePublicRoom = null;
    this.hostRoomName = '';
    this.hostRoomPassword = '';
    this.lastJoinPassword = '';
    this.lastChat = [];
    if (token) token.active = false;
    this.stopTicker();
    this.avatars.clear();
    if (session && !session.isClosed()) {
      try {
        session.leave();
      } catch {
        // ignorieren
      }
    }
  }

  private buildLocalState(emote: EmoteId | null = null): DriverState {
    const active = this.opts.vehicles.active;
    const horn = this.opts.isHornActive?.() === true;
    if (active && !active.physics.destroyed) {
      const p = active.physics;
      const maxHealth = active.physics.spec.maxHealth || 1;
      return {
        x: p.x,
        z: p.z,
        h: p.heading,
        s: p.speed,
        inCar: true,
        model: sanitizeVehicle(p.spec.id),
        color: sanitizeColor(active.rig.bodyColor),
        hp: Math.max(0, Math.min(1, active.physics.health / maxHealth)),
        emote,
        horn,
        indicator: active.indicator,
      };
    }
    const pos = this.opts.player.controller.position;
    const hp = Math.max(0, Math.min(1, this.opts.player.controller.health / PLAYER_TUNING.maxHealth));
    return {
      x: pos.x,
      z: pos.z,
      h: this.opts.player.camera.yaw,
      s: 0,
      inCar: false,
      model: this.profile.model,
      color: this.profile.color,
      hp,
      emote,
      horn: false,
    };
  }

  private startTicker(): void {
    this.stopTicker();
    this.ticker = setInterval(() => {
      if (!this.session || this.session.isClosed()) return;
      // Wichtig: gleiche Zeitbasis wie ClientRoom/HostRoom (Date.now), nicht performance.now().
      this.session.tick();
      const now = Date.now();
      if (now - this.lastPathCheckAt >= 1000) {
        this.lastPathCheckAt = now;
        const kind = this.session.getConnectionPathKind();
        if (kind !== this.view.connectionPath) {
          this.setView({ ...this.view, connectionPath: kind });
        }
      }
    }, 60);
  }

  private stopTicker(): void {
    if (this.ticker !== null) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
  }

  private setView(view: MultiplayerView): void {
    this.view = view;
    this.opts.onViewChange?.(this.view);
  }

  private notify(text: string, tone: 'info' | 'success' | 'warning' | 'danger'): void {
    this.opts.bus.emit('onNotification', { text, tone, durationMs: 2600 });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Nur für Tests/Diagnose: feste Peer-ID des Hosts eines Raumcodes. */
export function hostIdForRoom(code: string): string {
  return hostPeerIdForCode(code);
}
