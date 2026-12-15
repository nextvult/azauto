import {
  SETTINGS_REGISTRY,
  settingDefault,
  type SettingKey,
  type SettingsPatchBody,
} from '@azauto/shared';
import { type BaseSyntheticEvent, useCallback, useMemo, useState } from 'react';
import { useForm, type FieldValues, type UseFormReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { isSameValue } from '@/lib/conflict';
import { toast } from '@/ui';
import {
  buildFormValues,
  createSettingsResolver,
  mapServerFieldErrors,
  type SettingCodec,
  type SettingValues,
} from './form';
import { usePatchSettingsMutation, useResetSettingMutation } from './queries';
import type { SettingItem } from './schemas';

// `resetOptions.keepDirtyValues` faqat jonli yangilanish uchun (F.6.2.6); `reset()` ham uni
// meros oladi, shuning uchun saqlangandan keyingi qayta o'rnatishda aniq o'chiriladi.
const KEEP_NOTHING = { keepDirtyValues: false } as const;

export type SettingsFormApi = {
  form: UseFormReturn<FieldValues, unknown, SettingValues>;
  /** `settings.manage` yo'q bo'lsa — faqat ko'rish (maydonlar o'chiq, tugmalar yo'q). */
  canManage: boolean;
  onSubmit: (e?: BaseSyntheticEvent) => Promise<void>;
  saving: boolean;
  /** Kalitning server holati (`isDefault`, `version`). */
  item(key: SettingKey): SettingItem | undefined;
  resetToDefault(key: SettingKey): Promise<void>;
  resettingKey: SettingKey | null;
};

/**
 * Sozlama bo'limi formasi (F.11.1): avtosaqlash YO'Q — «Saqlash» tugmasi bilan, bo'limning
 * o'zgargan kalitlari bitta `PATCH /settings` (`items[]`, bitta tranzaksiya) bilan ketadi.
 *
 * - Har kalitning `version` i yuboriladi (A.5.4); eskirgan bo'lsa `409 CONFLICT`.
 * - Jonli yangilanish (`settings.updated`) tahrirlanayotgan maydonni qayta yozmaydi (F.6.2.6):
 *   `values` + `keepDirtyValues`.
 */
export function useSettingsForm(
  codecs: readonly SettingCodec[],
  items: readonly SettingItem[],
): SettingsFormApi {
  const { t } = useTranslation('settings');
  const canManage = usePermission('settings.manage');
  const segment = useSegment();
  const patch = usePatchSettingsMutation();
  const reset = useResetSettingMutation();
  const [resettingKey, setResettingKey] = useState<SettingKey | null>(null);

  const byKey = useMemo(() => {
    const map = new Map<string, SettingItem>();
    for (const i of items) map.set(i.key, i);
    return map;
  }, [items]);

  const values = useMemo(
    () => buildFormValues(codecs, (key) => byKey.get(key)?.value ?? settingDefault(key, segment)),
    [codecs, byKey, segment],
  );

  // Taqqoslash uchun asos: server qiymati forma orqali o'tkazilgan holda (trim, `null` va
  // standartlar bir xil shaklda) — o'zgarmagan kalit yuborilmaydi.
  const baseline = useMemo(() => {
    const out: SettingValues = {};
    for (const c of codecs) {
      const raw = byKey.get(c.key)?.value;
      const r = SETTINGS_REGISTRY[c.key].schema.safeParse(c.toValue(c.toForm(raw)));
      out[c.key] = r.success ? r.data : raw;
    }
    return out;
  }, [codecs, byKey]);

  const resolver = useMemo(() => createSettingsResolver(codecs), [codecs]);
  const form = useForm<FieldValues, unknown, SettingValues>({
    values,
    resetOptions: { keepDirtyValues: true },
    resolver,
  });

  const onSubmit = form.handleSubmit(async (out) => {
    const changed = codecs.filter((c) => !isSameValue(out[c.key], baseline[c.key]));
    const body: SettingsPatchBody['items'] = changed.map((c) => {
      const item = byKey.get(c.key);
      return {
        key: c.key,
        scope: item?.scope ?? 'GLOBAL',
        value: out[c.key],
        ...(item ? { version: item.version } : {}),
      };
    });
    const saved = buildFormValues(codecs, (key) => out[key]);
    if (body.length === 0) {
      form.reset(saved, KEEP_NOTHING);
      return;
    }
    try {
      await patch.mutateAsync(body);
      // Saqlangan (tozalangan) qiymatlar yangi asos; keyin kelgan server javobi bilan bir xil.
      form.reset(saved, KEEP_NOTHING);
      toast.success(t('saved'));
    } catch (e) {
      const sentKeys = changed.map((c) => c.key);
      mapServerFieldErrors(e, sentKeys, codecs, (path, err) => form.setError(path, err));
      // CONFLICT da ham kiritilgan qiymatlar o'chmaydi; yangi `version` mutatsiyaning `onSettled`
      // bekor qilishi bilan keladi (F.5.5.5, F.11.5) — keyingi «Saqlash» shu bilan ketadi.
      form.setError('root.server', { type: 'server', message: errorMessage(e) });
    }
  });

  const resetToDefault = useCallback(
    async (key: SettingKey) => {
      const item = byKey.get(key);
      const codec = codecs.find((c) => c.key === key);
      if (!codec) return;
      setResettingKey(key);
      try {
        await reset.mutateAsync({ key, scope: item?.scope ?? 'GLOBAL' });
        // Shu kalit maydoni standartga qaytadi (boshqa saqlanmagan o'zgarishlar qoladi).
        const scope = item?.scope ?? 'GLOBAL';
        const def = settingDefault(key, scope === 'GLOBAL' ? undefined : scope);
        form.resetField(codec.path, { defaultValue: codec.toForm(def) });
        toast.success(t('resetDone'));
      } catch (e) {
        form.setError('root.server', { type: 'server', message: errorMessage(e) });
      } finally {
        setResettingKey(null);
      }
    },
    [byKey, codecs, form, reset, t],
  );

  return {
    form,
    canManage,
    onSubmit,
    saving: form.formState.isSubmitting || patch.isPending,
    item: (key) => byKey.get(key),
    resetToDefault,
    resettingKey,
  };
}
