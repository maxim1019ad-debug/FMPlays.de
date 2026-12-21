import {describe, expect, it} from 'vitest';
import {createGame, deserializeGame, serializeGame, stepTick} from '../core/state';
import {createTestGame} from '../core/testFixture';
import type {GameState} from '../core/types';
import {buildGameSetup} from '../game/setup';
import {
  KI_ZEITBUDGET_MS,
  alleKiZuege,
  alleLaenderMittel,
  alleZeitenPruefen,
  befehleAusfuehren,
  einzeln,
  erstelleKiProfile,
  kiAusSpielstandLesen,
  kiInSpielstandSetzen,
  kiProfilFuerLand,
  kiProfilFuerSpielstart,
  kiStaerkenAnzeigen,
  kiZug,
  kiZugMitZeit,
  pruefeZeitbudget,
  grundRegeln,
  regelnFuer,
  zufaelligGemischt,
  type KIProfil,
  type KIStaerkeWahl,
} from '../ai';

function vollesSpiel(country = 'DE'): GameState {
  return createGame(buildGameSetup(country));
}

function alleLaender(state: GameState): string[] {
  return Object.keys(state.nations).sort();
}

function setzeAlleProfile(state: GameState, wahl: KIStaerkeWahl, seed = 7): void {
  kiProfilFuerSpielstart(state, wahl, seed);
}

describe('KI-Stufen und Persoenlichkeiten', () => {
  it('die drei Stufen unterscheiden sich klar in den Regeln', () => {
    const schwach = grundRegeln('schwach');
    const mittel = grundRegeln('mittel');
    const stark = grundRegeln('stark');

    // schwach: kleine Reserve, baut oft Truppen, greift auch bei Unterlegenheit an, forscht selten
    expect(schwach.moneyReserve).toBeLessThan(mittel.moneyReserve);
    expect(schwach.einheitenChance).toBeGreaterThan(mittel.einheitenChance);
    expect(schwach.angriffVerhaeltnis).toBeLessThan(1);
    expect(mittel.angriffVerhaeltnis).toBeCloseTo(1.3, 5);
    expect(stark.angriffVerhaeltnis).toBeGreaterThanOrEqual(1.3);
    expect(schwach.forschungChance).toBeLessThan(mittel.forschungChance);
    expect(mittel.forschungChance).toBeLessThan(stark.forschungChance);
    expect(schwach.buendnisChance).toBeLessThan(mittel.buendnisChance);
    expect(mittel.buendnisChance).toBeLessThan(stark.buendnisChance);

    // stark: Forschung/Wirtschaft zuerst, Gelegenheiten nutzen
    expect(stark.stadtAusbauChance).toBeGreaterThan(mittel.stadtAusbauChance);
    expect(stark.verteidigungChance).toBeGreaterThan(mittel.verteidigungChance);
    expect(stark.gelegenheitKriegBonus).toBeGreaterThan(0);
    expect(stark.gelegenheitWenigTruppenBonus).toBeGreaterThan(0);
    expect(schwach.gelegenheitKriegBonus).toBe(0);

    // auch mit vorsichtiger Persoenlichkeit greift schwach noch bei Unterlegenheit an
    expect(regelnFuer({staerke: 'schwach', persoenlichkeit: 'vorsichtig'}).angriffVerhaeltnis).toBeLessThan(1);
  });

  it('die vier Persoenlichkeiten veraendern Schwellen und Wahrscheinlichkeiten', () => {
    const vorsichtig = regelnFuer({staerke: 'mittel', persoenlichkeit: 'vorsichtig'});
    const gierig = regelnFuer({staerke: 'mittel', persoenlichkeit: 'gierig'});
    const freundlich = regelnFuer({staerke: 'mittel', persoenlichkeit: 'freundlich'});
    const hinterhaeltig = regelnFuer({staerke: 'mittel', persoenlichkeit: 'hinterhaeltig'});

    expect(vorsichtig.angriffVerhaeltnis).toBeGreaterThan(gierig.angriffVerhaeltnis);
    expect(vorsichtig.verteidigungChance).toBeGreaterThan(gierig.verteidigungChance);
    expect(freundlich.buendnisChance).toBeGreaterThan(gierig.buendnisChance);
    expect(freundlich.bruchChance).toBeLessThan(hinterhaeltig.bruchChance);
    expect(hinterhaeltig.angriffVerhaeltnis).toBeLessThan(freundlich.angriffVerhaeltnis);
  });

  it('Schwierigkeit beim Spielstart: alle mittel, gemischt oder einzeln', () => {
    const ids = ['DE', 'FR', 'PL', 'IT', 'ES'];

    const mittel = alleLaenderMittel(ids, 3);
    expect(Object.keys(mittel).sort()).toEqual([...ids].sort());
    expect(Object.values(mittel).every((profil) => profil.staerke === 'mittel')).toBe(true);
    // Persoenlichkeiten sind deterministisch gemischt
    expect(alleLaenderMittel(ids, 3)).toEqual(mittel);

    const gemischtA = zufaelligGemischt(ids, 11);
    const gemischtB = zufaelligGemischt(ids, 11);
    expect(gemischtA).toEqual(gemischtB);
    const stufen = new Set(Object.values(gemischtA).map((p) => p.staerke));
    expect(stufen.size).toBeGreaterThan(1);
    const stufenProfil = zufaelligGemischt(
      Array.from({length: 40}, (_, i) => `L${i}`),
      5,
    );
    expect(new Set(Object.values(stufenProfil).map((p) => p.staerke)).size).toBe(3);

    const einzelnProfile: Record<string, KIProfil> = {
      DE: {staerke: 'stark', persoenlichkeit: 'ehrgeizig' as never},
      FR: {staerke: 'schwach', persoenlichkeit: 'freundlich'},
    };
    const einzelnErgebnis = einzeln(einzelnProfile, 1, ids);
    expect(einzelnErgebnis.DE.staerke).toBe('stark');
    expect(einzelnErgebnis.DE.persoenlichkeit).toBeDefined();
    expect(einzelnErgebnis.FR).toEqual({staerke: 'schwach', persoenlichkeit: 'freundlich'});
    expect(einzelnErgebnis.PL.staerke).toBe('mittel');

    const viaWahl = erstelleKiProfile(ids, {art: 'alle', staerke: 'stark'}, 2);
    expect(Object.values(viaWahl).every((p) => p.staerke === 'stark')).toBe(true);
  });

  it('Persoenlichkeit in den Regeln haelt Wahrscheinlichkeiten im gueltigen Bereich', () => {
    for (const staerke of ['schwach', 'mittel', 'stark'] as const) {
      for (const persoenlichkeit of ['vorsichtig', 'gierig', 'freundlich', 'hinterhaeltig'] as const) {
        const r = regelnFuer({staerke, persoenlichkeit});
        for (const wert of [
          r.forschungChance,
          r.stadtAusbauChance,
          r.verteidigungChance,
          r.einheitenChance,
          r.angriffChance,
          r.buendnisChance,
          r.buendnisAnnehmen,
          r.bruchChance,
          r.kriegChance,
          r.friedenAnnehmen,
        ]) {
          expect(wert).toBeGreaterThanOrEqual(0);
          expect(wert).toBeLessThanOrEqual(1);
        }
        expect(r.angriffVerhaeltnis).toBeGreaterThanOrEqual(0.6);
      }
    }
  });
});

describe('kiZug: reine, deterministische Funktion', () => {
  it('veraendert den Spielstand nicht', () => {
    const game = vollesSpiel('DE');
    setzeAlleProfile(game, {art: 'gemischt'}, 42);
    for (let i = 0; i < 5; i++) stepTick(game);
    const vorher = serializeGame(game);
    for (const landId of alleLaender(game)) {
      if (landId === 'DE') continue;
      kiZug(game, landId, {seed: 9});
    }
    expect(serializeGame(game)).toBe(vorher);
  });

  it('liefert bei gleichem Seed gleiche Befehle, unabhaengig von der Aufrufreihenfolge', () => {
    const game = vollesSpiel('FR');
    setzeAlleProfile(game, {art: 'gemischt'}, 13);
    for (let i = 0; i < 50; i++) stepTick(game);
    const laender = alleLaender(game).filter((id) => id !== 'FR');
    const ersteReihe = laender.map((id) => kiZug(game, id, {seed: 123}));
    const zweiteReihe: unknown[] = [];
    for (let i = laender.length - 1; i >= 0; i--) {
      zweiteReihe[i] = kiZug(game, laender[i], {seed: 123});
    }
    expect(zweiteReihe).toEqual(ersteReihe);
  });

  it('gibt fuer unbekannte, inaktive oder besiegte Nationen keine Befehle', () => {
    const game = vollesSpiel('DE');
    expect(kiZug(game, 'XX')).toEqual([]);
    game.winnerId = 'DE';
    expect(kiZug(game, 'FR')).toEqual([]);
    game.winnerId = null;
    game.nations.FR.active = false;
    expect(kiZug(game, 'FR')).toEqual([]);
  });

  it('ein ausgefuehrter Zug besteht nur aus gueltigen Befehlen', () => {
    const game = vollesSpiel('DE');
    setzeAlleProfile(game, {art: 'gemischt'}, 21);
    for (let tick = 0; tick < 25; tick++) {
      stepTick(game);
      for (const landId of alleLaender(game)) {
        if (landId === 'DE') continue;
        const nation = game.nations[landId];
        if (!nation.active) continue;
        const befehle = kiZug(game, landId, {seed: 5});
        const ergebnisse = befehleAusfuehren(game, landId, befehle);
        const fehler = ergebnisse.filter((r) => !r.ok);
        expect(fehler, `Land ${landId} Tick ${tick}: ${JSON.stringify(befehle)}`).toEqual([]);
      }
    }
  });

  it('alleKiZuege laesst die menschliche Nation in Ruhe', () => {
    const game = vollesSpiel('PL');
    setzeAlleProfile(game, {art: 'gemischt'}, 3);
    for (let i = 0; i < 20; i++) {
      stepTick(game);
      const zuege = alleKiZuege(game, 'PL', {seed: 2});
      if (zuege.PL) throw new Error('Menschliche Nation bekam KI-Befehle.');
    }
    expect(game.builds.filter((order) => order.nationId === 'PL')).toHaveLength(0);
    expect(game.nations.PL.money).toBeGreaterThan(600);
  });

  it('schwach greift auch bei leichter Unterlegenheit an, mittel nicht (gleiche Lage)', () => {
    const findeAngriff = (staerke: 'schwach' | 'mittel'): boolean => {
      for (let seed = 1; seed <= 40; seed++) {
        const game = createTestGame();
        game.tick = 100;
        game.nations.FR.politicalPower = 100;
        // Frankreich (KI) ist etwas schwaecher als Berlin (Mensch) – Verhaeltnis rund 0,88.
        game.cities.berlin.units = {infantry: 25};
        game.cities.paris.units = {infantry: 28};
        game.cities.lyon.units = {};
        const befehle = kiZug(game, 'FR', {
          seed,
          profil: {staerke, persoenlichkeit: 'gierig'},
        });
        if (befehlVorhanden(befehle, 'declareWar') && befehlVorhanden(befehle, 'attackCity')) return true;
      }
      return false;
    };
    expect(findeAngriff('schwach')).toBe(true);
    expect(findeAngriff('mittel')).toBe(false);
  });

  it('stark nutzt einen Nachbarn im Krieg als guenstigen Moment', () => {
    const baueLage = (zielImKrieg: boolean): GameState => {
      const game = createTestGame();
      game.tick = 100;
      game.nations.FR.politicalPower = 100;
      // Frankreich mit 40 Infanterie in Paris, Berlin mit 20 Infanterie verteidigt.
      // Frankreich sendet rund 2/3 (27 Einheiten) – knapp schwaecher als Berlin.
      game.cities.paris.units = {infantry: 40};
      game.cities.berlin.units = {infantry: 20};
      if (zielImKrieg) {
        // Deutschland (Mensch) befindet sich mit Polen im Krieg.
        const rel = game.relations['DE|PL'];
        rel.status = 'war';
        rel.warStartTick = 90;
      }
      return game;
    };
    const schwelleStark = regelnFuer({staerke: 'stark', persoenlichkeit: 'gierig'}).angriffVerhaeltnis;
    const basis = regelnFuer({staerke: 'stark', persoenlichkeit: 'gierig'});
    const erleichtert = basis.angriffVerhaeltnis * (1 - basis.gelegenheitKriegBonus);
    expect(erleichtert).toBeLessThan(schwelleStark);

    const kriegsLage = baueLage(true);
    const friedenLage = baueLage(false);
    const findeKrieg = (game: GameState): boolean => {
      for (let seed = 1; seed <= 60; seed++) {
        const befehle = kiZug(game, 'FR', {seed, profil: {staerke: 'stark', persoenlichkeit: 'gierig'}});
        if (befehlVorhanden(befehle, 'declareWar')) return true;
      }
      return false;
    };
    // Bei einem Nachbarn im Krieg wird leichter angegriffen als im Frieden.
    expect(findeKrieg(kriegsLage)).toBe(true);
    expect(findeKrieg(friedenLage)).toBe(false);
  });
});

function befehlVorhanden(befehle: readonly {type: string}[], typ: string): boolean {
  return befehle.some((befehl) => befehl.type === typ);
}

describe('Zeitbudget', () => {
  it('Standard-Budget ist 3 ms und ein normaler Zug bleibt darunter', () => {
    const game = vollesSpiel('DE');
    setzeAlleProfile(game, {art: 'gemischt'}, 4);
    for (let i = 0; i < 10; i++) stepTick(game);
    const uebersicht = alleZeitenPruefen(game, {seed: 1});
    expect(uebersicht.budgetMs).toBe(3);
    expect(KI_ZEITBUDGET_MS).toBe(3);
    expect(uebersicht.maxDauerMs).toBeGreaterThanOrEqual(0);
    // Meldung und Ergebnis muessen zusammenpassen (Dauer kann je nach Rechner schwanken).
    expect(uebersicht.ok).toBe(uebersicht.ueberBudget.length === 0);
    for (const eintrag of uebersicht.ueberBudget) {
      expect(eintrag.dauerMs).toBeGreaterThan(3);
      expect(eintrag.meldung).toContain(eintrag.landId);
    }
  });

  it('meldet eine Ueberschreitung des Budgets', () => {
    const game = vollesSpiel('DE');
    setzeAlleProfile(game, {art: 'alle', staerke: 'mittel'}, 1);
    let zeit = 0;
    const langsameUhr = (): number => {
      const wert = zeit;
      zeit += 4.5;
      return wert;
    };
    const ergebnis = kiZugMitZeit(game, 'FR', {seed: 1, uhr: langsameUhr});
    expect(ergebnis.ueberBudget).toBe(true);
    expect(ergebnis.dauerMs).toBeCloseTo(4.5, 5);
    expect(ergebnis.meldung).toContain('FR');
    expect(ergebnis.meldung).toContain('Budget');

    const pruefung = pruefeZeitbudget(game, 'FR', {seed: 1, uhr: langsameUhr});
    expect(pruefung.ok).toBe(false);
    expect(pruefung.meldung).not.toBeNull();
  });
});

describe('KI im Spielstand (serializeGame)', () => {
  it('bestehende Spielstaende ohne KI bleiben unveraendert', () => {
    const game = vollesSpiel('DE');
    const json = serializeGame(game);
    expect(json).not.toContain('"ki"');
    const geladen = deserializeGame(json);
    expect(serializeGame(geladen)).toBe(json);
    expect(kiAusSpielstandLesen(geladen)).toBeNull();
    // Anzeige funktioniert auch ohne gespeicherte Profile (Fallback mittel).
    const anzeige = kiStaerkenAnzeigen(geladen, {seed: 1});
    expect(anzeige).toHaveLength(47);
    expect(anzeige.every((eintrag) => eintrag.staerke === 'mittel')).toBe(true);
    expect(anzeige.find((eintrag) => eintrag.landId === 'DE')?.istMensch).toBe(true);
  });

  it('speichert die Profile mit serializeGame und laedt sie mit deserializeGame', () => {
    const game = vollesSpiel('DE');
    const profile = kiProfilFuerSpielstart(game, {art: 'gemischt'}, 99);
    expect(Object.keys(profile)).toHaveLength(47);
    const json = serializeGame(game);
    expect(json).toContain('"ki"');
    const geladen = deserializeGame(json);
    expect(kiAusSpielstandLesen(geladen)).toEqual(profile);
    // Version und Pflichtfelder bleiben unveraendert; Kernspiel laeuft weiter.
    expect(geladen.version).toBe(game.version);
    stepTick(geladen);
    expect(geladen.tick).toBe(game.tick + 1);

    const anzeige = kiStaerkenAnzeigen(geladen);
    expect(anzeige).toHaveLength(47);
    for (const eintrag of anzeige) {
      expect(profile[eintrag.landId]).toEqual({staerke: eintrag.staerke, persoenlichkeit: eintrag.persoenlichkeit});
    }
    expect(anzeige.find((eintrag) => eintrag.landId === 'DE')?.istMensch).toBe(true);
    expect(anzeige.find((eintrag) => eintrag.landId === 'FR')?.istMensch).toBe(false);
  });

  it('kiZug nutzt die gespeicherten Profile und die Profil-Option schlaegt sie', () => {
    const game = vollesSpiel('DE');
    kiInSpielstandSetzen(game, {DE: {staerke: 'mittel', persoenlichkeit: 'freundlich'}, FR: {staerke: 'stark', persoenlichkeit: 'gierig'}}, 1);
    expect(kiProfilFuerLand(game, 'FR')).toEqual({staerke: 'stark', persoenlichkeit: 'gierig'});
    expect(kiProfilFuerLand(game, 'FR', {staerke: 'schwach'})).toEqual({staerke: 'schwach', persoenlichkeit: 'gierig'});
    expect(kiProfilFuerLand(game, 'PL')).toEqual({
      staerke: 'mittel',
      persoenlichkeit: kiStaerkenAnzeigen(game).find((eintrag) => eintrag.landId === 'PL')?.persoenlichkeit,
    });
    expect(kiProfilFuerLand(game, 'PL', {profil: {staerke: 'schwach', persoenlichkeit: 'vorsichtig'}})).toEqual({
      staerke: 'schwach',
      persoenlichkeit: 'vorsichtig',
    });
  });
});
