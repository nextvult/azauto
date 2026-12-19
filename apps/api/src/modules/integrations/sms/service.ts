import { normalizePhone } from '@azauto/shared';
import { logger } from '../../../lib/logger.js';
import { prisma, type Db, type Tx } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import type { SmsKind, SmsService, SmsSkipReason } from '../../../lib/sms.js';
import { localDate } from '../../../lib/time.js';
import { sendSystemMessage } from '../../conversations/send.service.js';
import { getCompanyTimezone, getSetting } from '../../settings/settings.service.js';
import { externalAllowed } from '../core/http.js';
import type { IntegrationRow } from '../core/integrations.service.js';
import { recordSandbox } from '../core/sandbox.js';
import { activeEskiz, eskizPhone, eskizSend } from './eskiz.js';
import { smsParts } from './parts.js';

/**
 * `SmsService` (S.2.10, 9.9): pul himoyasi limitlari va yuborish.
 * - `clientId` bo'lsa — 2-modul `sendSystemMessage` (chatda ko'rinadi, kanal SMS).
 * - `clientId` yo'q yoki `SHOP_OTP` — to'g'ridan-to'g'ri Eskiz (sandbox'da `SandboxOutbox`).
 *
 * `sandboxSafe: true`: o'zi tarmoqqa chiqmaydi — chat yo'li 2-modul sandbox'iga, to'g'ridan-to'g'ri
 * yo'l `externalAllowed()` tekshiruviga tayanadi.
 */

type Input = Parameters<SmsService['sendAutomated']>[1];
type Result = Awaited<ReturnType<SmsService['sendAutomated']>>;

const PURPOSE: Partial<Record<SmsKind, string>> = {
  FORM_LEAD: 'FORM_SMS',
  ORDER_DELIVERED: 'ORDER_DELIVERED',
  PAD_REMINDER: 'REMINDER_SMS',
  TG_NOT_FOUND_LINK: 'TG_NOT_FOUND',
  TEST: 'TEST_SMS',
};

export const smsKeys = {
  formPhone: (key: string) => `sms:form:phone:${key}`,
  formDay: (day: string) => `sms:form:day:${day}`,
  padTick: (window: number) => `sms:pad:tick:${window}`,
};
export const PAD_TICK_MS = 10 * 60_000;

async function primaryPhone(db: Db, clientId: string): Promise<string | null> {
  const p = await db.clientPhone.findFirst({
    where: { clientId },
    orderBy: { position: 'asc' },
    select: { e164: true },
  });
  return p?.e164 ?? null;
}

async function skipRow(
  db: Db,
  kind: SmsKind,
  input: Input,
  phone: string,
  reason: SmsSkipReason,
  dayKey: string | null,
): Promise<Result> {
  const d = await db.smsDispatch.create({
    data: {
      kind,
      refId: input.refId,
      dayKey,
      clientId: input.clientId ?? null,
      phone,
      text: storedText(kind, input.text),
      parts: smsParts(input.text).parts,
      status: 'SKIPPED',
      skipReason: reason,
    },
    select: { id: true },
  });
  return { status: 'SKIPPED', reason, dispatchId: d.id };
}

/**
 * Bazaga yoziladigan matn: OTP kodi (`SHOP_OTP`) ochiq saqlanmaydi — baza yoki zaxira nusxasini
 * o'qigan odam kod bilan do'kon hisobiga kira olmasin. Yuborishda asl matn ishlatiladi.
 */
function storedText(kind: SmsKind, text: string): string {
  return kind === 'SHOP_OTP' ? text.replace(/\d{4,8}/g, (d) => '*'.repeat(d.length)) : text;
}

export async function sendAutomated(
  kind: SmsKind,
  input: Input,
  opts: { tx?: Tx } = {},
): Promise<Result> {
  const viaChat = !!input.clientId && kind !== 'SHOP_OTP';
  // Chat yo'li chaqiruvchi tranzaksiyasida (qoida bekor bo'lsa hammasi bekor); to'g'ridan-to'g'ri
  // yo'l tarmoqqa chiqadi, shuning uchun tranzaksiyadan tashqarida.
  const db: Db = viaChat ? (opts.tx ?? prisma) : prisma;
  const tz = await getCompanyTimezone();
  const today = localDate(new Date(), tz);
  const dayKey = kind === 'TG_NOT_FOUND_LINK' ? today : null;

  const raw = input.phone ?? (input.clientId ? await primaryPhone(db, input.clientId) : null);
  const row = await activeEskiz();
  if (!row) return skipRow(db, kind, input, raw ?? '', 'NOT_CONNECTED', dayKey);
  if (!raw) return skipRow(db, kind, input, '', 'NO_PHONE', dayKey);
  const norm = normalizePhone(raw);
  const mobile = eskizPhone(norm?.e164);
  if (!norm || !mobile) return skipRow(db, kind, input, raw, 'INVALID_PHONE', dayKey);
  const phone = norm.e164;

  const limits = await getSetting('sms.limits');
  if (kind === 'TG_NOT_FOUND_LINK') {
    if (!input.clientId) return skipRow(db, kind, input, phone, 'NO_PHONE', dayKey);
    const sent = await db.smsDispatch.count({
      where: { kind, clientId: input.clientId, dayKey, status: { not: 'SKIPPED' } },
    });
    if (limits.tgNotFoundPerClientPerDay <= 0) {
      return skipRow(db, kind, input, phone, 'DAILY_LIMIT', dayKey);
    }
    if (sent >= limits.tgNotFoundPerClientPerDay) {
      return skipRow(db, kind, input, phone, 'ALREADY_SENT', dayKey);
    }
  }

  // 1) Takror: noyob indeks (`kind, refId` / `kind, clientId, dayKey`) — `ON CONFLICT DO NOTHING`.
  const [d] = await db.smsDispatch.createManyAndReturn({
    data: [
      {
        kind,
        refId: input.refId,
        dayKey,
        clientId: input.clientId ?? null,
        phone,
        text: storedText(kind, input.text),
        parts: smsParts(input.text).parts,
        status: 'QUEUED',
      },
    ],
    skipDuplicates: true,
    select: { id: true },
  });
  if (!d) return skipRow(db, kind, input, phone, 'ALREADY_SENT', dayKey);

  // 2) Redis limitlari; keyingi qadam o'tmasa — orqaga qaytariladi.
  const undo: Array<() => Promise<unknown>> = [];
  const skip = async (reason: SmsSkipReason): Promise<Result> => {
    for (const u of undo.reverse()) await u().catch(() => undefined);
    await db.smsDispatch.update({
      where: { id: d.id },
      data: { status: 'SKIPPED', skipReason: reason },
    });
    return { status: 'SKIPPED', reason, dispatchId: d.id };
  };
  if (kind === 'FORM_LEAD') {
    if (limits.formLeadPerPhoneHours > 0) {
      const k = smsKeys.formPhone(norm.key);
      const ok = await redis.set(k, d.id, 'EX', limits.formLeadPerPhoneHours * 3600, 'NX');
      if (!ok) return skip('PHONE_24H');
      undo.push(() => redis.del(k));
    }
    const dk = smsKeys.formDay(today);
    const n = await redis.incr(dk);
    if (n === 1) await redis.expire(dk, 2 * 86_400);
    undo.push(() => redis.decr(dk));
    if (n > limits.formLeadDaily) return skip('DAILY_LIMIT');
  }
  if (kind === 'PAD_REMINDER') {
    const tk = smsKeys.padTick(Math.floor(Date.now() / PAD_TICK_MS));
    const n = await redis.incr(tk);
    if (n === 1) await redis.pexpire(tk, PAD_TICK_MS * 2);
    undo.push(() => redis.decr(tk));
    if (n > limits.padReminderPerTick) return skip('PER_TICK_LIMIT');
  }

  // 3) Yuborish.
  if (viaChat) {
    const r = await sendSystemMessage(
      {
        clientId: input.clientId!,
        authorType: input.authorType ?? 'AUTO',
        purpose: input.purpose ?? PURPOSE[kind] ?? kind,
        target: { channel: 'SMS', address: phone },
        text: input.text,
        idempotencyKey: `sms.${d.id}`,
      },
      opts.tx ? { tx: opts.tx } : {},
    );
    if (r.status === 'SKIPPED') {
      const reason: SmsSkipReason =
        r.reason === 'CLIENT_BLOCKED'
          ? 'CLIENT_BLOCKED'
          : r.reason === 'CLIENT_DELETED'
            ? 'CLIENT_DELETED'
            : r.reason === 'NO_TARGET'
              ? 'NO_PHONE'
              : 'PROVIDER_ERROR';
      return skip(reason);
    }
    await db.smsDispatch.update({ where: { id: d.id }, data: { messageId: r.message.id } });
    return { status: 'QUEUED', dispatchId: d.id, messageId: r.message.id };
  }
  const sent = await sendDirect(row, { id: d.id, kind, phone, mobile, text: input.text });
  if (!sent) return skip('PROVIDER_ERROR');
  return { status: 'QUEUED', dispatchId: d.id };
}

/** To'g'ridan-to'g'ri Eskiz (chatga yozilmaydi). Sandbox'da faqat `SandboxOutbox`. */
async function sendDirect(
  row: IntegrationRow,
  d: { id: string; kind: SmsKind; phone: string; mobile: string; text: string },
): Promise<boolean> {
  if (!externalAllowed()) {
    const eskizId = await recordSandbox({
      channel: 'SMS',
      integrationId: row.id,
      // OTP kodi sandbox jadvaliga ham yozilmaydi.
      payload: { kind: d.kind, to: d.phone, ...(d.kind === 'SHOP_OTP' ? {} : { text: d.text }) },
    });
    await prisma.smsDispatch.update({ where: { id: d.id }, data: { status: 'SENT', eskizId } });
    return true;
  }
  const r = await eskizSend(row, d.mobile, d.text);
  if (r.ok) {
    await prisma.smsDispatch.update({
      where: { id: d.id },
      data: { status: 'SENT', eskizId: r.eskizId },
    });
    return true;
  }
  if (r.ambiguous) {
    // Yetib borgan bo'lishi mumkin: qayta yuborilmaydi, hisob-kitobda yuborilgan deb qoladi.
    await prisma.smsDispatch.update({ where: { id: d.id }, data: { errorCode: 'UNCONFIRMED' } });
    logger.warn({ dispatchId: d.id, kind: d.kind }, 'SMS: javob kelmadi (noaniq)');
    return true;
  }
  await prisma.smsDispatch.update({
    where: { id: d.id },
    data: { status: 'FAILED', errorCode: r.detail?.startsWith('SMS_') ? r.detail : r.reason },
  });
  return false;
}

export const eskizSmsService: SmsService = {
  sandboxSafe: true,
  isConnected: async () => !!(await activeEskiz()),
  sendAutomated,
};
