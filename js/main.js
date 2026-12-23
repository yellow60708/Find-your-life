// Find Your Life：分頁切換和啟動流程。要最後一個載入。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 分頁 ----------
var panes = { workout: renderWorkout, weight: renderWeight, goals: renderToday, meditation: renderMeditation, journal: renderJournal, data: renderData };
var currentTab = localStorage.getItem(TAB_KEY);
if (!panes[currentTab]) currentTab = 'workout';
var renderedDay = today();

function renderHeader() {
  $('today-label').textContent = new Date().toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' }) + ' · Find Your Life';
}
var TAB_TITLES = { workout: '訓練', weight: '體重', goals: '今日', meditation: '冥想', journal: '日記', data: '總覽' };
function switchTab(tab, animate) {
  var from = currentTab;
  // 離開有編輯畫面的分頁時，把返回鍵紀錄收掉（編輯狀態保留，回來會再加上）
  if (layer && layer.tab !== tab) dropLayer(layer.tab);
  function apply() {
    currentTab = tab;
    $('page-title').textContent = TAB_TITLES[tab];
    try { localStorage.setItem(TAB_KEY, tab); } catch (e) { /* 忽略 */ }
    Object.keys(panes).forEach(function (k) { $('pane-' + k).hidden = k !== tab; });
    document.querySelectorAll('.tabbar button').forEach(function (b) {
      // 底部列是導覽（nav），不是 tablist：用 aria-current 標目前的頁面
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    // 顯示設定只影響「今日」和「總覽」
    $('view-btn').hidden = tab !== 'goals' && tab !== 'data';
    renderHeader();
    panes[tab]();
    syncWakeLock();
    window.scrollTo(0, 0);
  }
  if (animate && from !== tab) withTransition(apply, TAB_ORDER.indexOf(tab) > TAB_ORDER.indexOf(from) ? 'forward' : 'backward');
  else apply();
}
document.querySelectorAll('.tabbar button').forEach(function (b) {
  b.addEventListener('click', function () { switchTab(b.dataset.tab, true); });
});
$('view-btn').addEventListener('click', openViewSettings);
// App 長時間開著跨過午夜時，回到前景就更新日期；也順便檢查新版本、重新要求螢幕常亮
document.addEventListener('visibilitychange', function () {
  syncWakeLock();
  if (document.visibilityState !== 'visible') return;
  renderHeader();
  if (renderedDay !== today()) { renderedDay = today(); panes[currentTab](); updateAppBadge(); }
  if (restTimer) tickRest();
  checkForUpdate(false);
});

restoreAfterUpdate();
var launch = readLaunchParams();
switchTab(currentTab);
updateBackupDot();
updateAppBadge();
requestPersist();
if (launch && (launch.title || launch.text || launch.url)) {
  var sharedText = composeShared(launch);
  openShareSheet(sharedText).then(whatsNew);
} else {
  if (launch) runShortcut(launch);
  whatsNew();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    // 只有使用者按了「更新」才重新載入；第一次安裝時的 clients.claim 不要重整
    if (!updateRequested || reloading) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('./service-worker.js').then(function (reg) {
      swReg = reg;
      if (reg.waiting && navigator.serviceWorker.controller) showUpdateBar();
      watchWorker(reg.installing);
      reg.addEventListener('updatefound', function () { watchWorker(reg.installing); });
    }).catch(function (e) { console.error('無法啟用離線快取：', e); });
  });
}
