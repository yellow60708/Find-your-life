// Find Your Life：把紀錄整理成純文字（分享到筆記、Samsung Notes）。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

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
  if (all || scope === 'meditation') {
    parts.push('', '【冥想】共 ' + data.meditationLog.length + ' 次');
    parts.push(data.meditations.length ? data.meditations.map(function (m, i) {
      return '第 ' + (i + 1) + ' 個 ' + m.name + '：' + medCount(m.id) + ' 次';
    }).join('\n') : '（無）');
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
