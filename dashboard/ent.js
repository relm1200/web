/* Entertainment: one menu item for Watch & Play, Music, Videos and YouTube, with a tab strip on
   each of those pages.
   - Videos: clips and videos you downloaded, kept in this browser's IndexedDB on this device only
     (never uploaded or synced), with a built-in player (speed, loop, picture-in-picture, full screen).
   - YouTube account: Google sign-in (Google Identity Services, loaded only when you press Sign in)
     with read-only access to list your playlists and subscriptions. The access token lives in memory
     only and is never stored or synced; the client ID (not a secret) is kept on this device.
   Uses app.js globals: h, $, $$, toast, askConfirm, VIEWS. */
'use strict';

const ENT_TABS = [['entertainment', 'Watch & Play', 'i-play'], ['music', 'Music', 'i-music'], ['clips', 'Videos', 'i-clips'], ['youtube', 'YouTube', 'i-video']];
const ENT_GROUP = ENT_TABS.map((t) => t[0]);

/* ---------- Tab strip: one element, moved into the page that is showing ---------- */
function entTabs() {
  const view = location.hash.slice(1);
  let bar = $('#ent-tabs');
  if (!ENT_GROUP.includes(view)) return;
  if (!bar) {
    bar = h('nav', { id: 'ent-tabs', class: 'ent-tabs', 'aria-label': 'Entertainment' },
      ...ENT_TABS.map(([v, label, ic]) => {
        const a = h('a', { href: '#' + v, dataset: { tab: v } }, label);
        a.prepend(entIcon(ic));
        return a;
      }));
  }
  const head = $(`#view-${view} .view-head`);
  if (head && bar.parentNode !== head) head.append(bar);
  $$('a', bar).forEach((a) => { const on = a.dataset.tab === view; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const nav = $('.nav a[data-view="entertainment"]');
  if (nav) nav.classList.add('active');
}
function entIcon(id) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('class', 'ic'); svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use'); use.setAttribute('href', '#' + id); svg.append(use);
  return svg;
}

/* ---------- Videos (IndexedDB, this device only) ---------- */
const CL = { db: null, tried: false, list: [], cur: null, url: '', q: '' };
const CL_MAX = 4 * 1024 * 1024 * 1024; // 4 GB a file
function clOpen() {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open('secondbrain-clips', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('clips', { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
}
function clTx(mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = CL.db.transaction('clips', mode);
    const req = fn(tx.objectStore('clips'));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
async function clLoad() {
  if (!CL.tried) {
    CL.db = await clOpen();
    CL.tried = true;
  }
  if (CL.db) {
    try {
      // Only the details: the video data is read when a clip is played
      const all = await clTx('readonly', (s) => s.getAll());
      CL.list = (all || []).map(({ blob, ...meta }) => ({ ...meta, size: meta.size || (blob ? blob.size : 0) }));
    } catch { CL.list = []; }
  }
  renderClips();
}
const clFmt = (s) => { s = Math.max(0, Math.round(s || 0)); const hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (hh ? hh + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const clSize = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
const clTitle = (name) => name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140) || 'Video';
/* A still from about a tenth of the way in, and the length */
function clProbe(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = (thumb) => { if (done) return; done = true; const dur = Number.isFinite(v.duration) ? v.duration : 0; URL.revokeObjectURL(url); v.removeAttribute('src'); resolve({ thumb, dur, w: v.videoWidth, h: v.videoHeight }); };
    v.muted = true; v.preload = 'metadata'; v.playsInline = true;
    v.onloadedmetadata = () => { try { v.currentTime = Math.min(Math.max(1, (v.duration || 10) / 10), 30); } catch { finish(''); } };
    v.onseeked = () => {
      try {
        const w = 320, hh = Math.round(w * (v.videoHeight || 9) / (v.videoWidth || 16));
        const c = document.createElement('canvas'); c.width = w; c.height = Math.min(hh, 400);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        finish(c.toDataURL('image/jpeg', 0.72));
      } catch { finish(''); }
    };
    v.onerror = () => finish(null);
    setTimeout(() => finish(''), 8000);
    v.src = url;
  });
}
async function clAdd(files) {
  if (!CL.tried) await clLoad();
  if (!CL.db) { toast('This browser can\u2019t keep videos (private window?). You can still play one with Play once.'); return; }
  let added = 0, skipped = 0;
  for (const f of files) {
    const looksVideo = /^video\//.test(f.type) || /\.(mp4|m4v|webm|mov|mkv|ogv)$/i.test(f.name);
    if (!looksVideo || f.size > CL_MAX) { skipped++; continue; }
    const info = await clProbe(f);
    if (info.thumb === null) { skipped++; continue; } // this browser can't play it
    const rec = { id: uid(), title: clTitle(f.name), name: f.name.slice(0, 200), type: f.type || 'video/mp4', size: f.size, dur: info.dur, thumb: info.thumb || '', w: info.w || 0, h: info.h || 0, addedAt: Date.now(), pos: 0, blob: f };
    try { await clTx('readwrite', (s) => s.put(rec)); added++; } catch { toast('Not enough storage for ' + f.name); break; }
  }
  if (added && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  await clLoad();
  if (added || skipped) toast(`Added ${added} video${added === 1 ? '' : 's'}` + (skipped ? ` · ${skipped} skipped (not a video this browser can play, or over 4 GB)` : ''));
}
async function clPlay(meta, file) {
  const v = $('#cl-video');
  if (CL.cur && !file) clSavePos();
  if (CL.url) URL.revokeObjectURL(CL.url);
  let blob = file;
  if (!blob) {
    try { const rec = await clTx('readonly', (s) => s.get(meta.id)); blob = rec && rec.blob; } catch { blob = null; }
  }
  if (!blob) { toast('That video couldn\u2019t be read'); return; }
  CL.cur = file ? null : meta.id;
  CL.url = URL.createObjectURL(blob);
  v.src = CL.url;
  v.playbackRate = Number($('#cl-speed').value) || 1;
  $('#cl-now').textContent = meta.title;
  $('#cl-stage').classList.add('has-video');
  v.addEventListener('loadedmetadata', () => { if (meta.pos && meta.pos < (v.duration || 0) - 5) v.currentTime = meta.pos; }, { once: true });
  v.play().catch(() => {});
  clHushMusic();
  renderClips();
  $('#cl-stage').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
// One thing playing at a time: starting a video pauses the music player (music.js)
function clHushMusic() { if (typeof MP !== 'undefined' && MP.audio && !MP.audio.paused) MP.audio.pause(); }
/* Remember where you stopped (kept with the video on this device) */
let clPosTimer = 0;
function clSavePos() {
  const v = $('#cl-video');
  if (!CL.cur || !CL.db || !v || !Number.isFinite(v.currentTime)) return;
  const id = CL.cur, pos = v.ended ? 0 : Math.floor(v.currentTime);
  const m = CL.list.find((x) => x.id === id); if (m) m.pos = pos;
  clTx('readwrite', (s) => { const g = s.get(id); g.onsuccess = () => { if (g.result) s.put({ ...g.result, pos }); }; return g; }).catch(() => {});
}
async function clRemove(meta) {
  if (!(await askConfirm(`Remove "${meta.title}" from this device's videos?`, 'Remove'))) return;
  if (CL.cur === meta.id) { const v = $('#cl-video'); v.pause(); v.removeAttribute('src'); v.load(); CL.cur = null; $('#cl-now').textContent = ''; $('#cl-stage').classList.remove('has-video'); }
  try { await clTx('readwrite', (s) => s.delete(meta.id)); } catch { /* ignore */ }
  await clLoad();
}
/* Rename in place: Enter or leaving the box saves, Escape cancels */
function clRename(meta, nameEl) {
  const input = h('input', { class: 'cl-rename', value: meta.title, maxlength: '140', 'aria-label': 'Video name' });
  let done = false;
  const finish = async (save) => {
    if (done) return; done = true;
    const v = input.value.trim();
    if (save && v && v !== meta.title) {
      meta.title = v.slice(0, 140);
      try { await clTx('readwrite', (s) => { const g = s.get(meta.id); g.onsuccess = () => { if (g.result) s.put({ ...g.result, title: meta.title }); }; return g; }); } catch { /* ignore */ }
      if (CL.cur === meta.id) $('#cl-now').textContent = meta.title;
    }
    renderClips();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
  input.addEventListener('blur', () => finish(true));
  nameEl.replaceWith(input);
  input.focus(); input.select();
}
function renderClips() {
  const grid = $('#cl-grid');
  if (!grid) return;
  const q = CL.q.toLowerCase();
  const list = CL.list.filter((m) => !q || m.title.toLowerCase().includes(q)).sort((a, b) => b.addedAt - a.addedAt);
  const total = CL.list.reduce((s, m) => s + (m.size || 0), 0);
  $('#cl-count').textContent = CL.list.length ? `${CL.list.length} · ${clSize(total)}` : '';
  grid.replaceChildren(...list.map((m) => {
    const thumb = h('button', { type: 'button', class: 'cl-thumb', 'aria-label': 'Play ' + m.title, onclick: () => clPlay(m) },
      m.thumb ? h('img', { src: m.thumb, alt: '', loading: 'lazy' }) : h('span', { class: 'cl-noimg', 'aria-hidden': 'true' }, '▶'),
      h('span', { class: 'cl-dur' }, clFmt(m.dur)),
      m.pos > 5 && m.dur ? h('span', { class: 'cl-prog', dataset: { p: String(Math.min(100, Math.round((m.pos / m.dur) * 100))) } }) : null);
    const card = h('li', { class: 'cl-card' + (CL.cur === m.id ? ' playing' : '') }, thumb,
      h('div', { class: 'cl-meta' },
        h('div', { class: 'cl-name', title: m.name }, m.title),
        h('div', { class: 'muted small' }, clSize(m.size || 0) + (m.h ? ` · ${m.h}p` : '') + (m.pos > 5 ? ' · resume at ' + clFmt(m.pos) : '')),
        h('div', { class: 'cl-acts' },
          h('button', { class: 'link', type: 'button', onclick: (e) => clRename(m, $('.cl-name', e.currentTarget.closest('.cl-card'))) }, 'Rename'),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + m.title, onclick: () => clRemove(m) }, '✕'))));
    const bar = $('.cl-prog', card); if (bar) bar.style.setProperty('--p', bar.dataset.p + '%');
    return card;
  }));
  if (!list.length) grid.append(h('li', { class: 'empty cl-empty' }, CL.list.length ? 'No videos match.' : 'No videos yet. Add clips or videos you downloaded: they stay on this device.'));
  const note = $('#cl-note');
  if (CL.tried && !CL.db) note.textContent = 'This browser can\u2019t keep videos here (a private window, or storage turned off). Play once still works.';
  else if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then((e) => { if (e.quota) note.textContent = `Kept in this browser on this device only (not synced or uploaded). Space used: ${clSize(e.usage || 0)} of about ${clSize(e.quota)}.`; }).catch(() => {});
}
function wireClips() {
  if (!$('#cl-grid')) return;
  const add = $('#cl-files'), once = $('#cl-once');
  $('#cl-add').addEventListener('click', () => add.click());
  add.addEventListener('change', () => { const f = [...add.files]; add.value = ''; if (f.length) clAdd(f); });
  $('#cl-play-once').addEventListener('click', () => once.click());
  once.addEventListener('change', () => { const f = once.files[0]; once.value = ''; if (f) clPlay({ id: '', title: clTitle(f.name), pos: 0 }, f); });
  $('#cl-filter').addEventListener('input', (e) => { CL.q = e.target.value; renderClips(); });
  const v = $('#cl-video');
  $('#cl-speed').addEventListener('change', (e) => { v.playbackRate = Number(e.target.value) || 1; });
  $('#cl-loop').addEventListener('click', (e) => { v.loop = !v.loop; e.currentTarget.setAttribute('aria-pressed', String(v.loop)); });
  const pip = $('#cl-pip');
  if (!document.pictureInPictureEnabled) pip.hidden = true;
  pip.addEventListener('click', () => { if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {}); else if (v.src) v.requestPictureInPicture().catch(() => {}); });
  v.addEventListener('timeupdate', () => { clearTimeout(clPosTimer); clPosTimer = setTimeout(clSavePos, 1500); });
  v.addEventListener('pause', clSavePos);
  v.addEventListener('ended', () => { clSavePos(); renderClips(); });
  v.addEventListener('play', clHushMusic);
  // Drop files on the card
  const card = $('#cl-card');
  card.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); card.classList.add('drop'); } });
  card.addEventListener('dragleave', (e) => { if (!card.contains(e.relatedTarget)) card.classList.remove('drop'); });
  card.addEventListener('drop', (e) => { e.preventDefault(); card.classList.remove('drop'); const f = [...(e.dataTransfer?.files || [])]; if (f.length) clAdd(f); });
  // Keys while the player has focus: space/k play-pause, j/l back/forward 10 s, f full screen
  v.addEventListener('keydown', (e) => {
    if (e.key === 'j') { v.currentTime = Math.max(0, v.currentTime - 10); e.preventDefault(); }
    else if (e.key === 'l') { v.currentTime = Math.min(v.duration || 0, v.currentTime + 10); e.preventDefault(); }
    else if (e.key === 'k') { if (v.paused) v.play().catch(() => {}); else v.pause(); e.preventDefault(); }
    else if (e.key === 'f') { (document.fullscreenElement ? document.exitFullscreen() : v.requestFullscreen()).catch(() => {}); e.preventDefault(); }
  });
  // Leaving the page pauses the video (music players elsewhere keep their own state)
  window.addEventListener('hashchange', () => { if (location.hash !== '#clips' && !v.paused && !document.pictureInPictureElement) v.pause(); });
}

/* ---------- YouTube account (Google sign-in, read only) ---------- */
const YTA = { idMem: '', token: '', exp: 0, client: null, loading: null, data: null, busy: false };
const YTA_ID_KEY = 'secondbrain.ytClientId';
const YTA_CACHE_KEY = 'secondbrain.ytAccount';
const YTA_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
const YTA_ID_RE = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;
// Storage can be blocked (inside Claude, private windows): every access is guarded
const ytaLs = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } }, del: (k) => { try { localStorage.removeItem(k); } catch { /* blocked */ } } };
const ytaId = () => ytaLs.get(YTA_ID_KEY) || YTA.idMem || '';
function ytaCache() { try { const c = JSON.parse(ytaLs.get(YTA_CACHE_KEY) || 'null'); return c && Array.isArray(c.playlists) ? c : null; } catch { return null; } }
function ytaLoadGis() {
  if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
  if (YTA.loading) return YTA.loading;
  YTA.loading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => resolve(); s.onerror = () => { YTA.loading = null; reject(new Error('gis')); };
    document.head.append(s);
  });
  return YTA.loading;
}
async function ytaSignIn() {
  const id = ytaId();
  if (!YTA_ID_RE.test(id)) { toast('Paste your Google client ID first'); $('#yta-id').focus(); return; }
  if (location.protocol === 'file:') { toast('Google sign-in needs the dashboard served (Docker at localhost:8080, or the Claude link)'); return; }
  try { await ytaLoadGis(); } catch { toast('Couldn\u2019t reach Google sign-in. Check the connection and try again.'); return; }
  if (!YTA.client || YTA.client._id !== id) {
    YTA.client = google.accounts.oauth2.initTokenClient({
      client_id: id, scope: YTA_SCOPE,
      callback: (r) => {
        if (r && r.access_token && google.accounts.oauth2.hasGrantedAllScopes(r, YTA_SCOPE)) {
          YTA.token = r.access_token; YTA.exp = Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60000;
          ytaFetchAll();
        } else toast('Sign-in didn\u2019t give read access to YouTube');
      },
      error_callback: (e) => { if (e && e.type !== 'popup_closed') toast('Sign-in didn\u2019t finish' + (e.type === 'popup_failed_to_open' ? ': allow pop-ups for this page' : '')); },
    });
    YTA.client._id = id;
  }
  YTA.client.requestAccessToken({ prompt: YTA.data ? '' : 'consent' });
}
function ytaSignOut() {
  if (YTA.token && window.google && google.accounts) google.accounts.oauth2.revoke(YTA.token, () => {});
  YTA.token = ''; YTA.exp = 0;
  renderYta();
}
async function ytaGet(path, params) {
  const u = new URL('https://www.googleapis.com/youtube/v3/' + path);
  Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + YTA.token } });
  if (r.status === 401) { YTA.token = ''; throw new Error('expired'); }
  if (!r.ok) throw new Error('http ' + r.status);
  return r.json();
}
async function ytaPages(path, params, max = 200) {
  const out = []; let token = '';
  do {
    const j = await ytaGet(path, { ...params, maxResults: '50', ...(token ? { pageToken: token } : {}) });
    out.push(...(j.items || []));
    token = j.nextPageToken || '';
  } while (token && out.length < max);
  return out;
}
const ytaThumb = (sn) => { const t = sn && sn.thumbnails; const u = t && (t.medium || t.default || t.high); return u && /^https:\/\/i\d?\.ytimg\.com\/|^https:\/\/yt\d\.ggpht\.com\/|^https:\/\/yt3\.ggpht\.com\//.test(u.url) ? u.url : ''; };
async function ytaFetchAll() {
  if (!YTA.token) return;
  YTA.busy = true; renderYta();
  try {
    const [pls, subs, me] = await Promise.all([
      ytaPages('playlists', { part: 'snippet,contentDetails', mine: 'true' }),
      ytaPages('subscriptions', { part: 'snippet', mine: 'true', order: 'alphabetical' }, 300),
      ytaGet('channels', { part: 'snippet,contentDetails', mine: 'true' }),
    ]);
    const ch = (me.items || [])[0];
    const id = (x) => (/^[A-Za-z0-9_-]{2,64}$/.test(x || '') ? x : '');
    YTA.data = {
      at: Date.now(),
      name: ch ? String(ch.snippet.title || '').slice(0, 80) : '',
      likes: ch && ch.contentDetails && ch.contentDetails.relatedPlaylists ? id(ch.contentDetails.relatedPlaylists.likes) : '',
      playlists: pls.map((p) => ({ id: id(p.id), title: String(p.snippet.title || 'Playlist').slice(0, 120), n: p.contentDetails ? p.contentDetails.itemCount || 0 : 0, thumb: ytaThumb(p.snippet) })).filter((p) => p.id),
      subs: subs.map((s) => ({ id: id(s.snippet.resourceId && s.snippet.resourceId.channelId), title: String(s.snippet.title || '').slice(0, 80), thumb: ytaThumb(s.snippet) })).filter((s) => s.id),
    };
    // Kept on this device so the list shows between sign-ins (names and links only; no token)
    ytaLs.set(YTA_CACHE_KEY, JSON.stringify(YTA.data));
  } catch (e) {
    toast(e.message === 'expired' ? 'Google sign-in ran out: sign in again' : /403/.test(e.message) ? 'Google refused: turn on "YouTube Data API v3" for your project (step 2)' : 'Couldn\u2019t load your YouTube account');
  }
  YTA.busy = false; renderYta();
}
function ytaPlay(listId, title) {
  // Plays here when YouTube allows it (public and unlisted playlists); private ones open on YouTube
  const embed = typeof embedFor === 'function' ? embedFor('https://www.youtube.com/playlist?list=' + listId) : null;
  if (embed && typeof play === 'function') { clHushMusic(); play(title, embed); $('#player').scrollIntoView({ block: 'nearest' }); }
  else window.open(`https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`, '_blank', 'noopener');
}
function renderYta() {
  const box = $('#yta');
  if (!box) return;
  const id = ytaId(), signed = !!YTA.token && Date.now() < YTA.exp;
  if (!YTA.data) YTA.data = ytaCache();
  const d = YTA.data;
  $('#yta-origin').textContent = location.protocol === 'file:' ? 'Open the dashboard from Docker (http://localhost:8080) or the Claude link to sign in.' : location.origin;
  $('#yta-setup').hidden = YTA_ID_RE.test(id) && !!d;
  if ($('#yta-id').value === '' && id) $('#yta-id').value = id;
  $('#yta-status').textContent = YTA.busy ? 'Loading your playlists\u2026' : signed ? `Signed in${d && d.name ? ' as ' + d.name : ''}` : d ? `Saved from your last sign-in${d.name ? ' (' + d.name + ')' : ''}` : YTA_ID_RE.test(id) ? 'Ready to sign in' : 'Not set up yet';
  $('#yta-signin').hidden = signed; $('#yta-signout').hidden = !signed; $('#yta-refresh').hidden = !signed;
  $('#yta-signin').disabled = !YTA_ID_RE.test(id);
  const pl = $('#yta-playlists'), sb = $('#yta-subs');
  const lists = d ? [...(d.likes ? [{ id: d.likes, title: 'Liked videos', n: 0, thumb: '', liked: true }] : []), ...d.playlists] : [];
  pl.replaceChildren(...lists.map((p) => h('li', { class: 'yta-pl' },
    h('button', { type: 'button', class: 'yta-pl-art', 'aria-label': 'Play ' + p.title, onclick: () => ytaPlay(p.id, p.title) },
      p.thumb ? h('img', { src: p.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('span', { class: 'yta-pl-ph', 'aria-hidden': 'true' }, p.liked ? '♥' : '≡')),
    h('div', { class: 'yta-pl-meta' },
      h('div', { class: 'yta-pl-name' }, p.title),
      h('div', { class: 'muted small' }, p.n ? p.n + ' video' + (p.n === 1 ? '' : 's') : ''),
      h('div', { class: 'yta-links' },
        h('a', { href: `https://music.youtube.com/playlist?list=${encodeURIComponent(p.id)}`, target: '_blank', rel: 'noopener noreferrer' }, 'YouTube Music'),
        h('a', { href: `https://www.youtube.com/playlist?list=${encodeURIComponent(p.id)}`, target: '_blank', rel: 'noopener noreferrer' }, 'YouTube'))))));
  if (d && !lists.length) pl.append(h('li', { class: 'empty' }, 'No playlists on this account.'));
  sb.replaceChildren(...(d ? d.subs : []).map((s) => h('li', {},
    h('a', { href: `https://www.youtube.com/channel/${encodeURIComponent(s.id)}`, target: '_blank', rel: 'noopener noreferrer', class: 'yta-sub' },
      s.thumb ? h('img', { src: s.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('span', { class: 'yta-sub-ph', 'aria-hidden': 'true' }, (s.title[0] || '?').toUpperCase()),
      h('span', {}, s.title)))));
  $('#yta-subs-wrap').hidden = !(d && d.subs.length);
  $('#yta-subs-count').textContent = d && d.subs.length ? String(d.subs.length) : '';
}
function wireYta() {
  if (!$('#yta')) return;
  $('#yta-id-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#yta-id').value.trim();
    if (!YTA_ID_RE.test(v)) { toast('That doesn\u2019t look like a client ID: it ends in .apps.googleusercontent.com'); return; }
    YTA.idMem = v; YTA.client = null;
    toast(ytaLs.set(YTA_ID_KEY, v) ? 'Client ID saved on this device' : 'Client ID kept until this page closes (this page can\u2019t save settings)');
    renderYta();
  });
  $('#yta-signin').addEventListener('click', ytaSignIn);
  $('#yta-signout').addEventListener('click', ytaSignOut);
  $('#yta-refresh').addEventListener('click', ytaFetchAll);
  $('#yta-forget').addEventListener('click', async () => {
    if (!(await askConfirm('Forget the saved client ID and playlist list on this device?', 'Forget'))) return;
    ytaSignOut(); ytaLs.del(YTA_ID_KEY); ytaLs.del(YTA_CACHE_KEY); YTA.idMem = ''; YTA.data = null; $('#yta-id').value = '';
    renderYta();
  });
  $('#yta-setup-toggle').addEventListener('click', () => { const s = $('#yta-setup'); s.hidden = !s.hidden; });
  renderYta();
}

function initEnt() {
  wireClips(); wireYta(); entTabs();
  window.addEventListener('hashchange', () => { entTabs(); if (location.hash === '#clips' && !CL.tried) clLoad(); if (location.hash === '#youtube') { YTA.data = null; renderYta(); } });
  if (location.hash === '#clips') clLoad();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initEnt); else initEnt();
