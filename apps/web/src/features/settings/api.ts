import { settingsPatchBody, type SettingScope, type SettingsPatchBody } from '@azauto/shared';
import { api } from '@/api/client';
import { settingsListResponse, type SettingsListResponse } from './schemas';

// F.5.3: apiClient chaqiruvlari (sof funksiyalar). Yo'llar: apps/api/src/modules/settings (0.7.4).

export function fetchSettings(signal?: AbortSignal): Promise<SettingsListResponse> {
  return api.get('/settings', { signal, schema: settingsListResponse });
}

/** Bitta tranzaksiya: bittasi xato bo'lsa hech biri saqlanmaydi (0.7.4, F.11.1). */
export function patchSettings(items: SettingsPatchBody['items']): Promise<SettingsListResponse> {
  // F.4.6: tana yuborishdan oldin shared sxema bilan tekshiriladi.
  const body = settingsPatchBody.parse({ items });
  return api.patch('/settings', { body, schema: settingsListResponse });
}

/** Standart qiymatga qaytarish (`204`). */
export async function resetSetting(key: string, scope: SettingScope): Promise<void> {
  await api.delete(`/settings/${encodeURIComponent(key)}`, { query: { scope } });
}
