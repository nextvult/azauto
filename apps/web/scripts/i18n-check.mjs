// F.12.1: uz va ru kalitlari teng bo'lishi shart. Farq bo'lsa ro'yxatini chiqaradi va exit 1.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', 'src', 'i18n');
const LANGS = ['uz', 'ru'];

/** @param {unknown} obj @param {string} prefix @returns {string[]} */
function keys(obj, prefix = '') {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

const files = new Set(
  LANGS.flatMap((l) => readdirSync(join(root, l)).filter((f) => f.endsWith('.json'))),
);
const problems = [];
for (const file of [...files].sort()) {
  const sets = {};
  for (const l of LANGS) {
    const p = join(root, l, file);
    if (!existsSync(p)) {
      problems.push(`${l}/${file}: fayl yo'q`);
      sets[l] = new Set();
      continue;
    }
    try {
      sets[l] = new Set(keys(JSON.parse(readFileSync(p, 'utf8'))));
    } catch (e) {
      problems.push(`${l}/${file}: JSON xato — ${e instanceof Error ? e.message : String(e)}`);
      sets[l] = new Set();
    }
  }
  for (const a of LANGS)
    for (const b of LANGS) {
      if (a === b) continue;
      for (const k of sets[a])
        if (!sets[b].has(k)) problems.push(`${b}/${file}: «${k}» kaliti yo'q (${a} da bor)`);
    }
}

if (problems.length) {
  console.error(
    `i18n:check — ${problems.length} ta farq:\n` + problems.map((p) => `  - ${p}`).join('\n'),
  );
  process.exit(1);
}
console.log(`i18n:check — ${files.size} ta namespace, uz/ru kalitlari teng.`);
