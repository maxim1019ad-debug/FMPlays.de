# Europa-Krone – Bauplan

Stand: v0.7 (27.12.2026), gehört zu FMPlays Portal V2.4. Spielseite: `/europa`.

## 1. Ziel

Europa-Krone wird ein kostenloses Browser-Spiel auf FMPlays.de. Man läuft in dritter Person als eigener Avatar über eine blockige 3D-Karte von Europa. Länder haben klare Grenzen und Namen, Städte wie Hamburg, Kiel und Magdeburg sind zu sehen. Jedes KI-Land bekommt eigene Figuren, die sichtbar über die Karte laufen. KI-Gegner reichen von schwach bis stark und sollen menschlich wirken. Später kommen ein Strategie-Modus und Multiplayer über Supabase dazu.

Rahmen:

- React + Vite + TypeScript, Three.js ist schon im Projekt. Keine neuen Abhängigkeiten für v0.1.
- Läuft komplett im Browser, gratis, Vercel Hobby mit nur einer Serverless Function (`api/index.ts`).
- Handy ist Hauptplattform: Touch-Steuerung, nutzbar ab 360 px Breite.
- Leicht genug für ältere Browser: wenig Draw-Calls, keine Echtzeit-Schatten, ein InstancedMesh für die Karte.
- Keine Namen von echten Spielen im sichtbaren Text. Das Spiel heißt sichtbar „Europa-Krone“.
- Portal-Optik: dunkles Navy `#08101c`, Himmelblau `#38bdf8`, Schriften Bricolage Grotesque, Plus Jakarta Sans, JetBrains Mono.

## 2. Aufbau

Alles Spiel-Code liegt unter `src/europa/`. Das Portal bleibt in `src/` (App, GamesHub, TopNav usw.). `src/main.tsx` wählt anhand des Pfads: `/europa` lädt die Spielseite nach (eigener Bundle-Chunk, damit das Portal leicht bleibt), alles andere zeigt das Portal.

Schichten:

| Schicht | Ordner | Aufgabe |
| --- | --- | --- |
| Gemeinsam | `src/europa/shared/` | Version, Zahlenwerte, Types, die alle Bausteine nutzen |
| Welt und Karte | `src/europa/world/` | Europa-Raster, Länder, Städte, Gelände, Himmel, Licht, Beschriftung |
| Spieler und Kamera | `src/europa/player/` | Avatar, Bewegung, Kamera |
| Steuerung | `src/europa/controls/` | Tastatur, Maus-/Touch-Ziehen, Eingabe-Zustand |
| KI-Länder und Figuren | `src/europa/ai/` | KI-Profile, KI-Figuren auf der Karte |
| Strategie | `src/europa/strategy/` | Strategie-Modus, Truppen, Gebiete |
| HUD und Handy | `src/europa/hud/` | Kopfzeile, Menü, Joystick, Hinweise |
| Multiplayer | `src/europa/multiplayer/` | Supabase-Räume, Netz-Nachrichten |
| Gerüst | `src/europa/game/` | Engine, die alles verbindet (Render-Schleife, Kamera, Module) |
| Seite | `src/europa/EuropaPage.tsx` | React-Seite mit Canvas, HUD und Menü |

## 3. Bausteine

Jeder Baustein besitzt seine Dateien allein. Andere Chats ändern diese Dateien nicht, sondern nutzen nur die gemeinsamen Types aus `src/europa/shared/types.ts`.

### Baustein A: Welt und Karte (`src/europa/world/`)

Was er tut: Er baut aus einem 56×36-Zeichenraster (1 Zeichen = 1 Landzelle oder Meer) die blockige Europakarte. Jede Zelle wird eine Box mit Landesfarbe und Höhe. Dazu kommen Wasserfläche, Himmelskuppel, Licht, Wolken, Städte-Markierungen und Beschriftungen für Länder und Städte.

Dateien:

- `europeGrid.ts`: Rasterdaten (ASCII), Länderliste mit Name, Farbe, Höhe, Städteliste mit Länge/Breite.
- `grid.ts`: reine Rechenfunktionen (Zelle zu Weltkoordinate, Höhe, Land/Meer, nächstgelegene Stadt, Landesmittelpunkt). Ohne Three.js, damit testbar.
- `terrainMesh.ts`: InstancedMesh für Landzellen und Städte-Markierungen.
- `sky.ts`: Himmelskuppel, Hemisphere- und Sonnenlicht, Wolken, Wasserfläche.
- `labels.ts`: Text-Sprites für Länder und Städte (CanvasTexture).
- `buildWorld.ts`: setzt alles zusammen, liefert `{ group, grid, update, dispose }`.
- `grid.test.ts`: prüft Rasterlängen, bekannte Länder, Städte auf Land, Höhen.

Gemeinsame Types: `CountryDef`, `CityDef`, `Vec2`, `CellInfo`, dazu die Konstanten `GRID_COLS`, `GRID_ROWS`, `CELL_SIZE`, `WATER_LEVEL` aus `shared/constants.ts`.

Schnittstelle nach außen: `buildWorld()` und `EuropeGrid` mit `heightAt(x, z)`, `isLandAt(x, z)`, `countryAt(x, z)`, `nearestCity(x, z, maxDist)`.

### Baustein B: Spieler, Kamera, Steuerung (`src/europa/player/`, `src/europa/controls/`)

Was er tut: Der Avatar ist eine blockige Spielfigur mit goldener Krone. Er läuft mit WASD oder Pfeiltasten relativ zur Kamera, bleibt auf Land, gleitet an Küsten entlang und schwenkt Arme und Beine. Die Kamera schwebt schräg hinter ihm und lässt sich mit Maus-Ziehen oder Finger-Ziehen drehen (Yaw und Pitch begrenzt). Der Joystick links bewegt, Ziehen auf der Spielfläche dreht.

Dateien:

- `player/movement.ts`: reine Bewegung (`stepPlayer`), testbar ohne Three.js.
- `player/cameraRig.ts`: reine Kamerarechnung (`createCameraState`, `turnCamera`, `cameraPose`).
- `player/avatar.ts`: blockige Figur aus Boxen, Lauf-Animation, Schattenfleck.
- `player/movement.test.ts`: Laufen, Küstensperre, Kamera-Grenzen.
- `controls/inputState.ts`: sammelt Tasten, Joystick und Kamera-Zug.
- `controls/keyboard.ts`: Tastatur-Ereignisse, Escape-Rückgabe.
- `controls/pointerLook.ts`: Maus- und Finger-Ziehen auf dem Canvas.
- `controls/inputState.test.ts`: Tasten, Joystick, Blick-Zug.

Gemeinsame Types: `PlayerState`, `PlayerInput`, `CameraState`, `CameraPose`, `TerrainSampler`.

### Baustein C: KI-Länder und Figuren (`src/europa/ai/`)

Was er tut: Jedes KI-Land bekommt ein Profil (Schwierigkeit, Angriffslust, Vorsicht, Ausbreitung) und eigene Figuren, die wie der Spieler-Avatar aussehen und sichtbar über die Karte laufen. Sie bewegen sich nur auf eigenem Land, laufen zwischen Städten und Grenzpunkten und reagieren später auf den Spieler. Schwierigkeiten: `leicht`, `normal`, `schwer`, `profi`; das Verhalten bekommt kleine Pausen und Fehler, damit es menschlich wirkt.

Geplante Dateien (noch leer, nur `README.md`):

- `profiles.ts`: Profile je Schwierigkeit und Land.
- `aiFigures.ts`: Figuren-Gruppe, Laufziele, Animation (nutzt `avatar.ts`-Bausteine oder eigene Figur).
- `aiController.ts`: Entscheidungen im Takt (alle paar Sekunden), Umsetzung als `EuropaModule`.
- `aiController.test.ts`: Profilwerte, Zielwahl bleibt auf eigenem Land.

Gemeinsame Types: `AiDifficulty`, `AiCountryProfile`, `AiFigureState`, `EuropaModule`, `EuropaModuleContext`, `MatchState`.

Einbau: `createEuropaEngine({ modules: [aiModul] })`. Die Engine ruft `update(ctx)` einmal pro Bild auf.

### Baustein D: Strategie-Modus (`src/europa/strategy/`)

Was er tut: Später schaltet man zwischen Lauf-Modus und Strategie-Modus um. Im Strategie-Modus sieht man die Karte von oben, wählt Länder, sieht Truppen und Besitz und gibt Befehle. Die KI-Länder handeln dann nach ihren Profilen.

Geplante Dateien:

- `strategyState.ts`: Spielstand des Strategie-Modus (Besitz, Truppen, Runden).
- `strategyMode.ts`: Kamera-Umschaltung, Auswahl, Befehle, als `EuropaModule`.
- `strategyHud.tsx`: eigenes Overlay für den Strategie-Modus (wird in `hud/` eingehängt).
- `strategyState.test.ts`: Besitzwechsel, Rundenlogik.

Gemeinsame Types: `GameMode` (`walk`, `strategy`, `multiplayer`), `StrategyCountryState`, `MatchState`.

### Baustein E: HUD, Menü und Handy (`src/europa/hud/`, `src/europa/EuropaPage.tsx`)

Was er tut: Kopfzeile mit Zurück-Link, Titel „Europa-Krone“, Versions-Badge, aktuellem Land und nächster Stadt, Menü-Knopf. Start- und Pausenmenü im Portal-Look mit Steuerungshinweisen. Joystick links und Kamera-Hinweis rechts fürs Handy. Alles passt ab 360 px, nichts läuft seitlich über.

Dateien:

- `hud/GameHud.tsx`: Kopfzeile, Ortsanzeige, Desktop-Hinweis.
- `hud/GameMenu.tsx`: Start- und Pausenmenü.
- `hud/TouchControls.tsx`: Joystick und Hinweis.
- `EuropaPage.tsx`: Canvas, Engine-Lebenszyklus, Verbindung zu Eingabe und HUD.

Gemeinsame Types: `EuropaGameSnapshot`, `RegionInfo`.

### Baustein F: Multiplayer über Supabase (`src/europa/multiplayer/`) – fertig (v0.7)

Was er tut: Spieler treffen sich in Räumen (max. 4, 4-stelliger Code, Name und Avatar-Farbe, kein Login). Supabase Realtime (Presence + Broadcast) gleicht Positionen und den Strategie-Stand ab; die Tabelle `europa_rooms` speichert die Raumliste und räumt alte Räume auf. Wegen Vercel Hobby (eine Function, keine WebSockets) läuft alles über Supabase, nicht über eigene Server.

Dateien:

- `supabaseClient.ts`: Client, Tabellennamen `europa_rooms`/`europa_players`, SQL-Anleitung, Schlüssel über `VITE_SUPABASE_*` mit Max' Projekt als Standard.
- `roomLogic.ts`: reine Raumlogik (Code, Namen, Spielerlimit, Host-Wechsel, Ablauf, Startländer).
- `roomService.ts`: Realtime-Kanal, Presence, Positionen, Nachrichten, Verbindungsstatus, Fehler, optionale Raumliste.
- `mpStrategy.ts`: Multiplayer-Strategie mit bestehenden Kampfregeln inklusive Bunker.
- `multiplayerModule.ts`, `remoteFigures.ts`: fremde Spieler als Figuren mit Namen, Positionsabgleich, Host rechnet den Strategie-Stand.
- `MultiplayerPanel.tsx`, `MultiplayerStatus.tsx`: Raum-UI und Statusanzeige.
- `roomLogic.test.ts`, `multiplayerStrategy.test.ts`: Unit-Tests.

Gemeinsame Types: `GameMode` (`multiplayer`), `PlayerState`, `EuropaModule`. Verdrahtung: `EuropaPage.tsx`, `hud/GameMenu.tsx`, `strategy/strategyMode.ts` (Brücke `StrategyMultiplayerBridge`), `strategy/strategyState.ts` (optionaler Besitzer).

### Baustein G: Gerüst und Engine (`src/europa/game/`, `src/europa/shared/`)

Was er tut: Verbindet Welt, Avatar, Eingabe, Kamera und optionale Module. Gehört zum Kern und wird nur mit Bedacht geändert, weil alle Bausteine darauf laufen.

Dateien:

- `shared/constants.ts`: Version, Rastermaße, Spielwerte, Startposition.
- `shared/types.ts`: alle gemeinsamen Types.
- `game/engine.ts`: Render-Schleife, Pause, Größenanpassung, Snapshot fürs HUD, Modul-Schnittstelle.

Regel für Types: Nur additiv ergänzen, nichts Bestehendes umbenennen oder entfernen, ohne alle nutzenden Bausteine anzupassen.

## 4. Datenfluss

1. `EuropaPage` erzeugt einen `InputState` und einen Canvas.
2. `createEuropaEngine` baut Renderer, Szene, `buildWorld()`, Avatar und Kamera.
3. Eingabe schreibt in `InputState` (Tasten, Joystick, Blick-Zug).
4. Jedes Bild (wenn nicht pausiert): Blick drehen, `stepPlayer`, Avatar setzen, `cameraPose`, Module aktualisieren, rendern.
5. Etwa alle 0,12 s geht ein `EuropaGameSnapshot` an das HUD (Land, Stadt in der Nähe, Position).
6. Pause (Menü offen) überspringt die Simulation, rendert aber weiter.

## 5. Erweiterungspunkte

- `EuropaModule`: Bausteine C, D und F hängen sich als Module in die Engine. Jedes Modul hat `id`, `update(ctx)` und `dispose()`.
- `EuropaModuleContext` liefert `dt`, `elapsedSec`, `mode`, `input`, `player`, `camera`.
- `GameMode` ist schon auf `walk`, `strategy` und `multiplayer` vorbereitet.
- Die Karte ist datengetrieben: Neue Länder, Städte oder andere Farben ändern sich nur in `europeGrid.ts`.

## 6. Reihenfolge für die nächsten Bau-Chats

v0.1 (fertig): Seite `/europa`, Portal-Eintrag, blockige Europakarte mit Ländern, Städten und Beschriftung, Himmel, Licht, Avatar in dritter Person, WASD/Pfeile, Maus-Ziehen, Touch-Joystick und -Ziehen, Menü, HUD, Version v0.1, Portal V1.8.

Nächste Chats, jeweils ein Baustein, jeweils eigene Dateien, Version um +0,1:

1. **KI-Länder und Figuren (Baustein C)**: zuerst die KI-Figuren sichtbar auf die Karte bringen, danach Profile und einfaches Verhalten. Das macht die Welt sofort lebendig und nutzt nur die vorhandene Karte.
2. **Welt und Karte verfeinern (Baustein A)**: echte Grenzverläufe, mehr Städte, Berge/Wald als Höhen und Farbvariationen, Beschriftungen entzerren, Low-Spec-Option.
3. **Spieler und Kamera (Baustein B)**: Sprint, Sprung, Kamera-Abstand je nach Gerät, Avatar-Auswahl, Blick per Pointer-Lock auf dem Desktop.
4. **HUD und Handy (Baustein E)**: Feinschliff 360 px, Safe-Areas, Joystick-Einstellungen, Pause bei Tab-Wechsel.
5. **Strategie-Modus (Baustein D)**: Kartenansicht von oben, Länderauswahl, Truppen, Runden.
6. **Multiplayer (Baustein F, fertig v0.7)**: Supabase-Räume, fremde Avatare, Abgleich, gemeinsamer Strategie-Modus.

Jeder Chat: erst `docs/europa-plan.md` und die eigenen Dateien lesen, nur im eigenen Baustein ändern, `npx tsc --noEmit`, `npm test`, `npm run build`, danach Browser-Check auf Desktop und 360 px, Version +0,1, auf `main`.

## 7. Test- und Prüfbefehle

- `npx tsc --noEmit`
- `npm test` (führt `node --import tsx --test "src/**/*.test.ts"` aus)
- `npm run build`
- Browser: `/europa` auf Desktop und 360 px, Konsole fehlerfrei, Avatar läuft, Kamera dreht, nichts läuft seitlich über.
