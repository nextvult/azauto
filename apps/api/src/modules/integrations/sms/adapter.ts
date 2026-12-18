import { normalizePhone } from '@azauto/shared';
import { prisma } from '../../../lib/prisma.js';
import { DEFAULT_TIMEZONE, isWithin, type TimeWindow } from '../../../lib/time.js';
import type {
  ChannelAdapter,
  ChannelCapabilities,
  OutboundSendRequest,
  SendResult,
} from '../../conversations/channels.js';
import { getCompanyTimezone, getSetting } from '../../settings/settings.service.js';
import { findIntegration } from '../core/integrations.service.js';
import { eskizPhone, eskizSend } from './eskiz.js';
import { smsParts } from './parts.js';

/**
 * SMS kanal adapteri (9.9, 2-modul `ChannelAdapter`). Faqat matn, faqat O'zbekiston raqami.
 * `sandboxSafe` YO'Q: sandbox'da 2-modul `adapter.send`ni chaqirmaydi (`SandboxOutbox`).
 */

export const SMS_CAPABILITIES: ChannelCapabilities = {
  writable: true,
  canInitiateByPhone: true,
  replyWindow: null,
  maxTextLength: 2000,
  splitLongText: false,
  supports: {
    image: false,
    video: false,
    audio: false,
    voice: false,
    file: false,
    location: false,
    sticker: false,
    reply: false,
    caption: false,
  },
  voiceMimeTypes: [],
  maxFileBytes: 0,
  receipts: { delivered: true, read: false },
  receivesClientEdits: false,
  deletedContentPolicy: 'HIDE',
  canEditOutbound: false,
};

// `preflight` sinxron: reklama tungi oynasi xotiradagi nusxadan (1 daqiqada yangilanadi).
const quiet: { window: TimeWindow; tz: string; at: number; loading: boolean } = {
  window: { start: '18:00', end: '09:00' },
  tz: DEFAULT_TIMEZONE,
  at: 0,
  loading: false,
};

export async function refreshQuietHours(): Promise<void> {
  quiet.loading = true;
  try {
    quiet.window = await getSetting('sms.adQuietHours');
    quiet.tz = await getCompanyTimezone();
    quiet.at = Date.now();
  } finally {
    quiet.loading = false;
  }
}

function quietWindow() {
  if (Date.now() - quiet.at > 60_000 && !quiet.loading) void refreshQuietHours().catch(() => {});
  return quiet;
}

const addressOf = (req: OutboundSendRequest) =>
  normalizePhone(req.to.address ?? req.to.identity?.externalId ?? '')?.e164 ?? null;

function check(
  req: OutboundSendRequest,
):
  | { ok: true; mobile: string }
  | { ok: false; reason: 'CONTENT_UNSUPPORTED' | 'NO_ADDRESS'; detail: string } {
  if (req.type !== 'TEXT' || !req.text?.trim()) {
    return { ok: false, reason: 'CONTENT_UNSUPPORTED', detail: 'SMS_TEXT_ONLY' };
  }
  const raw = req.to.address ?? req.to.identity?.externalId;
  if (!raw) return { ok: false, reason: 'NO_ADDRESS', detail: 'SMS_NO_PHONE' };
  const mobile = eskizPhone(addressOf(req));
  if (!mobile) return { ok: false, reason: 'NO_ADDRESS', detail: 'SMS_PHONE_UNSUPPORTED' };
  return { ok: true, mobile };
}

export const smsAdapter: ChannelAdapter = {
  channel: 'SMS',
  capabilities: () => SMS_CAPABILITIES,

  preflight(req) {
    const c = check(req);
    if (!c.ok) return { ok: false, reason: c.reason };
    const warnings: string[] = [];
    const q = quietWindow();
    if (req.authorType === 'USER' && isWithin(q.window, new Date(), q.tz)) {
      warnings.push('SMS_NIGHT_WARNING');
    }
    return { ok: true, warnings };
  },

  async send(req): Promise<SendResult> {
    const c = check(req);
    if (!c.ok) return { ok: false, reason: c.reason, retryable: false, detail: c.detail };
    const integrationId = req.account.config.integrationId as string | undefined;
    const row = integrationId ? await findIntegration(integrationId) : null;
    if (!row || row.kind !== 'SMS_ESKIZ' || row.status === 'DISABLED') {
      return { ok: false, reason: 'CHANNEL_DISCONNECTED', retryable: false };
    }
    const text = req.text!;
    const r = await eskizSend(row, c.mobile, text);
    await trackDispatch(req, text, r.ok ? { eskizId: r.eskizId } : r);
    if (r.ok) return { ok: true, externalIds: [r.eskizId], status: 'SENT' };
    return r;
  },
};

/** `SmsDispatch` yangilanadi; chatdan qo'lda yuborilgan bo'lsa `MANUAL` qatori yaratiladi. */
async function trackDispatch(
  req: OutboundSendRequest,
  text: string,
  r: { eskizId: string } | { reason: string; ambiguous?: boolean; retryable: boolean },
) {
  const data =
    'eskizId' in r
      ? { eskizId: r.eskizId, status: 'SENT' as const, errorCode: null }
      : r.ambiguous
        ? { errorCode: 'UNCONFIRMED' }
        : r.retryable
          ? { errorCode: r.reason }
          : { status: 'FAILED' as const, errorCode: r.reason };
  const upd = await prisma.smsDispatch.updateMany({ where: { messageId: req.messageId }, data });
  if (upd.count === 0) {
    await prisma.smsDispatch.create({
      data: {
        kind: 'MANUAL',
        messageId: req.messageId,
        phone: addressOf(req) ?? '',
        text,
        parts: smsParts(text).parts,
        status: 'QUEUED',
        ...data,
      },
    });
  }
}
