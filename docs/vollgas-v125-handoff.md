# Vollgas v1.25 – kurzer Handoff

Stand: 01.01.2027. Version v1.25 in `src/vollgas/shared/constants.ts`, `src/data/games.ts`,
`src/data/games.test.ts`, `CREDITS.md`, `CHAT_HANDOFF.md` und diesem Handoff.

## Was neu ist

- **Eigenes Werkstatt-Gebäude** westlich vom Autohaus an der Nordgeraden (`WORKSHOP` in `sim/track.ts`,
  `game/workshopVisual.ts`): Halle mit Rolltor, Fascia „KURVENWERK WERKSTATT“, großem Dachschild
  „WERKSTATT“, Hebebühne mit Auto, Reifenstapeln, Ölfässern, Zufahrt mit Pfeil, Parklinien und
  Warnschwelle. Solide Kollision für Halle, Hebebühne und Reifenstapel; der Hof bleibt frei befahrbar.
  `world.ts` reserviert den Bereich (`inWorkshopArea`), damit keine Stadtgebäude oder Bäume hineinragen.
- **Tuning-Panel** (`hud/VollgasWerkstatt.tsx`): öffnet per E (wenn näher als 9,5 m am Rolltor) oder über
  den HUD-Knopf „Werkstatt öffnen“ (auch am Handy). Zeigt Guthaben, Preis, Stufe, Restgeld bzw. Fehlbetrag
  und Vorher/Nachher-Werte aus der Physik-Simulation.
  - **Motor** (3 Stufen, 2.500 / 5.000 / 9.000 €): exakt +8 % / +16 % / +25 % auf Höchsttempo,
    Beschleunigung, Drehmoment, PS und Drehzahlgrenze.
  - **Reifen** (3 Stufen, 1.800 / 3.600 / 6.500 €): +6 % Grip je Stufe, +10 % Bremskraft je Stufe.
  - **Fahrwerk** (3 Stufen, 2.000 / 4.000 / 7.200 €): +12 % Dämpfung, +12 % Anti-Roll und +10 %
    Hochtempo-Stabilität je Stufe. In `physics.ts` real wirksam: geringere Seitenneigung, ruhigeres Heck
    bei 130 km/h, Dämpfung für Rollen und Nicken.
  - **Lack** (8 Farben, 1.200 € pro Wahl): sofort am Auto sichtbar, gespeichert pro Fahrzeug.
- **Geld fliesst echt:** `buyUpgrade`/`buyPaint` ziehen nur bei Erfolg ab; zu wenig Geld ergibt eine
  klare Meldung mit Fehlbetrag und keine Änderung. Der Speicher bleibt `fmplays_vollgas_tuning_v1`
  (eigener Key, pro Fahrzeug). Alte v1.24-Stände werden migriert: `gearbox` → `engine`, `brakes` → `tires`,
  jeweils das höhere Level; `suspension` startet bei 0.
- **HUD/Fahrzeug-Panel:** Version v1.25 in Titel, Ladebildschirm, HUD, Menü und Einstellungen.
  Werkstatt-Zustand („Werkstatt: Motor 2/3 · Reifen 1/3 · Fahrwerk 1/3 · Lack Rubinrot“ oder „Serie“)
  steht im Garage-Panel der HUD, im Garage-Tab und im Fahren-Tab des Menüs.
- **Karte:** eigenes Werkstatt-Symbol mit Kartenlabel „WERKSTATT“ in `VollgasMinimap.tsx`.

## Gemessene Werte (Gipfel GT, echte Physik-Simulation)

| Umbau | Vorher | Nachher | Wirkung |
|---|---|---|---|
| Motor Stufe 3 (Unit-Test) | 0–100 km/h 4,40 s, 248 km/h | 0–100 km/h 3,60 s, +25 % Höchsttempo | schneller |
| Reifen Stufe 3 (Unit-Test) | Bremsweg 36,9 m | Bremsweg 27,9 m | −9,0 m |
| Fahrwerk Stufe 3 (Unit-Test) | Wanken 5,03°, Heck 113°/s | Wanken 4,02°, Heck 97°/s | −20 % Wanken, −14 % Gierrate |
| Motor Stufe 1 (Browser) | 150 PS, 4,40 s, 248 km/h | 162 PS, 4,07 s, 268 km/h | −2.500 € |
| Reifen Stufe 1 (Browser) | Bremsweg 37,0 m | Bremsweg 32,2 m | −1.800 € |
| Fahrwerk Stufe 1 (Browser) | Wanken 5,0°, Heck 113°/s | Wanken 4,7°, Heck 107°/s | −2.000 € |
| Motor Stufe 2 (Browser) | 162 PS, 4,07 s, 268 km/h | 174 PS, 3,67 s, 288 km/h | −5.000 € |
| Lack Rubinrot (Browser) | Serienfarbe | Rot `0xB3261E` | −1.200 €, sofort sichtbar |

Zusätzlich in der Browser-Simulation mit allen gekauften Stufen (Motor 2, Reifen 1, Fahrwerk 1):
0–100 km/h **4,40 → 3,67 s**, Bremsweg **36,9 → 32,2 m**, Höchsttempo **248 → 288 km/h**,
Wanken **5,0 → 4,7°**, Heck **113 → 107°/s**.

## Browser-Nachweise (Playwright, Dev-Server, echte Tastatur/Klicks)

Testbasis: bestehendes Profil mit 17.595 €, Garage `[rally, keks, summ, pfeil, sturm]`, Tuning leer.
Durch eine kurze freie Fahrt vor dem Öffnen stieg das Guthaben auf 17.445 €.

- **Anfahrt und Öffnen:** `?spawn=6,180.5,0`, mit echtem `KeyW` bis vor das Rolltor gefahren; bei
  z≈185,8 (Abstand 7,2 m) `workshop.near = true`, HUD-Knopf „Werkstatt öffnen“ sichtbar; bei z≈191,9
  stoppte der Wagen am Hallen-Collider (kein Durchfahren/Reinglitch). `KeyE` öffnete das Panel,
  `KeyE` schloss es wieder.
- **Käufe per echtem Klick:** Motor 1 (−2.500 €, 17.445 → 14.945 €), Reifen 1 (−1.800 € → 13.145 €),
  Fahrwerk 1 (−2.000 € → 11.145 €), Lack Rubinrot (−1.200 € → 9.945 €), Motor 2 (−5.000 € → 4.945 €).
- **Kein Kauf ohne Geld:** Klick auf „Stufe 3 kaufen · 9.000 €“ bei 4.945 € Guthaben → Meldung
  „Nicht genug Geld. Es fehlen 4.055 € für Motor Stufe 3.“, Guthaben bleibt 4.945 €, Stufe bleibt 2/3,
  localStorage unverändert.
- **Persistenz:** Reload → `fmplays_vollgas_tuning_v1` =
  `{"v":2,"cars":{"rally":{"engine":2,"tires":1,"suspension":1,"paint":11740702}}}`; Garage-Panel zeigt
  „Werkstatt: Motor 2/3 · Reifen 1/3 · Fahrwerk 1/3 · Lack Rubinrot“. Wechsel auf Sturm 900 → „Serie“,
  zurück auf Gipfel GT → Zustand wieder vollständig da.
- **Handy (CDP emuliert, kein physisches Gerät):**
  - **390×844:** `innerWidth/scrollWidth 390/390`, Panel `375/375`, Abschnitt x 12–363, kein Knopf
    außerhalb; Werkstatt-Knopf x 202,6–378, y 600–644, keine Überlappung mit Minimap oder Touch-Tasten;
    6 Touch-Tasten sichtbar, `pointer: coarse`.
  - **360×780:** `innerWidth/scrollWidth 360/360`, Panel `360/360`, Abschnitt x 12–348, kein Knopf
    außerhalb; Werkstatt-Knopf x 172,6–348, y 536–580, keine Überlappung; 6 Touch-Tasten sichtbar.

Screenshots in `docs/screenshots/` (selbst angesehen): `vollgas-v125-werkstatt-auffahrt.png`,
`vollgas-v125-werkstatt-nah.png`, `vollgas-v125-werkstatt-panel-vorher.png`,
`vollgas-v125-werkstatt-panel.png`, `vollgas-v125-rally-rubin.png`,
`vollgas-v125-garage-zustand.png`, `vollgas-v125-minimap.png`, `vollgas-v125-handy-390x844.png`,
`vollgas-v125-handy-panel-390x844.png`, `vollgas-v125-handy-360x780.png`,
`vollgas-v125-handy-panel-360x780.png`, `vollgas-v125-live.png`.

## Offen / ehrlich

- Die 0–100- und Bremsweg-Wirkung im Browser stammt aus denselben Physik-Simulationsfunktionen
  (`estimateZeroToHundred`, `estimateBrakingDistance`, `estimateRollPeak`, `estimateHighSpeedYaw`), die
  das Panel berechnet; es wurde keine echte Stoppuhr-Messung auf der Strecke gefahren.
- Fahrwerk wirkt bei Motorrädern physikalisch auf die Hochtempo-Stabilität, nicht auf die Schräglage;
  die Wank-Messung ist für Autos aussagekräftig (Browser-Test mit Gipfel GT).
- Handy nur per CDP emuliert, kein physisches Gerät; Software-WebGL im Preview.
- Die offenen Testpunkte aus v1.24 (Passkurier unter 90 s, Landungen, Rennen ohne Wandkontakt) wurden
  nicht angefasst.

## Checks

- `npx tsc --noEmit` grün
- `npx vitest run` 243/243 (25 Dateien; `tuning.test.ts` mit 12 Tests)
- `npm test` 130/130
- `npm run build` grün (bekannte Chunk-Warnung >500 kB), `VollgasPage-D70EZdRy.js` 646,64 kB

## Live

Commit `12bebe4` auf main. `https://fm-plays-de.vercel.app/vollgas` lädt `assets/main-DdNYXDUw.js`
(336.381 Bytes) → `assets/VollgasPage-D70EZdRy.js` (HTTP 200, **646.643 Bytes**, `v1.25` 2×, `v1.24` 0×,
`__vollgasDebug` 0×, `WERKSTATT` 4×). Browser auf der Live-Seite: Titel „Vollgas v1.25 – FMPlays“,
HUD `vollgas-version` = „v1.25“, Seitentext enthält v1.25 und kein v1.24, kein DEV-Debug-Hook;
Screenshot `docs/screenshots/vollgas-v125-live.png`.
