import type { Job } from 'bullmq';
import { afterEach, describe, expect, it } from 'vitest';
import { waitFor } from '../../test/helpers.js';
import { domainEvents, type DomainEventJobData } from './domainEvents.js';
import { afterCommit, prisma, transaction } from './prisma.js';
import { createWorker, getQueue, QUEUES } from './queue.js';

// Boshqa modullar hodisa turini shunday qo'shadi (declaration merging).
declare module './domainEvents.js' {
  interface DomainEvents {
    'test.happened': { id: string; n?: number };
  }
}

const cleanups: Array<() => unknown> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
function on(...args: Parameters<typeof domainEvents.on<'test.happened'>>) {
  cleanups.push(domainEvents.on(...args));
}

async function createAuditRow(
  tx: Parameters<Parameters<typeof transaction>[0]>[0],
  action: string,
) {
  await tx.auditLog.create({ data: { action, entityType: 'Test' } });
}

describe('domainEvents', () => {
  it("sync tinglovchi emit qiluvchining tx'ini oladi va shu tranzaksiyada yozadi", async () => {
    on('test.happened', async (p, ctx) => {
      expect(ctx.tx).toBeDefined();
      await createAuditRow(ctx.tx!, `sync:${p.id}`);
    });
    await transaction(async (tx) => {
      await createAuditRow(tx, 'main');
      await domainEvents.emit('test.happened', { id: 'a' }, { tx });
    });
    expect(await prisma.auditLog.count({ where: { action: { in: ['main', 'sync:a'] } } })).toBe(2);
  });

  it("sync tinglovchi xato bersa butun amal bekor bo'ladi", async () => {
    on('test.happened', () => {
      throw new Error('tinglovchi rad etdi');
    });
    await expect(
      transaction(async (tx) => {
        await createAuditRow(tx, 'main');
        await domainEvents.emit('test.happened', { id: 'b' }, { tx });
      }),
    ).rejects.toThrow('tinglovchi rad etdi');
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it("afterCommit tinglovchi faqat commit'dan keyin; rollback bo'lsa chaqirilmaydi", async () => {
    const calls: string[] = [];
    on('test.happened', (p) => void calls.push(p.id), { mode: 'afterCommit' });

    await transaction(async (tx) => {
      await domainEvents.emit('test.happened', { id: 'c' }, { tx });
      expect(calls).toEqual([]); // hali commit bo'lmagan
      // Tinglovchi ko'radigan paytda yozuv bazada bo'lishi kerak.
      await createAuditRow(tx, 'visible-after-commit');
    });
    expect(calls).toEqual(['c']);

    await expect(
      transaction(async (tx) => {
        await domainEvents.emit('test.happened', { id: 'd' }, { tx });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(calls).toEqual(['c']);
  });

  it('afterCommit tinglovchi xatosi amalni bekor qilmaydi', async () => {
    on(
      'test.happened',
      () => {
        throw new Error('socket yiqildi');
      },
      { mode: 'afterCommit' },
    );
    await transaction(async (tx) => {
      await createAuditRow(tx, 'kept');
      await domainEvents.emit('test.happened', { id: 'e' }, { tx });
    });
    expect(await prisma.auditLog.count({ where: { action: 'kept' } })).toBe(1);
  });

  it("async tinglovchi BullMQ orqali commit'dan keyin ishlaydi; rollback'da job yaratilmaydi", async () => {
    const seen: Array<{ id: string; committed: number }> = [];
    on(
      'test.happened',
      async (p, ctx) => {
        expect(ctx.job).toBeDefined();
        expect(ctx.tx).toBeUndefined();
        // Worker ishlaganda asosiy yozuv allaqachon commit bo'lgan.
        const committed = await prisma.auditLog.count({ where: { action: `row:${p.id}` } });
        seen.push({ id: p.id, committed });
      },
      { mode: 'async', id: 'test.asyncListener' },
    );
    const queue = getQueue(QUEUES.domainEvents);
    await queue.drain(true);

    await expect(
      transaction(async (tx) => {
        await createAuditRow(tx, 'row:rolled');
        await domainEvents.emit('test.happened', { id: 'rolled' }, { tx });
        throw new Error('rollback');
      }),
    ).rejects.toThrow();
    expect(await queue.count()).toBe(0);

    await transaction(async (tx) => {
      await createAuditRow(tx, 'row:f');
      await domainEvents.emit('test.happened', { id: 'f', n: 1 }, { tx });
      expect(await queue.count()).toBe(0); // commit'gacha navbatda yo'q
    });
    const jobs = await queue.getJobs(['waiting', 'delayed', 'prioritized']);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.data).toMatchObject({
      event: 'test.happened',
      listenerId: 'test.asyncListener',
      payload: { id: 'f', n: 1 },
    });

    const worker = createWorker(QUEUES.domainEvents, (job: Job<DomainEventJobData>) =>
      domainEvents.processJob(job),
    );
    cleanups.push(() => worker.close());
    await waitFor(() => seen.length === 1, 10_000);
    expect(seen).toEqual([{ id: 'f', committed: 1 }]);
  });

  it('async tinglovchi xato bersa BullMQ qayta urinadi', async () => {
    let attempts = 0;
    on(
      'test.happened',
      () => {
        attempts += 1;
        if (attempts < 2) throw new Error('vaqtincha xato');
      },
      { mode: 'async', id: 'test.retrying' },
    );
    await getQueue(QUEUES.domainEvents).drain(true);
    await domainEvents.emit('test.happened', { id: 'g' });
    const worker = createWorker(QUEUES.domainEvents, (job: Job<DomainEventJobData>) =>
      domainEvents.processJob(job),
    );
    cleanups.push(() => worker.close());
    await waitFor(() => attempts >= 2, 15_000);
    expect(attempts).toBe(2);
  });

  it("tx'siz emit: hamma tinglovchi darhol (sync'ga tx berilmaydi)", async () => {
    const calls: string[] = [];
    on('test.happened', (_p, ctx) => void calls.push(`sync:${ctx.tx ? 'tx' : 'none'}`));
    on('test.happened', () => void calls.push('after'), { mode: 'afterCommit' });
    await domainEvents.emit('test.happened', { id: 'h' });
    expect(calls).toEqual(['sync:none', 'after']);
  });

  it("payload tinglovchilar orasida nusxalanadi (biri o'zgartirsa boshqasiga ta'sir qilmaydi)", async () => {
    const received: Array<number | undefined> = [];
    on('test.happened', (p) => {
      (p as { n?: number }).n = 999;
    });
    on('test.happened', () => undefined);
    const original = { id: 'i', n: 1 };
    on('test.happened', (p) => void received.push(p.n), { mode: 'afterCommit' });
    await domainEvents.emit('test.happened', original);
    expect(original.n).toBe(1);
    expect(received).toHaveLength(1);
  });

  it("qoidalar: async uchun id majburiy, id takrorlanmaydi, prisma.$transaction tx'i rad etiladi", async () => {
    expect(() => domainEvents.on('test.happened', () => undefined, { mode: 'async' })).toThrow(
      /id kerak/,
    );
    on('test.happened', () => undefined, { id: 'dup' });
    expect(() => domainEvents.on('test.happened', () => undefined, { id: 'dup' })).toThrow(
      /allaqachon/,
    );
    await expect(
      prisma.$transaction((tx) => domainEvents.emit('test.happened', { id: 'x' }, { tx })),
    ).rejects.toThrow(/transaction\(\)/);
    await expect(
      prisma.$transaction(async (tx) => afterCommit(tx, () => undefined)),
    ).rejects.toThrow();
  });

  it("worker noma'lum tinglovchi job'ini xatosiz o'tkazib yuboradi", async () => {
    await expect(
      domainEvents.processJob({
        data: { event: 'test.happened', listenerId: 'removed', payload: {}, emittedAt: '' },
      } as Job<DomainEventJobData>),
    ).resolves.toBeUndefined();
  });
});
