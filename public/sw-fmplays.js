// Service Worker für die FMPlays-App (Portal unter /).
// Cacht nur das Gerüst der Portal-Startseite: Startseite, Manifest, Symbole und
// die CSS/JS-Dateien des Portals (inklusive Spielelisten). Spielseiten wie
// /europa und /webgta werden nicht vorab geladen. Wenn ein Spiel einmal
// geöffnet wurde, kommt seine Startseite bei wackligem Netz aus dem Cache.
// Fremde Seiten und API-Aufrufe werden nie gecacht.
const CACHE = 'fmplays-app-v3';
const PORTAL_START = ['/', '/index.html'];
const SPIEL_START = ['/europa', '/europa/', '/europa.html', '/webgta', '/webgta/', '/web-gta.html'];
const ICONS = [
  '/icons/fmplays-192.png',
  '/icons/fmplays-512.png',
  '/icons/fmplays-maskable-192.png',
  '/icons/fmplays-maskable-512.png',
  '/icons/fmplays-apple-180.png',
];
const BASIS = [...PORTAL_START, '/manifest-fmplays.webmanifest', ...ICONS];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      let html = null;
      await Promise.all(
        BASIS.map(async (adresse) => {
          try {
            const antwort = await fetch(adresse, {cache: 'no-cache'});
            if (!antwort.ok) return;
            await cache.put(adresse, antwort.clone());
            if (adresse === '/') html = await antwort.clone().text();
          } catch {
            // Einzelne Datei fehlt: Installation trotzdem fortsetzen.
          }
        }),
      );
      if (html) await cachePortalbau(cache, html);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const namen = await caches.keys();
      await Promise.all(
        namen
          .filter((name) => name.startsWith('fmplays-app-') && name !== CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

// Portal-Bundle aus der Startseite lesen und mitcachen (gehashte Dateinamen).
async function cachePortalbau(cache, html) {
  const dateien = new Set();
  const muster = /(?:src|href)=["']([^"']+)["']/g;
  let treffer;
  while ((treffer = muster.exec(html))) {
    const adresse = treffer[1];
    if (istPortalAsset(adresse)) dateien.add(adresse);
  }
  await Promise.all(
    [...dateien].map(async (adresse) => {
      try {
        const antwort = await fetch(adresse, {cache: 'no-cache'});
        if (antwort.ok) await cache.put(adresse, antwort);
      } catch {
        // Nicht kritisch für die Installation.
      }
    }),
  );
  // Merken, welche Dateien zum Portal-Gerüst gehören. Nur diese kommen aus dem Cache.
  await cache.put('/__portal-assets', new Response(JSON.stringify([...dateien]), {
    headers: {'Content-Type': 'application/json'},
  }));
}

async function portalAssetListe(cache) {
  try {
    const antwort = await cache.match('/__portal-assets');
    if (!antwort) return new Set();
    return new Set(await antwort.json());
  } catch {
    return new Set();
  }
}

async function portalAssetAntwort(request, pfad) {
  const cache = await caches.open(CACHE);
  const liste = await portalAssetListe(cache);
  if (!liste.has(pfad)) return fetch(request);
  const gespeichert = await cache.match(pfad);
  if (gespeichert) return gespeichert;
  const antwort = await fetch(request);
  if (antwort && antwort.ok && antwort.type === 'basic') {
    cache.put(pfad, antwort.clone()).catch(() => {});
  }
  return antwort;
}

function istPortalAsset(pfad) {
  if (!pfad.startsWith('/assets/')) return false;
  if (pfad.startsWith('/assets/webgta/') || pfad.startsWith('/assets/aistudio/')) return false;
  if (/^\/assets\/(europa|web-gta|subway)/i.test(pfad)) return false;
  if (/\.(glb|gltf)$/i.test(pfad)) return false;
  return true;
}

function istSpielStart(pfad) {
  return SPIEL_START.includes(pfad);
}

async function portalStartAusNetz(request) {
  const cache = await caches.open(CACHE);
  try {
    const antwort = await fetch(request);
    if (antwort && antwort.ok) {
      const neuesHtml = await antwort.clone().text();
      const altAntwort = await cache.match('/');
      const altesHtml = altAntwort ? await altAntwort.text() : '';
      cache.put('/', antwort.clone()).catch(() => {});
      // Neues Deployment erkannt: Bundle-Liste und gehashte Dateien nachziehen.
      if (neuesHtml !== altesHtml) {
        const alteListe = await portalAssetListe(cache);
        await cachePortalbau(cache, neuesHtml);
        const neueListe = await portalAssetListe(cache);
        await Promise.all(
          [...alteListe].filter((adresse) => !neueListe.has(adresse)).map((adresse) => cache.delete(adresse)),
        );
      }
    }
    return antwort;
  } catch {
    const gespeichert = (await cache.match('/')) || (await cache.match('/index.html'));
    if (gespeichert) return gespeichert;
    return new Response('FMPlays ist offline noch nicht bereit. Bitte einmal mit Internet laden.', {
      status: 503,
      headers: {'Content-Type': 'text/plain; charset=utf-8'},
    });
  }
}

// Spiel-Startseite: erst Netz, dann Cache. Nur die HTML-Seite, keine Spiel-Assets.
async function spielStartAusNetz(request, pfad) {
  const cache = await caches.open(CACHE);
  try {
    const antwort = await fetch(request);
    if (antwort && antwort.ok && antwort.type === 'basic') {
      cache.put(pfad, antwort.clone()).catch(() => {});
    }
    return antwort;
  } catch {
    const gespeichert =
      (await cache.match(pfad)) ||
      (await cache.match(pfad.endsWith('/') ? pfad.slice(0, -1) : `${pfad}/`)) ||
      (pfad.startsWith('/europa') ? await cache.match('/europa.html') : null) ||
      (pfad.startsWith('/webgta') || pfad.startsWith('/web-gta') ? await cache.match('/web-gta.html') : null);
    if (gespeichert) return gespeichert;
    return new Response('Dieses Spiel ist offline noch nicht geladen. Bitte einmal mit Internet öffnen.', {
      status: 503,
      headers: {'Content-Type': 'text/plain; charset=utf-8'},
    });
  }
}

async function cacheZuerst(request) {
  const cache = await caches.open(CACHE);
  const gespeichert = await cache.match(request);
  if (gespeichert) return gespeichert;
  const antwort = await fetch(request);
  if (antwort && antwort.ok && antwort.type === 'basic') {
    cache.put(request, antwort.clone()).catch(() => {});
  }
  return antwort;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Nur eigene Dateien. Fremde Seiten und /api bleiben unangetastet.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    if (PORTAL_START.includes(url.pathname)) {
      event.respondWith(portalStartAusNetz(request));
      return;
    }
    if (istSpielStart(url.pathname)) {
      event.respondWith(spielStartAusNetz(request, url.pathname));
      return;
    }
    // /downloads und alle anderen Seiten laufen normal über das Netz.
    return;
  }

  if (ICONS.includes(url.pathname)) {
    event.respondWith(cacheZuerst(request));
    return;
  }
  if (istPortalAsset(url.pathname)) {
    event.respondWith(portalAssetAntwort(request, url.pathname));
  }
});
