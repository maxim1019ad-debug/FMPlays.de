# CHAT-HANDOFF – FMPlays

## Runde: Vollgas v1.8 (31.12.2026) – Fahrverhalten, Getriebe, Sound, Schauraum, Cockpit

- **Version:** v1.8 in `shared/constants.ts`, `src/data/games.ts`, `games.test.ts`, `CREDITS.md`.
- **Fahrverhalten:** ABS-artige Bremskraft in `physics.ts` (Vorder-/Hinterachse auf Haftgrenze begrenzt, Heck mind. 30 % Last, Stabilitaetsdämpfung für Gierrate/Querdrift beim Bremsen, Lenkeinschlag beim Bremsen reduziert); Klassenfaktor für Grip/Stabilitaet (Kleinwagen am stabilsten, Sportwagen mehr Grip). Sim-Messung 100–0 km/h: Rally 36,0 m, Keks 39,7 m, Pfeil 32,7 m, SUV 36,5 m, Motorrad 35,4 m – Yaw jeweils 0,00°. Browser-Messung (Cloud, 1280x720): Rally 38,95 m / Yaw 0°, Pfeil 39,35 m / 0°, SUV 41,75 m / 0°, nach Vollbremsung Gang 1 (nicht R), 0 Querdrift. Keks-Browserlauf war am Start blockiert (Kollision), Sim-Wert 39,7 m.
- **Gänge:** `VehicleInput.gearSelector` ('D' Automatik, -1 R, 0 N, 1–6 manuell); R/N/D/1–6 als eigene Tasten, Gas und Bremse wählen nie einen Gang. R schaltet nur im Stand (sonst neutral), D im Stand (F immer), X/Z schalten manuell, Controller LB/RB + B + Steuerkreuz. Tastenbelegung (Tastatur + Controller) in Einstellungen → Steuerung, Speicherung `fmplays_vollgas_bindings_v1`. HUD zeigt Gang inkl. R, 0, 1–6. Browser-Tabelle geprüft: D+W 65,9 km/h Gang 2; Vollbremsung → 0,1 km/h Gang 1; R → Gang -1, R+W −38,9 km/h; Bremse im R-Gang stoppt; D im Stand → Gang 1; N → Gang 0, W rollt nur; manuell 2 → 3 (X) → 2 (Z); R während Fahrt → neutral.
- **Motorsound:** `AUDIO_LEVEL` deutlich leiser (master 0,34; engineFull 0,58; engineCoast 0,40; Wind/Reifen/Stadt leiser), `clampRate` max 1,08, Tiefpass max 6,5 kHz, klassenabhängige Pitch/Brightness-Werte in `vehicles.ts`. Lautstärke-Regler in Einstellungen → Audio, gespeichert in `fmplays_vollgas_v1` (`volume`), `engine.setVolume`.
- **Einstieg:** `menuMode` startet auf `null`; direkt im Auto fahrbereit, HUD sofort da, Menü nur über Escape/Menü-Knopf. Ton startet bei erster Eingabe.
- **Autohaus:** `VollgasShowroom.tsx` ist begehbarer 3D-Schauraum mit 6 echten LOD-Modellen, WASD/Pfeile + Maus/Finger-Ziehen, Touch-Knöpfe; Annäherung (< 3,5 m) zeigt Preis, Kaufen und Probefahrt. Liste bleibt über „Liste“ erreichbar. Browser: 6/6 Modelle geladen, Annäherung an Sturm 900 zeigte „22.000 € / Kaufen / Probefahrt“; Klick auf Probefahrt startete `testDrive: sturm` und schloss den Schauraum. (Hinweis: `__vgShowroomDebug` wurde entfernt; Bewegung im Cloud-Browser war wegen niedriger FPS langsam, in Tests per Tastatur geprüft.)
- **Geparkte Autos:** `parkedVisual.ts` lädt echte LOD-Modelle (Rally, Keks, SUV, Coupé, Limousine, Blitz, Van, Pfeil, Floh) und zeigt die nächsten 5 im Umkreis von 90 m auf beiden Parkplätzen; Screenshot zeigt 5 echte Autos.
- **Cockpit:** Kamera-Reihenfolge Außen → Cockpit → Motorhaube für Auto und Motorrad; Autos haben prozeduralen Innenraum (Armaturenbrett, Lenkrad mit Lenkbewegung, Tacho/Drehzahlmesser); HUD-Knopf und C, am Handy Knopf.
- **Wheelie:** Motorrad hebt im 1. Gang bei Gas; übermäßiges Gas kippt über den Kipppunkt und setzt das Vorderrad wieder auf; HUD zeigt „WHEELIE“. Browser: peak wheelie 0,73 bei 16,8 km/h, Gang 1; Sim: 0,97 → Absinken nach Überschlag.
- **Map-Größe:** befahrbarer Bereich `WORLD_RADIUS = 425` → 850 m × 850 m = 0,85 km × 0,85 km (Kreisfläche, ca. 0,567 km²).
- **Tests:** `npx tsc --noEmit`, `npx vitest run` (165), `npm test` (130), `npm run build` grün. Geänderte Erwartungen in `audio.test.ts`, `camera.test.ts`, `fahrwerk.test.ts`, `physics.test.ts` an v1.8 angepasst.
- **Screenshots:** `docs/screenshots/vollgas-v18-{fahrbild-aussen,cockpit,tastenbelegung,gaenge,autohaus-innen,geparkte-autos,motorrad-wheelie}-1280x720.png`, `vollgas-v18-handy-390x844.png`, `vollgas-v18-handy-360x780.png`.
- **Offen:** Kein Test auf echtem Handy/Gamepad; Schauraum-Modelle sind LOD-Stufen (Detailmodelle nur im Spiel); Browser-FPS im Cloud-Browser teils niedrig (Screenshot-Aufnahmen), `devfast=1` zeichnet absichtlich nicht.

## Runde: Vollgas v1.7 (31.12.2026) – Dreiecke, gewinnbare Rennen, Handy-Touch

- **Version:** v1.7 in `shared/constants.ts`, `src/data/games.ts`, `games.test.ts`, `CREDITS.md`.
- **Dreiecke:** Weniger Schattenwerfer in `world.ts` (nur Waende werfen Schatten, Dächer/Fachwerk/Details/Möbel/Bäume/Container/Poller nicht); Fenster-LOD 26/34 m; Gegner fahren nur mit kompaktem LOD (22k statt 45k, Detailmodell entfällt); Spielerauto-LOD wird erst jenseits 15 m Kameraabstand geladen/gezeigt.
- **Messwerte Cloud-Browser (1280x720):** freie Fahrt 463k (v1.6 527–548k), Rennen Altstadt 550k (v1.6 734k), Handy 390x844 541k (v1.6 679k), Hafen 502k, Stadt 512k.
- **Rennen:** `AI_STYLES` gedrosselt (leicht 7,6/7,2/6,8 m/s, mittel 10/9,5/9,0, hart 11,3/10,8/10,3); Gegner mit Wandkollision über `RaceSession.update(..., isBlocked)` und `wallCorrections`-Zähler; Unit-Test mit Blocker. Rennen Stadt (hart) per synthetischem KeyboardEvent (W/A/S/D, kein devAutopilot) gefahren: Platz 1, 220,49 s, 4 Überholmanöver (3 Gegner), 0 Wandkorrekturen der Gegner.
- **Handy:** Echte Touch-Events per CDP bei 390x844 und 360x780: Gas 0→67,6 bzw. 62,9 km/h, Links/Rechts ändern Yaw; kein Überlauf, Knöpfe 64/80 px. Vollbildschalter: Fullscreen aktiv, per Escape/exitFullscreen beendet; Bewegungssensor: Schalter an, `aria-checked=true`.
- **Tests:** `npx tsc --noEmit`, `npx vitest run` (165), `npm test` (130), `npm run build` grün.
- **Screenshots:** `docs/screenshots/vollgas-v17-rennen-{altstadt,hafen,stadt}-1280x720.png`, `vollgas-v17-verkehr-1280x720.png` (5 Verkehrsautos), `vollgas-v17-handy-390x844.png`, `vollgas-v17-handy-360x780.png`, `vollgas-v17-handy-390x844-einstellungen.png`.
- **Offen:** Kein Test auf echtem Handy; Cloud-FPS sind kein Handy-Maßstab.

## Runde: Europa-Krone v0.6 / Portal V2.3 (27.12.2026) – Spieler und Kamera

- **Ziel:** Baustein B (Spieler, Kamera, Kollision) in `src/europa/player/` und `controls/`, Version Europa-Krone v0.5 → v0.6, Portal V2.2 → V2.3.
- **Neu:**
  - `player/movement.ts`: Laufen, Rennen (`PLAYER_RUN_SPEED`), Springen (Schwerkraft, Landung), steile Hänge/Stufen als Sperre, seitliches Ausweichen vor Bäumen/Häusern, kein Einsinken in den Boden, Wasser begehbar.
  - `player/collision.ts`: liest Häuser (`city-walls`) und Bäume (`tree-trunks`) nur lesend aus den Welt-Meshes, `createCollisionWorld`, `findFreeSpot` für den Startplatz.
  - `player/cameraRig.ts`: Kamera rückt bei Bergen und Häusern näher heran (`cameraPose` mit Blockade-Abfrage).
  - `player/avatar.ts`: schnellere Armschwünge beim Rennen, Sprungpose in der Luft.
  - `controls/inputState.ts`: Shift/Handy-Knopf für Rennen, Leertaste/Handy-Knopf für Sprung.
  - `controls/pointerLook.ts`: Desktop rechte Maustaste halten mit Pointer-Lock, Handy rechte Bildschirmhälfte wischen; nur im Lauf-Modus aktiv.
  - `hud/TouchControls.tsx`: Knöpfe Rennen (an/aus) und Springen unten rechts, Kamera-Hinweis darüber.
  - KI-Figuren: `strategy/strategyMode.ts` liefert `getOwnership()`, `EuropaPage.tsx` reicht sie an `ai/aiController.ts` weiter; `ai/figureLogic.ts` hat optional `canWalk`; nach Eroberung wechselt Figur Besitzer und Farbe und läuft nur im neuen Besitz. `world/` nicht geändert.
- **Wichtig:** Startplatz wird per `findFreeSpot` neben Magdeburg auf freie Fläche gesetzt, weil der Avatar sonst in einem Haus startete und festsaß.
- **Verdrahtung:** `shared/constants.ts` (v0.6, neue Spielwerte), `shared/types.ts` (additiv `vy?`, `grounded?`, `sprint?`, `jump?`), `game/engine.ts`, `EuropaPage.tsx`, `hud/GameHud.tsx`, `hud/GameMenu.tsx`, `strategy/strategyMode.ts`, `ai/aiController.ts`, `ai/figureLogic.ts`, `ai/aiFigures.ts`, Version in `games.ts`, `catalog.ts` (`CHANGELOG_V23`, `MAIN_GAME` V2.3), `GamesHub.tsx`, `App.tsx`, `portalLogic.ts`, `server.ts`, `src/server/vercelApi.ts`, `index.html`, `metadata.json`, Tests `games.test.ts`/`portalLogic.test.ts`, `CHANGELOG.md`, `README`.
- **Tests:** `player/collision.test.ts` neu; `player/movement.test.ts` um Rennen, Springen, Hang, Hindernis, Wasser, Kamera-Gegenstände erweitert; `ai/aiController.test.ts` um Besitzwechsel erweitert.
- **Befehle:** `npx tsc --noEmit`, `npm test` (105 grün), `npm run build`.
- **Browser-Check:** Desktop 1024×693: Laufen, Rennen (Shift), Springen (Leertaste), Kamera per rechter Maustaste mit Pointer-Lock, Strategie per K und zurück (Avatar bleibt an derselben Stelle), Polen erobert (Ziel 2/10, Figuren wechseln Farbe). Handy 360×640: Touch-Knöpfe sichtbar, kein seitlicher Überlauf, keine Überlappung, Rennen-Knopf an, Joystick-Rennen, Strategie per Knopf und zurück. Konsole nur Manifest-/WebSocket-Fehler des Vorschau-Servers.
- **Screenshots:** `evidence/europa-v06-menu-desktop.png`, `europa-v06-walk-desktop.png`, `europa-v06-run-desktop.png`, `europa-v06-jump-desktop.png`, `europa-v06-camera-desktop.png`, `europa-v06-strategy-desktop.png`, `europa-v06-conquered-desktop.png`, `europa-v06-after-strategy.png`, `europa-v06-walk-360.png`, `europa-v06-strategy-360.png`.
- **Offen:** Nächster Baustein: Multiplayer (F).
