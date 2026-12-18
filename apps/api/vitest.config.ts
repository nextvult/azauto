import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

/** Test bazasi `azauto_test`, Redis 15-baza (A.8). Har test oldidan tozalanadi (test/setup.ts). */
const CHROMIUM = findChromium();

export const TEST_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:1@localhost:5432/azauto_test',
  REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15',
  JWT_ACCESS_SECRET: 'test-access-secret-that-is-long-enough-0123456789',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  WEB_ORIGIN: 'http://localhost:5173',
  TRUST_PROXY: 'false',
  COOKIE_SECURE: 'true',
  APP_VERSION: '1.0.0',
  LOG_LEVEL: 'silent',
  FILES_DIR: process.env.TEST_FILES_DIR ?? '/tmp/azauto-test-files',
  FILE_URL_SECRET: 'test-file-url-secret-that-is-long-enough-0123456789',
  TEST_CHANNEL_ENABLED: 'true',
  VAPID_PUBLIC_KEY:
    'BN2csLhPRCa2yv7lyBJL_ejdiiL9E6743Sg0eY2btKle3fWEv-MCuT7pvBvf_ni4YWg2KkBrwjLfUUZSyM0o5do',
  VAPID_PRIVATE_KEY: 'Z4LzQ-qU7v6YrNyPEgZ6tcMrBO-5sc4bKsDE1yMtTbo',
  VAPID_SUBJECT: 'mailto:test@example.com',
  // 8-modul (8.10.8): do'kon tokeni.
  JWT_SHOP_SECRET: 'test-shop-secret-that-is-long-enough-0123456789',
  // 4-modul: prays PDF testi uchun Chromium (4.13.3). Topilmasa PDF testi o'tkazib yuboriladi.
  ...(CHROMIUM ? { PDF_CHROMIUM_PATH: CHROMIUM } : {}),
};

/**
 * Chromium yo'li: `PDF_CHROMIUM_PATH`, PATH'dagi `chromium`/`google-chrome`, yoki NixOS'da
 * `nix build nixpkgs#chromium` bilan olingan nusxa (`/nix/store/<hash>-chromium-<versiya>`).
 */
function findChromium(): string | null {
  if (process.env.PDF_CHROMIUM_PATH) return process.env.PDF_CHROMIUM_PATH;
  for (const dir of (process.env.PATH ?? '').split(':')) {
    for (const name of ['chromium', 'chromium-browser', 'google-chrome']) {
      if (dir && existsSync(join(dir, name))) return join(dir, name);
    }
  }
  try {
    const hit = readdirSync('/nix/store').find((n) => /^[a-z0-9]{32}-chromium-\d[\d.]*$/.test(n));
    if (hit && existsSync(`/nix/store/${hit}/bin/chromium`))
      return `/nix/store/${hit}/bin/chromium`;
  } catch {
    // NixOS emas
  }
  return null;
}

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup.ts'],
    // Bitta test bazasi: fayllar ketma-ket.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: TEST_ENV,
  },
});
