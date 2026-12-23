// 每次改版請一起更新：這裡的 CACHE_NAME、APP_FILES 的 ?v=，以及 index.html 裡 style.css 和 js/*.js 的 ?v= 版本號
var CACHE_NAME = 'find-your-life-v14';
var APP_FILES = [
  './',
  './index.html',
  './style.css?v=14',
  './js/core.js?v=14',
  './js/export.js?v=14',
  './js/workout.js?v=14',
  './js/weight.js?v=14',
  './js/today.js?v=14',
  './js/meditation.js?v=14',
  './js/journal.js?v=14',
  './js/checkin.js?v=14',
  './js/backup.js?v=14',
  './js/platform.js?v=14',
  './js/main.js?v=14',
  './fonts/title-serif.woff2',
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
var INDEX_URL = new URL('./index.html', self.registration.scope).href;

// 安裝新版本：先把檔案都存好，但「不」立刻接手。
// 第一次安裝會自動啟用；之後的新版本會等到使用者在 App 裡按「立即更新」（SKIP_WAITING），
// 或是所有視窗都關掉後才啟用，避免用到一半檔案被換掉。
self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE_NAME).then(function (cache) {
    // no-cache：安裝時一定向伺服器確認，避免把瀏覽器快取裡的舊檔存進來
    return cache.addAll(APP_FILES.map(function (url) { return new Request(url, { cache: 'no-cache' }); }));
  }));
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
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
  var url = new URL(request.url);
  var sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin) return;   // 只處理自己的檔案
  var isNav = request.mode === 'navigate';
  var networkRequest = new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' });
  // 捷徑、分享進來的網址帶有 ?tab=…、?share_text=…，頁面本身都是 index.html，只存一份
  var cacheKey = isNav ? INDEX_URL : request;

  event.respondWith(fetch(networkRequest).then(function (response) {
    if (response.ok && response.type === 'basic') {
      var copy = response.clone();
      event.waitUntil(caches.open(CACHE_NAME).then(function (cache) { return cache.put(cacheKey, copy); }));
    }
    return response;
  }).catch(function () {
    return caches.match(cacheKey, { ignoreSearch: isNav }).then(function (cachedResponse) {
      if (cachedResponse) return cachedResponse;
      if (isNav) return caches.match(INDEX_URL);
      return Response.error();
    });
  }));
});
