import assert from 'node:assert/strict';
import test from 'node:test';
import { CHEAT_DEFS } from '../fun/cheatCodes';
import { KIEZPAKETE } from '../gameplay/extrasData';
import { INTERIORS, INTERIOR_BY_ID, type InteriorId } from '../gameplay/interiorData';
import { SAVE_KEY, SaveManager, type StorageLike } from '../save/SaveManager';
import { validateNpcDialogue } from './dialogueState';
import {
  INTERIOR_NPCS,
  INTERIOR_NPC_COUNTER_CLEARANCE,
  INTERIOR_NPC_TALK_RANGE,
  findNearestInteriorNpc,
  getInteriorNpcById,
  getInteriorNpcsFor,
  isKnownInteriorNpcId,
} from './interiorNpcData';
import { NPCS, getNpcById } from './npcData';

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function counterFrontZ(interiorId: InteriorId): number {
  return -INTERIOR_BY_ID[interiorId].depth / 2 + 3.35;
}

test('Fußgänger draußen: 15 alte + 3 neue Figuren, keine ID-Kollision mit innen', () => {
  assert.equal(NPCS.length, 18);
  const outdoorIds = new Set(NPCS.map((npc) => npc.id));
  for (const npc of INTERIOR_NPCS) {
    assert.equal(outdoorIds.has(npc.id), false, `ID doppelt: ${npc.id}`);
    assert.equal(getNpcById(npc.id), null, `Außen-Registry enthält ${npc.id}`);
    assert.equal(isKnownInteriorNpcId(npc.id), true);
  }
  assert.equal(getInteriorNpcById('rico'), null);
  assert.equal(isKnownInteriorNpcId('gibt-es-nicht'), false);
});

test('Jedes der 25 Gebäude (Stadt + 5 Freizeit + Mode/Friseur + 3 Land-Innenräume + Flughafen + Bank) hat 1 bis 3 Innenraum-NPCs', () => {
  assert.equal(INTERIORS.length, 25);
  for (const def of INTERIORS) {
    const npcs = getInteriorNpcsFor(def.id);
    assert.ok(npcs.length >= 1 && npcs.length <= 3, `${def.id}: ${npcs.length} NPCs`);
  }
});

test('Alle Innenraum-NPCs stehen im Raum, frei von Theke, Ausgang und Wänden', () => {
  for (const npc of INTERIOR_NPCS) {
    const room = INTERIOR_BY_ID[npc.interior];
    assert.ok(room, `${npc.id}: unbekanntes Gebäude ${npc.interior}`);
    assert.ok(Math.abs(npc.x) <= room.width / 2 - 0.6, `${npc.id}: x außerhalb des Raums`);
    assert.ok(Math.abs(npc.z) <= room.depth / 2 - 0.6, `${npc.id}: z außerhalb des Raums`);
    assert.ok(Number.isFinite(npc.facing), `${npc.id}: Blickrichtung fehlt`);
    assert.ok(npc.name.length >= 3 && npc.role.length >= 3, `${npc.id}: Name/Beruf fehlt`);
    assert.ok(npc.bio.length >= 10, `${npc.id}: Beschreibung fehlt`);
    assert.ok(npc.height >= 1.5 && npc.height <= 2.0, `${npc.id}: Größe unplausibel`);
    // Theke bleibt frei: NPC steht außerhalb der Theken-Zone und der Sprech-Reichweite von dort.
    const counterDist = Math.hypot(npc.x, npc.z - counterFrontZ(npc.interior));
    assert.ok(
      counterDist > Math.max(INTERIOR_NPC_COUNTER_CLEARANCE, INTERIOR_NPC_TALK_RANGE),
      `${npc.id}: zu nah an der Theke (${counterDist.toFixed(2)} m)`,
    );
    // Nicht direkt im Ausgangsbereich (Startpunkt an der Innentür).
    const spawnZ = room.depth / 2 - 2.4;
    const spawnDist = Math.hypot(npc.x, npc.z - spawnZ);
    assert.ok(spawnDist > 1.7, `${npc.id}: blockiert den Ausgang (${spawnDist.toFixed(2)} m)`);
  }
});

test('Jeder Innenraum-NPC hat gültige Dialoge: mindestens 3 Sätze, 2 bis 3 Antworten, alles erreichbar', () => {
  for (const npc of INTERIOR_NPCS) {
    const errors = validateNpcDialogue(npc);
    assert.deepEqual(errors, [], errors.join('; '));
    const nodes = npc.dialogue.nodes;
    assert.ok(Object.keys(nodes).length >= 4, `${npc.id}: zu wenige Sätze`);
    for (const node of Object.values(nodes)) {
      assert.ok(node.text.trim().length >= 20, `${npc.id}: Satz zu kurz`);
      assert.ok(node.options.length >= 2 && node.options.length <= 3, `${npc.id}: Antworten ${node.options.length}`);
      for (const option of node.options) assert.ok(option.label.trim().length >= 2);
    }
  }
});

test('Inhalte passen zum Ort: Läden, Gerüchte, Missionen, Codes, Aufgaben, Rabatte', () => {
  const allText = INTERIOR_NPCS.map((npc) => Object.values(npc.dialogue.nodes).map((n) => n.text).join(' ')).join(' ');
  for (const keyword of ['Theke', 'Tipp', 'Gerücht', 'Mission', 'Code', 'Aufgabe', 'Rabatt']) {
    assert.ok(allText.includes(keyword), `Thema fehlt: ${keyword}`);
  }
  const gifts = INTERIOR_NPCS.filter((npc) => npc.gift).map((npc) => npc.gift!);
  assert.ok(gifts.length >= 8, `zu wenige Geschenke: ${gifts.length}`);
  const kinds = new Set(gifts.map((gift) => gift.kind));
  for (const kind of ['code', 'quest', 'discount', 'package']) {
    assert.ok(kinds.has(kind as never), `Geschenk-Art fehlt: ${kind}`);
  }
  for (const npc of INTERIOR_NPCS) {
    if (!npc.gift) continue;
    assert.ok(npc.dialogue.nodes.gift, `${npc.id}: Knoten gift fehlt`);
    assert.ok(npc.gift.title.length > 3 && npc.gift.detail.length > 10, `${npc.id}: Geschenk-Text fehlt`);
    if (npc.gift.kind === 'code') {
      assert.ok(CHEAT_DEFS.some((def) => def.code === npc.gift!.code), `${npc.id}: unbekannter Code`);
    }
    if (npc.gift.kind === 'package') {
      assert.ok(KIEZPAKETE.some((p) => p.id === npc.gift!.paketId), `${npc.id}: unbekanntes Paket`);
    }
  }
});

test('Herr Brandt im Autohaus ist ein echter Dialogpartner mit Bezug auf Kaufen/Verkaufen an der Theke', () => {
  const brandt = getInteriorNpcById('in-auto-brandt');
  assert.ok(brandt, 'Herr Brandt fehlt');
  assert.equal(brandt.interior, 'autohaus');
  assert.equal(brandt.name, 'Herr Brandt');
  const text = Object.values(brandt.dialogue.nodes).map((n) => n.text).join(' ');
  assert.match(text, /Theke/i);
  assert.match(text, /kauf/i);
  assert.match(text, /verkauf/i);
  assert.match(text, /60 %/);
  assert.ok(brandt.dialogue.nodes.start && brandt.dialogue.nodes.story && brandt.dialogue.nodes.hint);
  // Weitere Personen im Autohaus (Verkäufer, Interessentin).
  assert.ok(getInteriorNpcsFor('autohaus').length >= 2);
});

test('Nähe-Erkennung funktioniert pro Raum und ignoriert andere Gebäude', () => {
  for (const npc of INTERIOR_NPCS) {
    const near = findNearestInteriorNpc(npc.interior, npc.x + 0.5, npc.z, INTERIOR_NPC_TALK_RANGE);
    assert.ok(near, `${npc.id}: nicht gefunden`);
    assert.ok(near!.dist <= INTERIOR_NPC_TALK_RANGE);
    assert.equal(near!.npc.interior, npc.interior);
  }
  assert.equal(findNearestInteriorNpc('cafe', 500, 500, 3), null);
  // Ein Café-NPC wird nicht im Späti gefunden, auch wenn die Koordinaten passen.
  const cafeNpc = getInteriorNpcsFor('cafe')[0]!;
  assert.equal(findNearestInteriorNpc('shop247', cafeNpc.x, cafeNpc.z, 0.5), null);
});

test('Speichern: Innenraum-NPCs bleiben im npcs-Format (met/completed/gifts) unter nebelhafen.save.v1 erhalten', () => {
  const storage = new MemoryStorage();
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  assert.equal(save.markNpcMet('in-auto-brandt'), true);
  assert.equal(save.markNpcMet('in-auto-brandt'), false);
  assert.equal(save.markNpcCompleted('in-auto-brandt'), true);
  assert.equal(save.markNpcGift('in-auto-brandt'), true);
  assert.equal(save.hasNpcGift('in-auto-brandt'), true);
  assert.equal(save.markNpcMet('in-cafe-frieda'), true);
  assert.equal(save.markNpcMet('in-unbekannt'), false);
  assert.equal(save.save('manual'), true);

  const raw = JSON.parse(storage.getItem(SAVE_KEY)!) as { version?: number; npcs?: unknown };
  assert.equal(raw.version, 3);
  assert.deepEqual(raw.npcs, {
    met: ['in-auto-brandt', 'in-cafe-frieda'],
    completed: ['in-auto-brandt'],
    gifts: ['in-auto-brandt'],
  });

  const again = new SaveManager({ storage, now: () => 2000, browserTimer: false });
  assert.equal(again.status, 'ok');
  assert.deepEqual(again.state.npcs.met, ['in-auto-brandt', 'in-cafe-frieda']);
  assert.equal(again.hasNpcGift('in-auto-brandt'), true);
});

test('Alter Spielstand (nebelhafen.save.v1, Version 1) lädt weiter und behält Außen-NPCs', () => {
  const oldSave = {
    version: 1,
    savedAt: 500,
    player: { x: 12, z: -34, heading: 0.5, health: 80, armor: 10, cash: 777, stamina: 90 },
    npcs: { met: ['rico', 'in-auto-brandt', 'quatsch'], completed: ['rico'], gifts: ['lena'] },
  };
  const storage = new MemoryStorage();
  storage.setItem(SAVE_KEY, JSON.stringify(oldSave));
  const save = new SaveManager({ storage, now: () => 1000, browserTimer: false });
  assert.equal(save.status, 'ok');
  assert.equal(save.state.player.cash, 777);
  assert.deepEqual(save.state.npcs.met, ['rico', 'in-auto-brandt']);
  assert.deepEqual(save.state.npcs.completed, ['rico']);
  assert.deepEqual(save.state.npcs.gifts, ['lena']);
  assert.equal(isKnownInteriorNpcId('in-auto-brandt'), true);
});
