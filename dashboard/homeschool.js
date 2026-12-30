/* Homeschool: students → subjects (days taught, minutes) → lessons. Lessons are spread over each
   subject's school days; "Missed a day?" slides the unfinished ones forward, Extend gives a lesson
   another day and Skip pulls the rest back, all with Undo. Records build themselves: a checked lesson
   marks the day present and adds its minutes, and there's a reading list, a progress meter against the
   targets you type in, a printable record and a CSV. A kid view shows one student's day as big cards.
   A downloaded schedule (CSV, .ics, PDF or pasted text) can be imported after checking every row.
   Research and decisions: docs/time-management-research.md, round 4. Not legal advice: the dashboard
   only counts against the numbers you enter.
   Uses app.js (h, $, $$, state, commit, save, toast, uid, dateKey, addDays, parseDateKey, withUndo,
   askConfirm, PERSON_COLORS, HS_MARKS, IN_CLAUDE), family.js (famById, colorPicker) and school.js
   (scCSVParse, scDate, scICS, scPDF). */
'use strict';

const HS = { stu: '', week: '', onSubmit: null, imp: null };
const HS_STU_KEY = 'secondbrain.hsStudent', KID_KEY = 'secondbrain.kidView'; // this device only
try { HS.stu = localStorage.getItem(HS_STU_KEY) || ''; } catch { /* first student */ }
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WD1 = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const hsAll = (t) => state.hs.filter((x) => x.t === t);
const hsGet = (id) => state.hs.find((x) => x.id === id) || null;
const students = () => hsAll('stu').sort((a, b) => a.createdAt - b.createdAt);
const subjectsOf = (stu) => hsAll('sub').filter((s) => s.stu === stu).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
const lessonsOf = (sub) => hsAll('les').filter((l) => l.sub === sub).sort((a, b) => a.n - b.n);
const pendingOf = (sub) => lessonsOf(sub).filter((l) => !l.done && !l.skip);
const subOf = (l) => hsGet(l.sub);
const stuOf = (l) => { const s = subOf(l); return s ? hsGet(s.stu) : null; };
const weekday = (k) => parseDateKey(k).getDay();
const nextDayKey = (k, n = 1) => dateKey(addDays(parseDateKey(k), n));
function curStudent() {
  const all = students();
  return all.find((s) => s.id === HS.stu) || all[0] || null;
}
function setStudent(id) { HS.stu = id; try { localStorage.setItem(HS_STU_KEY, id); } catch { /* this visit */ } }
const tint = (el, key) => { el.style.setProperty('--pc', PERSON_COLORS[key] || PERSON_COLORS.blue); return el; };

/* ---------------- Days and planning ---------------- */
function dayItem(stu, key) { return state.hs.find((x) => x.t === 'day' && x.stu === stu && x.date === key) || null; }
function noSchool(stu, key) { const d = dayItem(stu, key); return !!d && (d.mark === 'off' || d.mark === 'absent'); }
function schoolDay(sub, key) { return sub.days.includes(weekday(key)) && !noSchool(sub.stu, key) && (!sub.start || key >= sub.start); }
function nextSchool(sub, from, inclusive) {
  let k = inclusive ? from : nextDayKey(from);
  for (let i = 0; i < 800; i++, k = nextDayKey(k)) if (schoolDay(sub, k)) return k;
  return '';
}
function planList(sub, list, from) {
  let d = nextSchool(sub, from, true);
  for (const l of list) { l.date = d; d = d ? nextSchool(sub, d, false) : ''; }
}
const startKey = (sub) => (sub.start && sub.start > dateKey() ? sub.start : dateKey());
/* New lessons go after the last planned one (nothing already planned moves) */
function planNew(sub) {
  const pend = pendingOf(sub.id), dated = pend.filter((l) => l.date), undated = pend.filter((l) => !l.date);
  if (!undated.length) return;
  const last = dated.reduce((m, l) => (l.date > m ? l.date : m), '');
  planList(sub, undated, last ? nextSchool(sub, last, false) || last : startKey(sub));
}
function replan(sub, from) { planList(sub, pendingOf(sub.id), from); }
function behindOf(stu) { const t = dateKey(); return subjectsOf(stu).flatMap((s) => pendingOf(s.id).filter((l) => l.date && l.date < t)); }
function lessonsOn(stu, key) {
  const subs = subjectsOf(stu), ids = new Set(subs.map((s) => s.id));
  return hsAll('les').filter((l) => ids.has(l.sub) && l.date === key).sort((a, b) => subs.findIndex((s) => s.id === a.sub) - subs.findIndex((s) => s.id === b.sub) || a.n - b.n);
}
/* Attendance: what you set wins; otherwise a day with a finished lesson is a school day */
function dayMark(stu, key) {
  const d = dayItem(stu, key);
  if (d) return d.mark;
  return lessonsOn(stu, key).some((l) => l.done) ? 'present' : '';
}
const MARK_CYCLE = ['', 'present', 'half', 'absent', 'off'];
function cycleMark(stu, key) {
  const d = dayItem(stu, key);
  const cur = d ? d.mark : '';
  const next = MARK_CYCLE[(MARK_CYCLE.indexOf(cur) + 1) % MARK_CYCLE.length];
  if (d && !next) state.hs = state.hs.filter((x) => x !== d);
  else if (d) d.mark = next;
  else state.hs.push({ id: uid(), t: 'day', stu, date: key, mark: next, note: '', createdAt: Date.now() });
  commit();
  toast(next ? `${parseDateKey(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}: ${HS_MARKS[next][1]}` : 'Set automatically from finished lessons');
}

/* ---------------- Lesson actions (all undoable) ---------------- */
function checkLesson(l, done) {
  l.done = done;
  l.doneAt = done ? Date.now() : 0;
  if (done) { l.skip = false; if (!l.date || l.date > dateKey()) l.date = dateKey(); } // done early counts today
  commit();
  if (done) {
    const stu = stuOf(l);
    const left = stu ? lessonsOn(stu.id, dateKey()).filter((x) => !x.done && !x.skip).length : 0;
    toast(left ? `Done ✓ ${left} left today` : 'Done ✓ All of today\u2019s lessons are finished 🎉');
  }
}
function missedDay(stu, key) {
  withUndo(`Lessons moved past ${parseDateKey(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`, ['hs'], () => {
    const d = dayItem(stu, key);
    if (!d) state.hs.push({ id: uid(), t: 'day', stu, date: key, mark: 'absent', note: '', createdAt: Date.now() });
    else if (d.mark !== 'off') d.mark = 'absent';
    for (const sub of subjectsOf(stu)) {
      const pend = pendingOf(sub.id);
      const firstHit = pend.findIndex((l) => l.date && l.date <= key);
      if (firstHit < 0 && !pend.some((l) => l.date === key)) continue;
      replan(sub, nextDayKey(key) > dateKey() ? nextDayKey(key) : dateKey());
    }
  });
}
function catchUp(stu) {
  withUndo('Unfinished lessons moved forward from today', ['hs'], () => {
    const t = dateKey();
    for (const sub of subjectsOf(stu)) if (pendingOf(sub.id).some((l) => l.date && l.date < t)) replan(sub, t);
  });
}
function extendLesson(l) {
  const sub = subOf(l);
  withUndo(`“${l.title}” gets another day`, ['hs'], () => {
    const from = nextSchool(sub, l.date || dateKey(), false);
    planList(sub, pendingOf(sub.id).filter((x) => x.n >= l.n), from);
  });
}
function skipLesson(l) {
  const sub = subOf(l);
  withUndo(`Skipped “${l.title}”`, ['hs'], () => {
    const from = l.date || dateKey();
    l.skip = true; l.done = false;
    planList(sub, pendingOf(sub.id).filter((x) => x.n > l.n), from < dateKey() ? dateKey() : from);
  });
}
function addLessons(sub, lines) {
  let n = lessonsOf(sub.id).reduce((m, l) => Math.max(m, l.n), 0);
  const titles = lines.map((x) => x.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean).slice(0, 400);
  for (const t of titles) state.hs.push({ id: uid(), t: 'les', sub: sub.id, n: ++n, title: t.slice(0, 160), date: '', done: false, doneAt: 0, skip: false, mins: 0, note: '', score: '', createdAt: Date.now() });
  planNew(sub);
  return titles.length;
}

/* ---------------- The page ---------------- */
function renderHomeschool() {
  const root = $('#hs-root');
  if (!root) return;
  renderHsToday();
  if ($('#view-homeschool').hidden && root.childElementCount) return;
  const stu = curStudent();
  $('#hs-tools').replaceChildren(...(stu ? [
    students().length > 1 ? h('div', { class: 'seg hs-stu-seg', role: 'radiogroup', 'aria-label': 'Student' }, ...students().map((s) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(s.id === stu.id), class: s.id === stu.id ? 'active' : '', onclick: () => { setStudent(s.id); renderHomeschool(); } }, (s.emoji ? s.emoji + ' ' : '') + s.name))) : null,
    h('button', { type: 'button', class: 'ghost', onclick: () => openKid(stu.id) }, '🧒 Kid view'),
    h('button', { type: 'button', class: 'ghost', onclick: () => $('#hs-file').click() }, '⤒ Import schedule'),
    h('button', { type: 'button', class: 'ghost', onclick: () => openMissed(stu) }, 'Missed a day?'),
    h('button', { type: 'button', class: 'ghost', onclick: () => openStudent(stu) }, '⚙ ' + stu.name),
    h('button', { type: 'button', class: 'primary', onclick: () => openSubject(stu, null) }, '+ Subject'),
  ].filter(Boolean) : []));
  if (!stu) { root.replaceChildren(setupCard()); return; }
  const behind = behindOf(stu.id);
  root.replaceChildren(
    behind.length ? h('div', { class: 'offer-strip hs-behind', role: 'status' },
      h('span', { class: 'grow' }, `${behind.length} unfinished lesson${behind.length === 1 ? '' : 's'} from earlier days. Move ${behind.length === 1 ? 'it' : 'them'} forward, starting today?`),
      h('button', { type: 'button', class: 'primary', onclick: () => catchUp(stu.id) }, 'Move forward')) : '',
    h('div', { class: 'grid hs-grid' }, weekCard(stu), subjectsCard(stu), progressCard(stu), readingCard(stu)));
}
function setupCard() {
  const fam = state.family;
  const form = h('form', { class: 'hs-setup-form', autocomplete: 'off', onsubmit: (e) => {
    e.preventDefault();
    const name = $('#hs-new-name').value.trim();
    if (!name) return;
    const link = $('#hs-new-fam') ? $('#hs-new-fam').value : '';
    const fp = link && famById(link);
    const s = { id: uid(), t: 'stu', name: name.slice(0, 40), emoji: fp ? fp.emoji : '🧒', color: fp ? fp.color : 'pink', fam: link, goalDays: 180, goalHours: 0, from: '', to: '', createdAt: Date.now() };
    state.hs.push(s);
    setStudent(s.id);
    commit();
    toast(`${s.name} added. Next: add a subject or import her schedule`);
  } },
  h('label', { class: 'grow' }, 'Student\u2019s name', h('input', { id: 'hs-new-name', maxlength: '40', required: true, placeholder: 'Your daughter\u2019s name' })),
  fam.length ? h('label', {}, 'Same person as', h('select', { id: 'hs-new-fam', onchange: (e) => { const p = famById(e.target.value); if (p && !$('#hs-new-name').value) $('#hs-new-name').value = p.name; } },
    h('option', { value: '' }, '(not on the family list)'), ...fam.map((p) => h('option', { value: p.id }, (p.emoji ? p.emoji + ' ' : '') + p.name)))) : '',
  h('button', { class: 'primary', type: 'submit' }, 'Add student'));
  return h('article', { class: 'card span-12 hs-setup' },
    h('h3', {}, iconSvg('i-school2'), 'Set up homeschool'),
    h('p', { class: 'muted' }, 'Add your student, then add subjects (days taught, minutes per lesson, and the lesson list) or import a schedule you downloaded. Lessons spread over the school days on their own, and checking one off keeps her attendance and hours.'),
    form);
}
function iconSvg(id) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  s.setAttribute('class', 'ic ttl'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#' + id); s.append(u);
  return s;
}
function mondayOf(k) { const d = parseDateKey(k); return dateKey(addDays(d, -((d.getDay() + 6) % 7))); }
function weekCard(stu) {
  const subs = subjectsOf(stu.id);
  if (!HS.week) HS.week = mondayOf(dateKey());
  const usedDays = new Set(subs.flatMap((s) => s.days));
  const cols = [1, 2, 3, 4, 5, 6, 0].filter((d) => d >= 1 && d <= 5 || usedDays.has(d)).map((d) => nextDayKey(HS.week, (d + 6) % 7));
  const today = dateKey();
  const end = cols[cols.length - 1];
  const label = `${parseDateKey(HS.week).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${parseDateKey(end).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  const head = h('div', { class: 'hs-week-row hs-week-head' }, h('span', { class: 'hs-week-sub' }),
    ...cols.map((k) => {
      const m = dayMark(stu.id, k);
      return h('div', { class: 'hs-day-head' + (k === today ? ' today' : '') },
        h('span', { class: 'hs-dow' }, WD[weekday(k)] + ' ' + parseDateKey(k).getDate()),
        h('button', { type: 'button', class: 'hs-mark ' + (m || 'none'), title: 'Attendance: ' + (m ? HS_MARKS[m][1] : 'not set') + '. Click to change',
          'aria-label': `Attendance ${WD[weekday(k)]}: ${m ? HS_MARKS[m][1] : 'not set'}. Change`, onclick: () => cycleMark(stu.id, k) }, m ? HS_MARKS[m][0] : '·'));
    }));
  const rows = subs.map((sub) => tint(h('div', { class: 'hs-week-row' },
    h('button', { type: 'button', class: 'hs-week-sub', title: 'Edit ' + sub.name, onclick: () => openSubject(stu, sub) }, h('span', { class: 'person-dot', 'aria-hidden': 'true' }), sub.name),
    ...cols.map((k) => h('div', { class: 'hs-cell' + (k === today ? ' today' : '') + (noSchool(stu.id, k) ? ' off' : '') },
      ...lessonsOf(sub.id).filter((l) => l.date === k).map((l) => lessonChip(l))))), sub.color));
  return h('article', { class: 'card span-12 hs-week' },
    h('div', { class: 'card-head' }, h('h3', {}, iconSvg('i-calendar'), 'This week'),
      h('div', { class: 'row hs-week-nav' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous week', onclick: () => { HS.week = nextDayKey(HS.week, -7); renderHomeschool(); } }, '‹'),
        h('span', { class: 'hs-week-label' }, label),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Next week', onclick: () => { HS.week = nextDayKey(HS.week, 7); renderHomeschool(); } }, '›'),
        h('button', { type: 'button', class: 'ghost small', onclick: () => { HS.week = mondayOf(dateKey()); renderHomeschool(); } }, 'This week'))),
    subs.length ? weekGrid(cols.length, head, rows)
      : h('p', { class: 'muted' }, 'No subjects yet. Add one, or import a schedule you downloaded.'),
    h('p', { class: 'muted small hs-legend' }, 'Click a day\u2019s mark to set attendance: ✓ present, ½ half day, ✕ absent, 🌴 day off (lessons skip it). Days with a finished lesson count as present on their own.'));
}
function weekGrid(n, head, rows) {
  const g = h('div', { class: 'hs-week-grid', role: 'table', 'aria-label': 'Lessons this week' }, head, ...rows);
  g.style.setProperty('--cols', n);
  return g;
}
function lessonChip(l, big) {
  const sub = subOf(l);
  const el = h('div', { class: 'hs-les' + (l.done ? ' done' : '') + (l.skip ? ' skip' : '') + (big ? ' big' : '') },
    h('button', { type: 'button', class: 'hs-check', 'aria-pressed': String(l.done), 'aria-label': (l.done ? 'Not done: ' : 'Done: ') + l.title, disabled: l.skip, onclick: () => checkLesson(l, !l.done) }, l.done ? '✓' : ''),
    h('button', { type: 'button', class: 'hs-les-title', title: `${sub ? sub.name + ' · ' : ''}${l.title}${l.skip ? ' (skipped)' : ''}`, onclick: () => openLesson(l) },
      big && sub ? h('span', { class: 'hs-les-sub' }, sub.name) : '', l.title));
  return tint(el, sub ? sub.color : 'blue');
}
function subjectsCard(stu) {
  const subs = subjectsOf(stu.id);
  return h('article', { class: 'card span-6 hs-subjects' },
    h('div', { class: 'card-head' }, h('h3', {}, iconSvg('i-layers'), 'Subjects'), h('button', { type: 'button', class: 'ghost small', onclick: () => openSubject(stu, null) }, '+ Subject')),
    subs.length ? h('ul', { class: 'hs-sub-list' }, ...subs.map((sub) => {
      const all = lessonsOf(sub.id), done = all.filter((l) => l.done).length, skip = all.filter((l) => l.skip).length;
      const next = pendingOf(sub.id)[0];
      const bar = h('span', { class: 'hs-bar' }, h('span', {}));
      bar.style.setProperty('--f', all.length ? ((done + skip) / all.length).toFixed(3) : 0);
      return tint(h('li', {},
        h('button', { type: 'button', class: 'hs-sub-row', onclick: () => openSubject(stu, sub) },
          h('span', { class: 'person-dot', 'aria-hidden': 'true' }),
          h('span', { class: 'grow' }, h('strong', {}, sub.name), h('span', { class: 'muted small' }, ` ${sub.days.map((d) => WD1[d]).join('')} · ${sub.mins} min`),
            h('span', { class: 'hs-next muted small' }, next ? `Next: ${next.title}${next.date ? ' · ' + parseDateKey(next.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : ''}` : all.length ? 'All lessons finished 🎉' : 'No lessons yet')),
          h('span', { class: 'hs-count muted small' }, `${done}/${all.length}`)), bar), sub.color);
    })) : h('p', { class: 'muted' }, 'Add Math, Reading and the rest: the days each is taught, how long, and the lesson list. Paste a table of contents, one lesson per line.'));
}
function yearRange(stu) {
  const t = new Date(), y = t.getMonth() >= 6 ? t.getFullYear() : t.getFullYear() - 1;
  return { from: stu.from || `${y}-07-01`, to: stu.to || `${y + 1}-06-30` };
}
function tally(stu, from, to) {
  const subs = subjectsOf(stu.id), ids = new Set(subs.map((s) => s.id)), mins = Object.fromEntries(subs.map((s) => [s.id, s.mins]));
  const done = hsAll('les').filter((l) => ids.has(l.sub) && l.done && l.date >= from && l.date <= to);
  const keys = new Set(done.map((l) => l.date));
  hsAll('day').filter((d) => d.stu === stu.id && d.date >= from && d.date <= to).forEach((d) => keys.add(d.date));
  const marks = { present: 0, half: 0, absent: 0, off: 0 };
  for (const k of keys) { const m = dayMark(stu.id, k); if (m) marks[m]++; }
  const bySub = {};
  for (const l of done) { const m = l.mins || mins[l.sub] || 0; (bySub[l.sub] = bySub[l.sub] || { n: 0, mins: 0 }); bySub[l.sub].n++; bySub[l.sub].mins += m; }
  const totalMins = Object.values(bySub).reduce((a, b) => a + b.mins, 0);
  return { marks, days: marks.present + marks.half * 0.5, hours: totalMins / 60, bySub, done, keys: [...keys].sort() };
}
const fmtNum = (n) => (Math.round(n * 10) / 10).toLocaleString();
function meter(label, val, goal, unit) {
  const m = h('div', { class: 'hs-meter' },
    h('div', { class: 'hs-meter-top' }, h('span', {}, label), h('strong', {}, goal ? `${fmtNum(val)} of ${goal} ${unit}` : `${fmtNum(val)} ${unit}`)),
    h('span', { class: 'hs-bar big' }, h('span', {})));
  m.querySelector('.hs-bar').style.setProperty('--f', goal ? Math.min(1, val / goal).toFixed(3) : 0);
  return m;
}
function progressCard(stu) {
  const { from, to } = yearRange(stu);
  const tl = tally(stu, from, to);
  const fmt = (k) => parseDateKey(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return h('article', { class: 'card span-6 hs-progress' },
    h('div', { class: 'card-head' }, h('h3', {}, iconSvg('i-insights'), 'School year'), h('span', { class: 'muted small' }, `${fmt(from)} – ${fmt(to)}`)),
    meter('School days', tl.days, stu.goalDays, 'days'),
    meter('Hours', tl.hours, stu.goalHours, 'hours'),
    h('p', { class: 'hs-marks muted small' }, `${tl.marks.present} present · ${tl.marks.half} half days · ${tl.marks.absent} absent · ${tl.done.length} lessons finished`),
    h('div', { class: 'row hs-rec-btns' },
      h('button', { type: 'button', class: 'ghost', onclick: () => openRecord(stu) }, '🖨 Print record'),
      h('button', { type: 'button', class: 'ghost', onclick: () => downloadCsv(stu, from, to) }, '⤓ CSV'),
      h('button', { type: 'button', class: 'link small', onclick: () => openStudent(stu) }, 'Targets and dates')),
    h('p', { class: 'muted small' }, 'Targets are the numbers you type in. Check your own state\u2019s homeschool rules; this isn\u2019t legal advice.'));
}
function readingCard(stu) {
  const books = hsAll('book').filter((b) => b.stu === stu.id).sort((a, b) => (a.date ? 1 : 0) - (b.date ? 1 : 0) || b.createdAt - a.createdAt);
  const subs = subjectsOf(stu.id);
  const form = h('form', { class: 'row hs-book-form', autocomplete: 'off', onsubmit: (e) => {
    e.preventDefault();
    const title = e.target.elements.title.value.trim();
    if (!title) return;
    state.hs.push({ id: uid(), t: 'book', stu: stu.id, title: title.slice(0, 160), by: e.target.elements.by.value.trim().slice(0, 80), date: '', sub: e.target.elements.sub.value, createdAt: Date.now() });
    commit();
    toast('Added to the reading list');
  } },
  h('input', { name: 'title', class: 'grow', maxlength: '160', placeholder: 'Book title', 'aria-label': 'Book title', required: true }),
  h('input', { name: 'by', maxlength: '80', placeholder: 'Author', 'aria-label': 'Author' }),
  h('select', { name: 'sub', 'aria-label': 'Subject' }, h('option', { value: '' }, 'Any subject'), ...subs.map((s) => h('option', { value: s.id }, s.name))),
  h('button', { class: 'primary', type: 'submit' }, 'Add'));
  return h('article', { class: 'card span-12 hs-reading' },
    h('div', { class: 'card-head' }, h('h3', {}, iconSvg('i-journal'), 'Reading list'), h('span', { class: 'muted small' }, `${books.filter((b) => b.date).length} finished · ${books.filter((b) => !b.date).length} reading`)),
    form,
    h('ul', { class: 'list hs-books' }, ...(books.length ? books.map((b) => h('li', { class: b.date ? 'done' : '' },
      h('input', { type: 'checkbox', checked: !!b.date, 'aria-label': (b.date ? 'Not finished: ' : 'Finished: ') + b.title, onchange: (e) => { b.date = e.target.checked ? dateKey() : ''; commit(); } }),
      h('span', { class: 'grow' }, h('strong', {}, b.title), b.by ? h('span', { class: 'muted' }, ' · ' + b.by) : '', b.sub && hsGet(b.sub) ? h('span', { class: 'muted small' }, ' · ' + hsGet(b.sub).name) : ''),
      b.date ? h('span', { class: 'muted small' }, 'Finished ' + parseDateKey(b.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })) : '',
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove ' + b.title, onclick: () => withUndo('Removed from the reading list', ['hs'], () => { state.hs = state.hs.filter((x) => x !== b); }) }, '✕')))
      : [h('li', { class: 'empty muted' }, 'Books she reads, by title. Many states that ask for records want a reading list.')])));
}

/* ---------------- Today page: School today ---------------- */
function renderHsToday() {
  const card = $('#hs-today-card');
  if (!card) return;
  const all = students().filter((s) => subjectsOf(s.id).length);
  card.hidden = !all.length;
  if (!all.length) return;
  const t = dateKey();
  $('#hs-today').replaceChildren(...all.map((s) => {
    const list = lessonsOn(s.id, t).filter((l) => !l.skip);
    const behind = behindOf(s.id).length;
    const done = list.filter((l) => l.done).length;
    return tint(h('div', { class: 'hs-today-stu' },
      h('div', { class: 'hs-today-head' }, h('strong', {}, (s.emoji ? s.emoji + ' ' : '') + s.name),
        h('span', { class: 'muted small' }, list.length ? `${done} of ${list.length} done` : noSchool(s.id, t) ? 'No school today' : 'No lessons today'),
        behind ? h('button', { type: 'button', class: 'link small', onclick: () => catchUp(s.id) }, `${behind} behind · move forward`) : '',
        h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'ghost small', onclick: () => openKid(s.id) }, '🧒 Kid view')),
      h('div', { class: 'hs-today-list' }, ...list.map((l) => lessonChip(l, true)))), s.color);
  }));
}

/* ---------------- Calendar cells ---------------- */
function hsCalItems(key) {
  const out = [];
  for (const s of students()) {
    if (typeof personFilter !== 'undefined' && personFilter && personFilter !== s.fam) continue;
    for (const l of lessonsOn(s.id, key)) {
      if (l.skip) continue;
      const sub = subOf(l);
      out.push(tint(h('span', { class: 'cal-item lesson' + (l.done ? ' done' : ''), title: `${s.name}: ${sub.name} · ${l.title}`,
        onclick: (e) => { e.stopPropagation(); openLesson(l); } }, '📚 ' + sub.name + ': ' + l.title), sub.color));
    }
  }
  return out;
}

/* ---------------- Dialogs (one shared dialog, filled per use) ---------------- */
function hsDialog(title, body, { submit = 'Save', extra = [], onSubmit, wide } = {}) {
  const d = $('#hs-dialog');
  d.classList.toggle('wide', !!wide);
  HS.onSubmit = onSubmit;
  $('#hs-form').replaceChildren(h('h3', {}, title), ...body,
    h('div', { class: 'dialog-actions' }, ...extra, h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'ghost', onclick: () => d.close() }, 'Cancel'),
      submit ? h('button', { type: 'submit', class: 'primary' }, submit) : ''));
  if (!d.open) d.showModal();
  const first = $('#hs-form input:not([type=checkbox]), #hs-form textarea');
  if (first) first.focus();
}
const hsField = (label, input, cls = '') => h('label', { class: cls }, label, input);
function daysPicker(days) {
  const box = h('div', { class: 'hs-days', role: 'group', 'aria-label': 'Days taught' });
  [1, 2, 3, 4, 5, 6, 0].forEach((d) => box.append(h('button', { type: 'button', class: 'hs-dayt' + (days.includes(d) ? ' on' : ''), 'aria-pressed': String(days.includes(d)), 'data-d': d,
    onclick: (e) => { const on = e.currentTarget.classList.toggle('on'); e.currentTarget.setAttribute('aria-pressed', String(on)); } }, WD[d])));
  return box;
}
const readDays = (box) => [...box.querySelectorAll('.hs-dayt.on')].map((b) => +b.dataset.d).sort();

function openStudent(stu) {
  let color = stu.color;
  const fam = state.family;
  const picker = h('div', {});
  const drawPicker = () => picker.replaceChildren(colorPicker(color, (c) => { color = c; drawPicker(); }));
  drawPicker();
  const { from, to } = yearRange(stu);
  const name = h('input', { value: stu.name, maxlength: '40', required: true });
  const emoji = h('input', { value: stu.emoji, maxlength: '4', class: 'fam-emoji' });
  const link = h('select', {}, h('option', { value: '' }, '(not on the family list)'), ...fam.map((p) => h('option', { value: p.id }, (p.emoji ? p.emoji + ' ' : '') + p.name)));
  link.value = stu.fam;
  const gd = h('input', { type: 'number', min: '0', max: '400', value: stu.goalDays || '' });
  const gh = h('input', { type: 'number', min: '0', max: '2000', value: stu.goalHours || '' });
  const f = h('input', { type: 'date', value: from }), t = h('input', { type: 'date', value: to });
  hsDialog('Student', [
    h('div', { class: 'row' }, hsField('Name', name, 'grow'), hsField('Emoji', emoji)),
    hsField('Colour', picker),
    fam.length ? hsField('Same person as (for the calendar\u2019s person filter)', link) : '',
    h('div', { class: 'row' }, hsField('School year from', f, 'grow'), hsField('to', t, 'grow')),
    h('div', { class: 'row' }, hsField('Target school days', gd, 'grow'), hsField('Target hours (if your state counts hours)', gh, 'grow')),
    h('p', { class: 'muted small' }, 'Type the days or hours your state asks for, if any. The dashboard only counts; it doesn\u2019t know state rules.'),
  ], { onSubmit: () => {
    stu.name = name.value.trim().slice(0, 40) || stu.name; stu.emoji = emoji.value.trim().slice(0, 8); stu.color = color; stu.fam = link.value || '';
    stu.goalDays = Math.max(0, Math.min(400, +gd.value || 0)); stu.goalHours = Math.max(0, Math.min(2000, +gh.value || 0));
    stu.from = f.value; stu.to = t.value && t.value > f.value ? t.value : '';
    commit();
  }, extra: [h('button', { type: 'button', class: 'ghost danger', onclick: async () => {
    if (!(await askConfirm(`Remove ${stu.name} and all her subjects, lessons and records?`, 'Remove'))) return;
    $('#hs-dialog').close();
    withUndo(`Removed ${stu.name}`, ['hs'], () => {
      const subs = new Set(subjectsOf(stu.id).map((s) => s.id));
      state.hs = state.hs.filter((x) => x !== stu && x.stu !== stu.id && !subs.has(x.sub));
    });
  } }, 'Remove student')] });
}

function openSubject(stu, sub) {
  const isNew = !sub;
  let color = sub ? sub.color : ['blue', 'green', 'amber', 'violet', 'teal', 'coral', 'pink', 'slate'][subjectsOf(stu.id).length % 8];
  const picker = h('div', {});
  const drawPicker = () => picker.replaceChildren(colorPicker(color, (c) => { color = c; drawPicker(); }));
  drawPicker();
  const name = h('input', { value: sub ? sub.name : '', maxlength: '60', required: true, placeholder: 'Math, Reading, Science…', list: 'hs-sub-names' });
  const days = daysPicker(sub ? sub.days : [1, 2, 3, 4, 5]);
  const mins = h('input', { type: 'number', min: '5', max: '600', value: sub ? sub.mins : 30 });
  const start = h('input', { type: 'date', value: sub ? sub.start : '' });
  const add = h('textarea', { rows: '5', maxlength: '20000', placeholder: 'One lesson per line, e.g.\nLesson 1: Counting to 100\nLesson 2: Skip counting by 2s\n\nTip: paste the table of contents from her curriculum.' });
  const list = sub ? lessonsOf(sub.id) : [];
  const listEl = sub ? h('ol', { class: 'hs-les-list' }, ...list.slice(0, 300).map((l) => h('li', { class: l.done ? 'done' : l.skip ? 'skip' : '' },
    h('span', { class: 'muted small hs-les-date' }, l.done ? '✓' : l.skip ? 'skipped' : l.date ? parseDateKey(l.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—'),
    h('button', { type: 'button', class: 'link hs-les-open', onclick: () => openLesson(l) }, l.title)))) : '';
  const names = h('datalist', { id: 'hs-sub-names' }, ...['Math', 'Reading', 'Language Arts', 'Phonics', 'Spelling', 'Writing', 'Grammar', 'Science', 'History', 'Social Studies', 'Geography', 'Bible', 'Art', 'Music', 'PE', 'Foreign Language', 'Handwriting'].map((n) => h('option', { value: n })));
  hsDialog(isNew ? 'New subject' : sub.name, [
    h('div', { class: 'row' }, hsField('Subject', name, 'grow'), hsField('Minutes per lesson', mins)), names,
    hsField('Colour', picker),
    hsField('Days taught', days),
    hsField('First day (optional)', start),
    hsField(isNew ? 'Lessons' : `Add lessons (${list.length} so far)`, add),
    listEl ? h('details', { class: 'hs-les-details' }, h('summary', {}, `All lessons (${list.length})`), listEl) : '',
  ], { wide: true, submit: isNew ? 'Add subject' : 'Save', onSubmit: () => {
    const nm = name.value.trim();
    if (!nm) return false;
    const d = readDays(days);
    if (!d.length) { toast('Pick at least one day'); return false; }
    withUndo(isNew ? `Added ${nm}` : `Saved ${nm}`, ['hs'], () => {
      let s = sub;
      const changed = s && (s.days.join() !== d.join() || s.start !== start.value);
      if (!s) { s = { id: uid(), t: 'sub', stu: stu.id, name: '', color, days: d, mins: 30, start: '', order: subjectsOf(stu.id).length, createdAt: Date.now() }; state.hs.push(s); }
      Object.assign(s, { name: nm.slice(0, 60), color, days: d, mins: Math.max(5, Math.min(600, +mins.value || 30)), start: start.value });
      if (changed) replan(s, startKey(s)); // new days: unfinished lessons re-spread from today
      const n = addLessons(s, add.value.split(/\r?\n/));
      if (n) setTimeout(() => toast(`${n} lesson${n === 1 ? '' : 's'} added and spread over ${s.days.map((x) => WD[x]).join(', ')}`), 50);
    });
  }, extra: sub ? [
    h('button', { type: 'button', class: 'ghost danger', onclick: () => { $('#hs-dialog').close(); withUndo(`Removed ${sub.name}`, ['hs'], () => { state.hs = state.hs.filter((x) => x !== sub && x.sub !== sub.id); }); } }, 'Remove'),
    h('button', { type: 'button', class: 'ghost', title: 'Spread every unfinished lesson again, starting today', onclick: () => { $('#hs-dialog').close(); withUndo(`${sub.name} re-planned from today`, ['hs'], () => replan(sub, startKey(sub))); } }, 'Re-plan from today'),
  ] : [] });
}

function openLesson(l) {
  const sub = subOf(l);
  const title = h('input', { value: l.title, maxlength: '160', required: true });
  const date = h('input', { type: 'date', value: l.date });
  const mins = h('input', { type: 'number', min: '0', max: '600', value: l.mins || '', placeholder: String(sub.mins) });
  const score = h('input', { value: l.score, maxlength: '20', placeholder: 'e.g. 9/10, A' });
  const note = h('input', { value: l.note, maxlength: '200', placeholder: 'How it went' });
  const done = h('input', { type: 'checkbox', checked: l.done });
  hsDialog(`${sub.name} · lesson ${l.n}`, [
    hsField('Lesson', title),
    h('div', { class: 'row' }, hsField('Date', date, 'grow'), hsField('Minutes', mins), hsField('Score', score)),
    hsField('Note', note),
    h('label', { class: 'check' }, done, 'Done'),
  ], { onSubmit: () => {
    l.title = title.value.trim().slice(0, 160) || l.title; l.date = date.value; l.mins = Math.max(0, Math.min(600, +mins.value || 0));
    l.score = score.value.trim().slice(0, 20); l.note = note.value.trim().slice(0, 200);
    if (done.checked !== l.done) { l.done = done.checked; l.doneAt = l.done ? Date.now() : 0; if (l.done) l.skip = false; }
    commit();
  }, extra: [
    h('button', { type: 'button', class: 'ghost danger', 'aria-label': 'Delete lesson', onclick: () => { $('#hs-dialog').close(); withUndo('Lesson deleted', ['hs'], () => { state.hs = state.hs.filter((x) => x !== l); }); } }, 'Delete'),
    !l.done ? h('button', { type: 'button', class: 'ghost', title: 'Do this lesson again on the next school day; later lessons move back one day', onclick: () => { $('#hs-dialog').close(); extendLesson(l); } }, 'Extend +1 day') : '',
    !l.done ? h('button', { type: 'button', class: 'ghost', title: 'Leave this lesson out; later lessons move up', onclick: () => { $('#hs-dialog').close(); l.skip ? (l.skip = false, commit()) : skipLesson(l); } }, l.skip ? 'Unskip' : 'Skip') : '',
  ] });
}

function openMissed(stu) {
  const date = h('input', { type: 'date', value: dateKey(), max: dateKey(addDays(new Date(), 60)) });
  hsDialog('Missed a day?', [
    h('p', { class: 'muted' }, 'Sick day, field trip or a busy day: that day is marked absent and every unfinished lesson slides to the next school day for its subject, in the same order. Finished lessons stay put. You can undo it.'),
    hsField('Which day', date),
  ], { submit: 'Move lessons', onSubmit: () => { if (date.value) missedDay(stu.id, date.value); } });
}

/* ---------------- Records: print and CSV ---------------- */
function recordRows(stu, from, to) {
  const subs = subjectsOf(stu.id), ids = new Set(subs.map((s) => s.id));
  return hsAll('les').filter((l) => ids.has(l.sub) && l.done && l.date >= from && l.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n)
    .map((l) => ({ date: l.date, subject: hsGet(l.sub).name, lesson: l.title, minutes: l.mins || hsGet(l.sub).mins, score: l.score, note: l.note }));
}
function openRecord(stu) {
  const yr = yearRange(stu);
  const f = h('input', { type: 'date', value: yr.from }), t = h('input', { type: 'date', value: yr.to });
  const month = () => { const d = new Date(); f.value = dateKey(new Date(d.getFullYear(), d.getMonth(), 1)); t.value = dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
  hsDialog('Print record', [
    h('p', { class: 'muted' }, 'One page per section: attendance and hours, subjects, the lesson log and the reading list. Choose Save as PDF in the print window to keep a copy.'),
    h('div', { class: 'row' }, hsField('From', f, 'grow'), hsField('To', t, 'grow')),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'chip-btn', onclick: month }, 'This month'), h('button', { type: 'button', class: 'chip-btn', onclick: () => { f.value = yr.from; t.value = yr.to; } }, 'School year')),
  ], { submit: 'Print', onSubmit: () => { printRecord(stu, f.value, t.value); } });
}
function printRecord(stu, from, to) {
  if (!from || !to || to < from) { toast('Pick a date range'); return false; }
  const tl = tally(stu, from, to);
  const fmt = (k) => parseDateKey(k).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const rows = recordRows(stu, from, to);
  const books = hsAll('book').filter((b) => b.stu === stu.id && (!b.date || (b.date >= from && b.date <= to)));
  const tbl = (head, body) => h('table', {}, h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...body.map((r) => h('tr', {}, ...r.map((x) => h('td', {}, String(x)))))));
  const box = $('#hs-print');
  box.replaceChildren(
    h('h1', {}, `${stu.name}: homeschool record`), h('p', {}, `${fmt(from)} to ${fmt(to)} · printed ${fmt(dateKey())}`),
    h('h2', {}, 'Attendance and hours'),
    tbl(['Days present', 'Half days', 'Absent', 'School days (half = ½)', 'Hours', 'Lessons'], [[tl.marks.present, tl.marks.half, tl.marks.absent, fmtNum(tl.days), fmtNum(tl.hours), tl.done.length]]),
    stu.goalDays || stu.goalHours ? h('p', {}, `Targets entered: ${stu.goalDays ? stu.goalDays + ' days' : ''}${stu.goalDays && stu.goalHours ? ', ' : ''}${stu.goalHours ? stu.goalHours + ' hours' : ''}.`) : '',
    h('h3', {}, 'School days'),
    h('p', { class: 'hs-print-days' }, tl.keys.map((k) => `${fmt(k)} ${HS_MARKS[dayMark(stu.id, k)] ? HS_MARKS[dayMark(stu.id, k)][1].toLowerCase() : ''}`).join(' · ') || 'None in this range.'),
    h('h2', {}, 'Subjects'),
    tbl(['Subject', 'Lessons finished', 'Hours'], subjectsOf(stu.id).map((s) => [s.name, (tl.bySub[s.id] || { n: 0 }).n, fmtNum(((tl.bySub[s.id] || { mins: 0 }).mins) / 60)])),
    h('h2', { class: 'page' }, 'Lesson log'),
    rows.length ? tbl(['Date', 'Subject', 'Lesson', 'Min', 'Score', 'Note'], rows.map((r) => [fmt(r.date), r.subject, r.lesson, r.minutes, r.score, r.note])) : h('p', {}, 'No finished lessons in this range.'),
    h('h2', {}, 'Reading list'),
    books.length ? tbl(['Title', 'Author', 'Finished'], books.map((b) => [b.title, b.by, b.date ? fmt(b.date) : 'reading'])) : h('p', {}, 'No books listed.'),
    h('p', { class: 'hs-print-foot' }, 'Kept with Chadwick Core 2 OS. Check your state\u2019s homeschool rules for what to keep and file.'));
  document.body.classList.add('hs-printing');
  const done = () => { document.body.classList.remove('hs-printing'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => { try { window.print(); } catch { toast('Printing isn\u2019t available here. Use the CSV instead.'); } setTimeout(done, 1500); }, 60);
}
async function downloadCsv(stu, from, to) {
  const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const rows = recordRows(stu, from, to);
  const lines = [['Date', 'Subject', 'Lesson', 'Minutes', 'Score', 'Note', 'Attendance'].join(',')]
    .concat(rows.map((r) => [r.date, r.subject, r.lesson, r.minutes, r.score, r.note, HS_MARKS[dayMark(stu.id, r.date)] ? HS_MARKS[dayMark(stu.id, r.date)][1] : ''].map(q).join(',')));
  const text = lines.join('\n') + '\n', filename = `${stu.name.replace(/[^\w-]+/g, '-')}-homeschool-${from}-to-${to}.csv`;
  if (typeof IN_CLAUDE !== 'undefined' && IN_CLAUDE) {
    const dl = await window.claude.use('downloads');
    if (!dl) { toast('Downloads aren\u2019t available here'); return; }
    try { await dl.save({ filename, data: text }); toast('CSV saved'); } catch { toast('CSV not saved'); }
    return;
  }
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`CSV downloaded (${rows.length} lessons)`);
}

/* ---------------- Import a downloaded schedule ---------------- */
const SUBJECT_WORDS = ['Math', 'Mathematics', 'Reading', 'Language Arts', 'ELA', 'English', 'Phonics', 'Spelling', 'Writing', 'Grammar', 'Vocabulary', 'Handwriting', 'Literature',
  'Science', 'History', 'Social Studies', 'Geography', 'Civics', 'Bible', 'Art', 'Music', 'PE', 'Physical Education', 'Health', 'Spanish', 'French', 'Latin', 'Computer', 'Coding', 'Typing', 'Logic'];
function guessSubject(text, known) {
  const t = text.trim();
  for (const k of known) if (new RegExp('^' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(t)) return k;
  const pre = t.match(/^([A-Za-z][A-Za-z &/.'-]{1,30}?)\s*[:–—|-]\s+/);
  if (pre) return pre[1].trim();
  for (const w of SUBJECT_WORDS) if (new RegExp('\\b' + w + '\\b', 'i').test(t)) return w === 'Mathematics' ? 'Math' : w;
  return '';
}
const stripSubject = (text, subj) => (subj ? text.replace(new RegExp('^\\s*' + subj.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[:–—|-]?\\s*', 'i'), '') : text).trim();
function minsOf(text) { const m = String(text).match(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|m|min|mins|minutes?)\b/i); return m ? Math.round(parseFloat(m[1]) * (/^h/i.test(m[2]) ? 60 : 1)) : 0; }
function impRow(date, subject, title, mins) {
  const t = String(title || '').replace(/\s+/g, ' ').trim();
  if (!t || t.length < 2) return null;
  return { on: true, date: date || '', subject: String(subject || '').trim().slice(0, 60), title: t.slice(0, 160), mins: mins || 0 };
}
function impFromCSV(text, known) {
  const all = scCSVParse(text);
  if (!all.length) return [];
  const head = all[0].map((x) => x.trim().toLowerCase());
  const col = (...names) => head.findIndex((x) => names.some((n) => x === n || x.includes(n)));
  const ci = { date: col('date', 'day', 'due'), subject: col('subject', 'course', 'class'), title: col('lesson', 'assignment', 'title', 'activity', 'topic', 'task', 'description', 'name'), mins: col('minutes', 'duration', 'time', 'length') };
  if (ci.title < 0 && ci.subject < 0) return impFromLines(all.map((r) => r.join(' ')), known);
  const ctx = { year: 0 }, out = [];
  for (const r of all.slice(1)) {
    const g = (i) => (i >= 0 && r[i] ? r[i].trim() : '');
    const d = g(ci.date) ? scDate(g(ci.date), ctx) : null;
    let subject = g(ci.subject), title = g(ci.title);
    if (!subject) { subject = guessSubject(title, known); title = stripSubject(title, subject); }
    if (!title && subject) { title = subject; }
    const row = impRow(d ? d.date : '', subject, title, minsOf(g(ci.mins)) || (/^\d+$/.test(g(ci.mins)) ? +g(ci.mins) : 0));
    if (row) out.push(row);
  }
  return out;
}
/* PDF or pasted text: a line with a date starts a day; later lines without one belong to it */
function impFromLines(lines, known) {
  const ctx = { year: 0 }, out = [];
  let day = '';
  for (const raw of lines) {
    let line = String(raw).replace(/\s+/g, ' ').trim();
    if (!line || line.length > 300) continue;
    const d = scDate(line, ctx);
    if (d) { day = d.date; line = d.rest.replace(SC_WEEKDAY_RE, ' ').replace(/^[\s,.:;–—-]+|[\s,.:;–—-]+$/g, '').trim(); if (!line) continue; }
    if (/^(week|page|lesson plan|schedule|subject|date)\b[^a-z]*$/i.test(line)) continue;
    const subject = guessSubject(line, known);
    const row = impRow(day, subject, stripSubject(line, subject) || line, minsOf(line));
    if (row) out.push(row);
  }
  return out;
}
async function hsReadFile(file) {
  const stu = curStudent();
  if (!stu) { toast('Add your student first'); return; }
  if (file.size > 25 * 1024 * 1024) { toast('That file is over 25 MB'); return; }
  const known = subjectsOf(stu.id).map((s) => s.name);
  let rows = [];
  try {
    const name = file.name || '';
    if (/\.pdf$/i.test(name) || file.type === 'application/pdf') { toast('Reading the PDF…'); rows = impFromLines(await scPDF(file), known); }
    else if (/\.ics$/i.test(name) || file.type === 'text/calendar') rows = scICS(await file.text()).map((r) => { const s = guessSubject(r.title, known); return impRow(r.date, s, stripSubject(r.title, s) || r.title, 0); }).filter(Boolean);
    else if (/\.(xlsx?|numbers|docx?)$/i.test(name)) { toast('Save it as CSV (File → Save As → CSV) or PDF first, then import that'); return; }
    else rows = impFromCSV(await file.text(), known);
  } catch { toast('Couldn\u2019t read that file. Try a CSV or PDF of the schedule.'); return; }
  openImport(stu, rows, file.name || 'schedule');
}
function openImportPaste() {
  const stu = curStudent();
  if (!stu) { toast('Add your student first'); return; }
  const ta = h('textarea', { rows: '10', maxlength: '100000', placeholder: 'Paste the schedule here: one lesson per line, with dates if it has them.\n\nMon Jan 4\nMath: Lesson 41 Fractions\nReading: Chapter 3' });
  hsDialog('Paste a schedule', [ta], { wide: true, submit: 'Next', onSubmit: () => { const rows = impFromLines(ta.value.split(/\r?\n/), subjectsOf(stu.id).map((s) => s.name)); setTimeout(() => openImport(stu, rows, 'pasted text'), 0); } });
}
function openImport(stu, rows, src) {
  rows = rows.slice(0, 1500);
  if (!rows.length) { toast(/pdf/i.test(src) ? 'No lessons found in that PDF. A scanned (photo) PDF has no text to read: try a CSV or paste the text.' : 'No lessons found in that file'); return; }
  HS.imp = { stu, rows, src, useDates: rows.some((r) => r.date) };
  drawImport();
}
function drawImport() {
  const { stu, rows, src } = HS.imp;
  const known = subjectsOf(stu.id).map((s) => s.name);
  const subjects = [...new Set([...known, ...rows.map((r) => r.subject).filter(Boolean)])];
  const dl = h('datalist', { id: 'hs-imp-subs' }, ...subjects.map((n) => h('option', { value: n })));
  const dated = rows.filter((r) => r.date).length;
  const summary = () => {
    const on = rows.filter((r) => r.on && r.subject && r.title);
    const newSubs = [...new Set(on.map((r) => r.subject))].filter((n) => !known.some((k) => k.toLowerCase() === n.toLowerCase()));
    return `${on.length} lesson${on.length === 1 ? '' : 's'} will be added${newSubs.length ? `, with new subject${newSubs.length === 1 ? '' : 's'}: ${newSubs.join(', ')}` : ''}.${rows.some((r) => r.on && !r.subject) ? ' Rows with no subject are left out: type one in.' : ''}`;
  };
  const sumEl = h('p', { class: 'muted small hs-imp-sum' }, summary());
  const upd = () => { sumEl.textContent = summary(); };
  const table = h('div', { class: 'hs-imp-table', role: 'table', 'aria-label': 'Rows found' },
    h('div', { class: 'hs-imp-row head', role: 'row' }, h('span', {}, ''), h('span', {}, 'Date'), h('span', {}, 'Subject'), h('span', {}, 'Lesson')),
    ...rows.map((r) => h('div', { class: 'hs-imp-row', role: 'row' },
      h('input', { type: 'checkbox', checked: r.on, 'aria-label': 'Include', onchange: (e) => { r.on = e.target.checked; upd(); } }),
      h('input', { type: 'date', value: r.date, 'aria-label': 'Date', onchange: (e) => { r.date = e.target.value; } }),
      h('input', { value: r.subject, list: 'hs-imp-subs', maxlength: '60', 'aria-label': 'Subject', placeholder: 'Subject', onchange: (e) => { r.subject = e.target.value.trim(); upd(); } }),
      h('input', { value: r.title, maxlength: '160', 'aria-label': 'Lesson', onchange: (e) => { r.title = e.target.value.trim(); upd(); } }))));
  const useDates = h('input', { type: 'checkbox', checked: HS.imp.useDates, disabled: !dated, onchange: (e) => { HS.imp.useDates = e.target.checked; } });
  hsDialog(`Import from ${src}`, [
    h('p', { class: 'muted' }, `Found ${rows.length} row${rows.length === 1 ? '' : 's'}${dated ? `, ${dated} with a date` : ''}. Check the subject and lesson of each, untick anything that isn\u2019t a lesson, then add.`),
    h('label', { class: 'check' }, useDates, dated ? 'Keep the dates from the file (undated rows are spread over school days after them)' : 'No dates found: lessons are spread over each subject\u2019s school days'),
    dl, table, sumEl,
  ], { wide: true, submit: 'Add lessons', onSubmit: () => importRows() });
}
function importRows() {
  const { stu, rows } = HS.imp;
  const take = rows.filter((r) => r.on && r.subject && r.title);
  if (!take.length) { toast('Nothing to add: each row needs a subject'); return false; }
  withUndo(`Imported ${take.length} lessons`, ['hs'], () => {
    const subs = subjectsOf(stu.id);
    const palette = ['blue', 'green', 'amber', 'violet', 'teal', 'coral', 'pink', 'slate'];
    const byName = new Map(subs.map((s) => [s.name.toLowerCase(), s]));
    const touched = new Set();
    let n = 0;
    for (const r of take) {
      let s = byName.get(r.subject.toLowerCase());
      if (!s) {
        const days = HS.imp.useDates ? [...new Set(take.filter((x) => x.subject.toLowerCase() === r.subject.toLowerCase() && x.date).map((x) => weekday(x.date)))] : [];
        s = { id: uid(), t: 'sub', stu: stu.id, name: r.subject.slice(0, 60), color: palette[(subs.length + byName.size) % 8], days: days.length ? days.sort() : [1, 2, 3, 4, 5],
          mins: 30, start: '', order: byName.size, createdAt: Date.now() };
        state.hs.push(s); byName.set(s.name.toLowerCase(), s);
      }
      const maxN = lessonsOf(s.id).reduce((m, l) => Math.max(m, l.n), 0);
      state.hs.push({ id: uid(), t: 'les', sub: s.id, n: maxN + 1, title: r.title, date: HS.imp.useDates ? r.date : '', done: false, doneAt: 0, skip: false, mins: r.mins || 0, note: '', score: '', createdAt: Date.now() + n++ });
      touched.add(s);
    }
    // dated lessons keep their order by date; renumber so the sequence follows the calendar
    for (const s of touched) {
      const all = lessonsOf(s.id);
      const fixed = all.filter((l) => l.done || l.skip || l.date), loose = all.filter((l) => !l.done && !l.skip && !l.date);
      fixed.sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.n - b.n).concat(loose).forEach((l, i) => { l.n = i + 1; });
      planNew(s);
    }
  });
}

/* ---------------- Kid view ---------------- */
let kidHold = 0, kidStu = '';
function openKid(stuId) {
  kidStu = stuId;
  try { localStorage.setItem(KID_KEY, stuId); } catch { /* this visit */ }
  $('#kid-view').hidden = false;
  document.body.classList.add('kid-on');
  renderKid();
  $('#kid-view .kid-card button, #kid-exit')?.focus();
}
function closeKid() {
  kidStu = '';
  try { localStorage.removeItem(KID_KEY); } catch { /* fine */ }
  $('#kid-view').hidden = true;
  document.body.classList.remove('kid-on');
}
function renderKid() {
  const box = $('#kid-view');
  if (!box || box.hidden) return;
  const stu = hsGet(kidStu);
  if (!stu) { closeKid(); return; }
  const list = lessonsOn(stu.id, dateKey()).filter((l) => !l.skip);
  const left = list.filter((l) => !l.done).length;
  const exit = h('button', { type: 'button', id: 'kid-exit', class: 'kid-exit', 'aria-label': 'Grown-ups: hold to leave kid view' }, h('span', { class: 'kid-exit-fill', 'aria-hidden': 'true' }), 'Hold to exit');
  const start = (e) => { if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return; if (e.type === 'keydown' && e.repeat) return; e.preventDefault(); exit.classList.add('holding'); clearTimeout(kidHold); kidHold = setTimeout(closeKid, 1200); };
  const stop = () => { exit.classList.remove('holding'); clearTimeout(kidHold); };
  exit.addEventListener('pointerdown', start); exit.addEventListener('keydown', start);
  ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur'].forEach((ev) => exit.addEventListener(ev, stop));
  box.replaceChildren(tint(h('div', { class: 'kid-inner', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${stu.name}'s lessons` },
    h('div', { class: 'kid-top' }, h('div', {}, h('h2', { class: 'kid-hi' }, `Hi ${stu.name}! ${stu.emoji || ''}`),
      h('p', { class: 'kid-date' }, new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))), exit),
    h('p', { class: 'kid-left', 'aria-live': 'polite' }, !list.length ? 'No lessons today. Enjoy your day! 🌈' : left ? `${left} to go` : 'All done! Great job! 🎉'),
    h('div', { class: 'kid-cards' }, ...list.map((l) => {
      const sub = subOf(l);
      return tint(h('div', { class: 'kid-card' + (l.done ? ' done' : '') },
        h('button', { type: 'button', 'aria-pressed': String(l.done), 'aria-label': `${sub.name}: ${l.title}. ${l.done ? 'Done' : 'Not done yet'}`,
          onclick: (e) => { const card = e.currentTarget.closest('.kid-card'); l.done = !l.done; l.doneAt = l.done ? Date.now() : 0; if (l.done) card.classList.add('pop'); setTimeout(() => commit(), l.done ? 350 : 0); } },
          h('span', { class: 'kid-sub' }, sub.name), h('span', { class: 'kid-title' }, l.title), h('span', { class: 'kid-check', 'aria-hidden': 'true' }, l.done ? '★' : ''))), sub.color);
    }))), stu.color));
}

/* ---------------- Wiring ---------------- */
function initHomeschool() {
  $('#hs-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fn = HS.onSubmit;
    if (fn && fn() === false) return;
    $('#hs-dialog').close();
  });
  $('#hs-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) hsReadFile(f); });
  $('#hs-paste').addEventListener('click', openImportPaste);
  $('#hs-today-open').addEventListener('click', () => { location.hash = '#homeschool'; });
  try { const k = localStorage.getItem(KID_KEY); if (k && hsGet(k)) openKid(k); } catch { /* no kid view */ }
  renderHomeschool();
}
initHomeschool();
