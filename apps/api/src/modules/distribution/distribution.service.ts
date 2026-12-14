import { randomUUID } from 'node:crypto';
import type { DistributionPutBody, Segment } from '@azauto/shared';
import { metaOf, type Actor, type ServiceActor } from '../../lib/actor.js';
import { validationError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { prisma, transaction, type Db, type Prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { shift } from '../../lib/shift.js';
import { writeAudit } from '../audit/audit.service.js';
import { openUnsorted } from '../deals/deals.service.js';
import { claimOwner, recordAssigned } from '../deals/ingest.service.js';
import { listSegmentStaff } from '../users/users.service.js';

/** Taqsimlash (1.9.4, 1.9.5). */

export interface Member {
  userId: string;
  receivesLeads: boolean;
}

export const DISTRIBUTION_LOOKBACK_DAYS = 3;
export const DISTRIBUTION_BATCH = 200;
export const LOCK_TTL_MS = 90_000;
export const lockKey = (segment: Segment) => `lock:distribution:${segment}`;

function parseMembers(v: unknown): Member[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (m): m is Member => !!m && typeof m === 'object' && typeof (m as Member).userId === 'string',
  );
}

async function loadConfig(segment: Segment, db: Db = prisma) {
  return (
    (await db.distributionConfig.findUnique({ where: { segment } })) ?? {
      segment,
      mode: 'FIRST_REPLY' as const,
      members: [],
      lastAssignedUserId: null,
      version: 0,
      updatedAt: null,
    }
  );
}

/**
 * `getDistributionMembers` (S.3.2): faqat segmentga mos roldagi faol xodimlar, `userId`
 * tartibida. Sozlamada yo'q (yangi) xodim avtomatik a'zo (`receivesLeads = true`, 1.9.4);
 * o'chirilgan yoki faolsizlantirilgan xodim ro'yxatga kirmaydi.
 */
export async function getDistributionMembers(segment: Segment, db: Db = prisma): Promise<Member[]> {
  const [cfg, staff] = await Promise.all([loadConfig(segment, db), listSegmentStaff(segment, db)]);
  const stored = new Map(parseMembers(cfg.members).map((m) => [m.userId, m.receivesLeads]));
  return staff
    .map((u) => ({ userId: u.id, receivesLeads: stored.get(u.id) ?? true }))
    .sort((a, b) => (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
}

export async function getDistribution(segment: Segment) {
  const [cfg, members, staff] = await Promise.all([
    loadConfig(segment),
    getDistributionMembers(segment),
    listSegmentStaff(segment),
  ]);
  const onShift = new Set(await shift.filterOnShift(members.map((m) => m.userId)));
  const names = new Map(staff.map((u) => [u.id, u.name]));
  return {
    segment,
    mode: cfg.mode,
    lastAssignedUserId: cfg.lastAssignedUserId,
    version: cfg.version,
    members: members.map((m) => ({
      ...m,
      name: names.get(m.userId) ?? null,
      onShiftNow: onShift.has(m.userId),
    })),
  };
}

export async function saveDistribution(actor: Actor, body: DistributionPutBody) {
  const segment = actor.segment;
  const staff = new Set((await listSegmentStaff(segment)).map((u) => u.id));
  for (const [i, m] of body.members.entries()) {
    if (!staff.has(m.userId))
      throw validationError({ [`members.${i}.userId`]: ['NOT_SEGMENT_STAFF'] });
  }
  await transaction(async (tx) => {
    const before = await loadConfig(segment, tx);
    const data = { mode: body.mode, members: body.members as unknown as Prisma.InputJsonValue };
    await tx.distributionConfig.upsert({
      where: { segment },
      create: { segment, ...data },
      update: { ...data, version: { increment: 1 } },
    });
    await writeAudit(tx, metaOf(actor), {
      action: 'distribution.update',
      entityType: 'DistributionConfig',
      entityId: segment,
      before: { mode: before.mode, members: before.members },
      after: { mode: body.mode, members: body.members },
    });
  });
  return getDistribution(segment);
}

/** 0-modul `user.*` hodisalari (1.9.4): ro'yxat sozlamasini tozalash yoki yangi a'zo qo'shish. */
export async function syncMemberForUser(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, isActive: true, deletedAt: true },
  });
  const configs = await prisma.distributionConfig.findMany();
  for (const segment of ['RETAIL', 'WHOLESALE'] as const) {
    const cfg = configs.find((c) => c.segment === segment);
    const list = parseMembers(cfg?.members);
    const isStaff =
      !!user &&
      user.isActive &&
      !user.deletedAt &&
      (await listSegmentStaff(segment)).some((u) => u.id === userId);
    const has = list.some((m) => m.userId === userId);
    let next: Member[] | null = null;
    if (isStaff && !has) next = [...list, { userId, receivesLeads: true }];
    if (!isStaff && has) next = list.filter((m) => m.userId !== userId);
    if (!next) continue;
    await prisma.distributionConfig.upsert({
      where: { segment },
      create: { segment, members: next as unknown as Prisma.InputJsonValue },
      update: { members: next as unknown as Prisma.InputJsonValue },
    });
  }
}

// --- 1.9.5 Navbat bilan taqsimlash ---

export interface DistributionRun {
  skipped?: 'LOCKED' | 'MODE' | 'NO_CANDIDATES';
  assigned: Record<string, string[]>;
  moved: number;
}

async function withLock<T>(segment: Segment, fn: () => Promise<T>): Promise<T | null> {
  const token = randomUUID();
  const ok = await redis.set(lockKey(segment), token, 'PX', LOCK_TTL_MS, 'NX');
  if (!ok) return null;
  try {
    return await fn();
  } finally {
    // Faqat o'z qulfimizni bo'shatamiz.
    await redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      1,
      lockKey(segment),
      token,
    );
  }
}

export async function runRoundRobin(segment: Segment, now = new Date()): Promise<DistributionRun> {
  const result = await withLock(segment, () => distribute(segment, now));
  return result ?? { skipped: 'LOCKED', assigned: {}, moved: 0 };
}

async function distribute(segment: Segment, now: Date): Promise<DistributionRun> {
  const out: DistributionRun = { assigned: {}, moved: 0 };
  const cfg = await loadConfig(segment);
  if (cfg.mode !== 'ROUND_ROBIN') return { ...out, skipped: 'MODE' };

  // 1. Nomzodlar: `receivesLeads`, faol, hozir smenada; `userId` tartibida.
  const members = (await getDistributionMembers(segment)).filter((m) => m.receivesLeads);
  const onShift = new Set(
    await shift.filterOnShift(
      members.map((m) => m.userId),
      now,
    ),
  );
  const candidates = members.map((m) => m.userId).filter((id) => onShift.has(id));
  if (!candidates.length) return { ...out, skipped: 'NO_CANDIDATES' };

  // 2. Navbatdagilar: `UNSORTED` va mas'ulsiz `OPEN`, oxirgi 3 kun, eng eskisi birinchi.
  const since = new Date(now.getTime() - DISTRIBUTION_LOOKBACK_DAYS * 86_400_000);
  const queue = await prisma.deal.findMany({
    where: {
      segment,
      lastActivityAt: { gte: since },
      client: { deletedAt: null },
      OR: [{ status: 'UNSORTED' }, { status: 'OPEN', client: { ownerId: null } }],
    },
    orderBy: [{ lastActivityAt: 'asc' }, { id: 'asc' }],
    take: DISTRIBUTION_BATCH,
    select: {
      id: true,
      clientId: true,
      segment: true,
      status: true,
      stageId: true,
      client: { select: { ownerId: true } },
    },
  });

  let last = cfg.lastAssignedUserId;
  const actor: ServiceActor = { type: 'SYSTEM', ruleKey: 'distribution.round_robin' };
  for (const d of queue) {
    try {
      await transaction(async (tx) => {
        const fresh = await tx.client.findUnique({
          where: { id: d.clientId },
          select: { ownerId: true },
        });
        const deal = { ...d, status: d.status };
        if (fresh?.ownerId) {
          // 3. Mas'ul bor: faqat 1-bosqichga.
          if (await openUnsorted(tx, deal, actor, { segment, ownerId: fresh.ownerId })) out.moved++;
          return;
        }
        const idx = last ? candidates.findIndex((id) => id > last!) : 0;
        const next = candidates[idx === -1 ? 0 : idx]!;
        if ((await claimOwner(tx, d.clientId, next)) !== 1) return;
        await openUnsorted(tx, deal, actor, { segment, ownerId: next });
        await recordAssigned(tx, {
          client: { id: d.clientId, segment },
          from: null,
          to: next,
          via: 'ROUND_ROBIN',
          actor,
          dealId: d.id,
        });
        await tx.distributionConfig.upsert({
          where: { segment },
          create: { segment, mode: 'ROUND_ROBIN', lastAssignedUserId: next },
          update: { lastAssignedUserId: next },
        });
        last = next;
        (out.assigned[next] ??= []).push(d.clientId);
      });
    } catch (err) {
      logger.error({ err, dealId: d.id }, 'taqsimlash: murojaat berilmadi');
    }
  }
  return out;
}
