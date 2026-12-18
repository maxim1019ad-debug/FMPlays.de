import type * as THREE from 'three';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import { RemoteAvatars } from './gameMultiplayer.ts';
import {
  RECONNECT_DELAYS_MS,
  recoverStatusText,
  resumePlayersForHost,
  shouldAttemptHostRecovery,
  shouldTakeOverHost,
} from './hostMigration.ts';
import { openClientTransport, openHostTransport, hostPeerIdForCode } from './peerTransport.ts';
import {
  MAX_PLAYERS,
  sanitizeColor,
  sanitizeProfile,
  sanitizeVehicle,
  type ClosedCode,
  type DriverProfile,
  type DriverState,
  type PlayerInfo,
} from './protocol.ts';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from './roomCode.ts';
import { MultiplayerSession, type SessionSnapshot } from './session.ts';
import type { MultiplayerTransport } from './transport.ts';
import { fetchTurnIceServers } from './turn.ts';

export type MultiplayerPhase = 'idle' | 'connecting' | 'lobby' | 'playing';

export interface MultiplayerView {
  phase: MultiplayerPhase;
  role: 'host' | 'client' | null;
  code: string;
  selfId: string;
  players: PlayerInfo[];
  latencyMs: number | null;
  maxPlayers: number;
  /** Host-Tab ist im Hintergrund – Spiel pausiert dann (Hinweis in der Lobby). */
  hostInBackground: boolean;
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
}

const IDLE_VIEW: MultiplayerView = {
  phase: 'idle',
  role: null,
  code: '',
  selfId: '',
  players: [],
  latencyMs: null,
  maxPlayers: MAX_PLAYERS,
  hostInBackground: false,
};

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
  private session: MultiplayerSession | null = null;
  private sessionToken: SessionToken | null = null;
  private profile: DriverProfile = sanitizeProfile({});
  private view: MultiplayerView = { ...IDLE_VIEW };
  private ticker: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  /** Zählt Beitritts-/Recovery-Vorgänge; ältere asynchrone Schritte brechen ab. */
  private opSeq = 0;
  private lastHostId: string | null = null;
  private lastPlayers: PlayerInfo[] = [];
  /** Beim Wiederverbinden nicht nochmal am Startpunkt spawnen. */
  private adoptStarted = false;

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
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibility);
    }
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

  /** Nur für Tests/Diagnose: Sitzungsansicht und dargestellte fremde Spieler. */
  getDebugState(): { view: MultiplayerView; remote: ReturnType<RemoteAvatars['getDebugState']> } {
    return { view: { ...this.view, players: this.view.players.map((p) => ({ ...p })) }, remote: this.avatars.getDebugState() };
  }

  // ------------------------------------------------------------ Raum erstellen / beitreten

  async createRoom(profileInput: DriverProfile): Promise<void> {
    const profile = sanitizeProfile(profileInput);
    const seq = this.cancelPending();
    await this.closeCurrent();
    if (seq !== this.opSeq) return;
    this.profile = profile;
    this.adoptStarted = false;
    this.setView({
      ...IDLE_VIEW,
      phase: 'connecting',
      role: 'host',
      hostInBackground: typeof document !== 'undefined' && document.hidden,
    });
    try {
      const iceServers = await fetchTurnIceServers();
      if (seq !== this.opSeq) return;
      let lastError: unknown = new Error('Raum konnte nicht erstellt werden.');
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (seq !== this.opSeq) return;
        const code = generateRoomCode();
        try {
          const transport = await openHostTransport(code, iceServers);
          if (seq !== this.opSeq) {
            transport.close();
            return;
          }
          this.attachSession(code, profile, transport);
          this.setView({
            ...IDLE_VIEW,
            phase: 'lobby',
            role: 'host',
            code,
            selfId: transport.localId,
            players: this.session?.getSnapshot().players ?? [],
            hostInBackground: typeof document !== 'undefined' && document.hidden,
          });
          return;
        } catch (error) {
          lastError = error;
          const message = error instanceof Error ? error.message : '';
          // Nur bei belegtem Code (Kollision) mit neuem Code erneut versuchen.
          if (!message.includes('belegt')) break;
        }
      }
      if (seq !== this.opSeq) return;
      this.setView({ ...IDLE_VIEW });
      throw lastError instanceof Error ? lastError : new Error('Raum konnte nicht erstellt werden.');
    } catch (error) {
      if (seq === this.opSeq) this.setView({ ...IDLE_VIEW });
      throw error;
    }
  }

  async joinRoom(codeInput: string, profileInput: DriverProfile): Promise<void> {
    const code = normalizeRoomCode(codeInput);
    if (!isValidRoomCode(code)) {
      throw new Error('Bitte einen gültigen 6-stelligen Raumcode eingeben.');
    }
    const profile = sanitizeProfile(profileInput);
    const seq = this.cancelPending();
    await this.closeCurrent();
    if (seq !== this.opSeq) return;
    this.profile = profile;
    this.adoptStarted = false;
    this.setView({
      ...IDLE_VIEW,
      phase: 'connecting',
      role: 'client',
      code,
      maxPlayers: MAX_PLAYERS,
    });
    try {
      const iceServers = await fetchTurnIceServers();
      if (seq !== this.opSeq) return;
      const transport = await openClientTransport(code, profile, iceServers);
      if (seq !== this.opSeq) {
        transport.close();
        return;
      }
      this.attachSession(code, profile, transport);
    } catch (error) {
      if (seq !== this.opSeq) return;
      this.setView({ ...IDLE_VIEW });
      throw error instanceof Error ? error : new Error('Beitritt fehlgeschlagen.');
    }
  }

  // ------------------------------------------------------------ Lobby-Aktionen

  setProfile(profileInput: DriverProfile): void {
    const profile = sanitizeProfile(profileInput);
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
      this.setView({ ...IDLE_VIEW });
      return;
    }
    session.leave();
  }

  // ------------------------------------------------------------ Frame-Update

  /** Jeden Frame aufrufen, solange das Spiel läuft. */
  update(dt: number): void {
    if (!this.session || this.view.phase !== 'playing') return;
    const now = performance.now();
    this.session.setLocalState(this.buildLocalState());
    this.avatars.update(dt, now);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelPending();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibility);
    }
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
    resume?: { players: PlayerInfo[]; started: boolean },
  ): void {
    const token: SessionToken = { active: true };
    this.sessionToken = token;
    this.lastHostId = transport.hostId;
    let session: MultiplayerSession | null = null;
    session = new MultiplayerSession({
      code,
      profile,
      transport,
      maxPlayers: MAX_PLAYERS,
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
        onError: (message) => this.notify(message, 'warning'),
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
    this.setView({
      ...this.view,
      phase,
      role: snapshot.role,
      code: snapshot.code,
      selfId: snapshot.selfId,
      players: snapshot.players,
      latencyMs: snapshot.latencyMs,
      maxPlayers: snapshot.maxPlayers,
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
        .map((player) => ({ id: player.id, name: player.name })),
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
      void this.recoverHost(roomCode, reason, players, selfId, oldHostId, wasPlaying);
      return;
    }
    this.setView({ ...IDLE_VIEW });
    this.opts.onEnded?.(reason, wasPlaying);
  }

  /**
   * Host unerwartet weg: kleinster verbliebener Peer übernimmt den Raum, alle anderen
   * verbinden sich automatisch neu. Klappt es nicht, endet die Sitzung mit der Meldung.
   */
  private async recoverHost(
    roomCode: string,
    originalReason: string,
    players: PlayerInfo[],
    selfId: string,
    oldHostId: string | null,
    wasPlaying: boolean,
  ): Promise<void> {
    const seq = this.opSeq;
    const willHost = shouldTakeOverHost(selfId, players, oldHostId);
    const remaining = players.filter((player) => player.id !== oldHostId);
    this.setView({
      ...IDLE_VIEW,
      phase: 'connecting',
      role: 'client',
      code: roomCode,
      selfId,
      players: remaining,
    });
    this.notify(recoverStatusText(willHost), 'info');
    const iceServers = await fetchTurnIceServers();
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
          });
          if (this.session) this.applySnapshot(this.session.getSnapshot());
          this.notify('Du bist jetzt Host des Raums.', 'success');
          return;
        } catch {
          await sleep(700);
        }
      }
    } else {
      for (const delay of RECONNECT_DELAYS_MS) {
        await sleep(delay);
        if (seq !== this.opSeq || this.disposed) return;
        try {
          const transport = await openClientTransport(roomCode, this.profile, iceServers, {
            timeoutMs: RECOVERY_CONNECT_TIMEOUT_MS,
            localId: selfId || undefined,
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
    this.setView({ ...IDLE_VIEW });
    this.opts.onEnded?.(originalReason, wasPlaying);
  }

  private async closeCurrent(): Promise<void> {
    const session = this.session;
    const token = this.sessionToken;
    this.session = null;
    this.sessionToken = null;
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

  private buildLocalState(): DriverState {
    const active = this.opts.vehicles.active;
    if (active && !active.physics.destroyed) {
      const p = active.physics;
      return {
        x: p.x,
        z: p.z,
        h: p.heading,
        s: p.speed,
        inCar: true,
        model: sanitizeVehicle(p.spec.id),
        color: sanitizeColor(active.rig.bodyColor),
      };
    }
    const pos = this.opts.player.controller.position;
    return {
      x: pos.x,
      z: pos.z,
      h: this.opts.player.camera.yaw,
      s: 0,
      inCar: false,
      model: this.profile.model,
      color: this.profile.color,
    };
  }

  private startTicker(): void {
    this.stopTicker();
    this.ticker = setInterval(() => {
      if (!this.session || this.session.isClosed()) return;
      // Wichtig: gleiche Zeitbasis wie ClientRoom/HostRoom (Date.now), nicht performance.now().
      this.session.tick();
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
