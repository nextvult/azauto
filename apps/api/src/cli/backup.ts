/**
 * Zaxira buyruqlari (7.8, 7.16): `pnpm backup:<buyruq> …`
 *   run [--kind=manual|pre-deploy|scheduled]   — bitta zaxira (cron yoki deploy skripti uchun)
 *   list                                       — mahalliy va tashqi nusxalar
 *   restore <ref> [--dry-run] [--skip-pre] [--force] [--yes]
 *   restore-files --to <papka> [--prefix media/]
 *   verify [ref]
 *   decrypt <kirish> <chiqish>
 * Hamma tashqi buyruq `execFile` bilan (shell yo'q). Tiklash mavjud bazani o'chirmaydi.
 */
import { createInterface } from 'node:readline/promises';
import { prisma } from '../lib/prisma.js';
import { closeAllRedis } from '../lib/redis.js';
import { backupConfig } from '../modules/backup/backup.config.js';
import { runBackup, type BackupKindT } from '../modules/backup/backup.service.js';
import { decryptFile } from '../modules/backup/crypto.js';
import {
  listAllBackups,
  restoreBackup,
  restoreFiles,
  verifyBackup,
} from '../modules/backup/restore.js';

const [cmd, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((a) => a.startsWith('--') && !a.includes('=')));
const opt = (name: string): string | undefined => {
  const eq = rest.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};
const positional = rest.filter(
  (a, i) => !a.startsWith('--') && !(i > 0 && ['--to', '--prefix'].includes(rest[i - 1]!)),
);
const log = (s: string) => console.log(s);

const KINDS: Record<string, BackupKindT> = {
  manual: 'MANUAL',
  scheduled: 'SCHEDULED',
  'pre-deploy': 'PRE_DEPLOY',
  'pre-restore': 'PRE_RESTORE',
};

async function confirm(q: string): Promise<boolean> {
  if (flags.has('--yes')) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question(`${q} [yes/no] `);
  rl.close();
  return a.trim().toLowerCase() === 'yes';
}

async function main(): Promise<number> {
  switch (cmd) {
    case 'run': {
      const kind = KINDS[opt('kind') ?? 'manual'];
      if (!kind) throw new Error('--kind: manual | scheduled | pre-deploy');
      const r = await runBackup({ kind });
      log(`${r.status}${r.error ? ` (${r.error})` : ''}: ${r.path ?? '—'}`);
      return r.status === 'OK' ? 0 : 1;
    }
    case 'list': {
      for (const b of await listAllBackups()) {
        log(
          `${b.source.padEnd(6)} ${b.at?.toISOString() ?? '—'}  ${String(b.size ?? '').padStart(12)}  ${b.ref}`,
        );
      }
      return 0;
    }
    case 'restore': {
      const ref = positional[0];
      if (!ref) throw new Error('backup:restore <ref>');
      const dry = flags.has('--dry-run');
      if (
        !dry &&
        !(await confirm(
          `Baza ${ref} dan tiklanadi (joriy baza _old_ nomi bilan qoladi). Davom etilsinmi?`,
        ))
      ) {
        return 1;
      }
      const r = await restoreBackup({
        ref,
        dryRun: dry,
        skipPre: flags.has('--skip-pre'),
        force: flags.has('--force'),
        beforeSwap: () => prisma.$disconnect(),
        log,
      });
      if (!r.dryRun) {
        log('Keyingi qadamlar:');
        log("  1. pnpm db:deploy (kod yangiroq bo'lsa)");
        log("  2. API va worker'ni ishga tushiring");
        log('  3. pnpm analytics:rebuild');
        log('  4. Tizim holatini tekshiring');
        log(`  Eski baza: ${r.oldDb} (qo'lda o'chiriladi)`);
      }
      return 0;
    }
    case 'restore-files': {
      const to = opt('to');
      if (!to) throw new Error('backup:restore-files --to <papka>');
      const r = await restoreFiles({ to, prefix: opt('prefix'), log });
      log(`Tiklandi: ${r.restored}, mavjud (o'tkazildi): ${r.skipped}`);
      return 0;
    }
    case 'verify': {
      const r = await verifyBackup({ ref: positional[0], log });
      log(`${r.status}${r.error ? ` (${r.error})` : ''}`);
      return r.status === 'OK' ? 0 : 1;
    }
    case 'decrypt': {
      const [src, dst] = positional;
      if (!src || !dst) throw new Error('backup:decrypt <kirish> <chiqish>');
      if (!backupConfig.passphrase) throw new Error('BACKUP_ENCRYPTION_PASSPHRASE berilmagan');
      await decryptFile(src, dst, backupConfig.passphrase);
      log(`Tayyor: ${dst}`);
      return 0;
    }
    default:
      log('Buyruqlar: run | list | restore | restore-files | verify | decrypt');
      return 1;
  }
}

let code = 1;
try {
  code = await main();
} catch (err) {
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
} finally {
  await prisma.$disconnect().catch(() => undefined);
  await closeAllRedis().catch(() => undefined);
}
process.exit(code);
