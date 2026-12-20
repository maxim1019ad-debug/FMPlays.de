# Web GTA – Browser-End-to-End-Test

Wiederholbarer Playwright-Test für `/webgta` (`web-gta.html`). Er spielt den kompletten Ablauf
durch: Laden, Startmenü, Bewegung, Fahrzeug, Kampf, Verkehr, Menü/Save, Neustart, Touch-Steuerung
(844×390 und 390×844), Performance/Speicher, Missionen (Start, Checkpoints, Abschluss, Fehlschlag,
Schnell-Neustart) und Assets. Screenshots landen in `e2e/screenshots/`,
alle Checks in `e2e/results/last-run.json`.

## Voraussetzungen

```bash
npm ci
npm i --no-save playwright        # nicht in package.json speichern (parallele Chats)
npx playwright install chromium   # lädt Chromium + Headless-Shell (~130 MB)
```

Dev-Server starten (Vite, Port 3005, oder eigener Port):

```bash
NEXT_PUBLIC_WEBGTA_ADMIN_ONLY=false __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=<preview-host> npx vite --host 0.0.0.0 --port 3005
```

`NEXT_PUBLIC_WEBGTA_ADMIN_ONLY=false` ist für alle E2E-Skripte nötig, sonst zeigt die
Admin-Schranke nur den gesperrten Zugang statt des Spiels.

## Ausführen

```bash
node e2e/webgta-e2e.mjs
# anderer Server / anderer Port:
WEBGTA_URL=http://localhost:4173/web-gta.html node e2e/webgta-e2e.mjs
# ohne 60-s-Fahrtest:
WEBGTA_SKIP_LEAK=1 node e2e/webgta-e2e.mjs
```

Exit-Code 0 = alle Checks grün, 1 = mindestens ein Check rot (inklusive der bewusst
fehlschlagenden Checks für die noch offenen Fehler H3, M2 und K1 aus `docs/WEB_GTA_TESTBERICHT.md`).

## Multiplayer Runde 2

`e2e/webgta-mp2.mjs` öffnet zwei Browser-Kontexte (390×844 und 844×390), verbindet sie im
öffentlichen Raum `Public 2`, prüft Lobby/Spielerzahl/Ping, Bewegung des fremden Autos, Emote,
gefilterten Chat, Stadtrennen, Verlassen ohne Fehler und den TURN-Hinweis. Screenshots landen unter
`docs/webgta-mp2-*.png`, Ergebnisse in `e2e/results/mp2-last-run.json`.

```bash
WEBGTA_URL=http://127.0.0.1:3031/web-gta.html node e2e/webgta-mp2.mjs
```

Hinweis: Der Test braucht Internet für den PeerJS-Vermittler (`0.peerjs.com`) und funktionierende
WebRTC-Verbindungen zwischen den Kontexten. Blockiert das Netz direkte Verbindungen, schlägt der
Verbindungsschritt fehl und der Test meldet die deutsche Fehlermeldung.

## Hinweise

- Der Test steuert das echte Spiel über Tastatur, Maus, Touch (CDP `Input.dispatchTouchEvent`)
  und die Debug-Schnittstelle `window.__webgta` (nur lesen/teleportieren für reproduzierbare
  Ausgangslagen). Produktivcode unter `src/webgta/` wird nicht verändert.
- Im Headless-Browser der Freebuff-VM rendert WebGL per Software (SwiftShader) mit ca. 2 fps.
  Deshalb sind Wartezeiten großzügig; auf einem Rechner mit GPU läuft der Test deutlich schneller.
  Der 60-s-Fahrtest misst dann auch deutlich mehr Spielzeit.
- Der Touch-Modus wird im Test über das Startmenü auf „An" gestellt, weil die Erkennung
  `device.mobile` an der User-Agent-Kennung hängt (siehe Bericht, Punkt M2).

## Stadtleben (v3.3): `e2e/webgta-events.mjs`

Prüft in beiden Handy-Formaten (390×844 und 844×390): Version v3.3, 6 Stunt-Rampen, Paket einsammeln
(1/20 + Save), Stunt-Sprung mit Rekord im Save, Ladenüberfall starten → Räuber mit Schüssen
ausschalten → 1000 $ Belohnung, Geldtransporter-Start (einmal pro Spieltag). Screenshots landen unter
`docs/webgta-events-*.png`. Der Test braucht Playwright wie oben beschrieben; in der Freebuff-VM
fehlen Chromium-Systembibliotheken, dann im Cloud-Browser mit `window.__webgta.citylife` prüfen.
- `webgta-land.mjs` – Landregion Kiefernbrunn (v3.8): Fahrt Stadtring → Landstraße, Dorf, Hofkiste, Hofladen, Küste, Aussichtspunkt, große Karte; Screenshots `docs/webgta-land-*.png`.
- **Weihnachts-Update (v3.8):** Kein eigenes e2e-Skript in dieser Runde. Der Browser-Test lief im Cloud-Browser (Playwright gegen den aktiven Tab, 390×844 und 844×390, Grafikstufe „Mittel“): Markt bei Tag/Nacht, NPC-Dialog, Geschenk einsammeln, Weihnachtsmission starten/abschließen, Dorf im Schnee, Pausenmenü (Taxi, Missionen, Weihnachtsmodus-Schalter aus/an), keine JS-Fehler. Screenshots `docs/webgta-weihnacht-*.png`. Die Versionschecks der bestehenden Skripte wurden auf v3.8 angepasst, aber nicht neu im Browser ausgeführt.
- `webgta-land.mjs` – Landregion Kiefernbrunn (v3.5): Fahrt Stadtring → Landstraße, Dorf, Hofkiste, Hofladen, Küste, Aussichtspunkt, große Karte; Screenshots `docs/webgta-land-*.png`.
- `webgta-airport.mjs` – Regionalflughafen (v3.9): Terminal betreten, Flughafen-Panel, Skylark kaufen, starten/abheben, Platzrunde mit Ringen, Landung, Stadtrunde mit Rekord, Möwe am Kiefernsee + Frachtflug, Pause-Karte; Screenshots `docs/webgta-airport-*.png`.
- `webgta-landstory.mjs` – Nebenstory „Landluft“ (v3.8): Start-Hinweis am Bauernhof, Mission 1 „Ernte auf dem Hof“ mit dem Traktor durchfahren (+700 $, Save), Handy-Kontakt Hannes und Handy-Karte „Nebenstory: Landluft“ (Freischaltung), Mission 2 „Schmuggler am Kiefernsee“ per Handy starten und abschließen (+900 $), Pause-Taxi nach Kiefernbrunn, Mission 3 „Feldbrand“ starten und abbrechen, keine JS-Fehler; Screenshots `docs/webgta-landstory-*.png`.
- `webgta-tuning.mjs` – Tuning-Werkstatt (v4.1): Werkstatt öffnen, Motor/Auspuff/Getriebe/Fahrwerk kaufen, Deckel prüfen, Optik (Spoiler, Unterbodenlicht, Felgen), Nitro per Shift, Pirat GT fahren; Screenshots `docs/webgta-tuning-*.png`.
- `webgta-kampf.mjs` – Kampf-Update (v4.4, 390×844 und 844×390): Version, Kauf von Wespe P-9/Luchs K-5/Rauch- und Handgranate in Ammu-Neon, PDW automatisch, Nachladebalken, Karabiner halbautomatisch mit Zielzoom, Rauchwolke, Handgranate, Drive-by im Auto per Touch-Feuerknopf und Maus auf ein NPC-Fahrzeug (Munition, Treffer, Fahren, Fahndung), Deckung an einem Auto, Schadensindikator, Touch-Knöpfe ≥ 44 px, keine JS-Fehler; Screenshots `docs/webgta-kampf-e2e-*.png`. In der Freebuff-VM nicht lokal ausgeführt (Chromium-Systemlibs fehlen), Ablauf im Cloud-Browser nachgestellt.
- `webgta-freizeit.mjs` – Freizeit-Mini-Spiele (v4.6, 390×844 und 844×390): Version, Pausen-Karte mit 4 Taxi-Zielen und Pausen-Missionen, Neon Bowl betreten, Bowling-Intro mit Regeln/Rekord/Einsätzen, echte Bowling-Runde per KNAUF-Klick (Einsatz 50 $, Ergebnis, Konto = vorher + Gewinn/Verlust, Rekord/Tagesgewinn im Save), „Nochmal spielen“ + Abbruch mit Erstattung, Darts (Kneipe, Sieg +20 $, Rekord), Billard (Stoß, Runde), Arcade (60 s, Highscore Top 5 im Intro), Handy-Liste mit Rekord und Wegpunkt, Neuladen mit erhaltenen Rekorden, keine JS-Fehler; Screenshots `docs/webgta-freizeit-*.png`. Aufruf: `WEBGTA_URL=http://127.0.0.1:3000/web-gta.html node e2e/webgta-freizeit.mjs`.
- `webgta-jobs2.mjs` – Nebenjobs Runde 2 (v4.4, 390×844 und 844×390): Version, 12 Karten im Handy inkl. 4 neuer Jobs, Fahrdienst mit Miet-Taxi, Rettungsdienst mit EKG-Takten, Feuerwehr (löschen, räumen, retten), Fischer (3 Stellen + Lieferung), Handy-Liste „Erledigt“, Wiederholung + Abbruch, Pausen-Statistik „Jobs erledigt“/„Job-Zertifikate“, Save unter `jobs2`, keine JS-Fehler; Screenshots `docs/webgta-jobs2-*.png`. In der Freebuff-VM nicht lokal ausgeführt, Ablauf im Cloud-Browser mit `window.__webgta.jobs2` nachgestellt.
- **Wetter und Stadtleben (v4.8):** Kein eigenes e2e-Skript in dieser Runde. Der Browser-Test lief im Cloud-Browser (Playwright gegen den aktiven Tab, 844×390 und 390×844, Software-Renderer): Version v4.8, 6 Wetterlagen per Debug und im Pausenmenü (Save, aktive Markierung, Automatik), Schnee-Pool sichtbar, Straßenleben in Altstadt (Musiker, Zeitungsverkäufer, Hundehalter, 3 Cluster), Qualitätsstufen Low/Mittel/Hoch/Ultra durchgeschaltet, Café-Innenraum mit 3 Zusatzgästen, keine sichtbaren Fehler. Screenshots `docs/webgta-wetter-*.png`, `docs/webgta-stadtleben-cafe-844x390.png`. Die Versionschecks der bestehenden Skripte wurden auf v4.6 angepasst, aber nicht neu im Browser ausgeführt.
- `webgta-gangs.mjs` – Banden & Reviere (v4.5, 390×844 und 844×390): Version, 3 Banden mit eigenem Revier und begrenzter Patrouille (max. 16 aktive Mitglieder), Kronenjungs + Bandenauto am Kronenmarkt, Angriff → Revierkampf (4 Mitglieder besiegen, 10 s Haltezeit) → Übernahme (+150 $, Respekt −65 → feindlich, andere +5, Save `gangs`), Einnahme 90 $ über `forceIncome()` in Konto/Bank/Statistik, Handy-App „Reviere“ (3 Karten, Respekt, Stimmung, Crew-Revier), „Vorratslieferung“ per Handy starten → Kiste abholen → mit Auto am Hafenkai abliefern (+320 $, Respekt +10), „Bandenrennen“ starten und im Handy abbrechen, Missionen-App (Kapitel 1–6, 12 Nebenjobs), Fahrdienst startet/bricht ab, Polizei-Fahndung nach Schuss (< 5 Sterne), Storystand unverändert, keine JS-Fehler; Screenshots `docs/webgta-gangs-*-{390x844,844x390}.png`. In der Freebuff-VM nicht lokal ausgeführt (Chromium-Systemlibs fehlen), Ablauf im Cloud-Browser mit `window.__webgta.gangs` nachgestellt.

## KI-Gespräche und echte Stimmen (v5.0)
Kein eigenes e2e-Skript in dieser Runde. Der Browser-Test lief im Cloud-Browser (Preview-Tools, Dev-Server Port 3009, Software-Renderer): Startmenü v5.0, KI-Schalter + Warnung + Stimmen-Slider, KI an → WebLLM/Modell-Ladevorgang bis 96 % und Fehler-Toast im Cloud-Browser (kein echtes WebGPU), danach sofortiger Rückfall auf den festen Satz im Mara-Dialog, Story-Dialog mit Untertitel, „▶ Stimme“-Knopf und Abruf `voice_mara.mp3` (200). Die Versionschecks aller e2e-Skripte wurden auf v5.0 angepasst.

## Tages-Volltest #2 (v6.5): `e2e/webgta-daily.mjs`

`webgta-daily.mjs` prüft in drei Viewports (390×844, 844×390, 1280×800) Startmenü/Version (erster
Besuch ohne „Weiter“), Grafikstufen, Speichern/Laden, Bewegung zu Fuß/Auto, Leben/Schaden, HUD,
freie Missionen mit Belohnung, Läden/Autohaus/Werkstatt/Safehouse, Gefängnis (Szene, Bestechung,
Strafe absitzen, Türen öffnen, hinauslaufen, Auto vor der Wache), Fallschirm, Navi/Karte, Story mit
allen 6 Kapiteln und 17 Story-Missionen (Teleport nur zum Start, keine Polizei/Fahndung),
Entscheidungen, Ende und Galerie. Screenshots unter `WEBGTA_OUT`.

- `webgta-notdienste.mjs` (v6.5): Gefängnis-Ausbruch spielbar (Schacht öffnen, mit W kriechen, im
  Flur zur Ausgangstür, öffnen, hinauslaufen), Strafe absitzen mit Auto, Bestechung, Notruf-App,
  Feuerwehr fährt selbst zum Brand und löscht, SWAT; Krankenwagen-Wartezeit 150 s (Software-Renderer).
- `webgta-events.mjs` (v6.5): Stunt-Rampen-Prüfung `>= 6`, Console-Filter für abgebrochene Bild-Assets.



## E2E-Aufholtest (v8.3, rebased auf main v8.2)

- `webgta-mobile.mjs` (390×844 + 844×390): **74/74 grün auf v8.1** (vor Freizeit-Orte/Autoradio) – Startmenü/Pause/Settings/Save/Statistik, Touch-Kontexte, Ducken, Laden-Panel, Toasts, Taxi-Job; Steuerungstafel als Overlay (`.wg-start-controls` / `.wg-controls-board`), Neustart-Geld 300 $.
- `webgta-jobs.mjs`: **28/28 grün auf v7.7** – 27 Job-Karten/Job-IDs, Taxi, Rennen, Heist, Bank über Handy-Seite 2.
- `webgta-jobs2.mjs`: **34/34 grün auf v7.7** – Fahrdienst, Rettung, Feuerwehr, Fischer wiederholbar/abbrechbar, Statistik-Tab/Erfolge.
- `webgta-gangs.mjs`: **58/58 grün auf v7.7** – Reviere, Revierkampf, Einnahmen, Handy-App „Reviere“, Aufträge, Missionen-App (Kapitel 1–8, Schichten/Mini-Spiele); Belohnungen 200 $ (Übernahme) / 260 $ (Lieferung) passend zum Balance-Stand.
- `webgta-e2e.mjs`: **62/62 grün, 0 rot, 4 Hinweise auf v8.1** (vor Freizeit-Orte/Autoradio) (finaler Lauf mit `WEBGTA_SKIP_LEAK=1`) – inkl. Save-Wiederherstellung (Fahndung, Waffe), Neustart mit Kestrel 9, Startgeld 300 $, Touch-„Auto“-Test klickt `.wg-start-new` per JS (Startmenü quer seit v7.1 scrollbar).
- `webgta-mp2.mjs`: **3/4 grün** (auf v7.7 bestätigt) – Solo-Menü/Stumm grün; echte PeerJS/WebRTC-Verbindung in der Cloud-VM nicht möglich („Verbindung zum Host fehlgeschlagen“), nur mit zwei Geräten/TURN prüfbar.
- Alle `webgta-*.mjs` prüfen die Version nur noch per Regex `/^v\d+\.\d+$/`; `webgta-grafik.mjs` prüfte zuvor fest „v6.9“.
- Echte Spiel-Bugs in v8.3 gefixt: `applyWeaponsFromSave` (Neustart startete mit Fäusten statt Kestrel 9), `restoreFromSave` (Waffe-in-der-Öffentlichkeit-Straftat überschrieb den gespeicherten Fahndungsstand), CSS (Menü-Label-Umbruch, Pausen-Tabs, HUD-Stapelung Job/Toast/Radio).
