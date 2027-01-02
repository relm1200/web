// Browser smoke test for the dashboard.
// Run: NODE_PATH=$(npm root -g) node dashboard/tests/smoke.mjs   (needs Playwright + Chromium)
// Opens the page from disk, exercises every section and fails on any page error.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const pageUrl = pathToFileURL(path.join(here, '..', 'index.html')).href;
const shots = process.env.SHOTS_DIR;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/youtube|spotify|wikimedia|ERR_/i.test(m.text())) errors.push(m.text()); });
page.on('dialog', (d) => d.accept());

// Mock Wikipedia so the test runs offline and deterministically.
await page.route('https://en.wikipedia.org/w/api.php**', (r) => r.fulfill({
  contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
  body: JSON.stringify({ query: { search: [{ title: 'Kubernetes' }, { title: 'Docker (software)' }] } }),
}));
await page.route('https://en.wikipedia.org/api/rest_v1/**', (r) => r.fulfill({
  contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
  body: JSON.stringify({ title: 'Kubernetes', description: 'Container orchestration system', extract: 'Kubernetes is an open-source container orchestration system.', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Kubernetes' } } }),
}));
await ctx.route(/stackoverflow\.com/, (r) => r.fulfill({ body: 'ok', contentType: 'text/html' }));
await page.route(/youtube-nocookie|spotify/, (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));

await page.goto(pageUrl);
const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };

// First run shows the welcome note and starter tasks
assert.match(await page.textContent('#inbox-list'), /Welcome/);
assert.equal(await page.locator('#task-list li:not(.empty):not(.leaving)').count(), 2);

// Quick capture (note), including HTML that must render as text
const xss = '<img src=x onerror="window.__pwned=1">idea';
await page.fill('#capture-input', xss);
await page.press('#capture-input', 'Enter');
assert.ok((await page.textContent('#inbox-list')).includes(xss));
assert.equal(await page.evaluate(() => window.__pwned), undefined);

// Quick capture (task) + task form
await page.selectOption('#capture-kind', 'task');
await page.fill('#capture-input', 'Call the dentist');
await page.press('#capture-input', 'Enter');
await page.fill('#task-text', 'Ship dashboard');
await page.selectOption('#task-priority', 'high');
await page.click('#task-form button');
assert.equal(await page.locator('#task-list li:not(.empty):not(.leaving)').count(), 4);
await page.locator('#task-list li', { hasText: 'Ship dashboard' }).locator('input[type=checkbox]').click();
assert.equal(await page.locator('#task-list li:not(.empty):not(.leaving)').count(), 3);

// Add bar in Auto mode reads dates and times (app.js parseQuick)
{
  const now = new Date(2026, 11, 23, 13, 31); // a Wednesday afternoon
  const pq = (s) => page.evaluate(([s, t]) => parseQuick(s, new Date(t)), [s, now.getTime()]);
  assert.deepEqual(await pq('dentist Tue 4pm'), { kind: 'event', date: '2026-12-29', time: '16:00', label: 'Dentist' });
  assert.deepEqual(await pq('standup 9am'), { kind: 'event', date: '2026-12-24', time: '09:00', label: 'Standup' }, 'a time already past means tomorrow');
  assert.deepEqual(await pq('call mom at 4'), { kind: 'event', date: '2026-12-23', time: '16:00', label: 'Call mom' });
  assert.deepEqual(await pq('pay rent dec 28'), { kind: 'task', due: '2026-12-28', time: '', label: 'Pay rent' });
  assert.deepEqual(await pq('haircut 1/5 at 2pm'), { kind: 'event', date: '2027-01-05', time: '14:00', label: 'Haircut' });
  assert.equal((await pq('todo buy milk')).kind, 'task');
  assert.equal((await pq('sat down with the team')).kind, 'note', 'short day names in ordinary words stay notes');
  assert.equal((await pq('wake 13pm')).kind, 'note', 'impossible times are not read');
  await page.selectOption('#capture-kind', 'auto');
  await page.fill('#capture-input', 'Coffee with Sam tomorrow 10:15am');
  assert.match(await page.textContent('#capture-hint'), /Event · Tomorrow · 10:15/);
  await page.press('#capture-input', 'Enter');
  assert.equal(await page.inputValue('#capture-input'), '');
  const vet = await page.evaluate(() => state.schedule.find((b) => b.label === 'Coffee with Sam'));
  assert.ok(vet && vet.time === '10:15' && vet.date === await page.evaluate(() => dateKey(addDays(new Date(), 1))), 'event added for tomorrow');
  // Appointment words make an appointment instead: a task with two reminders and, for medical ones, a prep list
  await page.fill('#capture-input', 'Dentist tomorrow 3:30pm');
  assert.match(await page.textContent('#capture-hint'), /Appointment · Tomorrow · 3:30/);
  await page.press('#capture-input', 'Enter');
  const den = await page.evaluate(() => state.tasks.find((t) => t.text === 'Dentist'));
  assert.ok(den && den.appt && den.appt.type === 'medical' && den.time === '15:30', 'dentist becomes a medical appointment');
  assert.equal(den.remind, 60, 'first reminder an hour before');
  assert.equal(den.appt.remind2, 1440, 'second reminder a day before');
  assert.equal(den.appt.prep.length, 3, 'medical appointments start with a prep list');
  assert.equal((await page.evaluate(() => apptKind('Oil change'))), 'routine', 'oil change is a routine appointment');
}
// Greeting name
await page.click('#name-btn');
await page.fill('.name-input', 'Keith');
await page.press('.name-input', 'Enter');
assert.match(await page.textContent('.greet h1'), /^Good (Morning|Afternoon|Evening) Keith$/);
assert.equal(await page.evaluate(() => state.settings.name), 'Keith');
// The name survives a reload (normalize used to drop it), and an empty name falls back to the built-in one
assert.equal(await page.evaluate(() => normalize(JSON.parse(JSON.stringify(state))).settings.name), 'Keith', 'greeting name kept through normalize');
assert.equal(await page.evaluate(() => normalize({ settings: {} }).settings.name === GREET_NAME), true, 'built-in greeting name');
// Your day timeline: add a block from the strip, see it as a pill with what's next
await page.click('#dl-add');
assert.ok(await page.isVisible('#dl-form'));
await page.fill('#dl-time', '23:30');
await page.fill('#dl-label', 'Late call');
await page.press('#dl-label', 'Enter');
assert.ok(await page.isHidden('#dl-form'));
assert.equal(await page.locator('#dl-track .dl-item', { hasText: 'Late call' }).count(), 1);
assert.match(await page.textContent('#dl-summary'), /1 block/);
assert.match(await page.textContent('#dl-next'), /Next: Late call at/);
await page.locator('#dl-track').click({ position: { x: 30, y: 60 } });
assert.ok(/^\d\d:[0-5][05]$/.test(await page.inputValue('#dl-time')), 'clicking the strip picks a time');
await page.click('#dl-cancel');
await page.evaluate(() => { state.schedule = state.schedule.filter((b) => b.label !== 'Late call' && b.label !== 'Coffee with Sam'); state.tasks = state.tasks.filter((t) => t.text !== 'Dentist'); commit(); });

// Top 3 + schedule
await page.fill('.top3-text[data-i="0"]', 'Finish report');
await page.fill('#block-time', '00:01');
await page.fill('#block-label', 'Plan the day');
await page.click('#block-form button');
assert.equal(await page.locator('#block-list li.now').count(), 1);

// Motion and living details (motion.js): the sky, the Top 3 sunrise meter, bursts, Your week
assert.ok(['dawn', 'day', 'dusk', 'night'].includes(await page.getAttribute('#day-sky', 'data-phase')), 'the sky has a time-of-day phase');
assert.equal(await page.locator('#day-sky .sky-pin.now').count(), 1, 'the current block is pinned on the sky');
assert.match(await page.textContent('#day-sky .sky-phase'), /·/, 'the sky shows its phase and the time');
await page.locator('.top3-check[data-i="0"]').check();
assert.ok(await page.locator('.burst').count() >= 1, 'checking something off sets off a burst');
assert.equal(await page.textContent('#top3-count'), '1 of 1 done');
assert.ok(await page.locator('.top3-meter.complete').count(), 'the sun is fully up when every set priority is done');
assert.equal(await page.locator('#week-grid .wk-cell').count(), 21, 'Your week: 3 rows of 7 days');
await page.waitForTimeout(900); // the totals count up
assert.ok(+(await page.textContent('#wk-n-tasks')) >= 1, 'the task done above counts toward the week');
assert.equal(await page.textContent('#wk-n-top3'), '1');
assert.equal(await page.locator('#week-grid .wk-cell.wk-top3.today.full').count(), 1, "today's Top 3 bar is full");
assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('secondbrain.weeklog'))[dateKey()].top3 === 1), 'Top 3 progress is logged on this device');
assert.equal(await page.locator('.ambient span').count(), 18, 'drifting motes on the default theme');
await page.locator('.top3-check[data-i="0"]').uncheck();
assert.equal(await page.textContent('#top3-count'), '0 of 1 done');

// Chat (chat.js): outside Claude it talks to Gemini with a key kept on this device, and its tools change the data
await page.click('#chat-fab');
assert.ok(await page.isVisible('#chat-panel'));
assert.ok(await page.locator('#chat-input').isDisabled(), 'no key yet: the chat waits for one');
let geminiCalls = 0, geminiLast;
await page.route('https://generativelanguage.googleapis.com/**', (route) => {
  geminiCalls++; geminiLast = { key: route.request().headers()['x-goog-api-key'], body: JSON.parse(route.request().postData()) };
  const parts = geminiCalls === 1 ? [{ functionCall: { name: 'add_task', args: { text: 'Chat-made task', priority: 'high' } } }] : [{ text: 'Added it.' }];
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { role: 'model', parts } }] }) });
});
await page.click('#chat-settings-btn');
await page.fill('#gemini-key', 'test-key');
await page.click('#chat-settings button[type=submit]');
await page.fill('#chat-input', 'add a task');
await page.press('#chat-input', 'Enter');
await page.waitForSelector('#chat-log .chat-msg.assistant:not(.pending)');
assert.equal(geminiCalls, 2, 'one round for the tool, one for the answer');
assert.equal(geminiLast.key, 'test-key');
assert.ok(geminiLast.body.contents.at(-1).parts[0].functionResponse, 'the tool result goes back to Gemini');
assert.ok(await page.evaluate(() => state.tasks.some((t) => t.text === 'Chat-made task' && t.priority === 'high' && !t.done)), 'the chat added the task');
assert.match(await page.textContent('#chat-log'), /Added task: Chat-made task/);
assert.ok(!JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem('secondbrain.v1') || '{}'))).includes('test-key'), 'the key is not in the synced data');
await page.click('.chat-tabs [data-tab=nb]');
await page.fill('#nb-title', 'Research notebook');
await page.fill('#nb-url', 'https://notebooklm.google.com/notebook/abc');
await page.click('.nb-form button');
assert.equal(await page.locator('#nb-list a[href="https://notebooklm.google.com/notebook/abc"]').count(), 1);
assert.ok(await page.evaluate(() => state.resources.some((r) => r.category === 'notebook')), 'notebooks are Research links, so they sync');
await page.keyboard.press('Escape');
assert.ok(await page.isHidden('#chat-panel'));
await page.unroute('https://generativelanguage.googleapis.com/**');

// Today hub has an IT Lab tile with a link count
await page.goto(pageUrl + '#today');
assert.match(await page.textContent('#tile-itlab'), /\d+ links/);
// Today tiles share the width evenly and stay balanced as tiles are added (app.js balanceHub)
{
  const rowsOf = () => page.evaluate(() => { const m = new Map(); for (const t of document.querySelectorAll('.hub .tile')) { const y = t.offsetTop; m.set(y, (m.get(y) || 0) + 1); } return [...m.values()]; }); // layout rows, unaffected by the rise-in animation
  const widths = await page.$$eval('.hub .tile', (ts) => ts.map((t) => Math.round(t.getBoundingClientRect().width)));
  assert.equal(new Set(widths).size, 1, 'tiles are equal width');
  assert.deepEqual(await rowsOf(), [7], 'seven tiles in one row');
  assert.ok(await page.$eval('.hub .tile', (t) => t.getBoundingClientRect().height <= 140), 'tiles are compact');
  const hubW = await page.$eval('.hub', (h) => h.clientWidth);
  const used = await page.evaluate(() => { const ts = [...document.querySelectorAll('.hub .tile')]; return ts.at(-1).getBoundingClientRect().right - ts[0].getBoundingClientRect().left; });
  assert.ok(used >= hubW - 2, 'tiles fill the full width');
  await page.evaluate(() => { const hub = document.querySelector('.hub'); for (let i = 0; i < 16; i++) { const c = hub.children[0].cloneNode(true); c.classList.add('test-extra'); c.removeAttribute('id'); c.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id')); hub.appendChild(c); } });
  await page.waitForTimeout(100);
  const rows = await rowsOf();
  assert.ok(rows.length > 1 && Math.max(...rows) - Math.min(...rows) <= 1, 'added tiles wrap into balanced rows: ' + rows);
  await page.evaluate(() => document.querySelectorAll('.hub .test-extra').forEach((t) => t.remove()));
}
// IT Lab (itlab.js): built-in library in 8 groups, pins, your own links, filter, copyable commands
await page.goto(pageUrl + '#itlab');
await page.waitForTimeout(300);
assert.ok(await page.isVisible('#view-itlab'));
assert.equal(await page.locator('#itlab-groups .it-group').count(), 8, 'eight link groups');
assert.ok(await page.locator('#itlab-groups .it-link a[href="https://www.udemy.com/courses/it-and-software/"]').count() === 1, 'Udemy IT courses are in the library');
assert.ok(await page.evaluate(() => [...document.querySelectorAll('#itlab-groups .it-link a')].every((a) => a.href.startsWith('https://') && a.target === '_blank' && a.rel.includes('noopener'))), 'every link is https and opens safely in a new tab');
const aiShort = await page.locator('.it-ai .it-link').count();
await page.click('.it-ai .it-more');
assert.ok(await page.locator('.it-ai .it-link').count() > aiShort, '"Show all" reveals the rest of a group');
await page.click('.it-ai .it-more');
assert.equal(await page.locator('.it-ai .it-link').count(), aiShort, '"Show fewer" collapses it again');
await page.locator('.it-windows .it-pin').first().click();
assert.equal(await page.locator('#itlab-pinned .it-pinned-chip').count(), 1, 'pinning a built-in link adds it to the top row');
await page.click('#itlab-add-btn');
await page.fill('#itlab-title', 'My lab notes');
await page.fill('#itlab-url', 'lab.example.com');
await page.selectOption('#itlab-group', 'linux');
await page.check('#itlab-pinit');
await page.click('#itlab-form button[type=submit]');
assert.ok(await page.isHidden('#itlab-form'), 'the add form closes after saving');
assert.equal(await page.locator('.it-linux .it-link.mine a[href="https://lab.example.com/"]').count(), 1, 'your link lands in its group');
assert.equal(await page.locator('#itlab-pinned .it-pinned-chip').count(), 2);
assert.ok(await page.evaluate(() => { const r = normalize({ resources: state.resources }).resources.find((x) => x.title === 'My lab notes'); return r && r.group === 'linux' && r.pinned === true && r.category === 'it'; }), 'group and pin survive a reload and sync');
await page.locator('.it-windows .it-pin.on').click();
assert.ok(await page.evaluate(() => !state.resources.some((r) => r.fromLibrary)), 'unpinning a built-in removes its saved copy');
await page.fill('#itlab-q', 'dns');
await page.waitForTimeout(250);
assert.ok(await page.locator('#itlab-cmds .it-cmd code', { hasText: 'ipconfig /flushdns' }).count() === 1, 'the filter searches commands in every set');
assert.ok(await page.locator('#itlab-groups .it-group').count() >= 1 && await page.locator('#itlab-groups .it-group').count() < 8, 'the filter narrows the groups');
await page.fill('#itlab-q', 'wifi');
await page.waitForTimeout(250);
assert.ok(await page.locator('#itlab-cmds code', { hasText: 'netsh wlan show interfaces' }).count() === 1, '"wifi" finds the Wi-Fi commands');
await page.fill('#itlab-q', '');
await page.waitForTimeout(250);
assert.equal(await page.locator('#itlab-cmd-tabs button').count(), 5, 'five command tabs');
await page.click('#itlab-cmd-tabs button:has-text("PowerShell")');
assert.ok(await page.locator('#itlab-cmds code', { hasText: 'Get-MpComputerStatus' }).count() === 1, 'PowerShell tab');
assert.ok(await page.locator('#itlab-cmds code', { hasText: 'Get-ChildItem $HOME\\Downloads' }).count() === 1, 'backslashes survive');
await page.click('#itlab-cmd-tabs button:has-text("Drives & hardware")');
assert.ok(await page.locator('#itlab-cmds code', { hasText: 'mdsched' }).count() === 1);
await page.click('#itlab-cmd-tabs button:has-text("Linux")');
assert.ok(await page.locator('#itlab-cmds code', { hasText: 'journalctl -p err -b' }).count() === 1);
await page.evaluate(() => { state.resources = state.resources.filter((r) => r.title !== 'My lab notes'); commit(); });
await page.goto(pageUrl + '#today');
await page.evaluate(() => { state.tasks = state.tasks.filter((t) => t.text !== 'Chat-made task'); state.resources = state.resources.filter((r) => r.category !== 'notebook'); commit(); localStorage.removeItem('secondbrain.geminiKey'); });

// Timer runs
await page.fill('#set-work', '1');
await page.dispatchEvent('#set-work', 'change');
assert.equal(await page.textContent('#timer-display'), '01:00');
await page.click('#timer-start');
await page.waitForTimeout(1300);
assert.notEqual(await page.textContent('#timer-display'), '01:00');
await page.click('#timer-start'); // pause
await shot('today');

// Calendar: add a task on a chosen day, drag it to another day, schedule an unscheduled task, add an event
await page.goto(pageUrl + '#calendar');
const cal = await page.evaluate(() => {
  const k = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  // two days inside the current month so both are visible
  const a = new Date(now.getFullYear(), now.getMonth(), 10);
  const b = new Date(now.getFullYear(), now.getMonth(), 12);
  return { a: k(a), b: k(b) };
});
await page.click(`.cal-day[data-date="${cal.a}"]`);
await page.fill('#cal-task-text', 'Dentist appointment');
await page.click('#cal-task-form button');
assert.equal(await page.locator(`.cal-day[data-date="${cal.a}"] .cal-item`, { hasText: 'Dentist' }).count(), 1);
await page.dragAndDrop(`.cal-day[data-date="${cal.a}"] .cal-item:has-text("Dentist")`, `.cal-day[data-date="${cal.b}"]`);
assert.equal(await page.locator(`.cal-day[data-date="${cal.b}"] .cal-item`, { hasText: 'Dentist' }).count(), 1);
assert.equal(await page.locator(`.cal-day[data-date="${cal.a}"] .cal-item`, { hasText: 'Dentist' }).count(), 0);
await page.locator('#cal-unscheduled li', { hasText: 'Call the dentist' }).locator('button[aria-label="Schedule on selected day"]').click();
assert.equal(await page.locator(`.cal-day[data-date="${cal.a}"] .cal-item`, { hasText: 'Call the dentist' }).count(), 1);
await page.fill('#cal-block-time', '14:30');
await page.fill('#cal-block-label', 'Team sync');
await page.click('#cal-block-form button');
assert.equal(await page.locator(`.cal-day[data-date="${cal.a}"] .cal-item.block`).count(), 1);
await page.click('#cal-next');
await page.click('#cal-prev');
assert.equal(await page.locator(`.cal-day[data-date="${cal.b}"] .cal-item`, { hasText: 'Dentist' }).count(), 1);
await shot('calendar');

// Brain: edit note, search, filter
await page.goto(pageUrl + '#brain');
await page.click('#new-note');
await page.fill('#note-title', 'Homelab project');
await page.selectOption('#note-type', 'project');
await page.fill('#note-tags', 'it, networking');
await page.fill('#note-body', 'Set up VLANs and Pi-hole');
await page.click('#note-form button[type=submit]');
await page.fill('#note-search', 'vlan');
assert.equal(await page.locator('#note-grid .note').count(), 1);
await page.fill('#note-search', '');
await shot('brain');

// Entertainment
await page.goto(pageUrl + '#entertainment');
await page.fill('#watch-title', 'Elden Ring');
await page.selectOption('#watch-kind', 'game');
await page.click('#watch-form button');
await page.locator('#watch-list .stars button').nth(4).click();
assert.equal(await page.locator('#watch-list .stars button.on').count(), 5);

// Music: Spotify link becomes a safe embed; javascript: links are rejected
await page.goto(pageUrl + '#music');
await page.fill('#music-title', 'Lo-fi focus');
await page.fill('#music-url', 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn');
await page.fill('#music-mood', 'focus');
await page.click('#music-form button');
await page.fill('#music-title', 'Bad link');
await page.fill('#music-url', 'javascript:alert(1)');
await page.click('#music-form button');
assert.equal(await page.locator('#music-list li:not(.empty)').count(), 1);
await page.click('#music-list button[aria-label="Play here"]');
assert.equal(await page.getAttribute('#player iframe', 'src'), 'https://open.spotify.com/embed/playlist/37i9dQZF1DWWQRwui0ExPn');
await shot('music');

// YouTube channels + watch later
await page.goto(pageUrl + '#youtube');
await page.fill('#channel-name', 'Veritasium');
await page.fill('#channel-url', '@veritasium');
await page.fill('#channel-cat', 'Science');
await page.click('#channel-form button');
assert.equal(await page.getAttribute('#channel-grid a', 'href'), 'https://www.youtube.com/@veritasium');
await page.fill('#video-url', 'https://youtu.be/dQw4w9WgXcQ');
await page.click('#video-form button');
await page.click('#video-list button[aria-label="Play here"]');
assert.match(await page.getAttribute('#player iframe', 'src'), /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
await page.click('#player-close');
// Armored Core VI hub, Gaming and Topics: search links, plus your own saved topics
assert.equal(await page.getAttribute('#ac6-groups a.yt-chip >> text=Balteus boss', 'href'), 'https://www.youtube.com/results?search_query=Armored%20Core%206%20Balteus%20boss');
assert.ok(await page.locator('#gaming-groups a.yt-chip').count() >= 20);
assert.equal(await page.locator('#topic-grid .topic').count(), 0);
await page.click('#topic-suggest button.suggest >> text=Tech & IT');
assert.equal(await page.locator('#topic-grid .topic').count(), 1);
assert.equal(await page.locator('#topic-suggest button.suggest >> text=Tech & IT').count(), 0);
await page.fill('#topic-name', 'Cooking');
await page.fill('#topic-terms', 'quick dinners, meal prep,  ');
await page.click('#topic-form button');
assert.equal(await page.locator('#topic-grid .topic').count(), 2);
assert.equal(await page.locator('#topic-grid .topic >> nth=1').locator('a.yt-chip').count(), 2);
await page.reload();
assert.equal(await page.locator('#topic-grid .topic').count(), 2);
await page.click('#topic-grid button[aria-label="Remove topic Cooking"]');
assert.equal(await page.locator('#topic-grid .topic').count(), 1);
await shot('youtube');

// Research: Wikipedia preview, save to Brain, saved resources, source buttons
await page.goto(pageUrl + '#research');
assert.ok(await page.locator('#source-groups a.source-link', { hasText: 'Stack Overflow' }).count());
assert.ok(await page.locator('#source-groups a.source-link', { hasText: 'Metacritic' }).count());
await page.fill('#research-q', 'kubernetes');
await page.press('#research-q', 'Enter');
await page.waitForSelector('.wiki-main h4');
assert.equal(await page.textContent('.wiki-main h4'), 'Kubernetes');
await page.click('text=Save to Brain');
await page.fill('#resource-title', 'OWASP Cheat Sheets');
await page.fill('#resource-url', 'cheatsheetseries.owasp.org');
await page.selectOption('#resource-cat', 'it');
await page.click('#resource-form button');
assert.equal(await page.getAttribute('#resource-list a', 'href'), 'https://cheatsheetseries.owasp.org/');
const [popup] = await Promise.all([ctx.waitForEvent('page'), page.click('#source-groups a.source-link:has-text("Stack Overflow")')]);
await popup.waitForLoadState();
assert.equal(popup.url(), 'https://stackoverflow.com/search?q=kubernetes');
await popup.close();
await shot('research');

// Persistence after reload
await page.reload();
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('secondbrain.v1')));
assert.equal(saved.resources.length, 1);
assert.ok(saved.notes.some((n) => n.title === 'Kubernetes' && n.type === 'resource'));
assert.equal(saved.top3.items[0], 'Finish report');

// Mobile layout renders
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(pageUrl + '#today');
await shot('mobile');


// ---------------- Reminders (fake clock + fake desktop notifications) ----------------
{
  const rctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await rctx.addInitScript(() => {
    window.__notes = [];
    window.Notification = class { constructor(title, opts) { window.__notes.push({ title, body: opts && opts.body }); } close() {} };
    window.Notification.permission = 'granted';
    window.Notification.requestPermission = async () => 'granted';
  });
  const rp = await rctx.newPage();
  rp.on('pageerror', (e) => errors.push('reminders: ' + e.message));
  rp.on('dialog', (d) => d.accept());
  await rp.clock.install({ time: new Date(2026, 11, 21, 8, 0, 0) });

  // Pre-existing data: one reminder missed 20 min ago while the dashboard was closed (should alert),
  // one from two days ago (too old: should stay quiet).
  await rp.goto(pageUrl);
  await rp.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('secondbrain.v1'));
    const base = { priority: 'normal', done: false, doneAt: 0, createdAt: 1, snooze: 0, reminded: '', alert: false };
    s.tasks.push({ ...base, id: 'missed', text: 'Morning standup notes', due: '2026-12-21', time: '07:40', remind: 0 });
    s.tasks.push({ ...base, id: 'stale', text: 'Old thing', due: '2026-12-19', time: '09:00', remind: 0 });
    localStorage.setItem('secondbrain.v1', JSON.stringify(s));
  });
  await rp.reload();
  await rp.waitForSelector('.alert-card');
  assert.equal(await rp.locator('.alert-card').count(), 1);
  assert.match(await rp.textContent('.alert-card'), /Morning standup notes/);
  assert.match(await rp.title(), /^\(1\) Reminder/);
  await rp.click('.alert-card button[aria-label="Dismiss reminder"]');
  assert.equal(await rp.locator('.alert-card').count(), 0);
  assert.equal(await rp.textContent('#notif-status'), 'Desktop alerts on');

  // New task: due today 08:30, remind 15 min before -> fires 08:15
  await rp.fill('#task-text', 'Submit timesheet');
  await rp.fill('#task-due', '2026-12-21');
  await rp.fill('#task-time', '08:30');
  await rp.selectOption('#task-remind', '15');
  await rp.click('#task-form button[type=submit]');
  assert.match(await rp.textContent('#reminder-list'), /Submit timesheet.*today at 8:15/);
  // A task whose reminder time already passed when created must not alert
  await rp.fill('#task-text', 'Already late');
  await rp.fill('#task-due', '2026-12-21');
  await rp.fill('#task-time', '07:00');
  await rp.click('#task-form button[type=submit]');

  await rp.clock.fastForward('14:00'); // 08:14
  assert.equal(await rp.locator('.alert-card').count(), 0);
  await rp.clock.fastForward('01:30'); // 08:15:30
  await rp.waitForSelector('.alert-card');
  assert.equal(await rp.locator('.alert-card').count(), 1);
  assert.match(await rp.textContent('.alert-card'), /Submit timesheet/);
  assert.match(await rp.textContent('.alert-card'), /Due today · 8:30/);
  const notes = await rp.evaluate(() => window.__notes);
  assert.ok(notes.some((n) => n.title.includes('Submit timesheet') && /today · 8:30/.test(n.body)), JSON.stringify(notes));
  if (shots) await rp.screenshot({ path: path.join(shots, 'reminder.png') });

  // Snooze 10 min -> gone, then back after 10 min
  await rp.click('.alert-card button:has-text("10 min")');
  assert.equal(await rp.locator('.alert-card').count(), 0);
  assert.equal(await rp.locator('#task-list li', { hasText: 'Submit timesheet' }).locator('.bell.snoozed').count(), 1);
  await rp.clock.fastForward('10:30');
  await rp.waitForSelector('.alert-card');
  await rp.click('.alert-card button:has-text("Done")');
  assert.equal(await rp.locator('.alert-card').count(), 0);
  assert.equal(await rp.locator('#task-list li:not(.leaving)', { hasText: 'Submit timesheet' }).count(), 0);

  // Edit dialog: add a time + reminder to an existing task
  await rp.locator('#task-list .task-open', { hasText: 'Pick my Top 3' }).click();
  await rp.fill('#te-time', '10:00');
  await rp.selectOption('#te-remind', '30');
  assert.match(await rp.textContent('#te-hint'), /reminded today at 9:30/);
  await rp.click('#task-edit-form button[type=submit]');
  assert.match(await rp.textContent('#task-list'), /Today · 10:00/);
  assert.match(await rp.textContent('#reminder-list'), /Pick my Top 3.*today at 9:30/);

  // Done tasks never re-alert after reload; old reminders stayed quiet
  await rp.reload();
  await rp.clock.fastForward('00:20');
  assert.equal(await rp.locator('.alert-card').count(), 0);
  const titles = (await rp.evaluate(() => window.__notes)).map((n) => n.title).join('|');
  assert.ok(!titles.includes('Old thing') && !titles.includes('Already late'), titles);
  await rctx.close();
}


// ---------------- Recurring tasks ----------------
{
  const qctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const qp = await qctx.newPage();
  qp.on('pageerror', (e) => errors.push('recurring: ' + e.message));
  qp.on('dialog', (d) => d.accept());
  await qp.clock.install({ time: new Date(2026, 11, 21, 9, 0, 0) }); // Monday 21 Dec 2026
  await qp.goto(pageUrl + '#today');

  // Date rules
  const rules = await qp.evaluate(() => ({
    weekdays: stepDate('2026-12-25', 'weekdays'),            // Fri -> Mon
    monthlyShort: stepDate('2027-01-31', 'monthly', 31),     // -> Feb 28
    monthlyBack: stepDate('2027-02-28', 'monthly', 31),      // -> back to the 31st
    yearlyLeap: stepDate('2028-02-29', 'yearly', 29),        // -> Feb 28 2029
    biweekly: stepDate('2026-12-21', 'biweekly'),
    catchUp: nextOccurrence({ due: '2026-12-15', repeat: 'daily' }), // overdue -> tomorrow, no backlog
    noDue: normalize({ tasks: [{ id: 'x', text: 'a', repeat: 'daily' }] }).tasks[0].repeat,
    bogus: normalize({ tasks: [{ id: 'x', text: 'a', due: '2026-12-21', repeat: 'hourly' }] }).tasks[0].repeat,
  }));
  assert.deepEqual(rules, {
    weekdays: '2026-12-28', monthlyShort: '2027-02-28', monthlyBack: '2027-03-31', yearlyLeap: '2029-02-28',
    biweekly: '2027-01-04', catchUp: '2026-12-22', noDue: '', bogus: '',
  });

  // Create a weekly task from the Today form; repeat without a date starts today
  await qp.fill('#task-text', 'Water plants');
  await qp.selectOption('#task-repeat', 'weekly');
  await qp.click('#task-form button[type=submit]');
  const row = qp.locator('#task-list li', { hasText: 'Water plants' });
  assert.equal(await row.locator('.repeat-badge').getAttribute('title'), 'Every Monday');
  const orig = await qp.evaluate(() => state.tasks.find((t) => t.text === 'Water plants'));
  assert.equal(orig.due, '2026-12-21');

  // Completing it creates the next one (and only one), with a series-derived id
  await row.locator('input[type=checkbox]').click();
  assert.match(await qp.textContent('#undo-msg'), /Next: Mon, Dec 28/);
  let series = await qp.evaluate((id) => state.tasks.filter((t) => t.id === id || t.seriesId === id), orig.id);
  assert.equal(series.length, 2);
  const next = series.find((t) => t.id !== orig.id);
  assert.deepEqual([next.id, next.due, next.done, next.repeat, next.spawnedFrom], [orig.id + '@2026-12-28', '2026-12-28', false, 'weekly', orig.id]);
  // Completing it twice (e.g. from an alert and the list) doesn't duplicate
  await qp.evaluate((id) => { const t = state.tasks.find((x) => x.id === id); setTaskDone(t, true); }, orig.id);
  assert.equal(await qp.evaluate((id) => state.tasks.filter((t) => t.seriesId === id).length, orig.id), 1);
  // Un-checking removes the copy it created
  await qp.evaluate((id) => completeTask(state.tasks.find((x) => x.id === id), false), orig.id);
  assert.equal(await qp.evaluate((id) => state.tasks.filter((t) => t.seriesId === id).length, orig.id), 0);

  // Skip this one: moves the date, doesn't complete it
  await qp.locator('#task-list .task-open', { hasText: 'Water plants' }).click();
  assert.ok(await qp.locator('#te-skip').isVisible());
  assert.match(await qp.textContent('#te-hint'), /Repeats: Every Monday/);
  await qp.click('#te-skip');
  const skipped = await qp.evaluate((id) => state.tasks.find((t) => t.id === id), orig.id);
  assert.deepEqual([skipped.due, skipped.done], ['2026-12-28', false]);

  // Edit dialog: switch to monthly; a non-repeating task hides Skip
  await qp.click('button[data-filter="all"]'); // it's next week now
  await qp.locator('#task-list .task-open', { hasText: 'Water plants' }).click();
  await qp.selectOption('#te-repeat', 'monthly');
  await qp.click('#task-edit-form button[type=submit]');
  assert.equal(await qp.locator('#task-list li', { hasText: 'Water plants' }).locator('.repeat-badge').getAttribute('title'), 'Monthly on the 28th');
  await qp.locator('#task-list .task-open', { hasText: 'Pick my Top 3' }).click();
  assert.ok(await qp.locator('#te-skip').isHidden());
  await qp.click('#te-cancel');

  // Calendar form + projected occurrences shown as ghosts
  await qp.goto(pageUrl + '#calendar');
  await qp.fill('#cal-task-text', 'Gym');
  await qp.selectOption('#cal-task-repeat', 'weekdays');
  await qp.click('#cal-task-form button[type=submit]');
  const ghosts = qp.locator('#cal-grid .cal-item.ghost', { hasText: 'Gym' });
  assert.equal(await ghosts.count(), 14, 'Gym ghosts for the rest of the visible grid'); // Dec 22-25, 28-31, Jan 1, 4-8 (grid ends Sat Jan 9)
  if (shots) await qp.screenshot({ path: path.join(shots, 'recurring-calendar.png') });
  await ghosts.first().click();
  assert.ok(await qp.locator('#task-dialog').evaluate((d) => d.open));
  assert.equal(await qp.inputValue('#te-text'), 'Gym');
  await qp.click('#te-cancel');
  await qctx.close();
}


// ---------------- Projects: areas, status, people, steps and updates ----------------
{
  const pctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const pp = await pctx.newPage();
  pp.on('pageerror', (e) => errors.push('projects: ' + e.message));
  await pp.goto(pageUrl + '#today');
  const today = await pp.evaluate(() => dateKey());

  // Tasks get an area, and the list can show one area
  await pp.fill('#task-text', 'Send the quarterly report');
  await pp.selectOption('#task-area', 'work');
  await pp.click('#task-form button[type=submit]');
  await pp.locator('#task-list li', { hasText: 'quarterly report' }).locator('.area-tag', { hasText: 'Work' }).waitFor();
  await pp.selectOption('#task-area-filter', 'home');
  assert.equal(await pp.locator('#task-list li', { hasText: 'quarterly report' }).count(), 0, 'area filter hides work tasks');
  await pp.selectOption('#task-area-filter', 'work');
  assert.equal(await pp.locator('#task-list li', { hasText: 'quarterly report' }).count(), 1);
  await pp.selectOption('#task-area-filter', '');

  // Example project for new users
  await pp.goto(pageUrl + '#projects');
  await pp.locator('.col-doing .proj-card', { hasText: 'garage' }).waitFor();

  // New project: details, people, steps, an update
  await pp.click('#project-new');
  await pp.waitForSelector('#project-dialog[open]');
  await pp.fill('#pd-title', 'Kitchen remodel');
  await pp.press('#pd-title', 'Tab');
  await pp.selectOption('#pd-body select[aria-label="Area"]', 'home');
  await pp.fill('#pd-body input[aria-label="Person’s name"]', 'Sam Contractor');
  await pp.fill('#pd-body input[aria-label="Their part"]', 'Cabinets');
  await pp.click('#pd-body button:has-text("Add person")');
  await pp.locator('.pd-people li', { hasText: 'Sam Contractor' }).waitFor();
  await pp.fill('#pd-body input[aria-label="New step"]', 'Pick cabinet colors');
  await pp.fill('#pd-body .pd-add input[type=date]', today);
  await pp.click('#pd-body button:has-text("Add step")');
  await pp.fill('#pd-body input[aria-label="New step"]', 'Install cabinets');
  await pp.selectOption('#pd-body .pd-add select', 'Sam Contractor');
  await pp.click('#pd-body button:has-text("Add step")');
  assert.equal(await pp.locator('.pd-steps li:not(.empty)').count(), 2);
  await pp.fill('#pd-body textarea[aria-label="New update"]', 'Got a quote from Sam: <b>$4,200</b>');
  await pp.click('#pd-body button:has-text("Add update")');
  await pp.locator('.pd-notes li', { hasText: '$4,200' }).waitFor();
  assert.equal(await pp.locator('.pd-notes b').count(), 0, 'notes are shown as text, not HTML');
  await pp.click('#pd-body button:has-text("Done")');
  const card = pp.locator('.col-todo .proj-card', { hasText: 'Kitchen remodel' });
  await card.waitFor();
  assert.match(await card.textContent(), /Home/);
  assert.match(await card.textContent(), /0\/2/);
  assert.match(await card.textContent(), /Next: Pick cabinet colors/);

  // Today shows the step that's due, and checking it there moves the project along
  await pp.goto(pageUrl + '#today');
  const row = pp.locator('#proj-today li', { hasText: 'Pick cabinet colors' });
  await row.waitFor();
  assert.equal(await pp.textContent('#badge-projects'), '1');
  await row.locator('input[type=checkbox]').click(); // the row leaves the list once done
  await pp.waitForFunction(() => !document.querySelector('#badge-projects').textContent);
  await pp.goto(pageUrl + '#projects');
  await pp.locator('.col-doing .proj-card', { hasText: 'Kitchen remodel' }).waitFor(); // first step done → In progress

  // Area and person filters, People view
  await pp.click('#proj-areas button:has-text("Work")');
  assert.equal(await pp.locator('.proj-card').count(), 0);
  await pp.click('#proj-areas button:has-text("All")');
  await pp.selectOption('#proj-person', 'Sam Contractor');
  assert.equal(await pp.locator('.proj-card').count(), 1);
  await pp.click('#proj-views button[data-pview="people"]');
  const sam = pp.locator('.person-card', { hasText: 'Sam Contractor' });
  await sam.waitFor();
  assert.match(await sam.textContent(), /Cabinets/);
  assert.match(await sam.textContent(), /Install cabinets/);
  await pp.selectOption('#proj-person', '');
  await pp.click('#proj-views button[data-pview="board"]');

  // Drag a project to another column
  await pp.locator('.proj-card', { hasText: 'Kitchen remodel' }).dragTo(pp.locator('.col-waiting'));
  await pp.locator('.col-waiting .proj-card', { hasText: 'Kitchen remodel' }).waitFor();
  await pp.goto(pageUrl + '#today');
  await pp.locator('#proj-today li', { hasText: 'Kitchen remodel' }).waitFor(); // waiting projects show on Today

  // Finish the last step, then mark the project done from the banner
  await pp.goto(pageUrl + '#projects');
  await pp.locator('.proj-card', { hasText: 'Kitchen remodel' }).click();
  await pp.locator('.pd-steps li:has(input[value="Install cabinets"]) input[type=checkbox]').click();
  await pp.click('.pd-banner button');
  await pp.click('#pd-body button:has-text("Done")');
  await pp.locator('.col-done .proj-card', { hasText: 'Kitchen remodel' }).waitFor();

  // Kept after a reload; delete asks first
  await pp.reload();
  await pp.locator('.col-done .proj-card', { hasText: 'Kitchen remodel' }).click();
  assert.equal(await pp.locator('.pd-notes li', { hasText: '$4,200' }).count(), 1);
  await pp.click('#pd-body button:has-text("Delete project")');
  await pp.click('#confirm-ok');
  await pp.waitForFunction(() => !state.projects.some((p) => p.title === 'Kitchen remodel'));
  assert.equal(await pp.locator('#project-dialog[open]').count(), 0);
  if (shots) await pp.screenshot({ path: path.join(shots, 'projects.png') });
  await pctx.close();
}

// ---------------- Mind map: built from your data, plus your own bubbles ----------------
{
  const mctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const mm = await mctx.newPage();
  mm.on('pageerror', (e) => errors.push('mindmap: ' + e.message));
  mm.on('dialog', (d) => d.accept());
  await mm.goto(pageUrl + '#today');
  await mm.evaluate(() => {
    state.resources.push({ id: 'r-k8s', title: 'Kubernetes cheat sheet', url: 'https://kubernetes.io/docs/', category: 'it', createdAt: Date.now() });
    state.tasks.push(newTask({ text: 'Renew car registration', due: dateKey(), area: 'home' }));
    commit();
  });
  await mm.click('.nav a[data-view="mindmap"]');
  const node = (key) => mm.locator(`#mm-svg .mm-node[data-key="${key}"]`);
  // Everything: one center with the three main branches
  await node('root:all').waitFor();
  for (const k of ['root:research', 'root:tasks', 'root:projects']) assert.equal(await node(k).count(), 1, k);
  // Orbit is the default: a core in the middle, rings, moving links, and a readout
  assert.equal(await mm.evaluate(() => MM.mode), 'orbit');
  assert.ok(await mm.locator('#mm-canvas.hud').isVisible());
  assert.equal(await mm.locator('#mm-svg .mm-core-disc').count(), 1);
  assert.ok(await mm.locator('#mm-svg .mm-ring').count() >= 1);
  assert.ok(await mm.locator('#mm-svg .mm-flow').count() >= 3);
  assert.match(await mm.textContent('#mm-readout'), /Core online/i);
  assert.ok(await mm.evaluate(() => { const c = mmWhere('root:all'); return ['root:research', 'root:tasks', 'root:projects'].every((k) => { const p = mmWhere(k); return Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - MM.rings[0]) < 1; }); }), 'main branches sit on the first ring');
  // Tree view still there, with its own layout; back to Orbit
  await mm.click('#mm-modes button[data-mmode="map"]');
  assert.equal(await mm.locator('#mm-canvas.hud').count(), 0);
  assert.equal(await mm.locator('#mm-svg .mm-core-disc').count(), 0);
  assert.equal(await mm.isVisible('#mm-readout'), false);
  await mm.click('#mm-modes button[data-mmode="orbit"]');
  await mm.locator('#mm-svg .mm-core-disc').waitFor();
  assert.match(await mm.textContent('#mm-count'), /bubbles/);
  // Research map: categories and saved links
  await mm.click('#mm-maps button[data-mmap="research"]');
  await node('res:r-k8s').waitFor();
  assert.equal(await node('res:cat:it').count(), 1);
  // Click a bubble: details; a link bubble opens the link
  await node('res:r-k8s').click();
  assert.match(await mm.textContent('#mm-panel-body'), /Kubernetes cheat sheet/);
  assert.equal(await mm.getAttribute('#mm-panel-body a.btn', 'href'), 'https://kubernetes.io/docs/');
  // Add your own bubble to "IT & tech", then one hanging off that
  await node('res:cat:it').click();
  await mm.fill('#mm-add-text', 'Study for Security+');
  await mm.press('#mm-add-text', 'Enter');
  await mm.waitForFunction(() => state.mapnodes.length === 1);
  const mineId = await mm.evaluate(() => state.mapnodes[0].id);
  assert.equal(await mm.evaluate(() => state.mapnodes[0].parent), 'res:cat:it');
  assert.equal(await node('my:' + mineId).count(), 1);
  assert.equal(await mm.evaluate(() => MM.sel), 'my:' + mineId); // new bubble is selected, ready to build on
  await mm.fill('#mm-add-text', 'Book the exam');
  await mm.press('#mm-add-text', 'Enter');
  await mm.waitForFunction(() => state.mapnodes.length === 2);
  // Edit it: text, notes, color
  await node('my:' + mineId).click();
  await mm.fill('.mm-edit input[aria-label="Bubble text"]', 'Study for Security+ (SY0-701)');
  await mm.fill('.mm-edit textarea', '<b>not html</b>');
  await mm.click('.mm-swatch[aria-label="Amber"]');
  await mm.click('.mm-edit button[type="submit"]');
  await mm.waitForFunction((id) => state.mapnodes.find((m) => m.id === id).color === 'amber', mineId);
  assert.match(await node('my:' + mineId).getAttribute('class'), /t-amber/);
  assert.equal(await mm.locator('#mm-panel-body b').count(), 0);
  // The same bubble shows on the Everything map (inside the folded "IT & tech" branch)
  await mm.click('#mm-maps button[data-mmap="all"]');
  assert.equal(await mm.evaluate((id) => MM.index.has('my:' + id), mineId), true);
  assert.equal(await node('my:' + mineId).count(), 0); // folded away
  // Search unfolds the way to a match
  await mm.fill('#mm-search', 'sy0-701');
  await mm.waitForFunction(() => document.querySelector('#mm-count').textContent.includes('1 found'));
  assert.match(await node('my:' + mineId).getAttribute('class'), /\bhit\b/);
  await mm.fill('#mm-search', '');
  await mm.waitForFunction(() => !document.querySelector('#mm-svg .mm-node.dim'));
  // Fold and unfold with the little circle
  await mm.click('#mm-maps button[data-mmap="research"]');
  await mm.locator('#mm-svg .mm-fold[data-fold="res:cat:it"]').click();
  await mm.waitForFunction(() => !document.querySelector('#mm-svg .mm-node[data-key="res:r-k8s"]'));
  await mm.locator('#mm-svg .mm-fold[data-fold="res:cat:it"]').click();
  await node('res:r-k8s').waitFor();
  // Drag a bubble: its branch comes along, and the spot is kept; Tidy up puts it back
  const before = await node('res:r-k8s').boundingBox();
  const it = await node('res:cat:it').boundingBox();
  await mm.mouse.move(it.x + it.width / 2, it.y + it.height / 2);
  await mm.mouse.down();
  await mm.mouse.move(it.x + it.width / 2 + 40, it.y + it.height / 2 + 60, { steps: 6 });
  await mm.mouse.up();
  const after = await node('res:r-k8s').boundingBox();
  assert.ok(Math.abs(after.y - before.y - 60) < 3 && Math.abs(after.x - before.x - 40) < 3, 'child follows the dragged bubble');
  assert.ok(await mm.evaluate(() => !!JSON.parse(localStorage.getItem('secondbrain.mmpos'))[mmPosKey()]['res:cat:it']));
  assert.equal(await mm.evaluate(() => mmPosKey()), 'research@orbit');
  assert.equal(await mm.locator('#mm-panel-body h4.mm-p-title').count(), 0, 'a drag is not a click');
  await mm.click('#mm-tidy');
  assert.equal(await mm.evaluate(() => (JSON.parse(localStorage.getItem('secondbrain.mmpos'))[mmPosKey()])), undefined);
  assert.ok(await mm.evaluate(() => { const p = mmWhere('res:r-k8s'), L = MM.laid.get('res:r-k8s'); return p.x === L.x && p.y === L.y; }));
  // Zoom buttons
  const z0 = await mm.evaluate(() => MM.view.k);
  await mm.click('#mm-zoom-in');
  assert.ok(await mm.evaluate((z) => MM.view.k > z, z0));
  // Tasks map: open a task from its bubble
  await mm.click('#mm-maps button[data-mmap="tasks"]');
  const taskId = await mm.evaluate(() => state.tasks.find((t) => t.text === 'Renew car registration').id);
  await node('task:' + taskId).click();
  await mm.click('#mm-panel-body button:has-text("Open")');
  await mm.waitForSelector('#task-dialog[open]');
  assert.equal(await mm.inputValue('#te-text'), 'Renew car registration');
  await mm.keyboard.press('Escape');
  // A bubble on a task stays when the task is finished: it moves to the center of its map
  await node('task:' + taskId).click();
  await mm.fill('#mm-add-text', 'Need the inspection first');
  await mm.press('#mm-add-text', 'Enter');
  await mm.waitForFunction(() => state.mapnodes.length === 3);
  await mm.evaluate((id) => { state.tasks.find((t) => t.id === id).done = true; commit(); }, taskId);
  const orphan = await mm.evaluate(() => state.mapnodes.find((m) => m.text.startsWith('Need')).id);
  await node('my:' + orphan).waitFor();
  assert.equal(await mm.evaluate((id) => MM.index.get('my:' + id).parent.key, orphan), 'root:tasks');
  // Outline view of the same map
  await mm.click('#mm-modes button[data-mmode="outline"]');
  assert.equal(await mm.isVisible('#mm-canvas'), false);
  await mm.locator('#mm-outline .mm-o-item', { hasText: 'Need the inspection first' }).click();
  assert.match(await mm.textContent('#mm-panel-body'), /what it was attached to is gone/i);
  // Kept after a reload (bubbles, chosen map and view)
  await mm.reload();
  await mm.click('.nav a[data-view="mindmap"]');
  await mm.locator('#mm-outline .mm-o-item', { hasText: 'Need the inspection first' }).waitFor();
  await mm.click('#mm-modes button[data-mmode="map"]');
  // Delete asks first and takes what hangs off it along
  await mm.click('#mm-maps button[data-mmap="research"]');
  await node('my:' + mineId).click();
  await mm.click('#mm-panel-body button.danger');
  assert.match(await mm.textContent('#confirm-msg'), /and the 1 bubble attached/);
  await mm.click('#confirm-ok');
  await mm.waitForFunction(() => state.mapnodes.length === 1);
  if (shots) await mm.screenshot({ path: path.join(shots, 'mindmap.png') });
  await mctx.close();
}

// ---------------- Music player: files from this device + 10-band EQ ----------------
{
  // Small real WAV files (a sine tone) so the browser actually decodes and plays them.
  const wav = (seconds, freq) => {
    const rate = 8000; const n = Math.round(seconds * rate); const b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * freq * i / rate) * 8000), 44 + i * 2);
    return b;
  };
  const mctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const mp = await mctx.newPage();
  mp.on('pageerror', (e) => errors.push('music: ' + e.message));
  await mp.goto(pageUrl + '#music');
  await mp.waitForFunction(() => MP.dbTried);
  assert.match(await mp.textContent('#mp-list'), /No music on this device yet/);
  await mp.setInputFiles('#mp-files', [
    { name: 'Daft Artist - Song One.wav', mimeType: 'audio/wav', buffer: wav(4, 440) },
    { name: '02 - Song Two.wav', mimeType: 'audio/wav', buffer: wav(4, 660) },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not audio') },
  ]);
  await mp.waitForFunction(() => MP.tracks.length === 2);
  assert.match(await mp.textContent('#toast'), /Added 2 songs \(1 skipped/);
  assert.deepEqual(await mp.evaluate(() => MP.tracks.map((t) => [t.artist, t.title])), [['Daft Artist', 'Song One'], ['', 'Song Two']]);

  // Play: audio runs through the EQ graph
  await mp.locator('#mp-list li', { hasText: 'Song One' }).locator('.mp-row-play').click();
  await mp.waitForFunction(() => MP.cur && !MP.audio.paused && MP.audio.currentTime > 0.2, null, { timeout: 10000 });
  assert.equal(await mp.textContent('#mp-title'), 'Song One');
  assert.equal(await mp.evaluate(() => MP.nodes.filters.length), 10);
  assert.equal(await mp.getAttribute('#mp-play', 'aria-label'), 'Pause');

  // EQ: presets, manual sliders, on/off; settings saved
  await mp.selectOption('#eq-preset', 'bass');
  assert.deepEqual(await mp.evaluate(() => MP.nodes.filters.map((f) => f.gain.value)), [6, 5, 4, 2, 0, 0, 0, 0, 0, 0]);
  await mp.locator('.eq-slider[data-band="9"]').evaluate((el) => { el.value = '4.5'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.equal(await mp.evaluate(() => MP.nodes.filters[9].gain.value), 4.5);
  assert.equal(await mp.evaluate(() => state.settings.eq.preset), 'custom');
  assert.equal(await mp.inputValue('#eq-preset'), 'custom');
  await mp.uncheck('#eq-on');
  assert.deepEqual(await mp.evaluate(() => MP.nodes.filters.map((f) => f.gain.value)), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  await mp.check('#eq-on');
  assert.equal(await mp.evaluate(() => MP.nodes.filters[0].gain.value), 6);
  // Volume goes through the graph too
  await mp.locator('#mp-volume').evaluate((el) => { el.value = '25'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.equal(await mp.evaluate(() => MP.nodes.vol.gain.value), 0.25);
  if (shots) { await mp.waitForTimeout(400); await mp.screenshot({ path: path.join(shots, 'music-player.png') }); }

  // Elsewhere in the app, a now-playing bar keeps control
  await mp.goto(pageUrl + '#today');
  assert.ok(await mp.locator('#np-dock').isVisible());
  assert.equal(await mp.textContent('#np-title'), 'Song One');
  await mp.click('#np-next');
  await mp.waitForFunction(() => MP.tracks.find((t) => t.id === MP.cur).title === 'Song Two' && !MP.audio.paused);
  if (shots) await mp.screenshot({ path: path.join(shots, 'music-dock.png') });
  await mp.click('#np-play'); // pause
  await mp.waitForFunction(() => MP.audio.paused);

  // Songs stay on this device after a reload; EQ settings too
  await mp.reload();
  await mp.goto(pageUrl + '#music');
  await mp.waitForFunction(() => MP.tracks.length === 2);
  assert.equal(await mp.evaluate(() => state.settings.eq.bands[9]), 4.5);
  assert.match(await mp.textContent('#mp-store-note'), /saved on this device/);
  // Playlists: make one, add songs, reorder, play in playlist order, kept after reload, 200-song cap
  await mp.click('.mp-pl-newbtn');
  await mp.fill('#mp-pl-name', 'Road trip');
  await mp.click('#mp-pl-save');
  assert.ok(await mp.locator('#mp-pl-target-row').isVisible());
  await mp.locator('#mp-list li', { hasText: 'Song Two' }).locator('.mp-add-pl').click();
  await mp.locator('#mp-list li', { hasText: 'Song One' }).locator('.mp-add-pl').click();
  assert.equal(await mp.locator('#mp-list li', { hasText: 'Song One' }).locator('.mp-add-pl').textContent(), '✓');
  await mp.click('#mp-pl-addall'); // both already there
  assert.match(await mp.textContent('#toast'), /already in Road trip/);
  await mp.click('#mp-pl-bar button:has-text("Road trip")');
  assert.ok(await mp.locator('#mp-pl-view').isVisible());
  assert.ok(await mp.locator('#mp-list').isHidden());
  assert.match(await mp.textContent('#mp-pl-stats'), /2 \/ 200 songs/);
  assert.deepEqual(await mp.locator('#mp-pl-list .title').allTextContents(), ['Song Two', 'Song One']);
  await mp.click('#mp-pl-list button[aria-label="Move Song One up"]');
  assert.deepEqual(await mp.locator('#mp-pl-list .title').allTextContents(), ['Song One', 'Song Two']);
  await mp.click('#mp-pl-play');
  await mp.waitForFunction(() => MP.tracks.find((t) => t.id === MP.cur).title === 'Song One' && !MP.audio.paused);
  assert.match(await mp.textContent('#mp-pl-stats'), /Now playing: song 1 of 2/);
  await mp.click('#mp-next');
  await mp.waitForFunction(() => MP.tracks.find((t) => t.id === MP.cur).title === 'Song Two');
  assert.equal(await mp.locator('#mp-pl-list li.played').count(), 2);
  await mp.click('#mp-play'); // pause
  await mp.reload();
  await mp.goto(pageUrl + '#music');
  await mp.waitForFunction(() => MP.tracks.length === 2);
  assert.match(await mp.textContent('#mp-pl-bar'), /Road trip 2\/200/);
  const capped = await mp.evaluate(() => {
    const pl = MP.playlists[0];
    pl.items.push(...Array.from({ length: 197 }, (_, i) => 'gone-' + i)); // 199 songs
    return addToPlaylist(pl, ['x1', 'x2']) + ':' + pl.items.length;
  });
  assert.equal(capped, '1:200');
  await mp.click('#mp-pl-bar button:has-text("Road trip")');
  assert.equal(await mp.locator('#mp-pl-list li').count(), 200);
  assert.ok(await mp.locator('#mp-pl-meter.full').count());
  if (shots) await mp.screenshot({ path: path.join(shots, 'music-playlist.png'), fullPage: true });
  await mp.evaluate(() => { MP.playlists[0].items.splice(2); savePlaylists(); });
  await mp.click('#mp-pl-delete');
  await mp.click('#confirm-ok');
  await mp.waitForFunction(() => MP.playlists.length === 0);
  assert.ok(await mp.locator('#mp-list').isVisible());
  // Genres: read from file tags; songs grouped by genre; set by hand; a genre becomes a playlist
  const tagged = await mp.evaluate(async () => {
    const enc = (s) => new TextEncoder().encode(s);
    const syn = (n) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
    const frame = [...enc('TCON'), 0, 0, 0, 5, 0, 0, 0, ...enc('Jazz')];
    const id3 = new Uint8Array([...enc('ID3'), 3, 0, 0, ...syn(frame.length), ...frame, 0xff, 0xfb]);
    const le = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
    const c = enc('GENRE=hip hop');
    const flac = new Uint8Array([...enc('fLaC'), 0x84, 0, 0, 4 + 0 + 4 + 4 + c.length, ...le(0), ...le(1), ...le(c.length), ...c]);
    const v1 = new Uint8Array(200); v1.set(enc('TAG'), 72); v1[199] = 17;
    return [
      await readGenreTag(new Blob([id3])), await readGenreTag(new Blob([flac])), await readGenreTag(new Blob([v1])),
      normalizeGenre('(17)'), normalizeGenre('R&B; Soul'), normalizeGenre('video game music'), normalizeGenre('Other'), knownGenre('Jazz'), knownGenre('Downloads'),
    ];
  });
  assert.deepEqual(tagged, ['Jazz', 'Hip-Hop', 'Rock', 'Rock', 'R&B', 'Video Game', '', 'Jazz', '']);
  await mp.waitForFunction(() => MP.tracks.every((t) => t.genreSet));
  assert.match(await mp.textContent('#mp-genre-bar'), /Unsorted 2/);
  await mp.locator('#mp-list li', { hasText: 'Song One' }).locator('.mp-genre').click();
  await mp.fill('.mp-genre-input', 'synthwave');
  await mp.press('.mp-genre-input', 'Enter');
  await mp.waitForFunction(() => MP.tracks.find((t) => t.title === 'Song One').genre === 'Synthwave');
  assert.deepEqual(await mp.locator('#mp-list li.mp-genre-head > span:first-child').allTextContents(), ['Synthwave', 'Unsorted']);
  await mp.click('#mp-genre-bar button:has-text("Synthwave")');
  assert.deepEqual(await mp.locator('#mp-list .title').allTextContents(), ['Song One']);
  await mp.click('.mp-genre-pl');
  assert.equal(await mp.evaluate(() => MP.playlists.map((p) => p.name + ':' + p.items.length).join()), 'Synthwave:1');
  assert.ok(await mp.locator('#mp-pl-view').isVisible());
  await mp.reload();
  await mp.goto(pageUrl + '#music');
  await mp.waitForFunction(() => MP.tracks.length === 2);
  assert.equal(await mp.evaluate(() => MP.tracks.find((t) => t.title === 'Song One').genre), 'Synthwave');
  await mp.evaluate(() => { MP.playlists = []; savePlaylists(); renderPlayer(); });
  // Remove one (in-page confirm)
  await mp.locator('#mp-list li', { hasText: 'Song Two' }).locator('button[aria-label^="Remove"]').click();
  await mp.click('#confirm-ok');
  await mp.waitForFunction(() => MP.tracks.length === 1);
  await mp.reload();
  await mp.waitForFunction(() => MP.dbTried);
  assert.equal(await mp.evaluate(() => MP.tracks.length), 1);
  await mctx.close();
}


// ---------------- Inside Claude: saved to the Claude account, shared by PC and tablet ----------------
{
  // A stand-in for Claude's page runtime: one shared document store (kept here in Node) that both
  // devices read and write, live, like the real thing.
  const store = new Map(); // path -> JSON body
  const pages = new Set();
  const colOf = (p) => p.split('/').slice(0, -1).join('/');
  const docsIn = (col) => [...store].filter(([p]) => colOf(p) === col).map(([p, b]) => [p.split('/').pop(), b]);
  const deliver = (pg, col) => pg.evaluate(([c, docs]) => window.__deliver(c, docs), [col, docsIn(col)]).catch(() => {});
  const broadcast = (col) => setTimeout(() => { for (const pg of pages) deliver(pg, col); }, 20);
  let writes = 0;
  const openClaude = async (name, vp, { blockStorage = false } = {}) => {
    const c = await browser.newContext({ viewport: vp, hasTouch: vp.width < 1100 });
    await c.exposeBinding('__dbSet', (_s, path, body) => { writes++; store.set(path, body); broadcast(colOf(path)); });
    await c.exposeBinding('__dbDel', (_s, path) => { writes++; store.delete(path); broadcast(colOf(path)); });
    await c.exposeBinding('__dbPull', (src, col) => { setTimeout(() => deliver(src.page, col), 30); });
    await c.addInitScript(({ blockStorage }) => {
      if (blockStorage) {
        const deny = () => { throw new DOMException('blocked', 'SecurityError'); };
        Object.defineProperty(window, 'localStorage', { get: deny });
      }
      window.__alert = () => { throw new Error('alert/confirm are blocked inside Claude'); };
      window.confirm = window.__alert; window.alert = window.__alert;
      const subs = [];
      window.__deliver = (col, docs) => {
        const snap = { docs: docs.map(([id, body]) => ({ id, exists: true, data: () => Object.freeze(JSON.parse(body)), metadata: { fromCache: false, hasPendingWrites: false } })),
          metadata: { fromCache: false, hasPendingWrites: false } };
        snap.size = snap.docs.length; snap.empty = !snap.size;
        for (const s of subs) if (s.col === col) s.next(snap);
      };
      const docRef = (path) => ({ id: path.split('/').pop(), path,
        set: async (data) => { await window.__dbSet(path, JSON.stringify(data)); },
        delete: async () => { await window.__dbDel(path); } });
      const db = Object.freeze({
        doc: docRef,
        collection: (col) => ({ path: col, doc: (id) => docRef(col + '/' + id),
          onSnapshot: (next) => { subs.push({ col, next }); window.__dbPull(col); return () => {}; } }),
      });
      window.__saved = [];
      const caps = {
        db, user: { id: async () => 'viewer-1', isOwner: async () => true },
        downloads: { save: async (f) => { window.__saved.push(f); } },
      };
      window.claude = Object.freeze({ use: async (n) => { await new Promise((r) => setTimeout(r, 10)); return caps[n] || null; } });
    }, { blockStorage });
    const pg = await c.newPage();
    pg.on('pageerror', (e) => errors.push(`claude-${name}: ` + e.message));
    pages.add(pg);
    await pg.goto(pageUrl + '#today');
    return { c, pg };
  };
  const settle = (pg) => pg.waitForFunction(() => document.querySelector('#sync-btn').dataset.state === 'ok' && !cloud.writing, null, { timeout: 15000 });
  const openTasks = (pg) => pg.$$eval('#task-list .task-open', (els) => els.map((e) => e.textContent));
  const U = 'data/users/viewer-1/';

  const pc = await openClaude('pc', { width: 1360, height: 900 });
  await settle(pc.pg);
  assert.ok(store.has(U + 'meta') && store.has(U + 'tasks~seed-task-top3') && store.has(U + 'notes~seed-welcome'), [...store.keys()].join(' '));
  assert.match(await pc.pg.getAttribute('#sync-btn', 'title'), /Saved to your Claude account/);
  // Things a Claude page can't do are swapped for what works there
  assert.equal(await pc.pg.locator('#storage-warning').isVisible(), false);
  assert.equal(await pc.pg.locator('#notif-enable').isVisible(), false);
  await pc.pg.click('#sync-btn');
  assert.ok(await pc.pg.locator('#sync-claude').isVisible());
  assert.equal(await pc.pg.locator('#sync-token').isVisible(), false);
  assert.equal(await pc.pg.locator('#sync-connect').isVisible(), false);
  await pc.pg.click('#sync-close');

  await pc.pg.fill('#task-text', 'Call the bank');
  await pc.pg.click('#task-form button[type=submit]');
  await pc.pg.fill('#task-text', 'Stretch');
  await pc.pg.selectOption('#task-repeat', 'daily');
  await pc.pg.click('#task-form button[type=submit]');
  await settle(pc.pg);
  assert.ok([...store.values()].some((b) => b.includes('Call the bank')));

  // The tablet (browser storage blocked, as can happen in an embedded page) gets everything, no duplicates
  const tab = await openClaude('tablet', { width: 820, height: 1180 }, { blockStorage: true });
  await tab.pg.waitForFunction(() => [...document.querySelectorAll('#task-list .task-open')].some((e) => e.textContent === 'Call the bank'));
  await settle(tab.pg);
  assert.equal(await tab.pg.locator('#storage-warning').isVisible(), false);
  assert.equal((await tab.pg.evaluate(() => state.notes.filter((n) => n.id === 'seed-welcome').length)), 1);

  // Tablet deletes one (in-page confirm, never a browser pop-up) and completes the repeating one
  await tab.pg.locator('#task-list .task-open', { hasText: 'Call the bank' }).click();
  await tab.pg.click('#te-delete');
  assert.ok(await tab.pg.locator('#confirm-dialog').evaluate((d) => d.open));
  await tab.pg.click('#confirm-cancel');
  assert.ok(await tab.pg.locator('#task-dialog').evaluate((d) => d.open), 'cancel keeps the task');
  await tab.pg.click('#te-delete');
  await tab.pg.click('#confirm-ok');
  await tab.pg.locator('#task-list li', { hasText: 'Stretch' }).locator('input[type=checkbox]').click();
  await settle(tab.pg);
  await pc.pg.waitForFunction(() => !state.tasks.some((t) => t.text === 'Call the bank'));
  await pc.pg.waitForFunction(() => state.tasks.filter((t) => t.text === 'Stretch' && !t.done).length === 1 && state.tasks.some((t) => t.text === 'Stretch' && t.done));
  assert.ok(![...store.values()].some((b) => b.includes('Call the bank')), 'deleted task removed from the account');

  // Both edit at once: both changes survive
  await tab.pg.evaluate(() => { state.notes.push({ id: 'n-tab', title: 'Tablet idea', body: '', tags: [], type: 'inbox', pinned: false, createdAt: Date.now(), updatedAt: Date.now() }); commit(); });
  await pc.pg.evaluate(() => { state.tasks.push(newTask({ text: 'PC errand' })); commit(); });
  for (const d of [pc, tab]) {
    await d.pg.waitForFunction(() => state.notes.some((n) => n.title === 'Tablet idea') && state.tasks.some((t) => t.text === 'PC errand'), null, { timeout: 15000 });
  }
  // Idle: nothing more is written
  await settle(pc.pg); await settle(tab.pg);
  const w = writes;
  await pc.pg.waitForTimeout(2500);
  assert.equal(writes, w, 'no writes while idle');

  // EQ settings follow you between devices (the songs themselves stay on each device)
  await pc.pg.goto(pageUrl + '#music');
  await pc.pg.selectOption('#eq-preset', 'rock');
  await tab.pg.waitForFunction(() => state.settings.eq.preset === 'rock' && state.settings.eq.bands[0] === 4, null, { timeout: 15000 });

  // Research and players degrade to links; backup goes through Claude's download
  await tab.pg.goto(pageUrl + '#research');
  await tab.pg.fill('#research-q', 'zero trust');
  await tab.pg.press('#research-q', 'Enter');
  assert.equal(await tab.pg.getAttribute('#wiki-result a', 'href'), 'https://en.wikipedia.org/w/index.php?search=zero%20trust');
  assert.equal(await tab.pg.getAttribute('#source-groups a.source-link:has-text("Stack Overflow")', 'href'), 'https://stackoverflow.com/search?q=zero%20trust');
  await tab.pg.goto(pageUrl + '#youtube');
  await tab.pg.fill('#video-url', 'https://youtu.be/dQw4w9WgXcQ');
  await tab.pg.fill('#video-title', 'Talk');
  await tab.pg.click('#video-form button[type=submit]');
  assert.equal(await tab.pg.locator('#video-list button[aria-label="Play here"]').count(), 0);
  assert.equal(await tab.pg.locator('#video-list a[aria-label="Open on YouTube"]').count(), 1);
  await tab.pg.click('#export-btn');
  await tab.pg.waitForFunction(() => window.__saved.length === 1);
  const saved = await tab.pg.evaluate(() => window.__saved[0]);
  assert.match(saved.filename, /^second-brain-backup-\d{4}-\d{2}-\d{2}\.json$/);
  assert.ok(JSON.parse(saved.data).tasks.some((t) => t.text === 'PC errand'));
  if (shots) { await pc.pg.screenshot({ path: path.join(shots, 'claude-pc.png') }); await tab.pg.goto(pageUrl + '#today'); await tab.pg.waitForSelector('#view-today:not([hidden])'); await tab.pg.waitForTimeout(500); await tab.pg.screenshot({ path: path.join(shots, 'claude-tablet.png') }); }
  await tab.c.close();
  await pc.c.close();
}


// ---------------- Desktop app: your own folders (fake Claude desktop runtime over a temp folder) ----------------
{
  // Plain web version: Files explains where folders work
  await page.goto(pageUrl + '#files');
  assert.match(await page.textContent('#files-gate-msg'), /Claude desktop app/);
  assert.equal(await page.locator('#files-main').isVisible(), false);
  await page.goto(pageUrl + '#today');
  const home = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'sb-home-'));
  const wavBytes = (secs) => {
    const rate = 8000, n = rate * secs, b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), 44 + i * 2);
    return b;
  };
  fs.mkdirSync(path.join(home, 'Music', 'sub'), { recursive: true });
  fs.mkdirSync(path.join(home, 'Documents'), { recursive: true });
  fs.writeFileSync(path.join(home, 'Music', 'Folder Artist - First Tune.wav'), wavBytes(3));
  fs.writeFileSync(path.join(home, 'Music', 'sub', '02 - Deep Cut.wav'), wavBytes(3));
  fs.writeFileSync(path.join(home, 'Music', '.hidden.wav'), wavBytes(1));
  fs.writeFileSync(path.join(home, 'Documents', 'plan.pdf'), '%PDF-1.4 test');
  const real = (p) => (p.startsWith('~/') ? path.join(home, p.slice(2)) : p);
  const fsOp = async (_s, op, p) => {
    const rp = real(p);
    if (!rp.startsWith(home)) throw new Error('EACCES: outside the test home');
    try {
      if (op === 'exists') return fs.existsSync(rp);
      if (op === 'stat') { const st = fs.statSync(rp); return { size: st.size, isFile: st.isFile(), isDirectory: st.isDirectory(), mtimeMs: st.mtimeMs }; }
      if (op === 'readdir') return fs.readdirSync(rp, { withFileTypes: true }).map((d) => ({ name: d.name, isFile: d.isFile(), isDirectory: d.isDirectory(), isSymbolicLink: false }));
      if (op === 'read') return fs.readFileSync(rp).toString('base64');
    } catch (e) { throw new Error(`${e.code || 'EIO'}: ${e.message}`); }
    throw new Error('EINVAL: ' + op);
  };
  const openDesk = async (mode) => {
    const c = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    await c.exposeBinding('__fs', fsOp);
    await c.addInitScript((mode) => {
      window.__opened = []; window.__shown = []; window.__notes = []; window.__icon = '';
      // Read lazily: like the real app, permissions outlive a reload
      const load = () => JSON.parse(localStorage.getItem('__perm') || '{"full-access":"prompt","notifications":"prompt"}');
      let perms = null;
      const keep = () => localStorage.setItem('__perm', JSON.stringify(perms));
      const all = () => { perms = perms || load(); return { 'full-access': perms['full-access'], notifications: perms.notifications, overlay: 'unavailable', shortcuts: 'unavailable', 'menu-bar': 'unavailable' }; };
      const desktop = mode === 'install' ? { install: { state: async () => 'available', request: async () => 'installed' } } : {
        install: { state: async () => 'installed' },
        permissions: {
          state: async (n) => (n ? all()[n] : all()),
          request: async (names) => { all(); for (const n of names) perms[n] = 'granted'; keep(); return all(); },
          manage: async () => {},
        },
        window: { setOptions: async (o) => ({ applied: 'now', reloading: false, options: o }) },
        app: { dock: { setIcon: async (png) => { window.__icon = png; return { written: true }; } } },
        os: { platform: async () => 'linux' },
        fs: {
          stat: (p) => window.__fs('stat', p), readdir: (p) => window.__fs('readdir', p), exists: (p) => window.__fs('exists', p),
          readFile: async (p) => Uint8Array.from(atob(await window.__fs('read', p)), (ch) => ch.charCodeAt(0)),
        },
        shell: { openPath: async (p) => { window.__opened.push(p); }, showItemInFolder: async (p) => { window.__shown.push(p); } },
        notification: { show: async ({ body }) => { window.__notes.push(body); } },
      };
      const caps = { desktop: mode === 'none' ? null : desktop, user: { id: async () => 'viewer-1' } };
      window.claude = Object.freeze({ use: async (n) => { await new Promise((r) => setTimeout(r, 10)); return caps[n] || null; } });
    }, mode);
    const pg = await c.newPage();
    pg.on('pageerror', (e) => errors.push(`desktop-${mode}: ` + e.message));
    await pg.goto(pageUrl + '#files');
    return { c, pg };
  };

  // Inside Claude but not installed: offer the install
  const inst = await openDesk('install');
  await inst.pg.waitForSelector('#nav-files:not([hidden])');
  await inst.pg.waitForSelector('#files-install:not([hidden])');
  assert.equal(await inst.pg.textContent('#files-install'), 'Install as app');
  await inst.c.close();
  // Inside Claude where apps can't be installed (browser, phone): say what to do instead
  const none = await openDesk('none');
  await none.pg.waitForFunction(() => /can\u2019t install apps/.test(document.querySelector('#files-gate-msg').textContent));
  assert.ok(await none.pg.locator('#files-recheck').isVisible());
  await none.c.close();

  // Installed app
  const { c, pg } = await openDesk('app');
  await pg.waitForSelector('#files-grant:not([hidden])');
  assert.match(await pg.textContent('#files-gate-msg'), /never deletes or changes your files/);
  await pg.click('#files-grant');
  await pg.waitForSelector('#files-main:not([hidden])');
  await pg.waitForFunction(() => window.__icon.startsWith('data:image/png'));
  await pg.click('#folder-quick button:has-text("Music")');
  await pg.waitForSelector('#fb-list li:has-text("First Tune.wav")');
  assert.ok(await pg.locator('#fb-list li', { hasText: 'sub' }).count(), 'subfolder listed');
  assert.equal(await pg.locator('#fb-list li', { hasText: 'hidden' }).count(), 0, 'hidden files skipped');
  await pg.waitForFunction(() => MP.folderTracks.length === 2);
  // Into a subfolder and back with the breadcrumb
  await pg.locator('#fb-list li', { hasText: 'sub' }).locator('.task-open').click();
  await pg.waitForSelector('#fb-list li:has-text("Deep Cut")');
  await pg.click('#fb-crumbs button:has-text("Music")');
  await pg.waitForSelector('#fb-list li:has-text("First Tune")');

  // Songs from the folder play in the music player, read from disk
  await pg.goto(pageUrl + '#music');
  await pg.waitForSelector('#mp-folder-wrap:not([hidden])');
  assert.equal(await pg.locator('#mp-folder-list li[data-id]').count(), 2);
  assert.match(await pg.textContent('#mp-folder-note'), /2 songs in 1 folder/);
  await pg.locator('#mp-folder-list li', { hasText: 'First Tune' }).locator('.mp-row-play').click();
  await pg.waitForFunction(() => MP.cur && MP.cur.startsWith('f:') && !MP.audio.paused);
  await pg.waitForFunction(() => document.querySelector('#mp-title').textContent === 'First Tune');
  assert.equal(await pg.textContent('#mp-artist'), 'Folder Artist');
  await pg.click('#mp-next');
  await pg.waitForFunction(() => /Deep Cut/.test(document.querySelector('#mp-title').textContent));
  await pg.click('#mp-play');
  assert.equal(await pg.evaluate(() => MP.tracks.length), 0, 'nothing was copied into the browser');

  // Documents open in their own app; pin one to Today
  await pg.goto(pageUrl + '#files');
  await pg.fill('#folder-path', '~/Documents');
  await pg.selectOption('#folder-kind', 'docs');
  await pg.click('#folder-form button[type=submit]');
  await pg.waitForSelector('#fb-list li:has-text("plan.pdf")');
  await pg.locator('#fb-list li', { hasText: 'plan.pdf' }).locator('.task-open').click();
  await pg.waitForFunction(() => window.__opened.some((p) => p.endsWith('plan.pdf')));
  await pg.locator('#fb-list li', { hasText: 'plan.pdf' }).locator('button[aria-label^="Pin"]').click();
  await pg.fill('#folder-path', '~/Nope');
  await pg.click('#folder-form button[type=submit]');
  await pg.waitForFunction(() => /isn’t there anymore/.test(document.querySelector('#toast').textContent));
  await pg.goto(pageUrl + '#today');
  await pg.waitForSelector('#pins-card:not([hidden])');
  await pg.click('#pins-list button:has-text("plan.pdf")');
  await pg.waitForFunction(() => window.__opened.filter((p) => p.endsWith('plan.pdf')).length === 2);

  // Reminders use the computer's notifications
  await pg.waitForSelector('#notif-enable:not([hidden])');
  await pg.click('#notif-enable');
  await pg.waitForFunction(() => window.__notes.some((n) => /Reminders will appear/.test(n)));
  assert.match(await pg.textContent('#notif-status'), /Desktop alerts on/);

  // Everything is remembered on this computer
  await pg.reload();
  await pg.waitForSelector('#pins-card:not([hidden])');
  await pg.waitForFunction(() => MP.folderTracks.length === 2);
  await pg.goto(pageUrl + '#files');
  assert.equal(await pg.locator('#folder-list li').count(), 2);
  // Removing a folder only takes it off the list
  await pg.locator('#folder-list li', { hasText: 'Music' }).locator('button[aria-label^="Remove"]').click();
  await pg.waitForFunction(() => MP.folderTracks.length === 0 && !MP.folderOn);
  assert.ok(fs.existsSync(path.join(home, 'Music', 'Folder Artist - First Tune.wav')));
  if (shots) await pg.screenshot({ path: path.join(shots, 'desktop-files.png') });
  await c.close();
  fs.rmSync(home, { recursive: true, force: true });
}

// ---------------- Installable app + offline (served over http) ----------------
{
  const root = path.join(here, '..');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const sctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const sp = await sctx.newPage();
  sp.on('pageerror', (e) => errors.push('served: ' + e.message));
  await sp.goto(base);
  const manifest = await (await sp.request.get(base + 'manifest.webmanifest')).json();
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512'));
  await sp.evaluate(() => navigator.serviceWorker.ready);
  await sp.reload(); // now controlled by the service worker
  assert.ok(await sp.evaluate(() => !!navigator.serviceWorker.controller));
  await sctx.setOffline(true);
  await sp.reload();
  assert.equal(await sp.textContent('.brand'), 'Chadwick Core 2 OS');
  await sctx.setOffline(false);
  await sctx.close();
  server.close();
}

// ---------------- Tablets (touch) ----------------
for (const [name, width, height] of [['tablet-portrait', 820, 1180], ['tablet-landscape', 1180, 820], ['tablet-small', 768, 1024]]) {
  const tctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: false });
  const tp = await tctx.newPage();
  tp.on('pageerror', (e) => errors.push(name + ': ' + e.message));
  for (const view of ['today', 'calendar', 'mindmap', 'brain', 'research', 'itlab', 'youtube']) {
    await tp.goto(pageUrl + '#' + view);
    await tp.waitForTimeout(100);
    const overflow = await tp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `${name} #${view} scrolls sideways by ${overflow}px`);
    assert.ok(await tp.locator('.nav').isVisible(), `${name}: nav visible`);
  }
  // Tap a task on the calendar to open it (touch alternative to drag & drop)
  await tp.goto(pageUrl + '#calendar');
  await tp.waitForTimeout(900); // let the cards finish rising in before tapping
  await tp.locator('.cal-day.today .cal-item').first().tap();
  assert.ok(await tp.locator('#task-dialog').evaluate((d) => d.open));
  await tp.click('#te-cancel');
  if (shots) {
    await tp.goto(pageUrl + '#today');
    await tp.waitForTimeout(500);
    await tp.screenshot({ path: path.join(shots, name + '.png') });
    await tp.goto(pageUrl + '#calendar');
    await tp.waitForTimeout(500);
    await tp.screenshot({ path: path.join(shots, name + '-calendar.png') });
  }
  await tctx.close();
}

// ---------------- All about Armored Core VI guide (ac6.js) on Watch & Play ----------------
{
  await page.goto(pageUrl + '#entertainment');
  await page.evaluate(() => localStorage.removeItem('secondbrain.ac6Build'));
  await page.waitForSelector('#ac6-guide');
  assert.deepEqual(await page.$$eval('#ac6-tabs button', (b) => b.map((x) => x.textContent)), ['Overview', 'Controls', 'Moves', 'Build planner', 'Parts & weapons']);
  assert.ok(!(await page.textContent('#ac6-body')).includes('[object'), 'overview renders cleanly');
  // Controls: all three platforms, PC defaults from the in-game key list
  await page.click('#ac6-tab-controls');
  assert.equal(await page.locator('.ac6-ctl tbody tr').count(), 19);
  const row = (a) => page.$$eval('.ac6-ctl tbody tr', (rs, a) => rs.map((r) => [...r.children].map((c) => c.textContent)).find((r) => r[0] === a), a);
  assert.deepEqual(await row('Quick Boost'), ['Quick Boost', 'Shift', '□', 'X']);
  assert.deepEqual(await row('Repair Kit'), ['Repair Kit', 'C', 'D-pad ↑', 'D-pad ↑']);
  assert.ok(await page.isVisible('.ac6-keys'), 'PC shows the keyboard picture');
  await page.click('.ac6-pads button:nth-child(3)');
  assert.ok(await page.isVisible('.ac6-pad svg'), 'Xbox shows the controller diagram');
  assert.match(await page.textContent('.ac6-zones'), /RT Right-hand weapon/);
  // Moves follow the chosen platform
  await page.click('#ac6-tab-moves');
  assert.equal(await page.locator('.ac6-move').count(), 12);
  assert.equal(await page.locator('.ac6-move').first().locator('kbd').textContent(), 'B');
  // Build planner: the Garage's own load and EN checks
  await page.click('#ac6-tab-build');
  let calc = await page.evaluate(() => ac6Calc());
  assert.equal(calc.load, 42170); assert.equal(calc.loadLimit, 60520);
  assert.equal(calc.enLoad, 1621); assert.equal(calc.enOut, 2730);
  assert.match(await page.textContent('.ac6-verdict'), /Ready to sortie/);
  await page.selectOption('#ac6-b-legs', 'LG-022T BORNEMISSZA');
  assert.ok(await page.locator('#ac6-b-booster').isDisabled(), 'tanks have built-in boosters');
  calc = await page.evaluate(() => ac6Calc());
  assert.equal(calc.load, 42170 - 1300, 'no booster weight on a tank');
  await page.selectOption('#ac6-b-legs', 'LG-011 MELANDER');
  // Melee in the left arm, missiles and a shield on the back: weights and EN loads add up
  assert.deepEqual(await page.$$eval('#ac6-b-larm optgroup', (g) => g.map((x) => x.label)), ['Arm weapons', 'Melee weapons']);
  assert.deepEqual(await page.$$eval('#ac6-b-lback optgroup', (g) => g.map((x) => x.label)), ['Back weapons', 'Shields']);
  assert.equal(await page.locator('#ac6-b-rback optgroup').count(), 0, 'shields only fit the left back');
  await page.selectOption('#ac6-b-larm', 'IA-C01W2: MOONLIGHT');
  await page.selectOption('#ac6-b-rback', 'BML-G2/P05MLT-10');
  await page.selectOption('#ac6-b-lback', 'VP-61PS');
  calc = await page.evaluate(() => ac6Calc());
  assert.equal(calc.load, 42170 - 1200 + 2200 + 5220 + 2700);
  assert.equal(calc.armsLoad, 4760 - 1200 + 2200, 'melee counts toward arms load');
  assert.equal(calc.enLoad, 1621 - 122 + 544 + 320 + 310);
  assert.match(await page.textContent('.ac6-verdict'), /Ready to sortie/);
  await page.selectOption('#ac6-b-legs', 'NACHTREIHER/42E');
  await page.selectOption('#ac6-b-rback', 'SB-033M MORLEY');
  assert.match(await page.textContent('.ac6-verdict'), /Over a limit/, 'over the legs load limit');
  await page.reload(); await page.waitForSelector('#ac6-guide'); await page.click('#ac6-tab-build');
  assert.equal(await page.locator('#ac6-b-legs').inputValue(), 'NACHTREIHER/42E', 'build saved on this device');
  assert.equal(await page.locator('#ac6-b-rback').inputValue(), 'SB-033M MORLEY', 'back units saved too');
  await page.click('.ac6-plan button.ghost');
  assert.equal(await page.locator('#ac6-b-legs').inputValue(), 'LG-011 MELANDER');
  assert.equal(await page.locator('#ac6-b-rback').inputValue(), '');
  // A build saved before back units were listed still loads (old manual weight fields are dropped)
  await page.evaluate(() => localStorage.setItem('secondbrain.ac6Build', JSON.stringify({ legs: 'NACHTREIHER/42E', backW: 9000, backEn: 300 })));
  await page.reload(); await page.waitForSelector('#ac6-guide'); await page.click('#ac6-tab-build');
  assert.equal((await page.evaluate(() => ac6Calc())).load, 42170, 'old manual back weight ignored');
  await page.click('.ac6-plan button.ghost');
  // Parts & weapons: tables, filter and sorting, with the source credited
  await page.click('#ac6-tab-specs');
  assert.equal(await page.locator('.ac6-type-group').count(), 3);
  await page.click('.ac6-spec-chips button:has-text("Legs")');
  assert.equal(await page.locator('.ac6-spec tbody tr').count(), 25);
  await page.fill('#ac6-q', 'tetrapod');
  assert.equal(await page.locator('.ac6-spec tbody tr').count(), 3);
  await page.fill('#ac6-q', '');
  await page.click('.ac6-spec thead button:has-text("AP")');
  assert.equal(await page.locator('.ac6-spec tbody th').first().textContent(), 'LG-022T BORNEMISSZA', 'sorted by AP, highest first');
  for (const [chip, n] of [['Melee weapons', 13], ['Back weapons', 40], ['Shields', 7]]) {
    await page.click(`.ac6-spec-chips button:has-text("${chip}")`);
    assert.equal(await page.locator('.ac6-spec tbody tr').count(), n, chip + ' rows');
  }
  await page.fill('#ac6-q', 'pile bunker');
  assert.equal(await page.locator('.ac6-spec tbody tr').count(), 0, 'shields tab has no pile bunker');
  await page.click('.ac6-spec-chips button:has-text("Melee weapons")');
  assert.equal(await page.locator('.ac6-spec tbody tr').count(), 1, 'filter carries across tabs');
  await page.fill('#ac6-q', '');
  assert.match(await page.textContent('.ac6-source'), /CC BY-SA 3\.0/);
  assert.equal(await page.locator('.ac6-source a[target="_blank"][rel~="noopener"]').count(), 4);
  // The YouTube AC6 card links here
  await page.goto(pageUrl + '#youtube');
  await page.click('[data-ac6-open]');
  await page.waitForFunction(() => location.hash === '#entertainment');
  await page.waitForSelector('#ac6-guide', { state: 'visible', timeout: 5000 });
  await page.evaluate(() => localStorage.removeItem('secondbrain.ac6Build'));
}

// ---------------- Today's rings and the "new version" bar ----------------
{
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(pageUrl + '#today');
  await page.waitForSelector('#day-rings .dring');
  assert.equal(await page.locator('#day-rings .dring').count(), 3, 'three rings: tasks, focus, Top 3');
  await page.evaluate(() => {
    const t = newTask({ text: 'ring task' }); t.done = true; t.doneAt = Date.now(); state.tasks.push(t);
    state.focus = { date: dateKey(), sessions: 1, minutes: 60 };
    state.top3 = { date: dateKey(), items: ['a', 'b', ''], done: [true, false, false] };
    commit();
  });
  const doneToday = await page.evaluate(() => state.tasks.filter((t) => t.done && t.doneAt && dateKey(new Date(t.doneAt)) === dateKey()).length);
  assert.equal(await page.textContent('#dring-tasks .dring-val'), String(doneToday));
  assert.equal(await page.textContent('#dring-focus .dring-val'), '1h', 'focus ring shows 60 minutes as 1h');
  assert.equal(await page.textContent('#dring-top3 .dring-val'), '1/2', 'Top 3 counts only the priorities that were set');
  assert.equal(await page.locator('#dring-focus .dring-fill').evaluate((c) => c.style.strokeDashoffset), '50', 'focus ring half full (60 of 120 min)');
  assert.match(await page.getAttribute('#day-rings', 'aria-label'), /60 of 120 focus minutes/);
  await page.evaluate(() => { state.tasks = state.tasks.filter((t) => t.text !== 'ring task'); commit(); });
  // Rolling numbers keep the real number as the text
  await page.evaluate(() => { state.focus.minutes = 45; commit(); });
  assert.equal(await page.textContent('#focus-minutes'), '45');
  assert.ok(await page.locator('#focus-minutes .odo-d').count() === 2, 'focus minutes roll digit by digit');
  // Ring celebration: sparks when a ring fills
  await page.evaluate(() => { state.focus.minutes = 130; commit(); });
  assert.ok(await page.locator('#dring-focus .dring-spark').count() > 0, 'a ring that reaches its goal throws sparks');
  await page.evaluate(() => { state.focus = { date: dateKey(), sessions: 0, minutes: 0 }; commit(); });
  // Typewriter greeting ran once today on this device
  assert.equal(await page.evaluate(() => localStorage.getItem('secondbrain.greetTyped')), await page.evaluate(() => dateKey()));
  assert.ok((await page.textContent('#greeting')).startsWith('Good'));
  // Spotlight: the card under the mouse lights up
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('.today-focus').scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(300);
  const box = await page.locator('.today-focus').boundingBox();
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.waitForSelector('.today-focus.lit');
  // Animated border while the focus timer runs
  await page.click('#timer-start');
  assert.ok(await page.locator('.today-focus.running').count() === 1, 'focus card gets the travelling border');
  await page.click('#timer-start');
  assert.equal(await page.locator('.today-focus.running').count(), 0);
  await page.click('#timer-reset');
  // Task list motion: a finished task slides away, then is gone
  await page.evaluate(() => { taskFilter = 'all'; state.tasks.push(newTask({ text: 'Slide away' })); commit(); });
  await page.locator('#task-list li', { hasText: 'Slide away' }).locator('input[type=checkbox]').click();
  assert.equal(await page.locator('#task-list li.leaving', { hasText: 'Slide away' }).count(), 1, 'the finished task slides out');
  await page.waitForSelector('#task-list li.leaving', { state: 'detached', timeout: 3000 });
  await page.evaluate(() => { state.tasks = state.tasks.filter((t) => t.text !== 'Slide away'); taskFilter = 'today'; commit(); });
  // The bar that offers to reload when a new version has been installed
  await page.evaluate(() => showUpdateBar());
  await page.waitForSelector('#update-bar.show');
  assert.match(await page.textContent('#update-bar'), /new version/i);
  await page.evaluate(() => showUpdateBar());
  assert.equal(await page.locator('#update-bar').count(), 1, 'shown once');
  await page.click('#update-bar .update-close');
  assert.equal(await page.locator('#update-bar').count(), 0, 'Later hides it');
}

// ---------------- Insights page (insights.js) ----------------
{
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto(pageUrl + '#insights');
  await page.waitForSelector('#view-insights:not([hidden])');
  assert.ok(await page.isVisible('.nav a[data-view="insights"].active'), 'Insights is in the menu and marked current');
  assert.ok(await page.isHidden('#nav-more'), 'the phone-only More button stays hidden on PC');
  assert.equal(await page.locator('#ins-stats .ins-stat').count(), 5);
  assert.ok(await page.locator('#ins-root.ins-anim').count() === 1, 'charts draw themselves when Insights opens');
  assert.equal(await page.getAttribute('#ins-trend .ins-line', 'pathLength'), '1');
  // Known history: 3 tasks done today, 2 done 10 days ago (inside 4 weeks, outside 7 days), focus log for today
  const base = await page.evaluate(() => {
    const before = state.tasks.filter((t) => t.done && t.doneAt && t.doneAt > Date.now() - 28 * 864e5).length;
    const mk = (text, daysAgo, area) => { const t = newTask({ text, area }); t.done = true; t.doneAt = Date.now() - daysAgo * 864e5; return t; };
    state.tasks.push(mk('ins a', 0, 'work'), mk('ins b', 0, 'work'), mk('ins c', 0, 'home'), mk('ins d', 10, 'family'), mk('ins e', 10, ''));
    commit();
    return before;
  });
  await page.click('#ins-range [data-r="28"]');
  assert.equal(await page.textContent('#ins-stat-tasks .ins-stat-val'), String(base + 5));
  await page.click('#ins-range [data-r="7"]');
  assert.ok(await page.locator('#ins-range [data-r="7"]').evaluate((b) => b.classList.contains('active')));
  assert.match(await page.textContent('.ins-sub'), /last 7 days/);
  assert.equal(await page.evaluate(() => localStorage.getItem('secondbrain.insightsRange')), '7', 'range remembered on this device');
  assert.ok(+(await page.textContent('#ins-stat-tasks .ins-stat-val')) >= 3);
  assert.ok(await page.locator('#ins-trend svg .ins-line').count() === 1 && await page.locator('#ins-trend svg .ins-line-prev').count() === 1);
  assert.match(await page.textContent('#ins-areas'), /Work/);
  assert.equal(await page.locator('#ins-hours rect').count(), 24);
  assert.match(await page.textContent('#ins-hours-note'), /Most productive/);
  assert.equal(await page.locator('#ins-weekdays tr').count(), 7);
  await page.click('#ins-metric [data-m="focus"]');
  assert.match(await page.textContent('#ins-trend-note'), /of focus/);
  await page.hover('#ins-trend svg', { position: { x: 200, y: 80 } });
  assert.ok(await page.isVisible('.ins-tip'), 'hovering the chart shows the day and value');
  await page.click('#ins-metric [data-m="tasks"]');
  await page.click('#ins-range [data-r="28"]');
  await page.evaluate(() => { state.tasks = state.tasks.filter((t) => !/^ins [a-e]$/.test(t.text)); commit(); });
}

// ---------------- Planning tools (plan.js): estimates, Undo, Timeline, Workload, status, search, accents ----------------
{
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(pageUrl + '#today');
  await page.waitForSelector('#view-today:not([hidden])');
  await page.evaluate(() => {
    const k = (n) => dateKey(addDays(new Date(), n));
    const st = (id, text, who, s, e, est) => ({ id, text, who, start: k(s), due: k(e), est, done: false, doneAt: 0 });
    state.projects.push({ id: 'pl1', title: 'Plan test', area: 'work', status: 'doing', priority: 'normal', due: k(30), goal: '', people: [{ id: 'pp1', name: 'Ana', role: '' }], notes: [], createdAt: Date.now(), updatedAt: 0, doneAt: 0,
      steps: [st('s1', 'Draft plan', 'Me', 0, 2, 2400), st('s2', 'Review plan', 'Ana', 3, 4, 120), st('s3', 'Old step', 'Me', -5, -2, 60)] });
    commit();
  });
  // Estimates: picker on the add form, chip on the task
  assert.equal(await page.locator('#task-est option').count(), 15);
  await page.fill('#task-text', 'Estimate me');
  await page.selectOption('#task-est', '90');
  await page.click('#task-form button[type=submit]');
  await page.click('#task-filters [data-filter="all"]');
  assert.equal(await page.locator('#task-list li', { hasText: 'Estimate me' }).locator('.est-chip').textContent(), '1.5 h');
  // Delete with Undo
  await page.locator('#task-list li', { hasText: 'Estimate me' }).locator('button[aria-label="Delete task"]').click();
  await page.waitForSelector('#undo-bar.show');
  assert.equal(await page.textContent('#undo-msg'), 'Task deleted');
  await page.click('#undo-btn');
  assert.equal(await page.evaluate(() => state.tasks.filter((t) => t.text === 'Estimate me' && t.est === 90).length), 1, 'Undo brings the task back');
  // Calm status line: the late step, and being over on a day
  assert.match(await page.textContent('#plan-status'), /Old step \d+ days? late/);
  assert.match(await page.textContent('#plan-status'), /You.re over/);

  // Timeline: bars for dated steps; arrow keys move, later steps follow, Undo restores
  await page.goto(pageUrl + '#projects');
  await page.click('#proj-views [data-pview="timeline"]');
  await page.waitForSelector('#proj-timeline:not([hidden]) .tl-bar');
  assert.equal(await page.locator('#proj-timeline .tl-row', { hasText: 'Plan test' }).locator('.tl-bar').count(), 3);
  assert.ok(await page.locator('#proj-timeline .tl-row', { hasText: 'Plan test' }).locator('.tl-flag.risk').count() === 1, 'a late step marks the project at risk');
  await page.locator('.tl-bar', { hasText: 'Draft plan' }).focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  let steps = await page.evaluate(() => getProject('pl1').steps.map((s) => [s.start, s.due]));
  const k = (n) => page.evaluate((n) => dateKey(addDays(new Date(), n)), n);
  assert.deepEqual(steps[0], [await k(0), await k(4)], 'Shift+arrow makes it longer');
  assert.deepEqual(steps[1], [await k(5), await k(6)], 'the next step moved along');
  assert.match(await page.textContent('#undo-msg'), /Draft plan now runs .* 1 later step moved too/);
  await page.click('#undo-btn');
  steps = await page.evaluate(() => getProject('pl1').steps.map((s) => [s.start, s.due]));
  assert.deepEqual(steps[1], [await k(4), await k(5)], 'Undo reverses the last change: the follower goes back one day');
  assert.equal(steps[0][1], await k(3));
  await page.evaluate(() => { const p = getProject('pl1'); const k = (n) => dateKey(addDays(new Date(), n)); p.steps[0].due = k(2); p.steps[1].start = k(3); p.steps[1].due = k(4); commit(); });
  // Dragging a bar with the mouse moves it
  const bar = page.locator('.tl-bar', { hasText: 'Review plan' });
  const bb = await bar.boundingBox();
  const dayW = (await page.locator('#proj-timeline .tl-track').first().boundingBox()).width / 28;
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.mouse.down();
  await page.mouse.move(bb.x + bb.width / 2 + dayW * 2, bb.y + bb.height / 2, { steps: 6 });
  await page.mouse.up();
  assert.equal(await page.evaluate(() => getProject('pl1').steps[1].start), await k(5), 'dragged two days later');
  assert.equal(await page.locator('#project-dialog[open]').count(), 0, 'a drag does not open the project');

  // Workload: over-capacity days in red; hand a step to someone with room
  await page.click('#proj-views [data-pview="workload"]');
  await page.waitForSelector('#proj-workload:not([hidden]) .wl-grid');
  assert.doesNotMatch(await page.textContent('#proj-workload'), /\bnull\b/, 'no stray "null" text in the workload grid');
  assert.ok(await page.locator('.wl-cell.over').count() >= 1, '40 h over 3 days is over 8 h a day');
  const me = page.locator('.wl-cell.over[aria-label^="Me,"]').first();
  await me.click();
  assert.match(await page.textContent('.wl-detail .wl-big'), /h over/);
  await page.locator('.wl-detail li', { hasText: 'Draft plan' }).locator('select.wl-hand').selectOption('Ana');
  assert.equal(await page.evaluate(() => getProject('pl1').steps[0].who), 'Ana');
  assert.match(await page.textContent('#undo-msg'), /Draft plan handed to Ana/);
  await page.click('#undo-btn');
  assert.equal(await page.evaluate(() => getProject('pl1').steps[0].who), 'Me');
  await page.fill('.wl-cap', '12');
  await page.dispatchEvent('.wl-cap', 'change');
  assert.equal(await page.evaluate(() => state.settings.dayHours), 12);
  await page.evaluate(() => { state.settings.dayHours = 8; commit(); });

  // Search everything: Ctrl+/ opens, Enter opens the result
  await page.keyboard.press('Control+/');
  await page.waitForSelector('#search-dialog[open]');
  await page.fill('#search-input', 'review pl');
  assert.equal(await page.locator('#search-results li[role=option]').first().locator('strong').textContent(), 'Review plan');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#project-dialog[open]');
  assert.equal(await page.inputValue('#pd-title'), 'Plan test');
  await page.click('#pd-body .pd-head button[aria-label="Close"]');
  await page.click('.search-open >> nth=0');
  await page.fill('#search-input', 'insig');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#view-insights:not([hidden])');

  // Accent colors: per device, on top of the theme
  await page.click('#theme-toggle');
  await page.click('#accent-options [data-accent="mint"]');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.accent), 'mint');
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#34d399');
  await page.click('#accent-options [data-accent=""]');
  assert.equal(await page.evaluate(() => 'accent' in document.documentElement.dataset), false);
  await page.click('#theme-dialog button[value="done"]');
  if (shots) await page.screenshot({ path: path.join(shots, 'plan.png') });
  await page.evaluate(() => { state.projects = state.projects.filter((p) => p.id !== 'pl1'); state.tasks = state.tasks.filter((t) => t.text !== 'Estimate me'); commit(); });
}

// ---------------- Mind Map → Hub (hub.js): network, focus panel, people × projects ----------------
{
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(pageUrl + '#today');
  await page.evaluate(() => {
    const k = (n) => dateKey(addDays(new Date(), n));
    state.projects.push({ id: 'hb1', title: 'Hub test', area: 'home', status: 'doing', priority: 'normal', due: k(20), goal: '', people: [{ id: 'hp1', name: 'Rui', role: '' }, { id: 'hp2', name: 'Sam', role: '' }], notes: [], createdAt: Date.now(), updatedAt: 0, doneAt: 0,
      steps: [{ id: 'h1', text: 'Late hub step', who: 'Rui', start: k(-4), due: k(-2), est: 60, done: false, doneAt: 0 }, { id: 'h2', text: 'Unowned hub step', who: '', start: '', due: k(9), est: 0, done: false, doneAt: 0 }] });
    state.notes.push({ id: 'hbn', title: 'Hub test notes', body: 'About the Late hub step', tags: [], type: 'project', pinned: false, createdAt: Date.now(), updatedAt: Date.now() });
    commit();
  });
  await page.click('.nav a[data-view="mindmap"]');
  await page.click('#mm-modes [data-mmode="hub"]');
  await page.waitForSelector('#mm-hub:not([hidden]) .hb-svg');
  assert.ok(await page.locator('#mm-grid').isHidden(), 'the Orbit/Tree canvas steps aside');
  assert.ok(await page.locator('.hb-cluster').count() >= 2, 'clusters around the core');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('secondbrain.mmap')).mode), 'hub', 'Hub is remembered');
  // By project: the project's cluster, then focus on it
  await page.click('.hb-group button:has-text("By project")');
  await page.locator('.hb-cluster', { hasText: 'Hub test' }).locator('.hb-hubdot').click();
  assert.match(await page.textContent('.hb-f-head h3'), /Hub test/);
  assert.equal(await page.locator('.hb-findings li', { hasText: 'Late hub step' }).locator('.hb-badge.late').count(), 1, 'the late step is a finding');
  assert.equal(await page.locator('.hb-findings li', { hasText: 'Unowned hub step' }).count(), 1, 'a step with nobody on it is flagged');
  assert.ok(await page.locator('.hb-diag .hb-dnode', { hasText: 'Rui' }).count() === 1, 'the diagram shows who is involved');
  // A dot: its own connections, including a note that mentions it
  await page.locator('.hb-cluster', { hasText: 'Hub test' }).locator('.hb-dot.late').click({ force: true });
  assert.match(await page.textContent('.hb-f-head h3'), /Late hub step\s*Late/);
  assert.ok(await page.locator('.hb-diag .hb-dnode', { hasText: 'Hub test notes' }).count() === 1);
  await page.locator('.hb-diag .hb-dnode', { hasText: 'Hub test' }).first().click();
  await page.waitForSelector('#project-dialog[open]');
  await page.click('#pd-body .pd-head button[aria-label="Close"]');
  // People × projects
  const row = page.locator('.hb-matrix tbody tr', { hasText: 'Rui' });
  assert.match(await row.locator('.hb-chip.late').textContent(), /1 · 1 late/);
  assert.equal(await page.locator('.hb-matrix tbody tr', { hasText: 'Sam' }).locator('.hb-chip.member').count(), 1, 'on the team with nothing open');
  await row.locator('.hb-chip.late').click();
  await page.waitForSelector('#project-dialog[open]');
  await page.click('#pd-body .pd-head button[aria-label="Close"]');
  if (shots) await page.screenshot({ path: path.join(shots, 'hub.png'), fullPage: true });
  // Back to Orbit
  await page.click('#mm-modes [data-mmode="orbit"]');
  assert.ok(await page.locator('#mm-hub').isHidden());
  assert.ok(await page.locator('#mm-grid').isVisible());
  await page.evaluate(() => { state.projects = state.projects.filter((p) => p.id !== 'hb1'); state.notes = state.notes.filter((n) => n.id !== 'hbn'); commit(); localStorage.removeItem('secondbrain.hubgroup'); });
}

// ---------------- Appointments: two reminders, travel, clashes, reschedule ----------------
{
  await page.goto(pageUrl + '#today');
  const r = await page.evaluate(() => {
    const day = dateKey(addDays(new Date(), 3));
    const t = newTask({ text: 'ApptTest checkup', due: day, time: '15:00', remind: 60, appt: { type: 'medical', dur: 60, travel: 30, remind2: 1440 } });
    state.tasks.push(t);
    state.schedule.push({ id: 'apb1', date: day, time: '14:45', label: 'ApptTest call' });
    const times = reminderTimes(t);
    const first = reminderAt(t);
    t.reminded = String(first); // the day-before reminder fired
    const second = reminderAt(t);
    t.reminded = String(second);
    const after = reminderAt(t);
    const clash = apptClashes(t);
    const spawn = (() => { t.repeat = 'halfyearly'; t.repeatDay = Number(day.slice(8)); t.appt.prep = [{ t: 'Card', d: true }]; return stepDate(day, 'halfyearly', t.repeatDay); })();
    commit();
    return { n: times.length, order: first < second, after: after === second, clash, spawn, day };
  });
  assert.equal(r.n, 2, 'an appointment has two reminder times');
  assert.ok(r.order, 'the day-before reminder comes first');
  assert.ok(r.after, 'after both fire, nothing fires again');
  assert.ok(r.clash.some((c) => c.startsWith('ApptTest call')), 'a call inside the travel window is a clash');
  assert.equal(r.spawn.slice(5, 7), String(((Number(r.day.slice(5, 7)) + 5) % 12) + 1).padStart(2, '0'), 'every 6 months');
  // completing a repeating appointment makes the next one, with a fresh prep list
  await page.evaluate(() => { const t = state.tasks.find((x) => x.text === 'ApptTest checkup'); setTaskDone(t, true); commit(); });
  const next = await page.evaluate(() => state.tasks.find((x) => x.text === 'ApptTest checkup' && !x.done));
  assert.ok(next && next.appt && next.appt.prep.every((p) => !p.d), 'next appointment keeps its details with a fresh prep list');
  // the editor shows the appointment fields and the clash
  await page.evaluate(() => { const t = state.tasks.find((x) => x.text === 'ApptTest checkup' && x.done); t.done = false; openTask(t.id); });
  assert.equal(await page.textContent('#task-dialog-title'), 'Edit appointment');
  assert.ok(await page.isVisible('#te-appt-fields'));
  assert.match(await page.textContent('#te-clash'), /Overlaps ApptTest call/);
  assert.match(await page.textContent('#te-hint'), /Leave by/);
  await page.fill('#te-prep-add', 'Bring glasses'); await page.press('#te-prep-add', 'Enter');
  await page.click('#task-edit-form button[type="submit"]');
  assert.ok(await page.evaluate(() => state.tasks.some((x) => x.text === 'ApptTest checkup' && x.appt.prep.some((p) => p.t === 'Bring glasses'))), 'prep item saved');
  // turning a task into an appointment in the editor
  await page.evaluate(() => { const t = newTask({ text: 'ApptTest physio', due: dateKey(), time: '23:00' }); state.tasks.push(t); commit(); openTask(t.id); });
  await page.check('#te-is-appt');
  assert.equal(await page.inputValue('#te-appt-type'), 'medical', 'physio is read as medical');
  await page.click('#task-edit-form button[type="submit"]');
  assert.ok(await page.evaluate(() => !!state.tasks.find((x) => x.text === 'ApptTest physio').appt));
  // on the day strip it gets its real length; travel shows as its own lead-in
  await page.evaluate(() => { const t = state.tasks.find((x) => x.text === 'ApptTest physio'); t.appt.travel = 20; t.time = '22:00'; commit(); });
  assert.equal(await page.locator('#dl-track .dl-item.appt', { hasText: 'ApptTest physio' }).count(), 1);
  assert.equal(await page.locator('#dl-track .dl-item.travel').count() >= 1, true, 'travel lead-in shown');
  await page.evaluate(() => { state.tasks = state.tasks.filter((x) => !/^ApptTest/.test(x.text)); state.schedule = state.schedule.filter((b) => b.id !== 'apb1'); commit(); });
}

// ---------------- Timeline as a Gantt: links, milestones, critical path, saved plan ----------------
{
  await page.goto(pageUrl + '#projects');
  const g = await page.evaluate(() => {
    const k = (n) => dateKey(addDays(new Date(), n));
    state.projects.push({ id: 'gt1', title: 'GanttTest', area: 'work', status: 'doing', priority: 'normal', due: '', goal: '', people: [], notes: [], createdAt: Date.now(), updatedAt: 0, doneAt: 0,
      steps: [
        { id: 'gs1', text: 'GT first', who: '', start: k(0), due: k(2), est: 0, done: false, doneAt: 0 },
        { id: 'gs2', text: 'GT second', who: '', start: k(3), due: k(5), est: 0, done: false, doneAt: 0, after: 'gs1' },
        { id: 'gs3', text: 'GT milestone', who: '', start: k(6), due: k(6), est: 0, done: false, doneAt: 0, after: 'gs2', ms: true },
        { id: 'gs4', text: 'GT side', who: '', start: k(1), due: k(1), est: 0, done: false, doneAt: 0 },
      ] });
    commit(); PV.view = 'timeline'; TL.crit = true; renderProjects();
    return [...criticalIds(getProject('gt1'))];
  });
  assert.deepEqual(g.sort(), ['gs1', 'gs2', 'gs3'], 'critical path follows the links back from the last step');
  await page.waitForTimeout(150);
  assert.equal(await page.locator('#proj-timeline .tl-links path.tl-link').count() >= 2, true, 'link arrows drawn');
  assert.equal(await page.locator('#proj-timeline .tl-bar.ms', { hasText: 'GT milestone' }).count(), 1, 'milestone drawn as a diamond');
  assert.equal(await page.locator('#proj-timeline .tl-bar.crit').count() >= 3, true, 'critical steps highlighted');
  // moving the first step later pushes the linked steps along
  await page.locator('#proj-timeline .tl-bar', { hasText: 'GT first' }).focus();
  await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('Shift+ArrowRight');
  const after = await page.evaluate(() => { const p = getProject('gt1'); const s = (id) => p.steps.find((x) => x.id === id); return { f: s('gs1').due, s2: s('gs2').start, ok: !linkBroken(p, s('gs2')) && !linkBroken(p, s('gs3')) }; });
  assert.ok(after.s2 > after.f && after.ok, 'linked steps start after the step they wait for');
  // saved plan: drift shows as ghost bars and "behind plan"
  await page.evaluate(() => { savePlan([getProject('gt1')]); });
  await page.evaluate(() => { const p = getProject('gt1'); const s = p.steps.find((x) => x.id === 'gs4'); s.start = s.due = dateKey(addDays(parseDateKey(s.due), 3)); commit(); });
  assert.equal(await page.locator('#proj-timeline .tl-base').count() >= 1, true, 'saved plan shown as ghost bars');
  assert.match(await page.textContent('#proj-timeline'), /3d behind plan/);
  // a link that runs backwards is flagged
  await page.evaluate(() => { const p = getProject('gt1'); const s = p.steps.find((x) => x.id === 'gs2'); s.start = p.steps[0].start; commit(); });
  assert.match(await page.textContent('#proj-timeline'), /Order clash/);
  // the project dialog can't make a loop
  assert.equal(await page.evaluate(() => waitsOn(getProject('gt1'), 'gs3', 'gs1')), true);
  await page.evaluate(() => { state.projects = state.projects.filter((p) => p.id !== 'gt1'); PV.view = 'board'; TL.crit = false; commit(); });
}

// ---------------- Class calendar import: CSV, .ics and PDF ----------------
{
  await page.goto(pageUrl + '#calendar');
  const csv = 'Date,Start,End,Course,Description,Location,Type\n2027-01-12,10:00,11:15,HIST 210,Week 1: Rome,Room 204,Lecture\n1/26/2027,10:00 AM,11:15 AM,HIST 210,"Essay 1, draft",Room 204,Assignment\n02/23/2027,,,HIST 210,Final exam,Hall B,Exam\n';
  await page.setInputFiles('#school-file', { name: 'hist.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.waitForSelector('#school-dialog[open]');
  assert.match(await page.textContent('#school-summary'), /3 dated items .* 1 class, 1 due date, 1 exam/);
  assert.equal(await page.locator('#school-rows .sc-row').count(), 3);
  // untick the first row: it is left out
  await page.locator('#school-rows .sc-row').first().locator('input[type="checkbox"]').uncheck();
  assert.equal(await page.textContent('#school-add'), 'Add 2 items');
  await page.click('#school-add');
  const r1 = await page.evaluate(() => ({ school: state.school.length, tasks: state.tasks.filter((t) => /^HIST 210/.test(t.text)).map((t) => [t.text, t.due, t.time, t.remind]) }));
  assert.equal(r1.school, 0, 'exam and due date became tasks');
  assert.deepEqual(r1.tasks.sort(), [['HIST 210 · Essay 1, draft', '2027-01-26', '10:00', 1440], ['HIST 210 · Final exam', '2027-02-23', '', 1440]]);
  // .ics with a weekly repeat, a skipped date and an all-day range
  const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20270111T140000\r\nDTEND:20270111T145000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6\r\nEXDATE:20270118T140000\r\nSUMMARY:MATH 150 Calculus\r\nLOCATION:Hall 3\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20270301\r\nDTEND;VALUE=DATE:20270303\r\nSUMMARY:Reading days\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART:20270115T153000\r\nDTEND:20270115T163000\r\nSUMMARY:4-H Forestry talk\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART:20270116T090000\r\nSUMMARY:Unit 3 quiz\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  await page.setInputFiles('#school-file', { name: 'math.ics', mimeType: 'text/calendar', buffer: Buffer.from(ics) });
  await page.waitForSelector('#school-dialog[open]');
  assert.match(await page.textContent('#school-summary'), /5 classes, 1 school event, 1 exam, 2 days with no class/);
  assert.match(await page.textContent('#school-summary'), /1 school event/, 'a one-off timed item imports as an event');
  assert.match(await page.textContent('#school-summary'), /1 exam\b/, 'keywords still win over the time');
  await page.click('#school-add');
  const r2 = await page.evaluate(() => state.school.map((x) => x.date + ' ' + x.time + ' ' + x.kind));
  assert.ok(!r2.some((x) => x.startsWith('2027-01-18')), 'the skipped date stays out');
  assert.ok(r2.includes('2027-01-27 14:00 class') && r2.includes('2027-03-02  break'));
  // shows on the calendar and in the day panel
  await page.evaluate(() => { calMonth = new Date(2027, 0, 1); calSelected = '2027-01-13'; renderCalendar(); });
  assert.equal(await page.locator('#cal-grid .cal-item.school').count() >= 5, true);
  assert.match(await page.textContent('#cal-school-list'), /MATH 150 Calculus.*until 2:50 PM.*Hall 3/);
  // and on the Your day strip on that date
  assert.ok(await page.evaluate(() => daylineItems('2027-01-13').some((i) => i.kind === 'class' && /MATH 150/.test(i.label) && i.end - i.start === 50)));
  // a PDF calendar (made here by the browser)
  const pp = await ctx.newPage();
  await pp.setContent('<h1>BIO 101 Calendar, Spring 2027</h1><table><tr><td>Mon, Jan 11, 2027</td><td>Lecture 1: Cells</td><td>9:00-9:50 AM</td></tr><tr><td>Wed, Feb 17</td><td>Midterm exam</td><td>9:00-10:15 AM</td></tr><tr><td>Mar 8-12</td><td>Spring break</td><td></td></tr></table>');
  const pdf = await pp.pdf({ format: 'Letter' }); await pp.close();
  await page.setInputFiles('#school-file', { name: 'bio.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.waitForSelector('#school-dialog[open]', { timeout: 20000 });
  const rows = await page.evaluate(() => SC.rows.map((r) => [r.date, r.time, r.end, r.kind].join(' ')));
  assert.deepEqual(rows.slice(0, 2), ['2027-01-11 09:00 09:50 class', '2027-02-17 09:00 10:15 exam']);
  assert.equal(rows.filter((r) => r.endsWith('break')).length, 5, 'a date range becomes one row per day');
  await page.click('#school-cancel');
  // remove a whole import, with undo
  await page.locator('#school-imports button', { hasText: 'Remove all' }).first().click();
  assert.equal(await page.evaluate(() => state.school.length), 0);
  await page.click('#undo-btn');
  assert.equal(await page.evaluate(() => state.school.length), 8);
  await page.evaluate(() => { state.school = []; state.tasks = state.tasks.filter((t) => !/^(HIST 210|Unit 3 quiz)/.test(t.text)); calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1); calSelected = dateKey(); commit(); });
}

// ---------------- Entertainment: one menu item, tabs, Videos kept on this device ----------------
{
  assert.equal(await page.locator('.nav a[data-view="music"], .nav a[data-view="youtube"]').count(), 0, 'Music and YouTube moved under Entertainment');
  await page.click('.nav a[data-view="entertainment"]');
  assert.ok(await page.isVisible('#view-entertainment #ent-tabs a.on[href="#entertainment"]'));
  for (const v of ['music', 'clips', 'youtube', 'entertainment']) {
    await page.click(`#ent-tabs a[href="#${v}"]`);
    await page.waitForSelector(`#view-${v}`, { state: 'visible', timeout: 5000 });
    assert.ok(await page.isVisible(`#view-${v} #ent-tabs a.on[href="#${v}"]`), v + ' tab marked');
    assert.ok(await page.isVisible('.nav a[data-view="entertainment"].active'), 'menu item stays current on ' + v);
  }
  // Videos: add two (made here by the browser), play one, resume point, rename, remove
  await page.click('#ent-tabs a[href="#clips"]');
  await page.waitForFunction(() => CL.tried);
  const webm = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d');
    const rec = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' }); const parts = []; rec.ondataavailable = (e) => parts.push(e.data);
    rec.start(); const t0 = performance.now();
    await new Promise((r) => { (function f() { const t = performance.now() - t0; g.fillStyle = `hsl(${t / 8},70%,45%)`; g.fillRect(0, 0, 320, 180); if (t < 1500) requestAnimationFrame(f); else r(); })(); });
    rec.stop(); await new Promise((r) => (rec.onstop = r));
    return Array.from(new Uint8Array(await new Blob(parts).arrayBuffer()));
  });
  await page.setInputFiles('#cl-files', [
    { name: 'Skate_park_jump.webm', mimeType: 'video/webm', buffer: Buffer.from(webm) },
    { name: 'Beach-sunset.webm', mimeType: 'video/webm', buffer: Buffer.from(webm) },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a video') },
  ]);
  await page.waitForFunction(() => CL.list.length === 2, null, { timeout: 15000 });
  assert.deepEqual((await page.locator('#cl-grid .cl-name').allTextContents()).sort(), ['Beach-sunset', 'Skate park jump']);
  assert.ok(await page.evaluate(() => CL.list.every((m) => m.thumb.startsWith('data:image/jpeg'))), 'each video gets a still');
  await page.locator('#cl-grid .cl-card', { hasText: 'Skate park jump' }).locator('.cl-thumb').click();
  await page.waitForFunction(() => { const v = document.querySelector('#cl-video'); return v.src.startsWith('blob:') && v.readyState >= 1; });
  assert.equal(await page.textContent('#cl-now'), 'Skate park jump');
  await page.selectOption('#cl-speed', '1.5');
  assert.equal(await page.evaluate(() => document.querySelector('#cl-video').playbackRate), 1.5);
  await page.click('#cl-loop');
  assert.equal(await page.evaluate(() => document.querySelector('#cl-video').loop), true);
  // starting a video pauses the music player
  assert.ok(await page.evaluate(() => typeof clHushMusic === 'function'));
  // survives a reload (kept in IndexedDB)
  await page.reload(); await page.goto(pageUrl + '#clips');
  await page.waitForFunction(() => CL.list.length === 2);
  await page.locator('#cl-grid .cl-card', { hasText: 'Skate park jump' }).getByRole('button', { name: 'Rename' }).click();
  await page.fill('#cl-grid .cl-rename', 'Ollie at the park'); await page.press('#cl-grid .cl-rename', 'Enter');
  await page.waitForFunction(() => CL.list.some((m) => m.title === 'Ollie at the park'));
  await page.fill('#cl-filter', 'ollie');
  assert.equal(await page.locator('#cl-grid .cl-card').count(), 1);
  await page.fill('#cl-filter', '');
  for (const n of ['Ollie at the park', 'Beach-sunset']) {
    await page.locator('#cl-grid .cl-card', { hasText: n }).locator('button[aria-label^="Remove"]').click();
    await page.click('#confirm-ok');
  }
  await page.waitForFunction(() => CL.list.length === 0);
  await page.reload(); await page.goto(pageUrl + '#clips');
  await page.waitForFunction(() => CL.tried);
  assert.equal(await page.evaluate(() => CL.list.length), 0, 'removed videos stay removed');
  // YouTube account on a file:// page: setup shows, sign-in explains it needs the served dashboard
  await page.goto(pageUrl + '#youtube');
  assert.ok(await page.isVisible('#yta-setup'));
  assert.ok(await page.isDisabled('#yta-signin'), 'no sign-in until a client ID is saved');
  await page.fill('#yta-id', 'not an id'); await page.click('#yta-id-form button[type="submit"]');
  assert.equal(await page.evaluate(() => localStorage.getItem('secondbrain.ytClientId')), null);
  await page.fill('#yta-id', '123456789012-abc123def456.apps.googleusercontent.com'); await page.click('#yta-id-form button[type="submit"]');
  assert.ok(await page.isEnabled('#yta-signin'));
  await page.evaluate(() => localStorage.removeItem('secondbrain.ytClientId'));
  await page.goto(pageUrl + '#today');
}

// ---------------- YouTube account sign-in (served over http, fake Google) ----------------
{
  const root = path.join(here, '..');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const yctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' });
  const yp = await yctx.newPage();
  const yerr = []; yp.on('pageerror', (e) => yerr.push(e.message));
  let gisLoads = 0, apiAuth = '';
  await yp.route('https://accounts.google.com/gsi/client', (r) => { gisLoads++; r.fulfill({ contentType: 'text/javascript', body: `window.google = { accounts: { oauth2: {
    initTokenClient: (cfg) => ({ requestAccessToken: () => setTimeout(() => cfg.callback({ access_token: 'tok123', expires_in: 3599, scope: cfg.scope }), 10) }),
    hasGrantedAllScopes: (r, s) => r.scope === s, revoke: (t, cb) => { window.__revoked = t; cb && cb(); } } } };` }); });
  await yp.route('https://www.googleapis.com/youtube/v3/**', (r) => {
    const u = new URL(r.request().url()); apiAuth = r.request().headers()['authorization'] || '';
    const body = u.pathname.endsWith('/playlists') ? (u.searchParams.get('pageToken')
      ? { items: [{ id: 'PLbbbbbbbbbbbb2', snippet: { title: 'Late night drive', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/x/mq.jpg' } } }, contentDetails: { itemCount: 18 } }] }
      : { nextPageToken: 'p2', items: [{ id: 'PLaaaaaaaaaaaa1', snippet: { title: 'Workout mix', thumbnails: { medium: { url: 'https://evil.example/x.jpg' } } }, contentDetails: { itemCount: 42 } }] })
      : u.pathname.endsWith('/subscriptions') ? { items: [{ snippet: { title: 'Science Daily', resourceId: { channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa' }, thumbnails: {} } }] }
      : { items: [{ snippet: { title: 'Keith' }, contentDetails: { relatedPlaylists: { likes: 'LL' } } }] };
    r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  await yp.route(/i\.ytimg\.com|evil\.example|youtube-nocookie/, (r) => r.fulfill({ status: 204, body: '' }));
  await yp.goto(base + 'index.html#youtube');
  assert.equal(await yp.textContent('#yta-origin'), base.replace(/\/$/, ''), 'shows the address to add in Google Cloud');
  assert.equal(gisLoads, 0, 'Google sign-in code loads only when asked');
  await yp.fill('#yta-id', '123456789012-abc123def456.apps.googleusercontent.com'); await yp.click('#yta-id-form button[type="submit"]');
  await yp.click('#yta-signin');
  await yp.waitForFunction(() => document.querySelectorAll('#yta-playlists .yta-pl').length === 3);
  assert.equal(apiAuth, 'Bearer tok123');
  assert.deepEqual(await yp.locator('#yta-playlists .yta-pl-name').allTextContents(), ['Liked videos', 'Workout mix', 'Late night drive'], 'all pages of playlists, likes first');
  assert.match(await yp.textContent('#yta-status'), /Signed in as Keith/);
  assert.equal(await yp.getAttribute('#yta-playlists .yta-pl:nth-child(2) a[href^="https://music.youtube.com"]', 'href'), 'https://music.youtube.com/playlist?list=PLaaaaaaaaaaaa1');
  assert.equal(await yp.locator('#yta-playlists img[src*="evil.example"]').count(), 0, 'only YouTube image hosts are used');
  assert.equal(await yp.locator('#yta-subs .yta-sub').count(), 1);
  // the token is never written to storage
  assert.ok(await yp.evaluate(() => !JSON.stringify(localStorage).includes('tok123')), 'token stays in memory');
  // play a playlist in the built-in player
  await yp.locator('#yta-playlists .yta-pl', { hasText: 'Workout mix' }).locator('.yta-pl-art').click();
  assert.match(await yp.getAttribute('#player iframe', 'src'), /youtube-nocookie\.com\/embed\/videoseries\?list=PLaaaaaaaaaaaa1/);
  // sign out revokes; the list stays (saved names only) after a reload
  await yp.click('#yta-signout');
  assert.equal(await yp.evaluate(() => window.__revoked), 'tok123');
  await yp.reload();
  assert.match(await yp.textContent('#yta-status'), /Saved from your last sign-in/);
  assert.equal(await yp.locator('#yta-playlists .yta-pl').count(), 3);
  assert.deepEqual(yerr, []);
  await yctx.close(); server.close();
}

// ---------------- Work / Personal / All switch ----------------
{
  await page.goto(pageUrl + '#today');
  await page.evaluate(() => {
    state.tasks.push(newTask({ text: 'ScopeWorkTask', due: dateKey(), time: '10:00', area: 'work' }));
    state.tasks.push(newTask({ text: 'ScopeHomeTask', due: dateKey(), time: '11:00', area: 'home' }));
    state.tasks.push(newTask({ text: 'ScopeLooseTask', due: dateKey(), time: '12:00' }));
    state.schedule.push({ id: 'scb1', date: dateKey(), time: '15:00', label: 'ScopeWorkBlock', area: 'work' });
    commit();
  });
  const seg = page.locator('#scope-seg');
  assert.equal(await seg.getAttribute('role'), 'radiogroup');
  assert.equal(await seg.locator('[aria-checked="true"]').getAttribute('data-scope'), 'all', 'starts on All');
  const day = () => page.textContent('#dl-track');
  let t = await day();
  assert.ok(t.includes('ScopeWork') && t.includes('ScopeHome'), 'All shows both sides');
  await seg.locator('[data-scope="work"]').click();
  t = await day();
  assert.ok(t.includes('ScopeWorkTask') && t.includes('ScopeWorkBlock'), 'Work shows work items');
  assert.ok(!t.includes('ScopeHomeTask'), 'Work hides home items');
  assert.ok(t.includes('ScopeLooseTask'), 'items with no area show on both sides');
  assert.equal(await page.getAttribute('html', 'data-scope'), 'work');
  assert.equal(await page.evaluate(() => localStorage.getItem('secondbrain.scope')), 'work', 'saved on this device');
  // a task added while on Work becomes a work task
  assert.equal(await page.evaluate(() => newTask({ text: 'x' }).area), 'work');
  // arrow keys move between sides
  await seg.locator('[data-scope="work"]').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(() => scope), 'personal', 'arrow key: Personal');
  t = await day();
  assert.ok(t.includes('ScopeHomeTask') && !t.includes('ScopeWorkTask'), 'Personal hides work items');
  // projects follow the switch too
  assert.equal(await page.evaluate(() => visibleProjects().some((p) => p.area === 'work')), false, 'no work projects on Personal');
  // the setting survives a reload, then back to All
  await page.reload(); await page.waitForSelector('#scope-seg');
  assert.equal(await page.evaluate(() => scope), 'personal', 'kept after reload');
  await page.locator('#scope-seg [data-scope="all"]').click();
  await page.evaluate(() => { state.tasks = state.tasks.filter((x) => !/^Scope/.test(x.text)); state.schedule = state.schedule.filter((b) => b.id !== 'scb1'); commit(); });
}

// ---------------- Today timeline at night: no stray "null" ----------------
{
  await page.goto(pageUrl + '#today');
  const txt = await page.evaluate(() => {
    const Real = Date;
    class Night extends Real { constructor(...a) { if (a.length) super(...a); else { super(); this.setHours(3, 0, 0, 0); } } static now() { return new Night().getTime(); } }
    window.Date = Night;
    try { renderDayline(); return document.querySelector('#dl-track').textContent; } finally { window.Date = Real; renderDayline(); }
  });
  assert.doesNotMatch(txt, /\bnull\b/, 'the timeline before its first hour shows no "null"');
}

// ---------------- Journal (journal.js) ----------------
{
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(pageUrl + '#journal');
  await page.waitForSelector('#view-journal:not([hidden])');
  assert.ok(await page.isVisible('.nav a[data-view="journal"].active'), 'Journal is in the menu');
  assert.ok((await page.textContent('#jr-prompt')).length > 5, 'a writing prompt is offered');
  // Draft survives a reload (this device only)
  await page.fill('#jr-text', 'First thought of the day. #testing feels #good');
  await page.click('#jr-mood [aria-label="Good"]');
  await page.click('#jr-energy [aria-label="Lively"]');
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('#view-journal:not([hidden])');
  assert.equal(await page.inputValue('#jr-text'), 'First thought of the day. #testing feels #good');
  assert.equal(await page.getAttribute('#jr-mood [aria-label="Good"]', 'aria-checked'), 'true');
  // Save with Ctrl+Enter
  await page.focus('#jr-text');
  await page.keyboard.press('Control+Enter');
  const e = await page.evaluate(() => state.journal.find((x) => x.text.startsWith('First thought')));
  assert.equal(e.mood, 4); assert.equal(e.energy, 4);
  assert.equal(await page.inputValue('#jr-text'), '', 'composer clears');
  assert.equal(await page.evaluate(() => localStorage.getItem('secondbrain.journalDraft')), null, 'draft cleared after saving');
  assert.equal(await page.locator('#jr-stream .jr-entry', { hasText: 'First thought' }).locator('.jr-tag').count(), 2, '#tags become buttons');
  assert.match(await page.textContent('#jr-stream .jr-day-h >> nth=0'), /Today/);
  // Mood trend and tags
  assert.equal(await page.locator('#jr-chart .jr-line.mood').count(), 1);
  assert.match(await page.textContent('#jr-chart'), /Mood 4\.0/);
  // An older entry, a year ago today, for "On this day", and a tag filter
  await page.evaluate(() => { const y = new Date(); y.setFullYear(y.getFullYear() - 1); state.journal.push({ id: 'jr-old', at: y.getTime(), text: 'A year back. #good', prompt: '', mood: 5, energy: 2, createdAt: Date.now(), updatedAt: 0 }); commit(); });
  assert.match(await page.textContent('#jr-otd'), /1 year ago/);
  await page.click('#jr-tags button:has-text("#good")');
  assert.equal(await page.locator('#jr-stream .jr-entry').count(), 2);
  assert.match(await page.textContent('#jr-filter'), /2 entries tagged #good/);
  await page.fill('#jr-search', 'year back');
  assert.equal(await page.locator('#jr-stream .jr-entry').count(), 1);
  await page.click('#jr-filter button:has-text("Show all")');
  await page.click('#jr-otd .jr-otd-btn');
  await page.waitForSelector('#jr-stream .jr-entry.focus[data-id="jr-old"]');
  // Edit, then delete with Undo
  await page.locator('#jr-stream .jr-entry', { hasText: 'First thought' }).locator('button[aria-label="Edit entry"]').click();
  await page.fill('#jr-stream .jr-edit', 'First thought, edited.');
  await page.click('#jr-stream .jr-entry.editing button:has-text("Save")');
  assert.ok(await page.evaluate(() => state.journal.some((x) => x.text === 'First thought, edited.' && x.mood === 4)));
  await page.locator('#jr-stream .jr-entry', { hasText: 'First thought, edited.' }).locator('button[aria-label="Delete entry"]').click();
  assert.equal(await page.textContent('#undo-msg'), 'Journal entry deleted');
  await page.click('#undo-btn');
  assert.ok(await page.evaluate(() => state.journal.some((x) => x.text === 'First thought, edited.')));
  // Search everything finds journal entries
  await page.keyboard.press('Control+/');
  await page.fill('#search-input', 'year back');
  assert.equal(await page.locator('#search-results li[role=option] .sr-kind').first().textContent(), 'Journal');
  await page.keyboard.press('Escape');
  assert.doesNotMatch(await page.textContent('#jr-stream'), /\bnull\b/, 'no stray "null" text in the journal');
  if (shots) await page.screenshot({ path: path.join(shots, 'journal.png') });
  await page.evaluate(() => { state.journal = []; commit(); });
}

// ---------------- Workflow controls (flow.js): flags, filters, quick entry, automation ----------------
{
  await page.goto(pageUrl + '#today');
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await page.evaluate(() => {
    localStorage.removeItem('secondbrain.taskSlicers');
    const ago = (n) => Date.now() - n * 864e5;
    state.tasks.push(newTask({ text: 'FlowCall', due: dateKey(), priority: 'high', est: 30 }));
    const w = newTask({ text: 'FlowLease', due: dateKey() }); w.flag = { k: 'wait', who: 'Sam', since: ago(4), follow: dateKey(), why: 'Waiting for a reply' };
    const o = newTask({ text: 'FlowOrder', due: dateKey(addDays(new Date(), -2)) }); o.id = 'flow-order';
    const b = newTask({ text: 'FlowInstall', due: dateKey() }); b.flag = { k: 'block', by: 't:flow-order', since: ago(2), why: 'Parts or supplies' };
    state.tasks.push(w, o, b);
    state.projects.push(...normalize({ projects: [{ id: 'flowp', title: 'FlowGarage', status: 'doing', priority: 'high', area: 'home', createdAt: ago(9), updatedAt: ago(1),
      steps: [{ id: 'fs1', text: 'FlowSort', done: false, start: dateKey(), due: dateKey() },
        { id: 'fs2', text: 'FlowHaul', done: false, start: dateKey(), due: dateKey(addDays(new Date(), 2)), flag: { k: 'block', by: 's:flowp:fs1', since: ago(1) } }] }] }).projects);
    state.settings.auto = normAuto();
    commit();
    localStorage.removeItem('secondbrain.overdueOffer');
  });
  // the model survives normalize and junk is dropped
  const norm = await page.evaluate(() => normalize({ tasks: [{ id: 'n1', text: 'x', flag: { k: 'wait', who: 'A'.repeat(90), by: 'javascript:1', follow: 'soon' }, held: [{ k: 'nope' }, { k: 'block', from: 1, to: 5 }] }] }).tasks[0]);
  assert.equal(norm.flag.who.length, 60, 'who is capped');
  assert.equal(norm.flag.by, undefined, 'bad references are dropped');
  assert.equal(norm.flag.follow, undefined, 'bad dates are dropped');
  assert.equal(norm.held.length, 1, 'only valid history is kept');
  assert.deepEqual(await page.evaluate(() => normalize({ settings: { auto: { close: false } } }).settings.auto), { follow: true, unblock: true, close: false, overdue: true }, 'rule switches default on');

  // badges with age on the task rows, and the Stuck strip
  const leaseRow = page.locator('#task-list li', { hasText: 'FlowLease' });
  assert.match(await leaseRow.locator('.flag-badge.wait').textContent(), /Sam\s*4d/, 'waiting badge shows who and age');
  assert.match(await page.textContent('#stuck-strip'), /Stuck:.*blocked.*waiting.*oldest/, 'stuck strip counts');
  assert.match(await page.textContent('#stuck-strip'), /to follow up/, 'follow-up due is called out');
  // the follow-up rule fires once on the day and logs it (it runs at load and every minute)
  await page.evaluate(() => checkFollowUps());
  assert.ok(await page.evaluate(() => autoLog.some((e) => /Follow up with Sam/.test(e.text))), 'follow-up reminder logged');
  await page.evaluate(() => checkFollowUps());
  assert.equal(await page.evaluate(() => autoLog.filter((e) => /Follow up with Sam/.test(e.text)).length), 1, 'only once a day');

  // slicers: Waiting or blocked, with counts; remembered on this device; Clear
  const stuckSlicer = page.locator('#task-slicers .slicer', { hasText: 'Waiting or blocked' });
  await stuckSlicer.click();
  assert.equal(await stuckSlicer.getAttribute('aria-pressed'), 'true');
  let rows = await page.$$eval('#task-list li', (l) => l.map((x) => x.textContent));
  assert.ok(rows.every((r) => /FlowLease|FlowInstall/.test(r)) && rows.length === 2, 'only flagged tasks shown');
  assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('secondbrain.taskSlicers'))).stuck, true, 'kept on this device');
  await page.click('#task-slicers .slicers-clear');
  assert.equal(await page.locator('#task-slicers .slicer.active').count(), 0, 'Clear filters turns them all off');

  // overdue offer moves with Undo and logs it
  assert.match(await page.textContent('#overdue-offer'), /\d+ tasks? (is|are) overdue\. Move/);
  const nOver = await page.evaluate(() => overdueTasks().length);
  assert.ok(nOver >= 1, 'counts overdue tasks');
  await page.click('#overdue-offer .primary');
  assert.equal(await page.evaluate(() => state.tasks.find((t) => t.id === 'flow-order').due), await page.evaluate(() => dateKey()), 'moved to today');
  assert.ok(await page.locator('#overdue-offer').isHidden(), 'offer goes away for today');
  assert.ok(await page.evaluate((n) => autoLog[0].text === `Moved ${n} overdue task${n === 1 ? '' : 's'} to today` && autoLog[0].items.length === n, nOver), 'logged with undo copies');

  // unblock: finishing the blocker clears the flag and keeps the history
  await page.evaluate(() => completeTask(state.tasks.find((t) => t.id === 'flow-order'), true));
  const inst = await page.evaluate(() => state.tasks.find((t) => t.text === 'FlowInstall'));
  assert.equal(inst.flag, undefined, 'blocked task was unblocked');
  assert.equal(inst.held[0].why, 'Parts or supplies', 'held history kept');
  // ...and Undo in the Automation dialog puts it back
  await page.click('#auto-btn');
  assert.equal(await page.locator('#auto-rules input[role="switch"]').count(), 4, 'four rule switches');
  await page.locator('#auto-log li', { hasText: 'Unblocked' }).locator('button').click();
  assert.equal(await page.evaluate(() => state.tasks.find((t) => t.text === 'FlowInstall').flag.k), 'block', 'Undo restores the flag');
  // switching a rule off is saved
  await page.locator('#auto-rules li', { hasText: 'Overdue offer' }).locator('label').click();
  assert.equal(await page.evaluate(() => state.settings.auto.overdue), false, 'rule switched off');
  await page.locator('#auto-rules li', { hasText: 'Overdue offer' }).locator('label').click();
  await page.click('#auto-done');

  // the flag dialog from the task editor
  await page.locator('#task-list li', { hasText: 'FlowCall' }).locator('.task-title, .title, button').first().click().catch(() => {});
  await page.evaluate(() => openTask(state.tasks.find((t) => t.text === 'FlowCall').id));
  await page.click('#te-flag');
  assert.ok(await page.locator('#flag-dialog').isVisible(), 'flag dialog opens from the task editor');
  await page.click('#flag-kind [data-k="block"]');
  assert.ok(await page.locator('#flag-by-field').isVisible() && await page.locator('#flag-wait-fields').isHidden(), 'Blocked shows the blocked-by field');
  await page.selectOption('#flag-by', { label: 'Task: FlowLease' });
  await page.selectOption('#flag-why', 'Another task first');
  await page.click('#flag-form button[type=submit]');
  assert.match(await page.textContent('#te-flag-text'), /Blocked by “FlowLease”/, 'editor shows the flag');
  await page.evaluate(() => $('#task-dialog').close());

  // quick entry: symbols and words, with chips that undo a word
  await page.fill('#capture-input', 'FlowPassport !high #personal 30m every Monday waiting on Dr Lee');
  let hint = await page.textContent('#capture-hint');
  for (const w of ['High priority', 'Personal', '30 m', 'Every week', 'Waiting on Dr Lee']) assert.ok(hint.includes(w), 'chip: ' + w);
  await page.locator('#capture-hint .qe-chip', { hasText: '30 m' }).click();
  assert.ok(!(await page.textContent('#capture-hint')).includes('⏱'), 'tapping a chip drops it');
  await page.press('#capture-input', 'Enter');
  const qt = await page.evaluate(() => state.tasks.find((t) => t.text.startsWith('FlowPassport')));
  assert.equal(qt.priority, 'high'); assert.equal(qt.area, 'personal'); assert.equal(qt.repeat, 'weekly');
  assert.equal(qt.est, 0, 'the dropped estimate stays plain text');
  assert.match(qt.text, /30m/, '...and remains in the title');
  assert.equal(new Date(qt.due + 'T12:00').getDay(), 1, 'every Monday starts on a Monday');
  assert.equal(qt.flag.who, 'Dr Lee', 'waiting on sets the flag');
  await page.fill('#capture-input', 'urgent FlowBins +flowgar tomorrow 1 hour');
  hint = await page.textContent('#capture-hint');
  assert.match(hint, /Step in “FlowGarage”/, 'project match previews');
  await page.press('#capture-input', 'Enter');
  const st = await page.evaluate(() => state.projects.find((p) => p.id === 'flowp').steps.slice(-1)[0]);
  assert.equal(st.text, 'FlowBins'); assert.equal(st.est, 60); assert.equal(st.due, await page.evaluate(() => dateKey(addDays(new Date(), 1))));
  await page.fill('#capture-input', 'FlowX +nosuchproject');
  assert.match(await page.textContent('#capture-hint'), /No open project “nosuchproject”/, 'unknown project is shown, not guessed');
  await page.fill('#capture-input', '');
  // plain notes and events are unchanged
  assert.equal(await page.evaluate(() => parseExtras('lunch with Ana 12:30').any), false, 'no extras in ordinary text');

  // projects: Status / Priority / Due filters with applied chips, kept on this device
  await page.goto(pageUrl + '#projects');
  await page.evaluate(() => { PV.view = 'board'; renderProjects(); });
  await page.selectOption('#proj-status', 'stuck');
  assert.match(await page.textContent('#proj-applied'), /Stuck/, 'applied chip');
  assert.ok(await page.evaluate(() => visibleProjects().every((p) => p.status === 'waiting' || p.status === 'blocked' || p.steps.some((s) => !s.done && s.flag))), 'only stuck projects');
  assert.match(await page.locator('.proj-card', { hasText: 'FlowGarage' }).locator('.proj-flags').textContent(), /1 blocked/, 'card counts flagged steps');
  assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('secondbrain.projFilters'))).status, 'stuck');
  await page.selectOption('#proj-due', 'overdue');
  assert.equal(await page.locator('.applied-chip').count(), 2);
  await page.click('#proj-applied .link');
  assert.ok(await page.locator('#proj-applied').isHidden(), 'Clear all');
  // timeline: flagged bar outlined, blocked-by line, Only flagged
  await page.evaluate(() => { PV.view = 'timeline'; renderProjects(); });
  assert.ok(await page.locator('.tl-bar.flag-block').count() >= 1, 'blocked step bar marked');
  await page.waitForSelector('.tl-link.blockline', { state: 'attached', timeout: 3000 }); // drawn on the next frame
  await page.locator('.chip-btn', { hasText: 'Only flagged' }).click();
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.tl-label')].length) >= 1);
  await page.locator('.chip-btn', { hasText: 'Only flagged' }).click();
  // step flag from the project dialog, and finishing the blocker step unblocks it
  await page.evaluate(() => { PV.view = 'board'; renderProjects(); openProject('flowp'); });
  assert.ok(await page.locator('#project-dialog .pd-flag.on').count() >= 1, 'step row shows its flag');
  await page.evaluate(() => $('#project-dialog').close());
  await page.evaluate(() => toggleStep('flowp', 'fs1'));
  assert.equal(await page.evaluate(() => state.projects.find((p) => p.id === 'flowp').steps.find((s) => s.id === 'fs2').flag), undefined, 'step unblocked');

  // calendar: the legend hides a kind and is remembered
  await page.goto(pageUrl + '#calendar');
  await page.evaluate(() => { const d = new Date(); d.setDate(13); state.tasks.push(newTask({ text: 'FlowCalOnly', due: dateKey(d) })); commit(); }); // a quiet day, so the cell isn't full
  assert.ok((await page.locator('#cal-grid').textContent()).includes('FlowCalOnly'));
  await page.locator('#cal-kinds .cal-kind', { hasText: 'Tasks' }).click();
  assert.ok(!(await page.locator('#cal-grid').textContent()).includes('FlowCalOnly'), 'tasks hidden');
  assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('secondbrain.calKinds'))).task, false);
  await page.locator('#cal-kinds .cal-kind', { hasText: 'Tasks' }).click();

  // insights: what held you up
  await page.goto(pageUrl + '#insights');
  assert.match(await page.textContent('#ins-held'), /Parts or supplies|Waiting for a reply/, 'held-up causes listed');

  // automation tool sits in the sidebar with its own icon
  assert.equal(await page.locator('#auto-btn use').getAttribute('href'), '#i-auto');
  if (shots) await page.screenshot({ path: path.join(shots, 'flow-insights.png') });
  await page.evaluate(() => {
    state.tasks = state.tasks.filter((t) => !/^Flow|^urgent/.test(t.text));
    state.projects = state.projects.filter((p) => p.id !== 'flowp');
    commit();
  });
}

// ---------------- Family members and homeschool (family.js, homeschool.js) ----------------
{
  await page.goto(pageUrl + '#today');
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  // the model is checked on load: junk is dropped, limits hold
  const nf = await page.evaluate(() => normalize({ family: [{ id: 'f', name: 'A'.repeat(80), color: 'nope' }, { name: '' }], tasks: [{ id: 'x', text: 'x', for: ['me', 'bad id!', 'f'] }],
    hs: [{ id: 'h1', t: 'stu', name: 'Kid' }, { id: 'h2', t: 'sub', stu: 'h1', name: 'Math', days: [9, 1] }, { id: 'h3', t: 'weird' }] }));
  assert.equal(nf.family.length, 1, 'nameless people are dropped');
  assert.equal(nf.family[0].name.length, 40, 'names are capped');
  assert.ok(await page.evaluate((c) => PERSON_COLOR_KEYS.includes(c), nf.family[0].color), 'unknown colours fall back');
  assert.deepEqual(nf.tasks[0].for, ['me', 'f'], 'bad ids are dropped from For');
  assert.equal(nf.hs.length, 2, 'unknown homeschool items are dropped');
  assert.deepEqual(nf.hs[1].days, [1], 'bad weekdays are dropped');

  // family dialog: add two people
  await page.evaluate(() => openFamily());
  for (const [e, n] of [['👧', 'Mia'], ['👵', 'Nana']]) { await page.fill('#fam-emoji', e); await page.fill('#fam-name', n); await page.press('#fam-name', 'Enter'); }
  assert.equal(await page.locator('#fam-list .fam-row').count(), 2, 'two people listed');
  await page.click('#fam-done');
  const mia = await page.evaluate(() => state.family.find((p) => p.name === 'Mia').id);
  assert.notEqual(await page.evaluate(() => state.family[0].color), await page.evaluate(() => state.family[1].color), 'each person gets a different colour');

  // @Name in the add bar makes it theirs and shows a For chip
  await page.fill('#capture-input', '@mi FamDentist tomorrow 3pm');
  assert.match(await page.textContent('#capture-hint'), /For 👧 Mia/, 'For chip in the preview');
  await page.press('#capture-input', 'Enter');
  await page.fill('#capture-input', '@Zed FamNobody');
  assert.match(await page.textContent('#capture-hint'), /No family member “Zed”/, 'unknown names are flagged');
  await page.fill('#capture-input', '');
  const fd = await page.evaluate(() => state.tasks.find((t) => t.text === 'FamDentist'));
  assert.deepEqual(fd.for, [mia], 'quick entry sets For');
  assert.equal(fd.area, 'family', 'someone else’s item lands in Family');
  await page.evaluate(() => { state.tasks.push(newTask({ text: 'FamMine', due: dateKey() })); commit(); });

  // the person filter on Today and dots on the rows
  await page.evaluate(() => { setPersonFilter(state.family.find((p) => p.name === 'Mia').id); renderAll(); });
  await page.click('#task-filters [data-filter="all"]');
  const visible = await page.locator('#task-list').textContent();
  assert.ok(!visible.includes('FamMine'), 'my own tasks hidden when filtering by Mia');
  await page.evaluate(() => { setPersonFilter(personFilter); renderAll(); });
  assert.equal(await page.evaluate(() => personOk(state.tasks.find((t) => t.text === 'FamMine'))), true, 'filter cleared');

  // task editor For row round-trips
  await page.evaluate(() => openTask(state.tasks.find((t) => t.text === 'FamMine').id));
  await page.locator('#te-for .for-chip', { hasText: 'Nana' }).click();
  await page.click('#task-edit-form button[type=submit]');
  assert.deepEqual(await page.evaluate(() => state.tasks.find((t) => t.text === 'FamMine').for), [await page.evaluate(() => state.family.find((p) => p.name === 'Nana').id)], 'For saved from the editor');
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));

  // homeschool: student, subject spread over school days only
  await page.goto(pageUrl + '#homeschool');
  assert.ok(await page.locator('.hs-setup').isVisible(), 'setup card first');
  await page.selectOption('#hs-new-fam', mia);
  await page.fill('#hs-new-name', 'Mia');
  await page.click('.hs-setup-form button[type=submit]');
  const plan = await page.evaluate(() => {
    const stu = curStudent();
    const sub = { id: 'hsm', t: 'sub', stu: stu.id, name: 'HsMath', color: 'blue', days: [2, 4], mins: 40, start: '', order: 0, createdAt: 1 };
    state.hs.push(sub); addLessons(sub, ['L1', 'L2', 'L3', 'L4']); commit();
    return lessonsOf('hsm').map((l) => l.date);
  });
  assert.ok(plan.every((d) => [2, 4].includes(new Date(d + 'T12:00').getDay())), 'lessons only on Tue/Thu');
  assert.deepEqual([...plan].sort(), plan, 'in order');
  // a day off is skipped by Missed a day; extend and skip shift the rest
  const shifted = await page.evaluate(() => { const before = lessonsOf('hsm').map((l) => l.date); missedDay(curStudent().id, before[0]); return [before, lessonsOf('hsm').map((l) => l.date)]; });
  assert.equal(shifted[1][0], shifted[0][1], 'missed day: everything slides one school day');
  assert.equal(await page.evaluate(() => dayMark(curStudent().id, lessonsOf('hsm')[0].date)), '', 'new first day not marked');
  await page.click('#undo-btn');
  const afterUndo = await page.evaluate(() => lessonsOf('hsm').map((l) => l.date));
  assert.deepEqual(afterUndo, shifted[0], 'Undo puts the plan back');
  const ext = await page.evaluate(() => { const l = lessonsOf('hsm')[1]; const d = lessonsOf('hsm').map((x) => x.date); extendLesson(l); return [d, lessonsOf('hsm').map((x) => x.date)]; });
  assert.equal(ext[1][1], ext[0][2], 'extend: the lesson takes the next school day');
  const sk = await page.evaluate(() => { const d = lessonsOf('hsm').map((x) => x.date); skipLesson(lessonsOf('hsm')[1]); return [d, lessonsOf('hsm').map((x) => x.date), lessonsOf('hsm')[1].skip]; });
  assert.ok(sk[2], 'skipped');
  assert.equal(sk[1][2], sk[0][1], 'skip pulls later lessons back');

  // checking a lesson counts the day and its minutes; early lessons count today
  const rec = await page.evaluate(() => { const l = lessonsOf('hsm')[0]; checkLesson(l, true); const stu = curStudent(); const t = tally(stu, '2000-01-01', '2100-01-01'); return [l.date === dateKey(), dayMark(stu.id, dateKey()), t.hours, t.days]; });
  assert.deepEqual(rec, [true, 'present', 40 / 60, 1], 'present, hours and days counted');
  await page.evaluate(() => cycleMark(curStudent().id, dateKey()));
  assert.equal(await page.evaluate(() => dayMark(curStudent().id, dateKey())), 'present', 'first click stores present');
  await page.evaluate(() => cycleMark(curStudent().id, dateKey()));
  assert.equal(await page.evaluate(() => tally(curStudent(), '2000-01-01', '2100-01-01').days), 0.5, 'half day counts ½');

  // School today card on Today, lessons on the calendar (respecting the person filter)
  await page.goto(pageUrl + '#today');
  assert.ok(await page.locator('#hs-today-card').isVisible(), 'School today card shows');
  assert.match(await page.textContent('#hs-today'), /Mia/);
  const calDay = await page.evaluate(() => lessonsOf('hsm').find((l) => !l.done && !l.skip).date);
  assert.ok(await page.evaluate((k) => hsCalItems(k).length, calDay) > 0, 'lessons on the calendar');
  assert.equal(await page.evaluate((k) => { setPersonFilter(state.family.find((p) => p.name === 'Nana').id); const n = hsCalItems(k).length; setPersonFilter(personFilter); return n; }, calDay), 0, 'hidden for another person');

  // import: CSV with dates, and pasted text with a date header
  const csvRows = await page.evaluate(() => impFromCSV('Date,Course,Assignment,Minutes\n2027-02-01,Science,Seeds and roots,45\n2027-02-02,Reading,Chapter 2,\n,HsMath,Lesson 99,', ['HsMath']));
  assert.equal(csvRows.length, 3, 'three CSV rows');
  assert.deepEqual([csvRows[0].date, csvRows[0].subject, csvRows[0].title, csvRows[0].mins], ['2027-02-01', 'Science', 'Seeds and roots', 45], 'CSV columns guessed');
  assert.equal(csvRows[2].date, '', 'undated row stays undated');
  const txt = await page.evaluate(() => impFromLines(['Monday, February 8, 2027', 'Math: Lesson 12 Fractions', 'Reading - Chapter 3', 'Tue Feb 9 2027', 'Science: Leaves 30 min'], []));
  assert.deepEqual(txt.map((r) => [r.date, r.subject]), [['2027-02-08', 'Math'], ['2027-02-08', 'Reading'], ['2027-02-09', 'Science']], 'a date line carries to the lines under it');
  assert.equal(txt[2].mins, 30, 'minutes read from text');
  await page.goto(pageUrl + '#homeschool');
  await page.setInputFiles('#hs-file', { name: 'week.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Subject,Lesson\n2027-03-01,Art,Color wheel\n2027-03-03,Art,Shading\n') });
  await page.waitForSelector('.hs-imp-row:not(.head)');
  assert.equal(await page.locator('.hs-imp-row:not(.head)').count(), 2, 'review shows each row');
  await page.click('#hs-form button[type=submit]');
  const art = await page.evaluate(() => { const s = hsAll('sub').find((x) => x.name === 'Art'); return [s.days, lessonsOf(s.id).map((l) => l.date)]; });
  assert.deepEqual(art, [[1, 3], ['2027-03-01', '2027-03-03']], 'new subject gets the file’s weekdays and dates');

  // record: print view filled, CSV text built
  await page.evaluate(() => { window.print = () => {}; printRecord(curStudent(), '2000-01-01', '2100-01-01'); });
  assert.match(await page.textContent('#hs-print'), /homeschool record[\s\S]*Attendance and hours[\s\S]*Lesson log[\s\S]*L1/, 'printable record');
  // reading list
  await page.fill('.hs-book-form input[name=title]', 'HsBook');
  await page.press('.hs-book-form input[name=title]', 'Enter');
  assert.match(await page.textContent('.hs-books'), /HsBook/);

  // kid view: big cards, survives a reload, hold to exit
  await page.locator('#hs-tools button', { hasText: 'Kid view' }).click();
  assert.ok(await page.locator('#kid-view').isVisible(), 'kid view open');
  await page.reload();
  assert.ok(await page.locator('#kid-view').isVisible(), 'kid view stays on after reload');
  await page.locator('#kid-exit').click();
  assert.ok(await page.locator('#kid-view').isVisible(), 'a tap does not exit');
  await page.locator('#kid-exit').hover();
  await page.mouse.down(); await page.waitForTimeout(1350); await page.mouse.up();
  assert.ok(!(await page.locator('#kid-view').isVisible()), 'holding exits');
  if (shots) await page.screenshot({ path: path.join(shots, 'homeschool.png') });

  await page.evaluate(() => { state.hs = []; state.family = []; state.tasks = state.tasks.filter((t) => !/^Fam/.test(t.text)); localStorage.removeItem('secondbrain.person'); commit(); });
}

// ---------------- Google Calendar, read only (gcal.js), against a fake Google API ----------------
{
  await page.goto(pageUrl + '#calendar');
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const at = (n, hr, mi) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(hr, mi, 0, 0); return d; };
  const dk = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let seenAuth = '';
  await page.route('https://www.googleapis.com/calendar/v3/**', (route) => {
    seenAuth = route.request().headers().authorization || '';
    const u = new URL(route.request().url());
    if (u.pathname.endsWith('/calendarList')) return route.fulfill({ json: { items: [
      { id: 'gc-me', summary: 'GcMine', backgroundColor: '#4986e7', primary: true },
      { id: 'gc-school', summary: 'GcSchool', backgroundColor: '#16a765' },
      { id: 'en.usa#holiday@group.v.calendar.google.com', summary: 'GcHolidays', backgroundColor: 'javascript:1' }] } });
    const cal = decodeURIComponent(u.pathname.split('/calendars/')[1].split('/events')[0]);
    assert.equal(u.searchParams.get('singleEvents'), 'true', 'repeats come expanded');
    const items = cal === 'gc-me' ? [
      { id: 'g1', summary: 'GcMeeting', start: { dateTime: at(0, 14, 0).toISOString() }, end: { dateTime: at(0, 15, 30).toISOString() }, description: '<script>x</script><b>Bring</b> notes', htmlLink: 'javascript:alert(1)' },
      { id: 'g2', summary: 'GcGone', status: 'cancelled', start: { dateTime: at(0, 9, 0).toISOString() } }]
      : [{ id: 'g3', summary: 'GcBreak', start: { date: dk(at(1, 0, 0)) }, end: { date: dk(at(4, 0, 0)) } }];
    return route.fulfill({ json: { items } });
  });
  await page.evaluate(() => { state.family = [{ id: 'gf1', name: 'GcKid', emoji: '', color: 'pink', createdAt: 1 }]; commit(); GC.token = 'test-token'; GC.exp = Date.now() + 3e6; return gcalFetchAll(); });
  assert.equal(seenAuth, 'Bearer test-token', 'token sent only as a header');
  await page.click('#gcal-btn');
  assert.match(await page.textContent('.gcal-status'), /Connected · last synced/, 'dialog shows the current state when opened');
  assert.equal(await page.locator('.gcal-cal').count(), 3, 'calendars listed');
  await page.click('#gcal-done');
  const g = await page.evaluate(() => ({ cals: gcData.cals.map((c) => [c.name, c.on, c.color]), evs: gcData.events.map((e) => [e.title, e.date, e.endDate, e.time, e.end, e.note, e.link]) }));
  assert.deepEqual(g.cals.find((c) => c[0] === 'GcHolidays').slice(1), [false, '#74a6ff'], 'holiday calendars start off; bad colours replaced');
  assert.equal(g.evs.length, 2, 'cancelled events skipped');
  const meet = g.evs.find((e) => e[0] === 'GcMeeting');
  assert.deepEqual(meet.slice(3, 5), ['14:00', '15:30'], 'times in local time');
  assert.ok(!/[<>]/.test(meet[5]), 'description is plain text');
  assert.equal(meet[6], '', 'unsafe links dropped');
  const brk = g.evs.find((e) => e[0] === 'GcBreak');
  assert.equal(brk[2], dk(at(3, 0, 0)), 'all-day end date is inclusive');
  // nothing is stored that could sign in again
  assert.ok(!(await page.evaluate(() => localStorage.getItem('secondbrain.gcal'))).includes('test-token'), 'token not saved');

  // on the calendar, the day panel and Today's strip, not copied into tasks
  assert.equal(await page.evaluate(() => state.tasks.filter((t) => /^Gc/.test(t.text)).length), 0, 'not copied into tasks');
  await page.evaluate(() => { calSelected = dateKey(); renderCalendar(); });
  assert.ok(await page.evaluate(() => gcalCalItems(dateKey()).some((el) => el.classList.contains('gcal') && /GcMeeting/.test(el.textContent))), 'shown in the calendar grid');
  assert.match(await page.textContent('#cal-gcal-list'), /GcMeeting[\s\S]*GcMine/, 'day panel with source badge');
  assert.ok(await page.locator('#cal-kinds .cal-kind', { hasText: 'Google' }).isVisible(), 'Google chip once connected');
  assert.ok(await page.evaluate(() => daylineItems().some((i) => i.kind === 'gcal' && /GcMeeting/.test(i.label))), 'on the Your day strip');
  // whose calendar + person filter; work/personal side
  await page.evaluate(() => { const c = gcData.cals.find((x) => x.name === 'GcSchool'); gcalSetCal(c, { who: 'gf1' }); setPersonFilter('gf1'); });
  const kidDay = await page.evaluate(() => [gcEventsOn(dateKey(addDays(new Date(), 2))).map((e) => e.title), gcEventsOn(dateKey()).map((e) => e.title)]);
  assert.deepEqual(kidDay, [['GcBreak'], []], 'person filter shows only that person’s calendars');
  await page.evaluate(() => { setPersonFilter('gf1'); const c = gcData.cals.find((x) => x.name === 'GcMine'); gcalSetCal(c, { area: 'work' }); });
  assert.equal(await page.evaluate(() => { const s = scope; scope = 'personal'; const n = gcEventsOn(dateKey()).length; scope = s; return n; }), 0, 'a work calendar hides on the Personal side');
  // event details and Make a task (then it shows once, as the task)
  await page.evaluate(() => openGcalEvent(gcData.events.find((e) => e.title === 'GcMeeting')));
  assert.match(await page.textContent('#gcal-event'), /Read only/);
  await page.locator('#gcal-event button', { hasText: 'Make a task' }).click();
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  assert.equal(await page.evaluate(() => state.tasks.filter((t) => t.text === 'GcMeeting' && t.time === '14:00').length), 1, 'task made');
  assert.equal(await page.evaluate(() => gcalCalItems(dateKey()).filter((el) => /GcMeeting/.test(el.textContent)).length), 0, 'event no longer shown twice');
  // survives a reload from the copy on this device; Remove clears it
  await page.reload();
  assert.equal(await page.evaluate(() => [GC.token, gcData.events.length].join('|')), '|2', 'copy kept, token gone after reload');
  await page.evaluate(() => gcalDisconnect(true));
  assert.equal(await page.evaluate(() => localStorage.getItem('secondbrain.gcal')), null, 'removed from this device');
  await page.unroute('https://www.googleapis.com/calendar/v3/**');
  await page.evaluate(() => { state.tasks = state.tasks.filter((t) => !/^Gc/.test(t.text)); state.family = []; commit(); });
}

// ---------------- Library (library.js): PDF folder, reader, Google Books, collections ----------------
{
  const mk = await browser.newPage();
  await mk.setContent('<style>body{margin:0}.p{break-after:page}.p:last-child{break-after:auto}</style>' + [1, 2, 3, 4].map((n) => `<div class="p"><h1>LibBook page ${n}</h1></div>`).join(''));
  const pdf64 = (await mk.pdf({ format: 'A6' })).toString('base64');
  await mk.close();
  await page.route('https://www.googleapis.com/books/v1/**', (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.endsWith('/bookshelves')) return r.fulfill({ json: { items: [{ id: 3, title: 'Reading now', volumeCount: 1 }, { id: 9, title: 'Browsing history', volumeCount: 1 }] } });
    if (u.pathname.includes('/bookshelves/9/')) return r.fulfill({ json: { items: [{ id: 'skipme99', volumeInfo: { title: 'LibSkipped' } }] } });
    return r.fulfill({ json: { items: [{ id: 'gbvol123', volumeInfo: { title: 'LibGoogle', authors: ['A. Writer'], imageLinks: { thumbnail: 'javascript:alert(1)' }, infoLink: 'https://evil.example/x' } }] } });
  });
  await page.goto(pageUrl + '#library');
  assert.ok(await page.locator('#lib-root .lib-empty').isVisible(), 'empty state first');
  await page.evaluate((b64) => {
    const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    const f = (n) => new File([a], n, { type: 'application/pdf', lastModified: 1700000000000 });
    const dir = (name, t) => ({ kind: 'directory', name, async *entries() { for (const [k, v] of Object.entries(t)) yield [k, v instanceof File ? { kind: 'file', name: k, getFile: async () => v } : dir(k, v)]; }, queryPermission: async () => 'granted', requestPermission: async () => 'granted' });
    window.showDirectoryPicker = async () => dir('Books', { 'LibAlpha_Book.pdf': f('LibAlpha_Book.pdf'), 'note.txt': new File(['x'], 'note.txt'), Math: { 'LibBeta.pdf': f('LibBeta.pdf') } });
  }, pdf64);
  await page.click('#lib-tools button.primary');
  await page.waitForFunction(() => LIB.files.length === 2 && !LIB.scanning);
  assert.deepEqual(await page.evaluate(() => libItems().map((x) => x.title + '|' + (x.folder || '')).sort()), ['LibAlpha Book|', 'LibBeta|Math'], 'PDFs found in subfolders, other files skipped');
  await page.waitForFunction(() => LIB.covers.size >= 2, null, { timeout: 15000 });
  // reader: opens, turns pages, remembers the page and status
  await page.locator('.lib-open', { hasText: 'LibAlpha Book' }).first().click();
  await page.waitForFunction(() => LIB.rd && LIB.rd.pages === 4);
  await page.click('#lib-rd-next'); await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => LIB.rd.page === 3);
  await page.keyboard.press('End'); await page.waitForFunction(() => LIB.rd.page === 4);
  await page.keyboard.press('Home'); await page.waitForFunction(() => LIB.rd.page === 1);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.waitForFunction(() => LIB.rd.page === 3);
  await page.click('#lib-rd-close');
  const alpha = await page.evaluate(() => { const b = state.books.find((x) => x.title === 'LibAlpha Book'); return [b.page, b.pages, b.status, b.path]; });
  assert.deepEqual(alpha, [3, 4, 'reading', 'LibAlpha_Book.pdf'], 'page, pages and status saved');
  // Google Books: skipped shelves, unsafe links and images dropped, token never stored
  await page.evaluate(() => { GB.token = 'lib-test-token'; GB.exp = Date.now() + 3e6; return gbFetch(); });
  const gb = await page.evaluate(() => gbData.vols.map((v) => [v.title, v.shelf, v.thumb, v.link].join('|')));
  assert.deepEqual(gb, ['LibGoogle|3||'], 'Google list cleaned');
  assert.ok(!(await page.evaluate(() => localStorage.getItem('secondbrain.gbooks') || '')).includes('lib-test-token'), 'Google token not saved');
  assert.equal(await page.evaluate(() => libStatusOf(libItems().find((x) => x.title === 'LibGoogle'))), 'reading', 'Reading now shelf counts as reading');
  // search, status filter, collections
  await page.fill('.lib-search', 'beta');
  await page.waitForFunction(() => libFiltered().length === 1);
  await page.fill('.lib-search', '');
  await page.evaluate(() => { window.prompt = () => 'LibShelf'; });
  await page.click('.lib-new-shelf');
  await page.locator('.lib-book', { hasText: 'LibBeta' }).first().locator('.lib-more').click();
  await page.locator('#lib-dialog .lib-check', { hasText: 'LibShelf' }).click();
  await page.locator('#lib-dialog .chips button', { hasText: 'Finished' }).click();
  await page.click('#lib-dialog-done');
  assert.deepEqual(await page.evaluate(() => { LIB.shelf = state.shelves[0].id; const r = libFiltered().map((x) => x.title + ':' + libStatusOf(x)); LIB.shelf = ''; return r; }), ['LibBeta:done'], 'collection and status');
  // Today: Continue reading card
  await page.goto(pageUrl + '#today');
  await page.waitForFunction(() => !$('#lib-today-card').hidden);
  assert.match(await page.textContent('#lib-today'), /LibAlpha Book[\s\S]*3 of 4/, 'Continue reading on Today');
  // normalize drops junk; collections that no longer exist are removed from books
  const n = await page.evaluate(() => { const d = normalize({ books: [{ id: '<x>' }, { id: 'pdf-abc-1', status: 'bogus', shelves: ['nope'], page: -4 }], shelves: [{ id: 's1', name: '' }] }); return [d.books.length, d.books[0].status, d.books[0].shelves.length, d.books[0].page, d.shelves.length]; });
  assert.deepEqual(n, [1, '', 0, 0, 0], 'library data normalized');
  await page.unroute('https://www.googleapis.com/books/v1/**');
  await page.evaluate(async () => { GB.token = ''; gbData = { at: 0, shelves: [], vols: [] }; ytaLs.del(GB_KEY); state.books = []; state.shelves = []; delete window.showDirectoryPicker; await libIdbDel('kv', 'folder'); LIB.dir = null; LIB.files = []; LIB.folderName = ''; commit(); });
}

// ---------------- Phones (Samsung Galaxy sizes): phone layout from mobile.js ----------------
for (const [name, width, height] of [['galaxy-s24', 360, 780], ['galaxy-large', 412, 915]]) {
  const pctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const pp = await pctx.newPage();
  pp.on('pageerror', (e) => errors.push(name + ': ' + e.message));
  await pp.goto(pageUrl + '#today');
  await pp.waitForTimeout(300);
  // Bottom bar: Today, Calendar, Brain, Music and More, nothing scrolling off the edge
  const visibleNav = await pp.evaluate(() => [...document.querySelectorAll('.nav a')].filter((a) => a.offsetParent).map((a) => a.textContent.replace(/\d+/g, '').trim()));
  assert.deepEqual(visibleNav, ['Today', 'Calendar', 'Brain', 'Entertainment', 'More'], name + ': bottom bar');
  assert.ok(await pp.evaluate(() => { const n = document.querySelector('.nav'); return n.scrollWidth <= n.clientWidth + 1; }), name + ': bottom bar fits');
  assert.ok(await pp.isVisible('.m-appbar') && await pp.isHidden('#chat-fab'), name + ': app bar replaces the chat button');
  assert.ok(await pp.isVisible('#capture-form') && await pp.isHidden('.mobile-tools'), name + ': capture on Today, tools moved to More');
  assert.ok(await pp.evaluate(() => { const r = document.querySelector('.hub .t-itlab').getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth && r.bottom <= innerHeight; }), name + ': IT Lab tile in view on Today without swiping');
  assert.ok(await pp.evaluate(() => { const h = document.querySelector('.hub'); return h.scrollWidth <= h.clientWidth + 1; }), name + ': tiles fit without a swipe row');
  await pp.waitForTimeout(900); // let the cards finish rising in before tapping
  await pp.tap('.hub .t-itlab');
  await pp.waitForFunction(() => location.hash === '#itlab');
  await pp.waitForTimeout(100);
  assert.ok(await pp.isVisible('#view-itlab'), name + ': IT Lab tile opens IT Lab');
  // AC6 guide: controls table shows one platform, nothing wider than the screen
  await pp.goto(pageUrl + '#insights');
  await pp.waitForSelector('#view-insights:not([hidden])');
  assert.ok(await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': Insights fits without sideways scrolling');
  assert.ok(await pp.isVisible('#nav-more.active'), name + ': Insights opens from More on phones');
  await pp.goto(pageUrl + '#entertainment');
  await pp.waitForSelector('#ac6-guide');
  await pp.tap('#ac6-tab-controls');
  assert.equal(await pp.locator('.ac6-ctl thead th:visible').count(), 2, name + ': AC6 controls show one platform');
  for (const t of ['controls', 'build', 'specs']) {
    await pp.tap('#ac6-tab-' + t);
    assert.ok(await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ': AC6 ' + t + ' fits the screen');
  }
  await pp.goto(pageUrl + '#today');
  // More sheet lists the other pages and the tools, and navigates
  await pp.tap('#nav-more');
  assert.ok(await pp.isVisible('#m-sheet'));
  assert.equal(await pp.locator('#nav-more').getAttribute('aria-expanded'), 'true');
  for (const v of ['projects', 'mindmap', 'research', 'itlab']) assert.equal(await pp.locator(`#m-pages a[href="#${v}"]`).count(), 1, name + ': More has ' + v);
  assert.equal(await pp.locator('#m-pages a[href="#entertainment"], #m-pages a[href="#music"]').count(), 0, name + ': Entertainment is in the bottom bar, not More');
  assert.equal(await pp.locator('.m-tools button').count(), 5, 'Sync, Theme, Automation, Export, Import');
  await pp.tap('#m-pages a[href="#itlab"]');
  await pp.waitForTimeout(200);
  assert.ok(await pp.isHidden('#m-sheet') && await pp.isVisible('#view-itlab'), name + ': sheet opens IT Lab and closes');
  assert.ok(await pp.locator('#nav-more').evaluate((a) => a.classList.contains('active')), name + ': More is highlighted for its pages');
  assert.ok(await pp.isHidden('.topbar'), name + ': no greeting or capture on other pages');
  // Escape and tapping outside close the sheet; the tools still work from it
  await pp.tap('#nav-more'); await pp.keyboard.press('Escape');
  assert.ok(await pp.isHidden('#m-sheet'));
  await pp.tap('#nav-more'); await pp.mouse.click(width / 2, 40);
  assert.ok(await pp.isHidden('#m-sheet'), name + ': tap outside closes');
  await pp.tap('#nav-more'); await pp.tap('.m-tools [data-m-proxy="theme-toggle"]');
  assert.ok(await pp.locator('#theme-dialog').evaluate((d) => d.open), name + ': Theme opens from More');
  await pp.keyboard.press('Escape');
  // Ask opens the chat panel
  await pp.tap('#m-ask');
  assert.ok(await pp.isVisible('#chat-panel'), name + ': Ask opens chat');
  await pp.keyboard.press('Escape');
  for (const view of ['today', 'calendar', 'brain', 'music', 'clips', 'itlab', 'projects', 'youtube', 'research']) {
    await pp.goto(pageUrl + '#' + view);
    await pp.waitForTimeout(100);
    const overflow = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `${name} #${view} scrolls sideways by ${overflow}px`);
  }
  await pctx.close();
}


// ---------------- Sync between two devices (fake GitHub Gist API) ----------------
{
  const TOKEN = 'github_pat_' + 'A'.repeat(40);
  const gistStore = { gists: new Map(), rev: 0, writes: 0 };
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag', 'access-control-allow-headers': 'Authorization, Content-Type, If-None-Match, Accept', 'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS' };
  const fakeGitHub = async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.headers()['authorization'] !== 'Bearer ' + TOKEN) return route.fulfill({ status: 401, headers: cors, body: '{}' });
    const json = (status, body, extra = {}) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) });
    if (url.pathname === '/gists' && req.method() === 'GET') {
      return json(200, [...gistStore.gists.values()].map((g) => ({ id: g.id, description: g.description, files: { [g.file]: {} } })));
    }
    if (url.pathname === '/gists' && req.method() === 'POST') {
      const body = req.postDataJSON();
      const file = Object.keys(body.files)[0];
      const g = { id: 'gist' + (gistStore.gists.size + 1), description: body.description, public: body.public, file, content: body.files[file].content, rev: ++gistStore.rev };
      gistStore.gists.set(g.id, g);
      gistStore.writes++;
      return json(201, { id: g.id });
    }
    const m = url.pathname.match(/^\/gists\/(\w+)$/);
    const g = m && gistStore.gists.get(m[1]);
    if (!g) return json(404, {});
    const etag = `"rev${g.rev}"`;
    if (req.method() === 'GET') {
      if (req.headers()['if-none-match'] === etag) return route.fulfill({ status: 304, headers: { ...cors, etag } });
      return json(200, { id: g.id, files: { [g.file]: { content: g.content, truncated: false } } }, { etag });
    }
    if (req.method() === 'PATCH') {
      g.content = req.postDataJSON().files[g.file].content;
      g.rev = ++gistStore.rev;
      gistStore.writes++;
      return json(200, { id: g.id });
    }
    return json(405, {});
  };

  const openDevice = async (name, viewport) => {
    const c = await browser.newContext({ viewport, hasTouch: name === 'tablet' });
    await c.route('https://api.github.com/**', fakeGitHub);
    const pg = await c.newPage();
    pg.on('pageerror', (e) => errors.push(name + ': ' + e.message));
    pg.on('dialog', (d) => d.accept());
    await pg.goto(pageUrl);
    return { c, pg };
  };
  const connect = async (pg, pass, token = TOKEN) => {
    if (!(await pg.locator('#sync-dialog').evaluate((d) => d.open))) await pg.click('#sync-btn');
    await pg.fill('#sync-token', token);
    await pg.fill('#sync-pass', pass);
    await pg.click('#sync-connect');
    await pg.waitForFunction(() => !document.querySelector('#sync-connect').disabled && document.querySelector('#sync-msg').textContent !== 'Connecting…');
  };
  // Run a sync to completion (waits out any automatic sync already in flight)
  const syncAndWait = (pg) => pg.evaluate(async () => {
    for (let i = 0; i < 100; i++) {
      if (!sync.busy) {
        clearTimeout(sync.debounce);
        await syncNow();
        if (!sync.busy && sync.seq === sync.syncedSeq && sync.status === 'ok') return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('sync did not settle: ' + sync.status + ' ' + sync.message);
  });
  const titles = (pg, sel) => pg.$$eval(sel, (els) => els.map((e) => e.textContent));

  const pc = await openDevice('pc', { width: 1360, height: 900 });
  await connect(pc.pg, 'correct horse battery');
  assert.equal(await pc.pg.getAttribute('#sync-btn', 'data-state'), 'ok');
  assert.match(await pc.pg.textContent('#sync-status'), /Synced just now/);
  await pc.pg.click('#sync-close');
  assert.equal(gistStore.gists.size, 1);
  const stored = [...gistStore.gists.values()][0];
  assert.equal(stored.public, false);
  assert.ok(!stored.content.includes('Welcome') && !stored.content.includes('Pick my Top 3'), 'gist content must be encrypted');
  const savedCfg = await pc.pg.evaluate(() => JSON.parse(localStorage.getItem('secondbrain.sync')));
  assert.equal(savedCfg.gistId, stored.id);
  assert.ok(!JSON.stringify(await pc.pg.evaluate(() => localStorage.getItem('secondbrain.v1'))).includes(TOKEN), 'token kept out of data/backups');

  // A change on the PC syncs automatically (debounced)
  const writesBefore = gistStore.writes;
  await pc.pg.fill('#task-text', 'Buy milk');
  await pc.pg.click('#task-form button[type=submit]');
  await pc.pg.waitForFunction(() => document.querySelector('#sync-btn').dataset.state === 'ok' && !sync.busy && sync.seq === sync.syncedSeq, null, { timeout: 15000 });
  assert.ok(gistStore.writes > writesBefore, 'PC pushed its change');

  // Tablet joins with the same passphrase and gets everything, without duplicating starter content
  const tab = await openDevice('tablet', { width: 820, height: 1180 });
  await connect(tab.pg, 'correct horse battery');
  await tab.pg.click('#sync-close');
  assert.ok((await titles(tab.pg, '#task-list .task-open')).includes('Buy milk'));
  await tab.pg.goto(pageUrl + '#brain');
  assert.equal((await titles(tab.pg, '#note-grid .note h4')).filter((t) => t.includes('Welcome')).length, 1);

  // Edits on both devices before either syncs: tablet adds a note and deletes "Buy milk"; PC adds a task and theme
  await tab.pg.evaluate(() => { clearTimeout(sync.debounce); });
  await tab.pg.click('#new-note');
  await tab.pg.fill('#note-title', 'Tablet idea');
  await tab.pg.click('#note-form button[type=submit]');
  await tab.pg.goto(pageUrl + '#today');
  await tab.pg.locator('#task-list li', { hasText: 'Buy milk' }).locator('button[aria-label="Delete task"]').click();
  await pc.pg.fill('#task-text', 'PC task');
  await pc.pg.click('#task-form button[type=submit]');
  await pc.pg.click('#theme-toggle'); // theme picker: Noir → Blaze on the PC only
  await pc.pg.click('#theme-options [data-theme="blaze"]');
  await pc.pg.click('#theme-dialog button[value="done"]');
  // Both devices may write at nearly the same moment (the PC's automatic sync is also running);
  // whichever write lost is re-uploaded on the next round.
  await syncAndWait(tab.pg);
  await syncAndWait(pc.pg);
  await syncAndWait(tab.pg);
  await syncAndWait(pc.pg);
  for (const [name, d] of [['pc', pc], ['tablet', tab]]) {
    await d.pg.goto(pageUrl + '#today');
    const tasks = await titles(d.pg, '#task-list .task-open');
    assert.ok(tasks.includes('PC task'), `${name} has PC task: ${tasks}`);
    assert.ok(!tasks.includes('Buy milk'), `${name}: deletion synced: ${tasks}`);
    const notes = await d.pg.evaluate(() => state.notes.map((n) => n.title));
    assert.ok(notes.includes('Tablet idea'), `${name} has tablet note`);
  }
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'blaze');
  assert.equal(await tab.pg.getAttribute('html', 'data-skin'), 'noir', 'theme stays per device (tablet keeps the default, Noir)');
  await pc.pg.click('#theme-toggle');
  assert.ok(await pc.pg.isVisible('#theme-dialog'), 'theme picker opens');
  assert.equal(await pc.pg.locator('#theme-options .theme-opt').count(), 11, 'eleven themes (Liquid, Cherry and Console were removed; Dusk, Flame, Slate, Prism and Tiger added)');
  for (const gone of ['liquid', 'cherry', 'console']) assert.equal(await pc.pg.locator(`#theme-options [data-theme="${gone}"]`).count(), 0, `${gone} is not offered`);
  assert.equal(await pc.pg.getAttribute('#theme-options [data-theme="blaze"]', 'aria-checked'), 'true', 'current theme is marked');
  await pc.pg.click('#theme-options [data-theme="light"]');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'light', 'picking Light applies it at once');
  await pc.pg.keyboard.press('ArrowRight'); // arrows move through the themes (Light wraps to Noir, the first)
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'noir', 'arrow key: Noir');
  assert.equal(await pc.pg.getAttribute('meta[name="theme-color"]', 'content'), '#0e0e10', 'Noir sets the browser bar color');
  assert.equal(await pc.pg.evaluate(() => getComputedStyle(document.querySelector('.card')).backdropFilter), 'none', 'Noir cards are flat, not glass');
  await pc.pg.keyboard.press('ArrowRight');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'volcano', 'arrow key: Volcano');
  assert.equal(await pc.pg.getAttribute('html', 'data-rail'), '', 'Volcano uses the side rail');
  assert.equal(await pc.pg.getAttribute('meta[name="theme-color"]', 'content'), '#0d1a2c', 'Volcano sets the browser bar color');
  assert.equal(await pc.pg.evaluate(() => getComputedStyle(document.querySelector('h1')).fontFamily.split(',')[0].replace(/"/g, '')), 'Outfit', 'headings use Outfit');
  await pc.pg.keyboard.press('ArrowRight');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'ember', 'arrow key: Ember');
  assert.equal(await pc.pg.getAttribute('html', 'data-rail'), '', 'Ember uses the side rail');
  await pc.pg.keyboard.press('ArrowRight');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'nebula', 'arrow key: Nebula');
  assert.equal(await pc.pg.getAttribute('html', 'data-rail'), '', 'Nebula uses the side rail');
  assert.equal(await pc.pg.getAttribute('meta[name="theme-color"]', 'content'), '#03060f', 'Nebula sets the browser bar color');
  assert.match(await pc.pg.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage), /nebula\.svg/, 'Nebula draws its glowing swirl');
  await pc.pg.keyboard.press('ArrowRight');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'blaze', 'arrow key: Blaze');
  assert.equal(await pc.pg.getAttribute('meta[name="theme-color"]', 'content'), '#0a0e2a', 'Blaze sets the browser bar color');
  assert.equal(await pc.pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#ff7a1a', 'Blaze orange accent');
  await pc.pg.keyboard.press('ArrowRight');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'dusk', 'arrow key: Dusk');
  assert.equal(await pc.pg.getAttribute('meta[name="theme-color"]', 'content'), '#0b132b', 'Dusk sets the browser bar color');
  assert.equal(await pc.pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#d97706', 'Dusk burnt-orange accent');
  await pc.pg.keyboard.press('ArrowRight');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'flame', 'arrow key: Flame');
  assert.equal(await pc.pg.getAttribute('meta[name="theme-color"]', 'content'), '#120f0d', 'Flame sets the browser bar color');
  assert.equal(await pc.pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#ff7a1a', 'Flame orange accent');
  // Puffed cards: a switch in the Theme window, saved on this device only
  assert.equal(await pc.pg.getAttribute('html', 'data-puff'), null, 'puffed cards start off');
  await pc.pg.click('#theme-dialog .puff-opt');
  assert.equal(await pc.pg.getAttribute('html', 'data-puff'), '', 'switch turns puffed cards on');
  assert.equal(await pc.pg.evaluate(() => localStorage.getItem('secondbrain.puff')), '1', 'saved on this device');
  assert.equal(await pc.pg.evaluate(() => getComputedStyle(document.querySelector('.card')).backdropFilter), 'none', 'no glass while puffed');
  await pc.pg.click('#theme-dialog .puff-opt');
  assert.equal(await pc.pg.getAttribute('html', 'data-puff'), null, 'and off again');
  await pc.pg.focus('#theme-options [data-theme="flame"]');
  await pc.pg.keyboard.press('ArrowRight');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'slate', 'arrow key: Flame to Slate');
  assert.equal(await pc.pg.getAttribute('meta[name="theme-color"]', 'content'), '#111219', 'Slate sets the browser bar color');
  assert.equal(await pc.pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#bc9876', 'Slate sand accent');
  await pc.pg.keyboard.press('ArrowRight');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'prism', 'arrow key: Slate to Prism');
  assert.equal(await pc.pg.getAttribute('meta[name="theme-color"]', 'content'), '#0c0c0e', 'Prism sets the browser bar color');
  assert.equal(await pc.pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#a35cff', 'Prism violet accent');
  await pc.pg.keyboard.press('ArrowRight');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'tiger', 'arrow key: Prism to Tiger');
  assert.equal(await pc.pg.getAttribute('meta[name="theme-color"]', 'content'), '#0d0d0d', 'Tiger sets the browser bar color');
  assert.equal(await pc.pg.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#f97300', 'Tiger orange accent');
  await pc.pg.keyboard.press('ArrowRight');
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'light', 'arrow key: Tiger to Light');
  await pc.pg.click('#theme-dialog button[value="done"]');
  assert.ok(!(await pc.pg.isVisible('#theme-dialog')), 'Done closes the picker');
  await pc.pg.reload();
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'light', 'a chosen theme is kept (no switch back to the default)');

  // A device saved on a removed theme opens in Noir
  await pc.pg.evaluate(() => { const d = JSON.parse(localStorage.getItem('secondbrain.v1') || '{}'); d.settings = { ...(d.settings || {}), theme: 'cherry' }; localStorage.setItem('secondbrain.v1', JSON.stringify(d)); });
  await pc.pg.reload();
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'noir', 'a removed theme (Cherry) falls back to Noir');

  // A device still on an old default (Ember or Volcano) moves to Noir once
  await pc.pg.click('#theme-toggle');
  await pc.pg.click('#theme-options [data-theme="ember"]');
  await pc.pg.click('#theme-dialog button[value="done"]');
  await pc.pg.reload();
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'ember', 'picking Ember after the switch is kept');
  await pc.pg.evaluate(() => localStorage.setItem('secondbrain.skinv', '2'));
  await pc.pg.reload();
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'noir', 'a device on the Ember default (version 2) moves to Noir once');
  await pc.pg.evaluate(() => { state.settings.theme = 'volcano'; save(); localStorage.setItem('secondbrain.skinv', '3'); });
  await pc.pg.reload();
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'noir', 'a device on the Volcano default (version 3) moves to Noir once');
  await pc.pg.click('#theme-toggle');
  await pc.pg.click('#theme-options [data-theme="blaze"]');
  await pc.pg.click('#theme-dialog button[value="done"]');
  await pc.pg.reload();
  assert.equal(await pc.pg.getAttribute('html', 'data-skin'), 'blaze', 'picking Blaze again is kept');

  // Top 3 typed on the PC today survives the tablet's new-day reset
  await pc.pg.fill('.top3-text[data-i="0"]', 'Ship it');
  await syncAndWait(pc.pg);
  await tab.pg.evaluate(() => { state.top3.date = '2000-01-01'; rollover(); });
  await syncAndWait(tab.pg);
  assert.equal(await tab.pg.evaluate(() => state.top3.items[0]), 'Ship it');

  // Both devices complete the same repeating task before syncing: still one next occurrence
  await pc.pg.evaluate(() => { state.tasks.push(newTask({ text: 'Weekly review', due: dateKey(), repeat: 'weekly' })); commit(); });
  await syncAndWait(pc.pg);
  await syncAndWait(tab.pg);
  const doneBoth = () => { clearTimeout(sync.debounce); const t = state.tasks.find((x) => x.text === 'Weekly review' && !x.done); setTaskDone(t, true); commit(); clearTimeout(sync.debounce); };
  await pc.pg.evaluate(doneBoth);
  await tab.pg.evaluate(doneBoth);
  await syncAndWait(tab.pg);
  await syncAndWait(pc.pg);
  await syncAndWait(tab.pg);
  for (const d of [pc, tab]) {
    const open = await d.pg.evaluate(() => state.tasks.filter((t) => t.text === 'Weekly review' && !t.done).length);
    assert.equal(open, 1, 'one next occurrence after both devices completed it');
  }

  // Nothing to change -> no write; unchanged polls use the ETag (304)
  const w = gistStore.writes;
  await syncAndWait(pc.pg);
  await syncAndWait(tab.pg);
  assert.equal(gistStore.writes, w, 'idle sync does not write');

  // Wrong passphrase on a third device: refused, nothing overwritten, setup not kept
  const bad = await openDevice('bad', { width: 1200, height: 800 });
  const contentBefore = stored.content;
  await connect(bad.pg, 'wrong passphrase!!');
  assert.match(await bad.pg.textContent('#sync-msg'), /passphrase doesn.t match/);
  assert.equal(stored.content, contentBefore);
  assert.equal(await bad.pg.evaluate(() => localStorage.getItem('secondbrain.sync')), null);
  // Bad token
  await connect(bad.pg, 'correct horse battery', 'github_pat_' + 'B'.repeat(40));
  assert.match(await bad.pg.textContent('#sync-msg'), /rejected the token/);
  if (shots) await pc.pg.screenshot({ path: path.join(shots, 'sync-pc.png') });
  await bad.c.close();
  await tab.c.close();
  await pc.c.close();
}

assert.deepEqual(errors, [], 'page errors: ' + errors.join('\n'));
await browser.close();
console.log('All dashboard smoke checks passed ✓');
