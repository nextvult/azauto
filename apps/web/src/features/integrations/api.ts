import {
  aiConnectResponse,
  aiStatusResponse,
  aiTestResponse,
  apkInfoResponse,
  apkUploadResponse,
  channelAccountsListResponse,
  coachMistakesResponse,
  coachMonthlyResponse,
  integrationsListResponse,
  integrationVerifyResponse,
  integrationViewSchema,
  metaAppResponse,
  metaConnectResponse,
  metaConnectedSchema,
  metaLeadFormsResponse,
  metaOauthResponse,
  metaPermissionChecksResponse,
  metaPermissionRunResponse,
  pairingCodeResponse,
  pbxConnectResponse,
  phoneDevicesResponse,
  smsStatsResponse,
  smsStatusResponse,
  smsTestResponse,
  sttBalanceSchema,
  sttStatusResponse,
  telegramAccountStartResponse,
  telegramAccountStepResponse,
  telegramLinksResponse,
  telegramLinkTokenResponse,
  whatsappConnectResponse,
  type ApkApp,
  type IntegrationKind,
  type LeadFormFieldTarget,
  type Segment,
} from '@azauto/shared';
import { z } from 'zod';
import { api } from '@/api/client';

// F.5.3: 9-modul API chaqiruvlari (sof funksiyalar). Yo'llar: tz/11 9.23; javob sxemalari
// `packages/shared/src/responses-integrations.ts`. Maxfiy qiymat javobda hech qachon kelmaydi.

const I = '/integrations';

// ---------- Umumiy ulanishlar ----------

export const fetchIntegrations = (kind: IntegrationKind, signal?: AbortSignal) =>
  api.get(I, { query: { kind }, signal, schema: integrationsListResponse });

export const patchIntegration = (
  id: string,
  body: { name?: string; config?: Record<string, unknown>; testMode?: boolean; version: number },
) => api.patch(`${I}/${id}`, { body, schema: integrationViewSchema });

/** Bo'sh qiymat yuborilmaydi (9.2.2: bo'sh — «o'zgartirmaslik»). */
export const putSecrets = (id: string, secrets: Record<string, string>) =>
  api.put(`${I}/${id}/secrets`, { body: secrets, schema: integrationViewSchema });

export const deleteSecret = (id: string, name: string) =>
  api.delete(`${I}/${id}/secrets/${encodeURIComponent(name)}`, { schema: integrationViewSchema });

export const verifyIntegration = (id: string) =>
  api.post(`${I}/${id}/verify`, { schema: integrationVerifyResponse });

/** Uzish (provayderda ham, 9.23). `204`. */
export async function disconnectIntegration(id: string): Promise<void> {
  await api.delete(`${I}/${id}`);
}

// ---------- 2-modul kanal akkauntlari (segment, standart) ----------

export const fetchChannelAccounts = (signal?: AbortSignal) =>
  api.get('/channel-accounts', { signal, schema: channelAccountsListResponse });

export async function patchChannelAccount(
  id: string,
  body: { leadSourceId?: string | null; isDefault?: boolean; isActive?: boolean },
): Promise<void> {
  await api.patch(`/channel-accounts/${id}`, { body });
}

const leadSourceOption = z.object({
  id: z.string(),
  type: z.string(),
  channel: z.string().nullable(),
  segment: z.enum(['RETAIL', 'WHOLESALE']),
  name: z.string(),
});
export type LeadSourceOption = z.infer<typeof leadSourceOption>;
const leadSourceOptions = z.object({ items: z.array(leadSourceOption) });

/** Segment bo'yicha (`X-Segment`) lid manbalari: kanal akkaunti «Bo'lim» tanlovi uchun. */
export const fetchLeadSources = (segment: Segment, signal?: AbortSignal) =>
  api.get('/lead-sources', { segment, signal, schema: leadSourceOptions });

// ---------- Sozlamalar (`GET/PATCH /settings`, 9.26) ----------

const settingRow = z.object({
  key: z.string(),
  scope: z.string(),
  value: z.unknown(),
  version: z.number().int(),
});
export type SettingRow = z.infer<typeof settingRow>;
const settingsList = z.object({ items: z.array(settingRow) });

export const fetchSettingsList = (signal?: AbortSignal) =>
  api.get('/settings', { signal, schema: settingsList });

export const patchSettingsList = (
  items: Array<{ key: string; value: unknown; version?: number; scope?: 'GLOBAL' }>,
) => api.patch('/settings', { body: { items }, schema: settingsList });

// ---------- 6-modul qoidalari (AI sahifasidagi almashtirgichlar, tz/08 927) ----------

const ruleRow = z.object({
  key: z.string(),
  enabled: z.boolean(),
  version: z.number().int(),
  canDisable: z.boolean(),
});
export type RuleRow = z.infer<typeof ruleRow>;

export const fetchRule = (key: string, signal?: AbortSignal) =>
  api.get(`/automation/rules/${key}`, { signal, schema: ruleRow });

export const patchRule = (key: string, body: { enabled: boolean; version: number }) =>
  api.patch(`/automation/rules/${key}`, { body, schema: ruleRow });

// ---------- Telegram (9.4, 9.5, 9.14) ----------

export const connectTelegramBot = (botToken: string) =>
  api.post(`${I}/telegram-bot`, { body: { botToken }, schema: integrationViewSchema });

export const putTelegramApiApp = (body: { apiId: number; apiHash: string }) =>
  api.put(`${I}/telegram-api-app`, { body, schema: integrationViewSchema });

export const startTelegramAccount = (body: { phone: string; segment: Segment }) =>
  api.post(`${I}/telegram-accounts`, { body, schema: telegramAccountStartResponse });

export const submitTelegramCode = (id: string, code: string) =>
  api.post(`${I}/telegram-accounts/${id}/code`, {
    body: { code },
    schema: telegramAccountStepResponse,
  });

export const submitTelegramPassword = (id: string, password: string) =>
  api.post(`${I}/telegram-accounts/${id}/password`, {
    body: { password },
    schema: telegramAccountStepResponse,
  });

export async function deleteTelegramAccount(id: string): Promise<void> {
  await api.delete(`${I}/telegram-accounts/${id}`);
}

export const fetchTelegramLinks = (signal?: AbortSignal) =>
  api.get('/telegram/links', { signal, schema: telegramLinksResponse });

/** `userId` yo'q — o'zi uchun; bor — boshqa xodim uchun (`telegram.linkOthers`). */
export const createTelegramLinkToken = (userId?: string) =>
  api.post('/telegram/link-tokens', {
    body: userId ? { userId } : {},
    schema: telegramLinkTokenResponse,
  });

export async function unlinkTelegram(userId: string | null): Promise<void> {
  await api.delete(userId ? `/users/${userId}/telegram-link` : '/telegram/link');
}

// ---------- Meta (9.6–9.8, 9.15, 9.20) ----------

export const fetchMetaApp = (signal?: AbortSignal) =>
  api.get(`${I}/meta/app`, { signal, schema: metaAppResponse });

export const connectMetaApp = (body: {
  appId: string;
  appSecret: string;
  loginConfigId?: string | null;
}) => api.post(`${I}/meta/app`, { body, schema: metaAppResponse });

export const connectMetaManual = (body: {
  kind: 'INSTAGRAM_ACCOUNT' | 'FACEBOOK_PAGE';
  accessToken: string;
  segment: Segment;
}) => api.post(`${I}/meta/manual`, { body, schema: metaConnectedSchema });

export const metaOauthCallback = (body: { code: string; redirectUri: string }) =>
  api.post(`${I}/meta/oauth/callback`, { body, schema: metaOauthResponse });

export const metaConnectSelected = (body: {
  sessionKey: string;
  pageIds: string[];
  instagramIds: string[];
  segment: Segment;
}) => api.post(`${I}/meta/connect`, { body, schema: metaConnectResponse });

export const fetchLeadForms = (signal?: AbortSignal) =>
  api.get(`${I}/meta/lead-forms`, { signal, schema: metaLeadFormsResponse });

export async function patchLeadForm(
  formId: string,
  body: { fieldMap?: Record<string, LeadFormFieldTarget>; leadSourceId?: string },
): Promise<void> {
  await api.patch(`${I}/meta/lead-forms/${formId}`, { body });
}

export const fetchPermissionChecks = (signal?: AbortSignal) =>
  api.get(`${I}/meta/permission-checks`, { signal, schema: metaPermissionChecksResponse });

export const runPermissionChecks = () =>
  api.post(`${I}/meta/permission-checks/run`, { schema: metaPermissionRunResponse });

export const connectWhatsapp = (body: {
  phoneNumberId: string;
  wabaId: string;
  systemUserToken: string;
  pin?: string;
  segment: Segment;
  displayPhone?: string;
}) => api.post(`${I}/whatsapp`, { body, schema: whatsappConnectResponse });

export const registerWhatsapp = (id: string, pin?: string) =>
  api.post(`${I}/whatsapp/${id}/register`, {
    body: pin ? { pin } : {},
    schema: integrationViewSchema,
  });

export const subscribeWhatsapp = (id: string) =>
  api.post(`${I}/whatsapp/${id}/subscribe`, { schema: integrationViewSchema });

// ---------- SMS (9.9) ----------

export const connectSms = (body: { email: string; password: string; from: string }) =>
  api.post(`${I}/sms`, { body, schema: integrationViewSchema });

export const fetchSmsStatus = (signal?: AbortSignal) =>
  api.get(`${I}/sms/status`, { signal, schema: smsStatusResponse });

export const fetchSmsStats = (signal?: AbortSignal) =>
  api.get(`${I}/sms/stats`, { signal, schema: smsStatsResponse });

export const sendTestSms = (body: { phone: string; text: string }) =>
  api.post(`${I}/sms/test`, { body, schema: smsTestResponse });

// ---------- AI (9.12) va STT (9.11) ----------

export const connectAi = (apiKey: string) =>
  api.post(`${I}/ai`, { body: { apiKey }, schema: aiConnectResponse });

export const fetchAiStatus = (signal?: AbortSignal) =>
  api.get(`${I}/ai/status`, { signal, schema: aiStatusResponse });

export const testAi = () => api.post(`${I}/ai/test`, { schema: aiTestResponse });

export const connectStt = (apiKey: string) =>
  api.post(`${I}/stt`, { body: { apiKey }, schema: integrationViewSchema });

export const fetchSttStatus = (signal?: AbortSignal) =>
  api.get(`${I}/stt/status`, { signal, schema: sttStatusResponse });

export const putSttBalance = (credits: number) =>
  api.put(`${I}/stt/balance`, { body: { credits }, schema: sttBalanceSchema });

// ---------- Telefoniya (9.10) ----------

export const fetchDevices = (signal?: AbortSignal) =>
  api.get('/telephony/devices', { signal, schema: phoneDevicesResponse });

export const createPairingCode = (body: { userId: string; line: string; segment: Segment }) =>
  api.post('/telephony/devices/pairing-codes', { body, schema: pairingCodeResponse });

export async function revokeDevice(id: string): Promise<void> {
  await api.delete(`/telephony/devices/${id}`);
}

export const fetchApk = (signal?: AbortSignal) =>
  api.get('/telephony/app/apk', { signal, schema: apkInfoResponse });

export function uploadApk(app: ApkApp, file: File) {
  const form = new FormData();
  form.append('file', file, file.name);
  return api.put(`${I}/apps/${app}/apk`, { body: form, schema: apkUploadResponse });
}

export const connectPbx = (body: {
  name: string;
  allowedIps: string[];
  lines: Array<{ number: string; segment: Segment; isWholesale: boolean }>;
}) => api.post(`${I}/pbx`, { body, schema: pbxConnectResponse });

const staffOption = z.object({ id: z.string(), name: z.string(), isActive: z.boolean() });
export type StaffOption = z.infer<typeof staffOption>;

/** Ulash formasidagi «Xodim» tanlovi (0-modul `GET /users`, faol xodimlar). */
export const fetchStaffOptions = (signal?: AbortSignal) =>
  api.get('/users', {
    query: { isActive: true, limit: 100 },
    signal,
    schema: z.object({ items: z.array(staffOption) }),
  });

// ---------- Suhbat murabbiyi (9.13) ----------

export const fetchCoachMonthly = (month: string, signal?: AbortSignal) =>
  api.get('/coach/monthly', { query: { month }, signal, schema: coachMonthlyResponse });

export const fetchCoachMistakes = (month: string) =>
  api.post('/coach/monthly/mistakes', { body: { month }, schema: coachMistakesResponse });
