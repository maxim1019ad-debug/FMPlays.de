// Kleiner lokaler Server fuer die Desktop-Huelle: liefert den gebauten
// Portal-Ordner (dist/) mit denselben Routen wie auf der Webseite aus.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const TYPEN = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

const ROUTEN = {
  '/': '/index.html',
  '/europa': '/europa.html',
  '/europa/': '/europa.html',
  '/webgta': '/web-gta.html',
  '/webgta/': '/web-gta.html',
  '/downloads': '/downloads.html',
  '/downloads/': '/downloads.html',
};

function dateiImOrdner(root, rel) {
  const voll = path.resolve(root, `.${rel}`);
  if (voll !== root && !voll.startsWith(root + path.sep)) return null;
  try {
    const stat = fs.statSync(voll);
    return stat.isFile() ? voll : null;
  } catch {
    return null;
  }
}

function startPortalServer(rootDir) {
  const root = path.resolve(rootDir);
  if (!fs.existsSync(path.join(root, 'index.html'))) {
    throw new Error(`Portal-Ordner fehlt oder ist unvollstaendig: ${root}`);
  }

  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, {'Content-Type': 'text/plain; charset=utf-8'});
      res.end('Methode nicht erlaubt');
      return;
    }
    let pfad;
    try {
      pfad = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
    } catch {
      res.writeHead(400, {'Content-Type': 'text/plain; charset=utf-8'});
      res.end('Ungueltiger Pfad');
      return;
    }
    if (pfad === '/download' || pfad === '/download/') {
      res.writeHead(302, {Location: '/downloads'});
      res.end();
      return;
    }

    const ziel = ROUTEN[pfad] || pfad;
    let datei = dateiImOrdner(root, ziel);
    if (!datei) {
      // Unbekannte Pfade ohne Dateiendung: wie auf Vercel auf das Portal legen.
      if (!path.extname(ziel)) {
        datei = dateiImOrdner(root, '/index.html');
      } else if (ziel.startsWith('/webgta/')) {
        // Web-GTA ist eine eigene Seite mit eigenen Dateien unter /assets/webgta.
        datei = null;
      }
    }
    if (!datei) {
      res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
      res.end('Nicht gefunden');
      return;
    }

    const ext = path.extname(datei).toLowerCase();
    const kopf = {
      'Content-Type': TYPEN[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    };
    if (req.method === 'HEAD') {
      res.writeHead(200, kopf);
      res.end();
      return;
    }
    res.writeHead(200, kopf);
    fs.createReadStream(datei).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const {port} = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        port,
        close: () => new Promise((fertig) => server.close(() => fertig())),
      });
    });
  });
}

module.exports = {startPortalServer};
