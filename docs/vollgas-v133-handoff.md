# Vollgas v1.33 – Mehrspieler-Rennen (Handoff)

## Gebaut

- **Rennlogik (`src/vollgas/multiplayer/raceLogic.ts`, neu):** drei vorhandene Strecken
  (`altstadt` Altstadt-Gassen Standard 2 Runden, `hafen` Hafenrunde 3, `stadt` Stadtstrecke 1),
  Rundenwahl 1–3, Startbereitschaft (`allMembersReady`), Live-Platzierung (`sortRaceStandings`:
  Ziel zuerst nach Zeit, dann Fahrende nach Fortschritt), Rundenzähler, Zeitformat (`12,34 s`,
  `1:02,35`), Abstand zum Sieger (`+0,12 s`).
- **Raumprotokoll (`roomService.ts`):** neues Broadcast-Event `race` mit `propose`, `ready`,
  `start`, `finish`, `rematch`, `back`; Spielleitung schlägt Strecke/Runden vor und startet,
  automatischer Start sobald alle Mitglieder bereit sind, Notfallstart `forceStartRace()`.
  Countdown 3,2 s im Raum, Start wird an alle gesendet. Telemetrie (Rennen, Runde, Fortschritt,
  Ziel, Zielzeit) läuft in den bestehenden `pos`-Broadcasts mit; `RoomSessionSnapshot.race`
  liefert Lobby/Phase/Bereit/Platzierungsdaten an die Oberfläche.
- **Eigene Zeit und DB:** Jeder Browser rechnet Runden, Fortschritt und Zeit lokal (Engine-Phase
  `multiplayerRace`). Beim eigenen Zieleinlauf wird die eigene Spielerzeile in `vollgas_players`
  per Upsert mit `race_id`, `race_route`, `race_laps`, `race_time_ms`, `race_finished_at`
  geschrieben. Beim Rennstart werden die fünf Renn-Spalten der eigenen Zeile geleert. Andere
  Spalten, `persistRoom()` und das Aufräumen bleiben unverändert.
- **Engine (`game/engine.ts`):** `startMultiplayerRace()` / `stopMultiplayerRace()`,
  Snapshot-Feld `multiplayerRace` (Phase, Countdown, Zeit, Runde, Fortschritt, Ziel). Start auf
  dem eigenen `raceGrid`-Platz, Eingaben gesperrt während Countdown und nach dem Ziel, Polizei
  ausgesetzt, Verkehr/Highway-Verkehr ausgeblendet, Lenkhilfe folgt der Rennstrecke. Keine
  Preisgelder, keine Sterne, keine Meisterschaft; `raceSession` für Einzelspieler-Rennen bleibt
  unverändert. Freie Fahrt, Tanken, Werkstatt, Geld, Polizei und Meisterschaften nicht angefasst.
- **Oberfläche:** Panel-Bereich „Rennen im Raum“ mit Streckenauswahl (Altstadt / Hafen /
  Stadtstrecke), Rundenwahl 1–3 und Knopf „Rennen starten“ für die Spielleitung; in der Lobby
  „Bereit“ und „Jetzt starten“ (Spielleitung). Neues Overlay
  `hud/VollgasMultiplayerRaceOverlay.tsx`: Lobby mit Bereitschaftsliste, großer Countdown
  3-2-1 und „Start!“, Live-Platzierung rechts oben (Platz, Name, Runde x/y, eigene Zeit),
  Ergebnisliste mit Platz, Zeit, Abstand bzw. „fährt noch …“, „Nochmal“ und „Zurück zur freien
  Fahrt“. Tank-/Ladepanel bleiben während des Rennens ausgeblendet.
- **SQL:** `alter table public.vollgas_players add column if not exists ...` im Projekt
  `mmqcrvynlqrokameoywk` ausgeführt; Spalten per Read-only-Abfrage bestätigt (13 Spalten,
  `race_id text`, `race_route text`, `race_laps integer`, `race_time_ms integer`,
  `race_finished_at timestamptz`). SQL-Nachrüstung und vollständiger Block stehen in
  `docs/vollgas-multiplayer-sql.md`; `VOLLGAS_RACE_MIGRATION_SQL` und der Setup-Block in
  `supabaseClient.ts` enthalten die Spalten.
- **Version:** `v1.33` in `shared/constants.ts`, `src/data/games.ts` (+ Test), Titel/HUD,
  CREDITS, CHAT_HANDOFF, Handoff.

## Tests / Build (alle grün)

- `npx tsc --noEmit`: grün
- `npx vitest run`: **293/293** (29 Dateien; neu `raceLogic.test.ts` mit 6 Tests für
  Startbereitschaft, Strecken/Runden, Platzierung, Rundenzähler, Zeiten/Abstände/Ergebnis;
  `multiplayer.test.ts` +1 Test für die SQL-Renn-Spalten)
- `npm test`: **130/130**
- `npm run build`: grün, `main-C1UpRgpN.js` 339,00 kB, `VollgasPage-DIJqfXqi.js` 731,64 kB,
  `dist-CxU0TBFn.js` 825,64 kB

## Browser-Test (Dev-Server, Playwright, zwei Tabs, `?devfast=1&autopilot=1`)

- Testprofil: Browser-`localStorage` vor dem Lauf geleert; beide Tabs frisch geladen, beide
  Fahrzeuge Zustand 100 %. (Ein erster Lauf blieb stehen, weil im Testprofil noch 0 % Zustand
  aus älteren Tests gespeichert war; das war kein Rennfehler.)
- Raum `XUUY`: Anna (Host) und Ben, beide „Verbunden“, 2/4 Fahrer; DB-Zeilen vorhanden.
- Host wählt Altstadt-Gassen, 1 Runde, klickt „Rennen starten“ → beide sehen
  Lobby „Altstadt-Gassen · 1 Runde“. Anna klickt „Bereit“ (Panel), Ben sieht
  `[Bereit ✓, wartet]`, noch kein Countdown. Ben klickt „Bereit“ im Overlay →
  beide bekommen Countdown „3“; Panel schließt sich auf dem Host, beide starten.
- Rennen 1 (Autopilot, echte Engine-Physik): Live-Platzierung auf beiden Seiten, Runde 1/1,
  eigene Zeit; Ergebnis:
  - Ben: **25,38 s**, Platz 1
  - Anna: **25,50 s**, Platz 2, **+0,12 s**
  - echte DB-Zeilen (`vollgas_players`, Raum `XUUY`, Rennen `c38d679a-myd18fm8`):
    Ben `slot 1, race_route altstadt, race_laps 1, race_time_ms 25382`; Anna `slot 0,
    race_route altstadt, race_laps 1, race_time_ms 25500`.
- Ben klickt „Nochmal“ → beide in neuer Lobby mit gleicher Strecke und 1 Runde, niemand bereit.
  Host klickt „Jetzt starten“ (Notfallstart) → beide bekommen Countdown und starten.
- Rennen 2 (Autopilot): Anna **25,45 s** Platz 1, Ben **25,62 s** Platz 2, **+0,17 s**.
- Ben klickt „Zurück zur freien Fahrt“ → auf beiden Seiten kein Overlay/keine Platzierung mehr,
  HUD und freie Fahrt laufen weiter. Host öffnet das Panel und schließt den Raum →
  `vollgas_rooms: 0`, `vollgas_players: 0` (Read-only-Abfrage am Ende).

## Layout / Screenshots

- Kein waagerechter Überlauf: Lobby 390×844 `scrollWidth 390/390`, Ergebnis 390/844 `390/390`
  und 360/800 `360/360`, laufendes Rennen 390×844 `390/390` und 360×800 `360/360`, Panel
  390×844 `390/390` und 360×800 `360/360`.
- Screenshots in `docs/screenshots/`:
  - `vollgas-v133-lobby-390.png` (Lobby 390)
  - `vollgas-v133-countdown.png`, `vollgas-v133-go.png` (Countdown/Start, Desktop-Sicht)
  - `vollgas-v133-running-390.png`, `vollgas-v133-running-360.png` (Live-Platzierung)
  - `vollgas-v133-result-390.png`, `vollgas-v133-result-360.png`,
    `vollgas-v133-result-desktop.png` (Ergebnisliste)
  - `vollgas-v133-panel-390.png` (Mehrspieler-Panel mit Rennbereich)

## Live (fm-plays-de.vercel.app/vollgas, Commit 1b0533e)

- `assets/main-C1UpRgpN.js` → `assets/VollgasPage-DIJqfXqi.js` (HTTP 200, **731.643 Bytes**,
  `v1.33` 2×, `v1.32` 0×, `v1.34` 0×, `__vollgasDebug` 0×).
- Browser auf der Live-Seite: Titel „Vollgas v1.33 – FMPlays“, HUD `v1.33`, kein Debug-Hook,
  Panel ohne Tabellenhinweis; Rennbereich mit Strecken-/Rundenwahl und „Rennen starten“ sichtbar.
  Echter Live-Raum `SARE` mit `LiveHost` erstellt → DB-Zeile `vollgas_rooms {code:"SARE",
  host_name:"LiveHost", player_count:1}` und `vollgas_players {room_code:"SARE", name:"LiveHost",
  slot:0, race_id:null, race_time_ms:null}`. Nach „Raum schließen“: `rooms: 0`, `players: 0`.
- Live 390×844 und 360×800: kein waagerechter Überlauf (`390/390`, `360/360`); Screenshot
  `vollgas-v133-live.png`.

## Offen / Hinweise

- Der Browser-Test nutzte den vorhandenen DEV-Autopiloten (`?autopilot=1`) und `?devfast=1`;
  die Rennstrecke wurde nicht per echter Tastatur von Hand im Mehrspieler-Rennen gefahren.
  Gefahren wurde im Browser nur Altstadt-Gassen mit 1 Runde; Hafen, Stadtstrecke und 2–3 Runden
  sind über Streckenlogik/Unit-Tests abgedeckt, nicht im Mehrspieler-Browser getestet.
- Kein physisches Handy; nur Viewport-Prüfung 390/360 px.
- Ein Hintergrund-Tab pausiert weiterhin (bestehendes Verhalten); im Test wurden die Tabs
  abwechselnd in den Vordergrund geholt. Bei Verbindungsverlust während Lobby/Countdown wird
  das Rennen nicht automatisch nachsynchronisiert.
- Die Ergebnis-Platzierung wird im Browser aus Zielzeiten/Fortschritt berechnet; in der Tabelle
  steht die eigene Zeit und Runde, keine Platz-Spalte. Ein späterer Beitritt mitten im Rennen
  erhält den laufenden Rennstand nicht per Broadcast nachgeliefert.
- Bestehende Fahndung bleibt während eines Mehrspieler-Rennens wie bei Einzelspieler-Rennen
  erhalten (Polizei ist ausgesetzt); im zweiten Testrennen war deshalb noch „Fahndung Stufe 1/5“
  aus dem kurzen freien Fahrtfenster zwischen den Rennen zu sehen.
- Keine Markennamen, keine neuen Kosten, Einzelspieler/Single-Rennen nicht verändert.
