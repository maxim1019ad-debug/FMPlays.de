# Vollgas v1.29 – Autobahn-Liga (Handoff)

## Gebaut

- **Vierte Meisterschaft „Autobahn-Liga“** in `sim/championship.ts`: 40 ★ Einstieg, Meisterprämie 30.000 €, Titel „Autobahn-Meister“, Key `fmplays_vollgas_championship_v1`, drei Rennen „Ostring-Sprint“, „Anschlusshatz“, „Ring-Finale“ (je 1 Runde), Punkte 10/7/5/3/1, eigene KI-Namen Frida Lenz, Oskar Wendt, Nele Hartwig. Bestehende Ligen (Stadt 0 ★/8.000 €, Hafen 8 ★/12.000 €, Berg 24 ★/20.000 €) unverändert.
- **Strecke:** `RACE_ROUTES.autobahn` auf der Außenfahrbahn in Ringrichtung, Ideallinie auf Spur 1 (`laneRadius('outer', 1)` = 766,85 m), 320 Punkte, Länge 4818,2 m, `maxLat` 1,9. Startaufstellung mit ±1,7 m Versatz und Reihen bei −3,0/−10,2 m (kein Startkontakt), Countdown und Zielwertung wie bei den anderen Ligen.
- **KI:** `AUTOBAHN_AI_STYLES` mittel: vmax 41,7/40,3/38,9 m/s (150/145/140 km/h), `cornerSpeed` an den Anschlussstellen Ost (0,55 rad) und West (π) auf 34 m/s begrenzt (±0,12 rad), sonst 50 m/s (kein Kurvenlimit; die Geraden sind für die KI frei). Die KI nutzt die vorhandene Wandkorrektur.
- **Leitplanken:** `highwayRaceBlocked(x,z)` sperrt radial außerhalb von `carriagewayRange('outer')` mit 0,6 m Rand; im Autobahn-Rennen für Spielerphysik, Lenkhilfe, KI und Kollisionsauflösung aktiv.
- **Verkehr im Rennmodus:** `HighwayTraffic.setRaceMode(true)` (in `highway.ts`/`highwayVisual.ts`): auf der Außenfahrbahn bleiben nur 2 der 7 Bots aktiv (IDs 0 und 5), beide fest auf Spur 0 (rechts) mit 90 km/h und ohne Spurwechsel; die 5 inneren Bots der Gegenrichtung fahren normal 110–130 km/h weiter. Übrige Außen-Bots sind `active=false` und ausgeblendet. `clearRace` setzt den Race-Modus aus.
- **Polizei:** bleibt über das bestehende `setRaceSuspended(true)` in `startRaceInternal`/`restartRaceInternal` auch für die neue Liga aus dem Rennen; im Browser mit Stufe 4 geprüft (0 Autos im Rennen).
- **Bremshilfe-Korrektur:** `assist.ts` nutzt auf `route.id === 'autobahn'` den Faktor 1 statt 0,9; sonst deckelte die Hilfe die Geraden mit `cornerSpeed` 42 m/s auf 136 km/h und machte das Rennen gegen 140–150 km/h schnelle KI ungewinnbar. Tests in `race.test.ts` entsprechend auf max. 50 m/s angepasst.
- **Version:** `VOLLGAS_VERSION` = `v1.29`, `src/data/games.ts` (+ Test), Titel/HUD laden v1.29.

## Tests / Build (alle grün)

- `npx tsc --noEmit`: grün
- `npx vitest run`: **269/269** (27 Dateien), darunter `championship.test.ts` 11, `race.test.ts` 12, `highway.test.ts` 7, `assist.test.ts` 4
- `npm test`: **130/130**
- `npm run build`: grün (bekannte Chunk-Warnung), `VollgasPage-B5Wtminh.js` 680,85 kB

## Browser (Dev-Server, Playwright, echte Tastatur, kein Autopilot)

- **Sperre:** 33 ★ → Autobahn-Karte `data-locked="true"`, Text „Ab 40 Sternen – du hast 33“; 42 ★ → Karte offen, Tabelle Du/Frida Lenz/Nele Hartwig/Oskar Wendt 0 P. Screenshots `vollgas-v129-autobahn-locked.png`, `vollgas-v129-autobahn-menu.png`.
- **Polizei/Verkehr:** Rennen mit `__vollgasPoliceSetLevel(4)` gestartet: `routeId: 'autobahn'`, Länge 4818,2 m, Polizei 0 Autos, `highway.debug()`: 7 aktive Bots (2 außen + 5 innen), `raceMode: true`, 90–128 km/h.
- **Rennen 1 „Ostring-Sprint“:** mit echten `KeyW/A/S/D`-Events und Gangwechsel (KeyX auf 5, weil die Automatik bei Vollgas-Tuning im 3. Gang am Drehzahlbegrenzer bei 136 km/h hängt) gefahren: **4. Platz, 138,73 s, Zustand 100 %, +3 Punkte**; Tabelle Frida Lenz 10, Nele Hartwig 7, Oskar Wendt 5, Du 3. **Rennen 2 und 3 wurden nicht zu Ende gefahren; kein Meistertitel, keine 30.000-€-Prämie, keine Reload-/Doppelauszahlungs-Gegenprobe für den Autobahn-Titel.** Die R1-Zeit des Ersten wurde nicht gespeichert; Frida Lenz gewann R1 (Zielreihenfolge [Frida, Nele, Oskar, Du]).
- **Reglerstand:** Ein externer Tastaturregler (Gierraten-/Radiusregelung mit PWM) hielt den Wagen auf dem Ring bis ca. 130 km/h stabil, verlor bei 140–153 km/h aber die Spur bzw. drehte sich beim Bremsen/Lenken in den Anschlussstellenbereichen ein. Der Testspeicher wurde dabei zurückgesetzt (Autobahn-Eintrag im Championship-Store aktuell leer); Stadt- und Berg-Titel im Testprofil blieben erhalten.
- **Touch-Layout (Viewport, kein echter Touch):** 390×844 `scrollWidth 390/390`, Autobahn-Karte vorhanden (317 px breit, `locked=false`); 360×780 `scrollWidth 360/360`, Karte 287 px. Antippen der Karte wurde nicht erneut geprüft. Screenshots `vollgas-v129-touch-390.png`, `vollgas-v129-touch-360.png`.

## Live (fm-plays-de.vercel.app/vollgas, Commit aa03d70)

- `assets/main-B003Wj5X.js` → `assets/VollgasPage-B5Wtminh.js` (HTTP 200, 680.850 Bytes, `v1.29` 2×, `v1.28` 0×).
- Browser: Titel „Vollgas v1.29 – FMPlays“, HUD `vollgas-version` = `v1.29`, Seitentext v1.29/kein v1.28. Screenshot `vollgas-v129-live.png`.

## Offen

- Autobahn-Rennen 2 und 3 im Browser bis zur Zielauswertung fahren, Autobahn-Titel + 30.000 € + Reload-Gegenprobe nachweisen (dafür ist ein stabiler Regler für 140–150 km/h oder eine Anpassung der Spieler-Gangautomatik nötig; die Automatik bleibt bei Vollgas-Tuning im 3. Gang bei 136 km/h hängen und muss manuell mit KeyX auf 5 geschaltet werden).
- Touch-Antippen der Autobahn-Karte und echte Touch-Fahrt erneut prüfen.
- Kein PR, Commits direkt auf `main` (Code- und Doku-Commit).
