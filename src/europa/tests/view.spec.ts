import {describe, expect, it} from 'vitest';
import {
  MAX_ZOOM_FACTOR,
  clampView,
  fitView,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
  zoomLimits,
  type Bounds,
  type Insets,
  type Size,
} from '../lib/view';

const bounds: Bounds = {minX: 0, minY: 0, maxX: 52.33, maxY: 48};
const phonePortrait: Size = {width: 390, height: 844};
const phoneLandscape: Size = {width: 844, height: 390};
const insets: Insets = {top: 110, right: 8, bottom: 96, left: 8};

function corners(view: ReturnType<typeof fitView>) {
  const pts: Array<[number, number]> = [
    [bounds.minX, bounds.minY],
    [bounds.maxX, bounds.minY],
    [bounds.maxX, bounds.maxY],
    [bounds.minX, bounds.maxY],
  ];
  return pts.map(([x, y]) => worldToScreen(view, x, y));
}

describe('Bildschirm <-> Welt', () => {
  it('rechnet hin und zurück um', () => {
    const view = {scale: 6.5, tx: -40, ty: 120};
    const [wx, wy] = screenToWorld(view, 200, 300);
    const [sx, sy] = worldToScreen(view, wx, wy);
    expect(sx).toBeCloseTo(200, 6);
    expect(sy).toBeCloseTo(300, 6);
  });
});

describe('Startansicht (fitView)', () => {
  for (const [label, size] of [
    ['Handy hochkant 390x844', phonePortrait],
    ['Handy quer 844x390', phoneLandscape],
  ] as Array<[string, Size]>) {
    it(`zeigt ganz Europa im freien Bereich: ${label}`, () => {
      const view = fitView(size, bounds, insets);
      for (const [sx, sy] of corners(view)) {
        expect(sx).toBeGreaterThanOrEqual(insets.left - 0.01);
        expect(sx).toBeLessThanOrEqual(size.width - insets.right + 0.01);
        expect(sy).toBeGreaterThanOrEqual(insets.top - 0.01);
        expect(sy).toBeLessThanOrEqual(size.height - insets.bottom + 0.01);
      }
      // Die Karte nutzt den verfügbaren Platz in mindestens einer Richtung fast voll aus.
      const worldW = (bounds.maxX - bounds.minX) * view.scale;
      const worldH = (bounds.maxY - bounds.minY) * view.scale;
      const usableW = size.width - insets.left - insets.right;
      const usableH = size.height - insets.top - insets.bottom;
      expect(Math.max(worldW / usableW, worldH / usableH)).toBeGreaterThan(0.95);
      expect(view.scale).toBeGreaterThan(0);
    });
  }

  it('ist bereits die kleinste erlaubte Zoomstufe', () => {
    const limits = zoomLimits(phonePortrait, bounds, insets);
    expect(limits.min).toBeCloseTo(fitView(phonePortrait, bounds, insets).scale, 9);
    expect(limits.max).toBeCloseTo(limits.min * MAX_ZOOM_FACTOR, 9);
  });
});

describe('Zoom (zoomAt)', () => {
  it('hält den Punkt unter dem Finger/Mauszeiger fest', () => {
    const size = phonePortrait;
    const view = fitView(size, bounds, insets);
    // Mitte des freien Bereichs: dort greift keine Rand-Begrenzung.
    const anchorX = insets.left + (size.width - insets.left - insets.right) / 2;
    const anchorY = insets.top + (size.height - insets.top - insets.bottom) / 2;
    const before = screenToWorld(view, anchorX, anchorY);
    const zoomed = zoomAt(view, 2, anchorX, anchorY, size, bounds, insets);
    const after = screenToWorld(zoomed, anchorX, anchorY);
    expect(zoomed.scale).toBeCloseTo(view.scale * 2, 6);
    expect(after[0]).toBeCloseTo(before[0], 6);
    expect(after[1]).toBeCloseTo(before[1], 6);
  });

  it('lässt nicht weiter herauszoomen als die Startansicht', () => {
    const size = phonePortrait;
    const start = fitView(size, bounds, insets);
    const out = zoomAt(start, 0.2, 195, 400, size, bounds, insets);
    expect(out.scale).toBeCloseTo(start.scale, 9);
    expect(out.tx).toBeCloseTo(start.tx, 6);
    expect(out.ty).toBeCloseTo(start.ty, 6);
  });

  it('begrenzt den Zoom nach innen', () => {
    const size = phonePortrait;
    const start = fitView(size, bounds, insets);
    const limits = zoomLimits(size, bounds, insets);
    let view = start;
    for (let i = 0; i < 30; i++) view = zoomAt(view, 2, 195, 400, size, bounds, insets);
    expect(view.scale).toBeLessThanOrEqual(limits.max + 1e-9);
    expect(view.scale).toBeCloseTo(limits.max, 6);
  });
});

describe('Verschieben und Begrenzung (panBy / clampView)', () => {
  it('begrenzt das Verschieben, wenn die Karte größer als der Bildschirm ist', () => {
    const size = phonePortrait;
    const zoomed = zoomAt(fitView(size, bounds, insets), 4, 195, 400, size, bounds, insets);
    const farRight = panBy(zoomed, 100000, 0, size, bounds, insets);
    const farLeft = panBy(zoomed, -100000, 0, size, bounds, insets);
    const farDown = panBy(zoomed, 0, 100000, size, bounds, insets);
    const farUp = panBy(zoomed, 0, -100000, size, bounds, insets);

    // Linke Weltkante darf nicht rechts vom linken Rand liegen, rechte Weltkante nicht links vom rechten Rand.
    expect(farRight.tx).toBeCloseTo(insets.left, 6);
    expect(farLeft.tx + bounds.maxX * zoomed.scale).toBeCloseTo(size.width - insets.right, 6);
    expect(farDown.ty).toBeCloseTo(insets.top, 6);
    expect(farUp.ty + bounds.maxY * zoomed.scale).toBeCloseTo(size.height - insets.bottom, 6);

    // Bei kleinem Zoom bleibt die Karte zentriert.
    const start = fitView(size, bounds, insets);
    const nudged = panBy(start, 500, 500, size, bounds, insets);
    expect(nudged.tx).toBeCloseTo(start.tx, 6);
    expect(nudged.ty).toBeCloseTo(start.ty, 6);
  });

  it('klemmt eine zu kleine Zoomstufe auf das Minimum', () => {
    const size = phoneLandscape;
    const clamped = clampView({scale: 0.001, tx: 9999, ty: -9999}, size, bounds, insets);
    const fit = fitView(size, bounds, insets);
    expect(clamped.scale).toBeCloseTo(fit.scale, 9);
    expect(clamped.tx).toBeCloseTo(fit.tx, 6);
    expect(clamped.ty).toBeCloseTo(fit.ty, 6);
  });

  it('eine Verschiebung um (dx, dy) bewegt die Karte genau um diese Pixel', () => {
    const size = phonePortrait;
    const zoomed = zoomAt(fitView(size, bounds, insets), 3, 195, 420, size, bounds, insets);
    const [wx, wy] = screenToWorld(zoomed, 100, 100);
    const moved = panBy(zoomed, 25, -15, size, bounds, insets);
    const [sx, sy] = worldToScreen(moved, wx, wy);
    expect(sx).toBeCloseTo(125, 6);
    expect(sy).toBeCloseTo(85, 6);
  });
});
