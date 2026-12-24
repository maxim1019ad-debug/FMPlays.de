// Baut die eigenstaendige PC-Fassung von Europa-Krone (dist-download/) und
// packt sie als public/downloads/europa-krone.zip. Der normale Vercel-Build
// bleibt unberuehrt. Aufruf: npm run build:download
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD_DIR = path.join(ROOT, 'dist-download');
const ZIP_DIR = path.join(ROOT, 'public', 'downloads');
const ZIP_DATEI = path.join(ZIP_DIR, 'europa-krone.zip');
const PREFIX = 'Europa-Krone/';
const MAX_BYTES = 50 * 1024 * 1024;

const LIESMICH = `Europa-Krone - PC-Fassung

So startest du das Spiel:
1. Diesen Ordner "Europa-Krone" an einen Platz deiner Wahl legen (oder direkt hier lassen).
2. index.html doppelklicken. Das Spiel startet im Browser, ohne Server und ohne Installation.

Grafikstufen: Niedrig, Mittel, Hoch und Ultra. "Grafik automatisch anpassen" ist standardmaessig an.
Auf Handy oder Tablet: fmplays.de/europa im Browser oeffnen und als App installieren.
Mehrspieler, KI und Online-Funktionen brauchen eine Internetverbindung; der Rest laeuft lokal.
Quellen und Lizenzen der 3D-Modelle: models/QUELLEN.md
`;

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

function schreibeZip(dateien, ziel) {
  const stuecke = [];
  const zentral = [];
  let offset = 0;
  const jetzt = new Date();
  const {zeit, tag} = dosZeit(jetzt);

  for (const datei of dateien) {
    const name = Buffer.from(PREFIX + datei.rel, 'utf8');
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
    zen.writeUInt16LE(20, 4);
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
    zen.writeUInt32LE(0, 38);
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
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

await build({configFile: path.join(ROOT, 'vite.download.config.ts'), logLevel: 'warn'});

const dateien = sammleDateien(BUILD_DIR).map((d) => ({rel: d.rel, inhalt: fs.readFileSync(d.voll)}));
dateien.push({rel: 'LIESMICH.txt', inhalt: Buffer.from(LIESMICH, 'utf8')});
schreibeZip(dateien, ZIP_DATEI);

const groesse = fs.statSync(ZIP_DATEI).size;
const anzeige = formatiereGroesse(groesse);
console.log(`ZIP: ${path.relative(ROOT, ZIP_DATEI)} (${groesse} Bytes, ca. ${anzeige}, ${dateien.length} Dateien)`);
if (groesse > MAX_BYTES) {
  throw new Error(`ZIP ist groesser als 50 MB (${anzeige}). Bitte Modelle/Texturen verkleinern.`);
}

// Groessenangabe auf der /download-Seite aktuell halten.
const seite = path.join(ROOT, 'download.html');
if (fs.existsSync(seite)) {
  const html = fs.readFileSync(seite, 'utf8');
  const neu = html.replace(
    /<!-- zip-groesse -->[\s\S]*?<!-- \/zip-groesse -->/,
    `<!-- zip-groesse -->ca. ${anzeige}<!-- /zip-groesse -->`,
  );
  if (neu !== html) fs.writeFileSync(seite, neu);
}
