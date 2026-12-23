// Find Your Life：「冥想」分頁：好幾個冥想，各自記完成幾次；可以連動一個每日習慣。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 冥想 ----------
// data.meditations：[{ id, name, createdAt }]，順序就是「第幾個」
// data.meditationLog：[{ id, medId, date, createdAt, ticked }]，一筆 = 完成一次；只能記今天
// data.meditationHabit：連動的習慣 id；'' = 不連動；null = 還沒選，自動找冥想習慣
var editingMedId = null;
var MED_LOG_PAGE = 10;
var medLogShown = MED_LOG_PAGE;

function medCount(id) { return data.meditationLog.filter(function (x) { return x.medId === id; }).length; }
function medLogOn(ds) { return data.meditationLog.filter(function (x) { return x.date === ds; }); }
// 連續幾天有冥想；今天還沒做不算斷
function medStreak() {
  var days = new Set(data.meditationLog.map(function (x) { return x.date; }));
  var d = new Date(), n = 0;
  if (!days.has(dateStr(d))) d.setDate(d.getDate() - 1);
  while (days.has(dateStr(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function linkedHabit() {
  if (data.meditationHabit === '') return null;
  if (data.meditationHabit) return data.habits.find(function (x) { return x.id === data.meditationHabit; }) || null;
  return data.habits.find(function (x) { return x.name.indexOf('冥想') >= 0; }) || null;
}

function completeMeditation(m) {
  var ds = today();
  var entry = { id: uid(), medId: m.id, date: ds, createdAt: Date.now(), ticked: false };
  data.meditationLog.push(entry);
  var hb = linkedHabit();
  var before = habitProgress(ds);
  if (hb && scheduledOn(hb, ds) && !habitDone(hb, ds)) {
    (data.habitLog[ds] || (data.habitLog[ds] = [])).push(hb.id);
    entry.ticked = true;        // 刪掉這筆時才知道要不要把習慣也取消
  }
  if (navigator.vibrate) navigator.vibrate(15);
  save();
  toast('第 ' + (data.meditations.indexOf(m) + 1) + ' 個完成，第 ' + medCount(m.id) + ' 次' + (entry.ticked ? '，習慣也打勾了' : ''));
  celebrateHabits(before, ds);
  renderMeditation();
}
function removeMeditationEntry(x) {
  if (x.ticked) {
    var other = data.meditationLog.find(function (y) { return y !== x && y.date === x.date; });
    if (other) other.ticked = true;
    else if (data.habitLog[x.date]) {
      var hb = linkedHabit();
      if (hb) data.habitLog[x.date] = data.habitLog[x.date].filter(function (id) { return id !== hb.id; });
      if (!data.habitLog[x.date].length) delete data.habitLog[x.date];
    }
  }
  data.meditationLog = data.meditationLog.filter(function (y) { return y !== x; });
  save();
  renderMeditation();
}

function meditationEditor(m) {
  var nameInput = h('input', { class: 'input', value: m.name, maxLength: 60, enterkeyhint: 'done', 'aria-label': '冥想名稱' });
  function close() { editingMedId = null; renderMeditation(); }
  function submit() {
    var name = nameInput.value.trim();
    if (!name) { toast('請輸入名稱'); nameInput.focus(); return; }
    m.name = name;
    save();
    close();
  }
  onEnter(nameInput, submit);
  function move(delta) {
    var i = data.meditations.indexOf(m), j = i + delta;
    if (j < 0 || j >= data.meditations.length) return;
    data.meditations.splice(i, 1);
    data.meditations.splice(j, 0, m);
    save();
    renderMeditation();
  }
  return h('div', { class: 'card stack' },
    h('strong', null, '編輯第 ' + (data.meditations.indexOf(m) + 1) + ' 個冥想'),
    nameInput,
    h('div', { class: 'row gap' },
      h('button', { type: 'button', class: 'btn primary grow', onclick: submit }, '儲存'),
      h('button', { type: 'button', class: 'btn', onclick: close }, '取消')),
    h('div', { class: 'row gap' },
      h('button', { type: 'button', class: 'btn small grow', onclick: function () { move(-1); } }, '↑ 上移'),
      h('button', { type: 'button', class: 'btn small grow', onclick: function () { move(1); } }, '↓ 下移'),
      h('button', {
        type: 'button', class: 'btn small grow danger-text',
        onclick: function () {
          var n = medCount(m.id);
          confirmAsk('刪除「' + m.name + '」？', n ? '它的 ' + n + ' 次完成紀錄也會一起刪除，無法復原。' : '還沒有完成紀錄。').then(function (ok) {
            if (!ok) return;
            data.meditations = data.meditations.filter(function (y) { return y !== m; });
            data.meditationLog = data.meditationLog.filter(function (y) { return y.medId !== m.id; });
            save();
            close();
          });
        }
      }, '刪除')));
}

function meditationRow(m, i) {
  var n = medCount(m.id);
  var doneToday = data.meditationLog.some(function (x) { return x.medId === m.id && x.date === today(); });
  return h('div', { class: 'med-row' },
    h('button', { type: 'button', class: 'med-main', 'aria-label': '編輯第 ' + (i + 1) + ' 個「' + m.name + '」', onclick: function () { editingMedId = m.id; renderMeditation(); window.scrollTo(0, 0); } },
      h('span', { class: 'med-no', 'aria-hidden': 'true' }, String(i + 1)),
      h('span', { class: 'med-body' },
        h('span', { class: 'med-name' }, m.name),
        h('span', { class: 'small muted' }, n ? '完成 ' + n + ' 次' + (doneToday ? ' · 今天做過' : '') : '還沒做過'))),
    h('button', { type: 'button', class: 'btn' + (doneToday ? ' active' : ''), 'aria-label': '完成一次：' + m.name, onclick: function () { completeMeditation(m); } }, '完成'));
}

function renderMeditation() {
  var root = $('pane-meditation');
  root.replaceChildren();
  var editing = data.meditations.find(function (m) { return m.id === editingMedId; });
  if (!editing) editingMedId = null;

  var nameInput = h('input', { class: 'input grow', maxLength: 60, placeholder: '第 ' + (data.meditations.length + 1) + ' 個冥想的名稱', enterkeyhint: 'done', 'aria-label': '新增冥想' });
  function add() {
    // 沒填名稱就用編號，方便照課程順序一個一個加
    var name = nameInput.value.trim() || '冥想 ' + (data.meditations.length + 1);
    data.meditations.push({ id: uid(), name: name, createdAt: Date.now() });
    save();
    renderMeditation();
    var again = document.querySelector('#pane-meditation .med-add input');
    if (again) again.focus();
  }
  onEnter(nameInput, add);

  // 每筆紀錄是「那個冥想的第幾次」，照時間先後數
  var seen = {};
  var log = data.meditationLog.slice().sort(function (a, b) { return a.createdAt - b.createdAt; }).map(function (x) {
    seen[x.medId] = (seen[x.medId] || 0) + 1;
    var idx = data.meditations.findIndex(function (m) { return m.id === x.medId; });
    return { entry: x, no: idx + 1, name: idx >= 0 ? data.meditations[idx].name : '（已刪除）', nth: seen[x.medId] };
  }).reverse();

  var hb = linkedHabit();
  var link = h('select', { class: 'input', 'aria-label': '完成後自動打勾的習慣', onchange: function (e) { data.meditationHabit = e.target.value; save(); renderMeditation(); } },
    h('option', { value: '' }, '不連動'),
    data.habits.map(function (x) { return h('option', { value: x.id }, x.icon + ' ' + x.name); }));
  link.value = hb ? hb.id : '';

  append(root, [
    editing ? meditationEditor(editing) : null,
    h('div', { class: 'card sand med-hero' },
      h('div', { class: 'grow' },
        h('p', { class: 'small muted' }, '累計完成'),
        h('p', { class: 'hero-num' }, data.meditationLog.length + ' 次')),
      h('p', { class: 'small muted med-sub' }, '今天 ' + medLogOn(today()).length + ' 次', h('br'), '連續 ' + medStreak() + ' 天')),
    h('h2', { class: 'section-title' }, '我的冥想'),
    h('div', { class: 'card stack' },
      data.meditations.length
        ? h('div', null, data.meditations.map(meditationRow))
        : h('p', { class: 'small muted' }, '先加入第一個冥想，例如「呼吸練習」。名稱留空會自動編號。'),
      h('div', { class: 'row gap med-add' }, nameInput, h('button', { type: 'button', class: 'btn primary', 'aria-label': '新增冥想', onclick: add }, '＋'))),
    log.length ? h('h2', { class: 'section-title' }, '完成紀錄 · ' + log.length + ' 次') : null,
    log.length ? h('div', { class: 'card' },
      log.slice(0, medLogShown).map(function (r) {
        return h('div', { class: 'med-log' },
          h('span', { class: 'small muted med-date' }, shortDate(r.entry.date)),
          h('span', { class: 'grow' }, '第 ' + r.no + ' 個 ' + r.name),
          h('span', { class: 'small muted' }, '第 ' + r.nth + ' 次'),
          h('button', {
            type: 'button', class: 'icon-btn', 'aria-label': '刪除 ' + shortDate(r.entry.date) + ' ' + r.name + ' 第 ' + r.nth + ' 次',
            onclick: function () {
              confirmAsk('刪除這筆紀錄？', fmtDate(r.entry.date) + ' ' + r.name + '，第 ' + r.nth + ' 次').then(function (ok) { if (ok) removeMeditationEntry(r.entry); });
            }
          }, '✕'));
      }),
      log.length > medLogShown ? h('button', { type: 'button', class: 'btn block', onclick: function () { medLogShown += 30; renderMeditation(); } }, '看更多') : null) : null,
    h('h2', { class: 'section-title' }, '完成後自動打勾的習慣'),
    link
  ]);
  if (currentTab === 'meditation') {
    syncLayer('meditation', Boolean(editing), function () { editingMedId = null; renderMeditation(); });
  }
}
