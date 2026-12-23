// Find Your Life：共用小工具（h、日期、提示訊息、對話框）和資料的讀取、儲存。其他檔案都依賴這支，要第一個載入。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 小工具 ----------
var DATA_KEY = 'fyl_data_v2';
var TAB_KEY = 'fyl_tab';
var REST_KEY = 'fyl_rest_seconds';
var DRAFT_KEY = 'fyl_journal_draft';
var BACKUP_KEY = 'fyl_last_backup';   // 上次下載備份的時間（毫秒）
var BACKUP_REMIND_DAYS = 14;
var SEEN_KEY = 'fyl_seen_version';      // 看過哪一版的「新功能」說明
var WAKE_KEY = 'fyl_wake_lock';         // 訓練時螢幕常亮：'0' = 關閉，其他 = 開啟
var RESUME_KEY = 'fyl_resume';          // （sessionStorage）更新版本重新載入後回到原本畫面
var DATA_WARN_KB = 3500;                // localStorage 上限約 5MB，超過這個大小就提醒備份
// 版本號直接從 <script src="app.js?v=N"> 讀，發佈時不用多改一個地方
var APP_VERSION = (function () {
  var s = document.currentScript && document.currentScript.src;
  var m = s && s.match(/[?&]v=(\d+)/);
  return m ? Number(m[1]) : 0;
})();
var WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
// 習慣卡片的顏色：[底色, 字色]
var HABIT_COLORS = {
  amber: ['#fbeccd', '#8a5a12'], green: ['#e1efd9', '#3b6d2a'], purple: ['#e9e6fb', '#4b42a0'],
  blue: ['#e1edf8', '#1d5c96'], coral: ['#fbe3da', '#9a4426']
};
var HABIT_ICONS = ['📖', '🏃', '🧘', '🌙', '💧', '🥗', '💪', '✍️', '🎸', '🧹', '💊', '🚶', '☀️', '📵', '🙏', '✅'];
// 「顯示設定」裡可以隱藏的區塊：[在哪一頁, 名稱]
var VIEW_SECTIONS = {
  week: ['今日', '最近 7 天打卡'], plant: ['今日', '成長植物'], dots: ['今日', '每個習慣的 7 天紀錄'],
  todos: ['今日', '今天的待辦'], goals: ['今日', '短期目標'],
  grow: ['總覽', '成長卡'], wall: ['總覽', '年度打卡牆'], stats: ['總覽', '統計數字']
};
var DEFAULT_EXERCISES = ['臥推', '上斜臥推', '深蹲', '硬舉', '肩推', '引體向上', '槓鈴划船', '滑輪下拉', '二頭彎舉', '三頭下壓', '腿推', '腿彎舉', '跑步', '平板支撐'];

function $(id) { return document.getElementById(id); }
function pad(n) { return String(n).padStart(2, '0'); }
function dateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function today() { return dateStr(new Date()); }
function parseDate(s) { var p = String(s).split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); }
function fmtDate(s) { return s + '（' + WEEKDAYS[parseDate(s).getDay()] + '）'; }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function str(v) { return typeof v === 'string' ? v : (v == null ? '' : String(v)); }

// 建立 DOM 元素：h('div', { class: 'x', onclick: fn }, 子元素...)
function h(tag, props) {
  var el = document.createElement(tag);
  if (props) {
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v);
    });
  }
  for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
  return el;
}
function append(el, child) {
  if (child == null || child === false) return;
  if (Array.isArray(child)) child.forEach(function (c) { append(el, c); });
  else el.append(child);
}

// 紀錄列表左邊的日期：大大的「幾號」加星期（月份寫在群組標題）
function dayMark(ds) {
  return h('span', { class: 'day-mark' }, h('b', null, String(parseDate(ds).getDate())), h('span', null, '週' + WEEKDAYS[parseDate(ds).getDay()]));
}
// 依月份分組：每個月一個小標題和一張卡片。items 要先排好序，row(item, i) 回傳一列
function monthGroups(items, row) {
  var out = [], card = null, month = '';
  items.forEach(function (x, i) {
    if (x.date.slice(0, 7) !== month) {
      month = x.date.slice(0, 7);
      card = h('div', { class: 'card log-card' });
      out.push(h('h3', { class: 'group-title' }, Number(month.slice(0, 4)) + ' 年 ' + Number(month.slice(5)) + ' 月'), card);
    }
    card.append(row(x, i));
  });
  return h('div', { class: 'month-groups' }, out);
}

function emptyArt(src, text) {
  return h('div', { class: 'empty-art' }, h('img', { src: src, alt: '', width: 150, height: 140, loading: 'lazy' }), h('p', null, text));
}

function isTouch() { return Boolean(window.matchMedia && matchMedia('(pointer: coarse)').matches); }
function reducedMotion() { return Boolean(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
// 按 Enter 送出。中文、注音輸入法選字時按的 Enter 只是確認選字，不能當成送出
// （isComposing；舊版 Safari 事件順序有問題，另外檢查 keyCode 229）
function onEnter(input, fn) {
  input.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.isComposing || e.keyCode === 229) return;
    fn();
  });
}

// 提示訊息：短暫的確認訊息（例如「已儲存」），不放按鈕，2.6 秒後自動消失。
// 支援 Popover API 時用 popover="manual" 放在最上層，不支援就用 hidden。
// 螢幕閱讀器用 ariaNotify() 唸出來，不支援時寫進一直存在的 live region（#sr-status）。
// 對話框開著時先不顯示，等它關掉再出現，免得被對話框蓋住或沒人看到。
var toastTimer = null;
var toastEl = $('toast');
var srStatus = $('sr-status');
var popoverOK = typeof toastEl.showPopover === 'function';
var pendingToast = null;
if (popoverOK) toastEl.hidden = false;   // 交給 popover 屬性控制顯示
function modalOpen() { return Boolean(document.querySelector('dialog[open]')); }
function announce(msg) {
  if (typeof document.ariaNotify === 'function') {
    try { document.ariaNotify(msg); return; } catch (e) { /* 改用 live region */ }
  }
  srStatus.textContent = '';
  setTimeout(function () { srStatus.textContent = msg; }, 50);   // 先清空，同樣的訊息才會再唸一次
}
function hideToast() {
  toastEl.classList.remove('is-open');
  if (popoverOK) { try { toastEl.hidePopover(); } catch (e) { /* 已經關了 */ } }
  else toastEl.hidden = true;
}
function toast(msg) {
  if (modalOpen()) { pendingToast = msg; return; }
  toastEl.textContent = msg;
  if (!toastEl.classList.contains('is-open')) {
    if (popoverOK) {
      try { toastEl.showPopover(); } catch (e) { /* 元素暫時不在畫面上時略過 */ }
    } else {
      toastEl.hidden = false;
    }
    toastEl.classList.add('is-open');
  }
  announce(msg);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 2600);
}
function flushPendingToast() {
  if (!pendingToast || modalOpen()) return;
  var m = pendingToast;
  pendingToast = null;
  toast(m);
}

// ---------- 對話框（<dialog>，取代 confirm / alert） ----------
// sheet({ title, text, body, actions: [{ value, label, cls }] }) → Promise<按下的 value，取消為 ''>
var dialogOK = typeof window.HTMLDialogElement === 'function' && typeof HTMLDialogElement.prototype.showModal === 'function';
var closedByOK = dialogOK && 'closedBy' in HTMLDialogElement.prototype;
var sheetSeq = 0;
function sheet(opts) {
  var actions = opts.actions || [{ value: 'ok', label: '知道了', cls: 'primary' }];
  if (!dialogOK) {
    // 很舊的瀏覽器：退回原生對話框
    var msg = (opts.title ? opts.title + '\n\n' : '') + (opts.text || '');
    if (actions.length === 1) { alert(msg); return Promise.resolve(actions[0].value); }
    var main = actions.filter(function (a) { return a.value; })[0];
    return Promise.resolve(confirm(msg) ? main.value : '');
  }
  return new Promise(function (resolve) {
    var titleId = 'sheet-title-' + (++sheetSeq);
    // 不加 role="dialog"、aria-modal、焦點陷阱：showModal() 都內建了
    var dlg = h('dialog', {
      class: 'sheet',
      'aria-labelledby': opts.title ? titleId : null,
      'aria-label': opts.title ? null : (opts.label || '訊息')
    },
      h('form', { method: 'dialog', class: 'sheet-form' },
        // 對話框的主標題用 h1（在對話框裡它是第一個標題）
        opts.title ? h('h1', { class: 'sheet-title', id: titleId }, opts.title) : null,
        opts.text ? h('p', { class: 'sheet-text' }, opts.text) : null,
        opts.body || null,
        h('div', { class: 'sheet-actions' + (actions.length > 2 ? ' stacked' : '') },
          actions.map(function (a) {
            return h('button', { type: 'submit', class: 'btn ' + (a.cls || ''), value: a.value, autofocus: a.autofocus ? true : null }, a.label);
          }))));
    // 點背景就關閉。新版 Chrome 用 closedby="any"；不支援的瀏覽器用座標判斷有沒有點在對話框外面
    // （不能只看 event.target，點到對話框本身的空白處 target 也是 dialog）
    dlg.setAttribute('closedby', 'any');
    if (!closedByOK) {
      var pressedOutside = false;
      var outside = function (e) {
        var r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      dlg.addEventListener('pointerdown', function (e) { pressedOutside = outside(e); });
      // 按下和放開都在外面才關，選文字拖到外面時不會誤關
      dlg.addEventListener('pointerup', function (e) { if (pressedOutside && outside(e)) dlg.close(''); });
    }
    dlg.addEventListener('close', function () {
      var v = dlg.returnValue || '';
      dlg.returnValue = '';
      resolve(v);
      // 等離場動畫跑完再移除（支援 overlay 的瀏覽器才有離場動畫，其他會立刻移除）
      var anims = typeof dlg.getAnimations === 'function' ? dlg.getAnimations({ subtree: true }) : [];
      var done = function () { dlg.remove(); flushPendingToast(); };
      if (!anims.length) { done(); return; }
      Promise.race([
        Promise.all(anims.map(function (a) { return a.finished.catch(function () {}); })),
        new Promise(function (r) { setTimeout(r, 600); })
      ]).then(done);
    });
    document.body.append(dlg);
    dlg.showModal();
    if (opts.onOpen) opts.onOpen(dlg);
  });
}
function confirmAsk(title, text, okLabel) {
  return sheet({
    title: title, text: text,
    actions: [{ value: '', label: '取消', autofocus: true }, { value: 'ok', label: okLabel || '刪除', cls: 'danger-solid' }]
  }).then(function (v) { return v === 'ok'; });
}
function notice(title, text) { return sheet({ title: title, text: text }); }

// ---------- 資料 ----------
function normalize(d) {
  d = d && typeof d === 'object' ? d : {};
  function arr(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === 'object'; }) : []; }
  return {
    workouts: arr(d.workouts).map(function (w) {
      return {
        id: str(w.id) || uid(), date: str(w.date) || today(), title: str(w.title), note: str(w.note),
        createdAt: Number(w.createdAt) || 0,
        exercises: arr(w.exercises).map(function (e) {
          return {
            id: str(e.id) || uid(), name: str(e.name),
            sets: arr(e.sets).map(function (s) { return { weight: str(s.weight), reps: str(s.reps), done: Boolean(s.done) }; })
          };
        })
      };
    }),
    goals: arr(d.goals).map(function (g) {
      return { id: str(g.id) || uid(), text: str(g.text), due: str(g.due), done: Boolean(g.done), doneAt: Number(g.doneAt) || null, createdAt: Number(g.createdAt) || 0 };
    }),
    journal: arr(d.journal).map(function (e) {
      return { id: str(e.id) || uid(), date: str(e.date) || today(), text: str(e.text), createdAt: Number(e.createdAt) || 0, updatedAt: Number(e.updatedAt) || 0 };
    }),
    // 體重：每天最多一筆
    weights: (function (list) {
      var byDate = {};
      list.forEach(function (x) {
        var kg = Number(x.kg), date = str(x.date);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(kg > 0 && kg < 500)) return;
        byDate[date] = { id: str(x.id) || uid(), date: date, kg: Math.round(kg * 10) / 10, createdAt: Number(x.createdAt) || 0 };
      });
      return Object.keys(byDate).map(function (k) { return byDate[k]; });
    })(arr(d.weights)),
    // 每日習慣與當天待辦
    habits: arr(d.habits).map(function (x) {
      var days = Array.isArray(x.days) ? x.days.map(Number).filter(function (n, i, a) { return n >= 0 && n <= 6 && Math.floor(n) === n && a.indexOf(n) === i; }) : [];
      return {
        id: str(x.id) || uid(), name: str(x.name) || '未命名', icon: str(x.icon) || '✅',
        color: HABIT_COLORS[str(x.color)] ? str(x.color) : 'green',
        days: days.length ? days.sort() : [0, 1, 2, 3, 4, 5, 6], createdAt: Number(x.createdAt) || 0
      };
    }),
    habitsInit: Boolean(d.habitsInit),
    habitLog: (function (c) {
      var out = {};
      if (c && typeof c === 'object') Object.keys(c).forEach(function (k) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(c[k])) out[k] = c[k].map(str).filter(Boolean);
      });
      return out;
    })(d.habitLog),
    todos: arr(d.todos).map(function (t) {
      return { id: str(t.id) || uid(), text: str(t.text), date: /^\d{4}-\d{2}-\d{2}$/.test(str(t.date)) ? str(t.date) : today(), done: Boolean(t.done), doneAt: Number(t.doneAt) || null, createdAt: Number(t.createdAt) || 0 };
    }).filter(function (t) { return t.text.trim(); }),
    weightGoal: Number(d.weightGoal) > 0 && Number(d.weightGoal) < 500 ? Math.round(Number(d.weightGoal) * 10) / 10 : null,
    // 冥想：清單、完成紀錄、連動的習慣（null = 還沒選，'' = 不連動）
    meditations: arr(d.meditations).map(function (m) {
      return { id: str(m.id) || uid(), name: str(m.name) || '未命名', createdAt: Number(m.createdAt) || 0 };
    }),
    meditationLog: arr(d.meditationLog).filter(function (x) { return x.medId && /^\d{4}-\d{2}-\d{2}$/.test(str(x.date)); }).map(function (x) {
      return { id: str(x.id) || uid(), medId: str(x.medId), date: str(x.date), createdAt: Number(x.createdAt) || 0, ticked: Boolean(x.ticked) };
    }),
    meditationHabit: typeof d.meditationHabit === 'string' ? d.meditationHabit : null,
    // 顯示設定：習慣的排法、隱藏的區塊；changed = 使用者自己改過（還原備份時才套用）
    view: (function (v) {
      v = v && typeof v === 'object' ? v : {};
      return {
        habits: ['list', 'grid', 'group'].indexOf(v.habits) >= 0 ? v.habits : 'list',
        hide: Array.isArray(v.hide) ? v.hide.map(str).filter(function (k, i, a) { return VIEW_SECTIONS[k] && a.indexOf(k) === i; }) : [],
        changed: Boolean(v.changed)
      };
    })(d.view),
    // 有使用 App（新增或修改資料）的日期，給打卡月曆用
    activeDays: Array.isArray(d.activeDays) ? d.activeDays.filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); }) : [],
    // 手動打卡：{ '2026-12-13': 0 | 1 | 2 }
    checkins: (function (c) {
      var out = {};
      if (c && typeof c === 'object') Object.keys(c).forEach(function (k) {
        var v = Number(c[k]);
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && (v === 0 || v === 1 || v === 2)) out[k] = v;
      });
      return out;
    })(d.checkins)
  };
}
function load() {
  try { return normalize(JSON.parse(localStorage.getItem(DATA_KEY))); }
  catch (e) { return normalize(null); }
}
var data = load();
// 第一次使用：放入四個預設習慣（只做一次，刪光了也不會再出現）
if (!data.habitsInit) {
  data.habitsInit = true;
  [['看書 20 分鐘', '📖', 'amber'], ['運動', '🏃', 'green'], ['冥想 10 分鐘', '🧘', 'purple'], ['12 點前睡覺', '🌙', 'blue']].forEach(function (x, i) {
    data.habits.push({ id: uid() + i, name: x[0], icon: x[1], color: x[2], days: [0, 1, 2, 3, 4, 5, 6], createdAt: Date.now() });
  });
  try { localStorage.setItem(DATA_KEY, JSON.stringify(data)); } catch (e) { /* 空間不足時下次再存 */ }
}
// keepOff：只有手動打卡會傳 true。其他情況代表今天記錄了新東西，之前手動關掉的燈就恢復自動判斷，
// 不然明天會被算成失敗，而且不能補
function save(keepOff) {
  if (keepOff !== true && data.checkins[today()] === 0) delete data.checkins[today()];
  if (data.activeDays.indexOf(today()) < 0) data.activeDays.push(today());
  try { localStorage.setItem(DATA_KEY, JSON.stringify(data)); }
  catch (e) { toast('儲存失敗：瀏覽器空間可能已滿，請先備份'); }
  updateBackupDot();
  updateAppBadge();
}
