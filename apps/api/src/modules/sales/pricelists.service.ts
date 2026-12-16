import { PassThrough, type Readable } from 'node:stream';
import ExcelJS from 'exceljs';
import { priceListParams, toSearchText, type PriceListParams, type Segment } from '@azauto/shared';
import { z } from 'zod';
import { type Actor, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { esc, pdfFontFaceCss, renderHtmlToPdf } from '../../lib/pdf.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { registerPrintable } from '../../lib/registries.js';
import { emitTo, rooms } from '../../lib/socket.js';
import { localDate } from '../../lib/time.js';
import { createFileFromStream, deleteFile, signFileUrl } from '../files/files.service.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { getCurrentRate } from './fx.service.js';
import { D, money, qtyOut, rateOut, uzsToUsd, type Dec } from './money.js';
import { retailPriceFor, wholesalePriceFor, type PricedProduct } from './pricing.js';
import { textCondition } from './products.service.js';

/** Prays-list (4.13): parametrlar, hisob, worker (XLSX oqim bilan, PDF `lib/pdf` orqali). */

export const PRICELIST_JOB = 'pricelist.generate';
const BATCH = 1000;
const MAX_BYTES = 50 * 1024 * 1024;

interface Resolved extends Omit<PriceListParams, 'showUsd' | 'priceTypeCode'> {
  priceTypeCode: string;
  showUsd: boolean;
}

/** Standart qiymatlar (4.13.1): narx turi — mijozniki yoki segment bo'yicha; optomda `showUsd`. */
async function resolveParams(
  raw: PriceListParams,
  segment: Segment,
  clientId: string | null,
): Promise<Resolved> {
  let type = raw.priceTypeCode;
  if (!type && clientId) {
    const p = await prisma.clientWholesaleProfile.findUnique({
      where: { clientId },
      select: { priceType: true },
    });
    type = p?.priceType ?? undefined;
  }
  type ??= segment;
  if (type !== 'RETAIL' && type !== 'WHOLESALE') {
    const types = await getSetting('wholesale.priceTypes');
    if (!types.some((t) => t.code === type)) {
      throw new AppError('VALIDATION_ERROR', {
        details: { fields: { priceTypeCode: ['PRICE_TYPE_UNKNOWN'] } },
      });
    }
  }
  return { ...raw, priceTypeCode: type, showUsd: raw.showUsd ?? segment === 'WHOLESALE' };
}

function conditions(p: Resolved): Prisma.Sql[] {
  const c = [Prisma.sql`p."deletedAt" IS NULL`, Prisma.sql`NOT p."isHidden"`];
  if (p.brandIds.length) c.push(Prisma.sql`p."brandId" = ANY(${p.brandIds}::uuid[])`);
  if (p.qualities.length) c.push(Prisma.sql`p.quality = ANY(${p.qualities}::text[])`);
  if (p.q && p.q.length >= 2) c.push(textCondition(p.q));
  if (p.inStockOnly) c.push(Prisma.sql`p."stockTotal" - p."reservedTotal" > 0`);
  return c;
}

export async function countItems(p: Resolved): Promise<number> {
  const r = await prisma.$queryRaw<[{ n: number }]>`
    SELECT COUNT(*)::int AS n FROM "Product" p WHERE ${Prisma.join(conditions(p), ' AND ')}`;
  return r[0].n;
}

async function clientFor(actor: Actor, clientId: string) {
  const c = await prisma.client.findFirst({
    where: { id: clientId, deletedAt: null, segment: actor.segment },
    select: { id: true, name: true, segment: true },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  return c;
}

export async function countForClient(actor: Actor, clientId: string, raw: PriceListParams) {
  const c = await clientFor(actor, clientId);
  return { count: await countItems(await resolveParams(raw, c.segment, c.id)) };
}

export async function requestPriceList(actor: Actor, clientId: string, raw: PriceListParams) {
  const c = await clientFor(actor, clientId);
  const p = await resolveParams(raw, c.segment, c.id);
  if ((await countItems(p)) === 0) throw new AppError('PRICELIST_EMPTY');
  const row = await prisma.priceListFile.create({
    data: {
      kind: 'GENERATED',
      segment: c.segment,
      clientId: c.id,
      format: p.format,
      params: p as unknown as Prisma.InputJsonValue,
      createdById: actor.userId,
    },
    select: { id: true },
  });
  await getQueue(QUEUES.sales).add(
    PRICELIST_JOB,
    { id: row.id },
    { jobId: row.id, attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
  );
  return { id: row.id };
}

const fileView = (f: Prisma.PriceListFileGetPayload<object>) => ({
  id: f.id,
  kind: f.kind,
  segment: f.segment,
  clientId: f.clientId,
  format: f.format,
  params: f.params,
  status: f.status,
  itemCount: f.itemCount,
  fileId: f.fileId,
  error: f.error,
  isCurrent: f.isCurrent,
  createdById: f.createdById,
  createdAt: f.createdAt,
  finishedAt: f.finishedAt,
});

export async function clientPriceLists(actor: Actor, clientId: string) {
  await clientFor(actor, clientId);
  const rows = await prisma.priceListFile.findMany({
    where: { clientId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return { items: rows.map(fileView) };
}

async function requireFile(actor: Actor, id: string) {
  const f = await prisma.priceListFile.findUnique({ where: { id } });
  if (!f || f.segment !== actor.segment) throw new AppError('NOT_FOUND');
  return f;
}

export async function getPriceList(actor: Actor, id: string) {
  return fileView(await requireFile(actor, id));
}

export async function downloadUrl(actor: Actor, id: string) {
  const f = await requireFile(actor, id);
  if (f.status !== 'DONE' || !f.fileId) throw new AppError('PRICELIST_NOT_READY');
  return signFileUrl(f.fileId, actor, { ttlSec: 300 });
}

/** `POST /price-lists/uploaded` (admin): oldingi joriy fayl `isCurrent = false`. */
export async function saveUploaded(
  actor: Actor,
  input: { stream: Readable; name: string; segment?: Segment | undefined },
) {
  const segment = input.segment ?? actor.segment;
  const file = await createFileFromStream({
    stream: input.stream,
    name: input.name,
    purpose: 'PRICE_LIST',
    maxBytes: 20 * 1024 * 1024,
    allowedMimes: [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip',
      'text/csv',
      'text/plain',
    ],
    actor,
  });
  const format = /\.pdf$/i.test(input.name) ? 'PDF' : /\.csv$/i.test(input.name) ? 'CSV' : 'XLSX';
  const row = await prisma.$transaction(async (tx) => {
    await tx.priceListFile.updateMany({
      where: { kind: 'UPLOADED', segment, isCurrent: true },
      data: { isCurrent: false },
    });
    return tx.priceListFile.create({
      data: {
        kind: 'UPLOADED',
        segment,
        format,
        status: 'DONE',
        fileId: file.id,
        isCurrent: true,
        createdById: actor.userId,
        finishedAt: new Date(),
      },
    });
  });
  return fileView(row);
}

export async function currentUploaded(actor: Actor) {
  const f = await prisma.priceListFile.findFirst({
    where: { kind: 'UPLOADED', segment: actor.segment, isCurrent: true },
    orderBy: { createdAt: 'desc' },
  });
  return f ? fileView(f) : null;
}

// --- Worker (4.13.3) ---

interface Row {
  id: string;
  catalogNumber: string | null;
  code: string;
  name: string;
  quality: string | null;
  brandName: string | null;
  retailPrice: Dec | null;
  retailSalePrice: Dec | null;
  wholesalePriceUsd: Dec | null;
  typed: Dec | null;
  typedCurrency: 'UZS' | 'USD' | null;
  available: Dec;
  fits: string | null;
  bk: string;
  ck: string;
}

async function* readRows(p: Resolved): AsyncGenerator<Row[]> {
  let cur: { b: string; c: string; i: string } | null = null;
  const typed =
    p.priceTypeCode !== 'RETAIL' && p.priceTypeCode !== 'WHOLESALE' ? p.priceTypeCode : null;
  for (;;) {
    const rows: Row[] = await prisma.$queryRaw<Row[]>`
      SELECT p.id, p."catalogNumber", p.code, p.name, p.quality, b.name AS "brandName",
        p."retailPrice", p."retailSalePrice", p."wholesalePriceUsd",
        pp.amount AS typed, pp.currency::text AS "typedCurrency",
        p."stockTotal" - p."reservedTotal" AS available,
        ${p.showFits ? Prisma.sql`(SELECT string_agg(f."rawName", ', ' ORDER BY f."rawName") FROM "ProductFit" f WHERE f."productId" = p.id)` : Prisma.sql`NULL::text`} AS fits,
        COALESCE(b.name, '') AS bk, COALESCE(p."catalogNumber", p.code) AS ck
      FROM "Product" p LEFT JOIN "Brand" b ON b.id = p."brandId"
      LEFT JOIN "ProductPrice" pp ON pp."productId" = p.id AND pp."priceTypeCode" = ${typed ?? ''}
      WHERE ${Prisma.join(conditions(p), ' AND ')}
        ${cur ? Prisma.sql`AND (COALESCE(b.name, ''), COALESCE(p."catalogNumber", p.code), p.id) > (${cur.b}, ${cur.c}, ${cur.i}::uuid)` : Prisma.empty}
      ORDER BY COALESCE(b.name, ''), COALESCE(p."catalogNumber", p.code), p.id
      LIMIT ${BATCH}`;
    if (!rows.length) return;
    yield rows;
    const last = rows.at(-1)!;
    cur = { b: last.bk, c: last.ck, i: last.id };
    if (rows.length < BATCH) return;
  }
}

function priceOf(r: Row, p: Resolved, rate: Dec): Dec | null {
  const pp: PricedProduct = {
    id: r.id,
    retailPrice: r.retailPrice ? D(r.retailPrice) : null,
    retailSalePrice: r.retailSalePrice ? D(r.retailSalePrice) : null,
    wholesalePriceUsd: r.wholesalePriceUsd ? D(r.wholesalePriceUsd) : null,
    ...(r.typed && r.typedCurrency
      ? {
          prices: [
            { priceTypeCode: p.priceTypeCode, amount: D(r.typed), currency: r.typedCurrency },
          ],
        }
      : {}),
  };
  const res =
    p.priceTypeCode === 'RETAIL'
      ? retailPriceFor(pp)
      : wholesalePriceFor(pp, p.priceTypeCode, rate);
  return res?.unitPriceUzs ?? null;
}

async function priceTypeName(code: string, locale: 'uz' | 'ru' = 'uz'): Promise<string> {
  if (code === 'RETAIL') return locale === 'ru' ? 'Розница' : 'Chakana';
  if (code === 'WHOLESALE') return locale === 'ru' ? 'Опт' : 'Optom';
  return (await getSetting('wholesale.priceTypes')).find((t) => t.code === code)?.name ?? code;
}

function columns(p: Resolved): Array<{ key: string; title: string }> {
  return [
    { key: 'catalogNumber', title: 'Katalog raqami' },
    { key: 'name', title: 'Nomi' },
    { key: 'quality', title: 'Sifat' },
    { key: 'brand', title: 'Brend' },
    ...(p.showFits ? [{ key: 'fits', title: 'Mashinalar' }] : []),
    { key: 'priceUzs', title: "Narx (so'm)" },
    ...(p.showUsd ? [{ key: 'priceUsd', title: 'Narx ($)' }] : []),
    ...(p.showStock ? [{ key: 'stock', title: 'Qoldiq' }] : []),
  ];
}

async function writeXlsx(p: Resolved, rate: Dec, out: PassThrough): Promise<number> {
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: out, useStyles: true });
  const ws = wb.addWorksheet('Prays');
  const cols = columns(p);
  ws.columns = cols.map((c) => ({
    header: c.title,
    key: c.key,
    width: c.key === 'name' ? 45 : c.key === 'fits' ? 40 : 16,
    ...(c.key === 'priceUzs' || c.key === 'priceUsd' ? { style: { numFmt: '#,##0.00' } } : {}),
    ...(c.key === 'stock' ? { style: { numFmt: '#,##0.###' } } : {}),
  }));
  let n = 0;
  for await (const batch of readRows(p)) {
    for (const r of batch) {
      const price = priceOf(r, p, rate);
      ws.addRow({
        catalogNumber: r.catalogNumber ?? r.code,
        name: r.name,
        quality: r.quality ?? '',
        brand: r.brandName ?? '',
        fits: r.fits ?? '',
        // Narx ustunlari son formatida (saralash va hisoblash uchun, 4.13.3).
        priceUzs: price ? Number(price.toFixed(2)) : null,
        priceUsd: price ? Number(uzsToUsd(price, rate).toFixed(2)) : null,
        stock: Number(D(r.available).toFixed(3)),
      }).commit();
      n += 1;
    }
  }
  ws.commit();
  await wb.commit();
  return n;
}

/** Prays HTML (A4, ustun sarlavhasi har sahifada — `thead`). `registerPrintable('PRICE_LIST')`. */
export async function buildPriceListHtml(input: {
  params: Resolved;
  rate: Dec;
  clientName: string | null;
  date: string;
}): Promise<{ html: string; count: number }> {
  const p = input.params;
  const [company, logo, typeName] = await Promise.all([
    getSetting('company.name'),
    getSetting('company.logoUrl'),
    priceTypeName(p.priceTypeCode),
  ]);
  const cols = columns(p);
  const body: string[] = [];
  let n = 0;
  for await (const batch of readRows(p)) {
    for (const r of batch) {
      const price = priceOf(r, p, input.rate);
      const cell: Record<string, string> = {
        catalogNumber: esc(r.catalogNumber ?? r.code),
        name: esc(r.name),
        quality: esc(r.quality ?? ''),
        brand: esc(r.brandName ?? ''),
        fits: esc(r.fits ?? ''),
        priceUzs: price ? money(price) : '—',
        priceUsd: price ? money(uzsToUsd(price, input.rate)) : '—',
        stock: qtyOut(r.available),
      };
      body.push(`<tr>${cols.map((c) => `<td class="${c.key}">${cell[c.key]}</td>`).join('')}</tr>`);
      n += 1;
    }
  }
  // Logotip faqat `data:` URI bo'lsa chiqadi: PDF dvigatelida tarmoq yopiq (lib/pdf).
  const logoHtml =
    typeof logo === 'string' && logo.startsWith('data:')
      ? `<img src="${esc(logo)}" class="logo">`
      : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
${pdfFontFaceCss()}
body{font-family:'Noto Sans',sans-serif;font-size:9px;color:#111;margin:0}
.head{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
.logo{max-height:40px}
h1{font-size:14px;margin:0}
table{width:100%;border-collapse:collapse}
thead{display:table-header-group}
tr{page-break-inside:avoid}
th,td{border:1px solid #bbb;padding:2px 4px;text-align:left;vertical-align:top}
th{background:#eee}
td.priceUzs,td.priceUsd,td.stock{text-align:right;white-space:nowrap}
</style></head><body>
<div class="head"><div><h1>${esc(company)}</h1>
<div>${esc(input.date)} · ${esc(typeName)}${input.clientName ? ` · ${esc(input.clientName)}` : ''} · 1 USD = ${rateOut(input.rate)}</div></div>${logoHtml}</div>
<table><thead><tr>${cols.map((c) => `<th>${esc(c.title)}</th>`).join('')}</tr></thead><tbody>
${body.join('\n')}
</tbody></table></body></html>`;
  return { html, count: n };
}

const fileNameOf = (clientName: string | null, date: string, ext: string) =>
  `prays_${(toSearchText(clientName ?? '') || 'mijoz').replace(/\s+/g, '_').slice(0, 60)}_${date}.${ext}`;

/**
 * `pricelist.generate` ishi. Idempotent: holat `DONE` bo'lsa o'tkaziladi. To'xtab qolgan ish
 * (`RUNNING`da qolgan, BullMQ qayta ishga tushirgan) yangidan tayyorlanadi: `DONE`ni faqat bitta
 * urinish yozadi (shartli yangilash), u oldingi urinishlar qoldirgan fayllarni o'chiradi; kech
 * qolgan urinish o'z faylini o'chiradi — egasiz fayl qolmaydi.
 */
export async function processPriceListJob(id: string): Promise<void> {
  const row = await prisma.priceListFile.findUnique({ where: { id } });
  if (!row || row.status === 'DONE' || row.kind !== 'GENERATED') return;
  await prisma.priceListFile.update({ where: { id }, data: { status: 'RUNNING', error: null } });
  try {
    const params = row.params as unknown as Resolved;
    const client = row.clientId
      ? await prisma.client.findUnique({ where: { id: row.clientId }, select: { name: true } })
      : null;
    const rate = (await getCurrentRate()).rate;
    const date = localDate(new Date(), await getCompanyTimezone());
    const actor: ServiceActor = { type: 'SYSTEM', ruleKey: 'pricelist', userId: row.createdById };
    let itemCount: number;
    let fileId: string;
    if (row.format === 'XLSX') {
      const out = new PassThrough();
      const saving = createFileFromStream({
        stream: out,
        name: fileNameOf(client?.name ?? null, date, 'xlsx'),
        purpose: 'PRICE_LIST',
        maxBytes: MAX_BYTES,
        actor,
        clientId: row.clientId,
        ownerType: 'PRICE_LIST',
        ownerId: id,
      });
      const [n, f] = await Promise.all([
        writeXlsx(params, rate, out).catch((err: unknown) => {
          out.destroy(err as Error);
          throw err;
        }),
        saving,
      ]);
      itemCount = n;
      fileId = f.id;
    } else {
      const { html, count } = await buildPriceListHtml({
        params,
        rate,
        clientName: client?.name ?? null,
        date,
      });
      const pdf = await renderHtmlToPdf({ html, pageSize: 'A4' });
      const f = await createFileFromStream({
        stream: pdf,
        name: fileNameOf(client?.name ?? null, date, 'pdf'),
        purpose: 'PRICE_LIST',
        maxBytes: MAX_BYTES,
        actor,
        clientId: row.clientId,
        ownerType: 'PRICE_LIST',
        ownerId: id,
      });
      itemCount = count;
      fileId = f.id;
    }
    const done = await prisma.priceListFile.updateMany({
      where: { id, status: { not: 'DONE' } },
      data: { status: 'DONE', itemCount, fileId, finishedAt: new Date() },
    });
    if (done.count === 0) {
      // Boshqa urinish allaqachon tugatgan: bu nusxa ortiqcha.
      await deleteFile(fileId);
      return;
    }
    // Oldingi (to'xtab qolgan) urinishlarning fayllari — endi egasiz.
    await prisma.file.updateMany({
      where: { ownerType: 'PRICE_LIST', ownerId: id, id: { not: fileId }, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    emitTo([rooms.user(row.createdById)], 'pricelist.ready', { id, clientId: row.clientId });
  } catch (err) {
    await prisma.priceListFile.updateMany({
      where: { id, status: { not: 'DONE' } },
      data: {
        status: 'FAILED',
        error: err instanceof AppError ? err.code : 'GENERATION_FAILED',
        finishedAt: new Date(),
      },
    });
    throw err;
  }
}

registerPrintable({
  type: 'PRICE_LIST',
  permission: 'priceLists.create',
  paramsSchema: priceListParams.extend({ clientId: z.uuid().nullish() }),
  async build(params, ctx) {
    const resolved = await resolveParams(params, ctx.segment, params.clientId ?? null);
    const client = params.clientId
      ? await prisma.client.findUnique({ where: { id: params.clientId }, select: { name: true } })
      : null;
    const date = localDate(new Date(), await getCompanyTimezone());
    const { html } = await buildPriceListHtml({
      params: resolved,
      rate: (await getCurrentRate()).rate,
      clientName: client?.name ?? null,
      date,
    });
    return { html, filename: fileNameOf(client?.name ?? null, date, 'pdf'), pageSize: 'A4' };
  },
});
