import { z } from 'zod';
import type { SettingDefinition } from './settings.js';

/**
 * 9-modul (Integratsiyalar): sozlamalar (9.26, S.6), turlar va API sxemalari (9.23).
 * Maxfiy qiymatlar bu yerda **yo'q** (9.2.2): ular faqat `Integration.secretsEnc`da.
 */

export const INTEGRATION_KINDS = [
  'TELEGRAM_BOT',
  'TELEGRAM_API_APP',
  'TELEGRAM_ACCOUNT',
  'META_APP',
  'INSTAGRAM_ACCOUNT',
  'FACEBOOK_PAGE',
  'WHATSAPP',
  'META_CAPI',
  'SMS_ESKIZ',
  'PBX',
  'STT_AISHA',
  'AI_CLAUDE',
  'PAYME',
  'CLICK',
  'ONEC',
  'FCM',
  'DIGITALOCEAN',
] as const;
export type IntegrationKind = (typeof INTEGRATION_KINDS)[number];

export const INTEGRATION_STATUSES = [
  'CONNECTING',
  'CONNECTED',
  'ERROR',
  'LOGGED_OUT',
  'DISABLED',
] as const;
export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number];

export const INBOX_STATUSES = ['PENDING', 'DONE', 'FAILED', 'SKIPPED'] as const;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const window = z.object({ start: hhmm, end: hhmm }).strict();
const localized = z.object({ uz: z.string().max(4000), ru: z.string().max(4000) }).strict();

const g = <S extends z.ZodType>(
  section: string,
  schema: S,
  def: z.output<S>,
  isPublic = false,
): SettingDefinition<S> => ({ scope: 'GLOBAL', public: isPublic, section, schema, default: def });

const hourlyMap = z.record(z.string(), z.number().int().min(0).max(100_000));
const price = z
  .object({
    input: z.number().min(0),
    output: z.number().min(0),
    cacheRead: z.number().min(0),
    cacheWrite: z.number().min(0),
  })
  .strict();

export const AI_EFFORTS = ['low', 'medium', 'high'] as const;

export const integrationsSettings = {
  'company.ownChannelIds': g('integrations', z.array(z.string().min(1).max(100)).max(200), []),
  'integrations.rateLimits': g(
    'integrations',
    z
      .object({
        telegramBotPerSec: z.number().int().min(1).max(1000),
        telegramPerChatPerSec: z.number().int().min(1).max(100),
        telegramAccountPerSec: z.number().int().min(1).max(100),
        metaPerChatPerSec: z.number().int().min(1).max(100),
        whatsappPerSec: z.number().int().min(1).max(1000),
        smsPerSec: z.number().int().min(1).max(1000),
      })
      .strict(),
    {
      telegramBotPerSec: 30,
      telegramPerChatPerSec: 1,
      telegramAccountPerSec: 1,
      metaPerChatPerSec: 1,
      whatsappPerSec: 80,
      smsPerSec: 5,
    },
  ),
  'meta.graphVersion': g('meta', z.string().regex(/^v\d{1,3}\.\d{1,2}$/), 'v23.0'),
  'meta.capi': g('meta', z.object({ enabled: z.boolean(), sendLeads: z.boolean() }).strict(), {
    enabled: false,
    sendLeads: false,
  }),
  'telegram.handoffText': g(
    'telegram',
    z.string().trim().min(1).max(200),
    'Assalomu alaykum! Kod:',
  ),
  'telegram.handoffMinutes': g('telegram', z.number().int().min(1).max(1440), 20),
  'telegram.companyStickerSet': g(
    'telegram',
    z.string().max(100).nullable(),
    null as string | null,
  ),
  'telegram.helpText': g('telegram', z.object({ staff: localized, admin: localized }).strict(), {
    staff: {
      uz: 'Menyu tugmalari: vazifalar, bugungi va kechagi hisobot, oxirgi suhbatlar, maslahat, dam olish kuni.',
      ru: 'Кнопки меню: задачи, отчёт за сегодня и вчера, последние разговоры, совет, выходной.',
    },
    admin: {
      uz: 'Menyu tugmalari: jamoa bugun, bugungi savdo, vazifalar.',
      ru: 'Кнопки меню: команда сегодня, продажи за сегодня, задачи.',
    },
  }),
  'sms.adQuietHours': g('sms', window, { start: '18:00', end: '09:00' }, true),
  'sms.limits': g(
    'sms',
    z
      .object({
        formLeadDaily: z.number().int().min(0).max(100_000),
        formLeadPerPhoneHours: z.number().int().min(0).max(720),
        padReminderPerTick: z.number().int().min(0).max(10_000),
        tgNotFoundPerClientPerDay: z.number().int().min(0).max(10),
      })
      .strict(),
    {
      formLeadDaily: 150,
      formLeadPerPhoneHours: 24,
      padReminderPerTick: 30,
      tgNotFoundPerClientPerDay: 1,
    },
  ),
  'sms.tgNotFoundEnabled': g('sms', z.boolean(), true),
  'sms.balanceWarnUzs': g('sms', z.number().int().min(0), 30_000),
  'telephony.deviceMonitorHours': g('telephony', window, { start: '09:30', end: '19:00' }),
  'telephony.deviceOfflineMinutes': g('telephony', z.number().int().min(1).max(1440), 30),
  'telephony.ownerFirstRingSec': g('telephony', z.number().int().min(1).max(120), 10),
  'stt.auto': g(
    'stt',
    z.object({ enabled: z.boolean(), calls: z.boolean(), voiceMessages: z.boolean() }).strict(),
    { enabled: true, calls: true, voiceMessages: false },
  ),
  'stt.language': g('stt', z.enum(['uz', 'ru', 'en']), 'uz'),
  'stt.minCallSec': g('stt', z.number().int().min(0).max(3600), 90),
  'stt.dailyLimitMinutes': g('stt', z.number().int().min(0).max(100_000), 12),
  'stt.perUserDaily': g('stt', z.number().int().min(0).max(1000), 4),
  'stt.pricePerMinute': g('stt', z.number().min(0).nullable(), null as number | null),
  'stt.balanceWarnMinutes': g('stt', z.number().int().min(0), 30),
  'ai.models': g(
    'ai',
    z.object({ main: z.string().min(1).max(100), fast: z.string().min(1).max(100) }).strict(),
    { main: 'claude-opus-5-5', fast: 'claude-haiku-5-5' },
  ),
  'ai.tasks': g(
    'ai',
    z.record(
      z.string(),
      z.object({ model: z.enum(['main', 'fast']), effort: z.enum(AI_EFFORTS) }).strict(),
    ),
    {
      REPLY_SUGGEST: { model: 'main', effort: 'low' },
      CHAT_SUMMARY: { model: 'main', effort: 'low' },
      EXTRACT_CLIENT_INFO: { model: 'fast', effort: 'low' },
      RECEIPT_READ: { model: 'fast', effort: 'low' },
      WHOLESALE_LIST_PARSE: { model: 'fast', effort: 'low' },
      STAGE_SIGNALS: { model: 'fast', effort: 'low' },
      TASK_SUGGEST: { model: 'fast', effort: 'low' },
      CALL_SUMMARY: { model: 'fast', effort: 'low' },
      CALL_COACH: { model: 'fast', effort: 'low' },
      COACH_DAILY_ADVICE: { model: 'main', effort: 'medium' },
      COACH_MORNING_STRATEGY: { model: 'main', effort: 'medium' },
      COACH_TIPS: { model: 'main', effort: 'medium' },
      COACH_MONTHLY_MISTAKES: { model: 'main', effort: 'medium' },
    },
  ),
  'ai.companyInfo': g('ai', z.string().max(20_000), ''),
  'ai.prompts': g('ai', z.record(z.string(), z.string().max(20_000)), {
    rules:
      "Narx, mavjudlik va muddatni o'ylab topma — «menejer aniqlab beradi» de. Emoji ishlatma. " +
      "Mijoz aytgan mashina yoki detalni qayta so'rama. «To'lov qabul qilindi» faqat tasdiqlangan chekda. " +
      "Til — o'zbek lotin; mijoz ruscha yozsa ruscha.",
    wholesaleTone: '',
    coachCriteria:
      "Salomlashish, ehtiyojni aniqlash, afzalliklar, narxni asoslash, e'tirozga javob, keyingi qadam, xushmuomalalik.",
  }),
  'ai.limits': g('ai', z.object({ perUserHourly: hourlyMap, systemHourly: hourlyMap }).strict(), {
    perUserHourly: {
      REPLY_SUGGEST: 60,
      CHAT_SUMMARY: 30,
      EXTRACT_CLIENT_INFO: 30,
      WHOLESALE_LIST_PARSE: 20,
    },
    systemHourly: {
      EXTRACT_CLIENT_INFO: 300,
      RECEIPT_READ: 120,
      CALL_COACH: 60,
      STAGE_SIGNALS: 300,
      TASK_SUGGEST: 100,
    },
  }),
  'ai.monthlyBudgetUsd': g('ai', z.number().min(0).nullable(), null as number | null),
  'ai.pricing': g('ai', z.record(z.string(), price), {
    'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
    'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
    'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  }),
  'ai.receipts': g('ai', z.object({ enabled: z.boolean() }).strict(), { enabled: true }),
  'coach.enabled': g('coach', z.boolean(), true),
  'coach.minTalkSec': g('coach', z.number().int().min(0).max(3600), 25),
  'coach.minTextChars': g('coach', z.number().int().min(0).max(100_000), 80),
  'coach.lookbackDays': g('coach', z.number().int().min(1).max(60), 3),
  'coach.batchSize': g('coach', z.number().int().min(1).max(50), 4),
  'coach.dailyReportAt': g('coach', hhmm, '19:30'),
  'coach.grade': g(
    'coach',
    z
      .object({
        goodScore: z.number(),
        lowScore: z.number(),
        goodSales: z.number(),
        goodConnect: z.number(),
        lowConnect: z.number(),
        lowConnectMinOutgoing: z.number(),
        lowOverdue: z.number(),
        goodOverdueMax: z.number(),
        goodCallsRatio: z.number(),
        lowActivityRatio: z.number(),
      })
      .strict(),
    {
      goodScore: 80,
      lowScore: 60,
      goodSales: 2,
      goodConnect: 60,
      lowConnect: 40,
      lowConnectMinOutgoing: 5,
      lowOverdue: 20,
      goodOverdueMax: 5,
      goodCallsRatio: 1.2,
      lowActivityRatio: 0.5,
    },
  ),
  'onec.enabled': g('onec', z.boolean(), false),
  'onec.productsIntervalMin': g('onec', z.number().int().min(1).max(1440), 15),
  'onec.vehiclesIntervalHours': g('onec', z.number().int().min(1).max(168), 6),
};

// --- API sxemalari (9.23) ---

const uuid = z.uuid();

export const integrationIdParams = z.object({ id: uuid });
export const integrationListQuery = z.object({ kind: z.enum(INTEGRATION_KINDS).optional() });
export const integrationPatchBody = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    config: z.record(z.string(), z.unknown()).optional(),
    testMode: z.boolean().optional(),
    version: z.number().int().min(0),
  })
  .strict();
/** Bo'sh qiymat — «o'zgartirmaslik» (9.2.2). */
export const integrationSecretsBody = z.record(
  z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,59}$/),
  z.string().max(20_000),
);
export const integrationSecretParams = z.object({
  id: uuid,
  name: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,59}$/),
});
export const inboxListQuery = z.object({
  status: z.enum(INBOX_STATUSES).optional(),
  provider: z.string().max(40).optional(),
  cursor: uuid.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const simulateInboundBody = z
  .object({
    channel: z.enum(['TELEGRAM', 'TELEGRAM_BUSINESS', 'INSTAGRAM', 'MESSENGER', 'WHATSAPP', 'SMS']),
    accountId: uuid,
    externalUserId: z.string().trim().min(1).max(100),
    text: z.string().max(4096).optional(),
    username: z.string().max(100).optional(),
    displayName: z.string().max(200).optional(),
    phone: z.string().max(30).optional(),
    attachments: z
      .array(z.object({ url: z.url(), mime: z.string().max(100).optional() }).strict())
      .max(10)
      .optional(),
  })
  .strict();

// --- Telefoniya (9.10) ---

export const CALL_SOURCES = ['PBX', 'SIM_APP'] as const;
export const CALL_DIRECTIONS = ['IN', 'OUT'] as const;
export const CALL_OUTCOMES = ['ANSWERED', 'MISSED', 'REJECTED', 'NO_ANSWER'] as const;
export const DIAL_VIA = ['AUTO', 'DEVICE', 'SOFTPHONE', 'PBX'] as const;
export const CALL_RESULT_OUTCOMES = ['TALKED', 'NO_ANSWER', 'BUSY', 'OTHER'] as const;

const segmentEnum = z.enum(['RETAIL', 'WHOLESALE']);
const ext = z.string().trim().min(1).max(20);
const phoneStr = z.string().trim().min(1).max(40);
const reason = z
  .object({ code: z.string().min(1).max(32), comment: z.string().trim().max(500).optional() })
  .strict();

export const pbxLine = z
  .object({
    number: z.string().trim().min(1).max(40),
    segment: segmentEnum,
    isWholesale: z.boolean().default(false),
  })
  .strict();
export const pbxConnectBody = z
  .object({
    name: z.string().trim().min(1).max(100),
    allowedIps: z.array(z.string().trim().min(2).max(64)).min(1).max(20),
    lines: z.array(pbxLine).max(50).default([]),
    neverRingExtensions: z.array(ext).max(100).default(['100']),
  })
  .strict();
export const pbxRingingBody = z
  .object({
    callId: z.string().min(1).max(100),
    phone: phoneStr,
    extensions: z.array(ext).max(200).default([]),
    line: z.string().max(40).optional(),
  })
  .strict();
export const pbxCallIdBody = z.object({ callId: z.string().min(1).max(100) }).strict();
export const pbxRouteBody = z
  .object({
    callId: z.string().min(1).max(100),
    phone: phoneStr,
    line: z.string().max(40).optional(),
  })
  .strict();
export const pbxRingListBody = z.object({ extensions: z.array(ext).max(500) }).strict();
export const pbxCompletedBody = z
  .object({
    callId: z.string().min(1).max(100),
    direction: z.enum(CALL_DIRECTIONS),
    phone: z.string().max(40).default(''),
    extension: ext.optional(),
    line: z.string().max(40).optional(),
    answered: z.boolean(),
    talkSec: z.number().int().min(0).max(86_400),
    startedAt: z.coerce.date(),
    endedAt: z.coerce.date(),
    hasRecording: z.boolean().default(false),
  })
  .strict();
export const commandWaitQuery = z.object({
  wait: z.coerce.number().int().min(0).max(25).default(25),
});
export const commandResultBody = z
  .object({ status: z.string().min(1).max(20), error: z.string().max(500).optional() })
  .strict();

export const pairingCodeBody = z
  .object({ userId: uuid, line: z.string().trim().min(1).max(40), segment: segmentEnum })
  .strict();
export const devicePairBody = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/),
    deviceModel: z.string().trim().max(100).optional(),
    appVersion: z.string().trim().max(40).optional(),
    simInfo: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export const deviceCallsBody = z
  .object({
    items: z
      .array(
        z
          .object({
            deviceCallId: z.string().min(1).max(100),
            phone: z.string().max(40).default(''),
            type: z.enum(['IN', 'OUT', 'MISSED', 'REJECTED']),
            startedAt: z.coerce.date(),
            durationSec: z.number().int().min(0).max(86_400),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export const deviceAckBody = z
  .object({ status: z.enum(['DIALING', 'FAILED']), error: z.string().max(500).optional() })
  .strict();
export const deviceHeartbeatBody = z
  .object({
    pendingCalls: z.number().int().min(0).default(0),
    pendingRecordings: z.number().int().min(0).default(0),
    missingRecordings: z.number().int().min(0).default(0),
  })
  .strict();
export const dialBody = z
  .object({
    clientId: uuid.optional(),
    phone: phoneStr,
    via: z.enum(DIAL_VIA).default('AUTO'),
    interventionReason: reason.optional(),
  })
  .strict();
export const callResultBody = z
  .object({
    outcome: z.enum(CALL_RESULT_OUTCOMES),
    comment: z.string().trim().max(2000).optional(),
    nextContactAt: z.coerce.date().optional(),
  })
  .strict();
export const callsListQuery = z.object({
  clientId: uuid.optional(),
  userId: uuid.optional(),
  direction: z.enum(CALL_DIRECTIONS).optional(),
  result: z.enum(CALL_OUTCOMES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
