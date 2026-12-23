// Find Your Life：打卡：月曆、成長卡、年度打卡牆，以及點亮時的彩帶。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 打卡：月曆 + 年度打卡牆 ----------
// 每天的亮度：0 沒打卡、1 淺綠（有打卡）、2 綠（有訓練 / 全力）
// 自動判斷：有用 App → 1，有訓練 → 2；手動點過的日子以手動為準
// 只有今天可以打卡。過了今天還是 0 就算「失敗」，不能補（失敗是算出來的，不另外存）
var calYear = new Date().getFullYear();
var calMonth = new Date().getMonth();
var wallYear = new Date().getFullYear();
var selectedDay = today();
var justLit = '';
var LEVEL_NAMES = ['還沒打卡', '淺綠燈', '綠燈'];
var NO_BACKFILL_FROM = '2026-12-22';   // 從這天起，事後補寫的紀錄不會點亮過去的日子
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
    meditations: medLogOn(ds).length,
    goalsAdded: data.goals.filter(function (g) { return tsDate(g.createdAt) === ds; }).length,
    goalsDone: data.goals.filter(function (g) { return g.done && tsDate(g.doneAt) === ds; }).length
  };
}
// 這筆紀錄能不能點亮它的日期：要在當天寫的才算。
// 規則上線前就寫好的舊紀錄照舊，已經亮的日子才不會突然變成失敗。
function countsFor(x) {
  if (!x.createdAt) return true;
  var made = tsDate(x.createdAt);
  return x.date < NO_BACKFILL_FROM ? made < NO_BACKFILL_FROM : made === x.date;
}
// start 可以傳入算好的 startDate()，畫很多格時不用每格重算
function isFailed(ds, lv, start) { return !lv && ds < today() && ds >= (start || startDate()); }
function levelName(ds, lv, start) { return isFailed(ds, lv, start) ? '失敗' : LEVEL_NAMES[lv]; }
function makeLevelFn() {
  var used = new Set(data.activeDays);
  var trained = new Set();
  data.workouts.forEach(function (w) { if (w.exercises.length && countsFor(w)) trained.add(w.date); });
  data.journal.forEach(function (e) { if (countsFor(e)) used.add(e.date); });
  data.weights.forEach(function (x) { if (countsFor(x)) used.add(x.date); });
  data.todos.forEach(function (t) { if (t.done && t.doneAt) used.add(tsDate(t.doneAt)); });
  data.meditationLog.forEach(function (x) { used.add(x.date); });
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
  data.workouts.forEach(function (w) { if (w.exercises.length && countsFor(w)) consider(w.date); });
  data.journal.forEach(function (e) { if (countsFor(e)) consider(e.date); });
  data.weights.forEach(function (x) { if (countsFor(x)) consider(x.date); });
  data.goals.forEach(function (g) { consider(tsDate(g.createdAt)); });
  Object.keys(data.checkins).forEach(function (k) { if (data.checkins[k]) consider(k); });
  Object.keys(data.habitLog).forEach(consider);
  data.meditationLog.forEach(function (x) { consider(x.date); });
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
  // 過去的日子只能看，不能補打卡（畫面放過午夜才點也會擋下來）
  if (ds !== today()) {
    selectedDay = ds;
    justLit = '';
    toast(shortDate(ds) + ' ' + levelName(ds, level(ds)) + (level(ds) ? '，過去的日子不能修改' : '，不能補打卡'));
    renderData();
    return;
  }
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
  save(true);
  renderData();
}
function cellClass(base, ds, lv, todayStr, start) {
  if (start && ds < start) return base + ' pre';
  return base + (!lv && ds < todayStr ? ' fail' : ' lv' + lv) + (ds === todayStr ? ' today' : '') + (ds === selectedDay ? ' selected' : '') + (ds === justLit ? ' pop' : '');
}

function calendarCard(level) {
  var todayStr = today();
  var start = startDate();
  var daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  var offset = new Date(calYear, calMonth, 1).getDay();
  var monthCount = 0, monthFail = 0;
  var cells = [];
  WEEKDAYS.forEach(function (w) { cells.push(h('span', { class: 'cal-head' }, w)); });
  for (var i = 0; i < offset; i++) cells.push(h('span'));
  for (var d = 1; d <= daysInMonth; d++) {
    var ds = calYear + '-' + pad(calMonth + 1) + '-' + pad(d);
    var lv = ds < start ? 0 : level(ds);
    if (lv) monthCount++;
    else if (ds >= start && ds < todayStr) monthFail++;
    cells.push(h('button', {
      type: 'button', class: cellClass('cal-day', ds, lv, todayStr, start), disabled: ds > todayStr || ds < start,
      'aria-label': ds + ' ' + levelName(ds, lv, start),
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
  var parts = [levelName(selectedDay, level(selectedDay))];
  if (act.workouts) parts.push('訓練 ' + act.workouts + ' 次');
  if (act.journal) parts.push('日記 ' + act.journal + ' 篇');
  if (act.weight) parts.push('體重 ' + act.weight + ' kg');
  if (act.habits.done) parts.push('習慣 ' + act.habits.done + '/' + act.habits.total);
  if (act.meditations) parts.push('冥想 ' + act.meditations + ' 次');
  if (act.goalsAdded) parts.push('新增目標 ' + act.goalsAdded + ' 個');
  if (act.goalsDone) parts.push('完成目標 ' + act.goalsDone + ' 個');

  return h('div', { class: 'card cal' },
    h('div', { class: 'row between' },
      h('strong', null, '我的打卡月曆'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'icon-btn cal-nav', 'aria-label': '上個月', disabled: isFirstMonth, onclick: function () { shiftMonth(-1); } }, '‹'),
        h('span', { class: 'cal-title' }, calYear + ' 年 ' + (calMonth + 1) + ' 月'),
        h('button', { type: 'button', class: 'icon-btn cal-nav', 'aria-label': '下個月', disabled: isCurrentMonth, onclick: function () { shiftMonth(1); } }, '›'))),
    h('p', { class: 'muted small' }, level(todayStr)
      ? '點今天可以換燈：淺綠 → 綠 → 關。過去的日子不能補打卡。'
      : '今天還沒打卡！過了今天就算失敗，不能補。'),
    h('div', { class: 'cal-grid' }, cells),
    h('div', { class: 'row between cal-foot' },
      h('span', null, '本月 ', h('b', null, String(monthCount)), ' 天'),
      h('span', null, '失敗 ', h('b', { class: monthFail ? 'fail-num' : '' }, String(monthFail)), ' 天'),
      h('span', null, '連續 ', h('b', null, String(streak(level))), ' 天 🔥')),
    h('p', { class: 'muted small cal-detail' }, selectedDay.slice(5).replace('-', '/') + '：' + parts.join(' · ')));
}

function growCard(level) {
  var n = litTotal(level);
  var idx = growStage(n);
  var nextG = GROW[idx + 1];
  var cur = idx >= 0 ? GROW[idx] : null;
  return h('div', { class: 'card sand page-hero' },
    h('div', { class: 'plant' },
      h('span', { class: 'plant-art' }, h('img', { src: (cur || GROW[0]).img, alt: '', class: cur ? '' : 'faded', width: 72, height: 91 })),
      h('span', { class: 'small muted' }, cur ? cur.name : '種子')),
    h('div', { class: 'grow' },
      h('p', { class: 'small muted' }, '累計點亮'),
      h('p', { class: 'hero-num' }, n + ' 天'),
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
  var lit = 0, green = 0, passed = 0, failed = 0;
  var cells = [];
  for (var i = 0; i < total; i++) {
    var ds = dateStr(new Date(wallYear, firstMonth, 1 + i));
    var counted = ds >= start && ds <= todayStr;   // 開始使用後、今天以前
    var lv = ds < start ? 0 : level(ds);
    if (counted) { passed++; if (lv) lit++; if (lv === 2) green++; if (!lv && ds < todayStr) failed++; }
    var isMonthStart = ds.slice(8) === '01';
    cells.push(h('button', {
      type: 'button', class: cellClass('wall-cell', ds, lv, todayStr, start) + (isMonthStart ? ' month-start' : ''),
      disabled: ds > todayStr || ds < start, title: ds + ' ' + levelName(ds, lv, start), 'aria-label': ds + ' ' + levelName(ds, lv, start),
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
      h('span', { class: 'row gap-xs' }, h('i', { class: 'wall-cell lv0' }), '還沒打卡'),
      h('span', { class: 'row gap-xs' }, h('i', { class: 'wall-cell fail' }), '失敗：沒打卡'),
      h('span', { class: 'row gap-xs' }, h('i', { class: 'wall-cell lv1' }), '淺綠：有打卡'),
      h('span', { class: 'row gap-xs' }, h('i', { class: 'wall-cell lv2' }), '綠：有訓練 / 全力')),
    h('p', { class: 'muted small' }, (wallYear === startYear ? '從 ' + shortDate(start) + ' 開始的 ' : (wallYear === thisYear ? '今年的 ' : wallYear + ' 年的 ')) +
      passed + ' 天裡，點亮了 ' + lit + ' 天，其中 ' + green + ' 天是綠燈，失敗 ' + failed + ' 天。'));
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
