import assert from 'node:assert/strict';
import test from 'node:test';
import { CHEAT_DEFS } from '../fun/cheatCodes';
import { KIEZPAKETE } from '../gameplay/extrasData';
import { validateNpcDialogue } from './dialogueState';
import { NPCS, NPCS_BY_ID, getNpcById, isKnownNpcId, isNpcEvening } from './npcData';

test('Neon Bay hat 18 verschiedene Fußgänger-NPCs (15 alt + 3 neu)', () => {
  assert.ok(NPCS.length >= 10 && NPCS.length <= 20, `Anzahl ${NPCS.length}`);
  assert.equal(NPCS.length, 18);
  assert.equal(new Set(NPCS.map((npc) => npc.id)).size, NPCS.length, 'IDs doppelt');
  assert.equal(new Set(NPCS.map((npc) => npc.name)).size, NPCS.length, 'Namen doppelt');
  assert.equal(new Set(NPCS.map((npc) => npc.role)).size, NPCS.length, 'Berufe doppelt');
  for (const npc of NPCS) {
    assert.ok(npc.name.length >= 3, `${npc.id}: Name fehlt`);
    assert.ok(npc.role.length >= 3, `${npc.id}: Beruf fehlt`);
    assert.ok(npc.bio.length >= 10, `${npc.id}: Beschreibung fehlt`);
    assert.ok(npc.model >= 0 && npc.model <= 3, `${npc.id}: Modell ungültig`);
    assert.ok(npc.height >= 1.5 && npc.height <= 2.0, `${npc.id}: Größe unplausibel`);
    assert.ok(['walk', 'crossing', 'group', 'idle'].includes(npc.mode), `${npc.id}: Modus ungültig`);
    assert.ok(['none', 'cap', 'beanie', 'backpack', 'bag'].includes(npc.accessory), `${npc.id}: Accessoire ungültig`);
    assert.ok(npc.speed >= 1.0 && npc.speed <= 2.0, `${npc.id}: Tempo unplausibel`);
    assert.ok(npc.block[0] >= 0 && npc.block[0] <= 19 && npc.block[1] >= 0 && npc.block[1] <= 19, `${npc.id}: Block außerhalb`);
    // Neue Figuren stehen in den Außenbezirken, alte bleiben in der Innenstadt.
    if (['frieda', 'hendrik', 'vince'].includes(npc.id)) {
      assert.ok(npc.block[0] < 3 || npc.block[0] > 16 || npc.block[1] < 3, `${npc.id}: nicht im Außenbezirk`);
    } else {
      assert.ok(npc.block[0] >= 3 && npc.block[0] <= 16 && npc.block[1] >= 3 && npc.block[1] <= 16, `${npc.id}: Block außerhalb`);
    }
  }
  assert.equal(getNpcById('rico')?.name, 'Rico Santos');
  assert.equal(NPCS_BY_ID['lena']?.name, 'Lena Kowalski');
  assert.equal(getNpcById('gibt-es-nicht'), null);
  assert.equal(isKnownNpcId('rico'), true);
  assert.equal(isKnownNpcId('unbekannt'), false);
});

test('Jeder NPC hat gültige Sätze und 2 bis 3 Antworten, alle Knoten erreichbar', () => {
  for (const npc of NPCS) {
    const errors = validateNpcDialogue(npc);
    assert.deepEqual(errors, [], errors.join('; '));
    const nodes = npc.dialogue.nodes;
    assert.ok(nodes.start, `${npc.id}: start fehlt`);
    // Jeder NPC deckt Small Talk, persönliche Geschichte, Gerücht und Ort/Tipp ab.
    for (const key of ['start', 'story', 'rumor', 'hint']) {
      assert.ok(nodes[key], `${npc.id}: Knoten "${key}" fehlt`);
    }
    for (const node of Object.values(nodes)) {
      assert.ok(node.options.length >= 2 && node.options.length <= 3);
    }
  }
});

test('Geschenke: wenige NPCs geben Tipp, Geheimcode, Aufgabe, Rabatt oder Paket-Tipp', () => {
  const withGift = NPCS.filter((npc) => npc.gift);
  assert.ok(withGift.length >= 3 && withGift.length <= 7, `Geschenk-NPCs: ${withGift.length}`);
  const kinds = new Set(withGift.map((npc) => npc.gift!.kind));
  for (const kind of ['code', 'quest', 'discount', 'package']) {
    assert.ok(kinds.has(kind as never), `Geschenk-Art ${kind} fehlt`);
  }
  for (const npc of withGift) {
    const gift = npc.gift!;
    assert.ok(gift.title.length > 3, `${npc.id}: Geschenk-Titel fehlt`);
    assert.ok(gift.detail.length > 10, `${npc.id}: Geschenk-Text fehlt`);
    assert.ok(npc.dialogue.nodes.gift, `${npc.id}: Knoten gift fehlt`);
    if (gift.kind === 'code') {
      assert.ok(gift.code, `${npc.id}: Code fehlt`);
      assert.ok(CHEAT_DEFS.some((def) => def.code === gift.code), `${npc.id}: unbekannter Code ${gift.code}`);
    }
    if (gift.kind === 'package') {
      assert.ok(gift.paketId, `${npc.id}: Paket-ID fehlt`);
      assert.ok(KIEZPAKETE.some((p) => p.id === gift.paketId), `${npc.id}: unbekanntes Paket ${gift.paketId}`);
    }
  }
});

test('Gruppen und Kiez-Läufer sind vorhanden, abends ab 18 Uhr', () => {
  const groups = new Set(NPCS.filter((npc) => npc.group).map((npc) => npc.group));
  assert.ok(groups.size >= 1, 'keine Gruppen');
  const groupMembers = NPCS.filter((npc) => npc.group);
  assert.ok(groupMembers.length >= 2, 'zu wenige Gruppenmitglieder');
  const evening = NPCS.filter((npc) => npc.eveningTarget === 'kiez');
  assert.ok(evening.length >= 3, 'zu wenige Kiez-Läufer');
  const lights = NPCS.filter((npc) => npc.waitsAtLights || npc.mode === 'crossing');
  assert.ok(lights.length >= 1, 'niemand wartet an Ampeln');
  assert.equal(isNpcEvening(17.9), false);
  assert.equal(isNpcEvening(18), true);
  assert.equal(isNpcEvening(22.5), true);
  assert.equal(isNpcEvening(3), true);
  assert.equal(isNpcEvening(12), false);
  assert.equal(isNpcEvening(Number.NaN), false);
});
