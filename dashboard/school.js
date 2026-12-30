/* Class calendar import: read a dated class calendar from a CSV, an .ics calendar file or a PDF,
   let you check every row, then add it. Class sessions, breaks and school events go on the
   calendar and the "Your day" strip; exams and due dates can also become tasks with a reminder.
   PDFs are read with Mozilla's pdf.js 3 (Apache-2.0, in vendor/pdfjs), loaded only when needed.
   Nothing leaves the device: the file is read in the browser.
   Uses app.js (h, $, $$, state, commit, toast, uid, dateKey, addDays, parseDateKey, newTask,
   withUndo, scoped, scopeArea, areaOptions, formatTime, SCHOOL_KINDS, AREA_KEYS, TIME_RE). */
'use strict';

const SC = { rows: [], name: '' };
const SC_ONE = { class: 'class', exam: 'exam', due: 'due date', break: 'day with no class', event: 'school event' };
const SC_MANY = { class: 'classes', exam: 'exams', due: 'due dates', break: 'days with no class', event: 'school events' };
const SC_MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const SC_MON_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?';
const SC_WEEKDAY_RE = /\b(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|nesday|sday|urday)?\b\.?,?/gi;

function scKind(text, hasTime) {
  if (/\b(exam|midterm|mid-term|final|quiz|test)\b/i.test(text)) return 'exam';
  if (/\b(due|assignment|homework|hw|paper|essay|submit|submission|deadline|project due)\b/i.test(text)) return 'due';
  if (/\b(holiday|break|no class(es)?|no school|closed|recess|vacation|reading days?|days? off)\b/i.test(text)) return 'break';
  if (hasTime || /\b(class|lecture|lab|seminar|lesson|tutorial|session|discussion|recitation)\b/i.test(text)) return 'class';
  return 'event';
}
const scKey = (y, m, d) => { const x = new Date(y, m, d); return x.getMonth() === m && x.getDate() === d ? dateKey(x) : ''; };
/* A year for a date written without one: the year the file last mentioned, else the one that puts it
   closest to today (a school calendar is about the coming months). */
function scYear(m, d, ctx) {
  if (ctx.year) return ctx.year;
  const now = new Date(), y = now.getFullYear();
  return [y - 1, y, y + 1].reduce((best, c) => (Math.abs(new Date(c, m, d) - now) < Math.abs(new Date(best, m, d) - now) ? c : best), y);
}
/* Finds the first date in a piece of text. Returns { date, to (for ranges like "Mar 9–13"), rest }. */
function scDate(text, ctx) {
  const tries = [
    [new RegExp('\\b' + SC_MON_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*[–—-]\\s*(?:' + SC_MON_RE + '\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?', 'i'),
      (m) => { const mo = SC_MON[m[1].slice(0, 3).toLowerCase()], mo2 = m[3] ? SC_MON[m[3].slice(0, 3).toLowerCase()] : mo; if (m[5]) ctx.year = +m[5]; const y = m[5] ? +m[5] : scYear(mo, +m[2], ctx); return [scKey(y, mo, +m[2]), scKey(mo2 < mo ? y + 1 : y, mo2, +m[4])]; }],
    [/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, (m) => { ctx.year = +m[1]; return [scKey(+m[1], +m[2] - 1, +m[3])]; }],
    [new RegExp('\\b' + SC_MON_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?', 'i'),
      (m) => { const mo = SC_MON[m[1].slice(0, 3).toLowerCase()]; if (m[3]) ctx.year = +m[3]; return [scKey(m[3] ? +m[3] : scYear(mo, +m[2], ctx), mo, +m[2])]; }],
    [new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + SC_MON_RE + '(?:,?\\s+(\\d{4}))?', 'i'),
      (m) => { const mo = SC_MON[m[2].slice(0, 3).toLowerCase()]; if (m[3]) ctx.year = +m[3]; return [scKey(m[3] ? +m[3] : scYear(mo, +m[1], ctx), mo, +m[1])]; }],
    [/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => { let y = m[3] ? +m[3] : 0; if (y && y < 100) y += 2000; if (y) ctx.year = y; return [scKey(y || scYear(+m[1] - 1, +m[2], ctx), +m[1] - 1, +m[2])]; }],
  ];
  for (const [re, fn] of tries) {
    const m = text.match(re);
    if (!m) continue;
    const [date, to] = fn(m);
    if (!date) continue;
    return { date, to: to && to > date ? to : '', rest: (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)) };
  }
  return null;
}
/* "9:00–9:50 AM", "1pm to 2:15pm", "13:30". Hours with no am/pm: 7–11 are morning, 1–6 afternoon. */
function scTimes(text) {
  const ap = (h, s) => { if (s) { const pm = /p/i.test(s); return (h % 12) + (pm ? 12 : 0); } return h >= 13 ? h : h <= 6 ? h + 12 : h; };
  const t = (h, mi, s) => (h > 23 || mi > 59 ? '' : String(ap(h, s)).padStart(2, '0') + ':' + String(mi).padStart(2, '0'));
  const AP = '(a\\.?m\\.?|p\\.?m\\.?)';
  let m = text.match(new RegExp('\\b(\\d{1,2})(?::(\\d{2}))?\\s*' + AP + '?\\s*(?:[–—-]|to)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*' + AP + '?', 'i'));
  if (m && (m[2] || m[3] || m[5] || m[6])) {
    const s1 = m[3] || m[6];
    return { time: t(+m[1], +(m[2] || 0), s1), end: t(+m[4], +(m[5] || 0), m[6] || m[3]), rest: text.replace(m[0], ' ') };
  }
  m = text.match(new RegExp('\\b(\\d{1,2}):(\\d{2})\\s*' + AP + '?|\\b(\\d{1,2})\\s*' + AP, 'i'));
  if (m) return m[1] ? { time: t(+m[1], +m[2], m[3]), end: '', rest: text.replace(m[0], ' ') } : { time: t(+m[4], 0, m[5]), end: '', rest: text.replace(m[0], ' ') };
  return { time: '', end: '', rest: text };
}
const scClean = (s) => s.replace(SC_WEEKDAY_RE, ' ').replace(/\s*[|•·]\s*/g, ' · ').replace(/\s+/g, ' ')
  .replace(/^[\s,.;:·–—-]+|[\s,;:·–—-]+$/g, '').trim();
function scRow(date, time, end, title, place, kind) {
  title = scClean(title).slice(0, 140);
  if (!date || !title) return null;
  return { on: true, date, time: time || '', end: end || '', title, place: (place || '').slice(0, 120), kind: kind || scKind(title, !!time) };
}
/* Lines of text (from a PDF, or a CSV without headers) to rows. A line that is only a date starts a
   day; lines under it with a time or text belong to that day. A date range ("Mar 9–13 Spring break")
   becomes one row per day, up to two weeks. */
function scFromLines(lines) {
  const ctx = { year: 0 }, rows = [];
  let cur = '';
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (line.length < 3) continue;
    const d = scDate(line, ctx);
    if (d) {
      const tm = scTimes(d.rest);
      const title = scClean(tm.rest);
      if (!title) { cur = d.date; continue; }
      cur = d.date;
      if (d.to) {
        for (let k = d.date, i = 0; k <= d.to && i < 15; k = dateKey(addDays(parseDateKey(k), 1)), i++) { const r = scRow(k, tm.time, tm.end, title); if (r) rows.push(r); }
      } else { const r = scRow(d.date, tm.time, tm.end, title); if (r) rows.push(r); }
    } else if (cur) {
      const tm = scTimes(line);
      if (tm.time) { const r = scRow(cur, tm.time, tm.end, tm.rest); if (r) rows.push(r); }
    }
  }
  return rows;
}
function scCSVParse(text) {
  const rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === '\t' || c === ';') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
function scCSV(text) {
  const all = scCSVParse(text);
  if (!all.length) return [];
  const head = all[0].map((x) => x.trim().toLowerCase());
  const col = (...names) => head.findIndex((x) => names.some((n) => x === n || x.includes(n)));
  const ci = { date: col('date', 'day'), time: col('start time', 'start', 'time', 'begin'), end: col('end time', 'end', 'finish'),
    title: col('title', 'subject', 'summary', 'event', 'description', 'name', 'topic', 'activity'), course: col('course', 'class'),
    kind: col('type', 'kind', 'category'), place: col('location', 'room', 'place', 'where', 'building') };
  if (ci.date < 0) return scFromLines(all.map((r) => r.join(' ')));
  const ctx = { year: 0 }, out = [];
  for (const r of all.slice(1)) {
    const g = (i) => (i >= 0 && r[i] ? r[i].trim() : '');
    const d = scDate(g(ci.date), ctx);
    if (!d) continue;
    const tm = scTimes(g(ci.time) + (ci.end >= 0 && ci.end !== ci.time ? ' - ' + g(ci.end) : ''));
    const title = [g(ci.course), g(ci.title)].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ') || scClean(d.rest);
    const kind = g(ci.kind) ? scKind(g(ci.kind) + ' ' + title, !!tm.time) : '';
    const r2 = scRow(d.date, tm.time, tm.end, title, g(ci.place), kind);
    if (r2) out.push(r2);
  }
  return out;
}
/* .ics: events with their dates, repeating weekly or daily events expanded (up to a year). */
function scICS(text) {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const out = [];
  let ev = null;
  const val = (v) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  const when = (p, v) => {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
    if (!m) return null;
    if (!m[4]) return { d: new Date(+m[1], +m[2] - 1, +m[3]), allDay: true };
    const d = m[7] ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    return { d, allDay: false };
  };
  const hm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  for (const ln of lines) {
    if (ln === 'BEGIN:VEVENT') { ev = { ex: new Set() }; continue; }
    if (!ev) continue;
    if (ln === 'END:VEVENT') {
      if (ev.start && ev.summary) {
        const first = ev.start, dur = ev.end ? ev.end.d - first.d : 0;
        const add = (d) => {
          if (ev.ex.has(dateKey(d))) return;
          if (first.allDay) {
            const days = Math.max(1, Math.min(14, Math.round(dur / 864e5) || 1));
            for (let i = 0; i < days; i++) { const r = scRow(dateKey(addDays(d, i)), '', '', ev.summary, ev.loc); if (r) out.push(r); }
          } else { const e = new Date(d.getTime() + dur); const r = scRow(dateKey(d), hm(d), dur ? hm(e) : '', ev.summary, ev.loc, kind); if (r) out.push(r); }
        };
        // A timed item that repeats is a class; a one-off one (a talk, prom, graduation) is an event
        const kind = first.allDay ? '' : scKind(ev.summary, !!ev.rrule);
        const rr = ev.rrule ? Object.fromEntries(ev.rrule.split(';').map((x) => x.split('='))) : null;
        if (rr && (rr.FREQ === 'WEEKLY' || rr.FREQ === 'DAILY')) {
          const until = rr.UNTIL ? when('', rr.UNTIL).d : addDays(first.d, 366);
          const count = rr.COUNT ? +rr.COUNT : 500, step = Math.max(1, +(rr.INTERVAL || 1));
          const days = rr.BYDAY ? rr.BYDAY.split(',').map((x) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(x.slice(-2))) : [first.d.getDay()];
          let n = 0;
          for (let d = new Date(first.d), i = 0; d <= until && n < count && i < 800; d = addDays(d, 1), i++) {
            d.setHours(first.d.getHours(), first.d.getMinutes(), 0, 0);
            const wk = Math.floor(i / 7);
            const ok = rr.FREQ === 'DAILY' ? i % step === 0 : wk % step === 0 && days.includes(d.getDay());
            if (ok) { add(new Date(d)); n++; }
          }
        } else add(first.d);
      }
      ev = null; continue;
    }
    const i = ln.indexOf(':');
    if (i < 0) continue;
    const name = ln.slice(0, i).split(';')[0].toUpperCase(), v = ln.slice(i + 1);
    if (name === 'DTSTART') ev.start = when(ln.slice(0, i), v);
    else if (name === 'DTEND') ev.end = when(ln.slice(0, i), v);
    else if (name === 'SUMMARY') ev.summary = val(v);
    else if (name === 'LOCATION') ev.loc = val(v);
    else if (name === 'RRULE') ev.rrule = v;
    else if (name === 'EXDATE') v.split(',').forEach((x) => { const w = when('', x); if (w) ev.ex.add(dateKey(w.d)); });
  }
  return out;
}
/* PDF: text lines rebuilt from pdf.js text positions (same height = same line, left to right). */
const scScript = (src) => new Promise((resolve, reject) => { const el = document.createElement('script'); el.src = src; el.onload = resolve; el.onerror = reject; document.head.append(el); });
async function scPDF(file) {
  if (!window.pdfjsLib) await scScript('vendor/pdfjs/pdf.min.js');
  const lib = window.pdfjsLib;
  if (location.protocol === 'file:') {
    // Opened straight from a folder: browsers won't start a worker there, so pdf.js runs on the page
    if (!window.pdfjsWorker) await scScript('vendor/pdfjs/pdf.worker.min.js');
  } else lib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.js', location.href).href;
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const lines = [];
  for (let n = 1; n <= Math.min(doc.numPages, 40); n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let r = rows.find((q) => Math.abs(q.y - y) < 3);
      if (!r) { r = { y, parts: [] }; rows.push(r); }
      r.parts.push({ x, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y).forEach((r) => lines.push(r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ')));
  }
  return lines;
}

async function schoolRead(file) {
  const name = file.name || 'calendar';
  if (file.size > 25 * 1024 * 1024) { toast('That file is over 25 MB'); return; }
  let rows = [];
  try {
    if (/\.pdf$/i.test(name) || file.type === 'application/pdf') { toast('Reading the PDF…'); rows = scFromLines(await scPDF(file)); }
    else if (/\.ics$/i.test(name) || file.type === 'text/calendar') rows = scICS(await file.text());
    else rows = scCSV(await file.text());
  } catch (err) {
    toast('Couldn\u2019t read that file. Try a CSV or .ics export of the calendar.');
    return;
  }
  rows.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  if (!rows.length) { toast(/\.pdf$/i.test(name) ? 'No dates found in that PDF. A scanned (photo) PDF has no text to read: try a CSV or .ics export.' : 'No dates found in that file'); return; }
  SC.rows = rows.slice(0, 600); SC.name = name.slice(0, 80);
  renderSchoolReview();
  $('#school-dialog').showModal();
}
function renderSchoolReview() {
  const counts = {};
  SC.rows.forEach((r) => { if (r.on) counts[r.kind] = (counts[r.kind] || 0) + 1; });
  const on = SC.rows.filter((r) => r.on).length;
  $('#school-summary').textContent = `Found ${SC.rows.length} dated item${SC.rows.length === 1 ? '' : 's'} in ${SC.name}. ` +
    Object.entries(counts).map(([k, n]) => `${n} ${(n === 1 ? SC_ONE : SC_MANY)[k]}`).join(', ') + '. Untick or fix anything that\u2019s wrong.';
  $('#school-add').textContent = `Add ${on} item${on === 1 ? '' : 's'}`;
  $('#school-add').disabled = !on;
  const kindSel = (r) => h('select', { 'aria-label': 'Kind', onchange: (e) => { r.kind = e.target.value; renderSchoolReview(); } },
    ...Object.entries(SCHOOL_KINDS).map(([k, [ic, name]]) => h('option', { value: k, selected: r.kind === k }, ic + ' ' + name)));
  $('#school-rows').replaceChildren(...SC.rows.map((r) => h('li', { class: 'sc-row' + (r.on ? '' : ' off') },
    h('input', { type: 'checkbox', checked: r.on, 'aria-label': 'Include ' + r.title, onchange: (e) => { r.on = e.target.checked; renderSchoolReview(); } }),
    h('input', { type: 'date', value: r.date, 'aria-label': 'Date', onchange: (e) => { if (e.target.value) r.date = e.target.value; } }),
    h('input', { type: 'time', value: r.time, 'aria-label': 'Start time', onchange: (e) => { r.time = e.target.value; } }),
    h('input', { class: 'grow', value: r.title, maxlength: '140', 'aria-label': 'Title', onchange: (e) => { r.title = e.target.value.trim().slice(0, 140) || r.title; } }),
    kindSel(r))));
}
function schoolAdd() {
  const area = AREA_KEYS.includes($('#school-area').value) ? $('#school-area').value : '';
  const asTasks = $('#school-tasks').checked;
  const imp = uid(), rows = SC.rows.filter((r) => r.on);
  let nSchool = 0, nTask = 0;
  withUndo(`Added ${rows.length} item${rows.length === 1 ? '' : 's'} from ${SC.name}`, ['school', 'tasks'], () => {
    for (const r of rows) {
      if (asTasks && (r.kind === 'exam' || r.kind === 'due')) {
        state.tasks.push(newTask({ text: r.title, due: r.date, time: r.time, remind: 1440, area, priority: r.kind === 'exam' ? 'high' : 'normal' }));
        nTask++;
      } else {
        state.school.push({ id: uid(), imp, src: SC.name, date: r.date, time: TIME_RE.test(r.time) ? r.time : '', end: TIME_RE.test(r.end) ? r.end : '', title: r.title, kind: r.kind, place: r.place, area, updatedAt: Date.now() });
        nSchool++;
      }
    }
  });
  $('#school-dialog').close();
  if (nTask) toast(`${nSchool} on the calendar, ${nTask} exam and due-date task${nTask === 1 ? '' : 's'} with reminders`);
}
function schoolOn(day) {
  return scoped(state.school || []).filter((x) => x.date === day).sort((a, b) => (a.time || '00').localeCompare(b.time || '00'));
}
function schoolLabel(x) { return SCHOOL_KINDS[x.kind][0] + ' ' + x.title; }
function renderSchool() {
  const day = typeof calSelected !== 'undefined' ? calSelected : dateKey();
  const list = $('#cal-school-list');
  if (!list) return;
  const items = schoolOn(day);
  list.replaceChildren(...items.map((x) => h('li', { class: 'sc-item ' + x.kind },
    h('span', { class: 'time' }, x.time ? formatTime(x.time) : 'All day'),
    h('span', { class: 'grow' }, schoolLabel(x), (x.end || x.place) ? h('span', { class: 'muted small' }, (x.end ? ' · until ' + formatTime(x.end) : '') + (x.place ? ' · ' + x.place : '')) : null),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + x.title, onclick: () => withUndo('Removed ' + x.title, ['school'], () => { state.school = state.school.filter((y) => y !== x); }) }, '✕'))));
  if (!items.length) list.append(h('li', { class: 'empty' }, 'No classes or school dates on this day.'));
  // Each import, with a way to take it all back out
  const groups = new Map();
  for (const x of state.school || []) { const g = groups.get(x.imp) || { src: x.src, n: 0, last: '' }; g.n++; if (x.date > g.last) g.last = x.date; groups.set(x.imp, g); }
  $('#school-imports').replaceChildren(...[...groups].map(([imp, g]) => h('li', {},
    h('span', { class: 'grow' }, `${g.src || 'Imported calendar'} · ${g.n} item${g.n === 1 ? '' : 's'}`),
    h('button', { class: 'link', type: 'button', onclick: () => withUndo(`Removed ${g.src || 'the imported calendar'}`, ['school'], () => { state.school = state.school.filter((y) => y.imp !== imp); }) }, 'Remove all'))));
}
function wireSchool() {
  const file = $('#school-file');
  if (!file) return;
  $('#school-import').addEventListener('click', () => file.click());
  file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; if (f) schoolRead(f); });
  $('#school-area').replaceChildren(...areaOptions('No area'));
  $('#school-add').addEventListener('click', schoolAdd);
  $('#school-cancel').addEventListener('click', () => $('#school-dialog').close());
  $('#school-all').addEventListener('click', () => { const on = !SC.rows.every((r) => r.on); SC.rows.forEach((r) => { r.on = on; }); renderSchoolReview(); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireSchool); else wireSchool();
