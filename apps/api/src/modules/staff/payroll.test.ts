import { Prisma } from '../../generated/prisma/client.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import {
  activity,
  at,
  loginAs,
  range,
  resetStaff,
  setSettings,
  staffUser,
  todayLocal,
} from '../../../test/staff.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { prisma } from '../../lib/prisma.js';
import { registerPayrollSource } from '../../lib/staff.js';
import { setRate } from '../sales/fx.service.js';
import {
  addFine,
  closeMonth,
  closureCsv,
  computeMany,
  getPayroll,
  getPayrollDetails,
  putAdjustment,
} from './payroll.service.js';

beforeEach(resetStaff);

const NOW = at('2026-12-14', '12:00');
const D = (v: string) => new Prisma.Decimal(v);
const MONTH = '2026-12';

async function adminA() {
  return actorFor(await createUser({ role: 'ADMIN' }));
}
async function client(name = 'Mijoz', ownerId: string | null = null) {
  return prisma.client.create({ data: { segment: 'RETAIL', name, ownerId } });
}
async function brand(name: string) {
  return prisma.brand.create({ data: { name } });
}
let pseq = 0;
async function order(
  sellerId: string,
  createdAt: Date,
  lines: Array<{ brandId: string | null; brandName: string | null; qty: string; price: string }>,
  acceptedUzs: string,
  status: 'CONFIRMED' | 'DELIVERED' | 'CANCELLED' | 'NEW' = 'CONFIRMED',
) {
  const c = await client();
  const total = lines.reduce((s, l) => s.plus(D(l.qty).times(D(l.price))), D('0'));
  const o = await prisma.order.create({
    data: {
      segment: 'RETAIL',
      clientId: c.id,
      sellerId,
      status,
      rate: '12100',
      rateSource: 'SETTING',
      totalUzs: total,
      paidUzs: acceptedUzs,
      acceptedUzs,
      createdAt,
    },
  });
  let pos = 0;
  for (const l of lines) {
    pseq += 1;
    const p = await prisma.product.create({
      data: { code: `PX${pseq}`, name: `T${pseq}`, brandId: l.brandId },
    });
    await prisma.orderItem.create({
      data: {
        orderId: o.id,
        position: pos++,
        productId: p.id,
        productCode: p.code,
        name: p.name,
        unit: 'dona',
        quantity: l.qty,
        unitPriceUzs: l.price,
        listPriceUzs: l.price,
        priceSource: 'RETAIL',
        priceOriginal: l.price,
        priceCurrency: 'UZS',
        lineTotalUzs: D(l.qty).times(D(l.price)),
        brandId: l.brandId,
        brandName: l.brandName,
      },
    });
  }
  return o;
}
async function inbound(clientId: string, ownerId: string, when: Date) {
  return prisma.message.create({
    data: {
      clientId,
      segment: 'RETAIL',
      direction: 'IN',
      type: 'TEXT',
      authorType: 'CLIENT',
      ownerIdAtReceive: ownerId,
      occurredAt: when,
      createdAt: when,
    },
  });
}
async function outbound(
  clientId: string,
  when: Date,
  o: {
    authorType?: 'USER' | 'AI' | 'AUTO';
    purpose?: string;
    userId?: string;
    type?: 'TEXT' | 'CALL';
    result?: string;
    direction?: 'OUT' | 'IN';
  } = {},
) {
  return prisma.message.create({
    data: {
      clientId,
      segment: 'RETAIL',
      direction: o.direction ?? 'OUT',
      type: o.type ?? 'TEXT',
      authorType: o.authorType ?? 'USER',
      purpose: o.purpose ?? null,
      userId: o.userId ?? null,
      payload: o.result ? { callId: 'x', result: o.result } : undefined,
      occurredAt: when,
      createdAt: when,
    },
  });
}
async function task(
  ownerId: string,
  dueAt: Date,
  o: {
    completedAt?: Date;
    eligible?: boolean;
    status?: 'OPEN' | 'DONE' | 'CANCELLED';
    autoKind?: string;
  } = {},
) {
  const c = await client();
  return prisma.task.create({
    data: {
      segment: 'RETAIL',
      clientId: c.id,
      ownerId,
      type: 'FOLLOW_UP',
      dueAt,
      origin: o.autoKind ? 'AUTO' : 'MANUAL',
      autoKind: o.autoKind ?? null,
      createdByType: 'USER',
      status: o.status ?? (o.completedAt ? 'DONE' : 'OPEN'),
      completedAt: o.completedAt ?? null,
      penaltyEligible: o.eligible ?? true,
    },
  });
}

/** 5.12.7 misoli (bugun 2026-12-14 12:00) → $2.25. */
async function taskExample(ownerId: string) {
  await task(ownerId, at('2026-12-03', '14:00'), { completedAt: at('2026-12-05', '10:00') });
  await task(ownerId, at('2026-12-10', '09:00'));
  await task(ownerId, at('2026-12-08', '10:00'), { completedAt: at('2026-12-09', '06:00') });
  await task(ownerId, at('2026-12-01', '10:00'), {
    completedAt: at('2026-12-09', '12:00'),
    autoKind: 'CALL_MISSED',
  });
  await task(ownerId, at('2026-12-02', '10:00'), { autoKind: 'AI_FOLLOW_UP', eligible: false });
  await task(ownerId, at('2026-12-02', '10:00'), { status: 'CANCELLED' });
}

describe('oylik hisobi (5.12)', () => {
  it("5.12.11 misoli aynan: jami $600.00, 7 260 000 so'm", async () => {
    const op = await staffUser('OPERATOR', {
      validFrom: '2026-11-01',
      salaryUzs: '6000000',
      weeklyDaysOff: [7],
    });
    const admin = await adminA();
    // Davomat: 11 ish kuni (12-01…12-12, yakshanba 6 dan tashqari): 2 kelmagan, 500, 535, 7 × 540.
    const full = [
      '2026-12-01',
      '2026-12-05',
      '2026-12-07',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
    ];
    for (const d of full) await activity(op.id, d, range('09:00', '18:00'));
    await activity(op.id, '2026-12-03', range('09:00', '17:20'));
    await activity(op.id, '2026-12-04', range('09:00', '17:55'));
    // Sotuv.
    const monaer = await brand('MONAER');
    const fbr = await brand('FBR');
    const mobis = await brand('MOBIS');
    const trw = await brand('TRW');
    await setSettings({
      'payroll.brandRates': [
        { brandId: monaer.id, percent: '3' },
        { brandId: fbr.id, percent: '2' },
        { brandId: mobis.id, percent: '1' },
      ],
    });
    await order(
      op.id,
      at('2026-12-02', '11:00'),
      [
        { brandId: monaer.id, brandName: 'MONAER', qty: '1', price: '700000' },
        { brandId: fbr.id, brandName: 'FBR', qty: '1', price: '500000' },
      ],
      '1080000',
    );
    await order(
      op.id,
      at('2026-12-07', '11:00'),
      [
        { brandId: mobis.id, brandName: 'MOBIS', qty: '2', price: '400000' },
        { brandId: trw.id, brandName: 'TRW', qty: '1', price: '300000' },
      ],
      '1100000',
      'DELIVERED',
    );
    // Hisobga kirmaydiganlar: bekor, yangi, boshqa oy.
    await order(
      op.id,
      at('2026-12-08', '11:00'),
      [{ brandId: monaer.id, brandName: 'MONAER', qty: '1', price: '900000' }],
      '900000',
      'CANCELLED',
    );
    await order(
      op.id,
      at('2026-11-30', '23:00'),
      [{ brandId: monaer.id, brandName: 'MONAER', qty: '1', price: '900000' }],
      '900000',
    );
    // Foyda, jarima.
    await putAdjustment(admin, op.id, { month: MONTH, profitUsd: '1500' });
    await addFine(admin, op.id, { month: MONTH, amountUsd: '5', reason: 'kech' });
    // Javob kechikishi: 7 holat (javobsiz).
    for (const d of [
      '2026-12-01',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-07',
      '2026-12-09',
      '2026-12-10',
    ]) {
      const c = await client();
      await inbound(c.id, op.id, at(d, '10:00'));
    }
    await taskExample(op.id);

    const card = await getPayroll(admin, op.id, MONTH, { now: NOW });
    expect(card).toMatchObject({
      role: 'OPERATOR',
      state: 'LIVE',
      closure: null,
      rate: { value: '12100.0000', source: 'SETTING' },
      totalUsd: '600.00',
      totalUzs: '7260000.00',
      isNegative: false,
    });
    expect(card.components).toEqual({
      salary: { usd: '495.87', uzs: '6000000.00', configured: true },
      salesShare: { usd: '2.97', orders: 2, available: true },
      profitShare: { usd: '150.00', profitUsd: '1500.00', percent: '10' },
      undertime: { usd: '38.09', minutes: 1120, monthNormMinutes: 14580, uzsPerMinute: '411.52' },
      responsePenalty: { usd: '3.50', cases: 7, rateUsd: '0.50', available: true },
      taskPenalty: { usd: '2.25', tasks: 3, available: true },
      manualFines: { usd: '5.00', count: 1 },
    });
    const sales = await getPayrollDetails(
      admin,
      op.id,
      { month: MONTH, component: 'SALES', limit: 1 },
      { now: NOW },
    );
    expect(sales.items).toHaveLength(1);
    expect(sales.items[0]).toMatchObject({ shareUsd: '2.31', paidRatio: '0.9' });
    expect(sales.nextCursor).toBe('1');
    const next = await getPayrollDetails(
      admin,
      op.id,
      { month: MONTH, component: 'SALES', limit: 1, cursor: '1' },
      { now: NOW },
    );
    expect(next.items[0]).toMatchObject({ shareUsd: '0.66' });
    expect(next.nextCursor).toBeNull();
  });

  it("5.12.6 misoli: 2 holat, $1.00; mas'ul o'zgarsa ham eski mas'ulda; FORM_SMS javob emas, boshqa xodim javobi — javob", async () => {
    const op = await staffUser('OPERATOR', { validFrom: '2026-11-01', weeklyDaysOff: [7] });
    const other = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    const day = '2026-12-10';
    const A = await client('A', op.id);
    const B = await client('B', op.id);
    const C = await client('C', op.id);
    const Dc = await client('D', op.id);
    await inbound(A.id, op.id, at(day, '10:00'));
    await outbound(A.id, at(day, '10:12'));
    await inbound(A.id, op.id, at(day, '11:00'));
    await outbound(A.id, at(day, '11:20'), { authorType: 'AI' });
    await inbound(A.id, op.id, at(day, '14:00'));
    await outbound(A.id, at(day, '14:40'));
    await inbound(B.id, op.id, at(day, '18:50'));
    await outbound(B.id, at(day, '19:30'));
    await inbound(C.id, op.id, at(day, '17:00'));
    await inbound(Dc.id, op.id, at('2026-12-13', '10:00'));
    await outbound(Dc.id, at('2026-12-13', '11:00'));
    const now = at(day, '17:16');
    let card = await getPayroll(SYSTEM_ACTOR, op.id, MONTH, { now });
    expect(card.components.responsePenalty).toEqual({
      usd: '1.00',
      cases: 2,
      rateUsd: '0.50',
      available: true,
    });
    // Mijoz boshqa xodimga o'tkazildi — holatlar eski mas'ulda.
    await prisma.client.updateMany({
      where: { id: { in: [A.id, C.id] } },
      data: { ownerId: other.id },
    });
    card = await getPayroll(SYSTEM_ACTOR, op.id, MONTH, { now });
    expect(card.components.responsePenalty!.cases).toBe(2);
    expect(
      (await getPayroll(SYSTEM_ACTOR, other.id, MONTH, { now })).components.responsePenalty!.cases,
    ).toBe(0);
    // FORM_SMS javob emas; boshqa xodimning javobi va gaplashilgan qo'ng'iroq — javob.
    const E = await client('E', op.id);
    const F = await client('F', op.id);
    const G = await client('G', op.id);
    const d2 = '2026-12-11';
    await inbound(E.id, op.id, at(d2, '12:00'));
    await outbound(E.id, at(d2, '12:00'), { authorType: 'AUTO', purpose: 'FORM_SMS' });
    await inbound(F.id, op.id, at(d2, '12:00'));
    await outbound(F.id, at(d2, '12:05'), { userId: other.id });
    await inbound(G.id, op.id, at(d2, '12:00'));
    await outbound(G.id, at(d2, '12:03'), { type: 'CALL', result: 'NO_ANSWER' });
    await outbound(G.id, at(d2, '12:10'), { type: 'CALL', result: 'ANSWERED', direction: 'IN' });
    card = await getPayroll(SYSTEM_ACTOR, op.id, MONTH, { now: at(d2, '13:00') });
    const det = await getPayrollDetails(
      SYSTEM_ACTOR,
      op.id,
      { month: MONTH, component: 'RESPONSE', limit: 50 },
      { now: at(d2, '13:00') },
    );
    const names = det.items.map((i) => i.clientName);
    expect(names).toContain('E');
    expect(names).not.toContain('F');
    expect(names).not.toContain('G');
    expect(card.components.responsePenalty!.cases).toBe(3);
  });

  it('5.12.7 misoli: $2.25; AI va bekor qilingan vazifa hisoblanmaydi; hisob boshlanishidan oldingilar ham', async () => {
    const op = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    await taskExample(op.id);
    let card = await getPayroll(SYSTEM_ACTOR, op.id, MONTH, { now: NOW });
    expect(card.components.taskPenalty).toEqual({ usd: '2.25', tasks: 3, available: true });
    const det = await getPayrollDetails(
      SYSTEM_ACTOR,
      op.id,
      { month: MONTH, component: 'TASK', limit: 50 },
      { now: NOW },
    );
    expect(det.items.map((i) => [i.daysLate, i.amountUsd, i.open])).toEqual([
      [8, '1.00', false],
      [1, '0.25', false],
      [4, '1.00', true],
    ]);
    await setSettings({ 'payroll.calcStartDate': '2026-12-05' });
    card = await getPayroll(SYSTEM_ACTOR, op.id, MONTH, { now: NOW });
    expect(card.components.taskPenalty).toEqual({ usd: '1.00', tasks: 1, available: true });
  });

  it("foizsiz brend qatori ulush bermaydi; brend nomi o'zgarsa ham foiz saqlanadi (ID bo'yicha)", async () => {
    const op = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    const b = await brand('MONAER');
    const z = await brand('ZETA');
    await setSettings({ 'payroll.brandRates': [{ brandId: b.id, percent: '3' }] });
    await order(
      op.id,
      at('2026-12-02', '10:00'),
      [
        { brandId: b.id, brandName: 'MONAER', qty: '1', price: '1210000' },
        { brandId: z.id, brandName: 'ZETA', qty: '1', price: '1210000' },
        { brandId: null, brandName: null, qty: '1', price: '1210000' },
      ],
      '3630000',
    );
    await prisma.brand.update({ where: { id: b.id }, data: { name: 'MONAER-2' } });
    const card = await getPayroll(SYSTEM_ACTOR, op.id, MONTH, { now: NOW });
    expect(card.components.salesShare).toEqual({ usd: '3.00', orders: 1, available: true });
  });

  it('5.12.12: usta (tasdiq kutayotgan kirmaydi) va kuryer; 8-modul ulanmagan → works.available=false', async () => {
    const m = await staffUser('MASTER', { validFrom: '2026-11-01' });
    const c = await staffUser('COURIER', { validFrom: '2026-11-01' });
    const admin = await adminA();
    await addFine(admin, m.id, { month: MONTH, amountUsd: '5.00' });
    let card = await getPayroll(SYSTEM_ACTOR, m.id, MONTH, { now: NOW });
    expect(card.components.works).toEqual({
      usd: '0.00',
      uzs: '0.00',
      pendingUzs: '0.00',
      pendingCount: 0,
      available: false,
    });
    expect(card.totalUsd).toBe('-5.00');
    expect(card.isNegative).toBe(true);
    expect(Object.keys(card.components).sort()).toEqual(['manualFines', 'salary', 'works']);
    expect(card.components.salary).toEqual({ usd: '0.00', uzs: '0.00', configured: false });
    registerPayrollSource('WORKS', {
      getMonthWorks: ({ userIds, month }) => {
        expect(month).toBe(MONTH);
        expect(userIds.sort()).toEqual([m.id, c.id].sort());
        return Promise.resolve({
          [m.id]: {
            totalUzs: D('3000000'),
            pendingUzs: D('200000'),
            pendingCount: 1,
            items: [
              { id: 'w1', at: NOW, title: 'Tormoz', amountUzs: D('3000000'), status: 'APPROVED' },
            ],
          },
          [c.id]: { totalUzs: D('775000'), pendingUzs: D('0'), pendingCount: 0, items: [] },
        });
      },
    });
    const both = await computeMany([m.id, c.id], MONTH, { now: NOW });
    card = both.get(m.id)!.card;
    expect(card.components.works).toEqual({
      usd: '247.93',
      uzs: '3000000.00',
      pendingUzs: '200000.00',
      pendingCount: 1,
      available: true,
    });
    expect([card.totalUsd, card.totalUzs]).toEqual(['242.93', '2939453.00']);
    const fine = both.get(m.id)!.details.FINES[0]!;
    expect(fine).toMatchObject({ amountUsd: '5.00', amountUzs: '60500.00' });
    const cc = both.get(c.id)!.card;
    expect([cc.totalUsd, cc.totalUzs]).toEqual(['64.05', '775005.00']);
  });

  it('kurs: ONE_C, MANUAL va SETTING; oklad 0 → kam ishlangan 0; 12-15 da kirgan → oklad mutanosib', async () => {
    const op = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    let card = await getPayroll(SYSTEM_ACTOR, op.id, MONTH, { now: NOW });
    expect(card.rate.source).toBe('SETTING');
    expect(card.components.undertime!.usd).toBe('0.00');
    expect(card.components.undertime!.minutes).toBeGreaterThan(0);
    await setRate({ rate: '12500', source: 'ONE_C' }, SYSTEM_ACTOR);
    card = await getPayroll(SYSTEM_ACTOR, op.id, MONTH, { now: NOW });
    expect(card.rate).toEqual({ value: '12500.0000', source: 'ONE_C' });
    await setRate({ rate: '12600', source: 'MANUAL' }, SYSTEM_ACTOR);
    card = await getPayroll(SYSTEM_ACTOR, op.id, MONTH, { now: NOW });
    expect(card.rate).toEqual({ value: '12600.0000', source: 'MANUAL' });
    // Ishga 12-10 da kirgan, oklad 2 700 000, 12-10…12-13 to'liq ishlagan (yakshanba dam).
    await prisma.exchangeRate.deleteMany();
    await setRate({ rate: '12100', source: 'MANUAL' }, SYSTEM_ACTOR);
    const n = await staffUser('OPERATOR', {
      validFrom: '2026-12-10',
      salaryUzs: '2700000',
      weeklyDaysOff: [7],
    });
    for (const d of ['2026-12-10', '2026-12-11', '2026-12-12'])
      await activity(n.id, d, range('09:00', '18:00'));
    card = await getPayroll(SYSTEM_ACTOR, n.id, MONTH, { now: NOW });
    // Me'yor 27 × 540; ishda emas 12-01…12-09 (8 ish kuni, 6-yakshanba dam) = 4320 daq.
    expect(card.components.undertime).toMatchObject({ minutes: 4320, monthNormMinutes: 14580 });
    // 223.14 − 4320 × 223.1405 / 14580 = 223.14 − 66.12 = 157.02
    expect(card.components.salary!.usd).toBe('223.14');
    expect(card.components.undertime!.usd).toBe('66.12');
  });
});

describe('oyni yopish (5.14)', () => {
  it("yopish → snapshot; jarima qo'shilsa yopilgan o'zgarmaydi; live yangisini ko'rsatadi; qayta yopish v2; o'chirish → LIVE", async () => {
    const admin = await createAndLogin('ADMIN');
    // Hamma kun dam olish: kam ishlangan yo'q, jami = oklad.
    const op = await staffUser('OPERATOR', {
      validFrom: '2026-11-01',
      salaryUzs: '1210000',
      weeklyDaysOff: [1, 2, 3, 4, 5, 6, 7],
    });
    const month = todayLocal().slice(0, 7);
    const H = bearer(admin.accessToken);
    let r = await api().post(`/api/v1/payroll/${op.id}/close`).set(H).send({ month });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      version: 1,
      totalUsd: '100.00',
      rate: '12100.0000',
      rateSource: 'SETTING',
    });
    const c1 = r.body.id as string;
    r = await api().post(`/api/v1/payroll/${op.id}/fines`).set(H).send({ month, amountUsd: '10' });
    expect(r.status).toBe(201);
    let card = await api().get(`/api/v1/payroll/${op.id}?month=${month}`).set(H);
    expect(card.body).toMatchObject({
      state: 'CLOSED',
      totalUsd: '100.00',
      closure: { id: c1, version: 1 },
    });
    card = await api().get(`/api/v1/payroll/${op.id}?month=${month}&live=true`).set(H);
    expect(card.body).toMatchObject({ state: 'LIVE', totalUsd: '90.00' });
    r = await api().post(`/api/v1/payroll/${op.id}/close`).set(H).send({ month });
    expect(r.body).toMatchObject({ version: 2, totalUsd: '90.00' });
    const c2 = r.body.id as string;
    const rows = await prisma.payrollClosure.findMany({ orderBy: { version: 'asc' } });
    expect(rows.map((x) => [x.version, !!x.supersededAt])).toEqual([
      [1, true],
      [2, false],
    ]);
    let list = await api().get(`/api/v1/payroll/${op.id}/closures`).set(H);
    expect(list.body.items.map((i: { version: number }) => i.version)).toEqual([2]);
    list = await api().get(`/api/v1/payroll/${op.id}/closures?all=true`).set(H);
    expect(list.body.items.map((i: { version: number }) => i.version)).toEqual([2, 1]);
    const snap = await api().get(`/api/v1/payroll/closures/${c2}`).set(H);
    expect(snap.body.snapshot.extra.settings).toHaveProperty('brandRates');
    expect(snap.body.snapshot.details.FINES).toHaveLength(1);
    const csv = await api().get(`/api/v1/payroll/closures/${c2}/export.csv`).set(H);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.text.slice(1).split('\r\n').slice(0, 2)).toEqual([
      'name,month,version,USD,UZS',
      `${op.name},${month},2,90.00,1089000.00`,
    ]);
    // Tafsilot yopilgan oyda snapshot'dan.
    const det = await api()
      .get(`/api/v1/payroll/${op.id}/details?month=${month}&component=FINES`)
      .set(H);
    expect(det.body.items).toHaveLength(1);
    r = await api().delete(`/api/v1/payroll/closures/${c2}`).set(H).send({ reason: 'xato' });
    expect(r.status).toBe(204);
    expect((await api().delete(`/api/v1/payroll/closures/${c2}`).set(H).send({})).status).toBe(404);
    card = await api().get(`/api/v1/payroll/${op.id}?month=${month}`).set(H);
    expect(card.body.state).toBe('LIVE');
    expect(await prisma.auditLog.count({ where: { action: 'payroll.closure_delete' } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'payroll.close' } })).toBe(2);
    // Kelasi oyni yopish → 409.
    const nm = new Date(Date.parse(`${month}-15T00:00:00Z`) + 31 * 86_400_000)
      .toISOString()
      .slice(0, 7);
    r = await api().post(`/api/v1/payroll/${op.id}/close`).set(H).send({ month: nm });
    expect(r.body.error.code).toBe('PAYROLL_MONTH_NOT_STARTED');
    r = await api().post(`/api/v1/payroll/${op.id}/close`).set(H).send({ month: '2020-01' });
    expect(r.body.error.code).toBe('PAYROLL_MONTH_INVALID');
  });

  it('ikki admin bir vaqtda yopsa — amaldagi yopish bitta', async () => {
    const op = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    const a1 = await adminA();
    const a2 = await adminA();
    const month = todayLocal().slice(0, 7);
    const res = await Promise.allSettled([
      closeMonth(a1, op.id, month),
      closeMonth(a2, op.id, month),
      closeMonth(a1, op.id, month),
    ]);
    expect(res.every((x) => x.status === 'fulfilled')).toBe(true);
    const rows = await prisma.payrollClosure.findMany({ where: { userId: op.id } });
    expect(rows.map((x) => x.version).sort()).toEqual([1, 2, 3]);
    expect(rows.filter((x) => !x.supersededAt && !x.deletedAt)).toHaveLength(1);
  });
});

describe("ko'rish huquqi va kesh (5.15, 5.16)", () => {
  it("operator boshqaning oyligini, yopilgan oyini ko'rmaydi (403); o'zinikini ko'radi; admin amallari → 403", async () => {
    const op = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    const other = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    const s = await loginAs(op.login);
    const H = bearer(s.accessToken);
    const month = todayLocal().slice(0, 7);
    const cl = await closeMonth(await adminA(), other.id, month);
    expect((await api().get(`/api/v1/payroll/${other.id}?month=${month}`).set(H)).status).toBe(403);
    expect(
      (await api().get(`/api/v1/payroll/${other.id}/details?month=${month}&component=SALES`).set(H))
        .status,
    ).toBe(403);
    expect((await api().get(`/api/v1/payroll/closures/${cl.id}`).set(H)).status).toBe(403);
    expect((await api().get(`/api/v1/payroll/closures/${cl.id}/export.csv`).set(H)).status).toBe(
      403,
    );
    expect((await api().get(`/api/v1/payroll/${other.id}/closures`).set(H)).status).toBe(403);
    expect((await api().get(`/api/v1/payroll?month=${month}`).set(H)).status).toBe(403);
    expect(
      (await api().post(`/api/v1/payroll/${op.id}/fines`).set(H).send({ month, amountUsd: '1' }))
        .status,
    ).toBe(403);
    expect(
      (
        await api()
          .put(`/api/v1/payroll/${op.id}/adjustment`)
          .set(H)
          .send({ month, profitUsd: '1' })
      ).status,
    ).toBe(403);
    expect((await api().post(`/api/v1/payroll/${op.id}/close`).set(H).send({ month })).status).toBe(
      403,
    );
    expect((await api().delete(`/api/v1/payroll/closures/${cl.id}`).set(H).send({})).status).toBe(
      403,
    );
    expect((await api().delete(`/api/v1/payroll/fines/${cl.id}`).set(H)).status).toBe(403);
    const mine = await api().get(`/api/v1/payroll/${op.id}?month=${month}`).set(H);
    expect(mine.status).toBe(200);
    expect(mine.body.state).toBe('LIVE');
    expect((await api().get(`/api/v1/payroll/${op.id}?month=bad`).set(H)).status).toBe(400);
    expect((await api().get(`/api/v1/payroll/${op.id}?month=2020-01`).set(H)).body.error.code).toBe(
      'PAYROLL_MONTH_INVALID',
    );
    // Kuzatilmaydigan xodim → 400.
    const admin = await createAndLogin('ADMIN');
    const A = bearer(admin.accessToken);
    let r = await api()
      .post(`/api/v1/payroll/${admin.userId}/fines`)
      .set(A)
      .send({ month, amountUsd: '1' });
    expect(r.body.error.code).toBe('PAYROLL_USER_INVALID');
    r = await api().post(`/api/v1/payroll/${op.id}/fines`).set(A).send({ month, amountUsd: '0' });
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
    const m = await staffUser('MASTER');
    r = await api()
      .put(`/api/v1/payroll/${m.id}/adjustment`)
      .set(A)
      .send({ month, profitUsd: '10' });
    expect(r.body.error.code).toBe('PAYROLL_USER_INVALID');
    r = await api()
      .put(`/api/v1/payroll/${op.id}/adjustment`)
      .set(A)
      .send({ month, profitUsd: '10', version: 0 });
    expect(r.body).toMatchObject({ profitUsd: '10.00', version: 1 });
    r = await api()
      .put(`/api/v1/payroll/${op.id}/adjustment`)
      .set(A)
      .send({ month, profitUsd: '20', version: 0 });
    expect(r.status).toBe(409);
    expect((await api().delete(`/api/v1/payroll/fines/${cl.id}`).set(A)).body.error.code).toBe(
      'PAYROLL_FINE_NOT_FOUND',
    );
    expect((await api().get(`/api/v1/payroll/closures/${op.id}`).set(A)).body.error.code).toBe(
      'PAYROLL_CLOSURE_NOT_FOUND',
    );
  });

  it("jarima qo'shilgach keyingi GET yangi summani beradi; brandRates o'zgarsa hamma xodim yangilanadi; yashirin xodim ro'yxatda yo'q", async () => {
    const admin = await createAndLogin('ADMIN');
    const A = bearer(admin.accessToken);
    const month = todayLocal().slice(0, 7);
    const a = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    const b = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    const h = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    const br = await brand('MONAER');
    for (const u of [a, b]) {
      await order(
        u.id,
        new Date(),
        [{ brandId: br.id, brandName: 'MONAER', qty: '1', price: '1210000' }],
        '1210000',
      );
    }
    const get = async (id: string) =>
      (await api().get(`/api/v1/payroll/${id}?month=${month}`).set(A)).body as { totalUsd: string };
    expect((await get(a.id)).totalUsd).toBe('0.00');
    expect((await get(b.id)).totalUsd).toBe('0.00');
    await api().post(`/api/v1/payroll/${a.id}/fines`).set(A).send({ month, amountUsd: '2.5' });
    expect((await get(a.id)).totalUsd).toBe('-2.50');
    const fine = await prisma.payrollFine.findFirstOrThrow();
    expect((await api().delete(`/api/v1/payroll/fines/${fine.id}`).set(A)).status).toBe(204);
    expect((await get(a.id)).totalUsd).toBe('0.00');
    await api()
      .patch('/api/v1/settings')
      .set(A)
      .send({
        items: [
          {
            key: 'payroll.brandRates',
            scope: 'GLOBAL',
            value: [{ brandId: br.id, percent: '10' }],
          },
        ],
      });
    expect((await get(a.id)).totalUsd).toBe('10.00');
    expect((await get(b.id)).totalUsd).toBe('10.00');
    await setSettings({ 'staff.hiddenUserIds': [h.id] });
    const list = await api().get(`/api/v1/payroll?month=${month}`).set(A);
    expect(list.status).toBe(200);
    expect(list.body.items.map((i: { userId: string }) => i.userId).sort()).toEqual(
      [a.id, b.id].sort(),
    );
    expect(list.body.items[0]).toMatchObject({
      state: 'LIVE',
      salesShareUsd: '10.00',
      totalUsd: '10.00',
    });
    expect((await api().get('/api/v1/payroll?month=x').set(A)).status).toBe(400);
  });
});

describe('tuzatishlar: CSV, snapshot, oy chegarasi (Tuzatuvchi-5)', () => {
  it("CSV: =, +, -, @, tab bilan boshlangan ism zararsizlantiriladi (oldiga '); manfiy summa son bo'lib qoladi", async () => {
    const admin = await adminA();
    const month = todayLocal().slice(0, 7);
    const cases: Array<[string, string]> = [
      ['=HYPERLINK("http://x")', `"'=HYPERLINK(""http://x"")"`],
      ['+998', "'+998"],
      ['-Ali', "'-Ali"],
      ['@SUM(A1)', "'@SUM(A1)"],
      ['\tTab', "'\tTab"],
      ['Oddiy Ism', 'Oddiy Ism'],
    ];
    for (const [name, cell] of cases) {
      const m = await staffUser('MASTER', { validFrom: '2026-11-01', name });
      await addFine(admin, m.id, { month, amountUsd: '5.00' });
      const cl = await closeMonth(admin, m.id, month);
      const csv = await closureCsv(admin, cl.id);
      expect(csv.body.slice(1).split('\r\n')[1]).toBe(`${cell},${month},1,-5.00,-60500.00`);
    }
  });

  it("snapshot: usta va kuryerning oylik davomat jamlanmasi bor; qo'lda jarima kartasida so'mdagi qiymat (5.13.1)", async () => {
    const admin = await adminA();
    const month = todayLocal().slice(0, 7);
    const m = await staffUser('MASTER', { validFrom: '2026-11-01' });
    const c = await staffUser('COURIER', { validFrom: '2026-11-01' });
    const op = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    await activity(m.id, todayLocal(), range('09:00', '09:30'));
    for (const u of [m, c, op]) await addFine(admin, u.id, { month, amountUsd: '5.00' });
    const card = await getPayroll(SYSTEM_ACTOR, m.id, month);
    expect(card.components.manualFines).toEqual({ usd: '5.00', count: 1, uzs: '60500.00' });
    expect((await getPayroll(SYSTEM_ACTOR, c.id, month)).components.manualFines).toEqual({
      usd: '5.00',
      count: 1,
      uzs: '60500.00',
    });
    // Operator kartasi 5.12.13 dagidek (so'msiz).
    expect((await getPayroll(SYSTEM_ACTOR, op.id, month)).components.manualFines).toEqual({
      usd: '5.00',
      count: 1,
    });
    for (const u of [m, c, op]) {
      const cl = await closeMonth(admin, u.id, month);
      const row = await prisma.payrollClosure.findUniqueOrThrow({ where: { id: cl.id } });
      const snap = row.snapshot as { extra: { attendance?: Record<string, number> } };
      expect(snap.extra.attendance).toEqual(
        expect.objectContaining({
          workedDays: expect.any(Number),
          workedMinutes: expect.any(Number),
          absentDays: expect.any(Number),
          lateMinutes: expect.any(Number),
        }),
      );
    }
    const mSnap = (await prisma.payrollClosure.findFirstOrThrow({ where: { userId: m.id } }))
      .snapshot as { extra: { attendance: { workedDays: number } } };
    expect(mSnap.extra.attendance.workedDays).toBe(1);
  });

  it('oy chegarasida kech yozilgan xabar (occurredAt 30-noyabr, createdAt 1-dekabr) noyabr jarimasiga tushadi', async () => {
    const op = await staffUser('OPERATOR', { validFrom: '2026-11-01', weeklyDaysOff: [] });
    const A = await client('A', op.id);
    await prisma.message.create({
      data: {
        clientId: A.id,
        segment: 'RETAIL',
        direction: 'IN',
        type: 'TEXT',
        authorType: 'CLIENT',
        ownerIdAtReceive: op.id,
        occurredAt: at('2026-11-30', '10:00'),
        createdAt: at('2026-12-01', '00:05'),
      },
    });
    const now = at('2026-12-01', '12:00');
    const nov = await getPayroll(SYSTEM_ACTOR, op.id, '2026-11', { now });
    const dec = await getPayroll(SYSTEM_ACTOR, op.id, '2026-12', { now });
    expect(nov.components.responsePenalty!.cases).toBe(1);
    expect(dec.components.responsePenalty!.cases).toBe(0);
  });
});
