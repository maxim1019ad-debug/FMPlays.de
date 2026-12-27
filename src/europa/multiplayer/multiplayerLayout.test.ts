import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function read(relative: string): string {
  return readFileSync(new URL(relative, import.meta.url), 'utf8');
}

test('360-px-Layout: Mehrspieler-Panel und Status nutzen schmale, umbrechende und tippbare Elemente', () => {
  const panel = read('./MultiplayerPanel.tsx');
  const status = read('./MultiplayerStatus.tsx');
  // Panel passt sich der Breite an, kein fester Breitenwert über 360 px.
  assert.ok(panel.includes('w-full max-w-md'));
  assert.ok(panel.includes('flex-wrap'));
  assert.ok(panel.includes('flex-col gap-2 sm:flex-row'));
  assert.ok(panel.includes('min-h-[48px]'));
  assert.ok(panel.includes('break-words'));
  // Statusbalken bleibt innerhalb des Bildschirms und kürzt Text.
  assert.ok(status.includes('max-w-[calc(100%-1rem)]'));
  assert.ok(status.includes('truncate'));
  // Keine festen Breiten größer als 360 px (z. B. w-[400px]).
  for (const source of [panel, status]) {
    const fixed = [...source.matchAll(/\bw-\[(\d+)px\]/g)].map((m) => Number(m[1]));
    assert.ok(fixed.every((px) => px <= 360), `feste Breite > 360 px: ${fixed.join(', ')}`);
  }
});

test('Startmenü hat Mehrspieler-Knopf und zeigt Version v0.8 / V2.5', () => {
  const menu = read('../hud/GameMenu.tsx');
  assert.ok(menu.includes('europa-multiplayer-btn'));
  assert.ok(menu.includes('onOpenMultiplayer'));
  const constants = read('../shared/constants.ts');
  assert.ok(constants.includes("EUROPA_VERSION = 'v0.8'"));
  const portal = read('../../utils/portalLogic.ts');
  assert.ok(portal.includes("PORTAL_VERSION = 'V2.5'"));
});

test('SQL-Anleitung für Max enthält denselben vollständigen Block', () => {
  const doc = readFileSync(new URL('../../../docs/europa-multiplayer-sql.md', import.meta.url), 'utf8');
  for (const needle of [
    'create table if not exists public.europa_rooms',
    'create table if not exists public.europa_players',
    'enable row level security',
    'supabase_realtime add table public.europa_rooms',
    'supabase_realtime add table public.europa_players',
  ]) {
    assert.ok(doc.includes(needle), `Doku fehlt: ${needle}`);
  }
});
