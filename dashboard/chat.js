/* Chat for Chadwick Core 2 OS: ask about your day and let the assistant add or tick off things.
   - Inside Claude the assistant is Claude (the page's "sample" capability; Claude asks you once).
   - Anywhere else it is Google Gemini, with your own API key kept on this device only.
   - The Notebooks tab keeps links to your Gemini notebooks (NotebookLM), saved as Research links
     so they sync like the rest. NotebookLM has no API for personal accounts and can't be shown
     inside another page, so they open in their own tab; "Copy my dashboard" gives you a summary
     to paste into a notebook as a source.
   Uses app.js globals: state, h, $, dateKey, uid, newTask, completeTask, commit, toast, safeUrl,
   AREA_KEYS, PRIORITIES, IN_CLAUDE. Nothing here is synced except what the tools add. */

const GEMINI_KEY = 'secondbrain.geminiKey';      // per device, never synced or exported
const GEMINI_MODEL_KEY = 'secondbrain.geminiModel';
const GEMINI_DEFAULT_MODEL = 'gemini-2.5-flash';
const NOTEBOOKLM = 'https://notebooklm.google.com/';
const chat = { open: false, tab: 'chat', busy: false, history: [], sample: null, engine: IN_CLAUDE ? 'claude' : 'gemini', abort: null };

const lsGet = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* private mode */ } };

/* ---------- What the assistant knows: a compact picture of the dashboard ---------- */
function chatContext() {
  const now = new Date(), today = dateKey();
  const open = state.tasks.filter((t) => !t.done)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '').localeCompare(b.time || ''))
    .slice(0, 60)
    .map((t) => ({ id: t.id, text: t.text, due: t.due || null, time: t.time || null, priority: t.priority, area: t.area || null, repeat: t.repeat || null }));
  const doneToday = state.tasks.filter((t) => t.done && t.doneAt && dateKey(new Date(t.doneAt)) === today).map((t) => t.text).slice(0, 20);
  const schedule = state.schedule.filter((b) => b.date >= today && b.date <= dateKey(new Date(now.getTime() + 6 * 864e5)))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 40).map((b) => ({ date: b.date, time: b.time, label: b.label }));
  const notes = state.notes.filter((n) => n.type !== 'archive').slice(-40).map((n) => ({ id: n.id, title: n.title, type: n.type, tags: n.tags }));
  const projects = (state.projects || []).filter((p) => p.status !== 'done').slice(0, 30)
    .map((p) => ({ name: p.name || p.title, status: p.status, due: p.due || null, area: p.area || null }));
  return {
    now: now.toLocaleString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
    today,
    top3: state.top3.items.map((text, i) => ({ slot: i + 1, text, done: !!state.top3.done[i] })),
    focusMinutesToday: state.focus.minutes || 0,
    openTasks: open, doneToday, schedule, notes, projects,
  };
}

const SYSTEM = [
  'You are the assistant built into Chadwick Core 2 OS, the user\'s personal dashboard for tasks, Top 3 priorities, a day schedule, notes ("second brain") and projects.',
  'Be brief, warm and practical. Use plain sentences or short lists, no headings, no tables.',
  'Answer from the dashboard data given below. When the user asks you to add, schedule, capture or finish something, call a tool; never claim a change you did not make with a tool.',
  'Dates are YYYY-MM-DD and times are 24-hour HH:MM. "Today" is the date in the data. To find something in a note\'s text, call search_notes.',
].join(' ');

/* ---------- Tools the assistant may use (each changes your data through the app's own functions) ---------- */
const CHAT_TOOLS = [
  {
    name: 'add_task', description: 'Add a task to the dashboard.',
    schema: { type: 'object', properties: {
      text: { type: 'string', description: 'What to do' },
      due: { type: 'string', description: 'Due date YYYY-MM-DD (optional)' },
      time: { type: 'string', description: 'Time HH:MM, 24-hour (optional)' },
      priority: { type: 'string', enum: ['high', 'normal', 'low'] },
      area: { type: 'string', enum: ['work', 'home', 'personal', 'family'] },
    }, required: ['text'] },
    run(a) {
      const text = String(a.text || '').trim(); if (!text) throw new Error('text is required');
      const due = /^\d{4}-\d{2}-\d{2}$/.test(a.due || '') ? a.due : '';
      const t = newTask({ text, due, time: a.time || '', priority: a.priority, area: a.area });
      state.tasks.push(t); commit();
      return { added: t.text, id: t.id, due: t.due || null, time: t.time || null };
    },
  },
  {
    name: 'complete_task', description: 'Mark an open task as done, by its id from openTasks.',
    schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run(a) {
      const t = state.tasks.find((x) => x.id === a.id && !x.done); if (!t) throw new Error('No open task with that id');
      completeTask(t, true);
      return { done: t.text };
    },
  },
  {
    name: 'add_schedule_block', description: 'Add a time block to the day schedule.',
    schema: { type: 'object', properties: {
      time: { type: 'string', description: 'HH:MM, 24-hour' }, label: { type: 'string' },
      date: { type: 'string', description: 'YYYY-MM-DD, default today' },
    }, required: ['time', 'label'] },
    run(a) {
      if (!/^\d{2}:\d{2}$/.test(a.time || '')) throw new Error('time must be HH:MM');
      const label = String(a.label || '').trim().slice(0, 120); if (!label) throw new Error('label is required');
      const date = /^\d{4}-\d{2}-\d{2}$/.test(a.date || '') ? a.date : dateKey();
      state.schedule.push({ id: uid(), date, time: a.time, label }); commit();
      return { scheduled: label, date, time: a.time };
    },
  },
  {
    name: 'set_top3', description: 'Set one of today\'s Top 3 priorities (slot 1, 2 or 3).',
    schema: { type: 'object', properties: { slot: { type: 'integer', enum: [1, 2, 3] }, text: { type: 'string' } }, required: ['slot', 'text'] },
    run(a) {
      const i = Number(a.slot) - 1; if (!(i >= 0 && i < 3)) throw new Error('slot must be 1, 2 or 3');
      state.top3.items[i] = String(a.text || '').slice(0, 140); commit();
      return { slot: i + 1, text: state.top3.items[i] };
    },
  },
  {
    name: 'capture_note', description: 'Save a note to the Brain inbox.',
    schema: { type: 'object', properties: { title: { type: 'string' }, body: { type: 'string' } }, required: ['title'] },
    run(a) {
      const title = String(a.title || '').trim().slice(0, 140); if (!title) throw new Error('title is required');
      const now = Date.now();
      state.notes.push({ id: uid(), title, body: String(a.body || '').slice(0, 5000), tags: [], type: 'inbox', pinned: false, createdAt: now, updatedAt: now });
      commit();
      return { captured: title };
    },
  },
  {
    name: 'search_notes', description: 'Search the user\'s notes (titles and text). Returns up to 5 matches with a snippet.',
    schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    run(a) {
      const words = String(a.query || '').toLowerCase().split(/\s+/).filter(Boolean);
      const hits = state.notes.filter((n) => { const s = (n.title + ' ' + n.body + ' ' + (n.tags || []).join(' ')).toLowerCase(); return words.every((w) => s.includes(w)); });
      return { matches: hits.slice(0, 5).map((n) => ({ title: n.title, type: n.type, snippet: (n.body || '').slice(0, 500) })) };
    },
  },
];
const CHANGES = new Set(['add_task', 'complete_task', 'add_schedule_block', 'set_top3', 'capture_note']);
function runTool(name, args) {
  const tool = CHAT_TOOLS.find((t) => t.name === name);
  if (!tool) return { error: 'Unknown tool' };
  try { const r = tool.run(args || {}); if (CHANGES.has(name)) chatNote(toolLabel(name, r)); return r; } catch (e) { return { error: e.message }; }
}
function toolLabel(name, r) {
  switch (name) {
    case 'add_task': return `Added task: ${r.added}`;
    case 'complete_task': return `Done: ${r.done}`;
    case 'add_schedule_block': return `Scheduled ${r.time}: ${r.scheduled}`;
    case 'set_top3': return `Top 3 #${r.slot}: ${r.text}`;
    case 'capture_note': return `Saved to Inbox: ${r.captured}`;
    default: return '';
  }
}

/* ---------- Engines ---------- */
function promptFor(text) {
  return `${SYSTEM}\n\n<dashboard>\n${JSON.stringify(chatContext())}\n</dashboard>\n\nUser: ${text}`;
}

const priorTurns = () => chat.history.filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.pending).slice(-16);

async function askClaude(text, prior, onText) {
  // Memoryless: earlier turns go as plain messages, the newest carries the instructions and data.
  const msgs = prior.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));
  msgs.push({ role: 'user', content: promptFor(text) });
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  const tools = CHAT_TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.schema, execute: (input) => runTool(t.name, input) }));
  chat.abort = new AbortController();
  const r = await chat.sample(msgs, { tools, cache: false, modelTier: 'default', signal: chat.abort.signal, onText: ({ text: whole }) => onText(whole) });
  return r.text;
}

async function askGemini(text, prior, onText) {
  const key = lsGet(GEMINI_KEY);
  if (!key) throw Object.assign(new Error('Add your Gemini API key first (⚙ in the chat header).'), { code: 'no_key' });
  const model = (lsGet(GEMINI_MODEL_KEY) || GEMINI_DEFAULT_MODEL).replace(/[^a-z0-9.\-]/gi, '');
  const contents = prior.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));
  while (contents.length && contents[0].role !== 'user') contents.shift();
  contents.push({ role: 'user', parts: [{ text: `<dashboard>\n${JSON.stringify(chatContext())}\n</dashboard>\n\n${text}` }] });
  const tools = [{ functionDeclarations: CHAT_TOOLS.map((t) => ({ name: t.name, description: t.description, parameters: t.schema })) }];
  chat.abort = new AbortController();
  for (let round = 0; round < 6; round++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', signal: chat.abort.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents, tools }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error?.message ? `Gemini: ${data.error.message}` : `Gemini answered ${res.status}`);
    const content = data.candidates?.[0]?.content;
    const parts = content?.parts || [];
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) { const out = parts.map((p) => p.text || '').join('').trim(); onText(out); return out || '(no answer)'; }
    contents.push(content);
    contents.push({ role: 'user', parts: calls.map((p) => ({ functionResponse: { name: p.functionCall.name, response: { result: runTool(p.functionCall.name, p.functionCall.args) } } })) });
  }
  return 'I stopped after several steps. Check the dashboard for what changed.';
}

/* ---------- UI ---------- */
function icon(id) { const s = h('span', { class: 'chat-ic', 'aria-hidden': 'true' }); s.innerHTML = `<svg class="ic"><use href="#${id}"/></svg>`; return s; }
function chatEngineReady() { return chat.engine === 'claude' ? !!chat.sample : !!lsGet(GEMINI_KEY); }

function chatNote(text) {
  if (!text) return;
  const i = chat.history.findIndex((m) => m.pending);
  chat.history.splice(i < 0 ? chat.history.length : i, 0, { role: 'note', text });
  renderChatLog();
}

function renderChatLog() {
  const log = $('#chat-log'); if (!log) return;
  const items = chat.history.map((m) => (m.pending && m.text === '…'
    ? h('div', { class: 'chat-msg assistant pending', role: 'status', 'aria-label': 'Thinking…' }, // loading shimmer until the first words arrive
      h('span', { class: 'skel skel-l1', 'aria-hidden': 'true' }), h('span', { class: 'skel skel-l2', 'aria-hidden': 'true' }))
    : h('div', { class: 'chat-msg ' + (m.role === 'note' ? 'chat-act' : m.role) + (m.pending ? ' pending' : '') }, m.role === 'note' ? '✓ ' + m.text : m.text)));
  if (!chat.history.length) {
    items.push(h('div', { class: 'chat-empty' },
      h('p', {}, chat.engine === 'claude' ? 'Ask Claude about your day, or have it add things for you.' : 'Ask Gemini about your day, or have it add things for you.'),
      h('div', { class: 'chat-suggest' }, ...['What\'s on my plate today?', 'Plan my afternoon around my tasks', 'Add "call the dentist" tomorrow at 10:00', 'What did I get done today?']
        .map((s) => h('button', { type: 'button', class: 'chip', onclick: () => { if (chatEngineReady()) sendChat(s); else { $('#chat-settings').hidden = false; $('#gemini-key').focus(); } } }, s)))));
  }
  log.replaceChildren(...items);
  log.scrollTop = log.scrollHeight;
}

function renderChatStatus() {
  const s = $('#chat-status'); if (!s) return;
  const ready = chatEngineReady();
  s.textContent = chat.engine === 'claude'
    ? (chat.sample ? 'Claude · answers use your dashboard data' : 'Connecting to Claude…')
    : (ready ? `Gemini · ${lsGet(GEMINI_MODEL_KEY) || GEMINI_DEFAULT_MODEL}` : 'Gemini · add your API key with ⚙');
  $('#chat-input').disabled = !ready || chat.busy;
  $('#chat-send').disabled = !ready || chat.busy;
  $('#chat-settings-btn').hidden = chat.engine !== 'gemini';
}

async function sendChat(text) {
  text = String(text || '').trim();
  if (!text || chat.busy || !chatEngineReady()) return;
  chat.busy = true;
  const prior = priorTurns();
  chat.history.push({ role: 'user', text });
  const reply = { role: 'assistant', text: '…', pending: true };
  chat.history.push(reply);
  renderChatLog(); renderChatStatus();
  const onText = (whole) => {
    reply.text = whole || '…';
    const el = document.querySelector('#chat-log .chat-msg.pending');
    if (el) { el.textContent = reply.text; el.removeAttribute('role'); el.removeAttribute('aria-label'); $('#chat-log').scrollTop = 1e9; }
  };
  try {
    const out = chat.engine === 'claude' ? await askClaude(text, prior, onText) : await askGemini(text, prior, onText);
    reply.text = out || (reply.text === '…' ? 'Done.' : reply.text);
  } catch (e) {
    reply.role = 'error';
    reply.text = e?.name === 'AbortError' ? 'Stopped.'
      : e?.code === 'not_granted' ? 'Claude calls aren\'t allowed for this page. Allow them when Claude asks, then try again.'
      : e?.code === 'rate_limited' ? 'Claude is busy for a moment. Try again shortly.'
      : (e?.message || 'Something went wrong.');
  } finally {
    reply.pending = false;
    chat.busy = false; chat.abort = null;
    renderChatLog(); renderChatStatus();
    if (chat.open) $('#chat-input').focus();
  }
}

/* Notebooks: Research links in the "notebook" category */
function notebookLinks() { return state.resources.filter((r) => r.category === 'notebook'); }

function dashboardSummaryText() {
  const c = chatContext();
  const lines = [`Chadwick Core 2 OS summary, ${c.now}`, '', 'Top 3:'];
  c.top3.forEach((t) => lines.push(`  ${t.slot}. ${t.text || '(empty)'}${t.done ? ' (done)' : ''}`));
  lines.push('', 'Open tasks:');
  c.openTasks.forEach((t) => lines.push(`  - ${t.text}${t.due ? ` (due ${t.due}${t.time ? ' ' + t.time : ''})` : ''}${t.priority === 'high' ? ' [high]' : ''}`));
  lines.push('', 'Schedule, next 7 days:');
  c.schedule.forEach((b) => lines.push(`  - ${b.date} ${b.time} ${b.label}`));
  lines.push('', 'Active projects:');
  c.projects.forEach((p) => lines.push(`  - ${p.name} (${p.status}${p.due ? ', due ' + p.due : ''})`));
  lines.push('', 'Notes:');
  state.notes.filter((n) => n.type !== 'archive').slice(-40).forEach((n) => lines.push(`  - ${n.title}${n.body ? ': ' + n.body.replace(/\s+/g, ' ').slice(0, 300) : ''}`));
  return lines.join('\n');
}

function renderNotebooks() {
  const list = $('#nb-list'); if (!list) return;
  const items = notebookLinks().map((r) => {
    const link = safeUrl(r.url);
    return h('li', {},
      icon('i-brain'),
      link ? h('a', { class: 'title', href: link, target: '_blank', rel: 'noopener noreferrer' }, r.title) : h('span', { class: 'title' }, r.title),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + r.title, onclick: () => { state.resources = state.resources.filter((x) => x !== r); commit(); renderNotebooks(); } }, '✕'));
  });
  if (!items.length) items.push(h('li', { class: 'empty' }, 'Paste a notebook\'s link from NotebookLM to keep it here.'));
  list.replaceChildren(...items);
}

async function copySummary() {
  const text = dashboardSummaryText();
  try { await navigator.clipboard.writeText(text); toast('Dashboard summary copied. Paste it into NotebookLM as a source.'); }
  catch {
    const box = $('#nb-summary'); box.hidden = false; box.value = text; box.focus(); box.select();
    toast('Select all and copy the summary below');
  }
}

function setChatTab(tab) {
  chat.tab = tab;
  for (const b of document.querySelectorAll('.chat-tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  $('#chat-pane-chat').hidden = tab !== 'chat';
  $('#chat-pane-nb').hidden = tab !== 'nb';
  if (tab === 'nb') renderNotebooks();
}

function toggleChat(open = !chat.open) {
  chat.open = open;
  $('#chat-panel').hidden = !open;
  $('#chat-fab').setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('chat-open', open);
  if (open) { renderChatLog(); renderChatStatus(); if (chat.tab === 'chat' && !$('#chat-input').disabled) $('#chat-input').focus(); }
}

function buildChat() {
  const fab = h('button', { id: 'chat-fab', class: 'chat-fab', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'chat-panel', title: 'Chat (Ctrl+J)', onclick: () => toggleChat() });
  fab.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-chat"/></svg><span>Ask</span>';

  const panel = h('aside', { id: 'chat-panel', class: 'chat-panel', 'aria-label': 'Chat', hidden: true },
    h('header', { class: 'chat-head' },
      h('div', { class: 'chat-tabs', role: 'tablist' },
        h('button', { type: 'button', role: 'tab', dataset: { tab: 'chat' }, 'aria-selected': 'true', onclick: () => setChatTab('chat') }, 'Chat'),
        h('button', { type: 'button', role: 'tab', dataset: { tab: 'nb' }, 'aria-selected': 'false', onclick: () => setChatTab('nb') }, 'Notebooks')),
      h('button', { id: 'chat-settings-btn', class: 'icon-btn', type: 'button', title: 'Gemini settings', 'aria-label': 'Gemini settings', onclick: () => { const s = $('#chat-settings'); s.hidden = !s.hidden; if (!s.hidden) $('#gemini-key').focus(); } }, '⚙'),
      h('button', { class: 'icon-btn', type: 'button', title: 'Clear chat', 'aria-label': 'Clear chat', onclick: () => { chat.abort?.abort(); chat.history = []; renderChatLog(); } }, '⟲'),
      h('button', { class: 'icon-btn', type: 'button', title: 'Close', 'aria-label': 'Close chat', onclick: () => toggleChat(false) }, '✕')),
    h('section', { id: 'chat-pane-chat', class: 'chat-pane' },
      h('form', { id: 'chat-settings', class: 'chat-settings', hidden: true, onsubmit: (e) => {
        e.preventDefault();
        lsSet(GEMINI_KEY, $('#gemini-key').value.trim());
        lsSet(GEMINI_MODEL_KEY, $('#gemini-model').value.trim());
        $('#chat-settings').hidden = true; renderChatStatus(); renderChatLog();
        toast(lsGet(GEMINI_KEY) ? 'Gemini key saved on this device' : 'Gemini key removed');
      } },
        h('label', {}, 'Gemini API key', h('input', { id: 'gemini-key', type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste your key from Google AI Studio' })),
        h('label', {}, 'Model', h('input', { id: 'gemini-model', type: 'text', spellcheck: 'false', placeholder: GEMINI_DEFAULT_MODEL })),
        h('p', { class: 'muted small' }, 'Get a free key at aistudio.google.com → Get API key. It stays in this browser only: it is never synced, exported or sent anywhere but Google. Leave it empty and save to remove it.'),
        h('button', { class: 'primary', type: 'submit' }, 'Save')),
      h('div', { id: 'chat-log', class: 'chat-log', role: 'log', 'aria-live': 'polite' }),
      h('form', { class: 'chat-form', onsubmit: (e) => { e.preventDefault(); const i = $('#chat-input'); const v = i.value; i.value = ''; sendChat(v); } },
        h('textarea', { id: 'chat-input', rows: '1', placeholder: 'Ask anything, or "add a task…"', 'aria-label': 'Message', maxlength: '4000',
          onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.form.requestSubmit(); } } }),
        h('button', { id: 'chat-send', class: 'primary', type: 'submit' }, 'Send')),
      h('p', { id: 'chat-status', class: 'chat-status muted small' })),
    h('section', { id: 'chat-pane-nb', class: 'chat-pane nb-pane', hidden: true },
      h('p', { class: 'muted small' }, 'Your Gemini notebooks (NotebookLM). Google doesn\'t let other pages show or chat with them, so each one opens in its own tab, where you can chat with its sources.'),
      h('div', { class: 'nb-actions' },
        h('a', { class: 'primary nb-open', href: NOTEBOOKLM, target: '_blank', rel: 'noopener noreferrer' }, 'Open NotebookLM ↗'),
        h('button', { type: 'button', class: 'ghost', onclick: copySummary, title: 'Copy a text summary of your tasks, schedule, projects and notes' }, 'Copy my dashboard')),
      h('textarea', { id: 'nb-summary', class: 'nb-summary', rows: '6', readonly: true, hidden: true, 'aria-label': 'Dashboard summary' }),
      h('form', { class: 'nb-form', onsubmit: (e) => {
        e.preventDefault();
        const url = safeUrl(withScheme($('#nb-url').value || ''));
        const title = $('#nb-title').value.trim() || 'Notebook';
        if (!url) { toast('That link doesn\u2019t look right'); return; }
        state.resources.push({ id: uid(), title: title.slice(0, 140), url, category: 'notebook', createdAt: Date.now() });
        e.target.reset(); commit(); renderNotebooks(); toast('Notebook saved');
      } },
        h('input', { id: 'nb-title', type: 'text', placeholder: 'Name, e.g. Loss runs research', maxlength: '140', 'aria-label': 'Notebook name' }),
        h('input', { id: 'nb-url', type: 'url', placeholder: 'https://notebooklm.google.com/notebook/…', required: true, 'aria-label': 'Notebook link' }),
        h('button', { class: 'primary', type: 'submit' }, 'Save')),
      h('ul', { id: 'nb-list', class: 'list nb-list' })));

  document.body.append(fab, panel);
  $('#gemini-key').value = lsGet(GEMINI_KEY);
  $('#gemini-model').value = lsGet(GEMINI_MODEL_KEY);
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); toggleChat(); }
    else if (e.key === 'Escape' && chat.open && !document.querySelector('dialog[open]')) toggleChat(false);
  });
  renderChatStatus();

  if (chat.engine === 'claude') {
    window.claude.use('sample').then((s) => {
      chat.sample = s;
      if (!s) $('#chat-status') && ($('#chat-status').textContent = 'Chat isn\'t available in this view.');
      else renderChatStatus();
    }).catch(() => { /* stays unavailable */ });
  }
}

buildChat();
