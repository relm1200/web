/* Music player for files on this device, with a 10-band equalizer.
   The audio files are kept in this browser's IndexedDB: they stay on the device they were
   added on and are never uploaded anywhere. The EQ settings are part of the dashboard's
   settings, so they sync between devices like everything else.
   Uses the helpers from app.js (h, $, $$, state, save, toast, askConfirm, uid). */
'use strict';

const EQ_PRESETS = {
  flat: ['Flat', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
  bass: ['Bass boost', [6, 5, 4, 2, 0, 0, 0, 0, 0, 0]],
  treble: ['Treble boost', [0, 0, 0, 0, 0, 0, 2, 4, 5, 6]],
  vocal: ['Vocal', [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1]],
  rock: ['Rock', [4, 3, 2, 0, -1, -1, 1, 2, 3, 4]],
  pop: ['Pop', [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2]],
  hiphop: ['Hip-hop', [5, 4, 2, 3, -1, -1, 1, -1, 2, 3]],
  electronic: ['Electronic', [5, 4, 1, 0, -2, 1, 0, 1, 4, 5]],
  jazz: ['Jazz', [3, 2, 1, 2, -1, -1, 0, 1, 2, 3]],
  classical: ['Classical', [4, 3, 2, 1, -1, -1, 0, 2, 3, 4]],
  loudness: ['Loudness', [6, 4, 0, 0, -2, 0, -1, 0, 4, 5]],
  spoken: ['Podcast / spoken', [-3, -2, 0, 2, 3, 3, 2, 1, 0, -2]],
};
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|wave|ogg|oga|opus|flac|webm|weba|mp4)$/i;
const PLAYER_PREFS_KEY = 'secondbrain.player'; // volume, shuffle, repeat: per device
// Playlists list songs by id. The songs live on this device, so the playlists do too.
const PLAYLISTS_KEY = 'secondbrain.playlists';
const PL_MAX = 200; // songs per playlist
const PL_LIMIT = 50; // playlists
// Genres you set on songs from your folders (songs added here keep theirs in IndexedDB)
const GENRES_KEY = 'secondbrain.genres';
const UNSORTED = 'Unsorted';

const MP = {
  db: null, dbTried: false, removing: Promise.resolve(), tracks: [], cur: null, url: '', audio: new Audio(),
  ctx: null, nodes: null, graphFailed: false, shuffle: false, repeat: 'off', volume: 0.8,
  seeking: false, filter: '', raf: 0,
  // Songs found in the folders connected in the desktop app (files.js). They are read from disk when
  // played and never copied into this browser's storage.
  folderTracks: [], folderOn: false, folderNote: '',
  // view: 'all' or a playlist id. playFrom: the playlist the current song was started from (its order
  // drives next/previous). played: songs started this session, ticked in playlists.
  playlists: [], view: 'all', playFrom: null, played: new Set(), target: '', editing: null,
  // genre: the genre chip picked in "All songs". folderGenres: { trackId: genre } for folder songs.
  genre: 'all', folderGenres: {}, genreEdit: null, scanning: false,
};
window.MP = MP;
MP.audio.preload = 'metadata';
try { Object.assign(MP, JSON.parse(localStorage.getItem(PLAYER_PREFS_KEY) || '{}')); } catch { /* no storage */ }
MP.volume = Math.min(1, Math.max(0, Number(MP.volume) || 0));
MP.repeat = ['off', 'all', 'one'].includes(MP.repeat) ? MP.repeat : 'off';
MP.shuffle = !!MP.shuffle;
function savePlayerPrefs() {
  try { localStorage.setItem(PLAYER_PREFS_KEY, JSON.stringify({ volume: MP.volume, shuffle: MP.shuffle, repeat: MP.repeat })); } catch { /* ignore */ }
}

/* ---------- playlists ---------- */
function loadPlaylists() {
  let raw = [];
  try { raw = JSON.parse(localStorage.getItem(PLAYLISTS_KEY) || '[]'); } catch { raw = []; }
  MP.playlists = (Array.isArray(raw) ? raw : []).filter((p) => p && typeof p.name === 'string' && p.name.trim()).slice(0, PL_LIMIT).map((p) => ({
    id: typeof p.id === 'string' && p.id ? p.id.slice(0, 64) : uid(),
    name: p.name.trim().slice(0, 60),
    items: [...new Set((Array.isArray(p.items) ? p.items : []).filter((x) => typeof x === 'string' && x.length <= 2100))].slice(0, PL_MAX),
    createdAt: Number.isFinite(p.createdAt) ? p.createdAt : Date.now(),
  }));
}
function savePlaylists() {
  try { localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(MP.playlists)); }
  catch { toast('Couldn\u2019t save the playlist on this device'); }
}
const plById = (id) => MP.playlists.find((p) => p.id === id) || null;
function addToPlaylist(pl, ids) {
  if (!pl) return 0;
  const have = new Set(pl.items);
  const fresh = ids.filter((id) => !have.has(id));
  const room = PL_MAX - pl.items.length;
  const take = fresh.slice(0, Math.max(0, room));
  pl.items.push(...take);
  savePlaylists();
  if (!fresh.length) toast(ids.length > 1 ? `Those songs are already in ${pl.name}` : `Already in ${pl.name}`);
  else if (take.length < fresh.length) toast(`${pl.name} is full: ${PL_MAX} songs. Added ${take.length}.`);
  else toast(`Added ${take.length} song${take.length > 1 ? 's' : ''} to ${pl.name} (${pl.items.length}/${PL_MAX})`);
  return take.length;
}
function moveInPlaylist(pl, from, to) {
  if (!pl || from === to || to < 0 || to >= pl.items.length) return;
  const [x] = pl.items.splice(from, 1);
  pl.items.splice(to, 0, x);
  savePlaylists();
  renderPlayer();
}
const fmtLong = (s) => { s = Math.round(s); if (s < 60) return `${s} sec`; const hh = Math.floor(s / 3600); const mm = Math.floor((s % 3600) / 60); return hh ? `${hh} h ${mm} min` : `${mm} min`; };

/* ---------- genres ---------- */
// Read from each song's own tags when it's added (and once for songs added before this existed).
// Folder songs use a genre-named folder ("Music/Jazz/…"), or their tag once played. Any song can be
// given a genre by hand; that always wins.
try { const g = JSON.parse(localStorage.getItem(GENRES_KEY) || '{}'); if (g && typeof g === 'object') MP.folderGenres = g; } catch { /* none */ }
function saveFolderGenres() { try { localStorage.setItem(GENRES_KEY, JSON.stringify(MP.folderGenres)); } catch { /* ignore */ } }
function folderGuess(t) {
  const parts = String(t.path || '').split(/[\\/]/).slice(0, -1).reverse();
  for (const d of parts.slice(0, 3)) { const g = window.knownGenre ? window.knownGenre(d) : ''; if (g) return g; }
  return '';
}
function genreOf(t) {
  if (!t) return '';
  if (t.path) { const g = MP.folderGenres[t.id]; return typeof g === 'string' ? g : folderGuess(t); }
  return t.genre || '';
}
async function setGenre(t, text) {
  const g = window.normalizeGenre ? window.normalizeGenre(text) : String(text || '').trim().slice(0, 40);
  if (t.path) { MP.folderGenres[t.id] = g; saveFolderGenres(); }
  else {
    t.genre = g; t.genreSet = 'manual';
  }
  renderPlayer();
  if (!t.path && MP.db) { try { await idb('readwrite', (s) => s.put(t)); } catch { /* ignore */ } }
}
// Songs added before genres existed: read their tags once, a song at a time, in the background
async function scanGenres() {
  if (MP.scanning || !window.readGenreTag) return;
  const todo = MP.tracks.filter((x) => !x.genreSet);
  if (!todo.length) return;
  MP.scanning = true;
  for (const t of todo) {
    t.genre = await window.readGenreTag(t.blob);
    t.genreSet = 'tag';
    if (MP.db) { try { await idb('readwrite', (s) => s.put(t)); } catch { /* ignore */ } }
  }
  MP.scanning = false;
  renderPlayer();
}
function genreGroups(tracks) {
  const m = new Map();
  for (const t of tracks) { const g = genreOf(t) || UNSORTED; if (!m.has(g)) m.set(g, []); m.get(g).push(t); }
  return [...m.entries()].sort((a, b) => (a[0] === UNSORTED) - (b[0] === UNSORTED) || b[1].length - a[1].length || a[0].localeCompare(b[0]));
}
function playlistFromGenre(g) {
  const ids = [...MP.tracks, ...(MP.folderOn ? MP.folderTracks : [])].filter((t) => (genreOf(t) || UNSORTED) === g).map((t) => t.id);
  let pl = MP.playlists.find((p) => p.name.toLowerCase() === g.toLowerCase());
  if (!pl) {
    if (MP.playlists.length >= PL_LIMIT) { toast(`You can have up to ${PL_LIMIT} playlists`); return; }
    pl = { id: uid(), name: g.slice(0, 60), items: [], createdAt: Date.now() };
    MP.playlists.push(pl);
  }
  addToPlaylist(pl, ids);
  MP.view = pl.id;
  renderPlayer();
}

/* ---------- storage (IndexedDB) ---------- */
function idbOpen() {
  return new Promise((resolve) => {
    try {
      const r = indexedDB.open('secondbrain-music', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('tracks', { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
      r.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
}
function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = MP.db.transaction('tracks', mode);
    const req = fn(tx.objectStore('tracks'));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
async function loadLibrary() {
  MP.db = await idbOpen();
  MP.dbTried = true;
  if (MP.db) {
    try { MP.tracks = ((await idb('readonly', (s) => s.getAll())) || []).sort((a, b) => a.addedAt - b.addedAt); }
    catch { MP.tracks = []; }
  }
  renderPlayer();
  scanGenres();
}

function trackInfo(name) {
  let base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  base = base.replace(/^\d{1,3}\s*[-.)_ ]\s*/, ''); // leading track number
  const parts = base.split(/\s+[-–—]\s+/);
  return parts.length > 1 ? { artist: parts[0].slice(0, 120), title: parts.slice(1).join(' - ').slice(0, 200) } : { artist: '', title: base.slice(0, 200) || name };
}

async function addFiles(fileList) {
  const files = [...(fileList || [])].filter((f) => (f.type || '').startsWith('audio/') || AUDIO_EXT.test(f.name));
  const skipped = (fileList ? fileList.length : 0) - files.length;
  if (!files.length) { toast(skipped ? 'Those aren\u2019t audio files' : 'No files chosen'); return; }
  if (!MP.dbTried) await loadLibrary();
  let added = 0;
  for (const f of files) {
    const genre = window.readGenreTag ? await window.readGenreTag(f) : '';
    const t = { id: uid(), name: f.name.slice(0, 255), ...trackInfo(f.name), type: f.type || '', size: f.size, duration: 0, addedAt: Date.now() + added, blob: f, genre, genreSet: 'tag' };
    if (MP.db) {
      try { await idb('readwrite', (s) => s.put(t)); }
      catch (e) {
        toast(e && e.name === 'QuotaExceededError' ? 'Not enough storage space on this device for more music' : 'Couldn\u2019t save that file on this device');
        break;
      }
    }
    MP.tracks.push(t);
    added++;
  }
  if (added && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (added) toast(`Added ${added} song${added > 1 ? 's' : ''}${skipped ? ` (${skipped} skipped: not audio)` : ''}`);
  renderPlayer();
}

async function removeTrack(t) {
  if (!(await askConfirm(`Remove "${t.title}" from this device's music?`, 'Remove'))) return;
  if (MP.cur === t.id) stop();
  MP.tracks = MP.tracks.filter((x) => x.id !== t.id);
  // MP.removing settles when the delete transaction completes (so a reload can't bring the track back)
  MP.removing = MP.db ? idb('readwrite', (s) => s.delete(t.id)).catch(() => { /* ignore */ }) : Promise.resolve();
  await MP.removing;
  renderPlayer();
}

/* ---------- audio graph: source -> preamp -> 10 filters -> analyser -> volume -> limiter -> out ---------- */
const dbToGain = (db) => Math.pow(10, db / 20);
function ensureGraph() {
  if (MP.ctx || MP.graphFailed) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) { MP.graphFailed = true; return; }
  try {
    const ctx = new Ctx();
    const src = ctx.createMediaElementSource(MP.audio);
    const pre = ctx.createGain();
    const filters = EQ_FREQS.map((f, i) => {
      const b = ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f;
      b.Q.value = 1.1;
      return b;
    });
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    const vol = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor(); // keeps EQ boosts from clipping
    limiter.threshold.value = -1.5; limiter.knee.value = 0; limiter.ratio.value = 20;
    limiter.attack.value = 0.003; limiter.release.value = 0.12;
    let node = src.connect(pre);
    for (const f of filters) node = node.connect(f);
    node.connect(analyser).connect(vol).connect(limiter).connect(ctx.destination);
    MP.ctx = ctx;
    MP.nodes = { pre, filters, analyser, vol, limiter };
    MP.audio.volume = 1;
    applyEq();
    applyVolume();
  } catch { MP.graphFailed = true; }
}
function applyEq() {
  if (!MP.nodes) return;
  const eq = state.settings.eq;
  MP.nodes.pre.gain.value = eq.on ? dbToGain(eq.preamp) : 1;
  MP.nodes.filters.forEach((f, i) => { f.gain.value = eq.on ? eq.bands[i] : 0; });
}
function applyVolume() {
  if (MP.nodes) MP.nodes.vol.gain.value = MP.volume;
  else MP.audio.volume = MP.volume;
}

/* ---------- playback ---------- */
const findTrack = (id) => MP.tracks.find((t) => t.id === id) || MP.folderTracks.find((t) => t.id === id) || null;
const curTrack = () => (MP.cur ? findTrack(MP.cur) : null);
async function playTrack(id, from) {
  const t = findTrack(id);
  if (!t) return;
  if (from !== undefined) MP.playFrom = from;
  let blob = t.blob;
  if (t.path) {
    try { blob = await window.readLocalFile(t.path, t.type); }
    catch (e) { toast(window.fileErrorText ? window.fileErrorText(e) : 'Couldn\u2019t read that file'); return; }
    if (!(t.id in MP.folderGenres) && window.readGenreTag) {
      const g = await window.readGenreTag(blob);
      if (g) { MP.folderGenres[t.id] = g; saveFolderGenres(); }
    }
  } else if (!blob && MP.db) { try { blob = (await idb('readonly', (s) => s.get(id))).blob; } catch { blob = null; } }
  if (!blob) { toast('That file is no longer on this device'); return; }
  if (MP.url) URL.revokeObjectURL(MP.url);
  MP.url = URL.createObjectURL(blob);
  MP.cur = id;
  MP.played.add(id);
  MP.audio.src = MP.url;
  renderPlayer(); // playlist position and ticks update straight away
  ensureGraph();
  await resume();
  renderPlayer();
  setMediaSession(t);
}
async function resume() {
  try {
    if (MP.ctx && MP.ctx.state === 'suspended') await MP.ctx.resume();
    await MP.audio.play();
  } catch (e) {
    if (e && e.name === 'NotAllowedError') toast('Tap play to start the music');
    else if (e && e.name !== 'AbortError') toast('This file can\u2019t be played on this device (format not supported)');
  }
  renderTransport();
}
function togglePlay() {
  if (!MP.cur) { const pl = MP.view !== 'all' && plById(MP.view);
    if (pl) { playPlaylist(pl, false); return; }
    const first = MP.tracks[0] || MP.folderTracks[0]; if (first) playTrack(first.id, null); else $('#mp-files').click(); return; }
  if (MP.audio.paused) resume(); else MP.audio.pause();
}
function stop() {
  MP.audio.pause();
  MP.audio.removeAttribute('src');
  MP.audio.load();
  if (MP.url) URL.revokeObjectURL(MP.url);
  MP.url = '';
  MP.cur = null;
  renderPlayer();
}
function queue() {
  const pl = MP.playFrom && plById(MP.playFrom);
  if (pl) { const q = pl.items.map(findTrack).filter(Boolean); if (q.some((t) => t.id === MP.cur)) return q; }
  const t = curTrack();
  return t && t.path ? MP.folderTracks : MP.tracks;
}
function playPlaylist(pl, shuffle) {
  const q = pl.items.map(findTrack).filter(Boolean);
  if (!q.length) { toast(pl.items.length ? 'None of these songs are on this device right now' : 'Add songs to this playlist first'); return; }
  MP.shuffle = !!shuffle;
  savePlayerPrefs();
  playTrack((shuffle ? q[Math.floor(Math.random() * q.length)] : q[0]).id, pl.id);
}
function step(dir, auto = false) {
  const q = queue();
  if (!q.length) return;
  if (!auto && dir < 0 && MP.audio.currentTime > 3) { MP.audio.currentTime = 0; return; }
  let i = q.findIndex((t) => t.id === MP.cur);
  if (MP.shuffle && q.length > 1) {
    let j = i;
    while (j === i) j = Math.floor(Math.random() * q.length);
    i = j;
  } else {
    i += dir;
    if (i >= q.length) { if (auto && MP.repeat === 'off') { MP.audio.currentTime = 0; MP.audio.pause(); renderTransport(); return; } i = 0; }
    if (i < 0) i = q.length - 1;
  }
  playTrack(q[i].id);
}

function setMediaSession(t) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || '', album: 'Chadwick Core' });
    navigator.mediaSession.setActionHandler('play', () => resume());
    navigator.mediaSession.setActionHandler('pause', () => MP.audio.pause());
    navigator.mediaSession.setActionHandler('nexttrack', () => step(1));
    navigator.mediaSession.setActionHandler('previoustrack', () => step(-1));
  } catch { /* not allowed in this view */ }
}

/* ---------- rendering ---------- */
const fmtTime = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function renderTransport() {
  const playing = !!MP.cur && !MP.audio.paused;
  const t = curTrack();
  for (const b of [$('#mp-play'), $('#np-play')]) {
    b.textContent = playing ? '❚❚' : '▶';
    b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
  $('#mp-title').textContent = t ? t.title : 'Nothing playing';
  $('#mp-artist').textContent = t ? (t.artist || ' ') : (MP.tracks.length || MP.folderTracks.length ? 'Pick a song below, or press play' : 'Add songs from this device to start');
  $('#np-title').textContent = t ? t.title : '';
  $('#np-artist').textContent = t ? t.artist : '';
  $('#np-dock').hidden = !t || location.hash === '#music';
  $('#mp-card').classList.toggle('is-playing', playing);
  $('#mp-shuffle').setAttribute('aria-pressed', String(MP.shuffle));
  $('#mp-repeat').setAttribute('aria-pressed', String(MP.repeat !== 'off'));
  $('#mp-repeat').textContent = MP.repeat === 'one' ? '🔂' : '🔁';
  $('#mp-repeat').dataset.mode = MP.repeat; // lets a theme draw its own repeat symbol
  const rl = { off: 'Repeat: off', all: 'Repeat: all', one: 'Repeat: this song' }[MP.repeat];
  $('#mp-repeat').title = rl;
  $('#mp-repeat').setAttribute('aria-label', rl);
  $$('.mp-list li[data-id]').forEach((li) => {
    const on = li.dataset.id === MP.cur;
    if (!li.querySelector('button.mp-row-play')) return;
    li.classList.toggle('playing', on);
    const btn = li.querySelector('.mp-row-play');
    btn.textContent = on && playing ? '❚❚' : '▶';
  });
  if (playing) startViz();
  renderTime();
}
function renderTime() {
  const d = MP.audio.duration;
  $('#mp-cur').textContent = fmtTime(MP.audio.currentTime);
  $('#mp-dur').textContent = Number.isFinite(d) ? fmtTime(d) : '0:00';
  if (!MP.seeking) $('#mp-seek').value = Number.isFinite(d) && d > 0 ? Math.round((MP.audio.currentTime / d) * 1000) : 0;
}

function renderPlaylists(q) {
  const pl = MP.view !== 'all' ? plById(MP.view) : null;
  if (!pl) MP.view = 'all';
  const chip = (key, label, count) => h('button', { type: 'button', class: MP.view === key ? 'active' : '', 'aria-pressed': String(MP.view === key),
    onclick: () => { MP.view = key; MP.editing = null; renderPlayer(); } }, label, ' ', h('span', { class: 'count' }, count));
  $('#mp-pl-bar').replaceChildren(...[
    chip('all', 'All songs', MP.tracks.length + MP.folderTracks.length),
    ...MP.playlists.map((p) => chip(p.id, '♫ ' + p.name, `${p.items.length}/${PL_MAX}`)),
    MP.playlists.length < PL_LIMIT && h('button', { type: 'button', class: 'mp-pl-newbtn', onclick: () => openPlForm(null) }, '＋ New playlist'),
  ].filter(Boolean));
  // "Add songs to": the open playlist, else the last one picked
  if (!plById(MP.target)) MP.target = MP.playlists.length ? MP.playlists[MP.playlists.length - 1].id : '';
  $('#mp-pl-target-row').hidden = !(MP.view === 'all' && MP.playlists.length);
  $('#mp-pl-target').replaceChildren(...MP.playlists.map((p) => h('option', { value: p.id, selected: p.id === MP.target }, `${p.name} (${p.items.length}/${PL_MAX})`)));
  $('#mp-pl-view').hidden = !pl;
  $('#mp-list').hidden = !!pl;
  if (!pl) return;
  const all = pl.items.map((id, i) => ({ id, i, t: findTrack(id) }));
  const secs = all.reduce((n, x) => n + ((x.t && x.t.duration) || 0), 0);
  const unknown = all.filter((x) => x.t && !x.t.duration).length;
  const missing = all.filter((x) => !x.t).length;
  const played = all.filter((x) => MP.played.has(x.id)).length;
  const pos = all.findIndex((x) => x.id === MP.cur);
  $('#mp-pl-title').textContent = pl.name;
  $('#mp-pl-stats').replaceChildren(...[
    h('b', {}, `${pl.items.length} / ${PL_MAX} songs`),
    secs ? ` \u00b7 ${fmtLong(secs)}${unknown ? '+' : ''}` : '',
    played ? ` \u00b7 ${played} played` : '',
    pos >= 0 && MP.playFrom === pl.id ? h('span', { class: 'mp-pl-now' }, ` \u00b7 Now playing: song ${pos + 1} of ${pl.items.length}`) : '',
    missing ? ` \u00b7 ${missing} not on this device` : '',
  ].filter(Boolean));
  const pct = Math.round((pl.items.length / PL_MAX) * 100);
  $('#mp-pl-fill').style.width = pct + '%';
  $('#mp-pl-meter').classList.toggle('full', pl.items.length >= PL_MAX);
  $('#mp-pl-meter').setAttribute('aria-valuenow', String(pl.items.length));
  $('#mp-pl-meter').setAttribute('aria-valuetext', `${pl.items.length} of ${PL_MAX} songs`);
  const shown = all.filter((x) => !q || (x.t && (x.t.title + ' ' + x.t.artist).toLowerCase().includes(q)));
  const canDrag = !q && matchMedia('(pointer: fine)').matches;
  const list = $('#mp-pl-list');
  list.replaceChildren(...shown.map(({ id, i, t }) => {
    const name = t ? t.title : 'Song not on this device';
    const li = h('li', { 'data-id': id, 'data-index': String(i), class: (t ? '' : 'missing') + (MP.played.has(id) ? ' played' : ''), draggable: canDrag ? 'true' : null },
      h('span', { class: 'mp-pl-num', 'aria-hidden': 'true' }, String(i + 1)),
      t ? h('button', { class: 'icon-btn mp-row-play', type: 'button', 'aria-label': 'Play ' + name,
        onclick: () => { if (MP.cur === id && MP.playFrom === pl.id) togglePlay(); else playTrack(id, pl.id); } }, '▶')
        : h('span', { class: 'icon-btn mp-row-play', 'aria-hidden': 'true' }, '–'),
      h('span', { class: 'title' }, name),
      t && t.artist && h('span', { class: 'meta mp-artist' }, t.artist),
      MP.played.has(id) && h('span', { class: 'mp-pl-tick', title: 'Played this session', 'aria-label': 'Played' }, '✓'),
      t && t.duration ? h('span', { class: 'meta' }, fmtTime(t.duration)) : null,
      h('button', { class: 'icon-btn mp-move', type: 'button', 'aria-label': `Move ${name} up`, disabled: i === 0, onclick: () => moveInPlaylist(pl, i, i - 1) }, '↑'),
      h('button', { class: 'icon-btn mp-move', type: 'button', 'aria-label': `Move ${name} down`, disabled: i === pl.items.length - 1, onclick: () => moveInPlaylist(pl, i, i + 1) }, '↓'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Take ${name} out of ${pl.name}`, title: 'Take out of playlist (the song stays in your music)',
        onclick: () => { pl.items.splice(i, 1); savePlaylists(); renderPlayer(); } }, '✕'),
    );
    return li;
  }));
  if (!pl.items.length) list.append(h('li', { class: 'empty' }, 'This playlist is empty. Open "All songs" and press ＋ on a song, or "Add all shown".'));
  else if (!shown.length) list.append(h('li', { class: 'empty' }, 'No songs match.'));
}
function genrePill(t) {
  const g = genreOf(t);
  if (MP.genreEdit === t.id) {
    const inp = h('input', { class: 'mp-genre-input', value: g, maxlength: '40', list: 'mp-genre-options', 'aria-label': 'Genre for ' + t.title, placeholder: 'Genre' });
    let done = false;
    const finish = (keep) => { if (done) return; done = true; MP.genreEdit = null; if (keep && inp.value.trim() !== g) setGenre(t, inp.value); else renderPlayer(); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', () => finish(true));
    setTimeout(() => { inp.focus(); inp.select(); });
    return inp;
  }
  return h('button', { class: 'mp-genre' + (g ? '' : ' none'), type: 'button', title: 'Change genre', 'aria-label': `Genre of ${t.title}: ${g || 'not set'}. Change`,
    onclick: () => { MP.genreEdit = t.id; renderPlayer(); } }, g || '＋ Genre');
}
// "All songs": genre chips, and the list grouped under genre headings
function genreRows(tracks, row, removable, grouped) {
  if (!grouped) return tracks.map((t) => row(t, removable));
  return genreGroups(tracks).flatMap(([g, ts]) => [
    h('li', { class: 'mp-genre-head', role: 'presentation' }, h('span', {}, g), h('span', { class: 'count' }, ts.length)),
    ...ts.map((t) => row(t, removable)),
  ]);
}
function renderGenreBar() {
  const all = [...MP.tracks, ...(MP.folderOn ? MP.folderTracks : [])];
  const groups = genreGroups(all);
  if (MP.genre !== 'all' && !groups.some(([g]) => g === MP.genre)) MP.genre = 'all';
  const bar = $('#mp-genre-bar');
  bar.hidden = MP.view !== 'all' || !all.length;
  $('#mp-genre-options').replaceChildren(...groups.map(([g]) => g).filter((g) => g !== UNSORTED).map((g) => h('option', { value: g })));
  const chip = (key, label, n) => h('button', { type: 'button', class: MP.genre === key ? 'active' : '', 'aria-pressed': String(MP.genre === key),
    onclick: () => { MP.genre = key; renderPlayer(); } }, label, ' ', h('span', { class: 'count' }, n));
  bar.replaceChildren(...[
    h('span', { class: 'mp-genre-label' }, 'Genres'),
    chip('all', 'All', all.length),
    ...groups.map(([g, ts]) => chip(g, g, ts.length)),
    MP.genre !== 'all' && h('button', { type: 'button', class: 'mp-genre-pl', onclick: () => playlistFromGenre(MP.genre) }, `♫ Make a "${MP.genre}" playlist`),
    MP.scanning && h('span', { class: 'muted small' }, 'Reading genres…'),
  ].filter(Boolean));
}
function openPlForm(pl) {
  MP.editing = pl ? pl.id : 'new';
  $('#mp-pl-form').hidden = false;
  $('#mp-pl-name').value = pl ? pl.name : '';
  $('#mp-pl-save').textContent = pl ? 'Rename' : 'Create';
  $('#mp-pl-name').focus();
}
function closePlForm() { MP.editing = null; $('#mp-pl-form').hidden = true; $('#mp-pl-form').reset(); }

function renderPlayer() {
  const q = MP.filter.trim().toLowerCase();
  const target = MP.view === 'all' ? plById(MP.target) : null;
  const inGenre = (t) => MP.genre === 'all' || (genreOf(t) || UNSORTED) === MP.genre;
  const shown = MP.tracks.filter((t) => (!q || (t.title + ' ' + t.artist + ' ' + genreOf(t)).toLowerCase().includes(q)) && inGenre(t));
  const grouped = MP.genre === 'all' && !q;
  $('#mp-count').textContent = MP.tracks.length || '';
  const list = $('#mp-list');
  const row = (t, removable) => h('li', { 'data-id': t.id, title: t.path || '' },
    h('button', { class: 'icon-btn mp-row-play', type: 'button', 'aria-label': 'Play ' + t.title,
      onclick: () => { if (MP.cur === t.id) togglePlay(); else playTrack(t.id, null); } }, '▶'),
    h('span', { class: 'title' }, t.title),
    t.artist && h('span', { class: 'meta mp-artist' }, t.artist),
    genrePill(t),
    t.duration ? h('span', { class: 'meta' }, fmtTime(t.duration)) : null,
    target && h('button', { class: 'icon-btn mp-add-pl', type: 'button', 'aria-label': `Add ${t.title} to ${target.name}`, title: 'Add to ' + target.name,
      onclick: () => { addToPlaylist(target, [t.id]); renderPlayer(); } }, target.items.includes(t.id) ? '✓' : '＋'),
    removable && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + t.title, onclick: () => removeTrack(t) }, '✕'),
  );
  list.replaceChildren(...genreRows(shown, row, true, grouped));
  renderPlaylists(q);
  renderGenreBar();
  $('#mp-folder-wrap').hidden = !MP.folderOn || MP.view !== 'all';
  if (MP.folderOn) {
    const fshown = MP.folderTracks.filter((t) => (!q || (t.title + ' ' + t.artist + ' ' + t.path + ' ' + genreOf(t)).toLowerCase().includes(q)) && inGenre(t));
    $('#mp-folder-count').textContent = MP.folderTracks.length || '';
    $('#mp-folder-note').textContent = MP.folderNote;
    const flist = $('#mp-folder-list');
    flist.replaceChildren(...genreRows(fshown.slice(0, 500), row, false, grouped));
    if (fshown.length > 500) flist.append(h('li', { class: 'empty' }, `Showing 500 of ${fshown.length}. Search to find the rest.`));
    if (!fshown.length && MP.folderTracks.length) flist.append(h('li', { class: 'empty' }, 'No songs match.'));
  }
  if (!shown.length) {
    list.append(h('li', { class: 'empty' }, MP.tracks.length ? (MP.genre !== 'all' && !q ? `No songs from this device in ${MP.genre}.` : 'No songs match.')
      : 'No music on this device yet. Press "Add music" to pick songs (MP3, M4A, AAC, WAV, OGG, FLAC…)' + (matchMedia('(pointer: fine)').matches ? ' or drop them here.' : '.')));
  }
  $('#mp-store-note').textContent = !MP.dbTried ? '' : MP.db
    ? 'Songs are saved on this device only. EQ settings sync.'
    : 'This view can\u2019t keep files: you\u2019ll need to add songs again next time.';
  renderTransport();
}

function renderEq() {
  const eq = state.settings.eq;
  const active = document.activeElement;
  $('#eq-on').checked = eq.on;
  if (active !== $('#eq-preset')) $('#eq-preset').value = EQ_PRESETS[eq.preset] ? eq.preset : 'custom';
  $('#mp-card').classList.toggle('eq-off', !eq.on);
  $$('#eq-bands input').forEach((inp) => {
    const i = inp.dataset.band === 'pre' ? -1 : Number(inp.dataset.band);
    const v = i < 0 ? eq.preamp : eq.bands[i];
    if (inp !== active) inp.value = v;
    inp.closest('.eq-band').querySelector('.eq-val').textContent = (v > 0 ? '+' : '') + v;
  });
  applyEq();
}
window.renderEq = renderEq;

/* ---------- visualizer ---------- */
function startViz() {
  if (MP.raf) return;
  const canvas = $('#mp-viz');
  const g = canvas.getContext('2d');
  const data = new Uint8Array(64);
  const draw = () => {
    const playing = MP.cur && !MP.audio.paused;
    const visible = !document.hidden && !$('#view-music').hidden;
    if (!playing || !visible) { MP.raf = 0; return; }
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth; const hgt = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hgt);
    if (MP.nodes) MP.nodes.analyser.getByteFrequencyData(data);
    else for (let i = 0; i < data.length; i++) data[i] = 90 + 60 * Math.sin(Date.now() / 300 + i / 3);
    const bars = 40; const gap = 3; const bw = (w - gap * (bars - 1)) / bars;
    const grad = g.createLinearGradient(0, hgt, 0, 0);
    const cs = getComputedStyle(document.documentElement);
    const col = (v, d) => cs.getPropertyValue(v).trim() || d;
    grad.addColorStop(0, col('--viz-a', '#3d7bff')); grad.addColorStop(0.6, col('--viz-b', '#74a6ff')); grad.addColorStop(1, col('--viz-c', '#e8f0ff'));
    g.fillStyle = grad;
    for (let i = 0; i < bars; i++) {
      const v = data[Math.min(data.length - 1, Math.floor((i / bars) ** 1.4 * data.length))] / 255;
      const bh = Math.max(2, v * hgt);
      const x = i * (bw + gap);
      g.beginPath();
      if (g.roundRect) g.roundRect(x, hgt - bh, bw, bh, Math.min(3, bw / 2)); else g.rect(x, hgt - bh, bw, bh);
      g.fill();
    }
    MP.raf = requestAnimationFrame(draw);
  };
  MP.raf = requestAnimationFrame(draw);
}

/* ---------- wiring ---------- */
function initPlayer() {
  $('#eq-preset').replaceChildren(
    ...Object.entries(EQ_PRESETS).map(([k, [label]]) => h('option', { value: k }, label)),
    h('option', { value: 'custom', disabled: true }, 'Custom'),
  );
  const band = (key, label, title) => h('div', { class: 'eq-band' + (key === 'pre' ? ' pre' : '') },
    h('span', { class: 'eq-val' }, '0'),
    h('input', { type: 'range', min: '-12', max: '12', step: '0.5', value: '0', 'data-band': key, 'aria-label': title, class: 'eq-slider' }),
    h('span', { class: 'eq-freq' }, label));
  $('#eq-bands').replaceChildren(
    band('pre', 'Pre', 'Preamp (dB)'),
    ...EQ_FREQS.map((f, i) => band(String(i), f >= 1000 ? f / 1000 + 'k' : String(f), `${f >= 1000 ? f / 1000 + ' kHz' : f + ' Hz'} (dB)`)),
  );
  $('#eq-bands').addEventListener('input', (e) => {
    const inp = e.target;
    if (!inp.dataset.band) return;
    const eq = state.settings.eq;
    const v = Number(inp.value);
    if (inp.dataset.band === 'pre') eq.preamp = v; else { eq.bands[Number(inp.dataset.band)] = v; eq.preset = 'custom'; }
    renderEq();
  });
  $('#eq-bands').addEventListener('change', () => save());
  $('#eq-bands').addEventListener('dblclick', (e) => { // double-click a slider to zero it
    const inp = e.target.closest('input[data-band]');
    if (!inp) return;
    inp.value = 0;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    save();
  });
  $('#eq-preset').addEventListener('change', (e) => {
    const p = EQ_PRESETS[e.target.value];
    if (!p) return;
    Object.assign(state.settings.eq, { preset: e.target.value, bands: [...p[1]], on: true });
    save();
    renderEq();
  });
  $('#eq-on').addEventListener('change', (e) => { state.settings.eq.on = e.target.checked; save(); renderEq(); });
  $('#eq-reset').addEventListener('click', () => {
    Object.assign(state.settings.eq, { preset: 'flat', bands: EQ_FREQS.map(() => 0), preamp: 0, on: true });
    save();
    renderEq();
  });

  $('#mp-add').addEventListener('click', () => $('#mp-files').click());
  $('#mp-files').addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  const card = $('#mp-card');
  card.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); card.classList.add('drop'); } });
  card.addEventListener('dragleave', (e) => { if (!card.contains(e.relatedTarget)) card.classList.remove('drop'); });
  card.addEventListener('drop', (e) => { e.preventDefault(); card.classList.remove('drop'); addFiles(e.dataTransfer.files); });
  $('#mp-filter').addEventListener('input', (e) => { MP.filter = e.target.value; renderPlayer(); });

  // Playlists
  $('#mp-pl-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#mp-pl-name').value.trim().slice(0, 60);
    if (!name) return;
    if (MP.playlists.some((p) => p.name.toLowerCase() === name.toLowerCase() && p.id !== MP.editing)) { toast('You already have a playlist called ' + name); return; }
    const pl = plById(MP.editing);
    if (pl) pl.name = name;
    else {
      if (MP.playlists.length >= PL_LIMIT) { toast(`You can have up to ${PL_LIMIT} playlists`); return; }
      const np = { id: uid(), name, items: [], createdAt: Date.now() };
      MP.playlists.push(np);
      MP.target = np.id;
      toast(`Made "${name}". Press ＋ on songs to add them.`);
    }
    savePlaylists();
    closePlForm();
    renderPlayer();
  });
  $('#mp-pl-cancel').addEventListener('click', closePlForm);
  $('#mp-pl-target').addEventListener('change', (e) => { MP.target = e.target.value; renderPlayer(); });
  $('#mp-pl-addall').addEventListener('click', () => {
    const pl = plById(MP.target);
    const q = MP.filter.trim().toLowerCase();
    const ids = [...MP.tracks, ...(MP.folderOn ? MP.folderTracks : [])].filter((t) => (!q || (t.title + ' ' + t.artist + ' ' + (t.path || '') + ' ' + genreOf(t)).toLowerCase().includes(q))
      && (MP.genre === 'all' || (genreOf(t) || UNSORTED) === MP.genre)).map((t) => t.id);
    if (!ids.length) { toast('No songs to add'); return; }
    addToPlaylist(pl, ids);
    renderPlayer();
  });
  $('#mp-pl-play').addEventListener('click', () => { const pl = plById(MP.view); if (pl) playPlaylist(pl, false); });
  $('#mp-pl-shuffle').addEventListener('click', () => { const pl = plById(MP.view); if (pl) playPlaylist(pl, true); });
  $('#mp-pl-rename').addEventListener('click', () => { const pl = plById(MP.view); if (pl) openPlForm(pl); });
  $('#mp-pl-delete').addEventListener('click', async () => {
    const pl = plById(MP.view);
    if (!pl || !(await askConfirm(`Delete the playlist "${pl.name}"? The songs stay in your music.`, 'Delete'))) return;
    MP.playlists = MP.playlists.filter((p) => p !== pl);
    if (MP.playFrom === pl.id) MP.playFrom = null;
    MP.view = 'all';
    savePlaylists();
    renderPlayer();
  });
  // Drag to reorder (mouse). The ↑ ↓ buttons do the same on touch and keyboard.
  const plList = $('#mp-pl-list');
  let dragFrom = -1;
  plList.addEventListener('dragstart', (e) => {
    const li = e.target.closest('li[data-index]');
    if (!li) return;
    dragFrom = Number(li.dataset.index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', li.dataset.id);
    li.classList.add('dragging');
  });
  plList.addEventListener('dragover', (e) => {
    if (dragFrom < 0) return;
    e.preventDefault();
    e.stopPropagation();
    $$('#mp-pl-list li.drop-at').forEach((x) => x.classList.remove('drop-at'));
    const li = e.target.closest('li[data-index]');
    if (li) li.classList.add('drop-at');
  });
  plList.addEventListener('drop', (e) => {
    if (dragFrom < 0) return;
    e.preventDefault();
    e.stopPropagation(); // not a file drop on the card
    const li = e.target.closest('li[data-index]');
    const from = dragFrom;
    dragFrom = -1;
    if (li) moveInPlaylist(plById(MP.view), from, Number(li.dataset.index));
  });
  plList.addEventListener('dragend', () => { dragFrom = -1; $$('#mp-pl-list li').forEach((x) => x.classList.remove('dragging', 'drop-at')); });

  $('#mp-rescan').addEventListener('click', () => { if (window.rescanMusicFolders) window.rescanMusicFolders(true); });
  $('#mp-play').addEventListener('click', togglePlay);
  $('#np-play').addEventListener('click', togglePlay);
  $('#mp-next').addEventListener('click', () => step(1));
  $('#np-next').addEventListener('click', () => step(1));
  $('#mp-prev').addEventListener('click', () => step(-1));
  $('#mp-shuffle').addEventListener('click', () => { MP.shuffle = !MP.shuffle; savePlayerPrefs(); renderTransport(); });
  $('#mp-repeat').addEventListener('click', () => { MP.repeat = { off: 'all', all: 'one', one: 'off' }[MP.repeat]; savePlayerPrefs(); renderTransport(); });
  $('#mp-volume').value = Math.round(MP.volume * 100);
  $('#mp-volume').addEventListener('input', (e) => { MP.volume = Number(e.target.value) / 100; applyVolume(); });
  $('#mp-volume').addEventListener('change', savePlayerPrefs);
  const seek = $('#mp-seek');
  seek.addEventListener('pointerdown', () => { MP.seeking = true; });
  seek.addEventListener('input', () => {
    const d = MP.audio.duration;
    if (Number.isFinite(d) && d > 0) { MP.audio.currentTime = (Number(seek.value) / 1000) * d; $('#mp-cur').textContent = fmtTime(MP.audio.currentTime); }
  });
  seek.addEventListener('change', () => { MP.seeking = false; });

  const a = MP.audio;
  a.addEventListener('timeupdate', renderTime);
  a.addEventListener('play', renderTransport);
  a.addEventListener('pause', renderTransport);
  a.addEventListener('ended', () => { if (MP.repeat === 'one') { a.currentTime = 0; resume(); } else step(1, true); });
  a.addEventListener('loadedmetadata', async () => {
    const t = curTrack();
    if (t && Number.isFinite(a.duration) && Math.abs((t.duration || 0) - a.duration) > 0.5) {
      t.duration = a.duration;
      if (MP.db && !t.path) { try { await idb('readwrite', (s) => s.put(t)); } catch { /* ignore */ } }
      renderPlayer();
    }
    renderTime();
  });
  a.addEventListener('error', () => { if (MP.cur) toast('This file can\u2019t be played on this device (format not supported)'); });
  window.addEventListener('hashchange', renderTransport);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) renderTransport(); });

  loadPlaylists();
  renderEq();
  renderPlayer();
  loadLibrary();
}

initPlayer();
