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

const MP = {
  db: null, dbTried: false, tracks: [], cur: null, url: '', audio: new Audio(),
  ctx: null, nodes: null, graphFailed: false, shuffle: false, repeat: 'off', volume: 0.8,
  seeking: false, filter: '', raf: 0,
  // Songs found in the folders connected in the desktop app (files.js). They are read from disk when
  // played and never copied into this browser's storage.
  folderTracks: [], folderOn: false, folderNote: '',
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
    const t = { id: uid(), name: f.name.slice(0, 255), ...trackInfo(f.name), type: f.type || '', size: f.size, duration: 0, addedAt: Date.now() + added, blob: f };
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
  if (MP.db) { try { await idb('readwrite', (s) => s.delete(t.id)); } catch { /* ignore */ } }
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
async function playTrack(id) {
  const t = findTrack(id);
  if (!t) return;
  let blob = t.blob;
  if (t.path) {
    try { blob = await window.readLocalFile(t.path, t.type); }
    catch (e) { toast(window.fileErrorText ? window.fileErrorText(e) : 'Couldn\u2019t read that file'); return; }
  } else if (!blob && MP.db) { try { blob = (await idb('readonly', (s) => s.get(id))).blob; } catch { blob = null; } }
  if (!blob) { toast('That file is no longer on this device'); return; }
  if (MP.url) URL.revokeObjectURL(MP.url);
  MP.url = URL.createObjectURL(blob);
  MP.cur = id;
  MP.audio.src = MP.url;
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
  if (!MP.cur) { const first = MP.tracks[0] || MP.folderTracks[0]; if (first) playTrack(first.id); else $('#mp-files').click(); return; }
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
function queue() { const t = curTrack(); return t && t.path ? MP.folderTracks : MP.tracks; }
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

function renderPlayer() {
  const q = MP.filter.trim().toLowerCase();
  const shown = MP.tracks.filter((t) => !q || (t.title + ' ' + t.artist).toLowerCase().includes(q));
  $('#mp-count').textContent = MP.tracks.length || '';
  const list = $('#mp-list');
  const row = (t, removable) => h('li', { 'data-id': t.id, title: t.path || '' },
    h('button', { class: 'icon-btn mp-row-play', type: 'button', 'aria-label': 'Play ' + t.title,
      onclick: () => { if (MP.cur === t.id) togglePlay(); else playTrack(t.id); } }, '▶'),
    h('span', { class: 'title' }, t.title),
    t.artist && h('span', { class: 'meta mp-artist' }, t.artist),
    t.duration ? h('span', { class: 'meta' }, fmtTime(t.duration)) : null,
    removable && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + t.title, onclick: () => removeTrack(t) }, '✕'),
  );
  list.replaceChildren(...shown.map((t) => row(t, true)));
  $('#mp-folder-wrap').hidden = !MP.folderOn;
  if (MP.folderOn) {
    const fshown = MP.folderTracks.filter((t) => !q || (t.title + ' ' + t.artist + ' ' + t.path).toLowerCase().includes(q));
    $('#mp-folder-count').textContent = MP.folderTracks.length || '';
    $('#mp-folder-note').textContent = MP.folderNote;
    const flist = $('#mp-folder-list');
    flist.replaceChildren(...fshown.slice(0, 500).map((t) => row(t, false)));
    if (fshown.length > 500) flist.append(h('li', { class: 'empty' }, `Showing 500 of ${fshown.length}. Search to find the rest.`));
    if (!fshown.length && MP.folderTracks.length) flist.append(h('li', { class: 'empty' }, 'No songs match.'));
  }
  if (!shown.length) {
    list.append(h('li', { class: 'empty' }, MP.tracks.length ? 'No songs match.'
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

  renderEq();
  renderPlayer();
  loadLibrary();
}

initPlayer();
