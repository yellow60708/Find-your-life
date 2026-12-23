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
    class: 'input journal-input', rows: 4, placeholder: '今天過得如何？', 'aria-label': '日記內容',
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

  var list = h('div', { class: 'journal-list flow' });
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
    h('div', { class: 'card stack form-card' },
      body,
      // 簡潔版直接記在今天；完整版和修改時才選日期
      isFull() || entry ? dateInput : null,
      h('div', { class: 'row gap' },
        h('button', { type: 'button', class: 'btn primary grow', onclick: submit }, entry ? '儲存修改' : '儲存'),
        entry ? h('button', { type: 'button', class: 'btn', onclick: function () { editingEntryId = null; renderJournal(); } }, '取消') : null)),
    data.journal.length && (isFull() || journalQuery) ? search : null,
    list
  ]);
  if (currentTab === 'journal') {
    syncLayer('journal', Boolean(entry), function () { editingEntryId = null; renderJournal(); });
  }
}
function entryRow(e, i) {
  return h('button', { type: 'button', class: 'line log top' + (i >= CV_FROM ? ' cv' : ''), onclick: function () { entryMenu(e); } },
    dayMark(e.date), h('span', { class: 'line-body journal-body' }, e.text));
}
function entryMenu(e) {
  sheet({
    title: fmtDate(e.date),
    text: e.text.length > 120 ? e.text.slice(0, 120) + '…' : e.text,
    actions: [{ value: 'edit', label: '編輯', cls: 'primary' }, { value: 'share', label: '分享' }, { value: 'del', label: '刪除', cls: 'danger' }, { value: '', label: '取消' }]
  }).then(function (v) {
    if (v === 'edit') { editingEntryId = e.id; renderJournal(); window.scrollTo(0, 0); }
    else if (v === 'share') shareText(fmtDate(e.date) + ' 日記', journalText(e));
    else if (v === 'del') confirmAsk('刪除 ' + fmtDate(e.date) + ' 的日記？', '刪除後無法復原。').then(function (ok) {
      if (!ok) return;
      data.journal = data.journal.filter(function (x) { return x !== e; });
      if (editingEntryId === e.id) editingEntryId = null;
      save();
      renderJournal();
    });
  });
}
