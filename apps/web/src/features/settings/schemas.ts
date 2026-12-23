import { SETTINGS_REGISTRY, settingScopeField } from '@azauto/shared';
import { z } from 'zod';

/**
 * `GET /settings` va `PATCH /settings` javobi (settings.service.ts `describe`).
 * VAQTINCHA feature ichida: shared'da javob sxemalari yo'q (docs/frontend-sorovlar.md №1).
 * Qiymat registr sxemasi bilan tekshiriladi — backend va frontend ajralsa darhol ko'rinadi (F.4.6).
 */
export const settingItem = z
  .object({
    key: z.string(),
    scope: settingScopeField,
    scopeType: z.enum(['GLOBAL', 'SEGMENT']),
    section: z.string(),
    public: z.boolean(),
    value: z.unknown(),
    isDefault: z.boolean(),
    version: z.number().int().min(0),
    updatedAt: z.string().nullable(),
    updatedById: z.string().nullable(),
  })
  .strict()
  .superRefine((item, ctx) => {
    const def = (SETTINGS_REGISTRY as Record<string, { schema: z.ZodType }>)[item.key];
    if (!def) return; // Frontend hali bilmaydigan kalit — e'tiborsiz (sahifalar faqat o'z kalitlarini oladi).
    const r = def.schema.safeParse(item.value);
    if (!r.success) ctx.addIssue({ code: 'custom', message: `${item.key}: ${r.error.message}` });
  });
export type SettingItem = z.infer<typeof settingItem>;

export const settingsListResponse = z.object({ items: z.array(settingItem) }).strict();
export type SettingsListResponse = z.infer<typeof settingsListResponse>;
