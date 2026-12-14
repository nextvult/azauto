import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import { lead, nextPhone, seedCrm, stagesOf } from '../../../test/crm.js';
import { prisma } from '../../lib/prisma.js';
import { claimOnFirstReply } from './ingest.service.js';

beforeEach(seedCrm);

describe('qabul qilish (1.9.2)', () => {
  it("5 ta operator bir vaqtda bitta lidni qabul qiladi → 1 ta 200, qolgani 409 (mas'ul ismi bilan)", async () => {
    const ops = await Promise.all(Array.from({ length: 5 }, () => createAndLogin('OPERATOR')));
    const r = await lead();
    const results = await Promise.all(
      ops.map((o) => api().post(`/api/v1/deals/${r.deal!.id}/accept`).set(bearer(o.accessToken))),
    );
    const ok = results.filter((x) => x.status === 200);
    const taken = results.filter((x) => x.status === 409);
    expect(ok).toHaveLength(1);
    expect(taken).toHaveLength(4);
    const winner = ops[results.indexOf(ok[0]!)]!;
    for (const t of taken) {
      expect(t.body.error.code).toBe('DEAL_ALREADY_TAKEN');
      expect(t.body.error.details).toEqual({ ownerId: winner.userId, ownerName: winner.user.name });
    }
    expect(ok[0]!.body).toMatchObject({ status: 'OPEN', needsReply: false });
    const c = await prisma.client.findUniqueOrThrow({ where: { id: r.client.id } });
    expect(c.ownerId).toBe(winner.userId);
    // Takroriy qabul (o'zi) — 200.
    const again = await api()
      .post(`/api/v1/deals/${r.deal!.id}/accept`)
      .set(bearer(winner.accessToken));
    expect(again.status).toBe(200);
  });

  it('optom menejer boshqa segment murojaatini qabul qila olmaydi (404)', async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const r = await lead();
    const res = await api().post(`/api/v1/deals/${r.deal!.id}/accept`).set(bearer(wm.accessToken));
    expect(res.status).toBe(404);
  });
});

describe('birinchi javob (1.9.3)', () => {
  it("mas'ulsiz mijozga birinchi yozgan operator mas'ul bo'ladi; ikkinchisi TAKEN", async () => {
    const a = await createUser({ role: 'OPERATOR', name: 'Aziz' });
    const b = await createUser({ role: 'OPERATOR' });
    const r = await lead();
    const first = await claimOnFirstReply(r.client.id, a.id);
    expect(first).toEqual({ result: 'CLAIMED', ownerId: a.id, ownerName: 'Aziz' });
    const deal = await prisma.deal.findUniqueOrThrow({ where: { id: r.deal!.id } });
    expect(deal.status).toBe('OPEN');
    const second = await claimOnFirstReply(r.client.id, b.id);
    expect(second).toEqual({ result: 'TAKEN', ownerId: a.id, ownerName: 'Aziz' });
    const ev = await prisma.clientEvent.findFirstOrThrow({
      where: { type: 'client.owner_changed' },
    });
    expect(ev.data).toMatchObject({ via: 'FIRST_REPLY', to: a.id });
  });

  it("admin va optom xodimi mas'ul qilinmaydi, lekin murojaat voronkaga o'tadi", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const r = await lead();
    expect((await claimOnFirstReply(r.client.id, admin.id)).result).toBe('NOT_CLAIMED');
    const c = await prisma.client.findUniqueOrThrow({ where: { id: r.client.id } });
    expect(c.ownerId).toBeNull();
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: r.deal!.id } })).status).toBe(
      'OPEN',
    );
  });

  it('parallel birinchi javob: faqat bittasi CLAIMED', async () => {
    const users = await Promise.all(Array.from({ length: 5 }, () => createUser()));
    const r = await lead();
    const res = await Promise.all(users.map((u) => claimOnFirstReply(r.client.id, u.id)));
    expect(res.filter((x) => x.result === 'CLAIMED')).toHaveLength(1);
    expect(res.filter((x) => x.result === 'TAKEN')).toHaveLength(4);
  });
});

describe('«Yangi kelganlar» navbati (1.9.1)', () => {
  it("faqat mas'ulsiz UNSORTED, eng uzoq kutgan birinchi; kursor bilan", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await lead();
    const b = await lead();
    await lead({ defaultOwnerId: op.userId }); // mas'ulli → navbatda emas
    await prisma.deal.update({
      where: { id: b.deal!.id },
      data: { lastActivityAt: new Date(Date.now() - 3600_000) },
    });
    const res = await api().get('/api/v1/deals/unsorted?limit=1').set(bearer(op.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { dealId: string }) => i.dealId)).toEqual([b.deal!.id]);
    const next = await api()
      .get(`/api/v1/deals/unsorted?limit=1&cursor=${res.body.nextCursor}`)
      .set(bearer(op.accessToken));
    expect(next.body.items.map((i: { dealId: string }) => i.dealId)).toEqual([a.deal!.id]);
    expect(next.body.nextCursor).toBeNull();
  });
});

describe('savdo doskasi (1.6)', () => {
  it("operator doskada faqat o'z mijozlarini ko'radi; admin hammasini va mas'ul filtri bilan", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const mine = await lead({ defaultOwnerId: op1.userId, name: 'Meniki' });
    await lead({ defaultOwnerId: op2.userId, name: 'Boshqaniki' });
    await lead(); // UNSORTED

    const ids = (body: { stages: Array<{ items: Array<{ dealId: string }> }> }) =>
      body.stages.flatMap((s) => s.items.map((i) => i.dealId));
    const b1 = await api().get('/api/v1/deals/board').set(bearer(op1.accessToken));
    expect(b1.status).toBe(200);
    expect(ids(b1.body)).toEqual([mine.deal!.id]);
    expect(b1.body.unsortedCount).toBe(1);
    const ba = await api().get('/api/v1/deals/board').set(bearer(admin.accessToken));
    expect(ids(ba.body)).toHaveLength(2);
    const bf = await api()
      .get(`/api/v1/deals/board?ownerId=${op1.userId}`)
      .set(bearer(admin.accessToken));
    expect(ids(bf.body)).toEqual([mine.deal!.id]);
    // Operatorning ownerId filtri e'tiborga olinmaydi.
    const spoof = await api()
      .get(`/api/v1/deals/board?ownerId=${op2.userId}`)
      .set(bearer(op1.accessToken));
    expect(ids(spoof.body)).toEqual([mine.deal!.id]);
  });

  it("ustun: count, sumUzs, oldCount, kartochka maydonlari; 30 kundan eskisi alohida yo'lda", async () => {
    const admin = await createAndLogin('ADMIN');
    const [first] = await stagesOf();
    const created: Awaited<ReturnType<typeof lead>>[] = [];
    for (let i = 0; i < 23; i++) {
      created.push(await lead({ defaultOwnerId: admin.userId, name: `M${i}` }));
    }
    await prisma.deal.updateMany({ data: { amount: '1000.50' } });
    const old = created[0]!.deal!.id;
    await prisma.deal.update({
      where: { id: old },
      data: { lastActivityAt: new Date(Date.now() - 40 * 86_400_000) },
    });
    await prisma.client.update({
      where: { id: created[1]!.client.id },
      data: { lastInboundPreview: 'Salom, kolodka bormi?' },
    });

    const res = await api().get('/api/v1/deals/board').set(bearer(admin.accessToken));
    const col = res.body.stages.find((s: { stageId: string }) => s.stageId === first!.id);
    expect(col).toMatchObject({ count: 22, oldCount: 1, sumUzs: '22011.00' });
    expect(col.items).toHaveLength(20);
    expect(col.nextCursor).toBeTruthy();
    expect(col.items[0]).toMatchObject({
      number: expect.any(Number),
      clientName: expect.any(String),
      needsReply: true,
      channel: 'FORM',
      primaryTask: null,
      version: expect.any(Number),
    });
    expect(res.body.noTaskCount).toBe(23);

    const page2 = await api()
      .get(`/api/v1/deals/board/stages/${first!.id}?cursor=${col.nextCursor}`)
      .set(bearer(admin.accessToken));
    expect(page2.body.items).toHaveLength(2);
    expect(page2.body.nextCursor).toBeNull();
    const oldCol = await api()
      .get(`/api/v1/deals/board/stages/${first!.id}?old=true`)
      .set(bearer(admin.accessToken));
    expect(oldCol.body.items.map((i: { dealId: string }) => i.dealId)).toEqual([old]);

    // Qidiruv va noTask.
    const q = await api().get('/api/v1/deals/board?q=m12').set(bearer(admin.accessToken));
    expect(q.body.stages[0].items.map((i: { clientName: string }) => i.clientName)).toEqual([
      'M12',
    ]);
    await prisma.deal.update({
      where: { id: created[5]!.deal!.id },
      data: { primaryTaskId: created[5]!.deal!.id, primaryTaskDueAt: new Date(Date.now() - 1000) },
    });
    const nt = await api().get('/api/v1/deals/board?noTask=true').set(bearer(admin.accessToken));
    expect(nt.body.stages[0].count).toBe(21);
    const withTask = await api().get('/api/v1/deals/board').set(bearer(admin.accessToken));
    const card = withTask.body.stages[0].items.find(
      (i: { dealId: string }) => i.dealId === created[5]!.deal!.id,
    );
    expect(card.primaryTask).toMatchObject({ isOverdue: true });
  });

  it('includeClosed: WON va LOST bloklari va sonlari', async () => {
    const admin = await createAndLogin('ADMIN');
    const a = await lead({ defaultOwnerId: admin.userId });
    const b = await lead({ defaultOwnerId: admin.userId });
    await prisma.deal.update({ where: { id: a.deal!.id }, data: { status: 'WON' } });
    await prisma.deal.update({ where: { id: b.deal!.id }, data: { status: 'LOST' } });
    const res = await api()
      .get('/api/v1/deals/board?includeClosed=true')
      .set(bearer(admin.accessToken));
    expect(res.body.closed).toEqual({ wonCount: 1, lostCount: 1 });
    expect(res.body.won.items[0].dealId).toBe(a.deal!.id);
    const col = await api().get('/api/v1/deals/board/stages/LOST').set(bearer(admin.accessToken));
    expect(col.body.items[0].dealId).toBe(b.deal!.id);
  });

  it("doska so'rovlar soni murojaatlar soniga bog'liq emas (N+1 yo'q)", async () => {
    const { queryStats } = await import('../../lib/prisma.js');
    const admin = await createAndLogin('ADMIN');
    for (let i = 0; i < 5; i++) await lead({ defaultOwnerId: admin.userId, phones: [nextPhone()] });
    await api().get('/api/v1/deals/board').set(bearer(admin.accessToken)).expect(200); // kesh
    queryStats.count = 0;
    await api().get('/api/v1/deals/board').set(bearer(admin.accessToken)).expect(200);
    const few = queryStats.count;
    for (let i = 0; i < 20; i++)
      await lead({ defaultOwnerId: admin.userId, phones: [nextPhone()] });
    queryStats.count = 0;
    await api().get('/api/v1/deals/board').set(bearer(admin.accessToken)).expect(200);
    expect(queryStats.count).toBe(few);
  });
});
