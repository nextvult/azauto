import { randomUUID } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  conv,
  inbound,
  seedConv,
  sendAs,
  startConvWorkers,
  waitStatus,
} from '../../../test/conv.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { prisma, queryStats } from '../../lib/prisma.js';
import { mergeClients } from '../clients/merge.service.js';
import { registerInboxSearchResolver } from './hooks.js';

beforeAll(() => {
  startConvWorkers();
});
beforeEach(seedConv);

const list = (token: string, qs = '') =>
  api()
    .get(`/api/v1/conversations${qs ? `?${qs}` : ''}`)
    .set(bearer(token));

describe('inbox (2.5)', () => {
  it("operator faqat o'z va mas'ulsiz suhbatlarni ko'radi; admin hammasini va ownerId filtrini", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const free = await inbound();
    const mine = await inbound();
    const theirs = await inbound();
    await prisma.client.update({ where: { id: mine.clientId! }, data: { ownerId: op1.userId } });
    await prisma.client.update({ where: { id: theirs.clientId! }, data: { ownerId: op2.userId } });
    const r = await list(op1.accessToken);
    expect(r.status).toBe(200);
    expect(r.body.items.map((i: { clientId: string }) => i.clientId).sort()).toEqual(
      [free.clientId, mine.clientId].sort(),
    );
    expect(r.body.items[0]).toMatchObject({
      name: expect.any(String),
      clientNumber: expect.any(Number),
      starred: false,
      channel: 'TEST',
      lastMessage: { direction: 'IN', type: 'TEXT' },
      presence: { viewers: [], typers: [] },
    });
    const ra = await list(admin.accessToken);
    expect(ra.body.items).toHaveLength(3);
    const own = await list(admin.accessToken, `ownerId=${op2.userId}`);
    expect(own.body.items.map((i: { clientId: string }) => i.clientId)).toEqual([theirs.clientId]);
    const none = await list(admin.accessToken, 'ownerId=none');
    expect(none.body.items.map((i: { clientId: string }) => i.clientId)).toEqual([free.clientId]);
    const mineF = await list(op1.accessToken, 'filter=MINE');
    expect(mineF.body.items.map((i: { clientId: string }) => i.clientId)).toEqual([mine.clientId]);
    // Noto'g'ri parametr va tokensiz.
    expect((await list(op1.accessToken, 'filter=XYZ')).status).toBe(400);
    expect((await api().get('/api/v1/conversations')).status).toBe(401);
  });

  it("tartib: needsReply tepada, keyin lastMessageAt desc; kursor bilan 3 sahifa takrorsiz va bo'shliqsiz", async () => {
    const admin = await createAndLogin('ADMIN');
    const ids: string[] = [];
    for (let i = 0; i < 8; i++) {
      const r = await inbound({ at: new Date(Date.now() - (10 - i) * 60_000) });
      ids.push(r.clientId!);
    }
    // Uchtasi javob berilgan (needsReply = false).
    await prisma.deal.updateMany({
      where: { clientId: { in: ids.slice(5) } },
      data: { needsReply: false },
    });
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const r = await list(admin.accessToken, `limit=3${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...r.body.items.map((i: { clientId: string }) => i.clientId));
      cursor = r.body.nextCursor;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(new Set(seen).size).toBe(8);
    const expected = [...ids.slice(0, 5).reverse(), ...ids.slice(5).reverse()];
    expect(seen).toEqual(expected);
  });

  it("counts qatorlar soniga teng; N+1 yo'q (so'rovlar soni sahifa hajmiga bog'liq emas)", async () => {
    const op = await createAndLogin('OPERATOR');
    for (let i = 0; i < 4; i++) await inbound();
    const a = await inbound();
    await prisma.conversation.update({
      where: { clientId: a.clientId! },
      data: { unreadCount: 0 },
    });
    await prisma.deal.update({ where: { id: a.dealId! }, data: { needsReply: false } });
    const c = await api().get('/api/v1/conversations/counts').set(bearer(op.accessToken));
    expect(c.body).toEqual({ needsReply: 4, unsorted: 5, unread: 4 });
    const nr = await list(op.accessToken, 'filter=NEEDS_REPLY');
    expect(nr.body.items).toHaveLength(4);
    const un = await list(op.accessToken, 'filter=UNSORTED');
    expect(un.body.items).toHaveLength(5);

    queryStats.count = 0;
    await list(op.accessToken, 'limit=2');
    const small = queryStats.count;
    queryStats.count = 0;
    await list(op.accessToken, 'limit=5');
    expect(queryStats.count).toBe(small);
  });

  it("admin mas'ulni almashtirsa trigger Conversation.ownerId ni shu tranzaksiyada o'zgartiradi", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const a = await inbound();
    await prisma.client.update({ where: { id: a.clientId! }, data: { ownerId: op1.userId } });
    expect((await conv(a.clientId!)).ownerId).toBe(op1.userId);
    const r = await api()
      .post('/api/v1/clients/assign')
      .set(bearer(admin.accessToken))
      .send({ clientIds: [a.clientId], ownerId: op2.userId, reason: "Ta'til" });
    expect(r.status).toBe(200);
    expect((await conv(a.clientId!)).ownerId).toBe(op2.userId);
    const l1 = await list(op1.accessToken);
    expect(l1.body.items).toHaveLength(0);
    const l2 = await list(op2.accessToken);
    expect(l2.body.items).toHaveLength(1);
  });

  it("qabul qilingan murojaat boshqa operatorlarning UNSORTED filtridan yo'qoladi", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const a = await inbound();
    expect((await list(op2.accessToken, 'filter=UNSORTED')).body.items).toHaveLength(1);
    const acc = await api().post(`/api/v1/deals/${a.dealId}/accept`).set(bearer(op1.accessToken));
    expect(acc.status).toBe(200);
    expect((await list(op2.accessToken, 'filter=UNSORTED')).body.items).toHaveLength(0);
    expect(await conv(a.clientId!)).toMatchObject({
      activeDealStatus: 'OPEN',
      ownerId: op1.userId,
    });
  });

  it("mijoz savatga tushsa ro'yxatdan yo'qoladi, tiklansa qaytadi", async () => {
    const admin = await createAndLogin('ADMIN');
    const a = await inbound();
    await api()
      .post('/api/v1/clients/trash')
      .set(bearer(admin.accessToken))
      .send({ clientIds: [a.clientId] });
    expect((await list(admin.accessToken)).body.items).toHaveLength(0);
    expect((await conv(a.clientId!)).isDeleted).toBe(true);
    const g = await api().get(`/api/v1/conversations/${a.clientId}`).set(bearer(admin.accessToken));
    expect(g.status).toBe(404);
    await api().post(`/api/v1/clients/${a.clientId}/restore`).set(bearer(admin.accessToken));
    expect((await list(admin.accessToken)).body.items).toHaveLength(1);
  });

  it('qidiruv: ism, M1234 (murojaat raqami), resolver (Z1234)', async () => {
    const admin = await createAndLogin('ADMIN');
    const a = await inbound({ from: { externalId: 'q1', displayName: 'Shavkat Ergashev' } });
    const b = await inbound({ from: { externalId: 'q2', displayName: 'Boshqa' } });
    const deal = await prisma.deal.findUniqueOrThrow({ where: { id: b.dealId! } });
    const byName = await list(admin.accessToken, 'q=shavkat');
    expect(byName.body.items.map((i: { clientId: string }) => i.clientId)).toEqual([a.clientId]);
    const byDeal = await list(admin.accessToken, `q=M${deal.number}`);
    expect(byDeal.body.items.map((i: { clientId: string }) => i.clientId)).toEqual([b.clientId]);
    const off = registerInboxSearchResolver(async (q) => (q === 'Z1234' ? [a.clientId!] : []));
    try {
      const z = await list(admin.accessToken, 'q=Z1234');
      expect(z.body.items.map((i: { clientId: string }) => i.clientId)).toEqual([a.clientId]);
    } finally {
      off();
    }
  });

  it("admin mas'ulning suhbatini o'qisa unreadCount o'zgarmaydi; mas'ul o'qisa 0; «o'qilmagan» → ≥1 va needsReply", async () => {
    const op = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const a = await inbound();
    await prisma.client.update({ where: { id: a.clientId! }, data: { ownerId: op.userId } });
    await api()
      .post(`/api/v1/conversations/${a.clientId}/read`)
      .set(bearer(admin.accessToken))
      .expect(204);
    expect((await conv(a.clientId!)).unreadCount).toBe(1);
    await api()
      .post(`/api/v1/conversations/${a.clientId}/read`)
      .set(bearer(op.accessToken))
      .expect(204);
    const c = await conv(a.clientId!);
    expect(c).toMatchObject({ unreadCount: 0, lastReadById: op.userId });
    await prisma.deal.update({ where: { id: a.dealId! }, data: { needsReply: false } });
    await api()
      .post(`/api/v1/conversations/${a.clientId}/unread`)
      .set(bearer(op.accessToken))
      .expect(204);
    expect(await conv(a.clientId!)).toMatchObject({ unreadCount: 1, needsReply: true });
  });

  it('GET /conversations/:clientId: compose (maqsadlar, standart, sabab), qoralama, faol murojaat', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound({
      from: { externalId: 'cmp', username: 'ali_uz', phone: '+998901234500' },
    });
    const r = await api().get(`/api/v1/conversations/${a.clientId}`).set(bearer(op.accessToken));
    expect(r.status).toBe(200);
    expect(r.body.activeDeal).toMatchObject({ status: 'UNSORTED' });
    expect(r.body.owner).toBeNull();
    const t = r.body.compose.targets;
    expect(t[0]).toMatchObject({
      channel: 'TEST',
      address: '@ali_uz',
      isNewChat: false,
      window: { state: 'OPEN' },
    });
    expect(r.body.compose.defaultTargetKey).toBe(t[0].key);
    expect(r.body.compose).toMatchObject({ reason: { required: false }, ai: { available: false } });
  });
});

describe('tarix, birlashtirish, qoralama (2.6, 2.13, 2.16.1)', () => {
  it('10 000 xabarli mijozda `before` bilan oxirigacha takrorsiz; `around` 51 ta qaytaradi', async () => {
    const admin = await createAndLogin('ADMIN');
    const a = await inbound();
    const c = await prisma.client.findUniqueOrThrow({ where: { id: a.clientId! } });
    const base = Date.now() - 10_000_000;
    const rows = Array.from({ length: 9999 }, (_, i) => ({
      id: randomUUID(),
      clientId: c.id,
      segment: c.segment,
      direction: 'IN' as const,
      type: 'TEXT' as const,
      authorType: 'CLIENT' as const,
      text: `m${i}`,
      // Bir xil vaqtli xabarlar ham bo'lsin (kursor id bilan ajratadi).
      occurredAt: new Date(base + Math.floor(i / 3) * 1000),
    }));
    for (let i = 0; i < rows.length; i += 2500)
      await prisma.message.createMany({ data: rows.slice(i, i + 2500) });
    const seen = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;
    let first = true;
    while (first || cursor) {
      first = false;
      const r: { body: { items: Array<{ id: string }>; prevCursor: string | null } } = await api()
        .get(
          `/api/v1/conversations/${a.clientId}/messages?limit=100${cursor ? `&before=${cursor}` : ''}`,
        )
        .set(bearer(admin.accessToken));
      for (const m of r.body.items) {
        expect(seen.has(m.id)).toBe(false);
        seen.add(m.id);
      }
      cursor = r.body.prevCursor;
      pages++;
    }
    expect(seen.size).toBe(10_000);
    expect(pages).toBe(100);
    const mid = rows[5000]!.id;
    const ar = await api()
      .get(`/api/v1/conversations/${a.clientId}/messages?around=${mid}`)
      .set(bearer(admin.accessToken));
    expect(ar.body.items).toHaveLength(51);
    expect(ar.body.items[25].id).toBe(mid);
    expect(ar.body.prevCursor).not.toBeNull();
    expect(ar.body.nextCursor).not.toBeNull();
    const after = await api()
      .get(`/api/v1/conversations/${a.clientId}/messages?after=${ar.body.nextCursor}&limit=10`)
      .set(bearer(admin.accessToken));
    const all = await prisma.message.findMany({
      where: { clientId: a.clientId! },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    const lastAround = all.findIndex((m) => m.id === ar.body.items[50].id);
    expect(after.body.items[0].id).toBe(all[lastAround + 1]!.id);
    expect(all[lastAround - 25]!.id).toBe(mid);
  }, 60_000);

  it("birlashtirish: hamma xabar asosiyda, MERGED murojaat xabarlari qolgan murojaatda, ikkinchi suhbat yo'q, unread yig'indi", async () => {
    const admin = await createAndLogin('ADMIN');
    const p = await inbound();
    await inbound({ from: { externalId: 'other-x' } });
    const s = await inbound();
    await inbound({
      from: (await prisma.clientIdentity.findFirstOrThrow({
        where: { clientId: s.clientId! },
      })) as never,
    });
    const sDeal = s.dealId!;
    await mergeClients(p.clientId!, s.clientId!, { type: 'SYSTEM', userId: admin.userId });
    expect(await prisma.message.count({ where: { clientId: s.clientId! } })).toBe(0);
    const moved = await prisma.message.findMany({ where: { id: s.messageId! } });
    expect(moved[0]!.clientId).toBe(p.clientId);
    const remaining = await prisma.deal.findFirstOrThrow({
      where: { clientId: p.clientId!, status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
    });
    const closed = await prisma.deal.findUniqueOrThrow({
      where: { id: remaining.id === sDeal ? p.dealId! : sDeal },
    });
    expect(closed.status).toBe('LOST');
    expect(await prisma.message.count({ where: { dealId: closed.id } })).toBe(0);
    expect(await prisma.conversation.findUnique({ where: { clientId: s.clientId! } })).toBeNull();
    expect((await conv(p.clientId!)).unreadCount).toBe(3);
  });

  it("qoralama boshqa suhbatga o'tib qaytganda saqlanadi; yuborilgach o'chadi", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound();
    const put = await api()
      .put(`/api/v1/conversations/${a.clientId}/draft`)
      .set(bearer(op.accessToken))
      .send({ text: 'Yozilmoqda...' });
    expect(put.status).toBe(200);
    const g = await api().get(`/api/v1/conversations/${a.clientId}`).set(bearer(op.accessToken));
    expect(g.body.draft).toMatchObject({ text: 'Yozilmoqda...', mode: 'MESSAGE' });
    const r = await sendAs(op.accessToken, a.clientId!);
    await waitStatus(r.body.messages[0].id, 'SENT');
    const d = await api()
      .get(`/api/v1/conversations/${a.clientId}/draft`)
      .set(bearer(op.accessToken));
    expect(d.status).toBe(204);
    // Bo'sh matn — o'chiriladi.
    await api()
      .put(`/api/v1/conversations/${a.clientId}/draft`)
      .set(bearer(op.accessToken))
      .send({ text: 'x' });
    const e = await api()
      .put(`/api/v1/conversations/${a.clientId}/draft`)
      .set(bearer(op.accessToken))
      .send({ text: '' });
    expect(e.status).toBe(204);
  });

  it("muhim xabar (★): jamoa uchun umumiy, `starred=true` ro'yxati", async () => {
    const op = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const a = await inbound();
    await inbound({
      from: (await prisma.clientIdentity.findFirstOrThrow({
        where: { clientId: a.clientId! },
      })) as never,
    });
    await api().put(`/api/v1/messages/${a.messageId}/star`).set(bearer(op.accessToken)).expect(204);
    const r = await api()
      .get(`/api/v1/conversations/${a.clientId}/messages?starred=true`)
      .set(bearer(op2.accessToken));
    expect(r.body.items.map((m: { id: string }) => m.id)).toEqual([a.messageId]);
    expect(r.body.items[0].starred).toBe(true);
    await api()
      .delete(`/api/v1/messages/${a.messageId}/star`)
      .set(bearer(op2.accessToken))
      .expect(204);
  });
});
