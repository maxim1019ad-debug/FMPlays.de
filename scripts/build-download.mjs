// Baut die eigenstaendigen PC-Fassungen der oeffentlich gelisteten Spiele
// (dist-download/ bzw. dist-download/subway/) und packt je Spiel ein ZIP
// unter public/downloads/. Die Groessen auf /downloads werden in
// src/data/downloadGroessen.json geschrieben. Der normale Vercel-Build
// (vite.config.ts) bleibt unberuehrt. Aufruf: npm run build:download
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import {gelisteteDownloads} from '../src/data/games.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ZIP_DIR = path.join(ROOT, 'public', 'downloads');
const GROESSEN_DATEI = path.join(ROOT, 'src', 'data', 'downloadGroessen.json');
const MAX_BYTES = 50 * 1024 * 1024;

const BAUWERKE = {
  europa: {
    config: 'vite.download.config.ts',
    outDir: 'dist-download',
    liesmich: (spiel) => `${spiel.name} - PC-Fassung

So startest du das Spiel:
1. Diesen Ordner "${spiel.download.folder}" an einen Platz deiner Wahl legen (oder direkt hier lassen).
2. "Spiel starten.bat" (Windows) oder "Spiel starten.command" (Mac) doppelklicken. Sonst index.html doppelklicken.
Das Spiel startet im Browser, ohne Server und ohne Installation.

Grafikstufen: Niedrig, Mittel, Hoch und Ultra. Der Download startet auf dem PC mit "Hoch".
"Grafik automatisch anpassen" ist standardmaessig an und stufen herunter, wenn der PC zu langsam ist.
Eine eigene Wahl in den Einstellungen bleibt gespeichert.
Auf Handy oder Tablet: fmplays.de/europa im Browser oeffnen und als App installieren.
Mehrspieler, KI und Online-Funktionen brauchen eine Internetverbindung; der Rest laeuft lokal.
Quellen und Lizenzen der 3D-Modelle: models/QUELLEN.md
`,
  },
  subway: {
    config: 'vite.subwayDownload.config.ts',
    outDir: 'dist-download/subway',
    liesmich: (spiel) => `${spiel.name} - PC-Fassung

So startest du das Spiel:
1. Diesen Ordner "${spiel.download.folder}" an einen Platz deiner Wahl legen (oder direkt hier lassen).
2. "Spiel starten.bat" (Windows) oder "Spiel starten.command" (Mac) doppelklicken. Sonst index.html doppelklicken.
   Das Spiel startet im Browser, ohne Server und ohne Installation.
   Das Spiel startet direkt auf der Strecke. Mit Pause kannst du Einstellungen aendern oder neu starten.

Grafik, Musik und Steuerung stellst du im Pausenmenue ein.
Mehrspieler braucht eine Internetverbindung; der Rest laeuft lokal.
`,
  },
};

// Startdateien fuer Windows und macOS, liegen in jedem ZIP neben der index.html.
const STARTDATEIEN = [
  {
    rel: 'Spiel starten.bat',
    inhalt: Buffer.from(['@echo off', 'start "" "%~dp0index.html"', ''].join('\r\n'), 'utf8'),
    ausfuehrbar: false,
  },
  {
    rel: 'Spiel starten.command',
    inhalt: Buffer.from(['#!/bin/sh', 'open "$(dirname "$0")/index.html"', ''].join('\n'), 'utf8'),
    ausfuehrbar: true,
  },
  {
    rel: 'STARTEN.txt',
    inhalt: Buffer.from(
      [
        'Windows: "Spiel starten.bat" doppelklicken.',
        'Mac: "Spiel starten.command" doppelklicken oder Rechtsklick > \u00d6ffnen.',
        'Sonst: "index.html" doppelklicken.',
        '',
      ].join('\n'),
      'utf8',
    ),
    ausfuehrbar: false,
  },
];

function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosZeit(datum) {
  const zeit = ((datum.getHours() & 0x1f) << 11) | ((datum.getMinutes() & 0x3f) << 5) | ((datum.getSeconds() / 2) & 0x1f);
  const tag = (((datum.getFullYear() - 1980) & 0x7f) << 9) | (((datum.getMonth() + 1) & 0x0f) << 5) | (datum.getDate() & 0x1f);
  return {zeit, tag};
}

function sammleDateien(dir, basis = dir, liste = []) {
  for (const eintrag of fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
    const voll = path.join(dir, eintrag.name);
    if (eintrag.isDirectory()) sammleDateien(voll, basis, liste);
    else liste.push({voll, rel: path.relative(basis, voll).split(path.sep).join('/')});
  }
  return liste;
}

function schreibeZip(dateien, ziel, prefix) {
  const stuecke = [];
  const zentral = [];
  let offset = 0;
  const jetzt = new Date();
  const {zeit, tag} = dosZeit(jetzt);

  for (const datei of dateien) {
    const name = Buffer.from(prefix + datei.rel, 'utf8');
    const roh = datei.inhalt;
    const komprimiert = zlib.deflateRawSync(roh, {level: 9});
    const nutzeDeflate = komprimiert.length < roh.length;
    const daten = nutzeDeflate ? komprimiert : roh;
    const methode = nutzeDeflate ? 8 : 0;
    const crc = crc32(roh);

    const lokal = Buffer.alloc(30);
    lokal.writeUInt32LE(0x04034b50, 0);
    lokal.writeUInt16LE(20, 4);
    lokal.writeUInt16LE(0x0800, 6);
    lokal.writeUInt16LE(methode, 8);
    lokal.writeUInt16LE(zeit, 10);
    lokal.writeUInt16LE(tag, 12);
    lokal.writeUInt32LE(crc, 14);
    lokal.writeUInt32LE(daten.length, 18);
    lokal.writeUInt32LE(roh.length, 22);
    lokal.writeUInt16LE(name.length, 26);
    lokal.writeUInt16LE(0, 28);
    stuecke.push(lokal, name, daten);

    const zen = Buffer.alloc(46);
    zen.writeUInt32LE(0x02014b50, 0);
    // Version made by: Unix (3), damit das Ausfuehrbar-Bit beim Entpacken ankommt.
    zen.writeUInt16LE((3 << 8) | 20, 4);
    zen.writeUInt16LE(20, 6);
    zen.writeUInt16LE(0x0800, 8);
    zen.writeUInt16LE(methode, 10);
    zen.writeUInt16LE(zeit, 12);
    zen.writeUInt16LE(tag, 14);
    zen.writeUInt32LE(crc, 16);
    zen.writeUInt32LE(daten.length, 20);
    zen.writeUInt32LE(roh.length, 24);
    zen.writeUInt16LE(name.length, 28);
    zen.writeUInt16LE(0, 30);
    zen.writeUInt16LE(0, 32);
    zen.writeUInt16LE(0, 34);
    zen.writeUInt16LE(0, 36);
    zen.writeUInt32LE((datei.ausfuehrbar ? 0o100755 : 0o100644) * 0x10000, 38);
    zen.writeUInt32LE(offset, 42);
    zentral.push(zen, name);
    offset += lokal.length + name.length + daten.length;
  }

  const zentralGroesse = zentral.reduce((summe, b) => summe + b.length, 0);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0);
  ende.writeUInt16LE(0, 4);
  ende.writeUInt16LE(0, 6);
  ende.writeUInt16LE(dateien.length, 8);
  ende.writeUInt16LE(dateien.length, 10);
  ende.writeUInt32LE(zentralGroesse, 12);
  ende.writeUInt32LE(offset, 16);
  ende.writeUInt16LE(0, 20);

  fs.mkdirSync(path.dirname(ziel), {recursive: true});
  fs.writeFileSync(ziel, Buffer.concat([...stuecke, ...zentral, ende]));
}

function formatiereGroesse(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

const spiele = gelisteteDownloads(process.env);
const groessen = {};
for (const spiel of spiele) {
  const download = spiel.download;
  const bau = BAUWERKE[download.build];
  if (!bau) {
    console.warn(`Ueberspringe ${spiel.id}: kein Bauwerk fuer "${download.build}"`);
    continue;
  }
  await build({configFile: path.join(ROOT, bau.config), logLevel: 'warn'});

  const outDir = path.join(ROOT, bau.outDir);
  const dateien = sammleDateien(outDir).map((d) => ({rel: d.rel, inhalt: fs.readFileSync(d.voll)}));
  dateien.push({rel: 'LIESMICH.txt', inhalt: Buffer.from(bau.liesmich(spiel), 'utf8')});
  for (const start of STARTDATEIEN) dateien.push(start);
  const ziel = path.join(ZIP_DIR, download.zipFile);
  schreibeZip(dateien, ziel, `${download.folder}/`);

  const groesse = fs.statSync(ziel).size;
  const anzeige = formatiereGroesse(groesse);
  groessen[download.zipFile] = {bytes: groesse, text: `ca. ${anzeige}`};
  console.log(`ZIP: ${path.relative(ROOT, ziel)} (${groesse} Bytes, ca. ${anzeige}, ${dateien.length} Dateien)`);
  if (groesse > MAX_BYTES) {
    throw new Error(`ZIP ${download.zipFile} ist groesser als 50 MB (${anzeige}).`);
  }
}

fs.writeFileSync(GROESSEN_DATEI, `${JSON.stringify(groessen, null, 2)}\n`);
console.log(`Groessen geschrieben: ${path.relative(ROOT, GROESSEN_DATEI)} (${Object.keys(groessen).length} Spiele)`);
