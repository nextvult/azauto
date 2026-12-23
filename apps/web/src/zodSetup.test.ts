import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

// Test jarayonida zod allaqachon yuklangan (sozlamasi o'qilgan) — shuning uchun toza Node jarayonida:
// avval `zodSetup`, keyin zod, xuddi brauzerdagi kirish nuqtasi tartibida.
describe('zodSetup', () => {
  it('zod yuklanganda `jitless` yoqilgan (CSP ostida eval sinovi yo‘q)', () => {
    // Vitest `apps/web` ildizidan ishlaydi (jsdom muhitida `import.meta.url` fayl manzili emas).
    const root = process.cwd();
    const setup = pathToFileURL(resolve(root, 'src/zodSetup.ts')).href;
    const code = `await import(${JSON.stringify(setup)});
const { config } = await import('zod/v4/core');
process.stdout.write(String(config().jitless));`;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(out).toBe('true');
  });
});
