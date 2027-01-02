/* Library: your PDF books from a folder on this computer, plus your Google Books shelves.
   - PDFs: pick a folder once (Chrome / Edge). The folder is remembered in this browser (IndexedDB);
     after a browser restart one click lets the dashboard read it again. Files are read, never
     copied, uploaded, moved or changed. Covers are drawn from page 1 (pdf.js) and kept on this device.
     Where folder picking isn't offered (Firefox, some embedded views) the folder is chosen for this
     visit only.
   - Reader: a themed page reader that remembers the page you stopped on.
   - Google Books: the same Google sign-in as YouTube and Calendar. Shelves and covers are read; the
     dashboard never changes your shelves. Bought books open in Google Play Books.
   - Status (To read / Reading / Finished), progress, search, sort and your own collections are kept
     in the dashboard's data (state.books, state.shelves), so backups and sync include them.
   Uses app.js (h, $, $$, state, commit, toast, uid, str, askConfirm, showView), school.js (scScript)
   and ent.js (ytaId, ytaLoadGis, YTA_ID_RE, ytaLs). */
'use strict';

const LIB = {
  dir: null, perm: 'none', session: false, files: [], scanning: false, scanned: false, folderName: '',
  covers: new Map(), coverQueue: [], coverBusy: 0, obs: null,
  q: '', src: 'all', status: 'any', shelf: '', sort: 'recent',
  rd: null, // reader: { book, file, doc, page, pages, zoom, rendering }
};
const LIB_SORTS = [['recent', 'Recently read'], ['title', 'Title A–Z'], ['added', 'Recently added'], ['progress', 'Most progress']];
const LIB_STATUS = { want: 'To read', reading: 'Reading', done: 'Finished' };
const LIB_SCAN = { depth: 6, files: 3000, dirs: 800 };
const GB_KEY = 'secondbrain.gbooks';
const GB_SCOPE = 'https://www.googleapis.com/auth/books';
const GB_API = 'https://www.googleapis.com/books/v1/';
const GB = { token: '', exp: 0, client: null, busy: false };
const GB_SKIP = new Set([6, 8, 9]); // Recently viewed, Books for you, Browsing history
const GB_STATUS = { 2: 'want', 3: 'reading', 4: 'done' }; // To read, Reading now, Have read

/* ---- Small helpers ---- */
// The page's security policy blocks style="…" attributes, so bars get their width through the CSSOM
function libBarEl(cls, pct, extra) { const e = h('span', { class: cls, ...(extra || {}) }); e.style.setProperty('--p', pct + '%'); return e; }
function libIc(id, cls) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  s.setAttribute('class', 'ic' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#' + id); s.append(u); return s;
}
function libHash(s) { let x = 0x811c9dc5; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193); } return (x >>> 0).toString(36); }
const libPdfId = (path) => 'pdf-' + libHash(path.toLowerCase()) + '-' + path.length.toString(36);
const libTitle = (name) => name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\s{2,}/g, ' ').trim() || name;
const libBook = (id) => state.books.find((b) => b.id === id);
function libEnsure(id, extra) {
  let b = libBook(id);
  if (!b) { b = { id, src: id.startsWith('gb-') ? 'gb' : 'pdf', path: '', title: '', author: '', status: '', page: 0, pages: 0, opened: 0, shelves: [], createdAt: Date.now(), updatedAt: Date.now() }; state.books.push(b); }
  if (extra) Object.entries(extra).forEach(([k, v]) => { if (v !== undefined && v !== '' && v !== 0) b[k] = v; });
  return b;
}
function libTouch(b) { b.updatedAt = Date.now(); }
const libPct = (b) => (b && b.pages ? Math.min(100, Math.round(((b.status === 'done' ? b.pages : b.page) / b.pages) * 100)) : 0);

/* ---- IndexedDB: the folder handle and drawn covers (this device only) ---- */
let libDbP = null;
function libDb() {
  if (!libDbP) libDbP = new Promise((res, rej) => {
    if (!window.indexedDB) { rej(new Error('no idb')); return; }
    const r = indexedDB.open('secondbrain-library', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('covers'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return libDbP;
}
async function libIdb(store, mode, fn) {
  const db = await libDb();
  return new Promise((res, rej) => { const tx = db.transaction(store, mode); const q = fn(tx.objectStore(store)); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
}
const libIdbGet = (store, key) => libIdb(store, 'readonly', (s) => s.get(key)).catch(() => undefined);
const libIdbPut = (store, key, val) => libIdb(store, 'readwrite', (s) => s.put(val, key)).catch(() => undefined);
const libIdbDel = (store, key) => libIdb(store, 'readwrite', (s) => s.delete(key)).catch(() => undefined);

/* ---- The PDF folder ---- */
const libCanPick = () => typeof window.showDirectoryPicker === 'function';
async function libRestore() {
  const h0 = await libIdbGet('kv', 'folder');
  if (!h0 || typeof h0.queryPermission !== 'function') return;
  LIB.dir = h0; LIB.folderName = h0.name || '';
  try { LIB.perm = await h0.queryPermission({ mode: 'read' }); } catch { LIB.perm = 'prompt'; }
  if (LIB.perm === 'granted') await libScan(); else renderLibrary();
}
async function libPick() {
  if (libCanPick()) {
    try {
      const d = await window.showDirectoryPicker({ id: 'chadwick-books', mode: 'read' });
      LIB.dir = d; LIB.folderName = d.name; LIB.perm = 'granted'; LIB.session = false;
      await libIdbPut('kv', 'folder', d);
      await libScan(); return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      // Not allowed here (an embedded view, a system folder): fall back to picking for this visit
    }
  }
  $('#lib-files').click();
}
async function libReconnect() {
  if (!LIB.dir) return libPick();
  try { LIB.perm = await LIB.dir.requestPermission({ mode: 'read' }); } catch { LIB.perm = 'denied'; }
  if (LIB.perm === 'granted') { await libScan(); return true; }
  toast('The browser didn\u2019t allow the folder. Choose it again.');
  renderLibrary(); return false;
}
async function libForget() {
  if (!(await askConfirm('Stop using this books folder? Your PDFs stay where they are; reading progress and collections are kept.', 'Stop using'))) return;
  await libIdbDel('kv', 'folder');
  LIB.dir = null; LIB.perm = 'none'; LIB.files = []; LIB.scanned = false; LIB.folderName = ''; LIB.session = false;
  renderLibrary();
}
async function libScan() {
  if (!LIB.dir || LIB.scanning) return;
  LIB.scanning = true; renderLibrary();
  const out = []; let dirs = 0;
  const walk = async (dir, prefix, depth) => {
    if (depth > LIB_SCAN.depth || out.length >= LIB_SCAN.files || dirs++ > LIB_SCAN.dirs) return;
    for await (const [name, hd] of dir.entries()) {
      if (out.length >= LIB_SCAN.files) break;
      if (name.startsWith('.')) continue;
      const path = prefix ? prefix + '/' + name : name;
      if (hd.kind === 'directory') await walk(hd, path, depth + 1);
      else if (/\.pdf$/i.test(name)) out.push({ id: libPdfId(path), path, name, title: libTitle(name), folder: prefix, handle: hd, file: null });
    }
  };
  try { await walk(LIB.dir, '', 0); } catch { toast('Couldn\u2019t read part of the books folder'); }
  LIB.files = out; LIB.scanning = false; LIB.scanned = true;
  renderLibrary();
}
function libFromInput(list) {
  const out = [];
  for (const f of list) {
    if (!/\.pdf$/i.test(f.name)) continue;
    const path = (f.webkitRelativePath || f.name).split('/').slice(f.webkitRelativePath ? 1 : 0).join('/') || f.name;
    out.push({ id: libPdfId(path), path, name: f.name, title: libTitle(f.name), folder: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '', handle: null, file: f });
    if (out.length >= LIB_SCAN.files) break;
  }
  if (!out.length) { toast('No PDFs in what you picked'); return; }
  const top = list[0] && list[0].webkitRelativePath ? list[0].webkitRelativePath.split('/')[0] : 'Picked files';
  LIB.files = out; LIB.scanned = true; LIB.session = true; LIB.folderName = top; LIB.perm = 'granted';
  toast(`${out.length} PDF${out.length === 1 ? '' : 's'} added for this visit`);
  renderLibrary();
}
async function libFile(it) {
  if (it.file) return it.file;
  if (!it.handle) throw new Error('no file');
  return it.handle.getFile();
}

/* ---- pdf.js ---- */
async function libPdfjs() {
  if (!window.pdfjsLib) await scScript('vendor/pdfjs/pdf.min.js');
  const lib = window.pdfjsLib;
  if (location.protocol === 'file:') { if (!window.pdfjsWorker) await scScript('vendor/pdfjs/pdf.worker.min.js'); }
  else if (!lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.js', location.href).href;
  return lib;
}
// One shared worker: documents then get distinct ids, so fonts from two books drawn at once can't mix
let libWorker = null;
async function libOpenDoc(file) {
  const lib = await libPdfjs();
  if (!libWorker && lib.PDFWorker && location.protocol !== 'file:') { try { libWorker = new lib.PDFWorker({ name: 'library' }); } catch { libWorker = null; } }
  return lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, ...(libWorker ? { worker: libWorker } : {}) }).promise;
}

/* ---- Covers: page 1 drawn small, kept in IndexedDB by file size and date ---- */
function libQueueCover(it) {
  if (LIB.covers.has(it.id) || LIB.coverQueue.includes(it)) return;
  LIB.coverQueue.push(it); libPumpCovers();
}
async function libPumpCovers() {
  while (LIB.coverBusy < 2 && LIB.coverQueue.length) {
    const it = LIB.coverQueue.shift(); LIB.coverBusy++;
    libCover(it).finally(() => { LIB.coverBusy--; libPumpCovers(); });
  }
}
async function libCover(it) {
  try {
    const f = await libFile(it);
    const key = it.id + ':' + f.size + ':' + f.lastModified;
    let c = await libIdbGet('covers', key);
    if (!c) {
      if (f.size > 300 * 1024 * 1024) return;
      const doc = await libOpenDoc(f);
      const page = await doc.getPage(1);
      const v0 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 300 / v0.width });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      c = { url: cv.toDataURL('image/jpeg', 0.72), pages: doc.numPages };
      doc.destroy();
      libIdbPut('covers', key, c);
    }
    LIB.covers.set(it.id, c.url);
    const b = libBook(it.id);
    if (b && c.pages && b.pages !== c.pages) { b.pages = c.pages; libTouch(b); save(); }
    else if (!b) it.pages = c.pages;
    $$(`[data-lib-cover="${it.id}"]`).forEach((el) => libPaintCover(el, it.id));
    $$(`[data-lib-meta="${it.id}"]`).forEach((el) => { el.textContent = libMeta(libItemById(it.id)); });
  } catch { /* an unreadable or protected PDF keeps its drawn placeholder */ }
}
function libPaintCover(el, id) {
  const url = LIB.covers.get(id);
  if (!url) return;
  el.replaceChildren(h('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' }));
  el.classList.add('has-img');
}

/* ---- Google Books ---- */
function gbLoad() {
  try {
    const d = JSON.parse(ytaLs.get(GB_KEY) || 'null');
    if (!d || typeof d !== 'object') return { at: 0, shelves: [], vols: [] };
    const okImg = (u) => (typeof u === 'string' && /^https:\/\/(books\.google\.com|books\.googleusercontent\.com)\//.test(u) ? u : '');
    const okLink = (u) => (typeof u === 'string' && /^https:\/\/(play\.google\.com|books\.google\.com|www\.google\.com\/books)\//.test(u) ? u : '');
    return {
      at: Number.isFinite(d.at) ? d.at : 0,
      shelves: (Array.isArray(d.shelves) ? d.shelves : []).filter((s) => s && Number.isFinite(s.id)).map((s) => ({ id: s.id, title: str(s.title, 60) })).slice(0, 40),
      vols: (Array.isArray(d.vols) ? d.vols : []).filter((v) => v && typeof v.id === 'string' && /^[\w-]{4,40}$/.test(v.id)).map((v) => ({
        id: v.id, title: str(v.title, 200) || 'Untitled', author: str(v.author, 120), thumb: okImg(v.thumb), link: okLink(v.link),
        shelf: Number.isFinite(v.shelf) ? v.shelf : -1, pages: Number.isFinite(v.pages) ? v.pages : 0,
      })).slice(0, 2000),
    };
  } catch { return { at: 0, shelves: [], vols: [] }; }
}
let gbData = gbLoad();
function gbSave() { try { ytaLs.set(GB_KEY, JSON.stringify(gbData)); } catch { /* storage full: the list stays for this visit */ } }
async function gbConnect() {
  const id = ytaId();
  if (!YTA_ID_RE.test(id)) { toast('Add your Google client ID first (Calendar → Google Calendar, or Entertainment → YouTube)'); return; }
  if (location.protocol === 'file:') { toast('Google sign-in needs the dashboard served (Docker at localhost:8080, or the Claude link)'); return; }
  try { await ytaLoadGis(); } catch { toast('Couldn\u2019t reach Google sign-in. Check the connection and try again.'); return; }
  if (!GB.client || GB.client._id !== id) {
    GB.client = google.accounts.oauth2.initTokenClient({
      client_id: id, scope: GB_SCOPE,
      callback: (r) => {
        if (r && r.access_token && google.accounts.oauth2.hasGrantedAllScopes(r, GB_SCOPE)) {
          GB.token = r.access_token; GB.exp = Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60000;
          gbFetch();
        } else toast('Sign-in didn\u2019t give access to your Google Books shelves');
      },
      error_callback: (e) => { if (e && e.type !== 'popup_closed') toast('Sign-in didn\u2019t finish' + (e.type === 'popup_failed_to_open' ? ': allow pop-ups for this page' : '')); },
    });
    GB.client._id = id;
  }
  GB.client.requestAccessToken({ prompt: gbData.at ? '' : 'consent' });
}
async function gbGet(path, params = {}) {
  const u = new URL(GB_API + path);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + GB.token } });
  if (r.status === 401) { GB.token = ''; throw new Error('expired'); }
  if (r.status === 403) throw new Error('forbidden');
  if (!r.ok) throw new Error('http ' + r.status);
  return r.json();
}
async function gbFetch() {
  if (!GB.token || Date.now() > GB.exp) { gbConnect(); return; }
  if (GB.busy) return;
  GB.busy = true; renderLibrary();
  try {
    const sh = await gbGet('mylibrary/bookshelves');
    const shelves = (sh.items || []).filter((s) => Number.isFinite(s.id) && !GB_SKIP.has(s.id) && s.volumeCount > 0).slice(0, 30);
    const seen = new Map();
    for (const s of shelves) {
      for (let start = 0; start < Math.min(s.volumeCount, 400); start += 40) {
        const page = await gbGet(`mylibrary/bookshelves/${s.id}/volumes`, { maxResults: 40, startIndex: start, projection: 'lite' });
        for (const v of page.items || []) {
          if (!v || typeof v.id !== 'string') continue;
          const vi = v.volumeInfo || {};
          const img = String((vi.imageLinks && (vi.imageLinks.thumbnail || vi.imageLinks.smallThumbnail)) || '').replace(/^http:/, 'https:').replace(/&edge=curl/, '');
          const link = String((v.accessInfo && v.accessInfo.webReaderLink) || vi.infoLink || vi.canonicalVolumeLink || '').replace(/^http:/, 'https:');
          const prev = seen.get(v.id);
          // A book on several shelves keeps the shelf that says most about it (Reading now first)
          const rank = (id) => ({ 3: 0, 2: 1, 4: 2 }[id] ?? 3);
          if (prev && rank(prev.shelf) <= rank(s.id)) continue;
          seen.set(v.id, { id: v.id, title: vi.title || 'Untitled', author: (vi.authors || []).join(', '), thumb: img, link, shelf: s.id, pages: vi.pageCount || 0 });
        }
        if (!(page.items || []).length) break;
      }
    }
    gbData = { at: Date.now(), shelves: shelves.map((s) => ({ id: s.id, title: s.title })), vols: [...seen.values()] };
    gbSave(); gbData = gbLoad();
    toast(`Google Books: ${gbData.vols.length} book${gbData.vols.length === 1 ? '' : 's'}`);
  } catch (e) {
    toast(e.message === 'expired' ? 'Google sign-in expired. Click Google Books again.' : e.message === 'forbidden'
      ? 'Google said no: turn on the "Books API" in your Google Cloud project (see Library help)' : 'Couldn\u2019t load Google Books. Try again.');
  }
  GB.busy = false; renderLibrary();
}
function gbForget() {
  if (GB.token && window.google && google.accounts) google.accounts.oauth2.revoke(GB.token, () => {});
  GB.token = ''; GB.exp = 0; gbData = { at: 0, shelves: [], vols: [] }; ytaLs.del(GB_KEY);
  toast('Google Books list removed from this device'); renderLibrary();
}

/* ---- One list of items: PDFs found, Google books, and saved books not currently reachable ---- */
function libItems() {
  const items = new Map();
  for (const f of LIB.files) items.set(f.id, { id: f.id, kind: 'pdf', title: f.title, author: '', folder: f.folder, f });
  for (const v of gbData.vols) items.set('gb-' + v.id, { id: 'gb-' + v.id, kind: 'gb', title: v.title, author: v.author, v });
  // Books you've started or filed stay listed even while their folder isn't open
  for (const b of state.books) if (!items.has(b.id) && (b.status || b.shelves.length || b.page)) items.set(b.id, { id: b.id, kind: b.src, title: b.title || 'Untitled', author: b.author, missing: true });
  return [...items.values()].map((it) => ({ ...it, b: libBook(it.id) }));
}
const libItemById = (id) => libItems().find((x) => x.id === id);
function libStatusOf(it) {
  if (it.b && it.b.status) return it.b.status;
  if (it.kind === 'gb' && it.v && GB_STATUS[it.v.shelf]) return GB_STATUS[it.v.shelf];
  return '';
}
function libMeta(it) {
  if (!it) return '';
  const b = it.b, pages = (b && b.pages) || (it.f && it.f.pages) || (it.v && it.v.pages) || 0;
  const bits = [];
  if (it.author) bits.push(it.author);
  if (it.kind === 'gb') bits.push('Google Books');
  else if (it.folder) bits.push(it.folder.split('/').pop());
  if (b && b.page && pages && b.status !== 'done') bits.push(`p. ${b.page} of ${pages}`);
  else if (pages) bits.push(`${pages} pages`);
  return bits.join(' · ');
}
function libFiltered() {
  const q = LIB.q.trim().toLowerCase();
  let list = libItems().filter((it) => {
    if (LIB.src !== 'all' && it.kind !== LIB.src) return false;
    const st = libStatusOf(it);
    if (LIB.status !== 'any' && (LIB.status === 'none' ? st : st !== LIB.status)) return false;
    if (LIB.shelf && !(it.b && it.b.shelves.includes(LIB.shelf))) return false;
    if (q && !`${it.title} ${it.author} ${it.folder || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const t = (x) => x.title.toLowerCase();
  const by = {
    title: (a, b) => t(a).localeCompare(t(b)),
    recent: (a, b) => ((b.b && b.b.opened) || 0) - ((a.b && a.b.opened) || 0) || t(a).localeCompare(t(b)),
    added: (a, b) => ((b.b && b.b.createdAt) || (b.f ? 1 : 0)) - ((a.b && a.b.createdAt) || (a.f ? 1 : 0)) || t(a).localeCompare(t(b)),
    progress: (a, b) => libPct(b.b) - libPct(a.b) || t(a).localeCompare(t(b)),
  }[LIB.sort] || ((a, b) => t(a).localeCompare(t(b)));
  return list.sort(by);
}

/* ---- Page ---- */
function libCoverEl(it, big) {
  const el = h('div', { class: 'lib-cover' + (big ? ' big' : ''), 'data-lib-cover': it.id, 'aria-hidden': 'true' });
  const hue = parseInt(libHash(it.title), 36) % 360;
  el.style.setProperty('--lib-h', hue);
  el.append(h('span', { class: 'lib-ph' }, h('span', { class: 'lib-ph-t' }, it.title), it.author ? h('span', { class: 'lib-ph-a' }, it.author) : null));
  if (it.kind === 'gb' && it.v && it.v.thumb) { el.replaceChildren(h('img', { src: it.v.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })); el.classList.add('has-img'); }
  else if (LIB.covers.has(it.id)) libPaintCover(el, it.id);
  else if (it.f) { el.dataset.libQueue = it.id; if (LIB.obs) LIB.obs.observe(el); else libQueueCover(it.f); }
  const pct = libPct(it.b);
  if (pct && libStatusOf(it) === 'reading') el.append(libBarEl('lib-prog', pct, { title: pct + '% read' }));
  if (libStatusOf(it) === 'done') el.append(h('span', { class: 'lib-done', title: 'Finished' }, '✓'));
  return el;
}
function libCard(it) {
  const st = libStatusOf(it);
  return h('div', { class: 'lib-book' + (it.missing ? ' missing' : ''), role: 'listitem' },
    h('button', { type: 'button', class: 'lib-open', title: it.kind === 'gb' ? 'Open in Google Play Books' : it.missing ? 'Open the books folder to read this' : 'Read', onclick: () => libOpen(it.id) },
      libCoverEl(it),
      h('span', { class: 'lib-title' }, it.title),
      h('span', { class: 'lib-meta', 'data-lib-meta': it.id }, libMeta(it))),
    h('div', { class: 'lib-row' },
      st ? h('span', { class: 'lib-st st-' + st }, LIB_STATUS[st]) : h('span', { class: 'lib-st st-none' }, it.kind === 'gb' ? 'Google' : 'PDF'),
      h('button', { type: 'button', class: 'lib-more', 'aria-label': 'Details for ' + it.title, title: 'Status, collections and details', onclick: () => libDetails(it.id) }, '⋯')));
}
function libChips(label, cur, opts, set) {
  return h('div', { class: 'chips lib-chips', role: 'group', 'aria-label': label },
    opts.map(([k, name, n]) => h('button', { type: 'button', class: cur === k ? 'active' : '', 'aria-pressed': String(cur === k), onclick: () => { set(k); renderLibrary(); } },
      name, n != null ? h('span', { class: 'count' }, ' ' + n) : null)));
}
function renderLibTools() {
  const tools = $('#lib-tools'); if (!tools) return;
  const kids = [];
  if (LIB.dir && LIB.perm !== 'granted' && !LIB.session) kids.push(h('button', { type: 'button', class: 'primary', onclick: libReconnect }, '↻ Open ' + (LIB.folderName || 'books folder')));
  else if (LIB.dir || LIB.session) kids.push(h('button', { type: 'button', class: 'ghost lib-folder-btn', title: LIB.session ? 'Pick the folder again' : 'Look for new PDFs in this folder', onclick: () => (LIB.session ? libPick() : libScan()) }, libIc('i-files'), LIB.scanning ? 'Reading folder…' : (LIB.folderName || 'Folder') + ' ↻'));
  else kids.push(h('button', { type: 'button', class: 'primary', onclick: libPick }, 'Choose PDF folder'));
  kids.push(h('button', { type: 'button', class: 'ghost lib-gb-btn', onclick: () => (GB.token && Date.now() < GB.exp ? gbFetch() : gbConnect()) },
    libIc('i-gbook'), GB.busy ? 'Loading Google Books…' : gbData.at ? 'Google Books ↻' : 'Connect Google Books'));
  tools.replaceChildren(...kids);
}
function renderLibrary() {
  renderLibToday();
  const root = $('#lib-root'); if (!root || $('#view-library').hidden) return;
  renderLibTools();
  const all = libItems();
  if (!all.length) {
    root.replaceChildren(h('article', { class: 'card lib-empty' },
      h('div', { class: 'lib-empty-art', 'aria-hidden': 'true' }, h('span'), h('span'), h('span'), h('span')),
      h('h3', {}, LIB.scanning ? 'Reading your books folder…' : 'Your library is empty'),
      h('p', { class: 'muted' }, LIB.scanning ? 'Covers appear as each book is found.' : LIB.dir && LIB.perm !== 'granted'
        ? 'The browser asks again after it restarts. Click "Open ' + (LIB.folderName || 'books folder') + '" to let the dashboard read it.'
        : 'Choose the folder where you keep PDF books, or connect Google Books. Files stay where they are: nothing is copied or uploaded.'),
      LIB.scanning ? null : h('div', { class: 'row' },
        h('button', { type: 'button', class: 'primary', onclick: LIB.dir && LIB.perm !== 'granted' ? libReconnect : libPick }, LIB.dir && LIB.perm !== 'granted' ? 'Open folder' : 'Choose PDF folder'),
        h('button', { type: 'button', class: 'ghost', onclick: gbConnect }, 'Connect Google Books'))));
    return;
  }
  const reading = all.filter((it) => libStatusOf(it) === 'reading').sort((a, b) => ((b.b && b.b.opened) || 0) - ((a.b && a.b.opened) || 0)).slice(0, 8);
  const cnt = (fn) => all.filter(fn).length;
  const list = libFiltered();
  const search = h('input', { type: 'search', class: 'lib-search', placeholder: 'Search titles, authors, folders…', 'aria-label': 'Search your library', maxlength: '80', value: LIB.q,
    oninput: (e) => { LIB.q = e.target.value; libDrawGrid(); } });
  const sort = h('select', { class: 'lib-sort', 'aria-label': 'Sort books', onchange: (e) => { LIB.sort = e.target.value; libDrawGrid(); } },
    LIB_SORTS.map(([k, n]) => h('option', { value: k, selected: LIB.sort === k }, n)));
  root.replaceChildren(
    reading.length ? h('article', { class: 'card lib-continue' },
      h('div', { class: 'card-head' }, h('h3', {}, libIc('i-library', 'ttl'), 'Continue reading')),
      h('div', { class: 'lib-shelf-row', role: 'list' }, reading.map(libCard))) : null,
    h('article', { class: 'card lib-main' },
      h('div', { class: 'lib-bar' }, search, sort),
      libChips('Source', LIB.src, [['all', 'All', all.length], ['pdf', 'PDFs', cnt((x) => x.kind === 'pdf')], ['gb', 'Google Books', cnt((x) => x.kind === 'gb')]], (k) => { LIB.src = k; }),
      libChips('Status', LIB.status, [['any', 'Any status'], ['reading', 'Reading', cnt((x) => libStatusOf(x) === 'reading')], ['want', 'To read', cnt((x) => libStatusOf(x) === 'want')],
        ['done', 'Finished', cnt((x) => libStatusOf(x) === 'done')], ['none', 'Not started', cnt((x) => !libStatusOf(x))]], (k) => { LIB.status = k; }),
      h('div', { class: 'chips lib-chips lib-shelves', role: 'group', 'aria-label': 'Collections' },
        h('button', { type: 'button', class: !LIB.shelf ? 'active' : '', 'aria-pressed': String(!LIB.shelf), onclick: () => { LIB.shelf = ''; renderLibrary(); } }, 'All collections'),
        state.shelves.map((s) => h('button', { type: 'button', class: LIB.shelf === s.id ? 'active' : '', 'aria-pressed': String(LIB.shelf === s.id), onclick: () => { LIB.shelf = LIB.shelf === s.id ? '' : s.id; renderLibrary(); } },
          s.name, h('span', { class: 'count' }, ' ' + state.books.filter((b) => b.shelves.includes(s.id)).length))),
        h('button', { type: 'button', class: 'lib-new-shelf', onclick: () => libNewShelf() }, '+ Collection'),
        LIB.shelf ? h('button', { type: 'button', class: 'link lib-shelf-edit', onclick: () => libEditShelf(LIB.shelf) }, 'Rename or delete') : null),
      h('div', { class: 'lib-grid', id: 'lib-grid', role: 'list' }),
      h('p', { class: 'muted small lib-foot' }, libFootText())));
  libDrawGrid(list);
}
function libFootText() {
  const bits = [];
  if (LIB.session) bits.push(`${LIB.files.length} PDFs picked for this visit. In Chrome or Edge on your PC, the folder is remembered instead.`);
  else if (LIB.dir) bits.push(`${LIB.files.length} PDFs in “${LIB.folderName}”.`);
  if (gbData.at) bits.push(`Google Books updated ${new Date(gbData.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}.`);
  bits.push('Files are read, never copied or changed.');
  return bits.join(' ');
}
function libDrawGrid(list) {
  const grid = $('#lib-grid'); if (!grid) return;
  list = list || libFiltered();
  if (LIB.obs) LIB.obs.disconnect();
  LIB.obs = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => ents.forEach((e) => {
    if (!e.isIntersecting) return;
    LIB.obs.unobserve(e.target);
    const f = LIB.files.find((x) => x.id === e.target.dataset.libQueue); if (f) libQueueCover(f);
  }), { rootMargin: '300px' }) : null;
  grid.replaceChildren(...(list.length ? list.slice(0, 600).map(libCard) : [h('p', { class: 'muted lib-none' }, 'No books match. Try another search or filter.')]));
}

/* ---- Today: Continue reading ---- */
function renderLibToday() {
  const card = $('#lib-today-card'); if (!card) return;
  const reading = state.books.filter((b) => b.status === 'reading').sort((a, b) => b.opened - a.opened).slice(0, 3);
  card.hidden = !reading.length;
  if (!reading.length) return;
  $('#lib-today').replaceChildren(...reading.map((b) => {
    const it = libItemById(b.id) || { id: b.id, kind: b.src, title: b.title || 'Untitled', author: b.author, b };
    const pct = libPct(b);
    return h('button', { type: 'button', class: 'lib-today-item', onclick: () => libOpen(b.id) },
      libCoverEl(it),
      h('span', { class: 'lib-today-txt' },
        h('span', { class: 'lib-title' }, it.title),
        h('span', { class: 'lib-meta' }, b.pages && b.src === 'pdf' ? `Page ${b.page || 1} of ${b.pages} · ${pct}%` : it.kind === 'gb' ? 'Google Books' : 'Pick up where you left off'),
        b.pages && b.src === 'pdf' ? libBarEl('lib-bar-prog', pct) : null));
  }));
}

/* ---- Opening a book ---- */
async function libOpen(id) {
  const it = libItemById(id);
  if (!it) return;
  if (it.kind === 'gb') {
    const link = it.v && it.v.link;
    const b = libEnsure(id, { title: it.title, author: it.author }); b.opened = Date.now(); libTouch(b); commit();
    if (link) window.open(link, '_blank', 'noopener'); else toast('Google didn\u2019t give a link for this book');
    return;
  }
  if (it.missing || !it.f) {
    if (LIB.dir && LIB.perm !== 'granted' && !LIB.session) { if (await libReconnect()) { const again = libItemById(id); if (again && again.f) return libRead(again); } return; }
    toast('That book isn\u2019t in the folder that\u2019s open now'); return;
  }
  libRead(it);
}
async function libRead(it) {
  const dlg = $('#lib-reader');
  let file;
  try { file = await libFile(it.f); } catch { toast('Couldn\u2019t open that file. Is the folder still there?'); return; }
  const b = libEnsure(it.id, { title: it.title, path: it.f.path });
  b.opened = Date.now(); if (!b.status || b.status === 'want') b.status = 'reading'; libTouch(b); save();
  LIB.rd = { book: b, doc: null, page: Math.max(1, b.page || 1), pages: b.pages || 0, zoom: 0, token: 0 };
  $('#lib-rd-title').textContent = it.title;
  $('#lib-rd-canvas').getContext('2d').clearRect(0, 0, 1, 1);
  $('#lib-rd-status').textContent = 'Opening…';
  if (!dlg.open) dlg.showModal();
  try {
    LIB.rd.doc = await libOpenDoc(file);
    LIB.rd.pages = LIB.rd.doc.numPages;
    if (b.pages !== LIB.rd.pages) b.pages = LIB.rd.pages;
    LIB.rd.page = Math.min(LIB.rd.page, LIB.rd.pages);
    await libRender();
  } catch {
    $('#lib-rd-status').textContent = 'This PDF couldn\u2019t be opened here. It may be protected with a password.';
  }
}
async function libRender() {
  const rd = LIB.rd; if (!rd || !rd.doc) return;
  const tok = ++rd.token;
  const page = await rd.doc.getPage(rd.page);
  if (tok !== rd.token) return;
  const wrap = $('#lib-rd-stage');
  const v0 = page.getViewport({ scale: 1 });
  const fit = Math.max(0.2, Math.min((wrap.clientWidth - 24) / v0.width, rd.zoom ? 99 : (wrap.clientHeight - 24) / v0.height));
  const scale = rd.zoom ? fit * [1, 1.25, 1.5, 2, 2.5][rd.zoom] : fit;
  const vp = page.getViewport({ scale });
  const dpr = Math.min(2.5, window.devicePixelRatio || 1);
  const cv = $('#lib-rd-canvas');
  const off = document.createElement('canvas');
  off.width = Math.round(vp.width * dpr); off.height = Math.round(vp.height * dpr);
  const ctx = off.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, off.width, off.height);
  await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: scale * dpr }) }).promise;
  if (tok !== rd.token) return;
  cv.width = off.width; cv.height = off.height; cv.style.width = Math.round(vp.width) + 'px'; cv.style.height = Math.round(vp.height) + 'px';
  cv.getContext('2d').drawImage(off, 0, 0);
  cv.classList.remove('flip'); void cv.offsetWidth; cv.classList.add('flip');
  wrap.scrollTop = 0;
  const pg = $('#lib-rd-page'); pg.value = rd.page; pg.max = rd.pages;
  $('#lib-rd-of').textContent = 'of ' + rd.pages;
  $('#lib-rd-prev').disabled = rd.page <= 1; $('#lib-rd-next').disabled = rd.page >= rd.pages;
  $('#lib-rd-fill').style.setProperty('--p', Math.round((rd.page / rd.pages) * 100) + '%');
  const atEnd = rd.page >= rd.pages;
  $('#lib-rd-finish').hidden = !atEnd || rd.book.status === 'done';
  $('#lib-rd-status').textContent = atEnd ? (rd.book.status === 'done' ? 'Finished ✓' : 'Last page') : '';
  if (rd.book.page !== rd.page) { rd.book.page = rd.page; libTouch(rd.book); save(); }
}
function libGo(n) {
  const rd = LIB.rd; if (!rd || !rd.doc) return;
  const p = Math.max(1, Math.min(rd.pages, n));
  if (p === rd.page) return;
  rd.page = p; libRender();
}
function libZoom(d) { const rd = LIB.rd; if (!rd) return; rd.zoom = d === 0 ? 0 : Math.max(0, Math.min(4, rd.zoom + d)); libRender(); }
function libCloseReader() {
  const rd = LIB.rd;
  if (rd && rd.doc) { try { rd.doc.destroy(); } catch { /* already closed */ } }
  LIB.rd = null;
  commit();
}
function libFinish() {
  const rd = LIB.rd; if (!rd) return;
  rd.book.status = 'done'; rd.book.page = rd.pages; libTouch(rd.book); save();
  toast('Marked finished 🎉'); libRender();
}

/* ---- Details: status, collections ---- */
function libDetails(id) {
  const it = libItemById(id); if (!it) return;
  const dlg = $('#lib-dialog');
  const draw = () => {
    const cur = libItemById(id) || it, st = libStatusOf(cur), b = cur.b;
    const setStatus = (s) => { const bk = libEnsure(id, { title: cur.title, author: cur.author, path: cur.f && cur.f.path }); bk.status = s; if (s === 'done' && bk.pages) bk.page = bk.pages; libTouch(bk); commit(); draw(); };
    $('#lib-dialog-body').replaceChildren(
      h('div', { class: 'lib-dl-top' }, libCoverEl(cur, true),
        h('div', { class: 'lib-dl-info' },
          h('h3', {}, cur.title),
          h('p', { class: 'muted' }, libMeta(cur) || (cur.kind === 'gb' ? 'Google Books' : 'PDF')),
          cur.f ? h('p', { class: 'muted small lib-path' }, cur.f.path) : null,
          b && b.pages && cur.kind === 'pdf' ? h('div', { class: 'lib-dl-prog' }, libBarEl('lib-bar-prog', libPct(b)), h('span', { class: 'small muted' }, `${libPct(b)}% · page ${b.page || 0} of ${b.pages}`)) : null)),
      h('p', { class: 'lib-dl-label' }, 'Status'),
      h('div', { class: 'chips lib-chips', role: 'group', 'aria-label': 'Status' },
        [['', 'Not started'], ['want', 'To read'], ['reading', 'Reading'], ['done', 'Finished']].map(([k, n]) =>
          h('button', { type: 'button', class: st === k ? 'active' : '', 'aria-pressed': String(st === k), onclick: () => setStatus(k) }, n))),
      h('p', { class: 'lib-dl-label' }, 'Collections'),
      h('div', { class: 'lib-dl-shelves' },
        state.shelves.length ? state.shelves.map((s) => h('label', { class: 'lib-check' },
          h('input', { type: 'checkbox', checked: !!(b && b.shelves.includes(s.id)), onchange: (e) => {
            const bk = libEnsure(id, { title: cur.title, author: cur.author, path: cur.f && cur.f.path });
            bk.shelves = e.target.checked ? [...new Set([...bk.shelves, s.id])].slice(0, 20) : bk.shelves.filter((x) => x !== s.id);
            libTouch(bk); commit();
          } }), s.name)) : h('span', { class: 'muted small' }, 'No collections yet.'),
        h('button', { type: 'button', class: 'link', onclick: async () => { const s = await libNewShelf(true); if (s) { const bk = libEnsure(id, { title: cur.title, author: cur.author }); bk.shelves.push(s.id); libTouch(bk); commit(); draw(); } } }, '+ New collection')),
      h('div', { class: 'row lib-dl-actions' },
        cur.kind === 'gb' ? h('button', { type: 'button', class: 'primary', onclick: () => { dlg.close(); libOpen(id); } }, 'Open in Google Play Books')
          : h('button', { type: 'button', class: 'primary', onclick: () => { dlg.close(); libOpen(id); } }, b && b.page > 1 && b.status !== 'done' ? `Continue from page ${b.page}` : 'Read'),
        b && (b.page || b.status || b.shelves.length) ? h('button', { type: 'button', class: 'ghost', onclick: async () => {
          if (!(await askConfirm('Clear the status, page and collections for this book? The file itself isn\u2019t touched.', 'Clear'))) return;
          state.books = state.books.filter((x) => x.id !== id); commit(); draw();
        } }, 'Clear progress') : null));
  };
  draw();
  if (!dlg.open) dlg.showModal();
}
async function libNewShelf(quiet) {
  const name = (window.prompt('Name for the new collection (e.g. Trading, Homeschool, Favorites):') || '').trim().slice(0, 40);
  if (!name) return null;
  if (state.shelves.some((s) => s.name.toLowerCase() === name.toLowerCase())) { toast('You already have that collection'); return null; }
  const s = { id: uid(), name, createdAt: Date.now(), updatedAt: Date.now() };
  state.shelves.push(s);
  commit();
  if (!quiet) toast('Collection made. Use ⋯ on a book to add it.');
  return s;
}
async function libEditShelf(id) {
  const s = state.shelves.find((x) => x.id === id); if (!s) return;
  const name = window.prompt('Rename the collection, or clear the name to delete it:', s.name);
  if (name === null) return;
  const n = name.trim().slice(0, 40);
  if (n) { s.name = n; s.updatedAt = Date.now(); commit(); return; }
  if (!(await askConfirm(`Delete the collection “${s.name}”? The books stay in your library.`, 'Delete'))) return;
  state.shelves = state.shelves.filter((x) => x.id !== id);
  state.books.forEach((b) => { if (b.shelves.includes(id)) { b.shelves = b.shelves.filter((x) => x !== id); libTouch(b); } });
  LIB.shelf = ''; commit();
}

/* ---- Wire up ---- */
function initLibrary() {
  if (!$('#view-library')) return;
  $('#lib-files').addEventListener('change', (e) => { libFromInput([...e.target.files]); e.target.value = ''; });
  $('#lib-today-open').addEventListener('click', () => { location.hash = '#library'; });
  $('#lib-dialog-done').addEventListener('click', () => $('#lib-dialog').close());
  $('#lib-gb-forget').addEventListener('click', gbForget);
  $('#lib-forget').addEventListener('click', libForget);
  // Reader controls
  const dlg = $('#lib-reader');
  $('#lib-rd-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', libCloseReader);
  $('#lib-rd-prev').addEventListener('click', () => libGo(LIB.rd.page - 1));
  $('#lib-rd-next').addEventListener('click', () => libGo(LIB.rd.page + 1));
  $('#lib-rd-page').addEventListener('change', (e) => libGo(parseInt(e.target.value, 10) || 1));
  $('#lib-rd-zin').addEventListener('click', () => libZoom(1));
  $('#lib-rd-zout').addEventListener('click', () => libZoom(-1));
  $('#lib-rd-fit').addEventListener('click', () => libZoom(0));
  $('#lib-rd-finish').addEventListener('click', libFinish);
  $('#lib-rd-stage').addEventListener('click', (e) => {
    if (!LIB.rd || LIB.rd.zoom) return;
    const r = e.currentTarget.getBoundingClientRect();
    libGo(LIB.rd.page + (e.clientX - r.left < r.width / 3 ? -1 : 1)); // tap the left third to go back, elsewhere forward
  });
  // Keys work while the reader is open, even after a disabled button lets go of focus
  document.addEventListener('keydown', (e) => {
    if (!dlg.open || !LIB.rd || e.target.matches('input, select, textarea')) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') { e.preventDefault(); libGo(LIB.rd.page + 1); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); libGo(LIB.rd.page - 1); }
    else if (k === 'Home') { e.preventDefault(); libGo(1); }
    else if (k === 'End') { e.preventDefault(); libGo(LIB.rd.pages); }
    else if (k === '+' || k === '=') libZoom(1);
    else if (k === '-') libZoom(-1);
  });
  let rz = 0;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (LIB.rd && dlg.open) libRender(); }, 150); });
  libRestore();
  renderLibrary();
}
initLibrary();
