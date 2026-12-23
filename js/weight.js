// Find Your Life：「體重」分頁：體重紀錄、目標和曲線圖。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 體重 ----------
var weightRange = 90;        // 圖表顯示幾天，0 = 全部
var weightPick = null;       // 圖上選中的日期
var weightForm = null;       // { date, kg }：正在輸入的體重
var editingWeightGoal = false;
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

function openWeightForm(ds, kg) {
  weightForm = { date: ds || today(), kg: kg || '' };
  renderWeight();
  window.scrollTo(0, 0);
  var el = document.querySelector('#pane-weight .kg-field .num-input');
  if (el) el.focus();
}
function weightFormBox(latest) {
  var hint = h('p', { class: 'muted small' });
  var dateInput = h('input', { class: 'input', type: 'date', value: weightForm.date, max: today(), 'aria-label': '日期', onchange: updateHint });
  var kgInput = h('input', { class: 'input num-input grow', inputmode: 'decimal', enterkeyhint: 'done', value: weightForm.kg, placeholder: latest ? fmtKg(latest.kg) : '例如 70.5', 'aria-label': '體重（公斤）' });
  function updateHint() {
    var ex = weightOn(dateInput.value || today());
    hint.textContent = ex ? '這天已記錄 ' + fmtKg(ex.kg) + ' kg，再記一次會更新。' : '';
    hint.hidden = !ex;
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
    weightForm = null;
    toast('已記錄 ' + fmtKg(kg) + ' kg' + (prev ? '（較前次 ' + fmtDiff(kg - prev.kg) + '）' : ''));
    renderWeight();
  }
  onEnter(kgInput, submit);
  updateHint();
  return h('div', { class: 'stack' },
    h('div', { class: 'row gap kg-field' }, dateInput, kgInput, h('span', { class: 'muted' }, 'kg')),
    hint,
    h('div', { class: 'row gap' },
      h('button', { type: 'button', class: 'btn primary grow', onclick: submit }, '儲存'),
      h('button', { type: 'button', class: 'btn', onclick: function () { weightForm = null; renderWeight(); } }, '取消')));
}
function weightGoalBox(latest) {
  if (!editingWeightGoal) {
    var gap = latest && data.weightGoal ? Math.round((latest.kg - data.weightGoal) * 10) / 10 : null;
    return h('div', { class: 'card' }, h('button', { type: 'button', class: 'line', onclick: function () { editingWeightGoal = true; renderWeight(); } },
      h('span', { class: 'line-body' }, data.weightGoal ? '目標 ' + fmtKg(data.weightGoal) + ' kg' : '設定目標體重'),
      h('span', { class: 'small muted' }, gap === null ? '' : gap === 0 ? '已達成' : '還差 ' + Math.abs(gap).toFixed(1) + ' kg')));
  }
  var goalInput = h('input', { class: 'input num-input grow', inputmode: 'decimal', enterkeyhint: 'done', value: data.weightGoal ? fmtKg(data.weightGoal) : '', placeholder: '例如 68', 'aria-label': '目標體重（公斤）' });
  function done() { editingWeightGoal = false; renderWeight(); }
  function saveGoal() {
    var v = String(goalInput.value).trim();
    var g = parseFloat(v.replace(',', '.'));
    if (v && !(g >= 20 && g <= 400)) { toast('請輸入正確的目標體重'); goalInput.focus(); return; }
    data.weightGoal = v ? Math.round(g * 10) / 10 : null;
    save();
    toast(v ? '目標體重設為 ' + fmtKg(data.weightGoal) + ' kg' : '已清除目標體重');
    done();
  }
  onEnter(goalInput, saveGoal);
  return h('div', { class: 'card stack form-card' },
    h('p', { class: 'small muted' }, '目標體重（清空就是取消目標）'),
    h('div', { class: 'row gap' }, goalInput, h('span', { class: 'muted' }, 'kg')),
    h('div', { class: 'row gap' },
      h('button', { type: 'button', class: 'btn primary grow', onclick: saveGoal }, '儲存'),
      h('button', { type: 'button', class: 'btn', onclick: done }, '取消')));
}

function renderWeight() {
  var root = $('pane-weight');
  root.replaceChildren();
  weightRedraw = null;
  var list = sortedWeights();   // 新 → 舊
  var latest = list[0];
  function inRange(days) {
    var from = days ? dateStr(new Date(Date.now() - (days - 1) * 86400000)) : '0000';
    return list.filter(function (x) { return x.date >= from; }).reverse();   // 舊 → 新
  }
  var range = isFull() ? weightRange : 90;
  var pts = inRange(range);
  // 簡潔版沒有範圍按鈕：近 3 個月不夠畫線就直接看全部
  if (!isFull() && pts.length < 2) { range = 0; pts = inRange(0); }
  var rangeLabel = { 30: '近 1 個月', 90: '近 3 個月', 365: '近 1 年', 0: '全部' }[range];
  if (pts.length && !pts.some(function (p) { return p.date === weightPick; })) weightPick = pts[pts.length - 1].date;

  // 手指在曲線上滑動時，上面的日期和數字會跟著變
  var when = h('p', { class: 'small muted' }), value = h('p', { class: 'num' });
  function showReadout() {
    var p = pts.find(function (q) { return q.date === weightPick; }) || latest;
    when.textContent = p.date === today() ? '今天' : shortDate(p.date) + ' 週' + WEEKDAYS[parseDate(p.date).getDay()];
    value.textContent = fmtKg(p.kg) + ' kg';
  }
  var chartBox = h('div', { class: 'chart-box' });
  append(root, [
    h('div', { class: 'card stack form-card' },
      latest ? h('div', { class: 'row between' }, h('div', null, when, value),
        pts.length >= 2 ? h('span', { class: 'pill' }, rangeLabel + ' ' + fmtDiff(pts[pts.length - 1].kg - pts[0].kg)) : null) : null,
      isFull() && latest ? h('div', { class: 'seg wide' }, [[30, '1 個月'], [90, '3 個月'], [365, '1 年'], [0, '全部']].map(function (r) {
        return h('button', {
          type: 'button', class: 'seg-btn' + (weightRange === r[0] ? ' active' : ''), 'aria-pressed': weightRange === r[0] ? 'true' : 'false',
          onclick: function () { weightRange = r[0]; weightPick = null; renderWeight(); }
        }, r[1]);
      })) : null,
      !latest ? (weightForm ? null : emptyArt('images/empty-weight.webp', '先記下今天的體重吧。'))
        : pts.length >= 2 ? chartBox
        : h('p', { class: 'small muted' }, pts.length ? '再記錄一天就會出現曲線。' : '這段期間沒有紀錄，換個範圍看看。'),
      weightForm ? weightFormBox(latest) : h('button', { type: 'button', class: 'btn primary', onclick: function () { openWeightForm(); } }, '記錄體重')),
    isFull() ? weightGoalBox(latest) : null,
    list.length ? weightList(list) : null
  ]);
  if (latest) showReadout();
  if (pts.length >= 2) {
    weightRedraw = function () { drawWeightChart(chartBox, pts, function (ds) { weightPick = ds; showReadout(); }); };
    weightRedraw();
  }
  if (currentTab === 'weight') {
    syncLayer('weight', Boolean(weightForm || editingWeightGoal), function () { weightForm = null; editingWeightGoal = false; renderWeight(); });
  }
}

function niceStep(span) {
  var steps = [0.5, 1, 2, 5, 10, 20, 50];
  for (var i = 0; i < steps.length; i++) if (span / steps[i] <= 4) return steps[i];
  return 100;
}

function drawWeightChart(box, pts, onPick) {
  box.replaceChildren();
  var W = Math.max(240, box.clientWidth || 300), H = 170;
  var m = { l: 38, r: 10, t: 14, b: 26 };
  var kgs = pts.map(function (p) { return p.kg; });
  var lo = Math.min.apply(null, kgs), hi = Math.max.apply(null, kgs);
  var goal = isFull() ? data.weightGoal : null;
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
  svg.prepend(svgEl('path', { d: d + 'L' + X(pts[pts.length - 1].date).toFixed(1) + ' ' + (H - m.b) + 'L' + m.l + ' ' + (H - m.b) + 'Z', class: 'weight-area' }));
  svg.append(svgEl('path', { d: d, class: 'weight-line' }));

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
  var prevOf = new Map(list.map(function (x, i) { return [x, list[i + 1]]; }));
  function row(x) {
    var prev = prevOf.get(x);
    return h('button', { type: 'button', class: 'line log', 'aria-label': fmtDate(x.date) + ' ' + fmtKg(x.kg) + ' 公斤，修改或刪除', onclick: function () { weightMenu(x); } },
      dayMark(x.date),
      h('span', { class: 'line-body' }, fmtKg(x.kg) + ' kg'),
      prev ? h('span', { class: 'small muted' }, fmtDiff(x.kg - prev.kg)) : null);
  }
  var older = list.slice(14);
  return h('div', { class: 'flow' },
    monthGroups(list.slice(0, 14), row),
    older.length ? h('details', { class: 'fold older' }, h('summary', { class: 'small muted' }, '較早的 ' + older.length + ' 筆'), monthGroups(older, row)) : null);
}
function weightMenu(x) {
  sheet({
    title: fmtDate(x.date), text: fmtKg(x.kg) + ' kg',
    actions: [{ value: 'edit', label: '修改', cls: 'primary' }, { value: 'del', label: '刪除', cls: 'danger' }, { value: '', label: '取消' }]
  }).then(function (v) {
    if (v === 'edit') { openWeightForm(x.date, fmtKg(x.kg)); return; }
    if (v !== 'del') return;
    data.weights = data.weights.filter(function (y) { return y !== x; });
    save();
    renderWeight();
  });
}
var resizeTimer = null;
window.addEventListener('resize', function () {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function () { if (weightRedraw && currentTab === 'weight') weightRedraw(); }, 150);
});
