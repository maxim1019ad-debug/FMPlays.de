# Web GTA – Was ist drin?

Stand: 18. Dezember 2026 · Spielseite: `/webgta` (Datei `web-gta.html`)

## Spielwelt

- **Neon Bay** mit vier Distrikten: Neon Heights, Palmenhain, Eisenkai, Lagunenbucht.
- 160-m-Chunks mit Streaming, Straßennetz, Ringautobahn, Ampeln, Gehwegen, Promenade, Hafenpier,
  Strand, Stunt-Rampen.
- Gebäude, Läden, Palmen, Laternen, Bänke, Hydranten, Mülltonnen, Schilder, Graffiti, Plakate.
- Zerstörbare Props (z. B. Laternen umfahren).
- Tag-/Nacht-Zyklus (20 Minuten pro Tag) mit Sonnenuntergang, Nachtlichtern, Fenster-Glow, Sternen.
- Wetter: klar, bewölkt, Regen mit nassen Straßen und Automatik; Scheibenwischer am aktiven
  Auto bei Regen.
- HDRI-Umgebung, Schatten, Bloom, Nebel, Regen-Partikel, VFX-Pools.
- **Grafik-Pass Atmosphaere** (`84f5a05`): weichere Wolken, Sonnenuntergangs-Rot, Silberrand,
  Linsenglanz und runde Sterne im Himmel, dezente Vignette im Post-Pass, schräger Regen im Wind,
  nasse Autos mit Tropfen-Glanz, Neon-Wasserreflexionen an Strand und Hafen (ein InstancedMesh),
  NEON-BAY-Schild an der Einfahrt, Werbetafeln, Bordsteinfarben, Zeitungskästen, Mülltonnen,
  Laternenkabel und Lichtinseln an Promenade, Kai und Denkmal. Alles prozedural, auf Low aus
  oder günstig.
- **Stadt- und Minimap-Aufwertung** (`5992ea0`): mehr Details in allen vier Distrikten – höhere
  Türme und mehr Neon in Neon Heights, Alleen, Parkwege, Bänke, Blumen und Sitzanlagen in
  Palmenhain, Rohrleitungen, Container und drei Kräne in Eisenkai, Hotel mit Balkonen, Riesenrad,
  Leuchtturm und Rettungstürme in Lagunenbucht. Dazu Abbiegepfeile, Busspur, Zebrastreifen,
  Schilder, Leitplanken, Pfützen und Billboards. Auf Low gibt es günstige Palmen und eine
  leichtere Vegetation.

## Fahrzeuge

- Fiktive Fahrzeuge (u. a. Kestrel 240 als Startauto, City Cab 90, Vipera RS, Terra Hauler,
  Neon Van, Polizeiautos) mit CC0-Modellen und prozeduralen Rigs.
- Arcade-Fahrphysik: Gas, Bremse, Rückwärts, Lenkung, Handbremse, Drift, Nitro, Schaden,
  Zerstörung.
- Ein- und Aussteigen mit F, NPC-Autos kavern (F), Lackfarbe übernehmen.
- Fahrkamera mit Kollisionsschutz, dynamischem FOV und sanfter Ausrichtung.
- Motor-, Reifen- und Crash-Sound, Rauch, Funken, Skids, Explosionen.

## Spieler, Kampf und Kamera

- Steuerung zu Fuß: Laufen, Sprint mit Ausdauer, Sprung, Ducken.
- Third-Person-Kamera mit Maus/Pointer-Lock, Wischgeste am Handy, Kollisionsschutz.
- Waffen: Fäuste, Kestrel 9 (Pistole), Vesper MK-2 (SMG), Bellwether 12 (Schrotflinte).
- Zielen, Schießen, Nachladen, Munitions-Pickups, Trefferfeedback.
- **Zielhilfe** (sanft, Touch stärker als Maus, kein Vollauto-Aim), im Pausenmenü an/aus.
- **Kamera-Optionen** (`6f59f9b`): **Kamera-Empfindlichkeit** (Niedrig/Normal/Hoch = 0,6x/1x/1,5x)
  und **Kamera im Auto** (Weit/Mittel/Nah = 1,3x/1x/0,8x). Beide stehen im Start- und Pausenmenü
  unter Einstellungen direkt unter der Lenk-Empfindlichkeit, gelten sofort und werden im Save
  gespeichert (`lookSensitivity`, `carCameraDistance`).

## Verkehr und Polizei

- NPC-Autos auf dem Spurgraph mit Ampeln, Abstand und Ausweichen; Fußgänger mit Panikreaktion.
- **NPC-Bremslichter** als eigenes Emissive-Overlay im Instancing, nur bei bremsenden Autos
  sichtbar.
- Verkehrsdichte je Grafik-Preset, gebündelte InstancedMeshes.
- Fahndung mit 5 Sternen (Hitze 0..100), Polizeiautos, Beamte zu Fuß, Absperrungen, Sirene.
- Abkühlung nach 6 s ohne Sicht; Verhaftung mit Geldstrafe und halber Munitionsreserve;
  Ausscheiden mit Respawn ohne Geldstrafe.

## Missionen (5)

| Mission | Art | Start | Belohnung |
| --- | --- | --- | --- |
| Küstenjagd | Rennen gegen 4 Gegner, 8 Checkpoints | Parkplatz Lagunenbucht | 800 / 650 / 500 $ (Platz 1–3) |
| Schmutzige Fracht | Flucht mit 3 Sternen zum Tarnort | Hafenkai Eisenkai | 650 $ |
| Nachtkurier | Lieferung mit Paketzustand | Kurierstand Neon Heights | 300–500 $ |
| Schattenfahrt | Verfolgung eines Vans | Amselgasse Neon Heights | 700 $ |
| Heisse Ware | Autoklau mit 2 Sternen Fahndung | Parkbucht Hafenkai Eisenkai | 750 $ |

- Start per E an gelben Markern, automatischer Fahrzeug-Spawn, HUD mit Timer und Checkpoints.
- Fehlschlag mit Grund, Schnell-Neustart per E, Belohnung und Fortschritt im Save.

## Begehbare Gebäude und Autohaus
- **8 begehbare Gebäude** mit eigener kleiner Innenraum-Szene (Stadt wird drinnen nicht gerendert):
  Schrauberei Kalle (Eisenkai), Eisen & Oel (Palmenhain), Kuestenwurst (Lagunenbucht), Autohaus
  Neon Bay (Neon Heights, Skyline-Allee), Neon Heights Tower Lobby, Café Palmenhof (Palmenhain),
  Kneipe Zum Rostigen Anker (Hafen), 24/7 Späti Palmenhain.
- Türen mit Schild in der Stadt und Schild-Symbole auf der Minimap. **E** betreten/verlassen (am
  Handy großer Button), Überblendung, drinnen nur zu Fuß (kein Auto), "Verlassen"-Button.
- Jeder Raum hat Boden, Wände, Decke, Licht, Fenster zur Straße, Theke, eigene Möbel und einen NPC.
  Die Theke öffnet per E/Button das bestehende Ladenpanel (Werkstatt, Waffen, Imbiss) bzw. das Autohaus.
- Echte Sounds: Tür auf/zu (`door_open`/`door_close`), Schritte drinnen auf hartem Boden.
- **Autohaus Neon Bay** (Inhaber Herr Brandt): 6 echte Autos als Ausstellung mit Preisschildern
  davor. Kaufen legt das Auto in die Garage im Spielstand, Verkaufen bringt 60 % des Kaufpreises.
  Das letzte Auto darf nicht verkauft werden. Eine Probefahrt gibt es nicht.

## Läden (Geld ausgeben)

- **Schrauberei Kalle** (Eisenkai): Reparatur 50–150 $, Umlackieren 100 $ (unter 50 Hitze −1 Stern).
- **Eisen & Oel** (Palmenhain): Munition 20/35/40 $, Vesper MK-2 350 $, Bellwether 12 600 $.
- **Kuestenwurst** (Lagunenbucht): Hotdog 15 $ (Leben auf 100 %).
- Marker in 3D und auf der Minimap, Nähe-Hinweis, touch-taugliches Panel.

## Nebenjobs und Sammeln

- **Taxi „Nachtfahrt“** am Taxistand Neon Heights mit City Cab 90: 7 Ziele, 60–90 s, Grundgeld +
  Zeitbonus + Trinkgeld + Bonus für unfallfreie Fahrt.
- **25 Kiezpakete** in allen Distrikten: je 25 $, alle zusammen +500 $, auf der Minimap in der Nähe
  sichtbar.

## Erfolge und Statistik

- **12 Erfolge** mit Toast beim Freischalten und Liste im Pausenmenü.
- Statistik im Pausenmenü: Missionen, Pakete, Taxifahrten, Geld, Sterne, Distanz, Spielzeit.

## HUD, Menüs, Touch, Save

- HUD: Leben, Rüstung, Geld, Waffe/Munition, Fahndungssterne, Fahrzeugtempo/Gang/Nitro,
  Missionsanzeige, Tutorial, Toasts, Pause- und „?“-Hilfe-Button.
- **Minimap** (10 Hz): vorgerendertes Stadtbild mit Wasser, Strand, Parks, Straßen-Hierarchie,
  Gebäuden, Wahrzeichen und Distriktnamen; dynamisch dazu POIs, gelber Missionsmarker,
  Läden (orange/violett/pink), Taxistand (türkis), Taxiziel (orange), Kiezpakete (grün, nur bis
  60 m), Fahndungsring, Nordpfeil, Spielerpfeil bzw. Auto-Symbol im Fahrzeug. Eine große Karte im
  Pausenmenü gibt es nicht.
- Startmenü: Spielen, Weiter, Grafik, Lautstärke, Touch-Steuerung, Zielhilfe, Kamera-Optionen,
  Lenk-Empfindlichkeit, Joystick, Vibration, Steuerungs-Hilfe.
- Pausenmenü: Weiter, Neustart (mit Bestätigung), Einstellungen (inkl. Lenk-Empfindlichkeit,
  Kamera-Empfindlichkeit, Kamera im Auto, Joystick Analog/Digital, Vibration An/Aus), Statistik,
  Erfolge, Hilfe.
- Touch-Steuerung: analoger Joystick links (360° zu Fuß, Lenkung + Gas/Bremse im Auto), Buttons
  rechts (Gas, Bremse, Handbremse, Nitro/Sprint, Sprung, EIN/AUS, Waffe, Feuer, Nachladen, Zielen),
  im Auto zusätzlich HUPE und RADIO, oben links Pause und „?“.
- Speichern in LocalStorage (`nebelhafen.save.v1`, inkl. Wetter und Kameraeinstellungen), Autosave
  alle 30 s, „Weiter“ im Startmenü.
- Haptik/Vibration bei starkem Crash, Verhaftung und Missionserfolg mit Mindestabstand je Art
  (nur auf Geräten mit `navigator.vibrate`, im Pausenmenü an/aus, Standard an auf Touch, aus auf
  Desktop). Logik in `src/webgta/core/haptics.ts`.
- Lenk-Empfindlichkeit (Niedrig/Normal/Hoch) und Joystick-Modus (Analog/Digital) im Pausenmenü,
  im Save gespeichert.

## Fotomodus und Geheimcodes

- **Fotomodus** (F10 oder Kamera-Knopf im HUD): orbitet kollisionssicher um Spieler oder aktives
  Auto, hält Mindestabstand über dem Boden und stellt beim Beenden Position, Ausrichtung und FOV
  exakt wieder her. PC: Maus ziehen dreht, Mausrad zoomt, +/− und Pfeiltasten gehen auch,
  ESC/F10 beendet. Touch: ein Finger dreht, zwei Finger zoomen (Pinch), Knopf „Beenden“.
  Spiel ist pausiert, HUD/Touch/Audio sind aus. Logik in `src/webgta/fun/photoMode.ts`.
- **Geheimcodes** (im laufenden Spiel tippen, 3-s-Fenster, Groß/Klein egal, Umlaute als
  AE/OE/UE): `GELD` (+1000 $), `STERNE` (Fahndung 0), `REGEN`, `SONNE`, `ZEIT` (+6 h),
  `REPARATUR` (aktives Auto oder Startauto voll, Nitro voll), `NITRO` (Nitro voll). Ton und Toast
  „Geheimcode aktiv: …“; in Pause, Menü, Fotomodus und Eingabefeldern gesperrt; das `P` in
  `REPARATUR` öffnet nicht die Pause. Liste in `docs/WEB_GTA_GEHEIMCODES.md`.

## Audio

- Komplett per Web Audio erzeugt: Motor, Reifen, Hupe, Sirene, Schüsse, Explosionen, UI, Ambience.
- Radio mit 3 Sendern: Neonwelle 98.6 (Synthwave), Hafenloft 87.9 (Lo-Fi), Stahl & Strom 104.5
  (Rock). R schaltet weiter, M schaltet stumm; leise in Autonähe hörbar; Menü-Musik.

## Grafik-Presets und Performance

- Low / Medium / High mit Auto-Erkennung, manuell umschaltbar, gespeichert.
- Dynamische Auflösung, Schatten-Drossel, LODs, Instancing, Textur- und Decal-Atlas,
  Chunk-Batching, Partikel-Pools.
- F9 zeigt ein Performance-Overlay (nur Debug).

## Website und Betrieb

- Eigene Route `/webgta` mit eigenem Bundle, SEO-Metadaten, Open Graph, Ladeanzeige.
- Banner auf der FMPlays-Startseite, Vorschaubild, robots.txt/sitemap.xml.
- Vercel: eine Serverless Function (`api/index.ts`), Rewrites und Cache-Header; kein Backend für
  das Spiel selbst.

## Offen / bekannte Grenzen

Stand der Tests: `npm test` → **296 Tests grün** (18.12.2026, `npm test`). Der ältere Release-Check
nennt noch 261 Tests.

- **Echte Handy-/Desktop-FPS nicht gemessen**: Alle Messungen liefen im Software-Renderer der VM.
  Echte Geräte-FPS (Ziel: High/Medium 60, Low 30) stehen noch aus.
- **Große Auslieferungsgröße**: `dist/` ist ca. 112,9 MiB roh (87,3 MiB gzip), davon ca. 62,8 MB
  `public/assets/webgta/`; rund 10 MB davon (alte JPG-Texturen, ungenutzte Fahrzeug-/Baum-Modelle)
  sind laut Release-Check nicht referenziert. Das kostet Ladezeit auf mobilen Netzen.
- **Fotomodus am Handy / Touch** wurde in `0f08b5c` mit `e2e/webgta-photo.mjs` im Cloud-Browser
  mit Touch-Emulation geprüft (Desktop, Hoch- und Querformat, Pinch, Mission); die Logik ist per
  Unit-Test abgedeckt. Echte Handys wurden nur emuliert getestet.
- **Keine große Karte im Pausenmenü**: Die Minimap unten links ist die einzige Karte. Im
  Pausenmenü gibt es nur Einstellungen, Statistik, Erfolge und Hilfe.
- **Fehler aus `docs/WEB_GTA_TESTBERICHT_2.md`**: M1 ESC im Laden, M2 Missions-Hinweis auf Touch,
  K1 Statistik „Distanz“/„Spielzeit“, K2 Radio-Overlay im Pausenmenü und K3 Schattenfahrt-Start
  sind in `7c65156` behoben. Weitere Logikfehler in Fahrzeugen, Verkehr, Polizei, Spieler,
  Missionen und Gameplay sind in `1e06b6a` und `c301842` behoben. Ein neuer Browser-Bericht
  (`WEB_GTA_TESTBERICHT_3.md`) ist in Arbeit.
- **Vibration, Scheibenwischer und NPC-Bremslichter sind bewusst einfach gehalten**: Vibration nur
  auf Geräten mit `navigator.vibrate` und im Headless-Browser nicht prüfbar; Scheibenwischer nur
  zwei Arme am aktiven Auto; NPC-Bremslichter als zusätzliches Emissive-Overlay im Instancing.
  Das orange „Glow-Band“ im Nachtbild der Innenstadt ist der beabsichtigte Neon-Werbestreifen über
  der Ladenfront im Sign-Atlas/Bloom, kein Fehler.
- **Geld ausgeben** geht über die drei Läden (Reparatur, Lack, Munition, Waffen, Hotdog) und das Autohaus (Autos kaufen/verkaufen); weitere
  Ausgaben (Immobilien, Kleidung, Tuning-Teile) gibt es nicht.
- **Draw-Call-Ziele** in der Innenstadt (High ~320 / Low ~110) sind noch nicht erreicht.
- **Antialiasing** wird beim Start festgelegt; Low → High zur Laufzeit schaltet MSAA nicht nach.
- **Texturgröße** wird beim Preset-Wechsel zur Laufzeit nicht neu geladen.
- **Audio-Hörbarkeit** ist im Headless-Browser nicht prüfbar.
- **Browser-Testberichte**: `docs/WEB_GTA_TESTBERICHT_2.md` beschreibt den Stand `5417ddd`, der
  erste Bericht ist älter. Fotomodus am Handy ist über `e2e/webgta-photo.mjs` abgedeckt
  (`0f08b5c`). Ein vollständiger neuer Browser-Durchlauf auf dem aktuellen Stand (mit
  Kamera-Optionen und neuer Stadt/Minimap) läuft in einem parallelen Chat und fehlt noch. E2E-Skripte
  brauchen Playwright/Chromium, das in der VM nicht läuft.
- **Repository-Ballast**: `e2e/results/` ist nicht in `.gitignore`; Screenshots aus mehreren Runden
  liegen im Repo.
