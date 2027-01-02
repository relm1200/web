// Builds the version of the dashboard that runs as a page inside Claude (claude.ai and the Claude apps).
// Same app.js and styles.css; index.html loses the parts a Claude page can't use (its own security
// policy, the install manifest, service worker), and gains the page description Claude asks for.
//   node dashboard/tools/build-claude.mjs   ->  dashboard/dist/claude/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist', 'claude');
fs.rmSync(out, { recursive: true, force: true });
for (const d of ['icons', 'fonts', 'img', 'vendor/pdfjs']) fs.mkdirSync(path.join(out, d), { recursive: true });

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const drop = [
  /\s*<meta http-equiv="Content-Security-Policy"[^>]*>/,
  /\s*<link rel="manifest"[^>]*>/,
  /\s*<link rel="apple-touch-icon"[^>]*>/,
  /\s*<meta name="(?:mobile-web-app-capable|apple-mobile-web-app-[a-z-]+)"[^>]*>/g,
];
for (const re of drop) {
  if (!re.test(html)) throw new Error('build-claude: expected to find ' + re);
  html = html.replace(re, '');
}
const search = 'Chadwick Core 2 OS: a personal dashboard with a console-style dark interface: today\'s tasks, Top 3, a focus timer, '
  + 'a calendar with recurring tasks and reminders, notes, and lists for shows, games, music, YouTube channels and research links. '
  + 'You add and tick off tasks, plan your day and keep notes; it saves to your account and works on desktop and tablet.';
html = html.replace('</title>', `</title>\n  <meta name="claude:search" content="${search.replace(/"/g, '&quot;')}">`);
fs.writeFileSync(path.join(out, 'index.html'), html);
for (const f of ['app.js', 'tags.js', 'music.js', 'projects.js', 'plan.js', 'mindmap.js', 'hub.js', 'journal.js', 'files.js', 'motion.js', 'itlab.js', 'insights.js', 'ac6.js', 'chat.js', 'school.js', 'family.js', 'flow.js', 'homeschool.js', 'ent.js', 'gcal.js', 'library.js', 'mobile.js', 'styles.css', 'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js', 'vendor/pdfjs/LICENSE.txt', 'vendor/pdfjs/README.txt', 'icons/icon.svg', 'icons/icon-192.png', 'fonts/manrope-latin-wght.woff2', 'fonts/OFL-Manrope.txt', 'fonts/outfit-latin-wght.woff2', 'fonts/OFL-Outfit.txt', 'fonts/geist-mono-latin-wght.woff2', 'fonts/OFL-Geist-Mono.txt', 'img/liquid-bg.jpg', 'img/nebula.svg']) fs.copyFileSync(path.join(root, f), path.join(out, f));
console.log('Built', path.relative(process.cwd(), out));
