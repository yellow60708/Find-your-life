(function () {
  'use strict';

  // ---------- 小工具 ----------
  var DATA_KEY = 'fyl_data_v2';
  var TAB_KEY = 'fyl_tab';
  var REST_KEY = 'fyl_rest_seconds';
  var DRAFT_KEY = 'fyl_journal_draft';
  var BACKUP_KEY = 'fyl_last_backup';   // 上次下載備份的時間（毫秒）
  var BACKUP_REMIND_DAYS = 14;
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

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2500);
  }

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
    catch (e) { toast('儲存失敗：瀏覽器空間可能已滿'); }
    updateBackupDot();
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
    var isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (navigator.share && isTouch) {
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
  function closeWorkout() {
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

  function workoutCard(w) {
    var v = volume(w);
    var summary = w.exercises.map(function (e) { return (e.name || '未命名') + ' ' + e.sets.length + '組'; }).join(' · ');
    return h('button', {
      type: 'button', class: 'card workout-card',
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
    nameInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addExercise(); } });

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
        h('span', { class: 'muted small' }, '自動儲存')),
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
            if (!confirm('確定刪除這次訓練？')) return;
            data.workouts = data.workouts.filter(function (x) { return x !== w; });
            save();
            editingWorkoutId = null;
            renderWorkout();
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
            if (!confirm('移除「' + ex.name + '」？')) return;
            w.exercises = w.exercises.filter(function (x) { return x !== ex; });
            save();
            rerender();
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
    kgInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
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
            if (!confirm('刪除 ' + x.date + ' 的體重紀錄？')) return;
            data.weights = data.weights.filter(function (y) { return y !== x; });
            save();
            renderWeight();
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
    nameInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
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
            if (!confirm('刪除「' + x.name + '」？過去的完成紀錄也會一起刪除。')) return;
            data.habits = data.habits.filter(function (y) { return y !== x; });
            Object.keys(data.habitLog).forEach(function (k) {
              data.habitLog[k] = data.habitLog[k].filter(function (id) { return id !== x.id; });
              if (!data.habitLog[k].length) delete data.habitLog[k];
            });
            editingHabitId = null;
            save();
            renderToday();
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
    todoInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addTodo(); } });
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
    textInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });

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
          if (!confirm('刪除「' + g.text + '」？')) return;
          data.goals = data.goals.filter(function (x) { return x !== g; });
          save();
          renderToday();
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
      if (items.length) items.forEach(function (e) { list.append(entryCard(e)); });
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
  }
  function entryCard(e) {
    return h('div', { class: 'card' },
      h('div', { class: 'row between' },
        h('strong', null, fmtDate(e.date)),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'link', onclick: function () { shareText(fmtDate(e.date) + ' 日記', journalText(e)); } }, '分享'),
          h('button', { type: 'button', class: 'link', onclick: function () { editingEntryId = e.id; renderJournal(); window.scrollTo(0, 0); } }, '編輯'),
          h('button', {
            type: 'button', class: 'link danger-text',
            onclick: function () {
              if (!confirm('刪除這篇日記？')) return;
              data.journal = data.journal.filter(function (x) { return x !== e; });
              save();
              renderJournal();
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
    return !last || daysSince(last) >= BACKUP_REMIND_DAYS;
  }
  function updateBackupDot() {
    var b = document.querySelector('.tabbar button[data-tab="data"]');
    if (b) b.classList.toggle('needs-backup', backupDue());
  }
  function backupStatusText() {
    var last = lastBackupAt();
    if (!last) return '還沒備份過';
    var d = daysSince(last);
    return '上次備份：' + (d === 0 ? '今天' : d + ' 天前') + '（' + dateStr(new Date(last)) + '）';
  }
  function persistText() {
    return {
      checking: '正在確認儲存狀態…',
      yes: '🔒 已啟用持久儲存：手機空間不足時，系統不會自動清掉你的紀錄。',
      no: '⚠️ 瀏覽器沒有同意持久儲存，空間不足時紀錄可能被清掉，請定期備份。把 App 加到主畫面通常就會同意。',
      unsupported: '⚠️ 這個瀏覽器不支援持久儲存，請定期備份。'
    }[persistState];
  }
  function backupBanner() {
    if (!backupDue()) return null;
    var last = lastBackupAt();
    return h('div', { class: 'card banner-warn' },
      h('div', { class: 'grow' },
        h('strong', null, last ? '已經 ' + daysSince(last) + ' 天沒備份了' : '還沒備份過紀錄'),
        h('p', { class: 'small' }, '紀錄只存在這支手機裡，下載一份備份存到雲端硬碟比較安心。')),
      h('button', { type: 'button', class: 'btn primary', onclick: backup }, '立即備份'));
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
    var fileInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: function (e) { restoreBackup(e.target); } });
    function stat(n, label) { return h('div', { class: 'stat' }, h('b', null, String(n)), h('span', { class: 'muted small' }, label)); }

    var level = makeLevelFn();
    updateBackupDot();
    append(root, [
      backupBanner(),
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
        h('p', { class: 'muted small' }, '資料只存在這台裝置的瀏覽器裡，換手機或清除瀏覽器資料前請先備份。'),
        h('p', { class: 'small backup-status' }, backupStatusText()),
        h('p', { class: 'muted small' }, persistText()),
        h('div', { class: 'row gap' },
          h('button', { type: 'button', class: 'btn grow', onclick: backup }, '下載備份'),
          h('button', { type: 'button', class: 'btn grow', onclick: function () { fileInput.click(); } }, '從備份還原')),
        fileInput)
    ]);
  }
  function backup() {
    var payload = { app: 'Find Your Life', version: 2, exportedAt: new Date().toISOString(), data: data };
    download('Find-Your-Life-backup_' + today() + '.json', JSON.stringify(payload, null, 2), 'application/json');
    localStorage.setItem(BACKUP_KEY, String(Date.now()));
    toast('已下載備份，記得存到雲端硬碟或 Samsung Cloud');
    if (currentTab === 'data') renderData(); else updateBackupDot();
  }
  function restoreBackup(input) {
    var file = input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var b = JSON.parse(String(reader.result || ''));
        if (!b || b.app !== 'Find Your Life' || b.version !== 2 || !b.data) throw new Error('bad format');
        var incoming = normalize(b.data);
        var added = 0;
        ['workouts', 'goals', 'journal'].forEach(function (k) {
          var map = new Map(data[k].map(function (x) { return [x.id, x]; }));
          incoming[k].forEach(function (x) { if (!map.has(x.id)) added++; map.set(x.id, x); });
          data[k] = Array.from(map.values());
        });
        var wmap = new Map(data.weights.map(function (x) { return [x.date, x]; }));
        incoming.weights.forEach(function (x) { if (!wmap.has(x.date)) added++; wmap.set(x.date, x); });
        data.weights = Array.from(wmap.values());
        if (!data.weightGoal && incoming.weightGoal) data.weightGoal = incoming.weightGoal;
        ['habits', 'todos'].forEach(function (k) {
          var m = new Map(data[k].map(function (x) { return [x.id, x]; }));
          incoming[k].forEach(function (x) { if (!m.has(x.id)) added++; m.set(x.id, x); });
          data[k] = Array.from(m.values());
        });
        Object.keys(incoming.habitLog).forEach(function (k) {
          data.habitLog[k] = Array.from(new Set((data.habitLog[k] || []).concat(incoming.habitLog[k])));
        });
        data.habitsInit = true;
        data.activeDays = Array.from(new Set(data.activeDays.concat(incoming.activeDays)));
        Object.assign(data.checkins, incoming.checkins);
        save();
        toast('還原完成，新增 ' + added + ' 筆資料');
        renderData();
      } catch (e) {
        alert('無法還原：請確認是本 App 匯出的備份檔。');
      }
      input.value = '';
    };
    reader.onerror = function () { alert('讀取檔案失敗。'); input.value = ''; };
    reader.readAsText(file, 'UTF-8');
  }

  // ---------- 分頁 ----------
  var panes = { workout: renderWorkout, weight: renderWeight, goals: renderToday, journal: renderJournal, data: renderData };
  var currentTab = localStorage.getItem(TAB_KEY);
  if (!panes[currentTab]) currentTab = 'workout';
  var renderedDay = today();

  function renderHeader() {
    $('today-label').textContent = new Date().toLocaleDateString('zh-TW', { month: 'long', day: 'numeric', weekday: 'long' }) + ' · Find Your Life';
  }
  var TAB_TITLES = { workout: '訓練', weight: '體重', goals: '今日', journal: '日記', data: '總覽' };
  function switchTab(tab) {
    currentTab = tab;
    $('page-title').textContent = TAB_TITLES[tab];
    localStorage.setItem(TAB_KEY, tab);
    Object.keys(panes).forEach(function (k) { $('pane-' + k).hidden = k !== tab; });
    document.querySelectorAll('.tabbar button').forEach(function (b) {
      b.setAttribute('aria-selected', b.dataset.tab === tab ? 'true' : 'false');
    });
    renderHeader();
    panes[tab]();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('.tabbar button').forEach(function (b) {
    b.addEventListener('click', function () { switchTab(b.dataset.tab); });
  });
  // App 長時間開著跨過午夜時，回到前景就更新日期
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    renderHeader();
    if (renderedDay !== today()) { renderedDay = today(); panes[currentTab](); }
    if (restTimer) tickRest();
  });

  switchTab(currentTab);
  updateBackupDot();
  requestPersist();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./service-worker.js').catch(function (e) { console.error('無法啟用離線快取：', e); });
    });
  }
}());
