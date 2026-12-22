// Europa-Krone – Berichtstext aus den Sim-Ergebnissen (Markdown).
import type {SimErgebnis} from './lauf';

function zahl(wert: number): string {
  return wert.toLocaleString('de-DE');
}

function mittel(werte: number[]): number {
  if (werte.length === 0) return 0;
  return Math.round(werte.reduce((sum, wert) => sum + wert, 0) / werte.length);
}

/** Tabelle mit den drei Durchlaeufen und den Messwerten. */
export function ergebnisTabelle(ergebnisse: readonly SimErgebnis[]): string {
  const kopf = '| Durchlauf | Geld Tag 10 | Tag 25 | Tag 50 | Tag 75 | Tag 100 | Städte Ende | Truppen Ende | Kriege erklärt | Kriege gesamt | Frieden | Eroberungen Spieler | Eroberungen KI | Leerlauf-Tage |';
  const trenner = '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |';
  const zeilen = ergebnisse.map((e) => {
    const g = (tag: number): number => e.verlauf[tag]?.geld ?? 0;
    return `| Seed ${e.seed} | ${zahl(g(10))} | ${zahl(g(25))} | ${zahl(g(50))} | ${zahl(g(75))} | ${zahl(g(100))} | ${e.endStaedte} | ${zahl(e.endTruppen)} | ${e.kriegeErklaert} | ${e.kriegeGesamt} | ${e.friedenGesamt} | ${e.eroberungenSpieler} | ${e.eroberungenKi} | ${e.leerlaufTage} (max. ${e.laengsteLeerlaufSerie}) |`;
  });
  return [kopf, trenner, ...zeilen].join('\n');
}

/** Kurze Zusammenfassung ueber alle Durchlaeufe. */
export function zusammenfassung(ergebnisse: readonly SimErgebnis[]): string[] {
  const zeilen: string[] = [];
  const siege = ergebnisse.filter((e) => e.gewinnerId === e.landId).length;
  const niederlagen = ergebnisse.filter((e) => e.spielerAusgeschiedenTag !== null).length;
  const leerlauf = ergebnisse.reduce((sum, e) => sum + e.leerlaufTage, 0);
  const maxSerie = Math.max(...ergebnisse.map((e) => e.laengsteLeerlaufSerie));
  const dauer = ergebnisse.reduce((sum, e) => sum + e.dauerMs, 0);
  zeilen.push(`- Siege des Test-Spielers: ${siege} von ${ergebnisse.length}, ausgeschieden: ${niederlagen} von ${ergebnisse.length}.`);
  zeilen.push(
    `- Gewinner: ${ergebnisse
      .map((e) => `Seed ${e.seed}: ${e.gewinnerName ?? 'kein Sieger nach 100 Tagen'}`)
      .join('; ')}.`,
  );
  zeilen.push(`- Geld Tag 100 im Mittel: ${zahl(mittel(ergebnisse.map((e) => e.verlauf[100]?.geld ?? 0)))}.`);
  zeilen.push(`- Städte am Ende im Mittel: ${mittel(ergebnisse.map((e) => e.endStaedte))}.`);
  zeilen.push(`- Truppen am Ende im Mittel: ${zahl(mittel(ergebnisse.map((e) => e.endTruppen)))}.`);
  zeilen.push(
    `- Kriege: ${ergebnisse.reduce((sum, e) => sum + e.kriegeGesamt, 0)} erklärt (davon ${ergebnisse.reduce((sum, e) => sum + e.kriegeErklaert, 0)} vom Spieler), ${ergebnisse.reduce((sum, e) => sum + e.friedenGesamt, 0)} Friedensschlüsse.`,
  );
  zeilen.push(
    `- Eroberungen: Spieler ${ergebnisse.reduce((sum, e) => sum + e.eroberungenSpieler, 0)}, KI ${ergebnisse.reduce((sum, e) => sum + e.eroberungenKi, 0)}.`,
  );
  zeilen.push(`- Leerlauf-Tage ohne Ereignis: ${leerlauf} insgesamt, längste Serie ${maxSerie} Tage.`);
  zeilen.push(`- Rechenzeit für alle Durchläufe: ${(dauer / 1000).toFixed(1)} Sekunden.`);
  return zeilen;
}

/** Vollstaendiger Markdown-Bericht (ohne Vorher/Nachher-Teil, der kommt von Hand dazu). */
export function berichtMarkdown(ergebnisse: readonly SimErgebnis[]): string {
  return [
    '# Europa-Krone: Automatik-Spieler 100 Tage',
    '',
    `Drei Durchläufe zu je 100 Spieltagen als ${ergebnisse[0]?.landName ?? 'Deutschland'}, KI-Stufe ${ergebnisse[0]?.schwierigkeit ?? 'mittel'}, feste Seeds.`,
    '',
    '## Messwerte',
    '',
    ergebnisTabelle(ergebnisse),
    '',
    '## Kurzfassung',
    '',
    ...zusammenfassung(ergebnisse),
    '',
  ].join('\n');
}
