import { describe, expect, it } from 'vitest';
import { DriveInput } from './input.ts';

describe('Lenkeingabe mit Tastatur', () => {
  it('läuft in etwa 0,25 s auf den vollen Lenkwert und wieder zurück', () => {
    const input = new DriveInput();
    input.setKey('KeyD', true);
    // Nach 0,125 s etwa halber Einschlag.
    let out = 0;
    for (let i = 0; i < 15; i += 1) out = input.read(1 / 120).steer;
    expect(out).toBeGreaterThan(0.42);
    expect(out).toBeLessThan(0.58);
    // Nach insgesamt 0,25 s voller Einschlag, danach bleibt er auf 1.
    for (let i = 0; i < 15; i += 1) out = input.read(1 / 120).steer;
    expect(out).toBeCloseTo(1, 5);
    out = input.read(1 / 60).steer;
    expect(out).toBeCloseTo(1, 5);

    // Taste los: zurück auf 0 (schnell, aber nicht schlagartig).
    input.setKey('KeyD', false);
    out = input.read(1 / 120).steer;
    expect(out).toBeLessThan(1);
    expect(out).toBeGreaterThan(0.6);
    for (let i = 0; i < 120; i += 1) out = input.read(1 / 120).steer;
    expect(Math.abs(out)).toBeLessThan(0.02);

    // Gegenlenken geht direkt in die andere Richtung.
    input.setKey('KeyA', true);
    for (let i = 0; i < 60; i += 1) out = input.read(1 / 120).steer;
    expect(out).toBeCloseTo(-1, 5);
    // Gas bleibt unverändert direkt.
    input.setKey('KeyW', true);
    expect(input.read(1 / 60).throttle).toBe(1);
    input.reset();
    expect(input.read(1 / 60).steer).toBe(0);
  });
});
