/*
 * Chadwick Core 2 OS dashboard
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
// The name in the greeting ("Good Morning Reggie"); it can still be changed with the ✎ button
const GREET_NAME = 'Reggie';
/* Running as a page inside Claude (claude.ai / the Claude apps)? There, data is kept in the
   person's Claude account (which also syncs it between devices), and a few browser features
   (service workers, embedded players, calls to other websites, file downloads) aren't allowed. */
const IN_CLAUDE = !!(window.claude && typeof window.claude.use === 'function');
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
const REMIND_OPTIONS = [[-1, 'No reminder'], [0, 'At due time'], [5, '5 min before'], [15, '15 min before'], [30, '30 min before'], [60, '1 hour before'], [1440, '1 day before']];
const REMIND_VALUES = REMIND_OPTIONS.map((o) => o[0]);
const TIME_RE = /^\d{2}:\d{2}$/;
const REPEAT_OPTIONS = [['', 'No repeat'], ['daily', 'Every day'], ['weekdays', 'Weekdays (Mon\u2013Fri)'], ['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Every month'], ['quarterly', 'Every 3 months'], ['halfyearly', 'Every 6 months'], ['yearly', 'Every year']];
/* Appointments are tasks with an `appt` part: who, where, how long, travel time, a second reminder
   and a short prep list. Two reminders by default (a day before and an hour before), because
   reminder studies find that helps people turn up (see docs/time-management-research.md, #15). */
const APPT_TYPES = { medical: ['🩺', 'Medical'], routine: ['📅', 'Routine'] };
const APPT_MED_RE = /\b(dentist|dental|doctor|dr\.?|physician|clinic|hospital|check-?up|physical|therap(?:y|ist)|physio|chiro\w*|optometrist|eye exam|derma\w*|pediatric\w*|cardio\w*|ortho\w*|obgyn|gyn\w*|surgeon|surgery|lab work|blood (?:work|test)|x-?ray|mri|scan|vaccin\w*|flu shot|pharmacy|prescription|counsel(?:l)?ing|psychiatr\w*)\b/i;
const APPT_ROUTINE_RE = /\b(appointment|appt|haircut|barber|salon|nails?|oil change|car service|tire|tyre|mechanic|inspection|vet|groomer|grooming|massage|tax(?:es)? (?:prep|appointment)|bank appointment|dmv|interview|consultation)\b/i;
const APPT_MED_PREP = ['Insurance card and ID', 'List of current medicines', 'Questions to ask'];
const APPT_DURS = [15, 30, 45, 60, 90, 120, 180, 240];
const APPT_TRAVEL = [0, 10, 15, 20, 30, 45, 60, 90];
function apptKind(text) { return APPT_MED_RE.test(text) ? 'medical' : APPT_ROUTINE_RE.test(text) ? 'routine' : ''; }
/* Workflow flags (flow.js): a task or project step can be Waiting on someone or Blocked.
   `by` points at what it waits for: "t:<task id>" or "s:<project id>:<step id>". Cleared flags are
   kept briefly in `held`, for the "What held you up" tally in Insights. */
const FLAG_KINDS = { wait: ['⏳', 'Waiting on'], block: ['⛔', 'Blocked'] };
const FLAG_WHY = ['Waiting for a reply', 'Need information', 'Another task first', 'Parts or supplies', 'Money or approval', 'No time yet', 'Other'];
const FLAG_REF_RE = /^(t:[\w-]{1,64}|s:[\w-]{1,64}:[\w-]{1,64})$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
function normFlag(f) {
  if (!f || typeof f !== 'object' || !(f.k in FLAG_KINDS)) return null;
  const s = (v, n) => (typeof v === 'string' ? v.slice(0, n).trim() : '');
  const out = { k: f.k, since: Number.isFinite(f.since) && f.since > 0 ? f.since : Date.now() };
  if (s(f.who, 60)) out.who = s(f.who, 60);
  if (s(f.note, 140)) out.note = s(f.note, 140);
  if (FLAG_WHY.includes(f.why)) out.why = f.why;
  if (typeof f.by === 'string' && FLAG_REF_RE.test(f.by)) out.by = f.by;
  if (DAY_RE.test(f.follow || '')) out.follow = f.follow;
  if (DAY_RE.test(f.nudged || '')) out.nudged = f.nudged;
  return out;
}
function normHeld(a) {
  return (Array.isArray(a) ? a : []).filter((x) => x && x.k in FLAG_KINDS && Number.isFinite(x.from) && Number.isFinite(x.to) && x.to >= x.from)
    .map((x) => ({ k: x.k, from: x.from, to: x.to, ...(FLAG_WHY.includes(x.why) ? { why: x.why } : {}) })).slice(-8);
}
const AUTO_RULES = ['follow', 'unblock', 'close', 'overdue'];
function normAuto(a) { return Object.fromEntries(AUTO_RULES.map((k) => [k, !(a && a[k] === false)])); }
const flagParts = (x) => ({ ...((f) => (f ? { flag: f } : {}))(normFlag(x.flag)), ...((hl) => (hl.length ? { held: hl } : {}))(normHeld(x.held)) });

/* Family members (family.js) and homeschool (homeschool.js). Colours are fixed hues that read on
   every theme; "me" is the dashboard's owner and is never stored as a person. */
const PERSON_COLORS = { blue: '#74a6ff', green: '#2fd08a', amber: '#ffbe3d', pink: '#f58bbf', violet: '#b48cff', teal: '#3cc9c0', coral: '#ff7b6b', slate: '#9aa7bd' };
const PERSON_COLOR_KEYS = Object.keys(PERSON_COLORS);
const HS_MARKS = { present: ['✓', 'Present'], half: ['½', 'Half day'], absent: ['✕', 'Absent'], off: ['🌴', 'Day off'] };
const FOR_RE = /^(me|[\w-]{1,64})$/;
function normHsItem(x, isDate) {
  const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const id = typeof x.id === 'string' && x.id ? x.id.slice(0, 64) : uid();
  const base = { id, t: x.t, createdAt: Number.isFinite(x.createdAt) ? x.createdAt : Date.now(), updatedAt: Number.isFinite(x.updatedAt) ? x.updatedAt : 0 };
  const ref = (v) => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : '');
  const col = (v) => (PERSON_COLORS[v] ? v : 'blue');
  if (x.t === 'stu') {
    if (!s(x.name, 40)) return null;
    return { ...base, name: s(x.name, 40), emoji: s(x.emoji, 8), color: col(x.color), fam: ref(x.fam), goalDays: clampInt(x.goalDays, 0, 400, 180), goalHours: clampInt(x.goalHours, 0, 2000, 0),
      from: isDate(x.from) ? x.from : '', to: isDate(x.to) ? x.to : '' };
  }
  if (x.t === 'sub') {
    if (!s(x.name, 60) || !ref(x.stu)) return null;
    const days = [...new Set((Array.isArray(x.days) ? x.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    return { ...base, stu: x.stu, name: s(x.name, 60), color: col(x.color), days: days.length ? days : [1, 2, 3, 4, 5], mins: clampInt(x.mins, 5, 600, 30),
      start: isDate(x.start) ? x.start : '', order: clampInt(x.order, 0, 999, 0) };
  }
  if (x.t === 'les') {
    if (!s(x.title, 160) || !ref(x.sub)) return null;
    return { ...base, sub: x.sub, n: clampInt(x.n, 0, 99999, 0), title: s(x.title, 160), date: isDate(x.date) ? x.date : '', done: !!x.done,
      doneAt: Number.isFinite(x.doneAt) ? x.doneAt : 0, skip: !!x.skip, mins: clampInt(x.mins, 0, 600, 0), note: s(x.note, 200), score: s(x.score, 20) };
  }
  if (x.t === 'day') {
    if (!ref(x.stu) || !isDate(x.date) || !(x.mark in HS_MARKS)) return null;
    return { ...base, stu: x.stu, date: x.date, mark: x.mark, note: s(x.note, 120) };
  }
  if (x.t === 'book') {
    if (!ref(x.stu) || !s(x.title, 160)) return null;
    return { ...base, stu: x.stu, title: s(x.title, 160), by: s(x.by, 80), date: isDate(x.date) ? x.date : '', sub: ref(x.sub) };
  }
  return null;
}

function normAppt(a) {
  if (!a || typeof a !== 'object') return null;
  const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  return {
    type: a.type in APPT_TYPES ? a.type : 'routine', with: s(a.with, 80), place: s(a.place, 160),
    dur: clampInt(a.dur, 5, 600, 60), travel: clampInt(a.travel, 0, 240, 0),
    remind2: REMIND_VALUES.includes(a.remind2) ? a.remind2 : 1440,
    prep: (Array.isArray(a.prep) ? a.prep : []).filter((p) => p && s(p.t, 120)).slice(0, 20).map((p) => ({ t: s(p.t, 120), d: !!p.d })),
  };
}
const REPEAT_VALUES = REPEAT_OPTIONS.map((o) => o[0]);
// Synced data: lists merge item by item; these single objects merge as a whole.
const COLLECTIONS = ['tasks', 'schedule', 'notes', 'watch', 'music', 'channels', 'videos', 'resources', 'projects', 'mapnodes', 'yttopics', 'journal', 'school', 'family', 'hs', 'books', 'shelves'];
// Mind maps (mindmap.js): which maps exist, and the colors your own bubbles can have
const MAP_KINDS = ['all', 'research', 'tasks', 'projects'];
const MAP_COLORS = ['pink', 'blue', 'green', 'amber', 'violet', 'teal'];
// Parts of life a task or project belongs to
const AREAS = { work: ['💼', 'Work'], home: ['🏠', 'Home'], personal: ['🙂', 'Personal'], family: ['👪', 'Family'] };
const AREA_KEYS = Object.keys(AREAS);
// Imported class calendar items (school.js)
const SCHOOL_KINDS = { class: ['🎓', 'Class'], exam: ['📝', 'Exam'], due: ['📌', 'Due date'], break: ['🌴', 'No class'], event: ['🏫', 'School event'] };
/* Work / Personal / All switch. Saved on this device only (like the theme), so a work PC can stay on
   Work while the tablet stays on Personal. Work = the Work area; Personal = Home, Personal and Family.
   Anything with no area (a loose task or time block) shows on both sides, so nothing gets lost. */
const SCOPE_KEY = 'secondbrain.scope';
const SCOPES = { all: 'All', work: 'Work', personal: 'Personal' };
let scope = (() => { try { const v = localStorage.getItem(SCOPE_KEY); return v in SCOPES ? v : 'all'; } catch { return 'all'; } })();
const inScope = (x) => scope === 'all' || !x || !x.area || (scope === 'work' ? x.area === 'work' : x.area !== 'work');
const scoped = (list) => (scope === 'all' ? list : list.filter(inScope));
const scopeAreas = () => AREA_KEYS.filter((k) => inScope({ area: k }));
const scopeArea = () => (scope === 'all' ? '' : scope); // area for new items added while a side is chosen
const PROJECT_STATUS = { todo: 'Not started', doing: 'In progress', waiting: 'Waiting on someone', blocked: 'Blocked', done: 'Done' };
const SINGLETONS = ['top3', 'focus', 'settings'];
const THEMES = ['noir', 'volcano', 'ember', 'nebula', 'blaze', 'dusk', 'flame', 'slate', 'prism', 'tiger', 'light'];
// Version of the default-theme move below. Removed themes (Liquid, Cherry, Console) fall back to Noir in normalize().
const SKIN_VERSION_KEY = 'secondbrain.skinv';
const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const clampDb = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.max(-12, Math.min(12, n)) * 2) / 2 : 0; };
function normEq(e) {
  const o = { on: true, preamp: 0, bands: EQ_FREQS.map(() => 0), preset: 'flat' };
  if (e && typeof e === 'object') {
    o.on = e.on !== false;
    o.preamp = clampDb(e.preamp);
    if (Array.isArray(e.bands)) o.bands = o.bands.map((_, i) => clampDb(e.bands[i]));
    o.preset = (typeof e.preset === 'string' && /^[a-z]{1,20}$/.test(e.preset)) ? e.preset : 'custom';
  }
  return o;
}
// IT Lab groups (itlab.js): a saved IT link can belong to one, and can be pinned to the top of that page
const IT_GROUPS = ['windows', 'linux', 'hardware', 'cli', 'fixes', 'network', 'courses', 'ai'];
const RESOURCE_CATS = { it: '💻 IT & tech', gaming: '🎮 Gaming', learning: '📘 Learning', notebook: '📓 Notebooks', general: '🌐 General' };

function defaults() {
  const today = dateKey();
  return {
    version: SCHEMA_VERSION,
    tasks: [], schedule: [], notes: [], watch: [], music: [], channels: [], videos: [], resources: [], projects: [], mapnodes: [], yttopics: [], journal: [], school: [], family: [], hs: [], books: [], shelves: [],
    top3: { date: today, items: ['', '', ''], done: [false, false, false] },
    focus: { date: today, sessions: 0, minutes: 0 },
    settings: { theme: 'noir', name: GREET_NAME, work: 25, brk: 5, remindTime: '09:00', remindSound: true, eq: normEq(), dayHours: 8, auto: normAuto() },
    deleted: {},
    stamps: { top3: 0, focus: 0, settings: 0 },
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
    time: isDate(x.due) && TIME_RE.test(x.time) ? x.time : '',
    remind: REMIND_VALUES.includes(x.remind) ? x.remind : (isDate(x.due) ? 0 : -1),
    snooze: num(x.snooze, 0), reminded: str(x.reminded, 40), alert: !!x.alert,
    legacy: !('remind' in x), updatedAt: num(x.updatedAt, 0),
    repeat: isDate(x.due) && REPEAT_VALUES.includes(x.repeat) ? x.repeat : '',
    repeatDay: Number.isInteger(x.repeatDay) && x.repeatDay >= 1 && x.repeatDay <= 31 ? x.repeatDay : (isDate(x.due) ? Number(x.due.slice(8)) : 0),
    seriesId: str(x.seriesId, 64), spawnedFrom: str(x.spawnedFrom, 64),
    area: AREA_KEYS.includes(x.area) ? x.area : '',
    est: clampInt(x.est, 0, 2400, 0), // optional time estimate, in minutes
    ...((a) => (a ? { appt: a } : {}))(normAppt(x.appt)),
    ...flagParts(x),
    ...((f) => (f.length ? { for: f } : {}))([...new Set((Array.isArray(x.for) ? x.for : []).filter((v) => typeof v === 'string' && FOR_RE.test(v)))].slice(0, 8)),
  });
  d.schedule = arr(raw.schedule, (x) => isDate(x.date) && /^\d{2}:\d{2}$/.test(x.time) && {
    id: id(x), date: x.date, time: x.time, label: str(x.label, 120), updatedAt: num(x.updatedAt, 0),
    ...(AREA_KEYS.includes(x.area) ? { area: x.area } : {}),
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
    rating: Math.max(0, Math.min(5, Math.round(num(x.rating, 0)))), createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0),
  });
  d.music = arr(raw.music, (x) => str(x.title) && {
    id: id(x), title: str(x.title, 140), url: str(x.url, 2000), mood: str(x.mood, 30), createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0),
  });
  d.channels = arr(raw.channels, (x) => str(x.name) && {
    id: id(x), name: str(x.name, 80), url: str(x.url, 2000), category: str(x.category, 30), updatedAt: num(x.updatedAt, 0),
  });
  d.videos = arr(raw.videos, (x) => str(x.url) && {
    id: id(x), url: str(x.url, 2000), title: str(x.title, 140), watched: !!x.watched, createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0),
  });
  d.resources = arr(raw.resources, (x) => str(x.title) && safeUrl(x.url) && {
    id: id(x), title: str(x.title, 140), url: str(x.url, 2000),
    category: x.category in RESOURCE_CATS ? x.category : 'general', createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0),
    ...(IT_GROUPS.includes(x.group) ? { group: x.group } : {}), ...(x.pinned ? { pinned: true } : {}), ...(x.fromLibrary ? { fromLibrary: true } : {}),
  });
  // Projects: kept well under the 256 KB a single saved item may use inside Claude
  const person = (v) => str(v, 60).trim();
  d.projects = arr(raw.projects, (x) => str(x.title).trim() && {
    id: id(x), title: str(x.title, 140).trim(), area: AREA_KEYS.includes(x.area) ? x.area : 'personal',
    status: x.status in PROJECT_STATUS ? x.status : 'todo',
    priority: PRIORITIES.includes(x.priority) ? x.priority : 'normal',
    due: isDate(x.due) ? x.due : '', goal: str(x.goal, 2000),
    people: arr(x.people, (p) => person(p.name) && { id: id(p), name: person(p.name), role: str(p.role, 80) }).slice(0, 30),
    steps: arr(x.steps, (st) => str(st.text).trim() && {
      id: id(st), text: str(st.text, 200).trim(), who: person(st.who), due: isDate(st.due) ? st.due : '',
      done: !!st.done, doneAt: num(st.doneAt, 0),
      start: isDate(st.start) ? st.start : '', est: clampInt(st.est, 0, 2400, 0),
      ...(typeof st.after === 'string' && /^[\w-]{1,64}$/.test(st.after) && st.after !== st.id ? { after: st.after } : {}), // waits for this step to finish
      ...(st.ms ? { ms: true } : {}), // milestone: a key date, not a stretch of work
      ...(isDate(st.bs) && isDate(st.be) && st.be >= st.bs ? { bs: st.bs, be: st.be } : {}), // the saved plan, to compare against
      ...flagParts(st), // Waiting or Blocked (flow.js)
    }).slice(0, 100),
    notes: arr(x.notes, (n) => str(n.text).trim() && { id: id(n), at: num(n.at, Date.now()), text: str(n.text, 1000) }).slice(0, 150),
    createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0), doneAt: num(x.doneAt, 0),
  });
  // Your own mind-map bubbles: hang off any bubble (by its key), kept small
  d.mapnodes = arr(raw.mapnodes, (x) => str(x.text).trim() && /^[\w:.~+-]{1,120}$/.test(str(x.parent, 120)) && {
    id: id(x), map: MAP_KINDS.includes(x.map) ? x.map : 'all', parent: str(x.parent, 120),
    text: str(x.text, 140).trim(), note: str(x.note, 2000), color: MAP_COLORS.includes(x.color) ? x.color : '',
    createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0),
  }).slice(0, 500);
  // YouTube topics: a name and a few saved searches each
  // Journal: private thoughts, one item per entry (synced and encrypted like the rest)
  d.journal = arr(raw.journal, (x) => str(x.text).trim() && {
    id: id(x), at: num(x.at, Date.now()), text: str(x.text, 20000), prompt: str(x.prompt, 200),
    mood: clampInt(x.mood, 0, 5, 0), energy: clampInt(x.energy, 0, 5, 0),
    createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0),
  });
  d.school = arr(raw.school, (x) => isDate(x.date) && str(x.title).trim() && {
    id: id(x), imp: str(x.imp, 64), src: str(x.src, 80), date: x.date, time: TIME_RE.test(x.time) ? x.time : '', end: TIME_RE.test(x.end) ? x.end : '',
    title: str(x.title, 140).trim(), kind: SCHOOL_KINDS[x.kind] ? x.kind : 'event', place: str(x.place, 120), area: AREA_KEYS.includes(x.area) ? x.area : '',
    updatedAt: num(x.updatedAt, 0),
  }).slice(0, 3000);
  d.family = arr(raw.family, (x) => str(x.name).trim() && {
    id: id(x), name: str(x.name, 40).trim(), emoji: str(x.emoji, 8).trim(), color: PERSON_COLORS[x.color] ? x.color : 'blue',
    createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0),
  }).slice(0, 20);
  d.hs = arr(raw.hs, (x) => normHsItem(x, isDate)).slice(0, 8000);
  // Library (library.js): reading status, page and collections per book; the files stay on disk
  d.shelves = arr(raw.shelves, (x) => str(x.name).trim() && { id: id(x), name: str(x.name, 40).trim(), createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0) }).slice(0, 60);
  const shelfIds = new Set(d.shelves.map((s) => s.id));
  d.books = arr(raw.books, (x) => typeof x.id === 'string' && /^(pdf|gb)-[\w-]{2,48}$/.test(x.id) && {
    id: x.id, src: x.id.startsWith('gb-') ? 'gb' : 'pdf', path: str(x.path, 400), title: str(x.title, 200), author: str(x.author, 120),
    status: ['want', 'reading', 'done'].includes(x.status) ? x.status : '', page: Math.max(0, Math.round(num(x.page, 0))), pages: Math.max(0, Math.round(num(x.pages, 0))),
    opened: num(x.opened, 0), shelves: (Array.isArray(x.shelves) ? x.shelves : []).filter((s) => shelfIds.has(s)).slice(0, 20),
    createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0),
  }).slice(0, 5000);
  d.yttopics = arr(raw.yttopics, (x) => str(x.name).trim() && {
    id: id(x), name: str(x.name, 40).trim(),
    terms: (Array.isArray(x.terms) ? x.terms : []).map((t) => str(t, 60).trim()).filter(Boolean).slice(0, 12),
    createdAt: num(x.createdAt, Date.now()), updatedAt: num(x.updatedAt, 0),
  }).slice(0, 60);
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
    d.settings.theme = THEMES.includes(s.theme) ? s.theme : 'noir'; // unknown or old 'dark' → the default
    d.settings.work = clampInt(s.work, 1, 180, 25);
    d.settings.brk = clampInt(s.brk, 1, 60, 5);
    d.settings.remindTime = TIME_RE.test(s.remindTime) ? s.remindTime : '09:00';
    d.settings.remindSound = s.remindSound !== false;
    d.settings.eq = normEq(s.eq);
    d.settings.dayHours = clampInt(s.dayHours, 1, 16, 8);
    d.settings.auto = normAuto(s.auto); // automation rule switches (flow.js)
    d.settings.name = str(s.name, 30).trim() || GREET_NAME; // the greeting name (was dropped here before, so it never survived a reload)
  }
  if (raw.deleted && typeof raw.deleted === 'object') {
    for (const [k, v] of Object.entries(raw.deleted)) if (typeof k === 'string' && k.length <= 64 && Number.isFinite(v)) d.deleted[k] = v;
  }
  if (raw.stamps && typeof raw.stamps === 'object') {
    for (const k of SINGLETONS) d.stamps[k] = num(raw.stamps[k], 0);
  }
  // Tasks from before reminders existed: don't fire reminders that were already in the past.
  d.tasks.forEach((t) => { if (t.legacy) armReminder(t, d.settings); delete t.legacy; });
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
    $('#storage-warning').hidden = this.ok || IN_CLAUDE;
  },
};

function seed(s) {
  const now = Date.now();
  s.notes.push({
    id: 'seed-welcome', type: 'inbox', pinned: true, tags: ['start-here'], createdAt: now, updatedAt: 0,
    title: 'Welcome to Chadwick Core 2 OS',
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
  s.tasks.push({ ...newTask({ text: 'Pick my Top 3 for today', due: dateKey(), priority: 'high' }, s.settings), id: 'seed-task-top3' });
  s.tasks.push({ ...newTask({ text: 'Add my favorite YouTube channels' }, s.settings), id: 'seed-task-channels' });
  s.projects.push({
    id: 'seed-project-garage', title: 'Clear out the garage (example)', area: 'family', status: 'doing', priority: 'normal',
    due: dateKey(addDays(new Date(), 14)), goal: 'An example project: open it to see steps, people and updates. Delete it when you\u2019re done looking.',
    people: [{ id: 'seed-p1', name: 'Me', role: 'Organizing' }, { id: 'seed-p2', name: 'Alex', role: 'Hauling' }],
    steps: [
      { id: 'seed-s1', text: 'Sort into keep / donate / toss', who: 'Me', due: '', done: true, doneAt: now },
      { id: 'seed-s2', text: 'Book a donation pickup', who: 'Me', due: dateKey(addDays(new Date(), 3)), done: false, doneAt: 0 },
      { id: 'seed-s3', text: 'Rent a truck for the dump run', who: 'Alex', due: dateKey(addDays(new Date(), 7)), done: false, doneAt: 0 },
    ],
    notes: [{ id: 'seed-n1', at: now, text: 'Started sorting. About half the boxes are done.' }],
    createdAt: now, updatedAt: 0, doneAt: 0,
  });
}

const loaded = storage.load();
let state = normalize(loaded);
if (!loaded && (storage.ok || IN_CLAUDE)) { seed(state); } // seed ids are fixed, so they never duplicate when merged

let snap = takeSnapshot();

function save() {
  const changed = trackChanges();
  storage.save(state);
  if (changed) syncMarkDirty();
}

/* ---------------- Change tracking (for sync) ----------------
   Compares the data with the last saved copy: any list item that changed gets a fresh
   `updatedAt`, any removed item leaves a dated "tombstone" in state.deleted, and changed
   single objects get a stamp. That's what lets two devices merge instead of overwrite. */
function itemKey(x) { const { updatedAt, ...rest } = x; return JSON.stringify(rest); }
function singletonKey(s, k) {
  if (k === 'settings') { const { theme, ...rest } = s.settings; return JSON.stringify(rest); } // theme stays per device
  return JSON.stringify(s[k]);
}
function takeSnapshot(s = state) {
  const m = {};
  for (const c of COLLECTIONS) m[c] = new Map(s[c].map((x) => [x.id, itemKey(x)]));
  for (const k of SINGLETONS) m[k] = singletonKey(s, k);
  return m;
}
function trackChanges() {
  const now = Date.now();
  let changed = false;
  for (const c of COLLECTIONS) {
    const prev = snap[c];
    const seen = new Set();
    for (const x of state[c]) {
      seen.add(x.id);
      if (prev.get(x.id) !== itemKey(x)) { x.updatedAt = now; changed = true; }
    }
    for (const id of prev.keys()) if (!seen.has(id)) { state.deleted[id] = now; changed = true; }
  }
  for (const k of SINGLETONS) if (singletonKey(state, k) !== snap[k]) { state.stamps[k] = now; changed = true; }
  snap = takeSnapshot();
  return changed;
}
/* Daily resets (new day = empty Top 3, focus counter at 0) are automatic, not edits, so they get
   stamp 0 and never overwrite what you already entered today on another device. */
function resetSingleton(k, value) {
  state[k] = value;
  state.stamps[k] = 0;
  snap[k] = singletonKey(state, k);
}
function commit() { save(); renderAll(); }

/* Resets the daily items when the date changes. */
function rollover() {
  const today = dateKey();
  let changed = false;
  if (state.top3.date !== today) { resetSingleton('top3', { date: today, items: ['', '', ''], done: [false, false, false] }); changed = true; }
  if (state.focus.date !== today) { resetSingleton('focus', { date: today, sessions: 0, minutes: 0 }); changed = true; }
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

/* ---------------- Undo ----------------
   A change that's easy to regret (finish, delete, move on the timeline, hand over) keeps a copy of
   the lists it touched. The bar at the bottom offers Undo for 7 seconds; it puts the copy back,
   and clears the "deleted" marks so sync brings the restored items back on other devices too. */
let undoTimer = null, undoCurrent = null;
function undoSnapshot(keys) { return keys.map((k) => [k, JSON.parse(JSON.stringify(state[k]))]); }
function showUndo(msg, snap, extra) {
  const bar = $('#undo-bar');
  undoCurrent = snap;
  $('#undo-msg').textContent = msg;
  const more = $('#undo-extra');
  more.hidden = !extra;
  if (extra) { more.textContent = extra.label; more.onclick = () => { extra.run(); hideUndo(); }; }
  $('#toast').classList.remove('show');
  bar.hidden = false;
  requestAnimationFrame(() => bar.classList.add('show'));
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, 7000);
}
function hideUndo() {
  const bar = $('#undo-bar');
  bar.classList.remove('show');
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { bar.hidden = true; }, 350);
  undoCurrent = null;
}
function runUndo() {
  if (!undoCurrent) return;
  for (const [k, copy] of undoCurrent) {
    for (const x of copy) if (x && x.id) delete state.deleted[x.id];
    state[k] = copy;
  }
  hideUndo();
  commit();
  toast('Undone');
}
function withUndo(msg, keys, fn, extra) {
  const snap = undoSnapshot(keys);
  fn();
  commit();
  showUndo(msg, snap, extra);
}

/* ---------------- Views / navigation ---------------- */
const VIEWS = ['today', 'calendar', 'projects', 'homeschool', 'library', 'mindmap', 'brain', 'journal', 'insights', 'entertainment', 'clips', 'music', 'youtube', 'research', 'itlab', 'files'];
function showView() {
  const name = location.hash.slice(1);
  const view = VIEWS.includes(name) ? name : 'today';
  $$('section.view').forEach((s) => { s.hidden = s.dataset.view !== view; });
  // Watch & Play, Videos, Music and YouTube share the Entertainment menu item (ent.js)
  const navView = typeof ENT_GROUP !== 'undefined' && ENT_GROUP.includes(view) ? 'entertainment' : view;
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === navView));
  if (view === 'homeschool' && typeof renderHomeschool === 'function') renderHomeschool();
  if (view === 'library' && typeof renderLibrary === 'function') renderLibrary();
  if (typeof animateView === 'function') animateView(view); // motion.js: cards rise in
}

/* ---------------- Header ---------------- */
function renderHeader() {
  const now = new Date();
  const hr = now.getHours();
  // Morning until noon, afternoon until 6 PM, evening after that (and through the night)
  if (typeof greetTyping === 'undefined' || !greetTyping) $('#greeting').textContent = hr >= 5 && hr < 12 ? 'Good Morning' : hr >= 12 && hr < 18 ? 'Good Afternoon' : 'Good Evening';
  const name = String(state.settings.name || '').trim();
  $('#greet-name').textContent = name ? ' ' + name : '';
  const nb = $('#name-btn');
  nb.textContent = name ? '✎' : '+ your name';
  nb.classList.toggle('set', !!name);
  nb.setAttribute('aria-label', name ? 'Change the name in the greeting' : 'Add your name to the greeting');
  $('#today-date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  $('#clock').textContent = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

// Skins live on data-skin (not data-theme: the Claude page sets data-theme on <html> itself).
const THEME_NAMES = { ember: 'Ember', volcano: 'Volcano', nebula: 'Nebula', blaze: 'Blaze', noir: 'Noir', dusk: 'Dusk', flame: 'Flame', slate: 'Slate', prism: 'Prism', tiger: 'Tiger', light: 'Light' };
const THEME_ICONS = { ember: '◆', volcano: '▲', nebula: '◉', blaze: '✺', noir: '■', dusk: '●', flame: '▴', slate: '◇', prism: '✦', tiger: '✶', light: '☀' };
const THEME_INFO = {
  volcano: 'Midnight navy with gold outlines, cream and lava orange, and a bold title.',
  ember: 'Charcoal and orange, colors from an orange-and-black mech.',
  nebula: 'Black-navy with a glowing blue swirl, frosted glass cards and electric-blue accents.',
  blaze: 'Deep navy and bright orange: orange light from the corners, glossy orange pills and orange titles.',
  noir: 'Flat black and coral: solid cards with soft shadows, red sweeps and a glowing coral ring. The default.',
  dusk: 'Flat navy and slate with sky blue and burnt orange: solid cards, sand highlights and light from both sides.',
  flame: 'Warm charcoal and flame orange: solid cards, amber highlights and a warm glow. Best with Puffed cards on.',
  slate: 'Soft ink navy and sand tan with slate blue: muted, matte cards and a grey-blue glow. Lovely with Puffed cards on.',
  prism: 'Near-black cards with bright gradients: pink-violet buttons, a mint-blue Focus card and pink-violet sweeps, like glowing charts.',
  tiger: 'Black with deep brown, tiger orange and amber: solid orange and amber cards with black text, cream highlights and an amber ring.',
  light: 'Bright and clean, for daytime.',
};
function migrateDefaultSkin() {
  try {
    // Version 4: Noir is the default. A device still on an earlier default (Volcano or Ember)
    // moves to it once; any theme picked after that is kept.
    const v = localStorage.getItem(SKIN_VERSION_KEY);
    if (v === '4') return;
    const t = state.settings.theme;
    if (t === 'volcano' || t === 'ember') { state.settings.theme = 'noir'; save(); }
    localStorage.setItem(SKIN_VERSION_KEY, '4');
  } catch { /* storage unavailable: keep the current theme */ }
}
function applyTheme() {
  const t = THEMES.includes(state.settings.theme) ? state.settings.theme : 'noir';
  document.documentElement.dataset.skin = t;
  document.documentElement.toggleAttribute('data-rail', t !== 'light'); // side rail layout
  const btn = $('#theme-toggle');
  btn.textContent = THEME_ICONS[t];
  btn.title = `Theme: ${THEME_NAMES[t]}. Choose a theme`;
  btn.setAttribute('aria-label', btn.title);
  $$('#theme-options .theme-opt').forEach((o) => o.setAttribute('aria-checked', String(o.dataset.theme === t)));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t === 'light' ? '#eef2fb' : t === 'ember' ? '#111215' : t === 'volcano' ? '#0d1a2c' : t === 'nebula' ? '#03060f' : t === 'blaze' ? '#0a0e2a' : t === 'noir' ? '#0e0e10' : t === 'dusk' ? '#0b132b' : t === 'flame' ? '#120f0d' : t === 'slate' ? '#111219' : t === 'prism' ? '#0c0c0e' : t === 'tiger' ? '#0d0d0d' : '#0d1040';
}

// Theme picker: one card per theme with a small preview; choosing applies at once.
function setTheme(t) {
  if (!THEMES.includes(t) || state.settings.theme === t) return;
  state.settings.theme = t;
  save();
  applyTheme();
}
function openThemePicker() {
  const box = $('#theme-options');
  if (!box.childElementCount) {
    for (const t of THEMES) {
      box.append(h('button', {
        type: 'button', class: 'theme-opt', role: 'radio', dataset: { theme: t },
        onclick: () => setTheme(t),
        onkeydown: (e) => {
          const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!d) return;
          e.preventDefault();
          const next = THEMES[(THEMES.indexOf(t) + d + THEMES.length) % THEMES.length];
          setTheme(next);
          box.querySelector(`[data-theme="${next}"]`).focus();
        },
      },
      h('span', { class: `theme-swatch sw-${t}`, 'aria-hidden': 'true' },
        h('span', { class: 'sw-rail' }), h('span', { class: 'sw-card' }), h('span', { class: 'sw-card' }), h('span', { class: 'sw-pill' })),
      h('span', { class: 'theme-name' }, THEME_ICONS[t] + ' ' + THEME_NAMES[t]),
      h('span', { class: 'theme-desc small muted' }, THEME_INFO[t])));
    }
  }
  applyTheme();
  const dlg = $('#theme-dialog');
  if (!dlg.open) dlg.showModal();
  const cur = box.querySelector('[aria-checked="true"]');
  if (cur) cur.focus();
}

/* ---------------- Today: Top 3 ---------------- */
function renderTop3() {
  $$('.top3-text').forEach((inp) => {
    const i = +inp.dataset.i;
    if (document.activeElement !== inp) inp.value = state.top3.items[i];
    inp.closest('li').classList.toggle('done', state.top3.done[i]);
  });
  $$('.top3-check').forEach((c) => { c.checked = state.top3.done[+c.dataset.i]; });
  const filled = state.top3.items.filter((x) => x.trim()).length;
  const done = state.top3.done.filter((d, i) => d && state.top3.items[i].trim()).length;
  $('#top3-count').textContent = filled ? `${done} of ${filled} done` : '';
  if (typeof renderTop3Sun === 'function') renderTop3Sun(filled ? done / filled : 0); // motion.js: sunrise meter
}

/* ---------------- Today: Tasks ---------------- */
let taskFilter = 'today';
let taskArea = ''; // '' = every area

function dueInfo(due, time) {
  const info = dueDay(due);
  if (info && time) info.text += ' · ' + formatTime(time);
  return info;
}
function dueDay(due) {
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

// Task list motion: finished tasks slide away and the rest glide up; new tasks drop in
let taskEls = new Map(), taskLeave = null, taskListKey = '';
function animateTaskList(list, items) {
  const key = taskFilter + '|' + taskArea;
  const fresh = new Map(items.map((t, i) => [t.id, list.children[i]]));
  const motion = typeof REDUCED === 'undefined' || !REDUCED.matches;
  if (motion && key === taskListKey && taskEls.size) {
    for (const [id, el] of fresh) if (!taskEls.has(id)) el.animate([{ opacity: 0, transform: 'translateY(-12px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  const g = taskLeave && taskLeave.el;
  if (motion && g && !fresh.has(taskLeave.id)) {
    g.classList.add('done', 'leaving');
    g.setAttribute('aria-hidden', 'true');
    g.inert = true;
    const box = g.querySelector('input[type=checkbox]'); if (box) box.checked = true;
    list.insertBefore(g, list.children[taskLeave.index] || null);
    const hgt = g.offsetHeight + 'px';
    g.animate([
      { height: hgt, opacity: 1, transform: 'none' },
      { height: hgt, opacity: 1, transform: 'none', offset: .3 },
      { height: '0px', opacity: 0, transform: 'translateX(56px)', paddingTop: '0px', paddingBottom: '0px', marginTop: '0px', marginBottom: '0px', borderTopWidth: '0px', borderBottomWidth: '0px' },
    ], { duration: 720, easing: 'cubic-bezier(.3,.7,.2,1)' }).onfinish = () => g.remove();
  }
  taskLeave = null; taskEls = fresh; taskListKey = key;
}
function renderTasks() {
  const today = dateKey();
  const rank = { high: 0, normal: 1, low: 2 };
  const inArea = (t) => !taskArea || t.area === taskArea;
  const sliced = (t) => (typeof taskSlicerOk !== 'function' || taskSlicerOk(t)) && (typeof personOk !== 'function' || personOk(t)); // filter bar (flow.js), person (family.js)
  const items = scoped(state.tasks).filter((t) => inArea(t) && sliced(t) && taskMatches(t, taskFilter, today));
  if (taskFilter === 'done') items.sort((a, b) => b.doneAt - a.doneAt);
  else items.sort((a, b) => rank[a.priority] - rank[b.priority] || (a.due || '9999').localeCompare(b.due || '9999') || a.createdAt - b.createdAt);

  const list = $('#task-list');
  list.replaceChildren(...items.map((t) => {
    const due = dueInfo(t.due, t.time);
    return h('li', { class: t.done ? 'done' : '' },
      h('input', {
        type: 'checkbox', checked: t.done, 'aria-label': 'Mark done',
        onchange: () => completeTask(t, !t.done),
      }),
      h('span', { class: 'prio ' + t.priority, title: cap(t.priority) + ' priority' }),
      taskTitle(t),
      typeof personDots === 'function' ? personDots(t) : null,
      !t.done && typeof flagBadge === 'function' ? flagBadge(t, 't:' + t.id) : null,
      areaTag(t.area),
      apptChip(t),
      due && h('span', { class: 'meta ' + due.cls }, due.text),
      t.est ? h('span', { class: 'est-chip', title: 'Estimate' }, fmtEst(t.est)) : null,
      repeatBadge(t),
      bell(t),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete task', onclick: () => withUndo('Task deleted', ['tasks'], () => { state.tasks = state.tasks.filter((x) => x !== t); }) }, '✕'),
    );
  }));
  if (typeof renderTaskSlicers === 'function') renderTaskSlicers(items.length);
  if (!items.length) {
    const msg = typeof slicersOn === 'function' && slicersOn() ? 'No tasks match the filters. Clear them to see everything.' : ({ today: 'Nothing due today. Add a task or enjoy the space.', upcoming: 'No upcoming tasks with a due date.', all: 'No open tasks. 🎉', done: 'No completed tasks yet.' })[taskFilter];
    list.append(h('li', { class: 'empty' }, msg));
  }
  animateTaskList(list, items);

  $$('#task-filters button').forEach((b) => {
    const f = b.dataset.filter;
    const n = scoped(state.tasks).filter((t) => inArea(t) && sliced(t) && taskMatches(t, f, today)).length;
    b.classList.toggle('active', f === taskFilter);
    b.replaceChildren(b.dataset.label, ' ', h('span', { class: 'count' }, n));
  });
  $('#clear-done').hidden = !(taskFilter === 'done' && items.length);
  if (document.activeElement !== $('#task-area-filter')) $('#task-area-filter').value = taskArea;
}
function areaTag(area) {
  const a = AREAS[area];
  return a ? h('span', { class: 'area-tag area-' + area, title: a[1] }, a[0] + ' ' + a[1]) : null;
}
function areaOptions(blankLabel) {
  return [h('option', { value: '' }, blankLabel), ...AREA_KEYS.map((k) => h('option', { value: k }, AREAS[k][0] + ' ' + AREAS[k][1]))];
}


/* ---------------- Time estimates (optional, in minutes) ---------------- */
const EST_VALUES = [0, 15, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 960, 1440, 2400];
function fmtEst(m) {
  if (!m) return '';
  if (m < 60) return m + ' m';
  const hrs = m / 60;
  return (Number.isInteger(hrs) ? hrs : hrs.toFixed(1)) + ' h';
}
function estOptions() { return EST_VALUES.map((v) => h('option', { value: String(v) }, v ? fmtEst(v) : 'No estimate')); }

/* ---------------- Tasks: create / edit ---------------- */
function newTask({ text, due = '', time = '', priority = 'normal', remind, repeat = '', area = '', est = 0, appt = null, for: who = [] }, settings = state.settings) {
  if ((time || repeat) && !due) due = dateKey(); // a time or a repeat with no date means today
  const t = {
    id: uid(), text: String(text).trim().slice(0, 200), due, time: due && TIME_RE.test(time) ? time : '',
    priority: PRIORITIES.includes(priority) ? priority : 'normal',
    remind: REMIND_VALUES.includes(remind) ? remind : (due ? 0 : -1),
    done: false, doneAt: 0, createdAt: Date.now(), snooze: 0, reminded: '', alert: false,
    repeat: due && REPEAT_VALUES.includes(repeat) ? repeat : '', repeatDay: due ? Number(due.slice(8)) : 0, seriesId: '', spawnedFrom: '',
    area: AREA_KEYS.includes(area) ? area : scopeArea(), est: clampInt(est, 0, 2400, 0),
  };
  const a = normAppt(appt);
  if (a) t.appt = a;
  const f = (Array.isArray(who) ? who : []).filter((v) => typeof v === 'string' && FOR_RE.test(v)).slice(0, 8);
  if (f.length) t.for = f;
  armReminder(t, settings);
  return t;
}

/* ---------------- Recurring tasks ---------------- */
function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
/* Same day-of-month `months` later; the 31st becomes the 30th/28th in shorter months, then goes back. */
function addMonthsAnchored(d, months, anchorDay) {
  const y = d.getFullYear();
  const m = d.getMonth() + months;
  const ty = y + Math.floor(m / 12);
  const tm = ((m % 12) + 12) % 12;
  return new Date(ty, tm, Math.min(anchorDay || d.getDate(), daysInMonth(ty, tm)));
}
function stepDate(dueKey, repeat, anchorDay) {
  const d = parseDateKey(dueKey);
  switch (repeat) {
    case 'daily': return dateKey(addDays(d, 1));
    case 'weekdays': {
      let x = addDays(d, 1);
      while (x.getDay() === 0 || x.getDay() === 6) x = addDays(x, 1);
      return dateKey(x);
    }
    case 'weekly': return dateKey(addDays(d, 7));
    case 'biweekly': return dateKey(addDays(d, 14));
    case 'monthly': return dateKey(addMonthsAnchored(d, 1, anchorDay));
    case 'quarterly': return dateKey(addMonthsAnchored(d, 3, anchorDay));
    case 'halfyearly': return dateKey(addMonthsAnchored(d, 6, anchorDay));
    case 'yearly': return dateKey(addMonthsAnchored(d, 12, anchorDay));
    default: return null;
  }
}
/* The next date after this occurrence that is still ahead of today, so finishing late
   doesn't create a pile of missed copies. */
function nextOccurrence(t) {
  const today = dateKey();
  let next = stepDate(t.due, t.repeat, t.repeatDay);
  for (let i = 0; next && next <= today && i < 2000; i++) next = stepDate(next, t.repeat, t.repeatDay);
  return next;
}
function repeatLabel(t) {
  if (!t.repeat) return '';
  const d = t.due ? parseDateKey(t.due) : new Date();
  const ord = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  switch (t.repeat) {
    case 'daily': return 'Every day';
    case 'weekdays': return 'Every weekday';
    case 'weekly': return 'Every ' + d.toLocaleDateString(undefined, { weekday: 'long' });
    case 'biweekly': return 'Every other ' + d.toLocaleDateString(undefined, { weekday: 'long' });
    case 'monthly': return `Monthly on the ${ord(t.repeatDay || d.getDate())}`;
    case 'quarterly': return `Every 3 months on the ${ord(t.repeatDay || d.getDate())}`;
    case 'halfyearly': return `Every 6 months on the ${ord(t.repeatDay || d.getDate())}`;
    case 'yearly': return 'Every year on ' + new Date(2000, d.getMonth(), t.repeatDay || d.getDate()).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
    default: return '';
  }
}
function repeatBadge(t) {
  if (!t.repeat) return null;
  const label = repeatLabel(t);
  return h('span', { class: 'repeat-badge', title: label, 'aria-label': 'Repeats: ' + label }, '↻');
}

/* Every "mark done / not done" goes through here. Completing a repeating task creates the
   next occurrence. Its id is derived from the series and date, so if two synced devices
   both complete it, they create the same task instead of two copies. */
function setTaskDone(t, done) {
  t.done = done;
  t.doneAt = done ? Date.now() : 0;
  t.alert = false;
  if (!t.repeat || !t.due) return null;
  if (done) {
    const due = nextOccurrence(t);
    if (!due) return null;
    const series = t.seriesId || t.id;
    const id = (series.slice(0, 50) + '@' + due);
    if (!state.tasks.some((x) => x.id === id)) {
      const n = newTask({ text: t.text, due, time: t.time, priority: t.priority, remind: t.remind, repeat: t.repeat, area: t.area,
        appt: t.appt ? { ...t.appt, prep: t.appt.prep.map((p) => ({ t: p.t, d: false })) } : null }); // a fresh prep list each time
      Object.assign(n, { id, repeatDay: t.repeatDay, seriesId: series, spawnedFrom: t.id });
      state.tasks.push(n);
    }
    return due;
  }
  // Un-checking: remove the next occurrence it created, if that hasn't been done yet.
  state.tasks = state.tasks.filter((x) => !(x.spawnedFrom === t.id && !x.done));
  return null;
}
function completeTask(t, done = true) {
  const undoSnap = done && typeof undoSnapshot === 'function' ? undoSnapshot(['tasks']) : null;
  const el = taskEls.get(t.id); // remember the row so it can slide away after the list redraws
  if (done && el && el.isConnected) taskLeave = { id: t.id, el, index: [...el.parentNode.children].indexOf(el) };
  const next = setTaskDone(t, done);
  commit();
  if (done) {
    const msg = next ? `Done ✓  Next: ${parseDateKey(next).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}` : 'Nice! Task done ✓';
    if (undoSnap) showUndo(msg, undoSnap); else toast(msg);
    if (typeof autoAfterDone === 'function') autoAfterDone('t:' + t.id);
  }
}
/* Move a repeating task to its next date without completing it. */
function skipOccurrence(t) {
  const next = nextOccurrence(t);
  if (!next) return;
  t.due = next;
  t.alert = false;
  armReminder(t);
  commit();
  toast('Skipped. Next: ' + parseDateKey(next).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }));
}
/* Future dates of open repeating tasks between two days, for the calendar (not real tasks). */
function projectedOccurrences(fromKey, toKey) {
  const out = new Map();
  for (const t of state.tasks) {
    if (t.done || !t.repeat || !t.due) continue;
    let d = t.due;
    for (let i = 0; i < 400; i++) {
      d = stepDate(d, t.repeat, t.repeatDay);
      if (!d || d > toKey) break;
      if (d >= fromKey) { if (!out.has(d)) out.set(d, []); out.get(d).push(t); }
    }
  }
  return out;
}

function taskTitle(t) {
  return h('button', { type: 'button', class: 'title task-open', title: 'Edit task', onclick: () => openTask(t.id) }, t.text);
}
function bell(t) {
  const at = reminderAt(t);
  if (at == null) return null;
  const label = 'Reminder ' + formatWhen(at);
  return h('span', { class: 'bell' + (t.snooze ? ' snoozed' : ''), title: label, 'aria-label': label }, t.snooze ? '💤' : '🔔');
}

let editingTaskId = null;
function openTask(id, reschedule) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return;
  editingTaskId = id;
  teAppt = t.appt ? { ...t.appt, prep: t.appt.prep.map((p) => ({ ...p })) } : null;
  fillApptFields();
  $('#te-text').value = t.text;
  $('#te-due').value = t.due;
  $('#te-time').value = t.time;
  $('#te-priority').value = t.priority;
  $('#te-area').value = t.area || '';
  $('#te-remind').value = String(t.remind);
  $('#te-repeat').value = t.repeat || '';
  $('#te-est').value = String(t.est || 0);
  $('#te-skip').hidden = !(t.repeat && t.due && !t.done);
  if (typeof renderTeFlag === 'function') renderTeFlag(t);
  if (typeof renderTeFor === 'function') renderTeFor(t);
  updateTaskHint();
  $('#task-dialog').showModal();
  (reschedule ? $('#te-due') : $('#te-text')).focus();
  if (reschedule) toast('Pick the new date and time, then Save');
}
function updateTaskHint() {
  const remind = Number($('#te-remind').value);
  const due = $('#te-due').value || ($('#te-time').value ? dateKey() : '');
  let msg = '';
  if (remind >= 0 && !due) msg = 'Add a due date (or a time) to get this reminder.';
  else if (remind >= 0) {
    const at = reminderAt({ due, time: $('#te-time').value, remind, done: false, snooze: 0 });
    msg = (at <= Date.now() ? 'This reminder time has already passed: ' : 'You\u2019ll be reminded ') + formatWhen(at) + '.';
    if (!$('#te-time').value) msg += ` (No time set, so it uses your default of ${formatTime(state.settings.remindTime)}.)`;
  }
  const repeat = $('#te-repeat').value;
  if (repeat) {
    const label = repeatLabel({ repeat, due: due || dateKey(), repeatDay: Number((due || dateKey()).slice(8)) });
    msg = (msg ? msg + ' ' : '') + `Repeats: ${label}.` + (due ? '' : ' Starts today.');
  }
  if (teAppt) {
    const a = readApptFields();
    if (a.remind2 >= 0 && due && a.remind2 !== remind) {
      const at2 = reminderAt({ due, time: $('#te-time').value, remind: a.remind2, done: false, snooze: 0 });
      if (at2 > Date.now()) msg = (msg ? msg + ' ' : '') + 'Second reminder ' + formatWhen(at2) + '.';
    }
    if (a.travel && $('#te-time').value) msg = (msg ? msg + ' ' : '') + `Leave by ${formatTime(minToTime(toMin($('#te-time').value) - a.travel))}.`;
    const clash = apptClashes({ id: editingTaskId, due, time: $('#te-time').value, appt: a });
    $('#te-clash').hidden = !clash.length;
    $('#te-clash').textContent = clash.length ? '⚠ Overlaps ' + clash.slice(0, 3).join(', ') + (clash.length > 3 ? ` and ${clash.length - 3} more` : '') : '';
  } else $('#te-clash').hidden = true;
  $('#te-hint').textContent = msg;
}
function saveTaskFromDialog() {
  const t = state.tasks.find((x) => x.id === editingTaskId);
  if (!t) return;
  const text = $('#te-text').value.trim();
  if (!text) return;
  let due = $('#te-due').value;
  const time = $('#te-time').value;
  const repeat = REPEAT_VALUES.includes($('#te-repeat').value) ? $('#te-repeat').value : '';
  if ((time || repeat) && !due) due = dateKey();
  const newRepeat = due ? repeat : '';
  if (due && (due !== t.due || newRepeat !== t.repeat || !t.repeatDay)) t.repeatDay = Number(due.slice(8));
  t.repeat = newRepeat;
  t.text = text.slice(0, 200);
  t.due = due;
  t.time = due && TIME_RE.test(time) ? time : '';
  t.priority = PRIORITIES.includes($('#te-priority').value) ? $('#te-priority').value : 'normal';
  t.area = AREA_KEYS.includes($('#te-area').value) ? $('#te-area').value : '';
  t.est = clampInt(Number($('#te-est').value), 0, 2400, 0);
  if (typeof readTeFor === 'function') { const f = readTeFor(); if (f.length) t.for = f; else delete t.for; } // family.js
  const remind = Number($('#te-remind').value);
  t.remind = REMIND_VALUES.includes(remind) ? remind : -1;
  if (teAppt) t.appt = normAppt(readApptFields()); else delete t.appt;
  t.alert = false;
  armReminder(t);
  $('#task-dialog').close();
  commit();
  const clash = t.appt ? apptClashes(t) : [];
  toast(clash.length ? `Saved. Heads up: it overlaps ${clash[0]}` : t.appt ? 'Appointment saved' : 'Task saved');
}

/* ---------------- Appointments ---------------- */
let teAppt = null; // the appointment part being edited in the task dialog (null = a plain task)
const minToTime = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(x / 60)) + ':' + pad(x % 60); };
function apptChip(t) {
  if (!t.appt) return null;
  const a = t.appt, [ic, name] = APPT_TYPES[a.type];
  const prepLeft = a.prep.filter((p) => !p.d).length;
  const bits = [a.with, a.place].filter(Boolean).join(' · ');
  return h('span', { class: 'appt-chip ' + a.type, title: `${name} appointment${bits ? ': ' + bits : ''}` },
    h('span', { 'aria-hidden': 'true' }, ic), bits ? h('span', { class: 'appt-where' }, bits) : name,
    a.prep.length ? h('span', { class: 'appt-prep' + (prepLeft ? '' : ' ok') }, prepLeft ? `prep ${a.prep.length - prepLeft}/${a.prep.length}` : 'prep ✓') : null);
}
function apptLine(t) {
  const a = t.appt;
  const bits = [a.with, a.place, a.travel && t.time ? 'leave by ' + formatTime(minToTime(toMin(t.time) - a.travel)) : ''].filter(Boolean);
  const prep = a.prep.filter((p) => !p.d).map((p) => p.t);
  return h('div', { class: 'meta appt-line' }, bits.join(' · '), prep.length ? h('div', { class: 'small' }, 'Bring: ' + prep.join(', ')) : null);
}
/* Other timed things that day whose window overlaps this appointment's (travel + length). */
function apptClashes(t) {
  if (!t.due || !t.time || !t.appt) return [];
  const s0 = toMin(t.time) - (t.appt.travel || 0), e0 = toMin(t.time) + t.appt.dur;
  const out = [];
  for (const x of state.tasks) {
    if (x.id === t.id || x.done || x.due !== t.due || !x.time) continue;
    const xs = toMin(x.time) - (x.appt ? x.appt.travel : 0), xe = toMin(x.time) + (x.appt ? x.appt.dur : 30);
    if (xs < e0 && xe > s0) out.push(`${x.text} at ${formatTime(x.time)}`);
  }
  for (const b of state.schedule) {
    if (b.date !== t.due) continue;
    const bs = toMin(b.time);
    if (bs < e0 && bs + 30 > s0) out.push(`${b.label} at ${formatTime(b.time)}`);
  }
  return out;
}
function fillApptFields() {
  const on = !!teAppt;
  $('#te-is-appt').checked = on;
  $('#te-appt-fields').hidden = !on;
  $('#task-dialog-title').textContent = on ? 'Edit appointment' : 'Edit task';
  if (!on) return;
  $('#te-appt-type').value = teAppt.type;
  $('#te-appt-with').value = teAppt.with;
  $('#te-appt-place').value = teAppt.place;
  $('#te-appt-dur').value = String(APPT_DURS.includes(teAppt.dur) ? teAppt.dur : 60);
  $('#te-appt-travel').value = String(APPT_TRAVEL.includes(teAppt.travel) ? teAppt.travel : 0);
  $('#te-appt-remind2').value = String(teAppt.remind2);
  renderPrepList();
}
function readApptFields() {
  return { type: $('#te-appt-type').value, with: $('#te-appt-with').value, place: $('#te-appt-place').value,
    dur: Number($('#te-appt-dur').value), travel: Number($('#te-appt-travel').value), remind2: Number($('#te-appt-remind2').value), prep: teAppt ? teAppt.prep : [] };
}
function renderPrepList() {
  $('#te-prep-list').replaceChildren(...teAppt.prep.map((p, i) => h('li', {},
    h('label', { class: 'grow' }, h('input', { type: 'checkbox', checked: p.d, onchange: (e) => { p.d = e.target.checked; } }), ' ', p.t),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + p.t, onclick: () => { teAppt.prep.splice(i, 1); renderPrepList(); } }, '✕'))));
}
function wireApptEditor() {
  $('#te-appt-dur').replaceChildren(...APPT_DURS.map((m) => h('option', { value: String(m) }, fmtEst(m))));
  $('#te-appt-travel').replaceChildren(...APPT_TRAVEL.map((m) => h('option', { value: String(m) }, m ? fmtEst(m) : 'None')));
  $('#te-is-appt').addEventListener('change', (e) => {
    if (e.target.checked) {
      const type = apptKind($('#te-text').value) || 'routine';
      teAppt = normAppt({ type, prep: type === 'medical' ? APPT_MED_PREP.map((t) => ({ t })) : [] });
      if (Number($('#te-remind').value) < 0) $('#te-remind').value = '60';
    } else teAppt = null;
    fillApptFields(); updateTaskHint();
  });
  $('#te-appt-type').addEventListener('change', (e) => {
    if (e.target.value === 'medical' && teAppt && !teAppt.prep.length) { teAppt.prep = APPT_MED_PREP.map((t) => ({ t, d: false })); renderPrepList(); }
  });
  $('#te-prep-add').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const v = e.target.value.trim().slice(0, 120);
    if (!v || !teAppt || teAppt.prep.length >= 20) return;
    teAppt.prep.push({ t: v, d: false }); e.target.value = ''; renderPrepList();
  });
}

/* ---------------- Reminders ---------------- */
// A task's reminder fires once at reminderAt(). `reminded` records which fire time was handled,
// so editing the task's date/time/reminder (which changes that time) arms it again.
const STALE_MS = 24 * 60 * 60 * 1000;

/* Every fire time for a task, earliest first: its reminder, plus an appointment's second one. */
function reminderTimes(t, settings = state.settings) {
  if (t.done || !t.due) return [];
  const [hh, mm] = (t.time || settings.remindTime || '09:00').split(':').map(Number);
  const d = parseDateKey(t.due);
  d.setHours(hh, mm, 0, 0);
  const offs = [t.remind, t.appt ? t.appt.remind2 : -1].filter((m) => m >= 0);
  return [...new Set(offs.map((m) => d.getTime() - m * 60000))].sort((a, b) => a - b);
}
/* The next time to fire: a pending snooze, else the first fire time not yet handled. Once all
   are handled it returns the last one handled, so it isn't fired twice. */
function reminderAt(t, settings = state.settings) {
  if (t.done || !t.due) return null;
  if (t.snooze && String(t.snooze) !== t.reminded) return t.snooze;
  const times = reminderTimes(t, settings);
  if (!times.length) return t.snooze || null;
  const last = Number(t.reminded) || 0;
  return times.find((x) => x > last) ?? (t.snooze || times[times.length - 1]);
}

/* Called whenever a task's timing changes. A reminder time that is already in the past is
   marked as handled, so you aren't alerted about something you just set up. */
function armReminder(t, settings = state.settings) {
  t.snooze = 0;
  const past = reminderTimes(t, settings).filter((x) => x <= Date.now());
  t.reminded = past.length ? String(past[past.length - 1]) : '';
}

function formatWhen(ts) {
  const d = new Date(ts);
  const day = dateKey(d);
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (day === dateKey()) return 'today at ' + time;
  if (day === dateKey(addDays(new Date(), 1))) return 'tomorrow at ' + time;
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + ' at ' + time;
}

function checkReminders() {
  const now = Date.now();
  const fired = [];
  let changed = false;
  for (const t of state.tasks) {
    const at = reminderAt(t);
    if (at == null || at > now) continue;
    const key = String(at);
    if (t.reminded === key) continue;
    t.reminded = key;
    changed = true;
    if (now - at > STALE_MS) continue; // missed long ago (dashboard was closed): skip quietly
    t.alert = true;
    fired.push(t);
  }
  if (!changed) return;
  save();
  if (fired.length) {
    if (state.settings.remindSound) chime();
    notifyDesktop(fired);
    renderAll();
  }
}

function reminderBody(t) {
  const due = dueInfo(t.due, t.time);
  return due ? 'Due ' + due.text.replace(/^Today/, 'today').replace(/^Tomorrow/, 'tomorrow') : 'Task reminder';
}

function notifyDesktop(tasks) {
  const dn = window.deskNotify; // set by files.js when running as an installed desktop app
  const viaApp = dn && dn.state === 'granted';
  if (!viaApp && (!('Notification' in window) || Notification.permission !== 'granted')) return;
  const items = tasks.length > 3
    ? [{ title: `⏰ ${tasks.length} task reminders`, body: tasks.slice(0, 5).map((t) => '• ' + t.text).join('\n'), tag: 'secondbrain-many' }]
    : tasks.map((t) => ({ title: '⏰ ' + t.text, body: reminderBody(t), tag: 'secondbrain-' + t.id }));
  for (const it of items) {
    if (viaApp) dn.show(`${it.title}\n${it.body}`);
    else showNotification(it.title, { body: it.body, tag: it.tag });
  }
}

/* Tablets and phones only allow notifications from a service worker; desktops also allow the
   simple constructor. Try the service worker first, then fall back. */
async function showNotification(title, opts) {
  const options = { icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', ...opts };
  try {
    const reg = swRegistration;
    if (reg && reg.showNotification) { await reg.showNotification(title, options); return; }
  } catch { /* fall through */ }
  try {
    const n = new Notification(title, options);
    n.onclick = () => { window.focus(); location.hash = 'today'; n.close(); };
  } catch { /* not allowed here: the in-page reminder card still shows */ }
}

/* ---------------- Install / offline (service worker) ---------------- */
let swRegistration = null;
function registerServiceWorker() {
  // Service workers need http(s); opening index.html straight from disk still works, just without offline/install.
  if (IN_CLAUDE || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  const hadController = !!navigator.serviceWorker.controller; // false on the very first visit
  navigator.serviceWorker.register('sw.js').then((reg) => {
    swRegistration = reg;
    // Look for a new version now and then: when the tab comes back into view, and every hour
    const check = () => reg.update().catch(() => { /* offline */ });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 60 * 60 * 1000);
  }).catch(() => { /* optional */ });
  // A new version took over: the page still shows the old one until it reloads, so offer that
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) showUpdateBar(); });
}
function showUpdateBar() {
  if ($('#update-bar')) return;
  const bar = h('div', { id: 'update-bar', class: 'update-bar', role: 'status' },
    h('span', { class: 'update-dot', 'aria-hidden': 'true' }),
    h('span', { class: 'update-text' }, 'A new version of Chadwick Core 2 OS is ready.'),
    h('button', { type: 'button', class: 'primary update-reload', onclick: () => location.reload() }, 'Reload'),
    h('button', { type: 'button', class: 'ghost icon-btn update-close', 'aria-label': 'Later', title: 'Later (it loads next time you open the dashboard)', onclick: () => bar.remove() }, '×'));
  document.body.append(bar);
  requestAnimationFrame(() => bar.classList.add('show'));
}

function snooze(t, minutes) {
  const until = minutes === 'tomorrow'
    ? (() => { const [hh, mm] = state.settings.remindTime.split(':').map(Number); const d = addDays(new Date(), 1); d.setHours(hh, mm, 0, 0); return d.getTime(); })()
    : Date.now() + minutes * 60000;
  t.snooze = until;
  t.reminded = '';
  t.alert = false;
  commit();
  toast('Snoozed until ' + formatWhen(until));
}

function pendingAlerts() { return state.tasks.filter((t) => t.alert && !t.done); }
function idleTitle() {
  const n = pendingAlerts().length;
  return n ? `(${n}) Reminder · Chadwick Core 2 OS` : 'Chadwick Core 2 OS';
}

function renderAlerts() {
  const pending = pendingAlerts().sort((a, b) => (reminderAt(a) || 0) - (reminderAt(b) || 0));
  const box = $('#alerts');
  const shown = pending.slice(0, 3);
  box.replaceChildren(...shown.map((t) => {
    const due = dueInfo(t.due, t.time);
    return h('div', { class: 'alert-card', role: 'alert', dataset: { task: t.id } },
      h('div', { class: 'alert-head' },
        h('span', { class: 'alert-kicker' }, '⏰ Reminder'),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Dismiss reminder', onclick: () => { t.alert = false; commit(); } }, '✕')),
      h('div', { class: 'alert-title' }, t.appt ? APPT_TYPES[t.appt.type][0] + ' ' + t.text : t.text),
      t.appt ? apptLine(t) : null,
      due && h('div', { class: 'meta ' + due.cls }, 'Due ' + due.text.replace(/^Today/, 'today').replace(/^Tomorrow/, 'tomorrow')),
      h('div', { class: 'alert-actions' },
        h('button', { class: 'primary', type: 'button', onclick: () => completeTask(t, true) }, 'Done'),
        t.appt ? h('button', { type: 'button', onclick: () => { t.alert = false; commit(); openTask(t.id, true); } }, 'Reschedule') : h('button', { type: 'button', onclick: () => snooze(t, 10) }, '10 min'),
        h('button', { type: 'button', onclick: () => snooze(t, 60) }, '1 hour'),
        h('button', { type: 'button', onclick: () => snooze(t, 'tomorrow') }, 'Tomorrow')),
    );
  }));
  if (pending.length > shown.length) {
    box.append(h('div', { class: 'alert-more' },
      `+${pending.length - shown.length} more reminder${pending.length - shown.length > 1 ? 's' : ''}`,
      h('button', { class: 'link', type: 'button', onclick: () => { pending.forEach((t) => { t.alert = false; }); commit(); } }, 'Dismiss all')));
  }
  if (!timer.running) document.title = idleTitle();
}

function renderReminders() {
  const now = Date.now();
  const horizon = now + 7 * STALE_MS;
  const upcoming = scoped(state.tasks)
    .map((t) => ({ t, at: reminderAt(t) }))
    .filter(({ t, at }) => at != null && at > now && at <= horizon && t.reminded !== String(at))
    .sort((a, b) => a.at - b.at)
    .slice(0, 6);
  const list = $('#reminder-list');
  list.replaceChildren(...upcoming.map(({ t, at }) => h('li', {},
    h('span', { 'aria-hidden': 'true' }, t.snooze ? '💤' : '🔔'),
    taskTitle(t),
    h('span', { class: 'meta' }, formatWhen(at)),
  )));
  if (!upcoming.length) list.append(h('li', { class: 'empty' }, 'No reminders in the next 7 days. Give a task a due date and time to get one.'));

  const status = $('#notif-status');
  const btn = $('#notif-enable');
  const dn = window.deskNotify;
  const supported = 'Notification' in window && !IN_CLAUDE;
  const perm = dn && dn.state !== 'unavailable' ? (dn.state === 'prompt' ? 'default' : dn.state)
    : supported ? Notification.permission : 'unsupported';
  status.textContent = { granted: 'Desktop alerts on', denied: 'Desktop alerts blocked', default: 'In-page alerts', unsupported: 'In-page alerts' }[perm];
  status.className = 'tag' + (perm === 'granted' ? ' on' : '');
  btn.hidden = perm !== 'default';
  $('#remind-sound').checked = state.settings.remindSound;
  if (document.activeElement !== $('#remind-default')) $('#remind-default').value = state.settings.remindTime;
}

/* ---------------- Today: Schedule ---------------- */
function renderSchedule() {
  const today = dateKey();
  const now = `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
  const blocks = scoped(state.schedule).filter((b) => b.date === today).sort((a, b) => a.time.localeCompare(b.time));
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
  if (typeof renderSky === 'function') renderSky(blocks); // motion.js: the living sky
  renderDayline();
}

/* ---------------- Today: Your day (horizontal timeline) ----------------
   Today's time blocks (about an hour each, or up to the next block) and timed tasks as pills
   on an hour strip, with a "now" line and what's next. Click the strip to add a block there. */
const toMin = (hhmm) => { const [a, b] = hhmm.split(':').map(Number); return a * 60 + b; };
const fromMin = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
function fmtDur(m) {
  if (m < 60) return `${m} min`;
  const hh = Math.floor(m / 60), mm = m % 60;
  return mm ? `${hh} h ${mm} min` : `${hh} h`;
}
function daylineItems(day = dateKey()) {
  const blocks = blocksOn(day);
  const items = blocks.map((b, i) => {
    const start = toMin(b.time);
    const next = blocks.slice(i + 1).find((x) => toMin(x.time) > start);
    const dur = Math.max(20, Math.min(60, next ? toMin(next.time) - start : 60));
    return { kind: 'block', label: b.label, time: b.time, start, end: start + dur };
  });
  scoped(state.tasks).filter((t) => !t.done && t.due === day && t.time).forEach((t) => {
    const start = toMin(t.time);
    if (!t.appt) { items.push({ kind: 'task', label: t.text, time: t.time, start, end: start + 30, flagged: !!t.flag }); return; }
    const a = t.appt;
    if (a.travel) items.push({ kind: 'travel', label: 'Travel', time: minToTime(start - a.travel), start: start - a.travel, end: start });
    items.push({ kind: 'appt', label: APPT_TYPES[a.type][0] + ' ' + (typeof personPrefix === 'function' ? personPrefix(t) : '') + t.text, time: t.time, start, end: start + a.dur, leave: a.travel ? start - a.travel : null, name: t.text });
  });
  scoped(state.school).filter((x) => x.date === day && x.time && x.kind !== 'break').forEach((x) => {
    const start = toMin(x.time), end = x.end ? Math.max(start + 15, toMin(x.end)) : start + 50;
    items.push({ kind: 'class', label: SCHOOL_KINDS[x.kind][0] + ' ' + x.title, time: x.time, start, end });
  });
  if (typeof gcalDayline === 'function') items.push(...gcalDayline(day)); // gcal.js: Google Calendar events
  items.sort((a, b) => a.start - b.start || (a.kind === 'block' ? -1 : 1));
  return items;
}
// Items that would touch on screen (pills have a minimum width) stack in lanes
function daylineLanes(items, minDur) {
  const laneEnd = [];
  for (const it of items) {
    let l = laneEnd.findIndex((e) => e <= it.start);
    if (l < 0) { l = laneEnd.length; laneEnd.push(0); }
    laneEnd[l] = Math.max(it.end, it.start + minDur);
    it.lane = l;
  }
  return Math.max(1, laneEnd.length);
}
let dlRange = [7, 22];
function renderDayline() {
  const track = $('#dl-track');
  if (!track) return;
  const now = new Date();
  const nowM = now.getHours() * 60 + now.getMinutes();
  const items = daylineItems();
  let from = 7, to = 22;
  for (const it of items) { from = Math.min(from, Math.floor(it.start / 60)); to = Math.max(to, Math.ceil(it.end / 60)); }
  if (now.getHours() >= 5) { from = Math.min(from, now.getHours()); to = Math.max(to, now.getHours() + 1); }
  from = Math.max(0, from); to = Math.min(24, to);
  dlRange = [from, to];
  const span = (to - from) * 60;
  const pct = (m) => ((m - from * 60) / span) * 100;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const innerW = Math.max(track.clientWidth, 640) - 2.2 * rem;
  const lanes = daylineLanes(items, ((5.4 * rem + 6) / innerW) * span); // 5.4rem is the pill's minimum width
  const setL = (el, m) => { el.style.setProperty('--l', pct(m).toFixed(3)); return el; }; // 0-100, placed by CSS inside the track's padding

  const hours = [];
  for (let hr = from; hr <= to; hr++) {
    const lbl = hr === 24 ? '' : new Date(2000, 0, 1, hr).toLocaleTimeString(undefined, { hour: 'numeric' });
    hours.push(setL(h('span', { class: 'dl-hour' + (hr % 2 ? ' odd' : '') + (hr === to ? ' last' : '') }, lbl), hr * 60));
  }
  const pills = items.map((it) => {
    const state_ = it.end <= nowM ? 'past' : it.start <= nowM ? 'now' : '';
    const el = h('li', { class: `dl-item ${it.kind} ${state_}`.trim(), title: `${formatTime(it.time)}  ${it.label}${it.kind === 'task' ? ' (task)' : ''}` },
      h('span', { class: 'dl-label' }, it.label),
      h('span', { class: 'dl-time' }, formatTime(it.time)));
    setL(el, it.start);
    if (it.color) el.style.setProperty('--pc', it.color);
    el.style.setProperty('--w', (((it.end - it.start) / span) * 100).toFixed(3));
    el.style.setProperty('--lane', it.lane);
    return el;
  });
  const showNow = nowM >= from * 60 && nowM <= to * 60;
  track.style.setProperty('--lanes', lanes);
  // replaceChildren turns null into the text "null", so leave the now-line out entirely when it's off the strip
  track.replaceChildren(...[
    h('div', { class: 'dl-hours', 'aria-hidden': 'true' }, hours),
    h('ul', { class: 'dl-items', 'aria-label': "Today's timeline" }, pills),
    showNow ? setL(h('span', { class: 'dl-now', 'aria-hidden': 'true' }), nowM) : null,
  ].filter(Boolean));

  const nBlocks = items.filter((i) => i.kind === 'block').length, nAppts = items.filter((i) => i.kind === 'appt').length, nTasks = items.filter((i) => i.kind === 'task').length, nG = items.filter((i) => i.kind === 'gcal').length;
  $('#dl-summary').textContent = items.length
    ? [nBlocks && `${nBlocks} block${nBlocks === 1 ? '' : 's'}`, nAppts && `${nAppts} appointment${nAppts === 1 ? '' : 's'}`, nTasks && `${nTasks} timed task${nTasks === 1 ? '' : 's'}`, nG && `${nG} from Google`].filter(Boolean).join(' · ')
    : '';
  const cur = items.filter((i) => i.start <= nowM && i.end > nowM).pop();
  const next = items.find((i) => i.start > nowM && !i.flagged); // waiting or blocked tasks aren't suggested
  const parts = [];
  if (cur) parts.push(`Now: ${cur.label}`);
  const nextAppt = items.find((i) => i.kind === 'appt' && i.leave != null && i.start > nowM);
  if (nextAppt && nextAppt.leave - nowM <= 180) parts.push(`Leave by ${formatTime(minToTime(nextAppt.leave))} for ${nextAppt.name}`);
  if (next) parts.push(`Next: ${next.label} at ${formatTime(next.time)}, in ${fmtDur(next.start - nowM)}`);
  else if (items.length) parts.push(cur ? 'Nothing after this today.' : 'That’s everything on today’s timeline.');
  else parts.push('Nothing on your day yet. Click a time on the strip, or type “lunch 12:30” in the add bar.');
  $('#dl-next-text').textContent = parts.join('  ·  ');
  $('#dl-next').classList.toggle('soon', !!next && next.start - nowM <= 30);

  // Phones: the strip scrolls sideways, so start with "now" in view
  const sc = $('#dl-scroll');
  if (sc.scrollWidth > sc.clientWidth + 4 && !sc.dataset.placed && !$('#view-today').hidden) {
    sc.dataset.placed = '1';
    sc.scrollLeft = Math.max(0, (pct(nowM) / 100) * sc.scrollWidth - sc.clientWidth / 3);
  }
}
function openDaylineForm(time) {
  const f = $('#dl-form');
  f.hidden = false;
  $('#dl-time').value = time;
  $('#dl-label').focus();
}

/* ---------------- Add bar: reads "dentist Tue 4pm" ----------------
   A time makes an event (a time block) on that day, a date alone makes a task due then,
   anything else is a note for the Inbox. "todo …" or "task: …" forces a task. */
const QP_DAYS = /(?:^|\s)(on\s+)?(next\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?)\.?(?=[\s,.!?]|$)/i;
const QP_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function parseQuick(text, now = new Date()) {
  let s = ' ' + String(text).replace(/\s+/g, ' ').trim() + ' ';
  let force = '';
  s = s.replace(/^\s(todo|task)\b:?\s*/i, () => { force = 'task'; return ' '; })
       .replace(/^\s(note|idea)\b:\s*/i, () => { force = 'note'; return ' '; });
  const take = (re, fn) => { const m = s.match(re); if (!m || fn(m) === false) return false; s = s.replace(m[0], ' '); return true; };
  let time = '', date = null;
  const at = '(?:^|\\s)(?:at\\s+|@\\s*)?';
  take(new RegExp(at + '(\\d{1,2})(?::([0-5]\\d))?\\s*(a\\.?m\\.?|p\\.?m\\.?|a|p)(?=[\\s,.!?]|$)', 'i'), (m) => {
    const n = +m[1]; if (n < 1 || n > 12) return false;
    time = `${pad((n % 12) + (/^p/i.test(m[3]) ? 12 : 0))}:${m[2] || '00'}`;
  })
  || take(new RegExp(at + '([01]?\\d|2[0-3]):([0-5]\\d)(?=[\\s,.!?]|$)'), (m) => { time = `${pad(+m[1])}:${m[2]}`; })
  || take(/(?:^|\s)(?:at\s+)?(noon|midday)(?=[\s,.!?]|$)/i, () => { time = '12:00'; })
  || take(/(?:^|\s)at\s+(\d{1,2})(?=[\s,.!?]|$)/i, (m) => {
    const n = +m[1]; if (n < 1 || n > 12) return false;
    time = `${pad(n < 7 ? n + 12 : n)}:00`; // "at 4" means 4 PM, "at 9" means 9 AM
  });
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  take(/(?:^|\s)(today|tonight)(?=[\s,.!?]|$)/i, () => { date = today; })
  || take(/(?:^|\s)(tomorrow|tmrw|tmr)(?=[\s,.!?]|$)/i, () => { date = addDays(today, 1); })
  || take(QP_DAYS, (m) => {
    // Short forms ("sat", "sun") also mean ordinary words, so they count only with a time,
    // after "on" or "next", or as the last word
    const atEnd = m.index + m[0].length >= s.trimEnd().length;
    if (!/day$/i.test(m[3]) && !m[1] && !m[2] && !time && !atEnd) return false;
    const wd = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(m[3].slice(0, 3).toLowerCase());
    const diff = (wd - today.getDay() + 7) % 7;
    date = addDays(today, m[2] ? (diff || 7) : diff);
  })
  || take(/(?:^|\s)(?:on\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?=[\s,.!?]|$)/i, (m) => {
    date = monthDay(QP_MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), +m[2], today); return !!date;
  })
  || take(/(?:^|\s)(?:on\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?=[\s,.!?]|$)/i, (m) => {
    date = monthDay(QP_MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), +m[1], today); return !!date;
  })
  || take(/(?:^|\s)(?:on\s+)?(\d{4})-(\d{2})-(\d{2})(?=[\s,.!?]|$)/, (m) => {
    const d = new Date(+m[1], +m[2] - 1, +m[3]); if (d.getMonth() !== +m[2] - 1) return false; date = d;
  })
  || take(/(?:^|\s)(?:on\s+)?(\d{1,2})\/(\d{1,2})(?=[\s,.!?]|$)/, (m) => { date = monthDay(+m[1] - 1, +m[2], today); return !!date; });

  let label = s.replace(/\s+/g, ' ').trim()
    .replace(/^(?:at|on|by|for|from)\s+/i, '').replace(/\s+(?:at|on|by|for|from)$/i, '')
    .replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, '');
  if (!label) label = String(text).trim();
  label = label.charAt(0).toUpperCase() + label.slice(1);
  if (force === 'note') return { kind: 'note', label: String(text).trim() };
  if (time && force !== 'task') {
    if (!date) date = toMin(time) < now.getHours() * 60 + now.getMinutes() ? addDays(today, 1) : today; // a time already past means tomorrow
    return { kind: 'event', date: dateKey(date), time, label: label.slice(0, 120) };
  }
  if (date || force === 'task') return { kind: 'task', due: date ? dateKey(date) : '', time: date ? time : '', label: label.slice(0, 200) };
  return { kind: 'note', label: String(text).trim() };
}
function monthDay(mi, d, today) {
  if (mi < 0 || mi > 11 || d < 1 || d > 31) return null;
  let x = new Date(today.getFullYear(), mi, d);
  if (x.getMonth() !== mi) return null;
  if (x < today) x = new Date(today.getFullYear() + 1, mi, d); // a date already past means next year
  return x;
}
function quickDayLabel(key) {
  const today = dateKey();
  if (key === today) return 'Today';
  if (key === dateKey(addDays(new Date(), 1))) return 'Tomorrow';
  return parseDateKey(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
function describeQuick(p) {
  if (p.kind === 'event' && apptKind(p.label)) return `${APPT_TYPES[apptKind(p.label)][0]} Appointment · ${quickDayLabel(p.date)} · ${formatTime(p.time)} · “${p.label}” · reminders a day and an hour before`;
  if (p.kind === 'event') return `Event · ${quickDayLabel(p.date)} · ${formatTime(p.time)} · “${p.label}”`;
  if (p.kind === 'task') return `Task${p.due ? ' due ' + quickDayLabel(p.due) : ''}${p.time ? ' at ' + formatTime(p.time) : ''} · “${p.label}”`;
  return 'Note for your Inbox';
}
function renderCaptureHint() {
  const hint = $('#capture-hint');
  const text = $('#capture-input').value.trim();
  const kind = $('#capture-kind').value;
  if (!text && typeof qeReset === 'function') qeReset();
  const x = text && kind !== 'note' && typeof parseExtras === 'function' ? parseExtras(text) : null;
  const on = !!text && (kind === 'auto' || !!(x && x.any));
  if (!on) { hint.replaceChildren(); hint.classList.remove('on', 'has-chips'); return; }
  const p = parseQuick(x ? x.rest : text);
  let what = describeQuick(p);
  if (x && x.ex.proj) what = `Step in “${x.ex.proj.title}”${p.kind !== 'note' && (p.due || p.date) ? ' due ' + quickDayLabel(p.due || p.date) : ''}`;
  else if (x && (x.ex.priority || x.ex.est || x.ex.repeat || x.ex.wait || x.ex.for) && p.kind === 'event' && !apptKind(p.label)) what = `Task due ${quickDayLabel(p.date)} at ${formatTime(p.time)} · “${p.label}”`;
  else if (x && x.any && p.kind === 'note') what = 'Task · “' + (x.rest.charAt(0).toUpperCase() + x.rest.slice(1)) + '”';
  hint.replaceChildren('Adds as: ' + what, ...(x && typeof qeChips === 'function' ? qeChips(x) : []));
  hint.classList.add('on');
  hint.classList.toggle('has-chips', !!(x && x.chips.length));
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
  ring.classList.toggle('running', timer.running);
  const fc = ring.closest('.today-focus'); // animated border while the timer runs
  if (fc) { fc.classList.toggle('running', timer.running); fc.classList.toggle('break', timer.mode === 'break'); }
  ring.style.setProperty('--p', timer.total ? (1 - timer.remaining / timer.total).toFixed(4) : 0);
  $('#timer-start').textContent = timer.running ? 'Pause' : timer.remaining < timer.total ? 'Resume' : 'Start';
  $$('.seg [data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === timer.mode));
  document.title = timer.running ? `${text} · ${timer.mode === 'work' ? 'Focus' : 'Break'}` : idleTitle();
}
function renderFocusStats() {
  if (typeof renderWeek === 'function') renderWeek(); // motion.js: Your week
  if (typeof rollNumber === 'function') { rollNumber($('#focus-sessions'), state.focus.sessions); rollNumber($('#focus-minutes'), state.focus.minutes); }
  else { $('#focus-sessions').textContent = state.focus.sessions; $('#focus-minutes').textContent = state.focus.minutes; }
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
  return scoped(state.tasks).filter((t) => t.due === day)
    .sort((a, b) => (a.done - b.done) || PRIO_RANK[a.priority] - PRIO_RANK[b.priority] || a.createdAt - b.createdAt);
}
function blocksOn(day) {
  return scoped(state.schedule).filter((b) => b.date === day).sort((a, b) => a.time.localeCompare(b.time));
}
function rescheduleTask(id, day) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t || t.due === day) return;
  t.due = day;
  armReminder(t);
  commit();
  toast('Moved to ' + parseDateKey(day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }));
}

function renderCalendar() {
  const today = dateKey();
  $('#cal-month').textContent = calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const sunday = new Date(2023, 0, 1); // a Sunday
  $('#cal-week').replaceChildren(...[0, 1, 2, 3, 4, 5, 6].map((i) => h('span', {}, addDays(sunday, i).toLocaleDateString(undefined, { weekday: 'short' }))));

  const start = addDays(calMonth, -calMonth.getDay());
  const ghosts = projectedOccurrences(dateKey(start), dateKey(addDays(start, 41)));
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    const key = dateKey(d);
    const show = (k) => typeof calShow !== 'function' || calShow(k); // legend slicer (flow.js)
    const tasks = tasksOn(key).filter((t) => show(t.appt ? 'appt' : 'task') && (typeof personOk !== 'function' || personOk(t)));
    const blocks = show('event') ? blocksOn(key) : [];
    const items = [
      ...tasks.map((t) => h('span', {
        class: `cal-item ${t.priority}${t.done ? ' done' : ''}`, draggable: 'true', title: t.text,
        onclick: (e) => { e.stopPropagation(); calSelected = key; renderCalendar(); openTask(t.id); },
        ondragstart: (e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; },
      }, typeof personDots === 'function' ? personDots(t, true) : null, t.text)),
      ...(typeof hsCalItems === 'function' && show('lesson') ? hsCalItems(key) : []), // homeschool.js
      ...(typeof gcalCalItems === 'function' && show('gcal') ? gcalCalItems(key) : []), // gcal.js
      ...blocks.map((b) => h('span', { class: 'cal-item block', title: `${formatTime(b.time)} ${b.label}` }, `${formatTime(b.time)} ${b.label}`)),
      ...(show('class') ? scoped(state.school) : []).filter((x) => x.date === key).map((x) => h('span', { class: 'cal-item school ' + x.kind, title: (x.time ? formatTime(x.time) + ' ' : '') + x.title },
        SCHOOL_KINDS[x.kind][0] + ' ' + x.title)),
      ...(show('task') ? ghosts.get(key) || [] : []).map((t) => h('span', {
        class: `cal-item ghost ${t.priority}`, title: `${t.text} (${repeatLabel(t).toLowerCase()})`,
        onclick: (e) => { e.stopPropagation(); openTask(t.id); },
      }, '↻ ' + t.text)),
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
    h('input', { type: 'checkbox', checked: t.done, 'aria-label': 'Mark done', onchange: () => completeTask(t, !t.done) }),
    h('span', { class: 'prio ' + t.priority, title: cap(t.priority) + ' priority' }),
    taskTitle(t),
    t.time && h('span', { class: 'meta' }, formatTime(t.time)),
    apptChip(t),
    repeatBadge(t),
    bell(t),
    extra,
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete task', onclick: () => withUndo('Task deleted', ['tasks'], () => { state.tasks = state.tasks.filter((x) => x !== t); }) }, '✕'),
  );

  const tasks = tasksOn(day);
  const tl = $('#cal-task-list');
  tl.replaceChildren(...tasks.map((t) => taskRow(t, h('button', { class: 'icon-btn', type: 'button', title: 'Unschedule', 'aria-label': 'Remove due date', onclick: () => { t.due = ''; t.time = ''; t.alert = false; armReminder(t); commit(); } }, '⤺'))));
  if (!tasks.length) tl.append(h('li', { class: 'empty' }, 'No tasks on this day.'));

  const blocks = blocksOn(day);
  const bl = $('#cal-block-list');
  bl.replaceChildren(...blocks.map((b) => h('li', {},
    h('span', { class: 'time' }, formatTime(b.time)),
    h('span', { class: 'title' }, b.label),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete event', onclick: () => { state.schedule = state.schedule.filter((x) => x !== b); commit(); } }, '✕'),
  )));
  if (!blocks.length) bl.append(h('li', { class: 'empty' }, 'Nothing scheduled.'));

  const unscheduled = scoped(state.tasks).filter((t) => !t.done && !t.due)
    .sort((a, b) => PRIO_RANK[a.priority] - PRIO_RANK[b.priority] || a.createdAt - b.createdAt);
  const ul = $('#cal-unscheduled');
  ul.replaceChildren(...unscheduled.map((t) => taskRow(t, h('button', {
    class: 'icon-btn', type: 'button', title: 'Schedule on this day', 'aria-label': 'Schedule on selected day',
    onclick: () => rescheduleTask(t.id, day),
  }, '📅'))));
  if (!unscheduled.length) ul.append(h('li', { class: 'empty' }, 'Every open task has a date. 👌'));
  if (typeof renderSchool === 'function') renderSchool();
  if (typeof renderGcalDay === 'function') renderGcalDay(day); // gcal.js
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
      h('span', { class: 'meta', style: null }, new Date(n.updatedAt || n.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })),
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
      embed && !IN_CLAUDE && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Play here', title: 'Play here', onclick: () => play(m.title, embed) }, '▶'),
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
      embed && !IN_CLAUDE && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Play here', title: 'Play here', onclick: () => play(label, embed) }, '▶'),
      link && h('a', { class: 'icon-btn', href: link, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Open on YouTube' }, '↗'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Delete', onclick: () => { state.videos = state.videos.filter((x) => x !== v); commit(); } }, '✕'),
    );
  }));
  if (!items.length) list.append(h('li', { class: 'empty' }, 'Paste video links to watch later (on a break, not during focus 😉).'));
}


/* ---------------- YouTube: game hub, gaming and topics ----------------
   Every button is a YouTube search link that opens in a new tab. Nothing is fetched from this page. */
const ytSearchUrl = (q) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
const AC6_PREFIX = 'Armored Core 6 ';
const AC6_GROUPS = [
  { group: 'Start here', items: ['beginner tips', 'things I wish I knew', 'best early game build', 'best controls and settings', 'how stagger works'] },
  { group: 'Builds & assembly', items: ['best builds', 'meta build', 'tank treads build', 'reverse joint build', 'quad legs build', 'lightweight build', 'weapon tier list', 'best boosters and generators'] },
  { group: 'Boss guides', items: ['HC helicopter boss', 'Juggernaut boss', 'Smart Cleaner boss', 'Balteus boss', 'Sea Spider boss', 'Ice Worm boss', 'Ibis boss', 'final boss'] },
  { group: 'Story & endings', items: ['story explained', 'lore explained', 'Coral explained', 'Fires of Raven ending', 'Liberator of Rubicon ending', 'Alea Iacta Est ending', 'New Game Plus guide'] },
  { group: 'Challenges & extras', items: ['S rank all missions', 'arena guide', 'hidden parts locations', 'combat logs locations', 'PvP', 'no damage', 'speedrun'] },
  { group: 'Look & listen', items: ['AC design showcase', 'emblem and decal tutorial', 'photo mode', 'soundtrack'] },
];
const GAMING_GROUPS = [
  { group: 'News & releases', items: ['gaming news this week', 'upcoming games', 'new game trailers', 'game reviews', 'best games of the year'] },
  { group: 'FromSoftware & soulslike', items: ['FromSoftware', 'Elden Ring', 'Elden Ring Nightreign', 'Dark Souls 3', 'Sekiro', 'Bloodborne', 'soulslike tips'] },
  { group: 'Mecha & action', items: ['best mecha games', 'Titanfall 2', 'MechWarrior 5', 'Gundam games', 'Zone of the Enders'] },
  { group: 'Platforms & setup', items: ['PS5 tips', 'PC gaming', 'Steam sale picks', 'gaming setup tour', 'best gaming controller'] },
  { group: 'Indie & hidden gems', items: ['best indie games', 'hidden gem games', 'roguelike games', 'cozy games'] },
  { group: 'Deep dives', items: ['game lore explained', 'speedrun explained', 'video game soundtrack', 'game design analysis'] },
];
// Ready-made topics you can add with one click. Fixed ids, so adding one on two devices never doubles it.
const SUGGESTED_TOPICS = [
  { id: 'topic-tech', name: 'Tech & IT', terms: ['homelab setup', 'Windows 11 tips', 'networking basics', 'cybersecurity news', 'PowerShell tutorial'] },
  { id: 'topic-ai', name: 'AI', terms: ['AI news this week', 'Claude AI tutorial', 'AI tools for productivity', 'prompt engineering'] },
  { id: 'topic-trading', name: 'Trading & forex', terms: ['forex trading strategy', 'stock market news today', 'technical analysis', 'TradingView tutorial'] },
  { id: 'topic-money', name: 'Personal finance', terms: ['budgeting tips', 'retirement planning', 'investing for beginners', 'TSP explained'] },
  { id: 'topic-home', name: 'Home & DIY', terms: ['home repair DIY', 'smart home setup', 'lawn care tips', 'garage organization'] },
  { id: 'topic-music', name: 'Music', terms: ['live concert', 'new music this week', 'music production tips', 'vinyl collection'] },
];
const ytLink = (label, q) => h('a', { class: 'yt-chip', href: ytSearchUrl(q), target: '_blank', rel: 'noopener noreferrer', title: 'Search YouTube: ' + q }, label);
function ytGroups(groups, prefix = '') {
  return groups.map((g) => h('div', { class: 'yt-group' },
    h('h4', {}, g.group),
    h('div', { class: 'row' }, ...g.items.map((t) => ytLink(cap(t), prefix + t))),
  ));
}
function renderTopics() {
  const grid = $('#topic-grid');
  const items = [...state.yttopics].sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name));
  grid.replaceChildren(...items.map((t) => h('div', { class: 'topic' },
    h('div', { class: 'topic-head' },
      h('a', { class: 'topic-name', href: ytSearchUrl(t.name), target: '_blank', rel: 'noopener noreferrer', title: 'Search YouTube: ' + t.name }, t.name),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove topic ' + t.name, onclick: () => { state.yttopics = state.yttopics.filter((x) => x !== t); commit(); } }, '✕'),
    ),
    t.terms.length ? h('div', { class: 'row' }, ...t.terms.map((q) => ytLink(cap(q), q))) : h('p', { class: 'muted small' }, 'Click the name to search it.'),
  )));
  if (!items.length) grid.append(h('div', { class: 'empty' }, 'Add your own topics above, or pick one of the ready-made ones below.'));
  const have = new Set(state.yttopics.map((t) => t.id));
  const left = SUGGESTED_TOPICS.filter((t) => !have.has(t.id));
  $('#topic-suggest').replaceChildren(...(left.length ? [
    h('h4', {}, 'Ready-made topics'),
    h('div', { class: 'row' }, ...left.map((t) => h('button', { type: 'button', class: 'suggest', onclick: () => {
      state.yttopics.push({ id: t.id, name: t.name, terms: [...t.terms], createdAt: Date.now() });
      commit();
      toast(t.name + ' added');
    } }, '+ ', t.name))),
  ] : []));
}
function initYouTubeExtras() {
  $('#ac6-groups').replaceChildren(...ytGroups(AC6_GROUPS, AC6_PREFIX));
  $('#gaming-groups').replaceChildren(...ytGroups(GAMING_GROUPS));
  const searchForm = (form, input, prefix) => $(form).addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $(input).value.trim();
    if (!q) { $(input).focus(); toast('Type something to search first'); return; }
    window.open(ytSearchUrl(prefix + q), '_blank', 'noopener,noreferrer');
  });
  searchForm('#ac6-form', '#ac6-q', AC6_PREFIX);
  searchForm('#yt-search-form', '#yt-q', '');
  $('#topic-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#topic-name').value.trim().slice(0, 40);
    if (!name) return;
    if (state.yttopics.some((t) => t.name.toLowerCase() === name.toLowerCase())) { toast('You already have a topic called ' + name); return; }
    const terms = $('#topic-terms').value.split(',').map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 12);
    state.yttopics.push({ id: uid(), name, terms, createdAt: Date.now() });
    e.target.reset();
    commit();
  });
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
function updateSourceLinks() {
  const q = $('#research-q').value.trim();
  $$('#source-groups a[data-tpl]').forEach((a) => { a.href = sourceUrl(a.dataset.tpl, q); });
}

function renderResearchStatic() {
  $('#source-groups').replaceChildren(...SEARCH_SOURCES.map((g) => h('div', { class: 'source-group' },
    h('h4', {}, g.group),
    h('div', { class: 'row' }, ...g.items.map((src) => h('a', {
      class: 'source-link', href: sourceUrl(src.url, ''), target: '_blank', rel: 'noopener noreferrer', 'data-tpl': src.url,
      onclick: (e) => {
        const q = $('#research-q').value.trim();
        if (!q) { e.preventDefault(); $('#research-q').focus(); toast('Type something to search first'); return; }
        e.currentTarget.href = sourceUrl(src.url, q);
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
  openLink.hidden = true;
  if (IN_CLAUDE) {
    const url = 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(query);
    box.replaceChildren(h('p', { class: 'empty' }, 'The in-page Wikipedia preview isn\u2019t available inside Claude. ',
      h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, `Open "${query}" on Wikipedia ↗`)));
    return;
  }
  box.classList.remove('res-in');
  box.replaceChildren(h('div', { class: 'skel-list', role: 'status', 'aria-label': 'Searching Wikipedia…' },
    ...[0, 1, 2].map(() => h('div', { class: 'skel-row', 'aria-hidden': 'true' }, h('span', { class: 'skel skel-l1' }), h('span', { class: 'skel skel-l2' }), h('span', { class: 'skel skel-l3' })))));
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
  box.classList.add('res-in'); // results fade up in turn after the loading shimmer
  box.replaceChildren(...[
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
  ].filter(Boolean));
  openLink.href = pageUrl;
  openLink.hidden = false;
}


/* ---------------- Sync between devices ----------------
   Data is encrypted on this device (AES-256-GCM, key derived from your passphrase with
   PBKDF2-SHA256) and stored in one file of a secret GitHub Gist. GitHub only ever sees
   ciphertext. Each device pulls, merges item by item, and pushes the result. */
const SYNC_CFG_KEY = 'secondbrain.sync';
const SYNC_FILE = 'secondbrain-sync.json';
const SYNC_DESC = 'Chadwick Core sync (encrypted)';
const SYNC_DESC_OLD = 'Second Brain sync (encrypted)'; // Gists made before the rename
const KDF_ITERATIONS = 310000;
const TOMBSTONE_MS = 90 * 24 * 60 * 60 * 1000;

const sync = {
  cfg: null, busy: false, again: false, seq: 0, syncedSeq: 0, etag: '', remote: null,
  keys: new Map(), status: 'off', message: '', lastAt: 0, debounce: null,
};
try { sync.cfg = JSON.parse(localStorage.getItem(SYNC_CFG_KEY) || 'null'); } catch { sync.cfg = null; }

class SyncError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

/* --- merge --- */
function mergeStates(local, remote) {
  const out = { ...local, stamps: { ...local.stamps } };
  const deleted = { ...remote.deleted };
  for (const [id, ts] of Object.entries(local.deleted)) deleted[id] = Math.max(ts, deleted[id] || 0);
  const cutoff = Date.now() - TOMBSTONE_MS;
  for (const id of Object.keys(deleted)) if (deleted[id] < cutoff) delete deleted[id];
  for (const c of COLLECTIONS) {
    const byId = new Map();
    for (const x of [...remote[c], ...local[c]]) {
      const cur = byId.get(x.id);
      if (!cur || (x.updatedAt || 0) > (cur.updatedAt || 0)) byId.set(x.id, x);
    }
    out[c] = [...byId.values()].filter((x) => !(deleted[x.id] >= (x.updatedAt || 0)));
  }
  out.deleted = deleted;
  for (const k of SINGLETONS) {
    // Top 3 and focus belong to a day: a later day always wins, then the later edit.
    const rank = (st) => (k === 'settings' ? '' : st[k].date) + '|' + String(st.stamps[k] || 0).padStart(16, '0');
    if (rank(remote) > rank(local)) {
      out[k] = k === 'settings' ? { ...remote.settings, theme: local.settings.theme } : remote[k];
      out.stamps[k] = remote.stamps[k];
    }
  }
  return out;
}
/* Order-independent fingerprint of everything that syncs. */
function syncFingerprint(st) {
  const o = { deleted: Object.keys(st.deleted).sort().map((k) => [k, st.deleted[k]]), stamps: st.stamps };
  for (const c of COLLECTIONS) o[c] = [...st[c]].sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const k of SINGLETONS) o[k] = singletonKey(st, k);
  return JSON.stringify(o);
}
function syncPayload(st) {
  const { settings, ...rest } = st;
  const { theme, ...shared } = settings;
  return { ...rest, settings: shared, version: SCHEMA_VERSION };
}

/* --- encryption --- */
const enc = new TextEncoder();
function toB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function fromB64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function syncKey(saltB64, iterations = KDF_ITERATIONS) {
  const cacheKey = saltB64 + ':' + iterations;
  if (!sync.keys.has(cacheKey)) {
    const base = await crypto.subtle.importKey('raw', enc.encode(sync.cfg.pass), 'PBKDF2', false, ['deriveKey']);
    sync.keys.set(cacheKey, await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: fromB64(saltB64), iterations, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));
  }
  return sync.keys.get(cacheKey);
}
async function encryptState(st, saltB64) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await syncKey(saltB64);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(syncPayload(st)))));
  return JSON.stringify({ format: 'secondbrain-sync', v: 1, kdf: 'PBKDF2-SHA256', iter: KDF_ITERATIONS, salt: saltB64, iv: toB64(iv), data: toB64(data) });
}
async function decryptState(text) {
  let blob;
  try { blob = JSON.parse(text); } catch { throw new SyncError('format', 'The sync file is damaged.'); }
  if (!blob || blob.format !== 'secondbrain-sync') throw new SyncError('format', 'The sync file is not a Chadwick Core 2 OS sync file.');
  const iter = Number.isInteger(blob.iter) && blob.iter >= 100000 && blob.iter <= 5000000 ? blob.iter : KDF_ITERATIONS;
  try {
    const key = await syncKey(blob.salt, iter);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(blob.iv) }, key, fromB64(blob.data));
    return { state: normalize(JSON.parse(new TextDecoder().decode(plain))), salt: blob.salt };
  } catch {
    throw new SyncError('passphrase', 'Your passphrase doesn\u2019t match the one used on your other device.');
  }
}

/* --- GitHub Gist transport --- */
async function gh(pathname, { method = 'GET', body, etag } = {}) {
  const headers = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + sync.cfg.token };
  if (body) headers['Content-Type'] = 'application/json';
  if (etag) headers['If-None-Match'] = etag;
  let res;
  try {
    res = await fetch('https://api.github.com' + pathname, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  } catch {
    throw new SyncError('network', 'Can\u2019t reach GitHub right now. Will retry.');
  }
  if (res.status === 401) throw new SyncError('token', 'GitHub rejected the token. It may have expired or been revoked.');
  if (res.status === 403 || res.status === 429) {
    throw new SyncError(res.headers.get('x-ratelimit-remaining') === '0' ? 'rate' : 'token',
      res.headers.get('x-ratelimit-remaining') === '0' ? 'GitHub rate limit reached. Will retry later.' : 'The token doesn\u2019t have permission for Gists (needs Gists: Read and write).');
  }
  if (res.status === 404) throw new SyncError('missing', 'The sync Gist was not found.');
  if (res.status !== 304 && !res.ok) throw new SyncError('server', `GitHub error ${res.status}. Will retry.`);
  return res;
}
async function findGist() {
  for (let page = 1; page <= 5; page++) {
    const list = await (await gh(`/gists?per_page=100&page=${page}`)).json();
    const hit = list.find((g) => (g.description === SYNC_DESC || g.description === SYNC_DESC_OLD) && g.files && g.files[SYNC_FILE]);
    if (hit) return hit.id;
    if (list.length < 100) return null;
  }
  return null;
}
async function readGistFile(gist) {
  const f = gist.files && gist.files[SYNC_FILE];
  if (!f) throw new SyncError('format', 'The sync Gist has no sync file.');
  if (!f.truncated) return f.content;
  const raw = safeUrl(f.raw_url);
  if (!raw || new URL(raw).hostname !== 'gist.githubusercontent.com') throw new SyncError('format', 'Unexpected sync file location.');
  return (await fetch(raw, { cache: 'no-store' })).text();
}

/* --- one sync cycle: pull, merge, apply, push --- */
async function syncNow() {
  if (IN_CLAUDE) { cloudReconcile(); return; }
  if (!sync.cfg) return;
  if (sync.busy) { sync.again = true; return; }
  if (!navigator.onLine) { setSyncStatus('offline', 'Offline. Changes will sync when you\u2019re back online.'); return; }
  if (!window.crypto || !crypto.subtle) { setSyncStatus('error', 'Sync needs the dashboard to be opened from an https:// address.'); return; }
  sync.busy = true;
  const startSeq = sync.seq;
  setSyncStatus('syncing', 'Syncing…');
  try {
    if (!sync.cfg.gistId) {
      const found = await findGist();
      if (found) { sync.cfg.gistId = found; saveSyncCfg(); }
    }
    let remote = null;
    let salt = sync.cfg.salt;
    if (sync.cfg.gistId) {
      const res = await gh('/gists/' + sync.cfg.gistId, { etag: sync.etag });
      if (res.status === 304 && sync.remote) {
        remote = sync.remote;
      } else {
        const gist = await res.json();
        const dec = await decryptState(await readGistFile(gist));
        remote = dec.state;
        salt = dec.salt;
        sync.etag = res.headers.get('ETag') || '';
      }
    } else {
      // First device: create the secret Gist with this device's data.
      salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
      const created = await (await gh('/gists', { method: 'POST', body: { description: SYNC_DESC, public: false, files: { [SYNC_FILE]: { content: await encryptState(state, salt) } } } })).json();
      sync.cfg.gistId = created.id;
      sync.cfg.salt = salt;
      saveSyncCfg();
      sync.remote = normalize(JSON.parse(JSON.stringify(syncPayload(state))));
      sync.etag = '';
      remote = sync.remote;
    }
    if (salt !== sync.cfg.salt) { sync.cfg.salt = salt; saveSyncCfg(); }

    // Merge (synchronously, so nothing you type in between is lost) and apply locally.
    const merged = mergeStates(state, remote);
    if (syncFingerprint(merged) !== syncFingerprint(state)) {
      state = merged;
      snap = takeSnapshot();
      storage.save(state);
      onRemoteChanges();
    }
    // Push if the cloud copy is missing anything.
    if (syncFingerprint(merged) !== syncFingerprint(remote)) {
      await gh('/gists/' + sync.cfg.gistId, { method: 'PATCH', body: { files: { [SYNC_FILE]: { content: await encryptState(merged, salt) } } } });
      sync.etag = '';
      // Gists have no "only write if unchanged" option, so two devices writing at the same moment
      // can overwrite each other. Re-check shortly: whichever device lost re-uploads its changes.
      clearTimeout(sync.verify);
      sync.verify = setTimeout(syncNow, 5000);
    }
    sync.remote = structuredClone(merged); // a separate copy: later local edits must not change it
    sync.syncedSeq = startSeq;
    sync.lastAt = Date.now();
    setSyncStatus('ok', '');
  } catch (e) {
    const code = e instanceof SyncError ? e.code : 'error';
    if (code === 'missing') { sync.cfg.gistId = ''; sync.etag = ''; sync.remote = null; saveSyncCfg(); }
    setSyncStatus(code === 'network' ? 'offline' : 'error', e.message || 'Sync failed. Will retry.', code);
  } finally {
    sync.busy = false;
    if (sync.again || sync.seq !== startSeq) { sync.again = false; if (sync.status !== 'error') setTimeout(syncNow, 400); }
  }
}

function onRemoteChanges() {
  applyTheme();
  if (document.activeElement !== $('#set-work')) $('#set-work').value = state.settings.work;
  if (document.activeElement !== $('#set-break')) $('#set-break').value = state.settings.brk;
  if (!timer.running && timer.remaining === timer.total) timerSetMode(timer.mode);
  renderAll();
}

function syncMarkDirty() {
  sync.seq++;
  if (IN_CLAUDE) {
    clearTimeout(sync.debounce);
    sync.debounce = setTimeout(cloudReconcile, 1200);
    if (sync.status === 'ok') setSyncStatus('pending', 'Saving…');
    return;
  }
  if (!sync.cfg) return;
  clearTimeout(sync.debounce);
  sync.debounce = setTimeout(syncNow, 2500);
  if (sync.status === 'ok') setSyncStatus('pending', 'Changes waiting to sync…');
}

function saveSyncCfg() {
  try { localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(sync.cfg)); } catch { /* storage blocked */ }
}

function setSyncStatus(status, message, code) {
  sync.status = status;
  sync.message = message;
  sync.code = code || '';
  renderSyncStatus();
}

function timeAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function renderSyncStatus() {
  const btn = $('#sync-btn');
  const on = !!sync.cfg || IN_CLAUDE;
  const st = on ? sync.status : 'off';
  btn.dataset.state = st;
  const text = !on ? 'Sync is off. Set it up to share data between your devices.'
    : st === 'ok' ? (IN_CLAUDE ? `Saved to your Claude account ${timeAgo(sync.lastAt)}` : `Synced ${timeAgo(sync.lastAt)}`)
    : sync.message || 'Sync';
  btn.title = text;
  btn.setAttribute('aria-label', 'Sync: ' + text);
  const dlgStatus = $('#sync-status');
  if (dlgStatus) {
    dlgStatus.textContent = text;
    dlgStatus.className = 'sync-status ' + st;
  }
}

/* --- setup dialog --- */
function openSyncDialog() {
  const on = !!sync.cfg || IN_CLAUDE;
  $('#sync-intro').hidden = IN_CLAUDE;
  $('#sync-claude').hidden = !IN_CLAUDE;
  $('#sync-connected').hidden = !on || IN_CLAUDE;
  if (IN_CLAUDE) $('#sync-claude').prepend($('#sync-status'));
  $('#sync-setup').hidden = on;
  $('#sync-connect').hidden = on;
  $('#sync-now').hidden = !on;
  $('#sync-disconnect').hidden = !on || IN_CLAUDE;
  $('#sync-msg').textContent = '';
  $('#sync-token').value = '';
  $('#sync-pass').value = '';
  renderSyncStatus();
  $('#sync-dialog').showModal();
}

async function connectSync() {
  const token = $('#sync-token').value.trim();
  const pass = $('#sync-pass').value;
  const msg = $('#sync-msg');
  if (!/^(github_pat_|ghp_|gho_)[A-Za-z0-9_]{20,}$/.test(token)) { msg.textContent = 'That doesn\u2019t look like a GitHub token. It should start with github_pat_ or ghp_.'; return; }
  if (pass.length < 8) { msg.textContent = 'Use a passphrase of at least 8 characters (longer is better).'; return; }
  if (!window.crypto || !crypto.subtle) { msg.textContent = 'Sync needs the dashboard to be opened from an https:// address (for example your GitHub Pages link).'; return; }
  sync.cfg = { token, pass, gistId: '', salt: '' };
  sync.keys.clear();
  sync.etag = '';
  sync.remote = null;
  $('#sync-connect').disabled = true;
  msg.textContent = 'Connecting…';
  await syncNow();
  $('#sync-connect').disabled = false;
  if (sync.status === 'ok') {
    saveSyncCfg();
    msg.textContent = '';
    toast('Sync is on ✓');
    openSyncDialog();
  } else {
    msg.textContent = sync.message;
    if (sync.code === 'passphrase' || sync.code === 'token' || sync.code === 'format') {
      sync.cfg = null; // don't keep a setup that can't work
      try { localStorage.removeItem(SYNC_CFG_KEY); } catch { /* ignore */ }
      renderSyncStatus();
    } else {
      saveSyncCfg(); // e.g. offline: keep it and retry later
    }
  }
}

async function disconnectSync() {
  if (!(await askConfirm('Stop syncing on this device? Your data stays here and in your other devices; the encrypted copy on GitHub is kept.', 'Turn off'))) return;
  sync.cfg = null;
  sync.keys.clear();
  sync.remote = null;
  sync.etag = '';
  try { localStorage.removeItem(SYNC_CFG_KEY); } catch { /* ignore */ }
  $('#sync-dialog').close();
  setSyncStatus('off', '');
  toast('Sync turned off on this device');
}

/* ---------------- Saving to the Claude account (when running inside Claude) ----------------
   Each list item is its own small document in this person's private area of the page's
   database (data/users/<their id>/...), plus one "meta" document for the daily Top 3, focus
   stats, settings and the record of deletions. Every device listens for changes, merges them
   with the same rules as the GitHub sync (newest edit per item wins, deletions carry over)
   and writes back only the documents that differ. */
const cloud = { ref: null, ready: false, writing: false, again: false, docs: new Map(), remote: null, loadTimer: null, retry: null };

function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
function cloudDocId(c, id) {
  let enc = encodeURIComponent(id).replace(/%/g, '+');
  if (enc.length > 150) { let hsh = 2166136261; for (const ch of id) { hsh ^= ch.codePointAt(0); hsh = Math.imul(hsh, 16777619) >>> 0; } enc = enc.slice(0, 120) + '+h' + hsh.toString(36); }
  return c + '~' + enc;
}
function cloudDocsFor(st) {
  const p = syncPayload(st);
  const m = new Map();
  const meta = { kind: 'meta', v: SCHEMA_VERSION, deleted: p.deleted, stamps: p.stamps };
  for (const k of SINGLETONS) meta[k] = p[k];
  m.set('meta', JSON.parse(JSON.stringify(meta)));
  for (const c of COLLECTIONS) for (const x of p[c]) m.set(cloudDocId(c, x.id), JSON.parse(JSON.stringify({ c, item: x })));
  return m;
}
function cloudStateFrom(docs) {
  const raw = { version: SCHEMA_VERSION };
  for (const c of COLLECTIONS) raw[c] = [];
  let meta = null;
  for (const d of docs) {
    const b = d.data();
    if (!b) continue;
    if (d.id === 'meta') meta = b;
    else if (COLLECTIONS.includes(b.c) && b.item && typeof b.item === 'object') raw[b.c].push(b.item);
  }
  if (meta) {
    for (const k of SINGLETONS) if (meta[k]) raw[k] = meta[k];
    if (meta.deleted) raw.deleted = meta.deleted;
    if (meta.stamps) raw.stamps = meta.stamps;
  }
  for (const c of COLLECTIONS) raw[c].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
  const st = normalize(JSON.parse(JSON.stringify(raw)));
  if (!meta) for (const k of SINGLETONS) st.stamps[k] = 0; // nothing saved yet: never outranks this device
  return st;
}
function applyMerged(merged) {
  if (syncFingerprint(merged) === syncFingerprint(state)) return;
  state = merged;
  snap = takeSnapshot();
  storage.save(state);
  onRemoteChanges();
}

async function startCloud() {
  setSyncStatus('syncing', 'Connecting to your Claude account…');
  cloud.loadTimer = setTimeout(() => {
    if (!cloud.ready) setSyncStatus('offline', 'Can\u2019t reach your Claude account yet. Changes are kept on this device and will save when it answers.');
  }, 10000);
  let db = null;
  let id = null;
  try {
    const [dbNs, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    db = dbNs;
    id = user ? await user.id() : null;
  } catch { db = null; }
  if (!db || !id) {
    clearTimeout(cloud.loadTimer);
    setSyncStatus('error', 'Saving to your Claude account isn\u2019t available in this view (are you signed in?). Changes stay on this device only.');
    return;
  }
  const col = db.collection('data/users/' + id);
  cloud.ref = col;
  col.onSnapshot((qs) => {
    cloud.docs = new Map(qs.docs.map((d) => [d.id, canon(d.data())]));
    cloud.remote = cloudStateFrom(qs.docs);
    if (!qs.metadata.fromCache && !cloud.ready) {
      cloud.ready = true;
      clearTimeout(cloud.loadTimer);
    }
    if (!cloud.ready) { applyMerged(mergeStates(state, cloud.remote)); return; } // cached copy: show it, but don't write yet
    if (cloud.writing) cloud.again = true; else cloudReconcile();
  }, (err) => {
    cloud.ready = false;
    clearTimeout(cloud.loadTimer);
    setSyncStatus('error', err && err.code === 'revoked' ? 'This page lost its connection to your Claude account. Reload to reconnect.' : 'Couldn\u2019t connect to your Claude account. Reload the page to try again.');
  });
}

async function cloudReconcile() {
  if (!IN_CLAUDE || !cloud.ready || !cloud.ref) return;
  if (cloud.writing) { cloud.again = true; return; }
  clearTimeout(sync.debounce);
  const startSeq = sync.seq;
  const merged = mergeStates(state, cloud.remote);
  applyMerged(merged);
  const want = cloudDocsFor(merged);
  const ops = [];
  for (const [docId, body] of want) if (cloud.docs.get(docId) !== canon(body)) ops.push({ docId, body });
  for (const docId of cloud.docs.keys()) if (!want.has(docId)) ops.push({ docId, body: null });
  if (!ops.length) {
    sync.syncedSeq = startSeq;
    if (!sync.lastAt) sync.lastAt = Date.now();
    setSyncStatus('ok', '');
    return;
  }
  cloud.writing = true;
  setSyncStatus('syncing', 'Saving…');
  try {
    const queue = ops.slice();
    const worker = async () => {
      while (queue.length) {
        const op = queue.shift();
        for (let attempt = 0; ; attempt++) {
          try {
            const ref = cloud.ref.doc(op.docId);
            if (op.body) await ref.set(op.body); else await ref.delete();
            break;
          } catch (e) {
            const code = e && e.code;
            if ((code === 'unavailable' || code === 'resource_exhausted') && attempt < 4) { await new Promise((r) => setTimeout(r, 800 * (attempt + 1) + Math.random() * 400)); continue; }
            throw e;
          }
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    sync.syncedSeq = startSeq;
    sync.lastAt = Date.now();
    setSyncStatus('ok', '');
  } catch (e) {
    const code = e && e.code;
    const msg = code === 'quota_exceeded' ? 'Your Claude storage for this page is full. Delete old notes or completed tasks to free space.'
      : code === 'invalid_argument' ? 'Something couldn\u2019t be saved to your Claude account (it may be too large).'
      : 'Couldn\u2019t save to your Claude account. Will retry.';
    setSyncStatus('error', msg);
    clearTimeout(cloud.retry);
    if (code !== 'quota_exceeded' && code !== 'invalid_argument') cloud.retry = setTimeout(cloudReconcile, 20000);
  } finally {
    cloud.writing = false;
    if (cloud.again || sync.seq !== startSeq) { cloud.again = false; setTimeout(cloudReconcile, 300); }
  }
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
  const due = scoped(state.tasks).filter((t) => !t.done && t.due && t.due <= today).length;
  $('#badge-today').textContent = due || '';
  const inbox = state.notes.filter((n) => n.type === 'inbox').length;
  $('#badge-brain').textContent = inbox || '';
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  $('#tile-brain').textContent = inbox ? `${inbox} in inbox` : plural(state.notes.length, 'note');
  const playing = state.watch.filter((w) => w.status === 'doing').length;
  $('#tile-ent').textContent = playing ? `${playing} in progress` : plural(state.watch.filter((w) => w.status === 'want').length, 'on the list', 'on the list');
  $('#tile-music').textContent = plural(state.music.length, 'saved', 'saved');
  $('#tile-yt').textContent = plural(state.channels.length, 'channel');
  const upcoming = scoped(state.tasks).filter((t) => !t.done && t.due && t.due >= today && t.due <= dateKey(addDays(new Date(), 7))).length;
  $('#tile-cal').textContent = `${upcoming} due this week`;
  $('#tile-research').textContent = plural(state.resources.length, 'resource');
}

function renderAll() {
  renderHeader();
  if (typeof renderHomeschool === 'function') renderHomeschool(); // homeschool.js
  if (typeof renderLibrary === 'function') renderLibrary(); // library.js
  if (typeof renderKid === 'function') renderKid();
  renderScope();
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
  renderTopics();
  renderResources();
  renderReminders();
  renderAlerts();
  renderBadges();
  if (typeof window.renderEq === 'function') window.renderEq(); // music player (music.js)
  if (typeof window.renderProjects === 'function') window.renderProjects(); // projects.js
  if (typeof window.renderMindMap === 'function') window.renderMindMap(); // mindmap.js
  if (typeof renderWeek === 'function') renderWeek(); // motion.js: Your week
  if (typeof renderItLab === 'function') renderItLab(); // itlab.js
  if (typeof renderInsights === 'function') renderInsights(); // insights.js
  if (typeof renderPlanStatus === 'function') renderPlanStatus(); // plan.js: late / over-planned line
  if (typeof renderJournal === 'function') renderJournal(); // journal.js
}

/* ---------------- Work / Personal / All switch ---------------- */
function renderScope() {
  document.documentElement.dataset.scope = scope;
  const box = $('#scope-seg');
  if (!box) return;
  $$('button', box).forEach((b) => {
    const on = b.dataset.scope === scope;
    b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
  });
}
function setScope(v) {
  if (!(v in SCOPES) || v === scope) return;
  scope = v;
  try { localStorage.setItem(SCOPE_KEY, v); } catch { /* storage blocked: kept for this visit */ }
  if (typeof PV !== 'undefined' && PV.area && !inScope({ area: PV.area })) PV.area = '';
  if (taskArea && !inScope({ area: taskArea })) taskArea = '';
  renderAll();
  toast(v === 'all' ? 'Showing work and personal' : `Showing ${SCOPES[v].toLowerCase()} only`);
}

/* ---------------- Confirm (in-page; browser pop-ups are blocked inside Claude) ---------------- */
function askConfirm(message, okLabel = 'OK') {
  const dlg = $('#confirm-dialog');
  $('#confirm-msg').textContent = message;
  $('#confirm-ok').textContent = okLabel;
  return new Promise((resolve) => {
    const done = () => { dlg.removeEventListener('close', done); resolve(dlg.returnValue === 'ok'); };
    dlg.returnValue = '';
    dlg.addEventListener('close', done);
    dlg.showModal();
    $('#confirm-cancel').focus();
  });
}

/* ---------------- Backup ---------------- */
async function exportBackup() {
  const filename = `second-brain-backup-${dateKey()}.json`;
  const json = JSON.stringify(state, null, 2);
  if (IN_CLAUDE) {
    const downloads = await window.claude.use('downloads');
    if (!downloads) { toast('Downloads aren\u2019t available here'); return; }
    try { await downloads.save({ filename, data: json }); toast('Backup saved'); }
    catch { toast('Backup not saved'); }
    return;
  }
  const blob = new Blob([json], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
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
    if (!(await askConfirm('Replace everything on this dashboard with the backup? This cannot be undone.', 'Replace'))) return;
    state = normalize(data);
    rollover();
    save();
    applyTheme();
    timerSetMode('work');
    renderAll();
    toast('Backup restored');
  } catch {
    toast("That file isn't a Chadwick Core 2 OS backup");
  }
}

/* ---------------- Wire up events ---------------- */
// Today tiles: pick a column count so every row is as full as possible
// (7 tiles -> one row of 7; 11 tiles -> 6 + 5, never 10 + 1). CSS sizes the tiles from --hub-cols.
function balanceHub(hub) {
  const tiles = [...hub.children].filter((t) => t.offsetParent !== null);
  const cs = getComputedStyle(hub);
  if (cs.flexWrap !== 'wrap' || !tiles.length) { hub.style.removeProperty('--hub-cols'); return; }
  const min = parseFloat(cs.getPropertyValue('--tile-min')) || 140;
  const gap = parseFloat(cs.columnGap) || 0;
  const maxCols = Math.max(1, Math.floor((hub.clientWidth + gap) / (min + gap)));
  const rows = Math.ceil(tiles.length / maxCols);
  hub.style.setProperty('--hub-cols', String(Math.ceil(tiles.length / rows)));
}
function initHubBalance() {
  const hub = $('.hub'); if (!hub) return;
  const run = () => balanceHub(hub);
  if ('ResizeObserver' in window) new ResizeObserver(run).observe(hub);
  new MutationObserver(run).observe(hub, { childList: true });
  run();
}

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
    const kind = $('#capture-kind').value;
    // Extras first (flow.js): "!high #work 30m every Monday +Garage waiting on Sam"
    const x = kind !== 'note' && typeof parseExtras === 'function' ? parseExtras(text) : null;
    const ex = x ? x.ex : {};
    const body = x ? x.rest : text;
    const p = kind === 'auto' || kind === 'appt' || (x && x.any) ? parseQuick(body) : null;
    const label = p && p.kind !== 'note' ? p.label : body.charAt(0).toUpperCase() + body.slice(1);
    const dayOf = (q) => (q && q.kind === 'event' ? q.date : q && q.kind === 'task' ? q.due : '');
    const ak = p && p.kind !== 'note' ? (kind === 'appt' ? apptKind(p.label) || 'routine' : p.kind === 'event' ? apptKind(p.label) : '') : (kind === 'appt' ? apptKind(text) || 'routine' : '');
    const taskish = ex.priority || ex.est || ex.repeat || ex.wait || ex.for || kind === 'task';
    if (ex.for && !ex.area && ex.for.some((v) => v !== 'me')) ex.area = 'family'; // someone else's: a family item
    if (ex.proj && typeof addQuickStep === 'function') {
      addQuickStep(ex.proj, label, dayOf(p), ex);
    } else if (ak) {
      const due = dayOf(p);
      const t = newTask({ text: label, due, time: p ? p.time || '' : '', remind: due ? 60 : -1, area: ex.area, est: ex.est, priority: ex.priority, repeat: ex.repeat, for: ex.for,
        appt: { type: ak, prep: ak === 'medical' ? APPT_MED_PREP.map((y) => ({ t: y })) : [] } });
      if (ex.wait && typeof applyQuickFlag === 'function') applyQuickFlag(t, ex.wait);
      state.tasks.push(t);
      const clash = apptClashes(t);
      toast((due ? `Appointment added for ${quickDayLabel(due)}${t.time ? ' at ' + formatTime(t.time) : ''}` : 'Appointment added. Open it to set the date') + (clash.length ? `. Heads up: it overlaps ${clash[0]}` : ''));
    } else if (p && p.kind === 'event' && !taskish) {
      const area = ex.area || scopeArea();
      state.schedule.push({ id: uid(), date: p.date, time: p.time, label: p.label, ...(area ? { area } : {}) });
      toast(`Added to ${quickDayLabel(p.date)} at ${formatTime(p.time)}`);
    } else if ((p && p.kind !== 'note') || taskish || (x && x.any)) {
      const due = dayOf(p);
      const t = newTask({ text: label, due, time: p ? p.time || '' : '', area: ex.area, est: ex.est, priority: ex.priority, repeat: ex.repeat, for: ex.for });
      if (ex.wait && typeof applyQuickFlag === 'function') applyQuickFlag(t, ex.wait);
      state.tasks.push(t);
      toast((t.due ? `Task added for ${quickDayLabel(t.due)}` : 'Task added') + (t.flag ? ` · ${FLAG_KINDS[t.flag.k][1].toLowerCase()}${t.flag.who ? ' ' + t.flag.who : ''}` : ''));
    } else {
      const now = Date.now();
      state.notes.push({ id: uid(), title: text.slice(0, 140), body: text.length > 140 ? text : '', tags: [], type: 'inbox', pinned: false, createdAt: now, updatedAt: now });
      toast('Captured to Inbox');
    }
    input.value = '';
    if (typeof qeReset === 'function') qeReset();
    renderCaptureHint();
    commit();
  });
  $('#capture-input').addEventListener('input', renderCaptureHint);
  $('#capture-kind').addEventListener('change', renderCaptureHint);

  // Greeting name: click to add or change it (synced with your other settings)
  $('#name-btn').addEventListener('click', () => {
    const btn = $('#name-btn');
    const inp = h('input', { class: 'name-input', maxlength: '30', value: state.settings.name || '', placeholder: 'Your name', 'aria-label': 'Your name' });
    let done = false;
    const finish = (keep) => {
      if (done) return; done = true;
      if (keep) { state.settings.name = inp.value.trim().slice(0, 30) || GREET_NAME; save(); }
      inp.replaceWith(btn); renderHeader(); btn.focus();
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', () => finish(true));
    btn.replaceWith(inp); inp.focus(); inp.select();
  });

  // Your day: lanes depend on the strip's width, so redraw when it changes
  let dlW = 0;
  new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w && Math.abs(w - dlW) > 24) { dlW = w; renderDayline(); } }).observe($('#dl-track'));
  // Your day: click the strip to add a block at that time
  $('#dl-track').addEventListener('click', (e) => {
    if (e.target.closest('.dl-item')) return;
    const r = e.currentTarget.getBoundingClientRect();
    const padL = parseFloat(getComputedStyle(e.currentTarget).paddingLeft) || 0;
    const [from, to] = dlRange;
    const x = Math.max(0, Math.min(1, (e.clientX - r.left - padL) / (r.width - 2 * padL)));
    const m = from * 60 + Math.round(x * (to - from) * 4) * 15;
    openDaylineForm(fromMin(Math.max(0, Math.min(23 * 60 + 45, m))));
  });
  $('#dl-add').addEventListener('click', () => {
    const d = new Date(); const m = Math.ceil((d.getHours() * 60 + d.getMinutes()) / 15) * 15;
    openDaylineForm(fromMin(Math.min(23 * 60 + 45, m)));
  });
  $('#dl-cancel').addEventListener('click', () => { $('#dl-form').reset(); $('#dl-form').hidden = true; });
  $('#dl-form').addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#dl-cancel').click(); });
  $('#dl-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const time = $('#dl-time').value, label = $('#dl-label').value.trim();
    if (!TIME_RE.test(time) || !label) return;
    state.schedule.push({ id: uid(), date: dateKey(), time, label: label.slice(0, 120), ...(scopeArea() ? { area: scopeArea() } : {}) });
    e.target.reset(); e.target.hidden = true;
    toast(`Added at ${formatTime(time)}`);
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
    state.tasks.push(newTask({
      text, due: $('#task-due').value, time: $('#task-time').value,
      priority: $('#task-priority').value, remind: Number($('#task-remind').value), repeat: $('#task-repeat').value,
      area: $('#task-area').value || taskArea, est: Number($('#task-est').value) || 0,
    }));
    e.target.reset();
    $('#task-remind').value = '0';
    $('#task-repeat').value = '';
    $('#task-est').value = '0';
    commit();
  });
  $$('#task-filters button').forEach((b) => b.addEventListener('click', () => { taskFilter = b.dataset.filter; renderTasks(); }));
  $('#task-area').replaceChildren(...areaOptions('No area'));
  $('#task-est').replaceChildren(...estOptions());
  $('#te-est').replaceChildren(...estOptions());
  $('#te-area').replaceChildren(...areaOptions('No area'));
  $('#task-area-filter').replaceChildren(...areaOptions('All areas'));
  const scopeSeg = $('#scope-seg');
  scopeSeg.addEventListener('click', (e) => { const b = e.target.closest('button[data-scope]'); if (b) setScope(b.dataset.scope); });
  scopeSeg.addEventListener('keydown', (e) => {
    const keys = Object.keys(SCOPES), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    setScope(keys[(keys.indexOf(scope) + step + keys.length) % keys.length]);
    scopeSeg.querySelector(`[data-scope="${scope}"]`).focus();
  });
  $('#task-area-filter').addEventListener('change', (e) => { taskArea = AREA_KEYS.includes(e.target.value) ? e.target.value : ''; renderTasks(); });
  $('#clear-done').addEventListener('click', () => {
    const n = state.tasks.filter((t) => t.done).length;
    if (n) askConfirm(`Remove ${n} completed task${n > 1 ? 's' : ''}?`, 'Remove').then((ok) => { if (ok) { state.tasks = state.tasks.filter((t) => !t.done); commit(); } });
  });

  // Schedule
  $('#block-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const time = $('#block-time').value;
    const label = $('#block-label').value.trim();
    if (!/^\d{2}:\d{2}$/.test(time) || !label) return;
    state.schedule.push({ id: uid(), date: dateKey(), time, label: label.slice(0, 120), ...(scopeArea() ? { area: scopeArea() } : {}) });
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
  $('#note-delete').addEventListener('click', async () => {
    if (!editingNoteId || !(await askConfirm('Delete this note?', 'Delete'))) return;
    const id = editingNoteId;
    $('#note-dialog').close();
    withUndo('Note deleted', ['notes'], () => { state.notes = state.notes.filter((n) => n.id !== id); });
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

  initYouTubeExtras();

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
    state.tasks.push(newTask({
      text, due: calSelected, time: $('#cal-task-time').value,
      priority: $('#cal-task-priority').value, remind: Number($('#cal-task-remind').value), repeat: $('#cal-task-repeat').value,
    }));
    $('#cal-task-text').value = '';
    $('#cal-task-time').value = '';
    $('#cal-task-repeat').value = '';
    commit();
  });
  $('#cal-block-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const time = $('#cal-block-time').value;
    const label = $('#cal-block-label').value.trim();
    if (!/^\d{2}:\d{2}$/.test(time) || !label) return;
    state.schedule.push({ id: uid(), date: calSelected, time, label: label.slice(0, 120), ...(scopeArea() ? { area: scopeArea() } : {}) });
    e.target.reset();
    commit();
  });

  // Reminders
  $$('.repeat-select').forEach((sel) => sel.replaceChildren(...REPEAT_OPTIONS.map(([v, label]) => h('option', { value: v }, label))));
  $('#te-skip').addEventListener('click', () => {
    const t = state.tasks.find((x) => x.id === editingTaskId);
    if (!t) return;
    $('#task-dialog').close();
    skipOccurrence(t);
  });
  $$('.remind-select').forEach((sel) => sel.replaceChildren(...REMIND_OPTIONS.map(([v, label]) => h('option', { value: String(v) }, label))));
  $('#task-remind').value = '0';
  $('#cal-task-remind').value = '0';
  $('#notif-enable').addEventListener('click', async () => {
    if (window.deskNotify && window.deskNotify.state !== 'unavailable') {
      const st = await window.deskNotify.request();
      if (st === 'granted') { toast('Desktop alerts are on 🔔'); window.deskNotify.show('Chadwick Core 2 OS\nReminders will appear like this.'); }
      else toast('Desktop alerts not allowed. In-page reminders still work.');
      renderReminders();
      return;
    }
    try {
      const result = await Notification.requestPermission();
      if (result !== 'granted') toast('Desktop alerts not allowed. In-page reminders still work.');
      else { toast('Desktop alerts are on 🔔'); showNotification('Chadwick Core 2 OS', { body: 'Reminders will appear like this.', tag: 'secondbrain-test' }); }
    } catch { toast('This browser can\u2019t show desktop alerts here. In-page reminders still work.'); }
    renderReminders();
  });
  $('#remind-sound').addEventListener('change', (e) => { state.settings.remindSound = e.target.checked; save(); if (e.target.checked) chime(); });
  $('#remind-default').addEventListener('change', (e) => {
    if (!TIME_RE.test(e.target.value)) return;
    state.settings.remindTime = e.target.value;
    state.tasks.filter((t) => !t.time).forEach((t) => armReminder(t));
    commit();
  });
  wireApptEditor();
  $('#task-edit-form').addEventListener('submit', (e) => { e.preventDefault(); saveTaskFromDialog(); });
  $('#task-edit-form').addEventListener('input', updateTaskHint);
  $('#task-edit-form').addEventListener('change', updateTaskHint);
  $('#te-cancel').addEventListener('click', () => $('#task-dialog').close());
  $('#te-delete').addEventListener('click', async () => {
    if (!(await askConfirm('Delete this task?', 'Delete'))) return;
    const id = editingTaskId;
    $('#task-dialog').close();
    withUndo('Task deleted', ['tasks'], () => { state.tasks = state.tasks.filter((t) => t.id !== id); });
  });
  setInterval(checkReminders, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(); });

  // Sync
  $('#sync-btn').addEventListener('click', openSyncDialog);
  $('#sync-form').addEventListener('submit', (e) => { e.preventDefault(); connectSync(); });
  $('#sync-close').addEventListener('click', () => $('#sync-dialog').close());
  $('#sync-now').addEventListener('click', () => { syncNow(); });
  $('#sync-disconnect').addEventListener('click', disconnectSync);
  $('#sync-show').addEventListener('change', (e) => { const t = e.target.checked ? 'text' : 'password'; $('#sync-token').type = t; $('#sync-pass').type = t; });
  setInterval(() => { if (!document.hidden) syncNow(); else renderSyncStatus(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  window.addEventListener('online', () => syncNow());
  window.addEventListener('offline', () => { if (sync.cfg || IN_CLAUDE) setSyncStatus('offline', 'Offline. Changes will sync when you\u2019re back online.'); });

  // Research
  renderResearchStatic();
  $('#research-q').addEventListener('input', updateSourceLinks);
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
  $('#theme-toggle').addEventListener('click', openThemePicker);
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
      try { state = normalize(JSON.parse(e.newValue)); snap = takeSnapshot(); applyTheme(); renderAll(); } catch { /* ignore */ }
    }
  });

  window.addEventListener('hashchange', showView);

  // Refresh clock, "Now" marker and daily rollover every 30s
  setInterval(() => { if (rollover()) renderAll(); else { renderHeader(); renderSchedule(); } }, 15000);

  rollover();
  if (!storage.ok) $('#storage-warning').hidden = false;
  else save();
  migrateDefaultSkin();
  applyTheme();
  timerSetMode('work');
  showView();
  renderAll();
  checkReminders();
  registerServiceWorker();
  renderSyncStatus();
  if (IN_CLAUDE) startCloud(); else syncNow();
}

init();
initHubBalance();
