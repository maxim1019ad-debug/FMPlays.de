import test from 'node:test';
import assert from 'node:assert/strict';
import {
  erkenneInstallPlattform,
  installHinweisText,
  installUntertitel,
  istAppModus,
  istChromiumBrowser,
  sollInstallStreifenZeigen,
} from './install.ts';

test('Installations-Streifen: Plattform erkennen', () => {
  assert.equal(erkenneInstallPlattform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'), 'ios');
  assert.equal(erkenneInstallPlattform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15', 5), 'ios');
  assert.equal(erkenneInstallPlattform('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile'), 'android');
  assert.equal(erkenneInstallPlattform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0'), 'pc');
});

test('Installations-Streifen: nur zeigen, wenn weder installiert noch weggeklickt', () => {
  const basis = {
    plattform: 'pc' as const,
    appModus: false,
    weggeklickt: false,
    installiert: false,
    promptBereit: true,
    chromium: true,
  };
  assert.equal(sollInstallStreifenZeigen(basis), true);
  assert.equal(sollInstallStreifenZeigen({...basis, weggeklickt: true}), false);
  assert.equal(sollInstallStreifenZeigen({...basis, installiert: true}), false);
  assert.equal(sollInstallStreifenZeigen({...basis, appModus: true}), false);
  assert.equal(sollInstallStreifenZeigen({...basis, plattform: 'unbekannt', chromium: false, promptBereit: false}), false);
  assert.equal(sollInstallStreifenZeigen({...basis, plattform: 'ios', chromium: false, promptBereit: false}), true);
  assert.equal(sollInstallStreifenZeigen({...basis, plattform: 'pc', chromium: true, promptBereit: false}), true);
});

test('Installations-Streifen: iOS bekommt Teilen-Hinweis, Chromium-Erkennung', () => {
  assert.equal(installUntertitel('ios'), 'Teilen → Zum Startbildschirm');
  assert.match(installHinweisText('ios'), /Teilen/);
  assert.match(installHinweisText('pc'), /Installationssymbol/);
  assert.equal(istChromiumBrowser('Mozilla/5.0 Chrome/126.0 Safari/537.36'), true);
  assert.equal(istChromiumBrowser('Mozilla/5.0 Firefox/128.0'), false);
  assert.equal(istAppModus(true, false), true);
  assert.equal(istAppModus(false, true), true);
  assert.equal(istAppModus(false, false), false);
});
