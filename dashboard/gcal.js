/* Google Calendar, read only. Signs in with the same Google client ID as the YouTube connection
   (ent.js) but asks only for permission to read calendars. Events from the calendars you pick show on
   the calendar, the day panel and Today's "Your day" strip with a source badge. They are not copied
   into your tasks ("Make a task" does that for one event) and nothing is ever changed in Google.
   The sign-in token stays in memory only. Event names and times are kept on this device so they show
   between visits; they are not synced to other devices. Research and decisions:
   docs/time-management-research.md, round 5.
   Uses app.js (h, $, state, commit, toast, dateKey, addDays, parseDateKey, formatTime, newTask, openTask,
   scope helpers), ent.js (ytaId, ytaLs, ytaLoadGis, YTA_ID_RE, YTA_ID_KEY), family.js (famById, personFilter). */
'use strict';

const GC = { token: '', exp: 0, client: null, busy: false, timer: 0, err: '' };
const GC_KEY = 'secondbrain.gcal';
const GC_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const GC_API = 'https://www.googleapis.com/calendar/v3/';
const GC_MAX = 4000; // events kept on this device
const GC_COLOR_RE = /^#[0-9a-f]{6}$/i;
const GC_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const gcClean = (v, n = 160) => String(v == null ? '' : v).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim().slice(0, n);
const gcHHMM = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');

/* ---- What's kept on this device: calendars with your choices, and their events ---- */
function gcNormCal(c) {
  if (!c || typeof c.id !== 'string' || !c.id || c.id.length > 300) return null;
  return {
    id: c.id, name: gcClean(c.name, 80) || 'Calendar', color: GC_COLOR_RE.test(c.color) ? c.color : '#74a6ff',
    on: c.on !== false, primary: !!c.primary,
    who: typeof c.who === 'string' && /^(me|[\w-]{1,64})?$/.test(c.who) ? c.who : '',
    area: AREA_KEYS.includes(c.area) ? c.area : '',
  };
}
function gcNormEv(e) {
  if (!e || typeof e.id !== 'string' || typeof e.cal !== 'string' || !GC_DATE_RE.test(e.date)) return null;
  const time = /^\d{2}:\d{2}$/.test(e.time) ? e.time : '';
  return {
    id: e.id.slice(0, 200), cal: e.cal.slice(0, 300), title: gcClean(e.title, 160) || '(No title)', date: e.date,
    endDate: GC_DATE_RE.test(e.endDate) && e.endDate >= e.date ? e.endDate : e.date,
    time, end: time && /^\d{2}:\d{2}$/.test(e.end) ? e.end : '',
    place: gcClean(e.place, 200), note: gcClean(e.note, 600),
    link: typeof e.link === 'string' && /^https:\/\/(www\.)?google\.com\/calendar\//.test(e.link) ? e.link.slice(0, 500) : '',
  };
}
function gcLoad() {
  try {
    const d = JSON.parse(ytaLs.get(GC_KEY) || 'null');
    if (!d || !Array.isArray(d.cals)) return { at: 0, name: '', cals: [], events: [] };
    return { at: Number(d.at) || 0, name: gcClean(d.name, 120), cals: d.cals.map(gcNormCal).filter(Boolean).slice(0, 60), events: (d.events || []).map(gcNormEv).filter(Boolean).slice(0, GC_MAX) };
  } catch { return { at: 0, name: '', cals: [], events: [] }; }
}
let gcData = gcLoad();
function gcSave() { ytaLs.set(GC_KEY, JSON.stringify(gcData)); }
const gcCal = (id) => gcData.cals.find((c) => c.id === id) || null;

/* An event shows when its calendar is ticked and it passes the Work/Personal switch and the person filter */
function gcVisible(ev) {
  const c = gcCal(ev.cal);
  if (!c || !c.on) return false;
  if (!inScope({ area: c.area })) return false;
  const pf = typeof personFilter !== 'undefined' ? personFilter : '';
  if (!pf || (pf !== 'me' && typeof famById === 'function' && !famById(pf))) return true;
  const who = c.who || 'me';
  return who === pf;
}
function gcEventsOn(day) {
  return gcData.events.filter((e) => e.date <= day && e.endDate >= day && gcVisible(e))
    .sort((a, b) => (a.time ? 1 : 0) - (b.time ? 1 : 0) || a.time.localeCompare(b.time) || a.title.localeCompare(b.title));
}
const gcWhen = (e) => (e.time ? formatTime(e.time) + (e.end ? '–' + formatTime(e.end) : '') : 'All day');

// An event you already made a task from shows once, as the task
const gcMade = (e) => state.tasks.some((t) => t.text === e.title && t.due === e.date && t.time === e.time);

/* ---- Hooks used by the calendar, its day panel and Today's strip (app.js) ---- */
function gcalCalItems(key) {
  return gcEventsOn(key).filter((e) => !gcMade(e)).map((e) => {
    const c = gcCal(e.cal);
    const el = h('span', { class: 'cal-item gcal', title: `${gcWhen(e)} ${e.title} (Google: ${c.name})`, onclick: (ev) => { ev.stopPropagation(); openGcalEvent(e); } },
      e.time ? formatTime(e.time) + ' ' + e.title : e.title);
    el.style.setProperty('--pc', c.color);
    return el;
  });
}
function gcalDayline(day) {
  return gcEventsOn(day).filter((e) => e.time && e.date === day && !gcMade(e)).map((e) => {
    const start = toMin(e.time), end = e.end ? Math.max(start + 15, toMin(e.end)) : start + 60;
    return { kind: 'gcal', label: '📅 ' + e.title, time: e.time, start, end, color: gcCal(e.cal).color };
  });
}
function renderGcalDay(day) {
  const list = $('#cal-gcal-list'), head = $('#cal-gcal-head');
  if (!list) return;
  const connected = gcData.cals.length > 0;
  list.hidden = head.hidden = !connected;
  if (!connected) return;
  const evs = gcEventsOn(day);
  list.replaceChildren(...(evs.length ? evs.map((e) => {
    const c = gcCal(e.cal);
    const li = h('li', { class: 'gcal-row' },
      h('span', { class: 'time' }, e.time ? formatTime(e.time) : 'All day'),
      h('button', { type: 'button', class: 'link gcal-open', onclick: () => openGcalEvent(e) }, e.title),
      h('span', { class: 'gcal-badge', title: 'From Google Calendar: ' + c.name }, c.name));
    li.style.setProperty('--pc', c.color);
    return li;
  }) : [h('li', { class: 'empty' }, 'Nothing from Google on this day.')]));
}

/* ---- Event details ---- */
function openGcalEvent(e) {
  const c = gcCal(e.cal) || { name: 'Google Calendar', color: '#74a6ff', who: '', area: '' };
  const d = parseDateKey(e.date);
  const dateTxt = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) +
    (e.endDate !== e.date ? ' – ' + parseDateKey(e.endDate).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '');
  const who = c.who && c.who !== 'me' && typeof famById === 'function' && famById(c.who);
  const made = gcMade(e) && state.tasks.find((t) => t.text === e.title && t.due === e.date && t.time === e.time);
  const dlg = $('#gcal-event');
  const sw = h('span', { class: 'person-dot', 'aria-hidden': 'true' });
  sw.style.setProperty('--pc', c.color);
  $('#gcal-event-body').replaceChildren(
    h('h3', {}, e.title),
    h('p', { class: 'gcal-when' }, dateTxt, ' · ', gcWhen(e)),
    h('p', { class: 'muted small gcal-src' }, sw, ' From Google Calendar: ', c.name, who ? ` · ${who.emoji ? who.emoji + ' ' : ''}${who.name}` : ''),
    e.place ? h('p', {}, '📍 ', e.place) : '',
    e.note ? h('p', { class: 'gcal-note' }, e.note) : '',
    h('p', { class: 'muted small' }, 'Read only. Change it in Google Calendar and it updates here at the next refresh.'),
    h('div', { class: 'dialog-actions' },
      e.link ? h('a', { class: 'ghost btn-link', href: e.link, target: '_blank', rel: 'noopener noreferrer' }, 'Open in Google Calendar') : '',
      h('span', { class: 'grow' }),
      made ? h('button', { type: 'button', class: 'ghost', onclick: () => { dlg.close(); openTask(made.id); } }, '✓ Task made: open it')
        : h('button', { type: 'button', class: 'ghost', onclick: () => {
          const t = newTask({ text: e.title, due: e.date, time: e.time, area: c.area, for: who ? [who.id] : [] });
          state.tasks.push(t); commit(); dlg.close(); toast('Task made from the Google event'); openTask(t.id);
        } }, 'Make a task'),
      h('button', { type: 'button', class: 'primary', onclick: () => dlg.close() }, 'Close')));
  if (!dlg.open) dlg.showModal();
}

/* ---- Sign-in and fetching ---- */
async function gcalConnect(silent) {
  const id = ytaId();
  if (!YTA_ID_RE.test(id)) { if (!silent) toast('Paste your Google client ID first'); renderGcalDialog(); return; }
  if (location.protocol === 'file:') { toast('Google sign-in needs the dashboard served (Docker at localhost:8080, or the Claude link)'); return; }
  try { await ytaLoadGis(); } catch { toast('Couldn\u2019t reach Google sign-in. Check the connection and try again.'); return; }
  if (!GC.client || GC.client._id !== id) {
    GC.client = google.accounts.oauth2.initTokenClient({
      client_id: id, scope: GC_SCOPE,
      callback: (r) => {
        if (r && r.access_token && google.accounts.oauth2.hasGrantedAllScopes(r, GC_SCOPE)) {
          GC.token = r.access_token; GC.exp = Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60000;
          gcalFetchAll();
        } else toast('Sign-in didn\u2019t give read access to your calendars');
      },
      error_callback: (e) => { if (e && e.type !== 'popup_closed') toast('Sign-in didn\u2019t finish' + (e.type === 'popup_failed_to_open' ? ': allow pop-ups for this page' : '')); },
    });
    GC.client._id = id;
  }
  GC.client.requestAccessToken({ prompt: gcData.cals.length ? '' : 'consent' });
}
function gcalDisconnect(forget) {
  if (GC.token && window.google && google.accounts) google.accounts.oauth2.revoke(GC.token, () => {});
  GC.token = ''; GC.exp = 0; clearInterval(GC.timer); GC.timer = 0;
  if (forget) { gcData = { at: 0, name: '', cals: [], events: [] }; ytaLs.del(GC_KEY); toast('Google events removed from this device'); }
  gcalChanged();
}
async function gcGet(path, params = {}) {
  const u = new URL(GC_API + path);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + GC.token } });
  if (r.status === 401) { GC.token = ''; throw new Error('expired'); }
  if (!r.ok) throw new Error('http ' + r.status);
  return r.json();
}
function gcFromGoogle(e, calId) {
  if (!e || e.status === 'cancelled' || !e.start) return null;
  const s = e.start, en = e.end || {};
  let date, endDate, time = '', end = '';
  if (s.dateTime) {
    const a = new Date(s.dateTime), b = new Date(en.dateTime || s.dateTime);
    if (isNaN(a)) return null;
    date = dateKey(a); time = gcHHMM(a);
    endDate = isNaN(b) ? date : dateKey(new Date(b.getTime() - 1)); // ends at midnight = the day before
    if (endDate < date) endDate = date;
    end = !isNaN(b) && dateKey(b) === date ? gcHHMM(b) : '';
  } else if (GC_DATE_RE.test(s.date)) {
    date = s.date;
    endDate = GC_DATE_RE.test(en.date) ? dateKey(addDays(parseDateKey(en.date), -1)) : date; // Google's end date is the day after
    if (endDate < date) endDate = date;
  } else return null;
  return gcNormEv({ id: String(e.id || ''), cal: calId, title: e.summary, date, endDate, time, end, place: e.location, note: e.description, link: e.htmlLink });
}
async function gcalFetchAll() {
  if (!GC.token || GC.busy) return;
  GC.busy = true; GC.err = ''; renderGcalDialog();
  try {
    const list = [];
    let page = '';
    do {
      const j = await gcGet('users/me/calendarList', { minAccessRole: 'reader', maxResults: '250', ...(page ? { pageToken: page } : {}) });
      list.push(...(j.items || []));
      page = j.nextPageToken || '';
    } while (page && list.length < 250);
    const prev = new Map(gcData.cals.map((c) => [c.id, c]));
    const cals = list.filter((c) => !c.deleted).map((c) => {
      const old = prev.get(c.id);
      return gcNormCal({ id: c.id, name: c.summaryOverride || c.summary, color: c.backgroundColor, primary: c.primary,
        on: old ? old.on : !/#holiday@|#contacts@|#weeknum@/.test(c.id), who: old ? old.who : '', area: old ? old.area : '' });
    }).filter(Boolean).sort((a, b) => (b.primary ? 1 : 0) - (a.primary ? 1 : 0) || a.name.localeCompare(b.name)).slice(0, 60);
    const from = addDays(new Date(), -31), to = addDays(new Date(), 366);
    from.setHours(0, 0, 0, 0);
    const events = [];
    for (const c of cals.filter((x) => x.on)) {
      let tok = '';
      do {
        const j = await gcGet(`calendars/${encodeURIComponent(c.id)}/events`, {
          singleEvents: 'true', orderBy: 'startTime', timeMin: from.toISOString(), timeMax: to.toISOString(), maxResults: '2500',
          fields: 'items(id,status,summary,location,description,start,end,htmlLink),nextPageToken', ...(tok ? { pageToken: tok } : {}),
        });
        for (const e of j.items || []) { const n = gcFromGoogle(e, c.id); if (n) events.push(n); }
        tok = j.nextPageToken || '';
      } while (tok && events.length < GC_MAX);
      if (events.length >= GC_MAX) break;
    }
    const primary = cals.find((c) => c.primary);
    gcData = { at: Date.now(), name: primary ? primary.name : '', cals, events: events.slice(0, GC_MAX) };
    gcSave();
    if (!GC.timer) GC.timer = setInterval(() => { if (GC.token && Date.now() < GC.exp && document.visibilityState === 'visible') gcalFetchAll(); }, 15 * 60 * 1000);
  } catch (e) {
    GC.err = e.message === 'expired' ? 'Google sign-in ran out. Click Refresh to sign in again.'
      : /403/.test(e.message) ? 'Google refused. Turn on the "Google Calendar API" for your Google Cloud project (step 2 below).'
        : 'Couldn\u2019t load your calendars. Check the connection and try again.';
    toast(GC.err);
  }
  GC.busy = false;
  gcalChanged();
}
// Toggling a calendar on fetches it if signed in; off just hides it
function gcalSetCal(c, patch) {
  const wasOn = c.on;
  Object.assign(c, patch);
  gcSave();
  if (patch.on && !wasOn && GC.token && Date.now() < GC.exp) gcalFetchAll();
  else gcalChanged();
}
function gcalChanged() {
  renderGcalDialog();
  if (typeof renderCalKinds === 'function') renderCalKinds(); // the Google chip appears once connected
  if (typeof renderAll === 'function') renderAll();
}

/* ---- Settings dialog ---- */
function gcAgo(t) {
  if (!t) return 'never';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function openGcal() { const d = $('#gcal-dialog'); if (!d.open) d.showModal(); renderGcalDialog(); }
function renderGcalDialog() {
  const btn = $('#gcal-btn');
  if (btn) {
    $('#gcal-btn-sub').textContent = gcData.cals.length ? gcAgo(gcData.at) : '';
    btn.classList.toggle('on', gcData.cals.length > 0);
  }
  const body = $('#gcal-body');
  if (!body || !$('#gcal-dialog').open && body.childElementCount) return;
  const live = GC.token && Date.now() < GC.exp;
  const hasId = YTA_ID_RE.test(ytaId());
  const fam = typeof state !== 'undefined' ? state.family : [];
  const idInput = h('input', { id: 'gcal-id', class: 'grow', value: ytaId(), placeholder: '1234567890-abc….apps.googleusercontent.com', 'aria-label': 'Google client ID', spellcheck: 'false' });
  body.replaceChildren(
    h('p', { class: 'gcal-status' + (GC.err ? ' err' : '') }, GC.busy ? 'Loading your calendars…'
      : GC.err || (gcData.cals.length ? `${live ? 'Connected' : 'Showing the copy from'} · last synced ${gcAgo(gcData.at)} · ${gcData.events.length} events` : 'Not connected yet.')),
    !hasId ? h('div', { class: 'gcal-setup' },
      h('p', { class: 'muted small' }, 'Uses the same Google client ID as the YouTube connection on the Entertainment tab. Paste it here if you haven\u2019t yet.'),
      h('div', { class: 'row' }, idInput, h('button', { type: 'button', class: 'ghost', onclick: () => {
        const v = idInput.value.trim();
        if (!YTA_ID_RE.test(v)) { toast('That doesn\u2019t look like a Google client ID'); return; }
        if (!ytaLs.set(YTA_ID_KEY, v)) YTA.idMem = v;
        renderGcalDialog();
      } }, 'Save'))) : '',
    h('div', { class: 'row gcal-actions' },
      h('button', { type: 'button', class: 'primary', disabled: GC.busy || !hasId, onclick: () => (live ? gcalFetchAll() : gcalConnect()) },
        GC.busy ? 'Loading…' : gcData.cals.length ? '↻ Refresh now' : 'Connect Google Calendar'),
      live ? h('button', { type: 'button', class: 'ghost', onclick: () => gcalDisconnect(false) }, 'Sign out') : '',
      gcData.cals.length ? h('button', { type: 'button', class: 'ghost danger', onclick: () => gcalDisconnect(true) }, 'Remove from this device') : ''),
    gcData.cals.length ? h('div', { class: 'gcal-cals' },
      h('h4', { class: 'sub' }, 'Calendars'),
      h('ul', { class: 'gcal-cal-list' }, ...gcData.cals.map((c) => {
        const dot = h('span', { class: 'person-dot', 'aria-hidden': 'true' });
        dot.style.setProperty('--pc', c.color);
        const whoSel = h('select', { 'aria-label': `Whose calendar is ${c.name}`, onchange: (e) => gcalSetCal(c, { who: e.target.value }) },
          h('option', { value: '' }, 'Mine'), ...fam.map((p) => h('option', { value: p.id }, (p.emoji ? p.emoji + ' ' : '') + p.name)));
        whoSel.value = c.who && (c.who === 'me' || fam.some((p) => p.id === c.who)) ? (c.who === 'me' ? '' : c.who) : '';
        const areaSel = h('select', { 'aria-label': `Work or personal for ${c.name}`, onchange: (e) => gcalSetCal(c, { area: e.target.value }) },
          h('option', { value: '' }, 'Both sides'), h('option', { value: 'work' }, '💼 Work'), h('option', { value: 'personal' }, '🙂 Personal'), h('option', { value: 'family' }, '👪 Family'));
        areaSel.value = c.area;
        const n = gcData.events.filter((e) => e.cal === c.id).length;
        return h('li', { class: 'gcal-cal' + (c.on ? '' : ' off') },
          h('label', { class: 'check gcal-cal-name' }, h('input', { type: 'checkbox', checked: c.on, onchange: (e) => gcalSetCal(c, { on: e.target.checked }) }), dot,
            h('span', {}, c.name, c.primary ? h('span', { class: 'muted small' }, ' · main') : '', c.on ? h('span', { class: 'muted small' }, ` · ${n}`) : '')),
          whoSel, areaSel);
      })),
      h('p', { class: 'muted small' }, 'Tick the calendars to show. "Whose" links a calendar to a family member for the person filter; the side links it to the Work / Personal switch.')) : '',
    h('details', { class: 'gcal-help' + (hasId && gcData.cals.length ? '' : ''), open: !gcData.cals.length },
      h('summary', {}, 'One-time setup in Google'),
      h('ol', { class: 'small' },
        h('li', {}, 'Open console.cloud.google.com and pick the same project you made for YouTube.'),
        h('li', {}, 'APIs & Services → Library → search "Google Calendar API" → Enable.'),
        h('li', {}, 'Google Auth Platform → Data access → Add or remove scopes → tick ".../auth/calendar.readonly" → Update → Save. (In Testing mode your account must be listed under Audience → Test users, as for YouTube.)'),
        h('li', {}, 'Back here, click Connect and allow "See your calendars". Nothing in Google can be changed from the dashboard.')),
      h('p', { class: 'muted small' }, 'A school or sports feed: add its link in Google Calendar (Other calendars → + → From URL) and it comes through here. Google refreshes those feeds on its own schedule.')),
    h('p', { class: 'muted small' }, 'Sign-in lasts about an hour, refreshing every 15 minutes while you\u2019re here. After that the last copy keeps showing until you click Refresh. Event names and times are kept on this device only.'));
}

function initGcal() {
  $('#gcal-btn').addEventListener('click', openGcal);
  $('#gcal-done').addEventListener('click', () => $('#gcal-dialog').close());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && GC.token && Date.now() < GC.exp && Date.now() - gcData.at > 10 * 60 * 1000) gcalFetchAll(); });
  renderGcalDialog();
}
initGcal();
