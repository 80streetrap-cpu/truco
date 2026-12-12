/* TRUCO — service worker simples
   Guarda em cache só a casca do próprio site (página, manifesto e ícones),
   pra abrir rápido e mostrar a tela inicial mesmo offline.
   IMPORTANTE: o jogo sincroniza ao vivo pelo Firebase — as chamadas pro
   Firebase (firebaseio.com, googleapis.com, gstatic.com) e qualquer recurso
   de fora NUNCA são interceptados nem cacheados: vão sempre direto pra rede. */
var CACHE_NAME = 'truco-v1';
var CORE_ASSETS = [
  './',
  './index.html',
  './mesa-logo.png',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(CORE_ASSETS); })
      .then(function () { return self.skipWaiting(); })
      .catch(function () { /* se algo falhar, o app segue sem cache */ })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_NAME) return caches.delete(key);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;

  var url;
  try { url = new URL(event.request.url); } catch (e) { return; }

  // Firebase e qualquer recurso de outro domínio: direto pra rede, sem tocar.
  if (url.origin !== self.location.origin) return;
  if (/firebaseio\.com$|googleapis\.com$|gstatic\.com$/.test(url.hostname)) return;

  // Só a casca do próprio site: cache primeiro; sem cache, busca na rede e guarda.
  event.respondWith(
    caches.match(event.request).then(function (cached) {
      if (cached) return cached;
      return fetch(event.request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(event.request, copy);
          });
        }
        return response;
      }).catch(function () {
        // Offline e sem cache: numa navegação, devolve a página principal.
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return new Response('', { status: 504, statusText: 'offline' });
      });
    })
  );
});
