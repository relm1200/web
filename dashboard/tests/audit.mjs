// Dashboard audit: the checks behind a change review (used by the dashboard-overseer agent).
// Run from dashboard/:  NODE_PATH=$(npm root -g) node tests/audit.mjs
// Static: every script parses, no duplicate ids or broken label links, offline list complete,
//         theme list the same in app.js, README and CLAUDE.md.
// Browser: every page × every theme × Puffed cards on/off × desktop/phone/tablet, watching for
//          errors, missing files, sideways scrolling, unnamed buttons and unreadable text.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import http from 'node:http';
import fs from 'node:fs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const problems = [];
const flag = (area, msg) => problems.push(`[${area}] ${msg}`);

/* ---------- Static checks ---------- */
for (const f of fs.readdirSync(root).filter((f) => f.endsWith('.js'))) {
  try { execFileSync(process.execPath, ['--check', path.join(root, f)], { stdio: 'pipe' }); } catch (e) { flag('syntax', `${f}: ${String(e.stderr).split('\n').slice(0, 4).join(' ')}`); }
}
const html = read('index.html');
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
[...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))].forEach((x) => flag('ids', `id "${x}" is used more than once in index.html`));
const dynamicIds = new Set([...read('projects.js').matchAll(/id: '([\w-]+)'/g)].map((m) => m[1]));
for (const attr of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'for']) {
  for (const m of html.matchAll(new RegExp(`\\s${attr}="([^"]+)"`, 'g'))) for (const x of m[1].split(/\s+/)) if (!ids.includes(x) && !dynamicIds.has(x)) flag('ids', `${attr}="${x}" points at an id that doesn't exist`);
}
const sw = read('sw.js');
const shell = [...(sw.match(/SHELL\s*=\s*\[([\s\S]*?)\]/) || [, ''])[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
shell.filter((f) => !fs.existsSync(path.join(root, f))).forEach((f) => flag('offline', `sw.js lists ${f}, which doesn't exist`));
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => './' + m[1].replace(/^\.\//, '')).filter((s) => !s.includes('vendor/'));
scripts.filter((s) => !shell.includes(s)).forEach((s) => flag('offline', `${s} is loaded by index.html but missing from the sw.js SHELL list`));
const themes = JSON.parse((read('app.js').match(/const THEMES = (\[[^\]]+\])/) || [, '[]'])[1].replace(/'/g, '"'));
const names = themes.map((t) => t[0].toUpperCase() + t.slice(1));
const claudeMd = fs.existsSync(path.join(root, '..', 'CLAUDE.md')) ? fs.readFileSync(path.join(root, '..', 'CLAUDE.md'), 'utf8') : '';
names.filter((n) => !claudeMd.includes(n)).forEach((n) => flag('themes', `CLAUDE.md's theme list is missing ${n}`));
names.filter((n) => !new RegExp(`\\*\\*${n}\\*\\*`).test(read('README.md'))).forEach((n) => flag('themes', `README has no **${n}** entry under Themes`));

/* ---------- Browser checks ---------- */
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.json': 'application/json', '.mjs': 'text/javascript' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.join(root, rel);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const seen = new Set();
const once = (area, msg) => { if (!seen.has(area + msg)) { seen.add(area + msg); flag(area, msg); } };

for (const [label, opts] of [['desktop', { viewport: { width: 1440, height: 1000 } }], ['phone', devices['Galaxy S9+']], ['tablet', devices['iPad (gen 7)']]]) {
  const ctx = await browser.newContext({ ...opts, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => once('errors', `${label}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error') once('errors', `${label} console: ${m.text().slice(0, 160)}`); });
  p.on('response', (r) => { if (r.url().startsWith(base) && r.status() >= 400) once('files', `${r.status()} ${r.url().slice(base.length)}`); });
  await p.goto(base + 'index.html'); await p.waitForTimeout(800);
  const views = await p.evaluate(() => VIEWS);
  for (const t of label === 'desktop' ? themes : ['noir', 'light', themes[themes.length - 2]]) for (const puff of [false, true]) {
    await p.evaluate(([t, puff]) => { state.settings.theme = t; applyTheme(); setPuff(puff); }, [t, puff]);
    for (const v of views) {
      await p.evaluate((v) => { location.hash = v; }, v); await p.waitForTimeout(label === 'desktop' ? 250 : 120);
      const r = await p.evaluate((checkContrast) => {
        const out = { over: document.documentElement.scrollWidth > innerWidth + 2 ? document.documentElement.scrollWidth : 0, unnamed: [], contrast: [] };
        out.unnamed = [...document.querySelectorAll('button, a[href], [role=button]')].filter((e) => e.offsetParent && !(e.getAttribute('aria-label') || e.textContent.trim() || e.title || e.getAttribute('aria-labelledby'))).map((e) => e.id || e.className).slice(0, 3);
        if (!checkContrast) return out;
        const parse = (c) => (c.match(/[\d.]+/g) || []).map(Number);
        const lum = ([r, g, b]) => { const f = (x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
        const scope = [...(document.querySelector('.view:not([hidden])') || document.body).querySelectorAll('*'), ...document.querySelectorAll('.sidebar *')];
        for (const el of scope) {
          if (!el.offsetParent || el.closest('[aria-hidden="true"]')) continue;
          const txt = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('');
          if (txt.length < 2) continue;
          const cs = getComputedStyle(el); const fg = parse(cs.color);
          if (cs.visibility === 'hidden' || +cs.opacity < .5 || (fg[3] !== undefined && fg[3] < .4)) continue;
          let e = el, bg = null;
          while (e && e !== document.body) { const s = getComputedStyle(e); if (s.backgroundImage !== 'none' && !/^url/.test(s.backgroundImage)) break; const c = parse(s.backgroundColor); if (c.length && (c[3] === undefined || c[3] > .85)) { bg = c; break; } e = e.parentElement; }
          if (!bg) continue;
          const a = lum(fg), b = lum(bg); const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
          if (ratio < 3) out.contrast.push(`${ratio.toFixed(2)}:1 "${txt.slice(0, 30)}"`);
        }
        return out;
      }, label === 'desktop');
      const where = `${label} ${t}${puff ? ' + Puffed' : ''} #${v}`;
      if (r.over) once('layout', `${where}: page scrolls sideways (${r.over}px wide)`);
      r.unnamed.forEach((u) => once('a11y', `${where}: button with no name (${u})`));
      r.contrast.forEach((c) => once('contrast', `${where}: text hard to read ${c}`));
    }
  }
  await ctx.close();
}
await browser.close(); server.close();

if (problems.length) { console.log(`Dashboard audit found ${problems.length} problem(s):`); problems.slice(0, 80).forEach((x) => console.log('  ' + x)); process.exit(1); }
console.log(`Dashboard audit passed ✓ (${themes.length} themes, Puffed on/off, desktop, phone and tablet)`);
