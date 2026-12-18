import type { FiringReason, Segment } from '@azauto/shared';
import type { UpsertSkipReason } from '../../tasks/auto.service.js';
import { prisma, type Db } from '../../../lib/prisma.js';
import { getState } from '../engine/projection.js';
import { admins, distribution, distributionOnShift } from '../engine/subject.js';

/** «Javob kutyapti» qoidalari (6.6.5–6.6.7) va ish nazorati uchun umumiy yordamchilar. */

/**
 * Kiruvchi xabar kutish epizodining birinchi xabari bo'ldimi (proyeksiya yangilangandan keyin,
 * `dispatch.ts`). Ha bo'lsa — `awaitingSince`.
 */
export async function episodeStart(clientId: string, messageId: string): Promise<Date | null> {
  const st = await getState(clientId);
  if (!st || st.awaitingMessageId !== messageId || !st.awaitingSince) return null;
  return st.awaitingSince;
}

/** Kutish hali shu xabar bilan davom etyaptimi (qulf ichida ham chaqiriladi). */
export async function stillAwaiting(clientId: string, messageId: string, db: Db = prisma) {
  const st = await getState(clientId, db);
  return !!st && st.awaitingMessageId === messageId;
}

/** Murojaat `OPEN` yoki `UNSORTED` (6.6.5-2, 6.6.6, 6.6.7). */
export const isActiveDeal = (status: string | undefined | null) =>
  status === 'OPEN' || status === 'UNSORTED';

/**
 * Qabul qiluvchilar (6.5.3): mas'ul bo'lsa — u; mas'ulsiz `RETAIL` — smenadagi taqsimot
 * a'zolari (hech kim bo'lmasa — taqsimotning hammasi); mas'ulsiz `WHOLESALE` — adminlar.
 * `onShiftFirst = false` — smena hisobga olinmaydi (javobsiz qo'ng'iroq: `DISTRIBUTION`).
 */
export async function recipientsFor(
  c: { ownerId: string | null; segment: Segment },
  now: Date,
  max: number,
  o: { onShiftFirst?: boolean } = {},
): Promise<string[]> {
  if (c.ownerId) return [c.ownerId];
  let list: string[];
  if (c.segment === 'RETAIL') {
    list = o.onShiftFirst === false ? [] : await distributionOnShift('RETAIL', now);
    if (!list.length) list = await distribution('RETAIL');
  } else {
    list = await admins();
  }
  return list.slice(0, max);
}

/** Mijozda shu turdagi ochiq avtomatik vazifa bormi (slotga birlashgan bo'lsa ham, `autoLines`). */
export async function hasOpenAutoKind(clientId: string, kind: string, db: Db = prisma) {
  const rows = await db.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Task" WHERE "clientId" = ${clientId}::uuid AND status = 'OPEN'
      AND ("autoKind" = ${kind} OR "autoLines" @> ${JSON.stringify([{ kind }])}::jsonb)
    LIMIT 1`;
  return rows.length > 0;
}

/** Daqiqalar (pastga yaxlitlangan). */
export const minutesSince = (from: Date, now: Date) =>
  Math.max(0, Math.floor((now.getTime() - from.getTime()) / 60_000));

/** 3-modul `upsertAutoTask` rad sababi → `RuleFiring.reason` (6.14.2). */
export function taskSkipReason(r: UpsertSkipReason | undefined): FiringReason {
  switch (r) {
    case 'CLIENT_DELETED':
    case 'CLIENT_BLOCKED':
    case 'HIDDEN_BUCKET':
    case 'HAS_OPEN_TASK':
    case 'NO_OWNER':
      return r;
    case 'HAS_FUTURE_MANUAL_TASK':
      return 'FUTURE_TASK';
    case 'MANUAL_WINS':
      return 'HAS_OPEN_TASK';
    default:
      return 'ALREADY_DONE';
  }
}
