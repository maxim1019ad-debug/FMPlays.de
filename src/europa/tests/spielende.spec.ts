import {describe, expect, it} from 'vitest';
import {createGame, stepTick} from '../core/state';
import {HUMAN_PLAYER_ID, buildGameSetup} from '../game/setup';
import {laenderMitStaedten, spielendePruefen, spielendeZeilen, staedteAnzahl, truppenAnzahl} from '../game/spielende';

function eigenesLand(game: ReturnType<typeof createGame>): string {
  return game.playerNation[HUMAN_PLAYER_ID];
}

describe('Spielende: Sieg und Niederlage (spielende.ts)', () => {
  it('mitten im Spiel gibt es kein Ende', () => {
    const game = createGame(buildGameSetup('DE'));
    stepTick(game);
    expect(spielendePruefen(game, 'DE')).toBeNull();
    expect(spielendePruefen(game, null)).toBeNull();
  });

  it('Sieg, wenn das eigene Land alle Städte hält', () => {
    const game = createGame(buildGameSetup('DE'));
    const eigene = eigenesLand(game);
    for (const city of Object.values(game.cities)) city.ownerId = eigene;
    for (const nation of Object.values(game.nations)) {
      if (nation.id !== eigene) nation.active = false;
    }
    game.nations[eigene].technologies = ['infantry1'];
    game.tick = 41;
    const ende = spielendePruefen(game, eigene);
    expect(ende).not.toBeNull();
    if (!ende) return;
    expect(ende.art).toBe('sieg');
    expect(ende.titel).toBe('Sieg!');
    expect(ende.landName).toBe('Deutschland');
    expect(ende.tage).toBe(42);
    expect(ende.staedte).toBe(327);
    expect(ende.truppen).toBe(truppenAnzahl(game, eigene));
    expect(ende.text).toContain('Deutschland');
    expect(ende.text).toContain('42');
    const zeilen = spielendeZeilen(ende);
    expect(zeilen.map((z) => z.label)).toEqual(['Land', 'Tage', 'Städte', 'Truppen']);
    expect(zeilen[0].wert).toBe('Deutschland');
  });

  it('Niederlage, wenn das eigene Land keine Städte mehr hat', () => {
    const game = createGame(buildGameSetup('DE'));
    const eigene = eigenesLand(game);
    const sieger = Object.values(game.nations).find((n) => n.id !== eigene)!;
    for (const city of Object.values(game.cities)) {
      if (city.ownerId === eigene) {
        city.ownerId = sieger.id;
        city.units = {};
      }
    }
    game.nations[eigene].active = false;
    game.tick = 9;

    const ende = spielendePruefen(game, eigene);
    expect(ende).not.toBeNull();
    if (!ende) return;
    expect(ende.art).toBe('niederlage');
    expect(ende.titel).toBe('Niederlage');
    expect(ende.staedte).toBe(0);
    expect(ende.truppen).toBe(0);
    expect(ende.tage).toBe(10);
    expect(ende.landName).toBe('Deutschland');
  });

  it('Niederlage, wenn ein anderes Land allein übrig ist (auch ohne winnerId)', () => {
    const game = createGame(buildGameSetup('FR'));
    const eigene = eigenesLand(game);
    const sieger = Object.values(game.nations).find((n) => n.id !== eigene)!;
    // Alle Städte außer zwei an das Siegerland geben, die eigene Nation behält eine.
    const eigeneStaedte = Object.values(game.cities).filter((c) => c.ownerId === eigene);
    for (const city of Object.values(game.cities)) {
      if (city.ownerId !== eigene && city.ownerId !== sieger.id) city.ownerId = sieger.id;
    }
    for (const city of eigeneStaedte.slice(1)) city.ownerId = sieger.id;
    // Die übrigen Nationen haben keine Städte mehr, das eigene noch eine.
    expect(laenderMitStaedten(game)).toEqual([eigene, sieger.id].sort());
    expect(spielendePruefen(game, eigene)).toBeNull();

    // Jetzt verliert das eigene Land die letzte Stadt: nur der Sieger bleibt.
    eigeneStaedte[0].ownerId = sieger.id;
    eigeneStaedte[0].units = {};
    game.nations[eigene].active = false;
    const ende = spielendePruefen(game, eigene);
    expect(ende?.art).toBe('niederlage');
    expect(ende?.gewinnerName).toBe(sieger.name);
    expect(ende?.staedte).toBe(0);
  });

  it('Sieg über winnerId, wenn der Spielstand schon entschieden ist', () => {
    const game = createGame(buildGameSetup('PL'));
    const eigene = eigenesLand(game);
    game.winnerId = eigene;
    const ende = spielendePruefen(game, eigene);
    expect(ende?.art).toBe('sieg');
    expect(ende?.gewinnerId).toBe(eigene);
  });

  it('zählt Städte und Truppen korrekt', () => {
    const game = createGame(buildGameSetup('DE'));
    const eigene = eigenesLand(game);
    const anzahl = staedteAnzahl(game, eigene);
    expect(anzahl).toBeGreaterThan(0);
    expect(truppenAnzahl(game, eigene)).toBeGreaterThan(0);
    expect(spielendePruefen(game, 'XX')).toBeNull();
  });
});
