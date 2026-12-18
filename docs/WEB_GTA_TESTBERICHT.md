# Web GTA – Browser-Testbericht (End-to-End)

Stand: 18.12.2026 · Branch-Basis: `main` @ `8e4914a` (Web GTA: Atmosphäre und Wetter) · Kein Produktivcode unter `src/webgta/` geändert.

**Hinweis zum Stand:** Der erste vollständige Durchlauf (Screenshots 01–27, Abschnitt 3 Punkte 1–7 und Messwerte in Abschnitt 5) entstand auf `3fc8bae`. Der zweite Durchlauf (Screenshots 28–35, Missions-, Asset-, Save-, Neustart- und Startzustand-Tests) entstand auf `b590e5d` (Integration, Save-Verdrahtung, Missionen, realistische Assets). Danach kam `b8ba1ec` (Grafik-Runde 2) auf `main`; dessen Diff betrifft nur Grafik/Welt (`gfx/`, `vehicle/VehicleRig`, `world/`, `vfx/`), nicht die unten als offen gemeldeten Stellen (`core/InputManager.ts`, `core/GameLoop.ts`, `main.ts` Zeilen 859/882, `gfx/PostProcessing.ts`). Alle alten Funktionen wurden auf `b590e5d` nicht komplett neu durchgespielt; die Missions-, Save- und Neustart-Tests wurden dort im Browser wiederholt. Auf dem finalen Stand `8e4914a` wurde ein Lade-Check im Browser gemacht: Seite lädt in ~20,5 s, Startmenü „WEB GTA / NEON BAY" erscheint, Preset „medium", keine Konsolen-/Seitenfehler, keine 404er/fehlgeschlagenen Requests; `window.__webgta` enthält zusätzlich `weather`, `rain`, `nightLights`, `vfx`. Gameplay/Missionen wurden auf `8e4914a` nicht erneut durchgespielt.

## 1. Überblick

Das Spiel wurde im echten Browser (Chromium, Vorschau-Domain der VM, Vite-Dev-Server Port 3005, `web-gta.html`) durchgespielt: Laden → Startmenü → zu Fuß → Fahrzeug → Kampf → Verkehr → Pause/Preset/Save → Neustart → Touch (844×390 und 390×844) → Performance/Speicher → Missionen → realistische Assets. Konsole, Seitenfehler und Netzwerkantworten wurden mitgeschrieben; an allen wichtigen Stellen entstanden Screenshots unter `e2e/screenshots/`.

**Ergebnis (Stand `b590e5d`/`b8ba1ec`, soweit im Browser geprüft): 0 Blocker, 1 hoher, 1 mittlerer, 3 kleine Fehler.**
- **Behoben und im Browser bestätigt** gegenüber dem letzten Bericht: H1 (Neustart aus dem Fahrzeug), H2 („Weiter" stellt die Simulation wieder her), M1 (HUD und Kampfsystem starten beide mit der Pistole „Kestrel 9" 12/24).
- **Weiter vorhanden:** H3 (kurze Touch-Taps gehen verloren – Code unverändert, auf `b590e5d` nicht erneut im Touch-Kontext getestet), M2 („Touch-Steuerung: Auto" bleibt ohne mobile UA unsichtbar – `main.ts` übergibt weiter `device.mobile`), K1 (FPS-Anzeige bei 10 gedeckelt), K2 (`drawCalls` auf High = 1/1), K3 (Scrollleiste im Startmenü 844×390 – auf neuem Stand nicht erneut geprüft).
- **Neu auf `main`:** Missionen (3 Stück) funktionieren in den geprüften Teilen; realistische Assets laden fehlerfrei (61/61, keine 404er).

**Umgebung:** Headless-Chromium der Freebuff-VM, Software-Renderer (SwiftShader), WebGL2. Reale Bildrate ~1,6–2,1 fps (das ist die VM, kein Spielerfehler). Desktop-Viewport 1024×640; Touch-Kontexte 844×390 und 390×844 mit `hasTouch`/`isMobile`. Es gab **keine** Konsolenfehler, **keine** Seitenfehler und **keine** fehlgeschlagenen Netzwerkanfragen/404er (Initial-Load, Neuladen, Missionen).

---

## 2. Fehlerliste nach Schwere

### Blocker

Keine.

---

### HOCH

#### H3 – Touch: kurze Taps auf Aktionsknöpfe (EIN/AUS, WAFFE, …) gehen verloren (weiter offen)

- **Status:** Auf `b590e5d` nicht erneut im Touch-Kontext geprüft (`InputManager.ts` ist seit `3fc8bae` unverändert, `virtualPressed.delete` steht weiter in `setVirtualAction`, Zeile 315). Befund vom ersten Durchlauf (`3fc8bae`):
- **Repro (Touch-Modus „An", Viewport 844×390):**
  1. Neben dem Startauto stehen, **EIN/AUS** kurz antippen (normaler Tap, ca. 50–150 ms) → nichts passiert, Spieler bleibt zu Fuß.
  2. **EIN/AUS** 900 ms halten → Spieler steigt ein.
  3. **WAFFE** zweimal kurz antippen → Waffe wechselt nicht.
  4. **WAFFE** 900 ms halten → Waffe wechselt.
- **Erwartet:** Jeder Tap löst die Aktion genau einmal aus – unabhängig davon, wie lange der Finger auf dem Knopf bleibt.
- **Tatsächlich:** Nur gehaltene Berührungen wirken. Kurze Taps werden verworfen, wenn `pointerdown` und `pointerup` vor dem nächsten Spiel-Update liegen. Auf langsamen Geräten (niedrige FPS, Ruckler) kann das regelmäßig passieren; auf dem Software-Renderer der VM (~2 fps) praktisch immer. Betroffen sind alle virtuellen Aktionsknöpfe mit `wasPressed`: EIN/AUS, WAFFE, NACHLADEN, SPRUNG, FEUER (Einzelschuss), ZIELEN.
- **Screenshot:** keiner nötig (Zustandsmessung; Layout siehe [17-touch-landscape.png](../e2e/screenshots/17-touch-landscape.png))
- **Vermutete Stelle:** `src/webgta/core/InputManager.ts` `setVirtualAction` (293–324): Beim Loslassen wird `virtualPressed.delete(action)` (Zeile 315) aufgerufen, obwohl die Aktion im laufenden Frame noch nicht als `wasPressed` gelesen wurde. Tastatur ist nicht betroffen (`releaseCode` löscht `pressedActions` nicht).
- **Fix-Hinweis:** Virtuelle Presse wie Tastendrücke puffern: `virtualPressed` erst in `endFrame()` löschen (nicht beim Loslassen) oder Tap-Latch bis mindestens ein Update-Zyklus vergangen ist.

---

### MITTEL

#### M2 – Touch-Steuerung „Auto" bleibt auf Touch-Geräten ohne mobile User-Agent-Kennung unsichtbar (weiter offen)

- **Status:** Auf `b590e5d`/`b8ba1ec` per Code geprüft: `src/webgta/main.ts` Zeilen 859 und 882 übergeben weiter `touchDevice: device.mobile`; `GraphicsPresets.ts` erkennt „mobil" nur an UA/`userAgentData.mobile`. Nicht erneut im Browser gemessen. Befund vom ersten Durchlauf (`3fc8bae`):
- **Repro:** Touch-Kontext (Viewport 844×390, `hasTouch: true`, `isMobile: true`; `matchMedia('(pointer: coarse)')` = true, `maxTouchPoints` = 1, User-Agent aber Desktop-Chrome). Startmenü → **Spielen** (Einstellung „Touch-Steuerung: Auto").
- **Erwartet:** Da das Gerät Touch hat (coarse pointer), erscheinen Joystick und Buttons automatisch.
- **Tatsächlich:** `window.__webgta.ui.touchDevice === false`, `.wg-ctl` bleibt `data-visible="false"`, Buttons haben 0×0 Größe, das Spiel ist ohne Tastatur nicht bedienbar. Erst **Touch-Steuerung → „An"** blendet die Steuerung ein. Auf echten Android-/iOS-Geräten enthält der UA „Android"/„iPhone", dort sollte „Auto" funktionieren (auf echtem Gerät nicht geprüft); betroffen sind Emulatoren, DevTools ohne UA-Umschaltung, Windows-Tablets und Touch-Laptops.
- **Screenshot:** [16-touch-start-844x390.png](../e2e/screenshots/16-touch-start-844x390.png), [17-touch-landscape.png](../e2e/screenshots/17-touch-landscape.png) (nach Umschalten auf „An")
- **Vermutete Stelle:** `src/webgta/main.ts` Zeilen 859/882 (`touchDevice: device.mobile`), `src/webgta/gfx/GraphicsPresets.ts` `readDeviceInfo`, `src/webgta/ui/GameUi.ts` (touchDevice-Ermittlung).
- **Fix-Hinweis:** Touch-Erkennung nicht nur am UA festmachen: `device.mobile || matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0` (oder `touchDevice` weglassen und den `GameUi`-Fallback nutzen).

---

### KLEIN

#### K1 – FPS-Anzeige des Spiels ist bei 10 gedeckelt (weiter offen)

- **Status:** Auf `b590e5d` erneut beobachtet (`getState().fps = 10`, reale Bildrate ~2 fps); `GameLoop.ts` seit `3fc8bae` unverändert.
- **Repro:** Spiel starten, echte Bildrate per `requestAnimationFrame` über 10 s zählen und `window.__webgta.getState().fps` vergleichen.
- **Erwartet:** Angezeigte FPS entsprechen ungefähr der echten Bildrate.
- **Tatsächlich:** Echte Bildrate 1,63 fps (High) bzw. 1,88–2,1 fps (Low, während Fahrt), `getState().fps` meldet konstant 10–11,6. Ursache: `GameLoop.advance()` klemmt das reale Delta auf `maxFrameDelta = 0,1 s` und berechnet daraus `instantFps = 1 / clampedReal`. Nur eine Anzeige-/Diagnose-Ungenauigkeit, kein Gameplay-Fehler.
- **Vermutete Stelle:** `src/webgta/core/GameLoop.ts` Zeilen 167–175.
- **Fix-Hinweis:** FPS aus dem ungeklemmten Delta bzw. der rAF-Zeitdifferenz berechnen und nur die Simulation klemmen.

#### K2 – Draw-Call-Auswertung über `renderer.info` auf High nicht aussagekräftig (1 Call / 1 Dreieck) (weiter offen)

- **Status:** Auf `b590e5d` erneut beobachtet (`drawCalls: 1, triangles: 1` im Rennen auf High).
- **Repro:** Auf Preset High `window.__webgta.getState().drawCalls/triangles` abfragen.
- **Erwartet:** Aussagekräftige Werte für Diagnose/Performance.
- **Tatsächlich:** High liefert `drawCalls: 1, triangles: 1` (letzter Fullscreen-Quad des Post-Processing/OutputPass, weil `renderer.info` zwischen den Composer-Pässen zurückgesetzt wird). Auf Low (ohne Composer) sind die Werte plausibel: 163 Calls, 86.585 Dreiecke.
- **Vermutete Stelle:** `src/webgta/main.ts` `getState()` liest `renderer.renderer.info.render` nach dem Frame; `src/webgta/gfx/PostProcessing.ts`.
- **Fix-Hinweis:** Werte pro Frame vor dem Output-Pass/Reset einsammeln (oder `info.autoReset = false` und manuell zurücksetzen).

#### K3 – Startmenü im Querformat 844×390 zeigt eine interne Scrollleiste (kosmetisch, nicht erneut geprüft)

- **Status:** Vom ersten Durchlauf (`3fc8bae`); `ui.css` hat auf `main` +25 Zeilen bekommen (u. a. neuer Startscreen „NEON BAY"/Hinweis), auf `b590e5d` nicht erneut im 844×390-Kontext vermessen.
- **Repro:** Viewport 844×390, Startmenü öffnen.
- **Erwartet:** Panel passt ohne Scrollleiste.
- **Tatsächlich:** Panel 560×362 bei y=14 (innerhalb 390), aber der Inhalt ist minimal höher als der sichtbare Bereich → rechts im Panel erscheint eine schmale Scrollleiste. Alle Knöpfe waren sichtbar und antippbar.
- **Screenshot:** [16-touch-start-844x390.png](../e2e/screenshots/16-touch-start-844x390.png)
- **Vermutete Stelle:** `src/webgta/ui/ui.css` `@media (max-height: 460px)` / `.wg-menu-panel--start`.

---

### Behoben gegenüber dem letzten Bericht (auf `b590e5d` im Browser bestätigt)

| Alter Befund | Ergebnis auf `b590e5d` | Nachweis |
| --- | --- | --- |
| **H1** – Neustart aus dem Fahrzeug ließ den Spieler unsichtbar im Auto | **Behoben.** Nach `ESC` → Neustart → Ja aus dem fahrenden Startauto: `activeId: null`, `onFoot: true`, `rigVisible: true`, Fahrzeug-HUD versteckt, Spieler zu Fuß bei (−24, 10), Startauto `kestrel240_0` zurückgesetzt auf (−24, 7,5) mit `health: 100`, Werte 100 Leben / 0 Rüstung / 500 $, Waffe „Kestrel 9" 12/24, Missionen wieder `open`, Toasts „Neustart – viel Glück!" und „Gelbe Marker auf der Karte = Missionen · E startet eine Mission". | [30-neustart-neue-main.png](../e2e/screenshots/30-neustart-neue-main.png) |
| **H2** – „Weiter" stellte nur HUD/Position wieder her, nicht die Simulation | **Behoben.** Save (aus dem Startmenü, nicht während des Spielens) geändert auf `x=12, z=22, health=61, armor=17, cash=1234, smg 7/50, wanted 2★/heat 0.30, 9.5 Uhr` → Neuladen → „Weiter": Simulation `{health:61, armor:17, cash:1234}`, `weapon smg 7/50`, `wanted level 2 / heat 30 / inPursuit true`, Position (12, 22), Uhrzeit 9,51; HUD `$1.234`, Leben 61, Rüstung 17, „Vesper MK-2" 7/50, 2 Sterne; Save behält `wanted` und `weapons.active: "smg"`. | [31-weiter-neue-main.png](../e2e/screenshots/31-weiter-neue-main.png) |
| **M1** – HUD „Fäuste", Kampfsystem Pistole | **Behoben.** Frisches Spiel/Neustart: HUD „Kestrel 9" 12/24, `combat.getHudState()` = `pistol 12/24`, Rüstung 0, 500 $ – HUD, Simulation und Save stimmen überein. | [29-neue-main-start.png](../e2e/screenshots/29-neue-main-start.png), [30-neustart-neue-main.png](../e2e/screenshots/30-neustart-neue-main.png) |

---

## 3. Was funktioniert hat (geprüft)

**Auf `b590e5d` (zweiter Durchlauf) neu bzw. erneut geprüft:**

- **Laden:** 61/61 Assets geladen, `assetsFailed: []`, keine Konsolen-/Seitenfehler, keine 404er/fehlgeschlagenen Requests, Ladezeit ~15,7 s (Software-Renderer). Preset High: 17–21 Chunks, 461 Meshes, 223 Geometrien, 103 Texturen. Startmenü „NEON BAY" mit Hinweis „Gelbe Marker = Missionen". Screenshot [28-neue-main-laden.png](../e2e/screenshots/28-neue-main-laden.png).
- **Startzustand:** Spieler zu Fuß (−24, 10), Startauto daneben, HUD `$500`, Leben 100, Rüstung 0, „Kestrel 9" 12/24, Tutorial („Laufen: WASD · Kamera: Maus · Fahrzeug ein/aus: F · Mission/Interaktion: E · Waffe ziehen: Q oder 1–4 · Schießen: Linksklick · Zielen: Rechtsklick · Nachladen: R …"), Minimap mit gelben Missionsmarkern. Screenshot [29-neue-main-start.png](../e2e/screenshots/29-neue-main-start.png).
- **Neustart aus dem Fahrzeug:** siehe H1-Tabelle.
- **„Weiter" / Save-Roundtrip:** siehe H2-Tabelle. Hinweis: Während des Spielens speichert die Seite beim Verlassen/Neuladen automatisch (`pagehide`) und überschreibt manuelle `localStorage`-Änderungen – für Tests den Save im Startmenü oder in der Pause ändern.
- **Missionen (alle drei startbar, HUD/Timer/Checkpoints/Abschluss/Belohnung/Fehlschlag im Browser geprüft; Fahrten zwischen den Zielen per Debug-Teleport des aktiven Missionsfahrzeugs, nicht per Tastatur):**
  - **Startmarker/Prompt:** In der Nähe eines Startpunkts erscheint „E drücken: „Nachtkurier" starten – Paket durch die Nacht" (bzw. „Schmutzige Fracht", „Küstenjagd"); `E` startet die Mission. Steht der Spieler zu Fuß, wird ein passendes Fahrzeug gespawnt und automatisch bestiegen.
  - **Nachtkurier (Lieferung):** Start (−156,5, −78) → Fahrzeug `kestrel240_6`, Missions-HUD „MISSION · Paket ausliefern – Zustand 100 %. Vorsichtig fahren, die Uhr läuft!" mit Timer 2:05, danach „Paket 100 % · Ziel: Eisenkai". Checkpoint 1/3 bei (−160, 240): Toast „Checkpoint 1/3 · weiter zu: Lagunenallee", Fortschritt 33 %. Checkpoint 2/3 bei (160, 320): „Checkpoint 2/3 · weiter zu: Grand Lagoon Hotel – Ziel", 67 %. Ziel (280, 280): Toast „Mission geschafft: Nachtkurier – Paket 100 % · +$600", Geld 1034 → 1634, Missions-HUD verschwindet, Save `missions.completed: ["delivery"]`, `stats.missionsCompleted: 1`. Screenshots [32-mission-checkpoint.png](../e2e/screenshots/32-mission-checkpoint.png), [33-mission-fertig.png](../e2e/screenshots/33-mission-fertig.png).
  - **Küstenjagd (Rennen):** Start (200, 462) → Rennwagen `viperaRS_8`, HUD „MISSION · Rennen gestartet – 8 Checkpoints bis zum Hafenkai. Platz 1–3 bringt Preisgeld!" mit Timer 2:45, `racePlace: 1`. **Fehlschlag** per Fahrzeugzerstörung: Toast „Mission fehlgeschlagen: Fahrzeug zerstört" und „E drücken: Neustart direkt am Startpunkt.", Save `missions.failed: ["race"]`. **Schnell-Neustart:** `E` im Retry-Fenster startet die Mission direkt neu (`viperaRS_9`, Timer wieder 2:45, `retryMissionId: null`). Screenshot [35-mission-fehlgeschlagen.png](../e2e/screenshots/35-mission-fehlgeschlagen.png).
  - **Schmutzige Fracht (Flucht):** Start (−240, 604) → Fahrzeug `kestrel240_10`, HUD „Fahndung! Fahre zum Tarnort bei Aurora Park und schüttle die Polizei ab.", Timer 3:00, sofort 3 Sterne / Heat 48 / `inPursuit: true`, Toasts „Übergabe geplatzt – die Polizei ist unterwegs!" und „Mission gestartet: Schmutzige Fracht". Am Tarnort (280, −280): „Tarnort erreicht – bleib versteckt, bis die Fahndung abklingt.", „Tarnung aktiv – die Fahndung klingt ab.", Heat fällt auf ≤ 12 und läuft im Tarnort zügig auf 0 → „Mission geschafft: Schmutzige Fracht – Fahndung abgeschüttelt", Geld 1634 → 2284 (+650), Save `missions.completed: ["delivery","escape"]`, `stats.missionsCompleted: 2`.
  - **Missionen + Save:** Abgeschlossene/fehlgeschlagene Missionen stehen im Save (`missions.completed`, `missions.failed`); Missionen, die beim Speichern aktiv waren, werden im Save als `active` geführt. Bei allen Missionstests keine Konsolen-/Seitenfehler.

**Aus dem ersten Durchlauf (`3fc8bae`, nicht komplett auf `b590e5d` wiederholt – Code der Kernsysteme weitgehend unverändert):**

**1. Laden / Start**
- Seite lädt, Ladeoverlay verschwindet, Fehleroverlay bleibt aus, Startmenü erscheint. „Spielen" startet das Spiel; Canvas füllt den Viewport. Preset-Erkennung wählte in der VM „high", auf Wunsch „low" umschaltbar.

**2. Bewegung zu Fuß**
- Startauto blockt den Spieler korrekt (bleibt bei z≈9,31 = Auto-Heck − Spielerradius). WASD bewegt frei, Sprint (Shift) setzt `sprinting=true` und senkt Ausdauer (100 → 86), Sprung hebt von y=0 auf 0,77 m und landet wieder.
- Wandkollision: frontal gegen ein Bauwerk → stoppt exakt bei 0,36 m Abstand (Spielerradius), kein Durchlaufen.

**3. Fahrzeug**
- `F` steigt ins Startauto ein und wieder aus (HUD wechselt, Rig sichtbar/unsichtbar). Ein-/Aussteigen per Touch-Knopf funktioniert bei 900 ms Halten.
- `W/S/A/D` fahren/rückwärts/lenken; HUD zeigt Tempo und Gang (z. B. 129 km/h, Gang 5). Motor/Chassis, Räder und Fahrerperspektive sichtbar.
- Nitro (Shift): 28,7 → 70,2 km/h, Nitro 1,0 → 0,83. Handbremse + Lenken (Space + D): `drifting=true`, Auto bricht seitlich aus. Crashes beschädigen das Auto (100 → 45/35/32 bei Wandkontakt).
- Radio: `R` wechselt Sender, `M` schaltet stumm (Overlay folgt). `H` (Hupe) ohne Fehler; Audio selbst im Headless-Browser nicht hörbar prüfbar.
- Kamera dreht mit Maus (Rechtsklick-Ziehen: Kamerarotation und -position ändern sich), Screenshot [10-kamera-maus.png](../e2e/screenshots/10-kamera-maus.png).

**4. Kampf / Fahndung**
- Waffenwechsel `1–4` und `Q` funktioniert, HUD-Name und Munition folgen.
- Schuss per Linksklick: Munition 12 → 11, HUD folgt, Mündungsfeuer/Heat +5. Nachladen mit `R`: `reloading=true`, danach Magazin 12, Reserve 59 (dauerte im Software-Renderer real einige Sekunden, weil die Simulation nur ~0,17 s pro realer Sekunde läuft).
- Treffer auf Fußgänger über das Zielregister: 2 Pistolenschüsse → `pedsDown: 1`, Heat 17, Level 1, `inPursuit: true`, HUD-Stern aktiv ([15-schuss-ped.png](../e2e/screenshots/15-schuss-ped.png)).
- Treffer auf NPC-Auto über das Zielregister: 3 Schüsse → Fahrzeugleben 100 → 34.
- Fahndung kühlt ab: Heat 17 → … → 9,2, Level 1 → 0, HUD-Stern verschwindet, `inPursuit: false`.

**5. Verkehr / Fußgänger / Presets**
- Autos und Fußgänger sichtbar. Hoch: max. 52 Autos / 110 Fußgänger; Low: max. 18 Autos / 38 Fußgänger.
- Ampeln: In einer 8-s-Stichprobe (Low, Zeitraffer über `timeScale`) standen 1–3 Autos mit Tempo 0 an signalisierten Haltelinien (`laneS` 62,8–64,2 von 67,7, `signalized:true`) und fuhren danach wieder an.
- Keine NPC-Autos/Fußgänger in Gebäude-Kollisionsboxen: Stichprobe im Umkreis 70 m (3 Autos, 15 Fußgänger) → 0 Treffer.
- Preset-Wechsel auf Low im Pausenmenü: Verkehrsgrenzen und -anzahl ändern sich, Einstellung wird in `webgta.settings.v1` und im Save gespeichert, kein Absturz/Fehler. Chunk-Anzahl bleibt konstant (Low 5, High 21).

**6. HUD / Menü / Save**
- `ESC` öffnet/schließt die Pause; Neustart-Dialog mit Bestätigung (Ja/Abbrechen) funktioniert; auf freier Strecke setzt Neustart Position (−24, 10), Uhrzeit 17,5, HUD `$500` und Tutorial zurück.
- Grafik-Preset im Pausenmenü umschaltbar (Low/Medium/High, aktiver Knopf markiert), Lautstärke-Regler ändert Wert und Label (70 % → 40 %, `save.state.settings.volume = 0.4`, wird gespeichert).
- Pause schreibt `localStorage['nebelhafen.save.v1']` (Version 1, Schlüssel u. a. `player`, `weapons`, `wanted`, `vehicle`, `time`, `missions`, `stats`, `settings`). Nach Neuladen erscheint „Weiter"; „Weiter" setzt Position, Uhrzeit, Preset Low, Lautstärke 40 % und zeigt das Tutorial.
- Pause-Button oben links funktioniert per Klick und Touch.

**7. Touch (mit Modus „An")**
- 844×390: Joystick (108×108) + 10 Buttons (56×42, FEUER 117×42) sichtbar, alle im Viewport, keine Überlappung, Minimap (112×112) oberhalb des Joysticks. 390×844: Joystick 128×128, Buttons 62×50 (FEUER 130×50), gleiche Prüfung bestanden.
- Gas-Button gehalten bewegt den Spieler (z 10 → 5,09; Hochformat z 6,08 → 4,4) und das Auto (Einsteigen per 900-ms-Halten, danach Gas → Fahrzeug fährt). Joystick nach oben ziehen bewegt den Spieler und verschiebt den Knopf sichtbar.
- Startmenü und Pausenmenü sind antippbar („Spielen", Touch-Modus „An", Pause-Button, „Weiter"); Startmenü passt im Hochformat 390×844 vollständig.
- Screenshots: [17-touch-landscape.png](../e2e/screenshots/17-touch-landscape.png), [18-touch-gas.png](../e2e/screenshots/18-touch-gas.png), [19-touch-pause-landscape.png](../e2e/screenshots/19-touch-pause-landscape.png), [20-touch-portrait.png](../e2e/screenshots/20-touch-portrait.png), [21-touch-pause-portrait.png](../e2e/screenshots/21-touch-pause-portrait.png), [25-touch-start-390x844.png](../e2e/screenshots/25-touch-start-390x844.png).

**8. Assets**
- Auf `b590e5d`: 61/61 Assets inkl. realistischer Texturen/Modelle geladen, `assetsFailed: []`, keine 404er oder fehlgeschlagenen Requests. Auf dem alten Stand (`3fc8bae`) waren es 49/49 vorhandene Welt-Assets ohne realistische Assets.

---

## 4. Noch nicht vorhanden / nicht prüfbar / offen

| Punkt | Status |
| --- | --- |
| **Missionsdetails** | Geprüft: Startmarker/Prompt, Start per `E` (Fahrzeug-Spawn), HUD/Timer, Checkpoints, Abschluss + Belohnung + Save (Nachtkurier), Fehlschlag „Fahrzeug zerstört" + Schnell-Neustart (Küstenjagd), Tarnort/Tarnung/Abschluss (Schmutzige Fracht). **Nicht geprüft:** echtes Durchfahren der Checkpoints per Tastatur (Zeit im Software-Renderer; Ziele wurden per Debug-Teleport des aktiven Missionsfahrzeugs angefahren), Fehlschlag durch Zeitablauf/Verhaftet/Ausgeschieden/Paketschaden, Rennplatzierung gegen die 4 Gegner und Belohnungen für Platz 2–4, Ablauf des Retry-Fensters, Missionsfortschritt über „Weiter"/Neuladen bei aktiver Mission. |
| **Grafik-Runde 2 (`b8ba1ec`) und Wetter (`8e4914a`)** | Auf `b590e5d` wurden 61/61 Assets fehlerfrei geladen. Für `8e4914a` gibt es nur den Lade-Check (keine Fehler/404er, Startmenü sichtbar); Grafik/Wetter wurden nicht im Detail geprüft. |
| **H3/M2/K3 auf neuem Stand** | H3 und M2 sind per Code geprüft (Stellen unverändert), nicht erneut im Browser ausgeführt. K3 (Scrollleiste) nicht erneut vermessen. |
| **Audio-Hörbarkeit** | Headless-Browser ist stumm; Radio-Overlay, Hupe-Taste und Sound-Aufrufe nur funktional geprüft, nicht abgehört. |
| **Echte Handys** | Nicht getestet (nur Emulation). |
| **Handbremse/Drift** | Funktioniert (siehe 3.), im VM-Tempo nur qualitativ geprüft. |

---

## 5. Messwerte: Performance, Speicher, Chunks

Alle Werte im Headless-Chromium der VM mit Software-Renderer (SwiftShader) – **nicht** repräsentativ für echte Geräte mit GPU. Werte aus dem ersten Durchlauf (`3fc8bae`).

| Messung | Wert |
| --- | --- |
| Reale rAF-Bildrate, High, 1024×659 | 1,63 fps (7 Frames in 4,28 s) |
| Reale rAF-Bildrate, Low, 1024×640, 10 s | 1,88 fps (19 Frames in 10,1 s), während Fahrt |
| Gemeldete FPS (`getState().fps`) | 10–11,6 (gedeckelt, siehe K1; auf `b590e5d` ebenfalls 10 bei ~2 fps real) |
| Draw Calls / Dreiecke, Low | 163 Calls / 86.585 Dreiecke |
| Draw Calls / Dreiecke, High | 1 / 1 (Post-Processing-Quad, nicht aussagekräftig, siehe K2; auf `b590e5d` ebenfalls 1/1) |
| Welt-Speicher (High, Start, `3fc8bae`) | 284 Geometrien, 57 Texturen, 21 Chunks, 472 Meshes |
| Welt-Speicher (High, Start, `b590e5d`) | 223 Geometrien, 103 Texturen, 17 Chunks (später 21), 461 Meshes |
| Welt-Speicher (Low, nach Fahrt) | 330–355 Geometrien, 53–57 Texturen, 5 Chunks |
| JS-Heap (Low, 60 s Fahrt) | 65,0 MB → 64,7 MB (`performance.memory`) |
| Fahrzeug-/Verkehrs-Pools (60 s Fahrt) | Autos 52 Slots, Fußgänger 110 Slots – unverändert; Fahrzeuge 6; Polizeiautos 1 |
| Chunk-Leak-Test | 8 Teleportationen quer über die Karte (−150…+200 m): Chunks konstant 5 (Low), Geometrien 330 → 347 → 337, Texturen 47 → 53 (bleibt 53) – kein unbegrenztes Wachstum. Verkehr füllt sich nach Teleport wieder auf. |
| Zielregister | 19–108 Einträge je nach Position/Verkehr, fällt mit Despawn zurück – kein Leak. |
| Verkehr auf `b590e5d` (Start) | 23 Autos, 27 Fußgänger; 6 Fahrzeuge in der Fahrzeugliste (Startauto + 5 Weitere) |

**Fazit:** Kein Speicher-, Pool- oder Chunk-Leak gefunden. Die niedrige Bildrate liegt am Software-Renderer der VM.

---

## 6. Testskript / Wiederholung

- Skript: [`e2e/webgta-e2e.mjs`](../e2e/webgta-e2e.mjs), Anleitung: [`e2e/README.md`](../e2e/README.md).
- Es spielt denselben Ablauf automatisiert durch (Desktop + Touch 844×390/390×844 + Missionen), schreibt Screenshots nach `e2e/screenshots/` und alle Checks inklusive Erwartung/Ist nach `e2e/results/last-run.json`. Die Checks zu H3, M2 und K1 schlagen bewusst fehl, bis die Fehler behoben sind; H1, H2 und M1 werden inzwischen als korrekt erwartet.
- In dieser VM konnte das Skript nicht ausgeführt werden, weil dem lokalen Chromium Systembibliotheken fehlen (`libglib-2.0.so.0`); es wurde nur syntaktisch geprüft (`node --check`). Die Ergebnisse dieses Berichts stammen aus dem manuellen Durchlauf im Vorschau-Browser der VM mit denselben Schritten (Screenshots und Messwerte oben). Auf einem Rechner mit Playwright-Abhängigkeiten (`npx playwright install-deps chromium` oder Desktop-Linux) läuft das Skript direkt gegen den Dev-Server.

### Screenshot-Index (`e2e/screenshots/`)

| Datei | Inhalt |
| --- | --- |
| `01-startmenue.png` – `27-neustart-im-auto.png` | Erster Durchlauf auf `3fc8bae` (Details siehe unten) |
| `28-neue-main-laden.png` | Neuer Stand `b590e5d`: geladenes Startmenü „NEON BAY" mit Missions-Hinweis, 61/61 Assets, keine Fehler |
| `29-neue-main-start.png` | Frisches Spiel auf `b590e5d`: HUD `$500`, Rüstung 0, „Kestrel 9" 12/24, Tutorial, Minimap mit gelben Missionsmarkern |
| `30-neustart-neue-main.png` | H1 behoben: nach Neustart aus dem Auto zu Fuß am Start, HUD/Werte zurückgesetzt |
| `31-weiter-neue-main.png` | H2 behoben: „Weiter" nach Save-Änderung – HUD und Simulation zeigen `$1.234`, 61, 17, „Vesper MK-2" 7/50, 2 Sterne |
| `32-mission-checkpoint.png` | Nachtkurier: Checkpoint 1/3 (Toast, Fortschritt 33 %, Ziel Lagunenallee) |
| `33-mission-fertig.png` | Nachtkurier abgeschlossen: Toast „Mission geschafft: Nachtkurier – Paket 100 % · +$600", Geld `$1.634` |
| `35-mission-fehlgeschlagen.png` | Küstenjagd fehlgeschlagen: „Mission fehlgeschlagen: Fahrzeug zerstört" + „E drücken: Neustart direkt am Startpunkt." |

Erster Durchlauf (`3fc8bae`):

| Datei | Inhalt |
| --- | --- |
| `01-startmenue.png` | Startmenü (alter Stand) |
| `02-nach-spielen.png` | Spielstart mit HUD, Tutorial, Minimap |
| `03-sprint.png` | Sprint zu Fuß |
| `04-vor-einstieg.png`, `05-im-auto.png`, `06-fahren.png` | Einstieg, Fahrzeugkamera, Fahren |
| `07-nitro.png`, `08-handbremse.png`, `09-radio.png` | Nitro, Handbremse, Radio-Overlay |
| `10-kamera-maus.png` | Kamera per Maus gedreht (im Fahrzeug) |
| `11-pause.png`, `12-low-pause.png` | Pausenmenü, Preset Low + Lautstärke 40 % |
| `13-weiter-menue.png`, `14-weiter-geladen.png` | „Weiter" nach Neuladen, fortgesetztes Spiel |
| `15-schuss-ped.png` | Fahndung 1★ nach Treffer auf Fußgänger |
| `16-touch-start-844x390.png` – `21-touch-pause-portrait.png` | Touch-Start, Steuerung quer/hoch, Gas, Pause quer/hoch |
| `22-weiter-abgleich.png` | Alter H2-Befund (auf `b590e5d` behoben) |
| `23-neustart.png` | Neustart zu Fuß (HUD zurückgesetzt) |
| `24-nitro.png` | Nitro-Fahrt (129 km/h, Gang 5) |
| `25-touch-start-390x844.png` | Startmenü Hochformat |
| `26-frisch-schuss.png` | Alter M1-Befund (auf `b590e5d` behoben) |
| `27-neustart-im-auto.png` | Alter H1-Befund (auf `b590e5d` behoben) |
