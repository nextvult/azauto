import { randomUUID } from 'node:crypto';
import { normalizePhone, simulateInboundBody } from '@azauto/shared';
import { AppError, fromZod } from '../../../lib/errors.js';
import { loadAccount } from '../../conversations/channels.js';
import { processInboundEvent } from '../../conversations/inbound.js';
import type { InboxItem } from '../core/registry.js';
import { intake } from '../core/webhook.js';

/**
 * `inbound-message:SMS` simulyatori (9.2.7, sinov rejimi paneli): mijozdan kelgan SMS
 * `WebhookInbox` (`sms-inbound`) orqali `processInboundEvent`ga o'tadi — butun zanjir sinaladi.
 *
 * Eskiz kiruvchi SMS bermaydi, shuning uchun haqiqiy webhook yo'q; ishlovchi faqat simulyator
 * uchun. Kiruvchi xabar uchun akkauntning segment manbasi (`leadSourceId`) majburiy (2-modul
 * 2.10.1): segmentsiz (faqat chiqish) SMS akkauntida `CHANNEL_ACCOUNT_NOT_FOUND` (`NO_LEAD_SOURCE`).
 */

export const SMS_INBOUND_PROVIDER = 'sms-inbound';

interface SmsInboundPayload {
  accountId: string;
  phone: string;
  text: string;
  at: string;
  displayName?: string | null;
}

export async function simulateSmsInbound(raw: unknown): Promise<unknown> {
  const p = simulateInboundBody.safeParse(raw);
  if (!p.success) throw fromZod(p.error);
  const b = p.data;
  const acc = await loadAccount(b.accountId);
  const integrationId = acc?.config.integrationId;
  if (!acc || acc.channel !== 'SMS' || typeof integrationId !== 'string') {
    throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND', { details: { accountId: b.accountId } });
  }
  if (!acc.leadSourceId) {
    throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND', {
      details: { accountId: b.accountId, reason: 'NO_LEAD_SOURCE' },
    });
  }
  if (b.attachments?.length) {
    throw new AppError('MESSAGE_CONTENT_UNSUPPORTED', { details: { detail: 'SMS_TEXT_ONLY' } });
  }
  const phone = normalizePhone(b.phone ?? b.externalUserId)?.e164;
  if (!phone) throw new AppError('SMS_PHONE_UNSUPPORTED');
  const payload: SmsInboundPayload = {
    accountId: acc.id,
    phone,
    text: b.text ?? '',
    at: new Date().toISOString(),
    displayName: b.displayName ?? null,
  };
  const r = await intake(SMS_INBOUND_PROVIDER, integrationId, [
    { dedupeKey: `sim:${randomUUID()}`, groupKey: `${integrationId}:${phone}`, payload },
  ]);
  return { inboxIds: r.inserted, phone };
}

/** Inbox ishlovchisi: `message` hodisasi, profil = telefon raqami (E.164). */
export async function handleSmsInbound(item: InboxItem): Promise<void | 'SKIPPED'> {
  const p = item.payload as SmsInboundPayload;
  if (!p?.accountId || !p.phone) return 'SKIPPED';
  await processInboundEvent(p.accountId, {
    kind: 'message',
    externalId: `sms-in:${item.id}`,
    at: new Date(p.at),
    from: {
      externalId: p.phone,
      phone: p.phone,
      ...(p.displayName ? { displayName: p.displayName } : {}),
    },
    type: 'TEXT',
    text: p.text,
  });
}
