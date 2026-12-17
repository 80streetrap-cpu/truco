/* TRUCO — service worker
   Guarda em cache a casca do próprio site (página, manifesto e ícones)
   pra abrir rápido e mostrar a tela inicial mesmo offline.
   ESTRATÉGIA: rede primeiro (network-first) — sempre tenta buscar a
   versão mais nova do site; o cache só entra quando está offline.
   Assim, quando o jogo é atualizado no servidor, o celular pega a
   versão nova na próxima abertura, sozinho.
   IMPORTANTE: o jogo sincroniza ao vivo pelo Firebase — as chamadas pro
   Firebase (firebaseio.com, googleapis.com, gstatic.com) e qualquer recurso
   de fora NUNCA são interceptados nem cacheados: vão sempre direto pra rede. */
var CACHE_NAME = 'truco-v62';
var CORE_ASSETS = [
  './',
  './index.html',
  './mesa-logo.png',
  './moldura-competicoes.jpg',
  './fundo-competicoes.jpg',
  './moldura-competicoes-preta.jpg',
  './moldura-painel.png',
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

  // Rede primeiro: pega a versão fresca e atualiza o cache.
  // cache:'no-cache' força revalidar com o servidor — sem isso, o cache
  // HTTP do navegador pode devolver a página velha mesmo "indo à rede".
  // Sem rede, usa o cache (a tela inicial abre offline).
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' }).then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(event.request, copy);
        });
      }
      return response;
    }).catch(function () {
      return caches.match(event.request).then(function (cached) {
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return new Response('', { status: 504, statusText: 'offline' });
      });
    })
  );
});
