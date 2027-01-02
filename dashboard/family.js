/* Family members: a short list of people, each with a name, an emoji and a colour.
   Tasks and appointments can be "for" one or more of them (task.for = ['me', '<id>', …]; empty means
   just you). Their colour shows as a dot on Today, the calendar and the "Your day" strip, and a person
   filter narrows Today and the calendar. Research and decisions: docs/time-management-research.md, round 4.
   Uses app.js (h, $, $$, state, commit, toast, uid, withUndo, PERSON_COLORS, PERSON_COLOR_KEYS). */
'use strict';

const PERSON_KEY = 'secondbrain.person'; // the person filter, this device only
let personFilter = (() => { try { return localStorage.getItem(PERSON_KEY) || ''; } catch { return ''; } })();

const famById = (id) => state.family.find((p) => p.id === id) || null;
function personColor(id) { const p = famById(id); return p ? PERSON_COLORS[p.color] : 'var(--accent)'; }
function personLabel(id) { if (id === 'me') return 'Me'; const p = famById(id); return p ? (p.emoji ? p.emoji + ' ' : '') + p.name : ''; }
function findPerson(name) {
  const n = String(name || '').toLowerCase();
  if (!n) return null;
  if (n === 'me' || n === 'myself') return { id: 'me', name: 'Me' };
  return state.family.find((p) => p.name.toLowerCase() === n) || state.family.find((p) => p.name.toLowerCase().startsWith(n)) || null;
}
const forOthers = (t) => (t.for || []).filter((id) => id !== 'me' && famById(id));
/* "👧 " in front of an appointment on the day strip, when it's someone else's */
function personPrefix(t) { const o = forOthers(t); return o.length ? o.map((id) => famById(id).emoji || famById(id).name[0]).join('') + ' ' : ''; }

function personDots(t, compact) {
  const o = forOthers(t);
  if (!o.length) return null;
  const names = o.map((id) => famById(id).name).join(', ') + ((t.for || []).includes('me') ? ' and me' : '');
  return h('span', { class: 'person-dots' + (compact ? ' compact' : ''), title: 'For ' + names, 'aria-label': 'For ' + names },
    ...o.slice(0, 3).map((id) => {
      const p = famById(id);
      const d = h('span', { class: 'person-dot' }, compact ? '' : (p.emoji || p.name[0].toUpperCase()));
      d.style.setProperty('--pc', PERSON_COLORS[p.color]);
      return d;
    }));
}

/* ---- Person filter (Today's tasks and the calendar) ---- */
function personOk(t) {
  if (!personFilter || (personFilter !== 'me' && !famById(personFilter))) return true;
  const f = t.for || [];
  return personFilter === 'me' ? !f.length || f.includes('me') : f.includes(personFilter);
}
function setPersonFilter(id) {
  personFilter = personFilter === id ? '' : id;
  try { if (personFilter) localStorage.setItem(PERSON_KEY, personFilter); else localStorage.removeItem(PERSON_KEY); } catch { /* this visit only */ }
}
function personChips(rerender) {
  if (!state.family.length) return [];
  const chip = (id, label, color) => {
    const on = personFilter === id;
    const b = h('button', { type: 'button', class: 'slicer person-chip' + (on ? ' active' : ''), 'aria-pressed': String(on), title: on ? 'Show everyone' : 'Only ' + label.replace(/^\S+ /, ''),
      onclick: () => { setPersonFilter(id); rerender(); if (typeof renderAll === 'function') renderAll(); } }, h('span', { class: 'person-dot', 'aria-hidden': 'true' }), label);
    b.style.setProperty('--pc', color);
    return b;
  };
  return [h('span', { class: 'slicers-label muted small person-sep' }, 'Who'), chip('me', 'Me', 'var(--accent)'),
    ...state.family.map((p) => chip(p.id, (p.emoji ? p.emoji + ' ' : '') + p.name, PERSON_COLORS[p.color]))];
}

/* ---- "For" in the task editor ---- */
let teFor = [];
function renderTeFor(t) {
  teFor = [...(t.for || [])];
  drawTeFor();
}
function drawTeFor() {
  const box = $('#te-for');
  if (!box) return;
  const people = [{ id: 'me', name: 'Me', emoji: '', color: '' }, ...state.family];
  box.replaceChildren(...people.map((p) => {
    const on = p.id === 'me' ? !teFor.length || teFor.includes('me') : teFor.includes(p.id);
    const b = h('button', { type: 'button', class: 'for-chip' + (on ? ' on' : ''), 'aria-pressed': String(on),
      onclick: () => {
        if (p.id === 'me') { teFor = on ? teFor.filter((x) => x !== 'me') : [...teFor, 'me']; if (!teFor.length) teFor = []; }
        else teFor = on ? teFor.filter((x) => x !== p.id) : [...teFor, p.id];
        // "Me" alone is the same as nobody chosen
        if (teFor.length === 1 && teFor[0] === 'me') teFor = [];
        drawTeFor();
      } }, h('span', { class: 'person-dot', 'aria-hidden': 'true' }), (p.emoji ? p.emoji + ' ' : '') + p.name);
    b.style.setProperty('--pc', p.id === 'me' ? 'var(--accent)' : PERSON_COLORS[p.color]);
    return b;
  }), h('button', { type: 'button', class: 'link small', onclick: () => openFamily() }, state.family.length ? 'Edit family…' : '+ Add family members'));
}
function readTeFor() {
  const others = teFor.filter((x) => x !== 'me' && famById(x));
  if (!others.length) return [];
  return teFor.includes('me') ? ['me', ...others] : others;
}

/* ---- Family dialog ---- */
function openFamily() {
  renderFamily();
  const d = $('#family-dialog');
  if (!d.open) d.showModal();
  $('#fam-name').focus();
}
function renderFamily() {
  $('#fam-list').replaceChildren(...(state.family.length ? state.family.map((p) => {
    const sw = h('span', { class: 'person-dot big', 'aria-hidden': 'true' }, p.emoji || p.name[0].toUpperCase());
    sw.style.setProperty('--pc', PERSON_COLORS[p.color]);
    const n = state.tasks.filter((t) => !t.done && (t.for || []).includes(p.id)).length;
    return h('li', { class: 'fam-row' }, sw,
      h('input', { value: p.name, maxlength: '40', 'aria-label': 'Name', onchange: (e) => { const v = e.target.value.trim(); if (v) { p.name = v.slice(0, 40); commit(); renderFamily(); } } }),
      h('input', { value: p.emoji, maxlength: '4', class: 'fam-emoji', 'aria-label': 'Emoji', placeholder: '🙂', onchange: (e) => { p.emoji = e.target.value.trim().slice(0, 8); commit(); renderFamily(); } }),
      colorPicker(p.color, (c) => { p.color = c; commit(); renderFamily(); }),
      h('span', { class: 'muted small fam-count' }, n ? `${n} open` : ''),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Remove ' + p.name, title: 'Remove',
        onclick: () => withUndo(`Removed ${p.name}`, ['family', 'tasks'], () => {
          state.family = state.family.filter((x) => x !== p);
          for (const t of state.tasks) if (t.for) { t.for = t.for.filter((x) => x !== p.id); if (!t.for.length || (t.for.length === 1 && t.for[0] === 'me')) delete t.for; }
          if (personFilter === p.id) setPersonFilter(p.id);
          renderFamily();
        }) }, '✕'));
  }) : [h('li', { class: 'empty muted' }, 'No one yet. Add the people whose appointments you keep track of.')]));
}
function colorPicker(current, onPick) {
  return h('span', { class: 'color-pick', role: 'radiogroup', 'aria-label': 'Colour' }, ...PERSON_COLOR_KEYS.map((c) => {
    const b = h('button', { type: 'button', class: 'swatch' + (c === current ? ' on' : ''), role: 'radio', 'aria-checked': String(c === current), 'aria-label': c, title: c, onclick: () => onPick(c) });
    b.style.setProperty('--pc', PERSON_COLORS[c]);
    return b;
  }));
}
let famNewColor = '';
function addFamily(e) {
  e.preventDefault();
  const name = $('#fam-name').value.trim();
  if (!name) return;
  if (state.family.length >= 20) { toast('Up to 20 people'); return; }
  if (findPerson(name) && findPerson(name).name.toLowerCase() === name.toLowerCase()) { toast(`${name} is already on the list`); return; }
  const used = new Set(state.family.map((p) => p.color));
  const color = famNewColor || PERSON_COLOR_KEYS.find((c) => !used.has(c)) || 'blue';
  state.family.push({ id: uid(), name: name.slice(0, 40), emoji: $('#fam-emoji').value.trim().slice(0, 8), color, createdAt: Date.now() });
  $('#fam-name').value = ''; $('#fam-emoji').value = ''; famNewColor = '';
  commit();
  renderFamily();
  if ($('#task-dialog').open) drawTeFor();
  toast(`Added ${name}`);
  $('#fam-name').focus();
}

function initFamily() {
  $('#fam-form').addEventListener('submit', addFamily);
  $('#fam-done').addEventListener('click', () => { $('#family-dialog').close(); if ($('#task-dialog').open) drawTeFor(); });
  $$('[data-open-family]').forEach((b) => b.addEventListener('click', openFamily));
}
initFamily();
