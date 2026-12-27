import type * as THREE from 'three';
import type { EuropaModule, EuropaModuleContext } from '../shared/types.ts';
import type { EuropeGrid } from '../world/grid.ts';
import {
  buildClaims,
  claimsSignature,
  type ClaimsSourceCountry,
  type MpClaims,
} from './mpSync.ts';
import { PLAYER_POSITION_STALE_MS } from './roomLogic.ts';
import { createRemoteFigure, type RemoteFigure } from './remoteFigures.ts';
import type { RoomSession } from './roomService.ts';

/**
 * Baustein F (v0.8): Multiplayer als EuropaModule.
 * - zeigt fremde Spieler in der Lauf-Sicht als Figuren mit Namen
 * - sendet die eigene Position und Blickrichtung über Supabase Realtime
 * - sendet Besitz und Bunker (nur die eigenen Länder) für alle im Raum
 * - Verbindungsabbruch: Figur verschwindet, Raum bleibt offen
 */

export interface MultiplayerModule extends EuropaModule {
  readonly id: 'multiplayer';
}

const POSITION_INTERVAL_MS = 140;
const CLAIMS_INTERVAL_MS = 500;

export function createMultiplayerModule(options: {
  session: RoomSession;
  getCountryViews: () => Record<string, ClaimsSourceCountry> | null;
}): MultiplayerModule {
  const { session, getCountryViews } = options;

  let initialized = false;
  let disposed = false;
  let grid: EuropeGrid | null = null;
  let scene: THREE.Scene | null = null;

  const figures = new Map<string, RemoteFigure>();
  const figureTargets = new Map<string, { x: number; y: number; z: number; yaw: number; moving: boolean; sprint: boolean }>();
  let lastPosSent = 0;
  let lastClaimsSent = 0;
  let lastClaimsKey = '';
  let lastMemberKey = '';

  function colors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const member of session.getSnapshot().members) out[member.id] = member.color;
    return out;
  }

  function removeFigure(id: string): void {
    const fig = figures.get(id);
    if (!fig) return;
    fig.dispose();
    fig.group.removeFromParent();
    figures.delete(id);
    figureTargets.delete(id);
  }

  function onPresence(): void {
    if (!grid) return;
    const snap = session.getSnapshot();
    const key = `${snap.code ?? ''}|${snap.members.map((m) => `${m.id}:${m.slot}:${m.name}:${m.color}`).join(',')}`;
    if (key !== lastMemberKey) {
      lastMemberKey = key;
      lastClaimsKey = '';
    }
    const present = new Set(snap.members.map((member) => member.id));
    for (const id of [...figures.keys()]) {
      if (!present.has(id) || id === session.selfId) {
        removeFigure(id);
        continue;
      }
      const member = snap.members.find((m) => m.id === id);
      if (member) figures.get(id)?.setName(member.name, member.color);
    }
  }

  const unsubs: Array<() => void> = [];
  unsubs.push(session.onMessage('presence', () => onPresence()));
  unsubs.push(session.onMessage('claims', () => onPresence()));

  function initialize(ctx: EuropaModuleContext): boolean {
    if (!ctx.grid || !ctx.scene) return false;
    grid = ctx.grid;
    scene = ctx.scene;
    initialized = true;
    onPresence();
    return true;
  }

  function publishClaims(now: number): void {
    if (!session.getSnapshot().code) return;
    if (now - lastClaimsSent < CLAIMS_INTERVAL_MS) return;
    lastClaimsSent = now;
    const source = getCountryViews();
    if (!source) return;
    const claims: MpClaims = buildClaims(source, Date.now());
    const key = claimsSignature(claims);
    if (key === lastClaimsKey) return;
    lastClaimsKey = key;
    session.broadcast('claims', claims);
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
        fig = createRemoteFigure(member?.color ?? '#38bdf8', member?.name ?? colorFor(pos.id));
        figures.set(pos.id, fig);
        scene?.add(fig.group);
        fig.setPosition(pos.x, pos.y, pos.z);
      } else if (member) {
        fig.setName(member.name, member.color);
      }
      figureTargets.set(pos.id, { x: pos.x, y: pos.y, z: pos.z, yaw: pos.yaw, moving: pos.moving, sprint: Boolean(pos.sprint) });
    }
    for (const [id, fig] of [...figures.entries()]) {
      if (!seen.has(id)) {
        // Kein frisches Lebenszeichen mehr: Figur verschwindet nach kurzer Zeit.
        const last = session.getRemotePositions(now).find((p) => p.id === id);
        if (!last) removeFigure(id);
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
    // Sicherheitsnetz: Figuren ohne Ziel oder zu alt entfernen.
    for (const id of [...figures.keys()]) {
      if (!seen.has(id)) {
        const pos = session.getRemotePositions(now).find((p) => p.id === id);
        if (!pos || now - pos.seenAt > PLAYER_POSITION_STALE_MS) removeFigure(id);
      }
    }
  }

  function colorFor(playerId: string): string {
    return colors()[playerId] ?? '#38bdf8';
  }

  function hideAllFigures(hidden: boolean): void {
    for (const fig of figures.values()) fig.group.visible = !hidden;
  }

  return {
    id: 'multiplayer',
    update: (ctx) => {
      if (disposed) return;
      if (!initialized && !initialize(ctx)) return;
      const snap = session.getSnapshot();
      if (!snap.code) {
        for (const id of [...figures.keys()]) removeFigure(id);
        lastClaimsKey = '';
        return;
      }
      const now = performance.now();
      if (ctx.mode === 'walk') {
        hideAllFigures(false);
        if (now - lastPosSent >= POSITION_INTERVAL_MS) {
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
      }
      publishClaims(now);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const unsub of unsubs) unsub();
      unsubs.length = 0;
      for (const id of [...figures.keys()]) removeFigure(id);
      figures.clear();
      figureTargets.clear();
      scene = null;
      grid = null;
    },
  };
}
