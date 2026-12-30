import { describe, expect, it } from 'vitest';
import { DriveInput, orientationToSteer } from './input.ts';

describe('Eingabe', () => {
  it('liest Tastatur und Touch-Knöpfe zusammen', () => {
    const input = new DriveInput();
    input.setKey('KeyW', true);
    input.setKey('KeyD', true);
    let drive = input.read(1 / 60);
    expect(drive).toEqual({ throttle: 1, brake: 0, steer: 1, handbrake: false });

    input.setKey('KeyD', false);
    input.setTouch('left', true);
    input.setTouch('handbrake', true);
    drive = input.read(1 / 60);
    expect(drive.steer).toBe(-1);
    expect(drive.handbrake).toBe(true);
    expect(drive.throttle).toBe(1);

    input.reset();
    drive = input.read(1 / 60);
    expect(drive).toEqual({ throttle: 0, brake: 0, steer: 0, handbrake: false });
  });

  it('erlaubt Gas und Bremse gleichzeitig (z.B. für Bremsen aus dem Stand)', () => {
    const input = new DriveInput();
    input.setKey('ArrowDown', true);
    input.setTouch('gas', true);
    input.setTouch('right', true);
    expect(input.read(1 / 60)).toMatchObject({ throttle: 1, brake: 1, steer: 1, handbrake: false });
  });

  it('mischt die Neigung nur bei eingeschalteter Neigungssteuerung dazu', () => {
    const input = new DriveInput();
    input.tiltEnabled = true;
    input.tiltRaw = 0.8;
    let drive = input.read(1 / 60);
    for (let i = 0; i < 240; i += 1) drive = input.read(1 / 60);
    expect(drive.steer).toBeGreaterThan(0.75);
    expect(drive.steer).toBeLessThanOrEqual(1);

    input.tiltEnabled = false;
    input.setKey('KeyA', true);
    drive = input.read(1 / 60);
    expect(drive.steer).toBe(-1);
  });

  it('rechnet die Gerätehaltung in Lenkwerte um', () => {
    expect(orientationToSteer(0, 0, 0)).toBe(0);
    expect(orientationToSteer(0, 2, 0)).toBe(0);
    expect(orientationToSteer(0, 23, 0)).toBeCloseTo(1, 5);
    expect(orientationToSteer(0, -13, 0)).toBeCloseTo(-0.5, 5);
    expect(orientationToSteer(23, 0, 90)).toBeCloseTo(1, 5);
    expect(orientationToSteer(-23, 0, 270)).toBeCloseTo(1, 5);
    expect(orientationToSteer(null, null, 0)).toBe(0);
  });
});
