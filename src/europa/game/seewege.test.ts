// v6.9: Tests fuer Seeverbindungen: Landtruppen (auch die KI) duerfen nur ueber Landwege
// geschickt werden; Schiffe und Flugzeuge bleiben wie bisher.
import assert from 'node:assert/strict';
import test from 'node:test';
import {EUROPA_MAP} from '../lib/mapData.ts';
import {buildCityGraphMitSee, buildGameSetup, ergaenzeSeeNachbarn} from './setup.ts';
import {createGame, serializeGame, deserializeGame} from '../core/state.ts';
import {reachTicks, cityDistance, istSeeVerbindung} from '../core/economy.ts';
import {waehleTruppen} from '../ai/bot.ts';
import {alleKiZuege} from '../ai/index.ts';
import {stepTick} from '../core/state.ts';
import {buildCityGraph} from './setup.ts';
import {totalUnits} from '../core/balance.ts';

test('Seeverbindungen: Kanten ohne Landweg sind markiert, Landwege nicht', () => {
  const {graph, see} = buildCityGraphMitSee();
  // Piraeus (c133) - Iraklio (c135) geht nur ueber See (Kreta), London - Brugge ebenso (Aermelkanal).
  assert.ok(graph.c133.includes('c135'));
  assert.ok(see.c133.includes('c135'), 'Piraeus-Iraklio muss als Seeverbindung markiert sein');
  assert.ok(see.c135.includes('c133'));
  assert.ok(see.c278.includes('c35'), 'London-Brugge muss als Seeverbindung markiert sein');
  assert.ok(see.c35.includes('c278'));
  // Seeweg, aber ueber Jutland auch zu Land erreichbar: bleibt fuer Landtruppen nutzbar.
  assert.ok(!see.c318.includes('c268'), 'Kiel-Svendborg hat einen Landweg ueber Jutland');
  // Reine Landwege bleiben Landwege.
  assert.ok(graph.c51.includes('c319'));
  assert.ok(!see.c51.includes('c319'), 'Berlin-Magdeburg darf keine Seeverbindung sein');
  assert.ok(!see.c55.includes('c318'), 'Hamburg-Kiel darf keine Seeverbindung sein');
  // Jede Seeverbindung ist auch eine normale Nachbarschaft (ungerichtet).
  for (const [a, liste] of Object.entries(see)) {
    for (const b of liste) {
      assert.ok(graph[a].includes(b), `${a}-${b} fehlt im Graph`);
      assert.ok(see[b]?.includes(a), `${a}-${b} ist nicht in beide Richtungen markiert`);
    }
  }
});

test('Landtruppen erreichen eine Insel nicht, Schlachtschiffe schon', () => {
  const state = createGame(buildGameSetup('GR'));
  const piraeus = state.cities.c133;
  const iraklio = state.cities.c135;
  const valletta = state.cities.c90;
  piraeus.units = {infantry: 10, battleship: 2};
  assert.equal(istSeeVerbindung(state, 'c133', 'c135'), true);
  assert.equal(istSeeVerbindung(state, 'c133', 'c90'), true);
  assert.equal(istSeeVerbindung(state, 'c133', 'c131'), false, 'Piraeus-Athen ist Landweg');
  // Infanterie: kein Landweg ueber See -> abgelehnt.
  const landReach = reachTicks(state, piraeus, iraklio, {infantry: 1});
  assert.equal(landReach.ok, false);
  if (!landReach.ok) assert.match(landReach.reason, /Landweg/);
  // Schlachtschiff: Hafen zu Hafen (Piraeus - Valletta) -> weiter erlaubt.
  assert.equal(valletta.harbor, true);
  assert.equal(reachTicks(state, piraeus, valletta, {battleship: 1}).ok, true);
  // Ueber Land (Piraeus -> Athen) klappt die Infanterie weiter.
  assert.equal(reachTicks(state, piraeus, state.cities.c131, {infantry: 1}).ok, true);
  // cityDistance fuer Land sperrt die Seeverbindung, ohne Sperre bleibt sie offen.
  assert.equal(cityDistance(state, 'c133', 'c135', 1, true), -1);
  assert.equal(cityDistance(state, 'c133', 'c135', 1, false), 1);
});

test('KI waehlt fuer einen Seeweg keine Landtruppen aus (nur Schiffe), fuer Landwege weiter Landtruppen', () => {
  const state = createGame(buildGameSetup('GR'));
  const piraeus = state.cities.c133;
  const iraklio = state.cities.c135;
  const valletta = state.cities.c90;
  const athen = state.cities.c131;
  piraeus.units = {infantry: 10, tank: 4, battleship: 2};
  const ueberSee = waehleTruppen(state, piraeus, valletta, true);
  assert.equal(ueberSee.infantry ?? 0, 0, 'keine Infanterie ueber See');
  assert.equal(ueberSee.tank ?? 0, 0, 'keine Panzer ueber See');
  assert.equal(ueberSee.battleship ?? 0, 2, 'Schlachtschiffe duerfen ueber See');
  assert.equal(totalUnits(ueberSee), 2);
  // Nur Landtruppen in der Stadt: ueber See bleibt die Auswahl leer -> die KI sucht sich ein anderes Ziel.
  piraeus.units = {infantry: 10};
  assert.equal(totalUnits(waehleTruppen(state, piraeus, iraklio, true)), 0);
  assert.equal(totalUnits(waehleTruppen(state, piraeus, valletta, true)), 0);
  // Ueber Land (Piraeus -> Athen) werden die Landtruppen weiter geschickt.
  assert.equal(waehleTruppen(state, piraeus, athen, true).infantry, 10);
});

test('KI schickt ueber 60 Spieltage keine Landtruppen ueber eine Seeverbindung', () => {
  const state = createGame(buildGameSetup('DE'));
  const seen = new Set(state.missions.map((m) => m.id));
  let geprueft = 0;
  let seeMissionenMitLand = 0;
  for (let day = 1; day <= 60; day++) {
    stepTick(state);
    if (state.winnerId) break;
    if (state.nations.DE.active) alleKiZuege(state, 'DE', {seed: '11'});
    for (const m of state.missions) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      geprueft += 1;
      const land = (m.units.infantry ?? 0) + (m.units.tank ?? 0) + (m.units.artillery ?? 0);
      if (land > 0 && istSeeVerbindung(state, m.fromCityId, m.toCityId)) seeMissionenMitLand += 1;
    }
  }
  assert.ok(geprueft > 100, `zu wenige KI-Bewegungen geprueft: ${geprueft}`);
  assert.equal(seeMissionenMitLand, 0, 'KI darf Landtruppen nicht ueber See schicken');
  // Der Staedte-Graph selbst bleibt vollstaendig (Schiffe brauchen die Seeverbindungen).
  assert.ok(buildCityGraph().c133.includes('c135'));
});

test('Alte Spielstaende ohne seaNeighbors bekommen die Seeverbindungen beim Laden nachgetragen', () => {
  const state = createGame(buildGameSetup('GR'));
  const roh = JSON.parse(serializeGame(state)) as {cities: Record<string, {neighbors: string[]; seaNeighbors?: string[]}>};
  for (const city of Object.values(roh.cities)) delete city.seaNeighbors;
  const alt = deserializeGame(JSON.stringify(roh));
  assert.equal(alt.cities.c133.seaNeighbors?.includes('c135') ?? false, false);
  ergaenzeSeeNachbarn(alt);
  assert.equal(alt.cities.c133.seaNeighbors?.includes('c135'), true);
  assert.equal(alt.cities.c135.seaNeighbors?.includes('c133'), true);
  assert.equal(alt.cities.c51.seaNeighbors?.includes('c319') ?? false, false);
  // Danach gilt die Regel auch im alten Stand.
  alt.cities.c133.units = {infantry: 5};
  alt.cities.c135.units = {};
  assert.equal(reachTicks(alt, alt.cities.c133, alt.cities.c135, {infantry: 1}).ok, false);
  void EUROPA_MAP;
});
