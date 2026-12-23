import type { Worker } from 'bullmq';
import { wholesaleBoardResponse } from '@azauto/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv } from '../../../test/conv.js';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import {
  customer,
  order,
  postOrder,
  product,
  rate,
  seedSales,
  settings,
  startSalesTestWorkers,
  stockOf,
} from '../../../test/sales.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { prisma } from '../../lib/prisma.js';
import { confirmExternal } from './orders.lifecycle.js';
import { matchListLines, parseListText } from './wholesale.service.js';

/** 4-modul: optom buyurtma, narx, nasiya, doska, ro'yxatni matndan qo'shish (4.6.2, 4.9). */

let workers: Worker[] = [];
let wh = '';
beforeAll(() => {
  workers = startSalesTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  wh = (await seedSales()).warehouseId;
  await seedConv();
});

const stage = (token: string, id: string, body: Record<string, unknown>) =>
  api().post(`/api/v1/orders/${id}/wholesale-stage`).set(bearer(token)).send(body);

describe('Optom yaratish (4.9.1)', () => {
  it("telefonsiz, qoldiqdan ko'p son bilan yaratiladi; qoldiq kamaymaydi; LIST_RECEIVED", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const p = await product({ stock: '2' });
    const clientId = await customer({ segment: 'WHOLESALE', phone: false });
    const r = await postOrder(wm.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '50' }],
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      segment: 'WHOLESALE',
      wholesaleStage: 'LIST_RECEIVED',
      status: 'NEW',
    });
    expect(r.body.payments).toHaveLength(0);
    expect((await stockOf(p.id, wh))!.quantity.toString()).toBe('2');
  });

  it("narx: narx turi bor → shu; yo'q → optom × kurs; u ham yo'q → chakana", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    await rate('12500');
    await settings({ 'wholesale.priceTypes': [{ code: 'VIP', name: 'VIP', currency: 'USD' }] });
    const typed = await product({
      retailPrice: '200000',
      wholesalePriceUsd: '10',
      prices: [{ priceTypeCode: 'VIP', amount: '8' }],
    });
    const wsale = await product({ retailPrice: '200000', wholesalePriceUsd: '10' });
    const retail = await product({ retailPrice: '200000' });
    const vip = await customer({ segment: 'WHOLESALE' });
    await prisma.clientWholesaleProfile.upsert({
      where: { clientId: vip },
      create: { clientId: vip, priceType: 'VIP' },
      update: { priceType: 'VIP' },
    });
    const r = await postOrder(wm.accessToken, {
      clientId: vip,
      items: [
        { productId: typed.id, quantity: '1' },
        { productId: wsale.id, quantity: '1' },
        { productId: retail.id, quantity: '1' },
      ],
    });
    expect(r.status).toBe(201);
    const items = r.body.items as Array<{ productId: string }>;
    const by = (id: string) => items.find((i) => i.productId === id);
    expect(by(typed.id)).toMatchObject({
      unitPriceUzs: '100000.00',
      priceSource: 'PRICE_TYPE:VIP',
      priceCurrency: 'USD',
      priceOriginal: '8.00',
    });
    expect(by(wsale.id)).toMatchObject({ unitPriceUzs: '125000.00', priceSource: 'WHOLESALE' });
    expect(by(retail.id)).toMatchObject({ unitPriceUzs: '200000.00', priceSource: 'RETAIL' });
    const s = await api().get(`/api/v1/products?clientId=${vip}`).set(bearer(wm.accessToken));
    const sp = s.body.items.find((i: { id: string }) => i.id === wsale.id);
    expect(sp.price).toMatchObject({
      unitPriceUzs: '125000.00',
      priceUsd: '10.00',
      retailPriceUzs: '200000.00',
    });
  });

  it("to'lov 300 000, summa 1 000 000 → debtUzs 700 000.00; mijoz nasiyasi — yig'indi", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const p = await product({ retailPrice: '1000000' });
    const clientId = await customer({ segment: 'WHOLESALE' });
    const r = await postOrder(wm.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
      payments: [{ method: 'CASH', amount: '300000' }],
    });
    expect(r.body.totals).toMatchObject({
      totalUzs: '1000000.00',
      acceptedUzs: '300000.00',
      debtUzs: '700000.00',
    });
    expect(r.body.payments[0].status).toBe('ACCEPTED');
    await postOrder(wm.accessToken, { clientId, items: [{ productId: p.id, quantity: '1' }] });
    const pur = await api()
      .get(`/api/v1/clients/${clientId}/purchases`)
      .set(bearer(wm.accessToken));
    expect(pur.body.summary.debtUzs).toBe('1700000.00');
    const { getClientBalance } = await import('./purchases.service.js');
    expect(await getClientBalance(clientId)).toEqual({
      balanceUzs: '1700000.00',
      source: 'ORDERS',
    });
  });

  it("optom bosqichi sozlamasi: murojaat shu bosqichga o'tadi", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const stages = await prisma.pipelineStage.findMany({
      where: { segment: 'WHOLESALE' },
      orderBy: { position: 'asc' },
    });
    const target = stages[1]!;
    await settings({ 'orders.wholesaleDealStageId': target.id }, 'WHOLESALE');
    const p = await product();
    const clientId = await customer({ segment: 'WHOLESALE', open: true });
    const r = await postOrder(wm.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    expect(r.status).toBe(201);
    const deal = await prisma.deal.findUniqueOrThrow({ where: { id: r.body.dealId } });
    expect(deal.stageId).toBe(target.id);
  });
});

describe('Optom doskasi (4.9.3)', () => {
  it("LIST_RECEIVED'dan BACK → ORDER_STAGE_EDGE; har o'tish ClientEvent'ga", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const p = await product();
    const clientId = await customer({ segment: 'WHOLESALE' });
    const r = await postOrder(wm.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const back = await stage(wm.accessToken, r.body.id, {
      direction: 'BACK',
      version: r.body.version,
    });
    expect(back.status).toBe(409);
    expect(back.body.error.code).toBe('ORDER_STAGE_EDGE');
    const f = await stage(wm.accessToken, r.body.id, {
      direction: 'FORWARD',
      version: r.body.version,
    });
    expect(f.status).toBe(200);
    expect(f.body.order.wholesaleStage).toBe('PICKING');
    const ev = await prisma.clientEvent.findMany({
      where: { clientId, type: 'order.stage_changed' },
    });
    expect(ev).toHaveLength(1);
    expect(ev[0]!.data).toMatchObject({ from: 'LIST_RECEIVED', to: 'PICKING' });
  });

  it("PAID: qoldiq bilan confirmUnpaid'siz → 409; tasdiq bilan SETTLEMENT, debt 0, DELIVERED; orqaga — VOIDED, NEW", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const owner = await createUser({ role: 'WHOLESALE_MANAGER' });
    const p = await product({ retailPrice: '1000000' });
    const clientId = await customer({ segment: 'WHOLESALE', ownerId: owner.id, open: true });
    const r = await postOrder(wm.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
      payments: [{ method: 'CASH', amount: '300000' }],
    });
    let v = r.body.version;
    for (let i = 0; i < 3; i++)
      v = (await stage(wm.accessToken, r.body.id, { direction: 'FORWARD', version: v })).body.order
        .version;
    const need = await stage(wm.accessToken, r.body.id, { direction: 'FORWARD', version: v });
    expect(need.status).toBe(409);
    expect(need.body.error).toMatchObject({
      code: 'ORDER_UNPAID_CONFIRM_REQUIRED',
      details: { debtUzs: '700000.00' },
    });
    const paid = await stage(wm.accessToken, r.body.id, {
      direction: 'FORWARD',
      version: v,
      confirmUnpaid: true,
    });
    expect(paid.status).toBe(200);
    expect(paid.body.order).toMatchObject({ status: 'DELIVERED', wholesaleStage: 'PAID' });
    expect(paid.body.order.totals.debtUzs).toBe('0.00');
    const settle = paid.body.order.payments.find(
      (x: { source: string }) => x.source === 'SETTLEMENT',
    );
    expect(settle).toMatchObject({
      method: 'SETTLEMENT',
      amountUzs: '700000.00',
      status: 'ACCEPTED',
    });
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: r.body.dealId } })).status).toBe(
      'WON',
    );
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: clientId } })).purchasesCount,
    ).toBe(1);
    expect(await prisma.task.count({ where: { clientId, autoKind: 'PURCHASE_REMINDER' } })).toBe(1);
    const fwd = await stage(wm.accessToken, r.body.id, {
      direction: 'FORWARD',
      version: paid.body.order.version,
    });
    expect(fwd.body.error.code).toBe('ORDER_STAGE_EDGE');
    const back = await stage(wm.accessToken, r.body.id, {
      direction: 'BACK',
      version: paid.body.order.version,
    });
    expect(back.status).toBe(200);
    expect(back.body.order).toMatchObject({ status: 'NEW', wholesaleStage: 'SHIPPED' });
    expect(back.body.order.totals.debtUzs).toBe('700000.00');
    expect((await order(r.body.id)).payments.find((x) => x.source === 'SETTLEMENT')!.status).toBe(
      'VOIDED',
    );
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: clientId } })).purchasesCount,
    ).toBe(0);
    expect(await prisma.task.count({ where: { clientId, autoKind: 'PURCHASE_REMINDER' } })).toBe(1);
  });

  it("READY + notify → 2-modul servisi orqali xabar; kanal yo'q bo'lsa holat baribir o'zgaradi, sent: false", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const p = await product();
    const toReady = async (clientId: string) => {
      const r = await postOrder(wm.accessToken, {
        clientId,
        items: [{ productId: p.id, quantity: '1' }],
      });
      const v = (
        await stage(wm.accessToken, r.body.id, { direction: 'FORWARD', version: r.body.version })
      ).body.order.version;
      return {
        r,
        ready: await stage(wm.accessToken, r.body.id, {
          direction: 'FORWARD',
          version: v,
          notify: true,
        }),
      };
    };
    const withPhone = await customer({ segment: 'WHOLESALE', ownerId: wm.user.id });
    const a = await toReady(withPhone);
    const msg = await api()
      .get(`/api/v1/orders/${a.r.body.id}/ready-message`)
      .set(bearer(wm.accessToken));
    expect(msg.body.text).toContain(`Z${a.r.body.number}`);
    expect(msg.body.text).toContain('100 000');
    expect(a.ready.status).toBe(200);
    expect(a.ready.body.order.wholesaleStage).toBe('READY');
    expect(a.ready.body.notification.sent).toBe(true);
    const sent = await prisma.message.findFirst({
      where: { clientId: withPhone, direction: 'OUT' },
    });
    expect(sent?.text).toBe(msg.body.text);
    const noChannel = await customer({ segment: 'WHOLESALE', ownerId: wm.user.id, phone: false });
    const b = await toReady(noChannel);
    expect(b.ready.status).toBe(200);
    expect(b.ready.body.order.wholesaleStage).toBe('READY');
    expect(b.ready.body.notification.sent).toBe(false);
    expect(b.ready.body.notification.reason).toBeTruthy();
  });

  it("doska: bosqichlar bo'yicha sanoq va summa, PAID faqat includePaid bilan; ustun sahifalash", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const p = await product({ retailPrice: '100000' });
    const clientId = await customer({ segment: 'WHOLESALE', name: "Do'kon egasi" });
    await prisma.clientWholesaleProfile.upsert({
      where: { clientId },
      create: { clientId, shopName: 'Avto Market' },
      update: { shopName: 'Avto Market' },
    });
    for (let i = 0; i < 3; i++)
      await postOrder(wm.accessToken, {
        clientId,
        items: [{ productId: p.id, quantity: String(i + 1) }],
      });
    const b = await api().get('/api/v1/orders/wholesale/board').set(bearer(wm.accessToken));
    expect(b.status).toBe(200);
    const col = b.body.columns.find((c: { stage: string }) => c.stage === 'LIST_RECEIVED');
    expect(col).toMatchObject({ count: 3, sumUzs: '600000.00' });
    expect(col.items[0]).toMatchObject({ shopName: 'Avto Market', debtUzs: '300000.00' });
    expect(wholesaleBoardResponse.parse(b.body).columns[0]!.items[0]?.version).toBeTypeOf('number');
    const q = await api()
      .get(`/api/v1/orders/wholesale/board?q=${encodeURIComponent('avto market')}`)
      .set(bearer(wm.accessToken));
    expect(q.body.columns[0].count).toBe(3);
    const c1 = await api()
      .get('/api/v1/orders/wholesale/board/LIST_RECEIVED?limit=2')
      .set(bearer(wm.accessToken));
    expect(c1.body.items).toHaveLength(2);
    const c2 = await api()
      .get(`/api/v1/orders/wholesale/board/LIST_RECEIVED?limit=2&cursor=${c1.body.nextCursor}`)
      .set(bearer(wm.accessToken));
    expect(c2.body.items).toHaveLength(1);
    const op = await createAndLogin('OPERATOR');
    const no = await api().get('/api/v1/orders/wholesale/board').set(bearer(op.accessToken));
    expect(no.status).toBe(409);
  });
});

describe("Nasiyaga to'lov (4.9.4)", () => {
  it("qarzdan ko'p → 400; to'g'risi ACCEPTED; bekor qilish VOIDED", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const a = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '500000' });
    const clientId = await customer({ segment: 'WHOLESALE' });
    const r = await postOrder(wm.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const over = await api()
      .post(`/api/v1/orders/${r.body.id}/payments`)
      .set(bearer(wm.accessToken))
      .send({ method: 'CASH', amount: '500001', version: r.body.version });
    expect(over.status).toBe(400);
    expect(over.body.error.code).toBe('ORDER_PAYMENT_EXCEEDS_TOTAL');
    const ok = await api()
      .post(`/api/v1/orders/${r.body.id}/payments`)
      .set(bearer(wm.accessToken))
      .send({ method: 'CARD', amount: '200000', version: r.body.version });
    expect(ok.status).toBe(201);
    expect(ok.body.totals.debtUzs).toBe('300000.00');
    expect(
      await prisma.clientEvent.count({ where: { clientId, type: 'order.payment_added' } }),
    ).toBe(1);
    const pay = ok.body.payments[0];
    const v = await api()
      .post(`/api/v1/orders/${r.body.id}/payments/${pay.id}/void`)
      .set(bearer(a.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({});
    expect(v.status).toBe(200);
    expect(v.body.totals.debtUzs).toBe('500000.00');
    const deny = await api()
      .post(`/api/v1/orders/${r.body.id}/payments/${pay.id}/void`)
      .set(bearer(wm.accessToken))
      .send({});
    expect(deny.status).toBe(403);
  });
});

describe("Ro'yxatni matndan qo'shish (4.9.2)", () => {
  it('«M1203 10\\nD1660 x4\\nXYZ 2» → 2 ta FOUND, 1 ta NOT_FOUND', async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const m = await product({ code: 'M-1203' });
    const d = await product({ code: 'K55', catalogNumber: 'D1660' });
    const clientId = await customer({ segment: 'WHOLESALE' });
    const r = await api()
      .post('/api/v1/orders/wholesale/parse-list')
      .set(bearer(wm.accessToken))
      .send({ clientId, text: 'M1203 10\nD1660 x4\nXYZ 2' });
    expect(r.status).toBe(200);
    expect(
      r.body.lines.map((l: { status: string; quantity: string }) => [l.status, l.quantity]),
    ).toEqual([
      ['FOUND', '10'],
      ['FOUND', '4'],
      ['NOT_FOUND', '2'],
    ]);
    expect(r.body.lines[0].product.id).toBe(m.id);
    expect(r.body.lines[1].product.id).toBe(d.id);
    await product({ code: 'M1203-B', catalogNumber: 'M1203' });
    const amb = await api()
      .post('/api/v1/orders/wholesale/parse-list')
      .set(bearer(wm.accessToken))
      .send({ clientId, text: 'M1203 1' });
    expect(amb.body.lines[0].status).toBe('AMBIGUOUS');
    expect(amb.body.lines[0].candidates).toHaveLength(2);
  });
});

describe("Ro'yxat matni: kod va son ajratish (4.9.2)", () => {
  const parsed = (t: string) => parseListText(t).map((l) => [l.query, l.quantity]);

  it("tire faqat oldida bo'shliq bo'lsa ajratuvchi: «D-1660» — kod, son 1", () => {
    expect(parsed('D-1660')).toEqual([['D-1660', '1']]);
    expect(parsed('D-1660 - 5')).toEqual([['D-1660', '5']]);
    expect(parsed('D-1660 – 5 ta')).toEqual([['D-1660', '5']]);
    expect(parsed('D-1660 x3')).toEqual([['D-1660', '3']]);
    expect(parsed('AX-12 2 ta')).toEqual([['AX-12', '2']]);
    expect(parsed('AX-12')).toEqual([['AX-12', '1']]);
  });

  it("mavjud shakllar buzilmaydi: bo'shliq, x, *, ta/dona, kasr", () => {
    expect(
      parsed('M1203 10\nD1660 x4\nD1660x2\nK55*5\nM1203 - 2 ta\nB7 3 dona\nC9 1,5\nXYZ'),
    ).toEqual([
      ['M1203', '10'],
      ['D1660', '4'],
      ['D1660', '2'],
      ['K55', '5'],
      ['M1203', '2'],
      ['B7', '3'],
      ['C9', '1.5'],
      ['XYZ', '1'],
    ]);
  });

  it("«D-1660» kodli tovar parse-list'da FOUND, son 1", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const d = await product({ code: 'D-1660' });
    const clientId = await customer({ segment: 'WHOLESALE' });
    const r = await api()
      .post('/api/v1/orders/wholesale/parse-list')
      .set(bearer(wm.accessToken))
      .send({ clientId, text: 'D-1660\nD-1660 - 5' });
    expect(r.status).toBe(200);
    expect(
      r.body.lines.map((l: { status: string; quantity: string; product?: { id: string } }) => [
        l.status,
        l.quantity,
        l.product?.id,
      ]),
    ).toEqual([
      ['FOUND', '1', d.id],
      ['FOUND', '5', d.id],
    ]);
  });
});

describe('Segment ajratilishi: mijoz narxi (0.4, 4.6)', () => {
  it("optom menejer dona mijoz ID'si bilan parse-list → 404 CLIENT_NOT_FOUND", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    await product({ code: 'Q1' });
    const retail = await customer();
    const r = await api()
      .post('/api/v1/orders/wholesale/parse-list')
      .set(bearer(wm.accessToken))
      .send({ clientId: retail, text: 'Q1 2' });
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('CLIENT_NOT_FOUND');
    await expect(
      matchListLines([{ raw: 'Q1', query: 'Q1', quantity: '1' }], retail, { segment: 'WHOLESALE' }),
    ).rejects.toMatchObject({ code: 'CLIENT_NOT_FOUND' });
    // 9-modul (segmentsiz tizim chaqiruvi) uchun avvalgidek ishlaydi.
    const ok = await matchListLines([{ raw: 'Q1', query: 'Q1', quantity: '1' }], retail);
    expect(ok.lines[0]!.status).toBe('FOUND');
  });

  it("dona operatori optom mijoz ID'si bilan optom narxini olmaydi: qidiruv, kartochka, chatga matn → 404", async () => {
    const op = await createAndLogin('OPERATOR');
    await rate('12500');
    const p = await product({ retailPrice: '200000', wholesalePriceUsd: '10', stock: '1' });
    const ws = await customer({ segment: 'WHOLESALE' });
    for (const url of [
      `/api/v1/products?clientId=${ws}`,
      `/api/v1/products/${p.id}?clientId=${ws}`,
      `/api/v1/products/${p.id}/chat-text?clientId=${ws}`,
    ]) {
      const r = await api().get(url).set(bearer(op.accessToken));
      expect(r.status, url).toBe(404);
      expect(r.body.error.code).toBe('CLIENT_NOT_FOUND');
    }
    const own = await customer();
    const r = await api()
      .get(`/api/v1/products/${p.id}/chat-text?clientId=${own}`)
      .set(bearer(op.accessToken));
    expect(r.status).toBe(200);
    expect(r.body.text).toContain('200 000');
  });
});

describe("Nasiya to'lovini bekor qilish: holat va segment (4.8.3, 4.9.4)", () => {
  const voidPay = (token: string, orderId: string, paymentId: string, seg?: string) =>
    api()
      .post(`/api/v1/orders/${orderId}/payments/${paymentId}/void`)
      .set(bearer(token))
      .set(seg ? { 'X-Segment': seg } : {})
      .send({});

  it("bekor qilingan optom buyurtma → 409 ORDER_INVALID_STATUS; to'lov ACCEPTED qoladi", async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '500000' });
    const clientId = await customer({ segment: 'WHOLESALE' });
    const r = await postOrder(
      a.accessToken,
      {
        clientId,
        items: [{ productId: p.id, quantity: '1' }],
        payments: [{ method: 'CASH', amount: '100000' }],
      },
      { segment: 'WHOLESALE' },
    );
    expect(r.status).toBe(201);
    const c = await api()
      .post(`/api/v1/orders/${r.body.id}/cancel`)
      .set(bearer(a.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ reason: 'xato', version: r.body.version });
    expect(c.status).toBe(200);
    const v = await voidPay(a.accessToken, r.body.id, r.body.payments[0].id, 'WHOLESALE');
    expect(v.status).toBe(409);
    expect(v.body.error.code).toBe('ORDER_INVALID_STATUS');
    expect((await order(r.body.id)).payments[0]!.status).toBe('ACCEPTED');
  });

  it("«To'landi» bosqichida → 409 (qarz qayta ochilmaydi); orqaga qaytgach bekor qilish mumkin", async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '500000' });
    const clientId = await customer({ segment: 'WHOLESALE' });
    const r = await postOrder(
      a.accessToken,
      {
        clientId,
        items: [{ productId: p.id, quantity: '1' }],
        payments: [{ method: 'CASH', amount: '200000' }],
      },
      { segment: 'WHOLESALE' },
    );
    const payId = r.body.payments[0].id as string;
    const mv = (body: Record<string, unknown>) =>
      api()
        .post(`/api/v1/orders/${r.body.id}/wholesale-stage`)
        .set(bearer(a.accessToken))
        .set('X-Segment', 'WHOLESALE')
        .send(body);
    let v = r.body.version as number;
    for (let i = 0; i < 4; i++)
      v = (await mv({ direction: 'FORWARD', version: v, confirmUnpaid: true })).body.order.version;
    expect((await order(r.body.id)).wholesaleStage).toBe('PAID');
    const deny = await voidPay(a.accessToken, r.body.id, payId, 'WHOLESALE');
    expect(deny.status).toBe(409);
    expect(deny.body.error.code).toBe('ORDER_INVALID_STATUS');
    const back = await mv({ direction: 'BACK', version: v });
    expect(back.status).toBe(200);
    const ok = await voidPay(a.accessToken, r.body.id, payId, 'WHOLESALE');
    expect(ok.status).toBe(200);
    expect(ok.body.totals.debtUzs).toBe('500000.00');
  });

  it("berilgan dona buyurtmaning qabul qilingan to'lovi → 409 ORDER_WRONG_SEGMENT, chegirma o'zgarmaydi", async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '300000', stock: '1' });
    const clientId = await customer();
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
      payments: [{ method: 'CASH', amount: '250000' }],
    });
    const d = await api()
      .post(`/api/v1/orders/${r.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r.body.version });
    expect(d.status).toBe(200);
    expect(d.body.totals.discountUzs).toBe('50000.00');
    const v = await voidPay(a.accessToken, r.body.id, d.body.payments[0].id);
    expect(v.status).toBe(409);
    expect(v.body.error.code).toBe('ORDER_WRONG_SEGMENT');
    const o = await order(r.body.id);
    expect(o.payments[0]!.status).toBe('ACCEPTED');
    expect(o.acceptedUzs.toString()).toBe('250000');
  });
});

describe("Tashqi tasdiqlangan optom buyurtma «To'landi»ga (4.8.4, 4.9.3)", () => {
  it("PAID'da bron bo'shatiladi, qoldiq kamaymaydi; orqaga — NEW, bron yo'q; qayta PAID manfiy bron bermaydi", async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '100000', stock: '10' });
    const clientId = await customer({ segment: 'WHOLESALE' });
    const r = await postOrder(
      a.accessToken,
      { clientId, items: [{ productId: p.id, quantity: '3' }] },
      { segment: 'WHOLESALE' },
    );
    await confirmExternal(r.body.id, SYSTEM_ACTOR);
    expect((await stockOf(p.id, wh))!.reserved.toString()).toBe('3');
    const mv = (body: Record<string, unknown>) =>
      api()
        .post(`/api/v1/orders/${r.body.id}/wholesale-stage`)
        .set(bearer(a.accessToken))
        .set('X-Segment', 'WHOLESALE')
        .send(body);
    let v = (await order(r.body.id)).version;
    for (let i = 0; i < 4; i++) {
      const s = await mv({ direction: 'FORWARD', version: v, confirmUnpaid: true });
      expect(s.status).toBe(200);
      v = s.body.order.version;
    }
    const paidState = await order(r.body.id);
    expect(paidState).toMatchObject({ status: 'DELIVERED', wholesaleStage: 'PAID' });
    let st = await stockOf(p.id, wh);
    expect([st!.quantity.toString(), st!.reserved.toString()]).toEqual(['10', '0']);
    let prod = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
    expect([prod.stockTotal.toString(), prod.reservedTotal.toString()]).toEqual(['10', '0']);
    expect(
      await prisma.stockMovement.count({ where: { orderId: r.body.id, type: 'RELEASE' } }),
    ).toBe(1);
    const back = await mv({ direction: 'BACK', version: v });
    expect(back.status).toBe(200);
    expect(back.body.order).toMatchObject({ status: 'NEW', wholesaleStage: 'SHIPPED' });
    const again = await mv({
      direction: 'FORWARD',
      version: back.body.order.version,
      confirmUnpaid: true,
    });
    expect(again.status).toBe(200);
    st = await stockOf(p.id, wh);
    expect([st!.quantity.toString(), st!.reserved.toString()]).toEqual(['10', '0']);
    prod = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
    expect([prod.stockTotal.toString(), prod.reservedTotal.toString()]).toEqual(['10', '0']);
    expect(
      await prisma.stockMovement.count({ where: { orderId: r.body.id, type: 'RELEASE' } }),
    ).toBe(1);
  });
});
