import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Worker } from 'bullmq';
import { addDays } from '../../lib/time.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { actorFor } from '../../../test/actor.js';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import {
  at,
  dealAt,
  leadSource,
  msg,
  rollupNow,
  setDeal,
  startM7TestWorkers,
  today,
} from '../../../test/m7.js';
import { postOrder, product, rate, seedSales, settings } from '../../../test/sales.js';
import { stagesOf } from '../../../test/crm.js';
import { restoreClient, trashClients, assignClients } from '../clients/clients.admin.js';
import { winDeal } from '../deals/deals.service.js';
import { getAnalytics, resolvePeriod } from './analytics.service.js';
import { rollupRebuild, rollupReconcile, rollupScan, setState, STATE } from './rollup.js';

/** 7-modul: analitika va rollup (7.19 «Analitika»). Raqamlar qo'lda hisoblangan misollar bilan. */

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

type A = {
  kpi: Record<string, unknown>;
  funnel: Array<Record<string, unknown>>;
  sources: Array<Record<string, unknown>>;
  employees: Array<Record<string, unknown>>;
  payments: { items: Array<Record<string, unknown>>; shortfallUzs: string; shortfallKind: string };
  lostReasons: Array<Record<string, unknown>>;
  advice: Array<{ code: string; severity: string; params: Record<string, unknown> }>;
  period: Record<string, unknown>;
};

async function admin(segment: 'RETAIL' | 'WHOLESALE' = 'RETAIL') {
  return actorFor(await createUser({ role: 'ADMIN' }), segment);
}

async function range(from: string, to: string, extra: Record<string, unknown> = {}) {
  return (await getAnalytics(await admin((extra.segment as 'RETAIL') ?? 'RETAIL'), {
    preset: 'month',
    from,
    to,
    ...(extra.userId ? { userId: extra.userId as string } : {}),
  })) as A;
}

describe('analitika: murojaatlar', () => {
  it('kohorta: 10 murojaat, 2 tasi WON → 20%; keyin yana biri WON bo‘lsa flush’dan keyin 3', async () => {
    const d = addDays(await today(), -40);
    const ids: string[] = [];
    for (let i = 0; i < 10; i += 1) ids.push((await dealAt({ createdAt: await at(d) })).dealId);
    await setDeal(ids[0]!, { status: 'WON' });
    await setDeal(ids[1]!, { status: 'WON' });
    await rollupRebuild();
    let a = await range(d, d);
    expect(a.kpi).toMatchObject({ deals: 10, won: 2, conversionPct: 20, spam: 0 });
    // Davrdan keyin servis orqali sotildi: ClientEvent oqimidan iflos kun belgilanadi.
    const adm = await admin();
    await winDeal(ids[2]!, {}, adm);
    await rollupNow();
    a = await range(d, d);
    expect(a.kpi).toMatchObject({ deals: 10, won: 3, conversionPct: 30 });
  });

  it('SPAM deals’ga kirmaydi, spam sanog‘ida; LOST+MERGED hech qayerda yo‘q', async () => {
    const d = addDays(await today(), -20);
    const a1 = await dealAt({ createdAt: await at(d) });
    const a2 = await dealAt({ createdAt: await at(d) });
    const a3 = await dealAt({ createdAt: await at(d) });
    await dealAt({ createdAt: await at(d) });
    await setDeal(a1.dealId, { status: 'SPAM' });
    await setDeal(a2.dealId, { status: 'LOST', lostReasonCode: 'MERGED' });
    await setDeal(a3.dealId, { status: 'LOST', lostReasonCode: 'PRICE' });
    await rollupRebuild();
    const a = await range(d, d);
    expect(a.kpi).toMatchObject({ deals: 2, won: 0, spam: 1 });
    expect(a.lostReasons).toEqual([{ code: 'PRICE', count: 1, sharePct: 100 }]);
    const lost = a.funnel.find((f) => f.key === 'LOST');
    expect(lost).toMatchObject({ count: 1, sharePct: 50 });
  });

  it('o‘chirilgan mijoz murojaati chiqadi; savatdan tiklansa qaytadi (oqim orqali)', async () => {
    const d = await today();
    const adm = await admin();
    const x = await dealAt();
    await dealAt();
    await rollupNow();
    expect((await range(d, d)).kpi.deals).toBe(2);
    await trashClients(adm, [x.clientId]);
    await rollupNow();
    expect((await range(d, d)).kpi.deals).toBe(1);
    await restoreClient(adm, x.clientId);
    await rollupNow();
    expect((await range(d, d)).kpi.deals).toBe(2);
  });

  it('mas‘ul o‘zgarsa o‘tgan kun murojaati yangi mas‘ulga o‘tadi; userId filtri', async () => {
    const d = addDays(await today(), -3);
    const op1 = await createUser({ role: 'OPERATOR' });
    const op2 = await createUser({ role: 'OPERATOR' });
    const x = await dealAt({ createdAt: await at(d), ownerId: op1.id });
    await dealAt({ createdAt: await at(d), ownerId: op1.id });
    await rollupRebuild();
    expect((await range(d, d, { userId: op1.id })).kpi.deals).toBe(2);
    const adm = await admin();
    await assignClients(adm, { clientIds: [x.clientId], ownerId: op2.id, reason: 'test' });
    await rollupNow();
    expect((await range(d, d, { userId: op1.id })).kpi.deals).toBe(1);
    const b = await range(d, d, { userId: op2.id });
    expect(b.kpi.deals).toBe(1);
    expect(b.employees).toHaveLength(1);
    expect(b.employees[0]).toMatchObject({ userId: op2.id, deals: 1 });
  });

  it('mas‘ul murojaat orqali (dealId bilan) o‘zgarsa mijozning boshqa kundagi murojaati ham o‘tadi', async () => {
    const d1 = addDays(await today(), -5);
    const d2 = addDays(await today(), -2);
    const op1 = await createUser({ role: 'OPERATOR' });
    const op2 = await createUser({ role: 'OPERATOR' });
    const x = await dealAt({ createdAt: await at(d1), ownerId: op1.id });
    await setDeal(x.dealId, { status: 'LOST', lostReasonCode: 'PRICE' });
    const second = await prisma.deal.create({
      data: {
        clientId: x.clientId,
        segment: 'RETAIL',
        status: 'UNSORTED',
        createdAt: await at(d2),
      },
    });
    await rollupRebuild();
    expect((await range(d1, d2, { userId: op1.id })).kpi.deals).toBe(2);
    // Oqim nuqtasi hozir: avvalgi (mijoz yaratilish) hodisalari qayta o'qilmaydi.
    await setState(STATE.watermark, new Date(Date.now() + 1000).toISOString());
    await new Promise((r) => setTimeout(r, 1100));
    // 1-modul `recordAssigned` kabi: hodisa yangi murojaat bilan yoziladi.
    await prisma.client.update({ where: { id: x.clientId }, data: { ownerId: op2.id } });
    await prisma.clientEvent.create({
      data: {
        clientId: x.clientId,
        dealId: second.id,
        actorType: 'SYSTEM',
        type: 'client.owner_changed',
        data: { from: op1.id, to: op2.id },
      },
    });
    await rollupNow();
    expect((await range(d1, d2, { userId: op1.id })).kpi.deals).toBe(0);
    expect((await range(d1, d2, { userId: op2.id })).kpi.deals).toBe(2);
  });

  it('preset=7d bugun va oldingi 6 kun; from > to → 400', async () => {
    expect(
      resolvePeriod({ preset: '7d' }, 'Asia/Tashkent', new Date('2026-12-16T10:00:00Z')),
    ).toEqual({
      from: '2026-12-10',
      to: '2026-12-16',
      preset: '7d',
    });
    expect(
      resolvePeriod({ preset: 'month' }, 'Asia/Tashkent', new Date('2026-02-10T10:00:00Z')),
    ).toMatchObject({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    // Toshkentda 16-dekabr 00:30 — UTC'da hali 15-dekabr.
    expect(
      resolvePeriod({ preset: 'today' }, 'Asia/Tashkent', new Date('2026-12-15T19:30:00Z')).from,
    ).toBe('2026-12-16');
    const a = await createAndLogin('ADMIN');
    const bad = await api()
      .get('/api/v1/analytics?from=2026-12-10&to=2026-12-01')
      .set(bearer(a.accessToken));
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('ANALYTICS_RANGE_INVALID');
    const one = await api().get('/api/v1/analytics?from=2026-12-10').set(bearer(a.accessToken));
    expect(one.body.error.code).toBe('ANALYTICS_RANGE_INVALID');
    const fmt = await api().get('/api/v1/analytics?preset=year').set(bearer(a.accessToken));
    expect(fmt.status).toBe(400);
    expect(fmt.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('analytics.read yo‘q xodim 403; rebuild faqat analytics.manage', async () => {
    const op = await createAndLogin('OPERATOR');
    expect((await api().get('/api/v1/analytics').set(bearer(op.accessToken))).status).toBe(403);
    expect(
      (await api().post('/api/v1/analytics/rebuild').set(bearer(op.accessToken)).send({})).status,
    ).toBe(403);
    const a = await createAndLogin('ADMIN');
    const ok = await api().get('/api/v1/analytics?preset=today').set(bearer(a.accessToken));
    expect(ok.status).toBe(200);
    expect(ok.body.period).toMatchObject({ preset: 'today', timezone: 'Asia/Tashkent' });
    const r = await api()
      .post('/api/v1/analytics/rebuild')
      .set(bearer(a.accessToken))
      .send({ from: '2026-12-01', to: '2026-12-02' });
    expect(r.status).toBe(202);
    const bad = await api()
      .post('/api/v1/analytics/rebuild')
      .set(bearer(a.accessToken))
      .send({ from: '2026-12-05', to: '2026-12-01' });
    expect(bad.status).toBe(400);
    const extra = await api()
      .post('/api/v1/analytics/rebuild')
      .set(bearer(a.accessToken))
      .send({ days: 3 });
    expect(extra.status).toBe(400);
  });
});

describe('analitika: buyurtmalar va to‘lovlar', () => {
  it('bekor qilingan buyurtma kirmaydi; 100 dan 80 to‘langan → farq 20; ortiq to‘lov → 0', async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '100', stock: '100' });
    const c1 = (await dealAt()).clientId;
    const c2 = (await dealAt()).clientId;
    const c3 = (await dealAt()).clientId;
    const o1 = await postOrder(a.accessToken, {
      clientId: c1,
      items: [{ productId: p.id, quantity: '1' }],
      payments: [{ method: 'CASH', amount: '80' }],
    });
    expect(o1.status).toBe(201);
    const o2 = await postOrder(a.accessToken, {
      clientId: c2,
      items: [{ productId: p.id, quantity: '1' }],
      payments: [{ method: 'CASH', amount: '100' }],
    });
    const o3 = await postOrder(a.accessToken, {
      clientId: c3,
      items: [{ productId: p.id, quantity: '5' }],
    });
    expect(o3.status).toBe(201);
    const cancel = await api()
      .post(`/api/v1/orders/${o3.body.id}/cancel`)
      .set(bearer(a.accessToken))
      .send({ reason: 'test', version: o3.body.version });
    expect(cancel.status).toBe(200);
    // Ortiq to'lov — 4-modul trigger'i ruxsat bermaydi; himoyani tekshirish uchun trigger'siz yoziladi.
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL session_replication_role = replica');
      await tx.orderPayment.updateMany({
        where: { orderId: o2.body.id },
        data: { amountUzs: '130' },
      });
    });
    await prisma.order.update({ where: { id: o2.body.id }, data: { updatedAt: new Date() } });
    await rollupNow();
    const d = await today();
    const r = await range(d, d);
    expect(r.kpi).toMatchObject({ orders: 2, salesUzs: '200.00', avgCheckUzs: '100.00' });
    expect(r.payments.shortfallUzs).toBe('20.00');
    expect(r.payments.shortfallKind).toBe('DISCOUNT');
    expect(r.payments.items).toEqual([{ methodCode: 'CASH', firmName: null, amountUzs: '210.00' }]);
  });

  it('dollar to‘lov kurs bilan so‘mda; firma to‘lovi alohida qator; optomda DEBT', async () => {
    await rate('12000');
    await settings({ 'orders.paymentFirms': [{ code: 'ALIF', name: 'Alif' }] });
    const a = await createAndLogin('ADMIN');
    const p = await product({
      retailPrice: '500000',
      wholesalePrice: '500000',
      stock: '100',
    } as never);
    const c1 = (await dealAt()).clientId;
    const o = await postOrder(a.accessToken, {
      clientId: c1,
      items: [{ productId: p.id, quantity: '1' }],
      payments: [
        { method: 'USD', amount: '10' },
        { method: 'FIRM', amount: '100000', firmCode: 'ALIF' },
      ],
    });
    expect(o.status, JSON.stringify(o.body)).toBe(201);
    await rollupNow();
    const d = await today();
    const r = await range(d, d);
    const items = r.payments.items;
    expect(items).toContainEqual({ methodCode: 'USD', firmName: null, amountUzs: '120000.00' });
    expect(items).toContainEqual({ methodCode: 'FIRM', firmName: 'ALIF', amountUzs: '100000.00' });
    expect(r.payments.shortfallUzs).toBe('280000.00');
    const w = (await getAnalytics(await admin('WHOLESALE'), { preset: 'today' })) as A;
    expect(w.payments.shortfallKind).toBe('DEBT');
  });
});

describe('analitika: manbalar', () => {
  it('sourceCode ustun, keyin LeadSource, ikkalasi yo‘q — UNKNOWN; guruhsiz kalit o‘z nomi bilan', async () => {
    const d = addDays(await today(), -5);
    const ig = await leadSource({ type: 'CHANNEL', channel: 'INSTAGRAM' });
    const custom = await leadSource({ type: 'FORM', kind: 'PROMO_2026' });
    const x1 = await dealAt({ createdAt: await at(d), leadSourceId: ig.id });
    await dealAt({ createdAt: await at(d), leadSourceId: ig.id, sourceCode: 'olx' });
    await dealAt({ createdAt: await at(d), sourceCode: 'instagram' });
    await dealAt({ createdAt: await at(d), leadSourceId: custom.id });
    await dealAt({ createdAt: await at(d) });
    await setDeal(x1.dealId, { status: 'WON' });
    await rollupRebuild();
    const a = await range(d, d);
    const by = Object.fromEntries(a.sources.map((s) => [s.key, s]));
    expect(by.INSTAGRAM).toMatchObject({ isGroup: true, deals: 2, won: 1, conversionPct: 50 });
    expect(by.OLX).toMatchObject({ deals: 1 });
    expect(by.UNKNOWN).toMatchObject({ deals: 1 });
    expect(by['ls:PROMO_2026']).toMatchObject({ isGroup: false, name: 'ls:PROMO_2026', deals: 1 });
    expect(a.sources[0]!.key).toBe('INSTAGRAM');
  });
});

describe('analitika: birinchi javob', () => {
  it('10:00 → 10:04 = 240 s; AI/avto sanalmaydi; oldin gaplashilgan qo‘ng‘iroq olinadi; mediana', async () => {
    const d = addDays(await today(), -2);
    const op = await createUser({ role: 'OPERATOR', name: 'Ali' });
    // 1) 240 s, oldin AI javobi (sanalmaydi) va ichki izoh (sanalmaydi).
    const a = await dealAt({ createdAt: await at(d, '09:59') });
    await msg({ clientId: a.clientId, at: await at(d, '10:00'), direction: 'IN' });
    await msg({
      clientId: a.clientId,
      at: await at(d, '10:01'),
      direction: 'OUT',
      authorType: 'AI',
    });
    await msg({
      clientId: a.clientId,
      at: await at(d, '10:02'),
      direction: 'OUT',
      authorType: 'AUTO',
    });
    await msg({
      clientId: a.clientId,
      at: await at(d, '10:03'),
      direction: 'INTERNAL',
      userId: op.id,
    });
    await msg({ clientId: a.clientId, at: await at(d, '10:04'), direction: 'OUT', userId: op.id });
    // 2) Gaplashilgan qo'ng'iroq (60 s) yozma javobdan oldin; javobsiz qo'ng'iroq sanalmaydi.
    const b = await dealAt({ createdAt: await at(d, '10:59') });
    await msg({ clientId: b.clientId, at: await at(d, '11:00'), direction: 'IN' });
    await msg({
      clientId: b.clientId,
      at: await at(d, '11:01'),
      direction: 'OUT',
      userId: op.id,
      type: 'CALL',
      durationSec: 0,
    });
    await msg({
      clientId: b.clientId,
      at: await at(d, '11:02'),
      direction: 'OUT',
      userId: op.id,
      type: 'CALL',
      durationSec: 60,
    });
    await msg({ clientId: b.clientId, at: await at(d, '11:30'), direction: 'OUT', userId: op.id });
    // 3) 600 s.
    const c = await dealAt({ createdAt: await at(d, '11:59') });
    await msg({ clientId: c.clientId, at: await at(d, '12:00'), direction: 'IN' });
    await msg({ clientId: c.clientId, at: await at(d, '12:10'), direction: 'OUT', userId: op.id });
    await rollupRebuild();
    const fr = await prisma.anFirstResponse.findMany({ orderBy: { seconds: 'asc' } });
    expect(fr.map((f) => f.seconds)).toEqual([120, 240, 600]);
    let r = await range(d, d);
    let e = r.employees.find((x) => x.userId === op.id)!;
    expect(e.firstResponse).toEqual({ medianSec: 240, cases: 3, grade: 'GOOD' });
    expect(e.name).toBe('Ali');
    // 4-holat (juft son): mediana = (240 + 600) / 2 = 420 → NORMAL (5 < 7 ≤ 30 daqiqa).
    const e4 = await dealAt({ createdAt: await at(d, '12:59') });
    await msg({ clientId: e4.clientId, at: await at(d, '13:00'), direction: 'IN' });
    await msg({ clientId: e4.clientId, at: await at(d, '13:20'), direction: 'OUT', userId: op.id });
    await rollupRebuild();
    r = await range(d, d);
    e = r.employees.find((x) => x.userId === op.id)!;
    expect(e.firstResponse).toEqual({ medianSec: 420, cases: 4, grade: 'NORMAL' });
  });

  it('murojaat yopilgach kelgan xabar eski murojaatning javobi emas; javob topilgach o‘zgarmaydi', async () => {
    const d = addDays(await today(), -2);
    const op = await createUser({ role: 'OPERATOR' });
    const a = await dealAt({ createdAt: await at(d, '09:00') });
    await msg({ clientId: a.clientId, at: await at(d, '10:00'), direction: 'IN' });
    await prisma.deal.update({
      where: { id: a.dealId },
      data: { status: 'LOST', lostReasonCode: 'PRICE', closedAt: await at(d, '10:30') },
    });
    await msg({ clientId: a.clientId, at: await at(d, '11:00'), direction: 'OUT', userId: op.id });
    await rollupRebuild();
    const f = await prisma.anFirstResponse.findUniqueOrThrow({ where: { dealId: a.dealId } });
    expect(f.respondedAt).toBeNull();
    expect(f.seconds).toBeNull();
    // Javob topilgan qator o'zgarmas.
    const b = await dealAt({ createdAt: await at(d, '09:00') });
    await msg({ clientId: b.clientId, at: await at(d, '10:00'), direction: 'IN' });
    await msg({ clientId: b.clientId, at: await at(d, '10:05'), direction: 'OUT', userId: op.id });
    await rollupRebuild();
    await prisma.message.deleteMany({ where: { clientId: b.clientId, direction: 'OUT' } });
    await rollupRebuild();
    expect(
      (await prisma.anFirstResponse.findUniqueOrThrow({ where: { dealId: b.dealId } })).seconds,
    ).toBe(300);
  });
});

describe('analitika: maslahat (7.3.9)', () => {
  it('FOLLOW_UP_HEAVY bosqich roli bo‘yicha: nomi o‘zgarsa ham bor; roli yo‘q bo‘lsa yo‘q', async () => {
    const d = addDays(await today(), -4);
    const stages = await stagesOf('RETAIL');
    let fu = stages.find((s) => s.role === 'FOLLOW_UP');
    if (!fu) {
      fu = stages[1]!;
      await prisma.pipelineStage.update({ where: { id: fu.id }, data: { role: 'FOLLOW_UP' } });
    }
    await prisma.pipelineStage.update({ where: { id: fu.id }, data: { nameUz: 'Boshqa nom' } });
    const ids: string[] = [];
    for (let i = 0; i < 4; i += 1) ids.push((await dealAt({ createdAt: await at(d) })).dealId);
    await prisma.deal.update({ where: { id: ids[0]! }, data: { stageId: fu.id } });
    await rollupRebuild();
    let a = await range(d, d);
    const adv = a.advice.find((x) => x.code === 'FOLLOW_UP_HEAVY');
    expect(adv).toMatchObject({
      severity: 'WARN',
      params: { count: 1, sharePct: 25, stageId: fu.id },
    });
    await prisma.pipelineStage.update({ where: { id: fu.id }, data: { role: null } });
    await rollupRebuild();
    a = await range(d, d);
    expect(a.advice.find((x) => x.code === 'FOLLOW_UP_HEAVY')).toBeUndefined();
  });

  it('chegaralar: 9 murojaatli manba SOURCE_COMPARE’ga kirmaydi; 4 LOST yo‘q, 5 LOST bor (PRICE)', async () => {
    const d = addDays(await today(), -6);
    const created: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      created.push((await dealAt({ createdAt: await at(d), sourceCode: 'olx' })).dealId);
    }
    for (let i = 0; i < 9; i += 1) await dealAt({ createdAt: await at(d), sourceCode: 'uzum' });
    await setDeal(created[0]!, { status: 'WON' });
    for (let i = 1; i < 5; i += 1)
      await setDeal(created[i]!, { status: 'LOST', lostReasonCode: 'PRICE' });
    await rollupRebuild();
    let a = await range(d, d);
    expect(a.advice.find((x) => x.code === 'SOURCE_COMPARE')).toBeUndefined();
    expect(a.advice.find((x) => x.code === 'LOST_TOP_REASON')).toBeUndefined();
    // Yana bitta uzum (10 ta) → ikki manba solishtiriladi; 5-LOST → LOST_TOP_REASON.
    await dealAt({ createdAt: await at(d), sourceCode: 'uzum' });
    await setDeal(created[5]!, { status: 'LOST', lostReasonCode: 'PRICE' });
    await rollupRebuild();
    a = await range(d, d);
    expect(a.advice.find((x) => x.code === 'SOURCE_COMPARE')).toMatchObject({
      severity: 'INFO',
      params: { best: { key: 'OLX', pct: 10 }, worst: { key: 'UZUM', deals: 10, pct: 0 } },
    });
    expect(a.advice.find((x) => x.code === 'LOST_TOP_REASON')).toMatchObject({
      params: { code: 'PRICE', pct: 100, kind: 'PRICE' },
    });
    // WARN oldin, INFO keyin.
    expect(a.advice.at(-1)!.severity).toBe('INFO');
  });

  it('UNSORTED_WAITING jonli (davrdan mustaqil), xodim filtrida yo‘q', async () => {
    const op = await createUser({ role: 'OPERATOR' });
    await dealAt({ open: false });
    await dealAt({ open: false });
    const old = addDays(await today(), -100);
    const a = await range(old, old);
    expect(a.advice).toContainEqual({
      code: 'UNSORTED_WAITING',
      severity: 'WARN',
      params: { count: 2 },
    });
    const f = await range(old, old, { userId: op.id });
    expect(f.advice.find((x) => x.code === 'UNSORTED_WAITING')).toBeUndefined();
  });
});

describe('rollup: bardoshlilik', () => {
  it('scan to‘xtatilib 5 murojaat o‘zgartirilsa, qayta yoqilganda hammasi hisoblanadi; tungi tekshiruv o‘chirilgan qatorni tiklaydi', async () => {
    const adm = await admin();
    const ids: string[] = [];
    for (let i = 0; i < 6; i += 1) ids.push((await dealAt()).dealId);
    await rollupNow();
    const d = await today();
    // «Scan to'xtagan»: 5 ta murojaat servis orqali sotiladi, rollup chaqirilmaydi.
    for (const id of ids.slice(0, 5)) await winDeal(id, {}, adm);
    expect((await range(d, d)).kpi.won).toBe(0);
    await rollupNow();
    expect((await range(d, d)).kpi.won).toBe(5);
    // Agregat qatori qasddan o'chiriladi — tungi tekshiruv tiklaydi.
    await prisma.anDealDay.deleteMany({});
    await redis.incr('an:ver:RETAIL'); // kesh
    expect((await range(d, d)).kpi.deals).toBe(0);
    await rollupReconcile(35);
    expect((await range(d, d)).kpi).toMatchObject({ deals: 6, won: 5 });
  });

  it('parallel flush ikki marta sanamaydi; bo‘sh oqimda scan tez', async () => {
    for (let i = 0; i < 5; i += 1) await dealAt();
    await rollupScan();
    const { rollupFlush } = await import('./rollup.js');
    await Promise.all([
      rollupFlush({ untilEmpty: true }),
      rollupFlush({ untilEmpty: true }),
      rollupFlush({ untilEmpty: true }),
    ]);
    await rollupNow();
    const d = await today();
    expect((await range(d, d)).kpi.deals).toBe(5);
    const rows = await prisma.anDealDay.aggregate({ _sum: { deals: true } });
    expect(rows._sum.deals).toBe(5);
  });

  it('company.timezone o‘zgarsa qayta hisoblanadi, kun chegarasi yangi zonada', async () => {
    // UTC 20:00 — Toshkentda ertasi kun 01:00, UTC'da shu kun.
    const base = addDays(await today(), -10);
    const utc = new Date(`${base}T20:00:00Z`);
    await dealAt({ createdAt: utc });
    await rollupRebuild();
    expect((await range(addDays(base, 1), addDays(base, 1))).kpi.deals).toBe(1);
    await settings({ 'company.timezone': 'UTC' });
    await rollupRebuild();
    const a = await range(base, base);
    expect(a.kpi.deals).toBe(1);
    expect(a.period.timezone).toBe('UTC');
    expect((await range(addDays(base, 1), addDays(base, 1))).kpi.deals).toBe(0);
  });

  it('kesh: flush segment versiyasini oshiradi, o‘zgarish darhol ko‘rinadi', async () => {
    const d = await today();
    await dealAt();
    await rollupNow();
    expect((await range(d, d)).kpi.deals).toBe(1);
    await dealAt();
    expect((await range(d, d)).kpi.deals).toBe(1); // kesh
    await rollupNow();
    expect((await range(d, d)).kpi.deals).toBe(2);
  });

  it('kesh: manba guruhlari sozlamasi o‘zgarsa eski javob qaytmaydi', async () => {
    const d = await today();
    await dealAt({ sourceCode: 'olx' });
    await rollupNow();
    expect((await range(d, d)).sources.map((s) => s.key)).toEqual(['OLX']);
    await settings({
      'analytics.sourceGroups': [
        { key: 'BOZOR', nameUz: 'Bozor', nameRu: 'Рынок', match: ['code:olx'] },
      ],
    });
    expect((await range(d, d)).sources.map((s) => s.key)).toEqual(['BOZOR']);
  });
});
