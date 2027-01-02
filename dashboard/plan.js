/* Planning tools: the project Timeline, the Workload grid, the calm status line on Today,
   search across everything, and accent colors.
   Uses helpers from app.js (h, $, $$, state, commit, toast, dateKey, addDays, parseDateKey,
   withUndo, undoSnapshot, showUndo, fmtEst, openTask, openNote, VIEWS) and projects.js
   (PV, getProject, allPeople, avatar, sameName, openProject, progressOf, renderProjects). */
'use strict';

const DAY_MS = 864e5;
const keyAdd = (k, n) => dateKey(addDays(parseDateKey(k), n));
const daysBetween = (a, b) => Math.round((parseDateKey(b) - parseDateKey(a)) / DAY_MS);
const isWorkday = (k) => { const g = parseDateKey(k).getDay(); return g !== 0 && g !== 6; };
const shortDay = (k) => parseDateKey(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const capHours = () => state.settings.dayHours || 8;
const fmtHrs = (mins) => { const v = Math.round(mins / 6) / 10; return (Number.isInteger(v) ? v : v.toFixed(1)); };
const planReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* A step's span on the calendar: from its start (or due) to its due (or start). */
function stepSpan(s) {
  const start = s.start || s.due;
  if (!start) return null;
  const end = s.due && s.due >= start ? s.due : start;
  return { start, end };
}
function nextWorkday(k) { let d = k; for (let i = 0; i < 7 && !isWorkday(d); i++) d = keyAdd(d, 1); return d; }
function workdaysFrom(k, n) {
  const out = [];
  for (let d = nextWorkday(k); out.length < n; d = keyAdd(d, 1)) if (isWorkday(d)) out.push(d);
  return out;
}

/* ================= Timeline ================= */
const TL = { from: '', days: 28, crit: false, plan: true };
/* Gantt helpers. A step can wait for one other step in its project (`after`), be a milestone (`ms`),
   and keep a saved plan (`bs`/`be`) so drift shows as ghost bars. */
function linkPush(p, fromId, seen = new Set()) {
  // Steps that wait on `fromId` start the workday after it ends; pushes ripple down the chain
  const src = p.steps.find((x) => x.id === fromId);
  const sp = src && stepSpan(src);
  if (!sp || seen.has(fromId)) return 0;
  seen.add(fromId);
  let moved = 0;
  for (const x of p.steps) {
    if (x.after !== fromId || x.done) continue;
    const xs = stepSpan(x);
    if (!xs) { x.start = nextWorkday(keyAdd(sp.end, 1)); x.due = x.start; moved++; moved += linkPush(p, x.id, seen); continue; }
    if (xs.start > sp.end) continue;
    const ns = nextWorkday(keyAdd(sp.end, 1)), shift = daysBetween(xs.start, ns);
    x.start = ns; x.due = x.ms ? ns : keyAdd(xs.end, shift);
    moved += 1 + linkPush(p, x.id, seen);
  }
  return moved;
}
/* The chain of steps that sets the finish date: start from the open step that ends last and walk
   back through what it waits on. */
function criticalIds(p) {
  const open = p.steps.filter((x) => !x.done && stepSpan(x));
  if (!open.length) return new Set();
  let cur = open.reduce((m, x) => (stepSpan(x).end > stepSpan(m).end ? x : m));
  const ids = new Set();
  while (cur && !ids.has(cur.id)) { ids.add(cur.id); cur = cur.after ? p.steps.find((x) => x.id === cur.after && !x.done) : null; }
  return ids;
}
const linkBroken = (p, s) => { const a = s.after && p.steps.find((x) => x.id === s.after); const sa = a && stepSpan(a), ss = stepSpan(s); return !!(sa && ss && !a.done && ss.start <= sa.end); };
const behindPlan = (s) => { const sp = stepSpan(s); return sp && s.be && !s.done ? daysBetween(s.be, sp.end) : 0; };
function savePlan(list) {
  const snap = undoSnapshot(['projects']);
  let n = 0;
  for (const p of list) for (const x of p.steps) { const sp = stepSpan(x); if (sp) { x.bs = sp.start; x.be = sp.end; n++; } }
  commit();
  showUndo(n ? `Plan saved for ${n} step${n === 1 ? '' : 's'}. Moves from now on show against it.` : 'No dated steps to save yet', snap);
}

function tlFrom() {
  if (!TL.from) { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); TL.from = dateKey(d); }
  return TL.from;
}
function packLanes(steps) {
  const lanes = [];
  for (const s of steps) {
    const sp = stepSpan(s);
    let i = lanes.findIndex((end) => end < sp.start);
    if (i < 0) { i = lanes.length; lanes.push(''); }
    lanes[i] = sp.end;
    s._lane = i;
  }
  return Math.max(1, lanes.length);
}
function projectFlag(p) {
  const today = dateKey();
  if (p.due && p.due < today) return ['late', 'Late'];
  const lateStep = p.steps.some((s) => !s.done && s.due && s.due < today);
  const pastDue = p.due && p.steps.some((s) => !s.done && s.due && s.due > p.due);
  return lateStep || pastDue ? ['risk', 'At risk'] : null;
}

function renderTimeline(list) {
  const box = $('#proj-timeline');
  const from = tlFrom();
  const to = keyAdd(from, TL.days - 1);
  const today = dateKey();
  box.style.setProperty('--days', TL.days);
  const days = Array.from({ length: TL.days }, (_, i) => keyAdd(from, i));

  const head = h('div', { class: 'tl-head' },
    h('div', { class: 'tl-nav' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Earlier', onclick: () => { TL.from = keyAdd(from, -7); renderTimeline(visibleProjects()); } }, '‹'),
      h('span', { class: 'tl-range' }, shortDay(from) + ' – ' + shortDay(to)),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Later', onclick: () => { TL.from = keyAdd(from, 7); renderTimeline(visibleProjects()); } }, '›'),
      h('button', { class: 'ghost tl-today-btn', type: 'button', onclick: () => { TL.from = ''; renderTimeline(visibleProjects()); } }, 'Today')),
    h('div', { class: 'seg tl-zoom', role: 'group', 'aria-label': 'Weeks shown' }, ...[[14, '2w'], [28, '4w'], [84, '12w']].map(([n, label]) =>
      h('button', { type: 'button', class: TL.days === n ? 'active' : '', onclick: () => { TL.days = n; renderTimeline(visibleProjects()); } }, label))),
    h('div', { class: 'tl-tools' },
      h('button', { type: 'button', class: 'chip-btn' + (TL.crit ? ' active' : ''), 'aria-pressed': String(TL.crit), title: 'Highlight the chain of steps that sets each finish date', onclick: () => { TL.crit = !TL.crit; renderTimeline(visibleProjects()); } }, 'Critical path'),
      h('button', { type: 'button', class: 'chip-btn' + (TL.plan ? ' active' : ''), 'aria-pressed': String(TL.plan), title: 'Show the saved plan as faint bars behind the real ones', onclick: () => { TL.plan = !TL.plan; renderTimeline(visibleProjects()); } }, 'Show plan'),
      h('button', { type: 'button', class: 'chip-btn', title: 'Remember today\u2019s dates as the plan, to see later drift', onclick: () => savePlan(list.filter((p) => p.status !== 'done')) }, 'Save plan'),
      h('button', { type: 'button', class: 'chip-btn' + (TL.flagged ? ' active' : ''), 'aria-pressed': String(!!TL.flagged), title: 'Show only projects with a waiting or blocked step', onclick: () => { TL.flagged = !TL.flagged; renderTimeline(visibleProjects()); } }, '⚑ Only flagged')),
    h('p', { class: 'muted small tl-hint' }, 'Drag a bar to move it, or an end to change its length. Steps linked after it move along. ◆ marks a milestone.'));

  const wide = TL.days > 28;
  const scale = h('div', { class: 'tl-scale' }, ...days.map((k, i) => {
    const d = parseDateKey(k);
    const first = i === 0 || d.getDate() === 1 || (d.getDay() === 1 && !wide);
    return h('span', { class: 'tl-day' + (k === today ? ' today' : '') + (isWorkday(k) ? '' : ' wkend') + (d.getDay() === 1 ? ' mon' : '') },
      first ? h('b', {}, d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) : null,
      wide ? null : h('i', {}, String(d.getDate())));
  }));

  const projects = list.filter((p) => p.status !== 'done' && (!TL.flagged || p.steps.some((s) => !s.done && s.flag))).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const rows = projects.map((p) => {
    const dated = p.steps.filter((s) => stepSpan(s)).sort((a, b) => stepSpan(a).start.localeCompare(stepSpan(b).start));
    const lanes = packLanes(dated);
    const { done, total } = progressOf(p);
    const flag = projectFlag(p);
    const track = h('div', { class: 'tl-track' });
    track.style.setProperty('--lanes', lanes);
    if (p.due && p.due >= from && p.due <= to) {
      const m = h('span', { class: 'tl-due', title: 'Project due ' + shortDay(p.due) });
      m.style.setProperty('--s', daysBetween(from, p.due));
      track.append(m);
    }
    const crit = TL.crit ? criticalIds(p) : new Set();
    for (const s of dated) {
      if (TL.plan && s.bs && !s.ms) {
        const g = h('span', { class: 'tl-base', 'aria-hidden': 'true' });
        g.style.setProperty('--s', daysBetween(from, s.bs)); g.style.setProperty('--e', daysBetween(from, s.be)); g.style.setProperty('--lane', s._lane);
        track.append(g);
      }
      track.append(tlBar(p, s, from, crit.has(s.id)));
    }
    if (dated.some((s) => s.after || (s.flag && s.flag.by && s.flag.by.startsWith('s:' + p.id + ':')))) { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'tl-links'); svg.setAttribute('aria-hidden', 'true'); svg.dataset.pid = p.id; track.append(svg); }
    const undated = p.steps.length - dated.length;
    const drift = Math.max(0, ...p.steps.map(behindPlan));
    const broken = p.steps.filter((s) => linkBroken(p, s)).length;
    return h('div', { class: 'tl-row area-' + p.area },
      h('button', { class: 'tl-label', type: 'button', onclick: () => openProject(p.id) },
        h('span', { class: 'tl-dot', 'aria-hidden': 'true' }),
        h('span', { class: 'tl-title' }, p.title),
        h('span', { class: 'tl-sub' }, p.due ? 'Due ' + shortDay(p.due) : 'No due date'),
        h('span', { class: 'tl-sub' }, total ? `${done} of ${total} finished` : 'No steps yet', undated ? ` · ${undated} undated` : ''),
        flag ? h('span', { class: 'tl-flag ' + flag[0] }, flag[1]) : null,
        drift > 0 ? h('span', { class: 'tl-flag risk' }, `${drift}d behind plan`) : null,
        broken ? h('span', { class: 'tl-flag late', title: 'A step starts before the step it waits for has finished' }, broken === 1 ? 'Order clash' : `${broken} order clashes`) : null),
      track);
  });

  const body = h('div', { class: 'tl-body' }, ...rows);
  const ti = daysBetween(from, today);
  if (ti >= 0 && ti < TL.days) {
    const line = h('span', { class: 'tl-now', 'aria-hidden': 'true' });
    line.style.setProperty('--s', ti);
    body.append(line);
  }
  if (!rows.length) body.append(h('p', { class: 'muted tl-empty' }, 'No open projects here. Give project steps a date and they show up as bars.'));
  box.replaceChildren(head, h('div', { class: 'tl-scroll' }, h('div', { class: 'tl-grid' }, h('div', { class: 'tl-corner' }), scale), body), workloadStrip(from, days));
  requestAnimationFrame(drawLinks);
  if (!tlObserver && window.ResizeObserver) { tlObserver = new ResizeObserver(() => requestAnimationFrame(drawLinks)); tlObserver.observe(box); }
}
/* Arrows from the end of a step to the start of the step that waits on it, measured from the bars on screen. */
let tlObserver = null;
const SVGNS = 'http://www.w3.org/2000/svg';
function drawLinks() {
  for (const svg of $$('#proj-timeline .tl-links')) {
    const p = getProject(svg.dataset.pid), track = svg.parentNode;
    if (!p || !track) continue;
    const W = track.clientWidth, H = track.clientHeight;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.replaceChildren();
    const defs = document.createElementNS(SVGNS, 'defs');
    defs.innerHTML = '<marker id="tl-arr-' + p.id + '" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill="context-stroke"/></marker>';
    svg.append(defs);
    const bars = new Map([...track.querySelectorAll('.tl-bar')].map((b) => [b.dataset.sid, b]));
    for (const s of p.steps) {
      const a = s.after && bars.get(s.after), b = bars.get(s.id);
      if (!a || !b) continue;
      const x1 = a.offsetLeft + a.offsetWidth, y1 = a.offsetTop + a.offsetHeight / 2;
      const x2 = b.offsetLeft, y2 = b.offsetTop + b.offsetHeight / 2;
      const mid = Math.max(x1 + 8, Math.min(x2 - 8, x1 + 14));
      const d = x2 > x1 + 12 ? `M${x1} ${y1}H${mid}V${y2}H${x2 - 2}` : `M${x1} ${y1}h8V${(y1 + y2) / 2}H${x2 - 10}V${y2}H${x2 - 2}`;
      const path = document.createElementNS(SVGNS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', 'tl-link' + (linkBroken(p, s) ? ' bad' : ''));
      path.setAttribute('marker-end', `url(#tl-arr-${p.id})`);
      svg.append(path);
    }
    for (const s of p.steps) { // a step blocked by another step: dashed line from the blocker
      const m = !s.done && s.flag && s.flag.by && s.flag.by.match(/^s:([\w-]+):([\w-]+)$/);
      const a = m && m[1] === p.id && bars.get(m[2]), b = bars.get(s.id);
      if (!a || !b) continue;
      const x1 = a.offsetLeft + a.offsetWidth / 2, y1 = a.offsetTop + a.offsetHeight, x2 = b.offsetLeft + 6, y2 = b.offsetTop + b.offsetHeight / 2;
      const path = document.createElementNS(SVGNS, 'path');
      path.setAttribute('d', `M${x1} ${y1}V${y2}H${x2 - 2}`);
      path.setAttribute('class', 'tl-link blockline');
      path.setAttribute('marker-end', `url(#tl-arr-${p.id})`);
      svg.append(path);
    }
  }
}

function tlBar(p, s, from, critical) {
  const sp = stepSpan(s);
  const s0 = daysBetween(from, sp.start), e0 = daysBetween(from, sp.end);
  const n = daysBetween(sp.start, sp.end) + 1;
  const wait = s.after && p.steps.find((x) => x.id === s.after), drift = behindPlan(s);
  const label = `${s.ms ? 'Milestone ' : ''}${s.text}: ${shortDay(sp.start)}${n > 1 ? ' – ' + shortDay(sp.end) : ''}${s.who ? ', ' + s.who : ''}${s.done ? ', done' : ''}${wait ? ', after ' + wait.text : ''}${drift > 0 ? `, ${drift} days behind plan` : drift < 0 ? `, ${-drift} days ahead of plan` : ''}${critical ? ', on the critical path' : ''}. Arrow keys move it, Shift with arrows changes its length.`;
  const bar = h('button', { type: 'button', class: 'tl-bar' + (s.done ? ' done' : '') + (!s.done && s.due && s.due < dateKey() ? ' late' : '') + (s.ms ? ' ms' : '') + (critical ? ' crit' : '') + (linkBroken(p, s) ? ' clash' : '') + (!s.done && s.flag ? ' flag-' + s.flag.k : ''), 'aria-label': (!s.done && s.flag ? `${FLAG_KINDS[s.flag.k][1]}${s.flag.who ? ' ' + s.flag.who : ''}. ` : '') + label, title: label.split('. ')[0], dataset: { sid: s.id } },
    h('span', { class: 'tl-h l', 'aria-hidden': 'true' }),
    s.who ? avatar(s.who, ' tl-av') : null,
    h('span', { class: 'tl-txt' }, s.text),
    drift > 0 ? h('span', { class: 'tl-est tl-drift' }, '+' + drift + 'd') : null,
    s.est ? h('span', { class: 'tl-est' }, fmtEst(s.est)) : null,
    s.done ? h('span', { class: 'tl-est' }, '✓') : null,
    h('span', { class: 'tl-h r', 'aria-hidden': 'true' }));
  bar.style.setProperty('--s', s0);
  bar.style.setProperty('--e', e0);
  bar.style.setProperty('--lane', s._lane);
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const hnd = e.target.closest('.tl-h');
    const mode = hnd ? (hnd.classList.contains('l') ? 'start' : 'end') : 'move';
    const track = bar.parentNode;
    const dayW = track.getBoundingClientRect().width / TL.days;
    const x0 = e.clientX;
    let delta = 0;
    bar._dragged = false;
    bar.setPointerCapture(e.pointerId);
    const move = (ev) => {
      if (Math.abs(ev.clientX - x0) > 4) bar._dragged = true;
      const d = Math.round((ev.clientX - x0) / dayW);
      if (d === delta) return;
      delta = d;
      let ns = s0, ne = e0;
      if (mode === 'move' || s.ms) { ns += d; ne += d; } else if (mode === 'end') ne = Math.max(s0, e0 + d); else ns = Math.min(e0, s0 + d);
      bar.style.setProperty('--s', ns);
      bar.style.setProperty('--e', ne);
      bar.classList.add('dragging');
    };
    const up = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
      bar.classList.remove('dragging');
      if (bar._dragged && delta) shiftStep(p.id, s.id, s.ms ? 'move' : mode, delta);
      else if (bar._dragged) { bar.style.setProperty('--s', s0); bar.style.setProperty('--e', e0); }
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
  });
  bar.addEventListener('click', () => { if (bar._dragged) { bar._dragged = false; return; } openProject(p.id); });
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    shiftStep(p.id, s.id, e.shiftKey && !s.ms ? 'end' : 'move', e.key === 'ArrowLeft' ? -1 : 1, true);
  });
  return bar;
}

/* Move or resize a step; when it now ends later, the steps after it that would overlap slide along. */
function shiftStep(pid, sid, mode, delta, keepFocus) {
  const snap = undoSnapshot(['projects']);
  const p = getProject(pid);
  const idx = p ? p.steps.findIndex((x) => x.id === sid) : -1;
  if (idx < 0) return;
  const s = p.steps[idx];
  const sp = stepSpan(s);
  let { start, end } = sp;
  if (mode === 'move') { start = keyAdd(start, delta); end = keyAdd(end, delta); }
  else if (mode === 'end') { end = keyAdd(end, delta); if (end < start) end = start; }
  else { start = keyAdd(start, delta); if (start > end) start = end; }
  s.start = start; s.due = end;
  let moved = 0;
  if (end > sp.end) {
    let prevEnd = end;
    for (const x of p.steps.slice(idx + 1)) {
      const xs = x.done ? null : stepSpan(x);
      if (!xs || xs.start < sp.start) continue; // only steps that come after this one in time
      if (xs.start > prevEnd) break;
      const shift = daysBetween(xs.start, prevEnd) + 1;
      x.start = keyAdd(xs.start, shift);
      x.due = keyAdd(xs.end, shift);
      prevEnd = x.due;
      moved++;
    }
  }
  moved += linkPush(p, s.id);
  commit();
  const last = p.steps.reduce((m, x) => (!x.done && x.due && x.due > m ? x.due : m), '');
  let msg = `${s.text} now runs ${shortDay(start)}${start !== end ? ' – ' + shortDay(end) : ''}`;
  if (moved) msg += ` · ${moved} later step${moved > 1 ? 's' : ''} moved too`;
  const extra = p.due && last > p.due ? { label: 'Move project due to ' + shortDay(last), run: () => { const q = getProject(pid); if (q) { q.due = last; commit(); toast('Project due ' + shortDay(last)); } } } : null;
  if (extra) msg += ' · ends after the project is due';
  showUndo(msg, snap, extra);
  if (keepFocus) {
    const again = [...$$('#proj-timeline .tl-bar')].find((b) => b.getAttribute('aria-label').startsWith(s.text + ':'));
    if (again) again.focus();
  }
}

/* Team hours booked per day, under the timeline: stacked by project area. */
function workloadStrip(from, days) {
  const load = computeLoad(days.filter(isWorkday));
  const totals = new Map();
  for (const [, byDay] of load) for (const [d, v] of byDay) {
    const t = totals.get(d) || { mins: 0, areas: {} };
    t.mins += v.mins;
    for (const it of v.items) t.areas[it.area || 'personal'] = (t.areas[it.area || 'personal'] || 0) + it.mins;
    totals.set(d, t);
  }
  const people = Math.max(1, load.size);
  const cap = capHours() * 60 * people;
  const max = Math.max(cap, ...[...totals.values()].map((t) => t.mins));
  const bars = h('div', { class: 'tl-load' }, ...days.map((k) => {
    const t = totals.get(k);
    const col = h('span', { class: 'tl-load-col' + (t && t.mins > cap ? ' over' : ''), title: t ? `${shortDay(k)}: ${fmtHrs(t.mins)} h booked` : shortDay(k) });
    if (t) for (const a of AREA_KEYS) if (t.areas[a]) {
      const seg = h('i', { class: 'area-' + a });
      seg.style.setProperty('--h', (t.areas[a] / max * 100).toFixed(1) + '%');
      col.append(seg);
    }
    return col;
  }));
  bars.style.setProperty('--cap', (cap / max * 100).toFixed(1) + '%');
  return h('div', { class: 'tl-grid tl-load-row' },
    h('div', { class: 'tl-label static' }, h('span', { class: 'tl-title' }, 'Hours booked'), h('span', { class: 'tl-sub' }, `per day · ${capHours()} h each for ${people} ${people === 1 ? 'person' : 'people'}`)),
    bars);
}

/* ================= Workload ================= */
const WL = { sel: null };
/* Map person -> Map day -> { mins, items }. Steps spread their estimate over their working days;
   tasks count on their due day. Anything already late lands on the first day shown. */
function computeLoad(days) {
  const out = new Map();
  if (!days.length) return out;
  const first = days[0], set = new Set(days);
  const snapDay = (k) => (k < first ? first : nextWorkday(k));
  const add = (who, day, mins, item) => {
    if (!set.has(day)) return;
    const key = [...out.keys()].find((n) => sameName(n, who)) || who;
    if (!out.has(key)) out.set(key, new Map());
    const m = out.get(key);
    const cell = m.get(day) || { mins: 0, items: [] };
    cell.mins += mins;
    cell.items.push({ ...item, mins });
    m.set(day, cell);
  };
  for (const p of scoped(state.projects)) {
    if (p.status === 'done') continue;
    for (const s of p.steps) {
      if (s.done || !s.est || !s.who) continue;
      const sp = stepSpan(s);
      if (!sp) continue;
      const a = snapDay(sp.start), b = snapDay(sp.end) < a ? a : snapDay(sp.end);
      const span = [];
      for (let d = a; d <= b && span.length < 400; d = keyAdd(d, 1)) if (isWorkday(d)) span.push(d);
      if (!span.length) span.push(a);
      const per = s.est / span.length;
      for (const d of span) add(s.who, d, per, { kind: 'step', pid: p.id, sid: s.id, label: s.text, project: p.title, area: p.area });
    }
  }
  for (const t of state.tasks) {
    if (t.done || !t.est || !t.due) continue;
    add('Me', snapDay(t.due), t.est, { kind: 'task', tid: t.id, label: t.text, project: 'Task', area: t.area || 'personal' });
  }
  return out;
}
function loadLevel(mins) {
  const r = mins / (capHours() * 60);
  return !mins ? 'l0' : r > 1.0001 ? 'over' : r > 0.85 ? 'l3' : r > 0.5 ? 'l2' : 'l1';
}
function workloadPeople(load) {
  const names = ['Me', ...allPeople().filter((n) => n !== 'Me')];
  for (const n of load.keys()) if (!names.some((x) => sameName(x, n))) names.push(n);
  return names.slice(0, 16);
}
function renderWorkload() {
  const box = $('#proj-workload');
  const days = workdaysFrom(dateKey(), 10);
  const load = computeLoad(days);
  const people = workloadPeople(load);
  const cell = (who, d) => { const k = [...load.keys()].find((n) => sameName(n, who)); return (k && load.get(k).get(d)) || { mins: 0, items: [] }; };
  if (WL.sel && !days.includes(WL.sel.day)) WL.sel = null;
  if (!WL.sel) {
    for (const who of people) { const d = days.find((x) => cell(who, x).mins > capHours() * 60); if (d) { WL.sel = { who, day: d }; break; } }
  }
  const booked = [...load.values()].reduce((n, m) => n + [...m.values()].reduce((a, c) => a + c.mins, 0), 0);
  const overPeople = people.filter((who) => days.some((d) => cell(who, d).mins > capHours() * 60));
  const noEst = scoped(state.projects).filter((p) => p.status !== 'done').reduce((n, p) => n + p.steps.filter((s) => !s.done && s.who && stepSpan(s) && !s.est).length, 0)
    + scoped(state.tasks).filter((t) => !t.done && t.due && !t.est).length;

  const grid = h('div', { class: 'wl-grid', role: 'grid', 'aria-label': 'Hours booked per person per day' },
    h('div', { class: 'wl-corner', role: 'columnheader' }),
    ...days.map((d) => { const x = parseDateKey(d); return h('div', { class: 'wl-dayh' + (d === dateKey() ? ' today' : ''), role: 'columnheader' }, h('span', {}, x.toLocaleDateString(undefined, { weekday: 'short' })), h('b', {}, String(x.getDate()))); }),
    ...people.flatMap((who) => [
      h('div', { class: 'wl-person', role: 'rowheader' }, avatar(who), h('span', {}, h('strong', {}, who), h('small', {}, capHours() + ' h a day'))),
      ...days.map((d) => {
        const c = cell(who, d);
        const sel = WL.sel && sameName(WL.sel.who, who) && WL.sel.day === d;
        return h('button', { type: 'button', role: 'gridcell', class: 'wl-cell ' + loadLevel(c.mins) + (sel ? ' sel' : ''),
          'aria-label': `${who}, ${shortDay(d)}: ${c.mins ? fmtHrs(c.mins) + ' of ' + capHours() + ' hours' : 'free'}`,
          'aria-pressed': String(!!sel),
          onclick: () => { WL.sel = { who, day: d }; renderWorkload(); } }, c.mins ? String(fmtHrs(c.mins)) : '');
      }),
    ]));

  let detail = h('div', { class: 'wl-detail empty' }, h('p', { class: 'muted' }, 'Pick a day to see what fills it and who has room to help.'));
  if (WL.sel) {
    const { who, day } = WL.sel;
    const c = cell(who, day);
    const cap = capHours() * 60;
    const others = people.filter((n) => !sameName(n, who)).map((n) => ({ n, free: cap - cell(n, day).mins })).sort((a, b) => b.free - a.free);
    const meter = h('div', { class: 'wl-meter' + (c.mins > cap ? ' over' : '') }, h('i'));
    meter.firstChild.style.setProperty('--w', Math.min(100, c.mins / cap * 100).toFixed(1) + '%');
    const roomy = others.filter((o) => o.free > 0);
    detail = h('div', { class: 'wl-detail' },
      h('div', { class: 'wl-d-head' }, avatar(who), h('div', {}, h('strong', {}, who), h('small', { class: 'muted' }, parseDateKey(day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })))),
      h('p', { class: 'wl-big' }, h('b', {}, String(fmtHrs(c.mins))), h('span', {}, ` of ${capHours()} h`),
        h('small', { class: c.mins > cap ? 'over' : '' }, c.mins > cap ? `${fmtHrs(c.mins - cap)} h over` : `${fmtHrs(cap - c.mins)} h free`)),
      meter,
      h('div', { class: 'wl-cols' },
        h('div', {}, h('h4', {}, 'What fills it'),
          c.items.length ? h('ul', { class: 'wl-items' }, ...c.items.map((it) => h('li', { class: 'area-' + it.area },
            h('span', { class: 'wl-it-dot', 'aria-hidden': 'true' }),
            h('button', { type: 'button', class: 'link wl-it', onclick: () => (it.kind === 'task' ? openTask(it.tid) : openProject(it.pid)) },
              h('strong', {}, it.label), h('small', { class: 'muted' }, it.project)),
            h('span', { class: 'meta' }, fmtHrs(it.mins) + ' h'),
            it.kind === 'step' && roomy.length ? handTo(it, who, roomy) : null))) : h('p', { class: 'muted small' }, 'Nothing booked with an estimate.')),
        h('div', {}, h('h4', {}, 'Who has room that day'),
          others.length ? h('ul', { class: 'wl-room' }, ...others.map((o) => h('li', {}, h('span', {}, o.n), h('span', { class: o.free < 0 ? 'meta over' : 'meta' }, o.free < 0 ? fmtHrs(-o.free) + ' h over' : fmtHrs(o.free) + ' h')))) : h('p', { class: 'muted small' }, 'Add people to a project to share the load.'))));
  }

  const capInput = h('input', { type: 'number', min: '1', max: '16', step: '1', value: String(capHours()), class: 'wl-cap', 'aria-label': 'Hours in a full day',
    onchange: (e) => { const v = Math.max(1, Math.min(16, Math.round(Number(e.target.value)) || 8)); state.settings.dayHours = v; commit(); } });
  box.replaceChildren(...[
    h('div', { class: 'wl-head' },
      h('div', {}, h('h3', {}, 'Next 10 working days'),
        h('p', { class: 'muted small' }, `${fmtHrs(booked)} of ${capHours() * people.length * 10} h booked · ` + (overPeople.length ? overPeople.map((n) => n === 'Me' ? 'you' : n).join(', ') + ' over on some days' : 'nobody over'))),
      h('label', { class: 'wl-cap-label small' }, 'Hours in a full day ', capInput),
      h('div', { class: 'wl-legend small muted', 'aria-hidden': 'true' }, 'Free', h('i', { class: 'l1' }), h('i', { class: 'l2' }), h('i', { class: 'l3' }), h('i', { class: 'over' }), 'Over')),
    h('div', { class: 'wl-scroll' }, grid),
    detail,
    noEst ? h('p', { class: 'muted small wl-note' }, `${noEst} dated task${noEst > 1 ? 's or steps have' : ' or step has'} no estimate yet, so ${noEst > 1 ? 'they aren\u2019t' : 'it isn\u2019t'} counted. Add one in the task or project.`) : null,
  ].filter(Boolean));
}
function handTo(it, from, roomy) {
  const sel = h('select', { class: 'wl-hand', 'aria-label': 'Hand "' + it.label + '" to',
    onchange: (e) => {
      const to = e.target.value;
      if (!to) return;
      withUndo(`${it.label} handed to ${to}`, ['projects'], () => {
        const p = getProject(it.pid);
        const s = p && p.steps.find((x) => x.id === it.sid);
        if (!s) return;
        s.who = to;
        if (!p.people.some((x) => sameName(x.name, to)) && to !== 'Me' && p.people.length < 30) p.people.push({ id: uid(), name: to, role: '' });
      });
    } },
  h('option', { value: '' }, 'Hand to…'), ...roomy.map((o) => h('option', { value: o.n }, `${o.n} (${fmtHrs(o.free)} h free)`)));
  return sel;
}

/* ================= Status line on Today ================= */
function renderPlanStatus() {
  const el = $('#plan-status');
  if (!el) return;
  const today = dateKey();
  const bits = [];
  const late = [];
  for (const p of scoped(state.projects)) if (p.status !== 'done') for (const s of p.steps) if (!s.done && s.due && s.due < today) late.push({ p, s, n: daysBetween(s.due, today) });
  late.sort((a, b) => b.n - a.n);
  if (late.length) {
    const f = late[0];
    bits.push(h('button', { type: 'button', class: 'ps-bit late', onclick: () => { location.hash = '#projects'; openProject(f.p.id); } },
      `${f.s.text} ${f.n} day${f.n > 1 ? 's' : ''} late`, late.length > 1 ? ` (+${late.length - 1} more)` : ''));
  }
  const days = workdaysFrom(today, 5);
  const load = computeLoad(days);
  const cap = capHours() * 60;
  for (const [who, m] of [...load].sort((a, b) => (a[0] === 'Me' ? -1 : b[0] === 'Me' ? 1 : 0))) {
    const over = days.filter((d) => (m.get(d) || { mins: 0 }).mins > cap);
    if (!over.length) continue;
    const name = who === 'Me' ? 'You\u2019re' : who + ' is';
    const when = over.length === 1 ? 'on ' + parseDateKey(over[0]).toLocaleDateString(undefined, { weekday: 'long' }) : `on ${over.length} days`;
    bits.push(h('button', { type: 'button', class: 'ps-bit over', onclick: () => { PV.view = 'workload'; WL.sel = { who, day: over[0] }; location.hash = '#projects'; renderProjects(); } }, `${name} over ${when}`));
    if (bits.length >= 3) break;
  }
  el.hidden = !bits.length;
  el.replaceChildren(...bits.flatMap((b, i) => (i ? [h('span', { class: 'ps-sep', 'aria-hidden': 'true' }, '·'), b] : [b])));
}

/* ================= Search everything ================= */
const PAGE_NAMES = { today: 'Today', calendar: 'Calendar', projects: 'Projects', mindmap: 'Mind Map', brain: 'Brain', journal: 'Journal', insights: 'Insights', entertainment: 'Watch & Play', music: 'Music', youtube: 'YouTube', research: 'Research', itlab: 'IT Lab', files: 'Files' };
const SR = { items: [], idx: 0 };
function searchIndex() {
  const out = [];
  for (const [v, name] of Object.entries(PAGE_NAMES)) out.push({ kind: 'Page', text: name, sub: 'Go to page', go: () => { location.hash = '#' + v; } });
  for (const t of state.tasks) out.push({ kind: t.done ? 'Done task' : 'Task', text: t.text, sub: t.due ? 'Due ' + shortDay(t.due) : '', go: () => { location.hash = '#today'; openTask(t.id); } });
  for (const n of state.notes) out.push({ kind: 'Note', text: n.title, sub: (n.body || '').replace(/\s+/g, ' ').slice(0, 90), extra: n.body + ' ' + n.tags.join(' '), go: () => { location.hash = '#brain'; openNote(n.id); } });
  for (const p of state.projects) {
    out.push({ kind: 'Project', text: p.title, sub: p.goal.slice(0, 90), extra: p.people.map((x) => x.name).join(' '), go: () => { location.hash = '#projects'; openProject(p.id); } });
    for (const s of p.steps) out.push({ kind: 'Step', text: s.text, sub: p.title + (s.who ? ' · ' + s.who : ''), go: () => { location.hash = '#projects'; openProject(p.id); } });
  }
  for (const j of state.journal || []) out.push({ kind: 'Journal', text: j.text.replace(/\s+/g, ' ').slice(0, 70), sub: new Date(j.at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }), extra: j.text, go: () => { location.hash = '#journal'; if (typeof journalFocus === 'function') journalFocus(j.id); } });
  for (const r of state.resources || []) out.push({ kind: 'Link', text: r.title, sub: r.url, go: () => { location.hash = '#research'; } });
  return out;
}
function runSearch(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = $('#search-results');
  if (!words.length) { SR.items = []; list.replaceChildren(h('li', { class: 'muted small sr-tip' }, 'Find tasks, notes, projects, steps, links and pages. ↑ ↓ to move, Enter to open.')); return; }
  const scored = [];
  for (const it of searchIndex()) {
    const title = it.text.toLowerCase();
    const all = (title + ' ' + (it.sub || '') + ' ' + (it.extra || '')).toLowerCase();
    if (!words.every((w) => all.includes(w))) continue;
    const score = (title.startsWith(words[0]) ? 0 : title.includes(words[0]) ? 1 : 2) + (it.kind === 'Done task' ? 1 : 0);
    scored.push([score, it]);
  }
  scored.sort((a, b) => a[0] - b[0]);
  SR.items = scored.slice(0, 30).map((x) => x[1]);
  SR.idx = 0;
  if (!SR.items.length) { list.replaceChildren(h('li', { class: 'muted small sr-tip' }, 'Nothing matches “' + q.trim() + '”.')); return; }
  list.replaceChildren(...SR.items.map((it, i) => h('li', { role: 'option', id: 'sr-' + i, class: i === 0 ? 'active' : '', 'aria-selected': String(i === 0),
    onclick: () => openResult(i), onmousemove: () => markResult(i) },
  h('span', { class: 'sr-kind' }, it.kind), h('span', { class: 'sr-main' }, h('strong', {}, it.text), it.sub ? h('small', { class: 'muted' }, it.sub) : null))));
  $('#search-input').setAttribute('aria-activedescendant', 'sr-0');
}
function markResult(i) {
  SR.idx = i;
  $$('#search-results li[role=option]').forEach((li, j) => { li.classList.toggle('active', j === i); li.setAttribute('aria-selected', String(j === i)); });
  const li = $('#sr-' + i);
  if (li) { li.scrollIntoView({ block: 'nearest' }); $('#search-input').setAttribute('aria-activedescendant', 'sr-' + i); }
}
function openResult(i) {
  const it = SR.items[i];
  if (!it) return;
  $('#search-dialog').close();
  it.go();
}
function openSearch() {
  const d = $('#search-dialog');
  if (!d.open) d.showModal();
  const inp = $('#search-input');
  inp.value = '';
  runSearch('');
  inp.focus();
}

/* ================= Accent colors (this device only) ================= */
const ACCENTS = { '': 'Theme', sun: 'Sun', sky: 'Sky', mint: 'Mint', lilac: 'Lilac', rose: 'Rose' };
function getAccent() { try { const a = localStorage.getItem('secondbrain.accent') || ''; return a in ACCENTS ? a : ''; } catch { return ''; } }
function applyAccent() {
  const a = getAccent();
  if (a) document.documentElement.dataset.accent = a; else delete document.documentElement.dataset.accent;
  $$('#accent-options button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.accent === a)));
}
function setAccent(a) {
  try { if (a) localStorage.setItem('secondbrain.accent', a); else localStorage.removeItem('secondbrain.accent'); } catch { /* storage unavailable */ }
  applyAccent();
}

/* ================= Puffed cards (this device only) ================= */
// A card style that works with every theme: matte raised slabs, puffed buttons, pressed-in text boxes.
function getPuff() { try { return localStorage.getItem('secondbrain.puff') === '1'; } catch { return false; } }
function applyPuff() {
  const on = getPuff();
  document.documentElement.toggleAttribute('data-puff', on);
  const t = $('#puff-toggle'); if (t) t.checked = on;
}
function setPuff(on) {
  try { if (on) localStorage.setItem('secondbrain.puff', '1'); else localStorage.removeItem('secondbrain.puff'); } catch { /* storage unavailable */ }
  applyPuff();
}

/* ================= Start ================= */
function initPlan() {
  const acc = $('#accent-options');
  if (acc) acc.replaceChildren(...Object.entries(ACCENTS).map(([k, name]) => h('button', { type: 'button', role: 'radio', class: 'accent-opt acc-' + (k || 'theme'), dataset: { accent: k }, 'aria-checked': 'false', onclick: () => setAccent(k) },
    h('span', { class: 'acc-sw', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', {}, name))));
  applyAccent();
  const pt = $('#puff-toggle'); if (pt) pt.addEventListener('change', () => setPuff(pt.checked));
  applyPuff();
  $('#undo-btn').addEventListener('click', runUndo);
  $('#undo-close').addEventListener('click', hideUndo);
  $$('.search-open').forEach((b) => b.addEventListener('click', openSearch));
  const inp = $('#search-input');
  inp.addEventListener('input', () => runSearch(inp.value));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (SR.items.length) markResult((SR.idx + (e.key === 'ArrowDown' ? 1 : SR.items.length - 1)) % SR.items.length); }
    else if (e.key === 'Enter') { e.preventDefault(); openResult(SR.idx); }
  });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    if (((e.ctrlKey || e.metaKey) && e.key === '/') || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector('dialog[open]'))) {
      e.preventDefault();
      openSearch();
    }
  });
  renderPlanStatus();
  if (PV.view === 'timeline' || PV.view === 'workload') renderProjects();
}
window.renderPlanStatus = renderPlanStatus;
initPlan();
