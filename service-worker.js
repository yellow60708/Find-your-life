// 每次改版請一起更新：這裡的 CACHE_NAME，以及 index.html 裡 style.css / app.js 的 ?v= 版本號
var CACHE_NAME = 'find-your-life-v7';
var APP_FILES = [
  './',
  './index.html',
  './style.css?v=7',
  './app.js?v=7',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './images/hero.webp',
  './images/empty-goals.webp',
  './images/empty-journal.webp',
  './images/empty-weight.webp',
  './images/grow-1.webp',
  './images/grow-2.webp',
  './images/grow-3.webp',
  './images/grow-4.webp'
];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE_NAME).then(function (cache) {
    // no-cache：安裝時一定向伺服器確認，避免把瀏覽器快取裡的舊檔存進來
    return cache.addAll(APP_FILES.map(function (url) { return new Request(url, { cache: 'no-cache' }); }));
  }).then(function () {
    return self.skipWaiting();
  }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (key) {
      if (key !== CACHE_NAME) return caches.delete(key);
    }));
  }).then(function () {
    return self.clients.claim();
  }));
});

// 網路優先：有網路就拿最新版（略過瀏覽器的 HTTP 快取），沒網路才用離線快取
self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var sameOrigin = new URL(request.url).origin === self.location.origin;
  var networkRequest = sameOrigin ? new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' }) : request;

  event.respondWith(fetch(networkRequest).then(function (response) {
    if (response.ok) {
      var copy = response.clone();
      caches.open(CACHE_NAME).then(function (cache) { return cache.put(request, copy); });
    }
    return response;
  }).catch(function () {
    return caches.match(request).then(function (cachedResponse) {
      if (cachedResponse) return cachedResponse;
      if (request.mode === 'navigate') return caches.match('./index.html');
      return Response.error();
    });
  }));
});
