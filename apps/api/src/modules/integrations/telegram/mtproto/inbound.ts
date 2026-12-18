import { randomInt } from 'node:crypto';
import { simulateInboundBody } from '@azauto/shared';
import { AppError, fromZod } from '../../../../lib/errors.js';
import { prisma } from '../../../../lib/prisma.js';
import { redis } from '../../../../lib/redis.js';
import type { IdentityRef, InboundEvent } from '../../../conversations/channels.js';
import { loadAccount } from '../../../conversations/channels.js';
import { processInboundEvent } from '../../../conversations/inbound.js';
import { getSetting } from '../../../settings/settings.service.js';
import { touchEvent } from '../../core/integrations.service.js';
import type { InboxItem } from '../../core/registry.js';
import { intake, type IntakeChunk } from '../../core/webhook.js';
import type { TgMessageInfo, TgUpdate, TgUserInfo } from './client.js';
import { extIdOf, sentKey, TG_MTPROTO_PROVIDER } from './shared.js';

/**
 * Kiruvchi oqim (9.5.4): `tg-worker` MTProto hodisasini `InboundEvent`ga aylantiradi va
 * `WebhookInbox`ga yozadi (`tg-mtproto`); worker `processInboundEvent`ni chaqiradi.
 *
 * Qaror: 9.5.4 da `tg-worker` `processInboundEvent`ni o'zi chaqiradi deyilgan. Hodisa avval
 * `WebhookInbox`ga yoziladi (9.2.3 karkasi): baza yoki 2-modul vaqtincha ishlamasa xabar
 * yo'qolmaydi (5 marta qayta urinish, `FAILED`, admin «qayta ishlash»), takrorlar bazadagi
 * kalit bilan tashlanadi, simulyator ham shu yo'ldan o'tadi.
 */

/** Inbox qatori: bitta hodisa. `deleted` da suhbat noma'lum bo'lsa `msgId` bo'yicha topiladi. */
interface TgInboxPayload {
  accountId: string;
  event?: InboundEvent;
  deletedMsgId?: number;
}

const displayNameOf = (u?: TgUserInfo | null) =>
  u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || null : null;

function identityOf(peerId: string, u?: TgUserInfo | null): IdentityRef {
  const name = displayNameOf(u);
  return {
    externalId: peerId,
    ...(u?.username ? { username: u.username } : {}),
    ...(name ? { displayName: name } : {}),
    // Telegram raqamni aniq bergan bo'lsa (kontakt) — 9.3.2.
    ...(u?.phone ? { phone: `+${u.phone.replace(/\D/g, '')}` } : {}),
  };
}

function messageEvent(
  m: TgMessageInfo,
  crmMessageId: string | null,
): Extract<InboundEvent, { kind: 'message' }> {
  const externalId = extIdOf(m.peerId, m.id);
  const base = {
    kind: 'message' as const,
    externalId,
    at: new Date(m.date * 1000),
    from: identityOf(m.peerId, m.out ? null : m.sender),
    ...(m.out ? { echo: crmMessageId ? { crmMessageId } : {} } : {}),
    ...(m.replyToMsgId ? { replyToExternalId: extIdOf(m.peerId, m.replyToMsgId) } : {}),
    ...(m.groupedId ? { albumId: m.groupedId } : {}),
  };
  const md = m.media;
  if (!md) return { ...base, type: 'TEXT', text: m.text };
  if (md.kind === 'LOCATION' && md.location) {
    return {
      ...base,
      type: 'LOCATION',
      location: {
        lat: md.location.lat,
        lng: md.location.lng,
        ...(md.location.label ? { label: md.location.label } : {}),
      },
    };
  }
  if (md.kind === 'CONTACT' && md.contact) {
    const phone = md.contact.phone.replace(/\D/g, '');
    return {
      ...base,
      type: 'CONTACT',
      contact: { name: md.contact.name, phones: phone ? [`+${phone}`] : [] },
    };
  }
  return {
    ...base,
    type: md.kind,
    ...(m.text ? { text: m.text } : {}),
    media: {
      id: externalId,
      ...(md.mime ? { mime: md.mime } : {}),
      ...(md.name ? { name: md.name } : {}),
      ...(md.size ? { size: md.size } : {}),
    },
  };
}

export interface ConvertCtx {
  integrationId: string;
  accountId: string;
  selfId: string;
  /** Kompaniyaning o'z akkauntlari (mijoz bo'lmaydi, 9.3.2). */
  ownIds: Set<string>;
}

/** Faqat shaxsiy chatlar; guruh, kanal, botlar va kompaniyaning o'z raqamlari tashlanadi. */
function skipPeer(ctx: ConvertCtx, m: TgMessageInfo): boolean {
  if (m.peerType !== 'user') return true;
  if (m.peerId === ctx.selfId || ctx.ownIds.has(m.peerId)) return true;
  if (!m.out && m.sender?.isBot) return true;
  return false;
}

/** MTProto hodisasi → inbox bo'laklari (`dedupeKey`, `groupKey`, hodisa). */
export async function toInboxChunks(ctx: ConvertCtx, u: TgUpdate): Promise<IntakeChunk[]> {
  const chunk = (key: string, peerId: string | null, p: Omit<TgInboxPayload, 'accountId'>) => ({
    dedupeKey: `${ctx.integrationId}:${key}`,
    groupKey: peerId ? `${ctx.integrationId}:${peerId}` : null,
    payload: { accountId: ctx.accountId, ...p } satisfies TgInboxPayload,
  });
  switch (u.kind) {
    case 'message': {
      const m = u.message;
      if (skipPeer(ctx, m)) return [];
      const externalId = extIdOf(m.peerId, m.id);
      // `out = true`: CRM yuborgani (`tg:sent` da bor) yoki xodim telefondan yozgani (`echo: {}`).
      const crm = m.out ? await redis.get(sentKey(ctx.integrationId, externalId)) : null;
      return [chunk(`m:${externalId}`, m.peerId, { event: messageEvent(m, crm) })];
    }
    case 'edited': {
      const m = u.message;
      if (skipPeer(ctx, m) || m.out) return [];
      const externalId = extIdOf(m.peerId, m.id);
      const at = new Date((m.editDate ?? m.date) * 1000);
      return [
        chunk(`e:${externalId}:${m.editDate ?? m.date}`, m.peerId, {
          event: { kind: 'edited', externalId, text: m.text, at },
        }),
      ];
    }
    case 'deleted':
      return u.ids.map((id) =>
        u.peerId
          ? chunk(`d:${extIdOf(u.peerId, id)}`, u.peerId, {
              event: { kind: 'deleted', externalId: extIdOf(u.peerId, id), at: new Date() },
            })
          : chunk(`d:?:${id}`, null, { deletedMsgId: id }),
      );
    case 'readOutbox':
      if (u.peerId === ctx.selfId || ctx.ownIds.has(u.peerId)) return [];
      return [
        chunk(`r:${u.peerId}:${u.maxId}`, u.peerId, {
          event: { kind: 'readUpTo', from: { externalId: u.peerId }, at: new Date() },
        }),
      ];
    default:
      return [];
  }
}

export async function ownTelegramIds(): Promise<Set<string>> {
  const rows = await prisma.integration.findMany({
    where: { kind: 'TELEGRAM_ACCOUNT', deletedAt: null, externalId: { not: null } },
    select: { externalId: true },
  });
  return new Set([
    ...(await getSetting('company.ownChannelIds')),
    ...rows.map((r) => r.externalId!),
  ]);
}

/** JSON'dan qaytgan hodisada sanalar satr bo'ladi. */
function revive(ev: InboundEvent): InboundEvent {
  return { ...ev, at: new Date(ev.at) };
}

/** `tg-mtproto` inbox ishlovchisi. */
export async function handleMtprotoInbox(item: InboxItem): Promise<void | 'SKIPPED'> {
  const p = item.payload as TgInboxPayload;
  if (!p?.accountId) return 'SKIPPED';
  if (p.deletedMsgId !== undefined) {
    // Shaxsiy chatda o'chirish hodisasida suhbat yo'q: xabar ID akkaunt ichida noyob.
    const refs = await prisma.messageExternalRef.findMany({
      where: { channelAccountId: p.accountId, externalId: { endsWith: `:${p.deletedMsgId}` } },
      select: { externalId: true },
      take: 5,
    });
    if (!refs.length) return 'SKIPPED';
    for (const r of refs) {
      await processInboundEvent(p.accountId, {
        kind: 'deleted',
        externalId: r.externalId,
        at: new Date(),
      });
    }
    return;
  }
  if (!p.event) return 'SKIPPED';
  await processInboundEvent(p.accountId, revive(p.event));
  if (item.integrationId && p.event.kind === 'message' && !p.event.echo) {
    void touchEvent(item.integrationId, true);
  }
}

/** Inbox'ga yozish (`tg-worker` va simulyator uchun umumiy). */
export async function intakeTgUpdate(ctx: ConvertCtx, u: TgUpdate) {
  const chunks = await toInboxChunks(ctx, u);
  if (!chunks.length) return { inserted: [] as string[], duplicates: 0 };
  return intake(TG_MTPROTO_PROVIDER, ctx.integrationId, chunks);
}

/** `inbound-message:TELEGRAM` simulyatori (9.2.7): MTProto hodisasi yasalib inbox'dan o'tadi. */
export async function simulateMtprotoInbound(raw: unknown): Promise<unknown> {
  const p = simulateInboundBody.safeParse(raw);
  if (!p.success) throw fromZod(p.error);
  const b = p.data;
  const acc = await loadAccount(b.accountId);
  const integrationId = acc?.config.integrationId;
  if (!acc || acc.channel !== 'TELEGRAM' || typeof integrationId !== 'string') {
    throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND', { details: { accountId: b.accountId } });
  }
  const peerId = /^\d{1,15}$/.test(b.externalUserId)
    ? b.externalUserId
    : String(7_000_000_000 + randomInt(1_000_000_000));
  const [first, ...last] = (b.displayName ?? 'Mijoz').split(' ');
  const msg: TgMessageInfo = {
    peerId,
    peerType: 'user',
    id: randomInt(1, 2_000_000_000),
    out: false,
    date: Math.floor(Date.now() / 1000),
    text: b.text ?? '',
    sender: {
      id: peerId,
      firstName: first ?? 'Mijoz',
      lastName: last.join(' ') || null,
      username: b.username ?? null,
      phone: b.phone ? b.phone.replace(/\D/g, '') : null,
    },
  };
  const r = await intakeTgUpdate(
    {
      integrationId,
      accountId: acc.id,
      selfId: acc.externalAccountId ?? '',
      ownIds: await ownTelegramIds(),
    },
    { kind: 'message', message: msg },
  );
  return { inboxIds: r.inserted, peerId, messageId: msg.id };
}
