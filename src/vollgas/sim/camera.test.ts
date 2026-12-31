import { describe, expect, it } from 'vitest';
import {
  CAMERA_MODES,
  cameraModeLabel,
  cameraModesFor,
  chaseCameraPose,
  decayTrauma,
  fovForMode,
  nextCameraMode,
  shakeAmplitude,
  shakeOffset,
} from './camera.ts';

describe('Kamera', () => {
  it('schaltet in fester Reihenfolge um: aussen, Cockpit, Motorhaube', () => {
    expect(CAMERA_MODES).toEqual(['chase', 'cockpit', 'hood']);
    expect(nextCameraMode('chase')).toBe('cockpit');
    expect(nextCameraMode('cockpit')).toBe('hood');
    expect(nextCameraMode('hood')).toBe('chase');
  });

  it('bietet das Cockpit fuer Autos und Motorrad an', () => {
    expect(cameraModesFor('car')).toEqual(['chase', 'cockpit', 'hood']);
    expect(cameraModesFor('motorcycle')).toEqual(['chase', 'cockpit', 'hood']);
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
    expect(pose.fov).toBe(60);
    expect(fast.fov).toBe(75);
    expect(fast.y).toBeGreaterThan(pose.y);
  });

  it('erweitert das Sichtfeld mit dem Tempo (60 bis 75 Grad)', () => {
    expect(fovForMode('chase', 0)).toBe(60);
    expect(fovForMode('chase', 1)).toBe(75);
    expect(fovForMode('chase', 0.5)).toBe(67.5);
    expect(fovForMode('hood', 0)).toBeLessThan(fovForMode('hood', 1));
    expect(fovForMode('cockpit', 1)).toBeGreaterThan(fovForMode('cockpit', 0));
  });

  it('baut Trauma mit 1,5 pro Sekunde ab und wackelt mit Trauma²', () => {
    expect(decayTrauma(1, 0.1)).toBeCloseTo(0.85, 5);
    expect(decayTrauma(0.1, 1)).toBe(0);
    expect(shakeAmplitude(0)).toBe(0);
    expect(shakeAmplitude(0.5)).toBeCloseTo(0.25, 5);
    expect(shakeAmplitude(1)).toBe(1);
    expect(shakeAmplitude(-2)).toBe(0);
    expect(shakeOffset(0, 1.23)).toEqual({ x: 0, y: 0, roll: 0, yaw: 0, pitch: 0 });
    const weak = shakeOffset(0.3, 2.2);
    const strong = shakeOffset(1, 2.2);
    const weakAmp = Math.hypot(weak.roll, weak.yaw, weak.pitch);
    const strongAmp = Math.hypot(strong.roll, strong.yaw, strong.pitch);
    expect(weakAmp).toBeGreaterThan(0);
    expect(strongAmp / weakAmp).toBeCloseTo(1 / 0.09, 1);
  });
});
