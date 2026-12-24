#!/usr/bin/env python3
"""Erzeugt die App-Symbole fuer Europa-Krone (Klötzchen-Stil) aus den Kartendaten.

Quelle: src/europa/data/europa-map.json (Laenderfarben und Grenzen des Spiels).
Ergebnis: public/icons/europa-{192,512}.png und europa-maskable-{192,512}.png
Aufruf: python3 scripts/build-europa-icons.py
"""
import json
import os
import re
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GRID = 64  # Klötzchen-Raster; 192 = 3x, 512 = 8x

MEER_OBEN = (126, 200, 234)
MEER_UNTEN = (74, 158, 207)
NACHT = (7, 12, 24)
NACHT_2 = (16, 38, 66)
KANTE = (33, 53, 43)
NACHBAR = (217, 199, 163)
GOLD = (242, 193, 78)
GOLD_DUNKEL = (200, 149, 42)
GOLD_LICHT = (255, 224, 130)
ROT = (160, 44, 57)


def hex_farbe(wert):
    wert = wert.lstrip('#')
    return tuple(int(wert[i:i + 2], 16) for i in (0, 2, 4))


def lade_karte():
    with open(os.path.join(ROOT, 'src', 'europa', 'data', 'europa-map.json'), encoding='utf8') as f:
        return json.load(f)


def pfade(text):
    """Zerlegt einen SVG-Pfad (nur M/L/Z, absolute Koordinaten) in Polygone."""
    ergebnis = []
    aktuell = []
    zahlen = []
    for tok in re.findall(r'[MLZ]|[0-9]+(?:[.][0-9]+)?', text):
        if tok in 'MLZ':
            if tok != 'L' and len(aktuell) >= 3:
                ergebnis.append(aktuell)
            if tok != 'L':
                aktuell = []
                zahlen = []
        else:
            zahlen.append(float(tok))
            if len(zahlen) == 2:
                aktuell.append((zahlen[0], zahlen[1]))
                zahlen = []
    if len(aktuell) >= 3:
        ergebnis.append(aktuell)
    return ergebnis


def im_polygon(x, y, punkte):
    drin = False
    n = len(punkte)
    j = n - 1
    for i in range(n):
        xi, yi = punkte[i]
        xj, yj = punkte[j]
        if (yi > y) != (yj > y):
            schnitt = (xj - xi) * (y - yi) / (yj - yi) + xi
            if x < schnitt:
                drin = not drin
        j = i
    return drin


def maske_karte(daten, groesse, skala, ox, oy):
    """Rastert die Laender in ein groesse x groesse Feld (0 = Meer, sonst Farbe)."""
    felder = [[None] * groesse for _ in range(groesse)]
    # Die Pfade im Spiel liegen in einem Raster von 0..52.33 x 0..48.
    ziele = [(NACHBAR, c['path']) for c in daten['neighbors']]
    for c in daten['countries']:
        ziele.append((hex_farbe(c['color']), c['path']))
    polygone = [(farbe, pfade(p)) for farbe, p in ziele]
    for gy in range(groesse):
        for gx in range(groesse):
            mx = (gx + 0.5 - ox) / skala
            my = (gy + 0.5 - oy) / skala
            if mx < 0 or my < 0 or mx > 53 or my > 48:
                continue
            farbe = None
            for f, polys in polygone:
                for poly in polys:
                    if im_polygon(mx, my, poly):
                        farbe = f
            felder[gy][gx] = farbe
    # dunkle Kante um Land herum
    rand = [[False] * groesse for _ in range(groesse)]
    for gy in range(groesse):
        for gx in range(groesse):
            if felder[gy][gx] is not None:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = gx + dx, gy + dy
                if 0 <= nx < groesse and 0 <= ny < groesse and felder[ny][nx] is not None:
                    rand[gy][gx] = True
                    break
    return felder, rand


KRONE = [
    'G...G...G...G...G',
    'G...G...G...G...G',
    'G.G.G.G.G.G.G.G.G',
    'G.GGGGGGGGGGGGG.G',
    'GGGGGGGGGGGGGGGGG',
    'GGRGGGGGRGGGGGRGG',
    'DDDDDDDDDDDDDDDDD',
    'D.D.D.D.D.D.D.D.D',
]


def zeichne_krone(bild, x0, y0, s):
    for y, zeile in enumerate(KRONE):
        for x, ch in enumerate(zeile):
            if ch == '.':
                continue
            farbe = {'G': GOLD, 'D': GOLD_DUNKEL, 'R': ROT}[ch]
            for dy in range(s):
                for dx in range(s):
                    px, py = x0 + x * s + dx, y0 + y * s + dy
                    if 0 <= px < GRID and 0 <= py < GRID:
                        bild[py][px] = farbe


def baue_icon(daten, maskierbar):
    bild = [[NACHT] * GRID for _ in range(GRID)]

    if maskierbar:
        # Vollflaechiger Hintergrund, Inhalt in der sicheren Mitte (80 %).
        for y in range(GRID):
            for x in range(GRID):
                t = y / (GRID - 1)
                bild[y][x] = tuple(int(MEER_OBEN[i] * (1 - t) + MEER_UNTEN[i] * t) for i in range(3))
        # dezente Klötzchen-Wellen
        for y in range(0, GRID, 6):
            for x in range((y // 6 % 2) * 5, GRID, 10):
                bild[y][x] = (150, 212, 238)
                if x + 1 < GRID:
                    bild[y][x + 1] = (150, 212, 238)
        skala, ox, oy = 0.68, 14.2, 17.0
    else:
        # Dunkler Rahmen wie die Kopfzeile des Spiels, darin eine Meeresflaeche.
        for y in range(GRID):
            for x in range(GRID):
                if 5 <= x < GRID - 5 and 5 <= y < GRID - 5:
                    t = (y - 5) / (GRID - 11)
                    bild[y][x] = tuple(int(MEER_OBEN[i] * (1 - t) + MEER_UNTEN[i] * t) for i in range(3))
                else:
                    bild[y][x] = NACHT
        # Ecken abrunden (Klötzchen)
        for y in range(GRID):
            for x in range(GRID):
                if (x < 7 or x >= GRID - 7) and (y < 7 or y >= GRID - 7):
                    if (x < 6 or x >= GRID - 6) or (y < 6 or y >= GRID - 6):
                        bild[y][x] = NACHT
        for y in range(4, GRID - 4):
            for x in range(4, GRID - 4):
                if x in (4, GRID - 5) or y in (4, GRID - 5):
                    bild[y][x] = NACHT_2
        skala, ox, oy = 0.80, 10.7, 20.0

    felder, rand = maske_karte(daten, GRID, skala, ox, oy)
    for y in range(GRID):
        for x in range(GRID):
            if felder[y][x] is not None:
                bild[y][x] = felder[y][x]
            elif rand[y][x]:
                bild[y][x] = KANTE

    # Goldene Krone ueber der Karte, mit dunkler Kante und Lichtpunkt.
    kx = (GRID - len(KRONE[0])) // 2
    ky = 8 if maskierbar else 6
    for y in range(ky - 1, ky + len(KRONE) + 1):
        for x in range(kx - 1, kx + len(KRONE[0]) + 1):
            if 0 <= x < GRID and 0 <= y < GRID:
                zeichen = KRONE[y - ky][x - kx] if 0 <= y - ky < len(KRONE) and 0 <= x - kx < len(KRONE[0]) else '.'
                if zeichen == '.':
                    bild[y][x] = KANTE
    zeichne_krone(bild, kx, ky, 1)
    # Lichtpunkt auf der Krone
    bild[ky + 1][kx] = GOLD_LICHT
    return bild


def schreibe_png(pfad, rgb, groesse):
    """Schreibt ein RGB-PNG ohne Fremdbibliotheken."""
    zeilen = []
    for y in range(groesse):
        zeile = bytearray([0])
        for x in range(groesse):
            zeile.extend(rgb[y][x])
        zeilen.append(bytes(zeile))
    roh = b''.join(zeilen)

    def chunk(typ, daten):
        return struct.pack('>I', len(daten)) + typ + daten + struct.pack('>I', zlib.crc32(typ + daten) & 0xffffffff)

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', groesse, groesse, 8, 2, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(roh, 9))
    png += chunk(b'IEND', b'')
    with open(pfad, 'wb') as f:
        f.write(png)


def vergroessere(bild, ziel):
    faktor = ziel // GRID
    return [[bild[y // faktor][x // faktor] for x in range(ziel)] for y in range(ziel)]


def main():
    daten = lade_karte()
    ausgabe = os.path.join(ROOT, 'public', 'icons')
    os.makedirs(ausgabe, exist_ok=True)
    for maskierbar in (False, True):
        raster = baue_icon(daten, maskierbar)
        for groesse in (192, 512, 180):
            if groesse == 180:
                if maskierbar:
                    continue
                # 180 fuer iOS: 512er-Raster auf 180 verkleinern (naechster Nachbar)
                gross = vergroessere(raster, 512)
                klein = [[gross[int(y * 512 / 180)][int(x * 512 / 180)] for x in range(180)] for y in range(180)]
                schreibe_png(os.path.join(ausgabe, 'europa-apple-180.png'), klein, 180)
                continue
            name = 'europa-maskable-%d.png' % groesse if maskierbar else 'europa-%d.png' % groesse
            schreibe_png(os.path.join(ausgabe, name), vergroessere(raster, groesse), groesse)
            print('geschrieben:', name)


if __name__ == '__main__':
    main()
