/* Files: your own folders, when the dashboard runs as an app installed from the Claude desktop app.
   - Remembers a list of folders (on this computer only) and lets you browse them.
   - Music folders feed the music player; songs are read from disk when played, never copied.
   - Videos play in a window here (or open in your usual player); other files open in their app.
   - Pinned files show on Today as "Quick files".
   - Reminders can use the computer's own notifications.
   Nothing here deletes, moves or changes your files, and it runs no programs.
   Everywhere else (browser, phone, tablet, the GitHub Pages copy) this module stays hidden,
   apart from an "Install as app" button inside Claude where installing is possible.
   Uses helpers from app.js (h, $, $$, toast, IN_CLAUDE, renderReminders) and music.js (MP, AUDIO_EXT, trackInfo). */
'use strict';

const FOLDERS_KEY = 'secondbrain.folders';
const PINS_KEY = 'secondbrain.pins';
const VIDEO_EXT = /\.(mp4|m4v|mov|mkv|webm|avi|wmv|mpg|mpeg|3gp)$/i;
const IMAGE_EXT = /\.(jpe?g|png|gif|webp|heic|heif|bmp|svg|tiff?)$/i;
const DOC_EXT = /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|rtf|odt|ods|odp|pages|numbers|key|json|xml|html?)$/i;
const MAX_PLAY_BYTES = 700 * 1024 * 1024; // bigger videos open in the computer's own player
const SCAN_LIMITS = { depth: 6, files: 6000, dirs: 1500 };
const MIME = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', wave: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg',
  opus: 'audio/ogg', flac: 'audio/flac', weba: 'audio/webm', webm: 'video/webm', mp4: 'video/mp4', m4v: 'video/mp4',
  mov: 'video/quicktime', mkv: 'video/x-matroska', '3gp': 'video/3gpp',
};
const KINDS = [['all', 'All'], ['folder', 'Folders'], ['audio', 'Music'], ['video', 'Videos'], ['image', 'Pictures'], ['doc', 'Documents']];

const FX = {
  desk: null, deskChecked: false, perm: 'unavailable', installState: 'unavailable', platform: '',
  folders: readList(FOLDERS_KEY), pins: readList(PINS_KEY),
  cwd: null, entries: [], kind: 'all', filter: '', scanning: false, videoUrl: '', listing: 0,
};

function readList(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v.filter((x) => x && typeof x.path === 'string') : []; }
  catch { return []; }
}
function writeList(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)); }
  catch { toast('This window can\u2019t remember folders, so you\u2019ll need to add them again next time.'); }
}

/* ---------- paths ---------- */
const sepOf = (p) => (p.includes('\\') && !p.includes('/') ? '\\' : '/');
const joinPath = (dir, name) => dir.replace(/[\\/]+$/, '') + sepOf(dir) + name;
const baseName = (p) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
const extOf = (p) => (p.match(/\.([^.\\/]+)$/) || [, ''])[1].toLowerCase();
const mimeFor = (p) => MIME[extOf(p)] || '';
function cleanPath(p) {
  p = String(p || '').trim().replace(/^["']|["']$/g, '');
  if (p.length > 3) p = p.replace(/[\\/]+$/, '');
  return p;
}
function kindOf(name, isDir) {
  if (isDir) return 'folder';
  if (AUDIO_EXT.test(name) && !VIDEO_EXT.test(name)) return 'audio';
  if (VIDEO_EXT.test(name)) return 'video';
  if (IMAGE_EXT.test(name)) return 'image';
  if (DOC_EXT.test(name)) return 'doc';
  return 'other';
}
const KIND_ICON = { folder: '📁', audio: '🎵', video: '🎬', image: '🖼️', doc: '📄', other: '📦' };

function fileErrorText(e) {
  const m = String((e && e.message) || e || '');
  if (/^ENOENT/.test(m)) return 'That file or folder isn\u2019t there anymore';
  if (/^(EACCES|EPERM)/.test(m)) return 'No permission to read that. Check folder access for this app.';
  if (/^EFBIG/.test(m)) return 'That file is too big to play here. Use "Open" to play it in your usual app.';
  if (/^ENOSYS/.test(m)) return 'Folder access is turned off on this computer';
  if (/^ENOTDIR/.test(m)) return 'That\u2019s a file, not a folder';
  return 'Couldn\u2019t read that: ' + m.slice(0, 120);
}
window.fileErrorText = fileErrorText;

/* Reads a file from disk into a Blob the page can play. */
async function readLocalFile(path, type) {
  const fs = FX.desk && FX.desk.fs;
  if (!fs) throw new Error('ENOSYS: folder access is only available in the desktop app');
  const st = await fs.stat(path);
  if (st.size > MAX_PLAY_BYTES) throw new Error('EFBIG: too big to load');
  const bytes = await fs.readFile(path);
  return new Blob([bytes], { type: type || mimeFor(path) });
}
window.readLocalFile = readLocalFile;

/* ---------- opening things ---------- */
async function openInApp(path) {
  try { await FX.desk.shell.openPath(path); }
  catch (e) { toast(/^EBUSY/.test(String(e.message)) ? 'One moment…' : /^EPERM/.test(String(e.message)) ? 'For safety, this app only opens documents, not programs' : fileErrorText(e)); }
}
async function showInFolder(path) {
  try { await FX.desk.shell.showItemInFolder(path); } catch (e) { toast(fileErrorText(e)); }
}
async function playAudioFile(path, siblings) {
  const id = 'f:' + path;
  if (!MP.folderTracks.some((t) => t.id === id)) {
    const add = (siblings && siblings.length ? siblings : [path]).filter((p) => !MP.folderTracks.some((t) => t.id === 'f:' + p));
    MP.folderTracks.push(...add.map(trackFor));
    MP.folderOn = true;
  }
  await playTrack(id);
}
async function playVideo(path) {
  try {
    const st = await FX.desk.fs.stat(path);
    if (st.size > MAX_PLAY_BYTES) { toast('Big video: opening it in your usual player'); openInApp(path); return; }
    toast('Loading video…');
    const blob = await readLocalFile(path);
    const v = $('#video-el');
    if (FX.videoUrl) URL.revokeObjectURL(FX.videoUrl);
    FX.videoUrl = URL.createObjectURL(blob);
    v.src = FX.videoUrl;
    $('#video-player-title').textContent = baseName(path);
    if (!MP.audio.paused) MP.audio.pause();
    $('#video-dialog').showModal();
    v.play().catch(() => { /* the person can press play */ });
    v.onerror = () => toast('This video format can\u2019t play here. Try "Open" to use your usual player.');
  } catch (e) { toast(fileErrorText(e)); }
}
function closeVideo() {
  const v = $('#video-el');
  v.pause();
  v.removeAttribute('src');
  v.load();
  if (FX.videoUrl) URL.revokeObjectURL(FX.videoUrl);
  FX.videoUrl = '';
}
function openEntry(path, kind, siblings) {
  if (kind === 'audio') return playAudioFile(path, siblings);
  if (kind === 'video') return playVideo(path);
  return openInApp(path);
}

/* ---------- music folders -> music player ---------- */
function trackFor(path) {
  const name = baseName(path);
  return { id: 'f:' + path, path, name, ...trackInfo(name), type: mimeFor(path), duration: 0 };
}
async function walkAudio(root, out, counts, depth) {
  if (depth > SCAN_LIMITS.depth || counts.dirs++ > SCAN_LIMITS.dirs || out.length >= SCAN_LIMITS.files) return;
  let entries;
  try { entries = await FX.desk.fs.readdir(root); } catch { counts.failed++; return; }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const p = joinPath(root, e.name);
    if (e.isDirectory) await walkAudio(p, out, counts, depth + 1);
    else if (e.isFile && kindOf(e.name, false) === 'audio') { out.push(p); if (out.length >= SCAN_LIMITS.files) return; }
  }
}
async function rescanMusicFolders(announce) {
  const music = FX.folders.filter((f) => f.kind === 'music');
  MP.folderOn = music.length > 0 && FX.perm === 'granted';
  if (!MP.folderOn) { MP.folderTracks = MP.folderTracks.filter((t) => t.id === MP.cur); renderPlayer(); return; }
  if (FX.scanning) return;
  FX.scanning = true;
  MP.folderNote = 'Looking for songs…';
  renderPlayer();
  const paths = [];
  const counts = { dirs: 0, failed: 0 };
  for (const f of music) await walkAudio(f.path, paths, counts, 0);
  const seen = new Set();
  const tracks = paths.filter((p) => !seen.has(p) && seen.add(p)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(trackFor);
  const cur = MP.cur && MP.folderTracks.find((t) => t.id === MP.cur);
  if (cur && !tracks.some((t) => t.id === cur.id)) tracks.push(cur); // keep the song that's playing
  MP.folderTracks = tracks;
  MP.folderNote = `${tracks.length} song${tracks.length === 1 ? '' : 's'} in ${music.length} folder${music.length === 1 ? '' : 's'}. They play straight from your computer; nothing is copied.`
    + (paths.length >= SCAN_LIMITS.files ? ` Stopped at ${SCAN_LIMITS.files} songs.` : '')
    + (counts.failed ? ` ${counts.failed} folder${counts.failed === 1 ? '' : 's'} couldn\u2019t be read.` : '');
  FX.scanning = false;
  renderPlayer();
  if (announce) toast(`Found ${tracks.length} song${tracks.length === 1 ? '' : 's'}`);
}
window.rescanMusicFolders = rescanMusicFolders;

/* ---------- rendering ---------- */
function renderGate() {
  const fsOn = !!(FX.desk && FX.desk.fs);
  const ready = fsOn && FX.perm === 'granted';
  $('#files-gate').hidden = ready;
  $('#files-main').hidden = !ready;
  const msg = $('#files-gate-msg');
  const install = $('#files-install');
  const grant = $('#files-grant');
  install.hidden = true;
  grant.hidden = true;
  $('#files-recheck').hidden = true;
  if (!IN_CLAUDE) {
    msg.textContent = 'Folders on your computer can be used when Chadwick Core 2 OS runs as an app. Open Chadwick Core 2 OS in the Claude desktop app on your PC or Mac, go to Files and choose "Install as app".';
    return;
  }
  if (!FX.deskChecked) { msg.textContent = 'Checking what this window can do…'; return; }
  if (!FX.desk) {
    msg.textContent = 'This view of Claude can\u2019t install apps. Open Chadwick Core 2 OS in the Claude desktop app on your PC or Mac (not a web browser or the phone or tablet app), then come back to Files. If you are already in the desktop app, update it to the latest version; desktop apps may also be turned off for your account.';
    $('#files-recheck').hidden = false;
    return;
  }
  if (!fsOn) {
    if (FX.installState === 'installed' && FX.desk.install.open) {
      msg.textContent = 'The Chadwick Core 2 OS app is installed on this computer. Open it to use your folders.';
      install.textContent = 'Open app';
      install.hidden = false;
    } else if (FX.installState === 'available') {
      msg.textContent = 'Install this dashboard as an app on this computer. The app can then read the folders you choose: music, videos and the files you use every day. Your tasks, notes and settings stay in sync as they do now.';
      install.textContent = 'Install as app';
      install.hidden = false;
    } else {
      msg.textContent = 'Installing isn\u2019t offered in this window. In the Claude desktop app on your PC or Mac, open Chadwick Core 2 OS on its full page (or beside a chat, not in a pop-out window), come back to Files and press "Check again". You can also use "Install as app" in the artifact\u2019s menu (⋯).';
      $('#files-recheck').hidden = false;
    }
    return;
  }
  if (FX.perm === 'prompt') {
    msg.textContent = 'Allow this app to read files on this computer so it can show your folders. It only opens what you pick here; it never deletes or changes your files and runs no programs. Claude\u2019s permission window will describe the access in general terms.';
    grant.textContent = 'Allow folder access';
    grant.hidden = false;
  } else if (FX.perm === 'denied') {
    msg.textContent = 'Folder access is turned off for this app.';
    grant.textContent = 'Open app permissions';
    grant.hidden = false;
  } else if (FX.perm !== 'granted') {
    msg.textContent = 'Folder access isn\u2019t available right now. It may be turned off for your account or this computer, or the app is still signing in. Try again in a moment.';
    grant.textContent = 'Check again';
    grant.hidden = false;
  }
}

function renderFolders() {
  const list = $('#folder-list');
  list.replaceChildren(...FX.folders.map((f) => h('li', { class: FX.cwd && FX.cwd.root === f.path ? 'active' : '' },
    h('span', { 'aria-hidden': 'true' }, { music: '🎵', video: '🎬', docs: '📄' }[f.kind] || '📁'),
    h('button', { class: 'task-open grow', type: 'button', title: f.path, onclick: () => browse(f.path, f.path) },
      h('span', { class: 'title' }, f.label || baseName(f.path)), h('span', { class: 'meta folder-path' }, f.path)),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Remove ' + (f.label || f.path) + ' from the list', title: 'Remove from the list (your files are not touched)', onclick: () => removeFolder(f) }, '✕'),
  )));
  if (!FX.folders.length) list.append(h('li', { class: 'empty' }, 'No folders yet. Add one below.'));
}

function renderCrumbs() {
  const nav = $('#fb-crumbs');
  if (!FX.cwd) { nav.replaceChildren(h('h3', {}, 'Browse')); return; }
  const { root, path } = FX.cwd;
  const rest = path.slice(root.length).split(/[\\/]/).filter(Boolean);
  const parts = [h('button', { class: 'link', type: 'button', onclick: () => browse(root, root) }, baseName(root))];
  let acc = root;
  rest.forEach((name, i) => {
    acc = joinPath(acc, name);
    const target = acc;
    parts.push(h('span', { class: 'muted', 'aria-hidden': 'true' }, ' / '));
    parts.push(i === rest.length - 1 ? h('span', {}, name) : h('button', { class: 'link', type: 'button', onclick: () => browse(root, target) }, name));
  });
  nav.replaceChildren(...parts);
}

function renderEntries() {
  const list = $('#fb-list');
  $$('#fb-kinds button').forEach((b) => b.classList.toggle('active', b.dataset.kind === FX.kind));
  if (!FX.cwd) { list.replaceChildren(h('li', { class: 'empty' }, FX.folders.length ? 'Pick a folder on the left.' : 'Add a folder, then pick it to see its files.')); return; }
  const q = FX.filter.trim().toLowerCase();
  const shown = FX.entries.filter((e) => (FX.kind === 'all' || e.kind === FX.kind) && (!q || e.name.toLowerCase().includes(q)));
  const audioHere = FX.entries.filter((e) => e.kind === 'audio').map((e) => e.path);
  list.replaceChildren(...shown.slice(0, 400).map((e) => {
    const pinned = FX.pins.some((p) => p.path === e.path);
    if (e.kind === 'folder') {
      return h('li', {}, h('span', { 'aria-hidden': 'true' }, '📁'),
        h('button', { class: 'task-open grow', type: 'button', onclick: () => browse(FX.cwd.root, e.path) }, h('span', { class: 'title' }, e.name)),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': (pinned ? 'Unpin ' : 'Pin ') + e.name, title: pinned ? 'Unpin from Today' : 'Pin to Today', onclick: () => togglePin(e) }, pinned ? '★' : '☆'));
    }
    const playable = e.kind === 'audio' || e.kind === 'video';
    return h('li', { 'data-id': e.kind === 'audio' ? 'f:' + e.path : null },
      h('span', { 'aria-hidden': 'true' }, KIND_ICON[e.kind]),
      h('button', { class: 'task-open grow', type: 'button', title: e.path, onclick: () => openEntry(e.path, e.kind, audioHere) }, h('span', { class: 'title' }, e.name)),
      playable && h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Open ' + e.name + ' in its app', title: 'Open in its app', onclick: () => openInApp(e.path) }, '↗'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Show ' + e.name + ' in its folder', title: 'Show in folder', onclick: () => showInFolder(e.path) }, '📂'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': (pinned ? 'Unpin ' : 'Pin ') + e.name, title: pinned ? 'Unpin from Today' : 'Pin to Today', onclick: () => togglePin(e) }, pinned ? '★' : '☆'));
  }));
  if (shown.length > 400) list.append(h('li', { class: 'empty' }, `Showing 400 of ${shown.length}. Filter to find the rest.`));
  if (!shown.length) list.append(h('li', { class: 'empty' }, FX.entries.length ? 'Nothing here matches.' : 'This folder is empty.'));
}

function renderPins() {
  const card = $('#pins-card');
  const ready = !!(FX.desk && FX.desk.fs) && FX.perm === 'granted';
  card.hidden = !ready || !FX.pins.length;
  if (card.hidden) return;
  $('#pins-list').replaceChildren(...FX.pins.map((p) => h('li', { class: 'pin' },
    h('button', { class: 'pin-open', type: 'button', title: p.path,
      onclick: () => (p.kind === 'folder' ? openFolderFromPin(p) : openEntry(p.path, p.kind)) },
      h('span', { 'aria-hidden': 'true' }, KIND_ICON[p.kind] || '📦'), h('span', { class: 'pin-name' }, p.name)),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Unpin ' + p.name, onclick: () => togglePin(p) }, '✕'))));
}

function renderFiles() {
  renderGate();
  renderFolders();
  renderCrumbs();
  renderEntries();
  renderPins();
}

/* ---------- actions ---------- */
async function browse(root, path) {
  const ticket = ++FX.listing;
  FX.cwd = { root, path };
  FX.filter = '';
  $('#fb-filter').value = '';
  try {
    const entries = await FX.desk.fs.readdir(path);
    if (ticket !== FX.listing) return;
    FX.entries = entries.filter((e) => !e.name.startsWith('.') && (e.isFile || e.isDirectory))
      .map((e) => ({ name: e.name, path: joinPath(path, e.name), kind: kindOf(e.name, e.isDirectory) }))
      .sort((a, b) => (a.kind === 'folder') !== (b.kind === 'folder') ? (a.kind === 'folder' ? -1 : 1) : a.name.localeCompare(b.name, undefined, { numeric: true }));
  } catch (e) {
    if (ticket !== FX.listing) return;
    FX.entries = [];
    toast(fileErrorText(e));
  }
  renderFolders();
  renderCrumbs();
  renderEntries();
}
function openFolderFromPin(p) {
  const root = FX.folders.find((f) => p.path === f.path || p.path.startsWith(f.path.replace(/[\\/]+$/, '') + sepOf(f.path)));
  location.hash = 'files';
  browse(root ? root.path : p.path, p.path);
}

async function addFolder(path, kind) {
  path = cleanPath(path);
  if (!path) return;
  if (FX.folders.some((f) => f.path === path)) { toast('That folder is already in the list'); return; }
  try {
    const st = await FX.desk.fs.stat(path);
    if (!st.isDirectory) { toast('That\u2019s a file, not a folder'); return; }
  } catch (e) { toast(fileErrorText(e)); return; }
  const f = { id: uid(), path, label: baseName(path), kind: ['music', 'video', 'docs', 'any'].includes(kind) ? kind : 'any' };
  FX.folders.push(f);
  writeList(FOLDERS_KEY, FX.folders);
  toast(`Added ${f.label}`);
  $('#folder-path').value = '';
  renderQuick();
  browse(f.path, f.path);
  if (f.kind === 'music') rescanMusicFolders(true);
}
function removeFolder(f) {
  FX.folders = FX.folders.filter((x) => x !== f);
  writeList(FOLDERS_KEY, FX.folders);
  if (FX.cwd && FX.cwd.root === f.path) { FX.cwd = null; FX.entries = []; }
  toast('Removed from the list. Your files weren\u2019t touched.');
  renderFiles();
  renderQuick();
  if (f.kind === 'music') rescanMusicFolders(false);
}
function togglePin(e) {
  const i = FX.pins.findIndex((p) => p.path === e.path);
  if (i >= 0) FX.pins.splice(i, 1);
  else FX.pins.push({ path: e.path, name: e.name, kind: e.kind });
  writeList(PINS_KEY, FX.pins);
  toast(i >= 0 ? 'Unpinned' : 'Pinned to Today');
  renderEntries();
  renderPins();
}

async function renderQuick() {
  const box = $('#folder-quick');
  const mac = FX.platform === 'darwin';
  const picks = [['Music', 'music'], [mac ? 'Movies' : 'Videos', 'video'], ['Documents', 'docs'], ['Downloads', 'any'], ['Desktop', 'any'], ['Pictures', 'any']];
  const chips = [];
  for (const [name, kind] of picks) {
    const path = '~/' + name;
    if (FX.folders.some((f) => f.path === path)) continue;
    let ok = false;
    try { ok = await FX.desk.fs.exists(path); } catch { ok = false; }
    if (ok) chips.push(h('button', { type: 'button', onclick: () => addFolder(path, kind) }, '＋ ' + name));
  }
  box.replaceChildren(...chips);
  if (!chips.length) box.append(h('span', { class: 'muted small' }, 'Type a folder path above.'));
}

async function refreshPermission() {
  try { FX.perm = await FX.desk.permissions.state('full-access'); } catch { FX.perm = 'unavailable'; }
  renderFiles();
  if (FX.perm === 'granted') onGranted();
}
let grantedOnce = false;
async function onGranted() {
  if (grantedOnce) return;
  grantedOnce = true;
  renderQuick();
  renderPins();
  rescanMusicFolders(false);
}

/* ---------- the installed app's window ---------- */
async function drawAppIcon() {
  const img = new Image();
  img.src = 'img/liquid-bg.jpg';
  await img.decode().catch(() => {});
  try { await document.fonts.load('600 92px "Outfit"'); } catch { /* fallback font */ }
  const draw = (withPhoto) => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.beginPath();
    g.roundRect(8, 8, 240, 240, 56);
    g.clip();
    if (withPhoto && img.naturalWidth) g.drawImage(img, 560, 260, 720, 720, 0, 0, 256, 256);
    else { const gr = g.createLinearGradient(0, 0, 256, 256); gr.addColorStop(0, '#f7a1cb'); gr.addColorStop(0.5, '#8d79e0'); gr.addColorStop(1, '#1b1f6b'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
    g.fillStyle = 'rgba(13, 16, 64, .78)';
    g.beginPath();
    g.arc(128, 128, 78, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = '600 92px "Outfit", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SB', 128, 136);
    return c.toDataURL('image/png');
  };
  try { const png = draw(true); if (png.length < 250000) return png; } catch { /* photo not drawable here */ }
  return draw(false);
}
async function setupWindow() {
  const d = FX.desk;
  drawAppIcon().then((png) => d.app.dock.setIcon(png)).catch(() => {});
  d.window.setOptions({ width: 1400, height: 900, minWidth: 900, minHeight: 620, backgroundColor: '#0d1040' }).catch(() => {});
}
async function setupNotify() {
  const d = FX.desk;
  const n = {
    state: 'unavailable',
    show: (text) => d.notification.show({ body: String(text).slice(0, 300) }).catch(() => {}),
    request: async () => {
      try { n.state = (await d.permissions.request(['notifications'])).notifications; }
      catch { /* stays as it was */ }
      return n.state;
    },
  };
  try { n.state = await d.permissions.state('notifications'); } catch { n.state = 'unavailable'; }
  window.deskNotify = n;
  if (typeof renderReminders === 'function') renderReminders();
}

/* ---------- start ---------- */
function bindFiles() {
  $('#folder-form').addEventListener('submit', (e) => { e.preventDefault(); addFolder($('#folder-path').value, $('#folder-kind').value); });
  $('#fb-filter').addEventListener('input', (e) => { FX.filter = e.target.value; renderEntries(); });
  $('#fb-kinds').replaceChildren(...KINDS.map(([k, label]) => h('button', { type: 'button', 'data-kind': k, onclick: () => { FX.kind = k; renderEntries(); } }, label)));
  $('#video-close').addEventListener('click', () => $('#video-dialog').close());
  $('#video-dialog').addEventListener('close', closeVideo);
  $('#files-install').addEventListener('click', async () => {
    const inst = FX.desk && FX.desk.install;
    if (!inst) return;
    if (FX.installState !== 'installed' && FX.installState !== 'available') return;
    try {
      if (FX.installState === 'installed' && inst.open) { await inst.open(); return; }
      const r = await inst.request();
      if (r === 'installed') {
        FX.installState = await inst.state().catch(() => 'installed');
        toast('Installing… Open "Chadwick Core 2 OS" from your apps when it\u2019s ready.');
        renderGate();
      } else if (r === 'failed' || r === 'unavailable') toast('Installing isn\u2019t possible here. Use "Install as app" in the Claude desktop app.');
    } catch { toast('Installing isn\u2019t possible here. Use "Install as app" in the Claude desktop app.'); }
  });
  $('#files-recheck').addEventListener('click', async () => {
    if (FX.desk && FX.desk.fs) return refreshPermission();
    if (!FX.desk) { try { FX.desk = await window.claude.use('desktop'); } catch { FX.desk = null; } if (FX.desk && FX.desk.fs) { location.reload(); return; } }
    try { FX.installState = FX.desk && FX.desk.install ? await FX.desk.install.state() : 'unavailable'; } catch { FX.installState = 'unavailable'; }
    renderGate();
    toast(FX.installState === 'available' ? 'You can install it now' : 'Still not available in this window');
  });
  $('#files-grant').addEventListener('click', async () => {
    const d = FX.desk;
    try {
      if (FX.perm === 'denied') await d.permissions.manage();
      else if (FX.perm === 'prompt') await d.permissions.request(['full-access']);
    } catch { /* state below says what happened */ }
    refreshPermission();
  });
}

async function initFiles() {
  bindFiles();
  renderFiles();
  if (!IN_CLAUDE) return; // the plain web version has no folder access
  let desk = null;
  try { desk = await window.claude.use('desktop'); } catch { desk = null; }
  FX.desk = desk;
  FX.deskChecked = true;
  if (!desk) { renderGate(); return; }
  if (desk.fs) {
    setupWindow();
    setupNotify();
    try { FX.platform = await desk.os.platform(); } catch { FX.platform = ''; }
    await refreshPermission();
    // A permission can change (or finish loading) while the app is open: check again when it gets focus.
    window.addEventListener('focus', () => { if (FX.perm !== 'granted') refreshPermission(); });
    return;
  }
  try { FX.installState = desk.install ? await desk.install.state() : 'unavailable'; } catch { FX.installState = 'unavailable'; }
  renderGate();
}
initFiles();
