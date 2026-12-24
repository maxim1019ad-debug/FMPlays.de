import { describe, expect, it } from 'vitest';
import { applyCommand } from '../../core/state.ts';
import { createTestGame } from '../../core/testFixture.ts';
import { getRelation } from '../../core/diplomacy.ts';
import { TECHS, UNIT_TYPES, totalUnits } from '../../core/balance.ts';
import type { GameState, UnitType } from '../../core/types.ts';
import { truppenZielPruefen } from '../../actions/truppen.ts';
import { FakeWelt, fakeClient, type FakeClient } from '../../net/testFakeSupabase.ts';
import { erstelleMehrspielerSession } from '../session.ts';
import type { MehrspielerOptionen, MehrspielerSession } from '../typen.ts';
import { erstelleMpSteuerung, type MpSteuerung, type MpSteuerungOptionen } from '../ui/steuerung.ts';
import {
  alleEinheitenWaehlen,
  angriffQuellen,
  angriffZielLage,
  auswahlAendern,
  diplomatieRaumListe,
  forschungRaumLage,
  forschungsStartBefehl,
  friedensAngebotPruefen,
  raumBefehle,
  truppenAuftragPruefen,
  truppenWahlLage,
} from '../ui/raumModel.ts';

const T0 = 3_000_000;

function festerZufall(start: number): () => number {
  let seed = start;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

async function warte(runden = 20): Promise<void> {
  for (let i = 0; i < runden; i += 1) {
    await new Promise((aufloesen) => setTimeout(aufloesen, 0));
  }
}

function speicherAttrappe(): MpSteuerungOptionen['speicher'] {
  const daten: Record<string, string> = {};
  return {
    getItem: (key) => (key in daten ? daten[key]! : null),
    setItem: (key, wert) => {
      daten[key] = wert;
    },
  };
}

interface Aufbau {
  steuerung: MpSteuerung;
  fake: FakeClient;
  session: MehrspielerSession;
}

async function baueSpieler(
  welt: FakeWelt,
  uhr: { jetzt: number },
  name: string,
  land: string,
  raumcode?: string,
): Promise<Aufbau> {
  const fake = fakeClient(welt);
  let nr = 0;
  let sessionRef: MehrspielerSession | null = null;
  const steuerung = erstelleMpSteuerung({
    client: fake,
    speicher: speicherAttrappe(),
    jetzt: () => uhr.jetzt,
    intervallMs: 0,
    basisUrl: () => 'https://fmplays.de/europa',
    erstelleSession: async (optionen: MehrspielerOptionen) => {
      nr += 1;
      const session = await erstelleMehrspielerSession({
        ...optionen,
        zufall: festerZufall(nr * 7919),
        taktAutomatisch: false,
      });
      sessionRef = session;
      return session;
    },
    sessionExtra: { taktAutomatisch: false },
  });
  steuerung.formularOeffnen();
  steuerung.nameSetzen(name);
  steuerung.landSetzen(land);
  if (raumcode) {
    steuerung.raumcodeEingabeSetzen(raumcode);
    await steuerung.raumBeitreten();
  } else {
    await steuerung.raumAnlegen();
  }
  if (!sessionRef) throw new Error('Session fehlt');
  return { steuerung, fake, session: sessionRef };
}

async function starteRunde(welt: FakeWelt, uhr: { jetzt: number }): Promise<{
  host: Aufbau;
  gast: Aufbau;
  hostSession: MehrspielerSession;
  gastSession: MehrspielerSession;
}> {
  const host = await baueSpieler(welt, uhr, 'Max', 'de');
  const code = host.steuerung.zustand().code!;
  uhr.jetzt += 1000;
  const gast = await baueSpieler(welt, uhr, 'Ben', 'fr', code);
  const hostSession = host.session;
  const gastSession = gast.session;
  await host.steuerung.spielStarten();
  await hostSession.starte();
  await gastSession.starte();
  await warte();
  await hostSession.tickJetzt();
  await warte();
  await gast.steuerung.aktualisiere();
  return { host, gast, hostSession, gastSession };
}

async function hostTick(
  hostSession: MehrspielerSession,
  gast: Aufbau,
  host: Aufbau,
): Promise<void> {
  await hostSession.tickJetzt();
  await warte();
  await gast.steuerung.aktualisiere();
  await host.steuerung.aktualisiere();
}

function findeEigenesPaar(state: GameState, nationId: string): { from: string; to: string; unit: UnitType } {
  for (const city of Object.values(state.cities)) {
    if (city.ownerId !== nationId) continue;
    if (totalUnits(city.units) <= 0) continue;
    const unit = UNIT_TYPES.find((t) => (city.units[t] ?? 0) > 0);
    if (!unit) continue;
    for (const nid of city.neighbors) {
      const ziel = state.cities[nid];
      if (ziel && ziel.ownerId === nationId) return { from: city.id, to: ziel.id, unit };
    }
  }
  throw new Error('Kein eigenes Nachbarpaar gefunden');
}

function findeFremdesNachbarPaar(
  state: GameState,
  nationId: string,
  ausser?: string,
): { from: string; to: string; land: string; unit: UnitType } {
  for (const city of Object.values(state.cities)) {
    if (city.ownerId !== nationId) continue;
    if (totalUnits(city.units) <= 0) continue;
    const unit = UNIT_TYPES.find((t) => (city.units[t] ?? 0) > 0);
    if (!unit) continue;
    for (const nid of city.neighbors) {
      const ziel = state.cities[nid];
      if (!ziel || ziel.ownerId === nationId) continue;
      const owner = state.nations[ziel.ownerId];
      if (!owner || !owner.active) continue;
      if (ausser && ziel.ownerId === ausser) continue;
      return { from: city.id, to: ziel.id, land: ziel.ownerId, unit };
    }
  }
  throw new Error('Kein fremdes Nachbarpaar gefunden');
}

describe('Raum-Modell: Truppen, Diplomatie und Forschung mit Regeln aus actions/core', () => {
  it('Truppenwahl: eigene Stadt = Truppen schicken, fremde Stadt im Krieg = Angreifen, mit Grund', () => {
    const state = createTestGame();
    expect(alleEinheitenWaehlen(state, 'berlin')).toEqual({ infantry: 15 });
    expect(angriffQuellen(state, 'DE', 'paris').map((q) => q.fromCityId).sort()).toEqual(['berlin', 'hamburg']);

    // Ohne Auswahl ist jedes Ziel gesperrt und nennt den Grund.
    const leer = truppenWahlLage(state, 'DE', 'berlin', {});
    expect(leer).not.toBeNull();
    const hamburgLeer = leer!.ziele.find((z) => z.toCityId === 'hamburg');
    expect(hamburgLeer).toMatchObject({ art: 'move', erreichbar: false });
    expect(hamburgLeer!.reason).toContain('Keine Truppen');

    // Auswahl 5 Infanterie: Hamburg erreichbar, Paris ohne Krieg gesperrt mit Grund.
    const wahl = truppenWahlLage(state, 'DE', 'berlin', { infantry: 5 });
    expect(wahl!.gesamt).toBe(5);
    expect(wahl!.einheiten.map((e) => e.unit)).toEqual(['infantry']);
    const hamburg = wahl!.ziele.find((z) => z.toCityId === 'hamburg');
    expect(hamburg).toMatchObject({ art: 'move', erreichbar: true, ticks: 1, reason: null });
    const paris = wahl!.ziele.find((z) => z.toCityId === 'paris');
    expect(paris).toMatchObject({ art: 'attack', erreichbar: false });
    expect(paris!.reason).toContain('Kein Krieg');

    // Zu viele Truppen: gesperrt mit Grund.
    const zuViel = truppenAuftragPruefen(state, 'DE', 'berlin', 'hamburg', { infantry: 16 });
    expect(zuViel.ok).toBe(false);
    expect(zuViel.reason).toContain('Nicht genug Infanterie');
    expect(zuViel.command).toBeNull();

    // Auswahl aendern begrenzt auf Bestand.
    expect(auswahlAendern(state, 'berlin', { infantry: 15 }, 'infantry', 1)).toEqual({ infantry: 15 });
    expect(auswahlAendern(state, 'berlin', { infantry: 1 }, 'infantry', -1)).toEqual({});

    // Angriffsziel gesperrt ohne Krieg, mit Grund.
    const ohneKrieg = angriffZielLage(state, 'DE', 'paris');
    expect(ohneKrieg.enabled).toBe(false);
    expect(ohneKrieg.reason).toContain('Kein Krieg');

    // Nach Kriegserklaerung: Angriff wird erlaubt und liefert attackCity-Befehl.
    expect(applyCommand(state, 'p1', raumBefehle.krieg('FR')).ok).toBe(true);
    const nachKrieg = truppenWahlLage(state, 'DE', 'berlin', { infantry: 5 });
    const parisKrieg = nachKrieg!.ziele.find((z) => z.toCityId === 'paris');
    expect(parisKrieg).toMatchObject({ art: 'attack', erreichbar: true, ticks: 1 });
    const auftrag = truppenAuftragPruefen(state, 'DE', 'berlin', 'paris', { infantry: 5 });
    expect(auftrag.ok).toBe(true);
    expect(auftrag.command).toMatchObject({ type: 'attackCity', fromCityId: 'berlin', toCityId: 'paris' });
    expect(angriffZielLage(state, 'DE', 'paris').enabled).toBe(true);

    // Truppen verschieben liefert moveUnits-Befehl.
    const zug = truppenAuftragPruefen(state, 'DE', 'berlin', 'hamburg', { infantry: 5 });
    expect(zug.command).toMatchObject({ type: 'moveUnits', fromCityId: 'berlin', toCityId: 'hamburg' });
  });

  it('Diplomatie: Liste, Krieg/Frieden/Buendnis als Befehle, Regler-Grenzen und Gruende', () => {
    const state = createTestGame();
    state.nations.DE.politicalPower = 200;
    let liste = diplomatieRaumListe(state, 'DE', {});
    expect(liste.map((l) => l.landId)).toEqual(['FR', 'PL']);

    // Frieden ohne Krieg: ausgegraut mit Grund.
    const friedenOhneKrieg = friedensAngebotPruefen(state, 'DE', 'FR', 20);
    expect(friedenOhneKrieg.enabled).toBe(false);
    expect(friedenOhneKrieg.reason).toContain('kein Krieg');
    expect(friedenOhneKrieg.command).toBeNull();

    // Krieg erklaeren.
    expect(applyCommand(state, 'p1', raumBefehle.krieg('FR')).ok).toBe(true);
    liste = diplomatieRaumListe(state, 'DE', { FR: 900 });
    const fr = liste.find((l) => l.landId === 'FR')!;
    expect(fr.status).toBe('war');
    expect(fr.krieg.enabled).toBe(false);
    expect(fr.krieg.reason).toContain('bereits Krieg');
    // Regler wird auf 0..75 begrenzt.
    expect(fr.reparationsPct).toBe(75);

    // Frieden anbieten mit Regler-Wert.
    const angebot = friedensAngebotPruefen(state, 'DE', 'FR', 25);
    expect(angebot.enabled).toBe(true);
    expect(angebot.pct).toBe(25);
    expect(angebot.betrag).toBe(Math.floor((state.nations.DE.money * 25) / 100));
    expect(angebot.command).toMatchObject({ type: 'offerPeace', targetNationId: 'FR', reparationsPct: 25 });

    // Zu wenig Macht: gesperrt mit Grund.
    state.nations.DE.politicalPower = 5;
    const arm = friedensAngebotPruefen(state, 'DE', 'FR', 25);
    expect(arm.enabled).toBe(false);
    expect(arm.reason).toContain('politische Macht');
    state.nations.DE.politicalPower = 200;

    // Buendnis mit Vertrauen und Macht.
    state.relations['DE|PL']!.trust = 80;
    const pl = diplomatieRaumListe(state, 'DE', {}).find((l) => l.landId === 'PL')!;
    expect(pl.buendnis.enabled).toBe(true);
    expect(raumBefehle.buendnis('PL')).toEqual({ type: 'offerAlliance', targetNationId: 'PL' });
    state.relations['DE|PL']!.trust = 0;
    const wenigVertrauen = diplomatieRaumListe(state, 'DE', {}).find((l) => l.landId === 'PL')!;
    expect(wenigVertrauen.buendnis.enabled).toBe(false);
    expect(wenigVertrauen.buendnis.reason).toContain('Vertrauen');
  });

  it('Forschung: Liste, laufende Forschung und Start nur mit genug Geld', () => {
    const state = createTestGame();
    const lage = forschungRaumLage(state, 'DE');
    expect(lage.laufend).toBeNull();
    expect(lage.techniken).toHaveLength(TECHS.length);
    const agrar = lage.techniken.find((t) => t.techId === 'agriculture')!;
    expect(agrar.enabled).toBe(true);
    expect(agrar.reason).toBeNull();

    state.nations.DE.money = 100;
    const arm = forschungRaumLage(state, 'DE').techniken.find((t) => t.techId === 'agriculture')!;
    expect(arm.enabled).toBe(false);
    expect(arm.reason).toContain('Nicht genug Geld');

    state.nations.DE.money = 1000;
    const befehl = forschungsStartBefehl('agriculture');
    expect(befehl).toEqual({ type: 'startResearch', techId: 'agriculture' });
    expect(applyCommand(state, 'p1', befehl).ok).toBe(true);
    const laufend = forschungRaumLage(state, 'DE');
    expect(laufend.laufend).toMatchObject({ techId: 'agriculture', ticksLeft: 5 });
    const andere = laufend.techniken.find((t) => t.techId === 'conscription')!;
    expect(andere.enabled).toBe(false);
    expect(andere.reason).toContain('läuft bereits');
  });
});

describe('Raum-Mehrspieler mit Attrappe: neue Befehle fliessen zum Host und Gast sieht den Stand', () => {
  it('Gast startet Forschung, verschiebt Truppen und greift an; Stand kommt ohne Seitenwechsel an', async () => {
    const uhr = { jetzt: T0 };
    const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
    const { host, gast, hostSession } = await starteRunde(welt, uhr);

    expect(gast.steuerung.zustand().ansicht).toBe('raum');
    expect(gast.steuerung.zustand().stand).not.toBeNull();
    const raumId = hostSession.raumId();
    const startVersion = gast.steuerung.zustand().stand!.version;

    // 1. Forschung starten (Gast = Frankreich).
    const vorForschung = gast.steuerung.zustand().stand!.spielstand;
    expect(vorForschung.nations.FR.research).toBeNull();
    const forschungOk = await gast.steuerung.befehlSenden(forschungsStartBefehl('agriculture'));
    expect(forschungOk).toBe(true);
    await hostTick(hostSession, gast, host);
    let gastStand = gast.steuerung.zustand().stand!;
    expect(gastStand.version).toBeGreaterThan(startVersion);
    expect(gastStand.spielstand.nations.FR.research?.techId).toBe('agriculture');
    expect(forschungRaumLage(gastStand.spielstand, 'FR').laufend?.techId).toBe('agriculture');
    expect(welt.befehleFuerRaum(raumId).some((b) => (b.befehl as Record<string, unknown>).typ === 'startResearch')).toBe(true);

    // 2. Eigene Truppen in Nachbarstadt schicken (Gast = Frankreich).
    const zustand = gast.steuerung.zustand().stand!.spielstand;
    const paar = findeEigenesPaar(zustand, 'FR');
    const vorMove = zustand.cities[paar.to].units[paar.unit] ?? 0;
    const move = truppenAuftragPruefen(zustand, 'FR', paar.from, paar.to, { [paar.unit]: 1 });
    expect(move.ok).toBe(true);
    expect(await gast.steuerung.befehlSenden(move.command!)).toBe(true);
    await hostTick(hostSession, gast, host);
    gastStand = gast.steuerung.zustand().stand!;
    expect(gastStand.spielstand.cities[paar.to].units[paar.unit] ?? 0).toBeGreaterThanOrEqual(vorMove);
    expect(
      gastStand.spielstand.missions.some((m) => m.toCityId === paar.to && m.nationId === 'FR') ||
        (gastStand.spielstand.cities[paar.to].units[paar.unit] ?? 0) > vorMove,
    ).toBe(true);
    expect(welt.befehleFuerRaum(raumId).some((b) => (b.befehl as Record<string, unknown>).typ === 'moveUnits')).toBe(true);

    // 3. Krieg erklaeren und angreifen (Gast gegen ein KI-Nachbarland, nicht den Host).
    const fremd = findeFremdesNachbarPaar(gastStand.spielstand, 'FR', 'DE');
    expect(await gast.steuerung.befehlSenden(raumBefehle.krieg(fremd.land))).toBe(true);
    await hostTick(hostSession, gast, host);
    gastStand = gast.steuerung.zustand().stand!;
    expect(getRelation(gastStand.spielstand, 'FR', fremd.land).status).toBe('war');
    const vorAttack = gastStand.spielstand;
    const angriffPruefung = truppenAuftragPruefen(vorAttack, 'FR', fremd.from, fremd.to, { [fremd.unit]: 1 });
    expect(angriffPruefung.ok, angriffPruefung.reason ?? '').toBe(true);
    expect(angriffPruefung.command?.type).toBe('attackCity');
    expect(await gast.steuerung.befehlSenden(angriffPruefung.command!)).toBe(true);
    await hostTick(hostSession, gast, host);
    gastStand = gast.steuerung.zustand().stand!;
    expect(
      gastStand.spielstand.battles.some((b) => b.cityId === fremd.to) ||
        gastStand.spielstand.missions.some((m) => m.toCityId === fremd.to && m.kind === 'attack') ||
        gastStand.spielstand.events.some((e) => e.tick >= gastStand!.tick - 1 && e.text.includes('greift')),
    ).toBe(true);
    expect(gast.steuerung.zustand().ansicht).toBe('raum');
    expect(gast.steuerung.zustand().stand!.version).toBe(host.steuerung.zustand().stand!.version);
  });

  it('Diplomatie im Raum: Krieg, Frieden mit Reparationen und Buendnis zwischen Host und Gast', async () => {
    const uhr = { jetzt: T0 };
    const welt = new FakeWelt({ jetzt: () => uhr.jetzt });
    const { host, gast, hostSession } = await starteRunde(welt, uhr);
    const raumId = hostSession.raumId();

    // Host (DE) erklaert Gast (FR) den Krieg.
    expect(await host.steuerung.befehlSenden(raumBefehle.krieg('FR'))).toBe(true);
    await hostTick(hostSession, gast, host);
    let gastState = gast.steuerung.zustand().stand!.spielstand;
    expect(getRelation(gastState, 'DE', 'FR').status).toBe('war');
    let listeGast = diplomatieRaumListe(gastState, 'FR', {});
    const deEintrag = listeGast.find((l) => l.landId === 'DE')!;
    expect(deEintrag.status).toBe('war');
    expect(deEintrag.krieg.enabled).toBe(false);
    expect(deEintrag.krieg.reason).toContain('bereits Krieg');

    // Host bietet Frieden mit 10 % Reparationen an.
    expect(await host.steuerung.befehlSenden(raumBefehle.frieden('FR', 10))).toBe(true);
    await hostTick(hostSession, gast, host);
    gastState = gast.steuerung.zustand().stand!.spielstand;
    listeGast = diplomatieRaumListe(gastState, 'FR', {});
    const frieden = listeGast.find((l) => l.landId === 'DE')!.frieden;
    expect(frieden.eingehendesAngebot?.reparationsPct).toBe(10);
    expect(frieden.annehmen.enabled).toBe(true);
    expect(frieden.ablehnen.enabled).toBe(true);

    // Gast lehnt ab: Krieg bleibt.
    expect(await gast.steuerung.befehlSenden(raumBefehle.friedenAntwort('DE', false))).toBe(true);
    await hostTick(hostSession, gast, host);
    gastState = gast.steuerung.zustand().stand!.spielstand;
    expect(getRelation(gastState, 'DE', 'FR').status).toBe('war');
    expect(
      diplomatieRaumListe(gastState, 'FR', {}).find((l) => l.landId === 'DE')!.frieden.eingehendesAngebot,
    ).toBeNull();

    // Neues Angebot, Gast nimmt an: Frieden.
    expect(await host.steuerung.befehlSenden(raumBefehle.frieden('FR', 10))).toBe(true);
    await hostTick(hostSession, gast, host);
    expect(await gast.steuerung.befehlSenden(raumBefehle.friedenAntwort('DE', true))).toBe(true);
    await hostTick(hostSession, gast, host);
    gastState = gast.steuerung.zustand().stand!.spielstand;
    expect(getRelation(gastState, 'DE', 'FR').status).toBe('peace');

    // Buendnis: Vertrauen und Macht beim Host setzen (Testzustand), dann anbieten und annehmen.
    const hostState = host.session.aktuellerStand()!.spielstand;
    hostState.nations.DE.politicalPower = 300;
    hostState.nations.FR.politicalPower = 300;
    getRelation(hostState, 'DE', 'FR').trust = 100;
    expect(await host.steuerung.befehlSenden(raumBefehle.buendnis('FR'))).toBe(true);
    await hostTick(hostSession, gast, host);
    gastState = gast.steuerung.zustand().stand!.spielstand;
    const buendnisGast = diplomatieRaumListe(gastState, 'FR', {}).find((l) => l.landId === 'DE')!.buendnis;
    expect(buendnisGast.angebotVomGegenueber).toBe(true);
    expect(buendnisGast.annehmen.enabled).toBe(true);
    expect(await gast.steuerung.befehlSenden(raumBefehle.buendnisAntwort('DE', true))).toBe(true);
    await hostTick(hostSession, gast, host);
    gastState = gast.steuerung.zustand().stand!.spielstand;
    expect(getRelation(gastState, 'DE', 'FR').status).toBe('allied');
    const types = welt.befehleFuerRaum(raumId).map((b) => (b.befehl as Record<string, unknown>).typ);
    expect(types).toContain('declareWar');
    expect(types).toContain('offerPeace');
    expect(types).toContain('respondPeace');
    expect(types).toContain('offerAlliance');
    expect(types).toContain('respondAlliance');
    expect(gast.steuerung.zustand().ansicht).toBe('raum');
  });

  it('zu wenig Truppen oder kein Geld: Befehl wird vorher mit Grund abgelehnt', () => {
    const state = createTestGame();
    const leer = truppenAuftragPruefen(state, 'DE', 'berlin', 'hamburg', {});
    expect(leer.ok).toBe(false);
    expect(leer.reason).toContain('Keine Truppen');
    expect(leer.command).toBeNull();
    state.nations.DE.money = 0;
    const forschung = forschungRaumLage(state, 'DE');
    expect(forschung.techniken.every((t) => !t.enabled && (t.reason ?? '').length > 0)).toBe(true);
    // Angriff ohne eigenes Ziel: eigene Stadt kann nicht angegriffen werden.
    expect(angriffZielLage(state, 'DE', 'berlin').enabled).toBe(false);
    expect(angriffZielLage(state, 'DE', 'berlin').reason).toContain('eigene Stadt');
    // Zu weites Ziel bleibt mit Grund gesperrt (ohne Flugzeug nur ein Sprung).
    expect(applyCommand(state, 'p1', raumBefehle.krieg('FR')).ok).toBe(true);
    const zuWeit = truppenZielPruefen(state, 'DE', 'berlin', 'lyon', { infantry: 5 });
    expect(zuWeit.ok).toBe(false);
    expect(zuWeit.reason).toContain('nicht erreichen');
  });
});
