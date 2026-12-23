// Find Your Life：「體重」分頁：體重紀錄、目標和曲線圖。
// 所有 js/*.js 都用一般的 <script> 依序載入，共用同一個全域範圍（沒有打包工具），
// 載入順序寫在 index.html。載入時就會執行的程式，只能用到前面檔案定義的東西。
'use strict';

// ---------- 體重 ----------
var weightRange = 90;        // 圖表顯示幾天，0 = 全部
var weightPick = null;       // 圖上選中的日期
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

function renderWeight() {
  var root = $('pane-weight');
  root.replaceChildren();
  weightRedraw = null;
  var list = sortedWeights();   // 新 → 舊
  var latest = list[0];

  // 輸入列
  var hint = h('p', { class: 'muted small' });
  var dateInput = h('input', { class: 'input', type: 'date', value: today(), max: today(), 'aria-label': '日期', onchange: updateHint });
  var kgInput = h('input', {
    class: 'input num grow', inputmode: 'decimal', enterkeyhint: 'done',
    placeholder: latest ? fmtKg(latest.kg) : '例如 70.5', 'aria-label': '體重（公斤）'
  });
  function updateHint() {
    var ex = weightOn(dateInput.value || today());
    hint.textContent = ex ? '這天已記錄 ' + fmtKg(ex.kg) + ' kg，再記一次會更新。' : '每天記一次就好，建議固定在早上起床後量。';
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
    toast('已記錄 ' + fmtKg(kg) + ' kg' + (prev ? '（較前次 ' + fmtDiff(kg - prev.kg) + '）' : ''));
    renderWeight();
  }
  onEnter(kgInput, submit);
  updateHint();

  // 範圍內的資料（舊 → 新）
  var fromDate = weightRange ? dateStr(new Date(Date.now() - (weightRange - 1) * 86400000)) : '0000';
  var pts = list.filter(function (x) { return x.date >= fromDate; }).reverse();
  var rangeLabel = { 30: '近 1 個月', 90: '近 3 個月', 365: '近 1 年', 0: '全部' }[weightRange];

  var change = pts.length >= 2 ? rangeLabel + ' ' + fmtDiff(pts[pts.length - 1].kg - pts[0].kg) + ' kg' : '';
  var goalLabel = '';
  if (data.weightGoal) {
    if (latest) {
      var gap = Math.round((latest.kg - data.weightGoal) * 10) / 10;
      goalLabel = gap === 0 ? '已達成 🎉' : '還差 ' + Math.abs(gap).toFixed(1) + ' kg';
    }
  }

  var rangeButtons = [[30, '1 個月'], [90, '3 個月'], [365, '1 年'], [0, '全部']].map(function (r) {
    return h('button', {
      type: 'button', class: 'seg-btn' + (weightRange === r[0] ? ' active' : ''), 'aria-pressed': weightRange === r[0] ? 'true' : 'false',
      onclick: function () { weightRange = r[0]; weightPick = null; renderWeight(); }
    }, r[1]);
  });

  var readout = h('div', { class: 'chart-readout' });
  var chartBox = h('div', { class: 'chart-box' });

  var goalInput = h('input', { class: 'input num grow', inputmode: 'decimal', value: data.weightGoal ? fmtKg(data.weightGoal) : '', placeholder: '例如 68', 'aria-label': '目標體重（公斤）' });
  function saveGoal() {
    var v = String(goalInput.value).trim();
    if (!v) { data.weightGoal = null; save(); toast('已清除目標體重'); renderWeight(); return; }
    var g = parseFloat(v.replace(',', '.'));
    if (!(g >= 20 && g <= 400)) { toast('請輸入正確的目標體重'); return; }
    data.weightGoal = Math.round(g * 10) / 10;
    save();
    toast('目標體重設為 ' + fmtKg(data.weightGoal) + ' kg');
    renderWeight();
  }

  append(root, [
    latest ? h('div', { class: 'card sand page-hero' },
      h('div', { class: 'grow' },
        h('p', { class: 'small muted' }, '最近一次 ' + shortDate(latest.date)),
        h('p', { class: 'hero-num' }, fmtKg(latest.kg) + ' kg'),
        list[1] ? h('p', { class: 'small' }, '較前次 ' + fmtDiff(latest.kg - list[1].kg) + ' kg') : null),
      data.weightGoal ? h('div', { class: 'hero-side' },
        h('p', { class: 'small muted' }, '目標 ' + fmtKg(data.weightGoal) + ' kg'),
        h('p', { class: 'small' }, h('strong', null, goalLabel))) : null) : null,
    h('div', { class: 'card stack' },
      h('strong', null, '記錄體重'),
      h('div', { class: 'row gap' },
        dateInput,
        h('div', { class: 'row gap-xs grow kg-field' }, kgInput, h('span', { class: 'muted' }, 'kg'))),
      h('button', { type: 'button', class: 'btn primary block', onclick: submit }, '記錄'),
      hint),
    h('div', { class: 'card stack' },
      h('div', { class: 'row between' }, h('strong', null, '體重曲線'), h('span', { class: 'muted small' }, change || pts.length + ' 筆')),
      h('div', { class: 'seg' }, rangeButtons),
      pts.length ? readout : null,
      pts.length >= 2 ? chartBox : (list.length ? h('p', { class: 'empty' }, pts.length ? '再記錄一天就會出現曲線。' : '這段期間沒有紀錄，換個範圍看看。') : emptyArt('images/empty-weight.webp', '還沒有體重紀錄，先記下今天的體重吧！'))),
    h('details', { class: 'card' },
      h('summary', null, '🎯 設定目標體重'),
      h('div', { class: 'row gap', style: 'margin-top:12px' },
        h('div', { class: 'row gap-xs grow kg-field' }, goalInput, h('span', { class: 'muted' }, 'kg')),
        h('button', { type: 'button', class: 'btn', onclick: saveGoal }, '儲存')),
      h('p', { class: 'muted small', style: 'margin-top:8px' }, '設定後會在曲線上畫一條目標線；清空再儲存即可取消。')),
    list.length ? h('h2', { class: 'section-title' }, '紀錄 · ' + list.length + ' 筆') : null,
    list.length ? weightList(list) : null
  ]);

  if (!pts.length) return;
  if (!weightPick || !pts.some(function (p) { return p.date === weightPick; })) weightPick = pts[pts.length - 1].date;
  function showReadout() {
    var i = pts.findIndex(function (p) { return p.date === weightPick; });
    var p = pts[i], prev = list.find(function (x) { return x.date < p.date; });
    readout.replaceChildren(
      h('span', { class: 'muted small' }, fmtDate(p.date)),
      h('b', null, fmtKg(p.kg) + ' kg'),
      prev ? h('span', { class: 'muted small' }, '較前次 ' + fmtDiff(p.kg - prev.kg)) : null);
  }
  showReadout();
  if (pts.length >= 2) {
    weightRedraw = function () { drawWeightChart(chartBox, pts, function (ds) { weightPick = ds; showReadout(); }); };
    weightRedraw();
  }
}

function niceStep(span) {
  var steps = [0.5, 1, 2, 5, 10, 20, 50];
  for (var i = 0; i < steps.length; i++) if (span / steps[i] <= 4) return steps[i];
  return 100;
}

function drawWeightChart(box, pts, onPick) {
  box.replaceChildren();
  var W = Math.max(240, box.clientWidth || 300), H = 200;
  var m = { l: 38, r: 10, t: 14, b: 26 };
  var kgs = pts.map(function (p) { return p.kg; });
  var lo = Math.min.apply(null, kgs), hi = Math.max.apply(null, kgs);
  var goal = data.weightGoal;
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
  svg.append(svgEl('path', { d: d, class: 'weight-line' }));
  if (pts.length <= 45) pts.forEach(function (p) { svg.append(svgEl('circle', { cx: X(p.date), cy: Y(p.kg), r: 4, class: 'weight-dot' })); });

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
  function row(x, i) {
    var prev = list[i + 1];
    return h('div', { class: 'weight-row' },
      h('span', { class: 'grow' }, (x.date.slice(0, 4) === today().slice(0, 4) ? '' : x.date.slice(0, 4) + '/') + shortDate(x.date) + '（' + WEEKDAYS[parseDate(x.date).getDay()] + '）'),
      prev ? h('span', { class: 'muted small' }, fmtDiff(x.kg - prev.kg)) : null,
      h('b', null, fmtKg(x.kg) + ' kg'),
      h('button', {
        type: 'button', class: 'icon-btn', 'aria-label': '刪除 ' + x.date + ' 的體重',
        onclick: function () {
          confirmAsk('刪除這筆體重？', fmtDate(x.date) + '  ' + fmtKg(x.kg) + ' kg').then(function (ok) {
            if (!ok) return;
            data.weights = data.weights.filter(function (y) { return y !== x; });
            if (weightPick === x.date) weightPick = null;
            save();
            renderWeight();
          });
        }
      }, '✕'));
  }
  var recent = list.slice(0, 14).map(row);
  var rest = list.slice(14).map(function (x, i) { return row(x, i + 14); });
  return h('div', { class: 'card' },
    recent,
    rest.length ? h('details', null, h('summary', { class: 'muted small' }, '顯示較早的 ' + rest.length + ' 筆'), rest) : null);
}
var resizeTimer = null;
window.addEventListener('resize', function () {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(function () { if (weightRedraw && currentTab === 'weight') weightRedraw(); }, 150);
});
