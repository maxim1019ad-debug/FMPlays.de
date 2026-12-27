# Changelog

## V2.4 – Europa-Krone v0.7 mit Mehrspieler-Räumen (27.12.2026)

- **Europa-Krone v0.7 (Baustein F):** `src/europa/multiplayer/`: Mehrspieler über Supabase Realtime. Raum erstellen oder mit 4-stelligem Code beitreten, Name und Avatar-Farbe wählen, maximal 4 Spieler pro Raum, kein Konto/Passwort.
- Fremde Spieler laufen als Klötzchen-Figuren in ihrer Avatar-Farbe mit Namen über dem Kopf über die Karte (`remoteFigures.ts`, `multiplayerModule.ts`).
- Strategie-Modus im Multiplayer: jeder Spieler hat ein eigenes Startland (Deutschland, Frankreich, Polen, Großbritannien), Truppen und Angriffe der anderen sind sichtbar, Angriffe laufen über die bestehenden Kampfregeln inklusive Bunker (`mpStrategy.ts`, Brücke in `strategyMode.ts`).
- Verbindungsabbruch: Figuren verschwinden nach kurzer Zeit ohne Lebenszeichen, der Raum bleibt offen, der Host wechselt automatisch zum nächsten Spieler; alte Räume werden beim Erstellen aufgeräumt.
- Statusanzeige im Spiel (Raumcode, Spielerzahl, Verbindung ok / weg) und klare Fehlermeldungen. Fehlt die Supabase-Tabelle `europa_rooms`, läuft der Raum live weiter und das Panel zeigt das nötige SQL an.
- Handy ab 360 px: Raum-UI ohne Überlappung, alle Knöpfe mindestens 44 px, kein seitlicher Überlauf.
- Tests: `roomLogic.test.ts` (Raumcode, Namen, Spielerlimit 4, Host-Wechsel, Ablauf), `multiplayerStrategy.test.ts` (Startländer, Truppen teilen, Kampf zwischen Spielern mit und ohne Bunker, Bunker ein/aus, Sammeln, Spielerwechsel).
- Portal-Version V2.3 → V2.4 (`PORTAL_VERSION`, `MAIN_GAME`, `CHANGELOG_V24`, Titel, Metadaten, Server/API), Spieleliste zeigt Europa-Krone v0.7.
- `world/` und `ai/` wurden nicht geändert.

## V2.3 – Europa-Krone v0.6 mit neuem Spieler und neuer Kamera (27.12.2026)

- **Europa-Krone v0.6 (Baustein B):** `src/europa/player/`: Avatar läuft, rennt (Shift oder Handy-Knopf) und springt (Leertaste oder Handy-Knopf), Arme und Beine schwingen schneller beim Rennen, Sprungpose in der Luft.
- Kamera: Desktop rechte Maustaste halten mit festem Mauszeiger (Pointer-Lock), Handy rechte Bildschirmhälfte wischen. Kamera rückt bei Bergen und Häusern näher heran statt durchzustoßen (`cameraRig.ts`).
- Kollision (`collision.ts`, `movement.ts`): Häuser und Bäume werden nur lesend aus den Welt-Meshes gelesen; steile Hänge und Stufen blockieren, der Spieler sinkt nicht in den Boden ein, Wasser bleibt begehbar.
- KI-Figuren: `strategyMode.ts` liefert den Besitz je Land, `aiController.ts`/`figureLogic.ts` wechseln nach einer Eroberung Besitzer und Farbe und lassen die Figur nur im neuen Besitz laufen. `world/` wurde nicht geändert.
- Handy ab 360 px: Joystick links, Knöpfe Rennen und Springen unten rechts, Kamera-Hinweis darüber, kein seitlicher Überlauf.
- Tests: Unit-Tests für Kollision (`collision.test.ts`), Bewegung, Sprung, Kollision am Hang/Hindernis und Kamera-Winkel/Gegenstände (`movement.test.ts`), Besitzwechsel der KI-Figuren.
- Portal-Version V2.2 → V2.3 (`PORTAL_VERSION`, `MAIN_GAME`, `CHANGELOG_V23`, Titel, Metadaten, Server/API), Spieleliste zeigt Europa-Krone v0.6.

## V2.2 – Europa-Krone v0.5 mit Bunkern und Schutz (27.12.2026)

- **Europa-Krone v0.5 (Baustein D):** Bunker und Schutz in `src/europa/strategy/`: Bunkertabelle `bunkers.ts` je Land (Schweiz Stufe 5 / 60 %, Schweden, Finnland, Norwegen, Österreich, Albanien viel Schutz, flache Länder wenig).
- Bunker-Symbol mit Stufe über jedem Land, Zeile „Bunker: Stufe · Schutz %“ im Länder-Panel, Bunker-Truppen silbern getrennt von normalen Truppen.
- „In Bunker“ steckt die Hälfte der Truppen eines eigenen Landes in den Bunker, „Aus Bunker“ holt alle zurück; Bunker-Truppen verteidigen nur und greifen nicht mit an.
- Kampfregeln: normale Truppen verteidigen zuerst, dann Bunker-Truppen mit Schutzbonus; Angreifer brauchen deutlich mehr Truppen und verlieren mehr. Ohne Bunker-Truppen bleibt der Kampf wie bisher.
- KI nutzt Bunker über `strategyTendencies`: vorsichtige Profile (leicht/normal) stecken Truppen hinein, aggressive (schwer/profi) lassen sie draußen; KI-Angriffe rechnen Bunker-Truppen mit ein.
- Handy ab 360 px: neue Knöpfe mindestens 44 px, Panel scrollbar, keine Überlappung.
- `src/europa/world/` und `src/europa/ai/` wurden nicht umgebaut.
- Portal-Version V2.1 → V2.2 (`PORTAL_VERSION`, `MAIN_GAME`, `CHANGELOG_V22`, Titel, Metadaten, Server/API), Spieleliste zeigt Europa-Krone v0.5.

## V2.1 – Europa-Krone v0.4 mit Strategie-Modus (27.12.2026)

- **Europa-Krone v0.4 (Baustein D):** Strategie-Modus als `EuropaModule` in `src/europa/strategy/`: Karte von oben, Umschalten per Knopf „Karte“ oben rechts oder Taste K.
- Länder antippen, eigenes Land gold hervorgehoben, Truppenzahl über jedem Land, klare dunkle Grenzen, Truppen-Badges in Gold (Spieler) und Dunkelblau/Landesfarbe (KI).
- Truppen sammeln, in Nachbarländer schicken und angreifen; mehr Truppen gewinnen mit Verlusten, Gleichstand hält der Verteidiger. KI-Länder nutzen Profile und `strategyTendencies` aus `src/europa/ai/` (leicht greift selten an, profi schnell und aggressiv, mit Zögern und Vorpreschen).
- Ziel: 10 Länder in 3 Minuten erobern; Anzeige mit Ziel, Zeit und Führendem, klares Sieg-/Niederlage-Fenster mit „Nochmal“.
- Handy ab 360 px: alle Knöpfe mindestens 44 px, keine Überlappung, Karte per zwei Fingern, Mausrad oder +/− zoombar.
- KI-Figuren aus Baustein C bleiben im Strategie-Modus sichtbar. `src/europa/ai/` und `src/europa/world/` wurden nicht umgebaut.
- Portal-Version V2.0 → V2.1 (`PORTAL_VERSION`, `MAIN_GAME`, `CHANGELOG_V21`, Titel, Metadaten, Server/API), Spieleliste zeigt Europa-Krone v0.4.

## V2.0 – Europa-Krone v0.3 mit neuem HUD (27.12.2026)

- **Europa-Krone v0.3 (Baustein E):** HUD oben mit Land, Stadt, Version v0.3, Vollbild- und Menü-Knopf; kurze Steuerzeile am Desktop blendet nach 6 Sekunden aus.
- Startmenü sagt jetzt, was schon da ist (Karte mit 35 Ländern, Avatar, KI-Figuren) und nennt Strategie-Modus und Multiplayer als nächstes Ziel.
- Pausenmenü (Esc oder Menü-Knopf) mit Weiter, Zurück zum Portal und Vollbild an/aus; im Vollbild gibt es einen Knopf zum Verlassen.
- Handy ab 360 px: Joystick links, Kamera-Hinweis rechts, Knöpfe mindestens 44 px, Safe-Areas für Notch und Leiste unten, kein seitlicher Überlauf, HUD und Menü überdecken sich nicht.
- Portal-Version V1.9 → V2.0 (`PORTAL_VERSION`, `MAIN_GAME`, `CHANGELOG_V20`, Kopfzeile, Titel, Metadaten, Server/API-Version), Spieleliste zeigt Europa-Krone v0.3.
- Für die Version angefasst: `src/europa/shared/constants.ts`, `src/data/games.ts`, `src/data/catalog.ts`, `src/components/GamesHub.tsx`, `src/App.tsx`, `src/utils/portalLogic.ts`, `server.ts`, `src/server/vercelApi.ts`, `index.html`, `metadata.json` und die Tests `games.test.ts` und `portalLogic.test.ts`.

## V1.9 – Europa-Krone v0.2 mit KI-Ländern (27.12.2026)

- **Europa-Krone v0.2**: In allen 35 Ländern laufen eigene KI-Figuren im blockigen Klötzchen-Stil des Avatars.
- Jedes Land hat ein Profil (`leicht`, `normal`, `schwer`, `profi`) mit eigenem Tempo, Pausen, Fehlerquote und Angriffslust.
- Figuren laufen durch ihre Städte, bleiben auf eigenem Land, machen an Grenzen Halt und bewegen sich in kleinen Gruppen.
- Performance: Figuren als InstancedMeshes (wenige Draw-Calls), nur Figuren in der Nähe des Spielers werden voll animiert.
- Portal-Version V1.8 → V1.9 (`package.json` 9.5.0), Service-Worker-Cache `fmplays-app-v6`, Spieleliste zeigt Europa-Krone v0.2.

## V1.8 – Europa-Krone v0.1 (27.12.2026)

- Neues Spiel **Europa-Krone v0.1** auf eigener Seite `/europa`: blockige 3D-Karte von Europa mit Ländern, Grenzen, Namen und Städten (u. a. Hamburg, Kiel, Magdeburg).
- Blockiger Avatar in dritter Person: Laufen mit WASD oder Pfeiltasten, Kamera drehen per Maus-Ziehen, am Handy Joystick links und Ziehen rechts.
- Portal-Look im Spiel: Start- und Pausenmenü, HUD mit Zurück-Link, Version v0.1, aktuellem Land und Stadt.
- Spieleliste auf der Startseite zeigt Europa-Krone mit Version v0.1 und Spielen-Knopf (`src/data/games.ts`).
- Portal-Version V1.7 → V1.8 (`package.json` 9.4.0), Service-Worker-Cache `fmplays-app-v5`.
- Bauplan für die nächsten Bausteine (KI-Länder, Strategie, Multiplayer): `docs/europa-plan.md`.

## V1.7 – Neustart (27.12.2026)

- Alle alten Spiele (Seiten, Routen, Komponenten, Spiel-Logik, Assets, Tests, Downloads) entfernt.
- Startseite bleibt im aktuellen Design; die Spieleliste zeigt „Neue Spiele kommen bald“.
- Login, Konto, Einstellungen, Admin-Bereich und PWA-Installation bleiben.
- Download-Seite und PC-Block entfernt (waren nur Spiele-Downloads).
- Backup vor dem Neustart: Tag `vor-neustart-27-12-2026`.

## FMPlays V1.6 – Bug-Fix-Runde für Portal, Shop & Spiele
- **Version:** Portal und Spiel heißen jetzt V1.6 (Startseite, Top-Leiste, Lobby, FM-Menü, Shop, Adventskalender, Admin, Server/API, Titel, Metadaten und `/downloads`); `package.json`/`package-lock.json` um +0,1 auf `9.2.0`; Europa-Krone auf v9.1.
- **Shop & Lobby:** Silvester-Exklusivware ist korrekt beschriftet (`Silvester-König` mit 31.12., Feuerwerk-Board als „Nur im Silvester-Geschenk“ statt „Zu wenig FM“).
- **Runner:** Das FM-Menü setzt das Spiel nur noch fort, wenn es aus dem laufenden Spiel geöffnet wurde; Escape/P startet das Spiel nicht mehr im Hintergrund, während das Menü offen ist. Canvas hat `touch-action: none` (kein Doppeltipp-Zoom am Handy). No-Coin-Bestzeit zeigt nicht mehr die laufende Zeit als Rekord. Map-/Modus-Wechsel mitten im Lauf schreibt die bisherigen Münzen gut. Im Gameover für Gäste heißt der Multiplayer-Knopf nicht mehr doppelt „Lobby“. Speed-Limit-Schalter setzt denselben Wert wie der Regler (28 m/s). Wochen-Quest „Läufe“ zählt keine Fortsetzungen (Revive) mehr.
- **Startseite & Adventskalender:** Europa-Krone zeigt `v9.1` mit aktuellem Text statt „v0.1“. Adventszähler aktualisiert sich um Mitternacht, Türchen 24 zeigt das Abzeichen, Feedback wird beim Türchenwechsel geleert, Tippfehler „Alpenschnee“ behoben.
- **Silvester-Countdown:** Bleibt nach dem Jahreswechsel 2026/27 abgelaufen statt wieder 364 Tage zu zählen (Portal und Wochen-Event).
- **Admin:** Das automatische Aktualisieren alle 6 Sekunden lässt den Knopf nicht mehr dauerhaft drehen.
- **Server & PWA:** Lokaler Dev-Server beantwortet `POST /api/admin/verify` (Admin-Verifizierung); Service Worker `fmplays-app-v3` liest nach einem neuen Deployment die neuen Bundle-Namen nach und löscht alte.
- **Europa-Krone v9.1:** Server-Beitritt und „Neuer Server“ fragen vor dem Überschreiben eines Spielstands nach; das Truppenfenster bleibt nach Spielende nicht mehr offen; doppelte Test-ID im Lauf-HUD aufgelöst.
- **Downloads:** Die ZIP-Pakete unter `/downloads` wurden neu gebaut und enthalten jetzt V1.6 (Runner) und v9.1 (Europa-Krone); Größen in `downloadGroessen.json` aktualisiert.
- **Tests:** Typprüfung, Build, `npm test` (Portal/Runner/Server) und `npm run test:europa` grün.

## FMPlays V1.5 – Sonntags-Update für Subway Surfers: FM Winter
- **Version:** Portal und Spiel heißen jetzt V1.5 (Startseite, Top-Leiste, Lobby, FM-Menü, Shop, Adventskalender, Admin, Server/API, Titel und Metadaten); `package.json`/`package-lock.json` um +0,1 auf `9.1.0`.
- **Runner-Fixes:** Wisch-Geste am Handy merkt sich den ersten Finger (ein zweiter Daumen unterbricht sie nicht mehr), `touchcancel` bricht sauber ab, Tab-Wechsel pausiert das Spiel automatisch.
- **Handy-Feinschliff:** Mobile Tab-Leiste auf der Startseite ohne sichtbaren Scrollbalken und etwas kompakter (ab 360 px nutzbar), Board-Knopf zeigt am Handy „Doppeltipp“ statt „[Leertaste]“.
- **Einstellungen:** Steuerungsempfindlichkeit schon ab 0,5x einstellbar (wie im FM-Menü), Tooltip-Tippfehler beim Low-Spec-Schalter behoben.
- **Cache:** Service Worker des Portals auf `fmplays-app-v2`, damit das neue Build sauber offline kommt.

## Europa-Krone v9.0 – Spielgefühl repariert
- **Spawnen:** Neues Spawn-Fenster `#ek-spawn` mit Einheiten-Karten, Menge als großer Zahl, `−`/`+`/„Alle“ und großem Knopf „Aufstellen: N Art“; erreichbar über HUD-Knopf „Truppen“, Stadtpanel und Menü. Kosten und Dauer werden gezeigt.
- **Figur:** Modell schaut immer in Laufrichtung (`halter.rotation.y = 0`, Blick folgt der Bewegung, auch beim Drehen/Zurücklaufen); Armhaltung des Menschenmodells korrigiert.
- **Höhe:** Figur steht direkt auf der Oberfläche (`standHoehe = standHoeheFuer`), kein Einsinken/Nachziehen; Berge und Hügel sind keine Physik-Blocker mehr, Häuser bleiben Hindernisse.
- **Knöpfe:** Chat öffnet den Spielbericht, Rangliste die echte Rangliste, Fokus wechselt aus der Karte in die Laufansicht, Globus schaltet Karte/Laufen, Truppen öffnet das Spawn-Fenster; alle sichtbaren Knöpfe sind belegt.
- **Truppen-Weg:** Ab Zielwahl sofort Vorschau-Pfeil mit Zielring; beim Marsch dicke Linie Start→Ziel (außen weiß, innen farbig), größerer Pfeil, Ring am Ziel und Mengenschild. Nur eigene Truppen zeigen Linien.
- **Springen:** Sprungknopf aus dem Lauf-HUD entfernt (8 Seitenknöpfe + Menü, 4 links/4 rechts); `willSpringen()` bleibt aus Kompatibilitätsgründen `false`.
- **Touch:** Karte 40 px um den Stadtpunkt plus Label-Rechteck, Stadt in der Laufansicht 38 px, Land 44 px, Tipp-Toleranz Touch 18 px (Maus 10 px).
- **Handel:** Abschluss bringt +20 Gold sofort und weiter +10 Gold/Tag für 5 Tage; HUD-Badge „Handelsweg mit X: +10 Gold/Tag · noch N Tage“. Binnenwasser-Linien („blaue Linie“) werden nicht mehr gezeichnet, Seen/Fjorde bleiben.
- **Bündnis:** Annehmen/Ablehnen, grüner Rand um verbündete Länder auf der Karte, KI-Verbündeter greift Spielerfeinde automatisch mit an, Bündnis sofort kündbar (ohne 60-Tage-Wartezustand).
- **Vorbild:** Abgleich mit Control Europe (Spawn Army mit Einheit + Menge, Zielpfeil, direkte Städteauswahl, Allianzfarbe/-eintritt) dokumentiert in `docs/europa-test/v9.0-spieltest.md`, inklusive Knopf→Funktion-Liste.
- Version v9.0 in Anzeige, `package.json`, `package-lock.json` und hier.

## Europa-Krone v8.2 – Handy-Bedienung
- Stadttreffer: Mit dem Finger gilt in der Karte wieder ein größerer Trefferbereich (24 px um den Stadtpunkt, nächste Stadt). Mit der Maus bleibt der kleine Treffer (8 px), damit freie Fläche weiter das Land-Menü öffnet.
- Startmenü: Die Karte passt in jede Höhe (auch Handy quer und kleine Laptop-Bildschirme). Länderliste und Server-Bereich scrollen innen; die Starten-Leiste unten bleibt sichtbar (klebend).
- Spielansicht am Handy: Schließen-Knöpfe in Stadt- und Truppenfenster auf 42 px vergrößert, alle Knöpfe mindestens 38 px, kein Doppel-Tap-Zoom, kein seitlicher Überlauf ab 360 px.
- Version v8.2 in Anzeige, `package.json`, `package-lock.json` und hier.

## Europa-Krone v8.1 – Längere Spieltage und klarere Binnengrenzen
- Spieltakt: Ein Spieltag dauert jetzt 75 Sekunden statt 20 Sekunden (`TICK_SECONDS`). Gold-Einnahmen, Bauzeiten, Truppenwegen, Diplomatie-Fristen und die Datumsanzeige rechnen weiter in Tagen und bleiben im selben Verhältnis.
- Binnengrenzen: Grenzlinien zwischen Ländern sind kräftiger (Laufmodus 1,6 m statt 0,9 m, Karte 4,8 m statt 2,4 m). Nur Binnengrenzen bekommen die dunkle Linie, die Küste bleibt weiter ohne schwarze Zacken.
- Klick auf freie Landfläche: In der Kartenansicht trifft ein Klick jetzt nur noch den kleinen Stadtpunkt (8 px statt 44 px, keine großen Schildflächen). Freie Fläche öffnet wieder das Land-Menü; Stadt-Klicks öffnen weiter das Stadtpanel.
- Zielwahl für Truppen: „Ziel auf Karte antippen“ nutzt in der Karte denselben kleinen Stadtpunkt und wählt auf freier Fläche die nächste Stadt im angetippten Land.
- Version v8.1 in Anzeige, `package.json`, `package-lock.json` und hier.

## Europa-Krone v8.0 – Wasser begehbar, Angebote sauber, Küste ohne Zacken
- Laufen: Die Figur darf über Wasser laufen (steht knapp über der Wasserfläche). Nur der äußere Kartenrand blockt noch.
- Diplomatie: immer nur ein Angebot gleichzeitig sichtbar; abgelaufene Angebote verschwinden sofort; der Tag-Zähler zeigt nie „0 Tage“.
- Grafik-Hinweis am Handy: bricht lesbar über die ganze Breite um, keine schmale Spalte, kein Überlauf ab 360 px.
- Küste: schwarze Linie nur noch an Grenzen zwischen Ländern; der Übergang Land/Wasser ist sauber, keine schwarzen Zacken.
- Version v8.0 in Anzeige, `package.json` und hier.
