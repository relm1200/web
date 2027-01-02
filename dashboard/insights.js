/* Chadwick Core: Insights page.
   A stat row (tasks done, focus time, Top 3 days, events, notes captured) compared with the
   period before, a daily trend chart with the previous period dashed behind it, when you get
   things done by hour, tasks by area, and a by-weekday table. One range menu switches them all.
   Sources: tasks, time blocks and notes come from the synced data; focus minutes and Top 3
   come from this device's log (motion.js: secondbrain.weeklog, 60 days).
   Uses app.js globals: $, $$, h, state, dateKey, addDays, AREAS, and motion.js readWeekLog/logToday. */

const INS_RANGES = { 7: 'Last 7 days', 28: 'Last 4 weeks', 56: 'Last 8 weeks' };
const INS_RANGE_KEY = 'secondbrain.insightsRange'; // this device only
let insRange = (() => { try { const v = +localStorage.getItem(INS_RANGE_KEY); return INS_RANGES[v] ? v : 28; } catch { return 28; } })();
let insMetric = 'tasks';
const SVG_NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  el.append(...kids.flat().filter((k) => k != null));
  return el;
};

/* Daily numbers for the last n days (oldest first), and for the n days before that */
function insSeries(n) {
  const log = typeof logToday === 'function' ? logToday() : {};
  const today = new Date();
  const keys = [...Array(2 * n)].map((_, i) => dateKey(addDays(today, i - 2 * n + 1)));
  const day = Object.fromEntries(keys.map((k) => [k, { tasks: 0, focus: null, top3: null, events: 0, notes: 0 }]));
  const hours = Array(24).fill(0), areas = {};
  const cur = new Set(keys.slice(n));
  for (const t of state.tasks) {
    if (!t.done || !t.doneAt) continue;
    const d = new Date(t.doneAt), k = dateKey(d);
    if (!day[k]) continue;
    day[k].tasks++;
    if (cur.has(k)) { hours[d.getHours()]++; areas[t.area || ''] = (areas[t.area || ''] || 0) + 1; }
  }
  for (const b of state.schedule) if (day[b.date] && b.date <= keys.at(-1)) day[b.date].events++;
  for (const nt of state.notes) { const k = nt.createdAt && dateKey(new Date(nt.createdAt)); if (day[k] && nt.id !== 'seed-welcome') day[k].notes++; }
  for (const k of keys) {
    const l = log[k];
    if (l) { day[k].focus = l.focus || 0; day[k].top3 = l.top3Set > 0 && l.top3 >= l.top3Set ? 1 : 0; }
  }
  const oldest = Object.keys(log).sort()[0] || dateKey(today);
  return { keys, day, hours, areas, n, prevHasLog: keys[0] >= oldest };
}
const insSum = (s, keys, f) => keys.reduce((a, k) => a + (s.day[k][f] || 0), 0);

function insFmtMin(m) {
  if (m < 60) return `${m} min`;
  const hh = Math.floor(m / 60), mm = m % 60;
  return mm ? `${hh} h ${mm} m` : `${hh} h`;
}
// Short form for the big stat numbers: "45 min", "3 h 20 m", "29 h"
const insFmtBig = (m) => (m >= 600 ? `${Math.round(m / 60)} h` : insFmtMin(m));
function insDelta(cur, prev, known = true) {
  if (!known) return h('span', { class: 'ins-delta flat', title: 'No history on this device for the period before' }, cur ? 'new' : '–');
  if (!cur && !prev) return h('span', { class: 'ins-delta flat' }, '–');
  if (!prev) return h('span', { class: 'ins-delta up' }, '↗ new');
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return h('span', { class: 'ins-delta flat' }, '→ 0%');
  return h('span', { class: 'ins-delta ' + (pct > 0 ? 'up' : 'down') }, `${pct > 0 ? '↗' : '↘'} ${Math.abs(pct)}%`);
}

function renderInsights() {
  const root = $('#ins-root');
  if (!root || typeof state === 'undefined') return;
  const n = insRange;
  const s = insSeries(n);
  const curK = s.keys.slice(n), prevK = s.keys.slice(0, n);
  $$('#ins-range button').forEach((b) => b.classList.toggle('active', +b.dataset.r === n));
  $('#ins-range-label').textContent = INS_RANGES[n].toLowerCase();

  // Stat row
  const inboxNow = state.notes.filter((x) => x.type === 'inbox').length;
  const stats = [
    { id: 'tasks', label: 'Tasks done', v: insSum(s, curK, 'tasks'), p: insSum(s, prevK, 'tasks') },
    { id: 'focus', label: 'Focus time', v: insSum(s, curK, 'focus'), p: insSum(s, prevK, 'focus'), fmt: insFmtMin, big: insFmtBig, known: s.prevHasLog },
    { id: 'top3', label: 'Top 3 days', v: insSum(s, curK, 'top3'), p: insSum(s, prevK, 'top3'), sub: 'all priorities done', known: s.prevHasLog },
    { id: 'events', label: 'Events', v: insSum(s, curK, 'events'), p: insSum(s, prevK, 'events'), sub: 'time blocks' },
    { id: 'notes', label: 'Notes captured', v: insSum(s, curK, 'notes'), p: insSum(s, prevK, 'notes'), sub: `${inboxNow} still in Inbox` },
  ];
  $('#ins-stats').replaceChildren(...stats.map((st) => h('article', { class: 'card ins-stat', id: 'ins-stat-' + st.id },
    h('p', { class: 'ins-stat-label' }, st.label),
    h('div', { class: 'ins-stat-row' },
      insRoll(h('span', { class: 'ins-stat-val', title: st.fmt ? st.fmt(st.v) : null }), st.id, st.big ? st.big(st.v) : st.v.toLocaleString()),
      insDelta(st.v, st.p, st.known !== false)),
    h('p', { class: 'ins-stat-sub' }, `${st.sub ? st.sub + ' · ' : ''}from ${st.fmt ? st.fmt(st.p) : st.p.toLocaleString()} the ${n} days before`))));

  insToRoll.splice(0).forEach(([el, text]) => { if (typeof rollNumber === 'function') rollNumber(el, text); }); // now in the page, so they can roll
  renderInsTrend(s, curK, prevK);
  renderInsHours(s);
  renderInsAreas(s);
  renderInsWeekdays(s, curK);
  if (typeof renderHeldUp === 'function') renderHeldUp(n); // flow.js
  // Charts draw themselves when the page opens or the range or chart changes (not on every save)
  if (insAnimate && !$('#view-insights').hidden && !(typeof REDUCED !== 'undefined' && REDUCED.matches)) {
    insAnimate = false;
    root.classList.remove('ins-anim'); void root.offsetWidth; root.classList.add('ins-anim');
    clearTimeout(insAnimTimer);
    insAnimTimer = setTimeout(() => root.classList.remove('ins-anim'), 2200);
  }
}
let insAnimate = true, insAnimTimer = 0;
const insRolled = {}, insToRoll = []; // last value shown in each stat card, so a change rolls from the old number
function insRoll(el, id, text) {
  if (typeof rollNumber !== 'function') { el.textContent = text; return el; }
  if (insRolled[id] !== undefined) el.dataset.roll = insRolled[id];
  insRolled[id] = text;
  el.textContent = text;
  insToRoll.push([el, text]);
  return el;
}

/* Daily trend: this period as a filled line, the period before as a dashed line */
function renderInsTrend(s, curK, prevK) {
  $$('#ins-metric button').forEach((b) => b.classList.toggle('active', b.dataset.m === insMetric));
  const f = insMetric;
  const cur = curK.map((k) => s.day[k][f] || 0), prev = prevK.map((k) => s.day[k][f] || 0);
  // Drawn at the box's real width so labels stay readable on phones and wide screens alike
  const boxW = Math.round($('#ins-trend').clientWidth) || 720;
  const W = Math.max(300, Math.min(1000, boxW)), H = W < 520 ? 190 : 240, L = 34, R = 10, T = 14, B = 26;
  const max = Math.max(4, ...cur, ...prev);
  const step = max <= 8 ? 2 : max <= 20 ? 5 : max <= 60 ? 15 : max <= 150 ? 30 : max <= 300 ? 60 : 120;
  const top = Math.ceil(max / step) * step;
  const x = (i) => L + (i / Math.max(1, cur.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - v / top) * (H - T - B);
  const line = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const grid = [];
  for (let v = 0; v <= top; v += step) {
    grid.push(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'ins-gridline' }));
    grid.push(svg('text', { x: L - 8, y: y(v) + 4, class: 'ins-axis', 'text-anchor': 'end' }, String(v)));
  }
  const labels = [];
  const every = cur.length <= 7 ? (W < 420 ? 2 : 1) : W < 420 ? 14 : 7;
  for (let i = cur.length - 1; i >= 0; i -= every) {
    const d = new Date(curK[i] + 'T12:00');
    labels.push(svg('text', { x: x(i), y: H - 6, class: 'ins-axis', 'text-anchor': i === 0 ? 'start' : i === cur.length - 1 ? 'end' : 'middle' },
      cur.length <= 7 ? d.toLocaleDateString(undefined, { weekday: 'short' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })));
  }
  const dot = svg('circle', { r: 5, class: 'ins-hover-dot', cx: -20, cy: -20 });
  const vline = svg('line', { class: 'ins-hover-line', x1: -20, x2: -20, y1: T, y2: H - B });
  const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ins-trend-svg', role: 'img',
    'aria-label': `${f === 'tasks' ? 'Tasks done' : 'Focus minutes'} per day: ${cur.reduce((a, b) => a + b, 0)} in total this period, ${prev.reduce((a, b) => a + b, 0)} the period before` },
    svg('defs', {}, svg('linearGradient', { id: 'ins-fill', x1: 0, y1: 0, x2: 0, y2: 1 },
      svg('stop', { offset: '0', class: 'ins-stop-a' }), svg('stop', { offset: '1', class: 'ins-stop-b' }))),
    grid, labels,
    svg('path', { d: line(prev), class: 'ins-line-prev' }),
    svg('path', { d: `${line(cur)} L${x(cur.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`, class: 'ins-area' }),
    svg('path', { d: line(cur), class: 'ins-line', pathLength: 1 }),
    vline, dot);
  const tip = h('div', { class: 'ins-tip', hidden: true });
  chart.addEventListener('pointermove', (e) => {
    const r = chart.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(cur.length - 1, Math.round(((px - L) / (W - L - R)) * (cur.length - 1))));
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(cur[i]));
    vline.setAttribute('x1', x(i)); vline.setAttribute('x2', x(i));
    const d = new Date(curK[i] + 'T12:00');
    tip.textContent = `${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: ${f === 'focus' ? insFmtMin(cur[i]) : cur[i] + ' done'} (before: ${f === 'focus' ? insFmtMin(prev[i]) : prev[i]})`;
    tip.hidden = false;
    tip.style.setProperty('--x', ((x(i) / W) * 100).toFixed(2) + '%');
  });
  chart.addEventListener('pointerleave', () => { tip.hidden = true; dot.setAttribute('cx', -20); vline.setAttribute('x1', -20); vline.setAttribute('x2', -20); });
  $('#ins-trend').replaceChildren(chart, tip);
  const total = cur.reduce((a, b) => a + b, 0);
  $('#ins-trend-note').textContent = f === 'focus'
    ? `${insFmtMin(total)} of focus${s.prevHasLog ? '' : ' (this device keeps focus history for 60 days)'}`
    : `${total} task${total === 1 ? '' : 's'} done, ${(total / s.n).toFixed(1)} a day on average`;
}

/* When you get things done: tasks completed by hour of day */
const insIdx = (i, el) => { el.style.setProperty('--i', i); return el; };
function renderInsHours(s) {
  const W = 360, H = 200, B = 22, T = 10;
  const max = Math.max(1, ...s.hours);
  const peak = s.hours.indexOf(Math.max(...s.hours));
  const bw = W / 24;
  const fmtH = (hr) => new Date(2000, 0, 1, hr).toLocaleTimeString(undefined, { hour: 'numeric' });
  const bars = s.hours.map((v, i) => insIdx(i, svg('rect', {
    x: (i * bw + bw * .18).toFixed(1), width: (bw * .64).toFixed(1), rx: 2.5,
    y: (T + (1 - v / max) * (H - T - B)).toFixed(1), height: Math.max(v ? 3 : 1.5, (v / max) * (H - T - B)).toFixed(1),
    class: 'ins-bar' + (v && i === peak ? ' peak' : '') + (v ? '' : ' zero'),
  }, svg('title', {}, `${fmtH(i)}: ${v} done`))));

  const ticks = [0, 6, 12, 18].map((hr) => svg('text', { x: hr * bw + bw / 2, y: H - 5, class: 'ins-axis', 'text-anchor': hr ? 'middle' : 'start' }, fmtH(hr)));
  const total = s.hours.reduce((a, b) => a + b, 0);
  $('#ins-hours').replaceChildren(svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ins-hours-svg', role: 'img', 'aria-label': total ? `Most tasks done around ${fmtH(peak)}` : 'No tasks done yet in this period' }, bars, ticks));
  $('#ins-hours-note').textContent = total
    ? `Most productive: ${fmtH(peak)} to ${fmtH((peak + 1) % 24)} (${s.hours[peak]} of ${total} tasks)`
    : 'Tick off tasks and your busiest hours show up here.';
}

/* Tasks done by area, as bars */
function renderInsAreas(s) {
  const names = { ...Object.fromEntries(Object.entries(typeof AREAS !== 'undefined' ? AREAS : {}).map(([k, v]) => [k, v[1]])), '': 'No area' };
  const rows = Object.entries(s.areas).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const total = rows.reduce((a, r) => a + r[1], 0);
  $('#ins-areas').replaceChildren(...(rows.length ? rows.map(([k, v]) => {
    const bar = h('span', { class: 'ins-area-bar' }, h('span', { class: 'ins-area-name' }, names[k] || k));
    bar.style.setProperty('--f', (v / max).toFixed(3));
    return h('li', { class: 'ins-area-row' + (k ? ' area-' + k : '') }, bar,
      h('span', { class: 'ins-area-val' }, v.toLocaleString()),
      h('span', { class: 'ins-area-pct' }, Math.round((v / total) * 100) + '%'));
  }) : [h('li', { class: 'empty' }, 'No tasks done in this period yet. Give tasks an area (Work, Home, Personal, Family) to see the split.')]));
}

/* By weekday: average tasks done and focus minutes, and how often the Top 3 got done */
function renderInsWeekdays(s, curK) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const by = Object.fromEntries(order.map((d) => [d, { days: 0, tasks: 0, focus: 0, fdays: 0, top3: 0 }]));
  for (const k of curK) {
    const d = new Date(k + 'T12:00').getDay(), v = s.day[k], b = by[d];
    b.days++; b.tasks += v.tasks;
    if (v.focus != null) { b.fdays++; b.focus += v.focus; b.top3 += v.top3; }
  }
  const avg = (a, n) => (n ? a / n : 0);
  const best = order.reduce((m, d) => (avg(by[d].tasks, by[d].days) > avg(by[m].tasks, by[m].days) ? d : m), order[0]);
  const anyTasks = order.some((d) => by[d].tasks);
  const name = (d) => new Date(2023, 0, 1 + d).toLocaleDateString(undefined, { weekday: 'long' });
  $('#ins-weekdays').replaceChildren(...order.map((d) => {
    const b = by[d];
    return h('tr', { class: anyTasks && d === best ? 'best' : '' },
      h('th', { scope: 'row' }, name(d)),
      h('td', {}, avg(b.tasks, b.days).toFixed(1)),
      h('td', {}, b.fdays ? insFmtMin(Math.round(avg(b.focus, b.fdays))) : '–'),
      h('td', {}, b.fdays ? Math.round((b.top3 / b.fdays) * 100) + '%' : '–'));
  }));
  $('#ins-weekday-note').textContent = anyTasks ? `Best day for tasks: ${name(best)}` : 'Averages per weekday appear as you tick things off.';
}

(function initInsights() {
  const root = document.getElementById('ins-root');
  if (!root) return;
  $$('#ins-range button').forEach((b) => b.addEventListener('click', () => {
    insRange = +b.dataset.r; insAnimate = true;
    try { localStorage.setItem(INS_RANGE_KEY, String(insRange)); } catch { /* storage unavailable */ }
    renderInsights();
  }));
  $$('#ins-metric button').forEach((b) => b.addEventListener('click', () => { insMetric = b.dataset.m; insAnimate = true; renderInsights(); }));
  window.addEventListener('hashchange', () => { if (location.hash === '#insights') { insAnimate = true; renderInsights(); } });
  let trendW = 0; // redraw the trend when its box changes width (window resize, phone rotation)
  new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w && Math.abs(w - trendW) > 30) { trendW = w; renderInsights(); } }).observe($('#ins-trend'));
  renderInsights();
})();
