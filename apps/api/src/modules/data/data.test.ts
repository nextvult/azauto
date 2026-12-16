import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Worker } from 'bullmq';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { getDataEntity } from '../../lib/registries.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { lead } from '../../../test/crm.js';
import { startM7TestWorkers } from '../../../test/m7.js';
import { seedSales, settings } from '../../../test/sales.js';
import { cleanupDataFiles } from '../cleanup/cleanup.service.js';
import { dataAbsPath, dataConfig } from './data.service.js';
import { runExportJob, runImportJob } from './data.worker.js';

/** 7-modul: CSV import/eksport (7.9, 7.19 «Import / eksport»). Worker o'rnida ish to'g'ridan-to'g'ri. */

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
afterEach(() => {
  vi.restoreAllMocks();
  dataConfig.progressEvery = 500;
});

const BOM = '﻿';

/** Kirill → windows-1251 (test uchun yetarli: А–я, Ё/ё, ASCII). */
function cp1251(s: string): Buffer {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c >= 0x410 && c <= 0x44f) out.push(c - 0x410 + 0xc0);
    else if (c === 0x401) out.push(0xa8);
    else if (c === 0x451) out.push(0xb8);
    else throw new Error(`cp1251: ${ch}`);
  }
  return Buffer.from(out);
}

function upload(
  token: string,
  body: Buffer | string,
  o: { entity?: string; options?: unknown } = {},
) {
  const req = api()
    .post('/api/v1/data/imports')
    .set(bearer(token))
    .field('entity', o.entity ?? 'CLIENTS');
  if (o.options) req.field('options', JSON.stringify(o.options));
  return req.attach('file', Buffer.isBuffer(body) ? body : Buffer.from(body), 'mijozlar.csv');
}

const job = (id: string) => prisma.dataJob.findUniqueOrThrow({ where: { id } });

async function importAll(token: string, body: Buffer | string, options?: unknown) {
  const r = await upload(token, body, { options });
  expect(r.status, JSON.stringify(r.body)).toBe(202);
  const id = r.body.jobId as string;
  await runImportJob(id, 'VALIDATE');
  return id;
}

async function apply(token: string, id: string) {
  const r = await api().post(`/api/v1/data/jobs/${id}/apply`).set(bearer(token));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  await runImportJob(id, 'APPLY');
  return job(id);
}

describe('import: fayl va sarlavha', () => {
  it('`;` ajratuvchili windows-1251 fayl to‘g‘ri o‘qiladi; BOMli UTF-8 ham', async () => {
    const a = await createAndLogin('ADMIN');
    const id = await importAll(
      a.accessToken,
      cp1251('Имя;Телефон\r\nИван Петров;+998901110001\r\n'),
    );
    expect(await job(id)).toMatchObject({ status: 'AWAITING_CONFIRM', created: 1, failed: 0 });
    await apply(a.accessToken, id);
    const c = await prisma.client.findFirstOrThrow({ where: { name: 'Иван Петров' } });
    expect(c.segment).toBe('RETAIL');

    const id2 = await importAll(
      a.accessToken,
      `${BOM}ism,telefon\r\n"Ali, Valiyev",+998901110002\r\n`,
    );
    await apply(a.accessToken, id2);
    expect(await prisma.client.count({ where: { name: 'Ali, Valiyev' } })).toBe(1);
  });

  it('majburiy ustun yo‘q → FAILED/DATA_MISSING_COLUMNS; noma‘lum ustun ogohlantirish', async () => {
    const a = await createAndLogin('ADMIN');
    const id = await importAll(a.accessToken, 'ism,viloyat\r\nAli,Toshkent\r\n');
    expect(await job(id)).toMatchObject({ status: 'FAILED', error: 'DATA_MISSING_COLUMNS' });
    const g = await api().get(`/api/v1/data/jobs/${id}`).set(bearer(a.accessToken));
    expect(g.body.warnings).toEqual({ missingColumns: ['phone'] });
    const id2 = await importAll(a.accessToken, 'ism,telefon,rang\r\nAli,+998901110003,qizil\r\n');
    const j = await api().get(`/api/v1/data/jobs/${id2}`).set(bearer(a.accessToken));
    expect(j.body).toMatchObject({
      status: 'AWAITING_CONFIRM',
      warnings: { unknownColumns: ['rang'] },
    });
    expect(JSON.stringify(j.body)).not.toContain('_errorsBytes');
  });

  it('dryRun bazaga yozmaydi; apply dan keyin sonlar mos; 3 xatoli qator errors.csv da', async () => {
    const a = await createAndLogin('ADMIN');
    const csv = [
      'name,phone,region,vehicle_year',
      'A1,+998901120001,,',
      'A2,notog‘ri,,',
      'A3,+998901120003,Yo‘q viloyat,',
      ',+998901120004,,',
      'A5,+998901120005,,2015',
      'A6,+998901120006,,',
    ].join('\r\n');
    const before = await prisma.client.count();
    const id = await importAll(a.accessToken, csv);
    expect(await prisma.client.count()).toBe(before);
    expect(await job(id)).toMatchObject({
      status: 'AWAITING_CONFIRM',
      created: 3,
      failed: 3,
      processed: 6,
    });
    const j = await apply(a.accessToken, id);
    expect(j).toMatchObject({ status: 'DONE', created: 3, failed: 3, processed: 6, totalRows: 6 });
    expect(await prisma.client.count()).toBe(before + 3);
    // Murojaat ochilmaydi.
    const imported = await prisma.client.findMany({
      where: { name: { in: ['A1', 'A5', 'A6'] } },
      select: { id: true },
    });
    expect(
      await prisma.deal.count({ where: { clientId: { in: imported.map((c) => c.id) } } }),
    ).toBe(0);
    const e = await api()
      .get(`/api/v1/data/jobs/${id}/errors`)
      .set(bearer(a.accessToken))
      .buffer(true);
    expect(e.status).toBe(200);
    const text = e.text.replace(BOM, '');
    const lines = text.trim().split('\r\n');
    expect(lines[0]).toBe('row,field,code,message,original');
    expect(lines.slice(1).map((l) => l.split(',').slice(0, 3).join(','))).toEqual([
      '3,phone,IMPORT_ROW_PHONE_INVALID',
      '4,region,IMPORT_ROW_REGION_UNKNOWN',
      '5,name,IMPORT_ROW_REQUIRED_MISSING',
    ]);
  });

  it('FILL_EMPTY faqat bo‘sh maydonni to‘ldiradi; SKIP tegmaydi; import bulk (socket yo‘q)', async () => {
    const a = await createAndLogin('ADMIN');
    await settings({ 'clients.regions': ['Toshkent', 'Samarqand'] });
    const ex = await lead({ name: 'Eski Ism', phones: ['+998901130001'] });
    const ex2 = await lead({ name: 'Ikkinchi', phones: ['+998901130002'], region: 'Toshkent' });
    const csv =
      'name,phone,region\r\nYangi Ism,+998901130001,Samarqand\r\nYangi2,+998901130002,Samarqand\r\n';
    const spy = vi.spyOn(domainEvents, 'emit');
    const id = await importAll(a.accessToken, csv, { onExisting: 'FILL_EMPTY' });
    const j = await apply(a.accessToken, id);
    expect(j).toMatchObject({ updated: 2, created: 0 });
    const c1 = await prisma.client.findUniqueOrThrow({ where: { id: ex.client.id } });
    expect(c1).toMatchObject({ name: 'Eski Ism', region: 'Samarqand' });
    const c2 = await prisma.client.findUniqueOrThrow({ where: { id: ex2.client.id } });
    expect(c2.region).toBe('Toshkent');

    const id2 = await importAll(
      a.accessToken,
      'name,phone,region\r\nX,+998901130002,Samarqand\r\nY,+998901130009,\r\n',
      {
        onExisting: 'SKIP',
      },
    );
    const j2 = await apply(a.accessToken, id2);
    expect(j2).toMatchObject({ skipped: 1, created: 1 });
    expect((await prisma.client.findUniqueOrThrow({ where: { id: ex2.client.id } })).name).toBe(
      'Ikkinchi',
    );
    const created = spy.mock.calls.filter((c) => c[0] === 'client.created');
    expect(created).toHaveLength(1);
    expect(created[0]![1]).toMatchObject({ bulk: true });
    expect(await prisma.clientEvent.count({ where: { type: 'client.imported' } })).toBe(2); // FILL_EMPTY: ikkala mavjud mijoz
  });
});

describe('import: bardoshlilik', () => {
  it('worker o‘rtada qulasa, keyingisi processed dan davom etadi, takroriy mijoz yo‘q', async () => {
    const a = await createAndLogin('ADMIN');
    const csv = [
      'name,phone',
      'R1,+998901140001',
      'R2,xato',
      'R3,+998901140003',
      'R4,+998901140004',
      'R5,+998901140005',
      'R6,yana-xato',
    ].join('\r\n');
    const id = await importAll(a.accessToken, csv);
    await api().post(`/api/v1/data/jobs/${id}/apply`).set(bearer(a.accessToken));
    dataConfig.progressEvery = 2;
    const h = getDataEntity('CLIENTS')!;
    const original = Object.getOwnPropertyDescriptor(h, 'importRow')!.value as typeof h.importRow;
    const real = h.importRow.bind(h);
    let calls = 0;
    // 1-worker: 5-chaqiruvda «qulaydi» (hech qachon tugamaydi), 4 qator saqlangan.
    h.importRow = (row, ctx) => {
      calls += 1;
      if (calls === 5) return new Promise(() => undefined);
      return real(row, ctx);
    };
    try {
      void runImportJob(id, 'APPLY');
      await vi.waitFor(async () => expect((await job(id)).processed).toBe(4), { timeout: 5000 });
      expect(await prisma.client.count({ where: { name: { startsWith: 'R' } } })).toBe(3);
      // Ijara tugadi (worker o'lgan): ikkinchi worker davom ettiradi.
      await redis.del(`lock:datajob:${id}`);
      await runImportJob(id, 'APPLY');
    } finally {
      h.importRow = original;
    }
    const j = await job(id);
    expect(j).toMatchObject({ status: 'DONE', processed: 6, created: 4, failed: 2 });
    expect(await prisma.client.count({ where: { name: { startsWith: 'R' } } })).toBe(4);
    const errors = (await readFile(dataAbsPath(j.errorsFile!), 'utf8'))
      .replace(BOM, '')
      .trim()
      .split('\r\n');
    expect(errors.map((l) => l.split(',')[0])).toEqual(['row', '3', '7']);
  });

  it('ikki worker bitta ishni ikki marta bajarmaydi', async () => {
    const a = await createAndLogin('ADMIN');
    const r = await upload(a.accessToken, 'name,phone\r\nP1,+998901150001\r\nP2,+998901150002\r\n');
    const id = r.body.jobId as string;
    const [x, y] = await Promise.all([runImportJob(id, 'VALIDATE'), runImportJob(id, 'VALIDATE')]);
    expect([x, y]).toContainEqual({ skipped: true });
    expect(await job(id)).toMatchObject({ status: 'AWAITING_CONFIRM', processed: 2, created: 2 });
    await api().post(`/api/v1/data/jobs/${id}/apply`).set(bearer(a.accessToken));
    await Promise.all([runImportJob(id, 'APPLY'), runImportJob(id, 'APPLY')]);
    expect(await prisma.client.count({ where: { name: { in: ['P1', 'P2'] } } })).toBe(2);
    expect((await job(id)).created).toBe(2);
    // Yakunlangan ishga qayta apply → 409.
    const again = await api().post(`/api/v1/data/jobs/${id}/apply`).set(bearer(a.accessToken));
    expect(again.status).toBe(409);
  });

  it('bekor qilish: tasdiq kutayotgan ish darhol CANCELLED; tugagan ish 409', async () => {
    const a = await createAndLogin('ADMIN');
    const id = await importAll(a.accessToken, 'name,phone\r\nQ1,+998901160001\r\n');
    expect(
      (await api().post(`/api/v1/data/jobs/${id}/cancel`).set(bearer(a.accessToken))).status,
    ).toBe(204);
    expect((await job(id)).status).toBe('CANCELLED');
    expect(
      (await api().post(`/api/v1/data/jobs/${id}/apply`).set(bearer(a.accessToken))).status,
    ).toBe(409);
  });
});

describe('import: ruxsat va chegaralar', () => {
  it('clients.import yo‘q → 403 (fayl qabul qilinmaydi); maxImportMb dan katta → 413; 400 lar', async () => {
    const op = await createAndLogin('OPERATOR');
    const r = await upload(op.accessToken, 'name,phone\r\nA,+998901170001\r\n');
    expect(r.status).toBe(403);
    expect(await prisma.dataJob.count()).toBe(0);
    expect(
      (await api().get('/api/v1/data/entities/CLIENTS/template.csv').set(bearer(op.accessToken)))
        .status,
    ).toBe(403);
    expect(
      (
        await api()
          .post('/api/v1/data/exports')
          .set(bearer(op.accessToken))
          .send({ entity: 'CLIENTS' })
      ).status,
    ).toBe(403);
    expect(
      (await api().get('/api/v1/data/entities').set(bearer(op.accessToken))).body.items,
    ).toEqual([]);

    const a = await createAndLogin('ADMIN');
    await settings({ 'data.maxImportMb': 1 });
    const big = Buffer.alloc(1024 * 1024 + 70 * 1024, 'a');
    const t = await upload(a.accessToken, big).catch(
      (e: { status?: number; response?: { status: number } }) => e.response ?? e,
    );
    expect((t as { status: number }).status).toBe(413);
    expect(await prisma.dataJob.count()).toBe(0);
    // Content-Length kichik ko'rsatilgan bo'lsa ham busboy chegarasi ushlaydi.
    const bb = await api()
      .post('/api/v1/data/imports')
      .set(bearer(a.accessToken))
      .field('entity', 'CLIENTS')
      .attach('file', Buffer.alloc(1024 * 1024 + 10, 'b'), 'x.csv');
    expect(bb.status).toBe(413);

    expect((await upload(a.accessToken, 'x', { entity: 'NOPE' })).status).toBe(404);
    expect(
      (await upload(a.accessToken, 'name,phone\r\n', { options: { onExisting: 'DELETE' } })).status,
    ).toBe(400);
    const noFile = await api()
      .post('/api/v1/data/imports')
      .set(bearer(a.accessToken))
      .field('entity', 'CLIENTS');
    expect(noFile.status).toBe(400);
    expect(
      (await api().post('/api/v1/data/exports').set(bearer(a.accessToken)).send({})).status,
    ).toBe(400);
    expect(
      (await api().get('/api/v1/data/jobs/not-a-uuid').set(bearer(a.accessToken))).status,
    ).toBe(400);
    expect((await api().get('/api/v1/data/jobs?limit=0').set(bearer(a.accessToken))).status).toBe(
      400,
    );
  });

  it('shablon: BOM va sarlavha; boshqa xodimning ishi 403', async () => {
    const a = await createAndLogin('ADMIN');
    const t = await api()
      .get('/api/v1/data/entities/CLIENTS/template.csv')
      .set(bearer(a.accessToken))
      .buffer(true);
    expect(t.status).toBe(200);
    expect(t.text.startsWith(BOM)).toBe(true);
    expect(t.text.replace(BOM, '').split('\r\n')[0]).toBe(
      'name,phone,region,source,owner,telegram,vehicle_model,vehicle_year',
    );
    // Bitta namuna qator (7.9.8): telefon `+998…` formulaga aylanmaydi.
    expect(t.text.replace(BOM, '').split('\r\n')[1]).toBe('Ali Valiyev,+998901234567,,,,,,');
    const id = await importAll(a.accessToken, 'name,phone\r\nZ,+998901180001\r\n');
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    expect((await api().get(`/api/v1/data/jobs/${id}`).set(bearer(wm.accessToken))).status).toBe(
      403,
    );
    const list = await api().get('/api/v1/data/jobs').set(bearer(wm.accessToken));
    expect(list.body.items).toEqual([]);
  });
});

describe('eksport', () => {
  it("BOM bilan; =cmd ismi `'` bilan; +998 telefon buzilmaydi; 7 kundan keyin fayl o‘chadi → 410", async () => {
    const a = await createAndLogin('ADMIN');
    await lead({ name: '=cmd|calc', phones: ['+998901190001'] });
    await lead({ name: 'Oddiy; ism', phones: ['+998901190002'] });
    const r = await api()
      .post('/api/v1/data/exports')
      .set(bearer(a.accessToken))
      .send({ entity: 'CLIENTS' });
    expect(r.status).toBe(202);
    const id = r.body.jobId as string;
    expect(await runExportJob(id)).toMatchObject({ status: 'DONE', rows: 2 });
    // Ikkinchi worker shu ishni qayta bajarmaydi.
    expect(await runExportJob(id)).toEqual({ skipped: true });
    const f = await api()
      .get(`/api/v1/data/jobs/${id}/result`)
      .set(bearer(a.accessToken))
      .buffer(true);
    expect(f.status).toBe(200);
    expect(f.text.startsWith(BOM)).toBe(true);
    expect(f.text).toContain("'=cmd|calc");
    expect(f.text).toContain('+998901190001');
    expect(f.text).not.toContain("'+998");
    expect(f.text).toContain('"Oddiy; ism"');
    const j = await job(id);
    expect(j.expiresAt!.getTime() - j.finishedAt!.getTime()).toBe(7 * 86_400_000);
    // Faol ish fayli tegilmaydi: tasdiq kutayotgan import.
    const imp = await importAll(a.accessToken, 'name,phone\r\nW,+998901190003\r\n');
    const src = dataAbsPath((await job(imp)).sourceFile!);
    const later = new Date(Date.now() + 8 * 86_400_000);
    // Tasdiq kutayotgan import «hozir» (soxta vaqtda) yaratilgan: muddati o'tmagan, faol.
    await prisma.dataJob.update({
      where: { id: imp },
      data: { createdAt: new Date(later.getTime() - 3600_000) },
    });
    const n = await cleanupDataFiles(later);
    expect(n).toBe(1);
    expect(existsSync(dataAbsPath(j.resultFile!))).toBe(false);
    expect(existsSync(src)).toBe(true);
    const gone = await api().get(`/api/v1/data/jobs/${id}/result`).set(bearer(a.accessToken));
    expect(gone.status).toBe(410);
    // Tayyor bo'lmagan natija → 409.
    const r2 = await api()
      .post('/api/v1/data/exports')
      .set(bearer(a.accessToken))
      .send({ entity: 'CLIENTS' });
    expect(
      (await api().get(`/api/v1/data/jobs/${r2.body.jobId}/result`).set(bearer(a.accessToken)))
        .status,
    ).toBe(409);
  });

  it('eksport joriy segment bo‘yicha', async () => {
    const a = await createAndLogin('ADMIN');
    await lead({ name: 'Dona mijoz', phones: ['+998901191001'] });
    await lead({ name: 'Optom mijoz', phones: ['+998901191002'], segment: 'WHOLESALE' });
    const r = await api()
      .post('/api/v1/data/exports')
      .set(bearer(a.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ entity: 'CLIENTS' });
    await runExportJob(r.body.jobId);
    const f = await api()
      .get(`/api/v1/data/jobs/${r.body.jobId}/result`)
      .set(bearer(a.accessToken))
      .buffer(true);
    expect(f.text).toContain('Optom mijoz');
    expect(f.text).not.toContain('Dona mijoz');
  });

  it('so‘rovdan keyin bloklangan xodim nomidan eksport bajarilmaydi (FAILED / FORBIDDEN)', async () => {
    const a = await createAndLogin('ADMIN');
    await lead({ name: 'Maxfiy mijoz', phones: ['+998901191003'] });
    const r = await api()
      .post('/api/v1/data/exports')
      .set(bearer(a.accessToken))
      .send({ entity: 'CLIENTS' });
    await prisma.user.update({ where: { id: a.user.id }, data: { isActive: false } });
    await runExportJob(r.body.jobId);
    expect(await prisma.dataJob.findUniqueOrThrow({ where: { id: r.body.jobId } })).toMatchObject({
      status: 'FAILED',
      error: 'FORBIDDEN',
      resultFile: null,
    });
  });
});
