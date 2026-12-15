import type { MessagesQuery } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { prisma, type Prisma } from '../../lib/prisma.js';
import type { MessageRow } from './append.js';
import { emitMessageUpdated } from './conv.events.js';
import { canSeeAdminNotes, toMessageDtos, type Viewer } from './dto.js';
import { requireVisibleClient } from './inbox.service.js';

/** Chat tarixi (2.6.2), chat ichida qidirish (2.6.3), muhim xabar (2.6.4). */

const viewerOf = (a: Actor): Viewer => ({
  userId: a.userId,
  sessionId: a.sessionId,
  permissions: a.permissions,
});

// Kursor: (occurredAt, id).
const enc = (m: { occurredAt: Date; id: string }) =>
  Buffer.from(JSON.stringify([m.occurredAt.toISOString(), m.id])).toString('base64url');
function dec(s: string): { at: Date; id: string } {
  try {
    const [at, id] = JSON.parse(Buffer.from(s, 'base64url').toString()) as [string, string];
    const d = new Date(at);
    if (Number.isNaN(d.getTime()) || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('bad');
    return { at: d, id };
  } catch {
    throw validationError({ cursor: ['INVALID'] });
  }
}

const older = (c: { at: Date; id: string }): Prisma.MessageWhereInput => ({
  OR: [{ occurredAt: { lt: c.at } }, { occurredAt: c.at, id: { lt: c.id } }],
});
const newer = (c: { at: Date; id: string }): Prisma.MessageWhereInput => ({
  OR: [{ occurredAt: { gt: c.at } }, { occurredAt: c.at, id: { gt: c.id } }],
});
const DESC: Prisma.MessageOrderByWithRelationInput[] = [{ occurredAt: 'desc' }, { id: 'desc' }];
const ASC: Prisma.MessageOrderByWithRelationInput[] = [{ occurredAt: 'asc' }, { id: 'asc' }];

/** `GET /api/v1/conversations/:clientId/messages`. `items` o'sish tartibida (eng yangisi oxirida). */
export async function listMessages(actor: Actor, clientId: string, q: MessagesQuery) {
  await requireVisibleClient(actor, clientId);
  const base: Prisma.MessageWhereInput = {
    clientId,
    ...(canSeeAdminNotes(viewerOf(actor)) ? {} : { type: { not: 'ADMIN_NOTE' } }),
    ...(q.types
      ? {
          type: {
            in: q.types.filter((t) => t !== 'ADMIN_NOTE' || canSeeAdminNotes(viewerOf(actor))),
          },
        }
      : {}),
    ...(q.starred ? { starredAt: { not: null } } : {}),
  };
  const n = q.limit;
  let items: MessageRow[];
  let hasOlder: boolean;
  let hasNewer: boolean;
  if (q.around) {
    const target = await prisma.message.findFirst({ where: { ...base, id: q.around } });
    if (!target) throw new AppError('MESSAGE_NOT_FOUND');
    const c = { at: target.occurredAt, id: target.id };
    const [before, after] = await Promise.all([
      prisma.message.findMany({ where: { AND: [base, older(c)] }, orderBy: DESC, take: 26 }),
      prisma.message.findMany({ where: { AND: [base, newer(c)] }, orderBy: ASC, take: 26 }),
    ]);
    hasOlder = before.length > 25;
    hasNewer = after.length > 25;
    items = [...before.slice(0, 25).reverse(), target, ...after.slice(0, 25)];
  } else if (q.after) {
    const rows = await prisma.message.findMany({
      where: { AND: [base, newer(dec(q.after))] },
      orderBy: ASC,
      take: n + 1,
    });
    hasNewer = rows.length > n;
    hasOlder = true;
    items = rows.slice(0, n);
  } else {
    const rows = await prisma.message.findMany({
      where: q.before ? { AND: [base, older(dec(q.before))] } : base,
      orderBy: DESC,
      take: n + 1,
    });
    hasOlder = rows.length > n;
    hasNewer = !!q.before;
    items = rows.slice(0, n).reverse();
  }
  const first = items[0];
  const last = items.at(-1);
  return {
    items: await toMessageDtos(items, viewerOf(actor)),
    prevCursor: hasOlder && first ? enc(first) : null,
    nextCursor: hasNewer && last ? enc(last) : null,
  };
}

/** `GET …/messages/search?q=` (2.6.3): `text` va fayl nomi bo'yicha, ko'pi bilan 50 ta. */
export async function searchMessages(actor: Actor, clientId: string, text: string) {
  await requireVisibleClient(actor, clientId);
  const rows = await prisma.message.findMany({
    where: {
      clientId,
      ...(canSeeAdminNotes(viewerOf(actor)) ? {} : { type: { not: 'ADMIN_NOTE' } }),
      OR: [
        { text: { contains: text, mode: 'insensitive' } },
        { file: { originalName: { contains: text, mode: 'insensitive' } } },
      ],
    },
    orderBy: DESC,
    take: 50,
    select: { id: true, occurredAt: true, text: true, file: { select: { originalName: true } } },
  });
  return {
    items: rows.map((r) => {
      const src = r.text ?? r.file?.originalName ?? '';
      const i = src.toLowerCase().indexOf(text.toLowerCase());
      const start = Math.max(0, i - 40);
      return {
        id: r.id,
        occurredAt: r.occurredAt,
        snippet: (start > 0 ? '…' : '') + src.slice(start, start + 120),
      };
    }),
  };
}

/** `PUT/DELETE /messages/:id/star` (2.6.4): jamoa uchun umumiy. */
export async function setMessageStar(actor: Actor, messageId: string, on: boolean): Promise<void> {
  const m = await prisma.message.findFirst({
    where: { id: messageId, client: { segment: actor.segment, deletedAt: null } },
    select: { id: true, type: true },
  });
  if (!m || (m.type === 'ADMIN_NOTE' && !canSeeAdminNotes(viewerOf(actor)))) {
    throw new AppError('MESSAGE_NOT_FOUND');
  }
  await prisma.message.update({
    where: { id: messageId },
    data: on
      ? { starredAt: new Date(), starredById: actor.userId }
      : { starredAt: null, starredById: null },
  });
  await emitMessageUpdated(undefined, messageId, { starred: on });
}

/** Xabarni ko'rish huquqi bilan olish (transkripsiya va boshqalar uchun). */
export async function requireVisibleMessage(actor: Actor, messageId: string) {
  const m = await prisma.message.findFirst({
    where: { id: messageId, client: { segment: actor.segment, deletedAt: null } },
  });
  if (!m || (m.type === 'ADMIN_NOTE' && !canSeeAdminNotes(viewerOf(actor)))) {
    throw new AppError('MESSAGE_NOT_FOUND');
  }
  return m;
}
