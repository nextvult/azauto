import type { Channel, Segment } from '@azauto/shared';
import { isMostlyCyrillic } from '@azauto/shared';
import type { DomainEvents } from '../../../lib/domainEvents.js';
import { prisma, type Db, type Tx } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { getConversationState } from '../../conversations/state.service.js';
import { clock } from './state.js';

/**
 * `AutomationClientState` proyeksiyasi (6.3.4, 6.4.11). Har hodisa — bitta
 * `INSERT … ON CONFLICT DO UPDATE`, har maydon faqat yangiroq vaqt bilan almashtiriladi
 * (hodisalar tartibsiz kelsa ham natija to'g'ri). Qator yo'q bo'lsa mijoz segmenti bilan yaratiladi.
 */

export type ClientState = NonNullable<
  Awaited<ReturnType<typeof prisma.automationClientState.findUnique>>
>;

const META_CHANNELS = new Set(['INSTAGRAM', 'MESSENGER', 'WHATSAPP']);

/** «Xodim qo'lda yozdi» (6.3.4): `USER` va telefondan yozilgan `EXTERNAL` echo. */
export const isManualAuthor = (a: string) => a === 'USER' || a === 'EXTERNAL';

function authorOf(a: string): 'USER' | 'AI' | 'AUTO' | 'SYSTEM' | 'PLATFORM' | 'CLIENT' {
  if (isManualAuthor(a)) return 'USER';
  if (a === 'AI' || a === 'AUTO' || a === 'SYSTEM' || a === 'CLIENT' || a === 'PLATFORM') return a;
  return 'SYSTEM';
}

export const lastStaffOutboundKey = (segment: Segment) => `auto:lastStaffOutbound:${segment}`;

export async function applyInbound(
  p: DomainEvents['message.received'],
): Promise<{ awaitingMessageId: string | null; awaitingSince: Date | null } | null> {
  const at = new Date(p.occurredAt);
  const preview = p.textPreview ? p.textPreview.slice(0, 120) : null;
  const cyr = !!p.textPreview && isMostlyCyrillic(p.textPreview);
  const metaKey = p.channel && META_CHANNELS.has(p.channel) ? p.channel : null;
  const now = clock.now();
  const rows = await prisma.$queryRaw<
    Array<{ awaitingMessageId: string | null; awaitingSince: Date | null }>
  >`
    INSERT INTO "AutomationClientState" AS s ("clientId", segment, "lastMessageAt", "lastMessageId",
      "lastMessageDirection", "lastMessageAuthor", "lastMessageFailed", "lastInboundAt",
      "lastInboundMessageId", "lastInboundChannel", "lastInboundAccountId", "lastInboundKind",
      "lastInboundCyrillic", "lastInboundPreview", "metaInboundAt", "awaitingSince",
      "awaitingMessageId", "updatedAt")
    SELECT c.id, c.segment, ${at}, ${p.messageId}::uuid, 'IN', 'CLIENT', false, ${at},
      ${p.messageId}::uuid, ${p.channel}::"Channel", ${p.accountId}, ${p.kind}::"InboundKind",
      ${cyr}, ${preview},
      CASE WHEN ${metaKey}::text IS NULL THEN '{}'::jsonb
        ELSE jsonb_build_object(${metaKey}::text, ${at.toISOString()}::text) END,
      ${at}, ${p.messageId}::uuid, ${now}
    FROM "Client" c WHERE c.id = ${p.clientId}::uuid
    ON CONFLICT ("clientId") DO UPDATE SET
      "lastMessageAt" = CASE WHEN s."lastMessageAt" IS NULL OR EXCLUDED."lastMessageAt" >= s."lastMessageAt"
        THEN EXCLUDED."lastMessageAt" ELSE s."lastMessageAt" END,
      "lastMessageId" = CASE WHEN s."lastMessageAt" IS NULL OR EXCLUDED."lastMessageAt" >= s."lastMessageAt"
        THEN EXCLUDED."lastMessageId" ELSE s."lastMessageId" END,
      "lastMessageDirection" = CASE WHEN s."lastMessageAt" IS NULL OR EXCLUDED."lastMessageAt" >= s."lastMessageAt"
        THEN 'IN' ELSE s."lastMessageDirection" END,
      "lastMessageAuthor" = CASE WHEN s."lastMessageAt" IS NULL OR EXCLUDED."lastMessageAt" >= s."lastMessageAt"
        THEN 'CLIENT' ELSE s."lastMessageAuthor" END,
      "lastMessageFailed" = CASE WHEN s."lastMessageAt" IS NULL OR EXCLUDED."lastMessageAt" >= s."lastMessageAt"
        THEN false ELSE s."lastMessageFailed" END,
      "lastInboundAt" = GREATEST(s."lastInboundAt", EXCLUDED."lastInboundAt"),
      "lastInboundMessageId" = CASE WHEN s."lastInboundAt" IS NULL OR EXCLUDED."lastInboundAt" >= s."lastInboundAt"
        THEN EXCLUDED."lastInboundMessageId" ELSE s."lastInboundMessageId" END,
      "lastInboundChannel" = CASE WHEN s."lastInboundAt" IS NULL OR EXCLUDED."lastInboundAt" >= s."lastInboundAt"
        THEN EXCLUDED."lastInboundChannel" ELSE s."lastInboundChannel" END,
      "lastInboundAccountId" = CASE WHEN s."lastInboundAt" IS NULL OR EXCLUDED."lastInboundAt" >= s."lastInboundAt"
        THEN EXCLUDED."lastInboundAccountId" ELSE s."lastInboundAccountId" END,
      "lastInboundKind" = CASE WHEN s."lastInboundAt" IS NULL OR EXCLUDED."lastInboundAt" >= s."lastInboundAt"
        THEN EXCLUDED."lastInboundKind" ELSE s."lastInboundKind" END,
      "lastInboundCyrillic" = CASE WHEN s."lastInboundAt" IS NULL OR EXCLUDED."lastInboundAt" >= s."lastInboundAt"
        THEN EXCLUDED."lastInboundCyrillic" ELSE s."lastInboundCyrillic" END,
      "lastInboundPreview" = CASE WHEN s."lastInboundAt" IS NULL OR EXCLUDED."lastInboundAt" >= s."lastInboundAt"
        THEN EXCLUDED."lastInboundPreview" ELSE s."lastInboundPreview" END,
      "metaInboundAt" = CASE WHEN ${metaKey}::text IS NULL THEN s."metaInboundAt"
        WHEN (s."metaInboundAt" ->> ${metaKey}::text) IS NULL
          OR (s."metaInboundAt" ->> ${metaKey}::text)::timestamptz < ${at}
        THEN s."metaInboundAt" || EXCLUDED."metaInboundAt" ELSE s."metaInboundAt" END,
      "awaitingSince" = CASE WHEN (s."lastStaffContactAt" IS NULL OR s."lastStaffContactAt" < EXCLUDED."lastInboundAt")
          AND (s."awaitingSince" IS NULL OR s."awaitingSince" > EXCLUDED."lastInboundAt")
        THEN EXCLUDED."lastInboundAt" ELSE s."awaitingSince" END,
      "awaitingMessageId" = CASE WHEN (s."lastStaffContactAt" IS NULL OR s."lastStaffContactAt" < EXCLUDED."lastInboundAt")
          AND (s."awaitingSince" IS NULL OR s."awaitingSince" > EXCLUDED."lastInboundAt")
        THEN EXCLUDED."lastInboundMessageId" ELSE s."awaitingMessageId" END,
      "updatedAt" = EXCLUDED."updatedAt"
    RETURNING "awaitingMessageId", "awaitingSince"`;
  return rows[0] ?? null;
}

export async function applyOutbound(p: DomainEvents['message.sent']): Promise<void> {
  const at = new Date(p.at);
  const manual = isManualAuthor(p.authorType);
  const author = authorOf(p.authorType);
  const uid = manual ? (p.userId ?? null) : null;
  const now = clock.now();
  await prisma.$executeRaw`
    INSERT INTO "AutomationClientState" AS s ("clientId", segment, "lastMessageAt", "lastMessageId",
      "lastMessageDirection", "lastMessageAuthor", "lastMessageFailed", "lastOutboundAt",
      "lastOutboundMessageId", "lastManualOutboundAt", "lastManualOutboundMessageId",
      "lastManualOutboundUserId", "lastStaffContactAt", "updatedAt")
    SELECT c.id, c.segment, ${at}, ${p.messageId}::uuid, 'OUT', ${author}::"MsgAuthor", false,
      ${at}, ${p.messageId}::uuid,
      CASE WHEN ${manual} THEN ${at}::timestamptz END,
      CASE WHEN ${manual} THEN ${p.messageId}::uuid END,
      ${uid}::uuid,
      CASE WHEN ${manual} THEN ${at}::timestamptz END, ${now}
    FROM "Client" c WHERE c.id = ${p.clientId}::uuid
    ON CONFLICT ("clientId") DO UPDATE SET
      "lastMessageAt" = CASE WHEN s."lastMessageAt" IS NULL OR EXCLUDED."lastMessageAt" >= s."lastMessageAt"
        THEN EXCLUDED."lastMessageAt" ELSE s."lastMessageAt" END,
      "lastMessageId" = CASE WHEN s."lastMessageAt" IS NULL OR EXCLUDED."lastMessageAt" >= s."lastMessageAt"
        THEN EXCLUDED."lastMessageId" ELSE s."lastMessageId" END,
      "lastMessageDirection" = CASE WHEN s."lastMessageAt" IS NULL OR EXCLUDED."lastMessageAt" >= s."lastMessageAt"
        THEN 'OUT' ELSE s."lastMessageDirection" END,
      "lastMessageAuthor" = CASE WHEN s."lastMessageAt" IS NULL OR EXCLUDED."lastMessageAt" >= s."lastMessageAt"
        THEN EXCLUDED."lastMessageAuthor" ELSE s."lastMessageAuthor" END,
      "lastMessageFailed" = CASE WHEN s."lastMessageAt" IS NULL OR EXCLUDED."lastMessageAt" >= s."lastMessageAt"
        THEN false ELSE s."lastMessageFailed" END,
      "lastOutboundAt" = GREATEST(s."lastOutboundAt", EXCLUDED."lastOutboundAt"),
      "lastOutboundMessageId" = CASE WHEN s."lastOutboundAt" IS NULL OR EXCLUDED."lastOutboundAt" >= s."lastOutboundAt"
        THEN EXCLUDED."lastOutboundMessageId" ELSE s."lastOutboundMessageId" END,
      "lastManualOutboundAt" = CASE WHEN ${manual} THEN GREATEST(s."lastManualOutboundAt", ${at})
        ELSE s."lastManualOutboundAt" END,
      "lastManualOutboundMessageId" = CASE WHEN ${manual} AND (s."lastManualOutboundAt" IS NULL OR ${at} >= s."lastManualOutboundAt")
        THEN ${p.messageId}::uuid ELSE s."lastManualOutboundMessageId" END,
      "lastManualOutboundUserId" = CASE WHEN ${manual} AND (s."lastManualOutboundAt" IS NULL OR ${at} >= s."lastManualOutboundAt")
        THEN ${uid}::uuid ELSE s."lastManualOutboundUserId" END,
      "lastStaffContactAt" = CASE WHEN ${manual} THEN GREATEST(s."lastStaffContactAt", ${at})
        ELSE s."lastStaffContactAt" END,
      "awaitingSince" = CASE WHEN ${manual} AND s."awaitingSince" <= ${at} THEN NULL ELSE s."awaitingSince" END,
      "awaitingMessageId" = CASE WHEN ${manual} AND s."awaitingSince" <= ${at} THEN NULL ELSE s."awaitingMessageId" END,
      "updatedAt" = EXCLUDED."updatedAt"`;
  if (manual) {
    await redis.set(lastStaffOutboundKey(p.segment), String(at.getTime()), 'EX', 7 * 86400);
  }
}

export async function applyFailed(p: DomainEvents['message.failed']): Promise<void> {
  const now = clock.now();
  await prisma.$executeRaw`
    UPDATE "AutomationClientState" SET "lastMessageFailed" = true,
      "lastMessageId" = ${p.messageId}::uuid, "lastMessageDirection" = 'OUT',
      "lastMessageAt" = GREATEST("lastMessageAt", ${now}), "updatedAt" = ${now}
    WHERE "clientId" = ${p.clientId}::uuid`;
}

/** Xodim kontakti (`conversation.replied`): kutish tozalanadi. */
export async function applyReplied(p: DomainEvents['conversation.replied']): Promise<void> {
  const at = new Date(p.at);
  const now = clock.now();
  await prisma.$executeRaw`
    UPDATE "AutomationClientState" SET
      "lastStaffContactAt" = GREATEST("lastStaffContactAt", ${at}),
      "awaitingSince" = CASE WHEN "awaitingSince" <= ${at} THEN NULL ELSE "awaitingSince" END,
      "awaitingMessageId" = CASE WHEN "awaitingSince" <= ${at} THEN NULL ELSE "awaitingMessageId" END,
      "updatedAt" = ${now}
    WHERE "clientId" = ${p.clientId}::uuid`;
}

export const isOutboundCall = (direction: string) => /^out/i.test(direction);

export async function applyCall(p: DomainEvents['call.completed']): Promise<void> {
  const talk = p.talkSec > 0;
  const ended = new Date(p.endedAt);
  const started = new Date(p.startedAt);
  const attempt = isOutboundCall(p.direction) || talk;
  const now = clock.now();
  await prisma.$executeRaw`
    INSERT INTO "AutomationClientState" AS s ("clientId", segment, "lastCallTalkAt",
      "lastCallAttemptAt", "lastStaffContactAt", "updatedAt")
    SELECT c.id, c.segment, CASE WHEN ${talk} THEN ${ended}::timestamptz END,
      CASE WHEN ${attempt} THEN ${started}::timestamptz END,
      CASE WHEN ${talk} THEN ${ended}::timestamptz END, ${now}
    FROM "Client" c WHERE c.id = ${p.clientId}::uuid
    ON CONFLICT ("clientId") DO UPDATE SET
      "lastCallTalkAt" = CASE WHEN ${talk} THEN GREATEST(s."lastCallTalkAt", ${ended}) ELSE s."lastCallTalkAt" END,
      "lastCallAttemptAt" = CASE WHEN ${attempt} THEN GREATEST(s."lastCallAttemptAt", ${started})
        ELSE s."lastCallAttemptAt" END,
      "lastStaffContactAt" = CASE WHEN ${talk} THEN GREATEST(s."lastStaffContactAt", ${ended})
        ELSE s."lastStaffContactAt" END,
      "awaitingSince" = CASE WHEN ${talk} AND s."awaitingSince" <= ${ended} THEN NULL ELSE s."awaitingSince" END,
      "awaitingMessageId" = CASE WHEN ${talk} AND s."awaitingSince" <= ${ended} THEN NULL
        ELSE s."awaitingMessageId" END,
      "updatedAt" = EXCLUDED."updatedAt"`;
}

/** `client.created` / `client.segment_moved`: qator va segment. */
export async function ensureState(clientId: string): Promise<void> {
  const now = clock.now();
  await prisma.$executeRaw`
    INSERT INTO "AutomationClientState" AS s ("clientId", segment, "updatedAt")
    SELECT c.id, c.segment, ${now} FROM "Client" c WHERE c.id = ${clientId}::uuid
    ON CONFLICT ("clientId") DO UPDATE SET segment = EXCLUDED.segment, "updatedAt" = EXCLUDED."updatedAt"`;
}

export async function getState(clientId: string, db: Db = prisma): Promise<ClientState | null> {
  return db.automationClientState.findUnique({ where: { clientId } });
}

/** `getAutomationClientStates` (S.3.7, 7-modul). */
export async function getAutomationClientStates(clientIds: string[]): Promise<ClientState[]> {
  if (!clientIds.length) return [];
  return prisma.automationClientState.findMany({ where: { clientId: { in: clientIds } } });
}

/**
 * Solishtirish (6.4.11 `state_reconcile`, `rebuildClientState`): 2-modul `getConversationState`
 * bilan farq bo'lsa yangiroq qiymat yoziladi. Qaytaradi: tuzatilgan mijozlar soni.
 */
export async function reconcileStates(clientIds: string[]): Promise<number> {
  if (!clientIds.length) return 0;
  for (const id of clientIds) await ensureState(id);
  const truth = await getConversationState(clientIds);
  const rows = await prisma.automationClientState.findMany({
    where: { clientId: { in: clientIds } },
  });
  let fixed = 0;
  for (const s of rows) {
    const t = truth.get(s.clientId);
    if (!t) continue;
    const patch: Record<string, unknown> = {};
    const newer = (a: Date | null, b: Date | null) => !!a && (!b || a.getTime() > b.getTime());
    if (newer(t.lastInboundAt, s.lastInboundAt)) patch.lastInboundAt = t.lastInboundAt;
    if (newer(t.lastHumanOutboundAt, s.lastManualOutboundAt)) {
      patch.lastManualOutboundAt = t.lastHumanOutboundAt;
      patch.lastStaffContactAt = newer(t.lastHumanOutboundAt, s.lastStaffContactAt)
        ? t.lastHumanOutboundAt
        : s.lastStaffContactAt;
    }
    const lo = t.lastOutbound;
    if (lo && lo.status !== 'FAILED' && newer(lo.at, s.lastOutboundAt)) {
      patch.lastOutboundAt = lo.at;
      patch.lastOutboundMessageId = lo.messageId;
    }
    const meta = { ...((s.metaInboundAt as Record<string, string>) ?? {}) };
    let metaChanged = false;
    for (const [ch, at] of Object.entries(t.lastInboundByChannel)) {
      if (!META_CHANNELS.has(ch) || !at) continue;
      if (!meta[ch] || new Date(meta[ch]).getTime() < at.getTime()) {
        meta[ch] = at.toISOString();
        metaChanged = true;
      }
    }
    if (metaChanged) patch.metaInboundAt = meta;
    const lastIn = (patch.lastInboundAt as Date | undefined) ?? s.lastInboundAt;
    const lastOut = (patch.lastOutboundAt as Date | undefined) ?? s.lastOutboundAt;
    if (
      lastIn &&
      (!s.lastMessageAt || lastIn > s.lastMessageAt) &&
      (!lastOut || lastIn >= lastOut)
    ) {
      patch.lastMessageAt = lastIn;
      patch.lastMessageDirection = 'IN';
      patch.lastMessageAuthor = 'CLIENT';
    } else if (lastOut && (!s.lastMessageAt || lastOut > s.lastMessageAt)) {
      patch.lastMessageAt = lastOut;
      patch.lastMessageDirection = 'OUT';
      patch.lastMessageId = patch.lastOutboundMessageId ?? s.lastMessageId;
    }
    const staff = [
      (patch.lastStaffContactAt as Date | undefined) ?? s.lastStaffContactAt,
      s.lastCallTalkAt,
    ].filter((d): d is Date => !!d);
    const lastStaff = staff.length ? new Date(Math.max(...staff.map((d) => d.getTime()))) : null;
    if (lastIn && (!lastStaff || lastIn > lastStaff) && !s.awaitingSince) {
      patch.awaitingSince = lastIn;
    } else if (s.awaitingSince && lastStaff && lastStaff >= s.awaitingSince) {
      patch.awaitingSince = null;
      patch.awaitingMessageId = null;
    }
    if (Object.keys(patch).length) {
      fixed += 1;
      await prisma.automationClientState.update({
        where: { clientId: s.clientId },
        data: patch as never,
      });
    }
  }
  return fixed;
}

/** Birlashtirish (6.9.2 merge hook): har maydonda eng yangi qiymat, ikkinchisi o'chiriladi. */
export async function mergeStates(tx: Tx, primaryId: string, secondaryId: string): Promise<void> {
  const [p, s] = await Promise.all([
    tx.automationClientState.findUnique({ where: { clientId: primaryId } }),
    tx.automationClientState.findUnique({ where: { clientId: secondaryId } }),
  ]);
  if (!s) return;
  await tx.automationClientState.delete({ where: { clientId: secondaryId } });
  if (!p) {
    await tx.automationClientState.create({ data: { ...s, clientId: primaryId } as never });
    return;
  }
  const pick = <T>(a: Date | null, b: Date | null, va: T, vb: T) => (b && (!a || b > a) ? vb : va);
  const max = (a: Date | null, b: Date | null) => (b && (!a || b > a) ? b : a);
  const metaP = (p.metaInboundAt ?? {}) as Record<string, string>;
  const metaS = (s.metaInboundAt ?? {}) as Record<string, string>;
  const meta = { ...metaP };
  for (const [k, v] of Object.entries(metaS)) if (!meta[k] || meta[k] < v) meta[k] = v;
  await tx.automationClientState.update({
    where: { clientId: primaryId },
    data: {
      lastMessageAt: max(p.lastMessageAt, s.lastMessageAt),
      lastMessageId: pick(p.lastMessageAt, s.lastMessageAt, p.lastMessageId, s.lastMessageId),
      lastMessageDirection: pick(
        p.lastMessageAt,
        s.lastMessageAt,
        p.lastMessageDirection,
        s.lastMessageDirection,
      ),
      lastMessageAuthor: pick(
        p.lastMessageAt,
        s.lastMessageAt,
        p.lastMessageAuthor,
        s.lastMessageAuthor,
      ),
      lastMessageFailed: pick(
        p.lastMessageAt,
        s.lastMessageAt,
        p.lastMessageFailed,
        s.lastMessageFailed,
      ),
      lastOutboundAt: max(p.lastOutboundAt, s.lastOutboundAt),
      lastOutboundMessageId: pick(
        p.lastOutboundAt,
        s.lastOutboundAt,
        p.lastOutboundMessageId,
        s.lastOutboundMessageId,
      ),
      lastManualOutboundAt: max(p.lastManualOutboundAt, s.lastManualOutboundAt),
      lastManualOutboundMessageId: pick(
        p.lastManualOutboundAt,
        s.lastManualOutboundAt,
        p.lastManualOutboundMessageId,
        s.lastManualOutboundMessageId,
      ),
      lastManualOutboundUserId: pick(
        p.lastManualOutboundAt,
        s.lastManualOutboundAt,
        p.lastManualOutboundUserId,
        s.lastManualOutboundUserId,
      ),
      lastInboundAt: max(p.lastInboundAt, s.lastInboundAt),
      lastInboundMessageId: pick(
        p.lastInboundAt,
        s.lastInboundAt,
        p.lastInboundMessageId,
        s.lastInboundMessageId,
      ),
      lastInboundChannel: pick(
        p.lastInboundAt,
        s.lastInboundAt,
        p.lastInboundChannel,
        s.lastInboundChannel,
      ),
      lastInboundAccountId: pick(
        p.lastInboundAt,
        s.lastInboundAt,
        p.lastInboundAccountId,
        s.lastInboundAccountId,
      ),
      lastInboundKind: pick(p.lastInboundAt, s.lastInboundAt, p.lastInboundKind, s.lastInboundKind),
      lastInboundCyrillic: pick(
        p.lastInboundAt,
        s.lastInboundAt,
        p.lastInboundCyrillic,
        s.lastInboundCyrillic,
      ),
      lastInboundPreview: pick(
        p.lastInboundAt,
        s.lastInboundAt,
        p.lastInboundPreview,
        s.lastInboundPreview,
      ),
      metaInboundAt: meta,
      awaitingSince:
        p.awaitingSince && s.awaitingSince
          ? p.awaitingSince < s.awaitingSince
            ? p.awaitingSince
            : s.awaitingSince
          : (p.awaitingSince ?? s.awaitingSince),
      awaitingMessageId:
        p.awaitingSince && s.awaitingSince
          ? p.awaitingSince < s.awaitingSince
            ? p.awaitingMessageId
            : s.awaitingMessageId
          : (p.awaitingMessageId ?? s.awaitingMessageId),
      lastCallTalkAt: max(p.lastCallTalkAt, s.lastCallTalkAt),
      lastCallAttemptAt: max(p.lastCallAttemptAt, s.lastCallAttemptAt),
      lastStaffContactAt: max(p.lastStaffContactAt, s.lastStaffContactAt),
    },
  });
}

export type { Channel };
