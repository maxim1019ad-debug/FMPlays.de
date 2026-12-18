# Web GTA – Projektbericht

Stand: 18. Dezember 2026 · Basis: `git log --oneline` auf `main` (67 Commits im Repo, davon 32 für
Web GTA) · Nichts erfunden, nur was im Repo/Log steht.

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

## Was in dieser Runde (Doku-Chat) dazukam

- `docs/WEB_GTA_ARCHITECTURE.md` vollständig aktualisiert (Ziel, finale Steuerung, Module,
  Save-Format, Presets, Build/Deploy, Tests/E2E, offene Punkte).
- `docs/WEB_GTA_SPIELANLEITUNG.md` neu (Anleitung für Spieler in einfachem Deutsch).
- `docs/WEB_GTA_FEATURES.md` neu (Feature-Liste + ehrliche Grenzen).
- `docs/WEB_GTA_PROJEKTBERICHT.md` neu (dieser Bericht).
- `README.md` neu mit Projektübersicht und Web-GTA-Abschnitt.
- `src/webgta/ui/content.ts`: Hilfe-Texte um Läden, Taxi, Kiezpakete, Erfolge, Zielhilfe,
  Radio/HUPE am Handy, „?“-Hilfe und Pause ergänzt.

## Verifikation (Stand dieser Runde)

- `npx tsc -p tsconfig.webgta.json --noEmit` → grün.
- `npm test` → 247/247 grün.
- `npm run build` → grün.
- Browser-/Handy-Test in dieser Runde nicht erneut durchgeführt (nur Doku und Hilfe-Texte
  geändert).
