import { LOCALES, SEGMENTS } from '@azauto/shared';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Checkbox, Field, Input, Select } from '@/ui';
import { ResetToDefault, SettingsForm } from '../components/SettingsForm';
import {
  errorAt,
  nullableTextCodec,
  objectCodec,
  scalarCodec,
  segmentSetCodec,
  type SettingCodec,
} from '../form';
import type { SettingsFormApi } from '../useSettingsForm';

// F.8.1 `/settings/company`: nom, logotip, vaqt zonasi, ish vaqti, segmentlar, til, valyuta (0.7.3).
const COMPANY_CODECS: readonly SettingCodec[] = [
  scalarCodec('company.name'),
  nullableTextCodec('company.logoUrl'),
  scalarCodec('company.timezone'),
  objectCodec('company.workHours'),
  segmentSetCodec('company.segments'),
  scalarCodec('company.defaultLocale'),
  objectCodec('company.currency'),
];

/** IANA zonalari brauzerdan (ro'yxat kodga yozilmaydi); joriy qiymat ro'yxatda bo'lmasa qo'shiladi. */
function timeZones(current: unknown): string[] {
  const list =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return typeof current === 'string' && current && !list.includes(current)
    ? [current, ...list]
    : list;
}

function CompanyFields({ api }: { api: SettingsFormApi }) {
  const { t } = useTranslation('settings');
  const { register, formState, getValues } = api.form;
  const errors = formState.errors;
  const zones = useMemo(
    () => timeZones(getValues('company.timezone')).map((z) => ({ value: z, label: z })),
    [getValues],
  );
  const logoUrl: unknown = api.form.watch('company.logoUrl');

  return (
    <>
      <section aria-labelledby="settings-company-main">
        <h2 id="settings-company-main">{t('company.mainTitle')}</h2>
        <Field label={t('company.name')} error={errorAt(errors, 'company.name')} required>
          <Input {...register('company.name')} autoComplete="organization" />
        </Field>
        <ResetToDefault api={api} settingKey="company.name" name={t('company.name')} />

        <Field
          label={t('company.logoUrl')}
          hint={t('company.logoUrlHint')}
          error={errorAt(errors, 'company.logoUrl')}
        >
          <Input {...register('company.logoUrl')} type="url" inputMode="url" />
        </Field>
        {typeof logoUrl === 'string' && /^https?:\/\//.test(logoUrl) && (
          <img src={logoUrl} alt={t('company.logoPreview')} className="settings-logo" />
        )}
        <ResetToDefault api={api} settingKey="company.logoUrl" name={t('company.logoUrl')} />
      </section>

      <section aria-labelledby="settings-company-time">
        <h2 id="settings-company-time">{t('company.timeTitle')}</h2>
        <Field label={t('company.timezone')} error={errorAt(errors, 'company.timezone')}>
          <Select {...register('company.timezone')} options={zones} />
        </Field>
        <ResetToDefault api={api} settingKey="company.timezone" name={t('company.timezone')} />

        <Field label={t('company.workStart')} error={errorAt(errors, 'company.workHours.start')}>
          <Input {...register('company.workHours.start')} type="time" />
        </Field>
        <Field label={t('company.workEnd')} error={errorAt(errors, 'company.workHours.end')}>
          <Input {...register('company.workHours.end')} type="time" />
        </Field>
        {errorAt(errors, 'company.workHours.root') && (
          <p role="alert">{errorAt(errors, 'company.workHours.root')}</p>
        )}
        <ResetToDefault
          api={api}
          settingKey="company.workHours"
          name={t('company.workHoursName')}
        />
      </section>

      <section aria-labelledby="settings-company-segments">
        <h2 id="settings-company-segments">{t('company.segmentsTitle')}</h2>
        {SEGMENTS.map((s) => (
          <Checkbox key={s} {...register(`company.segments.${s}`)} label={t(`segments.${s}`)} />
        ))}
        <p className="settings-hint">{t('company.segmentsHint')}</p>
        {errorAt(errors, 'company.segments') && (
          <p role="alert">{errorAt(errors, 'company.segments')}</p>
        )}
        <ResetToDefault api={api} settingKey="company.segments" name={t('company.segmentsTitle')} />
      </section>

      <section aria-labelledby="settings-company-locale">
        <h2 id="settings-company-locale">{t('company.localeTitle')}</h2>
        <Field
          label={t('company.defaultLocale')}
          hint={t('company.defaultLocaleHint')}
          error={errorAt(errors, 'company.defaultLocale')}
        >
          <Select
            {...register('company.defaultLocale')}
            options={LOCALES.map((l) => ({ value: l, label: t(`locales.${l}`) }))}
          />
        </Field>
        <ResetToDefault
          api={api}
          settingKey="company.defaultLocale"
          name={t('company.defaultLocale')}
        />

        <Field label={t('company.currencyBase')} error={errorAt(errors, 'company.currency.base')}>
          <Input {...register('company.currency.base')} maxLength={3} autoCapitalize="characters" />
        </Field>
        <Field
          label={t('company.currencySecondary')}
          error={errorAt(errors, 'company.currency.secondary')}
        >
          <Input
            {...register('company.currency.secondary')}
            maxLength={3}
            autoCapitalize="characters"
          />
        </Field>
        <Field
          label={t('company.fallbackRate')}
          hint={t('company.fallbackRateHint')}
          error={errorAt(errors, 'company.currency.fallbackRate')}
        >
          <Input {...register('company.currency.fallbackRate')} inputMode="decimal" />
        </Field>
        {errorAt(errors, 'company.currency.root') && (
          <p role="alert">{errorAt(errors, 'company.currency.root')}</p>
        )}
        <ResetToDefault api={api} settingKey="company.currency" name={t('company.currencyName')} />
      </section>
    </>
  );
}

export default function CompanySettingsPage() {
  return (
    <SettingsForm codecs={COMPANY_CODECS}>{(api) => <CompanyFields api={api} />}</SettingsForm>
  );
}
