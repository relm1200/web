/* Phone layout (screens up to 760px wide; the CSS does the layout, this wires it up).
   - The bottom bar keeps Today, Calendar, Brain and Entertainment; "More" opens a sheet with every other
     page plus Sync, Theme, Export and Import.
   - <html data-view> names the current page so the CSS can show the capture box only where it helps.
   - The app bar's Ask button opens the chat panel (the floating chat button is hidden on phones).
   Uses app.js globals: $, $$, h, VIEWS. */

const M_PRIMARY = ['today', 'calendar', 'brain', 'entertainment'];
const mNavOf = (v) => (typeof ENT_GROUP !== 'undefined' && ENT_GROUP.includes(v) ? 'entertainment' : v);

function mCurrentView() { const n = location.hash.slice(1); return VIEWS.includes(n) ? n : 'today'; }

function mSync() {
  const v = mCurrentView();
  document.documentElement.dataset.view = v;
  const more = $('#nav-more'); if (!more) return;
  more.classList.toggle('active', !M_PRIMARY.includes(mNavOf(v)));
  // A dot on More when a page inside it has something waiting (e.g. projects due)
  const waiting = $$('.nav a[data-view]').some((a) => !M_PRIMARY.includes(a.dataset.view) && (a.querySelector('.badge')?.textContent || '').trim());
  more.classList.toggle('has-dot', waiting);
}

function mBuildPages() {
  const v = mCurrentView();
  $('#m-pages').replaceChildren(...$$('.nav a[data-view]')
    .filter((a) => !M_PRIMARY.includes(a.dataset.view) && !a.hidden)
    .map((a) => {
      const badge = (a.querySelector('.badge')?.textContent || '').trim();
      return h('a', { href: a.getAttribute('href'), class: 'm-page' + (a.dataset.view === v ? ' active' : ''), 'aria-current': a.dataset.view === v ? 'page' : null, onclick: () => mSheet(false) },
        a.querySelector('.ico').cloneNode(true),
        h('span', { class: 'm-page-name' }, a.querySelector('.lbl').textContent),
        badge ? h('span', { class: 'badge' }, badge) : null);
    }));
}

function mSheet(open) {
  const sheet = $('#m-sheet'), btn = $('#nav-more');
  if (open) mBuildPages();
  sheet.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  document.documentElement.classList.toggle('m-sheet-open', open);
  if (open) ($('#m-pages .m-page.active') || $('#m-pages .m-page'))?.focus();
  else if (document.activeElement && sheet.contains(document.activeElement)) btn.focus();
}

function initMobile() {
  if (!$('#nav-more')) return;
  $('#nav-more').addEventListener('click', (e) => { e.preventDefault(); mSheet($('#m-sheet').hidden); });
  $('#m-sheet').addEventListener('click', (e) => { if (e.target.id === 'm-sheet') mSheet(false); }); // tap outside the panel
  $$('[data-m-proxy]').forEach((b) => b.addEventListener('click', () => { mSheet(false); $('#' + b.dataset.mProxy).click(); }));
  $('#m-ask').addEventListener('click', () => { if (typeof toggleChat === 'function') toggleChat(true); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#m-sheet').hidden) mSheet(false); });
  window.addEventListener('hashchange', () => { mSheet(false); mSync(); });
  // Keep the More dot current as badges change
  new MutationObserver(mSync).observe($('.nav'), { subtree: true, childList: true, characterData: true });
  // Leaving phone width (rotating a tablet, resizing) closes the sheet
  matchMedia('(max-width: 760px)').addEventListener('change', (e) => { if (!e.matches) mSheet(false); });
  // The keyboard-shortcut hint means nothing on a phone
  const cap = $('#capture-input'), full = cap.placeholder;
  const phone = matchMedia('(max-width: 760px)');
  const setHint = () => { cap.placeholder = phone.matches ? 'Capture a note or task\u2026' : full; };
  phone.addEventListener('change', setHint); setHint();
  mSync();
}
initMobile();
