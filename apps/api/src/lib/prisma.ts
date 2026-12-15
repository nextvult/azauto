import { PrismaPg } from '@prisma/adapter-pg';
import type { ITXClientDenyList } from '@prisma/client/runtime/client';
import { env, isTest } from '../config/env.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { logger } from './logger.js';

export { Prisma };

function createClient() {
  return new PrismaClient({
    // Sessiya vaqt zonasi UTC (A.4.6: bazada UTC). Driver adapteri `Date` parametrini zonasiz
    // matn sifatida yuboradi; server zonasi boshqa bo'lsa (masalan `Asia/Tashkent`) yozilgan
    // qiymat va SQL'dagi `now()` bir-biridan zona farqicha siljib qolardi.
    adapter: new PrismaPg({ connectionString: env.DATABASE_URL, options: '-c TimeZone=UTC' }),
    // passwordHash hech qachon tasodifan qaytmasin: kerak joyda `omit: { passwordHash: false }`.
    omit: { user: { passwordHash: true } },
    log: isTest
      ? [{ emit: 'event', level: 'query' }]
      : [
          { emit: 'event', level: 'warn' },
          { emit: 'event', level: 'error' },
        ],
  });
}

export const prisma = createClient();
export type AppPrismaClient = typeof prisma;
/** Tranzaksiya ichidagi mijoz (global `omit` sozlamasi bilan). */
export type Tx = Omit<AppPrismaClient, ITXClientDenyList>;
export type Db = AppPrismaClient | Tx;

/** Testlar uchun: bajarilgan SQL so'rovlar soni (0.12 «Tezlik» mezoni). */
export const queryStats = { count: 0 };
if (isTest) {
  prisma.$on('query' as never, () => {
    queryStats.count += 1;
  });
} else {
  prisma.$on('warn' as never, (e: Prisma.LogEvent) => logger.warn({ prisma: e }, 'prisma'));
  prisma.$on('error' as never, (e: Prisma.LogEvent) => logger.error({ prisma: e }, 'prisma'));
}

// --- Tranzaksiya va commit'dan keyingi chaqiruvlar ---

type AfterCommitFn = () => unknown;
const afterCommitQueues = new WeakMap<object, AfterCommitFn[]>();

export interface TransactionOptions {
  timeout?: number;
  maxWait?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

/**
 * `prisma.$transaction` o'rami. Ichida `afterCommit(tx, fn)` va `domainEvents.emit(..., { tx })`
 * ishlatish mumkin: ro'yxatdagi chaqiruvlar faqat commit muvaffaqiyatli bo'lgandan keyin,
 * tartib bilan bajariladi. Rollback bo'lsa — bajarilmaydi.
 */
export async function transaction<T>(
  fn: (tx: Tx) => Promise<T>,
  opts: TransactionOptions = {},
): Promise<T> {
  const queue: AfterCommitFn[] = [];
  const result = await prisma.$transaction(async (tx) => {
    afterCommitQueues.set(tx, queue);
    return fn(tx);
  }, opts);
  for (const cb of queue) {
    try {
      await cb();
    } catch (err) {
      logger.error({ err }, 'afterCommit chaqiruvi xato berdi');
    }
  }
  return result;
}

/** `tx` commit bo'lgandan keyin bajariladi. `tx` `transaction()` orqali ochilgan bo'lishi shart. */
export function afterCommit(tx: Tx, fn: AfterCommitFn): void {
  const queue = afterCommitQueues.get(tx);
  if (!queue) {
    throw new Error('afterCommit: tx `transaction()` orqali ochilmagan (prisma.$transaction emas)');
  }
  queue.push(fn);
}

export function isManagedTx(tx: unknown): tx is Tx {
  return typeof tx === 'object' && tx !== null && afterCommitQueues.has(tx);
}

/** Tashqi tranzaksiya berilgan bo'lsa shuni ishlatadi, aks holda yangisini ochadi. */
export function withTx<T>(tx: Tx | undefined, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return tx ? fn(tx) : transaction(fn);
}

/** Postgres advisory lock (tranzaksiya oxirigacha). Masalan «oxirgi admin» tekshiruvi uchun. */
export async function advisoryLock(tx: Tx, key: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

export function isUniqueViolation(err: unknown): err is Prisma.PrismaClientKnownRequestError {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/** Noyoblik buzilishi qaysi indeks/maydonga tegishli ekanini aniqlash (driver adapter meta'si turlicha). */
export function uniqueViolationTarget(err: Prisma.PrismaClientKnownRequestError): string {
  return JSON.stringify(err.meta ?? {}) + ' ' + err.message;
}
