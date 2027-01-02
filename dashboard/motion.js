/* Chadwick Core: motion and living details.
   - renderSky(blocks): the Today's schedule sky follows the clock (dawn, day, golden hour,
     night), with the sun or moon on an arc, stars at night, and the day's blocks as pins.
   - renderTop3Sun(p): a sun rises over a horizon as Top 3 priorities are done (p = 0..1).
   - animateView(view): cards and tiles rise in, one after another, when a page opens.
   - Spark bursts on checking something off, tile tilt toward the pointer, drifting motes.
   app.js calls the first three through typeof guards, so the dashboard works without this file.
   Every moving part is switched off by the CSS when the device asks for reduced motion. */
'use strict';

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ---------------- Living sky ---------------- */
const SKY_START = 5 * 60, SKY_END = 23 * 60; // pins and the "now" marker span 5:00 to 23:00
const SUN_UP = 6 * 60, SUN_DOWN = 20 * 60;   // the sun's arc; the moon has the rest of the night

function skyPhase(m) {
  if (m < 5 * 60) return ['night', 'Night'];
  if (m < 7 * 60) return ['dawn', 'Sunrise'];
  if (m < 17 * 60) return ['day', 'Daytime'];
  if (m < 19 * 60 + 30) return ['dusk', 'Golden hour'];
  return ['night', 'Night'];
}
// Point on the arc drawn in index.html (quadratic from (2,40) via (50,-36) to (98,40), viewBox 100x40)
function arcPoint(t) {
  const u = 1 - t;
  return { x: u * u * 2 + 2 * u * t * 50 + t * t * 98, y: u * u * 40 + 2 * u * t * -36 + t * t * 40 };
}
// toMin(hhmm) comes from app.js (loaded first)
const dayX = (m) => 3 + Math.min(1, Math.max(0, (m - SKY_START) / (SKY_END - SKY_START))) * 94;

function makeStars(box) {
  if (box.childElementCount) return;
  for (let i = 0; i < 26; i++) {
    const s = document.createElement('span');
    s.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
    s.style.setProperty('--y', (Math.random() * 62).toFixed(1) + '%');
    s.style.setProperty('--d', (Math.random() * 4).toFixed(2) + 's');
    s.style.setProperty('--s', (1 + Math.random() * 1.6).toFixed(1) + 'px');
    box.append(s);
  }
}

let skyBlocks = [];
function renderSky(blocks) {
  const sky = document.getElementById('day-sky');
  if (!sky) return;
  if (blocks) skyBlocks = blocks;
  makeStars(sky.querySelector('.sky-stars'));
  const now = new Date();
  const m = now.getHours() * 60 + now.getMinutes();
  const [phase, label] = skyPhase(m);
  sky.dataset.phase = phase;

  const isSun = m >= SUN_UP && m < SUN_DOWN;
  const t = isSun ? (m - SUN_UP) / (SUN_DOWN - SUN_UP) : (((m - SUN_DOWN + 1440) % 1440) / (1440 - (SUN_DOWN - SUN_UP)));
  const p = arcPoint(Math.min(1, Math.max(0, t)));
  const body = sky.querySelector('.sky-body');
  body.classList.toggle('moon', !isSun);
  body.style.setProperty('--bx', p.x.toFixed(2) + '%');
  body.style.setProperty('--by', (8 + (p.y / 40) * 62).toFixed(2) + '%'); // the arc fills 8%..70% of the sky's height

  sky.querySelector('.sky-now').style.setProperty('--nx', dayX(m).toFixed(2) + '%');
  sky.querySelector('.sky-phase').textContent = `${label} · ${now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;

  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  let current = -1;
  skyBlocks.forEach((b, i) => { if (b.time <= hhmm) current = i; });
  const next = skyBlocks.findIndex((b) => b.time > hhmm);
  sky.querySelector('.sky-pins').replaceChildren(...skyBlocks.map((b, i) => {
    const [hh, mm] = b.time.split(':').map(Number);
    const pin = document.createElement('span');
    pin.className = 'sky-pin' + (i === current ? ' now' : i < current ? ' past' : '') + (i === next ? ' next' : '');
    pin.style.setProperty('--px', dayX(hh * 60 + mm).toFixed(2) + '%');
    pin.title = `${typeof formatTime === 'function' ? formatTime(b.time) : b.time} ${b.label}`;
    const nextFar = next >= 0 && (current < 0 || Math.abs(dayX(toMin(skyBlocks[next].time)) - dayX(toMin(skyBlocks[current].time))) > 22);
    if (i === current || (i === next && nextFar)) {
      const tag = document.createElement('span');
      tag.className = 'sky-pin-label';
      tag.textContent = b.label;
      pin.append(tag);
    }
    return pin;
  }));
}

/* ---------------- Top 3 sunrise meter ---------------- */
let top3Last = -1;
function renderTop3Sun(p) {
  const meter = document.querySelector('.top3-meter');
  if (!meter) return;
  meter.style.setProperty('--p', p.toFixed(3));
  meter.classList.toggle('complete', p >= 1);
  if (top3Last >= 0 && p > top3Last) { meter.classList.remove('bump'); void meter.offsetWidth; meter.classList.add('bump'); }
  top3Last = p;
  if (typeof renderWeek === 'function') renderWeek();
}

/* ---------------- Your week ----------------
   A grid of the week (Monday to Sunday) with three rows: tasks done, focus minutes and
   Top 3. Tasks come from their done times (synced); focus minutes and Top 3 reset each
   day, so a small log of them is kept on this device (secondbrain.weeklog, 60 days). */
const WEEKLOG_KEY = 'secondbrain.weeklog';
const WEEK_GOALS = { tasks: 5, focus: 120, top3: 3 };
function readWeekLog() {
  try { const v = JSON.parse(localStorage.getItem(WEEKLOG_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function logToday() {
  if (typeof state === 'undefined') return readWeekLog();
  const log = readWeekLog();
  const key = state.focus.date || dateKey();
  const top3 = state.top3.date === key ? state.top3.done.filter((d, i) => d && state.top3.items[i].trim()).length : 0;
  const top3Set = state.top3.date === key ? state.top3.items.filter((x) => x.trim()).length : 0;
  const prev = log[key] || {};
  log[key] = { focus: Math.max(prev.focus || 0, state.focus.minutes || 0), top3: top3, top3Set: top3Set };
  const cutoff = dateKey(addDays(new Date(), -60));
  for (const k of Object.keys(log)) if (k < cutoff) delete log[k];
  try { localStorage.setItem(WEEKLOG_KEY, JSON.stringify(log)); } catch { /* storage unavailable */ }
  return log;
}
/* Rolling numbers: digits roll like an odometer to their new value. The real text stays in
   the element (each digit is kept, transparent, under a rolling strip of 0-9 drawn by CSS),
   so screen readers, copying and tests read the plain number. */
function rollNumber(el, text) {
  if (!el) return;
  text = String(text);
  const prev = el.dataset.roll;
  el.dataset.roll = text;
  if (prev === text && el.textContent === text) return;
  if (REDUCED.matches || !/\d/.test(text)) { el.textContent = text; return; }
  const digits = text.replace(/\D/g, ''), was = (prev || '').replace(/\D/g, '');
  const spans = []; let j = 0;
  el.replaceChildren(...[...text].map((c) => {
    if (!/\d/.test(c)) return document.createTextNode(c);
    const s = document.createElement('span');
    s.className = 'odo-d'; s.textContent = c;
    s.style.setProperty('--d', was[was.length - digits.length + j++] || '0');
    spans.push([s, c]);
    return s;
  }));
  void el.offsetWidth; // start from the old digits, then roll
  for (const [s, c] of spans) s.style.setProperty('--d', c);
}
function countUp(el, to, suffix = '') { rollNumber(el, to + suffix); }
function renderWeek() {
  renderRings();
  const grid = document.getElementById('week-grid');
  if (!grid || typeof state === 'undefined') return;
  const log = logToday();
  const today = dateKey();
  const now = new Date();
  const monday = addDays(now, -((now.getDay() + 6) % 7));
  const days = [...Array(7)].map((_, i) => addDays(monday, i));
  const keys = days.map((d) => dateKey(d));
  const tasksBy = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const t of state.tasks) if (t.done && t.doneAt) { const k = dateKey(new Date(t.doneAt)); if (k in tasksBy) tasksBy[k]++; }
  const rows = [
    { id: 'tasks', label: 'Tasks', unit: 'done', val: (k) => tasksBy[k], goal: () => WEEK_GOALS.tasks },
    { id: 'focus', label: 'Focus', unit: 'min', val: (k) => (log[k] && log[k].focus) || 0, goal: () => WEEK_GOALS.focus },
    { id: 'top3', label: 'Top 3', unit: 'of 3', val: (k) => (log[k] && log[k].top3) || 0, goal: (k) => (log[k] && log[k].top3Set) || WEEK_GOALS.top3 },
  ];
  let earned = 0, possible = 0;
  if (grid.dataset.week !== keys[0] || grid.childElementCount !== 8 + rows.length * 8) {
    // Build the grid once a week; later renders only move the bars, so they grow smoothly.
    const cells = [h('span', { class: 'wk-corner' })];
    days.forEach((d) => cells.push(h('span', { class: 'wk-day' }, d.toLocaleDateString(undefined, { weekday: 'short' }))));
    for (const r of rows) {
      cells.push(h('span', { class: 'wk-label' }, r.label));
      keys.forEach((k, i) => {
        const cell = h('span', { class: 'wk-cell wk-' + r.id, dataset: { row: r.id, i } }, h('span', { class: 'wk-fill' }));
        cell.style.setProperty('--f', 0);
        cell.style.setProperty('--i', i);
        cells.push(cell);
      });
    }
    grid.replaceChildren(...cells);
    grid.dataset.week = keys[0];
    void grid.offsetWidth; // let the bars start empty, then grow
  }
  const dayEls = grid.querySelectorAll('.wk-day');
  keys.forEach((k, i) => dayEls[i].classList.toggle('today', k === today));
  for (const r of rows) {
    grid.querySelectorAll(`.wk-cell[data-row="${r.id}"]`).forEach((cell, i) => {
      const k = keys[i], v = r.val(k), g = r.goal(k), f = Math.min(1, g ? v / g : 0);
      const future = k > today;
      if (!future) { earned += f; possible += 1; }
      cell.classList.toggle('future', future);
      cell.classList.toggle('today', k === today);
      cell.classList.toggle('full', f >= 1);
      cell.title = `${days[i].toLocaleDateString(undefined, { weekday: 'long' })}: ${v} ${r.unit}`;
      cell.style.setProperty('--f', f.toFixed(3));
    });
  }
  const totTasks = keys.reduce((a, k) => a + tasksBy[k], 0);
  const totFocus = keys.reduce((a, k) => a + ((log[k] && log[k].focus) || 0), 0);
  const totTop3 = keys.reduce((a, k) => a + ((log[k] && log[k].top3) || 0), 0);
  const stats = document.getElementById('week-stats');
  if (!stats.childElementCount) {
    for (const [id, label] of [['tasks', 'tasks done'], ['focus', 'focus minutes'], ['top3', 'Top 3 wins']]) {
      stats.append(h('div', { class: 'wk-stat wk-' + id }, h('strong', { id: 'wk-n-' + id }, '0'), h('span', { class: 'small muted' }, label)));
    }
  }
  countUp(document.getElementById('wk-n-tasks'), totTasks);
  countUp(document.getElementById('wk-n-focus'), totFocus);
  countUp(document.getElementById('wk-n-top3'), totTop3);
  countUp(document.getElementById('week-pct'), possible ? Math.round((earned / possible) * 100) : 0, '%');
  grid.setAttribute('aria-label', `This week: ${totTasks} tasks done, ${totFocus} focus minutes, ${totTop3} Top 3 priorities done.`);
}

/* ---------------- Today's rings ----------------
   Three ring gauges in the "Your day" card: tasks done today, focus minutes and Top 3,
   against the same daily goals as "Your week". Each ring fills as the day goes on. */
const RING_WAS = {}; // which rings were full at the last render, so a ring celebrates only when it fills
function celebrateRing(el) {
  if (REDUCED.matches) return;
  const dial = el.querySelector('.dring-dial');
  dial.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: .4 }, { transform: 'scale(1)' }], { duration: 650, easing: 'cubic-bezier(.2,1.6,.4,1)' });
  for (let i = 0; i < 14; i++) {
    const s = document.createElement('span');
    s.className = 'dring-spark';
    const a = (i / 14) * Math.PI * 2 + Math.random() * .3, d = 26 + Math.random() * 18;
    s.style.setProperty('--dx', (Math.cos(a) * d).toFixed(1) + 'px');
    s.style.setProperty('--dy', (Math.sin(a) * d).toFixed(1) + 'px');
    if (i % 3 === 0) s.classList.add('alt');
    dial.append(s);
    s.addEventListener('animationend', () => s.remove());
  }
}
function renderRings() {
  const box = document.getElementById('day-rings');
  if (!box || typeof state === 'undefined') return;
  const today = dateKey();
  const log = readWeekLog()[today] || {};
  const tasks = state.tasks.filter((t) => t.done && t.doneAt && dateKey(new Date(t.doneAt)) === today).length;
  const focus = state.focus.date === today ? state.focus.minutes : 0;
  const top3Set = state.top3.date === today ? state.top3.items.filter((x) => x.trim()).length : 0;
  const top3 = state.top3.date === today ? state.top3.done.filter((d, i) => d && state.top3.items[i].trim()).length : (log.top3 || 0);
  const rings = [
    { id: 'tasks', label: 'Tasks', v: tasks, goal: WEEK_GOALS.tasks, text: String(tasks), title: `${tasks} of ${WEEK_GOALS.tasks} tasks done today` },
    { id: 'focus', label: 'Focus', v: focus, goal: WEEK_GOALS.focus, text: focus >= 60 ? `${Math.floor(focus / 60)}h${focus % 60 ? String(focus % 60).padStart(2, '0') : ''}` : `${focus}m`, title: `${focus} of ${WEEK_GOALS.focus} focus minutes today` },
    { id: 'top3', label: 'Top 3', v: top3, goal: top3Set || 3, text: `${top3}/${top3Set || 3}`, title: top3Set ? `${top3} of ${top3Set} Top 3 priorities done` : 'No Top 3 set for today yet' },
  ];
  const NS = 'http://www.w3.org/2000/svg';
  if (box.childElementCount !== rings.length) {
    box.replaceChildren(...rings.map((r) => {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '0 0 40 40'); svg.setAttribute('class', 'dring-svg'); svg.setAttribute('aria-hidden', 'true');
      for (const cls of ['dring-track', 'dring-fill']) {
        const c = document.createElementNS(NS, 'circle');
        c.setAttribute('cx', '20'); c.setAttribute('cy', '20'); c.setAttribute('r', '16');
        c.setAttribute('pathLength', '100'); c.setAttribute('class', cls);
        if (cls === 'dring-fill') { c.setAttribute('stroke-dasharray', '100 100'); c.setAttribute('stroke-dashoffset', '100'); c.setAttribute('transform', 'rotate(-90 20 20)'); }
        svg.append(c);
      }
      return h('div', { class: 'dring dring-' + r.id, id: 'dring-' + r.id },
        h('span', { class: 'dring-dial' }, svg, h('span', { class: 'dring-val' })),
        h('span', { class: 'dring-label' }, r.label));
    }));
    void box.offsetWidth; // start empty, then fill
  }
  for (const r of rings) {
    const el = document.getElementById('dring-' + r.id);
    const f = Math.min(1, r.goal ? r.v / r.goal : 0);
    el.querySelector('.dring-fill').style.setProperty('stroke-dashoffset', String(Math.round((1 - f) * 1000) / 10));
    rollNumber(el.querySelector('.dring-val'), r.text);
    if (f >= 1 && RING_WAS[r.id] === false) celebrateRing(el);
    RING_WAS[r.id] = f >= 1;
    el.classList.toggle('full', f >= 1);
    el.title = r.title;
  }
  box.setAttribute('aria-label', 'Today: ' + rings.map((r) => r.title).join(', '));
}

/* ---------------- Page entrance ---------------- */
function animateView(view) {
  const section = document.getElementById('view-' + view);
  if (!section || REDUCED.matches) return;
  const items = [...section.querySelectorAll('.dayline, .tile, .grid > .card, .proj-col, .mm-card, .yt-hub')].slice(0, 16);
  items.forEach((el, i) => el.style.setProperty('--i', i));
  section.classList.remove('view-enter');
  void section.offsetWidth; // restart the animation
  section.classList.add('view-enter');
  clearTimeout(section._enterTimer);
  section._enterTimer = setTimeout(() => section.classList.remove('view-enter'), 1200);
}

/* ---------------- Spark burst on checking something off ---------------- */
function burst(el) {
  if (REDUCED.matches) return;
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  const box = document.createElement('div');
  box.className = 'burst';
  box.setAttribute('aria-hidden', 'true');
  box.style.left = r.left + r.width / 2 + 'px';
  box.style.top = r.top + r.height / 2 + 'px';
  const ring = document.createElement('span');
  ring.className = 'burst-ring';
  box.append(ring);
  for (let i = 0; i < 10; i++) {
    const s = document.createElement('span');
    s.className = 'spark' + (i % 3 === 0 ? ' alt' : '');
    s.style.setProperty('--a', (i * 36 + Math.random() * 18) + 'deg');
    s.style.setProperty('--d', (22 + Math.random() * 18).toFixed(0) + 'px');
    box.append(s);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 900);
}
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t instanceof HTMLInputElement && t.type === 'checkbox' && t.checked && t.closest('li, .top3')) burst(t);
}, true); // capture: runs before the app re-renders the list

/* ---------------- Tiles tilt toward the pointer ---------------- */
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || REDUCED.matches) return;
  const tile = e.target.closest && e.target.closest('.tile');
  if (!tile) return;
  const r = tile.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
  tile.style.setProperty('--ry', (x * 10).toFixed(2) + 'deg');
  tile.style.setProperty('--rx', (-y * 10).toFixed(2) + 'deg');
  tile.style.setProperty('--gx', ((x + 0.5) * 100).toFixed(0) + '%');
  tile.style.setProperty('--gy', ((y + 0.5) * 100).toFixed(0) + '%');
});
document.addEventListener('pointerout', (e) => {
  const tile = e.target.closest && e.target.closest('.tile');
  if (tile && !tile.contains(e.relatedTarget)) { tile.style.setProperty('--rx', '0deg'); tile.style.setProperty('--ry', '0deg'); }
});

/* ---------------- Drifting motes (shown on Volcano and Ember) ---------------- */
function makeAmbient() {
  if (document.querySelector('.ambient')) return;
  const box = document.createElement('div');
  box.className = 'ambient';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 18; i++) {
    const s = document.createElement('span');
    s.style.setProperty('--x', (Math.random() * 100).toFixed(1) + 'vw');
    s.style.setProperty('--drift', ((Math.random() - 0.5) * 120).toFixed(0) + 'px');
    s.style.setProperty('--dur', (16 + Math.random() * 18).toFixed(1) + 's');
    s.style.setProperty('--delay', (-Math.random() * 30).toFixed(1) + 's');
    s.style.setProperty('--size', (2 + Math.random() * 3).toFixed(1) + 'px');
    box.append(s);
  }
  document.body.prepend(box);
}

/* ---------------- Start ---------------- */
makeAmbient();
if (typeof renderSchedule === 'function') renderSchedule(); else renderSky([]);
if (typeof renderTop3 === 'function') renderTop3();
renderWeek();
if (typeof showView === 'function') animateView((location.hash.slice(1) || 'today'));


/* ---------------- Spotlight cards ----------------
   With a mouse, a soft glow follows the pointer across whichever card it is over. */
(() => {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let lit = null, ev = null, queued = false;
  const paint = () => {
    queued = false;
    const c = REDUCED.matches || !ev.target.closest ? null : ev.target.closest('.card');
    if (lit && lit !== c) lit.classList.remove('lit');
    lit = c;
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (ev.clientX - r.left).toFixed(0) + 'px');
    c.style.setProperty('--my', (ev.clientY - r.top).toFixed(0) + 'px');
    c.classList.add('lit');
  };
  document.addEventListener('pointermove', (e) => { ev = e; if (!queued) { queued = true; requestAnimationFrame(paint); } }, { passive: true });
  document.addEventListener('pointerleave', () => { if (lit) lit.classList.remove('lit'); lit = null; });
})();

/* ---------------- Typewriter greeting ----------------
   On the first visit of the day (per device), "Good morning" types itself out on Today. */
let greetTyping = false;
function typeGreeting() {
  const el = document.getElementById('greeting');
  if (!el || REDUCED.matches || (location.hash && location.hash !== '#today')) return;
  const KEY = 'secondbrain.greetTyped', today = dateKey();
  try { if (localStorage.getItem(KEY) === today) return; localStorage.setItem(KEY, today); } catch { return; }
  const text = el.textContent, name = document.getElementById('greet-name');
  if (!text) return;
  greetTyping = true;
  el.textContent = '';
  el.classList.add('typing');
  if (name) name.classList.add('tw-wait');
  let i = 0;
  const step = () => {
    el.textContent = text.slice(0, ++i);
    if (i < text.length) { setTimeout(step, 45 + Math.random() * 65); return; }
    greetTyping = false;
    setTimeout(() => { el.classList.remove('typing'); if (name) name.classList.remove('tw-wait'); }, 900);
  };
  setTimeout(step, 450);
}
window.addEventListener('load', () => setTimeout(typeGreeting, 150));
