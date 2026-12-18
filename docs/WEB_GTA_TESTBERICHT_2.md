# Web GTA – Browser-Testbericht Runde 2

**Stand:** 18.12.2026  
**Gegenstand:** Neue Funktionen seit Runde 1 (`1bfd0ad`) und Touch-Fix (`af69e73`): Läden, Taxi-Job „Nachtfahrt“, 25 Kiezpakete, Missionen „Schattenfahrt“ und „Heisse Ware“, 12 Erfolge + Statistik + Zielhilfe-Toggle, Hilfe-Knopf „?“, Radio-Knopf, analoger Joystick, Touch-Layout.  
**Getestete Stände:**
- Vollständiger Funktionslauf auf `4789264` (Basis dieses Chats).
- Nach `git pull --rebase` auf `5417ddd` (parallele Commits `7b3949c`, `90a737b`, `683d98a`, `68514e5`, `5417ddd`): alle gemeldeten Punkte und die Performance erneut geprüft. **Drei Fehler aus dem ersten Lauf sind dort bereits behoben** (siehe „Im parallelen Commit behoben“).
- **Geprüft auf:** Vite-Dev-Server, `/web-gta.html`, Cloud-Browser (Chromium/Playwright über `preview_playwright`), Preset `low`, 1024×640 (Desktop), 844×390 und 390×844 (Touch).
- **Nicht geändert:** kein Produktivcode unter `src/webgta/`.

## Testumgebung und Grenzen

- **Lokales Chromium fehlt:** `npx playwright install chromium` wurde ausgeführt, der Headless-Browser startet in der VM aber nicht (`libglib-2.0.so.0`, `libnss3.so` fehlen). Deshalb lief die Browser-Prüfung über den Cloud-Browser. Das Testskript `e2e/webgta-features.mjs` wurde nur mit `node --check` geprüft (`exit 0`), nicht lokal ausgeführt.
- **Bilder/Modelle blockiert:** In den Funktionsprüfungen wurden `.webp/.jpg/.jpeg/.png/.hdr/.exr` abgebrochen, weil der Software-Renderer sonst sehr langsam ist. Die Spiellogik, Modelle (`.glb`), UI, Touch, Missionen und Save liefen vollständig. **Zusätzlich** gab es auf `4789264` einen Ladecheck **ohne** Blockierung (siehe „Was funktioniert“).
- **Niedrige Bildrate im Cloud-Browser:** ca. 3 fps. Zeitabhängige Effekte (Lenkungs-Glättung, Timer, 3-s-Halten) wurden deshalb mit großzügigen Wartezeiten bzw. gezielten Debug-Werten geprüft. Die FPS-Zahlen sind **keine** Aussage über echte Hardware.
- **Debug-Schnittstelle:** `window.__webgta` nur zum Teleportieren/Setup (Positionen, Geld, Fahndung, Zeitlupe, Paket-Vorbelegung). Käufe, Türen, Tasten, Touch und Missionen wurden über die echte Eingabe ausgelöst.
- **Screenshots:** `e2e/screenshots/f2-*.png`. Screenshots mit `-neu` zeigen den Stand `5417ddd`; die übrigen den Stand `4789264`.

---

## Fehlerliste nach Schwere (Stand `5417ddd`)

### Blocker

Keine.

### Hoch

Keine. (Der frühere Hoch-Fehler H1 ist in `68514e5` behoben – siehe unten.)

### Mittel

#### M1 – ESC im Laden öffnet gleichzeitig das Pausenmenü

- **Repro:** An einem Laden (z. B. Eisen & Oel, `(246, -200)`) E drücken, dann ESC.
- **Erwartet:** Das Laden-Panel schließt sich, das Spiel läuft weiter.
- **Tatsächlich:** Laden-Panel schließt (`panelOpen=false`), aber das Pausenmenü geht zusätzlich auf (`isPaused=true`, `.wg-menu--pause` sichtbar). Der Spieler landet ungewollt in der Pause. Auf `5417ddd` erneut bestätigt.
- **Screenshot:** `e2e/screenshots/f2-13-esc-laden-pause.png`
- **Vermutete Stelle:** `src/webgta/gameplay/Shops.ts` – `handleKeyDown()` (ca. Z. 128–142) schließt bei Escape, ruft aber kein `stopPropagation()`/`preventDefault()`; `src/webgta/ui/GameUi.ts` – globaler `handleKeyDown` (ca. Z. 79–100) pausiert zusätzlich.

#### M2 – Missions-Hinweis auf Touch nicht antippbar

- **Repro:** Touch-Kontext, an einen Missionsstart gehen (z. B. `(-160, -80)` für „Nachtkurier“), Hinweis „E drücken: ‚Nachtkurier‘ starten …“ antippen.
- **Erwartet:** Der Hinweis startet die Mission (wie Laden- und Taxi-Hinweis, die `BUTTON`-Elemente sind).
- **Tatsächlich:** Der Hinweis ist ein `DIV.wg-toast` mit `pointer-events: none`; der Tap bewirkt nichts (`activeId=null`). Nur der Umweg über den Ein/Aus-Button (oder E) startet die Mission. Auf `5417ddd` erneut bestätigt.
- **Screenshot:** `e2e/screenshots/f2-45-touch-mission.png`
- **Vermutete Stelle:** `src/webgta/ui/Hud.ts` – Toasts (ca. Z. 256, 295) bzw. Missions-Prompt in `src/webgta/missions/MissionSystem.ts` (ca. Z. 672–680); im Gegensatz zu `Shops.ts`/`Extras.ts` gibt es keinen klickbaren Button mit Handler.

### Klein

#### K1 – Statistik „Distanz“ und „Spielzeit“ bleiben immer 0

- **Repro:** Längere Zeit laufen/fahren, Pausenmenü öffnen, Statistik ansehen.
- **Erwartet:** Distanz > 0 m, Spielzeit > 0:00 min.
- **Tatsächlich:** Pause zeigt „Distanz 0 m“ und „Spielzeit 0:00 min“, obwohl im Test mehrere Hundert Meter gefahren und mehrere Minuten gespielt wurden. `save.state.stats.distanceM` und `playTimeSec` bleiben 0. (Missionen, Kiezpakete, Taxifahrten, Geld, Fahndung werden korrekt gezählt.) Auf `5417ddd` erneut bestätigt.
- **Screenshot:** `e2e/screenshots/f2-35-pause-erfolge-unten.png`
- **Vermutete Stelle:** `src/webgta/save/SaveManager.ts` – `updateStats()` (ca. Z. 800) wird für `distanceM`/`playTimeSec` nur in Tests aufgerufen; in der Laufzeit (`main.ts`/Player/Vehicle) fehlt der Aufruf bzw. das Fortschreiben.

#### K2 – Radio-Overlay bleibt im Pausenmenü sichtbar und überlagert die Statistik

- **Repro:** Pausenmenü öffnen (ESC), während das Radio-Overlay „Radio aus · R = Sender wechseln“ sichtbar ist.
- **Erwartet:** Im Pausenmenü ist das Radio-Overlay ausgeblendet oder liegt nicht über dem Menü.
- **Tatsächlich:** Der Badge ist zwar ausgeblendet, das Overlay `.wg-audio-radio` bleibt aber sichtbar (`display:block`, Text „Radio aus · R = Sender wechseln“, Box ca. `x=384, y=446, 257×36`) und liegt über dem Pausenmenü/der Statistik. Auf `5417ddd` erneut bestätigt.
- **Screenshot:** `e2e/screenshots/f2-34-pause-erfolge.png`, `e2e/screenshots/f2-52-pause-neu.png`
- **Vermutete Stelle:** `src/webgta/audio/GameAudio.ts` – Overlay (ca. Z. 120–170) ohne Pause-Sichtbarkeitssteuerung; `src/webgta/ui/ui.css` (z-index).

#### K3 – Schattenfahrt-Startpunkt liegt auf einer Bordsteinkreuzung

- **Repro:** Spieler zu `(-160, -240)` teleportieren, Kollider im Umkreis 0,4 m abfragen.
- **Erwartet:** Startpunkt liegt auf freier, begehbarer Fläche (wie bei Läden und Taxistand: 0 Kollider).
- **Tatsächlich:** 4 Kollider vom Typ `curb` (Bordsteinkanten, 0,3 m breite Streifen) im Umkreis 0,4 m, `groundY=0` (auf `4789264` waren es 8). Es sind keine Gebäude; der Start per E funktioniert und der Spieler kann den Punkt erreichen. Rein kosmetisch/Platzierung, kein Blocker. Auf `5417ddd` erneut bestätigt.
- **Vermutete Stelle:** Startkoordinate `(-160, -240)` in `src/webgta/missions/missionsData.ts` bzw. `MissionSystem.ts` liegt exakt auf der Straßenkreuzung.

---

## Im parallelen Commit behoben (auf `5417ddd` nachgeprüft)

Diese drei Punkte waren auf `4789264` Fehler und sind auf `5417ddd` nicht mehr reproduzierbar. Die alten Screenshots bleiben als Nachweis des früheren Zustands liegen; die neuen `-neu`-Screenshots zeigen den jetzigen Zustand.

1. **Früher H1 (hoch): „Weiter“ bei aktiver Mission „Heisse Ware“ bricht die Mission.**
   - Auf `4789264`: Nach Reload saß der Spieler in neuem `viperaRS_6`, Mission erwartete alten `viperaRS_7` am Start, `heistEntered=false`, Garage ohne Abschluss. Screenshots `f2-39-heist-weiter.png`, `f2-40-heist-weiter-garage-ohne-erfolg.png`.
   - Auf `5417ddd` (`68514e5`): Nach Reload/„Weiter“ bleibt `viperaRS_6` aktiv, `heistEntered=true`, `heistCarId=viperaRS_6`, Fahndung 2★ bleibt, Fahrt zur Garage `(160, 400)` schließt mit +750 $ (500→1250) und Fahndung 0 ab. Screenshots `f2-53-heist-weiter-neu.png`, `f2-54-heist-garage-neu.png`.
   - Hinweis: Das HUD zeigt direkt nach „Weiter“ für kurze Zeit noch den Briefing-Text „Vipera RS besteigen (F) …“, bis der nächste Sekunden-Tick den Text auf „Vipera RS zur Tiefgarage … bringen“ umstellt. Die Mission funktioniert.
2. **Früher M2 (mittel): Radio/Hupe überdecken in 844×390 das HUD oben rechts.**
   - Auf `4789264`: Radio `(758, 38)`/Hupe `(758, 94)` lagen über `.wg-hud__topright`. Screenshots `f2-43-touch-auto.png`, `f2-44-touch-taxi.png`.
   - Auf `5417ddd` (`683d98a`): HUD `x=656, y=10, 178×122`; Radio `x=762, y=134`, Hupe `x=692, y=134`, Badge `x=10, y=100` – keine Überlappung mit HUD oder Tutorial. Screenshot `f2-55-touch-auto-neu.png`.
3. **Früher K2 (klein): Offenes Tutorial überlagerte in 844×390 das Taxi-/Missions-HUD.**
   - Auf `4789264`: Tutorial `(212, 10, 420×65)` lag über dem Taxi-/Missions-HUD. Screenshots `f2-44-touch-taxi.png`, `f2-45-touch-mission.png`.
   - Auf `5417ddd` (`683d98a`): Taxi-HUD liegt bei `x=306, y=268, 232×52`, Tutorial bei `y=10, 420×65` – keine Überlappung. Screenshot `f2-56-touch-taxi-neu.png`.

---

## Was funktioniert (geprüft)

### Laden und Assets

- **Vollständiger Ladecheck ohne Blockierung (`4789264`):** Laden in 34,1 s, `assetsLoaded=70/65`, `assetsFailed=[]`, keine 404er/HTTP-Fehler, keine `requestfailed`, keine JS-/Konsolenfehler, keine Page-Errors. Screenshot `f2-51-voll-geladen.png`.
- **Blockierter Modus:** keine echten JS-Fehler; nur erwartete Asset-Abbrüche/Cloudflare-Beacon (gefiltert). Auch auf `5417ddd` bei den Nachprüfungen keine echten Konsolen-/Page-Fehler.

### Läden

- **Standorte begehbar:** Werkstatt `(-234, 200)`, Waffenladen `(246, -200)`, Imbiss `(300, 648)`: jeweils `groundY=0.16`, 0 Kollider, Hinweis erscheint, E öffnet das Panel.
- **Waffenladen Eisen & Oel:** Vesper MK-2 350 $ (500→150, SMG 30/120, Erfolg `firstWeapon`); Vesper-Munition 35 $ (→115, Reserve 150); Bellwether 600 $ bei 115 $ → „Zu wenig Geld“, kein Abzug; nach +885 $ Bellwether 600 $ (→400, 6/24); Bellwether-Munition 40 $ (→360, Reserve 30); Pistolen-Munition 20 $ (→340, Reserve 36); SMG-Munition 35 $ (→305, Reserve 180). HUD, Toasts und Save stimmen.
- **Imbiss Küstenwurst:** Leben 40, 305 $ → Hotdog 15 $ → Leben 100, 290 $, `hotdogs=1`, Erfolg `regular`; zweiter Kauf → „schon satt“, kein Abzug.
- **Werkstatt Schrauberei Kalle:** Reparatur bei 6,9 HP → 143 $, Auto 100 HP, `repairs=1`, Erfolg `mechanic`; bei vollem Auto → „Auto ist wie neu“, kein Abzug. Umlackieren bei Hitze 60 (3★) → 100 $, Farbe geändert, Hitze bleibt 60; bei Hitze 30 (2★) → 100 $, Hitze 10 (1★), Save `wanted.level=1`, Erfolg `tuner`.
- **ESC:** Schließt das Laden-Panel (öffnet aber zusätzlich die Pause, siehe M1). Schließen per Button funktioniert.

### Taxi-Job „Nachtfahrt“

- Taxistand `(-234, -360)`: `groundY=0.16`, 0 Kollider, Hinweis; E zu Fuß spawnt `cityCab90`, Fahrt 1 „Grand Lagoon Hotel“ (852 m, Limit 90 s, HUD 1:30), Ankunft +291 $ (147→438, inkl. Trinkgeld 40 $/ruhige Fahrt), `taxiJobs=1`, Save stimmt.
- Fahrt 2 „Hafenkai Eisenkai“ (900 m, 90 s), Zeitablauf per Debug (`timeLeftSec=0.25`) → „Nachtfahrt fehlgeschlagen: Zeit abgelaufen“, kein Geld; Fahrt 3 startet (Aurora Park, 61 s) → wiederholbar.
- Während aktiver Mission `delivery`: Hinweis „Taxi-Job pausiert – Mission läuft“, E startet keinen Job.

### Kiezpakete

- Paket 01 `(-234, -280)` zu Fuß: +25 $ (438→463), 1/25, Toast „Kiezpaket 1/25 +$25“, kein Doppel-Einsammeln beim Bleiben.
- Paket 02 `(-246, -200)` mit Kestrel: +25 $ (488), 2/25; erneut kein Extra.
- Nach Pause/Reload/„Weiter“: 488 $, 2/25, Paket 01 erneut besucht → kein Extra.
- 24 Pakete per Save gesetzt, Paket 25 `(280, 686)` gesammelt: +525 $ (488→1013), 25/25, Toast „Alle 25 Kiezpakete gesammelt! Belohnung +$525 (inkl. 25 $)“, Erfolg `packageCollector`, kein zweiter Bonus.

### Schattenfahrt

- Start `(-160, -240)`: E startet, Kestrel gespawnt; Zielwagen fährt los (nach 3,2 s ca. 21 m, HUD 2:20). Zu weit weg → nach ca. 19,6 s real `farSec=6,017`, Fehlschlag „Ziel entwischt“, Retry-Hinweis, Save `failed:["shadow"]`.
- E-Neustart startet neu; Zielwagen am Ziel gestoppt, Spieler 20 m weg → kein Abschluss; Spieler 6 m weg → nach 3,016 s Abschluss, +700 $ (1013→1713), Toast „Mission geschafft: Schattenfahrt – Zielauto gestellt“, Erfolg `firstJob`, Save `completed:["shadow"]`, `missionsCompleted=1`.
- Ramme per Debug (`chaseTarget.fixedUpdate(0.05, t.x, t.z, 22, true)`): Zielwagen zerstört → sofort Erfolg, +700 $ (→2413), Toast „Zielauto gestoppt“.

### Heisse Ware

- Start `(-243.5, 512)`: `groundY=0`, 0 Kollider, Hinweis; E startet ohne Fahrzeug, `heistCarId=viperaRS_10` bei `(-240, 512)`, HP 90, Farbe `8257338`; HUD „Vipera RS besteigen (F) …“.
- Falsches Auto (Kestrel): `heistEntered=false`, Fahndung 0, kein Alarm.
- Vipera einsteigen: `heistEntered=true`, 2 Sterne/Heat 28, Toast „Alarm! Die Polizei sucht den Vipera RS …“.
- Garage `(160, 400)`: Abschluss, +750 $ (2413→3163), Fahndung 0, Save `completed:["shadow","heist"]`, `missionsCompleted=2`.
- Zerstörung (`damageVehicle(1000)`): Fehlschlag „Fahrzeug zerstört“, Retry-Hinweis, frischer Vipera `viperaRS_12` bei `(-240, 512)`, HP 90, `destroyed=false`, sichtbar; Fahndung bleibt 2 Sterne. E-Retry startet Heisse Ware neu (`viperaRS_13`).
- „Weiter“ bei aktiver Mission: auf `5417ddd` behoben und nachgeprüft (siehe oben).

### Erfolge, Statistik, Zielhilfe

- Pausenmenü: 12 Erfolge vollständig, `8/12` korrekt; Statistik: Missionen 2/5, Kiezpakete 25/25, Taxifahrten 1, Geld 3.163 $, Fahndung 0/5; Distanz/Spielzeit fehlerhaft 0 (K1).
- Zielhilfe-Toggle: An→Aus ändert `player.isAimAssistEnabled=true→false`, UI `aria-checked=false`/„Aus“, Save `aimAssist=false`; nach Reload/„Weiter“ weiterhin aus. Kein Doppel-Toast beim Laden.

### Gesamtablauf/Regression

- F steigt ins Startauto `kestrel240_0`, W 3,2 s → 6,284 m, 37 km/h; F aussteigt; Taste `2` → Pistole 12/36; Linksklick → 11/36, `shotsFired=1`.
- Save/„Weiter“ mit aktiver Mission `delivery`: vorher 3163 $, HP 72, Rüstung 15, SMG 30/180, Kestrel bei `(-160, 240)`, HP 70, Farbe `3108730`, Checkpoint 1, Timer 73,7 s, Fahndung 1★/Heat 15, Zielhilfe aus, 8 Erfolge, 25 Pakete. Nach Reload/„Weiter“: alles erhalten, neues Fahrzeug `kestrel240_6` gleiche Position/HP/Farbe, Timer 73,3 s, HUD stimmt, keine Toasts.
- **F6:** Halten 3,2 s → Uhr 03:13 → 04:01, Phase `night`/„Neon-Nacht“.
- **F7:** Wetter `cloudy`/„Bewölkt“ → `rain`/„Regen“, `auto=false`.
- **F9:** Overlay `#webgta-perf-overlay` sichtbar, Text z. B. `FPS 3 avg 337.9 ms p95 544.8 ms | Calls 152 Tris 89k Geo 341 Tex 104 | Scale 0.60 DPR 0.60 Heap 106.3 MB` (auf `4789264`).
- Keine echten JS-/Konsolenfehler, keine 404er (Desktop und Touch).

### Touch/Joystick/Layout

- **844×390:** `touchDevice=true`, `touchVisible=true`, 10 Buttons sichtbar; Joystick/Buttons/„?“/Pause ohne Überlappung und im Bild. „?“ öffnet/schließt das Tutorial per Tap.
- **Joystick Auto (`5417ddd` nachgeprüft):** halb links `joystickX=-0.5`, `steer=-0.406` (≈ −0,4); voll links `joystickX=-1`, `steer=-1.0` (am Stand; die Vorgabe „ca. −0,95“ ist damit erfüllt/knapp darüber); loslassen `joystickX/Y=0` (Lenkung federt weich zurück); oben `joystickY=0.8`, `throttle=0.745`, Auto fährt 7,5 m an (7,8 m/s). Standard: `steeringSensitivity=normal`, `joystickMode=analog`.
- **Joystick zu Fuß:** oben `joystickY=0.8`, Spieler bewegt sich 1,33 m.
- **Radio-Knopf:** Badge „Radio aus · R = Sender“ → „Radio · Neonwelle 98.6“; auf `5417ddd` ohne HUD-Überlappung.
- **Laden-Hinweis:** Tap öffnet Eisen & Oel, Kauf „Munition kaufen“ 500→480 $, Reserve 24→36, Toast, Schließen per Tap.
- **Taxi-Hinweis:** Tap startet Nachtfahrt (City Cab 90, HUD „Fahrgast: Grand Lagoon Hotel · 857 m“, Timer 1:30).
- **Missions-Hinweis:** Tap wirkungslos (M2); Ein/Aus-Button startet Mission „Nachtkurier“ (Timer 1:15).
- **390×844:** Startmenü passt ohne Scrollen (`scrollHeight=586`, Button sichtbar); 10 Buttons, keine Überlappung, alles im Bild (auf `4789264`; Layout-CSS auf `5417ddd` zusätzlich vom parallelen Handy-Chat angepasst).

### Performance-Hinweis (`__webgta.perf`, nur notiert)

Messung am Startbereich `(-24, 10)`, Preset `low`, blockierte Bilder, Cloud-Browser/Software-Renderer (niedrige FPS sind VM-bedingt):

| Stand | Preset | Draw Calls | Dreiecke | Render-Scale | FPS (VM) | Geometrien | Texturen |
|---|---|---:|---:|---:|---:|---:|---:|
| `4789264` | Low | 149 | 88.932 | 0,60 | 4,2 | 314 | 85 |
| `4789264` | Medium | 349 | 255.583 | 0,65 | 4,2 | 431 | 118 |
| `4789264` | High | 458 | 293.191 | 0,75 | 3,6 | 450 | 120 |
| `5417ddd` | Low | 151 | 82.241 | 0,60 | 2,8 | 138 | 44 |
| `5417ddd` | Medium | 307 | 250.444 | 0,65 | 2,9 | 269 | 75 |
| `5417ddd` | High | 310 | 251.058 | 0,75 | 2,9 | 271 | 75 |

- Auf `5417ddd` (Atlas-/Chunk-Bündelung) sind die Draw Calls bei Medium/High deutlich niedriger als auf `4789264`; Low bleibt ähnlich. Die Overlay-Anzeige kann beim Preset-Wechsel kurzzeitig höhere Zwischenwerte zeigen (z. B. Medium `Calls 461, Tris 581k`), bis die Chunks fertig geladen sind.
- F9-Overlay auf allen drei Presets sichtbar und mit Werten (`Calls`, `Tris`, `Geo`, `Tex`, `Scale`, `DPR`, `Heap`).
- Reihenfolge Low < Medium ≈ High bei Draw Calls und Dreiecken stimmt. Screenshots `f2-50-f9-low.png`, `f2-50-f9-medium.png`, `f2-50-f9-high.png` (`4789264`) und `f2-57-f9-low-neu.png`, `f2-57-f9-medium-neu.png`, `f2-57-f9-high-neu.png` (`5417ddd`).

---

## Testskript

`e2e/webgta-features.mjs` deckt alle Abschnitte ab: Läden, Taxi-Job, Kiezpakete, Schattenfahrt, Heisse Ware (inkl. „Weiter“-Fall), Erfolge/Statistik/Zielhilfe, Regression/Save, F6/F7/F9/Perf, Touch 844×390 und 390×844. Bekannte Fehler sind als eigene Checks formuliert und schlagen fehl, solange sie bestehen; die auf `5417ddd` behobenen Punkte (Heisse Ware „Weiter“, Radio/Hupe über HUD, Tutorial über HUD) laufen als normale Positiv-Checks mit.

```bash
node --check e2e/webgta-features.mjs   # exit 0
WEBGTA_URL=http://localhost:4173/web-gta.html node e2e/webgta-features.mjs
```

Ergebnisdatei: `e2e/results/features-last-run.json`; Screenshots: `e2e/screenshots/f2-*.png`.
