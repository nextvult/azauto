import { z } from 'zod';
import { INTEGRATION_KINDS, INTEGRATION_STATUSES } from './integrations.js';
import { ROLES } from './roles.js';

/**
 * 9-modul (Integratsiyalar) server JAVOB sxemalari (F.3.2, F.4.6). Manba:
 * apps/api/src/modules/integrations/** (9.23). Frontend javobni shu sxemalar bilan parse qiladi;
 * backend testlari ham shular bilan tekshiradi. Maxfiy qiymat hech qachon kelmaydi (9.2.2): faqat
 * `secrets.{nom}.isSet` va (AI kalitidan tashqari) `last4`. Vaqt — ISO satr.
 */

const dateTime = z.string();
const uuid = z.uuid();
const segment = z.enum(['RETAIL', 'WHOLESALE']);

// ---------- Ulanish (9.2.1) ----------

export const secretMetaSchema = z.object({
  isSet: z.boolean(),
  last4: z.string().nullish(),
  updatedAt: dateTime.nullish(),
});
export type SecretMeta = z.infer<typeof secretMetaSchema>;

/** `toView` (core/integrations.service.ts). */
export const integrationViewSchema = z.object({
  id: uuid,
  kind: z.enum(INTEGRATION_KINDS),
  name: z.string(),
  externalId: z.string().nullable(),
  parentId: uuid.nullable(),
  status: z.enum(INTEGRATION_STATUSES),
  config: z.record(z.string(), z.unknown()),
  secrets: z.record(z.string(), secretMetaSchema),
  testMode: z.boolean(),
  lastEventAt: dateTime.nullable(),
  lastInboundAt: dateTime.nullable(),
  lastErrorAt: dateTime.nullable(),
  lastErrorCode: z.string().nullable(),
  lastErrorText: z.string().nullable(),
  connectedAt: dateTime.nullable(),
  createdAt: dateTime,
  updatedAt: dateTime,
  version: z.number().int(),
});
export type IntegrationView = z.infer<typeof integrationViewSchema>;

/** `GET /integrations?kind=`. */
export const integrationsListResponse = z.object({ items: z.array(integrationViewSchema) });
export type IntegrationsListResponse = z.infer<typeof integrationsListResponse>;

/** `POST /integrations/:id/verify`. */
export const integrationVerifyResponse = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  integration: integrationViewSchema,
});
export type IntegrationVerifyResponse = z.infer<typeof integrationVerifyResponse>;

// ---------- 2-modul kanal akkauntlari (`GET /channel-accounts`, 2.10.1) ----------

export const channelAccountViewSchema = z.object({
  id: uuid,
  channel: z.string(),
  name: z.string(),
  externalAccountId: z.string().nullable(),
  leadSourceId: uuid.nullable(),
  segment: segment.nullable(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  config: z.record(z.string(), z.unknown()),
  adapterConnected: z.boolean(),
});
export type ChannelAccountView = z.infer<typeof channelAccountViewSchema>;
export const channelAccountsListResponse = z.object({ items: z.array(channelAccountViewSchema) });

// ---------- Telegram (9.4, 9.5, 9.14) ----------

/** `POST /integrations/telegram-accounts` (kod yuborildi). */
export const telegramAccountStartResponse = z.object({
  integration: integrationViewSchema,
  codeSent: z.literal(true),
});
/** `POST …/telegram-accounts/:id/code|password`. */
export const telegramAccountStepResponse = z.union([
  z.object({ needPassword: z.literal(true), hint: z.string().nullish() }),
  z.object({ needPassword: z.literal(false), integration: integrationViewSchema }),
]);
export type TelegramAccountStepResponse = z.infer<typeof telegramAccountStepResponse>;

/** `GET /telegram/links` (9.14.1, manba 4.22 «✅/⚪, N/M»). */
export const telegramLinksResponse = z.object({
  items: z.array(
    z.object({
      userId: uuid,
      name: z.string(),
      role: z.enum(ROLES),
      linked: z.boolean(),
      isBlocked: z.boolean(),
      username: z.string().nullable(),
      linkedAt: dateTime.nullable(),
    }),
  ),
  linked: z.number().int(),
  total: z.number().int(),
});
export type TelegramLinksResponse = z.infer<typeof telegramLinksResponse>;

/** `POST /telegram/link-tokens`. */
export const telegramLinkTokenResponse = z.object({ url: z.string(), expiresAt: dateTime });

// ---------- Meta: ilova, Instagram, Messenger, WhatsApp (9.6–9.8, 9.15, 9.20) ----------

/** `GET|POST /integrations/meta/app`. */
export const metaAppResponse = z.union([
  z.object({ integration: z.null() }),
  z.object({
    integration: integrationViewSchema,
    webhookUrl: z.string(),
    verifyToken: z.string().nullish(),
  }),
]);
export type MetaAppResponse = z.infer<typeof metaAppResponse>;

/** `POST /integrations/meta/manual` (bitta akkaunt yoki sahifa). */
export const metaConnectedSchema = z.object({
  integration: integrationViewSchema,
  channelAccountId: uuid,
  subscribed: z.boolean(),
});
/** `POST /integrations/meta/oauth/callback`: tanlash uchun sahifa va akkauntlar (15 daqiqa). */
export const metaOauthResponse = z.object({
  sessionKey: z.string(),
  pages: z.array(z.object({ id: z.string(), name: z.string() })),
  instagram: z.array(
    z.object({ id: z.string(), username: z.string().nullable(), pageId: z.string() }),
  ),
});
export type MetaOauthResponse = z.infer<typeof metaOauthResponse>;
/** `POST /integrations/meta/connect`. */
export const metaConnectResponse = z.object({ connected: z.array(metaConnectedSchema) });

/** `POST /integrations/whatsapp`. */
export const whatsappConnectResponse = z.object({
  integration: integrationViewSchema,
  channelAccountId: uuid,
  webhookUrl: z.string(),
  verifyToken: z.string().nullish(),
});

export const LEAD_FORM_FIELD_TARGETS = [
  'client.name',
  'client.phone',
  'client.region',
  'client.vehicle',
  'deal.note',
  'ignore',
] as const;
export type LeadFormFieldTarget = (typeof LEAD_FORM_FIELD_TARGETS)[number];

export const metaLeadFormSchema = z.object({
  formId: z.string(),
  integrationId: uuid,
  name: z.string(),
  status: z.string(),
  leadSourceId: uuid,
  fieldMap: z.record(z.string(), z.enum(LEAD_FORM_FIELD_TARGETS)),
  lastLeadTime: dateTime.nullable(),
  updatedAt: dateTime,
});
export type MetaLeadForm = z.infer<typeof metaLeadFormSchema>;
/** `GET /integrations/meta/lead-forms`. */
export const metaLeadFormsResponse = z.object({ items: z.array(metaLeadFormSchema) });

const permissionResult = z.object({
  objectId: z.string().nullable(),
  ok: z.boolean(),
  httpStatus: z.number().int().nullable(),
  errorCode: z.string().nullable(),
});
/** `GET /integrations/meta/permission-checks` (9.20.1). */
export const metaPermissionChecksResponse = z.object({
  items: z.array(
    z.object({
      permission: z.string(),
      ok: z.boolean(),
      checkedAt: dateTime,
      latest: z.array(permissionResult),
      history: z.array(permissionResult.extend({ checkedAt: dateTime })),
    }),
  ),
});
export type MetaPermissionChecksResponse = z.infer<typeof metaPermissionChecksResponse>;
/** `POST …/meta/permission-checks/run`: sinov rejimida yoki ilova yo'q bo'lsa `ran: false`. */
export const metaPermissionRunResponse = z.object({
  ran: z.boolean(),
  reason: z.string().optional(),
  items: z.array(permissionResult.extend({ permission: z.string() })),
});

// ---------- SMS (9.9) ----------

/** `GET /integrations/sms/status` (9.9.1). */
export const smsStatusResponse = z.object({
  connected: z.boolean(),
  integrationId: uuid.nullable(),
  status: z.enum(INTEGRATION_STATUSES).nullable(),
  from: z.string().nullable(),
  balanceUzs: z.number().nullable(),
  sentThisMonth: z.number().int(),
  lastError: z
    .object({ code: z.string(), text: z.string().nullable(), at: dateTime.nullable() })
    .nullable(),
  templates: z.array(z.object({ id: z.string(), text: z.string(), status: z.string() })),
});
export type SmsStatusResponse = z.infer<typeof smsStatusResponse>;

/** `GET /integrations/sms/stats?date=` (9.9.3: bugun yuborilgan va limit tufayli o'tkazilgan). */
export const smsStatsResponse = z.object({
  date: z.string(),
  sent: z.number().int(),
  parts: z.number().int(),
  skipped: z.record(z.string(), z.number().int()),
  byKind: z.record(
    z.string(),
    z.object({
      sent: z.number().int(),
      parts: z.number().int(),
      failed: z.number().int(),
      skipped: z.number().int(),
    }),
  ),
});
export type SmsStatsResponse = z.infer<typeof smsStatsResponse>;

/** `POST /integrations/sms/test`. */
export const smsTestResponse = z.object({
  status: z.enum(['QUEUED', 'SKIPPED']),
  reason: z.string().optional(),
  dispatchId: z.string().optional(),
  messageId: z.string().optional(),
});
export type SmsTestResponse = z.infer<typeof smsTestResponse>;

// ---------- AI (9.12) ----------

/** `GET /integrations/ai/status` (manba 4.19 holat paneli). */
export const aiStatusResponse = z.object({
  connected: z.boolean(),
  status: z.enum(INTEGRATION_STATUSES).nullable(),
  models: z.object({ main: z.string(), fast: z.string() }),
  budgetUsd: z.number().nullable(),
  month: z.object({
    requests: z.number().int(),
    costUsd: z.number(),
    byTask: z.array(
      z.object({ task: z.string(), requests: z.number().int(), costUsd: z.number() }),
    ),
  }),
  lastError: z
    .object({ code: z.string().nullable(), at: dateTime.nullable(), task: z.string().optional() })
    .nullable(),
});
export type AiStatusResponse = z.infer<typeof aiStatusResponse>;

/** `POST /integrations/ai/test` (sinov rejimida tarmoqqa chiqmaydi — `sandbox: true`). */
export const aiTestResponse = z.union([
  z.object({ ok: z.literal(true), sandbox: z.literal(true).optional() }),
  z.object({ ok: z.literal(false), code: z.string() }),
]);
export type AiTestResponse = z.infer<typeof aiTestResponse>;

/** `POST /integrations/ai`. */
export const aiConnectResponse = z.object({ integration: integrationViewSchema });

// ---------- Ovoz → matn (9.11) ----------

/**
 * Qoldiq (9.11.6): `setCredits` — admin kiritgan balans, `spentCredits` — shundan beri sarf.
 * `pricePerMinute` kiritilmagan bo'lsa daqiqa hisobi yo'q (`minutes: null`).
 */
export const sttBalanceSchema = z.object({
  credits: z.number().nullable(),
  minutes: z.number().int().nullable(),
  balanceSetAt: dateTime.nullable(),
  setCredits: z.number().nullable(),
  spentCredits: z.number().nullable(),
});
export type SttBalance = z.infer<typeof sttBalanceSchema>;

/** `GET /integrations/stt/status` (manba 4.20 holat). */
export const sttStatusResponse = z.object({
  connected: z.boolean(),
  status: z.enum(INTEGRATION_STATUSES).nullable(),
  monthCount: z.number().int(),
  monthMinutes: z.number().int(),
  monthCredits: z.number(),
  todayMinutes: z.number().int(),
  balance: sttBalanceSchema,
});
export type SttStatusResponse = z.infer<typeof sttStatusResponse>;

// ---------- Telefoniya (9.10) ----------

/** `GET /telephony/devices` (manba 4.23). */
export const phoneDevicesResponse = z.object({
  items: z.array(
    z.object({
      id: uuid,
      userId: uuid,
      userName: z.string().nullable(),
      line: z.string(),
      segment,
      model: z.string().nullable(),
      appVersion: z.string().nullable(),
      pairedAt: dateTime,
      lastSeenAt: dateTime.nullable(),
    }),
  ),
});
export type PhoneDevicesResponse = z.infer<typeof phoneDevicesResponse>;
export type PhoneDevice = PhoneDevicesResponse['items'][number];

/** `POST /telephony/devices/pairing-codes`: 6 xonali kod (15 daqiqa). */
export const pairingCodeResponse = z.object({
  code: z.string().regex(/^\d{6}$/),
  expiresAt: dateTime,
});
export type PairingCodeResponse = z.infer<typeof pairingCodeResponse>;

/** `GET /telephony/app/apk`: imzolangan havola (15 daqiqa). */
export const apkInfoResponse = z.object({
  name: z.string(),
  size: z.number(),
  uploadedAt: dateTime,
  url: z.string(),
});
export type ApkInfoResponse = z.infer<typeof apkInfoResponse>;

/** `PUT /integrations/apps/:app/apk` (9.19: `sim-phone` | `crm-shell`). */
export const APK_APPS = ['sim-phone', 'crm-shell'] as const;
export type ApkApp = (typeof APK_APPS)[number];
export const apkUploadResponse = z.object({ id: uuid, name: z.string(), size: z.number() });

/** `POST /integrations/pbx`: `agentKey` faqat shu javobda (bazada xeshi). */
export const pbxConnectResponse = integrationViewSchema.extend({ agentKey: z.string() });
export type PbxConnectResponse = z.infer<typeof pbxConnectResponse>;

// ---------- Suhbat murabbiyi (9.13) ----------

/** `GET /coach/monthly?month=` (manba 4.22 sahifa ko'rsatkichlari). */
export const coachMonthlyResponse = z.object({
  month: z.string(),
  items: z.array(
    z.object({
      userId: uuid,
      name: z.string().nullable(),
      callsOut: z.number().int(),
      callsIn: z.number().int(),
      talkedPct: z.number().int().nullable(),
      talkSec: z.number().int(),
      avgScore: z.number().int().nullable(),
      evaluated: z.number().int(),
      messages: z.number().int(),
      salesCount: z.number().int(),
    }),
  ),
});
export type CoachMonthlyResponse = z.infer<typeof coachMonthlyResponse>;

/** `POST /coach/monthly/mistakes`: AI natijasi (`data` — vazifa chiqishi, 6 soat keshlanadi). */
export const coachMistakesResponse = z.object({
  month: z.string(),
  data: z.unknown(),
  generatedAt: dateTime,
});
export type CoachMistakesResponse = z.infer<typeof coachMistakesResponse>;

// ---------- Socket (S.4.2, 9.24.1) ----------

/** `integration.status` (`admins` xonasi; core/integrations.service.ts `setStatus`). */
export const integrationStatusEvent = z.object({
  integrationId: uuid,
  kind: z.string(),
  status: z.enum(INTEGRATION_STATUSES),
  errorCode: z.string().nullish(),
});
export type IntegrationStatusEvent = z.infer<typeof integrationStatusEvent>;
