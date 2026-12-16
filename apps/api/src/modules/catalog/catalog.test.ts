import { normalizeCode } from '@azauto/shared';
import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fakeAi, importCsv, pngBuffer, startCatalogTestWorkers } from '../../../test/catalog.js';
import { api, bearer, createAndLogin, waitFor, type LoggedIn } from '../../../test/helpers.js';
import { customer, product, seedSales, settings } from '../../../test/sales.js';
import { consumeHourlyLimit } from '../../lib/hourlyLimit.js';
import { prisma, queryStats } from '../../lib/prisma.js';
import { lastCleanupResult } from '../../lib/registries.js';
import { cleanupImages } from './images.service.js';
import { processTranslate } from './import.service.js';

/** 8-modul: kross-katalog (8.9, 8.17). */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startCatalogTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
const cleanups: Array<() => void> = [];
let admin: LoggedIn & { user: { id: string } };
beforeEach(async () => {
  await seedSales();
  admin = await createAndLogin('ADMIN');
});
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

const t = () => bearer(admin.accessToken);
const search = (q: string, token = admin.accessToken) =>
  api()
    .get(`/api/v1/catalog/search?q=${encodeURIComponent(q)}`)
    .set(bearer(token));
const card = (body: Record<string, unknown>, token = admin.accessToken) =>
  api().post('/api/v1/catalog/cards').set(bearer(token)).send(body);

const CSV = [
  'vehicle,position,FMSI,NOMA',
  'Chevrolet Cobalt,Old,D1660,x',
  'Chevrolet Lacetti,Orqa,D1661,',
  '比亚迪 宋 PLUS,Old,D2200,',
  ',Old,D3000,',
  'Kia K5,Old,X1234,',
].join('\n');

describe('Normallashtirish (8.9.3)', () => {
  it('d-1660, D 1660, Д1660 → D1660; 58101-1MA00 → 581011MA00', () => {
    expect(normalizeCode('d-1660')).toBe('D1660');
    expect(normalizeCode('D 1660')).toBe('D1660');
    expect(normalizeCode('Д1660')).toBe('D1660');
    expect(normalizeCode('58101-1MA00')).toBe('581011MA00');
  });
});

describe('Import (8.9.4)', () => {
  it("CSV: xato qatorlar hisobotda, noma'lum ustun ogohlantirish; takror yuklash qator sonini oshirmaydi", async () => {
    const r1 = await importCsv(admin.accessToken, CSV);
    expect(r1).toMatchObject({ status: 'DONE', total: 5, created: 3, updated: 0, skipped: 2 });
    expect(r1.errors).toEqual(
      expect.arrayContaining([
        { row: 1, message: 'UNKNOWN_COLUMN: NOMA' },
        { row: 5, message: 'VEHICLE_REQUIRED' },
        { row: 6, message: 'CODE_INVALID: FMSI X1234' },
      ]),
    );
    const r2 = await importCsv(admin.accessToken, CSV);
    expect(r2).toMatchObject({ created: 0, updated: 3 });
    expect(await prisma.catalogFactoryRow.count()).toBe(3);
    const rows = await prisma.catalogFactoryRow.findMany({ orderBy: { vehicleOriginal: 'asc' } });
    expect(rows.find((r) => r.vehicleOriginal === 'Chevrolet Cobalt')).toMatchObject({
      vehicleLatin: 'Chevrolet Cobalt',
      positionCode: 'FRONT',
    });
    // Xitoycha nom tarjimagacha `vehicleLatin = null`.
    expect(rows.find((r) => r.vehicleOriginal.startsWith('比亚迪'))!.vehicleLatin).toBeNull();
    const stats = await api().get('/api/v1/catalog/stats').set(t());
    expect(stats.body).toMatchObject({
      factoryRows: 3,
      cards: 0,
      translation: { done: 2, total: 3 },
    });
    expect(stats.body.importedAt).not.toBeNull();
  });

  it("REPLACE faylda bo'lmagan qatorni yumshoq o'chiradi; asoslangan kartochka qoladi", async () => {
    await importCsv(admin.accessToken, CSV);
    const row = await prisma.catalogFactoryRow.findFirstOrThrow({
      where: { vehicleOriginal: 'Chevrolet Lacetti' },
    });
    const c = await card({
      codes: [{ type: 'FMSI', value: 'D1661' }],
      basedOnFactoryRowId: row.id,
    });
    expect(c.status).toBe(201);
    const r = await importCsv(
      admin.accessToken,
      'vehicle,position,FMSI\nChevrolet Cobalt,Old,D1660\n',
      'REPLACE',
    );
    expect(r).toMatchObject({ status: 'DONE', created: 0, updated: 1 });
    expect(await prisma.catalogFactoryRow.count({ where: { isDeleted: false } })).toBe(1);
    const k = await prisma.catalogCard.findUniqueOrThrow({ where: { id: c.body.id } });
    expect(k.deletedAt).toBeNull();
    expect(k.basedOnFactoryRowId).toBeNull();
  });

  it("noto'g'ri sarlavha → FAILED; 35 MB dan katta → 413; operator → 403", async () => {
    const bad = await importCsv(admin.accessToken, 'a,b\n1,2\n');
    expect(bad.status).toBe('FAILED');
    expect(bad.errors.at(-1)!.message).toBe('CATALOG_IMPORT_INVALID');
    const big = await api()
      .post('/api/v1/catalog/factory/import')
      .set(t())
      .attach('file', Buffer.alloc(35 * 1024 * 1024 + 10, 0x41), 'big.csv');
    expect(big.status).toBe(413);
    const op = await createAndLogin('OPERATOR');
    const r = await api()
      .post('/api/v1/catalog/factory/import')
      .set(bearer(op.accessToken))
      .attach('file', Buffer.from(CSV), 'k.csv');
    expect(r.status).toBe(403);
  });

  it("tarjima lib/ai orqali vehicleLatin va searchText'ga yoziladi; provayder yo'q bo'lsa xatosiz", async () => {
    await importCsv(admin.accessToken, CSV);
    expect(await processTranslate()).toBe(0);
    const ai = fakeAi({
      translate: (names) => names.map((n) => ({ original: n, latin: 'BYD Song Plus' })),
    });
    cleanups.push(ai.reset);
    expect(await processTranslate()).toBe(1);
    expect(ai.calls[0]).toMatchObject({
      task: 'CAR_NAME_TRANSLATE',
      input: { names: ['比亚迪 宋 PLUS'] },
    });
    const row = await prisma.catalogFactoryRow.findFirstOrThrow({
      where: { vehicleOriginal: '比亚迪 宋 PLUS' },
    });
    expect(row.vehicleLatin).toBe('BYD Song Plus');
    expect(row.searchText).toContain('byd song plus');
    const s = await search('byd song');
    expect(s.body.factory.map((f: { id: string }) => f.id)).toEqual([row.id]);
    expect(s.body.factory[0].level).toBe(5);
    // Xato bo'lsa attempts oshadi, 5 dan keyin olinmaydi.
    await prisma.catalogVehicleName.create({ data: { original: '吉利' } });
    ai.reset();
    const bad = fakeAi({ translate: () => [] });
    cleanups.push(bad.reset);
    for (let i = 0; i < 6; i++) await processTranslate();
    expect(
      (await prisma.catalogVehicleName.findUniqueOrThrow({ where: { original: '吉利' } })).attempts,
    ).toBe(5);
  });

  it("chizmalar asosiy kod bo'yicha biriktiriladi; mos kelmagani unmatched", async () => {
    await importCsv(admin.accessToken, CSV);
    const png = await pngBuffer();
    const r = await api()
      .post('/api/v1/catalog/factory/drawings')
      .set(t())
      .attach('file', png, 'd-1660.png')
      .attach('file', png, 'D9999.png');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ attached: 1, unmatched: ['D9999.png'], invalid: [] });
    const s = await search('D1660');
    expect(s.body.factory[0].drawing.thumbUrl).toMatch(/^\/api\/public\/files\//);
    const pub = await api().get(s.body.factory[0].drawing.url);
    expect(pub.status).toBe(200);
  });
});

describe('Qidiruv (8.9.7)', () => {
  it('«1660» → D1660 (optionalPrefix, daraja 2); «D166» → kod boshi (daraja 4); raqamli qism (daraja 3)', async () => {
    await importCsv(admin.accessToken, CSV);
    const a = await search('1660');
    expect(a.body.factory).toHaveLength(1);
    expect(a.body.factory[0]).toMatchObject({
      level: 2,
      codes: [{ type: 'FMSI', value: 'D1660' }],
      positionCode: 'FRONT',
    });
    expect(a.body.meta).toMatchObject({ normalized: '1660', factoryLoaded: true });
    const b = await search('d-166');
    expect(b.body.factory.map((f: { level: number }) => f.level)).toEqual([4, 4]);
    const c = await search('X1660');
    expect(c.body.factory[0].level).toBe(3);
  });

  it("OE «58101-1MA00» bog'langach eng yuqori darajada; bog'lanmasdan oldin notFound.suggestAddOe", async () => {
    await importCsv(admin.accessToken, CSV);
    await settings({
      'catalog.externalLookups': [{ key: 'ext', name: 'Ext', url: 'https://ex.uz/s?c={code}' }],
    });
    const before = await search('58101-1MA00');
    expect(before.body.notFound).toEqual({
      suggestAddOe: true,
      externalLookups: [{ key: 'ext', name: 'Ext', url: 'https://ex.uz/s?c=581011MA00' }],
    });
    const l = await api().post('/api/v1/catalog/oe-links').set(t()).send({
      oeValue: '58101-1MA00',
      targetKind: 'STANDARD',
      targetTypeKey: 'FMSI',
      targetValue: 'D1661',
      vehicleNote: 'Lacetti',
    });
    expect(l.status).toBe(201);
    const dup = await api().post('/api/v1/catalog/oe-links').set(t()).send({
      oeValue: '581011ma00',
      targetKind: 'STANDARD',
      targetTypeKey: 'FMSI',
      targetValue: 'd1661',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CATALOG_OE_LINK_EXISTS');
    const after = await search('58101 1MA00');
    expect(after.body.notFound).toBeNull();
    expect(after.body.factory[0]).toMatchObject({ level: 1, vehicleOriginal: 'Chevrolet Lacetti' });
    expect(after.body.oeHits).toEqual([
      {
        oe: '58101-1MA00',
        target: { typeKey: 'FMSI', value: 'D1661' },
        createdBy: { id: admin.user.id, name: expect.any(String) },
      },
    ]);
    const short = await api().post('/api/v1/catalog/oe-links').set(t()).send({
      oeValue: 'A-B-C',
      targetKind: 'STANDARD',
      targetTypeKey: 'FMSI',
      targetValue: 'D1661',
    });
    expect(short.status).toBe(400);
    expect(short.body.error.code).toBe('CATALOG_OE_TOO_SHORT');
  });

  it("asoslangan kartochka zavod qatori o'rnini egallaydi; o'chirilsa qator qaytadi; ikkinchisi 409", async () => {
    await importCsv(admin.accessToken, CSV);
    const row = await prisma.catalogFactoryRow.findFirstOrThrow({
      where: { vehicleOriginal: 'Chevrolet Cobalt' },
    });
    const c1 = await card({
      codes: [{ type: 'FMSI', value: 'D1660' }],
      vehicles: ['Cobalt 2020'],
      basedOnFactoryRowId: row.id,
    });
    expect(c1.status).toBe(201);
    const s = await search('cobalt');
    expect(s.body.factory).toEqual([]);
    expect(s.body.cards.map((c: { id: string }) => c.id)).toEqual([c1.body.id]);
    // Asoslangan kartochkada rasm yo'q → chizma yo'q, natija baribir kartochka.
    const c2 = await card({
      codes: [{ type: 'FMSI', value: 'D1660' }],
      basedOnFactoryRowId: row.id,
    });
    expect(c2.status).toBe(409);
    expect(c2.body.error).toMatchObject({
      code: 'CATALOG_ROW_ALREADY_BASED',
      details: { cardId: c1.body.id },
    });
    const del = await api().delete(`/api/v1/catalog/cards/${c1.body.id}`).set(t());
    expect(del.status).toBe(204);
    const s2 = await search('cobalt');
    expect(s2.body.factory.map((f: { id: string }) => f.id)).toEqual([row.id]);
    expect(s2.body.cards).toEqual([]);
  });

  it("kartochka asosiy kodi bo'yicha qolgan zavod qatorlari zavod guruhiga qo'shiladi", async () => {
    await importCsv(admin.accessToken, 'vehicle,FMSI\nNexia,D1660\nGentra,D1660\n');
    const c = await card({ codes: [{ type: 'FMSI', value: 'D1660' }], vehicles: ['Spark'] });
    const s = await search('spark');
    expect(s.body.cards.map((x: { id: string }) => x.id)).toEqual([c.body.id]);
    expect(s.body.factory).toHaveLength(2);
    expect(c.body.warnings).toEqual([]);
    const c2 = await card({ codes: [{ type: 'FMSI', value: 'D1660' }] });
    expect(c2.body.warnings).toEqual([{ code: 'CATALOG_CARD_DUPLICATE_CODE', cardId: c.body.id }]);
  });

  it("limitlar 80 / 40 / 40; tovarlar bitta so'rov bilan (N+1 yo'q)", async () => {
    const lines = ['vehicle,FMSI'];
    for (let i = 0; i < 100; i++) lines.push(`Matiz ${i},D${7000 + i}`);
    await importCsv(admin.accessToken, lines.join('\n'));
    for (let i = 0; i < 45; i++)
      await card({ codes: [{ type: 'FMSI', value: `D${8000 + i}` }], vehicles: ['Matiz'] });
    for (let i = 0; i < 45; i++)
      await product({ catalogNumber: `MTZ-${i}`, name: `Matiz kolodka ${i}`, stock: '1' });
    await product({
      catalogNumber: 'D7001',
      name: 'Kolodka D7001',
      stock: '3',
      retailPrice: '120000',
    });
    queryStats.count = 0;
    const s = await search('matiz');
    const n = queryStats.count;
    expect(s.body.factory).toHaveLength(80);
    expect(s.body.cards).toHaveLength(40);
    expect(s.body.products).toHaveLength(40);
    expect(s.body.meta.counts).toEqual({ cards: 40, factory: 80, products: 40 });
    expect(n).toBeLessThan(40);
    // Tovarli zavod qatori (bir xil `updatedAt` tartibi tasodifiy, shuning uchun alohida qidiruv).
    const one = await search('D7001');
    const withProduct = one.body.factory.find(
      (f: { codes: Array<{ value: string }> }) => f.codes[0]!.value === 'D7001',
    );
    expect(withProduct.products).toEqual([
      expect.objectContaining({
        catalogNumber: 'D7001',
        priceUzs: '120000.00',
        inStock: true,
        available: '3',
      }),
    ]);
    expect(withProduct.products[0]).not.toHaveProperty('costPrice');
    // Katalogga bog'langan tovar «1C tovarlari» guruhida chiqmaydi.
    expect(
      one.body.products.some((p: { catalogNumber: string }) => p.catalogNumber === 'D7001'),
    ).toBe(false);
  });

  it('17 belgili VIN → vin bloki va shu segmentdagi mos mijozlar', async () => {
    const clientId = await customer({ name: 'Vali' });
    await prisma.clientVehicle.create({
      data: { clientId, model: 'Cobalt', vin: 'XWB1234567890ABCD' },
    });
    const s = await search('xwb1234567890abcd');
    expect(s.body.vin).toEqual({
      value: 'XWB1234567890ABCD',
      hint: 'CATALOG_VIN_HINT',
      clients: [{ id: clientId, name: 'Vali' }],
    });
  });

  it("so'z darajasi 4-modul tovarlarining mos mashinalari orqali ham", async () => {
    await importCsv(admin.accessToken, 'vehicle,FMSI\nZavod mashina,D4400\n');
    await product({ catalogNumber: 'D4400', name: 'Kolodka', fits: ['Haval Jolion'] });
    const s = await search('jolion');
    expect(s.body.factory).toHaveLength(1);
    expect(s.body.factory[0]).toMatchObject({ level: 5 });
  });
});

describe('Kartochkalar (8.9.5)', () => {
  it("FMSI ham brend kodi ham yo'q → 400 NEEDS_CODE; D12 o'tadi, D1 va X1234 o'tmaydi", async () => {
    const none = await card({ vehicles: ['Cobalt'], oeNumbers: ['58101-1MA00'] });
    expect(none.body.error.code).toBe('CATALOG_CARD_NEEDS_CODE');
    expect((await card({ codes: [{ type: 'FMSI', value: 'D12' }] })).status).toBe(201);
    const d1 = await card({ codes: [{ type: 'FMSI', value: 'D1' }] });
    expect(d1.body.error).toMatchObject({
      code: 'CATALOG_CODE_INVALID',
      details: { type: 'FMSI' },
    });
    expect((await card({ codes: [{ type: 'FMSI', value: 'X1234' }] })).body.error.code).toBe(
      'CATALOG_CODE_INVALID',
    );
    expect((await card({ brandCodes: [{ brand: 'Brembo', code: 'P 85 020' }] })).status).toBe(201);
    expect(
      (await card({ brandCodes: [{ brand: 'Brembo', code: 'P1' }], oeNumbers: ['ABC'] })).body.error
        .code,
    ).toBe('CATALOG_OE_TOO_SHORT');
  });

  it('PATCH version bilan, eski version 409; audit; GET kartochka', async () => {
    const c = await card({
      codes: [{ type: 'FMSI', value: 'D1660' }],
      vehicles: ['Cobalt', 'cobalt', 'Nexia'],
      positionCode: 'FRONT',
      note: 'izoh',
    });
    expect(c.body.vehicles).toEqual(['Cobalt', 'Nexia']);
    const p = await api()
      .patch(`/api/v1/catalog/cards/${c.body.id}`)
      .set(t())
      .send({ vehicles: ['Spark'], version: c.body.version });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({
      vehicles: ['Spark'],
      codes: [{ type: 'FMSI', value: 'D1660' }],
      note: 'izoh',
      version: 1,
    });
    const stale = await api()
      .patch(`/api/v1/catalog/cards/${c.body.id}`)
      .set(t())
      .send({ note: 'x', version: 0 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
    const badPos = await api()
      .patch(`/api/v1/catalog/cards/${c.body.id}`)
      .set(t())
      .send({ positionCode: 'NOPE', version: 1 });
    expect(badPos.status).toBe(400);
    expect(
      await prisma.auditLog.count({ where: { action: { startsWith: 'catalog.card.' } } }),
    ).toBe(2);
    const g = await api().get(`/api/v1/catalog/cards/${c.body.id}`).set(t());
    expect(g.body).toMatchObject({ id: c.body.id, positionCode: 'FRONT', products: [] });
  });

  it("operator kartochka va OE bog'lanishini o'chira olmaydi (403), admin o'chiradi", async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await card({ codes: [{ type: 'FMSI', value: 'D1660' }] }, op.accessToken);
    expect(c.status).toBe(201);
    const l = await api().post('/api/v1/catalog/oe-links').set(bearer(op.accessToken)).send({
      oeValue: '58101-1MA00',
      targetKind: 'BRAND',
      targetBrand: 'Brembo',
      targetValue: 'P 85 020',
    });
    expect(l.status).toBe(201);
    expect(
      (await api().delete(`/api/v1/catalog/cards/${c.body.id}`).set(bearer(op.accessToken))).status,
    ).toBe(403);
    expect(
      (await api().delete(`/api/v1/catalog/oe-links/${l.body.id}`).set(bearer(op.accessToken)))
        .status,
    ).toBe(403);
    expect((await api().delete(`/api/v1/catalog/cards/${c.body.id}`).set(t())).status).toBe(204);
    expect((await api().delete(`/api/v1/catalog/oe-links/${l.body.id}`).set(t())).status).toBe(204);
    expect((await api().get(`/api/v1/catalog/cards/${c.body.id}`).set(t())).status).toBe(404);
  });

  it('rasm: 7 MB → 413; .exe .png nomi bilan → 400; 13-rasm → 400; biriktirilmagani 24 soatdan keyin tozalanadi; tokensiz ochiladi', async () => {
    const big = await api()
      .post('/api/v1/catalog/images')
      .set(t())
      .attach('file', Buffer.alloc(7 * 1024 * 1024, 1), 'a.png');
    expect(big.status).toBe(413);
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(2000, 0x90)]);
    const fake = await api()
      .post('/api/v1/catalog/images')
      .set(t())
      .attach('file', exe, 'virus.png');
    expect(fake.status).toBe(400);
    expect(fake.body.error.code).toBe('CATALOG_IMAGE_INVALID');
    const png = await pngBuffer(2400, 100);
    const ids: string[] = [];
    for (let i = 0; i < 13; i++) {
      const r = await api()
        .post('/api/v1/catalog/images')
        .set(t())
        .attach('file', png, `r${i}.png`);
      expect(r.status).toBe(201);
      ids.push(r.body.id);
    }
    const img = await prisma.catalogImage.findUniqueOrThrow({ where: { id: ids[0]! } });
    expect(img.width).toBe(1600);
    const pub = await api().get(`/api/public/files/${img.thumbFileId}`);
    expect(pub.status).toBe(200);
    expect(pub.headers['content-type']).toContain('image/webp');
    const many = await card({ codes: [{ type: 'FMSI', value: 'D1660' }], imageIds: ids });
    expect(many.status).toBe(400);
    const ok = await card({ codes: [{ type: 'FMSI', value: 'D1660' }], imageIds: ids.slice(0, 2) });
    expect(ok.body.images.map((i: { id: string }) => i.id)).toEqual(ids.slice(0, 2));
    // Kartochkadan olib tashlangan rasm ham tozalanadi.
    await api()
      .patch(`/api/v1/catalog/cards/${ok.body.id}`)
      .set(t())
      .send({ imageIds: [ids[1]], version: ok.body.version });
    expect(await cleanupImages()).toBe(0);
    const n = await cleanupImages(new Date(Date.now() + 25 * 3600_000));
    expect(n).toBe(12);
    expect(lastCleanupResult('8.catalog.images')).toMatchObject({ deleted: 12 });
    expect(await prisma.catalogImage.count()).toBe(1);
    expect(await prisma.file.count({ where: { id: img.fileId, deletedAt: { not: null } } })).toBe(
      1,
    );
  });
});

describe('Kod turlari (8.9.2)', () => {
  it("ishlatilgan turni o'chirish 409; pattern o'zgartirish 409; ikkita isPrimary → 400", async () => {
    const list = await api().get('/api/v1/catalog/code-types').set(t());
    expect(list.body.items).toEqual([
      expect.objectContaining({ key: 'FMSI', isPrimary: true, optionalPrefix: 'D' }),
    ]);
    const fmsi = list.body.items[0];
    const add = await api()
      .put('/api/v1/catalog/code-types')
      .set(t())
      .send({ types: [fmsi, { key: 'MONAER', name: 'Monaer', pattern: '^M[0-9]+$' }] });
    expect(add.status).toBe(200);
    const two = await api()
      .put('/api/v1/catalog/code-types')
      .set(t())
      .send({ types: [fmsi, { key: 'MONAER', name: 'Monaer', isPrimary: true }] });
    expect(two.body.error.code).toBe('CATALOG_PRIMARY_TYPE_INVALID');
    await card({
      codes: [
        { type: 'FMSI', value: 'D1660' },
        { type: 'MONAER', value: 'M100' },
      ],
    });
    const del = await api()
      .put('/api/v1/catalog/code-types')
      .set(t())
      .send({ types: [fmsi] });
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('CATALOG_CODE_TYPE_IN_USE');
    const pat = await api()
      .put('/api/v1/catalog/code-types')
      .set(t())
      .send({ types: [fmsi, { key: 'MONAER', name: 'Monaer', pattern: '^MM[0-9]+$' }] });
    expect(pat.body.error.code).toBe('CATALOG_CODE_TYPE_IN_USE');
    // Nofaol qilish mumkin.
    const off = await api()
      .put('/api/v1/catalog/code-types')
      .set(t())
      .send({
        types: [fmsi, { key: 'MONAER', name: 'Monaer', pattern: '^M[0-9]+$', isActive: false }],
      });
    expect(off.status).toBe(200);
  });
});

describe('AI ekstrakt (8.9.11)', () => {
  it("provayder yo'q → 503; matn 60/soat limitidan keyin 429; xato chaqiruv sanalmaydi", async () => {
    const none = await api()
      .post('/api/v1/catalog/ai-extract')
      .set(t())
      .send({ text: 'D1660 Brembo P85020' });
    expect(none.status).toBe(503);
    expect(none.body.error.code).toBe('CATALOG_AI_UNAVAILABLE');
    let fail = true;
    const ai = fakeAi({
      extract: () => {
        if (fail) throw new Error('AI xato');
        return { primaryCodes: ['D1660'], brandCodes: [{ brand: 'Brembo', code: 'P85020' }] };
      },
    });
    cleanups.push(ai.reset);
    const err = await api().post('/api/v1/catalog/ai-extract').set(t()).send({ text: 'x' });
    expect(err.status).toBe(503);
    fail = false;
    for (let i = 0; i < 59; i++) await consumeHourlyLimit('catalogAi:text', admin.user.id, 60);
    const ok = await api().post('/api/v1/catalog/ai-extract').set(t()).send({ text: 'D1660' });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({
      primaryCodes: ['D1660'],
      otherCodes: [],
      oeNumbers: [],
      manufacturers: [],
      brandCodes: [{ brand: 'Brembo', code: 'P85020' }],
    });
    const lim = await api().post('/api/v1/catalog/ai-extract').set(t()).send({ text: 'D1660' });
    expect(lim.status).toBe(429);
    expect(lim.body.error).toMatchObject({
      code: 'AI_LIMIT_EXCEEDED',
      details: { kind: 'text', limit: 60 },
    });
    expect(Number(lim.headers['retry-after'])).toBeGreaterThan(0);
    // Rasm limiti alohida (150).
    const img = await api()
      .post('/api/v1/catalog/ai-extract')
      .set(t())
      .attach('file', await pngBuffer(), 'skrin.png');
    expect(img.status).toBe(200);
    for (let i = 0; i < 149; i++) await consumeHourlyLimit('catalogAi:image', admin.user.id, 150);
    const img2 = await api()
      .post('/api/v1/catalog/ai-extract')
      .set(t())
      .attach('file', await pngBuffer(), 'skrin.png');
    expect(img2.body.error).toMatchObject({
      code: 'AI_LIMIT_EXCEEDED',
      details: { kind: 'image', limit: 150 },
    });
  });

  it('sirpanuvchi oyna: eski chaqiruvlar bir soatdan keyin chiqib ketadi', async () => {
    const u = admin.user.id;
    const hourAgo = Date.now() - 3600_000 - 1000;
    for (let i = 0; i < 2; i++) await consumeHourlyLimit('t', u, 2, hourAgo);
    expect((await consumeHourlyLimit('t', u, 2)).ok).toBe(true);
    expect((await consumeHourlyLimit('t', u, 2)).ok).toBe(true);
    const r = await consumeHourlyLimit('t', u, 2);
    expect(r.ok).toBe(false);
    expect(r.retryAfterSec).toBeGreaterThan(3000);
  });
});

describe("Boshqa yo'llar (8.9.6, 8.9.9, 8.9.10)", () => {
  it("mijoz matni: ruscha mijozga ruscha shablon; tovar yo'q bo'lsa stockLineNo; bor bo'lsa narx", async () => {
    const c = await card({
      codes: [{ type: 'FMSI', value: 'D1660' }],
      vehicles: ['Cobalt'],
      positionCode: 'FRONT',
    });
    const clientId = await customer();
    await prisma.client.update({ where: { id: clientId }, data: { locale: 'ru' } });
    const body = { clientId, kind: 'CARD', id: c.body.id, code: { type: 'FMSI', value: 'D1660' } };
    const r1 = await api().post('/api/v1/catalog/client-text').set(t()).send(body);
    expect(r1.body).toEqual({
      locale: 'ru',
      text: 'FMSI D1660 — Передняя (Cobalt). Цена: —. Сейчас нет в наличии, привезём под заказ',
    });
    await product({ catalogNumber: 'D-1660', stock: '2', retailPrice: '150000' });
    const r2 = await api().post('/api/v1/catalog/client-text').set(t()).send(body);
    expect(r2.body.text).toBe('FMSI D1660 — Передняя (Cobalt). Цена: 150 000. В наличии ✅');
  });

  it("rows, oe ro'yxati, takliflar va pozitsiyalar", async () => {
    await importCsv(admin.accessToken, CSV);
    const c = await card({
      codes: [{ type: 'FMSI', value: 'D5000' }],
      brandCodes: [{ brand: 'Brembo', code: 'P1' }],
      vehicles: ['Spark'],
      oeNumbers: ['58101-1MA00'],
    });
    await api().post('/api/v1/catalog/oe-links').set(t()).send({
      oeValue: '12345-AB',
      targetKind: 'STANDARD',
      targetTypeKey: 'FMSI',
      targetValue: 'D5000',
      vehicleNote: 'Spark',
    });
    await product({ catalogNumber: 'C-99887', name: 'Filtr' });
    const f = await api().get('/api/v1/catalog/rows?kind=FACTORY&limit=2').set(t());
    expect(f.body.items).toHaveLength(2);
    const f2 = await api()
      .get(`/api/v1/catalog/rows?kind=FACTORY&limit=2&cursor=${f.body.nextCursor}`)
      .set(t());
    expect(f2.body.items).toHaveLength(1);
    expect(f2.body.nextCursor).toBeNull();
    const fq = await api().get('/api/v1/catalog/rows?kind=FACTORY&q=1660').set(t());
    expect(fq.body.items.map((x: { level: number }) => x.level)).toEqual([2]);
    const cr = await api().get('/api/v1/catalog/rows?kind=CARD&positionCode=REAR').set(t());
    expect(cr.body.items).toEqual([]);
    const pr = await api().get('/api/v1/catalog/rows?kind=PRODUCT&q=filtr').set(t());
    expect(pr.body.items).toHaveLength(1);
    const oeCard = await api().get('/api/v1/catalog/oe?source=CARD&q=581011').set(t());
    expect(oeCard.body.items).toEqual([
      expect.objectContaining({
        oe: '58101-1MA00',
        oeNorm: '581011MA00',
        card: expect.objectContaining({ id: c.body.id, vehicles: ['Spark'] }),
      }),
    ]);
    const oeLink = await api().get('/api/v1/catalog/oe?source=LINK&q=spark').set(t());
    expect(oeLink.body.items).toEqual([
      expect.objectContaining({ oe: '12345-AB', target: { typeKey: 'FMSI', value: 'D5000' } }),
    ]);
    const oeProd = await api().get('/api/v1/catalog/oe?source=PRODUCT').set(t());
    expect(oeProd.body.items.map((x: { oeNorm: string }) => x.oeNorm)).toEqual(['C99887']);
    const noSource = await api().get('/api/v1/catalog/oe').set(t());
    expect(noSource.status).toBe(400);
    const brands = await api().get('/api/v1/catalog/brands?q=bre').set(t());
    expect(brands.body.items).toEqual(['Brembo']);
    const veh = await api().get('/api/v1/catalog/vehicle-suggestions?q=chev').set(t());
    expect(veh.body.items).toEqual(['Chevrolet Cobalt', 'Chevrolet Lacetti']);
    expect(
      (await api().get('/api/v1/catalog/vehicle-suggestions?q=c').set(t())).body.items,
    ).toEqual([]);
    const pos = await api().get('/api/v1/catalog/positions').set(t());
    expect(pos.body.items.map((p: { code: string }) => p.code)).toEqual([
      'FRONT',
      'REAR',
      'PARKING',
    ]);
    const row = await prisma.catalogFactoryRow.findFirstOrThrow({
      where: { vehicleOriginal: 'Chevrolet Cobalt' },
    });
    const fr = await api().get(`/api/v1/catalog/factory/${row.id}`).set(t());
    expect(fr.body).toMatchObject({
      id: row.id,
      codes: [{ type: 'FMSI', value: 'D1660' }],
      basedCard: null,
    });
    await waitFor(
      async () => (await api().get('/api/v1/catalog/stats').set(t())).body.oeLinks === 1,
    );
  });
});
