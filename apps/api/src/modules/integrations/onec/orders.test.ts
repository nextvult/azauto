import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv } from '../../../../test/conv.js';
import { adminActor, seedSales } from '../../../../test/sales.js';
import { fakeHttp, setMode, startIntegrationTestWorkers } from '../../../../test/integrations.js';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { prisma } from '../../../lib/prisma.js';
import { products } from '../../sales/sales.contract.js';
import { setProductStock } from '../../sales/stock.service.js';
import { updateSettings } from '../../settings/settings.service.js';
import { fakeResponse } from '../core/http.js';
import { createIntegration } from '../core/integrations.service.js';
import { onecOrderKey } from './orders.js';
import { onecTick, runOneCSync } from './sync.js';

/** 9-modul: 1C buyurtmalari (9.18 «buyurtmalar»). Tashqi tarmoq yo'q (soxta 1C). */

beforeAll(() => {
  startIntegrationTestWorkers();
});
beforeEach(async () => {
  await seedConv();
  await seedSales();
});
const restores: Array<() => void> = [];
afterEach(() => {
  while (restores.length) restores.pop()!();
});

async function seedOneC() {
  await createIntegration(
    {
      kind: 'ONEC',
      name: '1C',
      status: 'CONNECTED',
      config: {
        baseUrl: 'https://onec.example',
        endpoints: { products: '/products', orders: '/orders' },
      },
      secrets: { login: 'crm', password: 'p' },
    },
    SYSTEM_ACTOR,
  );
}

const enable = () =>
  updateSettings([{ key: 'onec.enabled', value: true, scope: 'GLOBAL' }], { actorId: null });

const PRODUCTS = [
  { externalId: 'p1', code: 'K-1', name: 'Kolodka old', retailPrice: '120000' },
  { externalId: 'p2', code: 'K-2', name: 'Kolodka orqa', retailPrice: '90000' },
];

async function seedClient(phone: string, segment: 'RETAIL' | 'WHOLESALE' = 'WHOLESALE') {
  return prisma.client.create({
    data: {
      name: `Mijoz ${phone}`,
      segment,
      phones: {
        create: { segment, raw: phone, e164: phone, key: phone.slice(-9), isPrimary: true },
      },
    },
  });
}

function fake1C(orders: unknown[]) {
  const f = fakeHttp((req) => {
    const u = new URL(req.url);
    if (u.pathname === '/products') return fakeResponse(200, { items: PRODUCTS, hasMore: false });
    if (u.pathname === '/orders') return fakeResponse(200, { items: orders });
    return null;
  });
  restores.push(f.restore);
  return f;
}

describe('1C buyurtmalari (9.18)', () => {
  it('yaratiladi (ONE_C, externalKey), tasdiqlangani tasdiqlanadi; takroriy sinxron — idempotent', async () => {
    await seedOneC();
    await enable();
    restores.push(setMode('live'));
    const c = await seedClient('+998901230001');
    // Tovarlar avvalgi sinxrondan bor; tasdiqlash (rezerv) uchun qoldiq kerak.
    await products.upsertFromExternal(PRODUCTS);
    const admin = await adminActor();
    const wh = await prisma.warehouse.findFirstOrThrow({ where: { isDefaultRetail: true } });
    for (const p of await prisma.product.findMany({ where: { source: 'ONE_C' } })) {
      await setProductStock(p.id, { items: [{ warehouseId: wh.id, quantity: '10' }] }, admin);
    }
    const orders: Array<Record<string, unknown>> = [
      {
        id: 'ORD-1',
        number: '1C-0001',
        phone: '+998901230001',
        confirmed: true,
        items: [
          { productExternalId: 'p1', qty: 2, priceUzs: '115000' },
          { productExternalId: 'p2', qty: 1, priceUzs: '90000' },
        ],
      },
      {
        id: 'ORD-2',
        phone: '+998901230001',
        items: [{ productExternalId: 'p1', qty: 1, priceUzs: '120000' }],
      },
      {
        id: 'ORD-3',
        phone: '+998909999999',
        items: [{ productExternalId: 'p1', qty: 1, priceUzs: '1' }],
      },
      {
        id: 'ORD-4',
        phone: '+998901230001',
        items: [{ productExternalId: 'nope', qty: 1, priceUzs: '1' }],
      },
    ];
    fake1C(orders);
    const r = await runOneCSync('PRODUCTS');
    expect(r.status).toBe('OK');
    const run = await prisma.oneCSyncRun.findUniqueOrThrow({ where: { id: r.runId } });
    expect(run.counts).toMatchObject({
      ordersCreated: 2,
      ordersConfirmed: 1,
      ordersUnmatchedClient: 1,
      ordersUnmatchedProduct: 1,
    });
    const o1 = await prisma.order.findUniqueOrThrow({
      where: { externalKey: onecOrderKey('ORD-1') },
      include: { items: true },
    });
    expect(o1).toMatchObject({ clientId: c.id, status: 'CONFIRMED' });
    expect(o1.items).toHaveLength(2);
    const o2 = await prisma.order.findUniqueOrThrow({
      where: { externalKey: onecOrderKey('ORD-2') },
    });
    expect(o2.status).toBe('NEW');

    // 2-marta: yangi buyurtma yaratilmaydi; 1C'da endi tasdiqlangan ORD-2 tasdiqlanadi.
    orders[1] = { ...orders[1]!, confirmed: true };
    const r2 = await runOneCSync('PRODUCTS');
    const run2 = await prisma.oneCSyncRun.findUniqueOrThrow({ where: { id: r2.runId } });
    expect(run2.counts).toMatchObject({ ordersExisting: 2, ordersConfirmed: 1 });
    expect(await prisma.order.count({ where: { externalKey: { startsWith: 'onec:' } } })).toBe(2);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { externalKey: onecOrderKey('ORD-2') } }))
        .status,
    ).toBe('CONFIRMED');
  });

  it("orders yo'li bo'lmasa so'rov yo'q; o'chiq bo'lsa umuman so'rov yo'q", async () => {
    await createIntegration(
      {
        kind: 'ONEC',
        name: '1C',
        status: 'CONNECTED',
        config: { baseUrl: 'https://onec.example', endpoints: { products: '/products' } },
        secrets: {},
      },
      SYSTEM_ACTOR,
    );
    restores.push(setMode('live'));
    const f = fake1C([]);
    expect(await onecTick()).toEqual({ ran: [] });
    expect(f.calls).toHaveLength(0);
    await products.upsertFromExternal(PRODUCTS);
    await enable();
    await runOneCSync('PRODUCTS');
    expect(f.calls.some((c) => c.url.includes('/orders'))).toBe(false);
    expect(await prisma.order.count()).toBe(0);
  });
});
