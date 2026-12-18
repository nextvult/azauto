import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { backupConfig, pgBin } from './backup.config.js';

/**
 * PostgreSQL buyruqlari (7.8): faqat `execFile` va argumentlar massivi (shell yo'q). Ulanish
 * ma'lumoti `PG*` muhit o'zgaruvchilari bilan beriladi — parol buyruq qatorida ko'rinmaydi.
 */

export interface PgTarget {
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
  /** URL'dagi `sslmode` va sertifikat parametrlari (`PGSSL*`): TLS talab qiluvchi server uchun. */
  ssl: Record<string, string>;
}

const SSL_PARAMS: Record<string, string> = {
  sslmode: 'PGSSLMODE',
  sslrootcert: 'PGSSLROOTCERT',
  sslcert: 'PGSSLCERT',
  sslkey: 'PGSSLKEY',
};

export function parseDbUrl(url: string): PgTarget {
  const u = new URL(url);
  return {
    host: decodeURIComponent(u.hostname || 'localhost'),
    port: u.port || '5432',
    user: decodeURIComponent(u.username || 'postgres'),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.replace(/^\//, '')),
    ssl: Object.fromEntries(
      Object.entries(SSL_PARAMS).flatMap(([p, envName]) => {
        const v = u.searchParams.get(p);
        return v ? [[envName, v]] : [];
      }),
    ),
  };
}

export function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${encodeURIComponent(database)}`;
  return u.toString();
}

function pgEnv(t: PgTarget): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? '',
    HOME: process.env.HOME ?? '',
    LANG: 'C.UTF-8',
    PGHOST: t.host,
    PGPORT: t.port,
    PGUSER: t.user,
    PGPASSWORD: t.password,
    PGDATABASE: t.database,
    PGCONNECT_TIMEOUT: '10',
    ...t.ssl,
  };
}

function onPath(name: string): boolean {
  return (process.env.PATH ?? '').split(':').some((d) => d && existsSync(join(d, name)));
}

/** `nice -n 19 ionice -c3 <cmd>` (7.8.1): bo'lmagan tizimda oddiy ishga tushadi. */
function lowPriority(cmd: string, args: string[]): [string, string[]] {
  if (!backupConfig.lowPriority) return [cmd, args];
  const pre: string[] = [];
  if (onPath('ionice')) pre.push('ionice', '-c3');
  if (onPath('nice')) return ['nice', ['-n', '19', ...pre, cmd, ...args]];
  return pre.length ? [pre[0]!, [...pre.slice(1), cmd, ...args]] : [cmd, args];
}

export class PgToolError extends Error {
  constructor(
    readonly tool: string,
    readonly stderr: string,
  ) {
    super(`${tool} xato: ${stderr.slice(0, 500)}`);
    this.name = 'PgToolError';
  }
}

function run(
  cmd: string,
  args: string[],
  t: PgTarget,
  o: { low?: boolean; timeoutMs?: number } = {},
): Promise<string> {
  const [c, a] = o.low ? lowPriority(cmd, args) : [cmd, args];
  return new Promise((resolve, reject) => {
    execFile(
      c,
      a,
      { env: pgEnv(t), maxBuffer: 64 * 1024 * 1024, timeout: o.timeoutMs ?? 0 },
      (err, stdout, stderr) => {
        if (err) reject(new PgToolError(cmd, String(stderr || err.message)));
        else resolve(String(stdout));
      },
    );
  });
}

export function pgDump(dbUrl: string, file: string): Promise<string> {
  return run(
    pgBin('pg_dump'),
    ['--format=custom', '--no-owner', `--file=${file}`],
    parseDbUrl(dbUrl),
    { low: true },
  );
}

/** `pg_restore --list` xatosiz bo'lsa nusxa o'qiladi (7.8.3/3). */
export async function pgRestoreList(file: string): Promise<boolean> {
  try {
    const out = await run(
      pgBin('pg_restore'),
      ['--list', file],
      parseDbUrl(backupConfig.databaseUrl),
    );
    return out.trim().length > 0;
  } catch {
    return false;
  }
}

export function pgRestore(dbUrl: string, file: string, jobs = 4): Promise<string> {
  return run(
    pgBin('pg_restore'),
    [
      '--no-owner',
      '--exit-on-error',
      `--jobs=${jobs}`,
      `--dbname=${parseDbUrl(dbUrl).database}`,
      file,
    ],
    parseDbUrl(dbUrl),
    { low: true },
  );
}

/** Server darajasidagi buyruqlar (`CREATE/DROP/ALTER DATABASE`) uchun `postgres` bazasiga ulanish. */
export async function withAdminClient<T>(
  dbUrl: string,
  fn: (c: pg.Client) => Promise<T>,
): Promise<T> {
  const c = new pg.Client({ connectionString: withDatabase(dbUrl, 'postgres') });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end().catch(() => undefined);
  }
}

export async function withDbClient<T>(dbUrl: string, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: dbUrl });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end().catch(() => undefined);
  }
}

/** Baza nomi identifikator sifatida (faqat xavfsiz belgilar; boshqasi — xato). */
export function ident(name: string): string {
  if (!/^[A-Za-z0-9_]{1,63}$/.test(name)) throw new Error(`Baza nomi noto'g'ri: ${name}`);
  return `"${name}"`;
}
