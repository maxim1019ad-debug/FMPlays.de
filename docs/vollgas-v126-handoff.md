# Vollgas v1.26 – kurzer Handoff

Stand: 01.01.2027. Version v1.26 in `src/vollgas/shared/constants.ts`, `src/data/games.ts`,
`src/data/games.test.ts`, `CREDITS.md`, `CHAT_HANDOFF.md` und diesem Handoff.

## Was neu ist

- **Schadensmodell** (`sim/damage.ts`): Zustand 100 → 0 % pro Fahrzeug in `localStorage`
  (`fmplays_vollgas_damage_v1`, Format `{v:1,cars:{rally:56}}`). Schaden durch Wandaufprall, Kontakt mit
  Verkehrs- und Polizeiautos und harte Landungen; unter 15 km/h kein Schaden.
  Schaden = gerundet `(Aufprall-km/h − 15) × Faktor` (Wand 0,9 · Polizei 0,8 · Landung 0,85 · Verkehr 0,7),
  mindestens 1 Prozentpunkt ab über 15 km/h.
- **Folgen** über `applyDamageToSpec` direkt in der Fahrphysik:
  - ab 80 %: nichts;
  - unter 80 %: Leistung 0,88, Lenkung 0,90, Vmax 0,95;
  - unter 50 %: Leistung 0,62, Lenkung 0,62, Vmax 0,62;
  - unter 25 %: zusätzlich Qualm am Heck (Dichte 0,75 bis 2,0, dichter bei mehr Schaden);
  - unter 10 %: Motor stottert bei über 55 % Gas und geht nach 0,7 s aus (Gas 0, Auto rollt aus, kein
    Reset); startet nach 0,35 s mit Gas unter 25 % wieder.
- **HUD:** Zustandsbalken neben dem Tank (`vollgas-damage-bar`, `-percent`, `-stall`, `-smoke`), grün ab
  80 %, gelb ab 50 %, rot darunter; Labels „Qualm“, „Stottert“, „Motor aus“.
- **Qualm:** eigenes Partikelsystem `damage-smoke` (160 Partikel) am Heck, Emissionsrate, Größe, Leben
  und Deckkraft steigen mit der Schadensdichte.
- **Garage und Menü:** Zustand je Auto als Prozentwert (`vollgas-garage-damage-<id>`,
  `vollgas-menu-vehicle-damage-<id>`, `vollgas-menu-damage-state`).
- **Werkstatt:** Reparaturbereich im Tuning-Panel (`vollgas-werkstatt-repair*`) mit Zustand, Balken,
  Preis, Restgeld/Fehlbetrag und Knopf. **40 € pro fehlendem Prozentpunkt** (0 % = 4.000 €). Kein
  Abzug ohne genug Geld; Meldung mit Fehlbetrag. Nach Erfolg 100 %, Qualm aus, Speichereintrag weg.
- **Version v1.26** in Titel, Ladebildschirm, HUD, Menü und Einstellungen (alles über `VOLLGAS_VERSION`).

## Messwerte (Unit-Test, Gipfel GT mit Motor 2/Reifen 1/Fahrwerk 1)

| Zustand | Stufe | 0–100 km/h | Vmax | Leistung | Lenkung | Qualm |
|---|---|---|---|---|---|---|
| 100 % | keine | 3,67 s | 288,1 km/h | 1,00 | 1,00 | 0 |
| 79–50 % | leicht | 3,92 s | 273,7 km/h | 0,88 | 0,90 | 0 |
| 49–38 % | stark | 5,00 s | 178,6 km/h | 0,62 | 0,62 | 0 |
| 24–10 % | kritisch | 6,52 s | 144,1 km/h | 0,48 | 0,55 | 0,80–1,50 |
| 9–0 % | Motor aus | 11,18 s | 115,3 km/h | 0,32 | 0,50 | 1,55–2,00 |

Schaden je Aufprall (Unit-Test): 30 km/h Wand = 14 %, 50 km/h Wand = 32 %, 100 km/h Wand = 77 %;
50 km/h Verkehr = 25 %, Polizei = 28 %, Landung = 30 %; unter 15 km/h = 0.

## Browser-Nachweise (Playwright, Dev-Server, echte Tastatur/Klicks)

Testprofil: Garage `[rally, keks, summ, pfeil, sturm]`, aktives Auto Gipfel GT mit Motor 2/Reifen 1/
Fahrwerk 1/Lack Rubinrot; Geld 4.945 € (später 4.545 €, nach Reparatur 545 €).

- **Verkehrskontakt:** 48,2 km/h Aufprall → 23 % Schaden (100 → 77 %), HUD 77 %, gelb, gespeichert.
- **Echter Wandcrash mit `KeyW`** (`?spawn=-64,187,0`, 22 m freie Fahrt bis zur Wand):
  - Lauf aus 77 %: letzter Wandaufprall 28,6 km/h → 12 %, Endstand 38 % (stark).
  - Lauf aus 100 %: Endstand 56 %, letzter Treffer 18,9 km/h → 4 %.
  - Ein weiterer Lauf rollte am Highway-Ende in eine Wand → 0 %.
- **Qualm bei 0 %:** dichte dunkle Wolke am Heck, HUD rot 0 % mit Label „Qualm“; Screenshot
  `vollgas-v126-smoke.png`.
- **Motorstottern bei 0 %:** mit gehaltenem `KeyW` zuerst `stuttering=true`, dann `stalled=true`
  (HUD „Motor aus“) bei 16,1 km/h; eine Sekunde später weiter `stalled`, 15,4 km/h, Auto von z 2,5 auf
  7,2 gerollt (kein Reset); nach Loslassen des Gases 0,9 s später `stalled=false`.
- **Leistungsbremse im Browser** (echte `KeyW`-Fahrt, gleiche Poll-Methode, Debug-Sim-Zeit):
  0–100 km/h **3,7 s bei 100 %** gegen **4,9 s bei 38 %**; Debug-Vmax **288,1 → 178,6 km/h**.
- **Reparatur per echtem Klick** bei 0 %: Preis 4.000 €, Guthaben **4.545 → 545 €**, Zustand 100 %,
  Qualm 0, Vmax wieder 288,1 km/h, `localStorage` `{"v":1,"cars":{}}`, Toast „Reparatur abgeschlossen“.
- **Kein Kauf ohne Geld:** bei 56 % (Preis 1.760 €) und 545 € Guthaben → Meldung „Nicht genug Geld.
  Es fehlen 1.215 € für die Reparatur.“, Zustand 56 % und Geld 545 € unverändert.
- **Garage:** Gipfel GT „Zustand: 56 %“ (rot), andere Autos 100 %; Wechsel auf Keks E → 100 %, zurück
  auf Gipfel GT → 56 %; Zustand bleibt nach Reload erhalten.
- **Handygrößen** per Viewport-Resize im Desktop-Kontext (kein Touch-Test):
  - **390×844:** `innerWidth/scrollWidth 390/390`, `bodyScrollWidth 390`, HUD-Zeile Zustand 29–221 px,
    Werkstatt `375/375`, Abschnitt x 12–363, Reparaturknopf x 42–333, kein Überlauf.
  - **360×780:** `360/360`, HUD-Zeile 29–221 px, Werkstatt `345/345`, Abschnitt x 12–333, Knopf
    x 42–303, kein Überlauf.
  - Zustandsanzeige bei 56 % gelb `rgb(198,161,91)`.

Screenshots in `docs/screenshots/` (selbst angesehen): `vollgas-v126-smoke.png`,
`vollgas-v126-werkstatt-repair.png`, `vollgas-v126-werkstatt-repaired.png`,
`vollgas-v126-werkstatt-nomoney.png`, `vollgas-v126-garage.png`, `vollgas-v126-mobile-390.png`,
`vollgas-v126-mobile-360.png`, `vollgas-v126-mobile-360-werkstatt.png`,
`vollgas-v126-mobile-390-werkstatt.png`, `vollgas-v126-live.png`.

## Offen / ehrlich

- Polizeikontakt und harte Landungen sind als Schadensereignisse in der Engine verdrahtet und über die
  Faktoren/Schwelle im Unit-Test abgedeckt, wurden aber nicht separat im Browser ausgelöst.
  Browser belegt: Wandcrash, Verkehrskontakt, Qualm, Stottern/Ausrollen, Reparatur, Fehlbetrag,
  Garage/Reload/Fahrzeugwechsel, Leistungsbremse.
- Dellen/Kratzer am Auto (optional) wurden nicht gebaut; der Schaden ist über HUD-Balken und Qualm
  sichtbar.
- Handy nur per Viewport-Resize geprüft; ein frischer Mobile-Kontext (isMobile/hasTouch) lief beim
  Laden in den 60-s-Timeout, daher kein Touch-Test in v1.26. Die neuen Elemente sind reine HUD-/Panel-
  Inhalte; die Touch-Bedienung selbst wurde in v1.25 geprüft.
- Bei 0 % ist die Qualmwolke sehr dicht und verdeckt viel Sicht; bei 24 % deutlich dünner.
- Die offenen v1.24-Punkte (Passkurier unter 90 s, Landungen, Rennen ohne Wandkontakt) wurden nicht
  angefasst.

## Checks

- `npx tsc --noEmit` grün
- `npx vitest run` **255/255** (26 Dateien; `damage.test.ts` mit 12 Tests)
- `npm test` **130/130**
- `npm run build` grün (bekannte Chunk-Warnung >500 kB), `VollgasPage-BAK3cT2b.js` 657,74 kB

## Live

Commit `c7d93aa` auf main. `https://fm-plays-de.vercel.app/vollgas` lädt `assets/main-uTeL9sf5.js`
(336.952 Bytes) → `assets/VollgasPage-BAK3cT2b.js` (HTTP 200, **657.740 Bytes**, `v1.26` 2×, `v1.25`
0×, `__vollgasDebug` 0×). Browser auf der Live-Seite: Titel „Vollgas v1.26 – FMPlays“, HUD
`vollgas-version` = „v1.26“, Seitentext enthält v1.26 und kein v1.25, Zustandsbalken `vollgas-damage-bar`
mit 100 % grün sichtbar, kein DEV-Debug-Hook (`undefined`); Screenshot `docs/screenshots/vollgas-v126-live.png`.
