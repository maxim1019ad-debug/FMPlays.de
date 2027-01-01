# Vollgas v1.34 – Mehrspieler für echte Handys (Handoff)

## Gebaut

- **Späte Beitritte (`multiplayer/raceLogic.ts`, `roomService.ts`, Overlay/Panel):**
  Beim Start eines Rennens wird die Teilnehmerliste festgehalten. Wer danach in den Raum kommt,
  wird Zuschauer, fährt nicht mit und sieht das Overlay „Du schaust zu · fährt später mit“ mit
  Strecke, Runde, laufender Rennzeit bzw. Countdown-Restzeit, Platzierungsliste und Hinweis
  „Nach dem Rennen kannst du in der Lobby normal mitfahren“. Zuschauer senden keine Renndaten
  und starten keine Engine. Nach dem Rennen erscheint für sie die Ergebnisliste; „Nochmal“
  öffnet eine Lobby, in der sie normal bereit sein und mitfahren können. Im Panel sind Zuschauer
  mit „Schaut zu“ markiert.
- **Wiederverbindung in Lobby, Countdown und Rennen (`roomService.ts`, Overlay):**
  Bereitschaft und Telemetrie bleiben bei kurzer Abwesenheit erhalten. Beim Wiederverbinden
  fordert der Gast `sync-request` an, die Spielleitung antwortet mit `state` (Rennen, Strecke,
  Runden, Phase, Bereit-Liste, Teilnehmer, Zuschauer, Restcountdown, Startzeit, Telemetrie inkl.
  Platz) oder `sync-none`; die Spielleitung sendet den Zustand auch bei neuen Mitgliedern und
  beim eigenen Wiederverbinden. Das Overlay zeigt ein klares Banner („Verbindung weg – versuche
  neu zu verbinden …“, „Wieder verbunden – Rennstand abgeglichen.“) und die Engine bleibt
  während der Unterbrechung lokal weiter bedienbar. Ein hängendes Overlay gibt es nicht.
- **Platz in der Datenbank (`supabaseClient.ts`, `roomService.ts`, SQL-Doku):**
  Neue Spalte `race_place int`, per `alter table public.vollgas_players add column if not exists
  race_place int;` im Projekt `mmqcrvynlqrokameoywk` ausgeführt (14 Spalten per Read-only-Abfrage
  bestätigt). Beim Zieleinlauf wird der eigene Platz gespeichert; bei jedem Ziel, Positions-Update
  und Abgleich werden alle Zielplätze nach Zielzeit neu berechnet (`refreshFinishedPlaces`) und
  die eigene Zeile bei geändertem Platz aktualisiert. Damit bleiben Platzierungen auch dann
  korrekt, wenn jemand offline ins Ziel kommt. Beim Rennstart werden sechs Renn-Spalten geleert.
- **Fahndung aus der freien Fahrt (`sim/police.ts`, `game/engine.ts`, `hud/VollgasHud.tsx`):**
  `captureWantedState`, `hideWantedForRace`, `restoreWantedState`; beim Start eines
  Mehrspieler-Rennens wird die Fahndung gemerkt, ausgesetzt und im HUD ausgeblendet (`level=0`,
  keine Meldung), nach `stopMpRaceInternal`/`clearRace` wird Stufe und Heat wiederhergestellt.
  Einzelspieler-Rennen (`setRaceSuspended` mit erhaltener Fahndung, v1.28) bleiben unverändert.
- **Oberfläche:** Overlay mit Verbindungs-Banner, Zuschauer-Ansicht, scrollbarer Ergebnisliste
  (`max-h-[7rem]`, `touch-pan-y`, `overscroll-contain`) und Ergebnis-Karte, die auf kleinen
  Bildschirmen vollständig scrollbar bleibt; „Nochmal“ und „Zurück zur freien Fahrt“ bleiben
  antippbar. Panel kennzeichnet Zuschauer. Version `v1.34` in `constants.ts`, `games.ts` (+ Test).

## Tests / Build (alle grün)

- `npx tsc --noEmit`: grün
- `npx vitest run`: **297/297** (29 Dateien). Neu/erweitert:
  - `raceLogic.test.ts` (9 Tests): späte Beitritte/Zuschauer, Countdown-Restzeit,
    `parseRaceStatePayload` (Nachsynchronisation), Platzberechnung `placeForFinish` und
    Sortierung nach gespeichertem Platz.
  - `multiplayer.test.ts` (16 Tests): SQL-Spalten inkl. `race_place int` in Setup + Migration.
  - `police.test.ts` (13 Tests): Mehrspieler-Rennen blendet Fahndung aus und stellt Stufe/Heat
    danach wieder her; Einzelspieler-v1.28-Test unverändert grün.
- `npm test`: **130/130** (Titel/Version v1.34)
- `npm run build`: grün, `main-BFlNZu6m.js` 339,37 kB, `VollgasPage-B-UMjeFA.js` 743,87 kB,
  `dist-UE94FLwt.js` 825,64 kB (bekannte Chunk-Warnung > 500 kB)

## Browser-Nachweise (Dev-Server, Playwright, echte Supabase-Daten)

- **Später Beitritt + Lobby-/Countdown-/Renn-Wiederverbindung (Raum `Y8FH`):** Anna (Host) und
  Ben; Ben setzt „Bereit“, geht offline → Banner, kommt online → „Wieder verbunden – Rennstand
  abgeglichen.“, weiter „Bereit ✓“ in der Lobby. Host startet; Ben geht im Countdown offline →
  Banner „Verbindung weg …“, kommt online → Rennen läuft, 2 Live-Platzierungen. Cem kommt
  während des Rennens dazu → „Du schaust zu · fährt später mit“, „Altstadt-Gassen · 1 Runde“,
  Runde 1/1, Rennzeit 39,45 s, keine eigene Platzierung/Engine; Ergebnis für Cem: „Du hast
  zugeschaut · 2 Fahrer im Ziel · 1 Runde“. „Nochmal“ → Lobby mit Anna, Ben und Cem, Cem hat
  den Bereit-Knopf.
- **Platz-Bug gefunden und behoben:** Im ersten Lauf (Raum `Y8FH`) hatten Anna und Ben beide
  `race_place = 1`, weil Ben offline ins Ziel kam und sein Platz danach nicht neu berechnet
  wurde. Nach dem Einbau von `refreshFinishedPlaces`/`persistOwnPlaceIfChanged`:
  - Raum `6C2A` (Ben offline ins Ziel, Anna später mit schnellerer Zeit): Anna 25,532 s
    `race_place 1`, Ben 25,582 s `race_place 2`.
  - Raum `JYBL` (Hafen, 2 Runden, Tastatur): Anna 40,065 s Platz 1, Ben 42,232 s Platz 2;
    `race_route hafen`, `race_laps 2`.
  - Raum `LUYB` (Stadt, 1 Runde, Tastatur): Ben 109,579 s Platz 1, `race_route stadt`,
    `race_laps 1`.
  - Raum `K8XN` (390-Touch): Anna 25,399 s Platz 1, Ben 34,582 s Platz 2, Cem/Dana ohne
    Zielzeile (`race_place null`).
- **Fahndung im Browser:** In freier Fahrt `__vollgasPoliceSetLevel(3)` → HUD „Fahndung Stufe
  3/5“ sichtbar. Im Mehrspieler-Rennen: HUD-Fahndung nicht vorhanden, Debug-Polizeistufe 0,
  auch auf dem Ergebnis-Overlay ausgeblendet. Nach „Nochmal“ (Lobby/freie Fahrt) wieder
  sichtbar (Stufe 3 gesetzt, nach normaler Abkühlung 2/5); im 360-Lauf nach „Zurück“ sofort
  wieder „Fahndung Stufe 3/5, 3 Verfolger“. Unit-Test bestätigt exakte Wiederherstellung von
  Stufe und Heat.
- **Manuelle Tastaturfahrten im Mehrspieler (kein Autopilot):** Die Fahrer-Seite lief ohne
  `?autopilot=1`; ein externer Wegpunktregler löste echte `keydown`/`keyup`-Ereignisse für
  W/A/S/D anhand der `__vollgasDebug`-Telemetrie aus (Positionsprüfung, kein Autopilot).
  - **Hafenrunde, 2 Runden (Raum `JYBL`):** Ben 42,23 s, Platz 2; während der Fahrt offline
    → Banner, online → „Wieder verbunden – Rennstand abgeglichen.“, Runde weiter 1/2, keine
    hängende Anzeige; danach Rennen beendet.
  - **Stadtstrecke, 1 Runde (Raum `LUYB`):** Ben 1:49,58, Platz 1 (Strecke startet 280 m vor
    der Startlinie, daher rund 1.640 m). Zwei Browser-Aufrufe, weil der Lauf länger als das
    Aufrufzeitfenster dauerte; Der Regler lief durchgehend weiter, kein Autopilot.
  - Screenshots: `vollgas-v134-hafen-keyboard-result.png`, `vollgas-v134-stadt-keyboard-result.png`.
- **Touch 390×844 (Raum `K8XN`, 4 Fahrer):** Echte CDP-Touch-Ereignisse auf den Touch-Knöpfen:
  Gas 0 → 40,5 km/h (8,8 m gefahren), Linkslenken Yaw-Änderung 0,49 rad, Bremse 10,7 → −0,1 km/h.
  Rennen mit demselben Wegpunktregler über die Touch-Knöpfe zu Ende gefahren (Ben 34,58 s,
  Platz 2; Host Anna mit Autopilot 25,40 s, Platz 1). Ergebnisliste: 4 Zeilen, `scrollHeight 174`
  bei `clientHeight 152`, echter Touch-Swipe → `scrollTop 22`. „Nochmal“ per echtem Touch-Tap
  angetippt → Lobby „Altstadt-Gassen · 1 Runde“. Kein Überlauf (`390/390`).
  Screenshots: `vollgas-v134-touch-390-running.png`, `vollgas-v134-touch-390-racing.png`,
  `vollgas-v134-result-390.png`.
- **Touch 360×780 (Raum `TRC7`, 3 Fahrer):** Echte CDP-Touch-Ereignisse: Gas 0 → 36,8 km/h,
  Linkslenken Δ0,32 rad, Bremse 19 → −0,1 km/h; Rennen über die Touch-Knöpfe beendet (Ben
  27,65 s, Platz 1 in `WY2Z`; im 360-Lauf zuvor Ben 33,93 s, Platz 1 in `CDSH`). Ergebnisliste
  mit 4 Zeilen: `scrollHeight 174` bei `clientHeight 152`; nach Umstellung auf `max-h-[7rem]`
  mit 3 Zeilen `scrollHeight 131` bei `clientHeight 112`; echter, langsamer Touch-Swipe →
  `scrollTop 19`. „Zurück zur freien Fahrt“ per echtem Touch-Tap angetippt → Overlay weg,
  freie Fahrt. Kein Überlauf (`360/360`). Screenshots: `vollgas-v134-touch-360-running.png`,
  `vollgas-v134-result-360.png`.
- **Aufräumen:** Alle Test-Räume wurden geschlossen; die Tabellen `vollgas_rooms` und
  `vollgas_players` waren am Ende leer (Read-only-Abfrage; Live-Nachweis siehe unten).

## Offen / Hinweise

- Kein physisches Handy; getestet mit Playwright-Mobile-Emulation (`390×844`, `360×780`,
  `hasTouch`, `isMobile`) und echten CDP-Touch-Ereignissen. Die volle Runde wurde jeweils mit
  einem Wegpunktregler gefahren, der die echten Touch-Knöpfe per Pointer-Events bediente; die
  Eingaben Gas, Bremse und Lenken wurden davor einzeln mit echtem CDP-Touch geprüft.
- Die Tastaturfahrten nutzten einen externen Wegpunktregler mit injizierten
  `keydown`/`keyup`-Ereignissen (W/A/S/D), kein freihändiges Fahren und kein Autopilot.
- Der 360-Touch-Scroll brauchte einen langsamen echten Swipe; ein sehr schneller Swipe und
  `synthesizeScrollGesture` bewirkten in den Tests 0 px, mit normalem Finger-Swipe (55-ms-Schritte)
  scrollte die Liste korrekt. Die Ergebnisliste ist auf 7 rem begrenzt und ab 3 Fahrern scrollbar.
- Bei der Wiederherstellung der Fahndung kann die Stufe durch die normale Abkühlung in der
  freien Fahrt direkt nach dem Rennen sinken (Stufe 3 gesetzt, nach ~1 s Stufe 2); Stufe und Heat
  werden exakt aus dem gespeicherten Stand wiederhergestellt (Unit-Test).
- Ein Hintergrund-Tab pausiert/glättet weiterhin (bestehendes Verhalten); in den Browser-Tests
  wurden die Tabs bei Bedarf in den Vordergrund geholt.
- Keine Markennamen, keine neuen Kosten, Einzelspieler/Single-Rennen nicht verändert.

## Live (fm-plays-de.vercel.app/vollgas, Commit 73fd6e7)

- `assets/main-BFlNZu6m.js` → `assets/VollgasPage-B-UMjeFA.js` (HTTP 200, `v1.34` 2×,
  `v1.33` 0×).
- Browser auf der Live-Seite: Titel „Vollgas v1.34 – FMPlays“, HUD `v1.34`, `v1.34` im Text,
  kein `v1.33`, kein Debug-Hook (`__vollgasDebug`/`__vollgasPoliceSetLevel` undefined), Panel
  ohne Tabellenhinweis (Tabellen vorhanden).
- Echter Live-Raum `7HW3` mit `LiveV134` erstellt → DB-Zeilen `vollgas_rooms {code:"7HW3",
  host_name:"LiveV134", player_count:1}` und `vollgas_players {room_code:"7HW3", name:"LiveV134",
  slot:0, race_id:null, race_place:null}`; nach „Raum schließen“: Raum und Spieler leer.
- Live-Layout mit offenem Panel: 390×844 `390/390` (`page`/`panel` 390), 360×780 `360/360`
  (`page` 360, `panel` 345), kein waagerechter Überlauf. Screenshots
  `vollgas-v134-live.png`, `vollgas-v134-live-390.png`, `vollgas-v134-live-360.png`.
- Ein abgebrochener Live-Testaufruf hatte den Raum `R2NY` offen gelassen; er wurde per SQL
  (Spieler + Raum) entfernt. Abschließende Read-only-Abfrage: `vollgas_rooms: 0`,
  `vollgas_players: 0`.
