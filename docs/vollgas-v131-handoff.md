# Vollgas v1.31 – Mehrspieler-Fundament (Handoff)

## Gebaut

- **Mehrspieler-Modul (`src/vollgas/multiplayer/`):**
  - `roomLogic.ts`: 4-stelliger Raumcode ohne I/O/0/1, Name säubern (max. 16 Zeichen), max. 4 Fahrer, Host-Wahl, Verlassen/Host-Wechsel, Presence-Teilnehmerliste, Verbindungs-Labels (Verbunden / Versuche neu … / Getrennt).
  - `smoothing.ts`: Netzpositionen prüfen/begrenzen, exponentielles Weichrechnen mit kürzester Drehrichtung über ±π, Snap nur bei großen Sprüngen (>35 m), Wandprüfung entlang der Strecke (`segmentBlocked`).
  - `supabaseClient.ts`: Supabase-Zugang (Projekt `mmqcrvynlqrokameoywk`, Publishable Key als Fallback, Env bevorzugt), Tabellen `vollgas_rooms`/`vollgas_players`, komplettes Setup-SQL, Meldung `Mehrspieler braucht noch die Tabellen, SQL liegt in docs/vollgas-multiplayer-sql.md.`
  - `roomService.ts`: Realtime-Kanal `vollgas-room-<CODE>` mit Presence, Broadcast `pos` (~12 Hz gesendet von der Seite), optionalen Tabellen (Raum anlegen/prüfen/aufräumen), ruhigem Reconnect (Kanal neu aufbauen, offline/online, Status getrennt nach mehreren Fehlern), Verlassen und Raum schließen durch die Spielleitung (Broadcast `closed`, Hinweis für alle).
- **Engine (`game/engine.ts`):** `setRemotePlayers(players)`; fremde Fahrer erscheinen als geklonte echte GLB-Fahrzeugmodelle mit Canvas-Namensschild über dem Auto. Pro Bild weiche Zwischenwerte; Positionen in Wänden oder mit Wand zwischen alter/neuer Position werden verworfen (kein Durchspringen); keine harte Kollision/Physik am Spielerauto. Debug listet `remotePlayers`. Aufräumen ohne Freigabe geteilter Geometrien.
- **UI (`hud/VollgasMultiplayerPanel.tsx`, `hud/VollgasHud.tsx`, `VollgasPage.tsx`):** Mehrspieler-Knopf im HUD; Panel mit Name (localStorage `fmplays_vollgas_mp_name`), Raum erstellen, Code eingeben/beitreten, Raumcode kopieren, Verbindungszustand, Teilnehmerliste mit Spielleitung-Kennzeichen, Raum schließen (nur Spielleitung), Raum verlassen; Panel schließen setzt die Fahrt fort. Kein Login.
- **SQL (`docs/vollgas-multiplayer-sql.md`):** Kompletter Block für den Supabase-SQL-Editor (Tabellen, Indizes, RLS-Policies, Realtime-Publikation).
- **Version:** `VOLLGAS_VERSION` = `v1.31`, `src/data/games.ts` (+ Test), Titel/HUD laden v1.31.

## Tests / Build (alle grün)

- `npx tsc --noEmit`: grün
- `npx vitest run`: **283/283** (28 Dateien; neu `src/vollgas/multiplayer/multiplayer.test.ts` mit 12 Tests für Raum-Code, Teilnehmerliste, Positions-Glättung/Wandprüfung, Tabellenhinweis/SQL)
- `npm test`: **130/130**
- `npm run build`: grün (bekannte Chunk-Warnung), `VollgasPage-314AVpRC.js` 705,81 kB, `dist-DMJ62p4E.js` 825,64 kB (gemeinsamer Supabase-Teil), `main-CE1dGPQo.js` 338,42 kB

## Browser (Dev-Server, Playwright, zwei Tabs im selben Browser-Kontext)

- **Raum:** Tab 1 (Max) erstellt Raum, Tab 2 (Ben) tritt mit Code bei. Beide `Verbunden`, `2/4 Fahrer`, Teilnehmerliste zeigt `Max (Du) Spielleitung` und `Ben` bzw. umgekehrt. Raumcode kopierbar (Knopf vorhanden). Name bleibt in localStorage.
- **Tabellen fehlen:** Beide Tabs zeigen exakt `Mehrspieler braucht noch die Tabellen, SQL liegt in docs/vollgas-multiplayer-sql.md.`; der Live-Raum über Realtime funktioniert trotzdem, Einzelspieler fährt normal (Fahrten unten).
- **Fahrzeuge bewegen sich:** Max fährt mit echten `KeyW`-Events (x −42,2 → 5,1); Ben sieht `remotePlayers` mit Name `Max`, Fahrzeug `rally`, bewegter Position (x −42,2 → 1,6). Ben fährt (x −31,9), Max sieht `Ben` mit bewegter Position (x −31,6). Screenshot `vollgas-v131-mp-cars.png` zeigt das echte Fahrzeug von Max mit Namensschild „Max“ vor Ben.
- **Verlassen / Beitreten:** Max verlässt Raum → nur noch Ben (Spielleitung) im Raum, Code bleibt; Max tritt mit Code erneut bei → wieder 2 Fahrer, Verbunden.
- **Spielleitung schließt Raum:** Max klickt „Raum schließen“ → bei Max Hinweis `Du hast den Raum geschlossen.`; bei Ben Raum weg, Hinweis `Die Spielleitung hat den Raum geschlossen.` und wieder Formular „Raum erstellen“. (Zusätzlich mit Raum `4PFA` geprüft.)
- **Auftrennen:** Browser offline → Status `reconnecting`, Text `Versuche neu …`, Hinweis `Verbindung weg – versuche neu zu verbinden …`; Max fährt offline weiter 15,9 km/h; online → Status `connected`, `Verbunden`, beide wieder in der Teilnehmerliste.
- **Touch-Layout (Viewport):** 390×844 `innerWidth = scrollWidth` 390/390, Panel 366 px bei x=12; 360×780 360/360, Panel 336 px bei x=12. HUD mit 6 Knöpfen: letzter Knopf endet bei 378 (390) bzw. 348 (360), kein Überlauf. Screenshots `vollgas-v131-mp-panel.png`, `vollgas-v131-mp-panel-guest.png`, `vollgas-v131-mp-cars.png`, `vollgas-v131-touch-390.png`, `vollgas-v131-touch-360.png`, `vollgas-v131-hud-390.png`, `vollgas-v131-hud-360.png`.

## Live (fm-plays-de.vercel.app/vollgas, Commit ef9ed48)

- `assets/main-CE1dGPQo.js` → `assets/VollgasPage-314AVpRC.js` (HTTP 200, **705.816 Bytes**, `v1.31` 2×, `v1.30` 0×) sowie `assets/dist-DMJ62p4E.js` (HTTP 200, 825.649 Bytes).
- Browser auf der Live-Seite: Titel „Vollgas v1.31 – FMPlays“, HUD `v1.31`, Seitentext v1.31/kein v1.30, kein Debug-Hook, Mehrspieler-Knopf vorhanden. Panel zeigt den Tabellen-Hinweis. 390×844 `scrollWidth 390/390` (Panel 366 px), 360×780 `360/360`. Screenshots `vollgas-v131-live.png`, `vollgas-v131-live-touch-390.png`.

## Was Max tun muss

- In Supabase (Projekt `mmqcrvynlqrokameoywk`) links **SQL Editor → New query** öffnen, den kompletten Block aus `docs/vollgas-multiplayer-sql.md` einfügen und **Run** drücken. Danach verschwindet der Tabellen-Hinweis; Räume werden zusätzlich in `vollgas_rooms`/`vollgas_players` gespeichert und alte Räume aufgeräumt. Ohne SQL läuft der Live-Raum weiter über Realtime, aber ohne Tabellen-Persistenz.

## Offen / Hinweise

- SQL-Pfad mit vorhandenen Tabellen (Insert/Lookup/Cleanup) ist nicht gegen echte Tabellen getestet, weil Max das SQL noch nicht ausgeführt hat; der Fehlerfall ohne Tabellen und der Realtime-Raum sind im Browser geprüft.
- Zwei-Tab-Test im selben Browser-Kontext; Hintergrund-Tab pausiert weiterhin (bestehendes Verhalten), deshalb wurde für Fahrten der jeweilige Tab nach vorn geholt. Kein physisches Handy getestet (nur Viewport/Klick). Keine harte Fahrzeug-gegen-Fahrzeug-Kollision (bewusst, reine Sicht-Modelle).
- Keine Markennamen, keine neuen Kosten, bestehende Funktionen und Spiele nicht angefasst.
