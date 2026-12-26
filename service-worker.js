// 每次改版請一起更新：這裡的 CACHE_NAME、APP_FILES 的 ?v=，以及 index.html 裡 style.css 和 js/*.js 的 ?v= 版本號
var CACHE_NAME = 'find-your-life-v16';
var APP_FILES = [
  './',
  './index.html',
  './style.css?v=16',
  './js/core.js?v=16',
  './js/export.js?v=16',
  './js/workout.js?v=16',
  './js/weight.js?v=16',
  './js/today.js?v=16',
  './js/meditation.js?v=16',
  './js/journal.js?v=16',
  './js/checkin.js?v=16',
  './js/backup.js?v=16',
  './js/platform.js?v=16',
  './js/main.js?v=16',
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
// 打開 App 的網址：'./' 和 './index.html'（後面可以帶 ?tab=…、?share_text=…）
var ROOT_PATH = new URL('./', self.registration.scope).pathname;
var INDEX_URL = new URL('./index.html', self.registration.scope).href;

// 安裝新版本：先把檔案都存好，但「不」立刻接手。
// 第一次安裝會自動啟用；之後的新版本會等到使用者在 App 裡按「立即更新」（SKIP_WAITING），
// 或是所有視窗都關掉後才啟用，避免用到一半檔案被換掉。
self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE_NAME).then(function (cache) {
    // no-cache：安裝時一定向伺服器確認，避免把瀏覽器快取裡的舊檔存進來
    return cache.addAll(APP_FILES.map(function (url) { return new Request(url, { cache: 'no-cache' }); })).then(function () {
      return cache.match(INDEX_URL);
    }).then(function (res) { return res.text(); }).then(function (html) {
      // 之後都直接用這份快取，所以要確定 index.html 跟這一版是同一版；
      // 不是的話（剛發佈、伺服器還沒全部換新）就放棄這次安裝，瀏覽器之後會再試
      if (html.indexOf('js/main.js?v=' + CACHE_NAME.split('-v')[1] + '"') < 0) {
        return caches.delete(CACHE_NAME).then(function () { throw new Error('index.html 和 ' + CACHE_NAME + ' 版本不同'); });
      }
    });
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

// 快取優先：直接用這一版存好的檔案，不等網路；快取沒有才下載。
// 內容要更新只能靠換版本號（CACHE_NAME 和 ?v=），改了檔案沒換版本，使用者會一直看到舊的。
self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;   // 只處理自己的檔案
  var key = request.url;
  if (request.mode === 'navigate') {
    // 只有打開 App 才回傳 index.html；直接開 LICENSE、圖片這類網址就照一般方式走網路
    if (url.pathname !== ROOT_PATH && url.pathname !== ROOT_PATH + 'index.html') return;
    key = INDEX_URL;   // 捷徑、分享帶的參數由頁面自己讀，快取只存一份
  }
  event.respondWith(fromCache(event, key));
});
function fromCache(event, key) {
  // 只找這一版的快取：新版裝好、還沒按更新時，新舊兩份會同時存在，不能混用
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(key);
  }).catch(function () { return null; }).then(function (cached) {
    return cached || download(event, key);
  });
}
function download(event, key) {
  return fetch(new Request(key, { cache: 'no-cache', credentials: 'same-origin' })).then(function (response) {
    if (response.ok && response.type === 'basic') {
      var copy = response.clone();
      event.waitUntil(caches.open(CACHE_NAME).then(function (cache) { return cache.put(key, copy); }).catch(function () { /* 空間滿了也不影響這次使用 */ }));
    }
    return response;
  });
}
