// Find Your Life：「總覽」分頁：資料保護（持久儲存、備份提醒）、安裝卡片、匯出與備份還原。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 資料保護：持久儲存 + 備份提醒 ----------
var persistState = 'checking';   // checking / yes / no / unsupported
function requestPersist() {
  if (!navigator.storage || !navigator.storage.persist) { persistState = 'unsupported'; return; }
  navigator.storage.persisted().then(function (ok) {
    return ok ? true : navigator.storage.persist();
  }).then(function (ok) {
    persistState = ok ? 'yes' : 'no';
  }, function () {
    persistState = 'no';
  }).then(function () {
    if (currentTab === 'data') renderData();
  });
}
function hasAnyData() {
  return data.workouts.length + data.goals.length + data.journal.length + data.weights.length + data.todos.length + data.meditations.length + Object.keys(data.habitLog).length > 0;
}
function lastBackupAt() { return Number(localStorage.getItem(BACKUP_KEY)) || 0; }
function daysSince(ts) { return Math.floor((Date.now() - ts) / 86400000); }
function backupDue() {
  if (!hasAnyData()) return false;
  var last = lastBackupAt();
  return !last || daysSince(last) >= BACKUP_REMIND_DAYS || (dataSizeKB() > DATA_WARN_KB && daysSince(last) >= 1);
}
function updateBackupDot() {
  var b = document.querySelector('.tabbar button[data-group="data"]');
  if (b) b.classList.toggle('needs-backup', backupDue());
}
function dataSizeKB() {
  try { return Math.ceil((localStorage.getItem(DATA_KEY) || '').length * 2 / 1024); }
  catch (e) { return 0; }
}
function relDays(n) {
  if (typeof Intl === 'object' && Intl.RelativeTimeFormat) {
    try { return new Intl.RelativeTimeFormat('zh-TW', { numeric: 'auto' }).format(-n, 'day'); } catch (e) { /* 用下面的寫法 */ }
  }
  return n === 0 ? '今天' : n + ' 天前';
}
function backupStatusText() {
  var last = lastBackupAt();
  if (!last) return '還沒備份過';
  return '上次備份：' + relDays(daysSince(last)) + '（' + dateStr(new Date(last)) + '）';
}
function persistText() {
  return {
    checking: '正在確認儲存狀態…',
    yes: '🔒 已啟用持久儲存：手機空間不足時，系統不會自動清掉你的紀錄。',
    no: '⚠️ 瀏覽器沒有同意持久儲存，空間不足時紀錄可能被清掉，請定期備份。把 App 加到主畫面通常就會同意。',
    unsupported: '⚠️ 這個瀏覽器不支援持久儲存，請定期備份。'
  }[persistState];
}
function sizeText() {
  var kb = dataSizeKB();
  var txt = '紀錄大小：約 ' + (kb >= 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB');
  return kb > DATA_WARN_KB ? txt + '。⚠️ 快到瀏覽器的上限（約 5 MB），請先備份。' : txt;
}
function backupBanner() {
  if (!backupDue()) return null;
  var last = lastBackupAt();
  return h('div', { class: 'card banner-warn' },
    h('div', { class: 'grow' },
      h('strong', null, last ? '已經 ' + daysSince(last) + ' 天沒備份了' : '還沒備份過紀錄'),
      h('p', { class: 'small' }, '紀錄只存在這支手機裡，備份一份到雲端硬碟比較安心。')),
    h('button', { type: 'button', class: 'btn primary', onclick: backup }, '立即備份'));
}

// ---------- 安裝到主畫面 ----------
var installPrompt = null;
function isStandalone() {
  return Boolean((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true);
}
window.addEventListener('beforeinstallprompt', function (e) {
  e.preventDefault();          // 不跳 Chrome 的小橫幅，改在「總覽」顯示安裝卡片
  installPrompt = e;
  if (currentTab === 'data') renderData();
});
window.addEventListener('appinstalled', function () {
  installPrompt = null;
  toast('已安裝到主畫面 🎉');
  requestPersist();            // 安裝後瀏覽器通常會同意持久儲存
  if (currentTab === 'data') renderData();
});
// 優先用 Web Install API（navigator.install），不支援時用 beforeinstallprompt；兩個都沒有就不顯示卡片
var webInstallOK = typeof window.Navigator === 'function' && typeof Navigator.prototype.install === 'function';
function installCard() {
  if (isStandalone() || (!webInstallOK && !installPrompt)) return null;
  var status = h('p', { class: 'small muted install-status', role: 'status', tabindex: '-1' });
  var btn = h('button', {
    type: 'button', class: 'btn primary',
    onclick: function () {
      // 用 aria-disabled 而不是 disabled，按下後焦點不會掉
      if (btn.getAttribute('aria-disabled') === 'true') return;
      var job;
      if (webInstallOK) {
        job = navigator.install().then(function () { return 'accepted'; });   // 必須在點擊當下呼叫
      } else if (installPrompt) {
        var p = installPrompt;
        installPrompt = null;     // 每個事件只能用一次，等結果前先清掉
        job = Promise.resolve(p.prompt()).then(function () { return p.userChoice; }).then(function (c) { return c && c.outcome; });
      } else {
        return;
      }
      btn.setAttribute('aria-disabled', 'true');
      var finish = function (text, hide) {
        status.textContent = text;
        // 要藏起按鈕前先把焦點移到狀態訊息，焦點才不會跳回頁首
        if (hide) { status.focus(); btn.hidden = true; }
        btn.removeAttribute('aria-disabled');
      };
      var noMoreTries = function () { return !webInstallOK && !installPrompt; };
      job.then(function (outcome) {
        if (outcome === 'accepted') finish('已安裝，可以從主畫面打開 Find Your Life。', true);
        else finish('沒有安裝。之後也可以從瀏覽器選單「加到主畫面」。', noMoreTries());
      }, function (err) {
        if (err && err.name !== 'AbortError') console.error(err);
        finish(err && err.name === 'AbortError' ? '安裝取消或沒有完成。' : '目前無法安裝，可以從瀏覽器選單「加到主畫面」。', noMoreTries());
      });
    }
  }, '安裝');
  return h('div', { class: 'card install-card' },
    h('img', { src: 'icon-192.png', alt: '', width: 52, height: 52 }),
    h('div', { class: 'grow' },
      h('strong', null, '安裝到主畫面'),
      h('p', { class: 'small muted' }, '全螢幕開啟、沒網路也能用，紀錄也比較不會被清掉。'),
      status),
    btn);
}

// ---------- 匯出與備份 ----------
function renderData() {
  var root = $('pane-data');
  root.replaceChildren();
  var scope = h('select', { class: 'input', 'aria-label': '匯出範圍' },
    h('option', { value: 'all' }, '全部'),
    h('option', { value: 'today' }, '只有今日習慣與待辦'),
    h('option', { value: 'workouts' }, '只有訓練紀錄'),
    h('option', { value: 'goals' }, '只有目標'),
    h('option', { value: 'weights' }, '只有體重'),
    h('option', { value: 'meditation' }, '只有冥想'),
    h('option', { value: 'journal' }, '只有日記'));
  var fileInput = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', hidden: true, onchange: function (e) { restoreBackup(e.target); } });
  function stat(n, what) { return h('div', { class: 'stat' }, h('b', { class: 'num' }, String(n)), h('span', { class: 'muted small' }, what)); }
  var canShareFile = Boolean(backupShareFile()) && isTouch();

  var level = makeLevelFn();
  updateBackupDot();
  append(root, [
    backupBanner(),
    installCard(),
    growCard(level),
    calendarCard(level),
    isFull() ? wallCard(level) : null,
    isFull() ? h('div', { class: 'card stat-grid' },
      stat(data.workouts.length, '訓練'),
      stat(data.meditationLog.length, '冥想'),
      stat(data.journal.length, '日記')) : null,
    h('div', { class: 'card' },
      h('details', { class: 'fold' },
        h('summary', null, h('span', { class: 'grow' }, '備份與還原'), h('span', { class: 'small muted' }, lastBackupAt() ? relDays(daysSince(lastBackupAt())) : '還沒備份')),
        h('div', { class: 'stack fold-body' },
          h('p', { class: 'muted small' }, canShareFile
            ? '紀錄只存在這台裝置裡。按「備份到雲端」後選 Google 雲端硬碟或 Samsung Cloud，換手機時就能還原。'
            : '紀錄只存在這台裝置的瀏覽器裡，換手機或清除瀏覽器資料前請先備份。'),
          h('p', { class: 'muted small' }, persistText()),
          h('p', { class: 'muted small' + (dataSizeKB() > DATA_WARN_KB ? ' danger-text' : '') }, sizeText()),
          canShareFile ? h('button', { type: 'button', class: 'btn primary', onclick: shareBackup }, '備份到雲端') : null,
          h('div', { class: 'row gap' },
            h('button', { type: 'button', class: 'btn grow', onclick: downloadBackup }, canShareFile ? '下載檔案' : '下載備份'),
            h('button', { type: 'button', class: 'btn grow', onclick: function () { fileInput.click(); } }, '從備份還原')),
          fileInput)),
      h('details', { class: 'fold' },
        h('summary', null, h('span', { class: 'grow' }, '分享到筆記')),
        h('div', { class: 'stack fold-body' },
          h('p', { class: 'muted small' }, '手機上會開啟分享選單，選 Samsung Notes；電腦上會複製到剪貼簿。'),
          scope,
          h('button', { type: 'button', class: 'btn primary', onclick: function () { shareText('Find Your Life', buildText(scope.value)); } }, '分享'))))
  ]);
}
function backupJSON() {
  return JSON.stringify({ app: 'Find Your Life', version: 2, appVersion: APP_VERSION, exportedAt: new Date().toISOString(), data: data }, null, 2);
}
function backupName() { return 'Find-Your-Life-backup_' + today(); }
// 找一個分享選單願意收的檔案格式：先試 .json，不行就用 .txt（內容一樣，還原時兩種都吃）
function backupShareFile() {
  if (!navigator.canShare || !navigator.share || typeof File !== 'function') return null;
  var json = backupJSON();
  var candidates = [[backupName() + '.json', 'application/json'], [backupName() + '.txt', 'text/plain']];
  for (var i = 0; i < candidates.length; i++) {
    try {
      var f = new File([json], candidates[i][0], { type: candidates[i][1] });
      if (navigator.canShare({ files: [f] })) return f;
    } catch (e) { /* 換下一種 */ }
  }
  return null;
}
function markBackedUp(msg) {
  localStorage.setItem(BACKUP_KEY, String(Date.now()));
  toast(msg);
  if (currentTab === 'data') renderData(); else updateBackupDot();
}
function shareBackup() {
  var f = backupShareFile();
  if (!f) { downloadBackup(); return; }
  navigator.share({ files: [f], title: 'Find Your Life 備份 ' + today() }).then(function () {
    markBackedUp('已送出備份，記得確認雲端硬碟裡有這個檔案');
  }, function (e) {
    if (e && e.name === 'AbortError') return;   // 使用者自己取消
    toast('無法分享，改用下載');
    downloadBackup();
  });
}
function downloadBackup() {
  download(backupName() + '.json', backupJSON(), 'application/json');
  markBackedUp('已下載備份，記得存到雲端硬碟或 Samsung Cloud');
}
// 手機上能分享就分享（直接選雲端硬碟），不行就下載
function backup() {
  if (isTouch() && backupShareFile()) shareBackup();
  else downloadBackup();
}

var MAX_BACKUP_BYTES = 20 * 1024 * 1024;
function restoreBackup(input) {
  var file = input.files && input.files[0];
  input.value = '';     // 同一個檔案可以再選一次
  if (!file) return;
  if (file.size > MAX_BACKUP_BYTES) { notice('檔案太大', '這不像是本 App 的備份檔（超過 20 MB）。'); return; }
  if (!file.size) { notice('檔案是空的', '請重新選擇備份檔。'); return; }
  var reader = new FileReader();
  reader.onerror = function () { notice('讀取檔案失敗', '請再試一次，或重新下載備份檔。'); };
  reader.onload = function () {
    var b;
    try { b = JSON.parse(String(reader.result || '').replace(/^\uFEFF/, '')); }
    catch (e) { notice('無法還原', '檔案內容不是正確的格式，可能已經損毀。'); return; }
    if (!b || b.app !== 'Find Your Life' || b.version !== 2 || !b.data || typeof b.data !== 'object') {
      notice('無法還原', '請確認選的是本 App 匯出的備份檔。');
      return;
    }
    var incoming = normalize(b.data);
    var when = Date.parse(b.exportedAt);
    var summary = [
      incoming.workouts.length + ' 次訓練', incoming.weights.length + ' 筆體重', incoming.journal.length + ' 篇日記',
      incoming.goals.length + ' 個目標', incoming.habits.length + ' 個習慣', incoming.todos.length + ' 個待辦',
      incoming.meditationLog.length + ' 次冥想'
    ].join('、');
    sheet({
      title: '從備份還原？',
      text: '備份時間：' + (isFinite(when) ? new Date(when).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' }) : '不明') +
        '\n內容：' + summary +
        '\n\n會跟目前的紀錄合併，不會刪掉現有資料；同一筆紀錄以備份檔為準。',
      actions: [{ value: '', label: '取消' }, { value: 'ok', label: '合併還原', cls: 'primary', autofocus: true }]
    }).then(function (v) {
      if (v !== 'ok') return;
      var added = mergeBackup(incoming);
      save();
      toast('還原完成，新增 ' + added + ' 筆資料');
      renderData();
    });
  };
  reader.readAsText(file, 'UTF-8');
}
function mergeBackup(incoming) {
  var added = 0;
  ['workouts', 'goals', 'journal', 'habits', 'todos', 'meditations', 'meditationLog'].forEach(function (k) {
    var map = new Map(data[k].map(function (x) { return [x.id, x]; }));
    incoming[k].forEach(function (x) { if (!map.has(x.id)) added++; map.set(x.id, x); });
    data[k] = Array.from(map.values());
  });
  var wmap = new Map(data.weights.map(function (x) { return [x.date, x]; }));
  incoming.weights.forEach(function (x) { if (!wmap.has(x.date)) added++; wmap.set(x.date, x); });
  data.weights = Array.from(wmap.values());
  if (!data.weightGoal && incoming.weightGoal) data.weightGoal = incoming.weightGoal;
  Object.keys(incoming.habitLog).forEach(function (k) {
    data.habitLog[k] = Array.from(new Set((data.habitLog[k] || []).concat(incoming.habitLog[k])));
  });
  if (data.meditationHabit === null) data.meditationHabit = incoming.meditationHabit;
  if (incoming.view.changed) data.view = incoming.view;
  data.habitsInit = true;
  data.activeDays = Array.from(new Set(data.activeDays.concat(incoming.activeDays)));
  Object.assign(data.checkins, incoming.checkins);
  return added;
}
