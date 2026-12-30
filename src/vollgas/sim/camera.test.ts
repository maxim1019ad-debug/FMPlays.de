import { describe, expect, it } from 'vitest';
import { CAMERA_MODES, cameraModeLabel, cameraModesFor, chaseCameraPose, nextCameraMode } from './camera.ts';

describe('Kamera', () => {
  it('schaltet in fester Reihenfolge um', () => {
    expect(CAMERA_MODES).toEqual(['chase', 'hood', 'cockpit']);
    expect(nextCameraMode('chase')).toBe('hood');
    expect(nextCameraMode('hood')).toBe('cockpit');
    expect(nextCameraMode('cockpit')).toBe('chase');
  });

  it('bietet das Cockpit nur beim Motorrad an', () => {
    expect(cameraModesFor('car')).toEqual(['chase', 'hood']);
    expect(cameraModesFor('motorcycle')).toEqual(['chase', 'hood', 'cockpit']);
    expect(CAMERA_MODES).toHaveLength(3);
  });

  it('hat deutsche Namen', () => {
    expect(cameraModeLabel('chase')).toBe('Verfolger');
    expect(cameraModeLabel('hood')).toBe('Motorhaube');
    expect(cameraModeLabel('cockpit')).toBe('Cockpit');
  });

  it('stellt die Verfolgerkamera hinter das Fahrzeug', () => {
    const pose = chaseCameraPose(0, 0, 0, 0);
    expect(pose.x).toBeCloseTo(0, 5);
    expect(pose.z).toBeLessThan(-5);
    expect(pose.y).toBeGreaterThan(2);
    expect(pose.tz).toBeGreaterThan(3);

    const fast = chaseCameraPose(10, 20, Math.PI / 2, 1);
    // Blick nach +X: Kamera liegt westlich (kleineres x), Ziel östlich.
    expect(fast.x).toBeLessThan(10);
    expect(fast.tx).toBeGreaterThan(10);
    expect(fast.z).toBeCloseTo(20, 5);
    expect(fast.fov).toBeGreaterThan(pose.fov);
    expect(fast.y).toBeGreaterThan(pose.y);
  });
});
