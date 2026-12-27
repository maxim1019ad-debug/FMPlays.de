import assert from 'node:assert/strict';
import test from 'node:test';
import { PORTAL_GAMES, gelisteteDownloads, istOeffentlichSpielbar, type PortalGameEntry } from './games.ts';

test('Spieleliste enthält Europa-Krone v0.2 auf /europa', () => {
  assert.equal(PORTAL_GAMES.length, 1);
  const spiel = PORTAL_GAMES[0]!;
  assert.equal(spiel.id, 'europa-krone');
  assert.equal(spiel.name, 'Europa-Krone');
  assert.equal(spiel.version, 'v0.2');
  assert.equal(spiel.playPath, '/europa');
  assert.equal(spiel.art, 'game');
  assert.ok(spiel.tagline.length > 10);
});

test('Ohne ZIP gibt es keine Download-Einträge', () => {
  assert.deepEqual(gelisteteDownloads({}), []);
});

test('Download-Liste: Admin-Schalter blendet Eintraege aus oder gibt sie frei', () => {
  const spiel: PortalGameEntry = {
    id: 'admin-spiel',
    name: 'Admin-Spiel',
    tagline: 'Nur fuer Admins.',
    version: 'v0.1',
    playPath: '/admin-spiel',
    art: 'game',
    adminOnlyEnv: 'NEXT_PUBLIC_TEST_ADMIN_ONLY',
    download: { zipFile: 'admin-spiel.zip', folder: 'Admin-Spiel', build: 'europa' },
  };
  assert.equal(istOeffentlichSpielbar(spiel, {}), false);
  assert.equal(istOeffentlichSpielbar(spiel, { NEXT_PUBLIC_TEST_ADMIN_ONLY: 'true' }), false);
  assert.equal(istOeffentlichSpielbar(spiel, { NEXT_PUBLIC_TEST_ADMIN_ONLY: 'false' }), true);
});

test('Download-Liste: nur Spiele mit ZIP, keine Apps', () => {
  for (const spiel of gelisteteDownloads({})) {
    assert.equal(spiel.art, 'game');
    assert.ok(spiel.download && spiel.download.zipFile.endsWith('.zip'));
  }
});

test('Download-Liste: unbekannter Eintragstyp und Eintrag ohne ZIP fallen raus', () => {
  const app: PortalGameEntry = {
    id: 'lern-app',
    name: 'Lern-App',
    tagline: 'Kein Spiel.',
    version: 'v0.1',
    playPath: '/lernen',
    art: 'app',
    download: { zipFile: 'lern-app.zip', folder: 'Lern-App', build: 'europa' },
  };
  const ohneZip: PortalGameEntry = {
    id: 'ohne-zip',
    name: 'Ohne ZIP',
    tagline: 'Kein Download.',
    version: 'v0.1',
    playPath: '/ohne',
    art: 'game',
    download: null,
  };
  assert.equal(istOeffentlichSpielbar(app, {}), false);
  assert.equal(istOeffentlichSpielbar(ohneZip, {}), false);
});
