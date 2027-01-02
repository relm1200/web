/* Mind Map → Hub: a second way to see everything on your plate.
   1. Hub network: a glowing core with your work in clusters around it (by area, by project or by
      when it's due). Each dot is a task or project step, colored by how it's doing.
   2. Focus panel: pick a cluster or a dot to see what it connects to (people, project, notes,
      next steps) as a small diagram, and a "what's at risk" list.
   3. People × projects: who is on which project, and how many open steps each person holds.
   Everything is built from your data each time; nothing new is stored except the grouping
   choice on this device. Uses app.js (h, $, $$, state, dateKey, parseDateKey, addDays, AREAS,
   AREA_KEYS, openTask, openNote, fmtEst), projects.js (getProject, openProject, allPeople,
   sameName, initials, avatarClass), mindmap.js (sv, MM, renderMindMap) and plan.js (stepSpan,
   computeLoad, workdaysFrom, capHours, fmtHrs, daysBetween, shortDay, PV, WL). */
'use strict';

const HB = { group: 'area', sel: null, drawn: false };
try { const g = localStorage.getItem('secondbrain.hubgroup'); if (['area', 'project', 'when'].includes(g)) HB.group = g; } catch { /* default */ }
const HB_STATUS = { late: 'Late', soon: 'Due soon', open: 'On track', nodate: 'No date', done: 'Done this week' };
let HB_W = 800, HB_HT = 500, HB_CX = 400, HB_CY = 250; // set per draw: wide, or tall on phones

/* ---------- Gather every open task and step as an item ---------- */
function hbItems() {
  const today = dateKey(), soon = dateKey(addDays(new Date(), 3)), weekAgo = Date.now() - 7 * 864e5;
  const status = (due, done, doneAt) => (done ? (doneAt > weekAgo ? 'done' : null) : !due ? 'nodate' : due < today ? 'late' : due <= soon ? 'soon' : 'open');
  const out = [];
  for (const t of scoped(state.tasks)) {
    const st = status(t.due, t.done, t.doneAt);
    if (st) out.push({ key: 't:' + t.id, kind: 'task', label: t.text, due: t.due, status: st, who: 'Me', area: t.area || '', est: t.est || 0, tid: t.id });
  }
  for (const p of scoped(state.projects)) {
    if (p.status === 'done') continue;
    for (const s of p.steps) {
      const st = status(s.due, s.done, s.doneAt);
      if (st) out.push({ key: 's:' + p.id + ':' + s.id, kind: 'step', label: s.text, due: s.due, status: st, who: s.who, area: p.area, est: s.est || 0, pid: p.id, sid: s.id, project: p.title });
    }
  }
  return out;
}
const hbOpen = (it) => (it.kind === 'task' ? openTask(it.tid) : openProject(it.pid));

/* ---------- Clusters for the chosen grouping ---------- */
function hbClusters(items) {
  const today = dateKey(), week = dateKey(addDays(new Date(), 7));
  let defs;
  if (HB.group === 'project') {
    const active = scoped(state.projects).filter((p) => p.status !== 'done').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 9);
    defs = active.map((p) => ({ id: 'p:' + p.id, name: p.title, area: p.area, pid: p.id, test: (it) => it.pid === p.id }));
    defs.push({ id: 'loose', name: 'Tasks', area: 'personal', test: (it) => it.kind === 'task' });
  } else if (HB.group === 'when') {
    defs = [
      { id: 'w:late', name: 'Late', tone: 'late', test: (it) => it.status === 'late' },
      { id: 'w:today', name: 'Today', tone: 'soon', test: (it) => it.due === today && it.status !== 'done' },
      { id: 'w:week', name: 'This week', tone: 'open', test: (it) => it.due > today && it.due <= week && it.status !== 'done' },
      { id: 'w:later', name: 'Later', tone: 'open', test: (it) => it.due > week && it.status !== 'done' },
      { id: 'w:none', name: 'No date', tone: 'nodate', test: (it) => it.status === 'nodate' },
      { id: 'w:done', name: 'Done this week', tone: 'done', test: (it) => it.status === 'done' },
    ];
  } else {
    defs = scopeAreas().map((k) => ({ id: 'a:' + k, name: AREAS[k][1], area: k, test: (it) => it.area === k }));
    defs.push({ id: 'a:none', name: 'No area', area: '', test: (it) => !it.area });
  }
  const used = new Set();
  const clusters = defs.map((d) => {
    const mine = items.filter((it) => !used.has(it.key) && d.test(it));
    mine.forEach((it) => used.add(it.key));
    const rank = { late: 0, soon: 1, open: 2, nodate: 3, done: 4 };
    mine.sort((a, b) => rank[a.status] - rank[b.status]);
    return { ...d, items: mine };
  });
  return clusters.filter((c) => c.items.length || c.pid);
}
const hbCount = (items, st) => items.filter((it) => it.status === st).length;
const hbOpenCount = (items) => items.filter((it) => it.status !== 'done').length;

/* ---------- 1. Hub network ---------- */
function hbNetwork(clusters, items) {
  const tall = window.innerWidth < 760;
  [HB_W, HB_HT] = tall ? [520, 640] : [800, 500];
  HB_CX = HB_W / 2; HB_CY = HB_HT / 2;
  const svg = sv('svg', { class: 'hb-svg', viewBox: `0 0 ${HB_W} ${HB_HT}`, role: 'group', 'aria-label': 'Hub network: your work in clusters around a core' });
  const defs = sv('defs', {},
    sv('radialGradient', { id: 'hb-core-g' }, sv('stop', { offset: '0%', class: 'hb-g0' }), sv('stop', { offset: '55%', class: 'hb-g1' }), sv('stop', { offset: '100%', class: 'hb-g2' })));
  svg.append(defs);
  const wires = sv('g', { class: 'hb-wires' });
  const nodes = sv('g', { class: 'hb-nodes' });
  svg.append(sv('circle', { class: 'hb-halo', cx: HB_CX, cy: HB_CY, r: 120 }), wires, nodes);
  const n = clusters.length;
  const rx = tall ? 175 : n > 6 ? 300 : 265, ry = tall ? (n > 6 ? 245 : 225) : n > 6 ? 180 : 165;
  const selCluster = HB.sel && HB.sel.type === 'cluster' ? HB.sel.id : null;
  const selItem = HB.sel && HB.sel.type === 'item' ? HB.sel.key : null;
  clusters.forEach((c, i) => {
    const ang = -Math.PI / 2 + (i / Math.max(1, n)) * Math.PI * 2 + (n % 2 ? 0 : Math.PI / n);
    const cx = HB_CX + Math.cos(ang) * rx, cy = HB_CY + Math.sin(ang) * ry;
    const tone = c.tone ? 'tone-' + c.tone : 'area-' + (c.area || 'none');
    const shown = c.items.slice(0, 48);
    const late = hbCount(c.items, 'late');
    const dim = (selCluster && selCluster !== c.id) || (selItem && !c.items.some((it) => it.key === selItem));
    // main wire, core → cluster
    const mx = (HB_CX + cx) / 2 + (cy - HB_CY) * 0.18, my = (HB_CY + cy) / 2 - (cx - HB_CX) * 0.18;
    wires.append(sv('path', { class: 'hb-wire ' + tone + (late ? ' hot' : '') + (dim ? ' dim' : ''), d: `M${HB_CX},${HB_CY} Q${mx},${my} ${cx},${cy}` }));
    const g = sv('g', { class: 'hb-cluster ' + tone + (selCluster === c.id ? ' sel' : '') + (dim ? ' dim' : ''), tabindex: '0', role: 'button',
      'aria-label': `${c.name}: ${hbOpenCount(c.items)} open, ${late} late. Show details` });
    g.style.setProperty('--i', i);
    let maxR = 22;
    shown.forEach((it, j) => {
      const r = 28 + 8.5 * Math.sqrt(j + 1), a = (j + 1) * 2.39996 + ang;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      maxR = Math.max(maxR, r);
      if (it.status === 'late' || it.status === 'soon') {
        wires.append(sv('path', { class: 'hb-thread ' + it.status + (dim ? ' dim' : ''), d: `M${cx},${cy} L${x.toFixed(1)},${y.toFixed(1)}` }));
      }
      const dot = sv('circle', { class: 'hb-dot ' + it.status + (selItem === it.key ? ' sel' : ''), cx: x.toFixed(1), cy: y.toFixed(1), r: it.status === 'done' ? 3.6 : 5, 'data-key': it.key },
        sv('title', {}, `${it.label} · ${HB_STATUS[it.status]}${it.due ? ' · ' + shortDay(it.due) : ''}`));
      dot.style.setProperty('--j', j);
      g.append(dot);
    });
    g.append(sv('circle', { class: 'hb-hubdot', cx, cy, r: 20 }), sv('text', { class: 'hb-count', x: cx, y: cy + 5, 'text-anchor': 'middle' }, String(hbOpenCount(c.items))));
    const ly = cy + (Math.sin(ang) >= -0.2 ? maxR + 16 : -maxR - 8);
    g.append(sv('text', { class: 'hb-label', x: cx, y: ly, 'text-anchor': 'middle' }, c.name.length > 22 ? c.name.slice(0, 21) + '…' : c.name));
    if (c.items.length > shown.length) g.append(sv('text', { class: 'hb-more', x: cx, y: ly + 15, 'text-anchor': 'middle' }, `+${c.items.length - shown.length} more`));
    g.addEventListener('click', (e) => {
      const d = e.target.closest('.hb-dot');
      HB.sel = d ? { type: 'item', key: d.dataset.key } : (selCluster === c.id ? null : { type: 'cluster', id: c.id });
      renderHub();
    });
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); HB.sel = selCluster === c.id ? null : { type: 'cluster', id: c.id }; renderHub(); } });
    nodes.append(g);
  });
  const open = hbOpenCount(items), late = hbCount(items, 'late');
  const core = sv('g', { class: 'hb-core' + (late ? ' hot' : ''), tabindex: '0', role: 'button', 'aria-label': `Everything: ${open} open, ${late} late. Show overview` },
    sv('circle', { class: 'hb-core-glow', cx: HB_CX, cy: HB_CY, r: 64 }),
    sv('circle', { class: 'hb-core-disc', cx: HB_CX, cy: HB_CY, r: 38 }),
    sv('use', { href: '#i-core', class: 'hb-core-ic', x: HB_CX - 15, y: HB_CY - 15, width: 30, height: 30 }),
    sv('text', { class: 'hb-core-t', x: HB_CX, y: HB_CY + 60, 'text-anchor': 'middle' }, 'Your plate'),
    sv('text', { class: 'hb-core-s', x: HB_CX, y: HB_CY + 76, 'text-anchor': 'middle' }, `${open} open · ${late} late`));
  const pick = () => { HB.sel = null; renderHub(); };
  core.addEventListener('click', pick);
  core.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  nodes.append(core);
  return svg;
}

/* ---------- 2. Focus panel: connections diagram + what's at risk ---------- */
function hbFindings(items) {
  const out = [];
  const add = (sev, title, sub, go) => out.push({ sev, title, sub, go });
  for (const it of items.filter((x) => x.status === 'late')) add('late', it.label, `${daysBetween(it.due, dateKey())} day${daysBetween(it.due, dateKey()) > 1 ? 's' : ''} late${it.project ? ' · ' + it.project : ''}`, () => hbOpen(it));
  for (const it of items.filter((x) => x.status === 'soon')) add('soon', it.label, `Due ${shortDay(it.due)}${it.who && it.who !== 'Me' ? ' · ' + it.who : ''}`, () => hbOpen(it));
  for (const it of items.filter((x) => x.kind === 'step' && !x.who && x.status !== 'done')) add('info', it.label, 'Nobody has this step yet · ' + it.project, () => hbOpen(it));
  const days = workdaysFrom(dateKey(), 5);
  const whos = new Set(items.map((x) => x.who).filter(Boolean));
  for (const [who, m] of computeLoad(days)) {
    if (![...whos].some((w) => sameName(w, who))) continue;
    const over = days.filter((d) => (m.get(d) || { mins: 0 }).mins > capHours() * 60);
    if (over.length) add('soon', `${who === 'Me' ? 'You are' : who + ' is'} over-planned`, `${over.length} of the next 5 working days`, () => { PV.view = 'workload'; WL.sel = { who, day: over[0] }; location.hash = '#projects'; renderProjects(); });
  }
  const noEst = items.filter((x) => x.status !== 'done' && x.due && !x.est).length;
  if (noEst) add('info', `${noEst} dated item${noEst > 1 ? 's have' : ' has'} no estimate`, 'They don\u2019t count toward anyone\u2019s hours', null);
  return out;
}
/* Notes that mention a word or phrase, for the "connects to" side. */
function hbNotesAbout(words) {
  const ws = words.map((w) => w.toLowerCase()).filter((w) => w.length >= 4);
  if (!ws.length) return [];
  return state.notes.filter((n) => { const t = (n.title + ' ' + n.body).toLowerCase(); return ws.some((w) => t.includes(w)); }).slice(0, 4);
}
function hbDiagram(center, left, right) {
  const H = Math.max(150, 56 * Math.max(left.length, right.length, 1) + 30);
  const svg = sv('svg', { class: 'hb-diag', viewBox: `0 0 420 ${H}`, role: 'group', 'aria-label': 'Connections' });
  const cy = H / 2;
  const place = (list, x) => list.map((n, i) => ({ ...n, x, y: list.length === 1 ? cy : 30 + i * ((H - 60) / (list.length - 1)) }));
  const L = place(left, 52), R = place(right, 368);
  for (const n of [...L, ...R]) {
    const mx = (n.x + 210) / 2;
    svg.append(sv('path', { class: 'hb-link ' + (n.tone || ''), d: `M${n.x},${n.y} C${mx},${n.y} ${mx},${cy} 210,${cy}` }));
  }
  for (const n of [...L, ...R]) {
    const g = sv('g', { class: 'hb-dnode ' + (n.tone || '') + (n.go ? ' go' : ''), ...(n.go ? { tabindex: '0', role: 'button', 'aria-label': n.label } : {}) },
      sv('circle', { cx: n.x, cy: n.y, r: 15 }),
      sv('text', { class: 'hb-dn-ic', x: n.x, y: n.y + 4, 'text-anchor': 'middle' }, n.ic || '•'),
      sv('text', { class: 'hb-dn-t', x: n.x, y: n.y + 30, 'text-anchor': 'middle' }, n.label.length > 18 ? n.label.slice(0, 17) + '…' : n.label));
    if (n.go) { g.addEventListener('click', n.go); g.addEventListener('keydown', (e) => { if (e.key === 'Enter') n.go(); }); }
    svg.append(g);
  }
  svg.append(sv('circle', { class: 'hb-dcenter-glow', cx: 210, cy, r: 30 }), sv('circle', { class: 'hb-dcenter', cx: 210, cy, r: 21 }),
    sv('text', { class: 'hb-dn-ic big', x: 210, y: cy + 6, 'text-anchor': 'middle' }, center.ic),
    sv('text', { class: 'hb-dn-t strong', x: 210, y: cy + 40, 'text-anchor': 'middle' }, center.label.length > 22 ? center.label.slice(0, 21) + '…' : center.label));
  return svg;
}
function hbPanel(clusters, items) {
  let title, sub, badge = null, scope, center, left = [], right = [], action = null;
  const sel = HB.sel;
  const item = sel && sel.type === 'item' ? items.find((x) => x.key === sel.key) : null;
  const cluster = sel && sel.type === 'cluster' ? clusters.find((c) => c.id === sel.id) : null;
  if (item) {
    title = item.label; sub = item.kind === 'task' ? 'Task' : 'Step in ' + item.project;
    badge = [item.status, HB_STATUS[item.status]];
    scope = [item];
    center = { ic: item.kind === 'task' ? '✓' : '◆', label: item.label };
    if (item.who) left.push({ ic: initials(item.who), label: item.who === 'Me' ? 'You' : item.who, tone: 'person' });
    if (item.due) left.push({ ic: '◷', label: (item.status === 'late' ? 'Was due ' : 'Due ') + shortDay(item.due), tone: item.status });
    if (item.est) left.push({ ic: '⧗', label: fmtEst(item.est), tone: 'muted' });
    if (item.pid) {
      const p = getProject(item.pid);
      right.push({ ic: '▣', label: p.title, tone: 'proj', go: () => openProject(p.id) });
      const idx = p.steps.findIndex((s) => s.id === item.sid);
      const next = p.steps.slice(idx + 1).find((s) => !s.done);
      if (next) right.push({ ic: '→', label: 'Next: ' + next.text, tone: 'muted', go: () => openProject(p.id) });
    }
    for (const n of hbNotesAbout([item.label, item.project || ''])) right.push({ ic: '✎', label: n.title, tone: 'note', go: () => { location.hash = '#brain'; openNote(n.id); } });
    action = h('button', { class: 'primary', type: 'button', onclick: () => hbOpen(item) }, item.kind === 'task' ? 'Open task' : 'Open project');
  } else if (cluster) {
    title = cluster.name; scope = cluster.items;
    sub = `${hbOpenCount(scope)} open · ${hbCount(scope, 'late')} late · ${hbCount(scope, 'soon')} due soon`;
    center = { ic: cluster.pid ? '▣' : cluster.area ? AREAS[cluster.area][0] : '◎', label: cluster.name };
    const people = [...new Set(scope.map((x) => x.who).filter(Boolean))].slice(0, 4);
    left = people.map((w) => ({ ic: initials(w), label: w === 'Me' ? 'You' : w, tone: 'person' }));
    if (!left.length) left.push({ ic: '?', label: 'Nobody assigned', tone: 'muted' });
    const pids = [...new Set(scope.map((x) => x.pid).filter(Boolean))].slice(0, 3);
    right = pids.filter((pid) => pid !== cluster.pid).map((pid) => ({ ic: '▣', label: getProject(pid).title, tone: 'proj', go: () => openProject(pid) }));
    for (const nt of hbNotesAbout([cluster.name, ...pids.map((pid) => getProject(pid).title)]).slice(0, 4 - right.length)) right.push({ ic: '✎', label: nt.title, tone: 'note', go: () => { location.hash = '#brain'; openNote(nt.id); } });
    if (cluster.pid) { const p = getProject(cluster.pid); if (p.due) right.unshift({ ic: '◷', label: 'Due ' + shortDay(p.due), tone: p.due < dateKey() ? 'late' : 'muted' }); }
    if (!right.length) right.push({ ic: '✓', label: `${scope.filter((x) => x.kind === 'task').length} tasks`, tone: 'muted' });
    if (cluster.pid) action = h('button', { class: 'primary', type: 'button', onclick: () => openProject(cluster.pid) }, 'Open project');
  } else {
    title = 'Everything'; scope = items;
    sub = `${hbOpenCount(items)} open across ${clusters.length} cluster${clusters.length === 1 ? '' : 's'}. Pick a cluster or a dot to focus on it.`;
    center = { ic: '◉', label: 'Your plate' };
    left = [...new Set(items.map((x) => x.who).filter(Boolean))].slice(0, 4).map((w) => ({ ic: initials(w), label: w === 'Me' ? 'You' : w, tone: 'person' }));
    right = clusters.slice(0, 4).map((c) => ({ ic: c.area ? AREAS[c.area] ? AREAS[c.area][0] : '◎' : '◎', label: c.name, tone: c.tone || 'proj', go: () => { HB.sel = { type: 'cluster', id: c.id }; renderHub(); } }));
  }
  const findings = hbFindings(scope).slice(0, 6);
  const SEV = { late: 'Late', soon: 'Soon', info: 'Note' };
  return h('div', { class: 'hb-focus' },
    h('div', { class: 'hb-f-head' },
      h('div', { class: 'hb-f-ic', 'aria-hidden': 'true' }, center.ic),
      h('div', { class: 'grow' }, h('h3', {}, title, badge ? h('span', { class: 'hb-badge ' + badge[0] }, badge[1]) : null), h('p', { class: 'muted small' }, sub)),
      sel ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back to everything', onclick: () => { HB.sel = null; renderHub(); } }, '✕') : null),
    h('h4', { class: 'hb-sub' }, 'Connections'),
    hbDiagram(center, left.slice(0, 4), right.slice(0, 4)),
    h('h4', { class: 'hb-sub' }, 'What\u2019s at risk'),
    findings.length ? h('ul', { class: 'hb-findings' }, ...findings.map((f) => h('li', {},
      h('button', { type: 'button', class: 'hb-find', disabled: !f.go, onclick: f.go || null },
        h('span', { class: 'hb-badge ' + f.sev }, SEV[f.sev]),
        h('span', { class: 'hb-find-t' }, h('strong', {}, f.title), h('small', { class: 'muted' }, f.sub)),
        f.go ? h('span', { class: 'hb-chev', 'aria-hidden': 'true' }, '›') : null))))
      : h('p', { class: 'muted small hb-calm' }, 'Nothing at risk here. Nice and calm.'),
    action ? h('div', { class: 'hb-f-act' }, action) : null);
}

/* ---------- 3. People × projects ---------- */
function hbMatrix() {
  const projects = scoped(state.projects).filter((p) => p.status !== 'done').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 8);
  const people = ['Me', ...allPeople().filter((n) => n !== 'Me')].slice(0, 14);
  if (!projects.length) return h('p', { class: 'muted small' }, 'Projects you add show up here, with who is working on what.');
  const today = dateKey();
  const head = h('tr', {}, h('th', { scope: 'col', class: 'hb-m-corner' }, 'Person'), ...projects.map((p) => h('th', { scope: 'col', class: 'area-' + p.area },
    h('button', { type: 'button', class: 'hb-m-proj', onclick: () => openProject(p.id), title: p.title }, h('i', { 'aria-hidden': 'true' }), p.title))),
  h('th', { scope: 'col', class: 'hb-m-tot' }, 'Open steps'));
  const rows = people.map((who) => {
    let total = 0, mins = 0;
    const cells = projects.map((p) => {
      const mine = p.steps.filter((s) => !s.done && s.who && sameName(s.who, who));
      const member = who === 'Me' || p.people.some((x) => sameName(x.name, who));
      const late = mine.filter((s) => s.due && s.due < today).length;
      total += mine.length; mins += mine.reduce((a, s) => a + (s.est || 0), 0);
      if (!mine.length) return h('td', {}, member ? h('span', { class: 'hb-chip member', title: who + ' is on this project with no open steps' }, 'On team') : null);
      return h('td', {}, h('button', { type: 'button', class: 'hb-chip' + (late ? ' late' : ''), onclick: () => openProject(p.id),
        'aria-label': `${who}: ${mine.length} open step${mine.length > 1 ? 's' : ''} in ${p.title}${late ? ', ' + late + ' late' : ''}` },
      String(mine.length), late ? h('small', {}, ` · ${late} late`) : null));
    });
    return h('tr', {}, h('th', { scope: 'row', class: 'hb-m-person' }, h('span', { class: avatarClass(who), 'aria-hidden': 'true' }, initials(who)), h('span', {}, who === 'Me' ? 'You' : who)),
      ...cells, h('td', { class: 'hb-m-tot' }, String(total), mins ? h('small', { class: 'muted' }, ' · ' + fmtHrs(mins) + ' h') : null));
  });
  return h('div', { class: 'hb-m-scroll' }, h('table', { class: 'hb-matrix' }, h('thead', {}, head), h('tbody', {}, ...rows)));
}

/* ---------- Page ---------- */
function renderHub() {
  const box = $('#mm-hub');
  if (!box) return;
  const items = hbItems();
  const clusters = hbClusters(items);
  if (HB.sel && HB.sel.type === 'cluster' && !clusters.some((c) => c.id === HB.sel.id)) HB.sel = null;
  if (HB.sel && HB.sel.type === 'item' && !items.some((x) => x.key === HB.sel.key)) HB.sel = null;
  const stat = (label, val, sub, cls = '') => h('div', { class: 'hb-stat ' + cls }, h('span', { class: 'hb-stat-l' }, label), h('b', { class: 'hb-stat-v' }, String(val)), h('small', { class: 'muted' }, sub));
  const people = new Set(items.filter((x) => x.status !== 'done').map((x) => x.who).filter(Boolean));
  const stats = h('div', { class: 'hb-stats' },
    stat('Open', hbOpenCount(items), `${items.filter((x) => x.kind === 'step' && x.status !== 'done').length} project steps`),
    stat('Late', hbCount(items, 'late'), hbCount(items, 'late') ? 'needs a look' : 'all on time', hbCount(items, 'late') ? 'late' : ''),
    stat('Due soon', hbCount(items, 'soon'), 'in the next 3 days', hbCount(items, 'soon') ? 'soon' : ''),
    stat('Projects', scoped(state.projects).filter((p) => p.status !== 'done').length, 'in play'),
    stat('People', people.size, 'holding open work'));
  const seg = h('div', { class: 'seg hb-group', role: 'group', 'aria-label': 'Group by' }, ...[['area', 'By area'], ['project', 'By project'], ['when', 'By due date']].map(([k, label]) =>
    h('button', { type: 'button', class: HB.group === k ? 'active' : '', 'aria-pressed': String(HB.group === k),
      onclick: () => { HB.group = k; HB.sel = null; HB.drawn = false; try { localStorage.setItem('secondbrain.hubgroup', k); } catch { /* fine */ } renderHub(); } }, label)));
  const legend = h('div', { class: 'hb-legend small muted' }, ...Object.entries(HB_STATUS).map(([k, label]) => h('span', {}, h('i', { class: 'hb-dot-k ' + k, 'aria-hidden': 'true' }), label)));
  const net = h('article', { class: 'card hb-net' + (HB.drawn ? '' : ' enter') },
    h('div', { class: 'card-head' }, h('h3', {}, sv('svg', { class: 'ic ttl', 'aria-hidden': 'true' }, sv('use', { href: '#i-mindmap' })), 'Hub network'), seg),
    h('p', { class: 'muted small hb-net-sub' }, items.length ? 'Each dot is a task or project step. Click a cluster or a dot to focus on it.' : 'Add tasks or project steps and they gather here.'),
    hbNetwork(clusters, items), legend);
  const panel = h('article', { class: 'card hb-panel', 'aria-live': 'polite' }, hbPanel(clusters, items));
  const matrix = h('article', { class: 'card hb-mx' },
    h('div', { class: 'card-head' }, h('h3', {}, 'People × projects'), h('div', { class: 'hb-legend small muted' },
      h('span', {}, h('i', { class: 'hb-chip-k', 'aria-hidden': 'true' }), 'Open steps'), h('span', {}, h('i', { class: 'hb-chip-k late', 'aria-hidden': 'true' }), 'Some late'), h('span', {}, h('i', { class: 'hb-chip-k member', 'aria-hidden': 'true' }), 'On team, nothing open'))),
    hbMatrix());
  box.replaceChildren(stats, h('div', { class: 'hb-row' }, net, panel), matrix);
  if (typeof rollNumber === 'function' && !HB.drawn) box.querySelectorAll('.hb-stat-v').forEach((el) => { const t = el.textContent; el.dataset.roll = '0'.repeat(t.length); rollNumber(el, t); });
  if (!HB.drawn) setTimeout(() => { const n = $('#mm-hub .hb-net'); if (n) n.classList.remove('enter'); }, 1600);
  HB.drawn = true;
}
window.renderHub = renderHub;
window.addEventListener('hashchange', () => { if (location.hash === '#mindmap') HB.drawn = false; });
{ let wasTall = window.innerWidth < 760; window.addEventListener('resize', () => { const t = window.innerWidth < 760; if (t !== wasTall) { wasTall = t; const v = $('#view-mindmap'); if (v && !v.hidden && !$('#mm-hub').hidden) renderHub(); } }); }
