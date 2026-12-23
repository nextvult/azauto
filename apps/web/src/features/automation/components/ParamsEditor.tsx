import { SETTINGS_REGISTRY, type Segment } from '@azauto/shared';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ZodType } from 'zod';
import { errorMessage } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import { Button, Checkbox, Field, Input, Textarea, toast } from '@/ui';
import { useSaveSettings, useSettingsList } from '../queries';

type Json = unknown;
type Path = Array<string | number>;

function setAt(root: Json, path: Path, value: Json): Json {
  if (path.length === 0) return value;
  const [head, ...rest] = path;
  if (Array.isArray(root)) {
    const copy: Json[] = [...(root as Json[])];
    copy[head as number] = setAt(copy[head as number], rest, value);
    return copy;
  }
  const obj = (root ?? {}) as Record<string, Json>;
  return { ...obj, [head as string]: setAt(obj[head as string], rest, value) };
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * 6.7: «Qator ochilganda: parametrlar (sozlama kaliti bilan, tahrirlash 0.7.4 orqali)». Qiymat
 * shaklidan kelib chiqadigan umumiy muharrir: son, matn, belgi va ichma-ich obyektlar; matnlar
 * ro'yxati — har qatorda bittadan. Saqlashdan oldin registr sxemasi bilan tekshiriladi.
 */
export function ParamsEditor({
  params,
  segment,
}: {
  params: Record<string, unknown>;
  segment: Segment;
}) {
  const { t } = useTranslation('automation');
  const canManage = usePermission('settings.manage');
  const settings = useSettingsList(segment);
  const save = useSaveSettings(segment);
  const [drafts, setDrafts] = useState<Record<string, Json>>(params);
  const [invalid, setInvalid] = useState<Record<string, string>>({});
  const keys = Object.keys(params);
  const versions = useMemo(
    () => new Map((settings.data?.items ?? []).map((i) => [i.key, i.version] as const)),
    [settings.data],
  );

  if (keys.length === 0) return null;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const bad: Record<string, string> = {};
    const items = [];
    for (const key of keys) {
      const def = (SETTINGS_REGISTRY as Record<string, { schema: ZodType } | undefined>)[key];
      const r = def
        ? def.schema.safeParse(drafts[key])
        : { success: true as const, data: drafts[key] };
      if (!r.success) bad[key] = t('detail.paramInvalid');
      else items.push({ key, value: r.data, version: versions.get(key) });
    }
    setInvalid(bad);
    if (Object.keys(bad).length) return;
    save.mutate(items, {
      onSuccess: () => toast.success(t('detail.paramsSaved')),
      onError: (err) => toast.error(errorMessage(err)),
    });
  };

  return (
    <form
      className="automation-params"
      onSubmit={onSubmit}
      aria-label={t('detail.params')}
      noValidate
    >
      {keys.map((key) => (
        <div key={key} className="automation-params__set" data-key={key}>
          {invalid[key] && (
            <p className="automation-error" role="alert">
              {invalid[key]}
            </p>
          )}
          <ValueEditor
            name={key}
            value={drafts[key]}
            disabled={!canManage || save.isPending}
            onChange={(path, v) => setDrafts((d) => ({ ...d, [key]: setAt(d[key], path, v) }))}
            path={[]}
          />
        </div>
      ))}
      {canManage && (
        <div className="automation-actions">
          <Button type="submit" variant="primary" loading={save.isPending}>
            {t('detail.saveParams')}
          </Button>
        </div>
      )}
    </form>
  );
}

function ValueEditor({
  name,
  value,
  path,
  disabled,
  onChange,
}: {
  name: string;
  value: Json;
  path: Path;
  disabled: boolean;
  onChange: (path: Path, v: Json) => void;
}): ReactNode {
  const { t } = useTranslation('automation');
  const label = path.length === 0 ? t('detail.params') : t(`param.${name}`, { defaultValue: name });
  if (isPlainObject(value)) {
    const body = Object.entries(value).map(([k, v]) => (
      <ValueEditor
        key={k}
        name={k}
        value={v}
        path={[...path, k]}
        disabled={disabled}
        onChange={onChange}
      />
    ));
    return path.length === 0 ? (
      <div className="automation-params__grid">{body}</div>
    ) : (
      <fieldset className="automation-params__group">
        <legend>{label}</legend>
        <div className="automation-params__grid">{body}</div>
      </fieldset>
    );
  }
  if (typeof value === 'boolean') {
    return (
      <Checkbox
        appearance="switch"
        label={label}
        checked={value}
        disabled={disabled}
        onChange={(e) => onChange(path, e.target.checked)}
      />
    );
  }
  if (typeof value === 'number') {
    return (
      <Field label={label}>
        <Input
          type="number"
          value={String(value)}
          disabled={disabled}
          onChange={(e) => onChange(path, e.target.value === '' ? 0 : Number(e.target.value))}
        />
      </Field>
    );
  }
  if (Array.isArray(value) && value.every((x) => typeof x === 'string')) {
    return (
      <Field label={label}>
        <Textarea
          rows={Math.min(8, Math.max(2, value.length))}
          value={value.join('\n')}
          disabled={disabled}
          onChange={(e) =>
            onChange(
              path,
              e.target.value
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean),
            )
          }
        />
      </Field>
    );
  }
  if (typeof value === 'string' || value === null) {
    const s = value ?? '';
    const long = s.length > 60;
    return (
      <Field label={label}>
        {long ? (
          <Textarea
            rows={3}
            value={s}
            disabled={disabled}
            onChange={(e) => onChange(path, e.target.value)}
          />
        ) : (
          <Input value={s} disabled={disabled} onChange={(e) => onChange(path, e.target.value)} />
        )}
      </Field>
    );
  }
  return (
    <Field label={label}>
      <Textarea
        rows={3}
        defaultValue={JSON.stringify(value)}
        disabled={disabled}
        onChange={(e) => {
          try {
            onChange(path, JSON.parse(e.target.value) as Json);
          } catch {
            /* tugallanmagan JSON — saqlashda sxema tekshiradi */
          }
        }}
      />
    </Field>
  );
}
