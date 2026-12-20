/**
 * Crew/Freundesliste über den vorhandenen PeerJS/WebRTC-Weg plus BroadcastChannel
 * für zwei Tabs im selben Browser. Der Ersteller (Crew-Leiter) hostet die Crew unter
 * einer festen Peer-ID aus dem Einladungscode; Mitglieder verbinden sich dorthin,
 * schicken ihren Namen/Status und bekommen die Mitgliederliste mit Online-Status.
 */

import Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import {
  CREW_OFFLINE_MS,
  crewColorForSlot,
  crewMemberViews,
  generateCrewCode,
  loadCrew,
  makeCrewMember,
  normalizeCrewCode,
  isValidCrewCode,
  promoteCrewLeader,
  removeCrewMember,
  sanitizePlayerProfile,
  saveCrew,
  defaultCrewStorage,
  touchCrewMember,
  upsertCrewMember,
  type CrewMember,
  type CrewSave,
  type CrewView,
  type PlayerProfile,
} from './social.ts';

export const CREW_PEER_PREFIX = 'fmp-webgta-crew-';
export const CREW_LOCAL_PREFIX = 'webgta-crew-';
export const CREW_HEARTBEAT_MS = 2500;
export const CREW_JOIN_TIMEOUT_MS = 8000;

export const CREW_CONNECT_ERROR =
  'Crew-Code nicht gefunden oder Crew-Leiter ist offline. Prüfe den Code – oder öffne die Crew im zweiten Tab auf demselben Gerät.';
export const CREW_INVALID_CODE_ERROR = 'Bitte einen gültigen 6-stelligen Crew-Code eingeben (Buchstaben und Ziffern).';

export function crewPeerIdForCode(code: string): string {
  return `${CREW_PEER_PREFIX}${normalizeCrewCode(code).toLowerCase()}`;
}

function crewChannelName(code: string): string {
  return `${CREW_LOCAL_PREFIX}${normalizeCrewCode(code)}`;
}

export function makeCrewSelfId(random: () => number = Math.random): string {
  return `crew-${Math.floor(random() * 0xffffffff).toString(36)}${Date.now().toString(36).slice(-4)}`;
}

interface CrewNetMessage {
  t: 'hello' | 'ping' | 'roster' | 'bye';
  from: string;
  profile?: PlayerProfile;
  members?: CrewMember[];
}

export interface CrewServiceOptions {
  now?: () => number;
  onCrewChange?(crew: CrewSave | null): void;
}

/**
 * Hält die lokale Crew aktuell: Mitgliederliste, Online-Status, Verbindung zum Leiter.
 * Nutzt BroadcastChannel (gleicher Browser) und PeerJS (entfernt, ohne bezahlte Dienste).
 */
export class CrewService {
  private crew: CrewSave | null = null;
  private profile: PlayerProfile;
  private readonly now: () => number;
  private readonly onChange: (crew: CrewSave | null) => void;
  private channel: BroadcastChannel | null = null;
  private peer: Peer | null = null;
  private leaderConn: DataConnection | null = null;
  private readonly memberConns = new Map<string, DataConnection>();
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private joinTimer: ReturnType<typeof setTimeout> | null = null;
  private isLeader = false;
  private connection: CrewView['connection'] = 'offline';
  private error = '';
  private lastRosterAt = 0;
  private stopped = true;

  constructor(profile: PlayerProfile, options: CrewServiceOptions = {}) {
    this.profile = sanitizePlayerProfile(profile);
    this.now = options.now ?? (() => Date.now());
    this.onChange = options.onCrewChange ?? (() => {});
  }

  /** Lädt eine gespeicherte Crew und verbindet sich (z. B. nach Seiten-Reload). */
  restore(): void {
    const saved = loadCrew();
    if (!saved) return;
    this.start(saved, saved.leaderId === saved.selfId);
  }

  getCrew(): CrewSave | null {
    return this.crew ? { ...this.crew, members: this.crew.members.map((m) => ({ ...m })) } : null;
  }

  getOwnColor(): number | null {
    if (!this.crew) return null;
    return this.crew.members.find((m) => m.id === this.crew!.selfId)?.color ?? crewColorForSlot(0);
  }

  getView(): CrewView | null {
    if (!this.crew) return null;
    return {
      code: this.crew.code,
      name: this.crew.name,
      isLeader: this.isLeader,
      connection: this.connection,
      members: crewMemberViews(this.crew, this.now()),
      error: this.error,
    };
  }

  /** Erstellt eine neue Crew und öffnet sie als Leiter. */
  create(profile: PlayerProfile, name = ''): CrewSave {
    const clean = sanitizePlayerProfile(profile);
    this.profile = clean;
    const code = generateCrewCode();
    const selfId = makeCrewSelfId();
    const crew: CrewSave = {
      code,
      name: name.trim().slice(0, 24) || `Crew ${code}`,
      selfId,
      leaderId: selfId,
      joinedAt: this.now(),
      members: [makeCrewMember(selfId, clean, this.now(), crewColorForSlot(0))],
    };
    this.start(crew, true);
    return crew;
  }

  /** Löst einen Einladungscode ein und verbindet sich mit der Crew. */
  redeem(codeInput: string, profile: PlayerProfile): { ok: boolean; error?: string } {
    const code = normalizeCrewCode(codeInput);
    if (!isValidCrewCode(code)) return { ok: false, error: CREW_INVALID_CODE_ERROR };
    const clean = sanitizePlayerProfile(profile);
    this.profile = clean;
    // Schon in dieser Crew? Dann nur die Verbindung neu aufbauen.
    if (this.crew && this.crew.code === code && this.crew.leaderId === this.crew.selfId) {
      this.syncProfile(clean);
      return { ok: true };
    }
    const existing = loadCrew();
    const selfId = existing && existing.code === code ? existing.selfId : makeCrewSelfId();
    const now = this.now();
    const crew: CrewSave = {
      code,
      name: existing && existing.code === code ? existing.name : `Crew ${code}`,
      selfId,
      leaderId: '',
      joinedAt: now,
      members: [makeCrewMember(selfId, clean, now, crewColorForSlot(0))],
    };
    this.start(crew, false);
    return { ok: true };
  }

  syncProfile(profile: PlayerProfile): void {
    const clean = sanitizePlayerProfile(profile);
    this.profile = clean;
    if (!this.crew || this.stopped) return;
    const self = this.crew.members.find((m) => m.id === this.crew!.selfId);
    const color = self?.color ?? crewColorForSlot(0);
    const updated = upsertCrewMember(
      this.crew,
      makeCrewMember(this.crew.selfId, clean, this.now(), color),
      this.now(),
    );
    this.crew = { ...updated, members: updated.members.map((m) => (m.id === updated.selfId ? { ...m, color } : m)) };
    saveCrew(defaultCrewStorage(), this.crew);
    if (this.isLeader) this.broadcastRoster();
    else this.sendToLeader({ t: 'hello', from: this.crew.selfId, profile: clean });
    this.emit();
  }

  /** Crew verlassen (lokal entfernen, Leiter informieren, Verbindung schließen). */
  leave(): void {
    if (this.crew) {
      this.sendToLeader({ t: 'bye', from: this.crew.selfId });
      this.postLocal({ t: 'bye', from: this.crew.selfId });
    }
    this.stopNet();
    this.crew = null;
    this.error = '';
    this.connection = 'offline';
    saveCrew(defaultCrewStorage(), null);
    this.emit();
  }

  dispose(): void {
    if (this.crew) this.sendToLeader({ t: 'bye', from: this.crew.selfId });
    this.stopNet();
    this.crew = null;
  }

  // ------------------------------------------------------------ intern

  private start(crew: CrewSave, leader: boolean): void {
    this.stopNet();
    this.stopped = false;
    this.isLeader = leader;
    this.crew = promoteCrewLeader(crew);
    this.connection = 'connecting';
    this.error = '';
    this.lastRosterAt = 0;
    saveCrew(defaultCrewStorage(), this.crew);
    this.openChannel();
    this.openPeer();
    this.heartbeat = setInterval(() => this.tick(), CREW_HEARTBEAT_MS);
    if (!leader) {
      this.joinTimer = setTimeout(() => {
        if (!this.lastRosterAt && !this.stopped) {
          this.connection = 'offline';
          this.error = CREW_CONNECT_ERROR;
          this.emit();
        }
      }, CREW_JOIN_TIMEOUT_MS);
    }
    if (leader) {
      this.broadcastRoster();
    } else {
      // Sofort Hallo sagen, damit der Leiter (auch lokal per BroadcastChannel) uns aufnimmt.
      this.postLocal({ t: 'hello', from: this.crew.selfId, profile: this.profile });
      this.sendToLeader({ t: 'hello', from: this.crew.selfId, profile: this.profile });
    }
    this.emit();
  }

  private stopNet(): void {
    this.stopped = true;
    if (this.heartbeat !== null) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
    if (this.joinTimer !== null) {
      clearTimeout(this.joinTimer);
      this.joinTimer = null;
    }
    try {
      this.channel?.close();
    } catch {
      // ignorieren
    }
    this.channel = null;
    for (const conn of this.memberConns.values()) {
      try {
        conn.close();
      } catch {
        // ignorieren
      }
    }
    this.memberConns.clear();
    try {
      this.leaderConn?.close();
    } catch {
      // ignorieren
    }
    this.leaderConn = null;
    try {
      this.peer?.destroy();
    } catch {
      // ignorieren
    }
    this.peer = null;
  }

  private openChannel(): void {
    if (!this.crew) return;
    try {
      if (typeof BroadcastChannel === 'undefined') return;
      const channel = new BroadcastChannel(crewChannelName(this.crew.code));
      channel.onmessage = (event: MessageEvent<CrewNetMessage>) => this.handleMessage(event.data, 'local');
      this.channel = channel;
    } catch {
      this.channel = null;
    }
  }

  private openPeer(): void {
    if (!this.crew) return;
    try {
      if (this.isLeader) {
        const peer = new Peer(crewPeerIdForCode(this.crew.code));
        this.peer = peer;
        peer.on('open', () => {
          if (this.isLeader && this.crew) this.broadcastRoster();
        });
        peer.on('connection', (conn: DataConnection) => {
          this.memberConns.set(conn.peer, conn);
          conn.on('data', (data) => this.handleMessage(data, 'p2p'));
          conn.on('close', () => {
            this.memberConns.delete(conn.peer);
            this.removeMember(conn.peer);
          });
          conn.on('error', () => {
            this.memberConns.delete(conn.peer);
          });
        });
        peer.on('error', () => {
          // PeerJS nicht erreichbar: lokaler Weg (BroadcastChannel) bleibt nutzbar.
          if (this.connection === 'connecting' && !this.channel) {
            this.connection = 'offline';
            this.error = CREW_CONNECT_ERROR;
            this.emit();
          }
        });
      } else {
        const peer = new Peer();
        this.peer = peer;
        peer.on('open', () => {
          if (!this.crew || this.isLeader) return;
          const conn = peer.connect(crewPeerIdForCode(this.crew.code), {
            reliable: true,
            metadata: { from: this.crew.selfId },
          });
          this.leaderConn = conn;
          conn.on('open', () => {
            if (!this.crew) return;
            this.sendToLeader({ t: 'hello', from: this.crew.selfId, profile: this.profile });
          });
          conn.on('data', (data) => this.handleMessage(data, 'p2p'));
          conn.on('close', () => {
            this.leaderConn = null;
          });
          conn.on('error', () => {
            this.leaderConn = null;
          });
        });
        peer.on('error', () => {
          // Fehler wird über den Timeout als klare Meldung angezeigt (lokaler Weg läuft weiter).
          if (this.lastRosterAt === 0 && !this.stopped) {
            this.connection = this.connection === 'local' ? 'local' : 'offline';
            if (this.connection === 'offline') {
              this.error = CREW_CONNECT_ERROR;
              this.emit();
            }
          }
        });
      }
    } catch {
      this.peer = null;
    }
  }

  private handleMessage(raw: unknown, via: 'local' | 'p2p'): void {
    if (!this.crew || this.stopped) return;
    if (!raw || typeof raw !== 'object') return;
    const message = raw as CrewNetMessage;
    if (typeof message.from !== 'string' || !message.from) return;
    if (message.from === this.crew.selfId) return;
    const now = this.now();

    if (this.isLeader) {
      if (message.t === 'hello' || message.t === 'ping') {
        if (!message.profile) return;
        const clean = sanitizePlayerProfile(message.profile, 'Spieler');
        const existing = this.crew.members.find((m) => m.id === message.from);
        const member = makeCrewMember(message.from, clean, now, existing?.color ?? crewColorForSlot(this.crew.members.length));
        const next = upsertCrewMember(
          this.crew,
          existing ? { ...member, color: existing.color, joinedAt: existing.joinedAt } : member,
          now,
        );
        this.crew = next;
        saveCrew(defaultCrewStorage(), this.crew);
        this.broadcastRoster(via === 'local' ? 'local' : 'all');
        this.emit();
        return;
      }
      if (message.t === 'bye') {
        this.removeMember(message.from);
        return;
      }
      return;
    }

    // Mitglied: nur die Mitgliederliste des Leiters zählt.
    if (message.t === 'roster' && Array.isArray(message.members)) {
      if (this.crew.leaderId && message.from !== this.crew.leaderId) return;
      const leaderChanged = !this.crew.leaderId;
      const members: CrewMember[] = [];
      for (const item of message.members) {
        if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue;
        const clean = sanitizePlayerProfile({
          name: item.name,
          look: item.look,
          favCar: item.favCar,
          bio: item.bio,
        });
        members.push({
          id: item.id,
          name: clean.name,
          color: typeof item.color === 'number' ? item.color : crewColorForSlot(members.length),
          look: clean.look,
          favCar: clean.favCar,
          bio: clean.bio,
          joinedAt: typeof item.joinedAt === 'number' ? item.joinedAt : 0,
          lastSeen: typeof item.lastSeen === 'number' ? item.lastSeen : now,
        });
      }
      const selfId = this.crew.selfId;
      const selfEntry = members.find((m) => m.id === selfId);
      const localSelf = makeCrewMember(selfId, this.profile, now, selfEntry?.color ?? crewColorForSlot(0));
      let next: CrewSave = {
        ...this.crew,
        leaderId: message.from,
        members: members.filter((m) => m.id !== selfId),
      };
      next = upsertCrewMember(next, selfEntry ? { ...localSelf, color: selfEntry.color, joinedAt: selfEntry.joinedAt } : localSelf, now);
      // Leader-Eintrag bekommt den aktuellen Zeitstempel, andere bleiben wie vom Leiter geliefert.
      next = { ...next, members: next.members.map((m) => (m.id === selfId ? { ...m, lastSeen: now } : m)) };
      this.crew = next;
      this.lastRosterAt = now;
      this.connection = via === 'local' || this.connection === 'local' ? 'local' : 'p2p';
      this.error = '';
      if (leaderChanged || this.lastRosterAt > 0) saveCrew(defaultCrewStorage(), this.crew);
      this.emit();
    }
  }

  private removeMember(id: string): void {
    if (!this.crew) return;
    const before = this.crew.members.length;
    const next = removeCrewMember(this.crew, id);
    if (next.members.length === before) return;
    this.crew = { ...next, members: next.members };
    saveCrew(defaultCrewStorage(), this.crew);
    this.broadcastRoster();
    this.emit();
  }

  private tick(): void {
    if (!this.crew || this.stopped) return;
    const now = this.now();
    if (this.isLeader) {
      // Eigene Präsenz auffrischen; abgelaufene Mitglieder bleiben als offline sichtbar.
      this.crew = touchCrewMember(this.crew, this.crew.selfId, now);
      this.broadcastRoster();
      this.emit();
      return;
    }
    const lost = this.lastRosterAt > 0 && now - this.lastRosterAt > CREW_OFFLINE_MS;
    if (lost) {
      this.connection = 'offline';
      this.error = CREW_CONNECT_ERROR;
    } else if (this.lastRosterAt > 0) {
      this.connection = this.connection === 'local' ? 'local' : 'p2p';
      this.error = '';
    }
    this.sendToLeader({ t: 'ping', from: this.crew.selfId, profile: this.profile });
    this.postLocal({ t: 'ping', from: this.crew.selfId, profile: this.profile });
    this.emit();
  }

  private broadcastRoster(target: 'all' | 'local' = 'all'): void {
    if (!this.crew || !this.isLeader) return;
    const message: CrewNetMessage = { t: 'roster', from: this.crew.selfId, members: this.crew.members };
    if (target === 'all' || target === 'local') this.postLocal(message);
    if (target === 'all') {
      for (const conn of this.memberConns.values()) {
        try {
          if (conn.open) conn.send(message);
        } catch {
          // ignorieren
        }
      }
    }
  }

  private sendToLeader(message: CrewNetMessage): void {
    try {
      if (this.leaderConn?.open) this.leaderConn.send(message);
    } catch {
      // ignorieren
    }
  }

  private postLocal(message: CrewNetMessage): void {
    try {
      this.channel?.postMessage(message);
    } catch {
      // ignorieren
    }
  }

  private emit(): void {
    this.onChange(this.getCrew());
  }
}
