/* Journal: jot down thoughts as a private stream of entries, newest first.
   Each entry can carry a mood and an energy tap (1–5) and #tags; an optional prompt helps when
   the page is blank. A trend of mood and energy, "On this day" and tag filters sit alongside.
   Entries sync and are encrypted like the rest of your data. The unsaved draft stays on this
   device only. Uses app.js helpers (h, $, $$, state, commit, toast, uid, dateKey, parseDateKey,
   addDays, withUndo) and sv() from mindmap.js for the chart. */
'use strict';

const JR_MOODS = [['😞', 'Rough'], ['🙁', 'Low'], ['😐', 'Okay'], ['🙂', 'Good'], ['😄', 'Great']];
const JR_ENERGY = ['Drained', 'Tired', 'Steady', 'Lively', 'Charged'];
const JR_PROMPTS = [
  'What\u2019s on your mind right now?', 'What went well today?', 'What\u2019s one thing you\u2019re grateful for?',
  'What drained you today, and what gave you energy?', 'What are you looking forward to?', 'What\u2019s worrying you, and what\u2019s one small step for it?',
  'What did you learn today?', 'Who made your day better?', 'What would make tomorrow a good day?',
  'What are you proud of this week?', 'What\u2019s something you keep putting off? Why?', 'Describe today in three words.',
  'What do you need more of right now?', 'What surprised you today?', 'If today had a title, what would it be?',
  'What\u2019s a decision you\u2019re weighing?', 'What made you laugh recently?', 'What would you tell yourself a year ago?',
];
const JR_TAG_RE = /#([\p{L}\p{N}_-]{2,30})/gu;
const JR_DRAFT = 'secondbrain.journalDraft';
const JR = { q: '', tag: '', mood: 0, energy: 0, prompt: 0, promptsOff: false, editId: null, limit: 30, fresh: null, focusId: null, animTrend: true };
try {
  JR.promptsOff = localStorage.getItem('secondbrain.journalPrompts') === 'off';
  JR.prompt = Math.floor(Math.random() * JR_PROMPTS.length);
} catch { /* defaults */ }

const jrDayKey = (ms) => dateKey(new Date(ms));
const jrTags = (text) => [...new Set([...String(text).matchAll(JR_TAG_RE)].map((m) => m[1].toLowerCase()))];
const jrTime = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
function jrDayLabel(k) {
  const today = dateKey();
  if (k === today) return 'Today';
  if (k === dateKey(addDays(new Date(), -1))) return 'Yesterday';
  const d = parseDateKey(k);
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}

/* ---------- Mood and energy pickers ---------- */
function jrPicker(box, kind, value, onPick) {
  const labels = kind === 'mood' ? JR_MOODS.map((m) => m[1]) : JR_ENERGY;
  box.replaceChildren(h('span', { class: 'jr-pick-l' }, kind === 'mood' ? 'Mood' : 'Energy'), ...labels.map((label, i) => {
    const v = i + 1;
    return h('button', { type: 'button', role: 'radio', class: 'jr-opt ' + kind + (value === v ? ' on' : ''), 'aria-checked': String(value === v), 'aria-label': label, title: label,
      onclick: () => onPick(value === v ? 0 : v) },
    kind === 'mood' ? JR_MOODS[i][0] : h('span', { class: 'jr-bars lv' + v, 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('i')));
  }));
}
function jrChips(e) {
  return [
    e.mood ? h('span', { class: 'jr-chip mood m' + e.mood, title: 'Mood' }, JR_MOODS[e.mood - 1][0] + ' ' + JR_MOODS[e.mood - 1][1]) : null,
    e.energy ? h('span', { class: 'jr-chip energy', title: 'Energy' }, h('span', { class: 'jr-bars lv' + e.energy, 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('i')), ' ' + JR_ENERGY[e.energy - 1]) : null,
  ];
}

/* ---------- Composer ---------- */
function jrRenderCompose() {
  jrPicker($('#jr-mood'), 'mood', JR.mood, (v) => { JR.mood = v; jrSaveDraft(); jrRenderCompose(); });
  jrPicker($('#jr-energy'), 'energy', JR.energy, (v) => { JR.energy = v; jrSaveDraft(); jrRenderCompose(); });
  $('#jr-prompt').textContent = JR_PROMPTS[JR.prompt % JR_PROMPTS.length];
  $('.jr-prompt-row').classList.toggle('off', JR.promptsOff);
  $('#jr-prompt-off').textContent = JR.promptsOff ? 'Show prompts' : 'Hide prompts';
  $('#jr-prompt-off').setAttribute('aria-pressed', String(JR.promptsOff));
  $('#jr-when').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}
function jrSaveDraft() {
  try {
    const text = $('#jr-text').value;
    if (text.trim() || JR.mood || JR.energy) localStorage.setItem(JR_DRAFT, JSON.stringify({ text, mood: JR.mood, energy: JR.energy }));
    else localStorage.removeItem(JR_DRAFT);
  } catch { /* storage full: the draft just isn't kept */ }
}
function jrSave() {
  const ta = $('#jr-text');
  const text = ta.value.trim();
  if (!text) { toast('Write something first'); ta.focus(); return; }
  const usedPrompt = !JR.promptsOff && ta.value.trim() ? JR_PROMPTS[JR.prompt % JR_PROMPTS.length] : '';
  const e = { id: uid(), at: Date.now(), text: text.slice(0, 20000), prompt: ta.dataset.prompted === '1' ? usedPrompt : '', mood: JR.mood, energy: JR.energy, createdAt: Date.now(), updatedAt: 0 };
  state.journal.push(e);
  ta.value = ''; delete ta.dataset.prompted;
  JR.mood = 0; JR.energy = 0; JR.fresh = e.id; JR.animTrend = true;
  JR.prompt = (JR.prompt + 1) % JR_PROMPTS.length;
  try { localStorage.removeItem(JR_DRAFT); } catch { /* fine */ }
  commit();
  toast('Saved to your journal ✓');
}

/* ---------- One entry ---------- */
function jrBody(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(JR_TAG_RE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tag = m[1].toLowerCase();
    out.push(h('button', { type: 'button', class: 'jr-tag', onclick: () => { JR.tag = JR.tag === tag ? '' : tag; JR.limit = 30; renderJournal(); } }, '#' + m[1]));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return h('div', { class: 'jr-text' }, ...out);
}
function jrEntry(e) {
  if (JR.editId === e.id) {
    let mood = e.mood, energy = e.energy;
    const ta = h('textarea', { class: 'jr-edit', rows: '5', maxlength: '20000', 'aria-label': 'Edit entry' });
    ta.value = e.text;
    const mBox = h('div', { class: 'jr-pick', role: 'radiogroup', 'aria-label': 'Mood' });
    const eBox = h('div', { class: 'jr-pick', role: 'radiogroup', 'aria-label': 'Energy' });
    const pm = () => jrPicker(mBox, 'mood', mood, (v) => { mood = v; pm(); });
    const pe = () => jrPicker(eBox, 'energy', energy, (v) => { energy = v; pe(); });
    pm(); pe();
    const save = () => {
      const text = ta.value.trim();
      if (!text) { toast('An entry needs some text. Delete it instead?'); return; }
      const x = state.journal.find((y) => y.id === e.id);
      if (x) { x.text = text.slice(0, 20000); x.mood = mood; x.energy = energy; }
      JR.editId = null; JR.animTrend = true;
      commit();
      toast('Entry updated');
    };
    ta.addEventListener('keydown', (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); save(); } if (ev.key === 'Escape') { JR.editId = null; renderJournal(); } });
    requestAnimationFrame(() => ta.focus());
    return h('li', { class: 'jr-entry editing', 'data-id': e.id },
      h('div', { class: 'jr-e-head' }, h('time', { class: 'jr-time' }, jrTime(e.at)), h('span', { class: 'muted small' }, 'Editing')),
      ta, h('div', { class: 'jr-meta' }, mBox, eBox, h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'ghost', onclick: () => { JR.editId = null; renderJournal(); } }, 'Cancel'),
        h('button', { type: 'button', class: 'primary', onclick: save }, 'Save')));
  }
  return h('li', { class: 'jr-entry' + (JR.focusId === e.id ? ' focus' : ''), 'data-id': e.id },
    h('div', { class: 'jr-e-head' },
      h('time', { class: 'jr-time', datetime: new Date(e.at).toISOString() }, jrTime(e.at)),
      ...jrChips(e), h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Edit entry', title: 'Edit', onclick: () => { JR.editId = e.id; renderJournal(); } }, '✎'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Delete entry', title: 'Delete',
        onclick: () => withUndo('Journal entry deleted', ['journal'], () => { state.journal = state.journal.filter((x) => x.id !== e.id); }) }, '✕')),
    e.prompt ? h('p', { class: 'jr-e-prompt' }, e.prompt) : null,
    jrBody(e.text));
}

/* ---------- Side cards ---------- */
function jrTrend() {
  const box = $('#jr-chart');
  const days = 30;
  const keys = Array.from({ length: days }, (_, i) => dateKey(addDays(new Date(), i - days + 1)));
  const by = new Map(keys.map((k) => [k, { m: [], e: [] }]));
  for (const e of state.journal) { const d = by.get(jrDayKey(e.at)); if (d) { if (e.mood) d.m.push(e.mood); if (e.energy) d.e.push(e.energy); } }
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const mood = keys.map((k) => avg(by.get(k).m)), energy = keys.map((k) => avg(by.get(k).e));
  const all = (arr) => arr.filter((v) => v != null);
  if (!all(mood).length && !all(energy).length) {
    box.replaceChildren(h('p', { class: 'muted small' }, 'Tap a mood or energy level when you write, and your last 30 days show up here.'));
    return;
  }
  const W = 300, H = 120, P = 10;
  const x = (i) => P + i * (W - 2 * P) / (days - 1), y = (v) => H - P - (v - 1) * (H - 2 * P) / 4;
  const path = (arr) => { let d = '', pen = false; arr.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1); pen = true; }); return d; };
  const svg = sv('svg', { class: 'jr-svg' + (JR.animTrend && !matchMedia('(prefers-reduced-motion: reduce)').matches ? ' draw' : ''), viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Mood and energy over the last 30 days' });
  for (let v = 1; v <= 5; v++) svg.append(sv('line', { class: 'jr-grid', x1: P, x2: W - P, y1: y(v), y2: y(v) }));
  svg.append(sv('path', { class: 'jr-line energy', d: path(energy), pathLength: 1 }), sv('path', { class: 'jr-line mood', d: path(mood), pathLength: 1 }));
  mood.forEach((v, i) => { if (v != null) svg.append(sv('circle', { class: 'jr-pt mood', cx: x(i), cy: y(v), r: 3 }, sv('title', {}, `${parseDateKey(keys[i]).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: mood ${v.toFixed(1)}`))); });
  energy.forEach((v, i) => { if (v != null) svg.append(sv('circle', { class: 'jr-pt energy', cx: x(i), cy: y(v), r: 2.4 })); });
  const f = (a) => (all(a).length ? (all(a).reduce((p, q) => p + q, 0) / all(a).length).toFixed(1) : '–');
  const am = all(mood).length ? Math.round(Number(f(mood))) : 0;
  box.replaceChildren(svg,
    h('div', { class: 'jr-legend small' },
      h('span', {}, h('i', { class: 'k mood' }), 'Mood ', h('b', {}, f(mood)), am ? ' ' + JR_MOODS[am - 1][0] : ''),
      h('span', {}, h('i', { class: 'k energy' }), 'Energy ', h('b', {}, f(energy)))),
    h('p', { class: 'muted small jr-trend-note' }, 'Average over the last 30 days, out of 5. Low days are normal; it\u2019s the pattern that helps.'));
  JR.animTrend = false;
}
function jrOnThisDay() {
  const now = new Date();
  const picks = [];
  const add = (d, label) => { const k = dateKey(d); const es = state.journal.filter((e) => jrDayKey(e.at) === k); if (es.length) picks.push({ label, k, e: es.sort((a, b) => a.at - b.at)[0], n: es.length }); };
  for (let y = 1; y <= 5; y++) add(new Date(now.getFullYear() - y, now.getMonth(), now.getDate()), y === 1 ? '1 year ago' : y + ' years ago');
  for (const m of [6, 3, 1]) { const d = new Date(now.getFullYear(), now.getMonth() - m, now.getDate()); if (d.getDate() === now.getDate()) add(d, m === 1 ? '1 month ago' : m + ' months ago'); }
  add(addDays(now, -7), 'A week ago');
  const box = $('#jr-otd');
  if (!picks.length) { box.replaceChildren(h('p', { class: 'muted small' }, 'Entries from a week, a month or a year ago today will show up here.')); return; }
  box.replaceChildren(h('ul', { class: 'jr-otd' }, ...picks.slice(0, 3).map((p) => h('li', {},
    h('button', { type: 'button', class: 'jr-otd-btn', onclick: () => journalFocus(p.e.id) },
      h('span', { class: 'jr-otd-when' }, p.label, p.e.mood ? ' · ' + JR_MOODS[p.e.mood - 1][0] : ''),
      h('span', { class: 'jr-otd-text' }, p.e.text.replace(/\s+/g, ' ').slice(0, 120) + (p.e.text.length > 120 ? '…' : '')),
      p.n > 1 ? h('small', { class: 'muted' }, `+${p.n - 1} more that day`) : null)))));
}
function jrTagCloud() {
  const counts = new Map();
  for (const e of state.journal) for (const t of jrTags(e.text)) counts.set(t, (counts.get(t) || 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 24);
  $('#jr-tags').replaceChildren(...(top.length ? top.map(([t, n]) => h('button', { type: 'button', class: JR.tag === t ? 'active' : '', 'aria-pressed': String(JR.tag === t),
    onclick: () => { JR.tag = JR.tag === t ? '' : t; JR.limit = 30; renderJournal(); } }, '#' + t, ' ', h('span', { class: 'count' }, String(n))))
    : [h('p', { class: 'muted small' }, 'Write #work, #family or any #word in an entry to tag it.')]));
}

/* ---------- Stream ---------- */
function jrVisible() {
  const words = JR.q.toLowerCase().split(/\s+/).filter(Boolean);
  return [...state.journal].sort((a, b) => b.at - a.at).filter((e) => {
    const t = e.text.toLowerCase();
    return (!JR.tag || jrTags(e.text).includes(JR.tag)) && words.every((w) => t.includes(w));
  });
}
function renderJournal() {
  const view = $('#view-journal');
  if (!view) return;
  jrRenderCompose();
  jrTrend(); jrOnThisDay(); jrTagCloud();
  const list = jrVisible();
  const filter = $('#jr-filter');
  filter.hidden = !JR.tag && !JR.q.trim();
  filter.replaceChildren(h('span', {}, `${list.length} entr${list.length === 1 ? 'y' : 'ies'}`, JR.tag ? ' tagged ' : '', JR.tag ? h('b', {}, '#' + JR.tag) : null, JR.q.trim() ? ` matching “${JR.q.trim()}”` : ''),
    h('button', { type: 'button', class: 'link', onclick: () => { JR.tag = ''; JR.q = ''; $('#jr-search').value = ''; renderJournal(); } }, 'Show all'));
  const stream = $('#jr-stream');
  if (!state.journal.length) {
    stream.replaceChildren(h('div', { class: 'jr-empty' }, h('p', {}, 'Your journal is empty.'), h('p', { class: 'muted small' }, 'A line or two is plenty. Writing things down tends to quiet the mind.')));
    return;
  }
  if (!list.length) { stream.replaceChildren(h('p', { class: 'muted jr-empty' }, 'Nothing matches.')); return; }
  const shown = list.slice(0, JR.limit);
  const groups = [];
  for (const e of shown) { const k = jrDayKey(e.at); if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, items: [] }); groups[groups.length - 1].items.push(e); }
  stream.replaceChildren(...[...groups.map((g) => h('section', { class: 'jr-day' },
    h('h3', { class: 'jr-day-h' }, jrDayLabel(g.k), h('span', { class: 'muted small' }, ` · ${g.items.length} entr${g.items.length === 1 ? 'y' : 'ies'}`)),
    h('ul', { class: 'jr-list' }, ...g.items.map(jrEntry)))),
  list.length > shown.length ? h('button', { type: 'button', class: 'ghost jr-more', onclick: () => { JR.limit += 30; renderJournal(); } }, `Show older entries (${list.length - shown.length} more)`) : null,
  ].filter(Boolean));
  if (JR.fresh) {
    const li = stream.querySelector(`.jr-entry[data-id="${CSS.escape(JR.fresh)}"]`);
    if (li && !matchMedia('(prefers-reduced-motion: reduce)').matches) li.animate([{ opacity: 0, transform: 'translateY(-14px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' });
    JR.fresh = null;
  }
  if (JR.focusId) {
    const li = stream.querySelector(`.jr-entry[data-id="${CSS.escape(JR.focusId)}"]`);
    if (li) li.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const id = JR.focusId;
    setTimeout(() => { if (JR.focusId === id) { JR.focusId = null; const x = $(`#jr-stream .jr-entry.focus`); if (x) x.classList.remove('focus'); } }, 2400);
  }
}
/* Open the journal at one entry (from search or "On this day"). */
function journalFocus(id) {
  const all = [...state.journal].sort((a, b) => b.at - a.at);
  const i = all.findIndex((e) => e.id === id);
  if (i < 0) return;
  JR.tag = ''; JR.q = ''; JR.editId = null;
  const s = $('#jr-search'); if (s) s.value = '';
  JR.limit = Math.max(JR.limit, i + 1);
  JR.focusId = id;
  if (location.hash !== '#journal') location.hash = '#journal';
  requestAnimationFrame(renderJournal);
}
window.renderJournal = renderJournal;
window.journalFocus = journalFocus;

function initJournal() {
  const ta = $('#jr-text');
  if (!ta) return;
  try {
    const d = JSON.parse(localStorage.getItem(JR_DRAFT) || 'null');
    if (d && typeof d === 'object') { ta.value = String(d.text || '').slice(0, 20000); JR.mood = Math.min(5, Math.max(0, d.mood | 0)); JR.energy = Math.min(5, Math.max(0, d.energy | 0)); }
  } catch { /* no draft */ }
  let t;
  ta.addEventListener('input', () => { if (!JR.promptsOff) ta.dataset.prompted = '1'; clearTimeout(t); t = setTimeout(jrSaveDraft, 400); });
  ta.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); jrSave(); } });
  $('#jr-save').addEventListener('click', jrSave);
  $('#jr-prompt-next').addEventListener('click', () => { JR.prompt = (JR.prompt + 1) % JR_PROMPTS.length; jrRenderCompose(); });
  $('#jr-prompt-off').addEventListener('click', () => {
    JR.promptsOff = !JR.promptsOff;
    try { localStorage.setItem('secondbrain.journalPrompts', JR.promptsOff ? 'off' : 'on'); } catch { /* fine */ }
    jrRenderCompose();
  });
  $('#jr-search').addEventListener('input', (e) => { JR.q = e.target.value; JR.limit = 30; renderJournal(); });
  window.addEventListener('hashchange', () => { if (location.hash === '#journal') JR.animTrend = true; });
  renderJournal();
}
initJournal();
