import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NPC_LLM_HISTORY_LIMIT,
  NPC_LLM_TIMEOUT_MS,
  askNpcModel,
  buildNpcMessages,
  buildNpcSystemPrompt,
  fallbackReasonText,
  formatGameClock,
  requestNpcReply,
  sanitizeNpcReply,
  wantedDescription,
  type NpcChatMessage,
  type NpcEngineLike,
  type NpcPromptContext,
} from './llmDialogue';
import { NpcLlmChat } from './NpcLlmChat';
import { WebLlmNpcEngine } from './WebLlmNpcEngine';
import { createDefaultSave, sanitizeSave } from '../save/SaveManager';

const baseCtx: NpcPromptContext = {
  npcName: 'Rico Santos',
  role: 'Pizzabote & Kurierfahrer',
  district: 'Eisenkai',
  bio: 'Fährt seit drei Jahren Kurier in Neon Bay.',
  hours: 20.25,
  wantedLevel: 2,
};

test('Uhrzeit und Fahndung werden lesbar formatiert', () => {
  assert.equal(formatGameClock(20.25), '20:15 Uhr');
  assert.equal(formatGameClock(0), '00:00 Uhr');
  assert.equal(formatGameClock(25.5), '01:30 Uhr');
  assert.equal(wantedDescription(0), 'keine Fahndung');
  assert.equal(wantedDescription(1), 'Fahndung Stufe 1 (1 Stern)');
  assert.equal(wantedDescription(3), 'Fahndung Stufe 3 (3 Sterne)');
});

test('System-Prompt enthält Figur, Ort, Fahndung, Uhrzeit und deutsche Kurz-Regeln', () => {
  const prompt = buildNpcSystemPrompt(baseCtx);
  assert.match(prompt, /Rico Santos/);
  assert.match(prompt, /Pizzabote & Kurierfahrer/);
  assert.match(prompt, /Eisenkai/);
  assert.match(prompt, /Fahndung Stufe 2 \(2 Sterne\)/);
  assert.match(prompt, /20:15 Uhr/);
  assert.match(prompt, /NUR auf Deutsch/);
  assert.match(prompt, /1 bis 2 kurzen/);
  assert.match(prompt, /Keine Aufzählungen, kein Markdown/);
});

test('Nachrichtenliste: System, letzte Runden (begrenzt) und neue Spielerfrage', () => {
  const history: NpcChatMessage[] = [];
  for (let i = 0; i < 10; i += 1) {
    history.push({ role: i % 2 === 0 ? 'user' : 'assistant', content: `turn-${i}` });
  }
  const messages = buildNpcMessages(baseCtx, history, '  Hallo Rico!  ');
  assert.equal(messages[0]?.role, 'system');
  assert.equal(messages[0]?.content, buildNpcSystemPrompt(baseCtx));
  assert.equal(messages.length, 1 + NPC_LLM_HISTORY_LIMIT + 1);
  assert.equal(messages[1]?.content, 'turn-2');
  assert.deepEqual(messages[messages.length - 1], { role: 'user', content: 'Hallo Rico!' });
});

test('Antwort-Bereinigung: Rollen-Präfix, Markdown, Anführungszeichen, Denkblock, Länge', () => {
  assert.equal(sanitizeNpcReply('Rico: "Hallo! **Wie geht es dir?**"'), 'Hallo! Wie geht es dir?');
  assert.equal(sanitizeNpcReply('  <think>plan</think> Klar, los geht’s.  '), 'Klar, los geht’s.');
  assert.equal(sanitizeNpcReply(''), '');
  assert.equal(sanitizeNpcReply(null), '');
  const long = `Satz eins ist lang genug. ${'Wort '.repeat(80)}`;
  const cleaned = sanitizeNpcReply(long);
  assert.ok(cleaned.length <= 220, `zu lang: ${cleaned.length}`);
  assert.ok(cleaned.startsWith('Satz eins ist lang genug.'));
  // Text ohne Satzgrenze wird an der Wortgrenze mit … gekürzt.
  const single = 'a'.repeat(219) + ' bbbb';
  const cut = sanitizeNpcReply(single, 220);
  assert.ok(cut.length <= 221);
  assert.ok(cut.endsWith('…'));
});

test('10 s Standard-Zeitlimit ist konfiguriert', () => {
  assert.equal(NPC_LLM_TIMEOUT_MS, 10000);
});

test('Modellantwort wird übernommen und erweitert den Verlauf', async () => {
  const engine: NpcEngineLike = {
    async ask(messages) {
      const last = messages[messages.length - 1];
      assert.equal(last?.content, 'Wo ist die Kneipe?');
      return 'Kalle: Gleich am Hafenkai, zwei Straßen weiter.';
    },
  };
  const { result, history } = await requestNpcReply({
    engine,
    ctx: baseCtx,
    history: [],
    playerText: 'Wo ist die Kneipe?',
    fallbackText: 'Fester Satz.',
    timeoutMs: 500,
  });
  assert.equal(result.source, 'llm');
  assert.equal(result.text, 'Gleich am Hafenkai, zwei Straßen weiter.');
  assert.equal(history.length, 2);
  assert.equal(history[0]?.role, 'user');
  assert.equal(history[1]?.role, 'assistant');
});

test('Ohne Antwort nach Zeitlimit kommt automatisch der feste Satz', async () => {
  const engine: NpcEngineLike = {
    ask: () => new Promise<string>(() => {}),
  };
  const started = Date.now();
  const { result, history } = await requestNpcReply({
    engine,
    ctx: baseCtx,
    history: [],
    playerText: 'Hörst du mich?',
    fallbackText: 'Fester Satz.',
    timeoutMs: 40,
  });
  assert.equal(result.source, 'fallback');
  assert.equal(result.reason, 'timeout');
  assert.equal(result.text, 'Fester Satz.');
  assert.equal(history.length, 0);
  assert.ok(Date.now() - started < 1000);
  assert.match(fallbackReasonText('timeout'), /nicht rechtzeitig/);
});

test('Modellfehler, leere Antwort und leere Frage fallen auf den festen Satz zurück', async () => {
  const failing: NpcEngineLike = {
    async ask() {
      throw new Error('boom');
    },
  };
  const err = await requestNpcReply({
    engine: failing,
    ctx: baseCtx,
    history: [],
    playerText: 'Test',
    fallbackText: 'Fest.',
    timeoutMs: 200,
  });
  assert.equal(err.result.source, 'fallback');
  assert.equal(err.result.reason, 'error');
  assert.equal(err.result.text, 'Fest.');

  const empty: NpcEngineLike = { async ask() { return '   '; } };
  const emptyResult = await askNpcModel(empty, [], 200);
  assert.deepEqual(emptyResult, { ok: false, reason: 'empty' });

  const emptyQuestion = await requestNpcReply({
    engine: failing,
    ctx: baseCtx,
    history: [],
    playerText: '   ',
    fallbackText: 'Fest.',
    timeoutMs: 200,
  });
  assert.equal(emptyQuestion.result.reason, 'empty');
});

test('NpcLlmChat: aus oder ohne WebGPU wird nie zum Modell und liefert sofort den festen Satz', async () => {
  const off = new NpcLlmChat({ isEnabled: () => false });
  const offReply = await off.reply('rico', baseCtx, 'Hallo', 'Fester Satz.');
  assert.equal(offReply.result.source, 'fallback');
  assert.equal(offReply.result.reason, 'disabled');
  assert.equal(offReply.result.text, 'Fester Satz.');
  assert.equal(off.getStatus().text, '');

  // Node hat kein navigator.gpu → WebGPU gilt als nicht verfügbar.
  const on = new NpcLlmChat({ isEnabled: () => true });
  assert.equal(on.getStatus().supported, false);
  const onReply = await on.reply('rico', baseCtx, 'Hallo', 'Fester Satz.');
  assert.equal(onReply.result.source, 'fallback');
  assert.equal(onReply.result.reason, 'unsupported');
  assert.equal(onReply.result.text, 'Fester Satz.');
  assert.match(on.getStatus().text, /WebGPU fehlt/);
});

test('WebLlmNpcEngine: ohne WebGPU sauberer Status statt Absturz', async () => {
  const engine = new WebLlmNpcEngine();
  assert.equal(engine.isSupported(), false);
  assert.equal(await engine.ensureLoaded(), false);
  assert.equal(engine.state, 'unsupported');
  assert.equal(engine.isReady(), false);
  await assert.rejects(() => engine.ask([{ role: 'user', content: 'Hi' }]));
});

test('Save: voiceVolume (0.8) und llmDialogue (aus) haben sichere Standardwerte', () => {
  const fresh = createDefaultSave(0);
  assert.equal(fresh.settings.voiceVolume, 0.8);
  assert.equal(fresh.settings.llmDialogue, false);
  const dirty = sanitizeSave({ settings: { voiceVolume: 9, llmDialogue: 'ja' } });
  assert.equal(dirty.settings.voiceVolume, 1);
  assert.equal(dirty.settings.llmDialogue, false);
  const old = sanitizeSave({ settings: { preset: 'high' } });
  assert.equal(old.settings.voiceVolume, 0.8);
  assert.equal(old.settings.llmDialogue, false);
});
