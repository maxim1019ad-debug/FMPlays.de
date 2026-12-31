# Vollgas v0.7: Autohändler, Garage und Probefahrt

Reine Logik in `src/vollgas/sim/garage.ts` (getestet in `garage.test.ts`), Fahrzeugdaten in
`src/vollgas/sim/vehicles.ts`, Händler-Gebäude in `src/vollgas/game/dealer.ts`, Kauf-Menü in
`src/vollgas/hud/VollgasDealer.tsx`, Karte in `src/vollgas/hud/VollgasMinimap.tsx`.

## Händler in der Welt

- Autohaus „Kurvenwerk“ an der Nordgeraden, südlich der Straße bei x 36, z 188 bis 206
  (`DEALER` in `track.ts`). Schild über der Glasfront, dunkler Schauraum, heller Hof mit vier
  Lampen, Lichtkegeln am Boden und drei Schau-Autos. Gebäude und Schau-Autos sind Kollisionsflächen.
- Der Platz ist in `world.ts` reserviert: keine Gebäude, Bäume oder Leitplanken im Hofbereich.
- Auf der HUD-Karte ist der Händler ein goldenes „A“-Symbol. Klick auf die Karte setzt den
  Händler als Ziel (Pfeil über dem Eingang, HUD-Panel mit Kompasspfeil und Entfernung) oder hebt
  es auf. „Garage“ im HUD verlinkt ebenfalls dorthin.
- In der Nähe (bis 14,5 m um den Hof) erscheint „Autohaus öffnen“; am PC öffnet auch die Taste E.
  Am Handy ist der Knopf der Touch-Knopf. Öffnen pausiert das Spiel und bucht die Freie-Fahrt-Combo aus.

## Kauf-Menü

- Liste mit 6 Fahrzeugen: Name, Klasse, PS, Höchstgeschwindigkeit, Preis, Status.
- Kaufen zieht den Preis vom Geld aus `fmplays_vollgas_progress_v1` ab, legt das Fahrzeug in die
  Garage und macht es sofort aktiv. Fehlt Geld, steht dort „Nicht genug Geld. Es fehlen X €.“,
  abgezogen wird nichts. Doppelt kaufen und das Startfahrzeug kaufen gehen nicht.
- „Fahren“ wechselt auf ein gekauftes Auto (auch aus dem Kauf-Menü heraus).

| id | Name | Klasse | PS | Höchstgeschw. | Preis |
| --- | --- | --- | --- | --- | --- |
| rally | Gipfel RS | Kleinwagen | 130 | 248 km/h | 0 € (Start) |
| floh | Floh 1.2 | Kleinwagen | 75 | 178 km/h | 950 € |
| motorcycle | Café 650 | Motorrad | 88 | 220 km/h | 3.000 € |
| coupe90 | Keil 90 | Sportwagen | 280 | 284 km/h | 6.500 € |
| bison | Bison V8 | Muscle | 430 | 266 km/h | 12.000 € |
| pfeil | Pfeil GT | Sportwagen | 620 | 335 km/h | 25.000 € |

Fahrwerte (Messung mit `advanceVehicle`, Vollgas, Straße): 0 bis 100 km/h und erreichtes Tempo:

| Fahrzeug | 0 bis 100 km/h | erreicht |
| --- | --- | --- |
| Floh 1.2 | 8,80 s | 173 km/h |
| Gipfel RS | 4,43 s | 243 km/h |
| Café 650 | 3,77 s | 212 km/h |
| Keil 90 | 4,75 s | 267 km/h |
| Bison V8 | 5,08 s | 256 km/h |
| Pfeil GT | 3,48 s | 326 km/h |

Masse, Drehmoment, Grip, Reifen und Antriebsart sind je Fahrzeug eigen; Floh ist Frontantrieb,
Bison und Pfeil Heckantrieb, Gipfel RS Allrad. Floh, Bison und Pfeil nutzen vorhandene Modelle mit
anderer Farbe und leicht anderer Silhouette (`paint`, `visualScale` in `vehicleVisual.ts`).

## Probefahrt

- Jedes nicht gekaufte Auto lässt sich 45 s kostenlos fahren (`TEST_DRIVE_SECONDS`).
- Während der Fahrt zeigt das HUD Name und Restzeit, „Beenden“ bricht ab.
- Die Probefahrt endet bei 0 s, per Knopf oder sobald man den Händlerbereich verlassen hat und
  nach mindestens 2,5 s wieder hineinfährt. Wer auf dem Hof stehen bleibt, kann die vollen 45 s nutzen. Danach wechselt das Spiel zurück auf das vorherige Auto, nichts wird
  abgezogen. Während der Probefahrt pausiert der Timer im Pausenmenü, und Kaufen/weitere
  Probefahrten sind gesperrt.

## Garage und Speichern

Schlüssel `fmplays_vollgas_garage_v1`:

```json
{ "v": 1, "owned": ["rally", "floh", "coupe90"], "active": "coupe90" }
```

- `owned` enthält immer `rally` (Startfahrzeug). Unbekannte IDs und Doppelte werden beim Laden
  verworfen. `active` muss in `owned` liegen, sonst wird es `rally`.
- Kaputtes JSON oder fehlender Schlüssel ergibt `{ owned: ["rally"], active: "rally" }`.
- Das aktive Fahrzeug bleibt nach dem Neuladen erhalten. Im Start-/Pause-Menü und im HUD-Panel
  „Garage“ stehen nur Fahrzeuge im Besitz; das aktive ist markiert und wechselbar.
- Alte Schlüssel (`fmplays_vollgas_v1`, `fmplays_vollgas_progress_v1`) bleiben gültig.

## Motorsound je Klasse

Vorhandene Aufnahmen aus `public/vollgas/audio`, kein neuer Download. `CLASS_SOUND` in
`vehicles.ts` legt je Klasse Satz, Pitch und Filterhelligkeit fest:

| Klasse | Satz | Pitch | Helligkeit |
| --- | --- | --- | --- |
| Kleinwagen | Auto-Schleifen | 0,94 | 0,92 |
| Sportwagen | Auto-Schleifen | 1,16 | 1,14 |
| Muscle | Auto-Schleifen | 0,80 | 0,74 |
| Motorrad | Motorrad-Schleifen | 1,00 | 1,00 |

`audio.ts` multipliziert die Schleifen-Rate mit dem Pitch und den Tiefpass mit der Helligkeit;
Auto/Motorrad-Umschaltung, Schalt-Duck, Knallen und alle anderen Geräusche bleiben wie in v0.6.

## HUD

- Kopfzeile: Geld, Sterne, Fahrzeugname und Klasse im Tacho.
- Karte unten links mit Runde, Platz, Händler-Symbol, Spielerpfeil und Ziellinie.
- Panels oben: Auftrag, Probefahrt, Händler-Ziel oder anvisierter Auftragsstart (in dieser Reihenfolge).
