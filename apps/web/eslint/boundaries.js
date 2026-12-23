// @ts-check
/**
 * Qatlam chegaralari (F.3.1, src/SHARTNOMA.md):
 *   lib, ui, i18n  ←  api, auth  ←  realtime  ←  app  ←  features
 * Pastki qatlam yuqorisini import qilmaydi; `features/A` `features/B` ga kirmaydi;
 * ishlab chiqish kodi `src/test` ni import qilmaydi (istisno: feature ichidagi test yordamchilari —
 * `features/<nom>/…/testing/`, `test-utils.ts`, `testUtils.ts`). Nisbiy yo'l va `@/` alias ikkalasi tekshiriladi.
 * Dinamik `import()` (lazy sahifa, F.14.1) cheklanmaydi.
 */
import path from 'node:path';

/** @type {Record<string, number>} */
const RANK = { lib: 0, ui: 0, i18n: 0, api: 1, auth: 1, realtime: 2, pwa: 2, app: 3, features: 4 };

/**
 * @param {string} rel `src/` ga nisbatan yo'l (posix)
 * @returns {{ zone: string, feature?: string } | null}
 */
function zoneOf(rel) {
  const parts = rel.split('/');
  const top = parts[0] ?? '';
  if (top === 'features') return { zone: 'features', feature: parts[1] ?? '' };
  if (top === 'test') return { zone: 'test' };
  if (top in RANK) return { zone: top };
  return { zone: 'root' }; // main.tsx va h.k.
}

/** @param {string} file */
function isTestFile(file) {
  return /\.test\.[jt]sx?$/.test(file) || /[\\/]src[\\/]test[\\/]/.test(file);
}

/**
 * Feature ichidagi test yordamchilari (MSW handlerlari, fabrikalar): `@/test` ni import qila oladi,
 * lekin test fayli emas — qatlam va feature'lararo qoidalar ular uchun ham amal qiladi.
 * @param {string} file
 */
function isTestHelper(file) {
  return (
    /[\\/]src[\\/]features[\\/].+[\\/]testing[\\/]/.test(file) ||
    /[\\/](test-utils|testUtils)\.[jt]sx?$/.test(file)
  );
}

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Qatlam chegaralari (F.3.1)' },
    schema: [
      {
        type: 'object',
        properties: { allowZones: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
    messages: {
      upward:
        '`{{from}}` qatlami `{{to}}` ni import qila olmaydi (F.3.1, SHARTNOMA: qatlamlar faqat pastdan yuqoriga).',
      crossFeature:
        '`features/{{from}}` `features/{{to}}` ga kira olmaydi (F.3.1): umumiy narsani lib/, ui/ yoki packages/shared ga chiqaring.',
      testImport: 'Ishlab chiqish kodi `src/test` ni import qila olmaydi.',
    },
  },
  create(context) {
    const filename = context.filename.split(path.sep).join('/');
    const srcIdx = filename.lastIndexOf('/src/');
    if (srcIdx === -1) return {};
    const srcRoot = filename.slice(0, srcIdx + 5);
    const fromRel = filename.slice(srcIdx + 5);
    const from = zoneOf(fromRel);
    if (!from) return {};
    const testFile = isTestFile(filename);
    const testHelper = !testFile && isTestHelper(filename);
    /** Aniq istisno (eslint.config.js da fayl bo'yicha): shu zonalarga yuqoriga import ruxsat. */
    const allowZones = new Set(
      /** @type {{ allowZones?: string[] } | undefined} */ (context.options[0])?.allowZones ?? [],
    );

    /** @param {import('estree').Node} node @param {unknown} source @param {boolean} dynamic */
    function check(node, source, dynamic) {
      if (typeof source !== 'string') return;
      let targetAbs;
      if (source.startsWith('@/')) targetAbs = srcRoot + source.slice(2);
      else if (source.startsWith('.'))
        targetAbs = path.posix.resolve(path.posix.dirname(filename), source);
      else return;
      if (!targetAbs.startsWith(srcRoot)) return;
      const to = zoneOf(targetAbs.slice(srcRoot.length));
      if (!to || !from) return;

      if (to.zone === 'test') {
        if (!testFile && !testHelper) context.report({ node, messageId: 'testImport' });
        return;
      }
      if (testFile) return;
      if (from.zone === 'features' && to.zone === 'features') {
        if (from.feature !== to.feature)
          context.report({
            node,
            messageId: 'crossFeature',
            data: { from: from.feature ?? '', to: to.feature ?? '' },
          });
        return;
      }
      if (dynamic || from.zone === 'root') return;
      const fr = RANK[from.zone];
      const tr = RANK[to.zone];
      if (fr === undefined || tr === undefined) return;
      if (tr > fr && !allowZones.has(to.zone))
        context.report({ node, messageId: 'upward', data: { from: from.zone, to: to.zone } });
    }

    return {
      ImportDeclaration: (n) => check(n, n.source.value, false),
      ExportNamedDeclaration: (n) => n.source && check(n, n.source.value, false),
      ExportAllDeclaration: (n) => check(n, n.source.value, false),
      ImportExpression: (n) => n.source.type === 'Literal' && check(n, n.source.value, true),
    };
  },
};

export default { rules: { boundaries: rule } };
