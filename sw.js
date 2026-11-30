/*
 * Projeto: AVoz_BR_PWA - Agendador de Links
 * Desenvolvido por: Ednaldo Terra
 * Todos os direitos reservados.
 */

var CACHE_NAME = 'avoz-br-pwa-v1';
var ARQUIVOS_BASE = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(ARQUIVOS_BASE);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (nomes) {
      return Promise.all(
        nomes.filter(function (nome) {
          return nome !== CACHE_NAME;
        }).map(function (nome) {
          return caches.delete(nome);
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', function (event) {
  // Ignora requisições externas / streams de áudio para evitar cache de transmissão ao vivo
  if (event.request.url.indexOf(self.location.origin) !== 0) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then(function (resposta) {
      return resposta || fetch(event.request);
    })
  );
});