# Europa-Krone: Automatik-Spieler 100 Tage

Drei Durchläufe zu je 100 Spieltagen als Deutschland, KI-Stufe mittel, feste Seeds.

## Messwerte

| Durchlauf | Geld Tag 10 | Tag 25 | Tag 50 | Tag 75 | Tag 100 | Städte Ende | Truppen Ende | Kriege erklärt | Kriege gesamt | Frieden | Eroberungen Spieler | Eroberungen KI | Leerlauf-Tage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Seed 11 | 337 | 522 | 1.074 | 962 | 2.145 | 10 | 166 | 1 | 13 | 10 | 1 | 537 | 0 (max. 0) |
| Seed 22 | 337 | 523 | 1.075 | 963 | 2.146 | 10 | 166 | 1 | 17 | 11 | 1 | 502 | 0 (max. 0) |
| Seed 33 | 337 | 588 | 835 | 1.464 | 2.632 | 11 | 90 | 5 | 17 | 11 | 39 | 781 | 0 (max. 0) |

## Kurzfassung

- Siege des Test-Spielers: 0 von 3, ausgeschieden: 0 von 3.
- Gewinner: Seed 11: kein Sieger nach 100 Tagen; Seed 22: kein Sieger nach 100 Tagen; Seed 33: kein Sieger nach 100 Tagen.
- Geld Tag 100 im Mittel: 2.308.
- Städte am Ende im Mittel: 10.
- Truppen am Ende im Mittel: 141.
- Kriege: 47 erklärt (davon 7 vom Spieler), 32 Friedensschlüsse.
- Eroberungen: Spieler 41, KI 1820.
- Leerlauf-Tage ohne Ereignis: 0 insgesamt, längste Serie 0 Tage.
- Rechenzeit für alle Durchläufe: 8.9 Sekunden.
- Eigene Stadtverluste an die KI: Seed 11 = 0, Seed 22 = 0, Seed 33 = 37. Kriege der KI gegen den Spieler: 0, 0, 2.

## Was die Zahlen sagen

- **Wird man zu schnell zu stark?** Nein. Deutschland startet mit 9 Städten und hat nach 100 Tagen 10 bis 11 Städte. Das Geld bleibt mit rund 2.100 bis 2.600 überschaubar, die Truppen liegen bei 90 bis 166 Einheiten. Ein Durchlauf mit den Regeln des Test-Spielers (höchstens ein Krieg gleichzeitig, Krieg nur bei klarer Überlegenheit) wächst also langsam.
- **Passiert zu lange nichts?** Nein. In allen 300 Spieltagen gab es kein Tag ohne neues Ereignis (0 Leerlauf-Tage, längste Serie 0 Tage). Im KI-Umfeld wechseln sehr viele Städte den Besitzer (502 bis 781 Eroberungen je Durchlauf), es ist also immer etwas los.
- **Lohnt Frieden?** Ja. Gegenprobe mit ausgeschaltetem Frieden (gleiche Seeds, `friedenErlaubt: false`):

| Fall | Geld Tag 100 (Seed 11 / 22 / 33) | Städte Ende | Eigene Verluste |
| --- | --- | --- | --- |
| mit Frieden | 2.145 / 2.146 / 2.632 | 10 / 10 / 11 | 0 / 0 / 37 |
| ohne Frieden | 853 / 885 / 884 | 10 / 10 / 10 | 4 / 5 / 0 |

  Mit Frieden bleibt deutlich mehr Geld übrig (im Mittel rund 2.308 statt rund 874), weil der Test-Spieler im Krieg teure Panzer und Artillerie baut und länger kämpft. Ohne Frieden gehen außerdem Städte verloren, die er nicht zurückholt.
- **Verliert man überhaupt mal?** Nur selten. Kein Durchlauf endete mit einer Niederlage oder einem Sieger; der Test-Spieler verlor in einem von drei Durchläufen Städte (37 Eroberungen der KI gegen ihn, am Ende dennoch 11 Städte). Die KI erklärt ihm selten Krieg, weil sie untereinander stark beschäftigt ist.
- **Wer gewinnt?** Nach 100 Tagen hat in keinem Durchlauf eine Nation Europa erobert. Das Spiel läuft weiter.

## Balance-Anpassung (Vorher/Nachher)

Keine Änderung in `src/europa/core/balance.ts`. Die neuen Zufallsereignisse (v3.0) treffen Spieler und KI nach denselben Regeln und ändern den Verlauf leicht (Seed 11 und Seed 33 weichen bei den Messwerten ab, Seed 22 bleibt gleich). Keine der gemessenen Zahlen fällt klar aus dem Rahmen: Der Spieler wird nicht zu schnell stark, es gibt keine Leerlauf-Tage, Frieden zahlt sich aus, und Niederlagen sind möglich, aber nicht zu häufig.

- Vorher = Nachher: alle Werte in `core/balance.ts` unverändert.
