// Find Your Life：「今日」分頁：每日習慣、今天的待辦和短期目標。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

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
  celebrateHabits(before, ds);
  renderToday();
}
function celebrateHabits(before, ds) {
  var after = habitProgress(ds);
  if (!after.total || after.done !== after.total || before.done >= before.total) return;
  confetti();
  toast('🎉 今天的習慣全部完成，打卡牆亮綠燈了！');
}

function isShown(key) { return data.view.hide.indexOf(key) < 0; }

// 最近 7 天的打卡條，點了到總覽看月曆
function weekStrip(level) {
  var start = startDate(), todayStr = today(), names = [];
  var cells = [];
  for (var i = 6; i >= 0; i--) {
    var d = new Date(); d.setDate(d.getDate() - i);
    var ds = dateStr(d), before = ds < start, lv = before ? 0 : level(ds);
    var cls = before ? 'pre' : isFailed(ds, lv, start) ? 'fail' : 'lv' + lv;
    names.push(shortDate(ds) + ' ' + (before ? '開始前' : levelName(ds, lv, start)));
    cells.push(h('span', { class: 'wk' + (ds === todayStr ? ' now' : '') }, WEEKDAYS[d.getDay()], h('b', { class: 'wk-day ' + cls + (ds === todayStr ? ' today' : '') }, String(d.getDate()))));
  }
  return h('button', { type: 'button', class: 'card week-strip', 'aria-label': '最近 7 天：' + names.join('、') + '。看月曆', onclick: function () { switchTab('data', true); } }, cells);
}
function todayHero(prog, msg, level) {
  var n = litTotal(level), stage = GROW[growStage(n)];
  var steps = [];
  for (var i = 0; i < prog.total; i++) steps.push(h('i', { class: i < prog.done ? 'on' : '' }));
  return h('div', { class: 'card sand today-hero' },
    h('div', { class: 'grow' },
      h('p', { class: 'small muted' }, '今日進度'),
      h('p', { class: 'hero-num' }, prog.done + '/' + prog.total),
      h('p', { class: 'small' }, msg),
      steps.length ? h('div', { class: 'steps', 'aria-hidden': 'true' }, steps) : null),
    isShown('plant') ? h('div', { class: 'plant' },
      h('span', { class: 'plant-art' }, h('img', { src: (stage || GROW[0]).img, alt: '', width: 72, height: 91, class: stage ? '' : 'faded' })),
      h('span', { class: 'small muted' }, (stage ? stage.name : '種子') + ' · ' + n + ' 天')) : null);
}

// ---------- 顯示設定 ----------
function openViewSettings() {
  function changed() { data.view.changed = true; save(true); panes[currentTab](); }
  var modes = [['list', '清單'], ['grid', '雙欄'], ['group', '分組']];
  var body = h('div', { class: 'stack' },
    h('fieldset', { class: 'view-set' },
      h('legend', null, '習慣的排法'),
      h('div', { class: 'view-modes' }, modes.map(function (m) {
        return h('label', { class: 'view-mode' },
          h('input', { type: 'radio', name: 'habit-mode', value: m[0], checked: data.view.habits === m[0], onchange: function () { data.view.habits = m[0]; changed(); } }),
          h('span', null, m[1]));
      })),
      h('p', { class: 'small muted' }, '分組會把待完成的放前面、已完成的收到下面。')),
    ['今日', '總覽'].map(function (page) {
      return h('fieldset', { class: 'view-set' },
        h('legend', null, page + '頁要顯示的'),
        Object.keys(VIEW_SECTIONS).filter(function (k) { return VIEW_SECTIONS[k][0] === page; }).map(function (k) {
          return h('label', { class: 'view-row' },
            h('span', { class: 'grow' }, VIEW_SECTIONS[k][1]),
            h('input', {
              type: 'checkbox', class: 'check', checked: isShown(k),
              onchange: function (e) {
                data.view.hide = data.view.hide.filter(function (x) { return x !== k; });
                if (!e.target.checked) data.view.hide.push(k);
                changed();
              }
            }));
        }));
    }),
    h('p', { class: 'small muted' }, '隱藏只是不顯示，紀錄不會刪除。'));
  return sheet({ title: '顯示設定', body: body, actions: [{ value: 'ok', label: '完成', cls: 'primary' }] });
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
          isShown('dots') ? h('span', { class: 'dots', 'aria-hidden': 'true' }, dots) : null,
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

// 三種排法：清單（位置固定）、雙欄、分組（待完成在前）
function habitLists(active, resting, ds) {
  function rows(list, on) { return list.map(function (x) { return habitRow(x, ds, on); }); }
  if (data.view.habits !== 'group') {
    return h('div', { class: data.view.habits === 'grid' ? 'habit-grid' : 'card habit-list' }, rows(active, true), rows(resting, false));
  }
  var todo = active.filter(function (x) { return !habitDone(x, ds); });
  var done = active.filter(function (x) { return habitDone(x, ds); });
  function group(name, list, on) {
    return list.length ? [h('h3', { class: 'group-title' }, name + ' · ' + list.length), h('div', { class: 'card habit-list' }, rows(list, on))] : null;
  }
  return h('div', { class: 'habit-groups' }, group('待完成', todo, true), group('已完成', done, true), group('今天休息', resting, false));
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

  var level = makeLevelFn();
  append(root, [
    habitEditor(),
    isShown('week') ? weekStrip(level) : null,
    todayHero(prog, msg, level),
    h('div', { class: 'row between section-row' },
      h('h2', { class: 'section-title' }, '每日習慣'),
      h('button', { type: 'button', class: 'btn small', onclick: function () { editingHabitId = 'new'; renderToday(); window.scrollTo(0, 0); } }, '＋ 新增習慣')),
    data.habits.length
      ? habitLists(active, resting, ds)
      : h('p', { class: 'empty' }, '新增一個每天想做到的習慣吧，例如看書、運動、早睡。'),
    h('p', { class: 'small muted hint' }, '點名稱可以修改或調整順序。'),
    isShown('todos') ? h('h2', { class: 'section-title' }, '今天的待辦') : null,
    isShown('todos') ? h('div', { class: 'card stack' },
      h('div', { class: 'row gap todo-add' }, todoInput, h('button', { type: 'button', class: 'btn primary', 'aria-label': '新增待辦', onclick: addTodo }, '＋')),
      todayTodos.length ? h('div', null, todayTodos.map(function (t) { return todoRow(t, false); })) : h('p', { class: 'small muted' }, '只有今天要做的雜事放這裡，不會變成每天的習慣。'),
      leftovers.length ? h('div', { class: 'leftovers' },
        h('div', { class: 'row between' },
          h('span', { class: 'small' }, '之前沒做完 · ' + leftovers.length),
          h('button', { type: 'button', class: 'btn small', onclick: function () { leftovers.forEach(function (t) { t.date = ds; }); save(); renderToday(); } }, '全部搬到今天')),
        leftovers.map(function (t) { return todoRow(t, true); })) : null) : null,
    isShown('goals') ? goals : null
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
