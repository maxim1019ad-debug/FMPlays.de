# Credits – FMPlays

## Vollgas v1.34 – Mehrspieler für echte Handys

- Keine neuen Fremdassets. Späte Beitritte mitten im Rennen werden als Zuschauer („Du schaust zu ·
  fährt später mit“) mit Strecke, Runde und laufender Zeit angezeigt und fahren erst im nächsten
  Rennen mit; nach Wiederverbindung in Lobby, Countdown und Rennen wird der Raumzustand
  (Bereitschaft, laufendes Rennen, Runde, Platz) über das Broadcast-Event `race` nachsynchronisiert,
  mit klarem Verbindungs-Banner. Die Tabelle `vollgas_players` wurde um `race_place` erweitert
  (SQL in `docs/vollgas-multiplayer-sql.md`, im Projekt ausgeführt). Die Fahndung aus der freien
  Fahrt wird im Mehrspieler-Rennen ausgesetzt und im HUD ausgeblendet und danach wieder wie vorher
  hergestellt. Eigene Logik und Tests, keine Markennamen, keine neuen Kosten.

## Vollgas v1.33 – Mehrspieler-Rennen

- Keine neuen Fremdassets. Neue eigene Rennlogik (`multiplayer/raceLogic.ts`) und ein eigenes
  Renn-Overlay; die drei vorhandenen Strecken Altstadt-Gassen, Hafenrunde und Stadtstrecke werden
  im selben Raum gefahren. Die Tabelle `vollgas_players` wurde um `race_id`, `race_route`,
  `race_laps`, `race_time_ms` und `race_finished_at` erweitert (SQL in
  `docs/vollgas-multiplayer-sql.md`, im Projekt ausgeführt). Keine Markennamen, keine neuen
  Kosten.

## Vollgas v1.28 – Polizei pausiert, Rauch am Heck

**Polizei und Rennen** (`sim/police.ts`, `game/engine.ts`): Während eines Meisterschafts- oder
Auftragsrennens ruht die Polizei vollständig. Streifen und Verfolger werden auf `idle` gesetzt und
versteckt, Spikes, Hubschrauber, Sichtungen und Sirene ausgeschaltet; Fahndungsstufe und Heat bleiben
erhalten. Die Engine überspringt Polizeikontakte und Straßensperren, solange das Rennen läuft. Nach
dem Rennen schickt `clearRace` die Autos per `sendToPatrol` zurück, die Reserve-Verfolgung wird bei
Bedarf neu angefordert. Test in `police.test.ts`.

**Rauch bei 0 % Zustand** (`emitDamageSmoke`): weniger und kürzere Partikel, dichter am Heck
(`wheelBase*0.32 + 0.1`), kleinere Größe, kürzere Lebensdauer und geringere Deckkraft (max. 0,38).
Die Straße bleibt in der Cockpit-Ansicht sichtbar.

**Geprüft, nicht geändert:** Berg-Startpose (-342,6, -168,4), 174,1 m Abstand zur Brückenkopf-Kreuzung,
Startaufstellung s = -3/-8,4 m, Wende am Brückenkopf mit 6,5 m/s und 24 m freiem Radius.

**Browser-Nachweise:** Polizei-Suspend bei Fahndungsstufe 4 (im Rennen 0 Autos/Sperren/Spikes,
Zustand 100 %, danach wieder 11 Autos/1 Sperre/1 Spike); Stadt-Liga komplett gewonnen (30 P,
Stadt-Meister, +8.000 €, Reload hält Stand); Berg-Liga komplett gefahren (R1 3. Platz, R2/R3 Siege,
25 P, Berg-Meister, +20.000 €, Reload hält Stand, keine Doppelauszahlung); echter Touch-Test per
CDP-Finger bei 390 und 360 px (Gas, Lenken, Auftrags-Menü und Meisterschafts-Kachel, kein Überlauf);
Qualm-Screenshots 0 %/40 % aus Cockpit und Verfolger; Schauraum-Sperre „Blitz 1200“ mit
„Ab 40 Sternen – du hast 33“. Details und Screenshots in `docs/vollgas-v128-handoff.md`.

## Vollgas v1.27 – Meisterschaften

**Drei Ligen** (`sim/championship.ts`, Kacheln im Auftrags-Menü): Stadt-Liga (3 Rennen Stadtstrecke,
0 ★, 8.000 €), Hafen-Liga (3 Rennen Hafenrunde, ab 8 ★, 12.000 €), Berg-Liga (3 Rennen Passstrasse, ab
24 ★, 20.000 €). Jede Liga hat einen eigenen Meistertitel (Stadt-/Hafen-/Berg-Meister) und drei feste
KI-Fahrer. Freischaltung über den bestehenden Sternestand mit klarem Text „Ab X Sternen – du hast Y“.

**Punktewertung:** 1. Platz 10, 2. Platz 7, 3. Platz 5, 4. Platz 3, danach 1. Die Tabelle im Menü
und im Ergebnis-Overlay zeigt alle vier Fahrer mit Gesamtpunkten und Punkten je Rennen. Es zählt nur
das nächste offene Rennen (kein Überspringen); Titel und Preisgeld gibt es erst nach dem dritten
Rennen und nur bei Meisterplatz. `RaceSession` liefert dafür die Zielreihenfolge `order`.

**Abschluss:** Overlay nach jedem Ligen-Rennen (`vollgas-championship-result`) mit Platz, Punkten,
Zeit und Tabelle; nach dem dritten Rennen bei Meisterplatz Pokal-Icon, „Meistertitel“, Titelname und
„Meisterprämie“ (8.000 / 12.000 / 20.000 €). Eintrag in der Bestenliste im eigenen Abschnitt
„Meisterschaften“. Einzelne Ligen-Rennen zahlen kein Preisgeld.

**Speicherung:** eigener Key `fmplays_vollgas_championship_v1` (`{v:1,leagues:{...}}`) mit gefahrenen
Rennen, Platz/Punkten/Zeit/Reihenfolge, Titel und ausgezahlter Prämie; Parser ignoriert kaputte
Einträge und erkennt Titel nur bei drei Rennen und Meisterplatz an. Version v1.27 in Titel,
Ladebildschirm, HUD, Menü und Einstellungen.

**Browser (Playwright, Dev-Server, echte Klicks/Tastatur, `?devfast=1`, kein Autopilot):** Testprofil
Gipfel GT (Motor 2/Reifen 1/Fahrwerk 1), 12 ★, 5.000 €. Bei 0 ★: Hafen „Ab 8 Sternen – du hast 0“, Berg
„Ab 24 Sternen – du hast 0“; bei 12 ★: Hafen offen, Berg „Ab 24 Sternen – du hast 12“, nur Rennen 1
gestartet, Rennen 2/3 „Zuerst Rennen 1/2 fahren“. Hafen-Liga mit echtem `KeyW`/`KeyS`/`KeyA`/`KeyD`
(Wegpunktregler): Rennen 1 **2. Platz, 54,66 s, +7 P**; Rennen 2 **1. Platz, 56,90 s, +10 P**;
Rennen 3 **1. Platz, 77,98 s, +10 P** → Overlay „Meistertitel / Hafen-Meister“, **+12.000 €**, Tabelle
Du 27 · Kessler 22 · Demir 17 · Falk 9; `localStorage` `title:true, bonusPaid:true`, Geld 5.000 →
**15.100 €**. Reload erhält alle drei Rennen, Punkte, Titel und Prämie; Bestenliste zeigt
„1 Meistertitel“ mit Hafen-Eintrag. „Weiter zu Rennen 2“ startete in einem früheren Lauf per Klick das
nächste Rennen. Handy per Viewport-Resize: **390×844** Menü/Bestenliste `390/390` ohne Überlauf;
**360×780** `360/360`, Karte 287 px, Bestenliste 269 px, kein Überlauf.

Screenshots (selbst angesehen): `vollgas-v127-locked.png`, `vollgas-v127-race2-result.png`,
`vollgas-v127-champion.png`, `vollgas-v127-menu-champion.png`, `vollgas-v127-bestenliste.png`,
`vollgas-v127-mobile-390.png`, `vollgas-v127-mobile-360.png`, `vollgas-v127-live.png`,
`vollgas-v127-live-menu.png`. Handoff: `docs/vollgas-v127-handoff.md`. Live geprüft (01.01.2027,
Commit `4c488a3`): `assets/main-oHFdRi9D.js` (337.440 Bytes) → `assets/VollgasPage-DOYQ8_0e.js`
(HTTP 200, 678.306 Bytes, `v1.27` 2×, `v1.26` 0×, `__vollgasDebug` 0×, Key 1×); Titel „Vollgas v1.27 –
FMPlays“, HUD `vollgas-version` = „v1.27“, live Menü mit Stadt-Start und Sperrtexten „Ab 8 Sternen –
du hast 0“ / „Ab 24 Sternen – du hast 0“, kein Debug-Hook.

**Offen / Hinweise:** Stadt-Liga und Berg-Liga sind implementiert und per Unit-Test geprüft, aber
nicht im Browser gefahren; „Liga beendet, nicht Meister“ (kein Titel/Preisgeld) nur Unit-Test.
Polizeipatrouillen kreuzen die Hafenrunde und verursachten in Testläufen Schaden (39 % bei 63,6 km/h);
Testprofil zwischen den Rennen neu geladen (Schaden/Polizeiposition frisch), Meisterschaftsstand
blieb. Kein Touch-Test; v1.24-Punkte nicht angefasst. Punkte/Preisgeld: 10/7/5/3/1, Prämien 8.000 /
12.000 / 20.000 €.

## Vollgas v1.26 – Schäden, Reparatur und Motorstottern

**Schadensmodell:** `sim/damage.ts` hält je Fahrzeug einen Zustand von 100 bis 0 % in `localStorage`
(`fmplays_vollgas_damage_v1`, pro Fahrzeug, kaputte/fremde Einträge werden ignoriert). Wandaufprall,
Kontakt mit Verkehrs- und Polizeiautos sowie harte Landungen ziehen je nach Aufprallgeschwindigkeit
Zustand ab; unter 15 km/h gibt es keinen Schaden. Faktoren: Wand 0,9, Polizei 0,8, Landung 0,85,
Verkehr 0,7 (Schaden = gerundet `(km/h − 15) × Faktor`).

**Folgen nach Schwellen:** ab 80 % nichts; unter 80 % Leistung 0,88 / Lenkung 0,9 / Vmax 0,95;
unter 50 % Leistung 0,62 / Lenkung 0,62 / Vmax 0,62; unter 25 % zusätzlich starker Qualm am Heck
(Dichte steigt bis 2,0 bei 0 %); unter 10 % stottert der Motor bei über 55 % Gas und geht nach 0,7 s aus
(Gas 0, Auto rollt aus, kein Reset, startet nach 0,35 s mit Gas unter 25 % wieder). Die Werte wirken
über `applyDamageToSpec` direkt in `spec.maxSpeed`, `torquePeak`, `accel`, `steerMax` und `ps`.

**HUD, Garage, Werkstatt:** Zustandsbalken im HUD neben dem Tank (grün ab 80 %, gelb ab 50 %, rot
darunter, Prozentwert, Hinweis „Qualm“, „Stottert“ oder „Motor aus“). Garage-Panel und Menü zeigen den
Zustand je Auto („Zustand: 56 %“). Die Werkstatt repariert für **40 € pro fehlendem Prozentpunkt**
(0 % = 4.000 €); ohne genug Geld gibt es eine Meldung mit Fehlbetrag und keinen Abzug. Nach der
Reparatur: 100 %, Qualm aus, volle Fahrwerte, Speichereintrag gelöscht. Version v1.26 in Titel,
Ladebildschirm, HUD, Menü und Einstellungen.

**Gemessen (Gipfel GT mit Motor 2, Reifen 1, Fahrwerk 1; Unit-Test):** 0–100 km/h **3,67 s** bei 100 %,
**3,92 s** bei 79–50 % (leicht), **5,00 s** bei 49–38 % (stark), **6,52 s** bei 24–10 %, **11,18 s** bei
9–0 %; Höchsttempo **288,1 → 273,7 → 178,6 → 144,1 → 115,3 km/h**. Schaden: 30 km/h Wand = 14 %,
50 km/h Wand = 32 %, 100 km/h Wand = 77 %; 50 km/h Verkehr = 25 %, Polizei = 28 %, Landung = 30 %.

**Browser (Playwright, Dev-Server, echte Tastatur/Klicks):**
- Kontakt mit Verkehrsauto: **48,2 km/h → 23 % Schaden** (100 → 77 %), HUD 77 %, gelb.
- Echter Wandcrash mit `KeyW` (Start `?spawn=-64,187,0`): letzter Wandaufprall **28,6 km/h → 12 %**
  (bzw. 18,9 km/h → 4 %); ein Lauf aus 100 % endete bei **56 %**, ein weiterer bei **38 %**.
- Leistungsbremse im Browser gemessen: 0–100 km/h **3,7 s bei 100 %** gegen **4,9 s bei 38 %**
  (gleiche Methode, echte `KeyW`-Fahrt); Debug-Höchsttempo **288,1 → 178,6 km/h**.
- Qualm bei 0 %: dichte dunkle Partikelwolke am Heck (`damage-smoke`, 160 Partikel), HUD rot „0 %“,
  Label „Qualm“; Screenshot `vollgas-v126-smoke.png`.
- Motorstottern bei 0 %: mit gehaltenem `KeyW` erst `stuttering`, dann `stalled` („Motor aus“) bei
  **16,1 km/h**; eine Sekunde später weiter `stalled`, **15,4 km/h**, Auto von z 2,5 auf 7,2 gerollt;
  nach Loslassen des Gases wieder `stalled=false`.
- Reparatur per echtem Klick bei **0 %**: Preis **4.000 €**, Guthaben **4.545 → 545 €**, Zustand 100 %,
  Qualm 0, Höchsttempo wieder 288,1 km/h, Speicher `{"v":1,"cars":{}}`.
- Kein Kauf ohne Geld: bei **56 %** (Preis **1.760 €**) und 545 € Guthaben → Meldung „Nicht genug Geld.
  Es fehlen 1.215 € für die Reparatur.“, Zustand 56 % und 545 € unverändert.
- Garage: Gipfel GT „Zustand: 56 %“ (rot markiert), andere Autos 100 %; Wechsel auf Keks E → 100 %,
  zurück auf Gipfel GT → 56 %, Zustand bleibt nach Reload erhalten.
- Handygrößen per Viewport-Resize (kein Touch-Test): **390×844** `scrollWidth 390/390`, Werkstatt
  `375/375`, Knopf 42–333 innerhalb; **360×780** `360/360`, Werkstatt `345/345`, Knopf 42–303;
  Zustandsbalken 29–221 px, kein Überlauf, gelb bei 56 %.

Screenshots (selbst angesehen): `vollgas-v126-smoke.png`, `vollgas-v126-werkstatt-repair.png`,
`vollgas-v126-werkstatt-repaired.png`, `vollgas-v126-werkstatt-nomoney.png`,
`vollgas-v126-garage.png`, `vollgas-v126-mobile-390.png`, `vollgas-v126-mobile-360.png`,
`vollgas-v126-mobile-390-werkstatt.png`, `vollgas-v126-mobile-360-werkstatt.png`,
`vollgas-v126-live.png`. Handoff: `docs/vollgas-v126-handoff.md`. Live geprüft (01.01.2027, Commit
`c7d93aa`): `assets/main-uTeL9sf5.js` (336.952 Bytes) → `assets/VollgasPage-BAK3cT2b.js` (HTTP 200,
657.740 Bytes, `v1.26` 2×, `v1.25` 0×, `__vollgasDebug` 0×); Titel „Vollgas v1.26 – FMPlays“, HUD
`vollgas-version` = „v1.26“, Zustandsbalken 100 % grün, kein Debug-Hook.

**Offen / Hinweise:** Polizeikontakt und harte Landungen sind als Schadensereignisse verdrahtet und per
Unit-Test (Faktoren/Schwelle) abgedeckt, aber nicht separat im Browser ausgelöst. Dellen/Kratzer am Auto
wurden nicht gebaut (optional). Handy nur per Viewport-Resize geprüft, kein Touch-Test in v1.26; ein
frischer Mobile-Kontext lief beim Laden in den Timeout. Bei 0 % ist die Qualmwolke sehr dicht.

## Vollgas v1.25 – Werkstatt-Gebäude und echtes Tuning

**Werkstatt-Kurvenwerk:** Eigene Halle westlich vom Autohaus an der Nordgeraden (x 6, z 199) mit Rolltor,
Fascia, großem Dachschild „WERKSTATT“, Hebebühne samt Auto, Reifenstapeln, Ölfässern, klarer Zufahrt mit
Pfeil, Parklinien und Warnschwelle. Die Halle, die Bühne und die Reifenstapel haben feste Kollisionen;
der Hof bleibt frei. Auf der Karte trägt die Werkstatt ein eigenes Symbol und das Label „WERKSTATT“.

**Panel und Physik:** Das Panel öffnet per E in Rolltor-Nähe oder über den HUD-Knopf (auch am Handy).
Motor (3 Stufen: exakt +8 / +16 / +25 % auf Höchsttempo, Beschleunigung, Drehmoment, PS und
Drehzahlgrenze), Reifen (3 Stufen: mehr Grip, kürzerer Bremsweg), Fahrwerk (3 Stufen: mehr Dämpfung und
Anti-Roll, stabileres Heck bei hohem Tempo) und Lack (8 Farben) kosten echtes Geld, ziehen nur bei Erfolg
ab und bleiben pro Fahrzeug in `localStorage` (`fmplays_vollgas_tuning_v1`). Alte Stände mit Getriebe und
Bremsen werden sicher auf Motor und Reifen migriert. Der Werkstatt-Zustand steht im Garage-Panel der HUD
und im Menü.

**Gemessen (Gipfel GT, echte Physik-Simulation):**
- Unit-Test: Motor 3 → 0–100 km/h **4,40 → 3,60 s**, Höchsttempo +25 %; Reifen 3 → Bremsweg
  **36,9 → 27,9 m**; Fahrwerk 3 → Wanken **5,03° → 4,02°**, Heck **113 → 97°/s**.
- Browser (Playwright, echte Tastatur/Klicks, Dev-Server): Anfahrt mit `KeyW` bis z 191,9 am Collider
  (kein Durchfahren), `KeyE` öffnet/schließt das Panel. Käufe: Motor 1 **−2.500 €** (14.945 € Rest,
  150→162 PS, 4,40→4,07 s, 248→268 km/h), Reifen 1 **−1.800 €** (13.145 €, Bremsweg 37,0→32,2 m),
  Fahrwerk 1 **−2.000 €** (11.145 €, Wanken 5,0→4,7°, Heck 113→107°/s), Lack Rubinrot **−1.200 €**
  (9.945 €, `0xB3261E`, sofort rot am Auto), Motor 2 **−5.000 €** (4.945 €, 174 PS, 3,67 s, 288 km/h).
  Klick auf Motor 3 (9.000 €) bei 4.945 €: „Nicht genug Geld. Es fehlen 4.055 € für Motor Stufe 3.“,
  Geld und Stufe bleiben unverändert.
- Nach Reload bleibt der Stand erhalten; Wechsel auf Sturm 900 zeigt „Serie“, zurück auf Gipfel GT
  wieder „Motor 2/3 · Reifen 1/3 · Fahrwerk 1/3 · Lack Rubinrot“.
- Handy (CDP emuliert, kein physisches Gerät): **390×844** `scrollWidth 390`, Panel 375/375, kein Knopf
  außerhalb, Werkstatt-Knopf ohne Überlappung mit Touch-Tasten/Minimap; **360×780** `scrollWidth 360`,
  Panel 360/360, Knopf ohne Überlappung; je 6 Touch-Tasten sichtbar.

Screenshots (selbst angesehen): `vollgas-v125-werkstatt-auffahrt.png`, `vollgas-v125-werkstatt-nah.png`,
`vollgas-v125-werkstatt-panel-vorher.png`, `vollgas-v125-werkstatt-panel.png`,
`vollgas-v125-rally-rubin.png`, `vollgas-v125-garage-zustand.png`, `vollgas-v125-minimap.png`,
`vollgas-v125-handy-390x844.png`, `vollgas-v125-handy-panel-390x844.png`,
`vollgas-v125-handy-360x780.png`, `vollgas-v125-handy-panel-360x780.png`, `vollgas-v125-live.png`.
Kurzer Handoff: `docs/vollgas-v125-handoff.md`. Live geprüft: `assets/main-DdNYXDUw.js` →
`assets/VollgasPage-D70EZdRy.js` (646.643 Bytes), Titel und HUD v1.25.

**Offen / Hinweise:** Die Browser-Wirkung kommt aus denselben Physik-Simulationsfunktionen, die das Panel
nutzt; es gab keine echte Stoppuhr-Messung auf der Strecke. Fahrwerk wirkt bei Motorrädern auf die
Hochtempo-Stabilität, nicht auf die Schräglage. Handy nur CDP-emuliert; Software-WebGL im Preview.

## Vollgas v1.24 – Ruf, Sterne-Freischaltung, Tages-Challenge und Bestenliste

**Sterne und Ruf:** Die Gesamtzahl kommt aus der besten Wertung je Auftrag (`totalStars`, alle 21 Aufträge).
Daraus entsteht ein Ruf-Level mit vier Stufen: Anfänger (0 ★), Kurvenjäger (8 ★), Passfahrer (24 ★) und
Vollgas-Legende (48 ★). Das Auftrags-Menü zeigt Name, Sterne und eine Fortschrittsleiste bis zur nächsten
Stufe. Das Level hängt nur an echten Sternen aus Bestwerten; Geld, Käufe oder Challenges ändern es nicht.

**Autos per Sternen freischalten:** Die sieben teuersten Fahrzeuge brauchen zusätzlich zum Preis Sterne:
12 ★ für Sturm 900, Pfeil GT, Brocken 4x4 und Hochsitz S; 24 ★ für Marschall XL und Vulkan GT; 40 ★ für
Blitz 1200. Gesperrte Autos bleiben in Liste und Schauraum sichtbar mit klarem Text („Ab 12 Sternen – du hast
7“). `buyVehicle` prüft Geld und Sterne; alte Garagen und bereits gekaufte Autos bleiben unverändert.

**Tages-Challenge mit Serie:** Pro Kalendertag genau eine Challenge, deterministisch aus vier gewählt:
Passkurier unter 90 s, drei saubere Landungen, Rennen ohne Wandkontakt, Schanzensprung sauber. Erledigt
gibt Bonusgeld (450–700 €), die Serie zählt hoch und reißt nach einem Tag Pause um. Alles liegt in
`localStorage` (`fmplays_vollgas_challenge_v1`), kein Server. Saubere Landungen meldet der Engine-Callback,
die Wandkorrekturen der Rennen stehen im Ergebnis-Payload.

**Bestenliste:** Eigene Ansicht im Auftrags-Menü mit allen 21 Aufträgen, Bestwert (Zeit, Punkte, Weite,
bester Platz), Sternen und aktuellem Bestplatz. Sortierbar nach Sterne, Zeit, Punkte und Name, scrollbar,
am Handy ohne horizontalen Überlauf.

Im Browser geprüft (Playwright, echter Dev-Server, Tastatur-Injektion, kein DEV-Erfolgs-Hook):
- **Sterne zählen hoch:** Testbasis 35 ★ (ein gespeicherter 3★-Bestwert von Schanzensprung auf 2★ gesenkt),
  dann Schanzensprung real gefahren: **60,6 m, 3 ★, 7,87 s**, HUD 35 → **36 ★**, +1.500 €.
- **Challenge und Serie:** heutige Challenge „Schanzensprung sauber“ mit Test-Serie 4 Tage
  (`lastDoneDate` 31.12.2026) → nach derselben Fahrt **Erledigt**, **+450 €** Bonus (Geld 37.645 →
  **39.595 €**), Serie **4 → 5 Tage**, `localStorage` `{lastDoneDate:"2027-01-01",streak:5}`. Der Toast nennt
  „Challenge +450 €“. Die anderen drei Challenge-Arten (Passkurier < 90 s, drei saubere Landungen, Rennen
  ohne Wandkontakt) und das Reißen nach einem Tag Pause sind per Unit-Test abgedeckt.
- **Händler gesperrt:** Blitz 1200 zeigt in Karte und Detail **„Ab 40 Sternen – du hast 36“**, Kaufknopf
  deaktiviert; zusätzlich fehlen 20.405 €.
- **Kauf mit genug Sternen:** Sturm 900 (ab 12 ★) mit 36 ★ für 22.000 € gekauft, Geld 39.595 → **17.595 €**,
  Garage `[rally, keks, summ, pfeil, sturm]` – alte Autos erhalten, Toast „Gekauft: Sturm 900“.
- **Bestenliste:** 21 Zeilen, Sortierung geprüft; **390×844:** `innerWidth/scrollWidth 390/390`, Liste
  330/330, 0 überlaufende Elemente; **360×780:** 360/360, Liste 300/300, 0 Überläufe; Auftrags-Menü bei
  360×780 ebenfalls 360/360 ohne Überlauf. Handy nur per CDP emuliert, kein physisches Gerät.

Screenshots (selbst angesehen): `vollgas-v124-ruf-challenge.png` (Ruf Passfahrer 35 ★, Challenge offen),
`vollgas-v124-challenge-erfolg.png` (Schanzensprung 60,6 m, 3 ★, HUD v1.24), `vollgas-v124-challenge-serie.png`
(Ruf 36 ★, Challenge erledigt +450 €, Serie 5 Tage), `vollgas-v124-handel-gesperrt.png` (Blitz gesperrt),
`vollgas-v124-kauf.png` (Sturm gekauft), `vollgas-v124-bestenliste.png`,
`vollgas-v124-handy-390.png`, `vollgas-v124-handy-360.png`, `vollgas-v124-handy-menu.png`.
Kurzer Handoff: `docs/vollgas-v124-handoff.md`.

**Offen / Hinweise:** Die Challenge-Arten „drei saubere Landungen“ und „Rennen ohne Wandkontakt“ wurden nicht
im Browser, sondern nur per Unit-Test geprüft (heutige Challenge war Schanzensprung). Die Sternsperre im
begehbaren Schauraum ist eingebaut, im Browser aber über Autohaus-Liste und Detail geprüft. Handy nur
emuliert; Software-WebGL im Preview.

## Vollgas v1.23 – Stuntpark flüssig, Passkurier durchgefahren, echte Touch-Fahrt

Stuntpark-Optik entschlackt: Alle statischen Boxen (Fläche, Schanzen, Landerampen, Container, Masten, Tribüne)
werden je Material in einem `InstancedMesh` gesammelt, alle Textschilder stecken in einer gemeinsamen
Atlas-Textur mit einem einzigen Mesh. Flutlicht hat ein Nah-LOD (vier Masten mit Lampen und Bodenglow) und
ein Fern-LOD (ein einfaches Instanzmodell); die Tribüne hat ein Nah-LOD (vier Stufen) und ein Fern-LOD (ein
flacher Block). Reifenstapel und Zuschauerbänder sind nur im Nahbereich sichtbar, Schatten nur im Umkreis
von 120 m um den Park. Die Parkfläche, Schanzen, Markierungen und Schilder bleiben unverändert sichtbar.

Gemessen im Cloud-Browser bei 1280×720 (Software-WebGL), stabiler Vergleich sind Draw Calls und Dreiecke:
- Park-Mitte (`spawn=270,-52,1.5708`): **330 → 217 Draw Calls**, **320.606 → 320.452 Dreiecke**.
- Container-Blick mit Stadtkulisse (`spawn=392,-34,-1.5708`): **460 → 339 Draw Calls**, **415.290 → 414.974 Dreiecke**.
- Stadt-Vergleich (`spawn=-327,4,0`): 243 Draw Calls / 433.579 Dreiecke. Park-Mitte liegt damit unter der
  Stadt, der Container-Blick enthält zusätzlich die Stadtkulisse und bleibt über dem Stadtwert, ist aber
  121 Draw Calls leichter als vorher; der Park selbst braucht nur noch rund 19 Draw Calls plus 6 Schattenläufe.
- FPS im Preview schwanken je Lauf und Blick stark (3–70 fps); auf echter GPU nicht gemessen.

**Passkurier** auf der Bergstrecke im Browser zu Ende gefahren (Tastatur-Injektion mit Wegpunkt-Regler,
kein DEV-Erfolgs-Hook): 4/4 Lieferpunkte in **81,0 s**, **2 ★**, Restzeit 79,0 s, **+395 €**, neuer Rekord
in localStorage. Overlay „KURIER · GESCHAFFT / Passkurier / Alle Lieferpunkte erreicht in 81,0 s“, Sterne,
Zeit, Restzeit und Belohnung; „Nochmal versuchen“ ohne Reload startet den Auftrag neu (Zeit 159,4 s, 0/4,
Spieler am Start). Fehlschlag real per Zeitablauf: „KURIER · NICHT GESCHAFFT / Passkurier / Zeit abgelaufen /
160,0 s / Restzeit 0,00 s / 0 €“, Bestwert bleibt erhalten.

**Echte Touch-Fahrt** im Stuntpark per CDP-Touch-Events (`Input.dispatchTouchEvent`, `maxTouchPoints=5`),
kein Tastatur-Regler in diesen Läufen:
- **390×844:** Gas per Touch → 12,2 m/s; Gas + Links gleichzeitig (Multitouch) → yaw 1,57 → 1,74;
  Schanzensprung nur mit Touch-Gas → Flughöhe max. 9,33 m, **60,6 m, 3 ★, +1.500 €**, Overlay 390×844,
  `innerWidth/scrollWidth = 390/390`. Touch-Tasten: Gas 298–378 × 751–831, Links 12–76 × 746–810.
- **360×780:** Gas per Touch → 10,55 m/s; Links per Touch beim Rollen → yaw 1,57 → 1,92;
  Schanzensprung nur mit Touch-Gas → Flughöhe max. 9,35 m, **60,6 m, 3 ★, +1.500 €**, Overlay 360×780,
  `innerWidth/scrollWidth = 360/360`. Touch-Tasten: Gas 268–348 × 687–767, Links 12–76 × 682–746,
  Handbremse 235–348 × 635–679; alles im Viewport, kein Überlauf.

Screenshots (selbst angesehen): `vollgas-v123-stuntpark.png` (Park mit HUD v1.23, 217 Calls / 320k Tris),
`vollgas-v123-passkurier-erfolg.png` (Passkurier-Erfolg 81,0 s, 2 ★, +395 €, HUD v1.23),
`vollgas-v123-touch-390.png` und `vollgas-v123-touch-360.png` (Erfolgs-Overlay, HUD v1.23, Touch-Tasten).
Kurzer Handoff: `docs/vollgas-v123-handoff.md`.

## Vollgas v1.22 – Stuntpark mit drei Schanzen und drei Stunt-Aufträgen

Neuer Stuntpark östlich der Stadt (Fläche x 258–482, z −130–10, Zufahrt von der Stadt, Kartenlabel **STUNT**):
Asphalt- und Betonfläche mit Streifenmarkierung, Startlinien, Warnschraffur, Warnschildern, Flutlichtmaste,
Reifenstapeln, Zuschauerbanden, Tribünenstufen und großen Schildern („STUNT PARK“, „ACHTUNG“, „LANDEZONE“,
„ACHTUNG CONTAINER“). Drei große Schanzen in verschiedenen Größen: klein ~1,5 m, mittel ~3 m, groß ~5 m;
die mittlere Schanze (Luftshow) hat zwei Landerampen, die große Schanze führt über einen Containerstapel
aus zwei Containern (5,18 m). Palette dunkelgrün/elfenbein/gold, kein Neon.

Echte Flugphase in `sim/stuntpark.ts` und `game/engine.ts`: Absprung am Schanzenende, Wurfparabel mit
Luftwiderstand (`AIR_DRAG 0,0022`, Schwere 9,81), leichte Luftausrichtung und Schräglage aus der Lenkung.
Die Landung hängt von Aufsetzwinkel, Tempo und Schräglage ab (`classifyLanding`): saubere Landung gibt
Bonus, schiefe oder zu harte Landung setzt sichtbare Schräglage (`landingSkew`), Funken und Tempo-Verlust.
Containerberührung wird erkannt und setzt das Auto sicher vor dem Stapel ab; kein Durchfallen durch den
Boden, kein Steckenbleiben auf der Schanze. Container als Collider in `world.ts` integriert.

Drei Stunt-Aufträge im Auftragsmenü, jeder mit HUD, Ergebnis-Overlay, Sternen, Geld und Bestwert in
localStorage sowie Neustart ohne Reload: **Schanzensprung** (Weite über die große Schanze, Bronze 22 /
Silber 32 / Gold 40 m, 1.500 €, 50 s), **Luftshow** (3 saubere Sprünge mit je mindestens 1,0 s Flugzeit,
Punkte = Flugzeit × Combo, Bronze 55 / Silber 72 / Gold 90, 1.700 €, 100 s) und **Container-Rampe**
(Container ohne Berührung überqueren, sonst Fehlschlag, Bronze 22 / Silber 32 / Gold 40 m, 1.700 €, 45 s).
Dazu kommt der leichte Berg-Kurierauftrag **Passkurier** (4 Lieferpunkte auf der Passstrasse, 800 €,
160 s, Start nahe Berganfang). Die alte Schanze an der Stadtrunde bleibt erhalten. Karte zeigt den Park
mit Schanzenstrichen und Label STUNT.

Gefahren im Browser mit Tastatur-Injektion (echte KeyboardEvents, kein DEV-Erfolgs-Hook; Hilfsregler:
Timer liest Debug-Telemetrie und steuert Gas/Bremse/Lenkung, Render während der Fahrt aus, für Screenshots
kurz an; für Luftshow ein Spurregler über Wendepunkte auf der Parkfläche):
- **Schanzensprung:** Erfolg **60,6 m**, 3 ★, **+1.500 €**, neuer Rekord (7,10 s); Bestwert bleibt erhalten.
- **Schanzensprung (Fehlschlag):** in der Luft nach links gelenkt → Overlay „Schief gelandet“, 0 €,
  Bestwert unverändert; das Auto steht sichtbar schräg.
- **Container-Rampe:** Erfolg „Container überquert · 60,6 m“, 3 ★, **+1.700 €**, neuer Rekord (7,32 s).
- **Container-Rampe (Fehlschlag):** mit 16,3 m/s Absprungtempo an den Stapel → „Container berührt“,
  19,6 m, 0 €, Bestwert unverändert; Auto sicher vor dem Stapel abgesetzt.
- **Luftshow:** Erfolg **3 saubere Sprünge · 99 Punkte**, 3 ★, **+3.400 €**, neuer Rekord (96,4 s);
  Fehlschlag „Zeit abgelaufen“ bei 0 Punkten und 0 €; „Nochmal versuchen“ ohne Reload geprüft.
- **Passkurier:** im Auftragsmenü vorhanden (21 Aufträge), Start über „Sofort starten“ geprüft:
  HUD „KURIER · AUFTRAG / Passkurier / 160 s / 1/4 Lieferpunkte“, Spieler auf der Passstrasse
  (Elevation 1,1 m, Steigung 0,035); im Browser nicht zu Ende gefahren, Logik per Unit-Test abgedeckt.
- **Handy 390×844 (nur emuliert):** `innerWidth 390 / scrollWidth 390`, 21 Aufträge, Erfolgs-Overlay
  passt vollständig (390×844), kein Überlauf.

Screenshots (selbst angesehen): `vollgas-v122-stuntpark.png` (Parkfläche mit Schanzen, Flutlicht, Reifenstapeln),
`vollgas-v122-container.png` (Containerstapel aus zwei Containern mit Schild „ACHTUNG CONTAINER“ und Stadtkulisse),
`vollgas-v122-erfolg.png` (Luftshow-Erfolg 99 Punkte, +3.400 €), `vollgas-v122-fehlschlag.png`
(Schanzensprung „Schief gelandet“, sichtbar schräges Auto), `vollgas-v122-handy.png` (390×844, Erfolgs-Overlay).
Hinweis Software-Renderer im Cloud-Preview: im Stuntpark etwa 6–20 fps je nach Blick (Debug-Anzeige),
Simulation lief für die Fahrten mit Render aus in Echtzeit.

## Vollgas v1.21 – Bergstrecke mit Serpentinen, Tunnel und Bergrennen „Passjagd“

Neue Bergstrecke im Nordwesten: Passstrasse mit **neun Serpentinen (Radius 14 m)**, Höhenprofil 0 → 71 m
→ 0, Steigung/Gefälle bis **+13,0 % / −13,6 %**, **Tunnel (120 m, warme Lampen und Lichtsäume)**, zwei
Aussichtspunkten mit Parkbucht, Holzzaun, Bank und Schild, Felswänden, Serpentinen-Geländern, Leitpfosten,
Schneestangen, Felsbrocken, Bergwiese und instanziiertem Nadelwald. Höhenprofil wirkt in der Physik
(`StepOptions.grade`, Hangabtrieb bergauf/bergab inkl. Bremsweg), Kollision für Felswand, Geländer und
Tunnelwände (`bergBlocked`, Korridor 5,35 m), Anschluss an die Landstrasse am Nordwest-Bogen. HUD-Karte
zeigt Bergfläche, Route, Tunnel, Aussichtspunkte und **BERG**. Neues Rennen **Passjagd** (Passstrasse,
1 Runde, 2.500 €, Startaufstellung, Countdown 3-2-1, Bestzeit/bester Platz in localStorage, Neustart ohne
Reload) mit drei mittleren KI-Gegnern (10,8/10,3/9,8 m/s, in Kehren rund 6–7 m/s). Eigene Namen, Palette
Grünschwarz/Elfenbein/Gold, keine Marken. Screenshots: `vollgas-v121-passjagd.png` (Ergebnis 1. Platz,
173,5 s, +2.500 €), `vollgas-v121-berg.png` (Startaufstellung Passstrasse), `vollgas-v121-handy-390.png`
(390×844 emuliert), `_minimap.png` nur zur Prüfung (nicht Teil der Abgabe).

Gefahren mit Tastatur-Injektion (echte KeyboardEvents, kein Erfolgs-Hook, kein DEV-Autopilot; Hilfsregler:
Timer liest Debug-Telemetrie und steuert Gas/Bremse/Lenkung über echte Tasten, Render während der Fahrt
aus, nur für Screenshots an).

## Vollgas v1.20 – Stadtrennen gestrafft, KI auf Tempo, Fluchtfahrt und Kurierhatz

Das Stadtrennen ist jetzt **eine Runde** und startet 280 m vor der Startlinie (`raceGrid`-Offset −280),
statt 2 Runden ab Linie. Die mittlere KI fährt wieder **10,0/9,5/9,0 m/s** (vorher 8,8/8,4/8,0),
Accel 5,2/5,0/4,8; die harte KI auf 18,0/17,5/17,0 m/s, die leichte bleibt unverändert. Zwei neue
Aufträge: **Fluchtfahrt** (Polizei auf Stufe 3 bringen, dann in 60 s auf Stufe 0 ohne Bust, 2.000 €,
Bestzeit) und **Kurierhatz** (4 Lieferpunkte in fester Reihenfolge, 100 s Limit, Lohn nach Restzeit,
`courierPayout` = max(150, Lohn·Restzeit/Limit), Tagesauftrag ×2). HUD zeigt Ziel/Zeit/Fahndung bzw.
Lieferpunkte, Ergebnis-Overlay zeigt Erfolg und Fehlschlag mit Auswertung; „Nochmal versuchen“ startet
ohne Reload neu. Eigene Umsetzung, keine fremden Marken oder Dateien.

Gefahren mit Tastatur-Injektion (echte KeyboardEvents, kein Autopilot-Hook, Start über den
Aufträge-Knopf, Lenkhilfe Standard AN, `?devfast=1` ohne Bildrendern):
- Stadtrennen (hart, 1 Runde): **1. Platz**, **91,0 s**, +2.500 €, 0 Wandkorrekturen, max. ~75 km/h;
  Zweiter ~44 m hinter der Ziellinie bei ~18 m/s → **~2,5 s Abstand** (aus Telemetrie geschätzt).
- Hafenrennen (mittel, 3 Runden): **1. Platz**, **73,1 s**, +1.600 €, 0 Wandkorrekturen; Zweiter
  ~25 m zurück bei ~10 m/s → **~2,5 s Abstand**.
- Altstadt (leicht, 2 Runden): **1. Platz**, **66,6 s**, +800 €, 0 Wandkorrekturen; Abstand groß
  (~267 m bzw. ~35 s, KI noch auf Runde 1).
- Kurierhatz: 4/4 Lieferpunkte in **64,6 s**, Restzeit **35,4 s**, 2 ★, **+530 €**, neuer Rekord;
  Erfolgs-Overlay, localStorage-Bestwert und „Nochmal versuchen“ ohne Reload geprüft; Fehlschlag
  real per Zeitablauf: „NICHT GESCHAFFT | Zeit abgelaufen | Zeit 100,0 s | Restzeit 0,00 s | 0 €“.
- Fluchtfahrt: **geschafft in 19,2 s**, 3 ★, **+2.000 €**, neuer Rekord (Polizei 0→3, dann auf 0,
  kein Bust). Fehlschlag-Auswertung real gesehen: „NICHT GESCHAFFT | Erwischt – kein Entkommen |
  Fluchtzeit 12,7 s | 0 €“; Neustart ohne Reload geprüft.

Screenshots: `vollgas-v120-rennen-stadt.png` (Stadt-Ergebnis, HUD v1.20), `vollgas-v120-fluchtfahrt.png`
(Fluchtfahrt-Ergebnis, HUD v1.20), `vollgas-v120-kurierhatz.png` (Kurierhatz-Ergebnis, HUD v1.20),
`vollgas-v120-handy-390.png` (390×844 emuliert, Fluchtfahrt-HUD, HUD v1.20).

## Vollgas v1.19 – Drei Rennen fair gewinnbar, Drift bis Gold, Autobahn mit Spurwechsel

Die Hafenrunde hat eine eigene Rennlinie mit 9 m statt 4,5 m Radius in den 90-Grad-Ecken
(`HAFEN_RACE_LOOP`), Start/Ziel liegt mit Bremsweg auf der Geraden vor der ersten Kurve, und die
Schlussgerade hat Stützpunkte. Die Kurvengeschwindigkeit wird jetzt mit einem an den Punktabstand
angepassten Fenster berechnet (3 m bei dichten Strecken, bis 6 m bei der 10-m-Stadtstrecke), damit
enge Ecken wirklich als eng erkannt werden. Die mittlere KI fährt 8,8/8,4/8,0 m/s statt 10,0/9,5/9,0;
leicht und hart bleiben unverändert. Die Lenkhilfe bremst vor Rennkurven nur noch auf 90 % statt 60 %
der Kurvengeschwindigkeit und plant mit 7,2 statt 5,5 m/s². Die Drift- und Autobahnmechanik blieb
unverändert.

Gefahren mit Tastatur (W/A/S/D, kein Autopilot-Hook, Renn-Start über den Aufträge-Knopf):
- Altstadt 2 Runden, leicht: **1. Platz**, 74,4 s, +800 €, 0 Wandkorrekturen, max. 58,7 km/h.
- Hafen 3 Runden, mittel: **1. Platz**, 83,8 s, +1600 €, 0 Wandkorrekturen (früherer Lauf mit
  denselben Reglern: 2. Platz, 87,6 s), max. 54,6 km/h.
- Stadt 2 Runden, hart: **1. Platz**, 163,6 s, +2500 €, 0 Wandkorrekturen, max. 74,4 km/h.
- Drift auf dem Platz (60 s): **5.122 Punkte, Gold**, Combo 4, durchgehender Handbremskreis mit
  ca. 24 km/h und 35° Querwinkel.
- Autobahn Außenring, eine volle Runde (360,007°): **4.775,2 m**, **141,2 s** (Schnitt 121,7 km/h),
  Radius 763,14–770,81 m (Spurmitten 763,35/766,85/770,35; Fahrbahn 761,6–775,9), **6 geplante
  Spurwechsel** über die Spuren 1→2→1→0→1→2→1 (8 Spurwechsel über die Spurgrenzen inkl. Anfahrt,
  alle Spuren 0/1/2 besucht), **0 Kollisionen, 0 Leitplankenkontakte**, max. 125,7 km/h. Messung mit
  `?devfast=1` (ohne Bildrendern); der Screenshot entstand gerendert mit HUD v1.19 auf der
  Spurmarkierung zwischen zwei Spuren.

Screenshots: `vollgas-v119-rennen-altstadt.png`, `-hafen.png`, `-stadt.png` (jeweils Zielauswertung,
HUD v1.19), `vollgas-v119-drift.png` (Drift-HUD bei 4.413 Punkten, Combo 4, 6,9 s Restzeit, v1.19),
`vollgas-v119-drift-ergebnis.png` (Auftragskarte „Bestpunkte 5.122 | Gold“, v1.19),
`vollgas-v119-autobahn.png` (Autobahn mit Spurwechsel, 39 km/h, v1.19).

## Vollgas v1.18 – Lenkhilfe-Performance und Flucht aus Stufe 5

Die Lenkhilfe tastet Wände nicht mehr mit bis zu 23 Abfragen pro Bild ab, sondern führt höchstens
zwei Kollisionsabfragen pro Bild aus (eine bei Schrittgeschwindigkeit) und speichert die elf
Wandfühler reihum zwischen. Die Abstände und Lenk-/Bremswirkung bleiben dieselben; im
Rückwärtsgang bremst die Wandhilfe nicht mehr, damit man nach einem Aufprall von der Wand
zurücksetzen kann. Für die Flucht
aus Fahndungsstufe 5 ist die Sichtverlust-Zeit kürzer (Stufe 5: 1,2 s statt 4 s), die Wärme sinkt
außer Sicht schneller, bei über 144 km/h reißt der Sichtkontakt der Verfolger schon bei 65 % der
Sichtweite ab, der Hubschrauber-Scheinwerfer ist kleiner und langsamer, und Verfolger sind auf
Stufe 5 mit 28 m/s (Handy 26 m/s) langsamer als 150 km/h. Eigene Umsetzung, keine fremden Marken
oder Dateien.

## Vollgas v1.17 – Sound, Sirene und Gamepad

Eigene Umsetzung ohne fremde Marken und ohne neue Tondateien: Der Wind ist lauter und steigt mit
1,1 statt 1,5 (0,34 statt 0,22 Spitze; bei 120 km/h rund 0,10 statt 0,04). Aufprall hat einen
eigenen kurzen Rumms aus tiefem Ton und gefiltertem Rauschen (vorher gab es dafür keinen Klang).
Die Polizeisirene schwillt mit der Nähe hörbar an und bleibt auch fern hörbar (0,42 Grundwert,
18 % Grundpegel; 3 m ≈ 0,41, 30 m ≈ 0,35, 200 m ≈ 0,10 statt 0,007 bei 214 m) und wird mit
Abstand dumpfer (Tiefpass 850–2.000 Hz). Das Gamepad bedient jetzt auch die Kamera (Zurück/View,
Standardtaste 8, in den Einstellungen änderbar); Gas, Bremse, Lenkung und Handbremse waren schon da.
Keine neuen Features.

## Vollgas v1.16 – Fahrgefühl, Lenkhilfe und Strecken

Eigene Umsetzung ohne fremde Marken: Der Lenkwinkel sinkt mit steigendem Tempo sanft (bei 130 km/h
ist der rechnerische Wendekreis 539 m statt 358 m; bei 30 km/h bleibt er bei 18,6 m, real jetzt
statt rund 34–38 m), und die Reifen greifen schon bei niedrigem Tempo voll. Eine abschaltbare
Lenkhilfe bremst früh vor engen Kurven, lenkt leicht von Wänden weg und hält den Wagen auf der
Rennstrecke; sie greift bei Tastatur, Gamepad und Touch gleich. Altstadt-Rennen: echte 90-Grad-Kurven
mit Radius 10 m statt 4,2 m. Autobahn: Standstreifen 3,8 m statt 2,4 m (auf Spur 0 5,55 m statt
4,15 m bis zur Außenkante), breitere Rampen und Zubringer. Gegner auf leicht sind etwas langsamer
und fahren sauberer. Der Drift-Platz ist von 26 m auf 31 m Radius gewachsen und hat einen weichen
Rand ohne Festkleben; die Drift-Mission mit Bronze 2000 ist mit Tastatur schaffbar (geprüft:
4.431 Punkte, Gold). Keine fremden Marken, keine neuen Features.

## Vollgas v1.15 – Alte Mucken aus v1.7/v1.8 ausgebügelt

Eigene Umsetzung ohne fremde Marken: Im Hafen prüft die Kollision jetzt die ganze Fahrzeuglänge,
so dass kein Wagen mehr halb in einem Container steht. Stadt- und Landschaftsbäume haben in der
Nähe eine echte 3D-Krone mit drei Detailstufen, die mit dem Abstand kleiner und leichter werden.
Der Schauraum zeigt alle 17 Fahrzeuge zum Anklicken mit Name, Preis und Werten, und der
Stunt-Sprung zahlt nach der Landung wieder Punkte, Rekord, Sterne und Geld aus.

## Vollgas v1.14 – Schlankere Tankstellen, echte Reifenplatten, saubere Verfolger

Eigene Umsetzung ohne fremde Marken: Tankstellen und Landschaft mit deutlich weniger Draw-Calls
und Dreiecken (Fahrzeugmodelle werfen keinen doppelten Schatten mehr, Bäume, Sträucher und Schilf
sind schlanker gebaut), Nagelbänder machen Reifen für 4,5 Sekunden platt (weniger Gas, mehr
Rollwiderstand, sofortiger Tempoeinbruch), Straßensperren blockieren zuverlässig und lassen sich
umfahren, Verfolger bleiben an Wänden hängen statt durchzufahren, und die Sirene wird mit
Abstand hörbar leiser. Wer mit genug Tempo und Abstand unterwegs ist, kann Fahndungsstufe 5
abschütteln – der Hubschrauber verschwindet mit sinkender Stufe.

## Vollgas v1.13 – Elektroautos

Eigene Umsetzung ohne fremde Marken: zwei Elektroautos (Keks E und Summ 45) als eigene Klasse
mit einem Gang, sofort vollem Drehmoment, leisem synthetischem Summen per WebAudio,
Rekuperation beim Gaswegnehmen und Bremsen, Akkuanzeige in Prozent, kWh/100 km und Restreichweite
sowie drei Ladestationen (Stadtlader, Raststrom Ost, Dorfstrom) mit eigenem Schild, Laden gegen
Geld über einige Sekunden und Akku-leer-Sperre. Die Modelle stammen aus den vorhandenen
CC0-Beständen unter `public/vollgas/models` (electric-fastback, retro-city-car).

## Vollgas v1.12 – Leute zum Reden (NPC-Dialoge)

Eigene Umsetzung ohne fremde Marken: 13 stehende Leute an Tankstellen, im Dorf, in der Altstadt,
am Hafen, am Autohaus, an der Werkstatt und auf dem Land. Jede Person hat einen eigenen Namen,
eine eigene Art, Tag- und Nacht-Sprüche, zwei Antworten und eine Reaktion. Jedes vierte Gespräch
bringt einen Tipp, 20 bis 50 € Trinkgeld oder einen Hinweis auf eine Tankstelle oder ein Rennen.
Am PC erscheint „E – reden“, am Handy gibt es einen Sprech-Knopf. Figuren wie in v1.9 aus den
gemeinfreien CC0-Modellen (Kenney Mini Characters).

## Vollgas v1.11 – Polizei mit Fahndungsstufen

Eigene Umsetzung ohne fremde Marken: Polizeistreifen in Stadt, auf der Autobahn und im Dorf,
Fahndungsstufen 1–5 mit Verfolgern, Straßensperren, Nagelbändern und Hubschrauber mit
Scheinwerfer, Flucht durch Wegfahren, Strafen und Sirene per WebAudio (ohne Tondatei).
Alle Texturen stammen weiter aus den gemeinfreien CC0-Beständen (Poly Haven) bzw. werden
prozedural erzeugt.

## Vollgas v1.10 – Tank, Tankstellen und Dorf/See

Eigene Umsetzung ohne fremde Marken: Tankbalken mit Reichweite, Verbrauch je Fahrzeug,
fünf Tankstellen mit Dach, Zapfsäulen, Shop und Preisschild, Kilometer-Prämie (100 €/km)
sowie überarbeitetes Dorf (Fassaden, Dächer, Zäune, Höfe) und See (Sandstrand, Schilf,
Steg, Uferweg). Alle Texturen stammen weiter aus den gemeinfreien CC0-Beständen
(Poly Haven: Asphalt, Beton, Sand, Gras, Putz, Dachziegel) bzw. werden prozedural erzeugt.

## Vollgas v1.9 – Autobahn und Landschaft

- Autobahnring, Anschlussstellen, Schilder, Brücken und Autobahn-Verkehr sind eigene prozedurale 3D-Geometrie (keine Fremdmodelle).
- Vegetation, Dorf, Höfe, Felder, See und Berge sind eigene prozedurale Geometrie mit den vorhandenen CC0-Texturen (Poly Haven: Asphalt, Beton, Sand, Gras, Putz, Dachziegel).

## Vollgas v1.8 – Fahrzeugmodelle

Alle Modelle wurden für das Spiel bearbeitet („edited“): Texturen auf höchstens 1024 Pixel
verkleinert und als WebP gespeichert, Geometrie mit Meshopt komprimiert; für Gegner und
Verkehr gibt es je eine Sparstufe mit 512-Pixel-Texturen und rund 25.000 bis 40.000
Dreiecken. Die Namen im Spiel sind erfunden. Die Modelle von vinish.dev sind logo-frei.

### vinish.dev – CC BY 4.0

Quelle: https://vinish.dev/free-3d-models/ · Lizenz: CC BY 4.0

- Executive Sedan, Sport Sedan, Luxury Limousine, Boxy Off-Roader, Luxury SUV,
  Rear-Engine Sports Coupe, Grand Tourer, Muscle Coupe, Hot Hatchback, Retro City Car,
  Electric Fastback, Mid-Engine Supercar, Street Motorcycle, Sport Motorcycle
  – by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0, edited.

### Weitere Modelle – CC BY 4.0

- Fiat Toro – by FreshCanidae1571, über pedrosoandre/carros
  (https://github.com/pedrosoandre/carros), CC BY 4.0, edited.
- Mercedes Vito – by solid3DDD, über Open3DWorld/voitures-france
  (https://github.com/Open3DWorld/voitures-france), CC BY 4.0, edited.

## Weitere Assets

- Straßen-, Putz-, Ziegel-, Dach-, Kopfsteinpflaster- und Geländetexturen: Poly Haven, CC0.
- Himmel (HDRI Tag/Abend): in vorherigen Versionen eingebunden, siehe `docs/vollgas-assets.md`.
- Ton: `public/vollgas/audio/credits.md`.
- Schriften Barlow und Barlow Condensed: SIL Open Font License 1.1, über Google Fonts geladen.
- Drei.js: MIT-Lizenz.

## Vollgas v1.32 – Mehrspieler-Tabellen

- Keine neuen Fremdassets. Die vorhandenen Supabase-Tabellen `vollgas_rooms`/`vollgas_players` (kostenloser Tarif, öffentlicher Publishable Key) werden jetzt wirklich beschrieben und aufgeräumt; SQL für Neuaufsetzen in `docs/vollgas-multiplayer-sql.md`. Keine Markennamen.

## Vollgas v1.31 – Mehrspieler

- Keine neuen Fremdassets. Mehrspieler nutzt die vorhandenen echten Fahrzeugmodelle (geklonte GLB-Szenen) und ein Canvas-Namensschild über dem Auto. Der Live-Abgleich läuft über Supabase Realtime (kostenloser Tarif, öffentlicher Publishable Key); Setup-SQL in `docs/vollgas-multiplayer-sql.md`. Keine Markennamen.

## Vollgas v1.30 – Gangautomatik

- Keine neuen Fremdassets. Geändert wurden nur Schaltpunkte der Gangautomatik in `sim/physics.ts` und die Version; alle Fahrzeugmodelle, Strecken und Assets bleiben wie in v1.29. Keine Markennamen.

## Vollgas v1.29 – Autobahn-Liga

- Keine neuen Fremdassets. Die vierte Meisterschaft „Autobahn-Liga“ nutzt die vorhandene Autobahnring-Geometrie (eigene prozedurale 3D-Geometrie), die vorhandenen Fahrzeugmodelle und die vorhandenen CC0-/CC-BY-4.0-Bestände aus den Abschnitten oben. Alle Namen (Frida Lenz, Oskar Wendt, Nele Hartwig) und Streckennamen sind erfunden; keine Markennamen.

## Verkehrsmodelle (v1.6)

Die Verkehrsautos sind vereinfachte Fassungen derselben Modelle (Kompaktwagen, Kleinwagen, SUV), auf ca. 11.000–15.000 Dreiecke reduziert und ohne Texturen als Farbgruppen exportiert (`*-traffic.glb`).
