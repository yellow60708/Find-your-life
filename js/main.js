// Find Your Life：分頁切換和啟動流程。要最後一個載入。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 分頁 ----------
var panes = { workout: renderWorkout, weight: renderWeight, goals: renderToday, meditation: renderMeditation, journal: renderJournal, data: renderData };
// 判斷分頁存不存在一律用這個：panes[t] 會把 constructor 這類物件內建名稱也當成有效分頁
function isTab(t) { return Object.prototype.hasOwnProperty.call(panes, t); }
var currentTab = localStorage.getItem(TAB_KEY);
if (!isTab(currentTab)) currentTab = 'goals';
var renderedDay = today();

// 底部 4 個分頁；「身體」「心靈」裡面各有兩頁，用標題右邊的按鈕切換
var GROUPS = {
  today: { title: '今日', tabs: ['goals'] },
  body: { title: '身體', tabs: ['workout', 'weight'] },
  mind: { title: '心靈', tabs: ['meditation', 'journal'] },
  data: { title: '總覽', tabs: ['data'] }
};
var SUB_TITLES = { workout: '訓練', weight: '體重', meditation: '冥想', journal: '日記' };
var lastInGroup = {};      // 每個分頁上次停在哪一頁
function groupOf(tab) { return Object.keys(GROUPS).find(function (g) { return GROUPS[g].tabs.indexOf(tab) >= 0; }); }
function renderHeader() {
  var g = GROUPS[groupOf(currentTab)], box = $('header-extra');
  var hadFocus = box.contains(document.activeElement);
  $('page-title').textContent = g.title;
  var extra;
  if (g.tabs.length > 1) {
    extra = h('nav', { class: 'seg', 'aria-label': g.title }, g.tabs.map(function (t) {
      return h('button', { type: 'button', class: 'seg-btn' + (t === currentTab ? ' active' : ''), 'aria-current': t === currentTab ? 'page' : null, onclick: function () { if (t !== currentTab) switchTab(t, true); } }, SUB_TITLES[t]);
    }));
  } else if (currentTab === 'data') {
    extra = h('button', { type: 'button', class: 'mode-btn', 'aria-label': '畫面：' + (isFull() ? '完整版' : '簡潔版') + '，點一下切換', onclick: toggleView }, isFull() ? '完整版' : '簡潔版');
  } else {
    extra = h('span', { class: 'small muted' }, new Date().toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'short' }));
  }
  box.replaceChildren(extra);
  if (hadFocus) { var el = box.querySelector('[aria-current]') || box.querySelector('button'); if (el) el.focus(); }
}
function toggleView() {
  data.view = { mode: isFull() ? 'simple' : 'full', changed: true };
  persist();
  renderHeader();
  panes[currentTab]();
  toast(isFull() ? '已切換成完整版' : '已切換成簡潔版');
}
function switchTab(tab, animate) {
  var from = currentTab;
  // 離開有編輯畫面的分頁時，把返回鍵紀錄收掉（編輯狀態保留，回來會再加上）
  if (layer && layer.tab !== tab) dropLayer(layer.tab);
  function apply() {
    currentTab = tab;
    lastInGroup[groupOf(tab)] = tab;
    try { localStorage.setItem(TAB_KEY, tab); } catch (e) { /* 忽略 */ }
    Object.keys(panes).forEach(function (k) { $('pane-' + k).hidden = k !== tab; });
    document.querySelectorAll('.tabbar button').forEach(function (b) {
      // 底部列是導覽（nav），不是 tablist：用 aria-current 標目前的頁面
      if (b.dataset.group === groupOf(tab)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    renderHeader();
    panes[tab]();
    syncWakeLock();
    window.scrollTo(0, 0);
  }
  if (animate && from !== tab) withTransition(apply, TAB_ORDER.indexOf(tab) > TAB_ORDER.indexOf(from) ? 'forward' : 'backward');
  else apply();
}
document.querySelectorAll('.tabbar button').forEach(function (b) {
  b.addEventListener('click', function () { switchTab(lastInGroup[b.dataset.group] || GROUPS[b.dataset.group].tabs[0], true); });
});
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
