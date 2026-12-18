import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Worker } from 'bullmq';
import { prisma } from '../../lib/prisma.js';
import { listCleanupJobs } from '../../lib/registries.js';
import { workDir } from '../../lib/storage.js';
import { createUser } from '../../../test/helpers.js';
import { startM7TestWorkers } from '../../../test/m7.js';
import { seedSales } from '../../../test/sales.js';
import { CLEANUP_KEYS, runCleanup7 } from './cleanup.service.js';

/** 7-modul tozalash ishlari (7.11). Fayllar `data.test.ts` va `print.test.ts` da. */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startM7TestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedSales();
});

const DAY = 86_400_000;

describe('tozalash', () => {
  it('ro‘yxatda; har ish CleanupRun jurnaliga yoziladi; eski yozuvlar o‘chadi, faollari qoladi', async () => {
    const keys = listCleanupJobs().map((j) => j.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        CLEANUP_KEYS.dataFiles,
        CLEANUP_KEYS.printFiles,
        CLEANUP_KEYS.records,
      ]),
    );
    const u = await createUser({ role: 'ADMIN' });
    const old = new Date(Date.now() - 400 * DAY);
    await prisma.backupRun.create({ data: { kind: 'SCHEDULED', status: 'OK', startedAt: old } });
    await prisma.backupRun.create({
      data: { kind: 'SCHEDULED', status: 'RUNNING', startedAt: old },
    });
    await prisma.backupRun.create({ data: { kind: 'SCHEDULED', status: 'OK' } });
    await prisma.cleanupRun.create({
      data: { key: 'x', deleted: 0, ranAt: new Date(Date.now() - 100 * DAY) },
    });
    const base = {
      kind: 'EXPORT' as const,
      entity: 'CLIENTS',
      segment: 'RETAIL' as const,
      phase: 'EXPORT' as const,
      requestedById: u.id,
    };
    await prisma.dataJob.create({
      data: { ...base, status: 'DONE', createdAt: new Date(Date.now() - 100 * DAY) },
    });
    await prisma.dataJob.create({
      data: { ...base, status: 'QUEUED', createdAt: new Date(Date.now() - 100 * DAY) },
    });
    await prisma.printJob.create({
      data: {
        type: 'RULES_BOOK',
        params: {},
        locale: 'uz',
        requestedById: u.id,
        status: 'DONE',
        createdAt: new Date(Date.now() - 40 * DAY),
      },
    });
    await prisma.printJob.create({
      data: {
        type: 'RULES_BOOK',
        params: {},
        locale: 'uz',
        requestedById: u.id,
        status: 'PENDING',
        createdAt: new Date(Date.now() - 40 * DAY),
      },
    });
    const r = await runCleanup7();
    expect(r).toEqual({ dataFiles: 1, printFiles: 1, records: 2 });
    expect(await prisma.backupRun.count()).toBe(2);
    expect(await prisma.dataJob.findMany({ select: { status: true } })).toEqual([
      { status: 'QUEUED' },
    ]);
    expect(await prisma.printJob.findMany({ select: { status: true } })).toEqual([
      { status: 'PENDING' },
    ]);
    const runs = await prisma.cleanupRun.findMany({
      where: { key: { startsWith: '7.' } },
      orderBy: { key: 'asc' },
    });
    expect(runs.map((x) => [x.key, x.deleted, x.error])).toEqual([
      ['7.dataFiles', 1, null],
      ['7.printFiles', 1, null],
      ['7.records', 2, null],
    ]);
  });

  it('tasdiqlanmay qolgan import muddatdan keyin bekor bo‘ladi va fayli o‘chadi; yangisi tegilmaydi', async () => {
    const u = await createUser({ role: 'ADMIN' });
    await mkdir(workDir('imports'), { recursive: true });
    const mk = async (ageDays: number) => {
      const j = await prisma.dataJob.create({
        data: {
          kind: 'IMPORT',
          entity: 'CLIENTS',
          segment: 'RETAIL',
          phase: 'VALIDATE',
          status: 'AWAITING_CONFIRM',
          requestedById: u.id,
          createdAt: new Date(Date.now() - ageDays * DAY),
          sourceFile: `imports/t-${ageDays}.csv`,
        },
      });
      await writeFile(join(workDir('imports'), `t-${ageDays}.csv`), 'name,phone\n');
      return j.id;
    };
    const oldId = await mk(8);
    const newId = await mk(1);
    await runCleanup7();
    expect(await prisma.dataJob.findUniqueOrThrow({ where: { id: oldId } })).toMatchObject({
      status: 'CANCELLED',
      sourceFile: null,
    });
    expect(existsSync(join(workDir('imports'), 't-8.csv'))).toBe(false);
    expect(await prisma.dataJob.findUniqueOrThrow({ where: { id: newId } })).toMatchObject({
      status: 'AWAITING_CONFIRM',
      sourceFile: 'imports/t-1.csv',
    });
    expect(existsSync(join(workDir('imports'), 't-1.csv'))).toBe(true);
  });
});
