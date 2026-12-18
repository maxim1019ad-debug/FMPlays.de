import type { NpcDialogueNode, NpcGift, NpcSpeaker } from './npcData';

/**
 * Reiner Dialog-Zustand für NPC-Gespräche (ohne DOM/Three, testbar).
 * Ein Gespräch besteht aus Knoten (Sätze des NPC) mit 2–3 Antwortmöglichkeiten.
 * Der Beenden-Knopf ist in der UI immer verfügbar und setzt `ended`.
 */

export interface DialogueSession {
  npcId: string;
  nodeId: string;
  /** Besuchte Knoten in diesem Gespräch (Reihenfolge des Besuchs). */
  visited: string[];
  /** Knoten, die ein Geschenk auslösen (z. B. Geheimcode, Tipp). */
  gifts: string[];
  ended: boolean;
}

export function startDialogue(npc: NpcSpeaker): DialogueSession {
  const nodeId = npc.dialogue.start;
  const node = npc.dialogue.nodes[nodeId];
  return {
    npcId: npc.id,
    nodeId,
    visited: node ? [nodeId] : [],
    gifts: nodeIsGift(npc, nodeId) ? [nodeId] : [],
    ended: false,
  };
}

/** Ein Knoten gilt als Geschenk-Knoten, wenn der NPC ein Geschenk hat und der Knoten 'gift' heißt. */
export function nodeIsGift(npc: NpcSpeaker, nodeId: string): boolean {
  return npc.gift !== undefined && nodeId === 'gift';
}

export function currentDialogueNode(npc: NpcSpeaker, session: DialogueSession): NpcDialogueNode | null {
  return npc.dialogue.nodes[session.nodeId] ?? null;
}

/** Geschenk des aktuellen Knotens, falls vorhanden. */
export function currentDialogueGift(npc: NpcSpeaker, session: DialogueSession): NpcGift | null {
  if (session.ended) return null;
  return nodeIsGift(npc, session.nodeId) ? npc.gift ?? null : null;
}

/**
 * Wählt eine Antwort (Index 0..2). Ungültige Indizes oder ein beendetes Gespräch
 * ändern nichts und geben dieselbe Sitzung zurück.
 */
export function chooseDialogueOption(npc: NpcSpeaker, session: DialogueSession, optionIndex: number): DialogueSession {
  if (session.ended || session.npcId !== npc.id) return session;
  const node = currentDialogueNode(npc, session);
  if (!node) return session;
  const option = node.options[optionIndex];
  if (!option) return session;
  const nextNode = npc.dialogue.nodes[option.next];
  if (!nextNode) return session;
  const visited = session.visited.includes(option.next) ? session.visited : [...session.visited, option.next];
  const gifts =
    nodeIsGift(npc, option.next) && !session.gifts.includes(option.next)
      ? [...session.gifts, option.next]
      : session.gifts;
  return {
    npcId: session.npcId,
    nodeId: option.next,
    visited,
    gifts,
    ended: false,
  };
}

export function endDialogue(session: DialogueSession): DialogueSession {
  if (session.ended) return session;
  return { ...session, ended: true };
}

/** Prüft die Dialogdaten eines NPCs; gibt eine Liste von Fehlern zurück (leer = gültig). */
export function validateNpcDialogue(npc: NpcSpeaker): string[] {
  const errors: string[] = [];
  const nodes = npc.dialogue.nodes;
  const ids = Object.keys(nodes);
  if (!nodes[npc.dialogue.start]) errors.push(`${npc.id}: Startknoten "${npc.dialogue.start}" fehlt`);
  if (ids.length < 3) errors.push(`${npc.id}: zu wenige Dialogknoten (${ids.length})`);
  for (const id of ids) {
    const node = nodes[id]!;
    if (!node.text || node.text.trim().length < 10) errors.push(`${npc.id}.${id}: Text fehlt oder ist zu kurz`);
    if (node.options.length < 2 || node.options.length > 3) {
      errors.push(`${npc.id}.${id}: braucht 2 bis 3 Antworten (hat ${node.options.length})`);
    }
    for (const option of node.options) {
      if (!option.label || option.label.trim().length < 2) errors.push(`${npc.id}.${id}: Antworttext fehlt`);
      if (!nodes[option.next]) errors.push(`${npc.id}.${id}: Antwort zeigt auf unbekannten Knoten "${option.next}"`);
    }
  }
  // Erreichbarkeit ab Start (Breitensuche).
  const reachable = new Set<string>();
  const queue = [npc.dialogue.start];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (reachable.has(id)) continue;
    const node = nodes[id];
    if (!node) continue;
    reachable.add(id);
    for (const option of node.options) queue.push(option.next);
  }
  for (const id of ids) {
    if (!reachable.has(id)) errors.push(`${npc.id}.${id}: vom Start aus nicht erreichbar`);
  }
  if (npc.gift && !nodes.gift) errors.push(`${npc.id}: Geschenk vorhanden, aber Knoten "gift" fehlt`);
  return errors;
}
