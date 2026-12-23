// Find Your Life：「今日」分頁：每日習慣、今天的待辦和短期目標。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 今日：每日習慣 + 今天的待辦 + 短期目標 ----------
var editingHabitId = null;   // 正在編輯的習慣 id，'new' 表示新增
var addingTodo = false;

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
  celebrateHabits(before, ds);
  renderToday();
}
function celebrateHabits(before, ds) {
  var after = habitProgress(ds);
  if (!after.total || after.done !== after.total || before.done >= before.total) return;
  confetti();
  toast('🎉 今天的習慣全部完成，打卡牆亮綠燈了！');
}

// 最近 7 天的打卡（完整版），點了到總覽看月曆
function weekStrip(level) {
  var start = startDate(), todayStr = today(), names = [], cells = [];
  for (var i = 6; i >= 0; i--) {
    var d = new Date(); d.setDate(d.getDate() - i);
    var ds = dateStr(d), before = ds < start, lv = before ? 0 : level(ds);
    names.push(shortDate(ds) + ' ' + (before ? '開始前' : levelName(ds, lv, start)));
    cells.push(h('span', { class: 'wk' }, WEEKDAYS[d.getDay()],
      h('b', { class: 'dot ' + (before ? 'pre' : isFailed(ds, lv, start) ? 'fail' : 'lv' + lv) + (ds === todayStr ? ' today' : '') }, String(d.getDate()))));
  }
  return h('button', { type: 'button', class: 'week-strip', 'aria-label': '最近 7 天：' + names.join('、') + '。看月曆', onclick: function () { switchTab('data', true); } }, cells);
}
function progressText(prog) {
  return !prog.total ? '今天沒有排定習慣' : prog.done === prog.total ? '今天全部完成' : '完成 ' + prog.done + ' / ' + prog.total;
}
function plantImg(stage, w, tall) {
  return h('img', { src: (stage || GROW[0]).img, alt: '', width: w, height: tall, class: 'plant-img' + (stage ? '' : ' faded') });
}
// 簡潔版：植物放在進度圓環裡
function plantRing(prog, level) {
  var stage = GROW[growStage(litTotal(level))];
  var c = 2 * Math.PI * 69, pct = prog.total ? prog.done / prog.total : 0;
  var svg = svgEl('svg', { viewBox: '0 0 152 152', 'aria-hidden': 'true' });
  svg.append(svgEl('circle', { cx: 76, cy: 76, r: 69, class: 'ring-bg' }));
  if (pct) svg.append(svgEl('circle', { cx: 76, cy: 76, r: 69, class: 'ring-fg', 'stroke-dasharray': (c * pct).toFixed(1) + ' ' + c.toFixed(1), transform: 'rotate(-90 76 76)' }));
  return h('div', { class: 'focus' }, h('div', { class: 'ring' }, svg, plantImg(stage, 74, 94)), h('p', { class: 'pill' }, progressText(prog)));
}
// 完整版：上面有 7 天打卡，進度改成一條，省下高度
function progressCard(prog, level) {
  var n = litTotal(level), stage = GROW[growStage(n)];
  return h('div', { class: 'card inline' }, plantImg(stage, 46, 58),
    h('div', { class: 'grow' },
      h('p', null, progressText(prog)),
      h('div', { class: 'bar' }, h('i', { style: 'width:' + (prog.total ? Math.round(prog.done / prog.total * 100) : 0) + '%' })),
      h('p', { class: 'small muted' }, (stage ? stage.name : '種子') + '，已點亮 ' + n + ' 天')));
}

function habitRow(x, ds, active) {
  var colors = HABIT_COLORS[x.color];
  var done = active && habitDone(x, ds);
  var streakDays = isFull() && active ? habitStreak(x) : 0;
  return h('div', { class: 'line' + (done ? ' done' : '') + (active ? '' : ' rest') },
    h('button', { type: 'button', class: 'line-main', 'aria-label': '編輯「' + x.name + '」', onclick: function () { editingHabitId = x.id; renderToday(); window.scrollTo(0, 0); } },
      h('span', { class: 'habit-icon', style: 'background:' + colors[0] + ';color:' + colors[1] }, x.icon),
      h('span', { class: 'line-body' },
        h('span', { class: 'line-title' }, x.name),
        !active ? h('span', { class: 'small muted' }, '今天休息') : streakDays ? h('span', { class: 'small muted' }, '連續 ' + streakDays + ' 天') : null)),
    active ? h('button', {
      type: 'button', class: 'tick-btn', 'aria-pressed': done ? 'true' : 'false', 'aria-label': (done ? '取消完成：' : '完成：') + x.name,
      onclick: function () { toggleHabit(x); }
    }, h('span', { class: 'tick' + (done ? ' on' : '') })) : null);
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
  return h('div', { class: 'card stack form-card habit-editor' },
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
  return h('div', { class: 'line' + (t.done ? ' done' : '') },
    isOld ? null : h('input', {
      type: 'checkbox', class: 'check', checked: t.done, 'aria-label': '完成：' + t.text,
      onchange: function (e) { t.done = e.target.checked; t.doneAt = t.done ? Date.now() : null; save(); renderToday(); }
    }),
    h('span', { class: 'line-body' }, h('span', { class: 'line-title' }, t.text), isOld ? h('span', { class: 'small muted' }, shortDate(t.date) + ' 沒做完') : null),
    isOld ? h('button', { type: 'button', class: 'link', onclick: function () { t.date = today(); save(); renderToday(); } }, '搬到今天') : null,
    h('button', {
      type: 'button', class: 'icon-btn', 'aria-label': '刪除：' + t.text,
      onclick: function () { data.todos = data.todos.filter(function (y) { return y !== t; }); save(); renderToday(); }
    }, '✕'));
}
function todoBlock(ds) {
  var mine = data.todos.filter(function (t) { return t.date === ds; }).sort(function (a, b) { return Number(a.done) - Number(b.done) || a.createdAt - b.createdAt; });
  var old = data.todos.filter(function (t) { return t.date < ds && !t.done; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
  function focusInput() { var el = document.querySelector('#pane-goals .todo-add input'); if (el) el.focus(); }
  function startAdd() { addingTodo = true; renderToday(); focusInput(); }
  var addLine = null;
  if (addingTodo) {
    var input = h('input', { class: 'input grow', placeholder: '今天要做的事', enterkeyhint: 'done', 'aria-label': '新增今天的待辦' });
    var submit = function () {
      var text = input.value.trim();
      if (!text) { addingTodo = false; renderToday(); return; }
      data.todos.push({ id: uid(), text: text, date: ds, done: false, doneAt: null, createdAt: Date.now() });
      save();
      renderToday();
      focusInput();      // 可以連續加好幾件，空白送出就收起來
    };
    onEnter(input, submit);
    addLine = h('div', { class: 'line todo-add' }, input, h('button', { type: 'button', class: 'btn', onclick: submit }, '加入'));
  }
  return [
    label('待辦', startAdd, '新增待辦'),
    h('div', { class: 'card' },
      mine.map(function (t) { return todoRow(t, false); }),
      old.map(function (t) { return todoRow(t, true); }),
      addLine || (mine.length || old.length ? null : h('button', { type: 'button', class: 'line empty-line', onclick: startAdd }, '加一件只有今天要做的事')))
  ];
}

function renderToday() {
  var root = $('pane-goals');
  root.replaceChildren();
  var ds = today(), level = makeLevelFn(), prog = habitProgress(ds);
  var active = data.habits.filter(function (x) { return scheduledOn(x, ds); });
  var resting = data.habits.filter(function (x) { return !scheduledOn(x, ds); });
  function newHabit() { editingHabitId = 'new'; renderToday(); window.scrollTo(0, 0); }
  append(root, [
    habitEditor(),
    isFull() ? weekStrip(level) : null,
    isFull() ? progressCard(prog, level) : plantRing(prog, level),
    label('每日習慣', newHabit, '新增習慣'),
    h('div', { class: 'card' },
      active.map(function (x) { return habitRow(x, ds, true); }),
      resting.map(function (x) { return habitRow(x, ds, false); }),
      data.habits.length ? null : h('button', { type: 'button', class: 'line empty-line', onclick: newHabit }, '新增一個每天想做到的習慣')),
    todoBlock(ds),
    isFull() ? goalsBlock() : null
  ]);
  if (currentTab === 'goals') {
    syncLayer('goals', Boolean(editingHabitId || editingGoalId || addingTodo), function () {
      editingHabitId = null;
      editingGoalId = null;
      addingTodo = false;
      renderToday();
    });
  }
}

// ---------- 目標 ----------
var editingGoalId = null;   // 正在編輯的目標 id，'new' 表示新增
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

function goalForm() {
  var isNew = editingGoalId === 'new';
  var g = isNew ? { text: '', due: '' } : data.goals.find(function (x) { return x.id === editingGoalId; });
  if (!g) { editingGoalId = null; return null; }
  var textInput = h('input', { class: 'input', placeholder: '例如：一個月內臥推 80kg', enterkeyhint: 'done', value: g.text, 'aria-label': '目標' });
  var dueInput = h('input', { class: 'input grow', type: 'date', 'aria-label': '截止日', value: g.due });
  function done() { editingGoalId = null; renderToday(); }
  function submit() {
    var text = textInput.value.trim();
    if (!text) { toast('請輸入目標'); textInput.focus(); return; }
    if (isNew) data.goals.push({ id: uid(), text: text, due: dueInput.value, done: false, doneAt: null, createdAt: Date.now() });
    else { g.text = text; g.due = dueInput.value; }
    save();
    done();
  }
  onEnter(textInput, submit);
  return h('div', { class: 'card stack form-card goal-form' },
    textInput,
    h('div', { class: 'row gap' }, h('span', { class: 'muted small' }, '截止日'), dueInput),
    h('div', { class: 'row gap' },
      h('button', { type: 'button', class: 'btn primary grow', onclick: submit }, isNew ? '新增' : '儲存'),
      h('button', { type: 'button', class: 'btn', onclick: done }, '取消'),
      isNew ? null : h('button', {
        type: 'button', class: 'btn danger',
        onclick: function () {
          confirmAsk('刪除這個目標？', g.text).then(function (ok) {
            if (!ok) return;
            data.goals = data.goals.filter(function (x) { return x !== g; });
            save();
            done();
          });
        }
      }, '刪除')));
}
function openGoalForm(id) {
  editingGoalId = id;
  renderToday();
  var el = document.querySelector('.goal-form');
  if (el) el.scrollIntoView({ block: 'center' });
}
function goalRow(g) {
  return h('div', { class: 'line' + (g.done ? ' done' : '') },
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
    h('button', { type: 'button', class: 'line-main', 'aria-label': '編輯目標：' + g.text, onclick: function () { openGoalForm(g.id); } }, h('span', { class: 'line-title' }, g.text)),
    dueBadge(g));
}
function goalsBlock() {
  var active = data.goals.filter(function (g) { return !g.done; }).sort(byDue);
  var done = data.goals.filter(function (g) { return g.done; }).sort(function (a, b) { return (b.doneAt || 0) - (a.doneAt || 0); });
  var shown = active.filter(function (g) { return g.id !== editingGoalId; });   // 正在編輯的那一個不重複顯示
  function add() { openGoalForm('new'); }
  return [
    label('短期目標', add, '新增短期目標'),
    goalForm(),
    editingGoalId && !shown.length && !done.length ? null : h('div', { class: 'card' },
      shown.map(goalRow),
      active.length ? null : h('button', { type: 'button', class: 'line empty-line', onclick: add }, done.length ? '都完成了，再設定下一個' : '設定一個這陣子想達成的目標'),
      done.length ? h('details', { class: 'fold' }, h('summary', null, h('span', { class: 'grow' }, '已完成'), h('span', { class: 'small muted' }, done.length + ' 個')), done.map(goalRow)) : null)
  ];
}
