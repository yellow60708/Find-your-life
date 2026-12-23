// Find Your Life：「日記」分頁。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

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

  var list = h('div', { class: 'journal-list' });
  function renderList() {
    var q = journalQuery.trim().toLowerCase();
    var items = sortedJournal().filter(function (e) { return !q || e.text.toLowerCase().indexOf(q) >= 0 || e.date.indexOf(q) >= 0; });
    list.replaceChildren();
    if (items.length) list.append(monthGroups(items, entryRow));
    else list.append(q ? h('p', { class: 'empty' }, '找不到符合的日記。') : emptyArt('images/empty-journal.webp', '還沒有日記，寫下第一篇吧。'));
  }
  var search = h('input', {
    class: 'input', type: 'search', placeholder: '搜尋日記內容或日期…', value: journalQuery,
    oninput: function (e) { journalQuery = e.target.value; renderList(); }
  });
  renderList();

  append(root, [
    h('div', { class: 'card sand stack' },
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
function entryRow(e, i) {
  var when = '（' + fmtDate(e.date) + '）';
  return h('article', { class: 'log-row' + (i >= CV_FROM ? ' cv' : ''), 'aria-label': fmtDate(e.date) + ' 的日記' },
    dayMark(e.date),
    h('div', { class: 'log-body' },
      h('p', { class: 'journal-body' }, e.text),
      h('div', { class: 'row log-actions' },
        h('button', { type: 'button', class: 'link', 'aria-label': '分享' + when, onclick: function () { shareText(fmtDate(e.date) + ' 日記', journalText(e)); } }, '分享'),
        h('button', { type: 'button', class: 'link', 'aria-label': '編輯' + when, onclick: function () { editingEntryId = e.id; renderJournal(); window.scrollTo(0, 0); } }, '編輯'),
        h('button', {
          type: 'button', class: 'link danger-text', 'aria-label': '刪除' + when,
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
        }, '刪除'))));
}
