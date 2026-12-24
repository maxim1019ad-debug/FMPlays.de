// Service Worker für Europa-Krone (/europa).
// Cacht nur eigene, gebaute Dateien der Seite (gleiche Herkunft, /assets/, /src/assets/, /icons/).
// Keine externen Sachen, keine API-Aufrufe. Gilt nur für Seiten unter /europa.
const CACHE = 'europa-krone-v1';
const START = '/europa';
const BASIS = [
  '/europa',
  '/europa.html',
  '/manifest-europa.webmanifest',
  '/icons/europa-192.png',
  '/icons/europa-512.png',
  '/icons/europa-maskable-192.png',
  '/icons/europa-maskable-512.png',
  '/icons/europa-apple-180.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        BASIS.map(async (adresse) => {
          try {
            const antwort = await fetch(adresse, {cache: 'no-cache'});
            if (antwort.ok) await cache.put(adresse, antwort);
          } catch {
            // Einzelne Datei fehlt: Installation trotzdem fortsetzen.
          }
        }),
      );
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
          .filter((name) => name.startsWith('europa-krone-') && name !== CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

function istEuropaSeite(pfad) {
  return pfad === '/europa' || pfad === '/europa/' || pfad === '/europa.html';
}

function istEigeneDatei(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/assets/') ||
      url.pathname.startsWith('/src/assets/') ||
      url.pathname.startsWith('/icons/'))
  );
}

async function netzZuerst(request) {
  const cache = await caches.open(CACHE);
  const url = new URL(request.url);
  try {
    const antwort = await fetch(request);
    if (antwort && antwort.ok) {
      const schluessel = url.pathname === '/europa/' ? START : url.pathname;
      cache.put(schluessel, antwort.clone()).catch(() => {});
    }
    return antwort;
  } catch {
    const gespeichert =
      (await cache.match(request, {ignoreSearch: true})) ||
      (await cache.match(START, {ignoreSearch: true})) ||
      (await cache.match('/europa.html', {ignoreSearch: true}));
    if (gespeichert) return gespeichert;
    return new Response('Europa-Krone ist offline noch nicht bereit. Bitte einmal mit Internet laden.', {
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
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (istEuropaSeite(url.pathname)) event.respondWith(netzZuerst(request));
    return;
  }
  if (istEigeneDatei(url)) event.respondWith(cacheZuerst(request));
});
