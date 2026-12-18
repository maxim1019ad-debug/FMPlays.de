# Web GTA – Projektbericht

Stand: 18. Dezember 2026 · Basis: `git log --oneline` auf `main` (84 Commits im Repo, davon 49 mit
Web-GTA-Titel; 42 ändern `src/webgta/` oder `web-gta.html`) · Nichts erfunden, nur was im Repo/Log
steht.

Web GTA entstand in vielen Chats nacheinander auf dem bestehenden FMPlays.de-Repo. Vor Web GTA
gab es dort bereits das Portal, Subway Runner, Auth/Admin, Vercel-Umbau und GTA FM v1.7
(Commits `c816000` bis `94f7642`). Web GTA beginnt mit `1c134de` am 18.12.2026.

## Phase 1 + 2: Grundgerüst und Engine

- **`1c134de`** – Web GTA: eigenständige Route `/webgta` mit Phase 1 (Struktur, Architektur) und
  Phase 2 (Core-Engine, Grafik). Eigene Seite `web-gta.html`, `src/webgta/`, `tsconfig.webgta.json`,
  Vercel-Rewrites, `core/` (EventBus, GameLoop, InputManager, AudioEngine), `gfx/` (Presets,
  prozedurale Texturen, SkyDome, PostProcessing, GameRenderer), `demo/`-Showcase, erste Tests.
- **`9d89254`** – CC0-Assets für Fahrzeuge, Stadt, Himmel und Texturen ablegen.
- **`59ed12f`** – HDRI-Umgebung, selektives Bloom, Schatten on demand, VFX-Pools und Regen.

## Phase 3: Fahrzeuge, Stadt, Spieler

- **`ac54816`** – Fahrzeug-Modul mit CC0-Autos, Arcade-Physik, Fahrkamera, Effekt-Pools und
  Motorsound.
- **`e87254a`** – komplette Stadtwelt Neon Bay (Chunks, Distrikte, Straßen, Ampeln, Props,
  Kollision, Minimap).
- **`5f2fc06`** – Spieler zu Fuß mit Rig, Third-Person-Kamera und Kampfsystem.

## Phase 4 + 5: Polizei, HUD, Verkehr, Audio, Missionen

- **`6c501c2`** – Polizei, Fahndung und Verhaftung.
- **`ddfb5d6`** – HUD, Minimap, Menüs, Speichern und Touch-Steuerung.
- **`3516e33`** – Verkehr und Fußgänger (NPC-Autos auf Spurgraph, Fußgänger, Panik, LOD, Pools).
- **`8b7ac8b`** – Weltgrenze auf 800 m und Spieler-Spawn neben dem Startauto.
- **`3fc8bae`** – Audio komplett (Hupe, Radio, Ambience, Zusatz-Effekte).
- **`edebb44`** – Missionen (Rennen, Flucht, Lieferung) mit Markern, Timer und Save.

## Realismus, Integration, Wetter

- **`77f3e85`** – echte CC0-Texturen und -Modelle, realistische Gebäude und Atmosphäre.
- **`b590e5d`** – Integration, Save-Verdrahtung, Namen und Steuerung vereinheitlicht.
- **`b8ba1ec`** – Grafik-Runde 2: realistische Autos, Palmen, Straßendetails, Fassaden und
  Atmosphäre.
- **`8e4914a`** – Atmosphäre und Wetter (weicher Tag-Nacht-Verlauf, Regen, Wolken, Nachtlichter).

## Browser-Tests und Balance

- **`04a3d92`** – Browser-Testbericht und E2E-Testskript (`docs/WEB_GTA_TESTBERICHT.md`,
  `e2e/webgta-e2e.mjs`).
- **`1bfd0ad`** – Testbericht und E2E-Skript auf Missions-/Save-Stand aktualisiert.
- **`a519bde`** – Missionen und Fahrgefühl nach Browser-Testfahrten ausbalanciert.

## Audio, Performance, Läden, Nebenjobs, Website

- **`5b736da`** – Radio-Sender mit echten Musikschleifen und Atmosphäre aufgewertet (3 Sender).
- **`81a76c5`** – Performance-Presets, LOD und Messung für Handy und Desktop
  (`docs/WEB_GTA_PERFORMANCE.md`, `PerfMeter`, F9-Overlay).
- **`91baeaf`** – Läden für Geldausgabe (Werkstatt, Waffenladen, Imbiss).
- **`38f2c65`** – Nebenjobs Nachtfahrt-Taxi und Kiezpakete im freien Spiel.
- **`a53cd38`** – Startseiten-Banner, SEO-Metadaten und Ladeanzeige auf FMPlays.de.

## Performance-Runde 2 + Feinschliff

- **`9fe0996`** – NPC- und Polizeiautos bündeln, Draw Calls senken (InstancedMeshes, Rig-Meshes
  verschmolzen, Polizeimodelle gebündelt).
- **`52680d6`** – Zielhilfe, Kameraschutz und Schussgefühl verbessert.
- **`af69e73`** – Touch-Taps, Touch-Erkennung, Startmenü und Missionsfälle beheben.
- **`2e0e1af`** – Missionen Schattenfahrt und Heisse Ware ergänzt (jetzt 5 Missionen).
- **`2b56b7a`** – Erfolge, Statistik und Zielhilfe-Schalter im Pausenmenü (12 Erfolge).
- **`4267439`** – Erfolgstest nutzt die vorhandenen Missions-IDs.
- **`4789264`** – Analoge Touch-Steuerung für Spieler und Auto (Joystick 360°, Lenkung + Gas/Bremse).
- **`7b3949c`** – Stadt-Geometrien über Texturatlas und Chunk-Batches bündeln (Performance-Runde 3:
  Schilder/Neon-Atlas, Decal-Atlas, Vegetation je Chunk, Grundfläche eingemerged).

## Doku, Handy-Layout und offene Punkte (18.12.2026)

- **`90a737b`** – Doku, Spielanleitung, Feature-Liste, Projektbericht und Hilfe-Texte aktualisieren
  (Architektur auf finalen Stand, Anleitung/Features/Projektbericht neu, `README.md`, Hilfe in
  `ui/content.ts` um Läden, Taxi, Pakete, Erfolge, Zielhilfe und Touch-Tasten erweitert).
- **`683d98a`** – Handy-Layout in Hoch- und Querformat aufgeräumt: Touch-Knöpfe, Radio/Hupe,
  Fahrzeuganzeige, Laden-Panel, Mission/Tutorial/Job und Pausenmenü überlappen sich nicht mehr und
  sind mindestens 44 px groß; neuer Handy-Test `e2e/webgta-mobile.mjs` mit Screenshots 50–66.
- **`68514e5`** – offene Punkte beheben: Wetterstand und Einstellungen (Lenk-Empfindlichkeit,
  Joystick-Modus, Vibration) im Save inkl. Migration des alten Wetter-Schlüssels; Haptik,
  Schattenfahrt-Ziel und Heisse-Ware-Übernahme nach Reload, NPC-Bremslichter, Scheibenwischer,
  colormap-Fallback und toter `player/TouchControls`-Code bereinigt.

## Fotomodus, Geheimcodes und Grafik-Finale (18.12.2026)

- **`5417ddd`** – Fotomodus und Geheimcodes ergänzen: Fotomodus (F10/HUD-Kamera-Knopf) pausiert
  Simulation und Audio, blendet HUD/Touch aus und orbitet kollisionssicher um Spieler oder Auto;
  Geheimcodes `GELD`, `STERNE`, `REGEN`, `SONNE`, `ZEIT`, `REPARATUR`, `NITRO` mit 3-s-Fenster,
  Ton/Toast und Debug-Zugriff. Neue Dateien `src/webgta/fun/photoMode.ts`, `fun/photoMode.css`,
  `fun/photoMode.test.ts`, `fun/cheatCodes.ts`, `fun/cheats.test.ts`,
  `docs/WEB_GTA_GEHEIMCODES.md`.
- **`84f5a05`** – Grafik-Pass für Atmosphäre: weichere Wolken, Sonnenuntergangs-Rot, Silberrand,
  Linsenglanz, runde Sterne, Vignette im Post-Pass, schräger Regen im Wind, nasse Autos mit
  Tropfen-Glanz, Neon-Wasserreflexionen (InstancedMesh), NEON-BAY-Schild an der Einfahrt,
  Werbetafeln, Bordsteinfarben, Zeitungskästen, Mülltonnen, Laternenkabel und Lichtinseln an
  Promenade, Kai und Denkmal; alles prozedural und auf Low aus oder günstig.
- **`1ca15f2`** – Browser-Testbericht Runde 2 (`docs/WEB_GTA_TESTBERICHT_2.md`) und
  Feature-Testskript `e2e/webgta-features.mjs` mit Screenshots `f2-*`; dokumentiert Läden,
  Taxi-Job, Kiezpakete, Schattenfahrt, Heisse Ware, Erfolge/Statistik/Zielhilfe, Touch,
  Regression und Performance. Stand `5417ddd`: keine Blocker, aber M1/M2/K1/K2/K3 offen.
- **`0f08b5c`** – Fotomodus auf dem Handy testen und reparieren: „Beenden“-Knopf 44 px hoch,
  Touch-Hinweis nennt die Finger-Gesten, Kamera-Knopf mit SVG-Symbol, Zeiger werden beim Beenden
  geleert; neuer Handy-/PC-Test `e2e/webgta-photo.mjs` mit Screenshots `pm-*` (Desktop, Hoch- und
  Querformat, Pinch, Fotomodus während Mission).
- **`181d31f`** – Release-Check für Stand `1ca15f2` (`docs/WEB_GTA_RELEASE_CHECK.md`) mit
  Git-Status, Checks (261 Tests), Bundle/Assets (112,9 MiB roh / 87,3 MiB gzip), Website,
  Doku-Abweichungen und Fazit „auslieferbar mit Risiken“. Der Commit lag zunächst nur auf einem
  parallelen Chat-Branch und wurde bei der Doku-Runde per Cherry-Pick als `e154296` auf `main`
  nachgetragen. Danach Doku-Lücken geschlossen: Fotomodus und Geheimcodes in Anleitung, Features,
  Architektur und README, Testzahlen auf 261 aktualisiert, dieser Projektbericht ergänzt.

## Was in dieser Runde (Doku-Chat) dazukam

- `docs/WEB_GTA_ARCHITECTURE.md` vollständig aktualisiert (Ziel, finale Steuerung, Module,
  Save-Format, Presets, Build/Deploy, Tests/E2E, offene Punkte).
- `docs/WEB_GTA_SPIELANLEITUNG.md` neu (Anleitung für Spieler in einfachem Deutsch).
- `docs/WEB_GTA_FEATURES.md` neu (Feature-Liste + ehrliche Grenzen).
- `docs/WEB_GTA_PROJEKTBERICHT.md` neu (dieser Bericht).
- `README.md` neu mit Projektübersicht und Web-GTA-Abschnitt.
- `src/webgta/ui/content.ts`: Hilfe-Texte um Läden, Taxi, Kiezpakete, Erfolge, Zielhilfe,
  Radio/HUPE am Handy, „?“-Hilfe und Pause ergänzt.

## Verifikation (Stand der Doku-Runde zu Fotomodus/Geheimcodes)

- `npm test` → **261/261 grün** (18.12.2026, damals).
- `npx tsc -p tsconfig.webgta.json --noEmit` → im Release-Check `181d31f` grün; in der reinen
  Doku-Runde kein TypeScript geändert.
- `npm run build` → im Release-Check grün (Vite, `dist/` 112,9 MiB roh).
- Browser-/Handy-Test in dieser Runde nicht erneut durchgeführt (nur Doku geändert).

## Testbericht-Fixes, Kamera-Optionen und Städte-/Minimap-Aufwertung (18.12.2026)

- **`a53cf71`** – Doku um Fotomodus, Geheimcodes und Testzahlen ergänzen (Anleitung, Features,
  Architektur, README, Projektbericht).
- **`504a4ea`** – Release-Check für Stand `1ca15f2` ergänzen (Docs/Release-Check auf `main`).
- **`7c65156`** – Testbericht-Fehler beheben: ESC im Laden schließt nur das Laden-Panel,
  Missions-Hinweis ist als Touch-Button antippbar, Distanz und Spielzeit werden live erfasst und
  gespeichert, Radio-Overlay/Badge sind in Menüs ausgeblendet, Schattenfahrt startet auf freier
  Fläche (-156, -236) statt auf Bordsteinkanten. Neue Datei `save/playStats.ts` mit Tests.
- **`24771f4`** – ungenutzte Assets entfernen und Temp-Ordner ignorieren.
- **`b9d109c`** – In-Game-Hilfe um Fotomodus, Geheimcodes und Pausenmenü ergänzen.
- **`1e06b6a`** – Logikfehler in Fahrzeugen, Verkehr, Polizei, Spieler, Missionen und Gameplay
  beheben (u. a. Kollision, Schaden, Fahndung, Missionsfälle, Läden, Erfolge); Tests für die
  korrigierten Fälle ergänzt.
- **`6f59f9b`** – Kamera-Optionen ins Pausenmenü einbauen: **Kamera-Empfindlichkeit**
  (Niedrig/Normal/Hoch = 0,6x/1x/1,5x) und **Kamera im Auto** (Weit/Mittel/Nah = 1,3x/1x/0,8x)
  unter der Lenk-Empfindlichkeit, im Start- und Pausenmenü, mit Speicherung (`lookSensitivity`,
  `carCameraDistance`), Touch-Buttons, Debug-Werten in `__webgta.getState().settings` und Tests.
- **`c301842`** – Fahndungs-Hitze, Missions-Fehlliste, Pausen-UI und Radio-Overlay sauber
  behandeln; Tests für Audio, Save und Wanted ergänzt.
- **`5992ea0`** – Neue Minimap und deutlich mehr Stadt-Details für Neon Bay: vorgerendertes
  Stadtbild (Wasser, Strand, Parks, Straßen-Hierarchie, Gebäude, Wahrzeichen, Distriktnamen) mit
  dynamischen Markern (gelb Mission, orange/violett/pink Läden, türkis Taxi, grün Pakete,
  Fahndungsring, Nordpfeil, Spielerpfeil/Auto-Symbol), 10 Hz; Stadt mit höheren Türmen und Neon
  in Neon Heights, Alleen/Parkwegen/Bänken/Blumen/Sitzanlagen in Palmenhain, Rohrleitungen,
  Container und drei Kränen in Eisenkai, Hotel mit Balkonen, Riesenrad, Leuchtturm und
  Rettungstürmen in Lagunenbucht, dazu Abbiegepfeile, Busspur, Zebrastreifen, Schilder,
  Leitplanken, Pfützen, Billboards und günstige Palmen auf Low.
- **`9f6e4c2`** – Gebäude auf den Boden stellen und Low-Stadt komplett laden (aus dem parallelen
  Chat zu Welt/Grafik/VFX; `world/*`, `gfx/*`, `vfx/*`, `ui.css`, neue Tests).

## Was noch kommt / offen

- **Browser-Bugfix-Runde C** läuft in einem parallelen Chat und liefert `e2e/` und
  `docs/WEB_GTA_TESTBERICHT_3.md`; dieser Bericht fehlt noch auf `main`.
- **Welt-/Grafik-Blocker** (`world/*`, `gfx/*`, `vfx/*`, `main.ts`) werden in einem weiteren
  parallelen Chat bearbeitet; `9f6e4c2` ist bereits auf `main`.
- **Doku-Runde** (dieser Chat): Kamera-Optionen und Stadt-/Minimap-Aufwertung in Anleitung,
  Features und Architektur ergänzt, Save-Felder und Minimap-Datenfluss dokumentiert,
  Testzahlen aktualisiert.
- **Offene Punkte** bleiben: echte Handy-/Desktop-FPS (nur Software-Renderer gemessen),
  Draw-Call-Ziele, große Auslieferungsgröße, kein vollständiger neuer Browser-Durchlauf auf dem
  aktuellen Stand.

## Verifikation (Stand dieser Runde)

- `npm test` → **296/296 grün** (18.12.2026, erneut ausgeführt).
- Kein Code geändert, nur `docs/*.md` und `README.md`.
- Browser-/Handy-Test in dieser Runde nicht durchgeführt.

## Abschlussrunde (18.12.2026)

- `docs/WEB_GTA_ABSCHLUSS.md` neu: kurzer Abschlussbericht für Max (Was ist Web GTA, was kann
  man machen, Steuerung, Fixes der letzten Runde, aktuelle Zahlen, offene Punkte, Doku-Links).
- Checks auf `main` @ `2915add`: `npx tsc -p tsconfig.webgta.json --noEmit` grün,
  `npm run build` grün, `npm test` **296/296 grün**.
- Größen: `public/assets/webgta/` 53 MB (54.242.199 Bytes), `dist/` 103 MB (106.796.713 Bytes).
- Auf `origin/main` fehlen (Stand dieser Runde): `docs/WEB_GTA_TESTBERICHT_3.md`,
  `docs/WEB_GTA_SMOKETEST.md`, `docs/WEB_GTA_NACHKONTROLLE.md`. `docs/WEB_GTA_ARCHITEKTUR.md`
  existiert nicht; die Architektur-Doku heißt `docs/WEB_GTA_ARCHITECTURE.md`.
- Kein Code geändert, nur `docs/WEB_GTA_ABSCHLUSS.md` neu und dieser Bericht ergänzt.
