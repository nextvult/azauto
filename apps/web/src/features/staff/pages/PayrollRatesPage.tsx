import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import { Button, ErrorState, Field, Input, Section, Select, SkeletonList, toast } from '@/ui';
import type { SettingsItems } from '../api';
import { staffErrorMessage } from '../errors';
import { useStaffFormat } from '../format';
import { Ico } from '../icons';
import { useBrands, usePatchSettings, useRate, useSetRate, useStaffSettings } from '../queries';
import { TwoStepButton } from '../components/parts';
import '../staff.css';

type ResponsePenalty = {
  amountUsd: string;
  thresholdMinutes: number;
  cutoffBeforeEndMinutes: number;
};
type TaskPenalty = { perDayUsd: string; maxPerTaskUsd: string };
type BrandRate = { brandId: string; percent: string };

const USD_RE = /^\d{1,10}(\.\d{1,2})?$/;
const PERCENT_RE = /^\d{1,3}(\.\d)?$/;
const norm = (v: string) => v.trim().replace(',', '.');

function valueOf<T>(items: SettingsItems, key: string, fallback: T): { value: T; version: number } {
  const it = items.find((i) => i.key === key);
  return { value: (it?.value as T | undefined) ?? fallback, version: it?.version ?? 0 };
}

/**
 * Sozlamalar → «Oylik stavkalari» (manba 05 § 5.5, tz/07 5.21): foydadan ulush foizi, dollar kursi
 * (`fx.setRate(MANUAL)`, 5.12.2), brend bo'yicha sotuvdan ulush (brend ID bo'yicha, 5.12.4) va
 * hisobda ishlatiladigan uchta jarima stavkasi (5.13.3). Oklad — har xodimga «Jadval va stavkalar»da.
 */
export default function PayrollRatesPage() {
  const { t } = useTranslation('payroll');
  const settings = useStaffSettings();
  if (settings.isPending) return <SkeletonList rows={6} label={t('loading')} />;
  if (settings.isError) return <ErrorState onRetry={() => void settings.refetch()} />;
  return (
    <div className="st-stack st-rates">
      <RateSection />
      <RatesForm key={settings.dataUpdatedAt} items={settings.data.items} />
    </div>
  );
}

function RateSection() {
  const { t } = useTranslation('payroll');
  const f = useStaffFormat();
  const canSet = usePermission('payroll.manage');
  const rate = useRate();
  const setRate = useSetRate();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  return (
    <Section icon={<Ico name="pul" />} title={t('rates.rate')}>
      {rate.data && (
        <p>
          <b>{f.num(rate.data.rate)}</b>{' '}
          <span className="st-muted">
            {t(`rateSource.${rate.data.source}`, { defaultValue: rate.data.source })}
          </span>
        </p>
      )}
      {canSet && (
        <form
          className="st-zone__add"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const v = norm(value);
            if (!/^\d{1,10}(\.\d{1,4})?$/.test(v) || Number(v) <= 0)
              return setError(t('form.amountInvalid'));
            setRate.mutate(v, {
              onSuccess: () => {
                setValue('');
                toast.success(t('form.saved'));
              },
              onError: (err) => setError(staffErrorMessage(err)),
            });
          }}
        >
          <Field label={t('rates.rateInput')} error={error}>
            <Input
              inputMode="decimal"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError(undefined);
              }}
            />
          </Field>
          <Button type="submit" disabled={setRate.isPending}>
            {t('form.save')}
          </Button>
        </form>
      )}
    </Section>
  );
}

function RatesForm({ items }: { items: SettingsItems }) {
  const { t } = useTranslation('payroll');
  const brands = useBrands();
  const patch = usePatchSettings();
  const profit = valueOf(items, 'payroll.profitSharePercent', '10');
  const brandRates = valueOf<BrandRate[]>(items, 'payroll.brandRates', []);
  const resp = valueOf<ResponsePenalty>(items, 'payroll.responsePenalty', {
    amountUsd: '0.50',
    thresholdMinutes: 15,
    cutoffBeforeEndMinutes: 15,
  });
  const task = valueOf<TaskPenalty>(items, 'payroll.taskPenalty', {
    perDayUsd: '0.25',
    maxPerTaskUsd: '1.00',
  });

  const [percent, setPercent] = useState(profit.value);
  const [rows, setRows] = useState<BrandRate[]>(brandRates.value);
  const [respUsd, setRespUsd] = useState(resp.value.amountUsd);
  const [perDay, setPerDay] = useState(task.value.perDayUsd);
  const [maxTask, setMaxTask] = useState(task.value.maxPerTaskUsd);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const brandOptions = (brands.data?.items ?? []).map((b) => ({ value: b.id, label: b.name }));
  const unused = brandOptions.filter((b) => !rows.some((r) => r.brandId === b.value));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const pct = norm(percent);
    if (!PERCENT_RE.test(pct) || Number(pct) > 100) next.percent = t('rates.percentInvalid');
    rows.forEach((r, i) => {
      const p = norm(r.percent);
      if (!PERCENT_RE.test(p) || Number(p) > 100) next[`brand${i}`] = t('rates.percentInvalid');
    });
    for (const [k, v] of Object.entries({ respUsd, perDay, maxTask }))
      if (!USD_RE.test(norm(v))) next[k] = t('form.moneyInvalid');
    setErrors(next);
    if (Object.keys(next).length) return;
    patch.mutate(
      [
        {
          key: 'payroll.profitSharePercent',
          scope: 'GLOBAL',
          value: pct,
          version: profit.version,
        },
        {
          key: 'payroll.brandRates',
          scope: 'GLOBAL',
          value: rows.map((r) => ({ brandId: r.brandId, percent: norm(r.percent) })),
          version: brandRates.version,
        },
        {
          key: 'payroll.responsePenalty',
          scope: 'GLOBAL',
          value: { ...resp.value, amountUsd: norm(respUsd) },
          version: resp.version,
        },
        {
          key: 'payroll.taskPenalty',
          scope: 'GLOBAL',
          value: { perDayUsd: norm(perDay), maxPerTaskUsd: norm(maxTask) },
          version: task.version,
        },
      ],
      { onSuccess: () => toast.success(t('form.saved')) },
    );
  };

  return (
    <form className="st-stack" onSubmit={submit} noValidate>
      <Section icon={<Ico name="foiz" />} title={t('rates.profitTitle')}>
        <Field label={t('rates.profitPercent')} error={errors.percent}>
          <Input inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} />
        </Field>
      </Section>

      <Section icon={<Ico name="foiz" />} title={t('rates.brands')}>
        {rows.length ? (
          <ul className="st-rates__brands">
            {rows.map((r, i) => (
              <li key={r.brandId}>
                <span className="st-rates__brand">
                  {brandOptions.find((b) => b.value === r.brandId)?.label ?? '—'}
                </span>
                <Field label={t('rates.percent')} error={errors[`brand${i}`]}>
                  <Input
                    inputMode="decimal"
                    value={r.percent}
                    onChange={(e) =>
                      setRows((v) =>
                        v.map((x, j) => (j === i ? { ...x, percent: e.target.value } : x)),
                      )
                    }
                  />
                </Field>
                <TwoStepButton
                  size="sm"
                  variant="ghost"
                  aria-label={t('rates.removeBrand')}
                  label="✕"
                  confirmLabel={t('rates.confirmRemove')}
                  onConfirm={() => setRows((v) => v.filter((_, j) => j !== i))}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="st-muted">{t('rates.noBrands')}</p>
        )}
        {!!unused.length && (
          <Select
            aria-label={t('rates.addBrand')}
            placeholder={t('rates.addBrand')}
            value=""
            options={unused}
            onChange={(e) =>
              e.target.value && setRows((v) => [...v, { brandId: e.target.value, percent: '0' }])
            }
          />
        )}
      </Section>

      <Section icon={<Ico name="ogohlantirish" />} title={t('rates.penalties')}>
        <div className="st-form st-form--grid">
          <Field
            label={t('rates.responsePenalty', { n: resp.value.thresholdMinutes })}
            error={errors.respUsd}
          >
            <Input
              inputMode="decimal"
              value={respUsd}
              onChange={(e) => setRespUsd(e.target.value)}
            />
          </Field>
          <Field label={t('rates.taskPerDay')} error={errors.perDay}>
            <Input inputMode="decimal" value={perDay} onChange={(e) => setPerDay(e.target.value)} />
          </Field>
          <Field label={t('rates.taskMax')} error={errors.maxTask}>
            <Input
              inputMode="decimal"
              value={maxTask}
              onChange={(e) => setMaxTask(e.target.value)}
            />
          </Field>
        </div>
      </Section>
      <div className="st-form__actions">
        <Button variant="primary" type="submit" disabled={patch.isPending}>
          {t('form.save')}
        </Button>
      </div>
    </form>
  );
}
