# Vollgas v0.6: Aufträge, Geld und Bestzeiten

Reine Logik in `src/vollgas/sim/missions.ts` (getestet in `missions.test.ts`), Laufzeit-Logik in
`MissionRun`, Darstellung in `engine.ts` (Ringe, Pfeil, Schanze, Gegner), HUD, Menü und
`VollgasMissions.tsx`. Sounds für Checkpoint/Erfolg/Fehlschlag per WebAudio (`audio.ts`).

## Auftrags-Menü

- Knopf „Aufträge“ im HUD (neben Garage) und im Start-/Pause-Menü.
- Liste der sichtbaren Aufträge mit Name, Typ, Ziel, Belohnung, Stufe (leicht/mittel/hart),
  Bestzeit/Bestpunkten und Medaille.
- „Hinfahren“ markiert den Startpunkt mit einem Pfeil auf der Straße; im HUD zeigt ein
  Kompasspfeil die Richtung und die Entfernung in Metern. Wer innerhalb von 7,5 m vorbeikommt,
  startet den Auftrag.
- „Sofort starten“ setzt Fahrzeug an den Start (Teleport, Auftrag läuft).
- Abbrechen: X im Auftrags-HUD oder „Abbrechen“ in der Liste. Kein Geld, kein Eintrag.
- Öffnen des Auftrags-Menüs bucht vorher die Combo der freien Fahrt aus und pausiert das Spiel.

## Typen und Werte

| id | Name | Typ | Stufe | Sterne ab | Belohnung | Limit | Gold | Silber | Bronze |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| rundkurs | Rundkurs am Stadtrand | Zeitrennen | leicht | 0 | 450 € | 26 s | 18,5 s | 21,5 s | 26 s |
| duell-nord | Duell auf der Nordgeraden | Duell | leicht | 0 | 600 € | 24 s | 17 s | 19,5 s | 24 s |
| lieferung-allee | Lieferung an die Allee | Lieferung | leicht | 0 | 500 € | 24 s | 14,5 s | 17,5 s | 24 s |
| drift-platz | Drift auf dem Platz | Drift | mittel | 2 | 900 € | 60 s | 4200 P | 3000 P | 2000 P |
| stunt-schanze | Sprung an der Schanze | Stunt-Sprung | mittel | 2 | 1200 € | 45 s | 34 m | 24 m | 14 m |
| stadt-sprint | Stadt-Sprint | Zeitrennen | hart | 5 | 1500 € | 30 s | 22 s | 25 s | 30 s |
| duell-sued | Duell in der Südkurve | Duell | hart | 5 | 1800 € | 29 s | 21 s | 24 s | 29 s |
| lieferung-ost | Nachtlieferung ans Ostende | Lieferung | hart | 5 | 2500 € | 30 s | 20 s | 24 s | 30 s |

- **Zeitrennen**: Ringe in fester Reihenfolge (7 bzw. 9), Trefferradius 6,5 m, Ringe in der Luft,
  der nächste Ring leuchtet hell und hat den Pfeil darüber. Zeit abgelaufen = Fehlschlag.
- **Duell**: Gegner startet 6 m vor, fährt kinematisch auf der rechten Spur mit Grundtempo
  22,2 m/s (leicht) bzw. 21,5 m/s (hart). Gummiband: Vorsprung/Abstand auf 60 m normiert,
  Gegner wird bis 12 % langsamer (wenn vorn) oder schneller (wenn hinten). Sieg, wenn der
  Spieler alle Ringe vor dem Gegner erreicht; erreicht der Gegner den letzten Ring zuerst,
  ist der Auftrag verloren.
- **Drift**: Punkte pro Sekunde = min(2,2; (Querschlupf − 12°)/13) × (km/h / 3,6) × 2,2 × Combo.
  Erst ab 12° Querschlupf und 20 km/h. Combo steigt beim Driften um 0,35/s bis 4, fällt sonst um
  0,8/s auf 1, Crash setzt sofort auf 1. Nach 60 s zählt die Punktzahl gegen Bronze/Silber/Gold.
- **Lieferung**: Ziel weit weg (Allee-Süd bzw. Ostende), Trefferradius 7,5 m. Jeder harte Crash
  (Wand, Haus, Weltgrenze, mindestens 0,6 s Abstand) kostet 30 % Ladung und 3 s Zeit. Unter
  70 % Ladung ist Schluss („Ladung gebrochen“). Ankunft mit heiler Ladung zählt nach Restzeit.
- **Stunt-Sprung**: Schanze bei Bogenlänge 215 m am östlichen Stadtrand (3,8 m breit, 5,2 m
  lang, 1,05 m hoch). Über 9 m/s gerade darüber startet den Flug (Absprung v = Tempo × 0,202).
  Landung: |Gierung weichung| > 0,35 rad oder |Wanken| > 0,25 rad = „Schief gelandet“;
  Weite unter 14 m = „Zu kurz gesprungen“; sonst Bronze/Silber/Gold nach Weite.

## Sterne, Medaillen, Geld

- Zeitaufträge: Zeit ≤ Gold = 3 ★, ≤ Silber = 2 ★, ≤ Limit = 1 ★, sonst 0.
- Drift/Stunt: Wert ≥ Gold = 3 ★, ≥ Silber = 2 ★, ≥ Bronze = 1 ★, darunter 0.
- Medaillen: 3 ★ Gold, 2 ★ Silber, 1 ★ Bronze. Bei mehreren Läufen zählt der beste Sternestand.
- Belohnung nur bei Erfolg (mindestens 1 ★), Fehlschlag zahlt 0 €. Tages-Auftrag zahlt doppelt
  (gerundet).
- Sichtbarkeit: `requiredStars` 0 (leicht), 2 (mittel), 5 (hart). `visibleMissions(stars)` filtert,
  `nextUnlock(stars)` nennt die nächste Stufe.

## Freie Fahrt

- Combo 0 bis 600, nur wenn kein Auftrag läuft.
- Über 100 km/h: +((km/h − 100)/100) × 6 pro Sekunde.
- Drift (Schlupf > 0,32 und über 25 km/h): + Schlupf × km/h × 0,12 pro Sekunde.
- Beinahe-Crash (Bot-Auto zwischen 2,2 m und 4,4 m Entfernung, Bot fährt): +25, danach 3 s Pause.
- Harter Crash: Combo auf 0.
- Auszahlung beim Pausieren, Öffnen des Auftrags-Menüs oder Start eines Auftrags:
  ab 150 Combo `min(20, floor(Combo / 80))` €, sonst 0. Combo danach auf 0.

## Tages-Auftrag

- Datum lokal als `JJJJ-MM-TT` (`dateKey`). FNV-1a-Hash über das Datum, Modulo über die frühen
  Aufträge (`requiredStars ≤ 2`). Gleiches Datum = gleicher Auftrag, zahlt doppelt.

## Speicherformat (`localStorage`)

Schlüssel `fmplays_vollgas_progress_v1`:

```json
{
  "v": 1,
  "money": 1250,
  "best": {
    "rundkurs": { "stars": 3, "runs": 2, "time": 18.12, "medal": "gold" },
    "drift-platz": { "stars": 2, "runs": 1, "points": 3100, "medal": "silber" },
    "stunt-schanze": { "stars": 2, "runs": 1, "distance": 26.4, "medal": "silber" }
  }
}
```

- `stars` 0 bis 3, `runs` Anzahl erfolgreicher Läufe, `time` nur Zeitaufträge, `points` nur Drift,
  `distance` nur Stunt, `medal` wird beim Laden aus `stars` neu berechnet.
- `parseProgress` verwirft unbekannte Auftrags-IDs, klemmt Werte fest und liefert bei kaputtem
  JSON `{ money: 0, best: {} }`. `serializeProgress` schreibt `v: 1`.
- Fahrzeug/Stimmung/Ton bleiben wie bisher unter `fmplays_vollgas_v1`.

## Lenkung Tastatur

`DriveInput.read(dt)` führt den Lenkwert mit Rate `dt / 0,25` auf den Zielwert (−1 bis +1),
beim Zurückstellen auf 0 mit 1,6-facher Rate. Ein voller Einschlag dauert rund 0,25 s, die
Fahrphysik bleibt unverändert.
