/**
 * T29, T13 (lint qismi): F.2.2 / F.5.2 / F.3.1 taqiqlari ESLint'da haqiqatan ishlaydi.
 * Kod virtual fayl sifatida tekshiriladi; tipli qoidalar o'chiriladi (ular bu taqiqlarga aloqasiz).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROLES } from '@azauto/shared';
import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { beforeAll, describe, expect, it } from 'vitest';

const webRoot = path.resolve(import.meta.dirname, '../..');
let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint({
    cwd: webRoot,
    overrideConfig: [tseslint.configs.disableTypeChecked],
  });
});

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(webRoot, filePath) });
  const msgs = result?.messages ?? [];
  const fatal = msgs.find((m) => m.fatal);
  if (fatal) throw new Error(`parse xato: ${fatal.message}`);
  return msgs.filter((m) => m.severity === 2).map((m) => m.ruleId ?? '');
}

describe('T29: tarmoq faqat src/api/client.ts va publicClient.ts da (F.2.2)', () => {
  it('komponentda fetch(...) — xato', async () => {
    const ids = await ruleIds(
      "export function A() { void fetch('/api/v1/x'); return null; }\n",
      'src/features/a/components/A.tsx',
    );
    expect(ids).toContain('no-restricted-globals');
  });
  it('window.fetch, XMLHttpRequest, axios — xato', async () => {
    const ids = await ruleIds(
      "import axios from 'axios';\nvoid window.fetch('/x');\nnew XMLHttpRequest();\nvoid axios;\n",
      'src/lib/x.ts',
    );
    expect(ids).toEqual(
      expect.arrayContaining([
        'no-restricted-properties',
        'no-restricted-globals',
        'no-restricted-imports',
      ]),
    );
  });
  it('src/api/client.ts da fetch — xato yo’q', async () => {
    const ids = await ruleIds(
      "export const go = () => fetch('/api/v1/x', { credentials: 'same-origin' });\n",
      'src/api/client.ts',
    );
    expect(ids).toEqual([]);
  });
  it('src/api/publicClient.ts da fetch — xato yo’q (ochiq forma bundle’i, F.14.1)', async () => {
    const ids = await ruleIds(
      "export const go = () => fetch('/api/public/x', { credentials: 'same-origin' });\n",
      'src/api/publicClient.ts',
    );
    expect(ids).toEqual([]);
  });
  it('test faylida ham fetch taqiqlangan (MSW ishlatiladi)', async () => {
    const ids = await ruleIds("void fetch('/x');\n", 'src/features/a/a.test.ts');
    expect(ids).toContain('no-restricted-globals');
  });
});

describe('F.2.2: brauzer xotirasi faqat src/lib/storage.ts da', () => {
  it('feature ichida localStorage.setItem — xato', async () => {
    const ids = await ruleIds("localStorage.setItem('k', 'v');\n", 'src/features/a/x.ts');
    expect(ids).toContain('no-restricted-globals');
  });
  it('window.sessionStorage — xato', async () => {
    const ids = await ruleIds("window.sessionStorage.getItem('k');\n", 'src/app/x.ts');
    expect(ids).toContain('no-restricted-properties');
  });
  it('src/lib/storage.ts da — ruxsat', async () => {
    const ids = await ruleIds(
      "export const v = localStorage.getItem('k');\n",
      'src/lib/storage.ts',
    );
    expect(ids).toEqual([]);
  });
});

describe('F.2.2: rol bilan solishtirish taqiqlangan', () => {
  it("user.role === 'ADMIN' — xato", async () => {
    const ids = await ruleIds(
      "declare const user: { role: string };\nexport const a = user.role === 'ADMIN';\n",
      'src/features/a/x.ts',
    );
    expect(ids).toContain('no-restricted-syntax');
  });
  it("'OPERATOR' !== role, switch/case va includes — xato", async () => {
    const code = [
      'declare const role: string;',
      "export const a = 'OPERATOR' !== role;",
      "switch (role) { case 'WHOLESALE_MANAGER': break; }",
      "export const b = ['ADMIN', 'OPERATOR'].includes(role);",
    ].join('\n');
    const ids = await ruleIds(code, 'src/app/x.ts');
    // includes massividagi har rol alohida xabar beradi: 1 + 1 + 2.
    expect(ids.filter((i) => i === 'no-restricted-syntax')).toHaveLength(4);
  });
  it('bosqich roli (STAGE_ROLES) bilan solishtirish — ruxsat', async () => {
    const ids = await ruleIds(
      "declare const stage: { role: string };\nexport const a = stage.role === 'NEW';\n",
      'src/features/a/x.ts',
    );
    expect(ids).toEqual([]);
  });
  it('lint ro’yxatidagi rollar packages/shared ROLES bilan bir xil', async () => {
    const text = readFileSync(path.join(webRoot, 'eslint.config.js'), 'utf8');
    const m = /const ROLE_RE = '\/\^\(([A-Z_|]+)\)/.exec(text);
    expect(m?.[1]?.split('|').sort()).toEqual([...ROLES].sort());
  });
});

describe('F.2.2: any taqiqlangan', () => {
  it('any — xato', async () => {
    const ids = await ruleIds('export const x = (v: any) => v;\n', 'src/lib/x.ts');
    expect(ids).toContain('@typescript-eslint/no-explicit-any');
  });
});

describe('T13 (lint): queryKey faqat fabrikadan (F.5.2)', () => {
  it("useQuery({ queryKey: ['x'] }) — xato", async () => {
    const code =
      "import { useQuery } from '@tanstack/react-query';\nexport const useX = () => useQuery({ queryKey: ['x'], queryFn: () => 1 });\n";
    const ids = await ruleIds(code, 'src/features/a/queries.ts');
    expect(ids).toContain('no-restricted-syntax');
  });
  it('fabrika bilan — ruxsat', async () => {
    const code =
      "import { useQuery } from '@tanstack/react-query';\nimport { xKeys } from './keys';\nexport const useX = () => useQuery({ queryKey: xKeys.all, queryFn: () => 1 });\n";
    expect(await ruleIds(code, 'src/features/a/queries.ts')).toEqual([]);
  });
  it('keys.ts ichida massiv — ruxsat', async () => {
    const code =
      "export const xKeys = { all: ['x'] as const };\nexport const q = { queryKey: ['x'] };\n";
    expect(await ruleIds(code, 'src/features/a/keys.ts')).toEqual([]);
  });
});

describe('F.3.1: qatlam chegaralari', () => {
  it('features/a → features/b — xato (nisbiy va @/ yo’l)', async () => {
    const code =
      "import { b } from '../../b/api';\nimport { c } from '@/features/b/keys';\nexport { b, c };\n";
    const ids = await ruleIds(code, 'src/features/a/pages/Page.tsx');
    expect(ids.filter((i) => i === 'azauto/boundaries')).toHaveLength(2);
  });
  it('features/a ichida o’z fayli — ruxsat', async () => {
    const ids = await ruleIds(
      "import { x } from '../api';\nexport { x };\n",
      'src/features/a/pages/P.tsx',
    );
    expect(ids).toEqual([]);
  });
  it('api | auth | realtime → features — xato', async () => {
    for (const from of ['src/api/x.ts', 'src/auth/x.ts', 'src/realtime/x.ts']) {
      const ids = await ruleIds("import { a } from '@/features/a/api';\nexport { a };\n", from);
      expect(ids).toContain('azauto/boundaries');
    }
  });
  it('pastki qatlam yuqorisini olmaydi: lib → api, api → app', async () => {
    expect(
      await ruleIds("import { api } from '@/api/client';\nexport { api };\n", 'src/lib/x.ts'),
    ).toContain('azauto/boundaries');
    expect(
      await ruleIds("import { x } from '../app/segmentStore';\nexport { x };\n", 'src/api/x.ts'),
    ).toContain('azauto/boundaries');
  });
  it('istisno: faqat src/lib/infinite.ts @/api/* ni oladi (F.5.4), auth/app ni emas', async () => {
    const code =
      "import { api } from '@/api/client';\nimport { k } from '@/api/keys';\nexport { api, k };\n";
    expect(await ruleIds(code, 'src/lib/infinite.ts')).toEqual([]);
    expect(await ruleIds(code, 'src/lib/format.ts')).toContain('azauto/boundaries');
    expect(
      await ruleIds(
        "import { x } from '@/auth/authStore';\nexport { x };\n",
        'src/lib/infinite.ts',
      ),
    ).toContain('azauto/boundaries');
  });
  it('yuqori pastkini oladi: app → api, features → app; lazy import() — ruxsat', async () => {
    expect(
      await ruleIds("import { api } from '@/api/client';\nexport { api };\n", 'src/app/x.ts'),
    ).toEqual([]);
    expect(
      await ruleIds(
        "import { useSegment } from '@/app/segmentStore';\nexport { useSegment };\n",
        'src/features/a/x.ts',
      ),
    ).toEqual([]);
    expect(
      await ruleIds(
        "export const P = () => import('@/features/a/pages/P');\n",
        'src/app/router.tsx',
      ),
    ).toEqual([]);
  });
  it('ishlab chiqish kodi src/test ni olmaydi', async () => {
    const ids = await ruleIds(
      "import { server } from '@/test';\nexport { server };\n",
      'src/app/x.ts',
    );
    expect(ids).toContain('azauto/boundaries');
  });
  it('istisno: feature ichidagi test yordamchilari `@/test` ni oladi, boshqa qoidalar amal qiladi', async () => {
    const code = "import { server } from '@/test';\nexport { server };\n";
    for (const file of [
      'src/features/a/testing/handlers.ts',
      'src/features/a/sub/testing/factories.ts',
      'src/features/a/test-utils.ts',
      'src/features/a/testUtils.ts',
    ]) {
      expect(await ruleIds(code, file)).toEqual([]);
    }
    // Oddiy feature fayli hamon taqiqda.
    expect(await ruleIds(code, 'src/features/a/api.ts')).toContain('azauto/boundaries');
    // Yordamchi boshqa feature'ga kira olmaydi.
    expect(
      await ruleIds(
        "import { b } from '@/features/b/api';\nexport { b };\n",
        'src/features/a/testing/handlers.ts',
      ),
    ).toContain('azauto/boundaries');
  });
});

describe('F.1.2: UI kutubxonasi faqat src/ui/ ichida', () => {
  const code = "import { DndContext } from '@dnd-kit/core';\nexport { DndContext };\n";
  it('feature ichida @dnd-kit — xato', async () => {
    expect(await ruleIds(code, 'src/features/deals/Board.tsx')).toContain('no-restricted-imports');
  });
  it('src/ui ichida — ruxsat', async () => {
    expect(await ruleIds(code, 'src/ui/dnd.ts')).toEqual([]);
  });
});
