/*
 * Second Brain dashboard
 * Plain JavaScript, no dependencies. All data lives in this browser (localStorage)
 * and can be exported/imported as a JSON backup.
 *
 * Security notes:
 *  - User text is always rendered with textContent (never innerHTML), so pasted
 *    content can't inject markup or scripts.
 *  - Links are checked with safeUrl() (http/https only) every time they are rendered,
 *    including data that came from an imported backup.
 *  - Embedded players are built from parsed IDs, never from a raw pasted URL.
 */
'use strict';

const STORAGE_KEY = 'secondbrain.v1';
const SCHEMA_VERSION = 1;

/* ---------------- Small helpers ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (typeof v === 'boolean') el[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDateKey = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const str = (v, max = 5000) => (typeof v === 'string' ? v : '').slice(0, max);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function safeUrl(input) {
  if (typeof input !== 'string' || !input.trim()) return null;
  try {
    const u = new URL(input.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
}
function withScheme(s) { s = s.trim(); return /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s; }
const bareHost = (u) => u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');

/* ---------------- Embeds (YouTube / Spotify) ---------------- */
const YT_ID = /^[\w-]{11}$/;
const YT_LIST = /^[\w-]{10,64}$/;

function embedFor(url) {
  const safe = safeUrl(url);
  if (!safe) return null;
  const u = new URL(safe);
  const host = bareHost(u);
  if (host === 'youtu.be') {
    const id = u.pathname.slice(1).split('/')[0];
    if (YT_ID.test(id)) return { kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1` };
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const list = u.searchParams.get('list');
    const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/);
    const id = u.searchParams.get('v') || (m && m[1]);
    const listOk = list && YT_LIST.test(list);
    if (id && YT_ID.test(id)) {
      return { kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1${listOk ? '&list=' + list : ''}` };
    }
    if (listOk) return { kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}&autoplay=1` };
  }
  if (host === 'open.spotify.com') {
    const m = u.pathname.match(/^\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,40})/);
    if (m) return { kind: 'spotify', src: `https://open.spotify.com/embed/${m[1]}/${m[2]}` };
  }
  return null;
}

function sourceIcon(url) {
  const safe = safeUrl(url);
  if (!safe) return '🎵';
  const host = bareHost(new URL(safe));
  if (host.includes('spotify')) return '🟢';
  if (host.includes('youtu')) return '🔴';
  if (host.includes('apple')) return '🍎';
  if (host.includes('soundcloud')) return '🟠';
  return '🔗';
}

/* Accepts "@handle", "youtube.com/@handle", or a full channel URL. YouTube only. */
function channelUrl(input) {
  const s = (input || '').trim();
  if (/^@[\w.-]{2,100}$/.test(s)) return 'https://www.youtube.com/' + s;
  const safe = safeUrl(withScheme(s));
  if (!safe) return null;
  return bareHost(new URL(safe)) === 'youtube.com' ? safe : null;
}

/* ---------------- State ---------------- */
const NOTE_TYPES = ['inbox', 'project', 'area', 'resource', 'archive'];
const NOTE_TYPE_LABELS = { inbox: 'Inbox', project: 'Projects', area: 'Areas', resource: 'Resources', archive: 'Archive' };
const WATCH_KINDS = { movie: '🎬 Movie', show: '📺 Show', game: '🎮 Game', book: '📚 Book', podcast: '🎙️ Podcast', other: '✨ Other' };
const WATCH_STATUS = { want: 'Want to', doing: 'In progress', done: 'Finished' };
const PRIORITIES = ['high', 'normal', 'low'];
const RESOURCE_CATS = { it: '💻 IT & tech', gaming: '🎮 Gaming', learning: '📘 Learning', general: '🌐 General' };

function defaults() {
  const today = dateKey();
  return {
    version: SCHEMA_VERSION,
    tasks: [], schedule: [], notes: [], watch: [], music: [], channels: [], videos: [], resources: [],
    top3: { date: today, items: ['', '', ''], done: [false, false, false] },
    focus: { date: today, sessions: 0, minutes: 0 },
    settings: { theme: 'dark', work: 25, brk: 5 },
  };
}

/* Validates and cleans any loaded/imported data so bad input can't break the app. */
function normalize(raw) {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  const arr = (a, fn) => (Array.isArray(a) ? a.filter((x) => x && typeof x === 'object').map(fn).filter(Boolean) : []);
  const id = (x) => (typeof x.id === 'string' && x.id ? x.id.slice(0, 64) : uid());
  const num = (v, dflt) => (Number.isFinite(v) ? v : dflt);
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

  d.tasks = arr(raw.tasks, (x) => str(x.text) && {
    id: id(x), text: str(x.text, 200), due: isDate(x.due) ? x.due : '',
    priority: PRIORITIES.includes(x.priority) ? x.priority : 'normal',
    done: !!x.done, doneAt: num(x.doneAt, 0), createdAt: num(x.createdAt, Date.now()),
  });
  d.schedule = arr(raw.schedule, (x) => isDate(x.date) && /^\d{2}:\d{2}$/.test(x.time) && {
    id: id(x), date: x.date, time: x.time, label: str(x.label, 120),
  });
  d.notes = arr(raw.notes, (x) => ({
    id: id(x), title: str(x.title, 140) || 'Untitled', body: str(x.body, 50000),
    tags: Array.isArray(x.tags) ? x.tags.map((t) => str(t, 30).trim()).filter(Boolean).slice(0, 20) : [],
    type: NOTE_TYPES.includes(x.type) ? x.type : 'inbox', pinned: !!x.pinned,
    createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, Date.now()),
  }));
  d.watch = arr(raw.watch, (x) => str(x.title) && {
    id: id(x), title: str(x.title, 140), kind: x.kind in WATCH_KINDS ? x.kind : 'other',
    status: x.status in WATCH_STATUS ? x.status : 'want',
    rating: Math.max(0, Math.min(5, Math.round(num(x.rating, 0)))), createdAt: num(x.createdAt, Date.now()),
  });
  d.music = arr(raw.music, (x) => str(x.title) && {
    id: id(x), title: str(x.title, 140), url: str(x.url, 2000), mood: str(x.mood, 30), createdAt: num(x.createdAt, Date.now()),
  });
  d.channels = arr(raw.channels, (x) => str(x.name) && {
    id: id(x), name: str(x.name, 80), url: str(x.url, 2000), category: str(x.category, 30),
  });
  d.videos = arr(raw.videos, (x) => str(x.url) && {
    id: id(x), url: str(x.url, 2000), title: str(x.title, 140), watched: !!x.watched, createdAt: num(x.createdAt, Date.now()),
  });
  d.resources = arr(raw.resources, (x) => str(x.title) && safeUrl(x.url) && {
    id: id(x), title: str(x.title, 140), url: str(x.url, 2000),
    category: x.category in RESOURCE_CATS ? x.category : 'general', createdAt: num(x.createdAt, Date.now()),
  });
  if (raw.top3 && Array.isArray(raw.top3.items) && isDate(raw.top3.date)) {
    d.top3 = {
      date: raw.top3.date,
      items: [0, 1, 2].map((i) => str(raw.top3.items[i], 140)),
      done: [0, 1, 2].map((i) => !!(raw.top3.done || [])[i]),
    };
  }
  if (raw.focus && isDate(raw.focus.date)) {
    d.focus = { date: raw.focus.date, sessions: num(raw.focus.sessions, 0), minutes: num(raw.focus.minutes, 0) };
  }
  if (raw.settings) {
    const s = raw.settings;
    d.settings.theme = s.theme === 'light' ? 'light' : 'dark';
    d.settings.work = clampInt(s.work, 1, 180, 25);
    d.settings.brk = clampInt(s.brk, 1, 60, 5);
  }
  return d;
}
function clampInt(v, min, max, dflt) { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt; }

const storage = {
  ok: true,
  load() {
    try { const raw = localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) : null; }
    catch { this.ok = false; return null; }
  },
  save(data) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); this.ok = true; }
    catch { this.ok = false; }
    $('#storage-warning').hidden = this.ok;
  },
};

function seed(s) {
  const now = Date.now();
  s.notes.push({
    id: uid(), type: 'inbox', pinned: true, tags: ['start-here'], createdAt: now, updatedAt: now,
    title: 'Welcome to your Second Brain',
    body: [
      'How to use this dashboard:',
      '',
      '1. Capture: type anything into the bar at the top (Ctrl+K). It lands in your Inbox.',
      '2. Organize: open an Inbox note and give it a type:',
      '   • Projects: things with a finish line (e.g. "Plan trip")',
      '   • Areas: ongoing parts of life (health, money, home)',
      '   • Resources: topics and references you want to keep',
      '   • Archive: done or no longer active',
      '3. Plan: each morning pick your Top 3, add time blocks, then run a focus session.',
      '',
      'Your data stays in this browser. Use "Export backup" now and then to keep a copy.',
    ].join('\n'),
  });
  s.tasks.push({ id: uid(), text: 'Pick my Top 3 for today', due: dateKey(), priority: 'high', done: false, doneAt: 0, createdAt: now });
  s.tasks.push({ id: uid(), text: 'Add my favorite YouTube channels', due: '', priority: 'normal', done: false, doneAt: 0, createdAt: now + 1 });
}

const loaded = storage.load();
let state = normalize(loaded);
if (!loaded && storage.ok) { seed(state); }

function save() { storage.save(state); }
function commit() { save(); renderAll(); }

/* Resets the daily items when the date changes. */
function rollover() {
  const today = dateKey();
  let changed = false;
  if (state.top3.date !== today) { state.top3 = { date: today, items: ['', '', ''], done: [false, false, false] }; changed = true; }
  if (state.focus.date !== today) { state.focus = { date: today, sessions: 0, minutes: 0 }; changed = true; }
  const cutoff = dateKey(addDays(new Date(), -365));
  const before = state.schedule.length;
  state.schedule = state.schedule.filter((b) => b.date >= cutoff);
  if (state.schedule.length !== before) changed = true;
  if (changed) save();
  return changed;
}

/* ---------------- Toast ---------------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------------- Views / navigation ---------------- */
const VIEWS = ['today', 'calendar', 'brain', 'entertainment', 'music', 'youtube', 'research'];
function showView() {
  const name = location.hash.slice(1);
  const view = VIEWS.includes(name) ? name : 'today';
  $$('section.view').forEach((s) => { s.hidden = s.dataset.view !== view; });
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === view));
}

/* ---------------- Header ---------------- */
function renderHeader() {
  const now = new Date();
  const hr = now.getHours();
  $('#greeting').textContent = hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  $('#today-date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  $('#clock').textContent = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function applyTheme() {
  const t = state.settings.theme;
  document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark';
  const next = t === 'light' ? 'dark' : 'light';
  $('#theme-toggle').textContent = next === 'light' ? '☀' : '☾';
  $('#theme-toggle').title = `Switch to ${next} theme`;
  $('#theme-toggle').setAttribute('aria-label', `Switch to ${next} theme`);
}

/* ---------------- Today: Top 3 ---------------- */
function renderTop3() {
  $$('.top3-text').forEach((inp) => {
    const i = +inp.dataset.i;
    if (document.activeElement !== inp) inp.value = state.top3.items[i];
    inp.closest('li').classList.toggle('done', state.top3.done[i]);
  });
  $$('.top3-check').forEach((c) => { c.checked = state.top3.done[+c.dataset.i]; });
}

/* ---------------- Today: Tasks ---------------- */
let taskFilter = 'today';

function dueInfo(due) {
  if (!due) return null;
  const today = dateKey();
  const tomorrow = dateKey(addDays(new Date(), 1));
  if (due < today) return { text: 'Overdue · ' + parseDateKey(due).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), cls: 'overdue' };
  if (due === today) return { text: 'Today', cls: 'today' };
  if (due === tomorrow) return { text: 'Tomorrow', cls: '' };
  return { text: parseDateKey(due).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }), cls: '' };
}

function taskMatches(t, filter, today) {
  if (filter === 'done') return t.done;
  if (t.done) return false;
  if (filter === 'today') return !t.due || t.due <= today;
  if (filter === 'upcoming') return !!t.due && t.due > today;
  return true;
}

function renderTasks() {
  const today = dateKey();
  const rank = { high: 0, normal: 1, low: 2 };
  const items = state.tasks.filter((t) => taskMatches(t, taskFilter, today));
  if (taskFilter === 'done') items.sort((a, b) => b.doneAt - a.doneAt);
  else items.sort((a, b) => rank[a.priority] - rank[b.priority] || (a.due || '9999').localeCompare(b.due || '9999') || a.createdAt - b.createdAt);

  const list = $('#task-list');
  list.replaceChildren(...items.map((t) => {
    const due = dueInfo(t.due);
    return h('li', { class: t.done ? 'done' : '' },
      h('input', {
        type: 'checkbox', checked: t.done, 'aria-label': 'Mark done',
        onchange: () => { t.done = !t.done; t.doneAt = t.done ? Date.now() : 0; commit(); if (t.done) toast('Nice! Task done ✓'); },
      }),
      h('span', { class: 'prio ' + t.priority, title: cap(t.priority) + ' priority' }),
      h('span', { class: 'title' }, t.text),
      due && h('span', { class: 'meta ' + due.cls }, due.text),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete task', onclick: () => { state.tasks = state.tasks.filter((x) => x !== t); commit(); } }, '✕'),
    );
  }));
  if (!items.length) {
    const msg = { today: 'Nothing due today. Add a task or enjoy the space.', upcoming: 'No upcoming tasks with a due date.', all: 'No open tasks. 🎉', done: 'No completed tasks yet.' }[taskFilter];
    list.append(h('li', { class: 'empty' }, msg));
  }

  $$('#task-filters button').forEach((b) => {
    const f = b.dataset.filter;
    const n = state.tasks.filter((t) => taskMatches(t, f, today)).length;
    b.classList.toggle('active', f === taskFilter);
    b.replaceChildren(b.dataset.label, ' ', h('span', { class: 'count' }, n));
  });
  $('#clear-done').hidden = !(taskFilter === 'done' && items.length);
}

/* ---------------- Today: Schedule ---------------- */
function renderSchedule() {
  const today = dateKey();
  const now = `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
  const blocks = state.schedule.filter((b) => b.date === today).sort((a, b) => a.time.localeCompare(b.time));
  let current = -1;
  blocks.forEach((b, i) => { if (b.time <= now) current = i; });
  const list = $('#block-list');
  list.replaceChildren(...blocks.map((b, i) => h('li', { class: i === current ? 'now' : i < current ? 'past' : '' },
    h('span', { class: 'time' }, formatTime(b.time)),
    h('span', { class: 'title' }, b.label),
    i === current && h('span', { class: 'now-pill' }, 'Now'),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete block', onclick: () => { state.schedule = state.schedule.filter((x) => x !== b); commit(); } }, '✕'),
  )));
  if (!blocks.length) list.append(h('li', { class: 'empty' }, 'Plan your day in blocks: e.g. 9:00 Deep work, 12:30 Lunch, 14:00 Email.'));
}
function formatTime(hhmm) {
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, hh, mm).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/* ---------------- Today: Focus timer ---------------- */
const timer = { mode: 'work', running: false, endAt: 0, remaining: 0, handle: null, total: 0 };
const modeSeconds = (mode) => (mode === 'work' ? state.settings.work : state.settings.brk) * 60;

function timerSetMode(mode) {
  timerStop();
  timer.mode = mode;
  timer.total = timer.remaining = modeSeconds(mode);
  renderTimer();
}
function timerStart() {
  if (timer.running) return;
  timer.endAt = Date.now() + timer.remaining * 1000;
  timer.running = true;
  timer.handle = setInterval(timerTick, 250);
  renderTimer();
}
function timerStop() {
  if (timer.running) timer.remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
  timer.running = false;
  clearInterval(timer.handle);
}
function timerTick() {
  timer.remaining = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
  if (timer.remaining <= 0) timerComplete();
  renderTimer();
}
function timerComplete() {
  timerStop();
  chime();
  if (timer.mode === 'work') {
    rollover();
    state.focus.sessions += 1;
    state.focus.minutes += Math.round(timer.total / 60);
    save();
    renderFocusStats();
    toast('Focus session done. Take a break 🌿');
    timerSetMode('break');
  } else {
    toast('Break over. Ready to focus?');
    timerSetMode('work');
  }
}
function renderTimer() {
  const m = Math.floor(timer.remaining / 60);
  const s = timer.remaining % 60;
  const text = `${pad(m)}:${pad(s)}`;
  $('#timer-display').textContent = text;
  $('#timer-mode-label').textContent = timer.mode === 'work' ? 'Focus' : 'Break';
  const ring = $('#timer-ring');
  ring.classList.toggle('break', timer.mode === 'break');
  ring.style.setProperty('--p', timer.total ? (1 - timer.remaining / timer.total).toFixed(4) : 0);
  $('#timer-start').textContent = timer.running ? 'Pause' : timer.remaining < timer.total ? 'Resume' : 'Start';
  $$('.seg [data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === timer.mode));
  document.title = timer.running ? `${text} · ${timer.mode === 'work' ? 'Focus' : 'Break'}` : 'Second Brain';
}
function renderFocusStats() {
  $('#focus-sessions').textContent = state.focus.sessions;
  $('#focus-minutes').textContent = state.focus.minutes;
}
function chime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    [660, 880, 990].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.22;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.45);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch { /* audio not available: the toast still shows */ }
}


/* ---------------- Calendar ---------------- */
let calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let calSelected = dateKey();
const PRIO_RANK = { high: 0, normal: 1, low: 2 };

function tasksOn(day) {
  return state.tasks.filter((t) => t.due === day)
    .sort((a, b) => (a.done - b.done) || PRIO_RANK[a.priority] - PRIO_RANK[b.priority] || a.createdAt - b.createdAt);
}
function blocksOn(day) {
  return state.schedule.filter((b) => b.date === day).sort((a, b) => a.time.localeCompare(b.time));
}
function rescheduleTask(id, day) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t || t.due === day) return;
  t.due = day;
  commit();
  toast('Moved to ' + parseDateKey(day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }));
}

function renderCalendar() {
  const today = dateKey();
  $('#cal-month').textContent = calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const sunday = new Date(2023, 0, 1); // a Sunday
  $('#cal-week').replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map((i) => h('span', {}, addDays(sunday, i).toLocaleDateString(undefined, { weekday: 'short' }))));

  const start = addDays(calMonth, -calMonth.getDay());
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    const key = dateKey(d);
    const tasks = tasksOn(key);
    const blocks = blocksOn(key);
    const items = [
      ...tasks.map((t) => h('span', {
        class: `cal-item ${t.priority}${t.done ? ' done' : ''}`, draggable: 'true', title: t.text,
        ondragstart: (e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; },
      }, t.text)),
      ...blocks.map((b) => h('span', { class: 'cal-item block', title: `${formatTime(b.time)} ${b.label}` }, `${formatTime(b.time)} ${b.label}`)),
    ];
    const total = items.length;
    const cls = ['cal-day'];
    if (d.getMonth() !== calMonth.getMonth()) cls.push('other');
    if (key === today) cls.push('today');
    if (key === calSelected) cls.push('selected');
    if (key < today) cls.push('past');
    const openCount = tasks.filter((t) => !t.done).length;
    const label = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) +
      (total ? `, ${openCount} open task${openCount === 1 ? '' : 's'}, ${blocks.length} event${blocks.length === 1 ? '' : 's'}` : '');
    const cell = h('button', {
      type: 'button', class: cls.join(' '), dataset: { date: key }, 'aria-label': label, 'aria-pressed': key === calSelected ? 'true' : 'false',
      onclick: () => {
        calSelected = key;
        if (d.getMonth() !== calMonth.getMonth()) calMonth = new Date(d.getFullYear(), d.getMonth(), 1);
        renderCalendar();
      },
      ondragover: (e) => { e.preventDefault(); cell.classList.add('drop'); },
      ondragleave: () => cell.classList.remove('drop'),
      ondrop: (e) => { e.preventDefault(); cell.classList.remove('drop'); rescheduleTask(e.dataTransfer.getData('text/plain'), key); },
    },
      h('span', { class: 'num' }, d.getDate()),
      ...items.slice(0, 3),
      total > 3 && h('span', { class: 'cal-more' }, `+${total - 3} more`),
      total > 0 && h('span', { class: 'cal-dots', 'aria-hidden': 'true' }, total),
    );
    cells.push(cell);
  }
  $('#cal-grid').replaceChildren(...cells);
  renderCalendarDay();
}

function renderCalendarDay() {
  const today = dateKey();
  const day = calSelected;
  const d = parseDateKey(day);
  const rel = day === today ? 'Today' : day === dateKey(addDays(new Date(), 1)) ? 'Tomorrow' : day === dateKey(addDays(new Date(), -1)) ? 'Yesterday' : '';
  $('#cal-day-title').replaceChildren(d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), rel && ' ', rel && h('span', { class: 'tag' }, rel));

  const taskRow = (t, extra) => h('li', {
    class: t.done ? 'done' : '', draggable: 'true',
    ondragstart: (e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; },
  },
    h('input', { type: 'checkbox', checked: t.done, 'aria-label': 'Mark done', onchange: () => { t.done = !t.done; t.doneAt = t.done ? Date.now() : 0; commit(); } }),
    h('span', { class: 'prio ' + t.priority, title: cap(t.priority) + ' priority' }),
    h('span', { class: 'title' }, t.text),
    extra,
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete task', onclick: () => { state.tasks = state.tasks.filter((x) => x !== t); commit(); } }, '✕'),
  );

  const tasks = tasksOn(day);
  const tl = $('#cal-task-list');
  tl.replaceChildren(...tasks.map((t) => taskRow(t, h('button', { class: 'icon-btn', type: 'button', title: 'Unschedule', 'aria-label': 'Remove due date', onclick: () => { t.due = ''; commit(); } }, '⤺'))));
  if (!tasks.length) tl.append(h('li', { class: 'empty' }, 'No tasks on this day.'));

  const blocks = blocksOn(day);
  const bl = $('#cal-block-list');
  bl.replaceChildren(...blocks.map((b) => h('li', {},
    h('span', { class: 'time' }, formatTime(b.time)),
    h('span', { class: 'title' }, b.label),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete event', onclick: () => { state.schedule = state.schedule.filter((x) => x !== b); commit(); } }, '✕'),
  )));
  if (!blocks.length) bl.append(h('li', { class: 'empty' }, 'Nothing scheduled.'));

  const unscheduled = state.tasks.filter((t) => !t.done && !t.due)
    .sort((a, b) => PRIO_RANK[a.priority] - PRIO_RANK[b.priority] || a.createdAt - b.createdAt);
  const ul = $('#cal-unscheduled');
  ul.replaceChildren(...unscheduled.map((t) => taskRow(t, h('button', {
    class: 'icon-btn', type: 'button', title: 'Schedule on this day', 'aria-label': 'Schedule on selected day',
    onclick: () => rescheduleTask(t.id, day),
  }, '📅'))));
  if (!unscheduled.length) ul.append(h('li', { class: 'empty' }, 'Every open task has a date. 👌'));
}

/* ---------------- Inbox (on Today) ---------------- */
function renderInbox() {
  const items = state.notes.filter((n) => n.type === 'inbox').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
  const list = $('#inbox-list');
  list.replaceChildren(...items.map((n) => h('li', {}, h('button', { type: 'button', onclick: () => openNote(n.id) }, n.title))));
  if (!items.length) list.append(h('li', { class: 'empty' }, 'Inbox zero. Capture ideas with the bar at the top.'));
}

/* ---------------- Brain (notes) ---------------- */
let noteType = 'all';
let noteQuery = '';
let editingNoteId = null;

function renderNotes() {
  const q = noteQuery.trim().toLowerCase();
  const matchesQuery = (n) => !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || n.tags.some((t) => t.toLowerCase().includes(q));
  const items = state.notes
    .filter((n) => (noteType === 'all' ? n.type !== 'archive' : n.type === noteType) && matchesQuery(n))
    .sort((a, b) => (b.pinned - a.pinned) || b.updatedAt - a.updatedAt);

  const filters = $('#note-filters');
  const counts = Object.fromEntries(NOTE_TYPES.map((t) => [t, state.notes.filter((n) => n.type === t).length]));
  const chip = (key, label, n) => h('button', { type: 'button', class: noteType === key ? 'active' : '', onclick: () => { noteType = key; renderNotes(); } },
    label, ' ', h('span', { class: 'count' }, n));
  filters.replaceChildren(
    chip('all', 'All active', state.notes.filter((n) => n.type !== 'archive').length),
    ...NOTE_TYPES.map((t) => chip(t, NOTE_TYPE_LABELS[t], counts[t])),
  );

  const grid = $('#note-grid');
  grid.replaceChildren(...items.map((n) => h('button', { type: 'button', class: 'note', onclick: () => openNote(n.id) },
    h('h4', {}, (n.pinned ? '📌 ' : '') + n.title),
    n.body && h('p', {}, n.body.slice(0, 300)),
    h('div', { class: 'note-foot' },
      h('span', { class: 'tag type-' + n.type }, NOTE_TYPE_LABELS[n.type].replace(/s$/, '')),
      ...n.tags.slice(0, 4).map((t) => h('span', { class: 'tag' }, '#' + t)),
      h('span', { class: 'meta', style: null }, new Date(n.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })),
    ),
  )));
  if (!items.length) grid.append(h('div', { class: 'empty' }, q ? `No notes match "${noteQuery}".` : 'No notes here yet. Click "New note" or capture from the top bar.'));
}

function openNote(id) {
  const n = id ? state.notes.find((x) => x.id === id) : null;
  editingNoteId = n ? n.id : null;
  $('#note-dialog-title').textContent = n ? 'Edit note' : 'New note';
  $('#note-title').value = n ? n.title : '';
  $('#note-type').value = n ? n.type : (noteType !== 'all' ? noteType : 'inbox');
  $('#note-tags').value = n ? n.tags.join(', ') : '';
  $('#note-body').value = n ? n.body : '';
  $('#note-pinned').checked = n ? n.pinned : false;
  $('#note-delete').hidden = !n;
  $('#note-dialog').showModal();
  $('#note-title').focus();
}

function saveNoteFromDialog() {
  const data = {
    title: $('#note-title').value.trim().slice(0, 140) || 'Untitled',
    type: NOTE_TYPES.includes($('#note-type').value) ? $('#note-type').value : 'inbox',
    tags: [...new Set($('#note-tags').value.split(',').map((t) => t.trim().replace(/^#/, '').slice(0, 30)).filter(Boolean))].slice(0, 20),
    body: $('#note-body').value.slice(0, 50000),
    pinned: $('#note-pinned').checked,
    updatedAt: Date.now(),
  };
  const existing = editingNoteId && state.notes.find((x) => x.id === editingNoteId);
  if (existing) Object.assign(existing, data);
  else state.notes.push({ id: uid(), createdAt: Date.now(), ...data });
  $('#note-dialog').close();
  commit();
  toast('Note saved');
}

/* ---------------- Entertainment ---------------- */
let watchFilter = 'all';
function renderWatch() {
  const items = state.watch.filter((w) => watchFilter === 'all' || w.status === watchFilter)
    .sort((a, b) => Object.keys(WATCH_STATUS).indexOf(a.status) - Object.keys(WATCH_STATUS).indexOf(b.status) || b.createdAt - a.createdAt);

  const chip = (key, label) => h('button', { type: 'button', class: watchFilter === key ? 'active' : '', onclick: () => { watchFilter = key; renderWatch(); } },
    label, ' ', h('span', { class: 'count' }, key === 'all' ? state.watch.length : state.watch.filter((w) => w.status === key).length));
  $('#watch-filters').replaceChildren(chip('all', 'All'), ...Object.entries(WATCH_STATUS).map(([k, v]) => chip(k, v)));

  const list = $('#watch-list');
  list.replaceChildren(...items.map((w) => h('li', { class: w.status === 'done' ? 'done' : '' },
    h('span', { title: WATCH_KINDS[w.kind] }, WATCH_KINDS[w.kind].split(' ')[0]),
    h('span', { class: 'title' }, w.title),
    stars(w),
    h('select', { 'aria-label': 'Status', onchange: (e) => { w.status = e.target.value; commit(); } },
      ...Object.entries(WATCH_STATUS).map(([k, v]) => h('option', { value: k, selected: w.status === k }, v))),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete', onclick: () => { state.watch = state.watch.filter((x) => x !== w); commit(); } }, '✕'),
  )));
  if (!items.length) list.append(h('li', { class: 'empty' }, 'Keep track of what you want to watch, play and read.'));
}
function stars(item) {
  return h('span', { class: 'stars', role: 'group', 'aria-label': 'Rating' },
    ...[1, 2, 3, 4, 5].map((n) => h('button', {
      type: 'button', class: n <= item.rating ? 'on' : '', 'aria-label': `${n} star${n > 1 ? 's' : ''}`,
      onclick: () => { item.rating = item.rating === n ? 0 : n; commit(); },
    }, '★')));
}

/* ---------------- Music ---------------- */
let musicMood = 'all';
function renderMusic() {
  const moods = [...new Set(state.music.map((m) => m.mood).filter(Boolean))].sort();
  if (musicMood !== 'all' && !moods.includes(musicMood)) musicMood = 'all';
  $('#mood-options').replaceChildren(...moods.map((m) => h('option', { value: m })));
  const chip = (key, label) => h('button', { type: 'button', class: musicMood === key ? 'active' : '', onclick: () => { musicMood = key; renderMusic(); } }, label);
  $('#music-filters').replaceChildren(...(moods.length ? [chip('all', 'All'), ...moods.map((m) => chip(m, m))] : []));

  const items = state.music.filter((m) => musicMood === 'all' || m.mood === musicMood).sort((a, b) => b.createdAt - a.createdAt);
  const list = $('#music-list');
  list.replaceChildren(...items.map((m) => {
    const embed = embedFor(m.url);
    const link = safeUrl(m.url);
    return h('li', {},
      h('span', { 'aria-hidden': 'true' }, sourceIcon(m.url)),
      h('span', { class: 'title' }, m.title),
      m.mood && h('span', { class: 'tag' }, m.mood),
      embed && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Play here', title: 'Play here', onclick: () => play(m.title, embed) }, '▶'),
      link && h('a', { class: 'icon-btn', href: link, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Open link', title: 'Open in new tab' }, '↗'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete', onclick: () => { state.music = state.music.filter((x) => x !== m); commit(); } }, '✕'),
    );
  }));
  if (!items.length) list.append(h('li', { class: 'empty' }, 'Save your go-to playlists: focus music, workout mixes, favorite albums.'));
}

/* ---------------- YouTube ---------------- */
let channelCat = 'all';
function avatarColor(s) {
  let x = 0;
  for (const ch of s) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
  return `hsl(${x % 360} 55% 48%)`;
}
function renderChannels() {
  const cats = [...new Set(state.channels.map((c) => c.category).filter(Boolean))].sort();
  if (channelCat !== 'all' && !cats.includes(channelCat)) channelCat = 'all';
  $('#cat-options').replaceChildren(...cats.map((c) => h('option', { value: c })));
  const chip = (key, label) => h('button', { type: 'button', class: channelCat === key ? 'active' : '', onclick: () => { channelCat = key; renderChannels(); } }, label);
  $('#channel-filters').replaceChildren(...(cats.length ? [chip('all', 'All'), ...cats.map((c) => chip(c, c))] : []));

  const items = state.channels.filter((c) => channelCat === 'all' || c.category === channelCat)
    .sort((a, b) => a.name.localeCompare(b.name));
  const grid = $('#channel-grid');
  grid.replaceChildren(...items.map((c) => {
    const link = channelUrl(c.url);
    const avatar = h('span', { class: 'avatar', 'aria-hidden': 'true' }, c.name.trim().charAt(0).toUpperCase() || '?');
    avatar.style.background = avatarColor(c.name);
    const text = h('span', { class: 'ch-text' }, h('span', { class: 'ch-name' }, c.name), c.category && h('span', { class: 'meta' }, c.category));
    return h('div', { class: 'channel' },
      link ? h('a', { class: 'channel-link', href: link, target: '_blank', rel: 'noopener noreferrer', title: 'Open channel' }, avatar, text)
        : h('span', { class: 'channel-link' }, avatar, text),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove channel', onclick: () => { state.channels = state.channels.filter((x) => x !== c); commit(); } }, '✕'),
    );
  }));
  if (!items.length) grid.append(h('div', { class: 'empty' }, 'Add channels by @handle, e.g. @veritasium. Click one to open it.'));
}

function renderVideos() {
  const items = [...state.videos].sort((a, b) => (a.watched - b.watched) || b.createdAt - a.createdAt);
  const list = $('#video-list');
  list.replaceChildren(...items.map((v) => {
    const embed = embedFor(v.url);
    const link = safeUrl(v.url);
    const label = v.title || (link ? new URL(link).hostname + new URL(link).pathname : v.url);
    return h('li', { class: v.watched ? 'done' : '' },
      h('input', { type: 'checkbox', checked: v.watched, 'aria-label': 'Watched', onchange: () => { v.watched = !v.watched; commit(); } }),
      h('span', { class: 'title' }, label),
      embed && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Play here', title: 'Play here', onclick: () => play(label, embed) }, '▶'),
      link && h('a', { class: 'icon-btn', href: link, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Open on YouTube' }, '↗'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete', onclick: () => { state.videos = state.videos.filter((x) => x !== v); commit(); } }, '✕'),
    );
  }));
  if (!items.length) list.append(h('li', { class: 'empty' }, 'Paste video links to watch later (on a break, not during focus 😉).'));
}


/* ---------------- Research ---------------- */
// {q} is replaced with the URL-encoded query. Sources open in a new tab; nothing is sent from this page
// except the Wikipedia preview, which calls Wikipedia's public API directly.
const ddgSite = (site) => `https://duckduckgo.com/?q=site%3A${site}+{q}`;
const SEARCH_SOURCES = [
  { group: 'General', items: [
    { name: 'Wikipedia', url: 'https://en.wikipedia.org/w/index.php?search={q}' },
    { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q={q}' },
    { name: 'Google Scholar', url: 'https://scholar.google.com/scholar?q={q}' },
    { name: 'YouTube', url: 'https://www.youtube.com/results?search_query={q}' },
  ] },
  { group: 'Gaming reviews', items: [
    { name: 'Metacritic', url: 'https://www.metacritic.com/search/{q}/' },
    { name: 'OpenCritic', url: ddgSite('opencritic.com') },
    { name: 'IGN', url: 'https://www.ign.com/search?q={q}' },
    { name: 'Steam', url: 'https://store.steampowered.com/search/?term={q}' },
    { name: 'HowLongToBeat', url: ddgSite('howlongtobeat.com') },
    { name: 'r/gaming', url: 'https://www.reddit.com/r/gaming/search/?q={q}' },
  ] },
  { group: 'IT & tech', items: [
    { name: 'Stack Overflow', url: 'https://stackoverflow.com/search?q={q}' },
    { name: 'MDN', url: 'https://developer.mozilla.org/en-US/search?q={q}' },
    { name: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-us/search/?terms={q}' },
    { name: 'GitHub', url: 'https://github.com/search?q={q}&type=repositories' },
    { name: 'CVE (NVD)', url: 'https://nvd.nist.gov/vuln/search/results?form_type=Basic&results_type=overview&search_type=all&query={q}' },
    { name: 'r/sysadmin', url: 'https://www.reddit.com/r/sysadmin/search/?q={q}' },
  ] },
];

const REFERENCE_LINKS = [
  { group: 'IT & learning', items: [
    ['roadmap.sh', 'https://roadmap.sh/'],
    ['MDN Web Docs', 'https://developer.mozilla.org/'],
    ['Microsoft Learn', 'https://learn.microsoft.com/'],
    ['AWS Docs', 'https://docs.aws.amazon.com/'],
    ['OWASP Top 10', 'https://owasp.org/www-project-top-ten/'],
    ['CISA KEV catalog', 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog'],
    ['Cloudflare Learning', 'https://www.cloudflare.com/learning/'],
    ['DevDocs', 'https://devdocs.io/'],
  ] },
  { group: 'Gaming', items: [
    ['OpenCritic', 'https://opencritic.com/'],
    ['Metacritic', 'https://www.metacritic.com/game/'],
    ['HowLongToBeat', 'https://howlongtobeat.com/'],
    ['PCGamingWiki', 'https://www.pcgamingwiki.com/'],
    ['ProtonDB', 'https://www.protondb.com/'],
  ] },
  { group: 'Knowledge', items: [
    ['Wikipedia', 'https://en.wikipedia.org/'],
    ['Wikipedia: Current events', 'https://en.wikipedia.org/wiki/Portal:Current_events'],
    ['arXiv', 'https://arxiv.org/'],
    ['Khan Academy', 'https://www.khanacademy.org/'],
  ] },
];

let resourceCat = 'all';

function sourceUrl(tpl, q) { return tpl.replace('{q}', encodeURIComponent(q)); }

function renderResearchStatic() {
  $('#source-groups').replaceChildren(...SEARCH_SOURCES.map((g) => h('div', { class: 'source-group' },
    h('h4', {}, g.group),
    h('div', { class: 'row' }, ...g.items.map((src) => h('button', {
      type: 'button',
      onclick: () => {
        const q = $('#research-q').value.trim();
        if (!q) { $('#research-q').focus(); toast('Type something to search first'); return; }
        window.open(sourceUrl(src.url, q), '_blank', 'noopener,noreferrer');
      },
    }, src.name))),
  )));
  $('#ref-links').replaceChildren(...REFERENCE_LINKS.map((g) => h('div', {},
    h('h4', {}, g.group),
    h('div', { class: 'row' }, ...g.items.map(([name, url]) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, name))),
  )));
  $('#resource-cat').replaceChildren(...Object.entries(RESOURCE_CATS).map(([k, v]) => h('option', { value: k }, v)));
}

function renderResources() {
  const items = state.resources.filter((r) => resourceCat === 'all' || r.category === resourceCat).sort((a, b) => b.createdAt - a.createdAt);
  const chip = (key, label) => h('button', { type: 'button', class: resourceCat === key ? 'active' : '', onclick: () => { resourceCat = key; renderResources(); } },
    label, ' ', h('span', { class: 'count' }, key === 'all' ? state.resources.length : state.resources.filter((r) => r.category === key).length));
  $('#resource-filters').replaceChildren(chip('all', 'All'), ...Object.entries(RESOURCE_CATS).map(([k, v]) => chip(k, v)));
  const list = $('#resource-list');
  list.replaceChildren(...items.map((r) => {
    const link = safeUrl(r.url);
    return h('li', {},
      h('span', { 'aria-hidden': 'true' }, RESOURCE_CATS[r.category].split(' ')[0]),
      link ? h('a', { class: 'title', href: link, target: '_blank', rel: 'noopener noreferrer' }, r.title) : h('span', { class: 'title' }, r.title),
      link && h('span', { class: 'meta' }, new URL(link).hostname.replace(/^www\./, '')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete', onclick: () => { state.resources = state.resources.filter((x) => x !== r); commit(); } }, '✕'),
    );
  }));
  if (!items.length) list.append(h('li', { class: 'empty' }, 'Save docs, guides, cheat sheets and review sites you come back to.'));
}

/* Wikipedia preview: search, then fetch the top article's plain-text summary. */
let wikiRequest = 0;
async function wikiLookup(query) {
  const box = $('#wiki-result');
  const openLink = $('#wiki-open');
  const reqId = ++wikiRequest;
  box.replaceChildren(h('p', { class: 'empty' }, 'Searching Wikipedia…'));
  openLink.hidden = true;
  try {
    const searchUrl = 'https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=6&srsearch=' + encodeURIComponent(query);
    const res = await fetch(searchUrl);
    if (!res.ok) throw new Error('search failed');
    const hits = ((await res.json()).query || {}).search || [];
    if (reqId !== wikiRequest) return;
    if (!hits.length) { box.replaceChildren(h('p', { class: 'empty' }, `No Wikipedia articles found for "${query}".`)); return; }
    await wikiShow(hits[0].title, hits.slice(1).map((x) => x.title), reqId);
  } catch {
    if (reqId !== wikiRequest) return;
    box.replaceChildren(h('p', { class: 'empty' }, "Couldn't reach Wikipedia. Check your connection, or use the Wikipedia button to open it in a new tab."));
  }
}
async function wikiShow(title, others, reqId = ++wikiRequest) {
  const box = $('#wiki-result');
  const openLink = $('#wiki-open');
  const res = await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_')));
  if (!res.ok) throw new Error('summary failed');
  const data = await res.json();
  if (reqId !== wikiRequest) return;
  const pageUrl = safeUrl(data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page) ||
    'https://en.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_'));
  const thumb = data.thumbnail && safeUrl(data.thumbnail.source);
  const img = thumb && new URL(thumb).hostname === 'upload.wikimedia.org' ? h('img', { src: thumb, alt: '' }) : null;
  const saveBtn = h('button', {
    type: 'button', class: 'ghost',
    onclick: () => {
      const now = Date.now();
      state.notes.push({ id: uid(), title: str(data.title, 140) || title, body: `${str(data.extract, 5000)}\n\nSource: ${pageUrl}`, tags: ['wikipedia'], type: 'resource', pinned: false, createdAt: now, updatedAt: now });
      commit();
      toast('Saved to Brain → Resources');
    },
  }, '🧠 Save to Brain');
  box.replaceChildren(
    h('div', { class: 'wiki-main' }, img,
      h('div', {},
        h('h4', {}, str(data.title, 200) || title),
        data.description && h('p', { class: 'muted small' }, str(data.description, 300)),
        h('p', {}, str(data.extract, 3000) || 'No summary available for this article.'),
      )),
    h('div', { class: 'row' }, saveBtn),
    others && others.length ? h('ul', { class: 'wiki-more' },
      h('li', { class: 'muted small' }, 'Other matches:'),
      ...others.map((t) => h('li', {}, h('button', { type: 'button', onclick: () => wikiShow(t, null).catch(() => toast("Couldn't load that article")) }, t)))) : null,
  );
  openLink.href = pageUrl;
  openLink.hidden = false;
}

/* ---------------- Mini player ---------------- */
function play(title, embed) {
  const frame = h('iframe', {
    src: embed.src,
    class: embed.kind,
    title: title,
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
    allowfullscreen: true,
    referrerpolicy: 'strict-origin-when-cross-origin',
    loading: 'lazy',
  });
  $('#player-title').textContent = title;
  $('#player-frame').replaceChildren(frame);
  $('#player').hidden = false;
}
function closePlayer() {
  $('#player-frame').replaceChildren();
  $('#player').hidden = true;
}

/* ---------------- Badges ---------------- */
function renderBadges() {
  const today = dateKey();
  const due = state.tasks.filter((t) => !t.done && t.due && t.due <= today).length;
  $('#badge-today').textContent = due || '';
  const inbox = state.notes.filter((n) => n.type === 'inbox').length;
  $('#badge-brain').textContent = inbox || '';
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  $('#tile-brain').textContent = inbox ? `${inbox} in inbox` : plural(state.notes.length, 'note');
  const playing = state.watch.filter((w) => w.status === 'doing').length;
  $('#tile-ent').textContent = playing ? `${playing} in progress` : plural(state.watch.filter((w) => w.status === 'want').length, 'on the list', 'on the list');
  $('#tile-music').textContent = plural(state.music.length, 'saved', 'saved');
  $('#tile-yt').textContent = plural(state.channels.length, 'channel');
  const upcoming = state.tasks.filter((t) => !t.done && t.due && t.due >= today && t.due <= dateKey(addDays(new Date(), 7))).length;
  $('#tile-cal').textContent = `${upcoming} due this week`;
  $('#tile-research').textContent = plural(state.resources.length, 'resource');
}

function renderAll() {
  renderHeader();
  renderTop3();
  renderTasks();
  renderSchedule();
  renderCalendar();
  renderFocusStats();
  renderInbox();
  renderNotes();
  renderWatch();
  renderMusic();
  renderChannels();
  renderVideos();
  renderResources();
  renderBadges();
}

/* ---------------- Backup ---------------- */
function exportBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `second-brain-backup-${dateKey()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Backup downloaded');
}
async function importBackup(file) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) { toast('That file is too large to be a backup'); return; }
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data !== 'object' || data.version !== SCHEMA_VERSION) throw new Error('not a backup');
    if (!confirm('Replace everything on this dashboard with the backup? This cannot be undone.')) return;
    state = normalize(data);
    rollover();
    save();
    applyTheme();
    timerSetMode('work');
    renderAll();
    toast('Backup restored');
  } catch {
    toast("That file isn't a Second Brain backup");
  }
}

/* ---------------- Wire up events ---------------- */
function init() {
  // Static select options
  $('#note-type').replaceChildren(...NOTE_TYPES.map((t) => h('option', { value: t }, NOTE_TYPE_LABELS[t].replace(/s$/, ''))));
  $('#watch-kind').replaceChildren(...Object.entries(WATCH_KINDS).map(([k, v]) => h('option', { value: k }, v)));
  $('#watch-status').replaceChildren(...Object.entries(WATCH_STATUS).map(([k, v]) => h('option', { value: k }, v)));
  $$('#task-filters button').forEach((b) => { b.dataset.label = b.textContent; });

  // Quick capture
  $('#capture-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#capture-input');
    const text = input.value.trim();
    if (!text) return;
    if ($('#capture-kind').value === 'task') {
      state.tasks.push({ id: uid(), text: text.slice(0, 200), due: '', priority: 'normal', done: false, doneAt: 0, createdAt: Date.now() });
      toast('Task added');
    } else {
      const now = Date.now();
      state.notes.push({ id: uid(), title: text.slice(0, 140), body: text.length > 140 ? text : '', tags: [], type: 'inbox', pinned: false, createdAt: now, updatedAt: now });
      toast('Captured to Inbox');
    }
    input.value = '';
    commit();
  });

  // Top 3
  $$('.top3-text').forEach((inp) => inp.addEventListener('input', () => {
    rollover();
    state.top3.items[+inp.dataset.i] = inp.value.slice(0, 140);
    save();
  }));
  $$('.top3-check').forEach((c) => c.addEventListener('change', () => {
    rollover();
    state.top3.done[+c.dataset.i] = c.checked;
    save();
    renderTop3();
    if (state.top3.done.every(Boolean) && state.top3.items.every((x) => x.trim())) toast('All Top 3 done. Great day! 🎉');
  }));

  // Tasks
  $('#task-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('#task-text').value.trim();
    if (!text) return;
    state.tasks.push({
      id: uid(), text: text.slice(0, 200), due: $('#task-due').value || '',
      priority: PRIORITIES.includes($('#task-priority').value) ? $('#task-priority').value : 'normal',
      done: false, doneAt: 0, createdAt: Date.now(),
    });
    e.target.reset();
    commit();
  });
  $$('#task-filters button').forEach((b) => b.addEventListener('click', () => { taskFilter = b.dataset.filter; renderTasks(); }));
  $('#clear-done').addEventListener('click', () => {
    const n = state.tasks.filter((t) => t.done).length;
    if (n && confirm(`Remove ${n} completed task${n > 1 ? 's' : ''}?`)) { state.tasks = state.tasks.filter((t) => !t.done); commit(); }
  });

  // Schedule
  $('#block-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const time = $('#block-time').value;
    const label = $('#block-label').value.trim();
    if (!/^\d{2}:\d{2}$/.test(time) || !label) return;
    state.schedule.push({ id: uid(), date: dateKey(), time, label: label.slice(0, 120) });
    e.target.reset();
    commit();
  });

  // Timer
  $('#timer-start').addEventListener('click', () => { if (timer.running) { timerStop(); renderTimer(); } else timerStart(); });
  $('#timer-reset').addEventListener('click', () => timerSetMode(timer.mode));
  $$('.seg [data-mode]').forEach((b) => b.addEventListener('click', () => timerSetMode(b.dataset.mode)));
  const setWork = $('#set-work');
  const setBreak = $('#set-break');
  setWork.value = state.settings.work;
  setBreak.value = state.settings.brk;
  const onDuration = () => {
    state.settings.work = clampInt(setWork.value, 1, 180, 25);
    state.settings.brk = clampInt(setBreak.value, 1, 60, 5);
    save();
    if (!timer.running) timerSetMode(timer.mode);
  };
  setWork.addEventListener('change', onDuration);
  setBreak.addEventListener('change', onDuration);

  // Notes
  $('#new-note').addEventListener('click', () => openNote(null));
  $('#note-search').addEventListener('input', (e) => { noteQuery = e.target.value; renderNotes(); });
  $('#note-form').addEventListener('submit', (e) => { e.preventDefault(); saveNoteFromDialog(); });
  $('#note-cancel').addEventListener('click', () => $('#note-dialog').close());
  $('#note-delete').addEventListener('click', () => {
    if (!editingNoteId || !confirm('Delete this note?')) return;
    state.notes = state.notes.filter((n) => n.id !== editingNoteId);
    $('#note-dialog').close();
    commit();
    toast('Note deleted');
  });

  // Entertainment
  $('#watch-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('#watch-title').value.trim();
    if (!title) return;
    state.watch.push({ id: uid(), title: title.slice(0, 140), kind: $('#watch-kind').value, status: $('#watch-status').value, rating: 0, createdAt: Date.now() });
    $('#watch-title').value = '';
    commit();
  });

  // Music
  $('#music-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('#music-title').value.trim();
    const rawUrl = $('#music-url').value.trim();
    const url = rawUrl ? safeUrl(withScheme(rawUrl)) : '';
    if (!title) return;
    if (rawUrl && !url) { toast('That link doesn\u2019t look right'); return; }
    state.music.push({ id: uid(), title: title.slice(0, 140), url: url || '', mood: $('#music-mood').value.trim().slice(0, 30), createdAt: Date.now() });
    e.target.reset();
    commit();
    if (url && !embedFor(url)) toast('Saved. This link will open in a new tab.');
  });

  // Channels
  $('#channel-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#channel-name').value.trim();
    const url = channelUrl($('#channel-url').value);
    if (!name) return;
    if (!url) { toast('Use an @handle or a youtube.com channel link'); return; }
    state.channels.push({ id: uid(), name: name.slice(0, 80), url, category: $('#channel-cat').value.trim().slice(0, 30) });
    e.target.reset();
    commit();
  });

  // Watch later
  $('#video-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = safeUrl(withScheme($('#video-url').value));
    if (!url || !embedFor(url)) { toast('Paste a YouTube video or playlist link'); return; }
    state.videos.push({ id: uid(), url, title: $('#video-title').value.trim().slice(0, 140), watched: false, createdAt: Date.now() });
    e.target.reset();
    commit();
  });

  // Calendar
  $('#cal-prev').addEventListener('click', () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); renderCalendar(); });
  $('#cal-next').addEventListener('click', () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); renderCalendar(); });
  $('#cal-today').addEventListener('click', () => { calSelected = dateKey(); calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1); renderCalendar(); });
  $('#cal-task-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('#cal-task-text').value.trim();
    if (!text) return;
    state.tasks.push({
      id: uid(), text: text.slice(0, 200), due: calSelected,
      priority: PRIORITIES.includes($('#cal-task-priority').value) ? $('#cal-task-priority').value : 'normal',
      done: false, doneAt: 0, createdAt: Date.now(),
    });
    $('#cal-task-text').value = '';
    commit();
  });
  $('#cal-block-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const time = $('#cal-block-time').value;
    const label = $('#cal-block-label').value.trim();
    if (!/^\d{2}:\d{2}$/.test(time) || !label) return;
    state.schedule.push({ id: uid(), date: calSelected, time, label: label.slice(0, 120) });
    e.target.reset();
    commit();
  });

  // Research
  renderResearchStatic();
  $('#research-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#research-q').value.trim();
    if (q) wikiLookup(q);
  });
  $('#resource-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const title = $('#resource-title').value.trim();
    const url = safeUrl(withScheme($('#resource-url').value));
    if (!title) return;
    if (!url) { toast('That link doesn\u2019t look right'); return; }
    const category = $('#resource-cat').value in RESOURCE_CATS ? $('#resource-cat').value : 'general';
    state.resources.push({ id: uid(), title: title.slice(0, 140), url, category, createdAt: Date.now() });
    $('#resource-title').value = '';
    $('#resource-url').value = '';
    commit();
  });

  // Player, theme, backup
  $('#player-close').addEventListener('click', closePlayer);
  $('#theme-toggle').addEventListener('click', () => {
    state.settings.theme = state.settings.theme === 'light' ? 'dark' : 'light';
    save();
    applyTheme();
  });
  $('#export-btn').addEventListener('click', exportBackup);
  $('#import-btn').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', (e) => { importBackup(e.target.files[0]); e.target.value = ''; });
  $$('[data-proxy]').forEach((b) => b.addEventListener('click', () => $('#' + b.dataset.proxy).click()));

  // Keyboard shortcuts: Ctrl/Cmd+K = capture, "/" = search notes
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#capture-input').focus(); return; }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === '/' && !typing && !$('#note-dialog').open) {
      e.preventDefault();
      location.hash = 'brain';
      $('#note-search').focus();
    }
  });

  // Keep data in sync if the dashboard is open in two tabs
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY && e.newValue) {
      try { state = normalize(JSON.parse(e.newValue)); applyTheme(); renderAll(); } catch { /* ignore */ }
    }
  });

  window.addEventListener('hashchange', showView);

  // Refresh clock, "Now" marker and daily rollover every 30s
  setInterval(() => { if (rollover()) renderAll(); else { renderHeader(); renderSchedule(); } }, 15000);

  rollover();
  if (!storage.ok) $('#storage-warning').hidden = false;
  else save();
  applyTheme();
  timerSetMode('work');
  showView();
  renderAll();
}

init();
