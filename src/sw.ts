// Primero la red (siempre la última versión tras un deploy) y, sin conexión, la copia guardada.
// Las llamadas a Google no pasan por aquí: los datos pendientes ya se guardan en localStorage.
// Vite reemplaza __SHELL__ y __CACHE_VERSION__ al compilar (ver vite.config.ts).
declare const __SHELL__: string[];
declare const __CACHE_VERSION__: string;

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `fittracker-shell-${__CACHE_VERSION__}`;

sw.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(__SHELL__)).then(() => sw.skipWaiting()));
});

sw.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => sw.clients.claim()));
});

sw.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })
        .then(hit => hit ?? (e.request.mode === 'navigate' ? caches.match('index.html') : undefined))
        .then(hit => hit ?? Response.error()))
  );
});
