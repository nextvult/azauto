/**
 * Worker'ni ishga tushirish (7-modul): `--max-old-space-size` ni `WORKER_MAX_OLD_SPACE_MB` dan
 * (standart 384) `NODE_OPTIONS` orqali beradi. Qiymat `.env` da ham bo'lishi mumkin, shuning uchun
 * fayl shu yerda o'qiladi (mavjud muhit o'zgaruvchilari ustun). API jarayoniga tegmaydi.
 *
 *   node scripts/worker.mjs          — `tsx src/worker.ts`
 *   node scripts/worker.mjs watch    — `tsx watch src/worker.ts` (dev)
 *
 * Sabab: chegara bo'lmasa V8 axlatni kech yig'adi va 100 000 qatorli importda RSS ~400 MB ga
 * o'sadi; 384 MB chegara bilan o'sish 150 MB dan kam (7.19).
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

if (process.env.NODE_ENV !== 'test' && existsSync('.env')) {
  const before = { ...process.env };
  process.loadEnvFile('.env');
  Object.assign(process.env, before);
}

const raw = process.env.WORKER_MAX_OLD_SPACE_MB ?? '384';
const mb = Number(raw);
if (!Number.isInteger(mb) || mb < 64 || mb > 65_536) {
  console.error(`WORKER_MAX_OLD_SPACE_MB noto'g'ri: ${raw} (64–65536 butun son)`);
  process.exit(1);
}

const nodeOptions = [
  ...(process.env.NODE_OPTIONS ?? '')
    .split(/\s+/)
    .filter((o) => o && !o.startsWith('--max-old-space-size')),
  `--max-old-space-size=${mb}`,
].join(' ');

const tsx = createRequire(import.meta.url).resolve('tsx/cli');
const args = process.argv[2] === 'watch' ? ['watch', '--clear-screen=false'] : [];
const child = spawn(process.execPath, [tsx, ...args, 'src/worker.ts'], {
  stdio: 'inherit',
  env: { ...process.env, NODE_OPTIONS: nodeOptions },
});

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => child.kill(sig));
}
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0);
});
