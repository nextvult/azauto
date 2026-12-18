import type { InterventionKind, InterventionsQuery } from '@azauto/shared';
import { isUserActor, type Actor, type ServiceActor } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { AppError } from '../../lib/errors.js';
import { advisoryLock, Prisma, prisma, withTx, type Tx } from '../../lib/prisma.js';
import { localDate } from '../../lib/time.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { getBasicUsers } from '../users/users.service.js';
import { saveSystemMessage } from './system.service.js';

/** Boshqa xodim mijoziga yozish: «sabab» qoidasi va Aralashuvlar jurnali (2.8). */

type Opts = { tx?: Tx };

/** Sabab so'raladimi (2.8.1): sozlama (segment bo'yicha) va ruxsat. */
async function reasonRule(actor: ServiceActor, segment: 'RETAIL' | 'WHOLESALE'): Promise<boolean> {
  if (isUserActor(actor) && actor.permissions.has('messages.writeOthersNoReason')) return false;
  return getSetting('messages.interventionReasonRequired', segment);
}

const todayDate = async (at = new Date()) =>
  new Date(`${localDate(at, await getCompanyTimezone())}T00:00:00Z`);

const userIdOf = (a: ServiceActor) => (isUserActor(a) ? a.userId : (a.userId ?? null));

/** `checkIntervention` (2.8.8): `required` — qoida qo'llanadi; `givenToday` — bugun sabab berilgan. */
export async function checkIntervention(
  actor: ServiceActor,
  clientId: string,
  opts: Opts = {},
): Promise<{ required: boolean; givenToday: boolean; ownerId: string | null }> {
  const db = opts.tx ?? prisma;
  const c = await db.client.findUnique({
    where: { id: clientId },
    select: { ownerId: true, segment: true },
  });
  const userId = userIdOf(actor);
  if (!c || !c.ownerId || !userId || c.ownerId === userId) {
    return { required: false, givenToday: false, ownerId: c?.ownerId ?? null };
  }
  const required = await reasonRule(actor, c.segment);
  if (!required) return { required: false, givenToday: false, ownerId: c.ownerId };
  const given = await db.intervention.findFirst({
    where: {
      userId,
      clientId,
      ownerId: c.ownerId,
      localDate: await todayDate(),
      reasonCode: { not: null },
    },
    select: { id: true },
  });
  return { required: true, givenToday: !!given, ownerId: c.ownerId };
}

export async function reasonRequiredError(ownerId: string) {
  const owner = (await getBasicUsers([ownerId]))[0];
  return new AppError('MESSAGE_REASON_REQUIRED', {
    details: {
      ownerId,
      ownerName: owner?.name ?? null,
      reasons: await getSetting('messages.interventionReasons'),
    },
  });
}

/** 2.8.4: noma'lum kod yoki izohsiz `requiresComment` sabab → `400 MESSAGE_REASON_INVALID`. */
export async function validateReason(reason: { code: string; comment?: string | undefined }) {
  const list = await getSetting('messages.interventionReasons');
  const r = list.find((x) => x.code === reason.code);
  if (!r) throw new AppError('MESSAGE_REASON_INVALID', { details: { code: reason.code } });
  const comment = reason.comment?.trim() || null;
  if (r.requiresComment && !comment) {
    throw new AppError('MESSAGE_REASON_INVALID', {
      details: { code: reason.code, comment: 'REQUIRED' },
    });
  }
  return { code: r.code, comment };
}

export interface RecordInterventionInput {
  actor: ServiceActor;
  clientId: string;
  kind: InterventionKind;
  reason?: { code: string; comment?: string | undefined } | undefined;
  messageId?: string;
  text?: string | null;
  callId?: string;
  callDurationSec?: number;
}

/**
 * `recordIntervention` (2.8.8). Qoida qo'llanmasa (o'z mijozi, admin, optom) — `null`
 * (jurnalga yozilmaydi, 2.8.5). Sabab kerak va berilmagan (`MESSAGE`) → `MESSAGE_REASON_REQUIRED`.
 */
export async function recordIntervention(input: RecordInterventionInput, opts: Opts = {}) {
  const userId = userIdOf(input.actor);
  return withTx(opts.tx, async (tx) => {
    const c = await tx.client.findUnique({
      where: { id: input.clientId },
      select: { ownerId: true, segment: true },
    });
    if (!c?.ownerId || !userId || c.ownerId === userId) return null;
    if (!(await reasonRule(input.actor, c.segment))) return null;
    const ownerId = c.ownerId;
    const day = await todayDate();
    await advisoryLock(tx, `intervention:${userId}:${input.clientId}:${ownerId}`);
    // 2.8.2: sabab kuniga bir marta (xabar va qo'ng'iroq uchun umumiy).
    const sameDay = await tx.intervention.findMany({
      where: { userId, clientId: input.clientId, ownerId, localDate: day },
    });
    const given = sameDay.find((r) => r.reasonCode);
    let reason: { code: string; comment: string | null } | null = given
      ? { code: given.reasonCode!, comment: given.comment }
      : null;
    if (!reason && input.reason) reason = await validateReason(input.reason);
    if (!reason && input.kind === 'MESSAGE') throw await reasonRequiredError(ownerId);

    const own = sameDay.find((r) => r.kind === input.kind);
    if (own) {
      return tx.intervention.update({
        where: { id: own.id },
        data: {
          ...(input.kind === 'MESSAGE' ? { messageCount: { increment: 1 } } : {}),
          ...(!own.reasonCode && reason
            ? { reasonCode: reason.code, comment: reason.comment, reasonGivenAt: new Date() }
            : {}),
          ...(input.callDurationSec != null ? { callDurationSec: input.callDurationSec } : {}),
        },
      });
    }
    const row = await tx.intervention.create({
      data: {
        userId,
        clientId: input.clientId,
        ownerId,
        kind: input.kind,
        localDate: day,
        reasonCode: reason?.code ?? null,
        comment: reason?.comment ?? null,
        reasonGivenAt: reason ? new Date() : null,
        firstMessageId: input.messageId ?? null,
        firstText: input.text ? input.text.slice(0, 200) : null,
        messageCount: input.kind === 'MESSAGE' ? 1 : 0,
        callId: input.callId ?? null,
        callDurationSec: input.callDurationSec ?? null,
      },
    });
    // Kuniga birinchi marta: chatda hodisa qatori va bildirishnoma uchun hodisa (2.8.5).
    if (!sameDay.length) {
      await saveSystemMessage(
        {
          clientId: input.clientId,
          type: 'EVENT',
          code: 'INTERVENTION',
          params: {
            userId,
            ownerId,
            reasonCode: reason?.code ?? null,
            comment: reason?.comment ?? null,
            kind: input.kind,
          },
          text: `↪ Mas'ul bo'lmagan xodim yozdi (sabab: ${reason?.code ?? '—'})`,
          authorType: 'SYSTEM',
          idempotencyKey: `intervention:${row.id}`,
        },
        { tx },
      );
      await domainEvents.emit(
        'intervention.created',
        {
          interventionId: row.id,
          userId,
          ownerId,
          clientId: input.clientId,
          kind: input.kind,
          reasonCode: reason?.code ?? null,
        },
        { tx },
      );
    }
    return row;
  });
}

/** Xabarga bog'lash (birinchi xabar ID'si yozuv yaratilganda hali yo'q edi). */
export async function linkInterventionMessage(
  tx: Tx,
  interventionId: string,
  messageId: string,
  text: string | null,
) {
  await tx.intervention.updateMany({
    where: { id: interventionId, firstMessageId: null },
    data: { firstMessageId: messageId, firstText: text ? text.slice(0, 200) : null },
  });
}

// --- Jurnal API (2.8.7) ---

export async function listInterventions(actor: Actor, q: InterventionsQuery) {
  // Faqat joriy bo'lim mijozlari (0.2.1): segment `Client` orqali.
  const conds: Prisma.Sql[] = [Prisma.sql`c."segment"::text = ${actor.segment}`];
  if (q.userId) conds.push(Prisma.sql`i."userId" = ${q.userId}::uuid`);
  if (q.ownerId) conds.push(Prisma.sql`i."ownerId" = ${q.ownerId}::uuid`);
  if (q.clientId) conds.push(Prisma.sql`i."clientId" = ${q.clientId}::uuid`);
  if (q.kind) conds.push(Prisma.sql`i."kind"::text = ${q.kind}`);
  if (q.from) conds.push(Prisma.sql`i."createdAt" >= ${q.from}`);
  if (q.to) conds.push(Prisma.sql`i."createdAt" < ${q.to}`);
  if (q.cursor) conds.push(Prisma.sql`i."id" < ${q.cursor}::uuid`);
  const ids = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT i."id" FROM "Intervention" i JOIN "Client" c ON c."id" = i."clientId"
    WHERE ${Prisma.join(conds, ' AND ')}
    ORDER BY i."id" DESC LIMIT ${q.limit + 1}`;
  const rows = await prisma.intervention.findMany({
    where: { id: { in: ids.map((r) => r.id) } },
    orderBy: { id: 'desc' },
  });
  const items = rows.slice(0, q.limit);
  const users = new Map(
    (await getBasicUsers(items.flatMap((r) => [r.userId, r.ownerId]))).map((u) => [u.id, u.name]),
  );
  const clients = new Map(
    (
      await prisma.client.findMany({
        where: { id: { in: items.map((r) => r.clientId) }, segment: actor.segment },
        select: { id: true, name: true, number: true },
      })
    ).map((c) => [c.id, c]),
  );
  return {
    items: items.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      localDate: r.localDate.toISOString().slice(0, 10),
      kind: r.kind,
      user: { id: r.userId, name: users.get(r.userId) ?? null },
      owner: { id: r.ownerId, name: users.get(r.ownerId) ?? null },
      client: clients.get(r.clientId) ?? { id: r.clientId, name: null, number: null },
      reasonCode: r.reasonCode,
      comment: r.comment,
      reasonGivenAt: r.reasonGivenAt,
      firstMessageId: r.firstMessageId,
      firstText: r.firstText,
      messageCount: r.messageCount,
      callId: r.callId,
      callDurationSec: r.callDurationSec,
    })),
    nextCursor: rows.length > q.limit ? (items.at(-1)?.id ?? null) : null,
  };
}

/** `POST /interventions/:id/reason` — faqat o'z yozuvi (2.8.6). */
export async function giveInterventionReason(
  actor: Actor,
  id: string,
  body: { code: string; comment?: string | undefined },
) {
  const r = await prisma.intervention.findUnique({ where: { id } });
  if (!r || r.userId !== actor.userId) throw new AppError('INTERVENTION_NOT_FOUND');
  const reason = await validateReason(body);
  return prisma.intervention.update({
    where: { id },
    data: { reasonCode: reason.code, comment: reason.comment, reasonGivenAt: new Date() },
  });
}
