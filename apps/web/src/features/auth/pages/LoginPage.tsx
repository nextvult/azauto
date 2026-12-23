import { zodResolver } from '@hookform/resolvers/zod';
import { loginBody, normalizeLogin } from '@azauto/shared';
import { type ReactNode, useState } from 'react';
import { type FieldError, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { useLocale, useTheme } from '@/app/preferences';
import { Banner, Button, Field, Input } from '@/ui';
import { useLoginMutation } from '../api';
import { BrandMark } from '../BrandMark';
import { Icon } from '../icons';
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
const LOGIN_MAX = loginBody.shape.login.maxLength ?? 200;
const PASSWORD_MAX = loginBody.shape.password.maxLength ?? 1024;

export default function LoginPage(): ReactNode {
  const { t } = useTranslation(['account', 'auth', 'common', 'errors', 'shell']);
  const { locale, setLocale } = useLocale();
  const { theme, toggle: toggleTheme } = useTheme();
  const [params] = useSearchParams();
  const reason = parseReason(params.get('reason'));
  const navigate = useNavigate();
  const mutation = useLoginMutation();
  const countdown = useCountdown();
  // Xato OBYEKTI saqlanadi (matn emas): matn har chizishda koddan tarjima qilinadi — til
  // almashtirilsa banner ham yangi tilga o'tadi (D-07).
  const [formError, setFormError] = useState<unknown>(null);
  // Xato bo'lganda forma bir marta yengil chayqaladi: har xatoda 1 ↔ 2 almashadi (animatsiya qayta boshlanadi).
  const [shake, setShake] = useState<0 | 1 | 2>(0);
  const nudge = () => setShake((s) => (s === 1 ? 2 : 1));

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginForm),
    defaultValues: { login: '', password: '' },
  });

  const fieldError = (
    e: FieldError | undefined,
    requiredKey: 'loginRequired' | 'passwordRequired',
    max: number,
  ): string | undefined => {
    if (!e) return undefined;
    if (e.type === 'server') return e.message;
    if (e.type === 'too_big') return t('auth:login.tooLong', { max });
    // Bo'sh (min 1 / refine) — maketdagi «Loginni kiriting» / «Parolni kiriting»; qolgani (juda uzun) — umumiy matn.
    return e.type === 'too_small' || e.type === 'custom'
      ? t(`account:login.${requiredKey}`)
      : t('errors:VALIDATION_ERROR');
  };

  const blocked = countdown.remaining > 0;

  const onSubmit = handleSubmit(
    async (values) => {
      if (blocked) return;
      setFormError(null);
      try {
        await mutation.mutateAsync(values);
        // `/` — `HomeRedirect` rolga mos bosh sahifani tanlaydi (ruxsat/segment bo'yicha).
        void navigate('/', { replace: true });
      } catch (e) {
        if (mapFieldErrors(e, setError)) {
          nudge();
          return;
        }
        // F.4.8: `429` — daqiqa `Retry-After` dan (matnda), tugmada teskari sanoq.
        if (isApiError(e) && e.code === 'AUTH_TOO_MANY_ATTEMPTS' && e.retryAfter) {
          countdown.start(e.retryAfter);
        }
        setFormError(e);
        nudge();
      }
    },
    // Mijoz validatsiyasi yiqilsa — oldingi server xatosi banneri olinadi (ikki xabar birga turmasin).
    () => {
      setFormError(null);
      nudge();
    },
  );

  // Sanoq tugagach blok xabari ham olinadi (tugma ochiladi).
  const shownError =
    formError && (blocked || !isBlockMessage(formError)) ? errorMessage(formError) : null;

  return (
    <div className="login-page">
      <div className="login-page__side">
        <div className="login-page__toolbar">
          <div className="login-lang" role="group" aria-label={t('shell:userMenu.language')}>
            {(['uz', 'ru'] as const).map((l) => (
              <button
                key={l}
                type="button"
                lang={l}
                aria-pressed={locale === l}
                onClick={() => void setLocale(l)}
              >
                {t(`shell:languages.${l}`)}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="login-theme"
            role="switch"
            aria-checked={theme === 'dark'}
            aria-label={t('shell:userMenu.dark')}
            onClick={toggleTheme}
          >
            <Icon name="moon" size={18} />
          </button>
        </div>

        <section className="login-page__box" aria-labelledby="login-title">
          <BrandMark />
          <h1 id="login-title">{t('auth:login.title')}</h1>
          {reason && (
            <div className="login-page__notice">
              <Banner tone="warning" role="alert">
                {t(`auth:reason.${reason}`)}
              </Banner>
            </div>
          )}
          <form
            className="login-page__form"
            data-shake={shake || undefined}
            noValidate
            onSubmit={(e) => void onSubmit(e)}
          >
            {shownError && (
              <Banner tone="danger" role="alert">
                {shownError}
              </Banner>
            )}
            <Field
              label={t('account:login.loginLabel')}
              error={fieldError(errors.login, 'loginRequired', LOGIN_MAX)}
              required
            >
              <Input
                {...register('login')}
                autoComplete="username"
                placeholder={t('account:login.loginPlaceholder')}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
              />
            </Field>
            <Field
              label={t('account:login.passwordLabel')}
              error={fieldError(errors.password, 'passwordRequired', PASSWORD_MAX)}
              required
            >
              {(control) => (
                <PasswordInput
                  {...control}
                  {...register('password')}
                  autoComplete="current-password"
                  placeholder={t('account:login.passwordPlaceholder')}
                />
              )}
            </Field>
            <Button
              type="submit"
              variant="primary"
              className="login-page__submit"
              loading={mutation.isPending}
              disabled={blocked}
              aria-label={
                blocked
                  ? t('account:login.retryInLabel', { time: formatCountdown(countdown.remaining) })
                  : undefined
              }
            >
              {blocked
                ? t('account:login.retryIn', { time: formatCountdown(countdown.remaining) })
                : t('account:login.submit')}
            </Button>
          </form>
        </section>
      </div>
    </div>
  );
}

function isBlockMessage(e: unknown): boolean {
  return isApiError(e) && e.code === 'AUTH_TOO_MANY_ATTEMPTS';
}
