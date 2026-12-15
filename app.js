(function () {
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
  var WHATS_NEW = {
    9: [
      '訓練時螢幕不會自動關閉（訓練畫面右上角可以關掉）',
      '手機的返回鍵會關閉編輯畫面，不會直接跳出 App',
      '長按主畫面的 App 圖示，可以直接開始訓練、記體重、寫日記',
      '在其他 App 按「分享」選 Find Your Life，可以存成日記、待辦或目標',
      '備份可以直接分享到 Google 雲端硬碟或 Samsung Cloud',
      '有新版本時會在下方提示，點一下就更新'
    ]
  };
  var WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
  // 習慣卡片的顏色：[底色, 字色]
  var HABIT_COLORS = {
    amber: ['#fbeccd', '#8a5a12'], green: ['#e1efd9', '#3b6d2a'], purple: ['#e9e6fb', '#4b42a0'],
    blue: ['#e1edf8', '#1d5c96'], coral: ['#fbe3da', '#9a4426']
  };
  var HABIT_ICONS = ['📖', '🏃', '🧘', '🌙', '💧', '🥗', '💪', '✍️', '🎸', '🧹', '💊', '🚶', '☀️', '📵', '🙏', '✅'];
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
  function save() {
    if (data.activeDays.indexOf(today()) < 0) data.activeDays.push(today());
    try { localStorage.setItem(DATA_KEY, JSON.stringify(data)); }
    catch (e) { toast('儲存失敗：瀏覽器空間可能已滿，請先備份'); }
    updateBackupDot();
    updateAppBadge();
  }

  // ---------- 匯出（純文字） ----------
  function fmtSet(s) {
    var w = str(s.weight).trim(), r = str(s.reps).trim();
    if (w && r) return w + 'kg×' + r;
    if (w) return w + 'kg';
    if (r) return r + ' 下';
    return '—';
  }
  function volume(w) {
    var total = 0;
    w.exercises.forEach(function (e) {
      e.sets.forEach(function (s) {
        var kg = parseFloat(s.weight), reps = parseInt(s.reps, 10);
        if (isFinite(kg) && isFinite(reps)) total += kg * reps;
      });
    });
    return Math.round(total);
  }
  function workoutTitle(w) { return fmtDate(w.date) + (w.title.trim() ? ' ' + w.title.trim() : ' 訓練'); }
  // 純文字格式：Samsung Notes、備忘錄、LINE 都不吃 Markdown，貼上直接好讀
  function workoutText(w) {
    var lines = ['🏋️ ' + workoutTitle(w)];
    w.exercises.forEach(function (ex) {
      lines.push('・' + (ex.name || '未命名動作') + '：' + (ex.sets.length ? ex.sets.map(fmtSet).join('、') : '—'));
    });
    var v = volume(w);
    if (v) lines.push('總訓練量：' + v + ' kg');
    if (w.note.trim()) lines.push('備註：' + w.note.trim());
    return lines.join('\n');
  }
  function goalText(g) {
    return (g.done ? '☑ ' : '☐ ') + g.text + (g.due ? '（截止 ' + g.due + '）' : '');
  }
  function journalText(e) { return '📓 ' + fmtDate(e.date) + '\n' + e.text; }
  function buildText(scope) {
    var all = scope === 'all';
    var line = '────────────';
    var parts = ['Find Your Life（匯出日期 ' + today() + '）'];
    if (all || scope === 'today') {
      var ds = today(), hp = habitProgress(ds);
      parts.push('', '【今日習慣】（' + hp.done + '/' + hp.total + '）');
      parts.push(habitsFor(ds).length ? habitsFor(ds).map(function (x) {
        return (habitDone(x, ds) ? '☑ ' : '☐ ') + x.icon + ' ' + x.name + (habitStreak(x) ? '（連續 ' + habitStreak(x) + ' 天）' : '');
      }).join('\n') : '（今天沒有排定的習慣）');
      var tt = data.todos.filter(function (t) { return t.date === ds; });
      if (tt.length) parts.push('', '【今天的待辦】', tt.map(function (t) { return (t.done ? '☑ ' : '☐ ') + t.text; }).join('\n'));
    }
    if (all || scope === 'goals') {
      var goals = data.goals.slice().sort(function (a, b) { return Number(a.done) - Number(b.done) || byDue(a, b); });
      parts.push('', '【目標】', goals.length ? goals.map(goalText).join('\n') : '（無）');
    }
    if (all || scope === 'workouts') {
      var ws = sortedWorkouts().filter(function (w) { return w.exercises.length || w.note.trim(); });
      parts.push('', '【訓練紀錄】');
      parts.push(ws.length ? ws.map(workoutText).join('\n' + line + '\n') : '（無）');
    }
    if (all || scope === 'weights') {
      var wl = sortedWeights();
      parts.push('', '【體重】');
      if (data.weightGoal) parts.push('目標 ' + data.weightGoal + ' kg');
      parts.push(wl.length ? wl.map(function (x) { return x.date + '  ' + x.kg + ' kg'; }).join('\n') : '（無）');
    }
    if (all || scope === 'journal') {
      var js = sortedJournal();
      parts.push('', '【日記】');
      parts.push(js.length ? js.map(journalText).join('\n' + line + '\n') : '（無）');
    }
    return parts.join('\n') + '\n';
  }
  function download(filename, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    var link = h('a', { href: url, download: filename });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  // 手機上用系統分享（可直接送到備忘錄 / Notion），電腦上複製到剪貼簿
  function shareText(title, text) {
    if (navigator.share && isTouch()) {
      navigator.share({ title: title, text: text }).catch(function (e) {
        if (!e || e.name !== 'AbortError') copyText(title, text);
      });
      return;
    }
    copyText(title, text);
  }
  function copyText(title, text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('已複製，可以貼到 Samsung Notes');
      }, function () { download(title + '.txt', text, 'text/plain'); });
    } else {
      download(title + '.txt', text, 'text/plain');
    }
  }

  // ---------- 休息計時 ----------
  var restSeconds = Number(localStorage.getItem(REST_KEY)) || 90;
  var restEnd = 0;
  var restTimer = null;
  var audioCtx = null;
  function unlockAudio() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { audioCtx = null; }
  }
  function beep() {
    if (!audioCtx) return;
    var start = audioCtx.currentTime + 0.02;
    [880, 660, 880].forEach(function (freq, i) {
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      var t = start + i * 0.34;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.22, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }
  function startRest(seconds) {
    if (seconds) { restSeconds = seconds; localStorage.setItem(REST_KEY, String(seconds)); }
    unlockAudio();
    restEnd = Date.now() + restSeconds * 1000;
    $('rest-bar').hidden = false;
    clearInterval(restTimer);
    restTimer = setInterval(tickRest, 250);
    tickRest();
  }
  function stopRest() {
    clearInterval(restTimer);
    restTimer = null;
    $('rest-bar').hidden = true;
  }
  function tickRest() {
    var left = Math.max(0, Math.ceil((restEnd - Date.now()) / 1000));
    $('rest-time').textContent = pad(Math.floor(left / 60)) + ':' + pad(left % 60);
    if (left <= 0) {
      stopRest();
      beep();
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      toast('休息結束，下一組！');
    }
  }
  $('rest-add').addEventListener('click', function () { restEnd += 30000; tickRest(); });
  $('rest-stop').addEventListener('click', stopRest);

  // ---------- 訓練 ----------
  var editingWorkoutId = null;

  function sortedWorkouts() {
    return data.workouts.slice().sort(function (a, b) { return b.date.localeCompare(a.date) || b.createdAt - a.createdAt; });
  }
  function lastSetsFor(name, excludeId) {
    var list = sortedWorkouts();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === excludeId) continue;
      var ex = list[i].exercises.find(function (e) { return e.name === name; });
      if (ex && ex.sets.length) return { date: list[i].date, sets: ex.sets };
    }
    return null;
  }
  function refreshExerciseNames() {
    var names = new Set();
    data.workouts.forEach(function (w) { w.exercises.forEach(function (e) { if (e.name) names.add(e.name); }); });
    DEFAULT_EXERCISES.forEach(function (n) { names.add(n); });
    $('exercise-names').replaceChildren.apply($('exercise-names'), Array.from(names).map(function (n) { return h('option', { value: n }); }));
  }
  function copySets(sets) { return sets.map(function (s) { return { weight: s.weight, reps: s.reps, done: false }; }); }

  function startWorkout(template) {
    var w = {
      id: uid(), date: today(), title: template ? template.title : '', note: '', createdAt: Date.now(),
      exercises: template ? template.exercises.map(function (e) { return { id: uid(), name: e.name, sets: copySets(e.sets) }; }) : []
    };
    data.workouts.push(w);
    save();
    editingWorkoutId = w.id;
    renderWorkout();
    window.scrollTo(0, 0);
  }
  // 由畫面上的按鈕或手機返回鍵呼叫，都走同一個收尾流程
  function closeWorkout() { finishWorkout(); }
  function finishWorkout() {
    var w = data.workouts.find(function (x) { return x.id === editingWorkoutId; });
    if (w && !w.exercises.length && !w.note.trim() && !w.title.trim()) {
      data.workouts = data.workouts.filter(function (x) { return x !== w; });
    } else if (w && w.exercises.some(function (e) { return e.sets.some(function (st) { return st.done; }); })) {
      confetti();
      toast('訓練完成！💪 辛苦了');
    }
    save();
    editingWorkoutId = null;
    renderWorkout();
    window.scrollTo(0, 0);
  }

  function renderWorkout() {
    refreshExerciseNames();
    var root = $('pane-workout');
    root.replaceChildren();
    var w = data.workouts.find(function (x) { return x.id === editingWorkoutId; });
    if (w) root.append(workoutEditor(w));
    else { editingWorkoutId = null; root.append(workoutHome()); }
    if (currentTab === 'workout') syncLayer('workout', Boolean(w), finishWorkout);
    syncWakeLock();
  }

  function workoutHome() {
    var list = sortedWorkouts();
    var now = new Date();
    var monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    var thisWeek = list.filter(function (w) { return w.date >= dateStr(monday); }).length;
    return h('div', null,
      h('div', { class: 'card hero' },
        h('div', { class: 'hero-art' },
          h('div', null, h('div', { class: 'muted small' }, '本週訓練'), h('div', { class: 'big' }, thisWeek + ' 次'))),
        h('div', { class: 'row gap wrap' },
          h('button', { type: 'button', class: 'btn primary', onclick: function () { startWorkout(null); } }, '＋ 開始新訓練'),
          list.length ? h('button', { type: 'button', class: 'btn', onclick: function () { startWorkout(list[0]); } }, '照上次練') : null)),
      h('h2', { class: 'section-title' }, '訓練紀錄'),
      list.length
        ? h('div', { class: 'stack' }, list.map(workoutCard))
        : h('p', { class: 'empty' }, '還沒有訓練紀錄，開始第一次吧！')
    );
  }

  // 前幾張卡片在第一個畫面內，不加 content-visibility（會拖慢首次顯示）；後面的才延後排版
  var CV_FROM = 3;
  function workoutCard(w, i) {
    var v = volume(w);
    var summary = w.exercises.map(function (e) { return (e.name || '未命名') + ' ' + e.sets.length + '組'; }).join(' · ');
    return h('button', {
      type: 'button', class: 'card workout-card' + (i >= CV_FROM ? ' cv' : ''),
      onclick: function () { editingWorkoutId = w.id; renderWorkout(); window.scrollTo(0, 0); }
    },
      h('div', { class: 'row between' },
        h('strong', null, fmtDate(w.date)),
        v ? h('span', { class: 'badge' }, v + ' kg') : null),
      w.title.trim() ? h('div', { class: 'card-title' }, w.title) : null,
      h('div', { class: 'muted small' }, summary || '（沒有動作）'));
  }

  function workoutEditor(w) {
    var exList = h('div', { class: 'stack' });
    function renderExercises() {
      exList.replaceChildren();
      w.exercises.forEach(function (ex) { exList.append(exerciseCard(w, ex, renderExercises)); });
      if (!w.exercises.length) exList.append(h('p', { class: 'empty' }, '在下方輸入動作名稱開始記錄。'));
    }
    renderExercises();

    var nameInput = h('input', { class: 'input grow', placeholder: '新增動作，例如：臥推', list: 'exercise-names', enterkeyhint: 'done' });
    function addExercise() {
      var name = nameInput.value.trim();
      if (!name) { nameInput.focus(); return; }
      var last = lastSetsFor(name, w.id);
      w.exercises.push({ id: uid(), name: name, sets: last ? copySets(last.sets) : [{ weight: '', reps: '', done: false }] });
      nameInput.value = '';
      save();
      renderExercises();
      refreshExerciseNames();
    }
    onEnter(nameInput, addExercise);

    var restButtons = [60, 90, 120, 180].map(function (sec) {
      return h('button', {
        type: 'button', class: 'btn small' + (sec === restSeconds ? ' active' : ''),
        onclick: function (e) {
          restButtons.forEach(function (b) { b.classList.remove('active'); });
          e.currentTarget.classList.add('active');
          startRest(sec);
        }
      }, sec + '秒');
    });

    return h('div', null,
      h('div', { class: 'row between' },
        h('button', { type: 'button', class: 'link', onclick: closeWorkout }, '‹ 訓練列表'),
        h('div', { class: 'row gap' }, h('span', { class: 'muted small' }, '自動儲存'), wakeChip())),
      h('div', { class: 'row gap' },
        h('input', { class: 'input', type: 'date', value: w.date, 'aria-label': '訓練日期', onchange: function (e) { w.date = e.target.value || today(); save(); } }),
        h('input', { class: 'input grow', placeholder: '訓練名稱（例如：胸推日）', value: w.title, oninput: function (e) { w.title = e.target.value; save(); } })),
      h('div', { class: 'row gap wrap rest-row' },
        h('span', { class: 'muted small' }, '休息計時（勾選一組會自動開始）'),
        restButtons),
      exList,
      h('div', { class: 'row gap' }, nameInput, h('button', { type: 'button', class: 'btn', onclick: addExercise }, '加入')),
      h('textarea', { class: 'input', rows: 3, placeholder: '備註：狀態、感受、下次調整…', value: w.note, oninput: function (e) { w.note = e.target.value; save(); } }),
      h('div', { class: 'row gap wrap' },
        h('button', { type: 'button', class: 'btn primary grow', onclick: closeWorkout }, '完成'),
        h('button', { type: 'button', class: 'btn', onclick: function () { shareText(workoutTitle(w), workoutText(w)); } }, '分享 / 匯出'),
        h('button', { type: 'button', class: 'btn', onclick: function () { startWorkout(w); } }, '以此為範本'),
        h('button', {
          type: 'button', class: 'btn danger',
          onclick: function () {
            confirmAsk('刪除這次訓練？', workoutTitle(w) + '\n刪除後無法復原。').then(function (ok) {
              if (!ok) return;
              data.workouts = data.workouts.filter(function (x) { return x !== w; });
              save();
              editingWorkoutId = null;
              renderWorkout();
              toast('已刪除訓練');
            });
          }
        }, '刪除'))
    );
  }

  function exerciseCard(w, ex, rerender) {
    var last = lastSetsFor(ex.name, w.id);
    var setsBox = h('div', { class: 'sets' });
    function renderSets() {
      setsBox.replaceChildren(h('div', { class: 'set-row head' },
        h('span', null, '組'), h('span', null, '重量 kg'), h('span', null, '次數'), h('span', null, '完成'), h('span')));
      ex.sets.forEach(function (s, i) {
        var row = h('div', { class: 'set-row' + (s.done ? ' done' : '') },
          h('span', { class: 'set-no' }, String(i + 1)),
          h('input', { class: 'input num', inputmode: 'decimal', value: s.weight, placeholder: '-', 'aria-label': '第' + (i + 1) + '組重量', oninput: function (e) { s.weight = e.target.value.trim(); save(); } }),
          h('input', { class: 'input num', inputmode: 'numeric', value: s.reps, placeholder: '-', 'aria-label': '第' + (i + 1) + '組次數', oninput: function (e) { s.reps = e.target.value.trim(); save(); } }),
          h('input', {
            type: 'checkbox', class: 'check', checked: s.done, 'aria-label': '第' + (i + 1) + '組完成',
            onchange: function (e) {
              s.done = e.target.checked;
              save();
              row.classList.toggle('done', s.done);
              if (s.done) startRest();
            }
          }),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': '刪除第' + (i + 1) + '組', onclick: function () { ex.sets.splice(i, 1); save(); renderSets(); } }, '✕'));
        setsBox.append(row);
      });
    }
    renderSets();

    return h('div', { class: 'card' },
      h('div', { class: 'row between' },
        h('strong', null, ex.name || '未命名動作'),
        h('button', {
          type: 'button', class: 'link danger-text',
          onclick: function () {
            confirmAsk('移除「' + (ex.name || '未命名動作') + '」？', ex.sets.length ? '這個動作的 ' + ex.sets.length + ' 組紀錄會一起移除。' : '', '移除').then(function (ok) {
              if (!ok) return;
              w.exercises = w.exercises.filter(function (x) { return x !== ex; });
              save();
              rerender();
            });
          }
        }, '移除')),
      last ? h('p', { class: 'muted small last' }, '上次（' + last.date.slice(5) + '）：' + last.sets.map(fmtSet).join('、')) : null,
      setsBox,
      h('button', {
        type: 'button', class: 'btn small add-set',
        onclick: function () {
          var prev = ex.sets[ex.sets.length - 1];
          ex.sets.push({ weight: prev ? prev.weight : '', reps: prev ? prev.reps : '', done: false });
          save();
          renderSets();
        }
      }, '＋ 一組'));
  }

  // ---------- 體重 ----------
  var weightRange = 90;        // 圖表顯示幾天，0 = 全部
  var weightPick = null;       // 圖上選中的日期
  var weightRedraw = null;     // 視窗大小改變時重畫圖表
  var SVG_NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }
  function sortedWeights() { return data.weights.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }); }
  function fmtKg(n) { return (Math.round(n * 10) / 10).toFixed(1); }
  function fmtDiff(n) {
    var r = Math.round(n * 10) / 10;
    return (r > 0 ? '+' : r < 0 ? '−' : '±') + Math.abs(r).toFixed(1);
  }
  function shortDate(ds) { return Number(ds.slice(5, 7)) + '/' + Number(ds.slice(8)); }
  function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }
  function weightOn(ds) { return data.weights.find(function (x) { return x.date === ds; }); }

  function renderWeight() {
    var root = $('pane-weight');
    root.replaceChildren();
    weightRedraw = null;
    var list = sortedWeights();   // 新 → 舊
    var latest = list[0];

    // 輸入列
    var hint = h('p', { class: 'muted small' });
    var dateInput = h('input', { class: 'input', type: 'date', value: today(), max: today(), 'aria-label': '日期', onchange: updateHint });
    var kgInput = h('input', {
      class: 'input num grow', inputmode: 'decimal', enterkeyhint: 'done',
      placeholder: latest ? fmtKg(latest.kg) : '例如 70.5', 'aria-label': '體重（公斤）'
    });
    function updateHint() {
      var ex = weightOn(dateInput.value || today());
      hint.textContent = ex ? '這天已記錄 ' + fmtKg(ex.kg) + ' kg，再記一次會更新。' : '每天記一次就好，建議固定在早上起床後量。';
    }
    function submit() {
      var kg = parseFloat(String(kgInput.value).replace(',', '.'));
      if (!(kg >= 20 && kg <= 400)) { toast('請輸入正確的體重（公斤）'); kgInput.focus(); return; }
      kg = Math.round(kg * 10) / 10;
      var ds = dateInput.value || today();
      var ex = weightOn(ds);
      var prev = sortedWeights().find(function (x) { return x.date < ds; });
      if (ex) ex.kg = kg;
      else data.weights.push({ id: uid(), date: ds, kg: kg, createdAt: Date.now() });
      save();
      weightPick = ds;
      toast('已記錄 ' + fmtKg(kg) + ' kg' + (prev ? '（較前次 ' + fmtDiff(kg - prev.kg) + '）' : ''));
      renderWeight();
    }
    onEnter(kgInput, submit);
    updateHint();

    // 範圍內的資料（舊 → 新）
    var fromDate = weightRange ? dateStr(new Date(Date.now() - (weightRange - 1) * 86400000)) : '0000';
    var pts = list.filter(function (x) { return x.date >= fromDate; }).reverse();
    var rangeLabel = { 30: '近 1 個月', 90: '近 3 個月', 365: '近 1 年', 0: '全部' }[weightRange];

    function stat(value, label) { return h('div', { class: 'stat' }, h('b', null, value), h('span', { class: 'muted small' }, label)); }
    var change = pts.length >= 2 ? fmtDiff(pts[pts.length - 1].kg - pts[0].kg) : '–';
    var goalStat = '–', goalLabel = '目標體重';
    if (data.weightGoal) {
      goalStat = fmtKg(data.weightGoal);
      if (latest) {
        var gap = Math.round((latest.kg - data.weightGoal) * 10) / 10;
        goalLabel = gap === 0 ? '已達成 🎉' : '還差 ' + Math.abs(gap).toFixed(1) + ' kg';
      }
    }

    var rangeButtons = [[30, '1 個月'], [90, '3 個月'], [365, '1 年'], [0, '全部']].map(function (r) {
      return h('button', {
        type: 'button', class: 'btn small' + (weightRange === r[0] ? ' active' : ''), 'aria-pressed': weightRange === r[0] ? 'true' : 'false',
        onclick: function () { weightRange = r[0]; weightPick = null; renderWeight(); }
      }, r[1]);
    });

    var readout = h('div', { class: 'chart-readout' });
    var chartBox = h('div', { class: 'chart-box' });

    var goalInput = h('input', { class: 'input num grow', inputmode: 'decimal', value: data.weightGoal ? fmtKg(data.weightGoal) : '', placeholder: '例如 68', 'aria-label': '目標體重（公斤）' });
    function saveGoal() {
      var v = String(goalInput.value).trim();
      if (!v) { data.weightGoal = null; save(); toast('已清除目標體重'); renderWeight(); return; }
      var g = parseFloat(v.replace(',', '.'));
      if (!(g >= 20 && g <= 400)) { toast('請輸入正確的目標體重'); return; }
      data.weightGoal = Math.round(g * 10) / 10;
      save();
      toast('目標體重設為 ' + fmtKg(data.weightGoal) + ' kg');
      renderWeight();
    }

    append(root, [
      h('div', { class: 'card stack' },
        h('strong', null, '記錄體重'),
        h('div', { class: 'row gap' },
          dateInput,
          h('div', { class: 'row gap-xs grow kg-field' }, kgInput, h('span', { class: 'muted' }, 'kg'))),
        h('button', { type: 'button', class: 'btn primary block', onclick: submit }, '記錄'),
        hint),
      h('div', { class: 'card stat-grid' },
        stat(latest ? fmtKg(latest.kg) : '–', latest ? '目前（' + shortDate(latest.date) + '）' : '目前'),
        stat(change, rangeLabel + '變化'),
        stat(goalStat, goalLabel)),
      h('div', { class: 'card stack' },
        h('div', { class: 'row between' }, h('strong', null, '體重曲線'), h('span', { class: 'muted small' }, pts.length + ' 筆')),
        h('div', { class: 'row gap-xs seg' }, rangeButtons),
        pts.length ? readout : null,
        pts.length >= 2 ? chartBox : (list.length ? h('p', { class: 'empty' }, pts.length ? '再記錄一天就會出現曲線。' : '這段期間沒有紀錄，換個範圍看看。') : emptyArt('images/empty-weight.webp', '還沒有體重紀錄，先記下今天的體重吧！'))),
      h('details', { class: 'card' },
        h('summary', null, '🎯 設定目標體重'),
        h('div', { class: 'row gap', style: 'margin-top:12px' },
          h('div', { class: 'row gap-xs grow kg-field' }, goalInput, h('span', { class: 'muted' }, 'kg')),
          h('button', { type: 'button', class: 'btn', onclick: saveGoal }, '儲存')),
        h('p', { class: 'muted small', style: 'margin-top:8px' }, '設定後會在曲線上畫一條目標線；清空再儲存即可取消。')),
      list.length ? h('h2', { class: 'section-title' }, '紀錄 · ' + list.length + ' 筆') : null,
      list.length ? weightList(list) : null
    ]);

    if (!pts.length) return;
    if (!weightPick || !pts.some(function (p) { return p.date === weightPick; })) weightPick = pts[pts.length - 1].date;
    function showReadout() {
      var i = pts.findIndex(function (p) { return p.date === weightPick; });
      var p = pts[i], prev = list.find(function (x) { return x.date < p.date; });
      readout.replaceChildren(
        h('span', { class: 'muted small' }, fmtDate(p.date)),
        h('b', null, fmtKg(p.kg) + ' kg'),
        prev ? h('span', { class: 'muted small' }, '較前次 ' + fmtDiff(p.kg - prev.kg)) : null);
    }
    showReadout();
    if (pts.length >= 2) {
      weightRedraw = function () { drawWeightChart(chartBox, pts, function (ds) { weightPick = ds; showReadout(); }); };
      weightRedraw();
    }
  }

  function niceStep(span) {
    var steps = [0.5, 1, 2, 5, 10, 20, 50];
    for (var i = 0; i < steps.length; i++) if (span / steps[i] <= 4) return steps[i];
    return 100;
  }

  function drawWeightChart(box, pts, onPick) {
    box.replaceChildren();
    var W = Math.max(240, box.clientWidth || 300), H = 200;
    var m = { l: 38, r: 10, t: 14, b: 26 };
    var kgs = pts.map(function (p) { return p.kg; });
    var lo = Math.min.apply(null, kgs), hi = Math.max.apply(null, kgs);
    var goal = data.weightGoal;
    // 目標離資料太遠就不畫，避免曲線被壓扁
    var showGoal = goal && goal >= lo - 5 && goal <= hi + 5;
    if (showGoal) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
    var step = niceStep(Math.max(hi - lo, 1));
    var y0 = Math.floor((lo - step * 0.3) / step) * step;
    var y1 = Math.ceil((hi + step * 0.3) / step) * step;
    var first = pts[0].date, span = Math.max(1, daysBetween(first, pts[pts.length - 1].date));
    function X(ds) { return m.l + daysBetween(first, ds) / span * (W - m.l - m.r); }
    function Y(kg) { return m.t + (y1 - kg) / (y1 - y0) * (H - m.t - m.b); }

    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, class: 'weight-chart', role: 'img',
      'aria-label': '體重曲線：' + first + ' ' + fmtKg(pts[0].kg) + ' 公斤，到 ' + pts[pts.length - 1].date + ' ' + fmtKg(pts[pts.length - 1].kg) + ' 公斤' });

    // 格線與 y 軸數字
    for (var v = y0; v <= y1 + 1e-9; v += step) {
      var yy = Y(v);
      svg.append(svgEl('line', { x1: m.l, x2: W - m.r, y1: yy, y2: yy, class: 'grid' }));
      var t = svgEl('text', { x: m.l - 6, y: yy + 4, 'text-anchor': 'end', class: 'axis' });
      t.textContent = step < 1 ? v.toFixed(1) : String(Math.round(v));
      svg.append(t);
    }
    // x 軸日期：頭、尾（寬度夠再加中間）
    var xLabels = [[first, 'start'], [pts[pts.length - 1].date, 'end']];
    if (W >= 300 && span >= 4) {
      var mid = dateStr(new Date(parseDate(first).getTime() + Math.round(span / 2) * 86400000));
      xLabels.push([mid, 'middle']);
    }
    xLabels.forEach(function (xl) {
      var t = svgEl('text', { x: X(xl[0]), y: H - 6, 'text-anchor': xl[1], class: 'axis' });
      t.textContent = shortDate(xl[0]);
      svg.append(t);
    });
    // 目標線
    if (showGoal) {
      svg.append(svgEl('line', { x1: m.l, x2: W - m.r, y1: Y(goal), y2: Y(goal), class: 'goal-line' }));
      var gt = svgEl('text', { x: W - m.r, y: Y(goal) - 5, 'text-anchor': 'end', class: 'axis' });
      gt.textContent = '目標 ' + fmtKg(goal);
      svg.append(gt);
    }
    // 曲線
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + X(p.date).toFixed(1) + ' ' + Y(p.kg).toFixed(1); }).join(' ');
    svg.append(svgEl('path', { d: d, class: 'weight-line' }));
    if (pts.length <= 45) pts.forEach(function (p) { svg.append(svgEl('circle', { cx: X(p.date), cy: Y(p.kg), r: 4, class: 'weight-dot' })); });

    // 選取標示（十字線 + 放大的點）
    var cross = svgEl('line', { y1: m.t, y2: H - m.b, class: 'crosshair' });
    var focus = svgEl('circle', { r: 6, class: 'weight-focus' });
    svg.append(cross, focus);
    function mark(ds) {
      var p = pts.find(function (q) { return q.date === ds; }) || pts[pts.length - 1];
      cross.setAttribute('x1', X(p.date)); cross.setAttribute('x2', X(p.date));
      focus.setAttribute('cx', X(p.date)); focus.setAttribute('cy', Y(p.kg));
    }
    mark(weightPick);

    // 手指按住左右滑動可以看每一天
    var hit = svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: 'transparent' });
    function pick(e) {
      var r = svg.getBoundingClientRect();
      var px = (e.clientX - r.left) * (W / r.width);
      var best = pts[0], bd = Infinity;
      pts.forEach(function (p) { var dd = Math.abs(X(p.date) - px); if (dd < bd) { bd = dd; best = p; } });
      if (best.date !== weightPick) { mark(best.date); onPick(best.date); }
    }
    hit.addEventListener('pointerdown', pick);
    hit.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || e.buttons) pick(e); });
    svg.append(hit);
    box.append(svg);
  }

  function weightList(list) {
    function row(x, i) {
      var prev = list[i + 1];
      return h('div', { class: 'weight-row' },
        h('span', { class: 'grow' }, (x.date.slice(0, 4) === today().slice(0, 4) ? '' : x.date.slice(0, 4) + '/') + shortDate(x.date) + '（' + WEEKDAYS[parseDate(x.date).getDay()] + '）'),
        prev ? h('span', { class: 'muted small' }, fmtDiff(x.kg - prev.kg)) : null,
        h('b', null, fmtKg(x.kg) + ' kg'),
        h('button', {
          type: 'button', class: 'icon-btn', 'aria-label': '刪除 ' + x.date + ' 的體重',
          onclick: function () {
            confirmAsk('刪除這筆體重？', fmtDate(x.date) + '  ' + fmtKg(x.kg) + ' kg').then(function (ok) {
              if (!ok) return;
              data.weights = data.weights.filter(function (y) { return y !== x; });
              if (weightPick === x.date) weightPick = null;
              save();
              renderWeight();
            });
          }
        }, '✕'));
    }
    var recent = list.slice(0, 14).map(row);
    var rest = list.slice(14).map(function (x, i) { return row(x, i + 14); });
    return h('div', { class: 'card' },
      recent,
      rest.length ? h('details', null, h('summary', { class: 'muted small' }, '顯示較早的 ' + rest.length + ' 筆'), rest) : null);
  }
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (weightRedraw && currentTab === 'weight') weightRedraw(); }, 150);
  });

  // ---------- 今日：每日習慣 + 今天的待辦 + 短期目標 ----------
  var editingHabitId = null;   // 正在編輯的習慣 id，'new' 表示新增
  var goalsOpen = false;

  function weekdayOf(ds) { return parseDate(ds).getDay(); }
  function habitStart(x) { return x.createdAt ? dateStr(new Date(x.createdAt)) : '0000-00-00'; }
  function scheduledOn(x, ds) { return x.days.indexOf(weekdayOf(ds)) >= 0 && habitStart(x) <= ds; }
  function habitDone(x, ds) { return (data.habitLog[ds] || []).indexOf(x.id) >= 0; }
  function habitsFor(ds) { return data.habits.filter(function (x) { return scheduledOn(x, ds); }); }
  function habitProgress(ds) {
    var list = habitsFor(ds);
    return { done: list.filter(function (x) { return habitDone(x, ds); }).length, total: list.length };
  }
  // 連續天數：只看排定要做的日子，今天還沒做不算斷
  function habitStreak(x) {
    var d = new Date(), n = 0, first = true;
    for (var i = 0; i < 400; i++) {
      var ds = dateStr(d);
      if (ds < habitStart(x)) break;
      if (x.days.indexOf(d.getDay()) >= 0) {
        if (habitDone(x, ds)) n++;
        else if (!first) break;
        first = false;
      }
      d.setDate(d.getDate() - 1);
    }
    return n;
  }
  function toggleHabit(x) {
    var ds = today();
    var before = habitProgress(ds);
    var log = data.habitLog[ds] || (data.habitLog[ds] = []);
    var i = log.indexOf(x.id);
    if (i >= 0) log.splice(i, 1); else log.push(x.id);
    if (!log.length) delete data.habitLog[ds];
    if (navigator.vibrate) navigator.vibrate(i >= 0 ? 5 : 15);
    save();
    var after = habitProgress(ds);
    if (after.total && after.done === after.total && before.done < before.total) {
      confetti();
      toast('🎉 今天的習慣全部完成，打卡牆亮綠燈了！');
    }
    renderToday();
  }

  function progressRing(done, total) {
    var r = 26, c = 2 * Math.PI * r;
    var pct = total ? done / total : 0;
    var svg = svgEl('svg', { width: 68, height: 68, viewBox: '0 0 64 64', class: 'ring', role: 'img', 'aria-label': '今天完成 ' + done + ' / ' + total });
    svg.append(svgEl('circle', { cx: 32, cy: 32, r: r, class: 'ring-bg' }));
    svg.append(svgEl('circle', { cx: 32, cy: 32, r: r, class: 'ring-fg', 'stroke-dasharray': c.toFixed(1), 'stroke-dashoffset': (c * (1 - pct)).toFixed(1), transform: 'rotate(-90 32 32)' }));
    var t = svgEl('text', { x: 32, y: 37, 'text-anchor': 'middle', class: 'ring-text' });
    t.textContent = done + '/' + total;
    svg.append(t);
    return svg;
  }

  function habitRow(x, ds, active) {
    var colors = HABIT_COLORS[x.color];
    var done = habitDone(x, ds);
    var dots = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date(); d.setDate(d.getDate() - i);
      var dd = dateStr(d);
      var cls = !scheduledOn(x, dd) ? 'off' : habitDone(x, dd) ? 'on' : '';
      dots.push(h('i', { class: cls + (i === 0 ? ' now' : ''), title: dd }));
    }
    var streak = habitStreak(x);
    return h('div', { class: 'habit' + (done ? ' done' : '') + (active ? '' : ' rest') },
      h('button', { type: 'button', class: 'habit-main', 'aria-label': '編輯「' + x.name + '」', onclick: function () { editingHabitId = x.id; renderToday(); window.scrollTo(0, 0); } },
        h('span', { class: 'habit-icon', style: 'background:' + colors[0] + ';color:' + colors[1] }, x.icon),
        h('span', { class: 'habit-body' },
          h('span', { class: 'habit-name' }, x.name),
          h('span', { class: 'habit-meta' },
            h('span', { class: 'dots', 'aria-hidden': 'true' }, dots),
            active ? (streak ? h('span', { class: 'small muted' }, '連續 ' + streak + ' 天') : null) : h('span', { class: 'small muted' }, '今天休息')))),
      active ? h('button', {
        type: 'button', class: 'habit-check', 'aria-pressed': done ? 'true' : 'false', 'aria-label': (done ? '取消完成：' : '完成：') + x.name,
        onclick: function () { toggleHabit(x); }
      }, done ? '✓' : '') : null);
  }

  function habitEditor() {
    var isNew = editingHabitId === 'new';
    var x = isNew ? { name: '', icon: '✅', color: 'green', days: [0, 1, 2, 3, 4, 5, 6] } : data.habits.find(function (y) { return y.id === editingHabitId; });
    if (!x) { editingHabitId = null; return null; }
    var draft = { name: x.name, icon: x.icon, color: x.color, days: x.days.slice() };
    var nameInput = h('input', { class: 'input', placeholder: '例如：喝 2000cc 水', value: draft.name, enterkeyhint: 'done', 'aria-label': '習慣名稱' });
    var iconRow = h('div', { class: 'pick-row' });
    var colorRow = h('div', { class: 'pick-row' });
    var dayRow = h('div', { class: 'day-row' });
    function paint() {
      iconRow.replaceChildren.apply(iconRow, HABIT_ICONS.map(function (ic) {
        return h('button', { type: 'button', class: 'pick' + (draft.icon === ic ? ' on' : ''), 'aria-label': '圖示 ' + ic, onclick: function () { draft.icon = ic; paint(); } }, ic);
      }));
      colorRow.replaceChildren.apply(colorRow, Object.keys(HABIT_COLORS).map(function (k) {
        return h('button', { type: 'button', class: 'swatch' + (draft.color === k ? ' on' : ''), style: 'background:' + HABIT_COLORS[k][0] + ';color:' + HABIT_COLORS[k][1], 'aria-label': '顏色 ' + k, onclick: function () { draft.color = k; paint(); } }, draft.color === k ? '✓' : '');
      }));
      dayRow.replaceChildren.apply(dayRow, WEEKDAYS.map(function (w, i) {
        var on = draft.days.indexOf(i) >= 0;
        return h('button', {
          type: 'button', class: 'day' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', 'aria-label': '星期' + w,
          onclick: function () {
            if (on && draft.days.length === 1) { toast('至少要選一天'); return; }
            draft.days = on ? draft.days.filter(function (d) { return d !== i; }) : draft.days.concat(i).sort();
            paint();
          }
        }, w);
      }));
    }
    paint();
    function submit() {
      var name = nameInput.value.trim();
      if (!name) { toast('請輸入習慣名稱'); nameInput.focus(); return; }
      if (isNew) data.habits.push({ id: uid(), name: name, icon: draft.icon, color: draft.color, days: draft.days, createdAt: Date.now() });
      else { x.name = name; x.icon = draft.icon; x.color = draft.color; x.days = draft.days; }
      editingHabitId = null;
      save();
      renderToday();
    }
    onEnter(nameInput, submit);
    function move(delta) {
      var i = data.habits.indexOf(x), j = i + delta;
      if (j < 0 || j >= data.habits.length) return;
      data.habits.splice(i, 1);
      data.habits.splice(j, 0, x);
      save();
      renderToday();
    }
    return h('div', { class: 'card stack habit-editor' },
      h('strong', null, isNew ? '新增習慣' : '編輯習慣'),
      nameInput,
      h('div', { class: 'small muted' }, '圖示'), iconRow,
      h('div', { class: 'small muted' }, '顏色'), colorRow,
      h('div', { class: 'small muted' }, '哪幾天要做（沒選的日子不算、也不會斷連續）'), dayRow,
      h('div', { class: 'row gap' },
        h('button', { type: 'button', class: 'btn primary grow', onclick: submit }, isNew ? '新增' : '儲存'),
        h('button', { type: 'button', class: 'btn', onclick: function () { editingHabitId = null; renderToday(); } }, '取消')),
      isNew ? null : h('div', { class: 'row gap' },
        h('button', { type: 'button', class: 'btn small grow', onclick: function () { move(-1); } }, '↑ 上移'),
        h('button', { type: 'button', class: 'btn small grow', onclick: function () { move(1); } }, '↓ 下移'),
        h('button', {
          type: 'button', class: 'btn small grow danger-text',
          onclick: function () {
            confirmAsk('刪除「' + x.name + '」？', '過去的完成紀錄也會一起刪除，無法復原。').then(function (ok) {
              if (!ok) return;
              data.habits = data.habits.filter(function (y) { return y !== x; });
              Object.keys(data.habitLog).forEach(function (k) {
                data.habitLog[k] = data.habitLog[k].filter(function (id) { return id !== x.id; });
                if (!data.habitLog[k].length) delete data.habitLog[k];
              });
              editingHabitId = null;
              save();
              renderToday();
            });
          }
        }, '刪除')));
  }

  function todoRow(t, isOld) {
    return h('div', { class: 'todo' + (t.done ? ' done' : '') },
      isOld ? null : h('input', {
        type: 'checkbox', class: 'check', checked: t.done, 'aria-label': '完成：' + t.text,
        onchange: function (e) { t.done = e.target.checked; t.doneAt = t.done ? Date.now() : null; save(); renderToday(); }
      }),
      h('span', { class: 'todo-text' }, t.text),
      isOld ? h('button', { type: 'button', class: 'btn small', onclick: function () { t.date = today(); save(); renderToday(); } }, '搬到今天') : null,
      h('button', {
        type: 'button', class: 'icon-btn', 'aria-label': '刪除：' + t.text,
        onclick: function () { data.todos = data.todos.filter(function (y) { return y !== t; }); save(); renderToday(); }
      }, '✕'));
  }

  function renderToday() {
    var root = $('pane-goals');
    root.replaceChildren();
    var ds = today();
    var active = data.habits.filter(function (x) { return scheduledOn(x, ds); });
    var resting = data.habits.filter(function (x) { return !scheduledOn(x, ds); });
    var prog = habitProgress(ds);
    var msg = !prog.total ? '今天沒有排定的習慣，好好休息'
      : prog.done === prog.total ? '全部完成，今天亮綠燈了 🎉'
      : '再完成 ' + (prog.total - prog.done) + ' 項，今天就亮綠燈';

    // 今天的待辦
    var todoInput = h('input', { class: 'input grow', placeholder: '只有今天要做的事，例如：買雞胸肉', enterkeyhint: 'done', 'aria-label': '新增今天的待辦' });
    function addTodo() {
      var text = todoInput.value.trim();
      if (!text) { todoInput.focus(); return; }
      data.todos.push({ id: uid(), text: text, date: ds, done: false, doneAt: null, createdAt: Date.now() });
      save();
      renderToday();
      var again = document.querySelector('#pane-goals .todo-add input');
      if (again) again.focus();
    }
    onEnter(todoInput, addTodo);
    var todayTodos = data.todos.filter(function (t) { return t.date === ds; }).sort(function (a, b) { return Number(a.done) - Number(b.done) || a.createdAt - b.createdAt; });
    var leftovers = data.todos.filter(function (t) { return t.date < ds && !t.done; }).sort(function (a, b) { return a.date.localeCompare(b.date); });

    var goalsActive = data.goals.filter(function (g) { return !g.done; }).length;
    var goals = h('details', { class: 'card goals-fold', open: goalsOpen || editingGoalId ? true : null, ontoggle: function (e) { goalsOpen = e.target.open; } },
      h('summary', null, '🎯 短期目標 · ' + goalsActive + ' 個進行中'),
      goalsSection());

    append(root, [
      habitEditor(),
      h('div', { class: 'card today-card' },
        progressRing(prog.done, prog.total),
        h('div', { class: 'grow' },
          h('strong', { class: 'today-title' }, '今天'),
          h('p', { class: 'small muted' }, msg))),
      h('div', { class: 'row between section-row' },
        h('h2', { class: 'section-title' }, '每日習慣'),
        h('button', { type: 'button', class: 'btn small', onclick: function () { editingHabitId = 'new'; renderToday(); window.scrollTo(0, 0); } }, '＋ 新增習慣')),
      data.habits.length
        ? h('div', { class: 'habit-list' }, active.map(function (x) { return habitRow(x, ds, true); }), resting.map(function (x) { return habitRow(x, ds, false); }))
        : h('p', { class: 'empty' }, '新增一個每天想做到的習慣吧，例如看書、運動、早睡。'),
      h('p', { class: 'small muted hint' }, '點右邊的圓圈打勾；點習慣名稱可以修改、調整順序或設定哪幾天做。'),
      h('h2', { class: 'section-title' }, '今天的待辦'),
      h('div', { class: 'card stack' },
        h('div', { class: 'row gap todo-add' }, todoInput, h('button', { type: 'button', class: 'btn primary', 'aria-label': '新增待辦', onclick: addTodo }, '＋')),
        todayTodos.length ? h('div', null, todayTodos.map(function (t) { return todoRow(t, false); })) : h('p', { class: 'small muted' }, '只有今天要做的雜事放這裡，不會變成每天的習慣。'),
        leftovers.length ? h('div', { class: 'leftovers' },
          h('div', { class: 'row between' },
            h('span', { class: 'small' }, '之前沒做完 · ' + leftovers.length),
            h('button', { type: 'button', class: 'btn small', onclick: function () { leftovers.forEach(function (t) { t.date = ds; }); save(); renderToday(); } }, '全部搬到今天')),
          leftovers.map(function (t) { return todoRow(t, true); })) : null),
      goals
    ]);
    if (currentTab === 'goals') {
      syncLayer('goals', Boolean(editingHabitId || editingGoalId), function () {
        editingHabitId = null;
        editingGoalId = null;
        renderToday();
      });
    }
  }

  // ---------- 目標 ----------
  var editingGoalId = null;
  function byDue(a, b) { return (a.due || '9999').localeCompare(b.due || '9999') || a.createdAt - b.createdAt; }
  function daysLeft(due) {
    var now = new Date();
    return Math.round((parseDate(due) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  }
  function dueBadge(g) {
    if (!g.due) return null;
    if (g.done) return h('span', { class: 'badge muted-badge' }, g.due);
    var n = daysLeft(g.due);
    var text = n > 0 ? '剩 ' + n + ' 天' : n === 0 ? '今天截止' : '過期 ' + (-n) + ' 天';
    return h('span', { class: 'badge' + (n < 0 ? ' warn' : ''), title: '截止 ' + g.due }, text);
  }

  function goalsSection() {
    var root = h('div', { class: 'stack' });
    var editing = data.goals.find(function (g) { return g.id === editingGoalId; });
    var textInput = h('input', { class: 'input', placeholder: '短期目標，例如：一個月內臥推 80kg', enterkeyhint: 'done', value: editing ? editing.text : '' });
    var dueInput = h('input', { class: 'input grow', type: 'date', 'aria-label': '截止日', value: editing ? editing.due : '' });
    function submit() {
      var text = textInput.value.trim();
      if (!text) { textInput.focus(); return; }
      if (editing) { editing.text = text; editing.due = dueInput.value; }
      else data.goals.push({ id: uid(), text: text, due: dueInput.value, done: false, doneAt: null, createdAt: Date.now() });
      editingGoalId = null;
      save();
      renderToday();
    }
    onEnter(textInput, submit);

    var active = data.goals.filter(function (g) { return !g.done; }).sort(byDue);
    var done = data.goals.filter(function (g) { return g.done; }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); });

    append(root, [
      h('div', { class: 'card stack' },
        textInput,
        h('div', { class: 'row gap' }, h('span', { class: 'muted small' }, '截止日'), dueInput),
        h('div', { class: 'row gap' },
          h('button', { type: 'button', class: 'btn primary grow', onclick: submit }, editing ? '儲存修改' : '新增目標'),
          editing ? h('button', { type: 'button', class: 'btn', onclick: function () { editingGoalId = null; renderToday(); } }, '取消') : null)),
      active.length || done.length ? h('h2', { class: 'section-title' }, '進行中 · ' + active.length) : null,
      active.length ? h('div', { class: 'stack' }, active.map(goalRow)) : (done.length ? h('p', { class: 'empty' }, '目標都完成了，再設定下一個吧！') : emptyArt('images/empty-goals.webp', '設定幾個這陣子想達成的目標吧。')),
      done.length ? h('details', { class: 'done-list' }, h('summary', null, '已完成 · ' + done.length), h('div', { class: 'stack' }, done.map(goalRow))) : null
    ]);
    return root;
  }
  function goalRow(g) {
    return h('div', { class: 'item' + (g.done ? ' done' : '') },
      h('input', {
        type: 'checkbox', class: 'check', checked: g.done, 'aria-label': '完成：' + g.text,
        onchange: function (e) {
          g.done = e.target.checked;
          g.doneAt = g.done ? Date.now() : null;
          save();
          if (g.done) toast('🎉 達成目標！');
          renderToday();
        }
      }),
      h('button', { type: 'button', class: 'item-text', title: '點一下編輯', onclick: function () { editingGoalId = g.id; goalsOpen = true; renderToday(); } }, g.text),
      dueBadge(g),
      h('button', {
        type: 'button', class: 'icon-btn', 'aria-label': '刪除目標：' + g.text,
        onclick: function () {
          confirmAsk('刪除這個目標？', g.text).then(function (ok) {
            if (!ok) return;
            data.goals = data.goals.filter(function (x) { return x !== g; });
            if (editingGoalId === g.id) editingGoalId = null;
            save();
            renderToday();
          });
        }
      }, '✕'));
  }

  // ---------- 日記 ----------
  var editingEntryId = null;
  var journalQuery = '';
  function sortedJournal() {
    return data.journal.slice().sort(function (a, b) { return b.date.localeCompare(a.date) || b.createdAt - a.createdAt; });
  }

  function renderJournal() {
    var root = $('pane-journal');
    root.replaceChildren();
    var entry = data.journal.find(function (e) { return e.id === editingEntryId; });
    var dateInput = h('input', { class: 'input', type: 'date', 'aria-label': '日期', value: entry ? entry.date : today() });
    var body = h('textarea', {
      class: 'input journal-input', rows: 7, placeholder: '今天過得如何？想記下什麼？',
      value: entry ? entry.text : (localStorage.getItem(DRAFT_KEY) || ''),
      oninput: function (e) { if (!entry) localStorage.setItem(DRAFT_KEY, e.target.value); }
    });
    function submit() {
      var text = body.value.trim();
      if (!text) { body.focus(); return; }
      if (entry) {
        entry.text = text;
        entry.date = dateInput.value || today();
        entry.updatedAt = Date.now();
      } else {
        data.journal.push({ id: uid(), date: dateInput.value || today(), text: text, createdAt: Date.now(), updatedAt: Date.now() });
        localStorage.removeItem(DRAFT_KEY);
      }
      editingEntryId = null;
      save();
      toast('日記已儲存');
      renderJournal();
    }

    var list = h('div', { class: 'stack' });
    function renderList() {
      var q = journalQuery.trim().toLowerCase();
      var items = sortedJournal().filter(function (e) { return !q || e.text.toLowerCase().indexOf(q) >= 0 || e.date.indexOf(q) >= 0; });
      list.replaceChildren();
      if (items.length) items.forEach(function (e, i) { list.append(entryCard(e, i)); });
      else list.append(q ? h('p', { class: 'empty' }, '找不到符合的日記。') : emptyArt('images/empty-journal.webp', '還沒有日記，寫下第一篇吧。'));
    }
    var search = h('input', {
      class: 'input', type: 'search', placeholder: '搜尋日記內容或日期…', value: journalQuery,
      oninput: function (e) { journalQuery = e.target.value; renderList(); }
    });
    renderList();

    append(root, [
      h('div', { class: 'card stack' },
        h('div', { class: 'row between gap' }, dateInput, entry ? h('span', { class: 'badge' }, '編輯中') : null),
        body,
        h('div', { class: 'row gap' },
          h('button', { type: 'button', class: 'btn primary grow', onclick: submit }, entry ? '儲存修改' : '儲存日記'),
          entry ? h('button', { type: 'button', class: 'btn', onclick: function () { editingEntryId = null; renderJournal(); } }, '取消') : null)),
      h('h2', { class: 'section-title' }, '日記 · ' + data.journal.length + ' 篇'),
      data.journal.length ? search : null,
      list
    ]);
    if (currentTab === 'journal') {
      syncLayer('journal', Boolean(entry), function () { editingEntryId = null; renderJournal(); });
    }
  }
  function entryCard(e, i) {
    return h('div', { class: 'card' + (i >= CV_FROM ? ' cv' : '') },
      h('div', { class: 'row between' },
        h('strong', null, fmtDate(e.date)),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'link', onclick: function () { shareText(fmtDate(e.date) + ' 日記', journalText(e)); } }, '分享'),
          h('button', { type: 'button', class: 'link', onclick: function () { editingEntryId = e.id; renderJournal(); window.scrollTo(0, 0); } }, '編輯'),
          h('button', {
            type: 'button', class: 'link danger-text',
            onclick: function () {
              var preview = e.text.length > 60 ? e.text.slice(0, 60) + '…' : e.text;
              confirmAsk('刪除 ' + fmtDate(e.date) + ' 的日記？', preview).then(function (ok) {
                if (!ok) return;
                data.journal = data.journal.filter(function (x) { return x !== e; });
                if (editingEntryId === e.id) editingEntryId = null;
                save();
                renderJournal();
              });
            }
          }, '刪除'))),
      h('p', { class: 'journal-body' }, e.text));
  }

  // ---------- 打卡：月曆 + 年度打卡牆 ----------
  // 每天的亮度：0 沒打卡、1 淺綠（有打卡）、2 綠（有訓練 / 全力）
  // 自動判斷：有用 App → 1，有訓練 → 2；手動點過的日子以手動為準
  var calYear = new Date().getFullYear();
  var calMonth = new Date().getMonth();
  var wallYear = new Date().getFullYear();
  var selectedDay = today();
  var justLit = '';
  var LEVEL_NAMES = ['沒打卡', '淺綠燈', '綠燈'];
  var MIN_DATE = '2026-01-01';   // 打卡牆最早只到 2026 年
  // 成長階段：累計點亮天數達到門檻就長大
  var GROW = [
    { at: 1, name: '發芽', img: 'images/grow-1.webp' },
    { at: 7, name: '幼苗', img: 'images/grow-2.webp' },
    { at: 30, name: '小樹', img: 'images/grow-3.webp' },
    { at: 100, name: '大樹', img: 'images/grow-4.webp' }
  ];

  function tsDate(ts) { return ts ? dateStr(new Date(ts)) : ''; }
  function dayActivity(ds) {
    return {
      workouts: data.workouts.filter(function (w) { return w.date === ds && w.exercises.length; }).length,
      journal: data.journal.filter(function (e) { return e.date === ds; }).length,
      weight: (data.weights.find(function (x) { return x.date === ds; }) || {}).kg,
      habits: habitProgress(ds),
      goalsAdded: data.goals.filter(function (g) { return tsDate(g.createdAt) === ds; }).length,
      goalsDone: data.goals.filter(function (g) { return g.done && tsDate(g.doneAt) === ds; }).length
    };
  }
  function makeLevelFn() {
    var used = new Set(data.activeDays);
    var trained = new Set();
    data.workouts.forEach(function (w) { if (w.exercises.length) trained.add(w.date); });
    data.journal.forEach(function (e) { used.add(e.date); });
    data.weights.forEach(function (x) { used.add(x.date); });
    data.todos.forEach(function (t) { if (t.done && t.doneAt) used.add(tsDate(t.doneAt)); });
    Object.keys(data.habitLog).forEach(function (ds) {
      if (!data.habitLog[ds].length) return;
      used.add(ds);
      var p = habitProgress(ds);
      if (p.total && p.done >= p.total) trained.add(ds);
    });
    data.goals.forEach(function (g) { if (g.createdAt) used.add(tsDate(g.createdAt)); if (g.doneAt) used.add(tsDate(g.doneAt)); });
    return function (ds) {
      if (Object.prototype.hasOwnProperty.call(data.checkins, ds)) return data.checkins[ds];
      return trained.has(ds) ? 2 : used.has(ds) ? 1 : 0;
    };
  }
  // 開始使用的那天：所有紀錄裡最早的日期（最早不早於 2026-01-01）
  function startDate() {
    var first = today();
    function consider(ds) { if (ds && /^\d{4}-\d{2}-\d{2}$/.test(ds) && ds < first) first = ds; }
    data.activeDays.forEach(consider);
    data.workouts.forEach(function (w) { if (w.exercises.length) consider(w.date); });
    data.journal.forEach(function (e) { consider(e.date); });
    data.weights.forEach(function (x) { consider(x.date); });
    data.goals.forEach(function (g) { consider(tsDate(g.createdAt)); });
    Object.keys(data.checkins).forEach(function (k) { if (data.checkins[k]) consider(k); });
    Object.keys(data.habitLog).forEach(consider);
    data.todos.forEach(function (t) { if (t.done) consider(tsDate(t.doneAt)); });
    return first < MIN_DATE ? MIN_DATE : first;
  }
  function litTotal(level) {
    var n = 0, end = today();
    for (var d = parseDate(startDate()); dateStr(d) <= end; d.setDate(d.getDate() + 1)) if (level(dateStr(d))) n++;
    return n;
  }
  function growStage(n) {
    var idx = -1;
    GROW.forEach(function (g, i) { if (n >= g.at) idx = i; });
    return idx;
  }
  function streak(level) {
    var d = new Date();
    if (!level(dateStr(d))) d.setDate(d.getDate() - 1); // 今天還沒打卡不算斷
    var n = 0;
    while (level(dateStr(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function toggleDay(ds, level) {
    var before = growStage(litTotal(level));
    var next = (level(ds) + 1) % 3;
    data.checkins[ds] = next;
    var after = growStage(litTotal(makeLevelFn()));
    if (after > before) {
      confetti();
      toast('🎉 長成「' + GROW[after].name + '」了！');
    }
    selectedDay = ds;
    justLit = next ? ds : '';
    if (navigator.vibrate) navigator.vibrate(next ? 15 : 5);
    save();
    renderData();
  }
  function cellClass(base, ds, lv, todayStr, start) {
    if (start && ds < start) return base + ' pre';
    return base + ' lv' + lv + (ds === todayStr ? ' today' : '') + (ds === selectedDay ? ' selected' : '') + (ds === justLit ? ' pop' : '');
  }

  function calendarCard(level) {
    var todayStr = today();
    var start = startDate();
    var daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    var offset = new Date(calYear, calMonth, 1).getDay();
    var monthCount = 0;
    var cells = [];
    WEEKDAYS.forEach(function (w) { cells.push(h('span', { class: 'cal-head' }, w)); });
    for (var i = 0; i < offset; i++) cells.push(h('span'));
    for (var d = 1; d <= daysInMonth; d++) {
      var ds = calYear + '-' + pad(calMonth + 1) + '-' + pad(d);
      var lv = ds < start ? 0 : level(ds);
      if (lv) monthCount++;
      cells.push(h('button', {
        type: 'button', class: cellClass('cal-day', ds, lv, todayStr, start), disabled: ds > todayStr || ds < start,
        'aria-label': ds + ' ' + LEVEL_NAMES[lv],
        onclick: (function (day) { return function () { toggleDay(day, level); }; })(ds)
      }, String(d)));
    }
    function shiftMonth(delta) {
      var t = new Date(calYear, calMonth + delta, 1);
      calYear = t.getFullYear();
      calMonth = t.getMonth();
      justLit = '';
      renderData();
    }
    var isCurrentMonth = calYear === new Date().getFullYear() && calMonth === new Date().getMonth();
    var isFirstMonth = calYear + '-' + pad(calMonth + 1) <= start.slice(0, 7);

    var act = dayActivity(selectedDay);
    var parts = [LEVEL_NAMES[level(selectedDay)]];
    if (act.workouts) parts.push('訓練 ' + act.workouts + ' 次');
    if (act.journal) parts.push('日記 ' + act.journal + ' 篇');
    if (act.weight) parts.push('體重 ' + act.weight + ' kg');
    if (act.habits.done) parts.push('習慣 ' + act.habits.done + '/' + act.habits.total);
    if (act.goalsAdded) parts.push('新增目標 ' + act.goalsAdded + ' 個');
    if (act.goalsDone) parts.push('完成目標 ' + act.goalsDone + ' 個');

    return h('div', { class: 'card cal' },
      h('div', { class: 'row between' },
        h('strong', null, '我的打卡月曆'),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'icon-btn cal-nav', 'aria-label': '上個月', disabled: isFirstMonth, onclick: function () { shiftMonth(-1); } }, '‹'),
          h('span', { class: 'cal-title' }, calYear + ' 年 ' + (calMonth + 1) + ' 月'),
          h('button', { type: 'button', class: 'icon-btn cal-nav', 'aria-label': '下個月', disabled: isCurrentMonth, onclick: function () { shiftMonth(1); } }, '›'))),
      h('p', { class: 'muted small' }, '點一下亮燈：淺綠 → 綠 → 關'),
      h('div', { class: 'cal-grid' }, cells),
      h('div', { class: 'row between cal-foot' },
        h('span', null, '本月 ', h('b', null, String(monthCount)), ' 天'),
        h('span', null, '連續 ', h('b', null, String(streak(level))), ' 天 🔥')),
      h('p', { class: 'muted small cal-detail' }, selectedDay.slice(5).replace('-', '/') + '：' + parts.join(' · ')));
  }

  function growCard(level) {
    var n = litTotal(level);
    var idx = growStage(n);
    var nextG = GROW[idx + 1];
    var cur = idx >= 0 ? GROW[idx] : null;
    return h('div', { class: 'grow-card' },
      h('img', { src: (cur || GROW[0]).img, alt: cur ? cur.name : '還沒發芽', class: 'grow-img' + (cur ? '' : ' faded'), width: 64, height: 81 }),
      h('div', { class: 'grow' },
        h('div', null, h('strong', null, cur ? cur.name : '種子'), h('span', { class: 'muted small' }, ' · 累計點亮 ' + n + ' 天')),
        h('div', { class: 'grow-steps' }, GROW.map(function (g, i) {
          return h('span', { class: 'grow-step' + (i <= idx ? ' on' : '') }, g.at + ' 天');
        })),
        h('p', { class: 'muted small' }, nextG
          ? '再點亮 ' + (nextG.at - n) + ' 天就會長成「' + nextG.name + '」'
          : '已經長成大樹了，繼續保持！🌳')));
  }

  function wallCard(level) {
    var todayStr = today();
    var start = startDate();
    var startYear = Number(start.slice(0, 4));
    if (wallYear < startYear) wallYear = startYear;
    // 開始那年從開始的那個月 1 號畫起，之前的月份不畫
    var firstMonth = wallYear === startYear ? Number(start.slice(5, 7)) - 1 : 0;
    var total = Math.round((new Date(wallYear + 1, 0, 1) - new Date(wallYear, firstMonth, 1)) / 864e5);
    var lit = 0, green = 0, passed = 0;
    var cells = [];
    for (var i = 0; i < total; i++) {
      var ds = dateStr(new Date(wallYear, firstMonth, 1 + i));
      var counted = ds >= start && ds <= todayStr;   // 開始使用後、今天以前
      var lv = ds < start ? 0 : level(ds);
      if (counted) { passed++; if (lv) lit++; if (lv === 2) green++; }
      var isMonthStart = ds.slice(8) === '01';
      cells.push(h('button', {
        type: 'button', class: cellClass('wall-cell', ds, lv, todayStr, start) + (isMonthStart ? ' month-start' : ''),
        disabled: ds > todayStr || ds < start, title: ds + ' ' + LEVEL_NAMES[lv], 'aria-label': ds + ' ' + LEVEL_NAMES[lv],
        onclick: (function (day) { return function () { toggleDay(day, level); }; })(ds)
      }));
    }
    var pct = passed ? Math.round(lit / passed * 100) : 0;
    var thisYear = new Date().getFullYear();
    return h('div', { class: 'card wall' },
      h('div', { class: 'row between' },
        h('strong', null, '年度打卡牆'),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'icon-btn cal-nav', 'aria-label': '上一年', disabled: wallYear <= startYear, onclick: function () { wallYear--; justLit = ''; renderData(); } }, '‹'),
          h('span', { class: 'cal-title' }, wallYear + ' 年'),
          h('button', { type: 'button', class: 'icon-btn cal-nav', 'aria-label': '下一年', disabled: wallYear >= thisYear, onclick: function () { wallYear++; justLit = ''; renderData(); } }, '›'))),
      h('div', { class: 'wall-progress' }, h('div', { class: 'wall-bar', style: 'width:' + pct + '%' })),
      h('div', { class: 'row between small muted' },
        h('span', null, '已點亮 ', h('b', { class: 'wall-num' }, String(lit)), ' / ' + passed + ' 天'),
        h('span', null, pct + '%')),
      h('div', { class: 'wall-grid' }, cells),
      h('div', { class: 'row gap wrap legend' },
        start.slice(0, 4) === String(wallYear) && start.slice(8) !== '01' ? h('span', { class: 'row gap-xs' }, h('i', { class: 'wall-cell pre' }), '開始前') : null,
        h('span', { class: 'row gap-xs' }, h('i', { class: 'wall-cell lv0' }), '沒打卡'),
        h('span', { class: 'row gap-xs' }, h('i', { class: 'wall-cell lv1' }), '淺綠：有打卡'),
        h('span', { class: 'row gap-xs' }, h('i', { class: 'wall-cell lv2' }), '綠：有訓練 / 全力')),
      h('p', { class: 'muted small' }, (wallYear === startYear ? '從 ' + shortDate(start) + ' 開始的 ' : (wallYear === thisYear ? '今年的 ' : wallYear + ' 年的 ')) +
        passed + ' 天裡，點亮了 ' + lit + ' 天，其中 ' + green + ' 天是綠燈。'));
  }

  // ---------- 彩帶 ----------
  function confetti() {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var c = h('canvas', { class: 'confetti', 'aria-hidden': 'true' });
    document.body.append(c);
    var dpr = window.devicePixelRatio || 1, W = innerWidth, H = innerHeight;
    c.width = W * dpr; c.height = H * dpr;
    var ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    var colors = ['#48725d', '#8fbf9c', '#f2b43c', '#c9e2cf', '#e8956b'];
    var ps = [];
    for (var i = 0; i < 90; i++) {
      ps.push({
        x: W / 2 + (Math.random() - 0.5) * 60, y: H * 0.35,
        vx: (Math.random() - 0.5) * 9, vy: -Math.random() * 9 - 4,
        r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
        w: 6 + Math.random() * 5, h: 3 + Math.random() * 4, color: colors[i % colors.length]
      });
    }
    var t0 = performance.now();
    (function frame(t) {
      var life = (t - t0) / 1600;
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, life - 0.6) / 0.4);
      ps.forEach(function (p) {
        p.vy += 0.25; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (life < 1) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }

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
    return data.workouts.length + data.goals.length + data.journal.length + data.weights.length + data.todos.length + Object.keys(data.habitLog).length > 0;
  }
  function lastBackupAt() { return Number(localStorage.getItem(BACKUP_KEY)) || 0; }
  function daysSince(ts) { return Math.floor((Date.now() - ts) / 86400000); }
  function backupDue() {
    if (!hasAnyData()) return false;
    var last = lastBackupAt();
    return !last || daysSince(last) >= BACKUP_REMIND_DAYS || (dataSizeKB() > DATA_WARN_KB && daysSince(last) >= 1);
  }
  function updateBackupDot() {
    var b = document.querySelector('.tabbar button[data-tab="data"]');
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
      h('option', { value: 'journal' }, '只有日記'));
    var fileInput = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', hidden: true, onchange: function (e) { restoreBackup(e.target); } });
    function stat(n, label) { return h('div', { class: 'stat' }, h('b', null, String(n)), h('span', { class: 'muted small' }, label)); }
    var canShareFile = Boolean(backupShareFile()) && isTouch();

    var level = makeLevelFn();
    updateBackupDot();
    append(root, [
      backupBanner(),
      installCard(),
      calendarCard(level),
      h('div', { class: 'card' }, growCard(level)),
      wallCard(level),
      h('div', { class: 'card stat-grid' },
        stat(data.workouts.length, '次訓練'),
        stat(data.habits.length, '個每日習慣'),
        stat(data.journal.length, '篇日記')),
      h('h2', { class: 'section-title' }, '分享到筆記'),
      h('div', { class: 'card stack' },
        h('p', { class: 'muted small' }, '手機上會開啟分享選單，選 Samsung Notes 即可；電腦上會複製到剪貼簿。單次訓練和日記也能各自分享。'),
        scope,
        h('div', { class: 'row gap' },
          h('button', { type: 'button', class: 'btn primary grow', onclick: function () { shareText('Find Your Life', buildText(scope.value)); } }, '分享 / 複製'))),
      h('h2', { class: 'section-title' }, '備份與還原'),
      h('div', { class: 'card stack' },
        h('p', { class: 'muted small' }, canShareFile
          ? '資料只存在這台裝置的瀏覽器裡。按「備份到雲端」後選 Google 雲端硬碟或 Samsung Cloud，換手機時就能還原。'
          : '資料只存在這台裝置的瀏覽器裡，換手機或清除瀏覽器資料前請先備份。'),
        h('p', { class: 'small backup-status' }, backupStatusText()),
        h('p', { class: 'muted small' }, persistText()),
        h('p', { class: 'muted small' + (dataSizeKB() > DATA_WARN_KB ? ' danger-text' : '') }, sizeText()),
        h('div', { class: 'row gap wrap' },
          canShareFile ? h('button', { type: 'button', class: 'btn primary grow', onclick: shareBackup }, '備份到雲端') : null,
          h('button', { type: 'button', class: 'btn', onclick: downloadBackup }, canShareFile ? '下載檔案' : '下載備份'),
          h('button', { type: 'button', class: 'btn', onclick: function () { fileInput.click(); } }, '從備份還原')),
        fileInput)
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
        incoming.goals.length + ' 個目標', incoming.habits.length + ' 個習慣', incoming.todos.length + ' 個待辦'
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
    ['workouts', 'goals', 'journal', 'habits', 'todos'].forEach(function (k) {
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
    data.habitsInit = true;
    data.activeDays = Array.from(new Set(data.activeDays.concat(incoming.activeDays)));
    Object.assign(data.checkins, incoming.checkins);
    return added;
  }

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
  var TAB_ORDER = ['workout', 'weight', 'goals', 'journal', 'data'];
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
    var tab = panes[p.tab] ? p.tab : null;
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
    if (p.act === 'log' && tab === 'weight') focusLater('#pane-weight .kg-field input');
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
        goalsOpen = true;
        save();
        switchTab('goals');
        toast('已新增目標，可以點它設定截止日');
      }
    });
  }

  // ---------- 新版本：提示更新，更新後說明新功能 ----------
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
    if (panes[r.tab]) currentTab = r.tab;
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

  // ---------- 分頁 ----------
  var panes = { workout: renderWorkout, weight: renderWeight, goals: renderToday, journal: renderJournal, data: renderData };
  var currentTab = localStorage.getItem(TAB_KEY);
  if (!panes[currentTab]) currentTab = 'workout';
  var renderedDay = today();

  function renderHeader() {
    $('today-label').textContent = new Date().toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' }) + ' · Find Your Life';
  }
  var TAB_TITLES = { workout: '訓練', weight: '體重', goals: '今日', journal: '日記', data: '總覽' };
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
}());
