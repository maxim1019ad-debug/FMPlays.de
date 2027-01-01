import { describe, expect, it } from 'vitest';
import { REPUTATION_LEVELS, reputationFor } from './reputation.ts';
import { applyMissionResult, emptyProgress, getMission, totalStars } from './missions.ts';

describe('Ruf-Level aus echten Sternen', () => {
  it('hat vier Stufen mit festen Schwellen', () => {
    expect(REPUTATION_LEVELS.map((l) => [l.name, l.minStars])).toEqual([
      ['Anfänger', 0],
      ['Kurvenjäger', 8],
      ['Passfahrer', 24],
      ['Vollgas-Legende', 48],
    ]);
  });

  it('steigt nur an den Sternschwellen und nennt den Fortschritt', () => {
    const start = reputationFor(0);
    expect(start.name).toBe('Anfänger');
    expect(start.nextName).toBe('Kurvenjäger');
    expect(start.nextMinStars).toBe(8);
    expect(start.remaining).toBe(8);
    expect(start.progress).toBe(0);

    const seven = reputationFor(7);
    expect(seven.name).toBe('Anfänger');
    expect(seven.remaining).toBe(1);
    expect(seven.progress).toBeCloseTo(7 / 8, 5);

    const eight = reputationFor(8);
    expect(eight.name).toBe('Kurvenjäger');
    expect(eight.nextName).toBe('Passfahrer');
    expect(eight.nextMinStars).toBe(24);
    expect(eight.remaining).toBe(16);

    const twentyFour = reputationFor(24);
    expect(twentyFour.name).toBe('Passfahrer');
    expect(twentyFour.nextName).toBe('Vollgas-Legende');
    expect(twentyFour.remaining).toBe(24);

    const legend = reputationFor(48);
    expect(legend.name).toBe('Vollgas-Legende');
    expect(legend.nextName).toBeNull();
    expect(legend.remaining).toBe(0);
    expect(legend.progress).toBe(1);
  });

  it('behandelt seltsame Werte sicher', () => {
    expect(reputationFor(-5).name).toBe('Anfänger');
    expect(reputationFor(Number.NaN).stars).toBe(0);
    expect(reputationFor(Number.POSITIVE_INFINITY).name).toBe('Anfänger');
    expect(reputationFor(63).name).toBe('Vollgas-Legende');
  });

  it('kommt nur aus den Bestwerten echter Aufträge, nicht aus Geld', () => {
    let progress = emptyProgress();
    expect(reputationFor(totalStars(progress)).name).toBe('Anfänger');
    const mission = getMission('rundkurs')!;
    progress = applyMissionResult(progress, mission, { missionId: mission.id, success: true, stars: 3, timeUsed: 17 }).progress;
    expect(totalStars(progress)).toBe(3);
    expect(reputationFor(totalStars(progress)).name).toBe('Anfänger');
    const failed = applyMissionResult(progress, mission, { missionId: mission.id, success: false, stars: 0, reason: 'Zeit abgelaufen' });
    expect(totalStars(failed.progress)).toBe(3);
    // Mehr Geld durch irgendeine Belohnung ändert die Sterne und das Level nicht.
    const richer = { ...progress, money: progress.money + 999999 };
    expect(totalStars(richer)).toBe(3);
    expect(reputationFor(totalStars(richer)).name).toBe('Anfänger');
    // Drei Aufträge mit je 3 Sternen ergeben 9 Sterne und damit Kurvenjäger.
    const ids = ['rundkurs', 'drift-platz', 'schanzensprung'] as const;
    let many = emptyProgress();
    for (const id of ids) {
      const def = getMission(id)!;
      many = applyMissionResult(many, def, { missionId: id, success: true, stars: 3, timeUsed: 20, points: 5000, distance: 60 }).progress;
    }
    expect(totalStars(many)).toBe(9);
    expect(reputationFor(totalStars(many)).name).toBe('Kurvenjäger');
  });
});
