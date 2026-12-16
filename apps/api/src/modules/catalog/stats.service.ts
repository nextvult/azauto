import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';

/** `GET /catalog/stats` (8.9.4): Redis'da 60 soniya kesh, yozuvda bekor qilinadi. */

const KEY = 'catalog:stats';

export interface CatalogStats {
  factoryRows: number;
  cards: number;
  oeLinks: number;
  translation: { done: number; total: number };
  importedAt: string | null;
}

export async function invalidateStats(): Promise<void> {
  await redis.del(KEY);
}

export async function getStats(): Promise<CatalogStats> {
  const cached = await redis.get(KEY);
  if (cached) return JSON.parse(cached) as CatalogStats;
  const [rows] = await prisma.$queryRaw<
    Array<{
      factory: bigint;
      translated: bigint;
      cards: bigint;
      links: bigint;
      importedAt: Date | null;
    }>
  >`
    SELECT
      (SELECT count(*) FROM "CatalogFactoryRow" WHERE NOT "isDeleted") AS factory,
      (SELECT count(*) FROM "CatalogFactoryRow" WHERE NOT "isDeleted" AND "vehicleLatin" IS NOT NULL) AS translated,
      (SELECT count(*) FROM "CatalogCard" WHERE "deletedAt" IS NULL) AS cards,
      (SELECT count(*) FROM "CatalogOeLink") AS links,
      (SELECT max("finishedAt") FROM "CatalogImportJob" WHERE status = 'DONE') AS "importedAt"`;
  const s: CatalogStats = {
    factoryRows: Number(rows!.factory),
    cards: Number(rows!.cards),
    oeLinks: Number(rows!.links),
    translation: { done: Number(rows!.translated), total: Number(rows!.factory) },
    importedAt: rows!.importedAt ? rows!.importedAt.toISOString() : null,
  };
  await redis.set(KEY, JSON.stringify(s), 'EX', 60);
  return s;
}
