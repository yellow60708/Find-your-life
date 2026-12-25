// Find Your Life：平台功能：返回鍵、螢幕常亮、圖示徽章、轉場、捷徑與分享進來、新版本更新、分頁同步。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 手機返回鍵：關閉編輯畫面，而不是跳出 App ----------
// 打開編輯畫面時 pushState 一筆紀錄；按返回鍵觸發 popstate 就關掉它。
// 用畫面上的按鈕關閉時，自己 history.back() 把那筆紀錄收掉（pendingBack 期間要開新的就先排隊）。
var layer = null;          // { tab, close }
var pendingBack = false;
var deferredLayer = null;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
function openLayer(tab, close) {
  if (pendingBack) { deferredLayer = { tab: tab, close: close }; return; }
  if (layer) {
    if (layer.tab !== tab) history.replaceState({ fyl: tab }, '');
    layer.tab = tab;
    layer.close = close;
    return;
  }
  layer = { tab: tab, close: close };
  history.pushState({ fyl: tab }, '');
}
function dropLayer(tab) {
  if (deferredLayer && deferredLayer.tab === tab) deferredLayer = null;
  if (!layer || layer.tab !== tab) return;
  layer = null;
  if (history.state && history.state.fyl) { pendingBack = true; history.back(); }
}
function syncLayer(tab, isOpen, close) {
  if (isOpen) openLayer(tab, close); else dropLayer(tab);
}
window.addEventListener('popstate', function () {
  if (pendingBack) {
    pendingBack = false;
    if (deferredLayer) { var d = deferredLayer; deferredLayer = null; openLayer(d.tab, d.close); }
    return;
  }
  if (!layer) return;
  var l = layer;
  layer = null;
  if (l.tab === currentTab) l.close();
});

// ---------- 訓練時螢幕常亮（Screen Wake Lock） ----------
var wakeSupported = 'wakeLock' in navigator;
var wakePref = localStorage.getItem(WAKE_KEY) !== '0';
var wakeLock = null;
var wakePending = false;
var wakeFailed = false;
function wakeWanted() {
  return wakeSupported && wakePref && currentTab === 'workout' && Boolean(editingWorkoutId) && document.visibilityState === 'visible';
}
function syncWakeLock() {
  if (!wakeSupported) return;
  if (wakeWanted()) {
    if (wakeLock || wakePending) return;
    wakePending = true;
    navigator.wakeLock.request('screen').then(function (lock) {
      wakePending = false;
      wakeFailed = false;
      if (!wakeWanted()) { lock.release().catch(function () {}); paintWakeChip(); return; }
      wakeLock = lock;
      // 切到背景時系統會自動釋放，回到前景再要一次
      lock.addEventListener('release', function () { if (wakeLock === lock) { wakeLock = null; paintWakeChip(); } });
      paintWakeChip();
    }, function () {
      // 省電模式等情況會被拒絕
      wakePending = false;
      wakeFailed = true;
      paintWakeChip();
    });
  } else if (wakeLock) {
    var l = wakeLock;
    wakeLock = null;
    l.release().catch(function () {});
    paintWakeChip();
  }
}
function wakeChip() {
  if (!wakeSupported) return null;
  var chip = h('button', {
    type: 'button', id: 'wake-chip', class: 'chip',
    onclick: function () {
      wakePref = !wakePref;
      localStorage.setItem(WAKE_KEY, wakePref ? '1' : '0');
      wakeFailed = false;
      syncWakeLock();
      paintWakeChip();
      toast(wakePref ? '訓練時螢幕會保持亮著' : '螢幕會照系統設定自動關閉');
    }
  });
  paintWakeChip(chip);
  return chip;
}
function paintWakeChip(el) {
  el = el || $('wake-chip');
  if (!el) return;
  var on = wakePref && !wakeFailed;
  el.textContent = !wakePref ? '🌙 螢幕會關' : wakeFailed ? '⚠️ 無法常亮' : '☀️ 螢幕常亮';
  el.classList.toggle('on', on);
  el.setAttribute('aria-pressed', wakePref ? 'true' : 'false');
  if (wakeFailed) el.title = '系統拒絕保持螢幕亮著（可能是省電模式），回到 App 時會再試一次';
  else el.removeAttribute('title');
}

// ---------- 主畫面圖示徽章：今天還剩幾個習慣（只有安裝後、系統支援時才會顯示） ----------
function updateAppBadge() {
  if (!navigator.setAppBadge || !navigator.clearAppBadge) return;
  var p = habitProgress(today());
  var left = p.total - p.done;
  (left > 0 ? navigator.setAppBadge(left) : navigator.clearAppBadge()).catch(function () { /* 不支援就算了 */ });
}

// ---------- 頁面轉場（View Transitions API） ----------
var TAB_ORDER = ['goals', 'workout', 'weight', 'meditation', 'journal', 'data'];
// 方向用 types 傳給 CSS 的 :active-view-transition-type(forward | backward)。
// 不支援 types 的舊版 Chrome 只做預設的淡入淡出；完全不支援就直接換畫面。
var vtTypesOK = typeof window.ViewTransition === 'function' && 'types' in ViewTransition.prototype;
function withTransition(fn, dir) {
  if (!document.startViewTransition || reducedMotion() || document.visibilityState !== 'visible') { fn(); return; }
  try {
    var t = vtTypesOK && dir
      ? document.startViewTransition({ update: fn, types: [dir] })
      : document.startViewTransition(fn);
    // 快速連點分頁時，前一個轉場會被跳過，ready 會 reject；那是正常情況，不要報錯
    if (t.ready) t.ready.catch(function () {});
    if (t.finished) t.finished.catch(function () {});
  } catch (e) {
    fn();
  }
}

// ---------- 從主畫面捷徑、或其他 App 分享進來 ----------
// manifest 的 shortcuts：?tab=workout&do=start、?tab=weight&do=log、?tab=goals、?tab=journal&do=write
// manifest 的 share_target：?share_title=…&share_text=…&share_url=…
function readLaunchParams() {
  var p;
  try { p = new URLSearchParams(location.search); } catch (e) { return null; }
  var out = {
    tab: p.get('tab'), act: p.get('do'),
    title: (p.get('share_title') || '').trim(), text: (p.get('share_text') || '').trim(), url: (p.get('share_url') || '').trim()
  };
  if (!out.tab && !out.act && !out.title && !out.text && !out.url) return null;
  // 把參數從網址拿掉，重新整理時才不會重複處理
  try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* 忽略 */ }
  return out;
}
function composeShared(p) {
  var text = p.text;
  // Android 常把網址塞在 text 裡，避免重複
  if (p.title && text.indexOf(p.title) < 0) text = p.title + (text ? '\n' + text : '');
  if (p.url && text.indexOf(p.url) < 0) text = text + (text ? '\n' : '') + p.url;
  return text.slice(0, 20000);
}
function focusLater(selector) {
  setTimeout(function () {
    var el = document.querySelector(selector);
    if (el) { el.focus(); if (el.scrollIntoView) el.scrollIntoView({ block: 'center' }); }
  }, 80);
}
function runShortcut(p) {
  var tab = isTab(p.tab) ? p.tab : null;
  if (p.act === 'start') {
    // 今天 4 小時內開過的訓練就接著練，不要多開一筆空的
    var recent = sortedWorkouts().find(function (w) { return w.date === today() && Date.now() - w.createdAt < 4 * 3600000; });
    switchTab('workout');
    if (recent) { editingWorkoutId = recent.id; renderWorkout(); }
    else startWorkout(null);
    focusLater('#pane-workout input[list="exercise-names"]');
    return;
  }
  if (tab) switchTab(tab);
  if (p.act === 'log' && tab === 'weight') { openWeightForm(); focusLater('#pane-weight .kg-field .num-input'); }
  if (p.act === 'write' && tab === 'journal') { editingEntryId = null; renderJournal(); focusLater('#pane-journal .journal-input'); }
}
function openShareSheet(text) {
  var ta = h('textarea', { class: 'input share-input', rows: 4, 'aria-label': '分享進來的內容', value: text });
  return sheet({
    title: '收到分享的內容',
    text: '可以先修改，再選要存到哪裡。',
    body: ta,
    actions: [
      { value: 'journal', label: '📓 存成今天的日記', cls: 'primary' },
      { value: 'todo', label: '☑ 加到今天的待辦（一行一項）' },
      { value: 'goal', label: '🎯 設為短期目標' },
      { value: '', label: '取消' }
    ]
  }).then(function (where) {
    var value = ta.value.trim();
    if (!where) return;
    if (!value) { toast('內容是空的，沒有存'); return; }
    if (where === 'journal') {
      data.journal.push({ id: uid(), date: today(), text: value, createdAt: Date.now(), updatedAt: Date.now() });
      save();
      switchTab('journal');
      toast('已存成日記');
    } else if (where === 'todo') {
      var lines = value.split(/\r?\n/).map(function (s) { return s.replace(/^[\s\-•・*☐☑]+/, '').trim().slice(0, 200); }).filter(Boolean).slice(0, 30);
      lines.forEach(function (t, i) { data.todos.push({ id: uid() + i, text: t, date: today(), done: false, doneAt: null, createdAt: Date.now() + i }); });
      save();
      switchTab('goals');
      toast('已加入 ' + lines.length + ' 個待辦');
    } else if (where === 'goal') {
      data.goals.push({ id: uid(), text: value.replace(/\s+/g, ' ').slice(0, 200), due: '', done: false, doneAt: null, createdAt: Date.now() });
      save();
      switchTab('goals');
      toast(isFull() ? '已新增目標，可以點它設定截止日' : '已新增目標，在完整版可以看到');
    }
  });
}

// ---------- 新版本：提示更新，更新後說明新功能 ----------
// 有新功能時，在這裡加上這一版的說明（版本號是從 <script src="…?v=N"> 自動讀的）
var WHATS_NEW = {
  14: [
    '整個重新設計：分頁變成 4 個，「身體」是訓練和體重，「心靈」是冥想和日記',
    '簡潔版和完整版：在「總覽」右上角點一下切換，紀錄不會變',
    '「今日」的植物外圈就是進度，完成一項就多一段',
    '點日記或體重的紀錄，可以編輯或刪除；冥想按錯可以按「復原」'
  ],
  13: [
    '「今日」換新樣子：最近 7 天打卡、進度和你的植物放在最上面',
    '訓練、體重、日記、總覽也換了版面，訓練和日記依月份分組',
    '新增「冥想」分頁：記下第幾個冥想、完成第幾次',
    '完成冥想時，「今日」的冥想習慣會自動打勾（可以改連動或關掉）',
    '右上角「顯示設定」：習慣可以選清單、雙欄或分組，不想看的區塊可以隱藏'
  ],
  12: [
    '打卡多了「失敗」：過了當天還沒打卡，那天就會變成紅色 ✕',
    '過去的日子不能補打卡，也不能修改，只能點開來看',
    '事後補寫的訓練、日記、體重還是會存起來，但不會點亮過去的日子'
  ],
  9: [
    '訓練時螢幕不會自動關閉（訓練畫面右上角可以關掉）',
    '手機的返回鍵會關閉編輯畫面，不會直接跳出 App',
    '長按主畫面的 App 圖示，可以直接開始訓練、記體重、寫日記',
    '在其他 App 按「分享」選 Find Your Life，可以存成日記、待辦或目標',
    '備份可以直接分享到 Google 雲端硬碟或 Samsung Cloud',
    '有新版本時會在下方提示，點一下就更新'
  ]
};

var swReg = null;
var updateRequested = false;
var reloading = false;
var lastUpdateCheck = Date.now();
function showUpdateBar() { $('update-bar').hidden = false; }
function applyUpdate() {
  updateRequested = true;
  $('update-btn').disabled = true;
  // 記住目前畫面，重新載入後回到這裡
  try { sessionStorage.setItem(RESUME_KEY, JSON.stringify({ tab: currentTab, workout: editingWorkoutId })); } catch (e) { /* 無痕模式 */ }
  // 編輯畫面的返回鍵紀錄要先收掉，不然重新載入後要多按一次返回
  if (history.state && history.state.fyl) {
    var started = false;
    var go = function () { if (started) return; started = true; activateWaiting(); };
    layer = null;
    deferredLayer = null;
    pendingBack = true;
    window.addEventListener('popstate', function () { setTimeout(go, 0); }, { once: true });
    setTimeout(go, 800);
    history.back();
    return;
  }
  activateWaiting();
}
function activateWaiting() {
  var waiting = swReg && swReg.waiting;
  if (waiting) {
    waiting.postMessage({ type: 'SKIP_WAITING' });
    // 萬一 controllerchange 沒來，3 秒後還是重新載入
    setTimeout(function () { if (!reloading) { reloading = true; location.reload(); } }, 3000);
  } else {
    reloading = true;
    location.reload();
  }
}
$('update-btn').addEventListener('click', applyUpdate);
$('update-later').addEventListener('click', function () { $('update-bar').hidden = true; toast('下次打開 App 時會自動更新'); });
function watchWorker(worker) {
  if (!worker) return;
  worker.addEventListener('statechange', function () {
    // 第一次安裝（沒有 controller）不用提示
    if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdateBar();
  });
}
function checkForUpdate(force) {
  if (!swReg || (!force && Date.now() - lastUpdateCheck < 30 * 60000)) return;
  lastUpdateCheck = Date.now();
  swReg.update().catch(function () { /* 離線時略過 */ });
}
function restoreAfterUpdate() {
  var r = null;
  try { r = JSON.parse(sessionStorage.getItem(RESUME_KEY)); sessionStorage.removeItem(RESUME_KEY); } catch (e) { r = null; }
  if (!r || typeof r !== 'object') return;
  if (isTab(r.tab)) currentTab = r.tab;
  if (r.workout && data.workouts.some(function (w) { return w.id === r.workout; })) editingWorkoutId = r.workout;
}
function whatsNew() {
  if (!APP_VERSION) return Promise.resolve();
  var seen = Number(localStorage.getItem(SEEN_KEY)) || 0;
  try { localStorage.setItem(SEEN_KEY, String(APP_VERSION)); } catch (e) { /* 空間滿了也不影響 */ }
  var items = WHATS_NEW[APP_VERSION];
  // 新使用者不用看；舊使用者（以前沒有這個 key、但有資料）要看
  var isUpgrade = seen ? seen < APP_VERSION : hasAnyData();
  if (!items || !isUpgrade) return Promise.resolve();
  return sheet({
    title: '✨ 新功能',
    body: h('ul', { class: 'sheet-list' }, items.map(function (t) { return h('li', null, t); })),
    actions: [{ value: 'ok', label: '好的', cls: 'primary', autofocus: true }]
  });
}

// ---------- 同一支手機開了兩個分頁時，同步資料，避免互相覆蓋 ----------
window.addEventListener('storage', function (e) {
  if (e.key !== DATA_KEY || e.newValue == null) return;
  data = load();
  panes[currentTab]();
  updateBackupDot();
  updateAppBadge();
});
