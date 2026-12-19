import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAME_DAY_SEC,
  GANG_OWNED_PATROL_MEMBERS,
  GANG_PATROL_MEMBERS,
  INFLUENCE_DELTAS,
  INFLUENCE_MAX,
  RAID_CAMPS,
  RAID_GUARDS,
  RAID_REWARD,
  RAID_STAGES,
  RESPECT_CAPTURE_OWNER,
  RESPECT_RAID_CAMP,
  RETALIATION_DELAY_SEC,
  RETALIATION_WAVE_COUNT,
  RETALIATION_WAVE_SIZE,
  TERRITORIES,
  applyInfluenceEvent,
  applyRaidFailure,
  applyRaidVictory,
  applyRetaliationResult,
  claimTerritoryInSave,
  createDefaultGangSave,
  inTerritory,
  nextRaidCampId,
  nextRaidStage,
  raidCampById,
  raidObjective,
  raidRadioLine,
  retaliationDue,
  retaliationWaveSize,
  sanitizeGangSave,
} from './gangData.ts';
import { DISTRICTS } from '../world/cityPlan.ts';
import { SAVE_KEY, SaveManager, sanitizeSave, type StorageLike } from '../save/SaveManager.ts';

class MemoryStorage implements StorageLike {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/* ------------------------------------------------------------------ Einfluss */

test('Einfluss: Kämpfe senken den Banden-Einfluss und heben den Spieler-Einfluss, bei 0 gehört das Revier dir', () => {
  const fresh = createDefaultGangSave();
  assert.equal(fresh.territories.neonstrip.gangInfluence, INFLUENCE_MAX);
  assert.equal(fresh.territories.neonstrip.playerInfluence, 0);
  assert.equal(fresh.territories.neonstrip.owner, 'gang');

  // Ein Kill senkt die Bande und hebt den Spieler.
  const kill = applyInfluenceEvent(fresh, 'neonstrip', 'kill', 100);
  assert.equal(kill.captured, false);
  assert.equal(kill.gangInfluence, INFLUENCE_MAX + INFLUENCE_DELTAS.kill.gang);
  assert.equal(kill.playerInfluence, INFLUENCE_DELTAS.kill.player);
  assert.equal(kill.save.territories.neonstrip.owner, 'gang');
  assert.equal(fresh.territories.neonstrip.gangInfluence, INFLUENCE_MAX, 'Original bleibt unverändert');

  // Gruppe vertreiben und Auto zerstören wirken ebenfalls.
  const routed = applyInfluenceEvent(kill.save, 'neonstrip', 'groupRout', 110);
  assert.ok(routed.gangInfluence < kill.gangInfluence);
  assert.ok(routed.playerInfluence > kill.playerInfluence);
  const car = applyInfluenceEvent(routed.save, 'neonstrip', 'carDestroy', 120);
  assert.ok(car.gangInfluence < routed.gangInfluence);

  // Einfluss der Bande auf 0 → Revier wechselt in Spielerhand.
  let save = car.save;
  let last = car;
  let now = 200;
  for (let i = 0; i < 20 && !last.captured; i += 1) {
    last = applyInfluenceEvent(save, 'neonstrip', 'kill', now);
    save = last.save;
    now += 10;
  }
  assert.equal(last.captured, true);
  const owned = save.territories.neonstrip;
  assert.equal(owned.owner, 'player');
  assert.equal(owned.gangInfluence, 0);
  assert.equal(owned.playerInfluence, INFLUENCE_MAX);
  assert.equal(owned.retakeAt, now - 10 + RETALIATION_DELAY_SEC);
  assert.equal(save.captures, 1);
  assert.equal(save.respect.neon, RESPECT_CAPTURE_OWNER);
  assert.ok(GANG_OWNED_PATROL_MEMBERS < GANG_PATROL_MEMBERS, 'eigenes Revier hat weniger Feinde');

  // Im eigenen Revier bleibt der Besitz, der Spieler-Einfluss wird nur aufgefüllt/gedeckelt.
  const again = applyInfluenceEvent(save, 'neonstrip', 'kill', now + 50);
  assert.equal(again.captured, false);
  assert.equal(again.save.territories.neonstrip.owner, 'player');
  assert.equal(again.gangInfluence, 0);
  assert.equal(again.playerInfluence, INFLUENCE_MAX);

  // Überfall auf das Lager drückt den Einfluss stark.
  const raid = applyInfluenceEvent(fresh, 'lindenpark', 'raid', 500);
  assert.equal(raid.gangInfluence, INFLUENCE_MAX + INFLUENCE_DELTAS.raid.gang);
  assert.equal(raid.captured, false);
});

/* ------------------------------------------------------------------ Überfälle */

test('Lager-Überfälle: zwei Lager in Neon Strip und Lindenpark, Planung als Marker-Stufenfolge', () => {
  assert.equal(RAID_CAMPS.length, 2);
  const ids = new Set(RAID_CAMPS.map((camp) => camp.id));
  assert.deepEqual([...ids].sort(), ['linden-lager', 'neon-lager']);
  assert.deepEqual(
    RAID_CAMPS.map((camp) => camp.territoryId).sort(),
    ['lindenpark', 'neonstrip'],
  );
  for (const camp of RAID_CAMPS) {
    assert.equal(raidCampById(camp.id)?.id, camp.id);
    assert.equal(TERRITORIES[camp.territoryId].gangId, camp.gangId);
    assert.ok(inTerritory(TERRITORIES[camp.territoryId], camp.x, camp.z), `${camp.id} außerhalb des Reviers`);
    assert.ok(inTerritory(TERRITORIES[camp.territoryId], camp.scout.x, camp.scout.z), `${camp.id} Kundschafter-Marker außerhalb`);
    const bounds = DISTRICTS[TERRITORIES[camp.territoryId].district].bounds;
    assert.ok(camp.x >= bounds.x0 && camp.x <= bounds.x1, `${camp.id} x außerhalb`);
    assert.ok(camp.z >= bounds.z0 && camp.z <= bounds.z1, `${camp.id} z außerhalb`);
    assert.equal(camp.reward, RAID_REWARD);
    assert.ok(camp.reward >= 500);
    for (const stage of RAID_STAGES) {
      const obj = raidObjective(camp, stage, 0, RAID_GUARDS);
      assert.ok(Number.isFinite(obj.x) && Number.isFinite(obj.z));
      assert.ok(obj.label.length > 3);
      const line = raidRadioLine(stage, camp);
      assert.ok(line.startsWith('Funk:'));
      assert.ok(line.includes(camp.name) || line.includes('Beute') || line.includes('Lager'));
    }
  }
  // Planung: auskundschaften → reingehen → Gegner → Beute → raus.
  assert.deepEqual([...RAID_STAGES], ['scout', 'assault', 'loot', 'escape']);
  assert.equal(nextRaidStage('scout'), 'assault');
  assert.equal(nextRaidStage('assault'), 'loot');
  assert.equal(nextRaidStage('loot'), 'escape');
  assert.equal(nextRaidStage('escape'), null);
  assert.equal(raidObjective(RAID_CAMPS[0]!, 'scout').x, RAID_CAMPS[0]!.scout.x);
  assert.equal(raidObjective(RAID_CAMPS[0]!, 'escape').x, RAID_CAMPS[0]!.escape.x);
  assert.equal(raidObjective(RAID_CAMPS[0]!, 'assault', 1, RAID_GUARDS).label.includes('1/3'), true);

  // Wiederholbar im anderen Lager.
  assert.equal(nextRaidCampId(null), 'neon-lager');
  assert.equal(nextRaidCampId('neon-lager'), 'linden-lager');
  assert.equal(nextRaidCampId('linden-lager'), 'neon-lager');
  assert.equal(raidCampById('gibt-es-nicht'), null);
});

test('Überfall-Ergebnis: Belohnung/Zähler, Einfluss-Verlust, Respekt und Übernahme inklusive', () => {
  const fresh = createDefaultGangSave();
  const done = applyRaidVictory(fresh, 'neon-lager', 1000);
  assert.equal(done.captured, false);
  assert.equal(done.save.raidsDone, 1);
  assert.equal(done.save.lastRaidCampId, 'neon-lager');
  assert.equal(done.save.territories.neonstrip.gangInfluence, INFLUENCE_MAX + INFLUENCE_DELTAS.raid.gang);
  assert.equal(done.save.territories.neonstrip.playerInfluence, INFLUENCE_DELTAS.raid.player);
  assert.equal(done.save.respect.neon, RESPECT_RAID_CAMP);

  // Nächstes Lager: das andere (Lindenpark), Einfluss dort sinkt.
  const nextId = nextRaidCampId(done.save.lastRaidCampId);
  assert.equal(nextId, 'linden-lager');
  const second = applyRaidVictory(done.save, nextId, 1100);
  assert.equal(second.save.raidsDone, 2);
  assert.equal(second.save.lastRaidCampId, 'linden-lager');
  assert.equal(second.save.territories.lindenpark.gangInfluence, INFLUENCE_MAX + INFLUENCE_DELTAS.raid.gang);
  assert.equal(second.save.territories.neonstrip.gangInfluence, done.save.territories.neonstrip.gangInfluence);

  // Fehlversuch zählt nur den Fehlzähler.
  const failed = applyRaidFailure(second.save);
  assert.equal(failed.raidsFailed, 1);
  assert.equal(failed.raidsDone, 2);

  // Bei niedrigem Einfluss bringt ein Überfall das Revier an den Spieler.
  const low = sanitizeGangSave({
    territories: { neonstrip: { owner: 'gang', gangInfluence: 30, playerInfluence: 40 } },
  });
  const captured = applyRaidVictory(low, 'neon-lager', 2000);
  assert.equal(captured.captured, true);
  assert.equal(captured.save.territories.neonstrip.owner, 'player');
  assert.equal(captured.save.territories.neonstrip.gangInfluence, 0);
  assert.equal(captured.save.territories.neonstrip.playerInfluence, INFLUENCE_MAX);
  assert.equal(captured.save.raidsDone, 1);
  assert.equal(captured.save.lastRaidCampId, 'neon-lager');
});

/* ------------------------------------------------------------------ Rückeroberung */

test('Verteidigung: Rückeroberung nach 3 Spieltagen, 2 Wellen, Sieg hebt Spieler-Einfluss, Niederlage setzt zurück', () => {
  assert.equal(GAME_DAY_SEC, 1200);
  assert.equal(RETALIATION_DELAY_SEC, GAME_DAY_SEC * 3);
  assert.ok(RETALIATION_WAVE_COUNT >= 2);
  assert.equal(RETALIATION_WAVE_SIZE, 3);
  assert.equal(retaliationWaveSize(0), 3);
  assert.equal(retaliationWaveSize(1), 4);
  assert.ok(retaliationWaveSize(1) > retaliationWaveSize(0));

  const claimed = claimTerritoryInSave(createDefaultGangSave(), 'lindenpark', 1000);
  const dueBefore = 1000 + GAME_DAY_SEC * 3;
  assert.equal(retaliationDue(claimed.territories.lindenpark, dueBefore - 1, 'neutral', true), false);
  assert.equal(retaliationDue(claimed.territories.lindenpark, dueBefore, 'neutral', true), true);

  // Eigener Einfluss unter 100 steigt durch eine abgewehrte Welle.
  const partial = sanitizeGangSave({
    ...claimed,
    territories: {
      ...claimed.territories,
      lindenpark: { ...claimed.territories.lindenpark, playerInfluence: 40, gangInfluence: 0 },
    },
  });
  const defended = applyRetaliationResult(partial, 'lindenpark', 'defended', dueBefore + 100);
  assert.equal(defended.territories.lindenpark.owner, 'player');
  assert.equal(defended.territories.lindenpark.playerInfluence, 40 + INFLUENCE_DELTAS.defenseWin.player);
  assert.equal(defended.territories.lindenpark.gangInfluence, 0);
  assert.equal(defended.defenseWins, 1);
  assert.equal(defended.territories.lindenpark.retakeAt, dueBefore + 100 + RETALIATION_DELAY_SEC);
  assert.ok(defended.respect.linden < claimed.respect.linden, 'Respekt sinkt bei Verteidigung');

  // Verlorene Verteidigung: Bande übernimmt wieder, Einfluss startet neu.
  const lost = applyRetaliationResult(claimed, 'lindenpark', 'lost', dueBefore + 100);
  assert.equal(lost.territories.lindenpark.owner, 'gang');
  assert.equal(lost.territories.lindenpark.gangInfluence, INFLUENCE_MAX);
  assert.equal(lost.territories.lindenpark.playerInfluence, 0);
  assert.equal(lost.territories.lindenpark.retakeAt, 0);
});

/* ------------------------------------------------------------------ Save */

test('Save: Einfluss, Überfälle und Altbestand additiv, kaputte Werte begrenzt', () => {
  // Altes Save ohne Einfluss-Felder: Besitz leitet den Einfluss ab.
  const legacy = sanitizeGangSave({
    respect: { kronen: 5, neon: 0, linden: 0 },
    territories: {
      kronenmarkt: { owner: 'gang', capturedAt: 0, lastIncomeAt: 0, retakeAt: 0 },
      neonstrip: { owner: 'player', capturedAt: 300, lastIncomeAt: 400, retakeAt: 900 },
    },
  });
  assert.equal(legacy.territories.kronenmarkt.gangInfluence, INFLUENCE_MAX);
  assert.equal(legacy.territories.kronenmarkt.playerInfluence, 0);
  assert.equal(legacy.territories.neonstrip.gangInfluence, 0);
  assert.equal(legacy.territories.neonstrip.playerInfluence, INFLUENCE_MAX);
  assert.equal(legacy.raidsDone, 0);
  assert.equal(legacy.raidsFailed, 0);
  assert.equal(legacy.lastRaidCampId, null);

  // Vollständiges altes Save ohne gangs lädt weiter.
  const oldSave = sanitizeSave({ version: 2, player: { cash: 777 } });
  assert.equal(oldSave.gangs.territories.kronenmarkt.gangInfluence, INFLUENCE_MAX);
  assert.equal(oldSave.gangs.raidsDone, 0);

  // Neue Werte bleiben erhalten, kaputte werden begrenzt.
  const restored = sanitizeGangSave({
    territories: {
      kronenmarkt: { owner: 'gang', gangInfluence: 55, playerInfluence: 35 },
      neonstrip: { owner: 'player', gangInfluence: 80, playerInfluence: 0 },
      lindenpark: { owner: 'gang', gangInfluence: -20, playerInfluence: 999 },
    },
    raidsDone: 3,
    raidsFailed: 2,
    groupsRouted: 4,
    lastRaidCampId: 'linden-lager',
  });
  assert.equal(restored.territories.kronenmarkt.gangInfluence, 55);
  assert.equal(restored.territories.kronenmarkt.playerInfluence, 35);
  assert.equal(restored.territories.neonstrip.owner, 'player');
  assert.equal(restored.territories.neonstrip.gangInfluence, 0);
  assert.ok(restored.territories.neonstrip.playerInfluence >= 1);
  assert.equal(restored.territories.lindenpark.gangInfluence, 1);
  assert.equal(restored.territories.lindenpark.playerInfluence, INFLUENCE_MAX - 1);
  assert.equal(restored.raidsDone, 3);
  assert.equal(restored.raidsFailed, 2);
  assert.equal(restored.groupsRouted, 4);
  assert.equal(restored.lastRaidCampId, 'linden-lager');
  assert.equal(sanitizeGangSave({ lastRaidCampId: 'quatsch' }).lastRaidCampId, null);
});

test('SaveManager: Einfluss- und Überfall-Felder über updateGangs speichern und neu laden', () => {
  const storage = new MemoryStorage();
  const manager = new SaveManager({ storage, browserTimer: false });
  const base = manager.state.gangs;
  const victory = applyRaidVictory(base, 'neon-lager', 500);
  manager.updateGangs(victory.save);
  manager.save('manual');
  const raw = JSON.parse(storage.getItem(SAVE_KEY) ?? '{}');
  assert.equal(raw.gangs.raidsDone, 1);
  assert.equal(raw.gangs.lastRaidCampId, 'neon-lager');
  assert.equal(raw.gangs.territories.neonstrip.gangInfluence, INFLUENCE_MAX + INFLUENCE_DELTAS.raid.gang);
  assert.equal(raw.gangs.territories.neonstrip.playerInfluence, INFLUENCE_DELTAS.raid.player);
  const reloaded = new SaveManager({ storage, browserTimer: false });
  assert.equal(reloaded.state.gangs.raidsDone, 1);
  assert.equal(reloaded.state.gangs.territories.neonstrip.gangInfluence, INFLUENCE_MAX + INFLUENCE_DELTAS.raid.gang);
  assert.equal(reloaded.state.gangs.territories.neonstrip.playerInfluence, INFLUENCE_DELTAS.raid.player);
});
