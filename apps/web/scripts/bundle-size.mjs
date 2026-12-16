// F.16.9: boshlang'ich JS byudjeti (gzip). `pnpm build` dan keyin `pnpm size`.
// Har kirish HTML'i (`dist/index.html`, `dist/form.html`) yuklaydigan JS: `<script src>` va
// `modulepreload` + ularning STATIK importlari (rekursiv; `import()` — lazy, hisobga kirmaydi).
// Byudjetdan oshsa ro'yxatni chiqaradi va exit 1. `--verbose` — har chunk hajmi, `--dist=<papka>` —
// boshqa yig'ilma papkasi.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const distArg = process.argv.find((a) => a.startsWith('--dist='));
const dist = distArg
  ? resolve(distArg.slice('--dist='.length))
  : join(import.meta.dirname, '..', 'dist');
const verbose = process.argv.includes('--verbose');

/** Kirish → byudjet (KB, gzip). */
const BUDGETS = [
  { html: 'index.html', label: 'Asosiy ilova', budgetKb: 200 },
  { html: 'form.html', label: 'Ochiq forma (/f/:slug)', budgetKb: 100 },
];

const KB = 1024;
const gzCache = new Map();
function gz(file) {
  if (!gzCache.has(file)) gzCache.set(file, gzipSync(readFileSync(file), { level: 9 }).length);
  return gzCache.get(file);
}

/** `/assets/x.js` → absolyut yo'l. */
const toFile = (url) => join(dist, url.replace(/^\//, ''));

/** JS fayldagi statik importlar (minifikatsiyadan keyingi `import…from"./x.js"` va `import"./x.js"`). */
function staticImports(file) {
  const src = readFileSync(file, 'utf8');
  const out = new Set();
  // `import{a}from"./x.js"`, `import x from"./x.js"`, `import"./x.js"`, `export{a}from"./x.js"`
  const re = /(?:^|[;\s}])(?:import|export)\s*(?:[\w*{}\s,$]+?\s*from\s*)?["']([^"']+\.js)["']/g;
  for (const m of src.matchAll(re)) {
    const spec = m[1];
    if (!spec.startsWith('.') && !spec.startsWith('/')) continue;
    out.add(spec.startsWith('/') ? toFile(spec) : join(dirname(file), spec));
  }
  return out;
}

function initialJs(htmlName) {
  const html = readFileSync(join(dist, htmlName), 'utf8');
  const roots = new Set();
  for (const m of html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)) roots.add(m[1]);
  for (const m of html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g))
    roots.add(m[1]);
  const seen = new Set();
  const queue = [...roots].map(toFile);
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f) || !existsSync(f)) continue;
    seen.add(f);
    for (const dep of staticImports(f)) queue.push(dep);
  }
  return [...seen];
}

if (!existsSync(join(dist, 'index.html'))) {
  console.error("dist/ yo'q — avval `pnpm build` (yoki `vite build`).");
  process.exit(1);
}

let failed = false;
for (const { html, label, budgetKb } of BUDGETS) {
  if (!existsSync(join(dist, html))) continue;
  const files = initialJs(html)
    .map((f) => ({ name: posix.basename(f), gz: gz(f) }))
    .sort((a, b) => b.gz - a.gz);
  const total = files.reduce((s, f) => s + f.gz, 0);
  const ok = total <= budgetKb * KB;
  if (!ok) failed = true;
  console.log(
    `${ok ? 'OK ' : 'OSHDI'} ${label}: ${(total / KB).toFixed(1)} KB gzip / ${budgetKb} KB (${files.length} ta JS)`,
  );
  if (verbose || !ok)
    for (const f of files) console.log(`      ${(f.gz / KB).toFixed(1).padStart(6)} KB  ${f.name}`);
}
process.exit(failed ? 1 : 0);
