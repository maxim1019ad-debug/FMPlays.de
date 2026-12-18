# Web GTA – Release-Check

Stand: 18. Dezember 2026 · Geprüfter Stand: `main` @ `1ca15f2` · Kein Produktivcode geändert.

## 1. Git

**HEAD / Remote**

- `git rev-parse HEAD` → `1ca15f2b93e45b68c3fa8c9abd11a444a580fb02`
- `git ls-remote origin main` → `1ca15f2b93e45b68c3fa8c9abd11a444a580fb02 refs/heads/main`
- `git pull --rebase origin main` → `Already up to date.`
- Hinweis zur Umgebung: Der lokale Remote-Tracking-Ref `origin/main` war veraltet (`4789264`), weil in dieser VM `remote.origin.fetch` leer ist. Maßgeblich ist `git ls-remote origin main` (stimmt mit HEAD überein).

**`git log --oneline -25`**

```
1ca15f2 Web GTA: Browser-Testbericht Runde 2 und Feature-Testskript
84f5a05 Web GTA: Grafik-Pass fuer Atmosphaere (Himmel, Wolken, Wasser, Strassenleben, Regen)
5417ddd Web GTA: Fotomodus und Geheimcodes ergaenzen
68514e5 Web GTA: offene Punkte beheben (Wetter im Save, Einstellungen, Haptik, Missionen, Wischer, Bremslichter)
683d98a Web GTA: Handy-Layout in Hoch- und Querformat aufgeraeumt
90a737b Web GTA: Doku, Spielanleitung, Feature-Liste, Projektbericht und Hilfe-Texte aktualisieren
7b3949c Web GTA: Stadt-Geometrien ueber Texturlas und Chunk-Batches buendeln
4789264 Web GTA: Analoge Touch-Steuerung fuer Spieler und Auto
4267439 Web GTA: Erfolgstest nutzt die vorhandenen Missions-IDs
2b56b7a Web GTA: Erfolge, Statistik und Zielhilfe-Schalter im Pausenmenue
2e0e1af Web GTA: Missionen Schattenfahrt und Heisse Ware ergaenzt
af69e73 Web GTA: Touch-Taps, Touch-Erkennung, Startmenue und Missionsfaelle beheben
52680d6 Web GTA: Zielhilfe, Kameraschutz und Schussgefuehl verbessert
9fe0996 Web GTA: NPC- und Polizeiautos buendeln, Draw Calls senken
a53cd38 Web GTA: Startseiten-Banner, SEO-Metadaten und Ladeanzeige auf FMPlays.de
38f2c65 Web GTA: Nebenjobs Nachtfahrt-Taxi und Kiezpakete im freien Spiel
91baeaf Web GTA: Laeden fuer Geldausgabe (Werkstatt, Waffenladen, Imbiss)
81a76c5 Web GTA: Performance-Presets, LOD und Messung fuer Handy und Desktop
5b736da Web GTA: Radio-Sender mit echten Musikschleifen und Atmosphaere aufgewertet
a519bde Web GTA: Missionen und Fahrgefuehl nach Browser-Testfahrten ausbalanciert
1bfd0ad Web GTA: Testbericht und E2E-Skript auf Missions-/Save-Stand aktualisiert
04a3d92 Web GTA: Browser-Testbericht und E2E-Testskript
8e4914a Web GTA: Atmosphaere und Wetter (weicher Tag-Nacht-Verlauf, Regen, Wolken, Nachtlichter)
b8ba1ec Web GTA: Grafik-Runde 2 – realistische Autos, Palmen, Strassendetails, Fassaden und Atmosphaere
b590e5d Web GTA: Integration, Save-Verdrahtung, Namen und Steuerung vereinheitlicht
```

**`git status` (vor dem Schreiben dieser Datei)**

```
On branch freebuff/648f6d94b5075f8fb49560b3
nothing to commit, working tree clean
```

- Keine ungetrackten Dateien, die ins Repo gehören (`git ls-files --others --exclude-standard` leer). Kein `e2e/results/`, `gfxpass/`, `out/` oder `screenshots/` im Worktree.
- Ignoriert (laut `.gitignore`): `node_modules/`, `dist/`, `*.log` (während des Checks erzeugt: `npmci.log`, `build.log`, `test.log`, `tsc-*.log`, `server.log`), `.env*`, `.data/`.
- **Achtung:** `e2e/results/` ist **nicht** in `.gitignore`. Ein E2E-Lauf legt `e2e/results/*.json` als ungetrackte Dateien an.

**Bereits committete große Dateien**

- Wurzel-GLBs/Bundles (alle aus `db5bfb8` „FMPlays V1.2“, also **vor** Web GTA, nicht in diesem Release versehentlich hinzugekommen), zusammen ca. 25 MB:
  - `free_road_barrier_low-poly_pbr.glb` 13 MB
  - `subway_surfers_maps.glb` 4,4 MB
  - `themes-builtin_assets_copenhagen_config_…bundle` 2,4 MB (2 Varianten, je 2,4 MB)
  - `new_york_central_1905_steam_locomotive.glb` 1,6 MB
  - `subway_surfers_characters.glb` 860 KB, `subway_surfers_train.glb` 96 KB, `subway_tunnel.glb` 92 KB
- `public/models/copenhagen_kit.glb` 5,6 MB (Bestand).
- `e2e/screenshots/`: **133 PNG, 59 MB** getrackt (Web-GTA-Testscreenshots aus mehreren Runden). Kein Laufzeit-Ballast (nicht in `dist/`), aber Repo-Ballast.

## 2. Checks auf aktuellem `main`

`node_modules` fehlte; `npm ci` wurde ausgeführt (Exit 0).

| Befehl | Exit | Ergebnis |
| --- | --- | --- |
| `npx tsc -p tsconfig.webgta.json --noEmit` | 0 | grün, keine Ausgabe |
| `npx tsc --noEmit` | 0 | grün, keine Ausgabe |
| `npm test` | 0 | **261 Tests, 261 bestanden, 0 fehlgeschlagen, 0 übersprungen** (Dauer 2,89 s) |
| `npm run build` | 0 | grün (Vite 8.4.4, 1840 Module, 734 ms) |

Build-Ausgabe (Auszug):

```
dist/index.html                                                  1.97 kB │ gzip:   0.99 kB
dist/web-gta.html                                                8.13 kB │ gzip:   2.79 kB
dist/assets/subway_surfers_cover_1797110354367-C7vk8Baq.jpg  1,070.34 kB
dist/assets/web-gta-O__3JtBo.css                                40.38 kB │ gzip:   8.05 kB
dist/assets/main-DFKsjbat.css                                  108.14 kB │ gzip:  16.46 kB
dist/assets/web-gta-CS9mGB3M.js                                668.23 kB │ gzip: 200.12 kB
dist/assets/RGBELoader-D1rS_yAe.js                             691.11 kB │ gzip: 174.51 kB
dist/assets/main-6neNNDYO.js                                   927.97 kB │ gzip: 256.28 kB
```

Warnung (kein Fehler): „Some chunks are larger than 500 kB after minification“ (`web-gta`, `RGBELoader`, `main`).

## 3. Bundle und Assets

**Größe `dist/`**

- Gesamt: **118.414.984 Bytes = 112,9 MiB** (raw), davon `dist/assets` 85 MB.
- Komplett gepackt (`tar -cf - dist | gzip -c | wc -c`): **91.591.224 Bytes = 87,3 MiB**.
- In `dist/` stecken u. a. `dist/assets/webgta` (63 MB kopierte `public/assets/webgta`), weitere Spiele-Assets und die Wurzel-GLBs (von Vite mit nach `dist/` kopiert: `free_road_barrier…glb` 13 MB, `subway_surfers_maps.glb` 4,4 MB usw.).

**Größte Dateien in `public/assets/webgta/` (Top 10, 237 Dateien gesamt)**

| # | Größe | Datei |
| ---: | ---: | --- |
| 1 | 2,7 MB | `real/models/boulder_01/boulder_01.bin` |
| 2 | 2,2 MB | `textures/Grass004/Grass004_1K-JPG_NormalGL.jpg` |
| 3 | 2,0 MB | `textures/Asphalt012/Asphalt012_1K-JPG_NormalGL.jpg` |
| 4 | 1,9 MB | `textures/Grass004/Grass004_1K-JPG_Color.jpg` |
| 5 | 1,7 MB | `hdri/sky_night_1k.hdr` |
| 6 | 1,7 MB | `real/textures/Grass004/Grass004_2K_NormalGL.webp` |
| 7 | 1,5 MB | `real/textures/Asphalt012/Asphalt012_2K_NormalGL.webp` |
| 8 | 1,4 MB | `vehicles/grab3d/1990s-suv.glb` |
| 9 | 1,3 MB | `real/textures/Ground054/Ground054_2K_NormalGL.webp` |
| 10 | 1,3 MB | `real2/models/concrete_road_barrier/concrete_road_barrier.bin` |

**Gesamtgrößen** (scheinbare Größe, `du -sb`)

- `public/assets/webgta/` gesamt: **62,8 MB** (64 MB auf der Platte)
- davon `real/`: **27,7 MB**
- davon `real2/`: **10,8 MB**
- `real3/`: **nicht vorhanden** (wird auch nirgends referenziert)

**Nicht referenziert (nur Ballast, nicht gelöscht)**

Heuristische Suche (Dateiname/Pfad in `src/webgta`, `web-gta.html`, `e2e/`): 17 Dateien, **9,98 MB**.

- `public/assets/webgta/textures/` mit 9 JPGs (Asphalt012, Concrete034, Grass004; je Color/NormalGL/Roughness): ca. **9,9 MB**. Kein Code-Verweis auf `/assets/webgta/textures/`; die Spieltexturen kommen aus `real/textures/*.webp` (2K-WebP). Die JPGs stehen nur in `NOTICE.md`.
- 6 ungenutzte Kenney-Autos (`vehicles/kenney/`): `ambulance.glb` 232 KB, `delivery.glb` 236 KB, `hatchback-sports.glb` 196 KB, `race-future.glb` 172 KB, `suv-luxury.glb` 172 KB, `truck.glb` 176 KB (zusammen ca. 1,2 MB).
- 4 kleine Bäume (`nature/`): `tree_thin.glb`, `tree_pineRoundA.glb`, `tree_default_dark.glb`, `tree_tall.glb`, `tree_fat.glb` (zusammen ca. 50 KB).
- `real/models/*` (12 Ordner), `real2/models/*` (4 Ordner), `hdri/sky_day_1k.hdr` + `sky_night_1k.hdr` und die Grab3D-Autos sind in `src/webgta/world/realAssets.ts` bzw. `gfx/Environment.ts`/`vehicleData.ts` referenziert.

**Asset-Pfade unter `/webgta`**

- `web-gta.html` selbst lädt das Bundle; im Build: `<script type="module" src="/assets/web-gta-CS9mGB3M.js">`, `/assets/RGBELoader-…js`, `/assets/web-gta-….css`.
- Spielcode nutzt **root-absolute** Pfade, keine relativen: `MODEL_BASE = '/assets/webgta'` (`world/assets.ts`), `realAssets.ts` Standard `'/assets/webgta'`, diverse `glb: '/assets/webgta/vehicles/…'` in `vehicleData.ts`/`main.ts`; HDRI über `${import.meta.env.BASE_URL}assets/webgta/hdri/…`. Zusätzlich Fallbacks auf `/assets/gta/…/colormap.png`.
- Das funktioniert auf Vercel unter `/webgta`, weil die Assets in `dist/assets/…` (Domain-Wurzel) liegen und der Rewrite nur `/webgta` → `/web-gta.html` macht. **Keine falschen absoluten Pfade gefunden**, die auf `/webgta/assets/…` zeigen. Es sind aber keine relativen Pfade (ein späteres Verschieben in einen Unterordner würde brechen).
- `dist/web-gta.html` ist 8,13 kB, enthält Lade-CSS inline, Favicon als data-URL, kein externes Asset.

**`vercel.json`**

- Rewrites: `/api/(.*)` → `/api`; `/webgta` → `/web-gta.html`; `/webgta/` → `/web-gta.html`; danach Catch-all auf `/index.html` mit Ausnahme von `api/|models/|assets/|src/|*.glb|*.gltf`. Beide Web-GTA-Rewrites stehen vor dem Catch-all. ✅
- Serverless Functions: `find api -type f` → nur `api/index.ts`. Genau **1** Function. ✅
- Cache-Header: `/assets/webgta/(.*)` → `public, max-age=31536000, immutable`; `/images/(.*)` → `public, max-age=604800`; `/web-gta.html`, `/webgta`, `/webgta/` → `public, max-age=0, must-revalidate`. ✅

**Lokaler Server-Test (`PORT=3013 npx tsx server.ts`)**

```
GET / -> 200
GET /webgta -> 200 text/html
GET /webgta/ -> 200 text/html
GET /web-gta.html -> 200
GET /images/webgta-card.jpg -> 200
GET /robots.txt -> 200
<title>Web GTA – Neon Bay | FMPlays.de</title>
```

Log: `WebSocket server error: Port 24678 is already in use` (anderer Prozess/Chat in der VM; HTTP-Routen funktionierten). Server danach beendet.

## 4. Startseite / Website

- `index.html`: bleibt Portal-Einstieg, `lang="de"`; Build grün, `GET /` → 200.
- Banner: `src/components/GamesHub.tsx` enthält oben die Sektion `data-testid="webgta-banner"` mit Link `href="/webgta"` (`data-testid="webgta-play-btn"`) und Bild `src="/images/webgta-card.jpg"`. ✅
- `public/images/webgta-card.jpg` vorhanden (107.632 Bytes). ✅
- `public/robots.txt`: `Allow: /`, `Sitemap: https://fmplays.de/sitemap.xml`. `public/sitemap.xml` Zeile 10: `<loc>https://fmplays.de/webgta</loc>`. ✅
- `web-gta.html`: `lang="de"`, `<title>Web GTA – Neon Bay | FMPlays.de</title>`, Description, Canonical `https://fmplays.de/webgta`, Open Graph (`og:type`, `og:site_name`, `og:locale de_DE`, `og:url`, `og:title`, `og:description`, `og:image` = `/images/webgta-card.jpg`, Breite 960/Höhe 618, `og:image:alt`), Twitter Card. ✅
- Andere Spiele: `index.html`-Meta und GamesHub kompilieren, Typecheck + Build grün; `subway_surfers_cover…jpg` ist im Build enthalten. Banner/Darstellung nicht im Browser angesehen (nur Kompilierung/HTTP geprüft) — für GTA FM v1.8/Subway Surfers also kein sichtbarer Regressionsnachweis.

## 5. Doku-Konsistenz

Vorhanden und nicht leer (`wc -c`):

| Datei | Bytes |
| --- | ---: |
| `docs/WEB_GTA_ARCHITECTURE.md` | 26.715 |
| `docs/WEB_GTA_SPIELANLEITUNG.md` | 7.408 |
| `docs/WEB_GTA_FEATURES.md` | 6.989 |
| `docs/WEB_GTA_PROJEKTBERICHT.md` | 4.988 |
| `docs/WEB_GTA_PERFORMANCE.md` | 25.019 |
| `docs/WEB_GTA_GEHEIMCODES.md` | 1.562 |
| `README.md` | 3.366 |

**Abweichungen (nur notiert, nicht umgeschrieben)**

1. **Fotomodus (F10) und Geheimcodes fehlen in der Spieler-/Architektur-Doku.** Beide sind im Code (Commit `5417ddd`): `src/webgta/fun/photoMode.ts`, `fun/cheatCodes.ts`, `F10` in `src/webgta/main.ts` (Z. 1358), HUD-Button `Fotomodus (F10)` in `ui/Hud.ts` (Z. 161), Geheimcode-Liste in `docs/WEB_GTA_GEHEIMCODES.md`. Aber: `grep -rl -i "Fotomodus\|F10\|Geheimcode" docs README.md` findet **nur** `docs/WEB_GTA_GEHEIMCODES.md`. `WEB_GTA_SPIELANLEITUNG.md` (Steuerungstabelle), `WEB_GTA_ARCHITECTURE.md` (§6 Steuerung, Ordnerstruktur ohne `fun/`), `WEB_GTA_FEATURES.md` und `README.md` erwähnen weder Fotomodus noch F10 noch Geheimcodes/`GEHEIMCODES.md`.
2. **Veraltete Testzahlen:** `WEB_GTA_ARCHITECTURE.md` Z. 386: „aktuell **252 Tests** grün“; `WEB_GTA_PROJEKTBERICHT.md` Z. 87: „247/247 grün“; `WEB_GTA_PERFORMANCE.md`: „209/209 grün“. Tatsächlich auf HEAD: **261**.
3. **Testbericht-Stand:** `WEB_GTA_TESTBERICHT_2.md` wurde auf `5417ddd` geprüft. Danach kamen `84f5a05` (Grafik-Pass Atmosphaere) und `1ca15f2`. `WEB_GTA_FEATURES.md` und `ARCHITECTURE.md` sagen weiterhin, ein vollständiger neuer Browser-Durchlauf stehe aus; `README.md` verlinkt nur `WEB_GTA_TESTBERICHT.md` (nicht `_2`) und `WEB_GTA_GEHEIMCODES.md` fehlt in der Doku-Liste.
4. **E2E-Doku unvollständig:** `e2e/README.md` beschreibt nur `webgta-e2e.mjs`; `webgta-mobile.mjs`, `webgta-fixes.mjs`, `webgta-features.mjs` und deren Ergebnisdateien fehlen. `WEB_GTA_ARCHITECTURE.md` §11 nennt nur `webgta-e2e.mjs` und `webgta-fixes.mjs`.
5. Inhaltlich stimmen Steuerung (WASD, Shift, Leertaste, C/Strg, E, F, Q/1–4, R, H, M, ESC/P), 5 Missionen, 3 Läden, Taxi, 25 Kiezpakete, 12 Erfolge in Anleitung/Architektur mit `src/webgta` überein; `WEB_GTA_GEHEIMCODES.md` listet exakt die 7 Codes aus `fun/cheatCodes.ts` (GELD, STERNE, REGEN, SONNE, ZEIT, REPARATUR, NITRO).
6. Kleine Abweichung in Performance-Zahlen: `WEB_GTA_PERFORMANCE.md` nennt Innenstadt High steady 434 / Low 212 Draw Calls, `WEB_GTA_TESTBERICHT_2.md` am Startbereich High 310 / Low 151 (andere Messpunkte/Stände) — die Zielwerte ~320/High und ~110/Low sind laut Performance-Doku nicht erreicht.

## 6. Tests / Testskripte

- `e2e/README.md` und `e2e/webgta-e2e.mjs`, `webgta-features.mjs`, `webgta-fixes.mjs`, `webgta-mobile.mjs` vorhanden.
- `node --check` auf alle 4 Skripte → **alle Exit 0**.
- **Nicht ausgeführt:** Playwright ist nicht installiert (`require.resolve('playwright')` → „no playwright“), kein Chromium vorhanden (`~/.cache/ms-playwright` fehlt), Systembibliotheken fehlen (`ldconfig -p | grep -cE 'libglib-2.0|libnss3'` → `0`). `npx playwright install chromium` ist damit nicht lauffähig; `TESTBERICHT_2.md` beschreibt dasselbe. Es gibt daher keine neuen E2E-Ergebnisse auf HEAD.
- Default-URLs: `webgta-e2e.mjs`/`webgta-mobile.mjs` → `http://localhost:3005/web-gta.html`; `webgta-fixes.mjs`/`webgta-features.mjs` → `http://localhost:4173/web-gta.html`.
- Geprüft wurde stattdessen der lokale Server per curl (siehe Abschnitt 3).

## 7. Offene Punkte

- **Echte FPS** auf Handy/Desktop-GPU stehen aus (nur Software-GL/Cloud-Browser, dort ca. 2–4 fps). Ziele High/Medium 60, Low 30 sind nicht bestätigt.
- **Draw-Call-Ziele** (High ~320 / Low ~110) nicht erreicht (laut `WEB_GTA_PERFORMANCE.md` High steady 434 / Low 212 in der Innenstadt).
- **Grafik-Pass `84f5a05`** (Himmel, Wolken, Wasser, Straßenleben, Regen) und `1ca15f2` sind nicht im Browser-Testbericht (Stand `5417ddd`).
- **Fotomodus am Handy / Touch** ist nicht getestet: keine der 4 E2E-Skripte enthält `photo`/`Fotomodus`/`F10` (`grep` leer). Der parallele Chat „Handy-Test Fotomodus“ kann hier noch Commits pushen.
- **Vibrationsfeedback** nur auf Geräten mit `navigator.vibrate`; im Headless-Browser nicht prüfbar, auf echtem Handy ungetestet.
- **Heisse Ware / Schattenfahrt Save im Browser:** Heisse Ware mit Reload/„Weiter“ wurde auf `5417ddd` geprüft und war dort behoben (`68514e5`, Screenshots `f2-53`/`f2-54`). Schattenfahrt ist mit Start/Fehlschlag/Neustart/Abschluss getestet, ein Reload/„Weiter“ während aktiver Schattenfahrt ist im Bericht nicht separat aufgeführt.
- **Bekannte offene Fehler aus `TESTBERICHT_2.md` (Stand `5417ddd`), soweit aus Commit-Log nicht behoben:**
  - M1: ESC im Laden öffnet zusätzlich das Pausenmenü (`Shops.ts`/`GameUi.ts`).
  - M2: Missions-Hinweis auf Touch ist nicht antippbar (`Hud.ts`/`MissionSystem.ts`).
  - K1: Statistik „Distanz“/„Spielzeit“ bleibt 0 (`SaveManager.ts`).
  - K2: Radio-Overlay bleibt im Pausenmenü sichtbar (`GameAudio.ts`/`ui.css`).
  - K3: Schattenfahrt-Startpunkt liegt auf Bordsteinkanten (`missionsData.ts`).
- **Audio** im Headless-Browser nicht hörbar prüfbar; echte Handys nur emuliert getestet.
- **Antialiasing/Texturgröße** werden beim Preset-Wechsel zur Laufzeit nicht neu geladen.
- **Testbericht 1** (`WEB_GTA_TESTBERICHT.md`) ist älter als die letzten Runden.
- **`e2e/results/`** ist nicht in `.gitignore` (ungetrackte Dateien nach E2E-Lauf).
- **Parallele Chats:** `ui/*`, `fun/photoMode*`, `e2e/` und `docs/WEB_GTA_TESTBERICHT_2.md` können sich bis 14:10 noch ändern; unmittelbar vor Auslieferung erneut `git pull --rebase` und Checks laufen lassen.

## 8. Fazit

**Auslieferbar: Ja** (Stand `1ca15f2`, ohne Blocker). Typecheck (Web GTA und Hauptprojekt), Build und alle 261 Tests sind grün; Rewrites, Cache-Header, eine Serverless Function, SEO/Banner und lokale Routen stimmen. Die parallelen Chats können noch kleine Commits pushen; direkt vor dem Deploy erneut Stand und Checks prüfen.

**3 wichtigste Risiken**

1. **Kein vollständiger Browser-Test auf dem aktuellen HEAD:** Der Grafik-Pass `84f5a05` ist nicht im Browserbericht, E2E kann in dieser VM nicht laufen (Playwright/Browser-Libs fehlen), Fotomodus am Handy ist nicht getestet. Mehrere mittlere/kleine Fehler (M1 ESC im Laden, M2 Touch-Missionshinweis, K1 Statistik 0) sind laut Bericht auf `5417ddd` noch offen.
2. **Echte Handy-Performance unbekannt:** Nur Software-Renderer-Messungen; FPS-Ziele und Draw-Call-Ziele nicht erreicht/nicht bestätigt. Dazu **große Auslieferungsgröße**: `dist/` 112,9 MiB raw (87,3 MiB gzip), davon 62,8 MB `public/assets/webgta` (davon ca. 10 MB ungenutzte Texturen) — auf mobilen Netzen spürbare Ladezeit (im VM-Ladecheck 34,1 s).
3. **Doku-Lücken bei neuen Features:** Fotomodus (F10) und Geheimcodes sind im Code und in `docs/WEB_GTA_GEHEIMCODES.md`, fehlen aber in Spielanleitung, Features, Architektur und README; Testzahlen (252/247/209 statt 261) und E2E-Doku sind veraltet. Spieler finden den Fotomodus nur über den HUD-Button/Hinweis, nicht über die Anleitung.
