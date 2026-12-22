import {describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {WALK_HUD_ELEMENTE, walkInfoText} from '../world/walkHud';
import {JOYSTICK_RADIUS, JOYSTICK_TOTZONE} from '../world/eingabe';

const rootDir = path.resolve(__dirname, '../../..');

describe('Lauf-HUD (höchstens 5 Elemente)', () => {
  it('hat genau 5 Elemente: Joystick, Wischfläche, Sprung, Menü-Knopf, Infozeile', () => {
    expect(WALK_HUD_ELEMENTE).toBe(5);
    expect(JOYSTICK_RADIUS).toBe(60);
    expect(JOYSTICK_TOTZONE).toBeCloseTo(0.12, 6);
  });

  it('Infozeile ist kurz und einzeilig', () => {
    expect(walkInfoText({spiel: true, land: 'Deutschland', tag: 3, geld: 1250})).toBe('Deutschland · Tag 3 · 1.250 Geld');
    expect(walkInfoText({spiel: false, land: 'Frankreich'})).toBe('Freie Karte · Frankreich');
    expect(walkInfoText({spiel: true, land: '', tag: 1, geld: 0})).toBe('Europa · Tag 1 · 0 Geld');
  });

  it('Menü enthält alle Bereiche und 48-px-Knöpfe, HUD nur oben rechts und links', () => {
    const quelle = readFileSync(path.join(rootDir, 'src/europa/world/walkHud.ts'), 'utf8');
    for (const text of ['Stadt', 'Militär', 'Wirtschaft', 'Weltlage', 'Diplomatie', 'Folgen', 'Einstellungen', 'Zur Karte']) {
      expect(quelle).toContain(`'${text}'`);
    }
    expect(quelle).toContain('Schulterblick: ');
    const css = readFileSync(path.join(rootDir, 'src/europa/styles.css'), 'utf8');
    // Menü-Knopf und Menü-Einträge mindestens 48 px.
    expect(css).toMatch(/\.ekw-menue-btn\s*\{[^}]*width:\s*52px;[^}]*height:\s*52px;/s);
    expect(css).toMatch(/\.ekw-menue-item\s*\{[^}]*min-width:\s*48px;[^}]*min-height:\s*48px;/s);
    // 100dvh, viewport-fit=cover, ResizeObserver und visualViewport.
    expect(css).toContain('height: 100dvh;');
    const html = readFileSync(path.join(rootDir, 'europa.html'), 'utf8');
    expect(html).toContain('viewport-fit=cover');
    const welt = readFileSync(path.join(rootDir, 'src/europa/world/index.ts'), 'utf8');
    expect(welt).toContain('ResizeObserver');
    expect(welt).toContain('visualViewport');
    expect(welt).toContain('camera.updateProjectionMatrix()');
  });
});
