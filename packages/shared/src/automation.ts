import { z } from 'zod';
import type { Segment } from './roles.js';
import type { SettingDefinition } from './settings.js';

/**
 * 6-modul (Avtomatika): qoida kalitlari, holatlar, sabab kodlari, sozlamalar (6.12),
 * API sxemalari (6.8), narx aniqlash (6.6.1) va hisobot payload sxemalari (6.6.17).
 */

// --- Qoidalar (6.4.12, 6.12 seed jadvali) ---

export const RULE_GROUPS = [
  'LEADS',
  'WORK_CONTROL',
  'LEAD_CONTROL',
  'CLIENT_MESSAGES',
  'SMS',
  'REPORTS',
  'AI',
  'SYSTEM',
] as const;
export type RuleGroup = (typeof RULE_GROUPS)[number];

export const RULE_MECHANISMS = ['EVENT', 'DELAYED', 'DUE_SCAN', 'SWEEP', 'CRON'] as const;
export type RuleMechanism = (typeof RULE_MECHANISMS)[number];

export const AUTOMATION_RULE_KEYS = [
  'ai_stage_advance',
  'silence_15min',
  'follow_up_chain',
  'stale_lead_close',
  'awaiting_reply_task',
  'awaiting_reply_owner_alert',
  'awaiting_reply_digest',
  'overdue_task_alert',
  'form_signal',
  'form_sms',
  'missed_call',
  'phone_given',
  'ai_extract',
  'stage_auto_message',
  'night_autoreply',
  'reminder_sms',
  'order_delivered_sms',
  'attendance_staff_not_started',
  'attendance_field_not_checked_in',
  'daily_summary',
  'morning_plan',
  'team_digest',
  'housekeeping',
  'state_reconcile',
] as const;
export type AutomationRuleKey = (typeof AUTOMATION_RULE_KEYS)[number];

export const RULE_RUN_TRIGGERS = ['SCHEDULE', 'MANUAL', 'RECONCILE'] as const;
export const RULE_RUN_STATUSES = ['OK', 'PARTIAL', 'FAILED', 'SKIPPED'] as const;
export type RuleRunStatus = (typeof RULE_RUN_STATUSES)[number];
export const FIRING_STATUSES = ['DONE', 'SKIPPED', 'FAILED', 'DRY_RUN', 'BUFFERED'] as const;
export type FiringStatus = (typeof FIRING_STATUSES)[number];
export const FIRING_ACTIONS = [
  'TASK',
  'STAGE',
  'CLOSE',
  'MESSAGE',
  'SMS',
  'NOTIFY',
  'REPORT',
  'EXTRACT',
] as const;
export type FiringAction = (typeof FIRING_ACTIONS)[number];
export const FOLLOW_UP_CHAIN_STATUSES = ['ACTIVE', 'WAITING', 'STOPPED', 'DONE'] as const;
export type FollowUpChainStatus = (typeof FOLLOW_UP_CHAIN_STATUSES)[number];

export const RULE_HEALTH = ['OK', 'WARN', 'ERROR', 'INACTIVE'] as const;
export type RuleHealth = (typeof RULE_HEALTH)[number];

/** 6.14.2: harakat va o'tish sabablari. */
export const FIRING_REASONS = [
  'ALREADY_DONE',
  'CLIENT_DELETED',
  'CLIENT_BLOCKED',
  'HIDDEN_BUCKET',
  'WHOLESALE',
  'PAUSED',
  'FUTURE_TASK',
  'DEAL_NOT_OPEN',
  'DEAL_UNSORTED',
  'STATE_CHANGED',
  'SUPERSEDED',
  'REPLIED',
  'CALLED_BACK',
  'EXPIRED',
  'BEFORE_ENABLED',
  'NOT_FORWARD',
  'MANUAL_STAGE_RECENT',
  'STAGE_ROLE_MISSING',
  'NO_OWNER',
  'NO_RECIPIENTS',
  'HAS_OPEN_TASK',
  'COOLDOWN',
  'PHONE_COOLDOWN',
  'ALREADY_SENT_DEAL',
  'DAILY_LIMIT',
  'LIMIT_REACHED',
  'NO_PHONE',
  'INVALID_PHONE',
  'STALE_SUBMISSION',
  'MOBILE_APP',
  'OTHER_SEGMENT_LINE',
  'META_WINDOW',
  'CHANNEL_NOT_ALLOWED',
  'SMS_NOT_CONNECTED',
  'AI_NOT_CONNECTED',
  'CHAIN_ACTIVE',
  'PROVIDER_REJECTED',
  'WINDOW_CLOSED',
  'NO_TARGET',
  'PER_TICK_LIMIT',
  'AI_PROVIDER_UNAVAILABLE',
  'AI_QUOTA_EXHAUSTED',
  'GAVE_UP',
  // Qo'shimcha (6.16 qarorlari): SMS shabloni bo'sh, vazifa ochiq emas, mavzu yo'q.
  'NO_TEMPLATE',
  'TASK_CLOSED',
  'NOT_APPLICABLE',
] as const;
export type FiringReason = (typeof FIRING_REASONS)[number];

export interface RuleMeta {
  key: AutomationRuleKey;
  group: RuleGroup;
  segments: Segment[];
  mechanism: RuleMechanism;
  defaultEnabled: boolean;
  canDisable: boolean;
  /** 6.12 sozlama kaliti (parametrlar). */
  params: string | null;
  requires?: Array<'AI' | 'SMS' | 'MESSAGING_CHANNEL' | 'TELEGRAM_BOT'>;
}

const R: Segment[] = ['RETAIL'];
const BOTH: Segment[] = ['RETAIL', 'WHOLESALE'];

/** 6.12 seed jadvali va 6.4.2 usullari (frontend paneli ham shundan foydalanadi). */
export const AUTOMATION_RULES: Record<AutomationRuleKey, RuleMeta> = {
  ai_stage_advance: {
    key: 'ai_stage_advance',
    group: 'AI',
    segments: R,
    mechanism: 'EVENT',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.aiStage',
  },
  silence_15min: {
    key: 'silence_15min',
    group: 'WORK_CONTROL',
    segments: R,
    mechanism: 'DELAYED',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.silence',
  },
  follow_up_chain: {
    key: 'follow_up_chain',
    group: 'LEAD_CONTROL',
    segments: R,
    mechanism: 'DUE_SCAN',
    defaultEnabled: false,
    canDisable: true,
    params: 'automation.followUpChain',
  },
  stale_lead_close: {
    key: 'stale_lead_close',
    group: 'WORK_CONTROL',
    segments: R,
    mechanism: 'CRON',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.staleLead',
    requires: ['MESSAGING_CHANNEL'],
  },
  awaiting_reply_task: {
    key: 'awaiting_reply_task',
    group: 'AI',
    segments: R,
    mechanism: 'DELAYED',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.awaitingReply',
  },
  awaiting_reply_owner_alert: {
    key: 'awaiting_reply_owner_alert',
    group: 'WORK_CONTROL',
    segments: R,
    mechanism: 'DELAYED',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.awaitingReply',
    requires: ['TELEGRAM_BOT'],
  },
  awaiting_reply_digest: {
    key: 'awaiting_reply_digest',
    group: 'WORK_CONTROL',
    segments: BOTH,
    mechanism: 'SWEEP',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.awaitingReply',
    requires: ['TELEGRAM_BOT'],
  },
  overdue_task_alert: {
    key: 'overdue_task_alert',
    group: 'WORK_CONTROL',
    segments: R,
    mechanism: 'DELAYED',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.overdueAlert',
    requires: ['TELEGRAM_BOT'],
  },
  form_signal: {
    key: 'form_signal',
    group: 'LEAD_CONTROL',
    segments: R,
    mechanism: 'EVENT',
    defaultEnabled: false,
    canDisable: true,
    params: 'automation.formSignal',
  },
  form_sms: {
    key: 'form_sms',
    group: 'SMS',
    segments: R,
    mechanism: 'EVENT',
    defaultEnabled: false,
    canDisable: true,
    params: 'automation.formSms',
    requires: ['SMS'],
  },
  missed_call: {
    key: 'missed_call',
    group: 'WORK_CONTROL',
    segments: BOTH,
    mechanism: 'EVENT',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.missedCall',
  },
  phone_given: {
    key: 'phone_given',
    group: 'AI',
    segments: BOTH,
    mechanism: 'EVENT',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.phoneGiven',
  },
  ai_extract: {
    key: 'ai_extract',
    group: 'AI',
    segments: R,
    mechanism: 'DELAYED',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.aiExtract',
    requires: ['AI'],
  },
  stage_auto_message: {
    key: 'stage_auto_message',
    group: 'CLIENT_MESSAGES',
    segments: BOTH,
    mechanism: 'DELAYED',
    defaultEnabled: true,
    canDisable: true,
    params: null,
    requires: ['MESSAGING_CHANNEL'],
  },
  night_autoreply: {
    key: 'night_autoreply',
    group: 'CLIENT_MESSAGES',
    segments: R,
    mechanism: 'DELAYED',
    defaultEnabled: false,
    canDisable: true,
    params: 'automation.nightAutoReply',
    requires: ['MESSAGING_CHANNEL'],
  },
  reminder_sms: {
    key: 'reminder_sms',
    group: 'SMS',
    segments: BOTH,
    mechanism: 'EVENT',
    defaultEnabled: false,
    canDisable: true,
    params: 'automation.reminderSms',
    requires: ['SMS'],
  },
  order_delivered_sms: {
    key: 'order_delivered_sms',
    group: 'SMS',
    segments: BOTH,
    mechanism: 'EVENT',
    defaultEnabled: false,
    canDisable: true,
    params: null,
    requires: ['SMS'],
  },
  attendance_staff_not_started: {
    key: 'attendance_staff_not_started',
    group: 'WORK_CONTROL',
    segments: [],
    mechanism: 'CRON',
    defaultEnabled: true,
    canDisable: true,
    params: null,
    requires: ['TELEGRAM_BOT'],
  },
  attendance_field_not_checked_in: {
    key: 'attendance_field_not_checked_in',
    group: 'WORK_CONTROL',
    segments: [],
    mechanism: 'CRON',
    defaultEnabled: true,
    canDisable: true,
    params: null,
    requires: ['TELEGRAM_BOT'],
  },
  daily_summary: {
    key: 'daily_summary',
    group: 'REPORTS',
    segments: [],
    mechanism: 'CRON',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.reports',
    requires: ['TELEGRAM_BOT'],
  },
  morning_plan: {
    key: 'morning_plan',
    group: 'REPORTS',
    segments: [],
    mechanism: 'CRON',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.reports',
    requires: ['TELEGRAM_BOT'],
  },
  team_digest: {
    key: 'team_digest',
    group: 'REPORTS',
    segments: [],
    mechanism: 'CRON',
    defaultEnabled: true,
    canDisable: true,
    params: 'automation.reports',
    requires: ['TELEGRAM_BOT'],
  },
  housekeeping: {
    key: 'housekeeping',
    group: 'SYSTEM',
    segments: [],
    mechanism: 'CRON',
    defaultEnabled: true,
    canDisable: false,
    params: 'automation.retention',
  },
  state_reconcile: {
    key: 'state_reconcile',
    group: 'SYSTEM',
    segments: [],
    mechanism: 'CRON',
    defaultEnabled: true,
    canDisable: false,
    params: null,
  },
};

// --- Narx aniqlash (6.6.1) ---

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Raqam: kamida 3 raqam yoki ming ajratgichli guruhlar (`450 000`, `1.200.000`). */
const NUM = String.raw`\d{1,3}(?:[  .,]\d{3})+|\d{3,}`;

/** `currencyWords` sozlamadan (`automation.aiStage.currencyWords`). */
export function buildPriceRegex(currencyWords: readonly string[]): RegExp {
  const cur = [...currencyWords]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|');
  return new RegExp(
    String.raw`(?<![\d])(?:${NUM})\s*(?:${cur})(?![\p{L}])` +
      String.raw`|\bnarx\p{L}*\s*:\s*\d` +
      String.raw`|(?:цена|стоимость)\p{L}*\s*:\s*\d`,
    'iu',
  );
}

/** Matnda narx bormi. «2019 yil», telefon raqami, «45 so'm» — narx emas. */
export function containsPrice(text: string, currencyWords: readonly string[]): boolean {
  return buildPriceRegex(currencyWords).test(text);
}

/** Mijoz xabari kirillchada yozilganmi (7+2 yakuniy xabar tili). */
export function isMostlyCyrillic(text: string): boolean {
  const cyr = (text.match(/[Ѐ-ӿ]/g) ?? []).length;
  const lat = (text.match(/[A-Za-z]/g) ?? []).length;
  return cyr > 0 && cyr >= lat;
}

// --- Sozlamalar (6.12, S.6) ---

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const timeWindow = z
  .object({ start: hhmm, end: hhmm })
  .strict()
  .refine((w) => w.start !== w.end, { error: 'START_EQUALS_END', path: ['end'] });
export type TimeWindow = z.infer<typeof timeWindow>;

const pos = (max = 100_000) => z.number().int().min(1).max(max);
const text1000 = z.string().trim().min(1).max(1000);
const loc1000 = z.object({ uz: text1000, ru: text1000 }).strict();
const MESSAGING_CHANNELS = [
  'TELEGRAM',
  'TELEGRAM_BUSINESS',
  'INSTAGRAM',
  'WHATSAPP',
  'MESSENGER',
] as const;
export type MessagingChannel = (typeof MESSAGING_CHANNELS)[number];
const channelList = z
  .array(z.enum(MESSAGING_CHANNELS))
  .max(10)
  .refine((l) => new Set(l).size === l.length, { error: 'DUPLICATE' });

const g = <S extends z.ZodType>(schema: S, def: z.output<S>): SettingDefinition<S> => ({
  scope: 'GLOBAL',
  public: false,
  section: 'automation',
  schema,
  default: def,
});

export const automationSettings = {
  'automation.nextDayDueTime': g(hhmm, '10:00'),
  'automation.aiStage': g(
    z
      .object({
        silentDays: pos(30),
        manualCooldownDays: pos(30),
        currencyWords: z.array(z.string().trim().min(1).max(10)).min(1).max(30),
      })
      .strict(),
    {
      silentDays: 3,
      manualCooldownDays: 3,
      currencyWords: [
        "so'm",
        'soʻm',
        'so‘m',
        'so’m',
        'som',
        'сум',
        'ming',
        'минг',
        'тыс',
        '$',
        'у.е.',
      ],
    },
  ),
  'automation.silence': g(z.object({ minutes: pos(240), lookbackDays: pos(30) }).strict(), {
    minutes: 15,
    lookbackDays: 3,
  }),
  'automation.followUpChain': g(
    z.object({ stepTime: hhmm, days: pos(10), batchSize: pos(500) }).strict(),
    { stepTime: '10:00', days: 2, batchSize: 25 },
  ),
  'automation.staleLead': g(
    z
      .object({
        silentDays: pos(365),
        closeAfterDays: pos(365),
        window: timeWindow,
        batchSize: pos(500),
        channels: channelList,
        finalMessage: loc1000,
      })
      .strict(),
    {
      silentDays: 7,
      closeAfterDays: 2,
      window: { start: '10:00', end: '18:00' },
      batchSize: 30,
      channels: ['TELEGRAM', 'TELEGRAM_BUSINESS', 'INSTAGRAM', 'WHATSAPP', 'MESSENGER'],
      finalMessage: {
        uz: "Assalomu alaykum! Siz so'ragan ehtiyot qism hali kerakmi? Kerak bo'lsa, shu yerga yozing — darhol yordam beramiz. 🙂",
        ru: 'Здравствуйте! Вам ещё нужна запчасть, которую вы спрашивали? Если да, напишите сюда — сразу поможем. 🙂',
      },
    },
  ),
  'automation.awaitingReply': g(
    z
      .object({
        taskAfterMinutes: pos(),
        taskBatch: z.object({ max: pos(), perMinutes: pos() }).strict(),
        ownerAlertAfterMinutes: pos(),
        ownerAlertMaxAgeHours: pos(),
        digestAfterMinutes: pos(),
        digestMaxAgeHours: pos(),
        digestMaxRecipients: pos(),
        digestMaxItems: pos(),
      })
      .strict(),
    {
      taskAfterMinutes: 15,
      taskBatch: { max: 15, perMinutes: 2 },
      ownerAlertAfterMinutes: 15,
      ownerAlertMaxAgeHours: 24,
      digestAfterMinutes: 30,
      digestMaxAgeHours: 12,
      digestMaxRecipients: 2,
      digestMaxItems: 10,
    },
  ),
  'automation.overdueAlert': g(z.object({ afterMinutes: pos(), perEmployeeMax: pos() }).strict(), {
    afterMinutes: 15,
    perEmployeeMax: 8,
  }),
  'automation.formSignal': g(
    z
      .object({
        callWithinMinutes: pos(),
        adminAfterMinutes: pos(),
        cooldownHours: pos(),
        staleMinutes: pos(),
        nightAdminAlertTime: hhmm,
      })
      .strict(),
    {
      callWithinMinutes: 5,
      adminAfterMinutes: 15,
      cooldownHours: 24,
      staleMinutes: 30,
      nightAdminAlertTime: '10:00',
    },
  ),
  'automation.formSms': g(z.object({ staleMinutes: pos(1440) }).strict(), { staleMinutes: 30 }),
  'automation.missedCall': g(z.object({ maxRecipients: pos() }).strict(), { maxRecipients: 3 }),
  'automation.phoneGiven': g(z.object({ dueMinutes: pos(), noTalkDays: pos() }).strict(), {
    dueMinutes: 15,
    noTalkDays: 7,
  }),
  'automation.aiExtract': g(
    z
      .object({
        minChars: pos(),
        minMessages: pos(),
        intervalUnknownVehicleMinutes: pos(),
        intervalMinutes: pos(),
        chatNote: z.boolean(),
      })
      .strict(),
    {
      minChars: 12,
      minMessages: 2,
      intervalUnknownVehicleMinutes: 10,
      intervalMinutes: 60,
      chatNote: false,
    },
  ),
  'automation.nightAutoReply': g(
    z
      .object({
        window: timeWindow,
        channels: channelList,
        cooldownHours: pos(),
        graceMinutes: pos(),
        waitActiveMinutes: pos(),
        waitIdleMinutes: pos(),
        waitMinMinutes: pos(),
        staffActiveWindowMinutes: pos(),
        phone: z.string().trim().max(50),
        text: z.object({ vehicleUnknown: loc1000, vehicleKnown: loc1000 }).strict(),
      })
      .strict(),
    {
      window: { start: '20:00', end: '09:00' },
      channels: ['WHATSAPP', 'TELEGRAM', 'TELEGRAM_BUSINESS', 'INSTAGRAM', 'MESSENGER'],
      cooldownHours: 14,
      graceMinutes: 60,
      waitActiveMinutes: 15,
      waitIdleMinutes: 2,
      waitMinMinutes: 1,
      staffActiveWindowMinutes: 30,
      phone: '',
      text: {
        vehicleUnknown: {
          uz: 'Assalomu alaykum! {company}ga yozganingiz uchun rahmat. Avtomobilingiz markasi, modeli va yilini yozib qoldiring. Ertalab soat {morningTime} da narx va mavjudligini aytamiz. Tel: {phone}',
          ru: 'Здравствуйте! Спасибо, что написали в {company}. Напишите марку, модель и год автомобиля. Утром в {morningTime} сообщим цену и наличие. Тел: {phone}',
        },
        vehicleKnown: {
          uz: 'Assalomu alaykum! {company}ga yozganingiz uchun rahmat. Qaysi mahsulot kerakligini yozib qoldiring. Ertalab soat {morningTime} da narx va mavjudligini aytamiz. Tel: {phone}',
          ru: 'Здравствуйте! Спасибо, что написали в {company}. Напишите, какой товар нужен. Утром в {morningTime} сообщим цену и наличие. Тел: {phone}',
        },
      },
    },
  ),
  'automation.reminderSms': g(
    z
      .object({
        window: timeWindow,
        batch: z.object({ max: pos(), perMinutes: pos() }).strict(),
        categoryIds: z.array(z.uuid()).max(200),
      })
      .strict(),
    {
      window: { start: '10:00', end: '19:00' },
      batch: { max: 30, perMinutes: 10 },
      categoryIds: [] as string[],
    },
  ),
  'automation.reports': g(
    z
      .object({
        dailySummaryAt: hhmm,
        morningPlanWindow: timeWindow,
        teamDigestWindow: timeWindow,
        fallbackTips: z
          .object({
            uz: z.array(z.string().trim().min(1).max(500)).max(20),
            ru: z.array(z.string().trim().min(1).max(500)).max(20),
          })
          .strict(),
      })
      .strict(),
    {
      dailySummaryAt: '19:30',
      morningPlanWindow: { start: '09:00', end: '11:00' },
      teamDigestWindow: { start: '10:30', end: '12:00' },
      fallbackTips: { uz: [] as string[], ru: [] as string[] },
    },
  ),
  'automation.retention': g(
    z
      .object({
        runsDays: z.number().int().min(7).max(365),
        firingsDays: z.number().int().min(7).max(365),
      })
      .strict(),
    { runsDays: 30, firingsDays: 90 },
  ),
  /**
   * 9-modul kaliti (S.6: `sms.templates`). 6-modul SMS matnini shu yerdan oladi; 9-modul
   * qurilganda ta'rif uning sozlamalariga ko'chadi (kalit va shakl o'zgarmaydi).
   */
  'sms.templates': {
    ...g(
      z
        .object({
          formDay: z.string().trim().max(1000),
          formNight: z.string().trim().max(1000),
          tgNotFound: z.string().trim().max(1000),
          orderDelivered: z.string().trim().max(1000),
          padReminder: z.string().trim().max(1000),
        })
        .strict(),
      {
        formDay: '',
        formNight: '',
        tgNotFound: '',
        orderDelivered: '',
        padReminder: '{vehicle} uchun tormoz kolodkasini almashtirish vaqti keldi',
      },
    ),
    section: 'sms',
  },
};

// --- API sxemalari (6.8) ---

const uuid = z.uuid();
const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ruleKeyField = z.string().min(1).max(60);

export const automationRuleParams = z.object({ key: ruleKeyField });
export const automationRulePatchBody = z
  .object({
    enabled: z.boolean().optional(),
    dryRun: z.boolean().optional(),
    version: z.number().int().min(0),
  })
  .strict();
export type AutomationRulePatchBody = z.infer<typeof automationRulePatchBody>;

export const automationStatsQuery = z.object({ date: dateField.optional() });

export const automationRunsQuery = z.object({
  ruleKey: ruleKeyField.optional(),
  status: z.enum(RULE_RUN_STATUSES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  cursor: uuid.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type AutomationRunsQuery = z.infer<typeof automationRunsQuery>;

export const automationFiringsQuery = z.object({
  ruleKey: ruleKeyField.optional(),
  clientId: uuid.optional(),
  dealId: uuid.optional(),
  status: z.enum(FIRING_STATUSES).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  cursor: uuid.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type AutomationFiringsQuery = z.infer<typeof automationFiringsQuery>;

const autoMessageFields = {
  enabled: z.boolean(),
  delayHours: z.number().int().min(0).max(720),
  maxPerDeal: z.number().int().min(1).max(100),
  sendFrom: hhmm,
  sendTo: hhmm,
  textUz: z.string().max(4096),
  textRu: z.string().max(4096),
  attachmentFileId: uuid.nullable().optional(),
};

export const autoMessageCreateBody = z
  .object({
    stageId: uuid.optional(),
    dealStatus: z.enum(['WON', 'LOST']).optional(),
    enabled: autoMessageFields.enabled.default(false),
    delayHours: autoMessageFields.delayHours.default(12),
    maxPerDeal: autoMessageFields.maxPerDeal.default(1),
    sendFrom: autoMessageFields.sendFrom.default('09:00'),
    sendTo: autoMessageFields.sendTo.default('19:00'),
    textUz: autoMessageFields.textUz.default(''),
    textRu: autoMessageFields.textRu.default(''),
    attachmentFileId: autoMessageFields.attachmentFileId,
  })
  .strict()
  .refine((b) => (b.stageId === undefined) !== (b.dealStatus === undefined), {
    error: 'STAGE_OR_STATUS',
    path: ['stageId'],
  })
  .refine((b) => b.sendFrom !== b.sendTo, { error: 'START_EQUALS_END', path: ['sendTo'] });
export type AutoMessageCreateBody = z.infer<typeof autoMessageCreateBody>;

export const autoMessagePatchBody = z
  .object({
    enabled: autoMessageFields.enabled.optional(),
    delayHours: autoMessageFields.delayHours.optional(),
    maxPerDeal: autoMessageFields.maxPerDeal.optional(),
    sendFrom: autoMessageFields.sendFrom.optional(),
    sendTo: autoMessageFields.sendTo.optional(),
    textUz: autoMessageFields.textUz.optional(),
    textRu: autoMessageFields.textRu.optional(),
    attachmentFileId: autoMessageFields.attachmentFileId,
    version: z.number().int().min(0),
  })
  .strict();
export type AutoMessagePatchBody = z.infer<typeof autoMessagePatchBody>;

export const followUpChainsQuery = z.object({
  dealIds: z
    .string()
    .max(200 * 37)
    .transform((s) => [
      ...new Set(
        s
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(uuid).min(1).max(200)),
});

export const taskIdParams = z.object({ taskId: uuid });

// --- Hisobot payloadlari (6.6.17). Matnni 9-modul `code + params` bo'yicha chizadi. ---

const segCounts = z.object({ newDeals: z.number(), wonToday: z.number(), unsortedNow: z.number() });
export const dailySummaryPayload = z.object({
  date: dateField,
  leads: z.record(z.string(), segCounts),
  unanswered: z.record(z.string(), z.object({ today: z.number(), total: z.number() })),
  leadControl: z
    .object({
      forms: z.number(),
      called: z.number(),
      calledWithin5m: z.number(),
      followUpTasks: z.number(),
      followUpOpen: z.number(),
    })
    .nullable(),
  employees: z.array(
    z.object({
      userId: z.string(),
      name: z.string(),
      salesCount: z.number(),
      salesSumUzs: z.string(),
      crossSell: z.object({ withOffer: z.number(), orders: z.number() }),
    }),
  ),
  sections: z.record(z.string(), z.unknown()),
});
export type DailySummaryPayload = z.infer<typeof dailySummaryPayload>;

export const morningPlanPayload = z.object({
  date: dateField,
  userId: z.string(),
  isMonday: z.boolean(),
  tasks: z.object({
    today: z.array(z.object({ taskId: z.string(), clientName: z.string(), dueAt: z.string() })),
    overdue: z.array(z.object({ taskId: z.string(), clientName: z.string(), dueAt: z.string() })),
  }),
  awaiting: z.array(
    z.object({
      clientId: z.string(),
      name: z.string(),
      waitingMinutes: z.number(),
      channel: z.string().nullable(),
    }),
  ),
  fallbackTips: z.array(z.string()).nullable(),
  sections: z.record(z.string(), z.unknown()),
});
export type MorningPlanPayload = z.infer<typeof morningPlanPayload>;

export const teamDigestPayload = z.object({
  date: dateField,
  attendance: z.unknown(),
  sections: z.record(z.string(), z.unknown()),
});
export type TeamDigestPayload = z.infer<typeof teamDigestPayload>;
