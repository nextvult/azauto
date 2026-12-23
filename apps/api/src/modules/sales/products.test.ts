import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import {
  adminActor,
  customer,
  product,
  seedSales,
  settings,
  startSalesTestWorkers,
  stockOf,
} from '../../../test/sales.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { getDataEntity } from '../../lib/registries.js';
import { getCurrentRate, setRate } from './fx.service.js';
import { importProductRow } from './products.import.js';
import { removeMissingExternal, upsertFromExternal } from './products.service.js';
import { confirmExternal } from './orders.lifecycle.js';

/** 4-modul: tovar bazasi, qidiruv, CSV, 1C, qoldiq, kurs (4.4, 4.5, 4.24). */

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
});

describe('Tovar va qidiruv (4.5.5, 4.5.6)', () => {
  it('operator costPrice maydonini umuman olmaydi; admin oladi', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    const p = await product({ costPrice: '70000', stock: '2' });
    const l1 = await api().get('/api/v1/products').set(bearer(op.accessToken));
    expect(l1.status).toBe(200);
    expect('costPrice' in l1.body.items[0]).toBe(false);
    const g1 = await api().get(`/api/v1/products/${p.id}`).set(bearer(op.accessToken));
    expect('costPrice' in g1.body).toBe(false);
    expect('costCurrency' in g1.body).toBe(false);
    const l2 = await api().get('/api/v1/products').set(bearer(a.accessToken));
    expect(l2.body.items[0].costPrice).toBe('70000.00');
  });

  it('yashirin tovar qidiruvda chiqmaydi', async () => {
    const op = await createAndLogin('OPERATOR');
    await product({ name: "Ko'rinadi", stock: '1' });
    const hidden = await product({ name: 'Yashirin', isHidden: true });
    const l = await api().get('/api/v1/products').set(bearer(op.accessToken));
    expect(l.body.items.map((x: { id: string }) => x.id)).not.toContain(hidden.id);
    const g = await api().get(`/api/v1/products/${hidden.id}`).set(bearer(op.accessToken));
    expect(g.status).toBe(404);
  });

  it('«d 1660», «D-1660», «d1660.» D1660 kodli tovarni topadi; «кобальт» — Cobalt', async () => {
    const op = await createAndLogin('OPERATOR');
    const d = await product({ code: 'D1660', name: 'Kolodka old' });
    const c = await product({ code: 'X1', name: 'Kolodka', fits: ['Chevrolet Cobalt'] });
    await product({ code: 'Y2', name: 'Moy filtri' });
    for (const q of ['d 1660', 'D-1660', 'd1660.']) {
      const r = await api()
        .get(`/api/v1/products?q=${encodeURIComponent(q)}`)
        .set(bearer(op.accessToken));
      expect(r.body.items.map((x: { id: string }) => x.id)).toEqual([d.id]);
    }
    const k = await api()
      .get(`/api/v1/products?q=${encodeURIComponent('кобальт')}`)
      .set(bearer(op.accessToken));
    expect(k.body.items.map((x: { id: string }) => x.id)).toEqual([c.id]);
    const multi = await api()
      .get(`/api/v1/products?q=${encodeURIComponent('kolodka old')}`)
      .set(bearer(op.accessToken));
    expect(multi.body.items.map((x: { id: string }) => x.id)).toEqual([d.id]);
    const short = await api().get('/api/v1/products?q=d').set(bearer(op.accessToken));
    expect(short.status).toBe(400);
  });

  it("clientVehicleId: mos tovarlar boshida fits: true; q bilan fitVehicleModelId e'tiborsiz", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await product({ name: 'A tovar', stock: '1' });
    const b = await product({ name: 'B tovar', fits: ['Chevrolet Malibu'] });
    const clientId = await customer({ vehicle: 'Chevrolet Malibu' });
    const v = await prisma.clientVehicle.findFirstOrThrow({ where: { clientId } });
    const r = await api()
      .get(`/api/v1/products?clientVehicleId=${v.id}`)
      .set(bearer(op.accessToken));
    expect(r.body.items[0]).toMatchObject({ id: b.id, fits: true });
    expect(r.body.items[1]).toMatchObject({ id: a.id, fits: false });
    const vm = await prisma.productFit.findFirstOrThrow({ where: { productId: b.id } });
    const f = await api()
      .get(`/api/v1/products?fitVehicleModelId=${vm.vehicleModelId}`)
      .set(bearer(op.accessToken));
    expect(f.body.items.map((x: { id: string }) => x.id)).toEqual([b.id]);
    const fq = await api()
      .get(`/api/v1/products?q=tovar&fitVehicleModelId=${vm.vehicleModelId}`)
      .set(bearer(op.accessToken));
    expect(fq.body.items).toHaveLength(2);
  });

  it('kursor bilan sahifalash, facets va vehicle-tree', async () => {
    const op = await createAndLogin('OPERATOR');
    for (let i = 0; i < 5; i++)
      await product({
        name: `N${i}`,
        brandName: i % 2 ? 'TRW' : 'Brembo',
        quality: 'OEM',
        fits: ['Chevrolet Nexia'],
      });
    const p1 = await api().get('/api/v1/products?limit=3').set(bearer(op.accessToken));
    expect(p1.body.items).toHaveLength(3);
    const p2 = await api()
      .get(`/api/v1/products?limit=3&cursor=${p1.body.nextCursor}`)
      .set(bearer(op.accessToken));
    expect(p2.body.items).toHaveLength(2);
    expect(p2.body.nextCursor).toBeNull();
    const f = await api().get('/api/v1/products/facets').set(bearer(op.accessToken));
    expect(f.body.brands.map((b: { name: string; count: number }) => [b.name, b.count])).toEqual([
      ['BREMBO', 3],
      ['TRW', 2],
    ]);
    expect(f.body.qualities).toEqual([{ quality: 'OEM', count: 5 }]);
    const t = await api().get('/api/v1/products/vehicle-tree').set(bearer(op.accessToken));
    expect(t.body[0].models[0]).toMatchObject({ productCount: 5 });
    expect(await redis.get('sales:vehicle-tree')).not.toBeNull();
  });

  it('chat-text mijoz tilida, mijozga tegishli narx bilan', async () => {
    const op = await createAndLogin('OPERATOR');
    const p = await product({
      name: 'Kolodka',
      brandName: 'TRW',
      retailPrice: '150000',
      retailSalePrice: '120000',
    });
    const clientId = await customer();
    await prisma.client.update({ where: { id: clientId }, data: { locale: 'ru' } });
    const r = await api()
      .get(`/api/v1/products/${p.id}/chat-text?clientId=${clientId}`)
      .set(bearer(op.accessToken));
    expect(r.body.text).toBe('TRW Kolodka — 120 000 сум');
  });
});

describe('Tovarni boshqarish (4.5.3)', () => {
  it("yaratish, tahrirlash (version), o'chirish; kod band → 409", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await api()
      .post('/api/v1/products')
      .set(bearer(a.accessToken))
      .send({ code: 'K1', name: 'Kolodka', brandName: ' trw ', retailPrice: '100000' });
    expect(c.status).toBe(201);
    expect(c.body.brand.name).toBe('TRW');
    expect(c.body.source).toBe('MANUAL');
    const dup = await api()
      .post('/api/v1/products')
      .set(bearer(a.accessToken))
      .send({ code: 'K1', name: 'X' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('PRODUCT_CODE_TAKEN');
    const u = await api()
      .patch(`/api/v1/products/${c.body.id}`)
      .set(bearer(a.accessToken))
      .send({ costPrice: '60000', version: c.body.version });
    expect(u.status).toBe(200);
    expect(u.body.costPrice).toBe('60000.00');
    const stale = await api()
      .patch(`/api/v1/products/${c.body.id}`)
      .set(bearer(a.accessToken))
      .send({ name: 'Y', version: c.body.version });
    expect(stale.status).toBe(409);
    const audit = await prisma.auditLog.findMany({
      where: { entityId: c.body.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit.map((x) => x.action)).toEqual(['product.create', 'product.update']);
    const d = await api().delete(`/api/v1/products/${c.body.id}`).set(bearer(a.accessToken));
    expect(d.status).toBe(204);
    const again = await api()
      .post('/api/v1/products')
      .set(bearer(a.accessToken))
      .send({ code: 'K1', name: 'Yangi' });
    expect(again.status).toBe(201);
  });

  it("qoldiqni reserved'dan kam qilish → 409 STOCK_BELOW_RESERVED; ADJUSTMENT jurnali", async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ stock: '5' });
    const clientId = await customer();
    const { createOrder } = await import('./orders.service.js');
    const { actorFor } = await import('../../../test/actor.js');
    const o = await createOrder(
      actorFor(a.user, 'RETAIL'),
      { clientId, items: [{ productId: p.id, quantity: '3' }] },
      crypto.randomUUID(),
    );
    await confirmExternal(o.order.id, { type: 'SYSTEM' });
    const r = await api()
      .put(`/api/v1/products/${p.id}/stock`)
      .set(bearer(a.accessToken))
      .send({ items: [{ warehouseId: wh, quantity: '2' }] });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('STOCK_BELOW_RESERVED');
    const ok = await api()
      .put(`/api/v1/products/${p.id}/stock`)
      .set(bearer(a.accessToken))
      .send({ items: [{ warehouseId: wh, quantity: '3' }], note: 'sanoq' });
    expect(ok.status).toBe(200);
    expect(ok.body.items).toEqual([{ warehouseId: wh, quantity: '3', reserved: '3' }]);
    const mv = await prisma.stockMovement.findMany({
      where: { productId: p.id, type: 'ADJUSTMENT' },
    });
    expect(mv).toHaveLength(2);
  });

  it("omborlar: qoldig'i bor omborni o'chirish → WAREHOUSE_NOT_EMPTY; standart shart", async () => {
    const a = await createAndLogin('ADMIN');
    const main = await prisma.warehouse.findFirstOrThrow();
    await product({ stock: '1' });
    const noDef = await api()
      .put('/api/v1/warehouses')
      .set(bearer(a.accessToken))
      .send({
        items: [{ id: main.id, code: 'MAIN', name: 'Asosiy', isDefaultRetail: true }],
      });
    expect(noDef.body.error.code).toBe('WAREHOUSE_DEFAULT_REQUIRED');
    const busy = await api()
      .put('/api/v1/warehouses')
      .set(bearer(a.accessToken))
      .send({
        items: [
          { id: main.id, code: 'MAIN', name: 'Asosiy', isActive: false },
          { code: 'B', name: 'B', isDefaultRetail: true, isDefaultWholesale: true },
        ],
      });
    expect(busy.body.error.code).toBe('WAREHOUSE_NOT_EMPTY');
    const ok = await api()
      .put('/api/v1/warehouses')
      .set(bearer(a.accessToken))
      .send({
        items: [
          { id: main.id, code: 'MAIN', name: 'Asosiy', isDefaultRetail: true },
          { code: 'B', name: 'B', isDefaultWholesale: true },
        ],
      });
    expect(ok.status).toBe(200);
    expect(ok.body.items).toHaveLength(2);
  });

  it('brendlar va tovar turlari', async () => {
    const a = await createAndLogin('ADMIN');
    const b = await api()
      .post('/api/v1/brands')
      .set(bearer(a.accessToken))
      .send({ name: 'brembo' });
    expect(b.body.name).toBe('BREMBO');
    const dup = await api()
      .post('/api/v1/brands')
      .set(bearer(a.accessToken))
      .send({ name: 'Brembo ' });
    expect(dup.body.error.code).toBe('BRAND_NAME_TAKEN');
    const c = await api()
      .put('/api/v1/product-categories')
      .set(bearer(a.accessToken))
      .send({ items: [{ name: 'Svecha' }, { name: 'Kolodka' }] });
    expect(c.body.items.map((x: { name: string }) => x.name)).toEqual(['Svecha', 'Kolodka']);
    const dupC = await api()
      .put('/api/v1/product-categories')
      .set(bearer(a.accessToken))
      .send({ items: [{ name: 'A' }, { name: 'a' }] });
    expect(dupC.body.error.code).toBe('CATEGORY_NAME_TAKEN');
  });
});

describe('CSV import (4.5.4)', () => {
  it('3 qatordan 1 tasi xato → 2 tasi yoziladi; xato qator raqami va kodi bilan; dryRun hech narsa yozmaydi', async () => {
    const admin = await adminActor();
    await settings({ 'wholesale.priceTypes': [{ code: 'VIP', name: 'VIP', currency: 'USD' }] });
    const handler = getDataEntity('PRODUCTS')!;
    expect(handler.importPermission).toBe('products.manage');
    const rows: Array<Record<string, string>> = [
      {
        code: 'A1',
        name: 'Birinchi',
        retailPrice: '120000,50',
        brand: 'trw',
        'stock:MAIN': '4',
        'price:VIP': '9.5',
        fits: 'Chevrolet Cobalt; Chevrolet Nexia',
      },
      { code: 'A2', name: 'Ikkinchi', 'price:NOPE': '1' },
      { code: 'A3', name: 'Uchinchi', hidden: '1' },
    ];
    const run = async (dryRun: boolean) => {
      const report: Array<{ row: number; field: string; code: string }> = [];
      let ok = 0;
      for (const [i, row] of rows.entries()) {
        try {
          await handler.importRow(row, { segment: 'RETAIL', actor: admin, opts: {}, dryRun });
          ok += 1;
        } catch (err) {
          const e = err as { code: string; field: string };
          report.push({ row: i + 2, field: e.field, code: e.code });
        }
      }
      return { ok, report };
    };
    const dry = await run(true);
    expect(dry.ok).toBe(2);
    expect(await prisma.product.count()).toBe(0);
    const real = await run(false);
    expect(real.ok).toBe(2);
    expect(real.report).toEqual([{ row: 3, field: 'price:NOPE', code: 'PRICE_TYPE_UNKNOWN' }]);
    const a1 = await prisma.product.findFirstOrThrow({
      where: { code: 'A1' },
      include: { prices: true, fits: true, brand: true },
    });
    expect(a1.source).toBe('CSV');
    expect(a1.retailPrice!.toString()).toBe('120000.5');
    expect(a1.brand!.name).toBe('TRW');
    expect(a1.prices[0]).toMatchObject({ priceTypeCode: 'VIP', currency: 'USD' });
    expect(a1.fits).toHaveLength(2);
    expect((await stockOf(a1.id, wh))!.quantity.toString()).toBe('4');
    expect((await prisma.product.findFirstOrThrow({ where: { code: 'A3' } })).isHidden).toBe(true);
    // Bor tovar yangilanadi, bo'sh katak o'zgartirmaydi.
    expect(
      await importProductRow(
        { code: 'A1', name: '', retailPrice: '' },
        { actor: admin, dryRun: false },
      ),
    ).toBe('UPDATED');
    expect(
      (await prisma.product.findFirstOrThrow({ where: { code: 'A1' } })).retailPrice!.toString(),
    ).toBe('120000.5');
    // `onExisting = SKIP` (7.9.4): bor tovarga tegilmaydi, yangisi yaratiladi.
    expect(
      await importProductRow(
        { code: 'A1', retailPrice: '1' },
        { actor: admin, dryRun: false, opts: { onExisting: 'SKIP' } },
      ),
    ).toBe('SKIPPED');
    expect(
      (await prisma.product.findFirstOrThrow({ where: { code: 'A1' } })).retailPrice!.toString(),
    ).toBe('120000.5');
    expect(
      await importProductRow(
        { code: 'NEW-SKIP', name: 'Yangi' },
        { actor: admin, dryRun: true, opts: { onExisting: 'SKIP' } },
      ),
    ).toBe('CREATED');
    await expect(
      importProductRow(
        { code: 'Z', name: 'X', 'stock:NOPE': '1' },
        { actor: admin, dryRun: false },
      ),
    ).rejects.toMatchObject({ code: 'WAREHOUSE_UNKNOWN' });
  });
});

describe('1C sinxroni (4.17.6)', () => {
  it("MANUAL tovarni o'chirmaydi; reserved qiymatini o'zgartirmaydi", async () => {
    const a = await createAndLogin('ADMIN');
    const manual = await product({ code: 'M1', stock: '5' });
    const r = await upsertFromExternal([
      {
        externalId: 'e1',
        code: 'C1',
        name: '1C tovar',
        retailPrice: '100000',
        stocks: [{ warehouseCode: 'MAIN', quantity: '10' }],
      },
      { externalId: 'e2', code: 'C2', name: '1C tovar 2', retailPrice: '50000' },
    ]);
    expect(r).toMatchObject({ created: 2, updated: 0 });
    const c1 = await prisma.product.findFirstOrThrow({ where: { code: 'C1' } });
    const clientId = await customer();
    const { createOrder } = await import('./orders.service.js');
    const { actorFor } = await import('../../../test/actor.js');
    const o = await createOrder(
      actorFor(a.user, 'RETAIL'),
      { clientId, items: [{ productId: c1.id, quantity: '4' }] },
      crypto.randomUUID(),
    );
    await confirmExternal(o.order.id, { type: 'SYSTEM' });
    await upsertFromExternal([
      {
        externalId: 'e1',
        code: 'C1',
        name: '1C tovar (yangi)',
        retailPrice: '110000',
        stocks: [{ warehouseCode: 'MAIN', quantity: '7' }],
      },
    ]);
    const s = await stockOf(c1.id, wh);
    expect(s!.quantity.toString()).toBe('7');
    expect(s!.reserved.toString()).toBe('4');
    expect(await prisma.stockMovement.count({ where: { productId: c1.id, type: 'SYNC' } })).toBe(2);
    const rm = await removeMissingExternal(['e1']);
    expect(rm.removed).toBe(1);
    expect(
      (await prisma.product.findUniqueOrThrow({ where: { id: manual.id } })).deletedAt,
    ).toBeNull();
    expect(
      (await prisma.product.findFirstOrThrow({ where: { code: 'C2' } })).deletedAt,
    ).not.toBeNull();
  });
});

describe('Kurs (4.4)', () => {
  it("yozuv bo'lmasa SETTING; o'zgarmagan kurs yangi yozuv bermaydi; 0.5 → RATE_INVALID", async () => {
    const a = await createAndLogin('ADMIN');
    const cur = await api().get('/api/v1/exchange-rates/current').set(bearer(a.accessToken));
    expect(cur.body).toMatchObject({ rate: '12100.0000', source: 'SETTING', effectiveAt: null });
    const s1 = await api()
      .post('/api/v1/exchange-rates')
      .set(bearer(a.accessToken))
      .send({ rate: '12750.5' });
    expect(s1.status).toBe(201);
    const s2 = await api()
      .post('/api/v1/exchange-rates')
      .set(bearer(a.accessToken))
      .send({ rate: '12750.5000' });
    expect(s2.status).toBe(200);
    expect(s2.body.changed).toBe(false);
    expect(await prisma.exchangeRate.count()).toBe(1);
    const bad = await api()
      .post('/api/v1/exchange-rates')
      .set(bearer(a.accessToken))
      .send({ rate: '0.5' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('RATE_INVALID');
    expect((await getCurrentRate()).rate.toString()).toBe('12750.5');
    const admin = await adminActor();
    expect((await setRate({ rate: '13000', source: 'ONE_C' }, admin)).changed).toBe(true);
    expect((await getCurrentRate()).source).toBe('ONE_C');
    const h = await api().get('/api/v1/exchange-rates').set(bearer(a.accessToken));
    expect(h.body.items.map((x: { rate: string }) => x.rate)).toEqual(['13000.0000', '12750.5000']);
  });
});
