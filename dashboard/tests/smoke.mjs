// Browser smoke test for the dashboard.
// Run: NODE_PATH=$(npm root -g) node dashboard/tests/smoke.mjs   (needs Playwright + Chromium)
// Opens the page from disk, exercises every section and fails on any page error.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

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
assert.equal(await page.locator('#task-list li:not(.empty)').count(), 2);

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
assert.equal(await page.locator('#task-list li:not(.empty)').count(), 4);
await page.locator('#task-list li', { hasText: 'Ship dashboard' }).locator('input[type=checkbox]').click();
assert.equal(await page.locator('#task-list li:not(.empty)').count(), 3);

// Top 3 + schedule
await page.fill('.top3-text[data-i="0"]', 'Finish report');
await page.fill('#block-time', '00:01');
await page.fill('#block-label', 'Plan the day');
await page.click('#block-form button');
assert.equal(await page.locator('#block-list li.now').count(), 1);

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
await shot('youtube');

// Research: Wikipedia preview, save to Brain, saved resources, source buttons
await page.goto(pageUrl + '#research');
assert.ok(await page.locator('#source-groups button', { hasText: 'Stack Overflow' }).count());
assert.ok(await page.locator('#source-groups button', { hasText: 'Metacritic' }).count());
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
const [popup] = await Promise.all([ctx.waitForEvent('page'), page.click('#source-groups button:has-text("Stack Overflow")')]);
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

assert.deepEqual(errors, [], 'page errors: ' + errors.join('\n'));
await browser.close();
console.log('All dashboard smoke checks passed ✓');
