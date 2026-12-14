import { execFileSync } from 'node:child_process';
import { TEST_ENV } from '../vitest.config.js';

/** Test bazasiga migratsiyalarni qo'llash (bir marta). */
export default function setup(): void {
  const url = new URL(TEST_ENV.DATABASE_URL);
  // Himoya: tasodifan dev/prod bazasini tozalab yubormaslik.
  if (!url.pathname.endsWith('_test')) {
    throw new Error(`Test bazasi nomi "_test" bilan tugashi kerak: ${url.pathname}`);
  }
  try {
    execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], {
      env: { ...process.env, DATABASE_URL: TEST_ENV.DATABASE_URL },
      stdio: 'pipe',
    });
  } catch (err) {
    const e = err as { stdout?: Buffer; stderr?: Buffer };
    console.error(e.stdout?.toString(), e.stderr?.toString());
    throw err;
  }
}
