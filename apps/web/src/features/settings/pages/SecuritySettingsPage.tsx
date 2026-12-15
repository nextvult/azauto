import { useTranslation } from 'react-i18next';
import { Field, Input } from '@/ui';
import { SettingsForm } from '../components/SettingsForm';
import { errorAt, objectCodec, scalarCodec, type SettingCodec } from '../form';
import type { SettingsFormApi } from '../useSettingsForm';

// F.8.1 `/settings/security`: kirish urinishlari limiti va sessiya muddati (0.7.3).
// TZ bu sahifaga faqat `GET/PATCH` beradi (standartga qaytarish — faqat Kompaniya sahifasida).
const SECURITY_CODECS: readonly SettingCodec[] = [
  objectCodec('security.loginRateLimit'),
  scalarCodec('security.sessionDays'),
];

function SecurityFields({ api }: { api: SettingsFormApi }) {
  const { t } = useTranslation('settings');
  const { register, formState } = api.form;
  const errors = formState.errors;
  const num = { valueAsNumber: true } as const;

  return (
    <>
      <section aria-labelledby="settings-security-login">
        <h2 id="settings-security-login">{t('security.loginTitle')}</h2>
        <Field
          label={t('security.maxAttempts')}
          hint={t('security.maxAttemptsHint')}
          error={errorAt(errors, 'security.loginRateLimit.maxAttempts')}
        >
          <Input
            {...register('security.loginRateLimit.maxAttempts', num)}
            type="number"
            inputMode="numeric"
          />
        </Field>
        <Field
          label={t('security.windowMinutes')}
          hint={t('security.windowMinutesHint')}
          error={errorAt(errors, 'security.loginRateLimit.windowMinutes')}
        >
          <Input
            {...register('security.loginRateLimit.windowMinutes', num)}
            type="number"
            inputMode="numeric"
          />
        </Field>
      </section>

      <section aria-labelledby="settings-security-session">
        <h2 id="settings-security-session">{t('security.sessionTitle')}</h2>
        <Field
          label={t('security.sessionDays')}
          hint={t('security.sessionDaysHint')}
          error={errorAt(errors, 'security.sessionDays')}
        >
          <Input {...register('security.sessionDays', num)} type="number" inputMode="numeric" />
        </Field>
      </section>
    </>
  );
}

export default function SecuritySettingsPage() {
  return (
    <SettingsForm codecs={SECURITY_CODECS}>{(api) => <SecurityFields api={api} />}</SettingsForm>
  );
}
