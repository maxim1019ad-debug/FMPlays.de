import { describe, expect, it } from 'vitest';
import { isNpcNight, NPC_REWARD_EVERY, NPCS, NpcSystem, rewardForTalk } from './npcs.ts';

describe('NPC-Liste (v1.12)', () => {
  it('hat mindestens 12 Leute mit eigenen Namen, Arten und Orten', () => {
    expect(NPCS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(NPCS.map((n) => n.id)).size).toBe(NPCS.length);
    expect(new Set(NPCS.map((n) => n.name)).size).toBe(NPCS.length);
    expect(new Set(NPCS.map((n) => n.role)).size).toBe(NPCS.length);
    for (const npc of NPCS) {
      expect(npc.day.length).toBeGreaterThan(0);
      expect(npc.night.length).toBeGreaterThan(0);
      // Tag und Nacht sind unterschiedliche Sprüche.
      expect(npc.night.join(' ')).not.toBe(npc.day.join(' '));
      expect(npc.answers.length).toBe(2);
      expect(npc.answers[0].label).not.toBe(npc.answers[1].label);
      expect(npc.tip.length).toBeGreaterThan(5);
      expect(npc.place.length).toBeGreaterThan(2);
    }
  });

  it('deckt Tankstelle, Dorf, Altstadt, Hafen, Autohaus, Werkstatt und Land ab', () => {
    const text = NPCS.map((n) => n.place).join(' | ');
    for (const place of ['Tankstelle', 'Dorf', 'Altstadt', 'Hafen', 'Autohaus', 'Werkstatt', 'Land']) {
      expect(text).toContain(place);
    }
  });

  it('kennt Tag und Nacht', () => {
    expect(isNpcNight('night', 0.68)).toBe(true);
    expect(isNpcNight('day', 0.08)).toBe(false);
    expect(isNpcNight('evening', 0.42)).toBe(false);
    expect(isNpcNight('rain', 0.45)).toBe(false);
    expect(isNpcNight('day', 0.95)).toBe(true);
    expect(isNpcNight('evening', 0.7)).toBe(true);
  });
});

describe('NPC-Gespräche', () => {
  it('findet die nächste Person nur in Reichweite', () => {
    const sys = new NpcSystem(0);
    const npc = NPCS[0]!;
    expect(sys.nearest(npc.x, npc.z)?.id).toBe(npc.id);
    expect(sys.nearest(npc.x, npc.z + 20)).toBeNull();
  });

  it('zeigt Begrüßung, zwei Antworten und danach eine Reaktion', () => {
    const sys = new NpcSystem(0);
    const npc = NPCS[1]!;
    const start = sys.open(npc.id, false);
    expect(start?.text).toBe(npc.day[0]);
    expect(start?.answers).toHaveLength(2);
    expect(start?.reaction).toBeNull();
    const reward = sys.answer(0, false);
    expect(reward).toBeNull();
    const after = sys.view();
    expect(after?.answers).toBeNull();
    expect(after?.reaction).toBe(npc.answers[0].reaction);
    expect(sys.talks).toBe(1);
    sys.close();
    expect(sys.view()).toBeNull();
  });

  it('nutzt nachts andere Sprüche als tagsüber', () => {
    const sys = new NpcSystem(0);
    const npc = NPCS[2]!;
    const dayText = sys.open(npc.id, false)?.text;
    sys.close();
    const nightText = sys.open(npc.id, true)?.text;
    expect(nightText).toBe(npc.night[0]);
    expect(nightText).not.toBe(dayText);
  });

  it('gibt nur jedes vierte Gespräch etwas, Trinkgeld liegt zwischen 20 und 50 €', () => {
    const npc = NPCS[0]!;
    for (let i = 1; i <= 40; i += 1) {
      const reward = rewardForTalk(i, npc);
      if (i % NPC_REWARD_EVERY === 0) expect(reward).not.toBeNull();
      else expect(reward).toBeNull();
      if (reward?.kind === 'money') {
        expect(reward.amount).toBeGreaterThanOrEqual(20);
        expect(reward.amount).toBeLessThanOrEqual(50);
      }
    }
    const kinds = new Set<string>();
    for (let i = NPC_REWARD_EVERY; i <= NPC_REWARD_EVERY * 12; i += NPC_REWARD_EVERY) {
      kinds.add(rewardForTalk(i, npc)!.kind);
    }
    expect(kinds.has('tip')).toBe(true);
    expect(kinds.has('money')).toBe(true);
    expect(kinds.has('station') || kinds.has('race')).toBe(true);
  });

  it('zählt Gespräche und gibt beim vierten etwas', () => {
    const sys = new NpcSystem(0);
    const ids = NPCS.slice(0, 4).map((n) => n.id);
    const rewards = ids.map((id) => {
      sys.open(id, false);
      const r = sys.answer(0, false);
      sys.close();
      return r;
    });
    expect(rewards.slice(0, 3)).toEqual([null, null, null]);
    expect(rewards[3]).not.toBeNull();
    expect(sys.talks).toBe(4);
    expect(sys.isOpen()).toBe(false);
  });
});
