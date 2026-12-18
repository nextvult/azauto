import { randomInt } from 'node:crypto';
import type { Job } from 'bullmq';
import { SYSTEM_ACTOR, type ServiceActor } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { prisma, transaction } from '../../../lib/prisma.js';
import { processInboundJob } from '../../conversations/inbound.js';
import { getSetting } from '../../settings/settings.service.js';
import { ensureChannelAccount } from '../core/channelAccounts.js';
import { touchEvent } from '../core/integrations.service.js';
import type { InboxItem } from '../core/registry.js';
import { intake } from '../core/webhook.js';
import { callBot, getBotById } from './botApi.js';
import { chatDisplayName, messageEvent, type TgUpdate } from './business.js';
import { tryHandoff } from './handoff.js';
import { handleCallback, handleStaffMessage } from './staff.js';

/**
 * `WebhookInbox` ishlovchisi (`provider = 'telegram'`): bitta update.
 * Business hodisalari 2-modul inbound oqimiga, botning o'z xabarlari xodimlar botiga.
 */

export const TG_INBOX_PROVIDER = 'telegram';

type BusinessConnection = NonNullable<TgUpdate['business_connection']>;

/** `business_connection` (9.4.3): ulanish qatori + `TELEGRAM_BUSINESS` akkaunt. */
export async function upsertBusinessConnection(
  integrationId: string,
  bc: BusinessConnection,
  actor: ServiceActor = SYSTEM_ACTOR,
) {
  const canReply = bc.rights?.can_reply ?? bc.can_reply ?? false;
  const displayName = chatDisplayName(bc.user) ?? String(bc.user.id);
  return transaction(async (tx) => {
    await tx.telegramBusinessConnection.upsert({
      where: { connectionId: bc.id },
      create: {
        connectionId: bc.id,
        integrationId,
        tgUserId: String(bc.user.id),
        username: bc.user.username ?? null,
        displayName,
        isEnabled: bc.is_enabled,
        canReply,
        connectedAt: new Date(bc.date * 1000),
      },
      update: {
        integrationId,
        tgUserId: String(bc.user.id),
        username: bc.user.username ?? null,
        displayName,
        isEnabled: bc.is_enabled,
        canReply,
      },
    });
    return ensureChannelAccount(
      {
        channel: 'TELEGRAM_BUSINESS',
        name: bc.user.username ? `@${bc.user.username}` : displayName,
        externalAccountId: bc.id,
        segment: 'RETAIL',
        integrationId,
        linkColumn: false,
        config: {
          tgUserId: String(bc.user.id),
          isEnabled: bc.is_enabled,
          canReply,
        },
        sourceName: 'Telegram',
      },
      actor,
      { tx },
    );
  });
}

async function accountOf(integrationId: string, connectionId: string) {
  const acc = await prisma.channelAccount.findFirst({
    where: { channel: 'TELEGRAM_BUSINESS', externalAccountId: connectionId, deletedAt: null },
  });
  if (acc) return acc;
  // `business_connection` hali kelmagan: Bot API'dan so'raladi (sandbox'da tarmoq yo'q → xato,
  // inbox qayta uradi).
  const bot = await getBotById(integrationId);
  if (!bot) throw new AppError('INTEGRATION_NOT_CONNECTED');
  const bc = await callBot<BusinessConnection>(
    bot.token,
    'getBusinessConnection',
    { business_connection_id: connectionId },
    { integrationId },
  );
  return upsertBusinessConnection(integrationId, bc);
}

/** Kompaniyaning boshqa o'z akkauntlari/botlari (9.3.2) — mijoz bo'lmaydi. */
async function ownIds(): Promise<Set<string>> {
  const s = new Set(await getSetting('company.ownChannelIds'));
  const bots = await prisma.integration.findMany({
    where: { kind: { in: ['TELEGRAM_BOT', 'TELEGRAM_ACCOUNT'] }, deletedAt: null },
    select: { externalId: true },
  });
  for (const b of bots) if (b.externalId) s.add(b.externalId);
  return s;
}

export async function handleTelegramInbox(item: InboxItem): Promise<void | 'SKIPPED'> {
  const u = item.payload as TgUpdate;
  const integrationId = item.integrationId;
  if (!integrationId || typeof u?.update_id !== 'number') return 'SKIPPED';

  if (u.business_connection) {
    await upsertBusinessConnection(integrationId, u.business_connection);
    return;
  }

  const bm = u.business_message ?? u.edited_business_message;
  const connectionId =
    bm?.business_connection_id ?? u.deleted_business_messages?.business_connection_id;
  if (connectionId) {
    const acc = await accountOf(integrationId, connectionId);
    if (!acc.isActive) return 'SKIPPED';
    const owner = (acc.config as Record<string, unknown>).tgUserId as string | undefined;
    if (u.business_message) {
      const chatId = String(u.business_message.chat.id);
      const own = await ownIds();
      if (own.has(chatId) && chatId !== owner) return 'SKIPPED';
      const ev = messageEvent(u.business_message, owner ?? null);
      if (!ev || ev.kind !== 'message') return 'SKIPPED';
      if (!ev.echo) {
        await tryHandoff({
          accountId: acc.id,
          connectionId,
          identity: ev.from,
          text: ev.text,
        });
      }
    }
    await processInboundJob({
      data: { accountId: acc.id, raw: u },
    } as Job<{ accountId: string; raw: unknown }>);
    void touchEvent(integrationId, true);
    return;
  }

  if (u.message) {
    await handleStaffMessage(u.message, u.update_id);
    return;
  }
  if (u.callback_query) {
    await handleCallback(u.callback_query, u.update_id);
    return;
  }
  return 'SKIPPED';
}

/** Webhook tanasini `WebhookInbox`ga yozish (route va simulyator uchun umumiy). */
export async function intakeTelegramUpdate(integrationId: string, update: TgUpdate) {
  const bm = update.business_message ?? update.edited_business_message ?? update.message;
  const chat = bm?.chat.id ?? update.deleted_business_messages?.chat.id;
  return intake(TG_INBOX_PROVIDER, integrationId, [
    {
      dedupeKey: `${integrationId}:${update.update_id}`,
      groupKey: chat !== undefined ? `${integrationId}:${chat}` : null,
      payload: update,
    },
  ]);
}

/** `inbound-message:TELEGRAM_BUSINESS` simulyatori (9.2.7): haqiqiy webhook tanasi yasaladi. */
export async function simulateBusinessInbound(body: unknown): Promise<unknown> {
  const b = body as {
    accountId: string;
    externalUserId: string;
    text?: string;
    username?: string;
    displayName?: string;
  };
  const acc = await prisma.channelAccount.findFirst({
    where: { id: b.accountId, channel: 'TELEGRAM_BUSINESS', deletedAt: null },
  });
  const integrationId = (acc?.config as Record<string, unknown> | undefined)?.integrationId;
  if (!acc?.externalAccountId || typeof integrationId !== 'string') {
    throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND');
  }
  const numeric = /^\d{1,15}$/.test(b.externalUserId);
  const chatId = numeric ? Number(b.externalUserId) : 9_000_000_000 + randomInt(1_000_000_000);
  const [first, ...last] = (b.displayName ?? 'Mijoz').split(' ');
  const update: TgUpdate = {
    update_id: randomInt(1, 2_000_000_000),
    business_message: {
      business_connection_id: acc.externalAccountId,
      message_id: randomInt(1, 2_000_000_000),
      date: Math.floor(Date.now() / 1000),
      chat: {
        id: chatId,
        type: 'private',
        first_name: first ?? 'Mijoz',
        ...(last.length ? { last_name: last.join(' ') } : {}),
        ...(b.username ? { username: b.username } : {}),
      },
      from: { id: chatId, first_name: first ?? 'Mijoz' },
      text: b.text ?? '',
    },
  };
  const r = await intakeTelegramUpdate(integrationId, update);
  return { inboxIds: r.inserted, updateId: update.update_id, chatId: String(chatId) };
}
