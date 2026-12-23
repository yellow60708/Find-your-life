// Find Your Life：「訓練」分頁：組間休息計時和訓練紀錄、編輯畫面。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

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
    h('div', { class: 'card sand hero' },
      h('div', { class: 'hero-art' },
        h('div', null,
          h('p', { class: 'muted small' }, '本週訓練'),
          h('p', { class: 'hero-num' }, thisWeek + ' 次'),
          list.length ? h('p', { class: 'small' }, '上次 ' + shortDate(list[0].date)) : null)),
      h('div', { class: 'row gap wrap' },
        h('button', { type: 'button', class: 'btn primary', onclick: function () { startWorkout(null); } }, '＋ 開始新訓練'),
        list.length ? h('button', { type: 'button', class: 'btn', onclick: function () { startWorkout(list[0]); } }, '照上次練') : null)),
    h('h2', { class: 'section-title' }, '訓練紀錄'),
    list.length
      ? monthGroups(list, workoutCard)
      : h('p', { class: 'empty' }, '還沒有訓練紀錄，開始第一次吧！')
  );
}

// 前幾筆在第一個畫面內，不加 content-visibility（會拖慢首次顯示）；後面的才延後排版
var CV_FROM = 3;
function workoutCard(w, i) {
  var v = volume(w);
  var summary = w.exercises.map(function (e) { return (e.name || '未命名') + ' ' + e.sets.length + '組'; }).join(' · ');
  return h('button', {
    type: 'button', class: 'log-row' + (i >= CV_FROM ? ' cv' : ''), 'aria-label': workoutTitle(w) + '，' + (summary || '沒有動作') + (v ? '，' + v + ' 公斤' : ''),
    onclick: function () { editingWorkoutId = w.id; renderWorkout(); window.scrollTo(0, 0); }
  },
    dayMark(w.date),
    h('span', { class: 'log-body' },
      h('span', { class: 'log-title' }, w.title.trim() || '訓練'),
      h('span', { class: 'muted small' }, summary || '（沒有動作）')),
    v ? h('span', { class: 'badge' }, v + ' kg') : null);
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
      type: 'button', class: 'seg-btn' + (sec === restSeconds ? ' active' : ''),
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
    h('div', { class: 'card sand rest-row' },
      h('span', { class: 'muted small' }, '休息計時（勾選一組會自動開始）'),
      h('div', { class: 'seg' }, restButtons)),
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
      h('strong', { class: 'ex-name' }, ex.name || '未命名動作'),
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
