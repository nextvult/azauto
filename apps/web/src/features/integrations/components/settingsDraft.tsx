import { SETTINGS_REGISTRY } from '@azauto/shared';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox } from '@/ui';
import { patchRule } from '../api';
import {
  useIntegrationMutation,
  useIntegrationSettings,
  useRule,
  useSaveSettings,
} from '../queries';
import { ErrorText, FullRow } from './parts';

type Registry = Record<
  string,
  { default: unknown; schema: { safeParse: (v: unknown) => { success: boolean } } }
>;
const REGISTRY = SETTINGS_REGISTRY as unknown as Registry;

/**
 * Bo'lim sozlamalari qoralamasi (`GET/PATCH /settings`, 9.26): server qiymati ustiga mahalliy
 * o'zgarishlar; «Saqlash» bitta tranzaksiyada faqat o'zgargan kalitlarni `version` bilan yuboradi.
 * Saqlangach qoralama tozalanadi (server qiymati keshdan qayta keladi).
 */
export function useSettingsDraft(keys: readonly string[]) {
  const query = useIntegrationSettings();
  const save = useSaveSettings();
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const server = useMemo(() => {
    const out: Record<string, { value: unknown; version: number }> = {};
    for (const key of keys) {
      const row = query.data?.items.find((i) => i.key === key && i.scope === 'GLOBAL');
      out[key] = { value: row ? row.value : REGISTRY[key]?.default, version: row?.version ?? 0 };
    }
    return out;
  }, [keys, query.data]);
  const value = <T,>(key: string): T => (key in draft ? draft[key] : server[key]?.value) as T;
  const dirtyKeys = Object.keys(draft).filter(
    (k) => JSON.stringify(draft[k]) !== JSON.stringify(server[k]?.value),
  );
  const invalid = dirtyKeys.filter(
    (k) => REGISTRY[k] && !REGISTRY[k].schema.safeParse(draft[k]).success,
  );
  return {
    query,
    save,
    value,
    set: (key: string, v: unknown) => setDraft((d) => ({ ...d, [key]: v })),
    dirty: dirtyKeys.length > 0,
    invalid,
    submit: () =>
      save.mutate(
        dirtyKeys.map((key) => ({
          key,
          scope: 'GLOBAL' as const,
          value: draft[key],
          version: server[key]?.version,
        })),
        { onSuccess: () => setDraft({}) },
      ),
  };
}
export type SettingsDraft = ReturnType<typeof useSettingsDraft>;

/** «Saqlash» qatori: o'zgarish bo'lmasa o'chiq; noto'g'ri qiymat bo'lsa yuborilmaydi. */
export function SaveRow({ draft }: { draft: SettingsDraft }) {
  const { t } = useTranslation(['integrations', 'common']);
  return (
    <FullRow>
      <Button
        variant="primary"
        disabled={!draft.dirty || draft.invalid.length > 0}
        loading={draft.save.isPending}
        onClick={draft.submit}
      >
        {t('common:save')}
      </Button>
      {draft.invalid.length > 0 && (
        <p className="int-error" role="alert">
          {t('errors:VALIDATION_ERROR')}
        </p>
      )}
      <ErrorText error={draft.save.error} />
    </FullRow>
  );
}

/** Raqamli maydon qiymati: bo'sh — `null` (nullable kalitlar), aks holda son. */
export function numOrNull(raw: string): number | null {
  if (raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * 6-modul qoidasi almashtirgichi (`PATCH /automation/rules/:key { enabled, version }`): manba 4.19
 * «Lid nazorati», avtojavob va kartochka to'ldirish shu sahifada (tz/08 927).
 */
export function RuleSwitch({ ruleKey, label }: { ruleKey: string; label: string }) {
  const rule = useRule(ruleKey);
  const toggle = useIntegrationMutation(
    (enabled: boolean) => patchRule(ruleKey, { enabled, version: rule.data?.version ?? 0 }),
    { also: [['automation']] },
  );
  const checked = toggle.isPending ? toggle.variables : (rule.data?.enabled ?? false);
  return (
    <div className="settings-field settings-field--full">
      <Checkbox
        appearance="switch"
        label={label}
        checked={checked ?? false}
        disabled={!rule.data || toggle.isPending || rule.data.canDisable === false}
        onChange={(e) => toggle.mutate(e.currentTarget.checked)}
      />
      <ErrorText error={rule.error ?? toggle.error} />
    </div>
  );
}
