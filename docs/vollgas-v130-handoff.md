# Vollgas v1.30 – Gangautomatik und Autobahn-Nachweis (Handoff)

## Gebaut

- **Gangautomatik (`sim/physics.ts`, `shiftGear`):** Hochschalten bei `speed > upperOf(gear) * 0.94`, Runterschalten bei `speed < upperOf(gear - 1) * 0.84`. Die 10-%-Hysterese verhindert Springen. Damit schaltet der voll getunte Gipfel GT bei ca. 136 km/h vom 3. in den 4. Gang, statt am Drehzahlbegrenzer zu hängen; danach läuft die Automatik bis in den höchsten Gang weiter und dreht normal aus. Kein manuelles `KeyX` mehr nötig.
- **Test (`sim/fahrwerk.test.ts`):** Neuer Test „v1.30: Automatik schaltet bei jedem Fahrzeug mit und ohne Vollgas-Tuning sauber bis in den höchsten Gang“ über alle `VEHICLES`, Basis und Tuning 3/3/3, 120 s Vollgas: Gänge 1 bis höchster Gang je einmal, keine Rückschritte, höchster Gang erreicht, über 120 km/h; getunter Rally verlässt Gang 3 zwischen 130 und 140 km/h. Alte Hysterese-Assertions auf 0,94/0,84 angepasst.
- **Bremshilfe (`sim/race.test.ts`):** Neuer Test „v1.30: Autobahn-Bremshilfe deckelt die Geraden nicht auf 136 km/h, bremst aber vor der Anschlussstelle“: 41 m/s auf der Geraden → Vollgas, kein Bremsen; 42 m/s vor der Zone → Bremse aktiv. Die v1.29-Bremshilfe (Faktor 1 auf `autobahn`) bleibt unverändert.
- **Version:** `VOLLGAS_VERSION` = `v1.30`, `src/data/games.ts` (+ Test), Titel/HUD laden v1.30.

## Tests / Build (alle grün)

- `npx tsc --noEmit`: grün
- `npx vitest run`: **271/271** (27 Dateien), darunter `fahrwerk.test.ts` 24, `race.test.ts` 13
- `npm test`: **130/130**
- `npm run build`: grün (bekannte Chunk-Warnung), `VollgasPage-BCZlVCq0.js` 681,62 kB, `main-BjxMs6uu.js` 338,29 kB

## Browser (Dev-Server, Playwright, echte Tasten-Events per Hilfsskript)

- **Hilfsskript:** Ein in die Seite injizierter Regler las `__vollgasDebug()`, projizierte die Position auf die Autobahnroute und sendete echte DOM-`KeyboardEvent`s (`code: 'KeyW'/'KeyA'/'KeyS'/'KeyD'`) per `window.dispatchEvent`, ca. 60 fps. **Kein `KeyX`**, kein Erfolgs-Hook, keine Änderung an Spiel-Code oder Speicherständen durch das Skript. Testprofil: Gipfel GT mit Rally-Tuning 3/3/3, Autobahn-Eintrag vor R1 auf leer gesetzt (Stadt/Berg-Titel blieben), Schaden zwischen den Rennen zurückgesetzt (Auto rollt nach dem Overlay gegen die Wand).
- **Automatik in der Fahrt:** Schaltfolge im Rennen: 1→2 bei 41 km/h, 2→3 bei 88 km/h, 3→4 bei **136 km/h** (8.027 U/min), danach konstant 138–139 km/h auf den Geraden und 122 km/h in den Anschlussstellen-Zonen, ohne Gangwechsel, ohne Drehzahlbegrenzer, ohne `KeyX`.
- **Rennen 1 „Ostring-Sprint“:** **1. Platz, 129,61 s, Zustand 100 %, +10 P**; Tabelle Du 10, Frida Lenz 7, Oskar Wendt 5, Nele Hartwig 3. Screenshot `vollgas-v130-r1-result.png`.
- **Rennen 2 „Anschlusshatz“:** **1. Platz, 129,63 s, Zustand 100 %, +10 P**; Tabelle Du 20, Frida Lenz 14, Oskar Wendt 10, Nele Hartwig 6. Screenshot `vollgas-v130-r2-result.png`.
- **Rennen 3 „Ring-Finale“:** **1. Platz, 129,61 s, Zustand 100 %, +10 P**; Overlay „Meistertitel / Autobahn-Meister / MEISTERPRÄMIE +30.000 €“, Tabelle Du 30, Frida Lenz 21, Oskar Wendt 15, Nele Hartwig 9, „in der Bestenliste eingetragen“. Geld 130.600 → **161.000 €** (Rennprämie + 30.000 €). Screenshots `vollgas-v130-champion.png`, `vollgas-v130-menu-champion.png`.
- **Reload-Gegenprobe:** Nach zweimaligem Neuladen bleibt `fmplays_vollgas_championship_v1` mit allen drei Rennen (`place:1, points:10, time:129.61/129.63/129.61, order:[3,0,1,2]`) und `title:true, bonusPaid:true`; Geld bleibt **161.000 €**, keine Doppelauszahlung. Menü zeigt „Meistertitel: Autobahn-Meister · +30.000 € erhalten“.
- **Touch-Layout:** 390×844 und 360×780 je `innerWidth = scrollWidth` (390/390, 360/360). Für den Tipp-Test wurde der Autobahn-Eintrag kurz auf leer gesetzt, weil eine abgeschlossene Liga keine Startknöpfe mehr zeigt; danach wurde der Meisterstand wiederhergestellt (Geld 161.000 €, Titel/Prämie da). In beiden Breiten Startknopf in der Autobahn-Karte angetippt → Rennen startet mit Countdown „2 BEREIT MACHEN“, Route `autobahn`. Screenshots `vollgas-v130-touch-390-card.png`, `vollgas-v130-touch-390-start.png`, `vollgas-v130-touch-360-card.png`, `vollgas-v130-touch-360-start.png`.

## Live (fm-plays-de.vercel.app/vollgas, Commit 2b1bb0f)

- `assets/main-BjxMs6uu.js` → `assets/VollgasPage-BCZlVCq0.js` (HTTP 200, **681.628 Bytes**, `v1.30` 2×, `v1.29` 0×).
- Browser auf der Live-Seite: Titel „Vollgas v1.30 – FMPlays“, HUD `vollgas-version` = `v1.30`, Seitentext v1.30/kein v1.29, kein Debug-Hook. Screenshot `vollgas-v130-live.png`.

## Offen

- Kein offener Punkt aus dem v1.30-Auftrag.
- Die Fahrten nutzten einen externen Tastatur-Regler (Hilfsskript), keine freihändige Fahrt; Touch nur als Browser-Viewport/Klick, kein physisches Handy; weitere Autobahn-Runden wurden nicht gefahren.
