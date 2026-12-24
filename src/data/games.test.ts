import assert from 'node:assert/strict';
import test from 'node:test';
import { PORTAL_GAMES, gelisteteDownloads, istOeffentlichSpielbar, type PortalGameEntry } from './games.ts';

test('Download-Liste: Web GTA bleibt ohne Freigabe (nur Admins) verborgen', () => {
  const ids = gelisteteDownloads({}).map((g) => g.id);
  assert.ok(ids.includes('europa-krone'));
  assert.ok(ids.includes('subway-surfers-fm'));
  assert.equal(ids.includes('webgta'), false);
});

test('Download-Liste: Admin-Schalter blendet Eintraege aus oder gibt sie frei', () => {
  const spiel: PortalGameEntry = {
    id: 'admin-spiel',
    name: 'Admin-Spiel',
    tagline: 'Nur fuer Admins.',
    playPath: '/admin-spiel',
    art: 'game',
    adminOnlyEnv: 'NEXT_PUBLIC_TEST_ADMIN_ONLY',
    download: { zipFile: 'admin-spiel.zip', folder: 'Admin-Spiel', build: 'europa' },
  };
  assert.equal(istOeffentlichSpielbar(spiel, {}), false);
  assert.equal(istOeffentlichSpielbar(spiel, { NEXT_PUBLIC_TEST_ADMIN_ONLY: 'true' }), false);
  assert.equal(istOeffentlichSpielbar(spiel, { NEXT_PUBLIC_TEST_ADMIN_ONLY: 'false' }), true);
  // Web GTA hat derzeit kein ZIP-Bauwerk und bleibt daher unsichtbar.
  assert.equal(istOeffentlichSpielbar(PORTAL_GAMES.find((g) => g.id === 'webgta')!, {}), false);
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
    playPath: '/lernen',
    art: 'app',
    download: { zipFile: 'lern-app.zip', folder: 'Lern-App', build: 'europa' },
  };
  const ohneZip: PortalGameEntry = {
    id: 'ohne-zip',
    name: 'Ohne ZIP',
    tagline: 'Kein Download.',
    playPath: '/ohne',
    art: 'game',
    download: null,
  };
  assert.equal(istOeffentlichSpielbar(app, {}), false);
  assert.equal(istOeffentlichSpielbar(ohneZip, {}), false);
  assert.ok(PORTAL_GAMES.length >= 3);
});
