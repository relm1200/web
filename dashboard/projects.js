/* Projects: bigger things for work, home, personal life and family.
   Each project has an area, a status, the people involved, a checklist of steps (each can be
   assigned to someone and given a date) and a dated log of notes/updates. It's all part of the
   synced data, so it shows up on every device. You track everyone's progress yourself: the
   people are names, nobody else needs an account.
   Uses helpers from app.js (h, $, $$, state, save, commit, toast, askConfirm, uid, dateKey, addDays,
   dueDay, parseDateKey, AREAS, AREA_KEYS, PROJECT_STATUS, PRIORITIES, areaTag, areaOptions). */
'use strict';

const STATUS_ORDER = ['todo', 'doing', 'waiting', 'blocked', 'done'];
const STATUS_ICON = { todo: '○', doing: '▶', waiting: '⏳', blocked: '⛔', done: '✓' };
const PV = { view: 'board', area: '', person: '', q: '', openId: null, status: '', prio: '', due: '' };
const PVIEWS = ['board', 'people', 'timeline', 'workload'];
try { const v = localStorage.getItem('secondbrain.pview'); PV.view = PVIEWS.includes(v) ? v : 'board'; } catch { /* default */ }
// Filters are remembered on this device (flow.js draws them)
const PF_KEY = 'secondbrain.projFilters';
try {
  const f = JSON.parse(localStorage.getItem(PF_KEY) || '{}');
  if (f.status === 'stuck' || f.status in PROJECT_STATUS) PV.status = f.status;
  if (PRIORITIES.includes(f.prio)) PV.prio = f.prio;
  if (['overdue', 'week', 'month', 'none'].includes(f.due)) PV.due = f.due;
} catch { /* defaults */ }
function saveProjFilters() { try { localStorage.setItem(PF_KEY, JSON.stringify({ status: PV.status, prio: PV.prio, due: PV.due })); } catch { /* this visit only */ } }
const stepFlags = (p) => p.steps.filter((s) => !s.done && s.flag);

const getProject = (id) => state.projects.find((p) => p.id === id) || null;
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
const avatarClass = (name) => { let n = 0; for (const ch of name.toLowerCase()) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return 'avatar av-' + (n % 8); };
const avatar = (name, extra = '') => h('span', { class: avatarClass(name) + extra, title: name, 'aria-hidden': 'true' }, initials(name));
const progressOf = (p) => ({ done: p.steps.filter((s) => s.done).length, total: p.steps.length });
const fmtDay = (d) => parseDateKey(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const fmtWhen = (ms) => new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/* Every name used anywhere, for suggestions and the People view. */
function allPeople(projects = state.projects) {
  const names = new Map();
  const add = (n) => { const k = n.trim().toLowerCase(); if (k && !names.has(k)) names.set(k, n.trim()); };
  for (const p of projects) { p.people.forEach((x) => add(x.name)); p.steps.forEach((s) => s.who && add(s.who)); }
  return [...names.values()].sort((a, b) => (a === 'Me' ? -1 : b === 'Me' ? 1 : a.localeCompare(b)));
}
function involves(p, name) {
  return p.people.some((x) => sameName(x.name, name)) || p.steps.some((s) => s.who && sameName(s.who, name));
}
function visibleProjects() {
  const q = PV.q.trim().toLowerCase();
  const today = dateKey(), week = keyAddDays(today, 7), month = keyAddDays(today, 31);
  return scoped(state.projects).filter((p) => (!PV.area || p.area === PV.area)
    && (!PV.person || involves(p, PV.person))
    && (!PV.status || (PV.status === 'stuck' ? p.status === 'waiting' || p.status === 'blocked' || stepFlags(p).length > 0 : p.status === PV.status))
    && (!PV.prio || p.priority === PV.prio)
    && (!PV.due || (PV.due === 'none' ? !p.due : !!p.due && p.status !== 'done' && (PV.due === 'overdue' ? p.due < today : p.due <= (PV.due === 'week' ? week : month))))
    && (!q || [p.title, p.goal, ...p.people.map((x) => x.name + ' ' + x.role), ...p.steps.map((s) => s.text + ' ' + s.who), ...p.notes.map((n) => n.text)]
      .join(' ').toLowerCase().includes(q)));
}
function keyAddDays(k, n) { return dateKey(addDays(parseDateKey(k), n)); }
function nextStep(p) { return p.steps.find((s) => !s.done && !s.flag) || p.steps.find((s) => !s.done) || null; }
function dueChip(due, done) {
  if (!due) return null;
  const d = dueDay(due);
  return h('span', { class: 'meta ' + (done ? '' : d.cls) }, d.text);
}

/* ---------------- Board ---------------- */
function projectCard(p) {
  const { done, total } = progressOf(p);
  const ns = nextStep(p);
  const last = p.notes[0];
  const card = h('article', {
    class: 'proj-card area-' + p.area + (p.status === 'done' ? ' is-done' : ''), tabindex: '0', draggable: 'true', 'data-id': p.id,
    'aria-label': `${p.title}, ${PROJECT_STATUS[p.status]}`,
    onclick: () => openProject(p.id),
    onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProject(p.id); } },
    ondragstart: (e) => { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move'; card.classList.add('dragging'); },
    ondragend: () => card.classList.remove('dragging'),
  },
  h('div', { class: 'proj-card-top' },
    areaTag(p.area),
    p.priority === 'high' && h('span', { class: 'prio high', title: 'High priority' }),
    dueChip(p.due, p.status === 'done')),
  h('h4', { class: 'proj-title' }, p.title),
  total ? h('div', { class: 'proj-progress' },
    h('progress', { max: String(total), value: String(done), 'aria-label': `${done} of ${total} steps done` }),
    h('span', { class: 'meta' }, `${done}/${total}`)) : null,
  p.status !== 'done' && typeof flagCountChip === 'function' ? flagCountChip(stepFlags(p)) : null,
  ns && p.status !== 'done' && h('p', { class: 'proj-next' }, h('span', { class: 'muted' }, 'Next: '), ns.text,
    ns.who ? h('span', { class: 'muted' }, ' · ' + ns.who) : null),
  last && h('p', { class: 'proj-last muted small' }, '📝 ' + last.text),
  p.people.length ? h('div', { class: 'avatars' }, ...p.people.slice(0, 5).map((x) => avatar(x.name)),
    p.people.length > 5 ? h('span', { class: 'avatar more' }, '+' + (p.people.length - 5)) : null) : null);
  return card;
}

function renderBoard(list) {
  const board = $('#proj-board');
  board.replaceChildren(...STATUS_ORDER.map((st) => {
    let items = list.filter((p) => p.status === st);
    items.sort((a, b) => (st === 'done' ? b.doneAt - a.doneAt
      : (PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority)) || (a.due || '9999').localeCompare(b.due || '9999') || a.createdAt - b.createdAt));
    const extra = st === 'done' && items.length > 12 ? items.length - 12 : 0;
    if (extra) items = items.slice(0, 12);
    const col = h('section', { class: 'proj-col col-' + st, 'data-status': st, 'aria-label': PROJECT_STATUS[st] },
      h('header', { class: 'proj-col-head' }, h('span', { 'aria-hidden': 'true' }, STATUS_ICON[st]), h('span', { title: PROJECT_STATUS[st] }, st === 'waiting' ? 'Waiting' : PROJECT_STATUS[st]),
        h('span', { class: 'count' }, String(list.filter((p) => p.status === st).length))),
      ...items.map(projectCard),
      extra ? h('p', { class: 'muted small' }, `+ ${extra} more done`) : null,
      !items.length ? h('p', { class: 'proj-empty muted small' }, st === 'todo' && !state.projects.length ? 'Press "New project" to start one.' : 'Nothing here') : null);
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drop'); });
    col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop'); });
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('drop');
      const p = getProject(e.dataTransfer.getData('text/plain'));
      if (p && p.status !== st) { setStatus(p, st); commit(); toast(`Moved to ${PROJECT_STATUS[st]}`); }
    });
    return col;
  }));
}

/* ---------------- People ---------------- */
function renderPeople(list) {
  const wrap = $('#proj-people');
  const names = allPeople(list).filter((n) => !PV.person || sameName(n, PV.person));
  const today = dateKey();
  wrap.replaceChildren(...names.map((name) => {
    const open = [];
    for (const p of list) for (const s of p.steps) if (!s.done && s.who && sameName(s.who, name) && p.status !== 'done') open.push({ p, s });
    open.sort((a, b) => (a.s.due || '9999').localeCompare(b.s.due || '9999'));
    const projects = list.filter((p) => involves(p, name) && p.status !== 'done');
    const roles = [...new Set(list.flatMap((p) => p.people.filter((x) => sameName(x.name, name) && x.role).map((x) => x.role)))];
    const overdue = open.filter((o) => o.s.due && o.s.due < today).length;
    return h('article', { class: 'card person-card' },
      h('div', { class: 'person-head' }, avatar(name, ' lg'),
        h('div', { class: 'grow' }, h('h3', {}, name), roles.length ? h('p', { class: 'muted small' }, roles.join(' · ')) : null),
        h('span', { class: 'tag' + (overdue ? ' overdue-tag' : '') }, overdue ? `${overdue} overdue` : `${open.length} to do`)),
      open.length ? h('ul', { class: 'list' }, ...open.slice(0, 30).map(({ p, s }) => stepRow(p, s, true)))
        : h('p', { class: 'muted small' }, 'No open steps.'),
      projects.length ? h('div', { class: 'chips person-projects' }, ...projects.map((p) => h('button', { type: 'button', onclick: () => openProject(p.id) }, STATUS_ICON[p.status] + ' ' + p.title))) : null);
  }));
  if (!names.length) wrap.append(h('p', { class: 'muted' }, 'Add people to a project (open a project, then "People involved") to see who\u2019s doing what.'));
}

/* A step as a list row (People view and Today) */
function stepRow(p, s, showProject) {
  return h('li', {},
    h('input', { type: 'checkbox', checked: s.done, 'aria-label': 'Mark step done', onchange: () => { toggleStep(p.id, s.id); } }),
    h('button', { class: 'task-open grow', type: 'button', onclick: () => openProject(p.id) },
      h('span', { class: 'title' }, s.text),
      showProject ? h('span', { class: 'meta' }, p.title) : null),
    !s.done && typeof flagBadge === 'function' ? flagBadge(s, `s:${p.id}:${s.id}`) : null,
    s.who && !showProject ? h('span', { class: 'meta' }, s.who) : null,
    dueChip(s.due, s.done));
}

/* ---------------- Today ---------------- */
function renderProjectsToday() {
  const today = dateKey();
  const open = scoped(state.projects).filter((p) => p.status !== 'done');
  const due = [];
  for (const p of open) for (const s of p.steps) if (!s.done && s.due && s.due <= today) due.push({ p, s });
  due.sort((a, b) => a.s.due.localeCompare(b.s.due));
  const stuck = open.filter((p) => p.status === 'waiting' || p.status === 'blocked');
  const dueCount = due.length;
  for (const p of open) for (const s of stepFlags(p)) if (!due.some((d) => d.s === s)) due.push({ p, s }); // flagged steps show with their badge
  const dueProjects = open.filter((p) => p.due && p.due <= today && !stuck.includes(p));
  const card = $('#proj-today-card');
  card.hidden = !open.length;
  const rows = [
    ...due.slice(0, 10).map(({ p, s }) => {
      const li = stepRow(p, s, true);
      if (s.who) li.insertBefore(h('span', { class: 'meta who' }, s.who), li.lastChild);
      return li;
    }),
    ...dueProjects.slice(0, 5).map((p) => h('li', {}, h('span', { 'aria-hidden': 'true' }, '📋'),
      h('button', { class: 'task-open grow', type: 'button', onclick: () => openProject(p.id) }, h('span', { class: 'title' }, p.title), h('span', { class: 'meta' }, 'Project due')),
      dueChip(p.due, false))),
    ...stuck.slice(0, 8).map((p) => h('li', {}, h('span', { 'aria-hidden': 'true' }, STATUS_ICON[p.status]),
      h('button', { class: 'task-open grow', type: 'button', onclick: () => openProject(p.id) },
        h('span', { class: 'title' }, p.title), h('span', { class: 'meta' }, PROJECT_STATUS[p.status] + (p.notes[0] ? ': ' + p.notes[0].text : ''))),
      areaTag(p.area))),
  ];
  $('#proj-today').replaceChildren(...rows);
  if (!rows.length) $('#proj-today').append(h('li', { class: 'empty' }, `Nothing due or stuck. ${open.length} project${open.length === 1 ? '' : 's'} moving along.`));
  const badge = $('#badge-projects');
  badge.textContent = dueCount ? String(dueCount) : '';
}

/* ---------------- Main render ---------------- */
function renderProjects() {
  $$('#proj-views button').forEach((b) => b.classList.toggle('active', b.dataset.pview === PV.view));
  $('#proj-areas').replaceChildren(...[['', 'All']].concat(scopeAreas().map((k) => [k, AREAS[k][0] + ' ' + AREAS[k][1]])).map(([k, label]) => {
    const n = state.projects.filter((p) => (!k || p.area === k) && p.status !== 'done').length;
    return h('button', { type: 'button', class: PV.area === k ? 'active' : '', onclick: () => { PV.area = k; renderProjects(); } }, label, ' ', h('span', { class: 'count' }, String(n)));
  }));
  const sel = $('#proj-person');
  const names = allPeople();
  if (PV.person && !names.some((n) => sameName(n, PV.person))) PV.person = '';
  sel.replaceChildren(h('option', { value: '' }, 'Everyone'), ...names.map((n) => h('option', { value: n }, n)));
  sel.value = PV.person;
  if (typeof renderProjFilters === 'function') renderProjFilters();
  const list = visibleProjects();
  for (const v of PVIEWS) $('#proj-' + v).hidden = PV.view !== v;
  if (PV.view === 'board') renderBoard(list);
  else if (PV.view === 'people') renderPeople(list);
  else if (typeof renderTimeline !== 'function') { /* plan.js still loading */ }
  else if (PV.view === 'timeline') renderTimeline(list);
  else renderWorkload();
  renderProjectsToday();
  if (PV.openId && $('#project-dialog').open && !$('#project-dialog').contains(document.activeElement)) renderDialog();
}
window.renderProjects = renderProjects;

/* ---------------- Changes ---------------- */
function setStatus(p, st) {
  if (!(st in PROJECT_STATUS)) return;
  p.status = st;
  p.doneAt = st === 'done' ? Date.now() : 0;
}
function toggleStep(pid, sid) {
  const p = getProject(pid);
  const s = p && p.steps.find((x) => x.id === sid);
  if (!s) return;
  const before = undoSnapshot(['projects']);
  s.done = !s.done;
  s.doneAt = s.done ? Date.now() : 0;
  if (s.done && p.status === 'todo') p.status = 'doing'; // first step done: it's under way
  if (s.done && s.flag && typeof clearFlag === 'function') clearFlag(s); // finished: no longer waiting
  commit();
  const { done, total } = progressOf(p);
  if (!s.done) return;
  const all = done === total && p.status !== 'done';
  if (all && typeof autoOfferClose === 'function' && autoOfferClose(p, before)) { /* offer shown */ }
  else toast(all ? 'All steps done! Mark the project Done when you\u2019re ready.' : 'Step done ✓');
  if (typeof autoAfterDone === 'function') autoAfterDone(`s:${p.id}:${s.id}`);
}
function newProject() {
  const p = {
    id: uid(), title: 'New project', area: PV.area || 'personal', status: 'todo', priority: 'normal', due: '', goal: '',
    people: [], steps: [], notes: [], createdAt: Date.now(), updatedAt: 0, doneAt: 0,
  };
  state.projects.push(p);
  commit();
  openProject(p.id, true);
}

/* ---------------- Project editor (dialog) ---------------- */
function openProject(id, isNew = false) {
  PV.openId = id;
  renderDialog();
  const d = $('#project-dialog');
  if (!d.open) d.showModal();
  if (isNew) { const t = $('#pd-title'); t.focus(); t.select(); }
}
function edit(fn, rerender = true) {
  const p = getProject(PV.openId);
  if (!p) return;
  fn(p);
  commit();
  if (rerender) renderDialog();
}
function field(label, control) { return h('label', { class: 'pd-field' }, h('span', {}, label), control); }
function select(options, value, onchange, aria) {
  const el = h('select', { 'aria-label': aria, onchange: (e) => onchange(e.target.value) }, ...options);
  el.value = value;
  return el;
}

/* True when step `a` already waits (directly or further back) on step `b`: linking b after a would loop. */
function waitsOn(p, a, b) {
  const seen = new Set();
  for (let cur = p.steps.find((x) => x.id === a); cur && cur.after && !seen.has(cur.id); cur = p.steps.find((x) => x.id === cur.after)) {
    seen.add(cur.id);
    if (cur.after === b) return true;
  }
  return false;
}
function renderDialog() {
  const p = getProject(PV.openId);
  const body = $('#pd-body');
  if (!p) { if ($('#project-dialog').open) $('#project-dialog').close(); return; }
  const { done, total } = progressOf(p);
  const names = allPeople();
  const projNames = [...new Set(['Me', ...p.people.map((x) => x.name)])];
  const whoOptions = (val) => [h('option', { value: '' }, 'Anyone'), ...[...new Set([...projNames, ...(val && !projNames.some((n) => sameName(n, val)) ? [val] : [])])].map((n) => h('option', { value: n }, n))];

  // Steps
  const steps = h('ul', { class: 'list pd-steps' }, ...p.steps.map((s, i) => h('li', { class: s.done ? 'done' : '' },
    h('input', { type: 'checkbox', checked: s.done, 'aria-label': 'Step done', onchange: () => { toggleStep(p.id, s.id); renderDialog(); } }),
    h('input', { class: 'pd-step-text grow', value: s.text, maxlength: '200', 'aria-label': 'Step',
      onchange: (e) => { const v = e.target.value.trim(); if (v) edit((q) => { const x = q.steps.find((y) => y.id === s.id); if (x) x.text = v; }, false); } }),
    select(whoOptions(s.who), s.who, (v) => edit((q) => { const x = q.steps.find((y) => y.id === s.id); if (x) x.who = v; }), 'Who'),
    h('input', { type: 'date', value: s.start, 'aria-label': 'Step starts', title: 'Starts', onchange: (e) => edit((q) => { const x = q.steps.find((y) => y.id === s.id); if (x) { x.start = e.target.value; if (x.due && x.start > x.due) x.due = x.start; } }) }),
    h('input', { type: 'date', value: s.due, 'aria-label': 'Step due date', title: 'Due', onchange: (e) => edit((q) => { const x = q.steps.find((y) => y.id === s.id); if (x) { x.due = e.target.value; if (x.start && x.due && x.start > x.due) x.start = x.due; } }) }),
    select(estOptions(), String(s.est || 0), (v) => edit((q) => { const x = q.steps.find((y) => y.id === s.id); if (x) x.est = Math.max(0, Math.min(2400, Number(v) || 0)); }, false), 'Time estimate'),
    select([h('option', { value: '' }, 'No link'), ...p.steps.filter((y) => y.id !== s.id && !waitsOn(p, y.id, s.id)).map((y) => h('option', { value: y.id }, 'After: ' + y.text.slice(0, 40)))], s.after || '',
      (v) => edit((q) => { const x = q.steps.find((y) => y.id === s.id); if (!x) return; if (v) x.after = v; else delete x.after; if (v) linkPush(q, v); }), 'Starts after'),
    h('button', { class: 'icon-btn pd-ms' + (s.ms ? ' on' : ''), type: 'button', 'aria-pressed': String(!!s.ms), title: s.ms ? 'Milestone (a key date). Click to make it a normal step' : 'Make this a milestone (a key date)', 'aria-label': 'Milestone',
      onclick: () => edit((q) => { const x = q.steps.find((y) => y.id === s.id); if (!x) return; if (x.ms) delete x.ms; else { x.ms = true; if (x.due) x.start = x.due; } }) }, '◆'),
    typeof flagButton === 'function' ? flagButton(s, `s:${p.id}:${s.id}`) : null,
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Move step up', title: 'Move up', disabled: i === 0,
      onclick: () => edit((q) => { const j = q.steps.findIndex((y) => y.id === s.id); if (j > 0) q.steps.splice(j - 1, 0, ...q.steps.splice(j, 1)); }) }, '↑'),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete step', onclick: () => withUndo('Step deleted', ['projects'], () => { const q = getProject(p.id); if (q) q.steps = q.steps.filter((y) => y.id !== s.id); }) }, '✕'))));
  if (!p.steps.length) steps.append(h('li', { class: 'empty' }, 'Break it into small steps: what needs to happen, who does it, and by when.'));
  const stepText = h('input', { placeholder: 'Add a step…', maxlength: '200', 'aria-label': 'New step', class: 'grow' });
  const stepWho = select(whoOptions(''), '', () => {}, 'Who');
  const stepDue = h('input', { type: 'date', 'aria-label': 'Due date' });
  const stepEst = select(estOptions(), '0', () => {}, 'Time estimate');
  const stepForm = h('form', { class: 'inline-form pd-add', autocomplete: 'off', onsubmit: (e) => {
    e.preventDefault();
    const text = stepText.value.trim();
    if (!text) return;
    if (p.steps.length >= 100) { toast('A project can have up to 100 steps'); return; }
    edit((q) => q.steps.push({ id: uid(), text: text.slice(0, 200), who: stepWho.value, due: stepDue.value, done: false, doneAt: 0, start: '', est: Number(stepEst.value) || 0 }));
    $('#pd-body .pd-add input').focus();
  } }, stepText, stepWho, stepDue, stepEst, h('button', { class: 'primary', type: 'submit' }, 'Add step'));

  // People
  const people = h('ul', { class: 'pd-people' }, ...p.people.map((x) => h('li', {}, avatar(x.name),
    h('span', { class: 'grow' }, h('strong', {}, x.name), x.role ? h('span', { class: 'muted' }, ' · ' + x.role) : null),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + x.name, onclick: () => edit((q) => { q.people = q.people.filter((y) => y.id !== x.id); }) }, '✕'))));
  const personName = h('input', { placeholder: 'Name', maxlength: '60', 'aria-label': 'Person\u2019s name', list: 'pd-names' });
  const personRole = h('input', { placeholder: 'Their part (optional)', maxlength: '80', 'aria-label': 'Their part' });
  const personForm = h('form', { class: 'inline-form', autocomplete: 'off', onsubmit: (e) => {
    e.preventDefault();
    const name = personName.value.trim().slice(0, 60);
    if (!name) return;
    if (p.people.some((x) => sameName(x.name, name))) { toast(name + ' is already on this project'); return; }
    if (p.people.length >= 30) { toast('Up to 30 people per project'); return; }
    edit((q) => q.people.push({ id: uid(), name, role: personRole.value.trim().slice(0, 80) }));
  } }, personName, personRole, h('button', { type: 'submit' }, 'Add person'),
  h('datalist', { id: 'pd-names' }, ...names.map((n) => h('option', { value: n }))));

  // Notes
  const noteText = h('textarea', { rows: '2', maxlength: '1000', placeholder: 'Add an update: what happened, what\u2019s next, who you\u2019re waiting on…', 'aria-label': 'New update' });
  const noteForm = h('form', { class: 'pd-note-form', onsubmit: (e) => {
    e.preventDefault();
    const text = noteText.value.trim();
    if (!text) return;
    edit((q) => { q.notes.unshift({ id: uid(), at: Date.now(), text: text.slice(0, 1000) }); q.notes = q.notes.slice(0, 150); });
    toast('Update added');
  } }, noteText, h('button', { class: 'primary', type: 'submit' }, 'Add update'));
  const notes = h('ul', { class: 'pd-notes' }, ...p.notes.map((n) => h('li', {},
    h('div', { class: 'pd-note-head' }, h('span', { class: 'meta' }, fmtWhen(n.at)),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete update', onclick: () => edit((q) => { q.notes = q.notes.filter((y) => y.id !== n.id); }) }, '✕')),
    h('p', { class: 'pd-note-text' }, n.text))));

  const allDone = total > 0 && done === total && p.status !== 'done';
  body.replaceChildren(...[
    h('div', { class: 'pd-head' },
      h('input', { id: 'pd-title', class: 'pd-title', value: p.title, maxlength: '140', 'aria-label': 'Project name',
        onchange: (e) => { const v = e.target.value.trim(); if (v) edit((q) => { q.title = v; }, false); } }),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => $('#project-dialog').close() }, '✕')),
    h('div', { class: 'pd-grid' },
      field('Area', select(AREA_KEYS.map((k) => h('option', { value: k }, AREAS[k][0] + ' ' + AREAS[k][1])), p.area, (v) => edit((q) => { if (AREA_KEYS.includes(v)) q.area = v; }), 'Area')),
      field('Status', select(STATUS_ORDER.map((k) => h('option', { value: k }, STATUS_ICON[k] + ' ' + PROJECT_STATUS[k])), p.status, (v) => edit((q) => setStatus(q, v)), 'Status')),
      field('Priority', select(PRIORITIES.map((k) => h('option', { value: k }, k[0].toUpperCase() + k.slice(1))), p.priority, (v) => edit((q) => { if (PRIORITIES.includes(v)) q.priority = v; }), 'Priority')),
      field('Due', h('input', { type: 'date', value: p.due, onchange: (e) => edit((q) => { q.due = e.target.value; }, false) }))),
    field('What does "done" look like?', h('textarea', { rows: '2', maxlength: '2000', value: p.goal, placeholder: 'The goal, or anything to remember about this project',
      onchange: (e) => edit((q) => { q.goal = e.target.value.slice(0, 2000); }, false) }, p.goal)),
    allDone && h('div', { class: 'banner pd-banner' }, 'All steps are done. ',
      h('button', { class: 'primary', type: 'button', onclick: () => edit((q) => setStatus(q, 'done')) }, '✓ Mark project done')),
    h('section', { class: 'pd-section' },
      h('div', { class: 'pd-section-head' }, h('h4', {}, 'What needs to be done'),
        total ? h('div', { class: 'proj-progress' }, h('progress', { max: String(total), value: String(done) }), h('span', { class: 'meta' }, `${done} of ${total} done`)) : null),
      steps, stepForm),
    h('section', { class: 'pd-section' }, h('h4', {}, 'People involved'), people, personForm),
    h('section', { class: 'pd-section' }, h('h4', {}, 'Notes & updates'), noteForm, notes),
    h('div', { class: 'dialog-actions' },
      h('button', { class: 'danger ghost', type: 'button', onclick: async () => {
        if (!(await askConfirm(`Delete the project "${p.title}" with its steps and notes?`, 'Delete'))) return;
        PV.openId = null;
        $('#project-dialog').close();
        withUndo('Project deleted', ['projects'], () => { state.projects = state.projects.filter((x) => x.id !== p.id); });
      } }, 'Delete project'),
      h('span', { class: 'muted small grow' }, `Created ${new Date(p.createdAt).toLocaleDateString()}`),
      h('button', { class: 'primary', type: 'button', onclick: () => $('#project-dialog').close() }, 'Done')),
  ].filter(Boolean));
  // textarea value: set as a property so it isn't an attribute
  const goal = body.querySelector('.pd-field textarea');
  if (goal) goal.value = p.goal;
}

/* ---------------- Start ---------------- */
function initProjects() {
  $('#project-new').addEventListener('click', newProject);
  $$('#proj-views button').forEach((b) => b.addEventListener('click', () => {
    if (!PVIEWS.includes(b.dataset.pview)) return;
    PV.view = b.dataset.pview;
    try { localStorage.setItem('secondbrain.pview', PV.view); } catch { /* fine */ }
    renderProjects();
  }));
  $('#proj-person').addEventListener('change', (e) => { PV.person = e.target.value; renderProjects(); });
  $('#proj-search').addEventListener('input', (e) => { PV.q = e.target.value; renderProjects(); });
  $('#project-dialog').addEventListener('close', () => {
    // Commit a field that was being typed in when the dialog closed
    PV.openId = null;
    renderProjects();
  });
  renderProjects();
}
initProjects();
