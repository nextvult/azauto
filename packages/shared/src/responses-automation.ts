import { z } from 'zod';
import {
  FIRING_STATUSES,
  FOLLOW_UP_CHAIN_STATUSES,
  RULE_GROUPS,
  RULE_HEALTH,
  RULE_MECHANISMS,
  RULE_RUN_STATUSES,
  RULE_RUN_TRIGGERS,
} from './automation.js';
import { SEGMENTS } from './roles.js';

/**
 * 6-modul (Avtomatika) server JAVOB sxemalari (F.3.2, F.4.6).
 * Manba: apps/api/src/modules/automation/{automation,automessages,reminder}.service.ts, tz/08 6.7–6.8.
 * Vaqt — ISO satr. Sabab kodlari (`reason`, `blockedBy`, `warnings[].code`) ochiq satr: backend yangi
 * kod qo'shsa frontend yiqilmaydi, matn i18n'da kod bo'yicha (topilmasa — kodning o'zi).
 */

const uuid = z.uuid();
const dateTime = z.string();
const counts = z.record(z.string(), z.number().int());

// ---------- Qoidalar paneli (6.7) ----------

export const automationRuleWarningSchema = z.object({ code: z.string() }).catchall(z.unknown());
export type AutomationRuleWarning = z.infer<typeof automationRuleWarningSchema>;

export const automationRuleRowSchema = z.object({
  key: z.string(),
  group: z.enum(RULE_GROUPS),
  segments: z.array(z.enum(SEGMENTS)),
  mechanism: z.enum(RULE_MECHANISMS),
  enabled: z.boolean(),
  enabledAt: dateTime.nullable(),
  dryRun: z.boolean(),
  canDisable: z.boolean(),
  version: z.number().int(),
  health: z.enum(RULE_HEALTH),
  blockedBy: z.array(z.string()),
  warnings: z.array(automationRuleWarningSchema),
  lastRunAt: dateTime.nullable(),
  lastRunStatus: z.enum(RULE_RUN_STATUSES).nullable(),
  lastSuccessAt: dateTime.nullable(),
  lastAffected: z.number().int(),
  lastError: z.string().nullable(),
  lastErrorAt: dateTime.nullable(),
  consecutiveFailures: z.number().int(),
  suspendedUntil: dateTime.nullable(),
  suspendReason: z.string().nullable(),
  last24h: z.object({
    done: z.number().int(),
    skipped: z.number().int(),
    failed: z.number().int(),
    dryRun: z.number().int(),
    skipReasons: counts,
  }),
  queue: z.object({
    waiting: z.number().int(),
    delayed: z.number().int(),
    active: z.number().int(),
    failed: z.number().int(),
  }),
  nextRunAt: dateTime.nullable(),
});
export type AutomationRuleRow = z.infer<typeof automationRuleRowSchema>;

/** `GET /automation/rules`. */
export const automationRulesResponse = z.object({
  items: z.array(automationRuleRowSchema),
  integrationsMode: z.enum(['live', 'sandbox', 'off']),
});
export type AutomationRulesResponse = z.infer<typeof automationRulesResponse>;

/** `RuleRun` (6.3.2). */
export const ruleRunSchema = z.object({
  id: uuid,
  ruleKey: z.string(),
  trigger: z.enum(RULE_RUN_TRIGGERS),
  dryRun: z.boolean(),
  startedAt: dateTime,
  finishedAt: dateTime.nullable(),
  status: z.enum(RULE_RUN_STATUSES).nullable(),
  scanned: z.number().int(),
  affected: z.number().int(),
  skipped: z.number().int(),
  failed: z.number().int(),
  skipReasons: z.unknown(),
  error: z.string().nullable(),
  actorId: uuid.nullable(),
});
export type RuleRunView = z.infer<typeof ruleRunSchema>;

/** `RuleFiring` (6.3.3). */
export const ruleFiringSchema = z.object({
  id: uuid,
  ruleKey: z.string(),
  dedupeKey: z.string(),
  status: z.enum(FIRING_STATUSES),
  action: z.string().nullable(),
  reason: z.string().nullable(),
  clientId: uuid.nullable(),
  dealId: uuid.nullable(),
  taskId: uuid.nullable(),
  messageId: uuid.nullable(),
  recipientIds: z.array(z.string()),
  step: z.number().int().nullable(),
  data: z.unknown(),
  attempts: z.number().int(),
  runId: uuid.nullable(),
  firedAt: dateTime,
  updatedAt: dateTime,
});
export type RuleFiringView = z.infer<typeof ruleFiringSchema>;

/** `GET|PATCH /automation/rules/:key`: qator + parametrlar (sozlama kaliti → qiymat) + jurnal. */
export const automationRuleDetailResponse = automationRuleRowSchema.extend({
  params: z.record(z.string(), z.unknown()),
  runs: z.array(ruleRunSchema),
  firings: z.array(ruleFiringSchema),
});
export type AutomationRuleDetail = z.infer<typeof automationRuleDetailResponse>;

/** `POST /automation/rules/:key/run` → `202`. */
export const automationRunResponse = z.object({ runId: uuid });

/** `POST /automation/rules/:key/preview`. */
export const automationPreviewResponse = z.object({
  items: z.array(
    z.object({
      clientId: uuid.nullable(),
      dealId: uuid.nullable().optional(),
      action: z.string(),
      step: z.number().int().nullable().optional(),
      detail: z.string().optional(),
    }),
  ),
  total: z.number().int(),
});
export type AutomationPreview = z.infer<typeof automationPreviewResponse>;

/** `GET /automation/rules/:key/stats?date=`. */
export const automationStatsResponse = z.object({
  done: z.number().int(),
  skipped: z.number().int(),
  failed: z.number().int(),
  byReason: counts,
});

export const automationRunsResponse = z.object({
  items: z.array(ruleRunSchema),
  nextCursor: z.string().nullable(),
});
export const automationFiringsResponse = z.object({
  items: z.array(ruleFiringSchema),
  nextCursor: z.string().nullable(),
});

/** `FollowUpChain` (6.3.5) — mijoz kartasidagi «Avtomatika» bloki uchun to'liq qator. */
export const followUpChainSchema = z.object({
  id: uuid,
  dealId: uuid,
  clientId: uuid,
  status: z.enum(FOLLOW_UP_CHAIN_STATUSES),
  enteredAt: dateTime,
  anchorAt: dateTime,
  step: z.number().int(),
  nextStepAt: dateTime,
  waitUntil: dateTime.nullable(),
  currentTaskId: uuid.nullable(),
  stopReason: z.string().nullable(),
  createdAt: dateTime,
  updatedAt: dateTime,
});

/** `GET /clients/:id/automation`. */
export const clientAutomationResponse = z.object({
  firings: z.array(ruleFiringSchema),
  chain: followUpChainSchema.nullable(),
});
export type ClientAutomation = z.infer<typeof clientAutomationResponse>;

/** `GET /automation/follow-up-chains?dealIds=` (F.8.2, doska kartochkasi). */
export const followUpChainsResponse = z.object({
  items: z.array(
    z.object({
      dealId: uuid,
      status: z.enum(FOLLOW_UP_CHAIN_STATUSES),
      step: z.number().int(),
      nextStepAt: dateTime,
    }),
  ),
});
export type FollowUpChainsResponse = z.infer<typeof followUpChainsResponse>;

/** `GET|POST /automation/reminder-sms/:taskId` (6.6.16). */
export const reminderSmsStatusResponse = z.object({
  status: z.enum(['NONE', 'SENT', 'FAILED']),
  sentAt: dateTime.optional(),
});
export type ReminderSmsStatus = z.infer<typeof reminderSmsStatusResponse>;

// ---------- Bosqich avtoxabarlari (6.6.14) ----------

export const autoMessageRuleSchema = z.object({
  id: uuid,
  segment: z.enum(SEGMENTS),
  stageId: uuid.nullable(),
  dealStatus: z.enum(['WON', 'LOST']).nullable(),
  enabled: z.boolean(),
  delayHours: z.number().int(),
  maxPerDeal: z.number().int(),
  sendFrom: z.string(),
  sendTo: z.string(),
  textUz: z.string(),
  textRu: z.string(),
  attachmentFileId: uuid.nullable(),
  attachment: z
    .object({ id: uuid, name: z.string(), mime: z.string(), size: z.number().int() })
    .nullable(),
  updatedById: uuid.nullable(),
  updatedAt: dateTime,
  version: z.number().int(),
});
export type AutoMessageRuleView = z.infer<typeof autoMessageRuleSchema>;

export const autoMessageTargetSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('STAGE'),
    stageId: uuid,
    nameUz: z.string(),
    nameRu: z.string().nullable(),
    role: z.string().nullable(),
    position: z.number().int(),
  }),
  z.object({ type: z.literal('STATUS'), dealStatus: z.enum(['WON', 'LOST']) }),
]);
export type AutoMessageTarget = z.infer<typeof autoMessageTargetSchema>;

/** `GET /automation/auto-messages`: bosqichlar (`position`) + `WON` + `LOST`. */
export const autoMessagesResponse = z.object({
  items: z.array(
    z.object({ target: autoMessageTargetSchema, rule: autoMessageRuleSchema.nullable() }),
  ),
});
export type AutoMessagesResponse = z.infer<typeof autoMessagesResponse>;

// ---------- Sozlamalar (0.7.4) — 6/8-modul sahifalari o'z kalitlarini shu ro'yxatdan oladi ----------

/** `GET /settings` va `PATCH /settings` javobi qatori (qiymat registr sxemasi bilan alohida tekshiriladi). */
export const settingsItemResponse = z.object({
  key: z.string(),
  scope: z.string(),
  scopeType: z.enum(['GLOBAL', 'SEGMENT']),
  section: z.string(),
  public: z.boolean(),
  value: z.unknown(),
  isDefault: z.boolean(),
  version: z.number().int().min(0),
  updatedAt: dateTime.nullable(),
  updatedById: z.string().nullable(),
});
export type SettingsItemView = z.infer<typeof settingsItemResponse>;
export const settingsItemsResponse = z.object({ items: z.array(settingsItemResponse) });
export type SettingsItemsResponse = z.infer<typeof settingsItemsResponse>;

/** `GET /product-categories` (4-modul) — «Eslatma va smena» sahifasidagi tovar turlari tanlovi. */
export const productCategoryOptionsResponse = z.object({
  items: z.array(z.object({ id: uuid, name: z.string() }).loose()),
});
