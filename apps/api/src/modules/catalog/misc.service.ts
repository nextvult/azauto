import { normalizeCode, type CatalogClientTextBody } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { productLookup } from '../sales/sales.contract.js';
import { D, formatUzs } from '../sales/money.js';
import { getSetting } from '../settings/settings.service.js';
import { listCodeTypes } from './codeTypes.service.js';
import { loadRows } from './views.js';

/** Brend va mashina takliflari, pozitsiyalar, mijoz uchun matn (8.9.5, 8.9.9). */

const BRANDS_KEY = 'catalog:brands';

/** `GET /catalog/brands?q=`: kartochka brendlari va 4-modul brendlari, 5 daqiqa kesh. */
export async function brandSuggestions(q: string): Promise<string[]> {
  let all: string[];
  const cached = await redis.get(BRANDS_KEY);
  if (cached) all = JSON.parse(cached) as string[];
  else {
    const rows = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT DISTINCT brand AS name FROM "CatalogCode" WHERE kind = 'BRAND' AND brand IS NOT NULL
      UNION SELECT DISTINCT "targetBrand" FROM "CatalogOeLink" WHERE "targetBrand" IS NOT NULL
      UNION SELECT name FROM "Brand"`;
    const seen = new Map<string, string>();
    for (const r of rows)
      if (!seen.has(r.name.toLowerCase())) seen.set(r.name.toLowerCase(), r.name);
    all = [...seen.values()].sort((a, b) => a.localeCompare(b));
    await redis.set(BRANDS_KEY, JSON.stringify(all), 'EX', 300);
  }
  const s = q.trim().toLowerCase();
  return (s ? all.filter((b) => b.toLowerCase().includes(s)) : all).slice(0, 20);
}

/** `GET /catalog/vehicle-suggestions?q=` (kamida 2 belgi, ≤ 20). */
export async function vehicleSuggestions(q: string): Promise<string[]> {
  const s = q.trim();
  if (s.length < 2) return [];
  const like = `%${s.replace(/[%_\\]/g, '\\$&')}%`;
  const [rows, products] = await Promise.all([
    prisma.$queryRaw<Array<{ v: string }>>`
      (SELECT DISTINCT "vehicleLatin" AS v FROM "CatalogFactoryRow"
        WHERE NOT "isDeleted" AND "vehicleLatin" ILIKE ${like} LIMIT 20)
      UNION
      (SELECT DISTINCT v FROM "CatalogCard", unnest(vehicles) AS v WHERE "deletedAt" IS NULL AND v ILIKE ${like} LIMIT 20)`,
    productLookup.vehicleNames(s, 20),
  ]);
  const seen = new Map<string, string>();
  for (const v of [...rows.map((r) => r.v), ...products])
    if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
  return [...seen.values()].sort((a, b) => a.localeCompare(b)).slice(0, 20);
}

export async function positions() {
  return getSetting('catalog.positions');
}

/** `POST /catalog/client-text` (8.9.9): server hech narsa yubormaydi, faqat matn. */
export async function clientText(actor: Actor, body: CatalogClientTextBody) {
  const client = await prisma.client.findUnique({
    where: { id: body.clientId },
    select: { locale: true, segment: true, deletedAt: true },
  });
  if (!client || client.deletedAt || client.segment !== actor.segment)
    throw new AppError('CLIENT_NOT_FOUND');
  const locale = client.locale === 'ru' ? 'ru' : 'uz';
  const loaded = await loadRows(
    body.kind === 'CARD' ? [body.id] : [],
    body.kind === 'FACTORY' ? [body.id] : [],
    {
      segment: actor.segment,
      withProducts: true,
    },
  );
  const row = body.kind === 'CARD' ? loaded.cards.get(body.id) : loaded.factory.get(body.id);
  if (!row) throw new AppError(body.kind === 'CARD' ? 'CATALOG_CARD_NOT_FOUND' : 'NOT_FOUND');
  const [tpls, poss, types] = await Promise.all([
    getSetting('catalog.clientTextTemplates'),
    getSetting('catalog.positions'),
    listCodeTypes(),
  ]);
  const tpl = tpls[locale];
  const pos = poss.find((p) => p.code === row.positionCode);
  const vehicle =
    'vehicles' in row ? row.vehicles.join(', ') : (row.vehicleLatin ?? row.vehicleOriginal);
  const norm = normalizeCode(body.code.value);
  const product = row.products.find((p) => p.catalogNorm === norm) ?? row.products[0];
  const typeName =
    body.code.brand ?? types.find((t) => t.key === body.code.type)?.name ?? body.code.type ?? '';
  const inStock = !!product && D(product.available).greaterThan(0);
  const vars: Record<string, string> = {
    codeType: typeName,
    code: body.code.value,
    position: pos ? (locale === 'ru' ? pos.nameRu : pos.nameUz) : '',
    vehicle,
    price: product?.priceUzs ? formatUzs(product.priceUzs) : '—',
    stockLine: inStock ? tpl.stockLineYes : tpl.stockLineNo,
  };
  const text = tpl.body
    .replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
  return { text, locale };
}
