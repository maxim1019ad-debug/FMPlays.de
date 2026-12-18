import type * as THREE from 'three';
import type { EventBus } from '../core/EventBus.ts';
import type { WebGtaEvents } from '../core/events.ts';
import type { PlayerModule } from '../player/PlayerModule.ts';
import type { VehicleManager } from '../vehicle/VehicleManager.ts';
import { RemoteAvatars } from './gameMultiplayer.ts';
import { openClientTransport, openHostTransport } from './peerTransport.ts';
import {
  MAX_PLAYERS,
  sanitizeColor,
  sanitizeProfile,
  sanitizeVehicle,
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

/**
 * Verbindet Multiplayer-Sitzung, 3D-Darstellung fremder Spieler und die lokale Spiellogik.
 * Der eigene Wagen wird lokal simuliert; fremde Autos kommen interpoliert über den Stern-Host.
 */
export class MultiplayerManager {
  private readonly opts: MultiplayerManagerOptions;
  private readonly avatars: RemoteAvatars;
  private session: MultiplayerSession | null = null;
  private profile: DriverProfile = sanitizeProfile({});
  private view: MultiplayerView = { ...IDLE_VIEW };
  private ticker: ReturnType<typeof setInterval> | null = null;
  private disposed = false;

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

  // ------------------------------------------------------------ Raum erstellen / beitreten

  async createRoom(profileInput: DriverProfile): Promise<void> {
    const profile = sanitizeProfile(profileInput);
    await this.closeCurrent();
    this.profile = profile;
    this.setView({
      ...IDLE_VIEW,
      phase: 'connecting',
      role: 'host',
      hostInBackground: typeof document !== 'undefined' && document.hidden,
    });
    const iceServers = await fetchTurnIceServers();
    let lastError: unknown = new Error('Raum konnte nicht erstellt werden.');
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const code = generateRoomCode();
      try {
        const transport = await openHostTransport(code, iceServers);
        this.attachSession(code, profile, transport);
        this.setView({ ...this.view, phase: 'lobby', role: 'host', code, selfId: transport.localId });
        return;
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : '';
        // Nur bei belegtem Code (Kollision) mit neuem Code erneut versuchen.
        if (!message.includes('belegt')) break;
      }
    }
    this.setView({ ...IDLE_VIEW });
    throw lastError instanceof Error ? lastError : new Error('Raum konnte nicht erstellt werden.');
  }

  async joinRoom(codeInput: string, profileInput: DriverProfile): Promise<void> {
    const code = normalizeRoomCode(codeInput);
    if (!isValidRoomCode(code)) {
      throw new Error('Bitte einen gültigen 6-stelligen Raumcode eingeben.');
    }
    const profile = sanitizeProfile(profileInput);
    await this.closeCurrent();
    this.profile = profile;
    this.setView({
      ...IDLE_VIEW,
      phase: 'connecting',
      role: 'client',
      code,
      maxPlayers: MAX_PLAYERS,
    });
    try {
      const iceServers = await fetchTurnIceServers();
      const transport = await openClientTransport(code, profile, iceServers);
      this.attachSession(code, profile, transport);
    } catch (error) {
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
    const session = this.session;
    if (!session || session.isClosed()) {
      void this.closeCurrent();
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
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibility);
    }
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

  private attachSession(code: string, profile: DriverProfile, transport: MultiplayerTransport): void {
    this.session = new MultiplayerSession({
      code,
      profile,
      transport,
      maxPlayers: MAX_PLAYERS,
      events: {
        onUpdate: (snapshot) => this.applySnapshot(snapshot),
        onStarted: () => this.handleStarted(),
        onRemoteState: (id, state) => this.avatars.pushState(id, state, performance.now()),
        onError: (message) => this.notify(message, 'warning'),
        onClosed: (reason) => this.handleClosed(reason),
      },
    });
    this.startTicker();
  }

  private applySnapshot(snapshot: SessionSnapshot): void {
    if (!this.session) return;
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
    const snapshot = this.session?.getSnapshot();
    try {
      this.opts.onSetupStart(this.profile);
    } catch (error) {
      console.warn('[WebGTA] Multiplayer-Start fehlgeschlagen:', error);
    }
    if (snapshot) this.syncAvatars(snapshot);
    this.setView({ ...this.view, phase: 'playing' });
  }

  private syncAvatars(snapshot: SessionSnapshot): void {
    this.avatars.syncPlayers(
      snapshot.players
        .filter((player) => player.id !== snapshot.selfId)
        .map((player) => ({ id: player.id, name: player.name })),
    );
  }

  private handleClosed(reason: string): void {
    // Bereits abgemeldet (z. B. leave() über closeCurrent) → kein Doppel-Ereignis.
    if (!this.session) return;
    const wasPlaying = this.view.phase === 'playing';
    this.session = null;
    this.stopTicker();
    this.avatars.clear();
    this.setView({ ...IDLE_VIEW });
    this.opts.onEnded?.(reason, wasPlaying);
  }

  private async closeCurrent(): Promise<void> {
    const session = this.session;
    this.session = null;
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
      this.session.tick(performance.now());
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
