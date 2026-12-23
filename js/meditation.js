// Find Your Life：「冥想」分頁：好幾個冥想，各自記完成幾次；可以連動一個每日習慣。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 冥想 ----------
// data.meditations：[{ id, name, createdAt }]，順序就是「第幾個」
// data.meditationLog：[{ id, medId, date, createdAt, ticked }]，一筆 = 完成一次；只能記今天
// data.meditationHabit：連動的習慣 id；'' = 不連動；null = 還沒選，自動找冥想習慣
var editingMedId = null;
var addingMed = false;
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
  return h('div', { class: 'card stack form-card' },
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
  var mine = data.meditationLog.filter(function (x) { return x.medId === m.id && x.date === today(); });
  return h('div', { class: 'line' },
    h('button', { type: 'button', class: 'line-main', 'aria-label': '編輯第 ' + (i + 1) + ' 個「' + m.name + '」', onclick: function () { editingMedId = m.id; renderMeditation(); window.scrollTo(0, 0); } },
      h('span', { class: 'med-no', 'aria-hidden': 'true' }, String(i + 1)),
      h('span', { class: 'line-body' },
        h('span', { class: 'line-title' }, m.name),
        h('span', { class: 'small muted' }, n + ' 次' + (mine.length > 1 ? '，今天 ' + mine.length + ' 次' : '')))),
    // 按錯可以馬上復原今天最後一次
    mine.length ? h('button', { type: 'button', class: 'link quiet', 'aria-label': '復原「' + m.name + '」今天最後一次', onclick: function () { removeMeditationEntry(mine[mine.length - 1]); } }, '復原') : null,
    h('button', { type: 'button', class: 'tick-btn', 'aria-label': '完成一次：' + m.name + (mine.length ? '（今天已完成 ' + mine.length + ' 次）' : ''), onclick: function () { completeMeditation(m); } },
      h('span', { class: 'tick' + (mine.length ? ' on' : '') })));
}

function renderMeditation() {
  var root = $('pane-meditation');
  root.replaceChildren();
  var editing = data.meditations.find(function (m) { return m.id === editingMedId; });
  if (!editing) editingMedId = null;
  function startAdd() {
    addingMed = true;
    renderMeditation();
    var el = document.querySelector('#pane-meditation .med-add input');
    if (el) el.focus();
  }
  var addLine = null;
  if (addingMed) {
    var input = h('input', { class: 'input grow', maxLength: 60, placeholder: '第 ' + (data.meditations.length + 1) + ' 個的名稱', enterkeyhint: 'done', 'aria-label': '新增冥想' });
    var add = function () {
      // 沒填名稱就用編號，方便照課程順序一個一個加
      data.meditations.push({ id: uid(), name: input.value.trim() || '冥想 ' + (data.meditations.length + 1), createdAt: Date.now() });
      addingMed = false;
      save();
      renderMeditation();
    };
    onEnter(input, add);
    addLine = h('div', { class: 'line med-add' }, input, h('button', { type: 'button', class: 'btn', onclick: add }, '加入'));
  }
  append(root, [
    editing ? meditationEditor(editing) : null,
    h('div', { class: 'card inline tint' },
      h('div', { class: 'grow' }, h('p', { class: 'small muted' }, '累計完成'), h('p', { class: 'num' }, data.meditationLog.length + ' 次')),
      h('p', { class: 'small muted align-end' }, '今天 ' + medLogOn(today()).length + ' 次', isFull() ? [h('br'), '連續 ' + medStreak() + ' 天'] : null)),
    label('我的冥想', startAdd, '新增冥想'),
    h('div', { class: 'card' },
      data.meditations.map(meditationRow),
      addLine || (data.meditations.length ? null : h('button', { type: 'button', class: 'line empty-line', onclick: startAdd }, '加入第一個冥想，例如呼吸練習'))),
    isFull() ? meditationLogBlock() : null,
    isFull() ? meditationLink() : null
  ]);
  if (currentTab === 'meditation') {
    syncLayer('meditation', Boolean(editing || addingMed), function () { editingMedId = null; addingMed = false; renderMeditation(); });
  }
}
function meditationLogBlock() {
  // 每筆紀錄是「那個冥想的第幾次」，照時間先後數
  var seen = {};
  var log = data.meditationLog.slice().sort(function (a, b) { return a.createdAt - b.createdAt; }).map(function (x) {
    seen[x.medId] = (seen[x.medId] || 0) + 1;
    var idx = data.meditations.findIndex(function (m) { return m.id === x.medId; });
    return { date: x.date, entry: x, name: idx >= 0 ? '第 ' + (idx + 1) + ' 個 ' + data.meditations[idx].name : '（已刪除）', nth: seen[x.medId] };
  }).reverse();
  if (!log.length) return null;
  return h('div', { class: 'flow' },
    monthGroups(log.slice(0, medLogShown), function (r) {
      return h('div', { class: 'line log' },
        dayMark(r.date),
        h('span', { class: 'line-body' }, h('span', null, r.name), h('span', { class: 'small muted' }, '第 ' + r.nth + ' 次')),
        h('button', {
          type: 'button', class: 'icon-btn', 'aria-label': '刪除 ' + shortDate(r.date) + ' ' + r.name + ' 第 ' + r.nth + ' 次',
          onclick: function () {
            confirmAsk('刪除這筆紀錄？', fmtDate(r.date) + ' ' + r.name + '，第 ' + r.nth + ' 次').then(function (ok) { if (ok) removeMeditationEntry(r.entry); });
          }
        }, '✕'));
    }),
    log.length > medLogShown ? h('button', { type: 'button', class: 'btn', onclick: function () { medLogShown += 30; renderMeditation(); } }, '看更多') : null);
}
function meditationLink() {
  var hb = linkedHabit();
  var link = h('select', { class: 'input', 'aria-label': '完成後自動打勾的習慣', onchange: function (e) { data.meditationHabit = e.target.value; persist(); renderMeditation(); } },
    h('option', { value: '' }, '不連動'),
    data.habits.map(function (x) { return h('option', { value: x.id }, x.icon + ' ' + x.name); }));
  link.value = hb ? hb.id : '';
  return [label('完成後自動打勾的習慣'), link];
}
