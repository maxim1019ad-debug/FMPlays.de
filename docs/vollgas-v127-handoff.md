# Vollgas v1.27 – kurzer Handoff

Stand: 01.01.2027. Version v1.27 in `src/vollgas/shared/constants.ts`, `src/data/games.ts`,
`src/data/games.test.ts`, `CREDITS.md`, `CHAT_HANDOFF.md` und diesem Handoff.

## Was neu ist

- **Drei Meisterschaften** als eigene Kacheln im Auftrags-Menü (`sim/championship.ts`, Abschnitt
  „Meisterschaften“ in `hud/VollgasMissions.tsx`):
  - **Stadt-Liga**: 3 Rennen auf der Stadtstrecke (je 1 Runde, mittel), Schwelle 0 ★, Titel
    „Stadt-Meister“, Preisgeld 8.000 €, KI: Lena Brandt, Tom Hagedorn, Mira Voss.
  - **Hafen-Liga**: 3 Rennen auf der Hafenrunde (2 / 2 / 3 Runden, mittel), Schwelle 8 ★, Titel
    „Hafen-Meister“, Preisgeld 12.000 €, KI: Jens Kessler, Aylin Demir, Rico Falk.
  - **Berg-Liga**: 3 Rennen auf der Passstrasse (je 1 Runde, mittel), Schwelle 24 ★, Titel
    „Berg-Meister“, Preisgeld 20.000 €, KI: Nora Albrecht, Sven Brunner, Milo Tanner.
- **Punktewertung**: 1. Platz 10, 2. Platz 7, 3. Platz 5, 4. Platz 3, danach 1. Tabelle mit allen
  vier Fahrern, Gesamtpunkten und Punkten je Rennen; Spieler heißt „Du“. `RaceResult` liefert dafür
  die Zielreihenfolge `order` (Gegner 0..2, Spieler 3) aus `RaceSession.standings()`.
- **Freischaltung**: `leagueUnlocked`/`leagueLockText`; Sperrtext exakt „Ab X Sternen – du hast Y“
  (Stadt offen, Hafen ab 8 ★, Berg ab 24 ★, bestehender Sternestand aus `totalStars(progress)`).
  Nur das nächste offene Rennen hat einen Startknopf; spätere Rennen zeigen „Zuerst Rennen N fahren“.
- **Ablauf und Abschluss**: `canStartLeagueRace`/`applyLeagueRace` erlauben nur das nächste Rennen
  (kein Überspringen, kein viertes Rennen, kein Doppel-Preisgeld). Nach dem dritten Rennen zeigt das
  Overlay (`vollgas-championship-result` in `hud/VollgasHud.tsx`) Platz, Punkte, Tabelle und bei
  Meisterplatz Pokal-Icon, „Meistertitel“, Titelname und „Meisterprämie +12.000 €“; ohne Meisterplatz
  gibt es keinen Titel und kein Preisgeld. Vor dem dritten Rennen gibt es nie Titel/Prämie, sondern
  „Weiter zu Rennen N“.
- **Bestenliste**: eigener Abschnitt „Meisterschaften“ (`vollgas-best-leagues`,
  `vollgas-best-league-<id>`, `-title`, `-points`) mit Meistertitel und Punkten je Rennen. Die 21
  Aufträge bleiben unverändert.
- **Speicherung**: eigener Key `fmplays_vollgas_championship_v1`, Format
  `{"v":1,"leagues":{"hafen":{"races":[{"place":1,"points":10,"time":51.21,"order":[3,0,1,2]},null,null],
  "title":true,"bonusPaid":true}}}`. Parser prüft Reihenfolge, Lücken, Neuberechnung der Punkte und
  erkennt Titel nur bei drei Rennen und Meisterplatz an.
- **Version v1.27** überall über `VOLLGAS_VERSION` (Titel, Ladebildschirm, HUD, Menü, Einstellungen),
  zusätzlich in `games.ts`-Tagline und `games.test.ts`.

## Punkte- und Preisgeldwerte

| Platz | Punkte |
|---|---|
| 1. | 10 |
| 2. | 7 |
| 3. | 5 |
| 4. | 3 |
| ab 5. | 1 |

Preisgelder nur für den Meistertitel: Stadt **8.000 €**, Hafen **12.000 €**, Berg **20.000 €**.
Einzelne Ligen-Rennen zahlen kein Preisgeld (`reward: 0` im erzeugten Auftrag).

## Browser-Nachweise (Playwright, Dev-Server, echte Klicks und echte Tastatur)

Testprofil (localStorage vor den Läufen gesetzt): Garage `[rally, keks, summ, pfeil, sturm]`,
aktives Auto Gipfel GT mit Motor 2 / Reifen 1 / Fahrwerk 1, 12 ★ aus vier gespeicherten
3★-Bestwerten (`rundkurs`, `rennen-altstadt`, `rennen-hafen`, `rennen-stadt`), Geld 5.000 €.
Fahrten mit externem Tastatur-Regler über Playwright `page.keyboard` (`KeyW`/`KeyS`/`KeyA`/`KeyD`,
Wegpunkt-/Kurvenregler aus `__vollgasDebug`-Telemetrie, `?devfast=1`, kein Autopilot-Modus, kein
Erfolgs-Hook). Zwischen den Rennen wurde das Testprofil neu geladen (Schaden zurück auf 100 %,
Polizei-Startposition zurückgesetzt), der Meisterschaftsstand blieb dabei erhalten.

- **Gesperrte Ligen bei 0 ★:** Hafen `Ab 8 Sternen – du hast 0`, Berg `Ab 24 Sternen – du hast 0`,
  keine Startknöpfe; Stadt offen mit Start nur für Rennen 1, Rennen 2/3 „Zuerst Rennen 1 fahren“ /
  „Zuerst Rennen 2 fahren“ (Screenshot `vollgas-v127-locked.png`).
- **Mit 12 ★:** Hafen offen (Tabelle mit vier Fahrern, Start nur Rennen 1), Berg weiter gesperrt:
  `Ab 24 Sternen – du hast 12` (Screenshot `vollgas-v127-menu-champion.png`).
- **Hafen-Liga, drei Rennen gefahren (Endstand):**
  - Rennen 1 (Hafen-Sprint, 2 Runden): **2. Platz, 54,66 s, +7 P**, Zustand 100 %; Tabelle danach
    Kessler 10, Du 7, Demir 5, Falk 3.
  - Rennen 2 (Kurvenjagd, 2 Runden): **1. Platz, 56,90 s, +10 P**, Zustand 83 %; Tabelle danach
    Du 17, Kessler 15, Demir 12, Falk 6 (Screenshot `vollgas-v127-race2-result.png`).
  - Rennen 3 (Hafen-Finale, 3 Runden): **1. Platz, 77,98 s, +10 P**, Zustand 59 %; Overlay:
    „Meistertitel / Hafen-Meister“, Pokal, „Meisterprämie +12.000 €“, Tabelle Du 27, Kessler 22,
    Demir 17, Falk 9 (Screenshot `vollgas-v127-champion.png`).
  - `localStorage` danach: `title:true`, `bonusPaid:true`, drei Rennen mit place/points/time/order;
    Geld 5.000 € → **15.100 €** (12.000 € Prämie, dazwischen Fahreinnahmen/Abzüge aus dem Testprofil).
- **Weiter-Knopf:** „Weiter zu Rennen 2“ startete in einem früheren sauberen Lauf per echtem Klick
  direkt das nächste Rennen (Countdown/Running), ohne Reload.
- **Reload:** Nach Neuladen bleiben alle drei Rennen, Punkte je Rennen, Tabelle, Meistertitel,
  Prämie und Geld erhalten; Menü zeigt „Meistertitel: Hafen-Meister · +12.000 € erhalten“, Berg
  weiter „Ab 24 Sternen – du hast 12“; Bestenliste zeigt „1 Meistertitel“ mit Hafen-Eintrag
  (`R1: 2. · +7 P · R2: 1. · +10 P · R3: 1. · +10 P`, Screenshot `vollgas-v127-bestenliste.png`).
- **Handy per Viewport-Resize (kein Touch-Test):**
  - **390×844:** Menü `scrollWidth 390/390`, kein Überlauf, Karte 317 px; Bestenliste
    `390/390`, Abschnitt 317 px, kein Überlauf; Screenshot `vollgas-v127-mobile-390.png`.
  - **360×780:** Menü `360/360`, Karte 287 px, Zeilen und Titel ohne Überlauf; Bestenliste
    `360/360`, Abschnitt 287 px, Eintrag 269 px, kein Überlauf; Screenshot
    `vollgas-v127-mobile-360.png`.

## Ehrliche Hinweise

- Auf der Hafenrunde kreuzen Polizeipatrouillen die Rennstrecke. In mehreren Testläufen gab es
  Polizeikontakt (39 % Schaden bei 63,6 km/h) und dadurch langsame Platzierungen; für die
  Meisterschaftsläufe wurde das Testprofil zwischen den Rennen frisch geladen (Schaden 100 %,
  Polizeiposition zurückgesetzt). Im Endstand hatte der Spieler 2. Rennen mit Restzustand 83 % und
  59 % – also nicht schadenfrei, aber ohne erneuten Reset innerhalb eines Rennens.
- Stadt-Liga und Berg-Liga sind vollständig implementiert und per Unit-Test geprüft, aber **nicht**
  im Browser gefahren. Der Fall „Liga beendet, aber nicht Meister“ (kein Titel, kein Preisgeld) ist
  nur per Unit-Test abgedeckt. Ebenfalls nur Unit-Test: Überspringen/Doppelt-Fahren blockiert,
  kaputte Speicherstände, Reihenfolge-Normalisierung, Punkte ab Platz 5.
- Die Fahrt nutzt einen externen Tastatur-Regler (echte Playwright-Keydown/-Keyup), kein
  freihändiges Fahren und keinen DEV-Autopilot.
- Handy nur per Viewport-Resize im Desktop-Kontext, kein Touch-Test und kein frisches Mobile-Profil.
- Die offenen v1.24-Punkte (Passkurier unter 90 s, Landungen, Rennen ohne Wandkontakt) wurden nicht
  angefasst.

## Checks

- `npx tsc --noEmit` grün
- `npx vitest run` **265/265** (27 Dateien; neu `championship.test.ts` mit 10 Tests, `race.test.ts` um
  die Zielreihenfolge erweitert)
- `npm test` **130/130**
- `npm run build` grün (bekannte Chunk-Warnung >500 kB), `VollgasPage-DOYQ8_0e.js` **678,30 kB**
  (gzip 206,88 kB)

## Live

Commit `4c488a3` auf main. `https://fm-plays-de.vercel.app/vollgas` lädt `assets/main-oHFdRi9D.js`
(**337.440 Bytes**) → `assets/VollgasPage-DOYQ8_0e.js` (HTTP 200, **678.306 Bytes**; `v1.27` 2×,
`v1.26` 0×, `__vollgasDebug` 0×, `fmplays_vollgas_championship_v1` 1×, „Meisterschaften“ 2×). Browser
auf der Live-Seite: Titel „Vollgas v1.27 – FMPlays“, HUD `vollgas-version` = „v1.27“, Seitentext
enthält v1.27 und kein v1.26, kein DEV-Debug-Hook (`undefined`). Auftrags-Menü live: „Meisterschaften“
mit Stadt-Liga (Start Rennen 1), Hafen-Liga „Ab 8 Sternen – du hast 0“, Berg-Liga „Ab 24 Sternen –
du hast 0“. Screenshots `vollgas-v127-live.png` (HUD v1.27) und `vollgas-v127-live-menu.png`
(Meisterschaften live).
