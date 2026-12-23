import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default defineConfig((env) =>
  mergeConfig(viteConfig(env), {
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      // Xotira cheklangan (parallel agentlar): ishchilar soni kam.
      maxWorkers: 2,
      testTimeout: 15_000,
      coverage: {
        provider: 'v8',
        include: ['src/api/**', 'src/auth/**', 'src/realtime/**', 'src/lib/autosave.ts'],
        exclude: ['src/**/*.test.{ts,tsx}'],
        reporter: ['text', 'html'],
        // F.15.2: qatorlar ≥ 90%. 2-bosqich (5 agent) tugagach yoqiladi:
        // thresholds: { lines: 90 },
      },
    },
  }),
);
