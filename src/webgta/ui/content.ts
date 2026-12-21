import type { WeaponId } from '../core/events';

/**
 * Texte, Tutorial-Hinweise und Standardwerte für HUD/Menüs.
 * (Der Inhalte-Plan-Chat war nicht verfügbar – alle Texte sind hier zentral
 * gebündelt und können später an einer Stelle angepasst werden.)
 */

export const GAME_TITLE = 'WEB GTA';
export const GAME_SUBTITLE = 'NEON BAY';
/** Spielversion (sichtbar im Start- und Pausenmenü); pro Update-Chat +0.1. */
export const WEBGTA_VERSION = 'v10.7';
export const GAME_TAGLINE = 'Open-World-Action in Neon Bay';

/** Fiktive Waffennamen – identisch mit player/playerConfig.ts. */
export const WEAPON_LABELS: Readonly<Record<WeaponId, string>> = {
  fists: 'Fäuste',
  pistol: 'Kestrel 9',
  smg: 'Vesper MK-2',
  shotgun: 'Bellwether 12',
  knife: 'Klingenmesser',
  bat: 'Stahlschläger',
  revolver: 'Blackwood .44',
  rifle: 'Falke AR',
  sniper: 'Silberblick 7',
  molotov: 'Molotowcocktail',
  grenade: 'Handgranate',
  flashbang: 'Blendgranate',
  smoke: 'Rauchgranate',
  pdw: 'Wespe P-9',
  carbine: 'Luchs K-5',
  magnum: 'Donner .45',
  mp: 'Borke MP-9',
  doublebarrel: 'Kiefer 12',
  marksman: 'Reiher M-14',
};

export const TUTORIAL_DESKTOP =
  'Laufen: WASD · Sprint (Ausdauer): Shift · Springen/Klettern: Leertaste · ' +
  'Ducken/Tauchen: C oder Strg · Kamera: Maus (Doppelklick sperrt den Zeiger) · Zielen (ADS): Rechtsklick · ' +
  'Kamera im Auto: V (Nah/Mittel/Fern/Ego/Kino) · Fahrzeug ein/aus: F · ' +
  'Mission/Interaktion/Reden (bei Fußgängern): E · Deckung: G · Waffe ziehen: Q oder 1–4 · ' +
  'Waffenrad: Tab halten · Ausweichen: Z · Egoperspektive: V · Taschenlampe: L · Nachtsicht: N · ' +
  'Schießen: Linksklick · ' +
  'Nachladen: R (zu Fuß) · Hupe: H (im Auto) · Radio-Sender: R (im Auto) · Radio stumm: M (im Auto) · ' +
  'Medkit: M · Fallschirm: K · Handy: H (zu Fuß) oder Handy-Knopf oben links · Foto: F10 · ' +
  'Sonderfunktion im Fahrzeug (Gabel, Mulde, Türen, Auflieger): X · U-Bahn an Stationen: F · Pause: ESC · ' +
  'Boot (F einsteigen): W/S Gas & Bremse, A/D lenken, F aussteigen · ' +
  'Helikopter: Leertaste/C Kollektiv, W/S vor/zurück, A/D schwenken, Shift Höhe halten, Q/E Trimmung, V Kamera · ' +
  'Flugzeug: W Schub, A/D rollen, Leertaste ziehen, C drücken, Q/E Trimmung · Absprung in der Luft: F, dann K für den Fallschirm · ' +
  'Militaria-Bunker am Stadtrand: E öffnet den Laden · Panzer: Linksklick Kanone, X Nachladen nicht nötig (lädt automatisch) · Falke AH: Linksklick Rakete, Rechtsklick Bord-MG, X Täuschkörper · Waffen erzeugen Fahndung bis 5 Sterne';

export const TUTORIAL_TOUCH =
  'Laufen/Lenken: Joystick links (analog) · Kamera: rechte Bildschirmhälfte wischen (nicht auf Buttons) · ' +
  'Gas, Bremse, Sprint/Nitro, Handbremse, Sprung, Ducken, Schießen, Nachladen, Zielen: Buttons rechts · ' +
  'Ein-/Aussteigen & Interagieren/Mission: EIN/AUS · Reden mit Fußgängern: großer Knopf „Reden mit …“ · Waffe wechseln: WAFFE · ' +
  'Waffenrad: Button RAD (oder Waffe antippen) · Ausweichen: Button AUSW · Licht: Button LICHT · ' +
  'Deckung: Button DECKUNG · Tauchen/Ducken: Button TAUCHEN · ' +
  'Medkit: Button MEDKIT · Fallschirm: Button SCHIRM · ' +
  'Im Auto: Buttons HUPE und RADIO rechts · Kamera Nah/Mittel/Fern/Ego/Kino: Button KAMERA · ' +
  'Handy: Knopf Handy oben links (Badge bei neuen Nachrichten) · Hilfe: ? oben links · Foto: Kamera-Knopf · Pause: Button oben links · ' +
  'Boot/Fluggerät: EIN/AUS zum Ein-/Aussteigen, dazu die Knöpfe ▲/▼ (Gas/Schub), AUF/AB (ziehen/drücken bzw. Kollektiv), TRIM−/TRIM+, HÖHE (Heli) und KAM (Cockpit/Außen) · Absprung: EIN/AUS, dann SCHIRM · ' +
  'Militaria-Bunker: EIN/AUS öffnet den Laden · Panzer/Jeep: FEUER schießt, ZIELEN zielt · Falke AH: FEUER = Rakete, ZIELEN = Bord-MG, X = Täuschkörper, Joystick = fliegen, ▲ = Kollektiv hoch · ' +
  'Sammeln: 60 Objekte in 6 Gruppen – EIN/AUS oder Drüberlaufen sammelt ein, Handy → Album zeigt Sammlung & Foto-Motive';

export const TUTORIAL_DURATION_SEC = 12;

export const MISSION_START_HINT =
  'Gelbe Marker auf der Karte = Missionen · E startet eine Mission';

/** Erste Schritte nach dem Tutorial (ab v5.8): wo Missionen, Läden und Garagen sind. */
export const FIRST_STEPS_HINT =
  'Startziele: Story-Mission, Job oder Stadt ansehen – Hilfe jederzeit über ? oben links.';

export const FIRST_STEPS_REWARD_HINT =
  'Startpaket: 200 $ Bonus und dein erster Wagen Kestrel 240 stehen am Start bereit.';

export const CONTROL_HELP: ReadonlyArray<{ title: string; rows: ReadonlyArray<[string, string]> }> = [
  {
    title: 'Zu Fuß',
    rows: [
      ['Laufen', 'W A S D / Pfeiltasten'],
      ['Sprint (verbraucht Ausdauer)', 'Shift – leer = Pause bis erholt'],
      ['Sprung / Klettern', 'Leertaste (Klettern: Leertaste gegen Mauer, Geländer, Auto, Kiste, Zaun)'],
      ['Ducken / Schleichen / Tauchen', 'C / Strg halten (in Pause: Halten / Umschalten)'],
      ['Deckung', 'G'],
      ['Deckungswechsel', 'in Deckung Sprint + Richtung'],
      ['Kamera', 'Maus (Doppelklick = Zeiger sperren), 360° frei'],
      ['Zielen (ADS)', 'Rechte Maustaste – über die rechte Schulter, Fadenkreuz, Ziel-Zoom'],
      ['Scharfschützen-Zielfernrohr', 'Rechte Maustaste – starker Zoom (sobald ein Scharfschützengewehr ausgerüstet ist)'],
      ['Interagieren / Mission starten', 'E'],
      ['Mit Fußgänger reden (wenn nah)', 'E – öffnet das Gesprächs-Panel'],
      ['Fahrzeug ein/aus', 'F'],
      ['Waffe ziehen / wechseln', 'Q oder 1–4'],
      ['Schießen / Zielen', 'Linke / Rechte Maustaste'],
      ['Nachladen', 'R'],
      ['Medkit benutzen', 'M'],
      ['Fallschirm öffnen', 'K (in der Luft ab 6 m)'],
      ['Handy öffnen', 'H (zu Fuß) oder Handy-Knopf oben links – im Auto ist H die Hupe'],
      ['Hilfe / Tutorial', '? oben links'],
    ],
  },
  {
    title: 'Fahrzeug',
    rows: [
      ['Ein-/Aussteigen', 'F'],
      ['Gas / Bremse', 'W / S'],
      ['Lenken', 'A / D'],
      ['Handbremse', 'Leertaste'],
      ['Nitro', 'Shift / N'],
      ['Hupe', 'H'],
      ['Radio-Sender weiter', 'R'],
      ['Radio stumm / an', 'M'],
      ['Kamera umschalten', 'V – Nah / Mittel / Fern / Ego (Cockpit) / Kino'],
      ['Sonderfunktion (Gabel, Schaufel, Mulde, Türen, Auflieger)', 'X oder E (Handy: AKTION)'],
      ['U-Bahn ein-/aussteigen (an Stationen, Türen offen)', 'F'],
      ['Fahrrad treten', 'W / Gas – verbraucht Tritt-Ausdauer, Rollen erholt sie'],
      ['Fahrrad Bunny-Hop', 'Leertaste (Handy: Sprung) – springt über Bordsteine und Hindernisse, kein Motorgeräusch, kein Drive-by'],
      ['Radlader Schaufel', 'Aktion halten hebt die Schaufel stufenlos, loslassen senkt sie – hebt Autos und Holzkisten auf (Baustelle Kronenviertel)'],
      ['Sattelzug', 'Auflieger mit X/E abkuppeln; er bleibt stehen. Nah an die Sattelkupplung fahren und erneut kuppeln. Schiebt Autos weg, langer Bremsweg'],
      ['Kasten-LKW & Busse', 'Fahren Zäune, Tonnen und leichte Deko ohne Tempo-Verlust um. Bus: Türen mit X/E öffnen, langsam stehen – Fahrgäste steigen ein'],
    ],
  },
  {
    title: 'Boot (Speedboat, Segelboot, Jetski)',
    rows: [
      ['Ein-/Aussteigen', 'F – am Steg, Kai oder vom Boot ins Wasser (schwimmen)'],
      ['Gas / Bremse (Segelboot: Segel setzen / reffen)', 'W / S'],
      ['Lenken', 'A / D – Boote neigen sich in Kurven, Jetski ist wendiger'],
      ['Handbremse / Anker', 'Leertaste'],
      ['Kamera umsehen', 'Maus (Fahrzeugkamera wie im Auto)'],
      ['Orte', 'Hafenbecken an den Stegen, Lagune (Jetski, Speedboat) – Bojen markieren die Anleger'],
      ['Bootsrennen Lagune', 'Mit Speedboat oder Jetski am Startboot in der Lagune losfahren (Ringe der Reihe nach) – 600 $ Belohnung'],
    ],
  },
  {
    title: 'Helikopter',
    rows: [
      ['Ein-/Aussteigen', 'F am Helipad (Flughafen im Norden, Rettungswache an der Lagune) – in der Luft: Absprung mit Fallschirm (F, dann K)'],
      ['Kollektiv hoch / runter (Start, Landung, Höhe)', 'Leertaste / C (oder Leertaste + W / S)'],
      ['Vorwärts / Rückwärts fliegen', 'W / S'],
      ['Schwenken (Gieren)', 'A / D'],
      ['Höhe halten', 'Shift'],
      ['Trimmung', 'Q / E'],
      ['Kamera Cockpit / Außen', 'V'],
    ],
  },
  {
    title: 'Flugzeug (Propellerflugzeug, Wasserflugzeug)',
    rows: [
      ['Ein-/Aussteigen', 'F – Propellerflugzeug auf der kurzen Piste im Norden, Wasserflugzeug am Hafensteg'],
      ['Schub', 'W (mehr) / S (weniger, am Boden bremsen)'],
      ['Rollen / Kurven', 'A / D – in der Luft neigt sich das Flugzeug in die Kurve'],
      ['Abheben', 'Leertaste (Nase hoch) – erst ab Abhebegeschwindigkeit (ca. 90–95 km/h)'],
      ['Sinken / Landen', 'C (Nase runter) – sanft aufsetzen, Fahrwerk ist immer ausgefahren'],
      ['Trimmung', 'Q / E'],
      ['Kamera Cockpit / Außen', 'V'],
      ['Wasserflugzeug', 'Startet und landet nur auf dem Wasser (Hafenbecken, Lagune); das Propellerflugzeug nur auf der Piste'],
      ['Luftrennen', 'Mit Heli oder Flugzeug durch den ersten Ring über der Stadt fliegen – 900 $ Belohnung'],
    ],
  },
  {
    title: 'Militaria-Bunker (ab v3.4)',
    rows: [
      ['Ort', 'Militaria-Bunker am nördlichen Stadtrand (Karte: Symbol an der Nordstraße) – Eingang mit E öffnen (Handy: EIN/AUS)'],
      ['Angebot', 'Wolf 4x4 (12.000 $, Miete 1.800 $), Mule LKW (9.000 $, Miete 1.400 $), Rhino KPz (45.000 $, Miete 6.000 $), Falke AH (60.000 $, Miete 7.500 $) – jeweils 10 Minuten Miete, Kauf mit Bestätigung'],
      ['Rhino KPz (Panzer)', 'W/S Gas und Bremse, A/D lenken, Linksklick = 120-mm-Kanone (24 Granaten, lädt automatisch nach), Turm zielt selbst auf Fahrzeuge und Polizei, Panzerung hält normale Kugeln ab, Polizeiautos werden gerammt'],
      ['Wolf 4x4 (Jeep)', 'Schnell und robust, Linksklick = Dach-MG (150 Schuss, Feuerstoß, danach kurze Pause)'],
      ['Falke AH (Kampfhubschrauber)', 'Leertaste = Kollektiv hoch (Start), W/S vor/zurück, A/D schwenken, Shift Höhe halten · Linksklick = Rakete mit Zielerfassung (12, lädt nach), Rechtsklick = Bord-MG (240 Schuss), X = Täuschkörper (3)'],
      ['Munition auffüllen', 'Am Bunker bzw. Helipad landen und kurz warten – Munition und Täuschkörper werden automatisch aufgefüllt'],
      ['Fahndung', 'Jeder Schuss mit Panzer, Jeep-MG, Rakete oder Bord-MG erhöht die Fahndung (bis 5 Sterne). Ab 5 Sternen rücken SWAT-Team und Polizeihubschrauber an. Zivile Fußgänger flüchten'],
      ['Handy-Steuerung', 'Joystick links = fahren/fliegen, FEUER = schießen (Panzer-Kanone, Jeep-MG, Rakete), ZIELEN = zielen bzw. Bord-MG, X = Täuschkörper, ▲ = Kollektiv hoch, EIN/AUS = ein-/aussteigen'],
    ],
  },
  {
    title: 'Kampf',
    rows: [
      ['Waffe ziehen / wechseln', 'Q oder 1–4'],
      ['Schießen', 'Linke Maustaste'],
      ['Zielen', 'Rechte Maustaste'],
      ['Nachladen', 'R (Balken über dem Fadenkreuz)'],
      ['Deckung', 'G an Wand, Ecke oder Auto – Zielen = über die Deckung schauen und schießen, sonst blind'],
      ['Ausweichen', 'Z / Alt – kurzer Sprung zur Seite, halber Schaden'],
      ['Neue Waffen', 'Wespe P-9 (schnelle PDW), Luchs K-5 (Karabiner, halbautomatisch), Rauchgranate (Sichtschutz) – im Ammu-Neon kaufbar'],
      ['Drive-by', 'Im Auto mit Pistole, Revolver, Vesper MK-2 oder Wespe P-9: Linksklick / FEUER schießt zur Seite auf das nächste Ziel'],
      ['Schadensanzeige', 'Roter Pfeil am Bildschirmrand zeigt die Richtung des Angreifers'],
      ['Schutzwesten & Ausrüstung', 'Leichte Weste (100 Schildpunkte) und schwere Weste (150, 10 % weniger Schaden), Helm (−20 % Schaden) und Munitionstaschen im Waffenladen – Reparatur an der Theke oder neu kaufen, wenn sie kaputt ist'],
      ['Waffenkammer', 'Zuhause am Waffenschrank und im Waffenladen: Waffen ansehen, Anbauteile anbauen, in Platz 1/2 legen (Taste 1/2) und verkaufen'],
      ['Anbauteile', 'Visier: mehr Zoom und Zielhilfe, deutliches Zielbild · Griff: weniger Rückstoß und Streuung · Lauf: mehr Reichweite und Durchschlag · Magazin: mehr Patronen, längeres Nachladen · Schalldämpfer: leise, weniger Polizei · Tarnfarbe: nur Optik'],
      ['Handy-App Ausrüstung', 'Zeigt beide Waffenplätze mit Anbauteilen, Munition und Wirkung in Zahlen sowie Weste, Helm und Munitionstaschen'],
      ['Schießstand', 'In Ammu-Neon hinten links: E öffnet die Übungsauswahl mit fünf Übungen (Präzision, Schnelle Ziele, Bewegliche Ziele, Durchschlag, Nahkampf) – Geldbelohnung und Bestzeit je Übung im Spielstand'],
    ],
  },
  {
    title: 'Drive-by (aus dem Auto)',
    rows: [
      ['Erlaubte Waffen', 'Kestrel 9, Blackwood .44, Vesper MK-2, Wespe P-9 (keine Schrotflinte, kein Scharfschützengewehr)'],
      ['Erlaubte Fahrzeuge', 'Autos, Pickups, LKW, Busse und Baustellenfahrzeuge – nicht auf Motorrad, Fahrrad, Boot, Flugzeug oder Helikopter'],
      ['PC', 'Während der Fahrt Linke Maustaste halten (Feuer), Q wechselt die Waffe, R lädt nach'],
      ['Handy', 'FEUER-Knopf rechts unten – Auto-Ziel nimmt das nächste Ziel in Fahrtrichtung, weiterfahren mit dem Joystick'],
      ['Munition', 'Es wird die eigene Munition der Waffe verbraucht'],
    ],
  },
  {
    title: 'Handy (Touch)',
    rows: [
      ['Joystick links', 'Laufen (360°) / im Auto lenken'],
      ['Rechte Bildschirmhälfte wischen', 'Kamera 360° drehen (nicht auf den Touch-Knöpfen)'],
      ['Buttons rechts', 'Gas, Bremse, Handbremse, Sprint/Nitro, Sprung, Ducken, EIN/AUS, Waffe, Feuer, Nachladen, Zielen, DECKUNG, TAUCHEN, MEDKIT, SCHIRM'],
      ['Sprint-Button', 'Rechte Spalte, mind. 44 px – halten zum Sprinten'],
      ['Ducken-Button', 'Tippen (Umschalten) oder halten (Einstellung Pause: Ducken)'],
      ['HUPE / RADIO (im Auto)', 'Buttons rechts oben'],
      ['Kamera im Auto (Nah/Mittel/Fern/Ego/Kino)', 'Button KAMERA rechts oben (mind. 44 px)'],
      ['Handy', 'Knopf Handy oben links (mit Badge für neue Nachrichten)'],
      ['Hilfe / Pause', '? bzw. Button oben links'],
      ['Fotomodus', 'Kamera-Knopf oben links'],
      ['Mit Fußgänger reden', 'großer Knopf „Reden mit …“ unten, wenn du nah bist (mind. 44 px)'],
      ['Mit NPC in Gebäuden reden', 'großer Knopf „Reden mit …“; an der Theke öffnet der Knopf „Theke“ bzw. „Laden öffnen“ das Ladenpanel'],
    ],
  },
  {
    title: 'Fotomodus',
    rows: [
      ['PC: Start / Ende', 'F10 oder Kamera-Knopf im HUD'],
      ['PC: Drehen / Zoomen', 'Maus ziehen / Mausrad'],
      ['PC: Beenden', 'ESC oder F10'],
      ['Handy: Start / Ende', 'Kamera-Knopf / „Beenden“'],
      ['Handy: Drehen / Zoomen', '1 Finger ziehen / 2 Finger'],
    ],
  },
  {
    title: 'Pausenmenü',
    rows: [
      ['Zielhilfe', 'An / Aus'],
      ['Kamera-Empfindlichkeit', 'Niedrig / Normal / Hoch'],
      ['Kamera Y invertieren', 'An / Aus'],
      ['Kamera-Wackeln', 'An / Aus'],
      ['Kamera im Auto', 'Nah / Mittel / Weit / Ego / Kino'],
      ['Kamera-Rückzentrierung', 'Aus / Niedrig / Normal / Stark'],
      ['Lenk-Empfindlichkeit', 'Niedrig / Normal / Hoch'],
      ['Joystick (Touch)', 'Analog / Digital'],
      ['Ducken', 'Halten / Umschalten'],
      ['Vibration (Touch)', 'An / Aus'],
      ['Grafik-Preset', 'Niedrig / Mittel / Hoch / Ultra'],
      ['Bewegungsunschärfe', 'An / Aus (nur bei hoher Geschwindigkeit, ab Hoch/Ultra)'],
      ['Lautstärke', 'Regler 0–100 %'],
      ['Touch-Steuerung', 'Auto / An / Aus'],
      ['Ansicht im Auto', 'Außen / Innen (auch Taste V)'],
    ],
  },
  {
    title: 'Freies Spiel',
    rows: [
      ['Missionen', 'E am gelben Marker (5 Stück)'],
      ['Läden', 'E am Marker: Werkstatt, Waffenladen, Imbiss'],
      ['Taxi „Nachtfahrt“', 'E am Taxistand Neon Heights (City Cab 90)'],
      ['Kiezpakete', '25 Stück – einfach einsammeln'],
      ['Fußgänger & Dialoge', 'E in der Nähe (am Handy großer Reden-Knopf) – Tipps, Gerüchte, Aufgaben, Geheimcodes'],
      ['NPCs in Gebäuden', 'In den 8 begehbaren Gebäuden stehen NPCs mit Dialogen (Herr Brandt im Autohaus). Reden-Knopf vs. Theke trennen: E an der Theke öffnet den Laden, E beim NPC öffnet das Gespräch.'],
      ['Erfolge / Statistik', '30 Erfolge in 9 Gruppen mit Fortschritt, Statistik-Seite (Spielzeit, Kilometer, Geld, Missionen, Nebenmissionen, Sterne-Aktionen, Trefferquote, Bestzeiten, Fahrzeuge, Firmen) im Startmenü („Erfolge & Statistik“), im Pausenmenü-Tab „Statistiken“ und als Handy-App „Statistik“. Freischaltungen erscheinen kurz oben im HUD (unter dem Missionsbanner). Alles im Spielstand, ohne Server.'],
      ['Radio (im Auto)', 'R = Sender (Pop, Rock, Nachrichten), M = stumm · Radio-Lautstärke in den Einstellungen'],
      ['Speichern', 'automatisch · „Weiter“ im Startmenü'],
      ['Geheimcodes', 'Es gibt Geheimcodes: Tippe z.B. GELD, STERNE, REGEN oder REPARATUR im laufenden Spiel (nicht in Menüs).'],
      ['Fahndung', 'Ab 2 Sternen Motorrad-Polizei, ab 3 Sternen schwer bewaffnete Beamte, ab 4 Sternen Heli und Strassensperren mit Reifenstacheln, ab 5 Sternen SWAT-Team mit Van. Verstecke dich nachts in dunklen Ecken, in Gebäuden oder auf Dächern; Umlackieren in der Werkstatt senkt die Fahndung.'],
      ['Polizei-Alltag (ab v8.9)', 'Verkehrskontrollen: Streifenwagen halten dich an bei zu schnellem Fahren, ohne Licht bei Nacht (Taste U oder Handy → Polizei → Licht) oder mit beschädigtem Auto – anhalten, im Handy → Polizei Strafe zahlen oder abhauen. 3 feste Blitzer + 1 mobiler Blitzer (wechselt je Spieltag): zu schnell = Blitz, Bußgeldbescheid per Nachricht von der Stadtkasse, zahlbar in der Polizei-App. Nach Flucht ab 3 Sternen bleibt ein Haftbefehl für 3 Spieltage (Polizei erkennt dich schneller); loswerden beim Gericht (Revier 1) oder per Anwalt (Handy → Polizei, kostet Geld, ca. 25 s Wartezeit, senkt auch die Fahndung). Bei 0–1 Sternen nimmt die Polizei dich fest (Ansprechen, Handschellen), erst ab 2 Sternen schießt sie.'],
      ['Straßenaufträge (ab v9.9)', 'Acht kurze Aufträge von Leuten auf der Straße: Sprich sie mit E an oder lass dich ansprechen. Fahrradkurier (Paket im Hinterhof in 5 Minuten abliefern), Schlüssel im Auto mit dem Dietrich holen, alten Mann zur Werkstatt fahren, Hund im Aurora Park einfangen, Generator fürs Konzert holen, Medikament in Eile zur Nachbarin bringen, Werkzeug aus dem Bus an der Endhaltestelle holen und ein verlorenes Portemonnaie finden. Beim Portemonnaie entscheidest du: zurückgeben bringt Finderlohn und eine Empfehlung (+25 $ beim nächsten Straßenauftrag), behalten bringt mehr Geld und Fahndung. Die Nachbarin hilft später (+20 $ beim nächsten Straßenauftrag). Lohn 40–150 $, im Handy unter Missionen, auf der Karte als Marker, unabhängig von der Story.'],
      ['Turniere & Ligen (ab v9.8)', 'Handy-App „Turniere“ (eine Stelle für alle Wettbewerbe, plus Kartenfilter „Turniere“): Renn-Meisterschaft mit 8 Rennen über mehrere Spieltage (Punkte 10-8-6-4-2-1, fünf Gegner mit eigenem Können, Meisterprämie und Pokal in der Wohnung), Schießwettbewerb am Schießstand in Ammu-Neon (5 Durchgänge, Zeit und Treffer zählen, Bestenliste gegen Computersschützen, kleine Prämien je Durchgang, großer Preis am Ende), Angel-Turnier am Angelsteg Kiefernsee (ein Spieltag, 3 Stunden Zeitfenster, größter und schwerster Fisch gewinnt gegen andere Angler) und Fest-Jahreswertung (die fünf Fest-Wettbewerbe zählen mit Punkten zusammen). Anmeldung kostenlos, Abbrechen ohne Strafe, alles lokal, jede Saison (20 Spieltage) wiederholbar.'],
      ['Gefängnis (ab v9.4)', 'Bei Verhaftung kommst du in die Haftanstalt: Zelle, Zellengang, Kantine, Werkstatt, Wäscherei, Besucherraum, Krankenstation und Hof mit Mauer und Wachturm. Wärter laufen feste Runden mit Sichtkegel, Kameras schwenken. Schleichen (C / Knopf) macht keine Geräusche; in Schränken, unter Pritsche/Krankenbett oder im Wäschekorb verstecken. Vier Ausbruchswege musst du selbst vorbereiten und gehen: Wäscherei (Wäschekorb, Lieferwagen an der Rampe), Hof (Leiter zur Mauer beim Schichtwechsel), Werkstatt (Werkzeug, Gitter lösen, Kanal) und Besucherraum (Papiere beim Hehler, Ausgang unbemerkt passieren). Kameras per Sicherungskasten (braucht Werkzeug) abschalten. Strafe absitzen öffnet die Hauptpforte. Scheitern = längere Strafe + weniger Privilegien; Erfolg = frei mit Fahndung.'],
      ['Garagen', '3 Garagen (Hafen, Altstadt Kronenviertel, Lindenpark) an der Tür kaufen (E). Mit dem Auto ans Tor fahren und E drücken = Fahrzeug einlagern (bis 4, Zustand bleibt). In der Garage Herausholen am Tor oder Verkaufen zum halben Preis.'],
      ['Safehouse', 'Im Bett schlafen: Schwarzblende, Zeit springt auf 8:00 Uhr, Wetter und Verkehr aktualisieren sich, Fahndung sinkt um einen Stern, Leben voll, Auto-Save. Kleiderschrank: 6 Outfits wechseln.'],
      ['Pausenmenü', 'ESC/P: Tabs Karte (Ziehen, Zoom +/− oder 2 Finger, Tippen = Wegpunkt, Taxi-Schnellreise), Missionen, Statistiken, Einstellungen, Speichern/Laden.'],
      ['Notdienste', 'Handy → Notruf: 110 Polizei, 112 Feuerwehr (löscht brennende Autos/Mülltonnen) oder Krankenwagen (Sanitäter versorgen dich). Du kannst Feuerwehrauto und Krankenwagen selbst fahren und verdienst dabei Geld.'],
      ['Freizeit: Mini-Spiele (ab v4.6)', 'Vier Orte in der Stadt: Neon Bowl (Bowling, 3 Frames gegen Lena, Ziel/Spin/Kraftbalken), Kneipe Zum Rostigen Anker (Darts 301 gegen Kai, bewegtes Fadenkreuz), Billiardclub Alte Münze (6 Kugeln in 75 s einlochen), Pixel-Palast (Arcade Ufo-Jagd, 60 s, Highscore). An der Theke bzw. Dartscheibe E drücken bzw. Knopf tippen, Einsatz 0/20/50/100 $ wählen, spielen, Ergebnis und Rekord speichern. Abbruch im Spiel erstattet den Einsatz.'],
      ['Eigene Firmen (ab v5.6)', 'Sechs Betriebe kaufen: Kiosk (Palmenhain), Imbiss (Lagunenbucht), Waschanlage (Lindenhof), Werkstatt (Eisenkai), Pfandleihe (Altstadt), Nachtclub (Neon Strip). Knopf „Firmen“ rechts oder Firmen-Tresen im Betrieb (E/AKTION): kaufen, in zwei Stufen ausbauen, Tagesertrag abholen. Tagesertrag kommt beim Tageswechsel dazu, wird aber nicht still gutgeschrieben – beim Betreten des eigenen Betriebs oder über „Abholen“ einsammeln. Einmal pro Tag am Tresen die Aufgabe machen (Waren auffüllen, Kunden bedienen, Kasse leeren, 10–16 s), sonst gibt es an dem Tag weniger Geld.'],
      ['Banden, Reviere & Lager-Überfälle (ab v6.1)', 'Drei Banden: Kronenjungs (Altstadt), Neonkobras (Neon Strip), Lindenwölfe (Lindenpark) – eigene Farben, Autos und Waffen. Betrittst du ihr Revier, erkennen sie dich; machst du Ärger, greifen sie an. Jedes Revier hat einen Einfluss-Wert: Kämpfe, vertriebene Gruppen (2 Patrouillen erledigen) und Überfälle auf Bandenlager senken den Banden-Einfluss und heben deinen. Bei 0 gehört das Revier dir: weniger Feinde und alle 3 Minuten Spielzeit 90 $ Einnahmen. Zwei Lager (Neon Strip, Lindenpark): am Lager E drücken oder „Überfall planen“ – erst auskundschaften (Marker), dann reingehen, Wachen ausschalten, Beute nehmen und raus zum Fluchtpunkt. Funk begleitet, es gibt 650 $ Lohn, und der nächste Überfall ist im anderen Lager möglich. Nach 3 Spieltagen versucht die Bande, ein eigenes Revier in 2 Wellen zurückzuholen – verteidige es. Die Polizei reagiert auf Kämpfe wie im freien Spiel; in Story-Missionen bleibt sie aus.'],
      ['Stadtleben & Verkehr (ab v7.6)', 'Autofahrer weichen schnellen Autos aus, hupen, wenn du im Weg stehst, und umfahren stehende Hindernisse. Morgens (7–9) und abends (16–19) ist mehr Verkehr und kleine Rückstaus an Kreuzungen. Selten bleibt ein Auto liegen (Warnblinker, Fahrer steigt aus) – mit dem Auto langsam daneben anhalten und kurz warten: Das Pannenfahrzeug wird für Geld abgeschleppt. Zwei Baustellen (Kronenallee, Palmenallee) wechseln sich mit Absperrung, Bagger und Umleitung ab. Busse halten an Haltestellen und lassen Fahrgäste ein- und aussteigen. Bei Unfällen mit zu hohem Tempo oder Rempler kommt ein Streifenwagen.'],
      ['Wassersport (ab v10.1)', 'Bootsverleih am Kiefernsee und am Hafenkai (E am Verleih): Ruderboot, Motorboot, kleines Schnellboot und Jetski – pro Spieltag mieten oder kaufen. Im Boot mit E die Aktion ausführen bzw. Knopf tippen: Angeln vom Boot (eigene Fische: Hering, Makrele, Dorsch, Wolfsbarsch, Butt, Lachs, Thunfisch), Container im Hafen für einen Schmuggel-Auftrag aufnehmen und in der Lagune abliefern (+480 $), Schnellboot-Rennen gegen drei Gegner (+650 $ Sieg), an der Wrackstelle im Kiefernsee mit Sauerstoff tauchen (drei Wrackteile + Kiste bergen, +420 $). Anlegen: langsam an einen Steg fahren. Bei zu schneller Kurve kentert das Boot (nicht tödlich, du schwimmst zurück). Die Wasserschutzpolizei verfolgt dich nur bei Fahndung im Hafenbereich. Karte: Marker unter Freizeit und Umland.'],
      ['Umland entdecken (ab v9.10)', 'Rund um Kiefernbrunn liegen jetzt Bauernhof mit Hofladen, Sägewerk, Aussichtsturm (Fernblick + Foto-Motiv), Wohnmobil-Stellplatz am See, verlassene Tankstelle, Waldhütte, Steinbruch und Windräder. Feldwege, Waldpfade für Motorrad/Quad, Schotterstrecke zum Steinbruch und der Seerundweg mit Bänken und Grillplatz verbinden sie. Bauern, Spaziergänger, Radfahrer und Jäger sind unterwegs; Rehe und Vögel laufen bzw. fliegen weg, wenn du kommst, Kühe stehen auf der Weide. Am Hofladen E für regionale Waren, am Turm E für den Fernblick, am Grillplatz E für ein Picknick (einmal/Tag), am Stellplatz E für eine Übernachtung im Wohnmobil (+8 Stunden, Heilung), im Steinbruch E für Sprengung (30 $ Sprengstoff, Gestein) oder kleinen Diebstahl. Kartenfilter „Umland“ zeigt alle Orte.'],
      ['Nebenjobs Runde 2 (ab v4.2)', 'Handy → Missionen oder Startmarker: Fahrdienst (eigenes Auto oder Miet-Taxi, Trinkgeld, Streik/Sturm), Rettungsdienst (Krankenwagen, EKG-Rhythmus mit E/TAKT tippen, ins Krankenhaus), Feuerwehr (Feuerwehrauto, Wasserwerfer, Hindernis räumen, Person retten), Fischer-Lieferant am Kiefernsee (Pickup, Netze/Kisten, Schmugglerfund). Nach 3 Erfolgen pro Stufe gibt es ein Zertifikat und mehr Lohn (Stufe 1–3).'],
    ],
  },
  {
    title: 'System',
    rows: [
      ['Pause', 'ESC / P / Button oben links'],
      ['Handy', 'H (zu Fuß) / Handy-Knopf oben links'],
      ['Hilfe / Tutorial', '? oben links'],
      ['Hupe', 'H (im Auto)'],
      ['Fotomodus', 'F10 / Kamera-Knopf im HUD'],
      ['Mission starten', 'E am gelben Marker'],
    ],
  },
];

export const TOAST_TEXTS = {
  busted: 'Verhaftet',
  wasted: 'Ausgeraubt',
  missionCompleted: 'Mission geschafft',
  missionFailed: 'Mission fehlgeschlagen',
  missionStarted: 'Mission gestartet',
  newGame: 'Neues Spiel gestartet',
  restarted: 'Neustart – viel Glück!',
  saveCorrupt: 'Dein Spielstand war beschädigt. Er wurde gesichert und nicht überschrieben – du startest mit einem neuen Stand.',
  saveVersion: 'Der Spielstand stammt aus einer älteren oder unbekannten Version und wurde nicht übernommen.',
} as const;

export const MISSION_STATUS_LABELS: Readonly<Record<string, string>> = {
  started: 'Mission',
  checkpoint: 'Checkpoint',
  completed: 'Geschafft',
  failed: 'Fehlgeschlagen',
  cancelled: 'Abgebrochen',
};

export const TOUCH_BUTTON_LABELS = {
  gas: 'Gas',
  brake: 'Bremse',
  handbrake: 'Handbremse',
  nitro: 'Sprint',
  jump: 'Sprung',
  crouch: 'Ducken',
  action: 'Ein/Aus',
  weapon: 'Waffe',
  fire: 'Feuer',
  reload: 'Nachladen',
  aim: 'Zielen',
  view: 'Kamera',
  dive: 'Tauchen',
  cover: 'Deckung',
  heal: 'Medkit',
  parachute: 'Schirm',
  vehicleAction: 'AKTION',
  wheel: 'RAD',
  dodge: 'AUSW',
  light: 'LICHT',
} as const;

export const DRIVE_BY_TOUCH_LABEL = 'Drive-by: FEUER';
export const DRIVE_BY_DESKTOP_LABEL = 'Drive-by: Linksklick';

