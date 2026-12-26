import {describe, expect, it} from 'vitest';
import type {GameEvent} from '../core/types';
import {erstelleVerlauf, istStadtVerlust, meldungsText, wichtigeMeldungAktuell} from '../game/meldungen';
import {stadtInBildmitte} from '../game/truppWahl';

describe('v7.7: Zielwahl nahe der Bildmitte', () => {
  it('waehlt die Stadt im Bild, die der Bildmitte am naechsten liegt', () => {
    const kandidaten = [
      {id: 'rand', x: 20, y: 20},
      {id: 'nah', x: 700, y: 400},
      {id: 'mitte', x: 800, y: 450},
    ];
    expect(stadtInBildmitte(kandidaten, 1600, 900)?.id).toBe('mitte');
    expect(stadtInBildmitte([...kandidaten].reverse(), 1600, 900)?.id).toBe('mitte');
  });

  it('ignoriert Staedte ausserhalb des Bildes und liefert null, wenn keine im Bild liegt', () => {
    expect(stadtInBildmitte([{id: 'links', x: -5, y: 100}, {id: 'rechts', x: 1700, y: 100}], 1600, 900)).toBeNull();
    expect(stadtInBildmitte([{id: 'unten', x: 100, y: 901}], 1600, 900)).toBeNull();
    expect(stadtInBildmitte([], 1600, 900)).toBeNull();
    expect(stadtInBildmitte([{id: 'kaputt', x: Number.NaN, y: 10}], 1600, 900)).toBeNull();
    expect(stadtInBildmitte([{id: 'a', x: 100, y: 100}], 0, 900)).toBeNull();
    // Am Bildrand zaehlt noch im Bild, naechste zur Mitte gewinnt.
    expect(stadtInBildmitte([{id: 'rand', x: 0, y: 450}, {id: 'mitte', x: 800, y: 440}], 1600, 900)?.id).toBe('mitte');
  });
});

describe('v7.7: KI-Gegenangriff klar ansagen', () => {
  const verlust: GameEvent = {
    tick: 5,
    type: 'capture',
    text: 'Polen erobert Berlin von Deutschland.',
    actorId: 'PL',
    targetId: 'DE',
  };
  const eigener: GameEvent = {
    tick: 5,
    type: 'capture',
    text: 'Deutschland erobert Paris von Frankreich.',
    actorId: 'DE',
    targetId: 'FR',
  };
  const fremd: GameEvent = {
    tick: 5,
    type: 'capture',
    text: 'Polen erobert Prag von Tschechien.',
    actorId: 'PL',
    targetId: 'CZ',
  };

  it('formuliert den Rueckeroberungs-Text nur fuer eigene Stadtverluste um', () => {
    expect(meldungsText(verlust, 'DE')).toBe('Polen hat Berlin von dir zurückerobert.');
    expect(meldungsText(eigener, 'DE')).toBe(eigener.text);
    expect(meldungsText(fremd, 'DE')).toBe(fremd.text);
    expect(meldungsText({...verlust, text: 'Ohne Muster'}, 'DE')).toBe('Ohne Muster');
    expect(meldungsText(verlust, null)).toBe(verlust.text);
    expect(meldungsText(verlust, 'FR')).toBe(verlust.text);
  });

  it('markiert nur den Verlust einer eigenen Stadt als Verlust', () => {
    expect(istStadtVerlust(verlust, 'DE')).toBe(true);
    expect(istStadtVerlust(eigener, 'DE')).toBe(false);
    expect(istStadtVerlust(fremd, 'DE')).toBe(false);
    expect(istStadtVerlust(verlust, null)).toBe(false);
    expect(istStadtVerlust(verlust, 'FR')).toBe(false);
  });

  it('Verlauf und wichtige Meldung tragen Text und Verlust-Markierung', () => {
    const verlauf = erstelleVerlauf([verlust, eigener], 'DE');
    expect(verlauf).toHaveLength(2);
    expect(verlauf[0].text).toBe('Polen hat Berlin von dir zurückerobert.');
    expect(verlauf[0].verlust).toBe(true);
    expect(verlauf[0].stufe).toBe('wichtig');
    expect(verlauf[1].text).toBe(eigener.text);
    expect(verlauf[1].verlust).toBeUndefined();
    // Neuester wichtiger Treffer bleibt der Verlust, der Text kommt aus meldungsText.
    const aktuell = wichtigeMeldungAktuell([verlust, eigener], 5, 'DE');
    expect(aktuell).toBe(eigener);
    const nurVerlust = wichtigeMeldungAktuell([verlust], 5, 'DE');
    expect(nurVerlust).toBe(verlust);
    expect(meldungsText(nurVerlust!, 'DE')).toBe('Polen hat Berlin von dir zurückerobert.');
  });
});
