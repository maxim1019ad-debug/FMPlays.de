# Vollgas v1.32 – Mehrspieler mit echten Supabase-Tabellen (Handoff)

## Gebaut

- **Echter Tabellen-Pfad:** `vollgas_rooms` und `vollgas_players` werden jetzt wirklich beschrieben. Beim Erstellen wird die Raumzeile eingefügt, beim Verbinden werden `player_count`, `host_id`, `host_name`, `updated_at` und je Fahrer `last_seen_at`/`slot`/`name` aktualisiert (alle 5 s und sofort bei Änderungen). Verlässt ein Gast den Raum, wird seine Spielerzeile sofort gelöscht und `player_count` vom verbleibenden Host nachgezogen. Schließt die Spielleitung, werden Raum- und Spielerzeilen gelöscht (inkl. zweiter Aufräumrunde 700 ms später gegen späte Schreibvorgänge).
- **Fehlerfälle:**
  - Doppelter Raumcode: `23505` wird erkannt, der Code wird bis zu 5-mal neu erzeugt. Scheitert alles, kommt „Raumcode konnte nicht erzeugt werden. Bitte noch einmal versuchen.“ und kein Raum wird geöffnet.
  - Raum voll: Presence wird ohne 4er-Kappung ausgewertet (`selectRoomMembers`); der 5. Fahrer wird abgelehnt mit „Der Raum ist voll (maximal 4 Spieler).“ Die ersten 4 bleiben unverändert.
  - Raum nicht gefunden: „Raum XXXX gibt es nicht (mehr).“
  - Sehr alter Raum (>2 h): beim Beitritt werden die Zeilen gelöscht und „Raum XXXX gibt es nicht (mehr).“ gemeldet; beim Erstellen räumt `cleanupOldRooms` alte Räume (>2 h) und alte Spielerzeilen (>10 min) weg. Spielerzeilen alter Räume verschwinden per Cascade.
  - Verbindung weg während der Fahrt: Das Auto fährt weiter, Panel zeigt „Versuche neu …“ und „Verbindung weg – versuche neu zu verbinden …“; nach „online“ geht es zurück auf „Verbunden“ mit beiden Fahrern.
- **Panel-Feinschliff:** Raumcode jetzt 36 px (`text-4xl sm:text-5xl`), Kopierknopf heißt „Code kopieren“ und zeigt 1,5 s „Kopiert!“ (grün) inkl. Fallback für Browser ohne Clipboard; Teilnehmerliste markiert die Spielleitung mit Krone/„Spielleitung“; „Raum schließen“ (rot, mit Hinweis „Beendet den Raum für alle Fahrer und löscht ihn.“) und „Raum verlassen“ (mit Hinweis „Nur du gehst …“) sind in eigenen Blöcken mit Trennlinie getrennt.
- **Version:** `v1.32` in `shared/constants.ts`, `src/data/games.ts` (+ Test), Titel/HUD, CREDITS, CHAT_HANDOFF, Handoff.

## Tests / Build (alle grün)

- `npx tsc --noEmit`: grün
- `npx vitest run`: **286/286** (28 Dateien; `multiplayer.test.ts` jetzt 15 Tests, neu `v1.32 Fehlerfälle`: Duplikat-Erkennung `23505`, 5. Fahrer wird abgelehnt, unbekannter Raum, Raum älter als 2 h exakt an der Grenze)
- `npm test`: **130/130**
- `npm run build`: grün, `main-BTlQZVeI.js` 338,59 kB, `VollgasPage--1B8HFQh.js` 708,12 kB, `dist-B5uUqzPK.js` 825,64 kB

## Echte Datenbankzeilen (REST mit öffentlichem Key abgefragt)

- **Raum `CAMQ`** (MaxHost, BenGuest), Dev-Browser `?devfast=1`, 01.01.2027:
  - Nach Erstellen: `vollgas_rooms`: `{code:"CAMQ", host_id:"e66748e4-20f0-4dc6-a7e3-0ced2a584dc5", host_name:"MaxHost", player_count:1, created_at:"2027-01-01T12:47:16.500561+00:00", updated_at:"2027-01-01T12:47:16.547+00:00"}`; `vollgas_players`: `{room_code:"CAMQ", player_id:"e66748e4…", name:"MaxHost", slot:0, vehicle_id:"rally", joined_at:"2027-01-01T12:47:17.301171+00:00", last_seen_at:"2027-01-01T12:47:16.547+00:00"}`.
  - Nach Beitritt BenGuest: `player_count:2`, `updated_at:"2027-01-01T12:47:42.222+00:00"`; 2 Spielerzeilen: MaxHost slot 0, BenGuest (`player_id:"5bdba944-28ca-4ff0-8fc4-c324fd6c438a"`, slot 1, joined_at 12:47:42.675855), beide `last_seen_at:"2027-01-01T12:47:42.222+00:00"`.
  - Nach Verlassen von BenGuest: `player_count:1`, `updated_at:"2027-01-01T12:47:47.41+00:00"`, `last_seen_at:"2027-01-01T12:47:44.414+00:00"`; nur noch MaxHost-Zeile, BenGuest-Zeile weg.
  - Nach erneutem Beitritt: wieder `player_count:2`, `updated_at:"2027-01-01T12:47:50.413+00:00"`, 2 Spielerzeilen.
  - Nach „Raum schließen“ durch die Spielleitung: `vollgas_rooms: []`, `vollgas_players: []`; auch 1,2 s später beide leer.
  - Meldungen: Host `Du hast den Raum geschlossen.`, Gast `Die Spielleitung hat den Raum geschlossen.`, Gast wieder im Formular.
- **Raum voll (5 Tabs, Raum `BF7Z`):** 4 verbundene Fahrer, DB `player_count:4` und Zeilen HostA slot 0, GuestB slot 1, GuestC slot 2, GuestD slot 3. 5. Tab (GuestE) klickt Beitreten → Fehler `Der Raum ist voll (maximal 4 Spieler).`, kein Raumcode, DB unverändert bei 4 Räumen/Spielerzeilen. Danach schließt HostA den Raum: BF7Z-Zeilen weg, Host- und 3 Gast-Meldungen korrekt.
- **Doppelter Raumcode:** Vorhandener Raum `AAAA` -> Erstellen weicht auf `BBBB` aus (`host_name:"RetryHost"`), DB enthält AAAA + BBBB/RetryHost; Kopierknopf zeigt `Kopiert!` und danach wieder `Code kopieren`. Sind alle 5 Versuche belegt (5× `AAAA`) → Fehler `Raumcode konnte nicht erzeugt werden. Bitte noch einmal versuchen.`, kein Raumcode, keine neue Zeile in `vollgas_rooms`/`vollgas_players`; AAAA bleibt unberührt.
- **Raum nicht gefunden:** Code `ZZZZ` → `Raum ZZZZ gibt es nicht (mehr).`, kein Raumcode.
- **Sehr alter Raum:** `STAL` mit `updated_at` 3 h alt plus Spielerzeile; Beitritt → `Raum STAL gibt es nicht (mehr).`, danach `STAL` in beiden Tabellen weg (Cascade). `OLDQ` 3 h alt mit frischer Spielerzeile; neues Erstellen räumt `OLDQ` samt Spielerzeile weg, nur der neue Raum bleibt.
- **Verbindung weg während der Fahrt (Raum `WD37`):** vor offline x −20,9 / 24,8 km/h; offline weiter mit W: x −8,9 / 23,5 km/h; Panel `reconnecting`, „Versuche neu …“, Hinweis „Verbindung weg – versuche neu zu verbinden …“; online → `connected`, „Verbunden“, 2 Fahrer; Raum schließen → DB leer.
- **Aufräum-Hinweis:** Einzelne Testzeilen aus früheren HMR-Läufen (`3XC9`, `AAAA`) wurden am Ende per REST gelöscht; final waren beide Tabellen leer (`[]`, `[]`).

## Layout / Screenshots

- 390×844: `innerWidth = scrollWidth` 390/390; Panel x=12, w=366, h=536, Code-Schrift 36 px. 360×780: 360/360; Panel x=12, w=336, h=536. HUD mit 6 Knöpfen: letzter Knopf endet bei 348 px (360). Kein waagerechter Überlauf.
- Screenshots: `vollgas-v132-mp-tables-guest.png`, `-mp-panel-host.png` (4 Fahrer, Panel scrollt bei 700 px Höhe senkrecht), `-mp-copied.png`, `-mp-full.png`, `-mp-duplicate-error.png`, `-mp-oldroom.png`, `-mp-offline.png`, `-touch-390.png`, `-touch-360.png`, `-hud-360.png`.

## Live (fm-plays-de.vercel.app/vollgas, Commit 6070a35)

- `assets/main-BTlQZVeI.js` → `assets/VollgasPage--1B8HFQh.js` (HTTP 200, **708.126 Bytes**, `v1.32` 2×, `v1.31` 0×) sowie `assets/dist-B5uUqzPK.js` (HTTP 200, 825.649 Bytes).
- Browser auf der Live-Seite: Titel „Vollgas v1.32 – FMPlays“, HUD `v1.32`, kein `v1.31`, kein Debug-Hook. Panel zeigt **keinen** Tabellenhinweis mehr. Echter Raum `LCQ4` mit `LiveHost` erstellt → DB-Zeile `vollgas_rooms: {code:"LCQ4", host_name:"LiveHost", player_count:1}` und `vollgas_players: {room_code:"LCQ4", name:"LiveHost", slot:0}`; nach „Raum schließen“ waren beide Tabellen leer (`[]`).
- 390×844: `scrollWidth 390/390`, Panel x=12, w=366, h=536, Code 36 px; 360×780: `360/360`. Screenshots `vollgas-v132-live.png`, `vollgas-v132-live-touch-390.png`.

## Offen / Hinweise

- Vier-Fahrer-Panel ist bei 700 px Fensterhöhe senkrecht scrollbar (Overlay `overflow-y-auto`), waagerecht kein Überlauf; 1-Fahrer-Panel passt bei 390/360 vollständig.
- Kein physisches Handy getestet (nur Viewport/Klick); Hintergrund-Tab pausiert weiterhin (bestehendes Verhalten).
- Keine Markennamen, keine neuen Kosten, bestehende Funktionen und Spiele nicht angefasst.
