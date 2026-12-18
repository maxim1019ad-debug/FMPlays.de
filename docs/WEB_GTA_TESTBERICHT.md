# Web GTA – Browser-Testbericht (End-to-End)

Stand: 18.12.2026 · Branch-Basis: `main` @ `3fc8bae` (Web GTA: Audio komplett) · Kein Produktivcode unter `src/webgta/` geändert.

## 1. Überblick

Das komplette Spiel wurde im echten Browser (Chromium, Vorschau-Domain der VM, Vite-Dev-Server Port 3005, `web-gta.html`) von Anfang bis Ende durchgespielt: Laden → Startmenü → zu Fuß → Fahrzeug → Kampf → Verkehr → Pause/Preset/Save → Neustart → Touch (844×390 und 390×844) → Performance/Speicher. Konsole, Seitenfehler und Netzwerkantworten wurden mitgeschrieben; an allen wichtigen Stellen entstanden Screenshots unter `e2e/screenshots/`.

**Ergebnis: 0 Blocker, 3 hohe, 2 mittlere, 2 kleine Fehler.** Das Spiel ist auf dem Desktop startbar und weitgehend spielbar (Fahren, Schießen, Fahndung, Verkehr, Save-Position, Touch-Steuerung mit „An"). Drei Kernfunktionen sind aber fehlerhaft: **Neustart aus dem Fahrzeug**, **vollständiges Laden des Spielstands („Weiter")** und **kurze Touch-Taps auf Aktionsknöpfe**.

**Umgebung:** Headless-Chromium der Freebuff-VM, Software-Renderer (SwiftShader), WebGL2. Reale Bildrate ~1,6–2,1 fps (siehe Abschnitt 5 – das ist die VM, kein Spielerfehler). Desktop-Viewport 1024×640; Touch-Kontexte 844×390 und 390×844 mit `hasTouch`/`isMobile`. Es gab **keine** Konsolenfehler, **keine** Seitenfehler und **keine** fehlgeschlagenen Netzwerkanfragen (auch nicht beim Neuladen).

**Missions-Modul und realistische Assets sind auf `origin/main` noch nicht vorhanden** (letzter Commit `3fc8bae`, kein `src/webgta/missions/`). Beides ist unten als „noch nicht da" vermerkt und nicht getestet.

---

## 2. Fehlerliste nach Schwere

### Blocker

Keine. Die Seite lädt, das Startmenü erscheint, „Spielen" startet, der Spieler bewegt sich, das Fahrzeug fährt, der Touch-Betrieb ist mit Modus „An" spielbar.

---

### HOCH

#### H1 – Neustart aus einem Fahrzeug heraus setzt Fahrzeug und Spieler nicht zurück

- **Repro:**
  1. Ins Startauto einsteigen (`F`), kurz fahren (`W`).
  2. `ESC` → Pausenmenü → **Neustart** → **Ja, neu starten**.
- **Erwartet:** Spieler steht zu Fuß am Startpunkt (−24, 10), Fahrzeug ist verlassen/gestoppt, HUD zeigt den Spieler-Status (kein Fahrzeug-Panel), Kamera/Figur sichtbar.
- **Tatsächlich:** Der Spieler bleibt im Fahrzeug `kestrel240_0` (`activeId: "kestrel240_0"`, `onFoot: false`, `rigVisible: false`, Fahrzeug-HUD bleibt sichtbar, das Auto steht weiter bei ca. (−21,4 / 7,5) statt am Start). Der Toast „Neustart – viel Glück!" erscheint, `player.controller` wurde zwar auf (−24, 10) teleportiert, ist aber ausgeblendet und wird nicht mehr aktualisiert, weil die Spielschleife weiter den Fahrzeug-Zweig ausführt. Im Spielstand steht `player.x/y/z = 0` (weil `updatePlayer` im Fahrzeug-Zweig nicht läuft).
- **Screenshot:** [27-neustart-im-auto.png](../e2e/screenshots/27-neustart-im-auto.png) (Auto-Kamera, 6 km/h, HUD „Fäuste ∞", Toast „Neustart")
- **Vermutete Stelle:** `src/webgta/main.ts` `onRestart` (Zeile 640–646) und `teleportPlayerToSpawn` (603–607) rufen nur `player.controller.teleport(...)` auf; `vehicles.manager.exitVehicle()` / `player.setOnFoot(true)` fehlt. `src/webgta/ui/GameUi.ts` `restart()` (248–266) setzt außerdem nur HUD/Save zurück, nicht die Simulation (Leben/Rüstung/Geld/Waffe/Fahndung).
- **Fix-Hinweis:** Bei Neustart wie bei `onStartNew` prüfen: wenn `vehicles.manager.active`, `exitVehicle()` + `player.setOnFoot(true)`; danach Spieler-Zustand (Gesundheit, Rüstung, Geld, Waffen, Munition, Fahndung) aus dem Save-Standard in `PlayerController`, `CombatSystem` und `PoliceSystem` schreiben. `teleportPlayerToSpawn` sollte im Fahrzeug-Zweig nicht auf `save.updatePlayer` mit 0-Werten laufen.

#### H2 – „Weiter" stellt den Spielstand nur im HUD und an der Position wieder her, nicht in der Simulation

- **Repro:**
  1. Spielstand in `localStorage['nebelhafen.save.v1']` setzen/ändern: `player.x=12, z=22, health=61, armor=17, cash=1234`, `weapons.active='smg'`, `slots.smg={magazine:7, reserve:50}`, `wanted={level:2, heat:30, inPursuit:true}`, `time={hours:9.5}`.
  2. Seite neu laden → **Weiter** klicken.
- **Erwartet:** Spieler hat 61 Leben, 17 Rüstung, 1234 $, SMG mit 7/50, Fahndung 2★/Heat 30.
- **Tatsächlich:** Position (12, 22) und Uhrzeit (9,52) stimmen, das HUD zeigt `$1.234`, Leben 61, Rüstung 17, „Maschinenpistole 7/50". Die echte Simulation bleibt aber auf den Startwerten: `player.controller.getStats()` = `{health:100, armor:50, cash:500}`, `combat.getHudState()` = `pistol 12/60`, `police.getDebugState()` = `level 0, heat 0` (die Fahndungssterne im HUD werden sofort wieder auf 0 überschrieben). Sobald der Spieler Schaden nimmt oder schießt, springt das HUD auf die falschen Startwerte.
- **Screenshot:** [22-weiter-abgleich.png](../e2e/screenshots/22-weiter-abgleich.png) (HUD `$1.234 / 61 / 17 / Maschinenpistole 7/50`, aber 0 Sterne und Standard-Simulation)
- **Vermutete Stelle:** `src/webgta/main.ts` `onContinue` (629–639) übernimmt nur Position, Blickrichtung und Uhrzeit; `src/webgta/ui/GameUi.ts` `continueGame()` (186–201) und `applySaveState` in `src/webgta/ui/Hud.ts` (303–312) schreiben nur ins HUD. Ein Abgleich mit `player.controller`, `player.combat` (`equip`, `setAmmo`) und `police`/`WantedSystem` fehlt komplett (auch `onStartNew`/`onRestart`).
- **Fix-Hinweis:** Eine gemeinsame Funktion „Save → Simulation anwenden" bauen (Gesundheit/Rüstung/Geld/Ausdauer, Waffe + Munition je Slot, Fahndung/Heat, ggf. Fahrzeug) und aus `onStartNew`, `onContinue`, `onRestart` aufrufen; das HUD danach aus der Simulation speisen statt umgekehrt.

#### H3 – Touch: kurze Taps auf Aktionsknöpfe (EIN/AUS, WAFFE, …) gehen verloren

- **Repro (Touch-Modus „An", Viewport 844×390):**
  1. Neben dem Startauto stehen, **EIN/AUS** kurz antippen (normaler Tap, ca. 50–150 ms) → nichts passiert, Spieler bleibt zu Fuß.
  2. **EIN/AUS** 900 ms halten → Spieler steigt ein.
  3. **WAFFE** zweimal kurz antippen → Waffe wechselt nicht (bleibt „Pistole").
  4. **WAFFE** 900 ms halten → Waffe wechselt („Pistole" → „Maschinenpistole").
- **Erwartet:** Jeder Tap löst die Aktion genau einmal aus – unabhängig davon, wie lange der Finger auf dem Knopf bleibt.
- **Tatsächlich:** Nur gehaltene Berührungen wirken. Kurze Taps werden verworfen, wenn `pointerdown` und `pointerup` vor dem nächsten Spiel-Update liegen. Auf langsamen Geräten (niedrige FPS, Ruckler) kann das regelmäßig passieren; auf dem Software-Renderer der VM (~2 fps) praktisch immer. Betroffen sind alle virtuellen Aktionsknöpfe, die `wasPressed` nutzen: EIN/AUS, WAFFE, NACHLADEN, SPRUNG, FEUER (Einzelschuss), ZIELEN.
- **Screenshot:** keiner nötig (Zustandsmessung; Layout siehe [17-touch-landscape.png](../e2e/screenshots/17-touch-landscape.png))
- **Vermutete Stelle:** `src/webgta/core/InputManager.ts` `setVirtualAction` (293–324): Beim Loslassen wird `virtualPressed.delete(action)` (Zeile 315) aufgerufen, obwohl die Aktion im laufenden Frame noch nicht als `wasPressed` gelesen wurde. `src/webgta/ui/TouchControls.ts` `handleButtonUp` (ca. 230–255) löst direkt danach `setVirtualAction(..., false)` aus. Tastatur ist nicht betroffen (`releaseCode` löscht `pressedActions` nicht).
- **Fix-Hinweis:** Virtuelle Presse wie Tastendrücke puffern: `virtualPressed` erst in `endFrame()` löschen (nicht beim Loslassen); optional Tap-Latch (Pressed bleibt bis mindestens ein Update-Zyklus vergangen ist).

---

### MITTEL

#### M1 – Frisches Spiel/Neustart: HUD und Spielstand zeigen „Fäuste", das Kampfsystem hat aber die Pistole

- **Repro:**
  1. `localStorage` leeren, Seite laden, **Spielen** klicken.
  2. HUD oben rechts ablesen: „Fäuste ∞", Spielstand `weapons.active = "fists"`.
  3. Einmal mit der linken Maustaste schießen (ohne Waffenwechsel).
- **Erwartet:** Erster Schuss ist ein Faustschlag (oder HUD zeigt von Anfang an die Pistole, wenn die Pistole die Startwaffe sein soll).
- **Tatsächlich:** Das Kampfsystem startet fest mit `current = 'pistol'`; der Klick feuert einen Pistolenschuss: Munition 12 → 11, HUD springt auf „Pistole 11/60", Fahndung +5 Heat. Der Save enthält weiter `active: "fists"` (bis zum nächsten Autosave), HUD und Simulation sind also widersprüchlich.
- **Screenshot:** [26-frisch-schuss.png](../e2e/screenshots/26-frisch-schuss.png) (nach dem ersten Schuss: „Pistole 11/60").
- **Vermutete Stelle:** `src/webgta/player/CombatSystem.ts` Zeile 83 (`private current: WeaponId = 'pistol'`) vs. `src/webgta/save/SaveManager.ts` Standard `weapons.active: 'fists'` (Zeile 184) und `src/webgta/ui/Hud.ts` `applySaveState`. Es gibt keinen Abgleich Save → `CombatSystem` (siehe H2). Auch nach `Neustart` bleibt `combat.weaponId = 'pistol'`, während das HUD „Fäuste" zeigt.
- **Fix-Hinweis:** Startwaffe einheitlich festlegen und beim Spielstart/Neustart/Weiter `combat.equip(...)` + `combat.setAmmo(...)` aus dem Save aufrufen (siehe H2).

#### M2 – Touch-Steuerung „Auto" bleibt auf Touch-Geräten ohne mobile User-Agent-Kennung unsichtbar

- **Repro:** Touch-Kontext (Viewport 844×390, `hasTouch: true`, `isMobile: true`; `matchMedia('(pointer: coarse)')` = true, `navigator.maxTouchPoints` = 1, User-Agent aber Desktop-Chrome der VM). Startmenü → **Spielen** (Einstellung „Touch-Steuerung: Auto").
- **Erwartet:** Da das Gerät Touch hat (coarse pointer), erscheinen Joystick und Buttons automatisch – so wie es der Fallback in `GameUi` vorsieht (`pointer: coarse` bzw. `maxTouchPoints > 0`).
- **Tatsächlich:** `window.__webgta.ui.touchDevice === false`, `.wg-ctl` bleibt `data-visible="false"`, alle Buttons haben 0×0 Größe, das Spiel ist ohne Tastatur nicht bedienbar. Erst **Touch-Steuerung → „An"** im Startmenü (oder Pausenmenü) blendet die Steuerung ein. Ursache: `main.ts` übergibt `touchDevice: device.mobile`; `readDeviceInfo()` in `GraphicsPresets.ts` (136–139) erkennt „mobil" nur an `userAgentData.mobile`/UA-Text (`Android|iPhone|iPad|…`) – der robustere Fallback in `GameUi` (`typeof options.touchDevice === 'undefined' ? pointer:coarse || maxTouchPoints > 0 : options.touchDevice`) wird dadurch nie genutzt. Auf echten Android-/iOS-Geräten enthält der UA „Android"/„iPhone", dort sollte „Auto" funktionieren (auf echtem Gerät nicht geprüft); betroffen sind Emulatoren, DevTools ohne UA-Umschaltung, Windows-Tablets und Touch-Laptops.
- **Screenshot:** [16-touch-start-844x390.png](../e2e/screenshots/16-touch-start-844x390.png) (Startmenü im Touch-Viewport, „Touch-Steuerung" unten), [17-touch-landscape.png](../e2e/screenshots/17-touch-landscape.png) (Steuerung nach Umschalten auf „An").
- **Vermutete Stelle:** `src/webgta/main.ts` Zeile 625 (`touchDevice: device.mobile`), `src/webgta/gfx/GraphicsPresets.ts` `readDeviceInfo` (130–147), `src/webgta/ui/GameUi.ts` Konstruktor (touchDevice-Ermittlung).
- **Fix-Hint:** Touch-Erkennung nicht nur am UA festmachen: `device.mobile || matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0` (oder `touchDevice` in `main.ts` weglassen und den `GameUi`-Fallback nutzen).

---

### KLEIN

#### K1 – FPS-Anzeige des Spiels ist bei 10 gedeckelt (irreführend auf langsamen Geräten)

- **Repro:** Spiel starten, echte Bildrate per `requestAnimationFrame` über 10 s zählen und `window.__webgta.getState().fps` vergleichen.
- **Erwartet:** Angezeigte FPS entsprechen ungefähr der echten Bildrate (z. B. 2 fps).
- **Tatsächlich:** Echte Bildrate 1,63 fps (High) bzw. 1,88–2,1 fps (Low, 10 s während der Fahrt), `getState().fps` meldet konstant 10–11,6. Ursache: `GameLoop.advance()` klemmt das reale Delta auf `maxFrameDelta = 0,1 s` und berechnet daraus `instantFps = 1 / clampedReal` (min. 10). Das ist nur eine Anzeige-/Diagnose-Ungenauigkeit, kein Gameplay-Fehler (das Delta-Clamping selbst ist gewollt).
- **Screenshot:** keiner (Messwerte in Abschnitt 5).
- **Vermutete Stelle:** `src/webgta/core/GameLoop.ts` Zeilen 167–175.
- **Fix-Hinweis:** FPS aus dem ungeklemmten Delta (oder aus der rAF-Zeitdifferenz) berechnen und nur die Simulation klemmen.

#### K2 – Draw-Call-Auswertung über `renderer.info` auf High nicht aussagekräftig (1 Call / 1 Dreieck)

- **Repro:** Auf Preset High `window.__webgta.getState().drawCalls/triangles` abfragen.
- **Erwartet:** Aussagekräftige Werte für Diagnose/Performance.
- **Tatsächlich:** High liefert `drawCalls: 1, triangles: 1` (das ist der letzte Fullscreen-Quad des Post-Processing/OutputPass, weil `renderer.info` zwischen den Composer-Pässen zurückgesetzt wird). Auf Low (ohne Composer) sind die Werte plausibel: 163 Calls, 86.585 Dreiecke.
- **Screenshot:** keiner.
- **Vermutete Stelle:** `src/webgta/main.ts` `getState()` (ca. 666–684) liest `renderer.renderer.info.render` nach dem Frame; `src/webgta/gfx/PostProcessing.ts`.
- **Fix-Hinweis:** Werte im Renderer pro Frame vor dem Output-Pass/Reset einsammeln und im State bereitstellen (oder `info.autoReset = false` und manuell zurücksetzen).

#### K3 – Startmenü im Querformat 844×390 zeigt eine interne Scrollleiste (kosmetisch)

- **Repro:** Viewport 844×390, Startmenü öffnen.
- **Erwartet:** Panel passt ohne Scrollleiste.
- **Tatsächlich:** Panel 560×362 bei y=14 (innerhalb 390), aber der Inhalt ist minimal höher als der sichtbare Bereich → rechts im Panel erscheint eine schmale Scrollleiste. Alle Knöpfe sind sichtbar und antippbar (Tap „Spielen" und Touch-Modus „An" funktionierten).
- **Screenshot:** [16-touch-start-844x390.png](../e2e/screenshots/16-touch-start-844x390.png)
- **Vermutete Stelle:** `src/webgta/ui/ui.css` `@media (max-height: 460px)` (Zeile 1042 ff.) / `.wg-menu-panel--start`.

---

## 3. Was funktioniert hat (geprüft)

**1. Laden / Start**
- Seite lädt (im Software-Renderer der VM ca. 12 s), Ladeoverlay verschwindet, Fehleroverlay bleibt aus, Startmenü erscheint. Keine Konsolenfehler, keine Seitenfehler, keine fehlgeschlagenen Anfragen/404er (Initial-Load und Neuladen).
- „Spielen" startet das Spiel; Canvas füllt den Viewport (1024×640 bzw. 1024×659 in der Vorschau). Preset-Erkennung wählte in der VM „high", auf Wunsch „low" umschaltbar.

**2. Startzustand / Bewegung zu Fuß**
- Spieler startet zu Fuß bei (−24, 10), Startauto `kestrel240_0` steht bei (−24, 7,5) daneben. HUD sichtbar: `$500`, Leben 100, Rüstung 50, Waffe, Minimap 164×164, Tutorial-Hinweis (Desktop-Text). Minimap-Canvas ist vollständig gefüllt (≥50 Farben) und zeigt Straßenblöcke, Spielerpfeil und Zielmarkierung.
- WASD bewegt frei (W wird korrekt vom Startauto gestoppt: Spieler bleibt bei z≈9,31 = Auto-Heck − Spielerradius), Sprint (Shift) setzt `sprinting=true` und senkt Ausdauer (100 → 86), Sprung hebt von y=0 auf 0,77 m und landet wieder.
- Wandkollision: frontal gegen ein Bauwerk gelaufen → stoppt exakt bei 0,36 m Abstand (Spielerradius), kein Durchlaufen.

**3. Fahrzeug**
- `F` steigt ins Startauto ein (Auto verschwindet als Fußgänger-Rig, Fahrzeug-HUD erscheint) und wieder aus (Spieler steht neben dem Auto, Rig sichtbar, HUD wechselt zurück). Ein- und Aussteigen mit Touch-Knopf funktioniert bei 900 ms Halten.
- `W/S/A/D` fahren/rückwärts/lenken; HUD zeigt Tempo und Gang (z. B. 129 km/h, Gang 5). Drittes Fahrzeug ist im Bild sichtbar (Motor/Chassis, Räder, Fahrerperspektive).
- Nitro (Shift): 28,7 → 70,2 km/h, Nitro sinkt 1,0 → 0,83, HUD-Nitrobalken folgt (40 %). Handbremse + Lenken (Space + D): `drifting=true`, Auto bricht seitlich aus. Crashes beschädigen das Auto (100 → 45/35/32 bei Wandkontakt).
- Radio: `R` wechselt Sender (Overlay „Radio · Neonwelle 98.6 …" → „Radio · Hafenloft 87.9 …"), `M` schaltet stumm („Radio stumm · Hafenloft 87.9"). `H` (Hupe) ohne Fehler; Audio selbst war im Headless-Browser nicht hörbar prüfbar.
- Kamera dreht mit Maus (Rechtsklick-Ziehen: Kamerarotation und -position ändern sich, Screenshot [10-kamera-maus.png](../e2e/screenshots/10-kamera-maus.png)).

**4. Kampf / Fahndung**
- Waffenwechsel `1–4` und `Q` funktioniert, HUD-Name und Munition folgen (Fäuste ∞, Pistole 12/60, Maschinenpistole 30/120, Schrotflinte 6/24).
- Schuss per Linksklick: Munition 12 → 11, HUD „11/60", Mündungsfeuer/Heat +5. Nachladen mit `R`: `reloading=true`, danach Magazin 12, Reserve 59 (dauerte im Software-Renderer real einige Sekunden, weil die Simulation nur ~0,17 s pro realer Sekunde läuft).
- Treffer auf Fußgänger über das Zielregister: 2 Pistolenschüsse → `pedsDown: 1`, Fahndung Heat 17, Level 1, `inPursuit: true`, HUD-Stern aktiv + Puls-Klasse ([15-schuss-ped.png](../e2e/screenshots/15-schuss-ped.png)).
- Treffer auf NPC-Auto über das Zielregister: 3 Schüsse → Fahrzeugleben 100 → 34, Hitmarker/Heat.
- Fahndung kühlt ab: Heat 17 → 15,2 → … → 9,2, Level 1 → 0, HUD-Stern verschwindet, `inPursuit: false` (nach Ruhephase ohne Polizeisicht).

**5. Verkehr / Fußgänger / Presets**
- Autos und Fußgänger sind sichtbar (Screenshots 02, 06, 17, 22, 26, 27). Hoch: max. 52 Autos / 110 Fußgänger (aktiv 51/110), Low: max. 18 Autos / 38 Fußgänger (aktiv 11–20 inkl. Flucht/Wracks, 38 Fußgänger).
- Ampeln: In einer 8-s-Stichprobe (Low, Zeitraffer über `timeScale`) standen 1–3 Autos mit Tempo 0 an signalisierten Haltelinien (`laneS` 62,8–64,2 von 67,7, `signalized:true`) und fuhren danach wieder an; übrige Autos fuhren mit 7–11 m/s.
- Keine NPC-Autos/Fußgänger in Gebäude-Kollisionsboxen: Stichprobe im Umkreis 70 m (3 Autos, 15 Fußgänger) → 0 Treffer in Boxen.
- Preset-Wechsel auf Low im Pausenmenü: Verkehrsgrenzen und -anzahl ändern sich, Einstellung wird in `webgta.settings.v1` und im Save gespeichert, kein Absturz/Fehler. Chunk-Anzahl bleibt konstant (Low 5, High 21).

**6. HUD / Menü / Save**
- `ESC` öffnet Pause, `ESC` schließt sie; Neustart-Dialog mit Bestätigung („Wirklich neu starten? …", Ja/Abbrechen) funktioniert; auf freier Strecke setzt Neustart Position (−24, 10), Uhrzeit 17,5, HUD `$500`/Fäuste, Tutorial und Toast „Neustart – viel Glück!".
- Grafik-Preset im Pausenmenü umschaltbar (Low/Medium/High, aktiver Knopf markiert), Lautstärke-Regler ändert Wert und Label (70 % → 40 %, `save.state.settings.volume = 0.4`).
- Pause schreibt `localStorage['nebelhafen.save.v1']` (Version 1, 852 Bytes, Schlüssel u. a. `player`, `weapons`, `wanted`, `vehicle`, `time`, `missions`, `settings`). Nach Neuladen erscheint „Weiter" samt Hinweis; „Weiter" setzt Position (12/22 bzw. 53,1/5,2), Uhrzeit (9,5), Preset Low, Lautstärke 40 % und zeigt das Tutorial. (Welche Teile dabei nur im HUD landen, siehe H2.)
- Pause-Button oben links funktioniert per Klick und Touch.

**7. Touch (mit Modus „An")**
- 844×390: Joystick (108×108) + 10 Buttons (56×42, FEUER 117×42) sichtbar, alle innerhalb des Viewports, keine Überlappung untereinander, Minimap (112×112) oberhalb des Joysticks ohne Überlappung. 390×844: Joystick 128×128, Buttons 62×50 (FEUER 130×50), gleiche Prüfung bestanden.
- Gas-Button gehalten bewegt den Spieler (z 10 → 5,09; Hochformat z 6,08 → 4,4) und das Auto (Einsteigen per 900-ms-Halten, danach Gas → Fahrzeug fährt). Joystick nach oben ziehen bewegt den Spieler und verschiebt den Knopf sichtbar (`translate(0px, -35px)`).
- Startmenü und Pausenmenü sind antippbar („Spielen", Touch-Modus „An", Pause-Button, „Weiter"); Startmenü passt im Hochformat 390×844 vollständig (Panel 362×398, alle Elemente im Viewport).
- Screenshots: [17-touch-landscape.png](../e2e/screenshots/17-touch-landscape.png), [18-touch-gas.png](../e2e/screenshots/18-touch-gas.png), [19-touch-pause-landscape.png](../e2e/screenshots/19-touch-pause-landscape.png), [20-touch-portrait.png](../e2e/screenshots/20-touch-portrait.png), [21-touch-pause-portrait.png](../e2e/screenshots/21-touch-pause-portrait.png), [25-touch-start-390x844.png](../e2e/screenshots/25-touch-start-390x844.png).

**8. Assets**
- Die vorhandene Welt lädt 49/49 Assets, `assetsFailed: []`. Keine 404er oder fehlgeschlagenen Requests. Realistische Assets (neue Texturen/Modelle) sind auf `origin/main` noch nicht vorhanden.

---

## 4. Noch nicht vorhanden / nicht prüfbar

| Punkt | Status |
| --- | --- |
| **Missionen** (Startpunkt, Start, Checkpoints, Abschluss, Belohnung, Fehlschlag) | **Noch nicht da.** Kein `src/webgta/missions/` auf `origin/main` (`3fc8bae`), kein `window.__webgta.missions`, keine Missions-Startmarker in der Welt. HUD und EventBus sind vorbereitet (`onMissionUpdate`), aber es gibt nichts zu starten. Bitte erneut testen, sobald der Missions-Chat gepusht hat. |
| **Realistische Assets** | **Noch nicht da** auf `origin/main`. Bisherige Welt-Assets laden fehlerfrei (49/49, keine 404er). |
| **Audio-Hörbarkeit** | Headless-Browser ist stumm; Radio-Overlay, Hupe-Taste (ohne Fehler) und Sound-Aufrufe wurden nur funktional geprüft, nicht abgehört. |
| **Echte Handys** | Nicht getestet (nur Emulation). Auf echten Android-/iOS-Geräten sollte „Auto" wegen der UA-Erkennung funktionieren (M2). |
| **Handbremse/Drift** | Funktioniert (siehe 3.), aber im VM-Tempo nur qualitativ geprüft. |

---

## 5. Messwerte: Performance, Speicher, Chunks

Alle Werte im Headless-Chromium der VM mit Software-Renderer (SwiftShader) – **nicht** repräsentativ für echte Geräte mit GPU.

| Messung | Wert |
| --- | --- |
| Reale rAF-Bildrate, High, 1024×659 | 1,63 fps (7 Frames in 4,28 s) |
| Reale rAF-Bildrate, Low, 1024×640, 10 s | 1,88 fps (19 Frames in 10,1 s), während Fahrt |
| Gemeldete FPS (`getState().fps`) | 10–11,6 (gedeckelt, siehe K1) |
| Draw Calls / Dreiecke, Low | 163 Calls / 86.585 Dreiecke |
| Draw Calls / Dreiecke, High | 1 / 1 (Post-Processing-Quad, nicht aussagekräftig, siehe K2) |
| Welt-Speicher (High, Start) | 284 Geometrien, 57 Texturen, 21 Chunks, 472 Meshes |
| Welt-Speicher (Low, nach Fahrt) | 330–355 Geometrien, 53–57 Texturen, 5 Chunks |
| JS-Heap (Low, 60 s Fahrt) | 65,0 MB → 64,7 MB (`performance.memory`) |
| Fahrzeug-/Verkehrs-Pools (60 s Fahrt) | Autos 52 Slots, Fußgänger 110 Slots – unverändert; Fahrzeuge 6; Polizeiautos 1 |
| Chunk-Leak-Test | 8 Teleportationen quer über die Karte (−150…+200 m): Chunks konstant 5 (Low), Geometrien 330 → 347 → 337, Texturen 47 → 53 (bleibt 53) – kein unbegrenztes Wachstum. Verkehr füllt sich nach Teleport wieder auf (Autos 0 → 11, Fußgänger 5 → 27). |
| Zielregister | 19–108 Einträge je nach Position/Verkehr, fällt mit Despawn zurück – kein Leak. |

**Fazit:** Kein Speicher-, Pool- oder Chunk-Leak gefunden. Die niedrige Bildrate liegt am Software-Renderer der VM.

---

## 6. Testskript / Wiederholung

- Skript: [`e2e/webgta-e2e.mjs`](../e2e/webgta-e2e.mjs), Anleitung: [`e2e/README.md`](../e2e/README.md).
- Es spielt denselben Ablauf automatisiert durch (Desktop + Touch 844×390/390×844), schreibt Screenshots nach `e2e/screenshots/` und alle Checks inklusive Erwartung/Ist nach `e2e/results/last-run.json`. Die Checks zu H1, H2, H3, M1, M2 und K1 schlagen bewusst fehl, bis die Fehler behoben sind.
- In dieser VM konnte das Skript nicht ausgeführt werden, weil dem lokalen Chromium Systembibliotheken fehlen (`libglib-2.0.so.0`); es wurde nur syntaktisch geprüft (`node --check`). Die Ergebnisse dieses Berichts stammen aus dem manuellen Durchlauf im Vorschau-Browser der VM mit denselben Schritten (Screenshots und Messwerte oben). Auf einem Rechner mit Playwright-Abhängigkeiten (`npx playwright install-deps chromium` oder Desktop-Linux) läuft das Skript direkt gegen den Dev-Server.

### Screenshot-Index (`e2e/screenshots/`)

| Datei | Inhalt |
| --- | --- |
| `01-startmenue.png` | Startmenü |
| `02-nach-spielen.png` | Spielstart mit HUD, Tutorial, Minimap |
| `03-sprint.png` | Sprint zu Fuß |
| `04-vor-einstieg.png`, `05-im-auto.png`, `06-fahren.png` | Einstieg, Fahrzeugkamera, Fahren |
| `07-nitro.png`, `08-handbremse.png`, `09-radio.png` | Nitro, Handbremse, Radio-Overlay |
| `10-kamera-maus.png` | Kamera per Maus gedreht (im Fahrzeug) |
| `11-pause.png`, `12-low-pause.png` | Pausenmenü, Preset Low + Lautstärke 40 % |
| `13-weiter-menue.png`, `14-weiter-geladen.png` | „Weiter" nach Neuladen, fortgesetztes Spiel |
| `15-schuss-ped.png` | Fahndung 1★ nach Treffer auf Fußgänger |
| `16-touch-start-844x390.png` … `21-touch-pause-portrait.png` | Touch-Start, Steuerung quer/hoch, Gas, Pause quer/hoch |
| `22-weiter-abgleich.png` | H2: HUD zeigt Save-Werte, Simulation Standard |
| `23-neustart.png` | Neustart zu Fuß (HUD zurückgesetzt) |
| `24-nitro.png` | Nitro-Fahrt (129 km/h, Gang 5) |
| `25-touch-start-390x844.png` | Startmenü Hochformat |
| `26-frisch-schuss.png` | M1: erster Schuss im frischen Spiel (Pistole statt Fäuste) |
| `27-neustart-im-auto.png` | H1: nach Neustart noch im Fahrzeug |
