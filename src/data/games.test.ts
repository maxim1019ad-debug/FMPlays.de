import assert from 'node:assert/strict';
import test from 'node:test';
import { PORTAL_GAMES, gelisteteDownloads, istOeffentlichSpielbar, type PortalGameEntry } from './games.ts';

test('Spieleliste enthält Europa-Krone und Vollgas v1.31 auf /vollgas', () => {
  assert.equal(PORTAL_GAMES.length, 2);
  const europa = PORTAL_GAMES.find((spiel) => spiel.id === 'europa-krone');
  assert.ok(europa);
  assert.equal(europa.name, 'Europa-Krone');
  assert.equal(europa.version, 'v0.6');
  assert.equal(europa.playPath, '/europa');
  assert.equal(europa.art, 'game');
  assert.ok(europa.tagline.length > 10);

  const vollgas = PORTAL_GAMES.find((spiel) => spiel.id === 'vollgas');
  assert.ok(vollgas);
  assert.equal(vollgas.name, 'Vollgas');
  assert.equal(vollgas.version, 'v1.31');
  assert.equal(vollgas.playPath, '/vollgas');
  assert.equal(vollgas.art, 'game');
  assert.ok(vollgas.tagline.length > 10);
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
