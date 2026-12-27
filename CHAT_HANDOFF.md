# CHAT-HANDOFF – FMPlays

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
