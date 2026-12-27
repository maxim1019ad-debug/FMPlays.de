import type * as THREE from 'three';
import type { EuropaModule, EuropaModuleContext, StrategyCountryState } from '../shared/types.ts';
import type { EuropeGrid } from '../world/grid.ts';
import { buildAdjacency, type ActionOutcome, type AdjacencyMap, type StrategyState } from '../strategy/strategyState.ts';
import type { StrategyMultiplayerBridge } from '../strategy/strategyMode.ts';
import {
  applyMultiplayerAction,
  createMultiplayerStrategy,
  ownerHex,
  ownerLabel,
  syncPlayersInStrategy,
  tickMultiplayer,
  type MpAction,
  type MpPlayerSeed,
} from './mpStrategy.ts';
import { PLAYER_POSITION_STALE_MS } from './roomLogic.ts';
import { createRemoteFigure, type RemoteFigure } from './remoteFigures.ts';
import type { RoomSession } from './roomService.ts';

/**
 * Baustein F (v0.7): Multiplayer als EuropaModule.
 * - zeigt fremde Spieler als Figuren mit Namen über dem Kopf (Lauf-Modus)
 * - gleicht die eigene Position regelmäßig ab
 * - hostet den gemeinsamen Strategie-Stand: Aktionen gehen an den Host,
 *   der Host rechnet mit den bestehenden Kampfregeln und sendet den Stand zurück.
 */

export interface MultiplayerModule extends EuropaModule {
  readonly id: 'multiplayer';
  readonly bridge: StrategyMultiplayerBridge;
  /** Letzte Meldung (z. B. Fehler bei einer Aktion). */
  getNotice(): string | null;
  clearNotice(): void;
}

interface WireStrategyState {
  countries: Record<string, StrategyCountryState>;
  elapsedSec: number;
  durationSec: number;
  goalCountries: number;
  status: StrategyState['status'];
  reinforceTimer: number;
  events: StrategyState['events'];
}

function serializeStrategy(state: StrategyState): WireStrategyState {
  return {
    countries: state.countries,
    elapsedSec: state.elapsedSec,
    durationSec: state.durationSec,
    goalCountries: state.goalCountries,
    status: state.status,
    reinforceTimer: state.reinforceTimer,
    events: state.events.slice(-6),
  };
}

function parseStrategy(raw: unknown): StrategyState | null {
  if (!raw || typeof raw !== 'object') return null;
  const wire = raw as Partial<WireStrategyState>;
  if (!wire.countries || typeof wire.countries !== 'object') return null;
  const aiTimers: Record<string, number> = {};
  for (const code of Object.keys(wire.countries)) aiTimers[code] = 0;
  return {
    countries: wire.countries as Record<string, StrategyCountryState>,
    elapsedSec: typeof wire.elapsedSec === 'number' ? wire.elapsedSec : 0,
    durationSec: typeof wire.durationSec === 'number' ? wire.durationSec : 600,
    goalCountries: typeof wire.goalCountries === 'number' ? wire.goalCountries : 35,
    status: wire.status === 'victory' || wire.status === 'defeat' ? wire.status : 'running',
    reinforceTimer: typeof wire.reinforceTimer === 'number' ? wire.reinforceTimer : 6,
    aiTimers,
    events: Array.isArray(wire.events) ? wire.events.slice(-6) : [],
  };
}

export function createMultiplayerModule(options: { session: RoomSession }): MultiplayerModule {
  const { session } = options;

  let initialized = false;
  let disposed = false;
  let grid: EuropeGrid | null = null;
  let scene: THREE.Scene | null = null;
  let adjacency: AdjacencyMap = {};
  let strategy: StrategyState | null = null;
  let notice: string | null = null;

  const figures = new Map<string, RemoteFigure>();
  const figureTargets = new Map<string, { x: number; y: number; z: number; yaw: number; moving: boolean; sprint: boolean }>();
  let lastPosSent = 0;
  let lastStateSent = 0;
  let strategyDirty = false;
  let hostActive = false;
  let lastMemberKey = '';
  const changeListeners = new Set<() => void>();

  function changed(): void {
    for (const listener of changeListeners) listener();
  }

  function snapshotMembers(): MpPlayerSeed[] {
    return session
      .getSnapshot()
      .members.map((member) => ({ id: member.id, name: member.name, color: member.color, slot: member.slot }));
  }

  function labels(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const member of session.getSnapshot().members) out[member.id] = member.name;
    return out;
  }

  function colors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const member of session.getSnapshot().members) out[member.id] = member.color;
    return out;
  }

  function broadcastState(): void {
    if (!strategy) return;
    session.broadcast('state', serializeStrategy(strategy));
    lastStateSent = performance.now();
    strategyDirty = false;
  }

  function syncHostStrategy(force = false): void {
    if (!grid || disposed) return;
    const snap = session.getSnapshot();
    if (!snap.code) {
      strategy = null;
      hostActive = false;
      changed();
      return;
    }
    const players = snapshotMembers();
    if (!snap.isHost) {
      if (hostActive) {
        // Host-Wechsel: Stand bleibt erhalten, Aktionen laufen nicht mehr hier.
        hostActive = false;
        changed();
      }
      return;
    }
    let touched = false;
    if (!strategy) {
      strategy = createMultiplayerStrategy(grid, players);
      touched = true;
    } else if (syncPlayersInStrategy(strategy, grid, players)) {
      touched = true;
    }
    if (touched || force || !hostActive) {
      hostActive = true;
      strategyDirty = true;
      broadcastState();
      changed();
    }
  }

  const bridge: StrategyMultiplayerBridge = {
    getLocalOwner: () => session.selfId,
    getState: () => strategy,
    ownerName: (owner) => {
      if (!grid) return owner;
      return ownerLabel(owner, grid, labels());
    },
    ownerColor: (owner) => {
      if (!grid) return '#38bdf8';
      return ownerHex(owner, grid, colors());
    },
    submit: (kind, source, target, amount): ActionOutcome => {
      const snap = session.getSnapshot();
      if (!snap.code) return { ok: false, message: 'Du bist in keinem Raum.' };
      if (!strategy) return { ok: false, message: 'Strategie-Stand wird noch geladen.' };
      const src = strategy.countries[source];
      if (!src || src.owner !== session.selfId) {
        return { ok: false, message: 'Dieses Land gehört dir nicht.' };
      }
      if (kind === 'move') {
        if (src.troops < Math.max(1, Math.floor(amount ?? 1))) {
          return { ok: false, message: 'Nicht genug Truppen in diesem Land.' };
        }
      }
      const action: MpAction = { kind, source, target, amount };
      if (snap.isHost) {
        if (!grid) return { ok: false, message: 'Karte noch nicht bereit.' };
        const outcome = applyMultiplayerAction(strategy, session.selfId, action, adjacency, grid, labels());
        if (outcome.ok) {
          strategyDirty = true;
          broadcastState();
          changed();
        } else {
          notice = outcome.message;
        }
        return outcome;
      }
      session.broadcast('action', { to: snap.hostId, action });
      return { ok: true, message: '' };
    },
    onChange: (listener) => {
      changeListeners.add(listener);
      return () => {
        changeListeners.delete(listener);
      };
    },
  };

  function onPresence(): void {
    if (!grid) return;
    const snap = session.getSnapshot();
    const key = `${snap.code ?? ''}|${snap.members.map((m) => `${m.id}:${m.slot}:${m.name}:${m.color}`).join(',')}`;
    if (key !== lastMemberKey) {
      lastMemberKey = key;
      syncHostStrategy(false);
      if (strategy && snap.isHost) strategyDirty = true;
    }
    if (snap.isHost && lastMemberKey && !hostActive) syncHostStrategy(true);
    // Figuren von Mitgliedern entfernen, die weg sind.
    const present = new Set(snap.members.map((member) => member.id));
    for (const [id, fig] of [...figures.entries()]) {
      const member = snap.members.find((m) => m.id === id);
      if (!present.has(id)) {
        fig.dispose();
        fig.group.removeFromParent();
        figures.delete(id);
        figureTargets.delete(id);
      } else if (member && id !== session.selfId) {
        fig.setName(member.name, member.color);
      }
    }
  }

  const unsubs: Array<() => void> = [];
  unsubs.push(session.onMessage('presence', () => onPresence()));
  unsubs.push(session.onMessage('state', (payload, from) => {
    if (disposed) return;
    const snap = session.getSnapshot();
    // Nur der aktuelle Host darf den Stand setzen (Host-Wechsel kurz tolerant).
    if (snap.isHost && from !== snap.hostId) return;
    const next = parseStrategy(payload);
    if (!next) return;
    if (snap.isHost) return; // Host behält seinen Stand
    strategy = next;
    changed();
  }));
  unsubs.push(session.onMessage('action', (payload, from) => {
    if (disposed || !grid) return;
    const snap = session.getSnapshot();
    if (!snap.isHost || !strategy) return;
    const msg = payload as { to?: string; action?: MpAction } | null;
    if (!msg || !msg.action) return;
    if (msg.to && msg.to !== session.selfId) return;
    const player = snap.members.find((member) => member.id === from);
    if (!player) return;
    const outcome = applyMultiplayerAction(strategy, from, msg.action, adjacency, grid, labels());
    if (outcome.ok) {
      strategyDirty = true;
      broadcastState();
      changed();
    } else {
      session.broadcast('notice', { to: from, text: outcome.message });
    }
  }));
  unsubs.push(session.onMessage('notice', (payload) => {
    const msg = payload as { to?: string; text?: string } | null;
    if (!msg || msg.to !== session.selfId || !msg.text) return;
    notice = msg.text;
    changed();
  }));
  unsubs.push(session.onMessage('state-request', () => {
    const snap = session.getSnapshot();
    if (snap.isHost && strategy) broadcastState();
  }));
  unsubs.push(session.onMessage('state-request-client', () => {
    const snap = session.getSnapshot();
    if (!snap.isHost && !strategy) session.broadcast('state-request', {});
  }));

  function initialize(ctx: EuropaModuleContext): boolean {
    if (!ctx.grid || !ctx.scene) return false;
    grid = ctx.grid;
    scene = ctx.scene;
    adjacency = buildAdjacency(grid);
    initialized = true;
    onPresence();
    return true;
  }

  function syncFigures(dt: number): void {
    const now = Date.now();
    const snap = session.getSnapshot();
    const remote = session.getRemotePositions(now);
    const seen = new Set<string>();
    for (const pos of remote) {
      if (pos.id === session.selfId) continue;
      const member = snap.members.find((m) => m.id === pos.id);
      if (snap.code && !member) continue;
      seen.add(pos.id);
      let fig = figures.get(pos.id);
      if (!fig) {
        fig = createRemoteFigure(member?.color ?? '#38bdf8', member?.name ?? 'Spieler');
        figures.set(pos.id, fig);
        scene?.add(fig.group);
        fig.setPosition(pos.x, pos.y, pos.z);
      }
      figureTargets.set(pos.id, { x: pos.x, y: pos.y, z: pos.z, yaw: pos.yaw, moving: pos.moving, sprint: Boolean(pos.sprint) });
    }
    for (const [id, fig] of [...figures.entries()]) {
      if (!seen.has(id)) {
        // Kein Lebenszeichen mehr: Figur verschwindet nach kurzer Zeit.
        if (now - (session.getRemotePositions(now).find((p) => p.id === id)?.seenAt ?? 0) > PLAYER_POSITION_STALE_MS) {
          fig.dispose();
          fig.group.removeFromParent();
          figures.delete(id);
          figureTargets.delete(id);
        }
        continue;
      }
      const target = figureTargets.get(id);
      if (!target) continue;
      const g = fig.group;
      const lerp = Math.min(1, dt * 12);
      g.position.x += (target.x - g.position.x) * lerp;
      g.position.y += (target.y - g.position.y) * lerp;
      g.position.z += (target.z - g.position.z) * lerp;
      const diff = Math.atan2(Math.sin(target.yaw - g.rotation.y), Math.cos(target.yaw - g.rotation.y));
      g.rotation.y += diff * Math.min(1, dt * 10);
      fig.update(dt, target.moving, target.sprint);
    }
  }

  function hideAllFigures(hidden: boolean): void {
    for (const fig of figures.values()) fig.group.visible = !hidden;
  }

  return {
    id: 'multiplayer',
    bridge,
    getNotice: () => notice,
    clearNotice: () => {
      notice = null;
    },
    update: (ctx) => {
      if (disposed) return;
      if (!initialized && !initialize(ctx)) return;
      const snap = session.getSnapshot();
      if (!snap.code) {
        hideAllFigures(true);
        return;
      }
      if (ctx.mode === 'walk') {
        hideAllFigures(false);
        const now = performance.now();
        if (now - lastPosSent >= 140) {
          lastPosSent = now;
          session.sendPosition({
            x: ctx.player.x,
            y: ctx.player.y,
            z: ctx.player.z,
            yaw: ctx.player.yaw,
            moving: ctx.player.moving,
            sprint: Boolean(ctx.input.sprint),
          });
        }
        syncFigures(Math.min(0.1, Math.max(0, ctx.dt)));
      } else {
        hideAllFigures(true);
        if (snap.isHost && strategy && grid) {
          const dt = Math.min(0.1, Math.max(0, ctx.dt));
          const tick = tickMultiplayer(strategy, dt);
          if (tick.reinforced) strategyDirty = true;
          const now = performance.now();
          if (strategyDirty && now - lastStateSent >= 350) broadcastState();
        }
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const unsub of unsubs) unsub();
      unsubs.length = 0;
      for (const fig of figures.values()) {
        fig.dispose();
        fig.group.removeFromParent();
      }
      figures.clear();
      figureTargets.clear();
      changeListeners.clear();
      scene = null;
      grid = null;
      strategy = null;
    },
  };
}
