import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chooseDialogueOption,
  currentDialogueGift,
  currentDialogueNode,
  endDialogue,
  startDialogue,
} from './dialogueState';
import { NPCS, getNpcById } from './npcData';

test('Gespräch startet beim Startknoten und zeigt Satz plus Antworten', () => {
  const npc = getNpcById('rico')!;
  const session = startDialogue(npc);
  assert.equal(session.npcId, 'rico');
  assert.equal(session.nodeId, npc.dialogue.start);
  assert.deepEqual(session.visited, [npc.dialogue.start]);
  assert.equal(session.ended, false);
  const node = currentDialogueNode(npc, session);
  assert.ok(node);
  assert.ok(node.options.length >= 2 && node.options.length <= 3);
});

test('Antwort wechselt den Knoten und merkt sich besuchte Sätze', () => {
  const npc = getNpcById('lena')!;
  let session = startDialogue(npc);
  const hintIndex = npc.dialogue.nodes.start!.options.findIndex((o) => o.next === 'hint');
  session = chooseDialogueOption(npc, session, hintIndex);
  assert.equal(session.nodeId, 'hint');
  assert.ok(session.visited.includes('hint'));
  assert.equal(session.gifts.length, 0);
  // Weiter zum Geschenk-Knoten.
  const giftIndex = npc.dialogue.nodes.hint!.options.findIndex((o) => o.next === 'gift');
  session = chooseDialogueOption(npc, session, giftIndex);
  assert.equal(session.nodeId, 'gift');
  assert.deepEqual(session.gifts, ['gift']);
  assert.equal(currentDialogueGift(npc, session)?.code, 'GELD');
});

test('Ungültige Antworten ändern nichts', () => {
  const npc = getNpcById('mara')!;
  const session = startDialogue(npc);
  assert.equal(chooseDialogueOption(npc, session, -1), session);
  assert.equal(chooseDialogueOption(npc, session, 99), session);
  const other = getNpcById('bo')!;
  assert.equal(chooseDialogueOption(other, session, 0), session);
});

test('Beenden setzt ended und friert den Zustand ein', () => {
  const npc = getNpcById('kai')!;
  let session = startDialogue(npc);
  session = endDialogue(session);
  assert.equal(session.ended, true);
  assert.equal(chooseDialogueOption(npc, session, 0), session);
  assert.equal(endDialogue(session), session);
  assert.equal(currentDialogueGift(npc, session), null);
});

test('Jeder NPC lässt sich einmal komplett durchklicken (jede Antwort-Option)', () => {
  for (const npc of NPCS) {
    for (let i = 0; i < npc.dialogue.nodes.start!.options.length; i += 1) {
      let session = startDialogue(npc);
      session = chooseDialogueOption(npc, session, i);
      assert.notEqual(session.nodeId, npc.dialogue.start);
      // Erste Option des neuen Knotens führt zu einem gültigen Knoten.
      const node = currentDialogueNode(npc, session);
      assert.ok(node && node.options.length >= 2, `${npc.id}: Folgeknoten fehlt`);
      const next = chooseDialogueOption(npc, session, 0);
      assert.ok(npc.dialogue.nodes[next.nodeId], `${npc.id}: ungültiger Folgeknoten`);
    }
  }
});
