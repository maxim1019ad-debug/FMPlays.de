import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {
  WALK_HUD_ELEMENTE,
  WALK_HUD_KNOPFBAR,
  WALK_STADT_BREITE,
  walkDatumText,
  walkInfoText,
  walkServerId,
  walkStadtPanelPosition,
} from '../world/walkHud';
import {JOYSTICK_RADIUS, JOYSTICK_TOTZONE, SPRUNG_GROESSE, SPRUNG_TREFFERZONE} from '../world/eingabe';

const rootDir = path.resolve(__dirname, '../../..');

describe('Lauf-HUD v7.2 (Vorbild: 7 runde Knöpfe + Menü)', () => {
  it('hat höchstens 8 Elemente, 8 Knöpfe: 7 Seitenknöpfe + Sprung + Menü', () => {
    expect(WALK_HUD_ELEMENTE).toBe(8);
    expect(WALK_HUD_KNOPFBAR).toBe(8);
    expect(JOYSTICK_RADIUS).toBe(60);
    expect(JOYSTICK_TOTZONE).toBeCloseTo(0.12, 6);
    expect(SPRUNG_GROESSE).toBeGreaterThanOrEqual(64);
    expect(SPRUNG_GROESSE).toBeLessThanOrEqual(72);
    expect(SPRUNG_TREFFERZONE).toBeGreaterThanOrEqual(88);
    expect(SPRUNG_TREFFERZONE).toBeLessThanOrEqual(130);
  });

  it('Infozeile ist kurz und einzeilig', () => {
    expect(walkInfoText({land: 'Deutschland', tag: 3, geld: 1250})).toBe('Deutschland · Tag 3 · 1.250 Geld');
    expect(walkInfoText({land: '', tag: 1, geld: 0})).toBe('Europa · Tag 1 · 0 Geld');
    expect(walkInfoText({land: 'Deutschland', tag: 7, geld: 1250, stufe: 'Normal'})).toBe(
      'Deutschland · Tag 7 · Normal · 1.250 Geld',
    );
  });

  it('Seitenknöpfe und Menü enthalten alle Bereiche', () => {
    const quelle = readFileSync(path.join(rootDir, 'src/europa/world/walkHud.ts'), 'utf8');
    for (const text of ['Stadt', 'Militär', 'Wirtschaft', 'Weltlage', 'Diplomatie', 'Folgen', 'Einstellungen', 'Pause', 'Karte', 'Zu Fuss']) {
      expect(quelle).toContain(`'${text}'`);
    }
    // v7.2: neue runde Knöpfe mit Beschriftung wie im Vorbild.
    for (const text of ['Shop', 'Globus', 'Pokal', 'Zahnrad', 'Parlament', 'Support', 'Technik']) {
      expect(quelle).toContain(`'${text}'`);
    }
    expect(quelle).not.toContain('strategiekarte');
    expect(quelle).not.toContain('Strategiekarte');
    expect(quelle).toContain('Schulterblick: ');
    // v7.4: Attrappe "Kommt bald" ist weg, der Shop ist echt.
    expect(quelle).not.toContain('Kommt bald');
    expect(quelle).not.toContain('zeigeBald');
    // Links 4, rechts 3 Seitenknöpfe.
    const links = quelle.slice(quelle.indexOf('const LINKE_KNOEPFE'), quelle.indexOf('const RECHTE_KNOEPFE'));
    const rechts = quelle.slice(quelle.indexOf('const RECHTE_KNOEPFE'), quelle.indexOf('interface MenueEintrag'));
    expect((links.match(/ziel:/g) ?? []).length).toBe(4);
    expect((rechts.match(/ziel:/g) ?? []).length).toBe(3);
  });

  it('v7.2: Datum und Server-ID für die obere Leiste', () => {
    expect(walkDatumText(1)).toBe('01.01.2027');
    expect(walkDatumText(2)).toBe('02.01.2027');
    expect(walkDatumText(32)).toBe('01.02.2027');
    expect(walkDatumText(0)).toBe('01.01.2027');
    expect(walkServerId('de')).toMatch(/^EU-\d{4}$/);
    expect(walkServerId('DE')).toBe(walkServerId('de'));
    expect(walkServerId('')).toMatch(/^EU-\d{4}$/);
  });

  it('CSS: Pille 44 bis 52 px, Ticker 28 bis 34 px, runde Seitenknöpfe 44 bis 52 px, Sprung 64 bis 72 px, kein backdrop-filter', () => {
    const css = readFileSync(path.join(rootDir, 'src/europa/styles.css'), 'utf8');
    const block = css.slice(css.indexOf('v4.0: Optik und HUD naeher ans Vorbild'));
    expect(block.length).toBeGreaterThan(1000);
    const zahl = (selektor: string, eigenschaft: string): number => {
      const m = new RegExp(`\\${selektor}\\s*\\{[^}]*${eigenschaft}:\\s*(\\d+)px;`, 's').exec(block);
      return m ? Number(m[1]) : NaN;
    };
    const pille = zahl('.ekw-pille', 'height');
    expect(pille).toBeGreaterThanOrEqual(44);
    expect(pille).toBeLessThanOrEqual(52);
    expect(block).toMatch(/\.ekw-pille\s*\{[^}]*font-size:\s*1[4-6]px;/s);
    const ticker = zahl('.ekw-ticker', 'height');
    expect(ticker).toBeGreaterThanOrEqual(28);
    expect(ticker).toBeLessThanOrEqual(34);
    const seite = zahl('.ekw-seite', 'width');
    expect(seite).toBeGreaterThanOrEqual(44);
    expect(seite).toBeLessThanOrEqual(52);
    expect(zahl('.ekw-seite', 'height')).toBe(seite);
    expect(block).toMatch(/\.ekw-seite\s*\{[^}]*border-radius:\s*50%;/s);
    expect(block).toMatch(/\.ekw-seiten\s*\{[^}]*gap:\s*(8|9|10|11|12)px;/s);
    const menue = zahl('.ekw-menue-btn', 'width');
    expect(menue).toBeGreaterThanOrEqual(44);
    expect(menue).toBeLessThanOrEqual(48);
    expect(zahl('.ekw-menue-btn', 'height')).toBe(menue);
    // Farbe rgba(18, 22, 26, 0.72), kein backdrop-filter im v4.0-Block.
    expect(block).toContain('rgba(18, 22, 26, 0.72)');
    expect(block).not.toMatch(/backdrop-filter:\s*blur/);
    expect(block).not.toMatch(/backdrop-filter:\s*blur/);
    // Sichere Ränder.
    expect(block).toContain('env(safe-area-inset-top');
    expect(block).toContain('env(safe-area-inset-bottom');
    expect(block).toContain('env(safe-area-inset-left');
    expect(block).toContain('env(safe-area-inset-right');
    // Altes Info-Element aus, kleines Stadtpanel 200 bis 260 px breit.
    expect(block).toMatch(/\.ekw-info\s*\{\s*display:\s*none;/s);
    const stadtW = zahl('.ekw-stadt', 'width');
    expect(stadtW).toBeGreaterThanOrEqual(200);
    expect(stadtW).toBeLessThanOrEqual(260);
    // v4.2: das Panel traegt jetzt zusaetzlich die Kraefte-Zeile und den Knopf "Angreifen".
    const stadtH = zahl('.ekw-stadt', 'max-height');
    expect(stadtH).toBeGreaterThanOrEqual(170);
    expect(stadtH).toBeLessThanOrEqual(340);
    expect(WALK_STADT_BREITE).toBe(stadtW);
    // v4.2: Knopf "Angreifen" im Stadt-Panel, 44 px hoch, sowie Kraefte-Zeile und Grund.
    expect(block).toMatch(/\.ekw-stadt-angriff\s*\{[^}]*height:\s*44px;/s);
    expect(block).toMatch(/\.ekw-stadt-angriff:disabled\s*\{/s);
    expect(block).toMatch(/\.ekw-stadt-kraefte\s*\{[^}]*white-space:\s*normal;/s);
    const hudQuelle = readFileSync(path.join(rootDir, 'src/europa/world/walkHud.ts'), 'utf8');
    expect(hudQuelle).toContain("'Angreifen'");
    expect(hudQuelle).toContain('ek-walk-stadt-angriff');
    expect(hudQuelle).toContain('ek-walk-stadt-kraefte');
    // Sprungknopf 64 bis 72 px, Trefferzone 88 bis 130 px.
    const eingabe = readFileSync(path.join(rootDir, 'src/europa/world/eingabe.ts'), 'utf8');
    expect(eingabe).toMatch(/\.ekw-sprung\s*\{[^}]*width:\s*68px;[^}]*height:\s*68px;/s);
    expect(eingabe).toMatch(/\.ekw-sprung::after\s*\{[^}]*inset:\s*-20px;/s);
    // 100dvh, viewport-fit=cover, ResizeObserver und visualViewport.
    expect(css).toContain('height: 100dvh;');
    const html = readFileSync(path.join(rootDir, 'europa.html'), 'utf8');
    expect(html).toContain('viewport-fit=cover');
    const welt = readFileSync(path.join(rootDir, 'src/europa/world/index.ts'), 'utf8');
    expect(welt).toContain('ResizeObserver');
    expect(welt).toContain('visualViewport');
    expect(welt).toContain('camera.updateProjectionMatrix()');
  });

  it('kleines Stadtpanel sitzt 10 px über dem Punkt, sonst darunter, immer im Bild', () => {
    const groesse = {w: WALK_STADT_BREITE, h: 150};
    const oben = walkStadtPanelPosition({x: 200, y: 400}, groesse, {w: 390, h: 844});
    expect(oben.y).toBe(400 - 10 - 150);
    // Nahe am oberen Rand: unterhalb des Punktes.
    const unten = walkStadtPanelPosition({x: 200, y: 100}, groesse, {w: 390, h: 844});
    expect(unten.y).toBe(110);
    // Am linken Rand: bleibt im Bild.
    expect(walkStadtPanelPosition({x: 5, y: 400}, groesse, {w: 390, h: 844}).x).toBe(8);
    expect(walkStadtPanelPosition({x: 389, y: 400}, groesse, {w: 390, h: 844}).x).toBe(390 - 240 - 8);
  });
});
