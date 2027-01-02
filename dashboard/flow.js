/* Workflow controls: Waiting and Blocked flags on tasks and project steps, the filter bars
   (Today tasks, Projects, Calendar), extra words in the add bar, and the automation rules.
   Research and decisions: docs/time-management-research.md, round 3.
   Uses helpers from app.js (h, $, $$, state, commit, save, toast, showUndo, undoSnapshot, uid,
   dateKey, addDays, parseDateKey, scoped, AREAS, AREA_KEYS, FLAG_KINDS, FLAG_WHY, normFlag,
   EST_VALUES, fmtEst, REPEAT_OPTIONS, newTask, armReminder) and projects.js (getProject, PV,
   visibleProjects, renderProjects, openProject, allPeople, saveProjFilters). */
'use strict';

const flowGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const flowSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* kept for this visit */ } };

/* ---------------- References: "t:<task>" or "s:<project>:<step>" ---------------- */
function resolveRef(ref) {
  const m = String(ref || '').match(/^(?:t:([\w-]+)|s:([\w-]+):([\w-]+))$/);
  if (!m) return null;
  if (m[1]) { const t = state.tasks.find((x) => x.id === m[1]); return t ? { kind: 'task', item: t, label: t.text, done: t.done } : null; }
  const p = state.projects.find((x) => x.id === m[2]);
  const s = p && p.steps.find((x) => x.id === m[3]);
  return s ? { kind: 'step', item: s, p, label: s.text, done: s.done || p.status === 'done' } : null;
}
/* Everything open that carries a flag, in the current Work/Personal scope. */
function flaggedItems() {
  const out = [];
  for (const t of scoped(state.tasks)) if (!t.done && t.flag) out.push({ ref: 't:' + t.id, item: t, label: t.text });
  for (const p of scoped(state.projects)) {
    if (p.status === 'done') continue;
    for (const s of p.steps) if (!s.done && s.flag) out.push({ ref: `s:${p.id}:${s.id}`, item: s, p, label: s.text });
  }
  return out.sort((a, b) => a.item.flag.since - b.item.flag.since);
}
const flagAge = (f) => { const d = Math.floor((Date.now() - f.since) / DAY_MS); return d < 1 ? 'today' : d + 'd'; };
function flagText(f) {
  const [, name] = FLAG_KINDS[f.k];
  const by = f.by && resolveRef(f.by);
  return `${name}${f.k === 'wait' && f.who ? ' ' + f.who : ''}${by ? ' by “' + by.label + '”' : ''}${f.why ? ' · ' + f.why : ''}${f.note ? ' · ' + f.note : ''} · since ${new Date(f.since).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${f.follow ? ' · follow up ' + parseDateKey(f.follow).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''}`;
}

/* ---------------- Setting and clearing ---------------- */
function setFlag(item, f) {
  const keep = item.flag && item.flag.k === f.k ? item.flag.since : Date.now(); // changing the details keeps its age
  const n = normFlag({ ...f, since: keep });
  if (n) item.flag = n;
}
function clearFlag(item) {
  const f = item.flag;
  if (!f) return;
  item.held = [...(item.held || []), { k: f.k, from: f.since, to: Date.now(), ...(f.why ? { why: f.why } : {}) }].slice(-8);
  delete item.flag;
}

/* ---------------- Badges and buttons ---------------- */
function flagBadge(item, ref) {
  const f = item.flag;
  if (!f) return null;
  const [ic] = FLAG_KINDS[f.k];
  const due = f.k === 'wait' && f.follow && f.follow <= dateKey();
  return h('button', { type: 'button', class: `flag-badge ${f.k}${due ? ' follow' : ''}`, title: flagText(f) + '. Click to change', 'aria-label': flagText(f) + '. Change',
    onclick: (e) => { e.stopPropagation(); openFlag(ref); } },
  h('span', { 'aria-hidden': 'true' }, ic), f.k === 'wait' && f.who ? h('span', { class: 'flag-who' }, f.who) : null, h('span', { class: 'flag-age' }, flagAge(f)));
}
function flagButton(item, ref) {
  const f = item.flag;
  return h('button', { class: 'icon-btn pd-flag' + (f ? ' on ' + f.k : ''), type: 'button', 'aria-pressed': String(!!f),
    title: f ? flagText(f) : 'Mark as waiting on someone or blocked', 'aria-label': f ? flagText(f) : 'Waiting or blocked',
    onclick: () => openFlag(ref) }, iconEl('i-flag'));
}
function iconEl(id) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  svg.setAttribute('class', 'ic'); svg.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#' + id); svg.append(u);
  return svg;
}
function flagCountChip(steps) {
  if (!steps.length) return null;
  const b = steps.filter((s) => s.flag.k === 'block').length, w = steps.length - b;
  return h('p', { class: 'proj-flags' }, b ? h('span', { class: 'flag-badge block' }, `⛔ ${b} blocked`) : null, w ? h('span', { class: 'flag-badge wait' }, `⏳ ${w} waiting`) : null);
}
function renderTeFlag(t) {
  const f = t.flag;
  $('#te-flag-text').textContent = f ? flagText(f) : 'Waiting on someone or blocked?';
  $('#te-flag').classList.toggle('on', !!f);
  $('#te-flag').dataset.ref = 't:' + t.id;
}

/* ---------------- The flag dialog ---------------- */
let flagRef = '', flagKind = 'wait';
function openFlag(ref) {
  const r = resolveRef(ref);
  if (!r) return;
  flagRef = ref;
  const f = r.item.flag;
  flagKind = f ? f.k : 'wait';
  $('#flag-item').textContent = (r.kind === 'step' ? `Step in “${r.p.title}”: ` : 'Task: ') + r.label;
  $('#flag-who').value = f && f.who ? f.who : '';
  $('#flag-follow').value = f && f.follow ? f.follow : (f ? '' : dateKey(addDays(new Date(), 3)));
  $('#flag-note').value = f && f.note ? f.note : '';
  $('#flag-why').replaceChildren(h('option', { value: '' }, 'Choose a reason (optional)'), ...FLAG_WHY.map((w) => h('option', { value: w }, w)));
  $('#flag-why').value = f && f.why ? f.why : '';
  // What it can be blocked by: open tasks, and open steps of the same project
  const opts = [h('option', { value: '' }, 'Nothing in particular')];
  if (r.kind === 'step') for (const s of r.p.steps) if (s !== r.item && !s.done) opts.push(h('option', { value: `s:${r.p.id}:${s.id}` }, 'Step: ' + s.text.slice(0, 60)));
  for (const t of scoped(state.tasks)) if (!t.done && t !== r.item) opts.push(h('option', { value: 't:' + t.id }, 'Task: ' + t.text.slice(0, 60)));
  $('#flag-by').replaceChildren(...opts.slice(0, 120));
  $('#flag-by').value = f && f.by ? f.by : '';
  const names = typeof allPeople === 'function' ? allPeople() : [];
  $('#flag-people').replaceChildren(...names.map((n) => h('option', { value: n })));
  $('#flag-clear').hidden = !f;
  renderFlagKind();
  const dlg = $('#flag-dialog');
  if (!dlg.open) dlg.showModal();
  (flagKind === 'wait' ? $('#flag-who') : $('#flag-by')).focus();
}
function renderFlagKind() {
  $$('#flag-kind button').forEach((b) => { const on = b.dataset.k === flagKind; b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); });
  $('#flag-wait-fields').hidden = flagKind !== 'wait';
  $('#flag-by-field').hidden = flagKind !== 'block';
  $('#flag-hint').textContent = flagKind === 'wait'
    ? (state.settings.auto.follow ? 'You\u2019ll get a reminder on the follow-up day.' : 'Follow-up reminders are switched off in Automation.')
    : (state.settings.auto.unblock ? 'If you pick what it\u2019s blocked by, finishing that clears this flag for you.' : 'Unblocking is switched off in Automation.');
}
function saveFlag() {
  const r = resolveRef(flagRef);
  if (!r) return;
  setFlag(r.item, { k: flagKind, who: flagKind === 'wait' ? $('#flag-who').value : '', follow: flagKind === 'wait' ? $('#flag-follow').value : '',
    by: flagKind === 'block' ? $('#flag-by').value : '', why: $('#flag-why').value, note: $('#flag-note').value });
  $('#flag-dialog').close();
  afterFlagChange(r);
  toast(flagKind === 'wait' ? 'Marked as waiting' : 'Marked as blocked');
}
function afterFlagChange(r) {
  commit();
  if (r.kind === 'task' && $('#task-dialog').open) renderTeFlag(r.item);
  if (r.kind === 'step' && $('#project-dialog').open && typeof renderDialog === 'function') renderDialog();
}

/* ---------------- Today: filter row, stuck strip, overdue offer ---------------- */
const TS_KEY = 'secondbrain.taskSlicers';
const TS = Object.assign({ high: false, stuck: false, est: false }, flowGet(TS_KEY, {}));
const TS_DEFS = [['high', '! High', 'Only high priority'], ['stuck', '⚑ Waiting or blocked', 'Only tasks that are waiting or blocked'], ['est', '⏱ Has estimate', 'Only tasks with a time estimate']];
const slicersOn = () => TS.high || TS.stuck || TS.est;
function taskSlicerOk(t) {
  return (!TS.high || t.priority === 'high') && (!TS.stuck || !!t.flag) && (!TS.est || t.est > 0);
}
function renderTaskSlicers(shown) {
  const box = $('#task-slicers');
  if (!box) return;
  const open = scoped(state.tasks).filter((t) => !t.done);
  const count = { high: open.filter((t) => t.priority === 'high').length, stuck: open.filter((t) => t.flag).length, est: open.filter((t) => t.est > 0).length };
  box.replaceChildren(h('span', { class: 'slicers-label muted small' }, 'Filter'),
    ...TS_DEFS.map(([k, label, title]) => h('button', { type: 'button', class: 'slicer' + (TS[k] ? ' active' : ''), 'aria-pressed': String(TS[k]), title,
      onclick: () => { TS[k] = !TS[k]; flowSet(TS_KEY, TS); renderTasks(); } }, label, h('span', { class: 'count' }, String(count[k])))),
    ...(typeof personChips === 'function' ? personChips(() => renderTasks()) : []),
    slicersOn() ? h('button', { type: 'button', class: 'link slicers-clear', onclick: () => { TS.high = TS.stuck = TS.est = false; flowSet(TS_KEY, TS); renderTasks(); } }, `Clear filters (${shown} shown)`) : '');
  renderStuckStrip();
  renderOverdueOffer();
}
function renderStuckStrip() {
  const box = $('#stuck-strip');
  const items = flaggedItems();
  box.hidden = !items.length;
  if (!items.length) { box.replaceChildren(); return; }
  const b = items.filter((x) => x.item.flag.k === 'block').length, w = items.length - b;
  const follow = items.filter((x) => x.item.flag.k === 'wait' && x.item.flag.follow && x.item.flag.follow <= dateKey()).length;
  box.replaceChildren(
    h('span', { class: 'stuck-head' }, iconEl('i-flag'), 'Stuck: ',
      [b && `${b} blocked`, w && `${w} waiting`].filter(Boolean).join(' · '), ` · oldest ${flagAge(items[0].item.flag)}`, follow ? h('strong', { class: 'stuck-follow' }, ` · ${follow} to follow up`) : null),
    h('span', { class: 'stuck-items' }, ...items.slice(0, 4).map((x) => h('button', { type: 'button', class: 'stuck-item ' + x.item.flag.k, title: flagText(x.item.flag), onclick: () => openFlag(x.ref) },
      FLAG_KINDS[x.item.flag.k][0] + ' ' + x.label.slice(0, 40), h('span', { class: 'flag-age' }, flagAge(x.item.flag)))),
    items.length > 4 ? h('span', { class: 'muted small' }, `+${items.length - 4} more`) : ''));
}
const OVERDUE_KEY = 'secondbrain.overdueOffer'; // the day the offer was answered (this device)
function overdueTasks() { const today = dateKey(); return scoped(state.tasks).filter((t) => !t.done && t.due && t.due < today && !t.flag); }
function renderOverdueOffer() {
  const box = $('#overdue-offer');
  const list = state.settings.auto.overdue && flowGet(OVERDUE_KEY, '') !== dateKey() ? overdueTasks() : [];
  box.hidden = !list.length;
  if (!list.length) { box.replaceChildren(); return; }
  box.replaceChildren(h('span', { class: 'grow' }, `${list.length} task${list.length === 1 ? ' is' : 's are'} overdue. Move ${list.length === 1 ? 'it' : 'them'} to today?`),
    h('button', { type: 'button', class: 'primary', onclick: () => moveOverdue(list) }, 'Move to today'),
    h('button', { type: 'button', class: 'ghost', onclick: () => { flowSet(OVERDUE_KEY, dateKey()); renderOverdueOffer(); } }, 'Not now'));
}
function moveOverdue(list) {
  const snap = undoSnapshot(['tasks']);
  const items = list.map((t) => ({ c: 'tasks', id: t.id, copy: JSON.parse(JSON.stringify(t)) }));
  const today = dateKey();
  for (const t of list) { t.due = today; t.alert = false; armReminder(t); }
  flowSet(OVERDUE_KEY, today);
  logAuto(`Moved ${list.length} overdue task${list.length === 1 ? '' : 's'} to today`, items);
  commit();
  showUndo(`Moved ${list.length} to today`, snap);
}

/* ---------------- Projects: more filters, with a summary of what's on ---------------- */
const PF_DUE = { overdue: 'Overdue', week: 'Due within a week', month: 'Due within a month', none: 'No due date' };
function renderProjFilters() {
  const st = $('#proj-status'), pr = $('#proj-prio'), du = $('#proj-due');
  if (!st) return;
  if (!st.options.length) {
    st.append(h('option', { value: '' }, 'Status'), h('option', { value: 'stuck', title: 'Waiting or blocked, or has a flagged step' }, '⚑ Stuck'), ...Object.entries(PROJECT_STATUS).map(([k, v]) => h('option', { value: k }, v)));
    pr.append(h('option', { value: '' }, 'Priority'), ...PRIORITIES.map((k) => h('option', { value: k }, k[0].toUpperCase() + k.slice(1))));
    du.append(h('option', { value: '' }, 'Due'), ...Object.entries(PF_DUE).map(([k, v]) => h('option', { value: k }, v)));
    const on = (el, key) => el.addEventListener('change', () => { PV[key] = el.value; saveProjFilters(); renderProjects(); });
    on(st, 'status'); on(pr, 'prio'); on(du, 'due');
  }
  st.value = PV.status; pr.value = PV.prio; du.value = PV.due;
  const chips = [];
  const chip = (label, clear) => chips.push(h('button', { type: 'button', class: 'applied-chip', 'aria-label': 'Remove filter: ' + label, onclick: () => { clear(); saveProjFilters(); renderProjects(); } }, label, h('span', { 'aria-hidden': 'true' }, ' ✕')));
  if (PV.area) chip(AREAS[PV.area] ? AREAS[PV.area][1] : PV.area, () => { PV.area = ''; });
  if (PV.person) chip('Person: ' + PV.person, () => { PV.person = ''; });
  if (PV.q.trim()) chip(`“${PV.q.trim()}”`, () => { PV.q = ''; $('#proj-search').value = ''; });
  if (PV.status) chip(PV.status === 'stuck' ? 'Stuck' : PROJECT_STATUS[PV.status], () => { PV.status = ''; });
  if (PV.prio) chip(PV.prio[0].toUpperCase() + PV.prio.slice(1) + ' priority', () => { PV.prio = ''; });
  if (PV.due) chip(PF_DUE[PV.due], () => { PV.due = ''; });
  const box = $('#proj-applied');
  box.hidden = !chips.length;
  if (!chips.length) { box.replaceChildren(); return; }
  const n = visibleProjects().length;
  box.replaceChildren(h('span', { class: 'muted small' }, `${n} project${n === 1 ? '' : 's'} shown ·`), ...chips,
    h('button', { type: 'button', class: 'link', onclick: () => { Object.assign(PV, { area: '', person: '', q: '', status: '', prio: '', due: '' }); $('#proj-search').value = ''; saveProjFilters(); renderProjects(); } }, 'Clear all'));
}

/* ---------------- Calendar: the legend is the filter ---------------- */
const CAL_KEY = 'secondbrain.calKinds';
const CAL_KINDS = [['task', '✓ Tasks'], ['appt', '🩺 Appointments'], ['event', '🕑 Events'], ['class', '🎓 Classes'], ['lesson', '📚 Lessons'], ['gcal', '📅 Google']];
const CK = Object.assign({ task: true, appt: true, event: true, class: true, lesson: true, gcal: true }, flowGet(CAL_KEY, {}));
const calShow = (k) => CK[k] !== false;
function renderCalKinds() {
  const box = $('#cal-kinds');
  if (!box) return;
  box.replaceChildren(...CAL_KINDS.filter(([k]) => k !== 'gcal' || (typeof gcData !== 'undefined' && gcData.cals.length)).map(([k, label]) => h('button', { type: 'button', class: 'cal-kind k-' + k + (calShow(k) ? ' active' : ''), 'aria-pressed': String(calShow(k)),
    title: (calShow(k) ? 'Hide ' : 'Show ') + label.slice(2).toLowerCase(), onclick: () => { CK[k] = !calShow(k); flowSet(CAL_KEY, CK); renderCalKinds(); renderCalendar(); } }, label)),
    ...(typeof personChips === 'function' ? personChips(() => { renderCalKinds(); renderCalendar(); }) : []));
}

/* ---------------- Insights: what held you up ---------------- */
function renderHeldUp(days) {
  const ul = $('#ins-held');
  if (!ul) return;
  const from = Date.now() - days * DAY_MS, now = Date.now();
  const by = new Map();
  const add = (why, k, a, b) => {
    const d = (Math.min(b, now) - Math.max(a, from)) / DAY_MS;
    if (d <= 0) return;
    const key = why || (k === 'wait' ? 'Waiting (no reason given)' : 'Blocked (no reason given)');
    const e = by.get(key) || { days: 0, n: 0 };
    e.days += d; e.n++; by.set(key, e);
  };
  const scan = (x) => { for (const hd of x.held || []) add(hd.why, hd.k, hd.from, hd.to); if (x.flag && !x.done) add(x.flag.why, x.flag.k, x.flag.since, now); };
  scoped(state.tasks).forEach(scan);
  scoped(state.projects).forEach((p) => p.steps.forEach(scan));
  const rows = [...by.entries()].sort((a, b) => b[1].days - a[1].days);
  const max = Math.max(1, ...rows.map((r) => r[1].days));
  ul.replaceChildren(...(rows.length ? rows.slice(0, 7).map(([why, e]) => {
    const bar = h('span', { class: 'ins-area-bar' }, h('span', { class: 'ins-area-name' }, why));
    bar.style.setProperty('--f', (e.days / max).toFixed(3));
    return h('li', { class: 'ins-area-row held' }, bar, h('span', { class: 'ins-area-val' }, (e.days < 10 ? e.days.toFixed(1) : Math.round(e.days)) + ' d'), h('span', { class: 'ins-area-pct' }, `${e.n}×`));
  }) : [h('li', { class: 'empty' }, 'Nothing has been waiting or blocked in this period.')]));
  $('#ins-held-note').textContent = rows.length ? `Days lost to each cause, from flagged tasks and project steps. The top one is usually the cheapest to fix first.` : '';
}

/* ---------------- Quick entry: priority, area, estimate, repeat, project, waiting ---------------- */
const QE = { ignore: new Set() };
function qeReset() { QE.ignore.clear(); }
const QE_REPEAT = [
  [/(?:^|\s)(every\s+day|daily)(?=[\s,.!?]|$)/i, 'daily'], [/(?:^|\s)(every\s+weekday|weekdays)(?=[\s,.!?]|$)/i, 'weekdays'],
  [/(?:^|\s)(every\s+other\s+week|every\s+2\s+weeks|biweekly|fortnightly)(?=[\s,.!?]|$)/i, 'biweekly'], [/(?:^|\s)(every\s+week|weekly)(?=[\s,.!?]|$)/i, 'weekly'],
  [/(?:^|\s)(every\s+3\s+months|quarterly)(?=[\s,.!?]|$)/i, 'quarterly'], [/(?:^|\s)(every\s+6\s+months|twice\s+a\s+year)(?=[\s,.!?]|$)/i, 'halfyearly'],
  [/(?:^|\s)(every\s+month|monthly)(?=[\s,.!?]|$)/i, 'monthly'], [/(?:^|\s)(every\s+year|yearly|annually)(?=[\s,.!?]|$)/i, 'yearly'],
];
const nearestEst = (m) => EST_VALUES.filter((v) => v > 0).reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a), 15);
function findProject(name) {
  const n = name.replace(/^"|"$/g, '').trim().toLowerCase();
  if (!n) return null;
  const open = scoped(state.projects).filter((p) => p.status !== 'done');
  return open.find((p) => p.title.toLowerCase() === n) || open.find((p) => p.title.toLowerCase().startsWith(n)) || open.find((p) => p.title.toLowerCase().includes(n)) || null;
}
/* Pulls the extras out of the text. Returns what's left for the date parser, what was found,
   and chips to show (each can be tapped to keep that word as plain text instead). */
function parseExtras(text) {
  let s = ' ' + String(text).replace(/\s+/g, ' ').trim() + ' ';
  const ex = {}, chips = [];
  const take = (key, re, fn) => {
    if (QE.ignore.has(key) || ex[key] !== undefined) return;
    const m = s.match(re);
    if (!m) return;
    const r = fn(m);
    if (r === false) return;
    s = s.replace(m[0], r && r.keep != null ? ' ' + r.keep + ' ' : ' ');
  };
  // Priority: !, !!, !high, !low, p1–p3, or the words "high priority", "urgent", "low priority"
  take('priority', /(?:^|\s)(!{1,3}|![a-z0-9]+|p[1-3])(?=\s)/i, (m) => {
    const t = m[1].toLowerCase();
    const v = /^(!{1,3}|!high|!h|!urgent|!1|p1)$/.test(t) ? 'high' : /^(!low|!l|!3|p3)$/.test(t) ? 'low' : /^(!normal|!2|p2)$/.test(t) ? 'normal' : '';
    if (!v) return false;
    ex.priority = v;
  });
  take('priority', /(?:^|\s)(high\s+priority|urgent|low\s+priority)(?=[\s,.!?])/i, (m) => { ex.priority = /^low/i.test(m[1]) ? 'low' : 'high'; });
  // Area: #work #home #personal #family, or "for work", "for home", "for family"
  take('area', /(?:^|\s)#(work|home|personal|family)(?=[\s,.!?])/i, (m) => { ex.area = m[1].toLowerCase(); });
  take('area', /(?:^|\s)for\s+(work|home|family)(?=[\s,.!?])/i, (m) => { ex.area = m[1].toLowerCase(); });
  // Estimate: 30m, 2h, 1.5h, ~45min, or "30 minutes", "2 hours", "an hour", "half an hour"
  take('est', /(?:^|\s)~?(\d+(?:\.\d+)?)\s?(m|min|mins|h|hr|hrs)(?=[\s,.!?])/i, (m) => { const v = parseFloat(m[1]) * (/^h/i.test(m[2]) ? 60 : 1); if (!(v > 0)) return false; ex.est = nearestEst(v); });
  take('est', /(?:^|\s)(?:for\s+)?(\d+(?:\.\d+)?|an?|one|half\s+an?)\s+(minutes?|hours?)(?=[\s,.!?])/i, (m) => {
    const q = m[1].toLowerCase(), n = /^half/.test(q) ? 0.5 : /^(a|an|one)$/.test(q) ? 1 : parseFloat(q);
    const v = n * (/^h/i.test(m[2]) ? 60 : 1);
    if (!(v > 0)) return false;
    ex.est = nearestEst(v);
  });
  // Repeat: "every Monday" repeats weekly and leaves "Monday" for the date; or every day / week / month…
  take('repeat', /(?:^|\s)every\s+(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|nesday|sday|urday|s?day)?(?=[\s,.!?])/i, (m) => { ex.repeat = 'weekly'; return { keep: m[1] + (m[2] || '') }; });
  for (const [re, v] of QE_REPEAT) take('repeat', re, () => { ex.repeat = v; });
  // Project: +Garage, +"Kitchen remodel", or "to project Garage"
  take('proj', /(?:^|\s)\+("[^"]{1,60}"|[^\s"]{1,60})(?=\s)/, (m) => { const p = findProject(m[1]); if (!p) { ex.projMiss = m[1].replace(/"/g, ''); return false; } ex.proj = p; });
  take('proj', /(?:^|\s)(?:to|in|for)\s+project\s+("[^"]{1,60}"|\S{1,60})(?=\s)/i, (m) => { const p = findProject(m[1]); if (!p) { ex.projMiss = m[1].replace(/"/g, ''); return false; } ex.proj = p; });
  // For: @Mia, @Me (family.js), several allowed
  if (!QE.ignore.has('for') && typeof findPerson === 'function') {
    const re = /(?:^|\s)@([A-Za-z][\w'-]{0,30})(?=[\s,.!?])/;
    for (let i = 0, m; i < 6 && (m = s.match(re)); i++) {
      const who = findPerson(m[1]);
      if (!who) { ex.forMiss = m[1]; s = s.replace(m[0], ' ' + m[1] + ' '); break; }
      (ex.for = ex.for || []).includes(who.id) || ex.for.push(who.id);
      s = s.replace(m[0], ' ');
    }
  }
  // Waiting: "waiting on Sam", "waiting for Dr Lee", "waiting Sam"
  take('wait', /(?:^|\s)[Ww]aiting(?:\s+(?:on|for))?\s+([A-Za-z][\w'.-]*)(?:\s+([A-Z][\w'-]*))?(?=[\s,.!?])/, (m) => { ex.wait = m[2] ? m[1] + ' ' + m[2] : m[1]; });
  const labels = {
    priority: ex.priority && `! ${ex.priority[0].toUpperCase() + ex.priority.slice(1)} priority`,
    area: ex.area && AREAS[ex.area].join(' '),
    est: ex.est && '⏱ ' + fmtEst(ex.est),
    repeat: ex.repeat && '↻ ' + (REPEAT_OPTIONS.find((o) => o[0] === ex.repeat) || ['', ex.repeat])[1],
    proj: ex.proj && '📋 ' + ex.proj.title,
    wait: ex.wait && '⏳ Waiting on ' + ex.wait,
    for: ex.for && typeof personLabel === 'function' && 'For ' + ex.for.map(personLabel).join(', '),
  };
  for (const [k, label] of Object.entries(labels)) if (label) chips.push({ key: k, label });
  const rest = s.replace(/\s+/g, ' ').trim().replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, '') || String(text).trim();
  return { rest, ex, chips, any: chips.length > 0, miss: ex.projMiss || '', missFor: ex.forMiss || '' };
}
function qeChips(x) {
  const out = x.chips.map((c) => h('button', { type: 'button', class: 'qe-chip', title: 'Tap to keep these words as plain text', 'aria-label': `${c.label}. Remove`,
    onmousedown: (e) => e.preventDefault(), // keep focus in the input
    onclick: () => { QE.ignore.add(c.key); renderCaptureHint(); $('#capture-input').focus(); } }, c.label, h('span', { 'aria-hidden': 'true' }, ' ✕')));
  if (x.miss) out.push(h('span', { class: 'qe-chip miss' }, `No open project “${x.miss}”`));
  if (x.missFor) out.push(h('span', { class: 'qe-chip miss' }, `No family member “${x.missFor}”. Add them under Family`));
  return out;
}
function applyQuickFlag(item, who) { setFlag(item, { k: 'wait', who, follow: dateKey(addDays(new Date(), 3)) }); }
function addQuickStep(p, text, due, ex) {
  if (p.steps.length >= 100) { toast('A project can have up to 100 steps'); return; }
  const s = { id: uid(), text: String(text).slice(0, 200), who: '', due: due || '', done: false, doneAt: 0, start: '', est: ex.est || 0 };
  if (ex.wait) applyQuickFlag(s, ex.wait);
  p.steps.push(s);
  p.updatedAt = Date.now();
  toast(`Step added to “${p.title}”${due ? ' for ' + quickDayLabel(due) : ''}`);
}

/* ---------------- Automation ---------------- */
const AUTO_TEXT = {
  follow: ['Follow-up reminders', 'When a “waiting on” item reaches its follow-up date, remind me.'],
  unblock: ['Unblock when finished', 'When I finish a task or step, clear the flags of anything that was blocked by it.'],
  close: ['Offer to close projects', 'When every step of a project is done, offer to mark the project done.'],
  overdue: ['Overdue offer', 'Each day, offer to move overdue tasks to today (never moves them on its own).'],
};
const AUTO_LOG_KEY = 'secondbrain.autolog'; // this device only
let autoLog = flowGet(AUTO_LOG_KEY, []);
if (!Array.isArray(autoLog)) autoLog = [];
function logAuto(text, items = []) {
  autoLog.unshift({ id: uid(), at: Date.now(), text: String(text).slice(0, 200), items });
  autoLog = autoLog.slice(0, 25);
  // Keep the copies small: drop the oldest undo copies if the log grows past ~120 KB
  while (JSON.stringify(autoLog).length > 120000 && autoLog.some((e) => e.items.length)) { const e = [...autoLog].reverse().find((x) => x.items.length); e.items = []; e.gone = true; }
  flowSet(AUTO_LOG_KEY, autoLog);
  if ($('#auto-dialog').open) renderAutoDialog();
}
function undoAuto(id) {
  const e = autoLog.find((x) => x.id === id);
  if (!e || !e.items.length || e.undone) return;
  for (const it of e.items) {
    const list = state[it.c];
    if (!Array.isArray(list)) continue;
    const i = list.findIndex((x) => x.id === it.id);
    delete state.deleted[it.id];
    if (i >= 0) list[i] = JSON.parse(JSON.stringify(it.copy)); else list.push(JSON.parse(JSON.stringify(it.copy)));
  }
  e.undone = true;
  flowSet(AUTO_LOG_KEY, autoLog);
  commit();
  renderAutoDialog();
  toast('Undone');
}
/* Something was finished: clear the flags of whatever it was blocking. */
function autoAfterDone(ref) {
  if (!state.settings.auto.unblock) return;
  const hits = [];
  for (const t of state.tasks) if (!t.done && t.flag && t.flag.by === ref) hits.push({ item: t, c: 'tasks', id: t.id, copy: JSON.parse(JSON.stringify(t)), label: t.text });
  for (const p of state.projects) for (const s of p.steps) if (!s.done && s.flag && s.flag.by === ref) hits.push({ item: s, c: 'projects', id: p.id, copy: JSON.parse(JSON.stringify(p)), label: s.text });
  if (!hits.length) return;
  const seen = new Set();
  const items = hits.filter((x) => (seen.has(x.c + x.id) ? false : seen.add(x.c + x.id))).map(({ c, id, copy }) => ({ c, id, copy }));
  hits.forEach((x) => clearFlag(x.item));
  const done = resolveRef(ref);
  logAuto(`Unblocked ${hits.map((x) => '“' + x.label + '”').join(', ')} after “${done ? done.label : 'an item'}” was finished`, items);
  commit();
  setTimeout(() => toast(`Unblocked: ${hits[0].label}${hits.length > 1 ? ` and ${hits.length - 1} more` : ''}`), 1200);
}
/* Every step of a project is done: offer to close it (Undo still takes the step back). */
function autoOfferClose(p, before) {
  if (!state.settings.auto.close) return false;
  showUndo(`All steps done in “${p.title}”`, before, { label: 'Mark project done', run: () => {
    const q = getProject(p.id);
    if (!q) return;
    const copy = JSON.parse(JSON.stringify(q));
    q.status = 'done'; q.doneAt = Date.now();
    logAuto(`Marked “${q.title}” done after its last step`, [{ c: 'projects', id: q.id, copy }]);
    commit();
    toast('Project done ✓');
  } });
  return true;
}
/* Follow-up dates: remind once on the day (checked every minute). */
function checkFollowUps() {
  if (!state.settings.auto.follow) return;
  const today = dateKey();
  const due = [];
  for (const x of flaggedItems()) {
    const f = x.item.flag;
    if (f.k === 'wait' && f.follow && f.follow <= today && f.nudged !== today && f.nudged !== f.follow) { f.nudged = today; due.push(x); }
  }
  if (!due.length) return;
  save();
  const text = due.length === 1 ? `Follow up${due[0].item.flag.who ? ' with ' + due[0].item.flag.who : ''}: ${due[0].label}` : `${due.length} things to follow up on today`;
  logAuto(text);
  toast(text);
  if (state.settings.remindSound && typeof chime === 'function') chime();
  try {
    const dn = window.deskNotify;
    if (dn && dn.state === 'granted') dn.show('⏳ ' + text);
    else if ('Notification' in window && Notification.permission === 'granted' && typeof showNotification === 'function') showNotification('⏳ ' + text, { body: due.map((x) => '• ' + x.label).slice(0, 5).join('\n'), tag: 'secondbrain-follow' });
  } catch { /* in-page toast is enough */ }
  renderAll();
}
function renderAutoDialog() {
  $('#auto-rules').replaceChildren(...AUTO_RULES.map((k) => {
    const [name, desc] = AUTO_TEXT[k];
    const box = h('input', { type: 'checkbox', checked: state.settings.auto[k], role: 'switch', 'aria-describedby': 'auto-d-' + k,
      onchange: (e) => { state.settings.auto[k] = e.target.checked; commit(); renderAutoDialog(); } });
    return h('li', {}, h('label', { class: 'auto-rule' }, box, h('span', { class: 'auto-switch', 'aria-hidden': 'true' }),
      h('span', { class: 'grow' }, h('strong', {}, name), h('span', { class: 'muted small', id: 'auto-d-' + k }, desc))));
  }));
  $('#auto-log').replaceChildren(...(autoLog.length ? autoLog.map((e) => h('li', { class: e.undone ? 'undone' : '' },
    h('span', { class: 'auto-when muted small' }, new Date(e.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })),
    h('span', { class: 'grow' }, e.text, e.undone ? h('span', { class: 'muted small' }, ' · undone') : null),
    e.items.length && !e.undone ? h('button', { type: 'button', class: 'ghost small', onclick: () => undoAuto(e.id) }, 'Undo') : null))
    : [h('li', { class: 'empty muted' }, 'Nothing yet. When a rule acts, it shows up here.')]));
}

/* ---------------- Wiring ---------------- */
function initFlow() {
  $$('#flag-kind button').forEach((b) => b.addEventListener('click', () => { flagKind = b.dataset.k; renderFlagKind(); }));
  $('#flag-form').addEventListener('submit', (e) => { e.preventDefault(); saveFlag(); });
  $('#flag-cancel').addEventListener('click', () => $('#flag-dialog').close());
  $('#flag-clear').addEventListener('click', () => {
    const r = resolveRef(flagRef);
    if (!r) return;
    clearFlag(r.item);
    $('#flag-dialog').close();
    afterFlagChange(r);
    toast('Flag cleared');
  });
  $('#te-flag').addEventListener('click', () => openFlag($('#te-flag').dataset.ref));
  $('#auto-btn').addEventListener('click', () => { renderAutoDialog(); $('#auto-dialog').showModal(); });
  $('#auto-done').addEventListener('click', () => $('#auto-dialog').close());
  renderCalKinds();
  renderAll();
  checkFollowUps();
  setInterval(checkFollowUps, 60000);
}
initFlow();
