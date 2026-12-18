import type { Segment } from '@azauto/shared';
import { prisma } from '../../../lib/prisma.js';

/** 1-modul `Client`, `ClientPhone`, `User` jadvallari — global qidiruv uchun o'qish (7.6.2). */

export interface ClientHit {
  id: string;
  number: number;
  name: string;
  avatarUrl: string | null;
  ownerId: string | null;
  searchText: string;
}

const COLS = `c.id, c.number, c.name, c."avatarUrl", c."ownerId", c."searchText"`;

export async function clientByNumber(segment: Segment, n: number): Promise<ClientHit[]> {
  return prisma.$queryRawUnsafe<ClientHit[]>(
    `SELECT ${COLS} FROM "Client" c
     WHERE c.number = $1 AND c.segment = $2::"Segment" AND c."deletedAt" IS NULL`,
    n,
    segment,
  );
}

export async function clientsByPhoneKey(segment: Segment, key: string): Promise<ClientHit[]> {
  return prisma.$queryRawUnsafe<ClientHit[]>(
    `SELECT ${COLS} FROM "ClientPhone" p JOIN "Client" c ON c.id = p."clientId" AND c."deletedAt" IS NULL
     WHERE p.key = $1 AND p.segment = $2::"Segment" AND p."isActive"
     ORDER BY c."lastMessageAt" DESC NULLS LAST, c.id LIMIT 8`,
    key,
    segment,
  );
}

/** `searchText ILIKE '%q%'` (pg_trgm GIN). `%`, `_`, `\` ekranlanadi. */
export async function clientsByText(
  segment: Segment,
  qn: string,
  limit = 50,
): Promise<ClientHit[]> {
  const pattern = `%${qn.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  return prisma.$queryRawUnsafe<ClientHit[]>(
    `SELECT ${COLS} FROM "Client" c
     WHERE c.segment = $1::"Segment" AND c."deletedAt" IS NULL AND c."searchText" ILIKE $2 ESCAPE '\\'
     ORDER BY c."lastMessageAt" DESC NULLS LAST, c.id
     LIMIT $3`,
    segment,
    pattern,
    limit,
  );
}

/** Yakuniy mijozlar uchun asosiy telefon va mas'ul ismi: ikkita guruhlangan so'rov. */
export async function clientExtras(
  clientIds: string[],
  ownerIds: string[],
): Promise<{ phones: Map<string, string>; owners: Map<string, string> }> {
  const [phones, owners] = await Promise.all([
    clientIds.length
      ? prisma.$queryRaw<Array<{ clientId: string; e164: string }>>`
          SELECT DISTINCT ON (p."clientId") p."clientId", p.e164 FROM "ClientPhone" p
          WHERE p."clientId" = ANY(${clientIds}::uuid[])
          ORDER BY p."clientId", p."isPrimary" DESC, p.position, p.id`
      : Promise.resolve([]),
    ownerIds.length
      ? prisma.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ]);
  return {
    phones: new Map(phones.map((p) => [p.clientId, p.e164])),
    owners: new Map(owners.map((u) => [u.id, u.name])),
  };
}
