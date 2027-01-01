# Vollgas v1.28 – kurzer Handoff

Stand: 01.01.2027. Version v1.28 in `src/vollgas/shared/constants.ts`, `src/data/games.ts`,
`src/data/games.test.ts`, `CREDITS.md`, `CHAT_HANDOFF.md` und diesem Handoff.

## Was neu ist

- **Polizei hält sich aus Rennen heraus** (`sim/police.ts`, `game/engine.ts`): `PoliceSystem.setRaceSuspended(true)`
  setzt bei jedem Rennstart (Meisterschaft und Auftrag) alle Streifen/Verfolger auf `idle`, versteckt sie,
  schaltet Spikes, Hubschrauber, Sichtungen und Sirene aus. Fahndungsstufe und Heat bleiben erhalten.
  `update()` liefert im Suspend-Zustand `[]`, `blocksAt()` ist überall `false`; die Engine überspringt
  Polizeikontakte und `blocksAt`-Abfragen, solange eine `raceSession` läuft. Bei Rennende
  (`clearRace`) werden die Autos per `sendToPatrol` zurückgeschickt, die Reserve-Verfolgung wird bei
  Bedarf neu angefordert. Unit-Test in `police.test.ts` (12 Tests in der Datei).
- **Qualm bei 0 %** (`game/engine.ts`, `emitDamageSmoke`): Rate `9 + density*18` (vorher 16 + 42),
  Hecknähe `wheelBase*0.32 + 0.1` (vorher 0.5 + 0.15), Größe `0.65 + density*0.35 + rand*0.4`,
  Leben `0.45 + density*0.2 + rand*0.3`, Alpha `min(0.38, 0.15 + density*0.1)`, ruhigere
  Geschwindigkeit und Gravitation. Die Straße bleibt in der Cockpit-Ansicht sichtbar.
- **Berg-Start und Wende am Brückenkopf geprüft** (nur Messung, keine Codeänderung): `raceStartPose('berg')`
  = (-342,6, -168,4), Abstand zur `BERG_JUNCTION` 174,1 m; Startaufstellung s = -3/-8,4 m;
  Wende am Brückenkopf mit `cornerSpeed` 6,5 m/s und 24 m freiem Radius. Die Strecke ist an dieser
  Stelle fahrbar; kein Aufweiten nötig.
- **Version v1.28** über `VOLLGAS_VERSION` in Titel, Ladebildschirm, HUD, Menü und Einstellungen,
  zusätzlich Tagline/Version in `games.ts` und `games.test.ts`.

## Checks

- `npx tsc --noEmit` grün
- `npx vitest run` **266/266** (27 Dateien, `police.test.ts` 12)
- `npm test` **130/130**
- `npm run build` grün (bekannte Chunk-Warnung >500 kB), `VollgasPage-CxYcZbg6.js` **679,09 kB**
  (gzip 207,08 kB), `main-BhDdk7h7.js` 337,76 kB

## Browser-Nachweise (Playwright, Dev-Server, echte Tastatur/Touch, kein Autopilot)

Testprofil (localStorage Dev-Origin): Geld 100.000 € Start, 33 ★ aus 11 Missionen à 3★, Garage
`[rally, pfeil, keks]`, aktiv Rally mit Motor/Reifen/Fahrwerk 3/3/3, Schaden/Tank leer. Rennen mit
externem Wegpunkt-Regler über echte `page.keyboard`-Events (`KeyW`/`KeyS`/`KeyA`/`KeyD`, Pure-Pursuit
auf `__vollgasDebug.race.route`, lokale Fortschrittsverfolgung gegen Sprünge an Serpentinen,
Pausen per `Escape` auf Geraden; kein DEV-Autopilot, kein Erfolgs-Hook). `KeyT` wurde auf Berg nicht
benutzt.

- **Polizei (Hafen-Sprint, Auftrags-/Meisterschaftsrennen):** vor dem Rennen `__vollgasPoliceSetLevel(4)`:
  Stufe 4, 12 Autos (7 Patrouillen, 4 Verfolger), Heat 72,8. Während des Rennens: Stufe 4, 0 Autos,
  0 Patrouillen, 0 Verfolger, 0 Sperren, 0 Spikes, Zustand 100 %; Rennen gefahren: 4. Platz, 3 P,
  85,65 s, **Zustand 100 %**, Fahndung 4/5 sichtbar. Nach „Verlassen“: Stufe 4, 11 Autos, 6 Patrouillen,
  4 Verfolger, 1 Sperre, 1 Spike, Zustand 100 % → Polizei arbeitet wieder normal.
  Screenshot `vollgas-v128-police-race-result.png`.
- **Stadt-Liga (3 Rennen, alle mit Tastatur gefahren):**
  - R1 Stadt-Sprint: 1. Platz, 149,86 s, +10 P, Zustand 100 %. Tabelle Du 10, Lena 7, Tom 5, Mira 3.
  - R2 Stadtjagd: 1. Platz, 128,49 s, +10 P, Zustand 100 %. Tabelle Du 20, Lena 14, Tom 10, Mira 6.
  - R3 Stadt-Finale: 1. Platz, 132,08 s, +10 P, Zustand 100 %; Overlay „Meistertitel / Stadt-Meister“,
    „+8.000 €“, Tabelle Du 30, Lena 21, Tom 15, Mira 9; Geld 99.700 → **107.900 €**; Store
    `title:true, bonusPaid:true`. Screenshot `vollgas-v128-stadt-champion.png`.
  - Nach „Verlassen“ und Reload: Geld 107.900 €, Titel und drei Rennen bleiben, Menü
    „Meistertitel: Stadt-Meister · +8.000 € erhalten“, keine zweite Auszahlung.
- **Berg-Liga (3 Rennen, alle mit Tastatur gefahren):**
  - R1 Pass-Sprint: 3. Platz, 204,37 s, +5 P, Zustand 100 %; Nora 10, Sven 7, Du 5, Milo 3.
    (Der erste Lauf hatte zwei Controller-Hänger an den Serpentinen; mit lokaler Fortschrittsverfolgung
    lief das Rennen sauber zu Ende.)
  - R2 Serpentinenjagd: 1. Platz, 205,07 s, +10 P, Zustand 100 %; Nora 17, Du 15, Sven 12, Milo 6.
    Zwischen R1 und R2 Schaden im Testprofil zurückgesetzt (das Auto rollte nach dem Overlay im
    Stand gegen die Wand). Screenshot `vollgas-v128-berg-r2-result.png`.
  - R3 Gipfel-Finale: 1. Platz, 203,41 s, +10 P, Zustand 100 %; Overlay „Meistertitel / Berg-Meister“,
    Pokal, **+20.000 € Meisterprämie**, Tabelle **Du 25**, Nora 24, Sven 17, Milo 9; Store
    `title:true, bonusPaid:true`. Geld vor R3 108.300 € → danach **128.400 €** (Meisterprämie 20.000 €,
    dazu 100 € aus dem Rennen). Screenshot `vollgas-v128-berg-champion.png`.
  - Nach „Verlassen“ und Reload: Geld 128.400 €, beide Titel (Stadt und Berg) und alle Rennen bleiben,
    kein Overlay, keine zweite Auszahlung; Menü zeigt „Meistertitel: Berg-Meister · +20.000 € erhalten“
    und „Stadt-Meister · +8.000 € erhalten“ (`vollgas-v128-leagues-after-reload.png`).
- **Echter Touch-Test (CDP `Input.dispatchTouchEvent`, echte Finger-Punkte, kein Mausklick):**
  - **390×844:** `scrollWidth 390 = innerWidth`, alle fünf Touch-Knöpfe (`Gas`, `Bremse`, links, rechts,
    `Handbremse`) vollständig im Bild. Gas halten: 0 → 14,36 km/h; Gas + links halten: Yaw 1,52 → 1,68.
    Auftrags-Menü per Touch geöffnet, `scrollWidth 390/390`; Hafen-Kachel „Starten“ per Touch getippt
    → Rennen startet (`phase: countdown`, `routeId: hafen`, Countdown 2,22 s).
  - **360×780:** `scrollWidth 360 = innerWidth`, alle fünf Knöpfe im Bild. Gas halten: 0 → 13,35 km/h;
    Gas + links: Yaw 1,52 → 1,68. Menü per Touch geöffnet, `scrollWidth 360/360`; Kachel „Starten“
    per Touch getippt → Hafen-Rennen startet (`countdown`, 2,22 s).
  - Screenshots `vollgas-v128-touch-390-drive.png`, `-390-missions.png`, `-390-race-start.png`,
    `vollgas-v128-touch-360-drive.png`, `-360-missions.png`, `-360-race-start.png`. Die Touch-Läufe
    nutzten `?devfast=1` (3D-Renderer aus), daher zeigen diese Bilder HUD/Knöpfe auf dunklem Grund;
    Layout, Trefferflächen und Eingaben sind echt, die 3D-Szene ist separat in den Render-Screenshots
    geprüft.
- **Qualm-Screenshots (Fahrersicht, 1024×659, ohne `devfast`, Renderer aktiv):**
  - `vollgas-v128-smoke-0.png`: Cockpit, Zustand 0 %, HUD-Zustand rot + „Qualm“, Straße sichtbar.
  - `vollgas-v128-smoke-40.png`: Cockpit, Zustand 40 %, Straße sichtbar, kein Qualm (Qualm setzt laut
    `damageModifiers` erst unter 25 % ein).
  - Zusätzlich aus Verfolgersicht: `vollgas-v128-smoke-0-chase.png` zeigt kleine graue Qualmpunkte
    direkt am Heck, `vollgas-v128-smoke-40-chase.png` zeigt keinen Qualm; Straße jeweils frei.
- **Schauraum-Sternsperre:** Pause-Menü → Autohaus, Karte „Blitz 1200“ (60.000 €, 40 ★ nötig) bei
  33 ★: Kaufknopf deaktiviert mit Text **„Ab 40 Sternen – du hast 33“**; Klick auf den gesperrten
  Kaufknopf ändert weder Geld (128.400 €) noch Garage. Screenshot `vollgas-v128-showroom-lock.png`.
- **Live (fm-plays-de.vercel.app/vollgas, 01.01.2027, Commit 7530026):**
  `assets/main-BhDdk7h7.js` (337.767 Bytes) → `assets/VollgasPage-CxYcZbg6.js` (HTTP 200,
  **679.096 Bytes**; `v1.28` 2×, `v1.27` 0×, `__vollgasDebug` 0×, Key 1×). Browser auf der Live-Seite:
  Titel „Vollgas v1.28 – FMPlays“, HUD `vollgas-version` = „v1.28“, Seitentext enthält v1.28 und kein
  v1.27, kein DEV-Debug-Hook; Screenshot `vollgas-v128-live.png`.

## Ehrliche Hinweise

- Die Fahrten nutzen einen externen Tastatur-Regler (echte Playwright-Keydown/-Keyup), kein
  freihändiges Fahren. Auf Berg wurde der Regler nach Controller-Hängern auf lokale
  Fortschrittsverfolgung umgestellt und mit Pausen auf Geraden gefahren; die Finalzeiten 205,07 s und
  203,41 s gelten mit diesen Regler-Pausen (die Rennuhr steht während der Pause).
- Berg-R1 wurde 3. Platz; erst mit zwei Siegen in R2/R3 wurde der Titel mit 25:24 Punkten gewonnen.
  Der Titel war also nur knapp und nicht in jedem Lauf gewinnbar; mit dem vorsichtigen Regler ist
  Nora Albrecht auf den Serpentinen etwa gleich schnell.
- Zwischen Berg-R1 und R2 wurde der Schaden im Testprofil zurückgesetzt, weil das Auto nach dem
  Overlay im Stand gegen die Wand rollte. Innerhalb der gewerteten R2/R3 lag der Zustand durchgehend
  bei 100 %.
- Touch-Bilder wurden mit `?devfast=1` aufgenommen (kein 3D-Render); die echten 3D-Ansichten zeigen
  die Qualm-/Verfolger- und Champion-Screenshots. Kein Test auf einem echten Handy.
- Die offenen v1.24-Punkte, Web-GTA und Europa-Krone wurden nicht angefasst.
