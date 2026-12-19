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
var CACHE_NAME = 'truco-v93';
var CORE_ASSETS = [
  './',
  './index.html',
  './mesa-logo.png',
  './moldura-competicoes.jpg',
  './fundo-competicoes.jpg',
  './moldura-competicoes-preta.jpg',
  './moldura-painel.png',
  './flyer-campeonato.jpg',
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

/* PUSH DA FILA DE ESPERA (v64) — o aviso "é a sua vez" com o app
   FECHADO. A inscrição é Web Push de verdade via ntfy.sh: o
   navegador do jogador assina o tópico pessoal dele usando ESTE
   service worker, o ntfy guarda o endpoint e, quando a chamada
   publica no tópico, o serviço de push do sistema entrega aqui —
   mesmo com o app fechado. O som é o da notificação do aparelho.
   O clique abre (ou foca) o app já com o código da mesa: a faixa
   com a contagem regressiva e o botão ENTRAR espera na tela do
   público. */
self.addEventListener('push', function (event) {
  var titulo = '🃏 Copo Sujo';
  var corpo = 'Tem aviso pra você no jogo. Toca pra abrir.';
  var alvo = './';
  try {
    var d = event.data ? event.data.json() : null;
    /* Formato REAL do ntfy: { event:'message', message:{ title,
       message, click, priority, tags } } — o texto vem ANINHADO.
       (Até a v87 lia d.title/d.message direto: título caía no
       padrão e o corpo virava "[object Object]".) Aceita também
       o formato plano, por segurança. */
    var m = (d && d.message && typeof d.message === 'object') ? d.message : d;
    if (m) {
      if (m.title) titulo = String(m.title);
      if (typeof m.message === 'string' && m.message) corpo = m.message;
      else if (typeof m.body === 'string' && m.body) corpo = m.body;
      if (m.click) alvo = String(m.click);
      else if (m.url) alvo = String(m.url);
    }
    if (d && d.event === 'subscription_expiring') {
      titulo = '🔔 Copo Sujo';
      corpo = 'Abre o app pra renovar os avisos de convite e da fila.';
    }
  } catch (e) {
    try { var t = event.data && event.data.text(); if (t) corpo = String(t); } catch (e2) { /* fica o texto padrão */ }
  }
  /* A tag separa convite de chamada da fila — e é a MESMA tag da
     notificação local (app em segundo plano), então um aviso
     substitui o outro na gaveta em vez de empilhar dois.
     SEMPRE mostra notificação visível (mesmo payload estranho):
     push sem notificação faz o Chrome punir/revogar a inscrição. */
  var tag = /convidou/.test(titulo) ? 'copo-sujo-convite'
    : (/Teste/.test(titulo) ? 'copo-sujo-teste' : 'copo-sujo-fila');
  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: corpo,
      icon: './icon-192.png',
      badge: './icon-192.png',
      tag: tag,
      renotify: true,
      silent: false,
      requireInteraction: true,
      timestamp: Date.now(),
      /* v91: chamada da fila vibra FORTE e longa (telefone longe
         da mão); convite/teste seguem no padrão. Com renotify,
         cada repetição do alerta toca e vibra de novo. */
      vibrate: tag === 'copo-sujo-fila'
        ? [400, 120, 400, 120, 400, 120, 600]
        : [180, 90, 180, 90, 320],
      actions: [{ action: 'abrir', title: 'Entrar' }],
      data: { url: alvo }
    })
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var alvo = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (lista) {
      for (var i = 0; i < lista.length; i++) {
        var c = lista[i];
        if (c && 'focus' in c) {
          if ('navigate' in c) { try { c.navigate(alvo); } catch (e) { /* segue só com o foco */ } }
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(alvo);
      return null;
    })
  );
});
