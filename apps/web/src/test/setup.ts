/** Vitest umumiy sozlamasi (F.15.0): jest-dom, MSW, polyfill'lar, testlar orasida tozalash. */
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { initTestI18n } from '@/i18n';
import { installPolyfills, resetPolyfills } from './polyfills';
import { loadResettableModules, resetAppState } from './resetAppState';
import { server } from './server';

installPolyfills();
initTestI18n('uz');

// Kutilmagan so'rov testni yiqitadi (msw 3: `onUnhandledFrame`, avvalgi `onUnhandledRequest`) (yashirin `fetch` ham ushlanadi, F.15.0.2).
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(async () => {
  cleanup();
  server.resetHandlers();
  await loadResettableModules();
  resetAppState();
  resetPolyfills();
  initTestI18n('uz');
});
afterAll(() => server.close());
