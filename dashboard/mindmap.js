/* Mind maps: see your research, your tasks and schedule, and your projects as maps.
   Four maps to choose from: Everything, Research, Tasks & schedule, and Projects. They build
   themselves from what's already in Chadwick Core and stay up to date. On top of that you can
   hang your own bubbles off any bubble (they sync like everything else), drag bubbles around (the
   arrangement is kept on this device, since screens differ), fold branches away, and search.
   There's also an Outline view of the same tree, handy on a phone.
   Uses helpers from app.js (h, $, $$, state, commit, toast, askConfirm, uid, dateKey, addDays,
   parseDateKey, safeUrl, AREAS, AREA_KEYS, RESOURCE_CATS, MAP_KINDS, MAP_COLORS, PROJECT_STATUS,
   openTask, openNote) and projects.js (openProject, STATUS_ICON). */
'use strict';

const MM_MAPS = { all: ['🌐', 'Everything'], research: ['🔎', 'Research'], tasks: ['✅', 'Tasks & schedule'], projects: ['📋', 'Projects'] };
const MM_COLOR_NAMES = { pink: 'Pink', blue: 'Blue', green: 'Green', amber: 'Amber', violet: 'Violet', teal: 'Teal' };
const MM_NS = 'http://www.w3.org/2000/svg';
const MM_H = 34, MM_ROOT_H = 50, MM_VGAP = 12, MM_SIDE_GAP = 26, MM_HGAP = 54, MM_MAXW = 240, MM_PAD = 30;
const MM_LIMIT = { tasks: 25, steps: 6, items: 40 };

const MM = {
  map: 'all', mode: 'orbit', sel: null, q: '',
  view: { x: 0, y: 0, k: 1 }, views: {}, // pan/zoom per map
  tree: null, index: new Map(), laid: new Map(), els: new Map(), edges: [],
  dirty: true,
};
const mmStore = {
  get(k, dflt) { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : dflt; } catch { return dflt; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked: arrangement just isn't kept */ } },
};
{
  const p = mmStore.get('secondbrain.mmap', {});
  if (MAP_KINDS.includes(p.map)) MM.map = p.map;
  if (['orbit', 'map', 'outline', 'hub'].includes(p.mode)) MM.mode = p.mode;
}
const mmPos = mmStore.get('secondbrain.mmpos', {});   // { map: { key: [dx, dy] } }  how far you moved a bubble
const mmFold = mmStore.get('secondbrain.mmfold', {}); // { map: { key: true|false } } folded or unfolded by you
const mmPrefs = () => mmStore.set('secondbrain.mmap', { map: MM.map, mode: MM.mode });
// Orbit and Tree lay bubbles out differently, so each keeps its own moves and zoom
const mmPosKey = () => (MM.mode === 'orbit' ? MM.map + '@orbit' : MM.map);
const mmViewKey = () => MM.map + '@' + MM.mode;

/* ---------------- Building the trees from your data ---------------- */
function mmNode(key, label, kind, extra = {}) { return { key, label, kind, children: [], ...extra }; }
const mmDay = (d) => (d === dateKey() ? 'Today' : parseDateKey(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }));
const mmShortDay = (d) => (d === dateKey() ? 'today' : parseDateKey(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
function mmMore(parent, total, shown) {
  if (total > shown) parent.children.push(mmNode('more:' + parent.key, `+${total - shown} more`, 'more'));
}

function mmResearch() {
  const root = mmNode('root:research', '🔎 Research', 'branch', { go: 'research' });
  for (const [cat, label] of Object.entries(RESOURCE_CATS)) {
    const g = mmNode('res:cat:' + cat, label, 'group', { go: 'research' });
    const items = state.resources.filter((r) => r.category === cat);
    items.slice(0, MM_LIMIT.items).forEach((r) => g.children.push(mmNode('res:' + r.id, '🔗 ' + r.title, 'resource', { ref: r })));
    mmMore(g, items.length, MM_LIMIT.items);
    root.children.push(g);
  }
  const notes = state.notes.filter((n) => n.type === 'resource');
  const g = mmNode('res:notes', '📝 Resource notes', 'group', { go: 'brain' });
  notes.slice(0, MM_LIMIT.items).forEach((n) => g.children.push(mmNode('note:' + n.id, n.title, 'note', { ref: n })));
  mmMore(g, notes.length, MM_LIMIT.items);
  root.children.push(g);
  return root;
}

function mmTasks() {
  const today = dateKey();
  const root = mmNode('root:tasks', '✅ Tasks & schedule', 'branch', { go: 'today' });
  const top = mmNode('tasks:top3', '⭐ Top 3 today', 'group', { go: 'today' });
  state.top3.items.forEach((t, i) => { if (t.trim()) top.children.push(mmNode('top3:' + i, `${i + 1}. ${t.trim()}`, 'top3', { done: state.top3.done[i] })); });
  root.children.push(top);
  const open = scoped(state.tasks).filter((t) => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.time || '99').localeCompare(b.time || '99'));
  for (const a of [...scopeAreas(), '']) {
    const list = open.filter((t) => t.area === a);
    if (!a && !list.length) continue;
    const g = mmNode('tasks:area:' + (a || 'none'), a ? `${AREAS[a][0]} ${AREAS[a][1]}` : '📥 No area', 'group', { go: 'today' });
    list.slice(0, MM_LIMIT.tasks).forEach((t) => g.children.push(mmNode('task:' + t.id,
      '☐ ' + t.text + (t.due ? ` · ${mmShortDay(t.due)}${t.time ? ' ' + t.time : ''}` : ''), 'task',
      { ref: t, late: !!t.due && t.due < today, prio: t.priority })));
    mmMore(g, list.length, MM_LIMIT.tasks);
    root.children.push(g);
  }
  const sched = mmNode('sched', '🕘 Schedule · next 7 days', 'group', { go: 'calendar' });
  const last = dateKey(addDays(new Date(), 6));
  const blocks = scoped(state.schedule).filter((b) => b.date >= today && b.date <= last).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
  for (const d of [...new Set(blocks.map((b) => b.date))]) {
    const day = mmNode('day:' + d, mmDay(d), 'day', { go: 'calendar' });
    blocks.filter((b) => b.date === d).forEach((b) => day.children.push(mmNode('block:' + b.id, `${b.time} ${b.label}`, 'block', { ref: b, go: 'calendar' })));
    sched.children.push(day);
  }
  root.children.push(sched);
  return root;
}

function mmProjects() {
  const root = mmNode('root:projects', '📋 Projects', 'branch', { go: 'projects' });
  const order = ['doing', 'waiting', 'blocked', 'todo', 'done'];
  for (const a of scopeAreas()) {
    const g = mmNode('proj:area:' + a, `${AREAS[a][0]} ${AREAS[a][1]}`, 'group', { go: 'projects' });
    const list = state.projects.filter((p) => p.area === a).sort((x, y) => order.indexOf(x.status) - order.indexOf(y.status));
    for (const p of list.slice(0, MM_LIMIT.items)) {
      const icon = (typeof STATUS_ICON === 'object' && STATUS_ICON[p.status]) || '•';
      const pn = mmNode('proj:' + p.id, `${icon} ${p.title}`, 'project', { ref: p, done: p.status === 'done' });
      const open = p.steps.filter((s) => !s.done);
      open.slice(0, MM_LIMIT.steps).forEach((s) => pn.children.push(mmNode(`step:${p.id}:${s.id}`,
        '• ' + s.text + (s.who ? ` · ${s.who}` : ''), 'step', { ref: p, step: s })));
      mmMore(pn, open.length, MM_LIMIT.steps);
      if (p.people.length) {
        const names = p.people.map((x) => x.name);
        pn.children.push(mmNode('people:' + p.id, '👥 ' + names.slice(0, 4).join(', ') + (names.length > 4 ? ` +${names.length - 4}` : ''), 'people', { ref: p }));
      }
      g.children.push(pn);
    }
    mmMore(g, list.length, MM_LIMIT.items);
    root.children.push(g);
  }
  return root;
}

function mmBuild(map) {
  let root;
  if (map === 'research') root = mmResearch();
  else if (map === 'tasks') root = mmTasks();
  else if (map === 'projects') root = mmProjects();
  else root = mmNode('root:all', '🧠 Me', 'root', { children: [mmResearch(), mmTasks(), mmProjects()] });
  root.kind = 'root';
  const index = new Map();
  const walk = (n, parent, depth) => { n.parent = parent; n.depth = depth; index.set(n.key, n); n.children.forEach((c) => walk(c, n, depth + 1)); };
  walk(root, null, 0);
  // Your own bubbles: attach each to its parent (they can hang off each other, so repeat until settled)
  const attach = (list, under) => {
    let pending = list;
    for (let pass = 0; pending.length && pass < 60; pass++) {
      const rest = [];
      for (const m of pending) {
        const p = under ? under(m) : index.get(m.parent);
        if (!p) { rest.push(m); continue; }
        const n = mmNode('my:' + m.id, m.text, 'mine', { ref: m, color: m.color, orphan: !!under });
        p.children.push(n); walk(n, p, p.depth + 1);
      }
      if (rest.length === pending.length) return rest;
      pending = rest; under = null;
    }
    return pending;
  };
  let rest = attach(state.mapnodes.slice());
  // Bubbles whose parent is gone (a task finished, a project deleted) sit at their map's center,
  // and whatever hangs off them comes along.
  const mine = new Set(state.mapnodes.map((m) => 'my:' + m.id));
  const lost = rest.filter((m) => !mine.has(m.parent) && (map === 'all' || m.map === map));
  if (lost.length) {
    const lostIds = new Set(lost.map((m) => m.id));
    attach(lost, () => root);
    attach(rest.filter((m) => !lostIds.has(m.id)));
  }
  // Colors: each main branch gets its own, passed down; your own color choice wins from there down
  const palette = MAP_COLORS;
  root.children.forEach((c, i) => { c.tone = c.color || palette[i % palette.length]; });
  const paint = (n) => n.children.forEach((c) => { c.tone = c.color || c.tone || n.tone; paint(c); });
  root.children.forEach(paint);
  return { root, index };
}

/* ---------------- Folding & search ---------------- */
function mmFolded(n) {
  if (!n.parent || !n.children.length) return false;
  if (MM.qOpen && MM.qOpen.has(n.key)) return false;
  const f = (mmFold[MM.map] || {})[n.key];
  if (typeof f === 'boolean') return f;
  return (MM.map === 'all' && n.depth >= 2) || n.children.length > 14; // big maps start tidy
}
function mmSetFold(key, folded) {
  (mmFold[MM.map] ||= {})[key] = folded;
  mmStore.set('secondbrain.mmfold', mmFold);
}
function mmMatches(n) { return !!MM.q && n.label.toLowerCase().includes(MM.q); }

/* ---------------- Layout: classic mind map, branches to the right and left of the center ---------------- */
let mmCtx = null;
function mmMeasure(text, root) {
  if (!mmCtx) mmCtx = document.createElement('canvas').getContext('2d');
  const fam = getComputedStyle($('#mm-svg') || document.body).fontFamily || 'system-ui, sans-serif';
  mmCtx.font = `${root ? '600 17px' : '500 14px'} ${fam}`;
  return mmCtx.measureText(text).width;
}
function mmFit(text, root, maxW = MM_MAXW) {
  const max = maxW - MM_PAD;
  let w = mmMeasure(text, root);
  if (w <= max) return { text, w: Math.ceil(w) + MM_PAD };
  let lo = 1, hi = text.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (mmMeasure(text.slice(0, mid) + '…', root) <= max) lo = mid; else hi = mid - 1; }
  return { text: text.slice(0, lo).trimEnd() + '…', w: maxW };
}
function mmLayout(root) {
  const laid = new Map();
  const vis = (n) => (mmFolded(n) ? [] : n.children);
  const size = (n) => { const f = mmFit(n.label, n.kind === 'root'); n.short = f.text; n.w = f.w; n.h = n.kind === 'root' ? MM_ROOT_H : MM_H; vis(n).forEach(size); };
  size(root);
  const height = (n) => { const k = vis(n); if (!k.length) return n.h; return Math.max(n.h, k.reduce((s, c) => s + height(c), 0) + MM_VGAP * (k.length - 1)); };
  // split the main branches between the right and left sides, keeping both about the same height
  const sides = { 1: [], [-1]: [] }; const tall = { 1: 0, [-1]: 0 };
  for (const c of vis(root)) { const d = tall[1] <= tall[-1] ? 1 : -1; sides[d].push(c); tall[d] += height(c) + MM_SIDE_GAP; }
  laid.set(root.key, { n: root, x: 0, y: 0, side: 0 });
  for (const dir of [1, -1]) {
    const kids = sides[dir];
    if (!kids.length) continue;
    const colW = [];
    const widths = (n, d) => { colW[d] = Math.max(colW[d] || 0, n.w); vis(n).forEach((c) => widths(c, d + 1)); };
    kids.forEach((c) => widths(c, 1));
    const colStart = [0, root.w / 2 + MM_HGAP];
    for (let d = 2; d < colW.length; d++) colStart[d] = colStart[d - 1] + colW[d - 1] + MM_HGAP;
    const place = (n, d, top) => {
      const k = vis(n); const H = height(n);
      let y;
      if (!k.length) y = top + H / 2;
      else {
        const inner = k.reduce((s, c) => s + height(c), 0) + MM_VGAP * (k.length - 1);
        let t = top + (H - inner) / 2; const ys = [];
        for (const c of k) { ys.push(place(c, d + 1, t)); t += height(c) + MM_VGAP; }
        y = (ys[0] + ys[ys.length - 1]) / 2;
      }
      laid.set(n.key, { n, x: dir * (colStart[d] + n.w / 2), y, side: dir });
      return y;
    };
    let top = -(tall[dir] - MM_SIDE_GAP) / 2;
    for (const c of kids) { place(c, 1, top); top += height(c) + MM_SIDE_GAP; }
  }
  return laid;
}
/* Where a bubble ends up: its spot in the layout plus how far you (or a bubble above it) moved it. */
function mmWhere(key) {
  const L = MM.laid.get(key);
  if (!L) return null;
  let x = L.x, y = L.y;
  const moved = mmPos[mmPosKey()] || {};
  for (let n = L.n; n; n = n.parent) { const o = moved[n.key]; if (o) { x += o[0]; y += o[1]; } }
  return { x, y };
}

/* ---------------- Drawing ---------------- */
function sv(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(MM_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, String(v));
  for (const c of kids) if (c != null) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
function mmEdgePath(a, b, pw, cw) {
  const dir = b.x >= a.x ? 1 : -1;
  const x1 = a.x + dir * pw / 2, x2 = b.x - dir * cw / 2;
  const mx = (x1 + x2) / 2;
  return `M${x1.toFixed(1)},${a.y.toFixed(1)} C${mx.toFixed(1)},${a.y.toFixed(1)} ${mx.toFixed(1)},${b.y.toFixed(1)} ${x2.toFixed(1)},${b.y.toFixed(1)}`;
}
function mmDrawMap() {
  const svg = $('#mm-svg');
  const edgesG = sv('g', { class: 'mm-edges' });
  const nodesG = sv('g', { class: 'mm-nodes' });
  MM.els = new Map(); MM.edges = [];
  for (const [key, L] of MM.laid) {
    const n = L.n;
    if (n.parent && MM.laid.has(n.parent.key)) {
      const path = sv('path', { class: `mm-edge t-${n.tone || 'pink'}${n.depth === 1 ? ' main' : ''}` });
      edgesG.append(path); MM.edges.push({ path, from: n.parent.key, to: key });
    }
    const folded = mmFolded(n);
    const cls = ['mm-node', 'k-' + n.kind, 't-' + (n.tone || 'root')];
    if (n.done) cls.push('past');
    if (n.late) cls.push('late');
    if (n.kind === 'more') cls.push('muted');
    if (MM.q) cls.push(mmMatches(n) ? 'hit' : 'dim');
    if (MM.sel === key) cls.push('sel');
    const label = n.label + (n.children.length ? (folded ? `, folded, ${n.children.length} inside` : `, ${n.children.length} inside`) : '');
    const g = sv('g', { class: cls.join(' '), 'data-key': key, tabindex: n.kind === 'more' ? null : 0, role: n.kind === 'more' ? null : 'button', 'aria-label': label },
      sv('title', {}, n.label),
      sv('rect', { x: -n.w / 2, y: -n.h / 2, width: n.w, height: n.h, rx: n.h / 2 }),
      sv('text', { x: 0, y: 1, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, n.short));
    if (n.children.length && n.parent) {
      const dir = L.side || 1;
      const fx = dir * (n.w / 2 + 13);
      g.append(sv('g', { class: 'mm-fold', 'data-fold': key, transform: `translate(${fx},0)`, 'aria-hidden': 'true' },
        sv('circle', { r: folded ? 12 : 9 }),
        sv('text', { x: 0, y: 1, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, folded ? String(Math.min(99, n.children.length)) : '−')));
    }
    nodesG.append(g); MM.els.set(key, { g, n });
  }
  svg.querySelector('.mm-world').replaceChildren(edgesG, nodesG);
  MM.decoG = null;
  mmPlace();
}
function mmPlace() {
  if (MM.decoG) { const c = mmWhere(MM.tree.key); if (c) MM.decoG.setAttribute('transform', `translate(${c.x.toFixed(1)},${c.y.toFixed(1)})`); }
  for (const [key, { g }] of MM.els) { const p = mmWhere(key); g.setAttribute('transform', `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`); }
  for (const e of MM.edges) {
    const a = mmWhere(e.from), b = mmWhere(e.to);
    const d = MM.mode === 'orbit' ? mmOrbitEdge(a, b) : mmEdgePath(a, b, MM.laid.get(e.from).n.w, MM.laid.get(e.to).n.w);
    e.path.setAttribute('d', d);
    if (e.glow) e.glow.setAttribute('d', d);
    if (e.flow) e.flow.setAttribute('d', d);
  }
  mmApplyView();
}
function mmApplyView() {
  const v = MM.view;
  const w = $('#mm-svg .mm-world');
  if (w) w.setAttribute('transform', `translate(${v.x.toFixed(1)},${v.y.toFixed(1)}) scale(${v.k.toFixed(4)})`);
  const z = $('#mm-zoom-level');
  if (z) z.textContent = Math.round(v.k * 100) + '%';
}
function mmBounds() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [key, { n }] of MM.els) {
    const p = mmWhere(key);
    const e = MM.mode === 'orbit' && n.ext ? n.ext : [-n.w / 2 - 30, n.w / 2 + 30, -n.h / 2, n.h / 2];
    x0 = Math.min(x0, p.x + e[0]); x1 = Math.max(x1, p.x + e[1]); y0 = Math.min(y0, p.y + e[2]); y1 = Math.max(y1, p.y + e[3]);
  }
  return { x0, y0, x1, y1 };
}
function mmFitView() {
  const svg = $('#mm-svg');
  const W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !H || !MM.els.size) return;
  const b = mmBounds();
  if (MM.mode === 'orbit') { // keep the core in the middle of the screen
    const c = mmWhere(MM.tree.key);
    const hw = Math.max(c.x - b.x0, b.x1 - c.x), hh = Math.max(c.y - b.y0, b.y1 - c.y);
    b.x0 = c.x - hw; b.x1 = c.x + hw; b.y0 = c.y - hh; b.y1 = c.y + hh;
  }
  const k = Math.max(MM.mode === 'orbit' ? 0.28 : W < 600 ? 0.38 : 0.5, Math.min(1.15, (W - 40) / (b.x1 - b.x0), (H - 40) / (b.y1 - b.y0)));
  MM.view = { k, x: W / 2 - ((b.x0 + b.x1) / 2) * k, y: H / 2 - ((b.y0 + b.y1) / 2) * k };
  MM.views[mmViewKey()] = MM.view;
  mmApplyView();
}
function mmZoom(f, cx, cy) {
  const svg = $('#mm-svg');
  if (cx == null) { cx = svg.clientWidth / 2; cy = svg.clientHeight / 2; }
  const v = MM.view;
  const k = Math.max(0.2, Math.min(3, v.k * f));
  MM.view = { k, x: cx - (cx - v.x) * (k / v.k), y: cy - (cy - v.y) * (k / v.k) };
  MM.views[mmViewKey()] = MM.view;
  mmApplyView();
}
function mmCenterOn(key) {
  const p = mmWhere(key); const svg = $('#mm-svg');
  if (!p || !svg.clientWidth) return;
  MM.view = { ...MM.view, x: svg.clientWidth / 2 - p.x * MM.view.k, y: svg.clientHeight / 2 - p.y * MM.view.k };
  MM.views[mmViewKey()] = MM.view;
  mmApplyView();
}

/* ---------------- Orbit: the circular "core" view ----------------
   The center is a glowing core. The main branches sit on the first ring as badges, and
   everything below them sits on rings further out, each branch keeping its own slice of the
   circle. Rings, arcs and a radar sweep turn slowly, and pulses run along the lines from the
   core outward. All of it stops for people who ask their system for less motion. */
const MM_CORE_R = 78;
const MM_ICON_RE = /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator})[\uFE0F\u200D\p{Extended_Pictographic}\p{Emoji_Modifier}]*)\s+/u;
function mmSplitIcon(label) {
  const m = label.match(MM_ICON_RE);
  return m ? { icon: m[1], text: label.slice(m[0].length) } : { icon: '', text: label };
}
function mmOrbitLayout(root) {
  const laid = new Map();
  const vis = (n) => (mmFolded(n) ? [] : n.children);
  let maxD = 0;
  const prep = (n) => {
    maxD = Math.max(maxD, n.depth);
    if (n.depth === 1) {
      const f = mmFit(mmSplitIcon(n.label).text.toUpperCase(), false);
      n.shortU = f.text; const hw = Math.max(42, f.w * 0.92 / 2);
      n.w = hw * 2; n.h = 80; n.ext = [-hw, hw, -42, 66];
    } else if (n.depth > 1) {
      const f = mmFit(n.label, false, n.children.length ? 190 : 175);
      n.short = f.text; n.lw = f.w - MM_PAD * 0.8;
      if (n.children.length) { n.w = Math.max(28, n.lw); n.h = 44; n.ext = [-Math.max(16, n.lw / 2), Math.max(16, n.lw / 2), -16, 36]; }
      else { n.w = 2 * (n.lw + 18); n.h = 24; }
    } else { n.w = n.h = MM_CORE_R * 2; n.ext = [-MM_CORE_R - 40, MM_CORE_R + 40, -MM_CORE_R - 40, MM_CORE_R + 40]; }
    vis(n).forEach(prep);
  };
  prep(root);
  const R = [0, 205];
  for (let d = 2; d <= maxD; d++) R[d] = R[d - 1] + (d === 2 ? 165 : 205);
  const arc = (n) => (n.depth === 1 ? Math.max(110, n.w + 24) : n.children.length ? Math.max(46, Math.min(n.lw + 10, 120)) : 24);
  const need = (n) => { const own = arc(n) / R[n.depth]; const k = vis(n); return k.length ? Math.max(own, k.reduce((t, c) => t + need(c), 0)) : own; };
  const kids = vis(root);
  let total = kids.reduce((t, c) => t + need(c), 0);
  const room = Math.PI * 2 * 0.94;
  if (total > room) { const f = total / room; for (let d = 1; d < R.length; d++) R[d] *= f; total = room; }
  const put = (n, ang) => {
    const r = R[n.depth];
    const x = r * Math.cos(ang), y = r * Math.sin(ang);
    const side = Math.cos(ang) >= -1e-6 ? 1 : -1;
    if (n.depth > 1 && !n.children.length) { // label runs outward along its spoke
      const dx = Math.cos(ang) * (n.lw + 18), dy = Math.sin(ang) * (n.lw + 18);
      n.ext = [Math.min(0, dx) - 12, Math.max(0, dx) + 12, Math.min(0, dy) - 12, Math.max(0, dy) + 12];
    }
    laid.set(n.key, { n, x, y, side, ang, r });
  };
  const place = (n, a0, a1, spread) => {
    const k = vis(n);
    if (!k.length) return;
    const needs = k.map(need), sum = needs.reduce((t, v) => t + v, 0);
    const scale = Math.min((a1 - a0) / sum, spread);
    let a = (a0 + a1) / 2 - (sum * scale) / 2;
    k.forEach((c, i) => {
      const w = needs[i] * scale;
      put(c, a + w / 2);
      place(c, a, a + w, 1.35);
      a += w;
    });
  };
  laid.set(root.key, { n: root, x: 0, y: 0, side: 0, ang: 0, r: 0 });
  if (kids.length) {
    const first = need(kids[0]) * ((Math.PI * 2) / total);
    const start = -Math.PI / 2 - first / 2; // first branch straight up
    place(root, start, start + Math.PI * 2, Infinity);
  }
  MM.rings = R.slice(1, maxD + 1);
  return laid;
}
function mmOrbitEdge(a, b) {
  const ra = Math.hypot(a.x, a.y), rb = Math.hypot(b.x, b.y);
  const ab = Math.atan2(b.y, b.x);
  const aa = ra < 1 ? ab : Math.atan2(a.y, a.x);
  const rm = (ra + rb) / 2;
  const f = (v) => v.toFixed(1);
  return `M${f(a.x)},${f(a.y)} C${f(rm * Math.cos(aa))},${f(rm * Math.sin(aa))} ${f(rm * Math.cos(ab))},${f(rm * Math.sin(ab))} ${f(b.x)},${f(b.y)}`;
}
function mmEnsureDefs(svg) {
  // Stop colors here are the default (blue HUD); themes recolor them in CSS by class.
  if (svg.querySelector('#mm-core-grad')) return;
  svg.prepend(sv('defs', {},
    sv('radialGradient', { id: 'mm-core-grad', cx: '50%', cy: '42%', r: '62%' },
      sv('stop', { class: 'cg0', offset: '0%', 'stop-color': '#bff6ff', 'stop-opacity': '.95' }),
      sv('stop', { class: 'cg1', offset: '28%', 'stop-color': '#2fb6ff', 'stop-opacity': '.85' }),
      sv('stop', { class: 'cg2', offset: '70%', 'stop-color': '#0a3f86', 'stop-opacity': '.92' }),
      sv('stop', { class: 'cg3', offset: '100%', 'stop-color': '#031034', 'stop-opacity': '.98' })),
    sv('radialGradient', { id: 'mm-badge-grad', cx: '50%', cy: '38%', r: '66%' },
      sv('stop', { class: 'bg0', offset: '0%', 'stop-color': '#16407a' }),
      sv('stop', { class: 'bg1', offset: '100%', 'stop-color': '#040c26' })),
    sv('filter', { id: 'mm-glow', x: '-60%', y: '-60%', width: '220%', height: '220%' },
      sv('feGaussianBlur', { stdDeviation: 5, result: 'b' }),
      sv('feMerge', {}, sv('feMergeNode', { in: 'b' }), sv('feMergeNode', { in: 'SourceGraphic' })))));
}
const mmCirc = (r, part) => (2 * Math.PI * r * part).toFixed(1);
function mmCore(n) {
  const title = MM.map === 'all' ? 'CHADWICK CORE' : mmSplitIcon(n.label).text.toUpperCase();
  // Long titles with a space go on two lines so they stay inside the disc.
  const sp = title.length > 10 ? title.lastIndexOf(' ') : -1;
  const lines = sp > 0 ? [title.slice(0, sp), title.slice(sp + 1)] : [title];
  const longest = Math.max(...lines.map((l) => l.length));
  const fs = Math.min(18, Math.max(9, 112 / (longest * 0.78)));
  const R = MM_CORE_R;
  return [
    sv('circle', { class: 'mm-core-halo mm-pulse', r: R + 40 }),
    sv('ellipse', { class: 'mm-core-orbit a mm-spin', rx: R + 56, ry: 30 }),
    sv('ellipse', { class: 'mm-core-orbit b mm-spin rev slow', rx: R + 44, ry: 52 }),
    sv('circle', { class: 'mm-core-ring mm-spin', r: R + 24, 'stroke-dasharray': '3 8' }),
    sv('circle', { class: 'mm-core-arc mm-spin rev', r: R + 13, 'stroke-dasharray': `${mmCirc(R + 13, 0.3)} ${mmCirc(R + 13, 0.2)}` }),
    sv('circle', { class: 'mm-core-disc', r: R, fill: 'url(#mm-core-grad)', filter: 'url(#mm-glow)' }),
    sv('circle', { class: 'mm-core-grid', r: R - 11 }),
    sv('circle', { class: 'mm-core-grid', r: R - 30 }),
    ...lines.map((l, i) => sv('text', { class: 'mm-core-title', y: (lines.length > 1 ? -16 : -6) + i * (fs + 2), 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': fs.toFixed(1) }, l)),
    sv('text', { class: 'mm-core-sub', y: lines.length > 1 ? 22 : 16, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, 'MIND MAP'),
    sv('text', { class: 'mm-core-sub dim', y: lines.length > 1 ? 37 : 32, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, `${MM.index.size - 1} NODES`),
  ];
}
function mmDrawOrbit() {
  const svg = $('#mm-svg');
  mmEnsureDefs(svg);
  const rings = MM.rings || [];
  const outer = (rings[rings.length - 1] || 205) + 130;
  const deco = sv('g', { class: 'mm-deco', 'aria-hidden': 'true' });
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12, r0 = MM_CORE_R + 60;
    deco.append(sv('line', { class: 'mm-spoke' + (i % 6 ? '' : ' major'), x1: (Math.cos(a) * r0).toFixed(1), y1: (Math.sin(a) * r0).toFixed(1), x2: (Math.cos(a) * outer).toFixed(1), y2: (Math.sin(a) * outer).toFixed(1) }));
  }
  const sw = outer;
  deco.append(sv('circle', { class: 'mm-sweep mm-spin slow', r: (sw / 2).toFixed(1), 'stroke-width': sw.toFixed(1), 'stroke-dasharray': `${mmCirc(sw / 2, 0.07)} ${mmCirc(sw / 2, 1)}` }));
  rings.forEach((r, i) => deco.append(sv('circle', { class: 'mm-ring' + (i === 0 ? ' first' : ''), r: r.toFixed(1) })));
  deco.append(sv('circle', { class: 'mm-ticks', r: outer.toFixed(1), 'stroke-dasharray': `1.6 ${(2 * Math.PI * outer / 144 - 1.6).toFixed(2)}` }));
  deco.append(sv('circle', { class: 'mm-ticks major', r: outer.toFixed(1), 'stroke-dasharray': `2.4 ${(2 * Math.PI * outer / 24 - 2.4).toFixed(2)}` }));
  deco.append(sv('circle', { class: 'mm-outer-arc mm-spin slow', r: (outer + 18).toFixed(1), 'stroke-dasharray': `${mmCirc(outer + 18, 0.12)} ${mmCirc(outer + 18, 0.13)}` }));
  deco.append(sv('circle', { class: 'mm-outer-arc warm mm-spin rev slow', r: (outer + 30).toFixed(1), 'stroke-dasharray': `${mmCirc(outer + 30, 0.05)} ${mmCirc(outer + 30, 0.45)}` }));

  const edgesG = sv('g', { class: 'mm-edges' + (MM.enter ? ' enter' : '') });
  const nodesG = sv('g', { class: 'mm-nodes' + (MM.enter ? ' enter' : '') });
  const busy = MM.laid.size > 160;
  MM.els = new Map(); MM.edges = [];
  for (const [key, L] of MM.laid) {
    const n = L.n;
    if (n.parent && MM.laid.has(n.parent.key)) {
      const t = 't-' + (n.tone || 'blue'), main = n.depth === 1 ? ' main' : '';
      const glow = sv('path', { class: `mm-edge-glow ${t}${main}` });
      const path = sv('path', { class: `mm-edge ${t}${main}` });
      edgesG.append(glow, path);
      let flow = null;
      if (!busy || n.depth === 1) { flow = sv('path', { class: `mm-flow ${t}${main}` }); edgesG.append(flow); }
      MM.edges.push({ path, glow, flow, from: n.parent.key, to: key });
    }
    const folded = mmFolded(n);
    const cls = ['mm-node', 'o-node', 'k-' + n.kind, 't-' + (n.tone || 'root'), 'd' + Math.min(n.depth, 4)];
    if (n.done) cls.push('past');
    if (n.late) cls.push('late');
    if (n.kind === 'more') cls.push('muted');
    if (MM.q) cls.push(mmMatches(n) ? 'hit' : 'dim');
    if (MM.sel === key) cls.push('sel');
    const label = n.label + (n.children.length ? (folded ? `, folded, ${n.children.length} inside` : `, ${n.children.length} inside`) : '');
    const g = sv('g', { class: cls.join(' '), 'data-key': key, tabindex: n.kind === 'more' ? null : 0, role: n.kind === 'more' ? null : 'button', 'aria-label': label }, sv('title', {}, n.label));
    const body = sv('g', { class: 'mm-body' });
    const e = n.ext || [-20, 20, -20, 20];
    body.append(sv('rect', { class: 'mm-hit', x: e[0], y: e[2], width: e[1] - e[0], height: e[3] - e[2], rx: 10 }));
    if (n.kind === 'root') body.append(...mmCore(n));
    else if (n.depth === 1) {
      const { icon } = mmSplitIcon(n.label);
      body.append(
        sv('circle', { class: 'mm-badge-halo', r: 42 }),
        sv('circle', { class: 'mm-badge-ring mm-spin', r: 37, 'stroke-dasharray': '12 5 2 5' }),
        sv('circle', { class: 'mm-badge', r: 30, fill: 'url(#mm-badge-grad)', filter: 'url(#mm-glow)' }),
        sv('circle', { class: 'mm-badge-inner', r: 23 }),
        sv('text', { class: 'mm-icon', y: 1, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, icon || '◆'),
        sv('text', { class: 'mm-blabel', y: 58, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, n.shortU));
    } else if (n.children.length) {
      body.append(
        sv('circle', { class: 'mm-dot-halo', r: 16 }),
        sv('circle', { class: 'mm-hub', r: 10 }),
        sv('circle', { class: 'mm-hub-dot', r: 3.5 }),
        sv('text', { class: 'mm-label', y: 27, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, n.short));
    } else {
      // outward along the spoke; on the left half turned around so it never reads upside down
      const deg = (L.ang * 180) / Math.PI + (L.side > 0 ? 0 : 180);
      const rot = `rotate(${deg.toFixed(2)})`;
      body.firstChild.remove(); // swap the square hit area for one that follows the label
      body.append(
        sv('rect', { class: 'mm-hit', x: L.side > 0 ? -12 : -n.lw - 20, y: -12, width: n.lw + 32, height: 24, rx: 10, transform: rot }),
        sv('circle', { class: 'mm-dot-halo', r: 11 }),
        sv('circle', { class: 'mm-dot', r: 6 }),
        sv('text', { class: 'mm-label', x: L.side * 15, y: 1, 'text-anchor': L.side > 0 ? 'start' : 'end', 'dominant-baseline': 'middle', transform: rot }, n.short));
    }
    g.append(body);
    if (n.children.length && n.parent) {
      const at = n.depth === 1 ? [27, -27] : [13, -13];
      g.append(sv('g', { class: 'mm-fold', 'data-fold': key, transform: `translate(${at[0]},${at[1]})`, 'aria-hidden': 'true' },
        sv('circle', { r: folded ? 10 : 8 }),
        sv('text', { x: 0, y: 1, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, folded ? String(Math.min(99, n.children.length)) : '−')));
    }
    nodesG.append(g); MM.els.set(key, { g, n });
  }
  svg.querySelector('.mm-world').replaceChildren(deco, edgesG, nodesG);
  MM.decoG = deco;
  mmPlace();
}
/* Readout in the corner: which map, and how much sits in each main branch */
function mmReadout() {
  const box = $('#mm-readout');
  if (!box) return;
  box.hidden = MM.mode !== 'orbit';
  if (box.hidden) return;
  const count = (n) => n.children.reduce((t, c) => t + 1 + count(c), 0);
  box.replaceChildren(
    h('div', { class: 'mm-ro-head' }, h('span', { class: 'mm-ro-dot', 'aria-hidden': 'true' }), 'Core online'),
    h('div', { class: 'mm-ro-map' }, (MM_MAPS[MM.map] || MM_MAPS.all)[1]),
    ...MM.tree.children.slice(0, 6).map((c) => h('div', { class: 'mm-ro-line t-' + (c.tone || 'blue') },
      h('span', {}, mmSplitIcon(c.label).text), h('b', {}, String(count(c))))));
}

/* ---------------- Outline (same tree as a list) ---------------- */
function mmOutline(n) {
  const kids = n.children;
  const item = h('button', { type: 'button', class: 'mm-o-item' + (MM.sel === n.key ? ' sel' : '') + (MM.q ? (mmMatches(n) ? ' hit' : ' dim') : '') + (n.done ? ' past' : ''), 'data-key': n.key, disabled: n.kind === 'more' }, n.label);
  if (!kids.length) return h('li', {}, item);
  const det = h('details', { open: !mmFolded(n) || !n.parent },
    h('summary', { 'aria-label': (mmFolded(n) ? 'Unfold ' : 'Fold ') + n.label }, item, h('span', { class: 'count' }, String(kids.length))),
    h('ul', {}, kids.map(mmOutline)));
  det.addEventListener('toggle', () => { if (n.parent && det.open === mmFolded(n)) { mmSetFold(n.key, !det.open); } });
  return h('li', {}, det);
}

/* ---------------- Side panel: details, open, add your own ---------------- */
function mmGo(n) {
  if (n.kind === 'task') return openTask(n.ref.id);
  if (n.kind === 'note') return openNote(n.ref.id);
  if (['project', 'step', 'people'].includes(n.kind)) return openProject(n.ref.id);
  if (n.go) location.hash = n.go;
}
function mmDetails(n) {
  const r = n.ref;
  switch (n.kind) {
    case 'task': return [r.area ? AREAS[r.area][1] : 'No area', r.due ? 'due ' + mmDay(r.due) + (r.time ? ' ' + r.time : '') : 'no date', r.priority + ' priority'].join(' · ');
    case 'project': { const d = r.steps.filter((s) => s.done).length; return `${PROJECT_STATUS[r.status]} · ${d}/${r.steps.length} steps done${r.due ? ' · due ' + mmDay(r.due) : ''}`; }
    case 'step': return `Step in “${r.title}”${n.step.due ? ' · due ' + mmDay(n.step.due) : ''}${n.step.who ? ' · ' + n.step.who : ''}`;
    case 'people': return r.people.map((x) => x.name + (x.role ? ` (${x.role})` : '')).join(', ');
    case 'resource': return RESOURCE_CATS[r.category];
    case 'note': return (r.body || '').slice(0, 220) + ((r.body || '').length > 220 ? '…' : '');
    case 'block': return mmDay(r.date) + ' at ' + r.time;
    case 'mine': return n.orphan ? 'Your bubble. What it was attached to is gone, so it sits at the center now.' : 'Your bubble';
    default: return n.children.length ? `${n.children.length} inside` : '';
  }
}
function mmDescendantsOf(id) {
  const out = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const m of state.mapnodes) if (!out.has(m.id) && out.has(m.parent.replace(/^my:/, '')) && m.parent.startsWith('my:')) { out.add(m.id); grew = true; } }
  out.delete(id);
  return out;
}
function mmRenderPanel() {
  const box = $('#mm-panel-body');
  const n = MM.sel && MM.index.get(MM.sel);
  if (!n) {
    box.replaceChildren(
      h('p', { class: 'muted small' }, 'Click a bubble to see what it is, open it, or add your own bubble to it.'),
      h('ul', { class: 'mm-tips small' },
        h('li', {}, 'Drag a bubble to move it (its branch comes along). Drag empty space to look around.'),
        h('li', {}, 'The small circle next to a bubble folds or unfolds its branch; the number says how much is inside.'),
        h('li', {}, 'Scroll or pinch to zoom. "Fit" shows the whole map, "Tidy up" puts every bubble back in place.')));
    return;
  }
  const parts = [h('h4', { class: 'mm-p-title' }, n.label)];
  const info = mmDetails(n);
  if (info) parts.push(h('p', { class: 'muted small mm-p-info' }, info));
  const acts = h('div', { class: 'row mm-p-acts' });
  if (n.kind === 'resource' && safeUrl(n.ref.url)) acts.append(h('a', { class: 'btn primary', href: safeUrl(n.ref.url), target: '_blank', rel: 'noopener noreferrer' }, 'Open link ↗'));
  else if (n.kind !== 'mine' && n.kind !== 'root' && n.kind !== 'more' && (n.ref || n.go)) acts.append(h('button', { type: 'button', class: 'primary', onclick: () => mmGo(n) }, 'Open'));
  if (n.children.length && n.parent) acts.append(h('button', { type: 'button', onclick: () => { mmSetFold(n.key, !mmFolded(n)); MM.dirty = true; renderMindMap(); } }, mmFolded(n) ? 'Unfold branch' : 'Fold branch'));
  if (MM.mode !== 'outline') acts.append(h('button', { type: 'button', class: 'ghost', onclick: () => mmCenterOn(n.key) }, 'Center'));
  if (acts.childNodes.length) parts.push(acts);

  if (n.kind !== 'more') {
    const input = h('input', { id: 'mm-add-text', placeholder: 'New bubble: idea, question, link to remember…', maxlength: 140, required: true, 'aria-label': 'New bubble text' });
    parts.push(h('h4', { class: 'sub' }, 'Add a bubble here'),
      h('form', { class: 'inline-form mm-add', autocomplete: 'off', onsubmit: (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        if (state.mapnodes.length >= 500) { toast('That’s 500 bubbles, the most a map keeps. Delete some first.'); return; }
        const m = { id: uid(), map: MM.map, parent: n.key, text: text.slice(0, 140), note: '', color: '', createdAt: Date.now() };
        state.mapnodes.push(m);
        if (n.parent && mmFolded(n)) mmSetFold(n.key, false);
        MM.sel = 'my:' + m.id; MM.dirty = true;
        commit();
        toast('Bubble added');
        const again = $('#mm-add-text'); if (again) again.focus();
      } }, input, h('button', { class: 'primary', type: 'submit' }, 'Add')));
  }

  if (n.kind === 'mine') {
    const m = n.ref;
    const text = h('input', { value: m.text, maxlength: 140, 'aria-label': 'Bubble text', required: true });
    const note = h('textarea', { rows: 3, maxlength: 2000, placeholder: 'Notes (optional)', 'aria-label': 'Bubble notes' });
    note.value = m.note;
    let color = m.color;
    const chips = h('div', { class: 'mm-colors', role: 'radiogroup', 'aria-label': 'Color' },
      ['', ...MAP_COLORS].map((c) => {
        const b = h('button', { type: 'button', class: 'mm-swatch t-' + (c || 'auto') + (c === color ? ' on' : ''), role: 'radio', 'aria-checked': String(c === color), 'aria-label': c ? MM_COLOR_NAMES[c] : 'Same as branch', title: c ? MM_COLOR_NAMES[c] : 'Same as branch' });
        b.addEventListener('click', () => { color = c; chips.querySelectorAll('.mm-swatch').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }); });
        return b;
      }));
    // Re-attach: any bubble on this map except itself and what hangs off it
    const skip = new Set(['my:' + m.id, ...[...mmDescendantsOf(m.id)].map((i) => 'my:' + i)]);
    const where = h('select', { 'aria-label': 'Attached to' });
    let count = 0;
    for (const [key, x] of MM.index) {
      if (skip.has(key) || x.kind === 'more' || count > 400) continue;
      count++;
      where.append(h('option', { value: key, selected: key === m.parent || (n.orphan && key === MM.tree.key) }, '  '.repeat(Math.max(0, x.depth)) + x.label.slice(0, 60)));
    }
    parts.push(h('h4', { class: 'sub' }, 'Edit your bubble'),
      h('form', { class: 'mm-edit', autocomplete: 'off', onsubmit: (e) => {
        e.preventDefault();
        const t = text.value.trim();
        if (!t) return;
        Object.assign(m, { text: t.slice(0, 140), note: note.value.slice(0, 2000), color, parent: where.value || m.parent });
        if (where.value) m.map = MM.map;
        MM.dirty = true; commit(); toast('Saved');
      } },
      h('label', { class: 'small' }, 'Text', text),
      h('label', { class: 'small' }, 'Notes', note),
      h('div', { class: 'small' }, h('span', { class: 'mm-lbl' }, 'Color'), chips),
      h('label', { class: 'small' }, 'Attached to', where),
      h('div', { class: 'row' },
        h('button', { class: 'primary', type: 'submit' }, 'Save'),
        h('button', { type: 'button', class: 'danger', onclick: async () => {
          const kids = mmDescendantsOf(m.id);
          const msg = kids.size ? `Delete “${m.text}” and the ${kids.size} bubble${kids.size > 1 ? 's' : ''} attached to it?` : `Delete “${m.text}”?`;
          if (!(await askConfirm(msg, 'Delete'))) return;
          state.mapnodes = state.mapnodes.filter((x) => x.id !== m.id && !kids.has(x.id));
          MM.sel = n.parent ? n.parent.key : null; MM.dirty = true;
          commit(); toast('Deleted');
        } }, 'Delete'))));
  }
  box.replaceChildren(...parts);
}

/* ---------------- Render ---------------- */
function renderMindMap() {
  const view = $('#view-mindmap');
  if (!view) return;
  if (view.hidden) { MM.dirty = true; return; }
  MM.dirty = false;
  $$('#mm-maps button').forEach((b) => { const on = b.dataset.mmap === MM.map; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  $$('#mm-modes button').forEach((b) => { const on = b.dataset.mmode === MM.mode; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  // Hub: a second, data-driven view (hub.js) with its own layout
  const hub = MM.mode === 'hub';
  $('#mm-hub').hidden = !hub;
  $('#view-mindmap .mm-bar').hidden = hub;
  $('#mm-grid').hidden = hub;
  $('#mm-new').hidden = hub;
  if (hub) { if (typeof renderHub === 'function') renderHub(); return; }
  const { root, index } = mmBuild(MM.map);
  MM.tree = root; MM.index = index;
  if (MM.sel && !index.has(MM.sel)) MM.sel = null;
  // Search: unfold whatever leads to a match
  MM.qOpen = null;
  if (MM.q) {
    MM.qOpen = new Set();
    for (const n of index.values()) if (mmMatches(n)) for (let p = n.parent; p; p = p.parent) MM.qOpen.add(p.key);
  }
  const hits = MM.q ? [...index.values()].filter(mmMatches).length : 0;
  $('#mm-count').textContent = MM.q ? (hits ? `${hits} found` : 'Nothing found') : `${index.size} bubbles`;
  $('#mm-canvas').hidden = MM.mode === 'outline';
  $('#mm-outline').hidden = MM.mode !== 'outline';
  $$('.mm-maponly').forEach((el) => { el.hidden = MM.mode === 'outline'; });
  $('#mm-canvas').classList.toggle('hud', MM.mode === 'orbit');
  if (MM.mode !== 'outline') {
    if (MM.mode === 'orbit') { MM.laid = mmOrbitLayout(root); mmDrawOrbit(); }
    else { MM.laid = mmLayout(root); mmDrawMap(); }
    if (MM.views[mmViewKey()]) { MM.view = MM.views[mmViewKey()]; mmApplyView(); } else mmFitView();
    MM.enter = false;
  } else {
    $('#mm-outline').replaceChildren(h('ul', { class: 'mm-tree' }, mmOutline(root)));
  }
  mmReadout();
  mmRenderPanel();
}
window.renderMindMap = renderMindMap;

function mmSelect(key) {
  MM.sel = key;
  $$('#mm-svg .mm-node.sel, #mm-outline .mm-o-item.sel').forEach((x) => x.classList.remove('sel'));
  const el = MM.els.get(key);
  if (el) el.g.classList.add('sel');
  const o = $(`#mm-outline .mm-o-item[data-key="${CSS.escape(key)}"]`);
  if (o) o.classList.add('sel');
  mmRenderPanel();
}

/* ---------------- Pointer: drag bubbles, pan, zoom, pinch ---------------- */
function bindMindMap() {
  const svg = $('#mm-svg');
  const pts = new Map();
  let act = null; // { type: 'node'|'pan'|'pinch', ... }
  const local = (e) => { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  svg.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    pts.set(e.pointerId, local(e));
    svg.setPointerCapture(e.pointerId);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      act = { type: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), k: MM.view.k };
      return;
    }
    const fold = e.target.closest('.mm-fold');
    if (fold) { act = { type: 'fold', key: fold.dataset.fold }; return; }
    const node = e.target.closest('.mm-node');
    const p = local(e);
    if (node) {
      const key = node.dataset.key;
      const o = (mmPos[mmPosKey()] || {})[key] || [0, 0];
      act = { type: 'node', key, sx: p.x, sy: p.y, o: [...o], moved: false };
    } else {
      act = { type: 'pan', sx: p.x, sy: p.y, vx: MM.view.x, vy: MM.view.y, moved: false };
      svg.classList.add('panning');
    }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !act) return;
    pts.set(e.pointerId, local(e));
    const p = local(e);
    if (act.type === 'pinch' && pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (act.d > 10) mmZoom((act.k * d / act.d) / MM.view.k, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (act.type === 'pan') {
      if (Math.hypot(p.x - act.sx, p.y - act.sy) > 3) act.moved = true;
      MM.view = { ...MM.view, x: act.vx + p.x - act.sx, y: act.vy + p.y - act.sy };
      MM.views[mmViewKey()] = MM.view;
      mmApplyView();
    } else if (act.type === 'node') {
      const dx = (p.x - act.sx) / MM.view.k, dy = (p.y - act.sy) / MM.view.k;
      if (!act.moved && Math.hypot(p.x - act.sx, p.y - act.sy) < 5) return;
      act.moved = true;
      (mmPos[mmPosKey()] ||= {})[act.key] = [act.o[0] + dx, act.o[1] + dy];
      svg.classList.add('dragging');
      mmPlace();
    }
  });
  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    svg.classList.remove('panning', 'dragging');
    if (!act) return;
    if (act.type === 'fold' && e.type === 'pointerup') {
      const n = MM.index.get(act.key);
      if (n) { mmSetFold(n.key, !mmFolded(n)); renderMindMap(); }
    } else if (act.type === 'node') {
      if (act.moved) mmStore.set('secondbrain.mmpos', mmPos);
      else if (e.type === 'pointerup') { const n = MM.index.get(act.key); if (n && n.kind !== 'more') mmSelect(act.key); }
    }
    act = null;
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = local(e);
    mmZoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), p.x, p.y);
  }, { passive: false });
  svg.addEventListener('keydown', (e) => {
    const node = e.target.closest && e.target.closest('.mm-node');
    if (node && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); mmSelect(node.dataset.key); return; }
    const step = 60;
    const pan = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (pan && !node) { e.preventDefault(); MM.view = { ...MM.view, x: MM.view.x + pan[0], y: MM.view.y + pan[1] }; MM.views[mmViewKey()] = MM.view; mmApplyView(); }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); mmZoom(1.2); }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); mmZoom(1 / 1.2); }
  });

  $('#mm-maps').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mmap]');
    if (!b || b.dataset.mmap === MM.map) return;
    MM.map = b.dataset.mmap; MM.sel = null; MM.enter = true; mmPrefs(); renderMindMap();
  });
  $('#mm-modes').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mmode]');
    if (!b) return;
    MM.mode = b.dataset.mmode; MM.enter = true; mmPrefs(); renderMindMap();
  });
  $('#mm-outline').addEventListener('click', (e) => {
    const b = e.target.closest('.mm-o-item');
    if (!b) return;
    if (b.closest('summary')) e.preventDefault(); // the name selects; the arrow folds
    mmSelect(b.dataset.key);
  });
  let qt;
  $('#mm-search').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { MM.q = e.target.value.trim().toLowerCase(); renderMindMap(); }, 150); });
  $('#mm-zoom-in').addEventListener('click', () => mmZoom(1.25));
  $('#mm-zoom-out').addEventListener('click', () => mmZoom(1 / 1.25));
  $('#mm-fit').addEventListener('click', mmFitView);
  $('#mm-tidy').addEventListener('click', () => {
    delete mmPos[mmPosKey()]; delete mmFold[MM.map];
    mmStore.set('secondbrain.mmpos', mmPos); mmStore.set('secondbrain.mmfold', mmFold);
    delete MM.views[mmViewKey()];
    renderMindMap(); toast('Map tidied up');
  });
  $('#mm-new').addEventListener('click', () => {
    if (!MM.sel || !MM.index.has(MM.sel) || MM.index.get(MM.sel).kind === 'more') mmSelect(MM.tree.key);
    const inp = $('#mm-add-text');
    if (inp) { inp.scrollIntoView({ block: 'nearest' }); inp.focus(); }
  });
  window.addEventListener('hashchange', () => { if (location.hash === '#mindmap') { MM.enter = true; requestAnimationFrame(renderMindMap); } });
  window.addEventListener('resize', () => { if (!$('#view-mindmap').hidden && !MM.views[mmViewKey()]) mmFitView(); });
}

function initMindMap() {
  if (!$('#view-mindmap')) return;
  bindMindMap();
  MM.dirty = true;
  if (location.hash === '#mindmap') requestAnimationFrame(renderMindMap);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMindMap);
else initMindMap();
