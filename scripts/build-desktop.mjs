// Baut die Windows-Fassung von FMPlays (Installer + portables ZIP) mit
// electron-builder und legt die Dateien unter public/downloads/ ab.
// Vorher muss `npm run build` gelaufen sein (dist/). Aufruf: npm run build:desktop
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'desktop-out');
const ZIEL_ORDNER = path.join(ROOT, 'public', 'downloads');
const PAKETE_DATEI = path.join(ROOT, 'src', 'data', 'desktopPakete.json');

if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
  throw new Error('dist/ fehlt. Bitte zuerst `npm run build` ausfuehren.');
}

const builder = path.join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder');
execFileSync(builder, ['--win', '--x64', '--config', path.join(ROOT, 'electron-builder.yml')], {
  cwd: ROOT,
  stdio: 'inherit',
});

const installerQuelle = path.join(OUT_DIR, 'fmplays-setup.exe');
const portableQuelle = path.join(OUT_DIR, 'fmplays-pc.zip');
if (!fs.existsSync(portableQuelle)) throw new Error(`Erwartete Datei fehlt: ${path.relative(ROOT, portableQuelle)}`);
if (!fs.existsSync(installerQuelle)) {
  console.warn('Hinweis: fmplays-setup.exe fehlt (NSIS braucht auf Linux Wine). Nur das portable ZIP wird uebernommen.');
}

function formatiereGroesse(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

const pakete = {installer: null, portable: null};
for (const [schluessel, quelle, name] of [
  ['portable', portableQuelle, 'fmplays-pc.zip'],
  ['installer', installerQuelle, 'fmplays-setup.exe'],
]) {
  if (!fs.existsSync(quelle)) continue;
  const ziel = path.join(ZIEL_ORDNER, name);
  fs.copyFileSync(quelle, ziel);
  const bytes = fs.statSync(ziel).size;
  pakete[schluessel] = {file: name, bytes, text: `ca. ${formatiereGroesse(bytes)}`};
  console.log(`PC-Paket: ${path.relative(ROOT, ziel)} (${bytes} Bytes, ca. ${formatiereGroesse(bytes)})`);
}

fs.writeFileSync(PAKETE_DATEI, `${JSON.stringify(pakete, null, 2)}\n`);
console.log(`Groessen geschrieben: ${path.relative(ROOT, PAKETE_DATEI)}`);
