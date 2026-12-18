import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { TEST_ENV } from '../../vitest.config.js';

/** 8-modul (S.7): `JWT_SHOP_SECRET`, `SHOP_ORIGIN` env tekshiruvi — alohida jarayonda (`process.exit`). */
function load(extra: Record<string, string>) {
  return spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      '-e',
      "const { env } = await import('./src/config/env.ts'); console.log(JSON.stringify({ s: env.JWT_SHOP_SECRET ?? null, o: env.SHOP_ORIGIN ?? null }))",
    ],
    { env: { ...process.env, ...TEST_ENV, ...extra }, encoding: 'utf8', timeout: 30_000 },
  );
}

describe("env: do'kon kaliti (8.3.8, S.7)", () => {
  it("xodim kaliti bilan bir xil → server ishga tushmaydi; bo'sh → do'kon o'chiq, server ishlaydi", () => {
    const same = load({ JWT_SHOP_SECRET: TEST_ENV.JWT_ACCESS_SECRET });
    expect(same.status).toBe(1);
    expect(same.stderr).toMatch(/JWT_SHOP_SECRET/);
    const empty = load({ JWT_SHOP_SECRET: '', SHOP_ORIGIN: '' });
    expect(empty.status).toBe(0);
    expect(JSON.parse(empty.stdout)).toEqual({ s: null, o: null });
    const list = load({ SHOP_ORIGIN: 'https://a.example, https://b.example' });
    expect(JSON.parse(list.stdout).o).toEqual(['https://a.example', 'https://b.example']);
  });
});
