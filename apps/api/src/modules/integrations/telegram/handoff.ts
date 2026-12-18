import { randomInt } from 'node:crypto';
import type { Segment } from '@azauto/shared';
import { SYSTEM_ACTOR, type ServiceActor, isUserActor } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma, transaction } from '../../../lib/prisma.js';
import { sms } from '../../../lib/sms.js';
import { attachIdentity, recordClientEvent } from '../../clients/clients.service.js';
import '../../conversations/conv.events.js';
import { saveSystemMessage } from '../../conversations/system.service.js';
import { getSetting } from '../../settings/settings.service.js';
import type { IdentityRef } from '../../conversations/channels.js';

/**
 * «Telegram'da yozish» havolasi (9.4.5) va «Telegram topilmasa» SMS (9.5.6).
 * `TelegramHandoff.accountRef` = Business `connectionId` (`ChannelAccount.externalAccountId`).
 */

const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ23456789';
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

export function handoffCode(): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

/** Mijoz segmentidagi faol Business akkaunt (berilgan `accountId` yoki standart/birinchi). */
async function resolveBusinessAccount(segment: Segment, accountId?: string | null) {
  const accounts = await prisma.channelAccount.findMany({
    where: {
      channel: 'TELEGRAM_BUSINESS',
      isActive: true,
      deletedAt: null,
      ...(accountId ? { id: accountId } : {}),
    },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });
  if (accountId) return accounts[0] ?? null;
  const sources = await prisma.leadSource.findMany({
    where: { id: { in: accounts.flatMap((a) => (a.leadSourceId ? [a.leadSourceId] : [])) } },
    select: { id: true, segment: true },
  });
  const seg = new Map(sources.map((s) => [s.id, s.segment]));
  return (
    accounts.find((a) => a.leadSourceId && seg.get(a.leadSourceId) === segment) ??
    accounts[0] ??
    null
  );
}

export interface HandoffLink {
  id: string;
  code: string;
  url: string;
  expiresAt: Date;
  accountId: string;
}

/** Havola yaratish (`POST /clients/:id/telegram-handoff`, SMS qoralamasi, `TG_NOT_FOUND`). */
export async function createHandoff(
  client: { id: string; segment: Segment },
  actor: ServiceActor,
  o: { accountId?: string | null } = {},
): Promise<HandoffLink> {
  const account = await resolveBusinessAccount(client.segment, o.accountId);
  if (!account?.externalAccountId) {
    if (o.accountId) throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND');
    throw new AppError('INTEGRATION_NOT_CONNECTED', { details: { channel: 'TELEGRAM_BUSINESS' } });
  }
  const conn = await prisma.telegramBusinessConnection.findUnique({
    where: { connectionId: account.externalAccountId },
  });
  if (!conn?.username) {
    throw new AppError('INTEGRATION_NOT_CONNECTED', {
      details: { channel: 'TELEGRAM_BUSINESS', reason: 'NO_USERNAME' },
    });
  }
  const minutes = await getSetting('telegram.handoffMinutes');
  const prefix = await getSetting('telegram.handoffText');
  const code = handoffCode();
  const expiresAt = new Date(Date.now() + minutes * 60_000);
  const row = await prisma.telegramHandoff.create({
    data: {
      code,
      clientId: client.id,
      accountRef: account.externalAccountId,
      createdById: isUserActor(actor) ? actor.userId : (actor.userId ?? NIL_UUID),
      expiresAt,
    },
  });
  const url = `https://t.me/${conn.username}?text=${encodeURIComponent(`${prefix} ${code}`)}`;
  return { id: row.id, code, url, expiresAt, accountId: account.id };
}

/**
 * Noma'lum profildan birinchi xabar (9.4.5): matndagi faol kod yoki 20 daqiqadagi yagona faol
 * havola → shu mijozga `attachIdentity`; tarixga `identity.linked_by_handoff`.
 * Bog'langan bo'lsa `clientId`, aks holda `null` (oddiy yangi lid).
 */
export async function tryHandoff(input: {
  accountId: string;
  connectionId: string;
  identity: IdentityRef;
  text?: string | undefined;
  now?: Date;
}): Promise<string | null> {
  const now = input.now ?? new Date();
  const known = await prisma.clientIdentity.findUnique({
    where: {
      channel_accountId_externalId: {
        channel: 'TELEGRAM_BUSINESS',
        accountId: input.accountId,
        externalId: input.identity.externalId,
      },
    },
    select: { id: true, client: { select: { deletedAt: true } } },
  });
  if (known && !known.client.deletedAt) return null;
  const active = await prisma.telegramHandoff.findMany({
    where: { accountRef: input.connectionId, usedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' },
  });
  if (!active.length) return null;
  const words = new Set((input.text ?? '').toUpperCase().match(/[A-Z2-9]{6}/g) ?? []);
  let pick = active.find((h) => words.has(h.code));
  let via: 'CODE' | 'SINGLE' = 'CODE';
  if (!pick && active.length === 1) {
    pick = active[0];
    via = 'SINGLE';
  }
  if (!pick) return null;
  const h = pick;
  const client = await prisma.client.findFirst({
    where: { id: h.clientId, deletedAt: null },
    select: { id: true },
  });
  if (!client) return null;
  return transaction(async (tx) => {
    const used = await tx.telegramHandoff.updateMany({
      where: { id: h.id, usedAt: null },
      data: { usedAt: now },
    });
    if (!used.count) return null;
    await attachIdentity(
      h.clientId,
      {
        channel: 'TELEGRAM_BUSINESS',
        accountId: input.accountId,
        externalId: input.identity.externalId,
        username: input.identity.username ?? null,
        displayName: input.identity.displayName ?? null,
      },
      { tx },
    );
    await recordClientEvent(
      {
        clientId: h.clientId,
        actor: SYSTEM_ACTOR,
        type: 'identity.linked_by_handoff',
        data: {
          handoffId: h.id,
          accountId: input.accountId,
          externalId: input.identity.externalId,
          username: input.identity.username ?? null,
          via,
        },
      },
      { tx },
    );
    return h.clientId;
  });
}

/**
 * SMS matni `{link}` bilan. Matn faqat `Setting sms.templates.tgNotFound`dan (standart qiymati
 * sozlamalar registrida — kompaniyaga xos matn kodda emas). Bo'sh bo'lsa `null`: avtomatik SMS
 * yuborilmaydi (Eskiz'da tasdiqlanmagan matn baribir rad etiladi).
 */
export async function tgLinkSmsText(link: string): Promise<string | null> {
  const tpl = (await getSetting('sms.templates')).tgNotFound.trim();
  if (!tpl) return null;
  return tpl.includes('{link}') ? tpl.replace(/\{link\}/g, link) : `${tpl} ${link}`;
}

/** 9.5.6: `message.failed { RECIPIENT_NOT_FOUND, TELEGRAM }` → havolali SMS va izoh. */
export function registerTgNotFoundListener(): void {
  domainEvents.on(
    'message.failed',
    async (p) => {
      if (p.reason !== 'RECIPIENT_NOT_FOUND' || p.channel !== 'TELEGRAM') return;
      if (!(await getSetting('sms.tgNotFoundEnabled'))) return;
      if (!(await sms.isConnected())) return;
      const client = await prisma.client.findFirst({
        where: { id: p.clientId, deletedAt: null },
        select: {
          id: true,
          segment: true,
          ownerId: true,
          phones: { orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }], select: { e164: true } },
        },
      });
      const phone = client?.phones[0]?.e164;
      if (!client || !phone) return;
      if (!(await getSetting('sms.templates')).tgNotFound.trim()) return;
      let link: HandoffLink;
      try {
        link = await createHandoff(client, {
          type: 'SYSTEM',
          ...(p.userId ? { userId: p.userId } : client.ownerId ? { userId: client.ownerId } : {}),
        });
      } catch (err) {
        logger.info({ err, clientId: client.id }, "TG_NOT_FOUND: havola yaratilmadi, SMS yo'q");
        return;
      }
      const r = await sms.sendAutomated('TG_NOT_FOUND_LINK', {
        refId: p.messageId,
        clientId: client.id,
        phone,
        text: (await tgLinkSmsText(link.url)) ?? link.url,
        purpose: 'TG_NOT_FOUND',
      });
      if (r.status !== 'QUEUED') return;
      await saveSystemMessage({
        clientId: client.id,
        type: 'EVENT',
        code: 'TG_NOT_FOUND_SMS_SENT',
        params: { messageId: p.messageId },
        idempotencyKey: `tg-not-found-${p.messageId}`,
      });
    },
    { mode: 'async', id: '9.telegram.tg_not_found_sms' },
  );
}
