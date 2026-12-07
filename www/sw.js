/*
 * PDF Master service worker.
 * Strategy: cache-first for everything on this origin, with a small
 * stale-while-revalidate pass for the app shell so updates land on the
 * next visit. Bump VERSION whenever you deploy changed files.
 */
const VERSION = 'v12';
const CACHE_NAME = `pdfmaster-${VERSION}`;

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './icons/icon.svg',
  './js/app.js',
  './js/core.js',
  './js/db.js',
  './js/icons.js',
  './js/reader.js',
  './js/scanner.js',
  './js/tools.js',
  './vendor/jszip.min.js',
  './vendor/mammoth.browser.min.js',
  './vendor/pdf-lib.min.js',
  './vendor/pdf.min.js',
  './vendor/pdf.worker.min.js',
  './vendor/pdf-lib-encrypt.min.js',
  './vendor/pptxgen.bundle.js',
];

// Files that may not exist yet. Each one is cached independently so a
// missing file cannot break service worker installation.
const OPTIONAL_ASSETS = [
  './css/app.css',
  './styles.css',
  './js/main.js',
  './app.js',
];

async function precache(cache, urls) {
  await Promise.all(
    urls.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
    )
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await precache(cache, CORE_ASSETS);
      await precache(cache, OPTIONAL_ASSETS);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('pdfmaster-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;

  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === 'navigate') {
    // Start the revalidation immediately and extend the event lifetime so it
    // completes even when the cached shell is returned right away.
    const revalidate = fetch(request)
      .then(async (response) => {
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      })
      .catch(() => undefined);

    event.waitUntil(revalidate);

    event.respondWith(
      (async () => {
        const cached =
          (await caches.match(request, { ignoreSearch: true })) ||
          (await caches.match('./index.html'));

        if (cached) {
          return cached;
        }

        return (
          (await revalidate) ||
          (await caches.match('./index.html')) ||
          Response.error()
        );
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(request, { ignoreSearch: true });
      if (cached) {
        return cached;
      }

      try {
        const response = await fetch(request);
        if (response && (response.ok || response.type === 'opaque')) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        return Response.error();
      }
    })()
  );
});
