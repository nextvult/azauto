import { zodResolver } from '@hookform/resolvers/zod';
import { loginBody, normalizeLogin } from '@azauto/shared';
import { type ReactNode, useState } from 'react';
import { type FieldError, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { HOME_PATH } from '@/app/router';
import { Banner, Button, Field, Input } from '@/ui';
import { useLoginMutation } from '../api';
import { PasswordInput } from '../PasswordInput';
import { formatCountdown, useCountdown } from '../useCountdown';
import '../auth.css';

/**
 * Kirish sahifasi (manba 1.1, F.4.8). Normallashtirish va `deviceType` `login()` (`@/auth/session`)
 * ichida — forma faqat bo'sh emasligini tekshiradi. Muvaffaqiyatda HAR DOIM bosh sahifa
 * (oxirgi ochiq sahifa emas, manba 1.1).
 */

const REASONS = ['replaced', 'revoked'] as const;
type Reason = (typeof REASONS)[number];

function parseReason(v: string | null): Reason | null {
  return REASONS.find((r) => r === v) ?? null;
}

// Shared `loginBody` maydonlari; login faqat bo'shliqdan iborat bo'lsa ham «majburiy» (normallashgach bo'sh).
const loginForm = z.object({
  login: loginBody.shape.login.refine((v) => normalizeLogin(v).length > 0),
  password: loginBody.shape.password,
});
type LoginForm = z.infer<typeof loginForm>;

export default function LoginPage(): ReactNode {
  const { t } = useTranslation(['account', 'auth', 'common', 'errors']);
  const [params] = useSearchParams();
  const reason = parseReason(params.get('reason'));
  const navigate = useNavigate();
  const mutation = useLoginMutation();
  const countdown = useCountdown();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginForm),
    defaultValues: { login: '', password: '' },
  });

  const fieldError = (e: FieldError | undefined): string | undefined => {
    if (!e) return undefined;
    if (e.type === 'server') return e.message;
    // Bo'sh (min 1 / refine) — «Majburiy maydon»; qolgani (juda uzun) — umumiy matn.
    return e.type === 'too_small' || e.type === 'custom'
      ? t('common:required')
      : t('errors:VALIDATION_ERROR');
  };

  const blocked = countdown.remaining > 0;

  const onSubmit = handleSubmit(async (values) => {
    if (blocked) return;
    setFormError(null);
    try {
      await mutation.mutateAsync(values);
      void navigate(HOME_PATH, { replace: true });
    } catch (e) {
      if (mapFieldErrors(e, setError)) return;
      // F.4.8: `429` — daqiqa `Retry-After` dan (matnda), tugmada teskari sanoq.
      if (isApiError(e) && e.code === 'AUTH_TOO_MANY_ATTEMPTS' && e.retryAfter) {
        countdown.start(e.retryAfter);
      }
      setFormError(errorMessage(e));
    }
  });

  // Sanoq tugagach blok xabari ham olinadi (tugma ochiladi).
  const shownError = formError && (blocked || !isBlockMessage(mutation.error)) ? formError : null;

  return (
    <div className="login-page">
      {/* Brend bloki — faqat bezak (F.4.8), dizayner almashtiradi. */}
      <aside className="login-page__brand">
        <p>{t('account:brand.slogan')}</p>
        <ul aria-label={t('account:brand.featuresLabel')}>
          <li>{t('account:brand.chats')}</li>
          <li>{t('account:brand.pipeline')}</li>
          <li>{t('account:brand.clients')}</li>
          <li>{t('account:brand.tasks')}</li>
        </ul>
      </aside>

      <section aria-labelledby="login-title">
        <h1 id="login-title">{t('auth:login.title')}</h1>
        {reason && (
          <Banner tone="warning" role="alert">
            {t(`auth:reason.${reason}`)}
          </Banner>
        )}
        <form className="login-page__form" noValidate onSubmit={(e) => void onSubmit(e)}>
          {shownError && (
            <Banner tone="danger" role="alert">
              {shownError}
            </Banner>
          )}
          <Field label={t('account:login.loginLabel')} error={fieldError(errors.login)} required>
            <Input
              {...register('login')}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
            />
          </Field>
          <Field
            label={t('account:login.passwordLabel')}
            error={fieldError(errors.password)}
            required
          >
            {(control) => (
              <PasswordInput
                {...control}
                {...register('password')}
                autoComplete="current-password"
              />
            )}
          </Field>
          <Button type="submit" variant="primary" loading={mutation.isPending} disabled={blocked}>
            {blocked
              ? t('account:login.retryIn', { time: formatCountdown(countdown.remaining) })
              : t('account:login.submit')}
          </Button>
        </form>
      </section>
    </div>
  );
}

function isBlockMessage(e: unknown): boolean {
  return isApiError(e) && e.code === 'AUTH_TOO_MANY_ATTEMPTS';
}
