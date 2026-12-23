import {
  autoMessageCreateBody,
  autoMessagePatchBody,
  autoMessageRuleSchema,
  autoMessagesResponse,
  automationPreviewResponse,
  automationRuleDetailResponse,
  automationRulesResponse,
  automationRunResponse,
  clientAutomationResponse,
  followUpChainsResponse,
  productCategoryOptionsResponse,
  reminderSmsStatusResponse,
  settingsItemsResponse,
  settingsPatchBody,
  type AutoMessageCreateBody,
  type AutoMessagePatchBody,
  type Segment,
} from '@azauto/shared';
import { api } from '@/api/client';

// F.5.3: apiClient chaqiruvlari (tz/08 6.8). Javoblar shared sxemalar bilan tekshiriladi (F.4.6).

export const fetchRules = (signal?: AbortSignal) =>
  api.get('/automation/rules', { signal, schema: automationRulesResponse });

export const fetchRule = (key: string, signal?: AbortSignal) =>
  api.get(`/automation/rules/${encodeURIComponent(key)}`, {
    signal,
    schema: automationRuleDetailResponse,
  });

export const patchRule = (
  key: string,
  body: { enabled?: boolean; dryRun?: boolean; version: number },
) =>
  api.patch(`/automation/rules/${encodeURIComponent(key)}`, {
    body,
    schema: automationRuleDetailResponse,
  });

export const runRule = (key: string) =>
  api.post(`/automation/rules/${encodeURIComponent(key)}/run`, { schema: automationRunResponse });

export const previewRule = (key: string) =>
  api.post(`/automation/rules/${encodeURIComponent(key)}/preview`, {
    schema: automationPreviewResponse,
  });

export const fetchClientAutomation = (clientId: string, segment: Segment, signal?: AbortSignal) =>
  api.get(`/clients/${clientId}/automation`, {
    signal,
    segment,
    schema: clientAutomationResponse,
  });

export const fetchAutoMessages = (segment: Segment, signal?: AbortSignal) =>
  api.get('/automation/auto-messages', { signal, segment, schema: autoMessagesResponse });

export const createAutoMessage = (segment: Segment, body: AutoMessageCreateBody) =>
  api.post('/automation/auto-messages', {
    segment,
    body: autoMessageCreateBody.parse(body),
    schema: autoMessageRuleSchema,
  });

export const updateAutoMessage = (segment: Segment, id: string, body: AutoMessagePatchBody) =>
  api.patch(`/automation/auto-messages/${id}`, {
    segment,
    body: autoMessagePatchBody.parse(body),
    schema: autoMessageRuleSchema,
  });

/** 2-modul fayl yo'li (2.11.3): ilova avval yuklanadi, keyin `attachmentFileId` beriladi (6.6.14). */
export function uploadAttachment(file: File) {
  const form = new FormData();
  form.append('file', file, file.name);
  return api.post<{ id: string; name: string; mime: string; size: number }>('/files', {
    body: form,
  });
}

export const fetchFollowUpChains = (dealIds: readonly string[], segment: Segment) =>
  api.get('/automation/follow-up-chains', {
    query: { dealIds: dealIds.join(',') },
    segment,
    schema: followUpChainsResponse,
  });

export const fetchReminderSms = (taskId: string, signal?: AbortSignal) =>
  api.get(`/automation/reminder-sms/${taskId}`, { signal, schema: reminderSmsStatusResponse });

export const sendReminderSms = (taskId: string) =>
  api.post(`/automation/reminder-sms/${taskId}`, { schema: reminderSmsStatusResponse });

// --- Sozlamalar (0.7.4): «Eslatma va smena» sahifasi o'z kalitlarini shu ro'yxatdan oladi ---

export const fetchSettings = (segment: Segment, signal?: AbortSignal) =>
  api.get('/settings', { signal, segment, schema: settingsItemsResponse });

export type SettingChange = { key: string; value: unknown; version?: number };

export const saveSettings = (segment: Segment, items: readonly SettingChange[]) =>
  api.patch('/settings', {
    segment,
    body: settingsPatchBody.parse({ items }),
    schema: settingsItemsResponse,
  });

/** 4-modul tovar turlari (`products.read`) — eslatma kunlari tovar turi bo'yicha (4.8.6). */
export const fetchCategories = (signal?: AbortSignal) =>
  api.get('/product-categories', { signal, schema: productCategoryOptionsResponse });
