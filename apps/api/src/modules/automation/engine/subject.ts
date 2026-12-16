import type { FiringReason, Segment, StageRole } from '@azauto/shared';
import { prisma, type Db } from '../../../lib/prisma.js';
import { shift } from '../../../lib/shift.js';
import { getDistributionMembers } from '../../distribution/distribution.service.js';
import { getClientTaskState } from '../../tasks/auto.service.js';
import { listActiveWithPermission, listSegmentStaff } from '../../users/users.service.js';
import { getState, type ClientState } from './projection.js';

/**
 * Qoida shartlari uchun mijoz «surati» (1-modul jadvallarini faqat o'qish, 6.13 izohi) va umumiy
 * istisnolar (6.5.1), qabul qiluvchilar (6.5.3).
 */

export interface SubjectDeal {
  id: string;
  status: 'UNSORTED' | 'OPEN' | 'WON' | 'LOST' | 'SPAM';
  stageId: string | null;
  stageRole: StageRole | null;
  stagePosition: number | null;
  createdAt: Date;
  stageChangedAt: Date | null;
  stageChangedManuallyAt: Date | null;
  closedAt: Date | null;
}

export interface Subject {
  client: {
    id: string;
    name: string;
    segment: Segment;
    ownerId: string | null;
    isBlocked: boolean;
    isHiddenNumberBucket: boolean;
    deletedAt: Date | null;
    pausedUntil: Date | null;
    locale: string;
  };
  phones: string[];
  vehicles: Array<{ id: string; model: string }>;
  /** Faol murojaat (`UNSORTED`/`OPEN`/`SPAM`) yoki `null`. */
  deal: SubjectDeal | null;
  state: ClientState | null;
}

const dealSelect = {
  id: true,
  status: true,
  stageId: true,
  createdAt: true,
  stageChangedAt: true,
  stageChangedManuallyAt: true,
  closedAt: true,
  stage: { select: { role: true, position: true } },
} as const;

type DealRow = {
  id: string;
  status: SubjectDeal['status'];
  stageId: string | null;
  createdAt: Date;
  stageChangedAt: Date | null;
  stageChangedManuallyAt: Date | null;
  closedAt: Date | null;
  stage: { role: StageRole | null; position: number } | null;
};

export const toSubjectDeal = (d: DealRow): SubjectDeal => ({
  id: d.id,
  status: d.status,
  stageId: d.stageId,
  stageRole: d.stage?.role ?? null,
  stagePosition: d.stage?.position ?? null,
  createdAt: d.createdAt,
  stageChangedAt: d.stageChangedAt,
  stageChangedManuallyAt: d.stageChangedManuallyAt,
  closedAt: d.closedAt,
});

export async function loadDeal(dealId: string, db: Db = prisma): Promise<SubjectDeal | null> {
  const d = (await db.deal.findUnique({ where: { id: dealId }, select: dealSelect })) as DealRow | null;
  return d ? toSubjectDeal(d) : null;
}

export async function loadSubject(clientId: string, db: Db = prisma): Promise<Subject | null> {
  const c = await db.client.findUnique({
    where: { id: clientId },
    select: {
      id: true,
      name: true,
      segment: true,
      ownerId: true,
      isBlocked: true,
      isHiddenNumberBucket: true,
      deletedAt: true,
      pausedUntil: true,
      locale: true,
      phones: {
        where: { isActive: true },
        select: { e164: true },
        orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }],
      },
      vehicles: { select: { id: true, model: true } },
      deals: {
        where: { status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
        select: dealSelect,
        take: 1,
      },
    },
  });
  if (!c) return null;
  const [state, owner] = await Promise.all([
    getState(clientId, db),
    c.ownerId
      ? db.user.findFirst({
          where: { id: c.ownerId, isActive: true, deletedAt: null },
          select: { id: true },
        })
      : null,
  ]);
  const ownerActive = !!owner;
  return {
    client: {
      id: c.id,
      name: c.name,
      segment: c.segment,
      ownerId: ownerActive ? c.ownerId : null,
      isBlocked: c.isBlocked,
      isHiddenNumberBucket: c.isHiddenNumberBucket,
      deletedAt: c.deletedAt,
      pausedUntil: c.pausedUntil,
      locale: c.locale,
    },
    phones: c.phones.map((p) => p.e164),
    vehicles: c.vehicles.map((v) => ({ id: v.id, model: v.model })),
    deal: c.deals[0] ? toSubjectDeal(c.deals[0] as DealRow) : null,
    state,
  };
}

/** 6.5.1-1,2: o'chirilgan, yashirin raqamlar kartasi, bloklangan — hech bir qoida tegmaydi. */
export function exclusionOf(s: Subject | null): FiringReason | null {
  if (!s || s.client.deletedAt) return 'CLIENT_DELETED';
  if (s.client.isHiddenNumberBucket) return 'HIDDEN_BUCKET';
  if (s.client.isBlocked) return 'CLIENT_BLOCKED';
  return null;
}

/**
 * 6.5.1-4 pauza: `pausedUntil > now` yoki kelajak muddatli qo'lda qo'yilgan ochiq vazifa.
 * Qaytaradi: pauza tugash vaqti (eng kechi) yoki `null`.
 */
export async function pauseUntil(s: Subject, now: Date, db: Db = prisma): Promise<Date | null> {
  const dates: Date[] = [];
  if (s.client.pausedUntil && s.client.pausedUntil > now) dates.push(s.client.pausedUntil);
  const st = await getClientTaskState(s.client.id, db === prisma ? {} : { tx: db as never });
  if (st.hasFutureManualTask) {
    const t = await db.task.findFirst({
      where: { clientId: s.client.id, status: 'OPEN', origin: 'MANUAL', dueAt: { gt: now } },
      orderBy: { dueAt: 'desc' },
      select: { dueAt: true },
    });
    if (t) dates.push(t.dueAt);
  }
  return dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null;
}

// --- Qabul qiluvchilar (6.5.3) ---

export async function distribution(segment: Segment): Promise<string[]> {
  return (await getDistributionMembers(segment))
    .filter((m) => m.receivesLeads)
    .map((m) => m.userId);
}

export async function distributionOnShift(segment: Segment, now: Date): Promise<string[]> {
  const all = await distribution(segment);
  if (!all.length) return [];
  const on = new Set(await shift.filterOnShift(all, now));
  return all.filter((id) => on.has(id));
}

export async function segmentStaff(segment: Segment): Promise<string[]> {
  return (await listSegmentStaff(segment)).map((u) => u.id);
}

export async function admins(): Promise<string[]> {
  return (await listActiveWithPermission('automation.adminAlerts')).map((u) => u.id);
}

export async function userNames(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await prisma.user.findMany({
    where: { id: { in: [...new Set(ids)] } },
    select: { id: true, name: true },
  });
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** O'zbekiston mobil raqami (`+998` + 9 raqam). */
export const isUzMobile = (e164: string) => /^\+998\d{9}$/.test(e164);
