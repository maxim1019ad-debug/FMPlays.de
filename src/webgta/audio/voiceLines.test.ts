import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  IMPORTANT_NPC_VOICES,
  VOICE_PROFILES,
  voiceFileUrl,
  voiceProfileForNpc,
  voiceProfileForSpeaker,
  type VoiceProfileId,
} from './VoiceLines';

test('Story-Sprecher werden auf echte Stimmen abgebildet', () => {
  assert.equal(voiceProfileForSpeaker('Mara'), 'mara');
  assert.equal(voiceProfileForSpeaker('Kalle'), 'kalle');
  assert.equal(voiceProfileForSpeaker('Kommissarin Ida Kern'), 'ida');
  assert.equal(voiceProfileForSpeaker('Ida Kern'), 'ida');
  assert.equal(voiceProfileForSpeaker('Vince Marlow'), 'vince');
  assert.equal(voiceProfileForSpeaker('Vince'), 'vince');
  assert.equal(voiceProfileForSpeaker('Unbekannt'), null);
  assert.equal(voiceProfileForSpeaker(''), null);
});

test('Wichtige NPCs (Laden, Kneipe, Werkstatt) haben eine Stimme', () => {
  assert.equal(voiceProfileForNpc({ id: 'in-anker-kurt', role: 'Barkeeper' }), 'kalle');
  assert.equal(voiceProfileForNpc({ id: 'in-cafe-frieda', role: 'Barista' }), 'bar');
  assert.equal(voiceProfileForNpc({ id: 'in-werk-theo', role: 'Kfz-Techniker' }), 'shop');
  assert.equal(voiceProfileForNpc({ id: 'in-land-otto', role: 'Wirt' }), 'kalle');
  assert.equal(voiceProfileForNpc({ id: 'in-kasse-1', role: 'Verkäuferin im Laden' }), 'bar');
  assert.equal(voiceProfileForNpc({ id: 'in-kasse-2', role: 'Verkäufer im Laden' }), 'shop');
  // Straßen-Mara nutzt ihre Story-Stimme, nicht die generische Laden-Stimme.
  assert.equal(voiceProfileForNpc({ id: 'mara', name: 'Mara Vogt', role: 'Barista im Café Palmenhof' }), 'mara');
  assert.equal(voiceProfileForNpc({ id: 'stranger', role: 'Passant' }), null);
  for (const id of Object.keys(IMPORTANT_NPC_VOICES)) {
    assert.ok(VOICE_PROFILES[IMPORTANT_NPC_VOICES[id] as VoiceProfileId], `${id}: Profil fehlt`);
  }
});

test('Alle Stimmdateien liegen als echte MP3-Dateien unter public/assets/webgta/audio/', () => {
  const audioDir = path.resolve(process.cwd(), 'public/assets/webgta/audio');
  for (const profile of Object.values(VOICE_PROFILES)) {
    const file = path.join(audioDir, profile.file);
    assert.ok(existsSync(file), `${profile.file} fehlt`);
    const size = statSync(file).size;
    assert.ok(size > 10000, `${profile.file} ist zu klein (${size} Bytes)`);
    assert.match(profile.file, /^voice_[a-z]+\.mp3$/);
    assert.equal(voiceFileUrl(profile.id), `/assets/webgta/audio/${profile.file}`);
    assert.ok(profile.source.includes('archive.org/details/'), 'Quelle fehlt');
    assert.equal(profile.license, 'Public Domain Mark 1.0');
    assert.ok(profile.reader.length > 0, 'Vorleser fehlt');
  }
});

test('Jede Stimme ist ein anderes Profil (eigene Datei je Figur)', () => {
  const files = Object.values(VOICE_PROFILES).map((p) => p.file);
  assert.equal(new Set(files).size, files.length);
  assert.ok(files.length >= 6);
});
