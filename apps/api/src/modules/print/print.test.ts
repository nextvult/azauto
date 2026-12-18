import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Worker } from 'bullmq';
import { z } from 'zod';
import { closePdfBrowser } from '../../lib/pdf.js';
import { prisma } from '../../lib/prisma.js';
import { registerPrintable } from '../../lib/registries.js';
import { workDir } from '../../lib/storage.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { startM7TestWorkers } from '../../../test/m7.js';
import { seedSales, settings } from '../../../test/sales.js';
import { cleanupPrintFiles } from '../cleanup/cleanup.service.js';
import { printConfig, runPrintJob } from './print.service.js';
import { rulesBodyToHtml } from './templates/rulesBook.js';

/** 7-modul: chop etish (7.10, 7.19 «Chop etish»). */

let workers: Worker[] = [];
let server: Server;
let hits = 0;
let port = 0;
const offs: Array<() => void> = [];
let hang: () => void = () => undefined;

beforeAll(async () => {
  workers = startM7TestWorkers();
  server = createServer((_req, res) => {
    hits += 1;
    res.end('x');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
  offs.push(
    registerPrintable({
      type: 'TEST_DOC',
      permission: 'orders.create',
      paramsSchema: z.object({ text: z.string().max(100) }).strict(),
      build: (p) =>
        Promise.resolve({
          html: `<!doctype html><html><body><p>${p.text}</p>
            <img src="http://127.0.0.1:${port}/img.png">
            <link rel="stylesheet" href="http://127.0.0.1:${port}/s.css">
            <script>fetch('http://127.0.0.1:${port}/js')</script></body></html>`,
          filename: 'test.pdf',
        }),
    }),
    registerPrintable({
      type: 'TEST_HANG',
      permission: 'orders.create',
      paramsSchema: z.object({}).strict(),
      build: () =>
        new Promise((_, reject) => {
          hang = () => reject(new Error('to‘xtatildi'));
        }),
    }),
  );
});
afterAll(async () => {
  offs.forEach((f) => f());
  hang();
  server.close();
  await closePdfBrowser();
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedSales();
  printConfig.timeoutMs = 30_000;
});

/** PDF ichidagi siqilgan oqimlardan ToUnicode jadvallari (shrift qaysi belgilarni chiqaradi). */
function pdfUnicode(buf: Buffer): string {
  const s = buf.toString('latin1');
  let out = '';
  const re = /(?<!end)stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const start = m.index + m[0].length;
    const end = s.indexOf('endstream', start);
    if (end < 0) break;
    try {
      out += inflateSync(buf.subarray(start, end)).toString('latin1');
    } catch {
      /* siqilmagan yoki boshqa format */
    }
    re.lastIndex = end;
  }
  return out.toUpperCase();
}

async function create(token: string, body: Record<string, unknown>) {
  return api().post('/api/v1/print/jobs').set(bearer(token)).send(body);
}

describe('chop etish', () => {
  it('RULES_BOOK PDF: oʻ gʻ va ruscha harflar shriftda bor; bo‘sh matn → 400', async () => {
    const a = await createAndLogin('ADMIN');
    const empty = await create(a.accessToken, { type: 'RULES_BOOK' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('PRINT_RULES_BOOK_EMPTY');
    await settings({
      'print.rulesBook': {
        uz: {
          title: 'Qoidalar',
          body: '# Boʻlim\n- Oʻzaro hurmat\n- Gʻamxoʻrlik\n\nОбычный текст: Жёлтый',
        },
        ru: { title: '', body: '' },
      },
    });
    const r = await create(a.accessToken, { type: 'RULES_BOOK', locale: 'uz' });
    expect(r.status).toBe(202);
    // Ruscha bo'limi bo'sh → 400.
    expect((await create(a.accessToken, { type: 'RULES_BOOK', locale: 'ru' })).status).toBe(400);
    expect(await runPrintJob(r.body.jobId)).toEqual({ status: 'DONE' });
    const f = await api()
      .get(`/api/v1/print/jobs/${r.body.jobId}/file`)
      .set(bearer(a.accessToken))
      .buffer(true);
    expect(f.status).toBe(200);
    expect(f.headers['content-type']).toBe('application/pdf');
    const pdf = f.body as Buffer;
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const uni = pdfUnicode(pdf);
    expect(uni).toContain('02BB'); // ʻ
    expect(uni).toContain('0416'); // Ж
    expect(uni).toContain('0451'); // ё
    const j = await api().get(`/api/v1/print/jobs/${r.body.jobId}`).set(bearer(a.accessToken));
    expect(j.body).toMatchObject({ status: 'DONE', type: 'RULES_BOOK', locale: 'uz', error: null });
  });

  it('<script> va tashqi <img> ekranlanadi/bloklanadi: PDF yasashda tashqi so‘rov yo‘q', async () => {
    expect(rulesBodyToHtml('<script>alert(1)</script>\n<img src="http://x/y.png">')).toBe(
      '<p>&lt;script&gt;alert(1)&lt;/script&gt;<br>&lt;img src=&quot;http://x/y.png&quot;&gt;</p>',
    );
    const op = await createAndLogin('OPERATOR');
    hits = 0;
    const r = await create(op.accessToken, { type: 'TEST_DOC', params: { text: 'salom' } });
    expect(r.status).toBe(202);
    expect(await runPrintJob(r.body.jobId)).toEqual({ status: 'DONE' });
    expect(hits).toBe(0);
  });

  it('30 s dan oshgan ish FAILED/PRINT_RENDER_FAILED, brauzer qayta ochiladi, keyingi ish ishlaydi', async () => {
    const op = await createAndLogin('OPERATOR');
    printConfig.timeoutMs = 300;
    const r = await create(op.accessToken, { type: 'TEST_HANG' });
    expect(await runPrintJob(r.body.jobId)).toEqual({
      status: 'FAILED',
      error: 'PRINT_RENDER_FAILED',
    });
    expect(await prisma.printJob.findUniqueOrThrow({ where: { id: r.body.jobId } })).toMatchObject({
      status: 'FAILED',
      error: 'PRINT_RENDER_FAILED',
      file: null,
    });
    printConfig.timeoutMs = 30_000;
    const r2 = await create(op.accessToken, { type: 'TEST_DOC', params: { text: 'keyingi' } });
    expect(await runPrintJob(r2.body.jobId)).toEqual({ status: 'DONE' });
    // FAILED ish fayli yo'q → 404.
    expect(
      (await api().get(`/api/v1/print/jobs/${r.body.jobId}/file`).set(bearer(op.accessToken)))
        .status,
    ).toBe(404);
  });

  it('boshqa xodimning PDF’i 403; muddati o‘tgan fayl 410; tayyor emas 409; parallel claim bir marta', async () => {
    const op = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    const r = await create(op.accessToken, { type: 'TEST_DOC', params: { text: 'x' } });
    expect(
      (await api().get(`/api/v1/print/jobs/${r.body.jobId}/file`).set(bearer(op.accessToken)))
        .status,
    ).toBe(409);
    const [x, y] = await Promise.all([runPrintJob(r.body.jobId), runPrintJob(r.body.jobId)]);
    expect([x, y].filter((v) => v === null)).toHaveLength(1);
    expect(await runPrintJob(r.body.jobId)).toBeNull();
    expect(
      (await api().get(`/api/v1/print/jobs/${r.body.jobId}`).set(bearer(op2.accessToken))).status,
    ).toBe(403);
    expect(
      (await api().get(`/api/v1/print/jobs/${r.body.jobId}/file`).set(bearer(op2.accessToken)))
        .status,
    ).toBe(403);
    expect(
      (await api().get(`/api/v1/print/jobs/${r.body.jobId}/file`).set(bearer(a.accessToken)))
        .status,
    ).toBe(200);
    // Muddati o'tdi: tozalash faylni o'chiradi → 410.
    const file = join(workDir('print'), `${r.body.jobId}.pdf`);
    expect(existsSync(file)).toBe(true);
    expect(await cleanupPrintFiles(new Date(Date.now() + 8 * 86_400_000))).toBe(1);
    expect(existsSync(file)).toBe(false);
    const gone = await api()
      .get(`/api/v1/print/jobs/${r.body.jobId}/file`)
      .set(bearer(op.accessToken));
    expect(gone.status).toBe(410);
    expect(gone.body.error.code).toBe('PRINT_FILE_EXPIRED');
    // Faol (PENDING) ish tozalanmaydi.
    const p = await create(op.accessToken, { type: 'TEST_DOC', params: { text: 'y' } });
    await cleanupPrintFiles(new Date(Date.now() + 365 * 86_400_000));
    expect(await prisma.printJob.findUnique({ where: { id: p.body.jobId } })).not.toBeNull();
  });

  it('ruxsat va 400: RULES_BOOK settings.read siz 403; noma’lum tur 400; params xato 400; types ro‘yxati', async () => {
    const op = await createAndLogin('OPERATOR');
    await settings({
      'print.rulesBook': { uz: { title: '', body: 'x' }, ru: { title: '', body: 'y' } },
    });
    expect((await create(op.accessToken, { type: 'RULES_BOOK' })).status).toBe(403);
    const unk = await create(op.accessToken, { type: 'NOPE' });
    expect(unk.status).toBe(400);
    expect(unk.body.error.code).toBe('PRINT_TYPE_UNKNOWN');
    const bad = await create(op.accessToken, { type: 'TEST_DOC', params: { text: 1 } });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.fields).toHaveProperty('params.text');
    expect((await create(op.accessToken, { type: 'TEST_DOC', extra: 1 })).status).toBe(400);
    expect((await api().get('/api/v1/print/jobs/abc').set(bearer(op.accessToken))).status).toBe(
      400,
    );
    const t = await api().get('/api/v1/print/types').set(bearer(op.accessToken));
    const types = t.body.items.map((x: { type: string }) => x.type);
    expect(types).toContain('TEST_DOC');
    expect(types).not.toContain('RULES_BOOK');
    expect((await api().get('/api/v1/print/types')).status).toBe(401);
  });
});
