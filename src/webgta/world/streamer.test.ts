import assert from 'node:assert/strict';
import test from 'node:test';
import { ChunkStreamer } from './streamer.ts';

test('ChunkStreamer: lädt im Radius, forEach iteriert ohne Array-Kopie, entlädt außerhalb', () => {
  const built: string[] = [];
  const disposed: string[] = [];
  const streamer = new ChunkStreamer<{ key: string }>({
    build: (cx, cz) => {
      const chunk = { key: `${cx},${cz}` };
      built.push(chunk.key);
      return chunk;
    },
    dispose: (chunk) => disposed.push(chunk.key),
  });

  // Radius 1 um Mittelpunkt (0,0) bei 10×10 Chunks (Mitte = Chunk 4,4): 3×3 = 9 Chunks.
  streamer.update(0, 0, 1, 9, 999);
  assert.equal(streamer.loadedCount, 9);
  assert.equal(streamer.stats().buildQueue, 0);

  const visited: string[] = [];
  streamer.forEach((chunk, cx, cz) => {
    visited.push(`${chunk.key}:${cx}:${cz}`);
  });
  assert.equal(visited.length, 9);
  // Mitte bei 10×10 Chunks ist Chunk 5,5 → Radius 1 lädt 4..6 in beiden Achsen.
  assert.ok(visited.includes('5,5:5:5'));
  assert.ok(visited.includes('4,4:4:4'));
  assert.ok(visited.includes('6,6:6:6'));

  // Fokus springt ans andere Ende → alte Chunks werden freigegeben, neue gebaut.
  streamer.update(620, 620, 1, 9, 999);
  assert.equal(disposed.length, 9);
  assert.equal(streamer.loadedCount, 9);
  assert.ok(streamer.has(8, 8));
  assert.equal(streamer.has(4, 4), false);

  // Budget 1: pro Aufruf wird höchstens ein Chunk gebaut.
  const builtBefore = built.length;
  streamer.update(0, 0, 1, 9, 1);
  assert.equal(built.length, builtBefore + 1);

  streamer.dispose();
  assert.equal(streamer.loadedCount, 0);
});
