import { zodResolver } from '@hookform/resolvers/zod';
import { loginBody, normalizeLogin } from '@azauto/shared';
import { type ReactNode, useState } from 'react';
import { type FieldError, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { useLocale, useTheme } from '@/app/preferences';
import { i18n } from '@/i18n';
import { Banner, Button, Field, Input } from '@/ui';
import { useLoginMutation } from '../api';
import { BrandMark } from '../BrandMark';
import { Icon } from '../icons';
import { PasswordInput } from '../PasswordInput';
import { useBrand } from '../useBrand';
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

/**
 * Server xatosi matni. `AUTH_NO_CRM_ACCESS` — CRMga kira olmaydigan rol (usta, kuryer): backend bu
 * kodni hali qaytarmaydi (hozir `AUTH_INVALID_CREDENTIALS`), qo'shilganda matn tayyor (D-05).
 */
function loginErrorText(e: unknown): string {
  if (isApiError(e) && e.code === 'AUTH_NO_CRM_ACCESS') return i18n.t('auth:login.noCrmAccess');
  return errorMessage(e);
}

export default function LoginPage(): ReactNode {
  const { t } = useTranslation(['account', 'auth', 'common', 'errors', 'shell']);
  const { locale, setLocale } = useLocale();
  const { theme, toggle: toggleTheme } = useTheme();
  const brand = useBrand();
  const [params] = useSearchParams();
  const reason = parseReason(params.get('reason'));
  const navigate = useNavigate();
  const mutation = useLoginMutation();
  const countdown = useCountdown();
  // Xato OBYEKTI saqlanadi (matn emas): matn har chizishda koddan tarjima qilinadi — til
  // almashtirilsa banner ham yangi tilga o'tadi (D-07).
  const [formError, setFormError] = useState<unknown>(null);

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
        if (mapFieldErrors(e, setError)) return;
        // F.4.8: `429` — daqiqa `Retry-After` dan (matnda), tugmada teskari sanoq.
        if (isApiError(e) && e.code === 'AUTH_TOO_MANY_ATTEMPTS' && e.retryAfter) {
          countdown.start(e.retryAfter);
        }
        setFormError(e);
      }
    },
    // Mijoz validatsiyasi yiqilsa — oldingi server xatosi banneri olinadi (ikki xabar birga turmasin).
    () => setFormError(null),
  );

  // Sanoq tugagach blok xabari ham olinadi (tugma ochiladi).
  const shownError =
    formError && (blocked || !isBlockMessage(formError)) ? loginErrorText(formError) : null;

  return (
    <div className="login-page">
      {/* Brend paneli (maket): faqat bezak; kompaniya nomi/logotipi sozlamadan, kodda yo'q. */}
      <aside className="login-page__brand">
        <svg
          className="login-page__pattern"
          aria-hidden="true"
          focusable="false"
          preserveAspectRatio="xMidYMid slice"
          viewBox="0 0 600 800"
        >
          <defs>
            <pattern id="login-hex" width="60" height="104" patternUnits="userSpaceOnUse">
              <path
                d="M30 0 L60 17.3 V52 L30 69.3 L0 52 V17.3 Z M30 69.3 V104 M0 52 L-30 69.3 M60 52 L90 69.3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="600" height="800" fill="url(#login-hex)" />
          <circle
            cx="520"
            cy="680"
            r="190"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray="3 11"
          />
          <circle cx="520" cy="680" r="130" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <BrandMark />
        <div className="login-page__pitch">
          <h2>{t('account:brand.slogan')}</h2>
          <p>{t('account:brand.description')}</p>
          <ul aria-label={t('account:brand.featuresLabel')}>
            <li>
              <Icon name="chat" />
              {t('account:brand.chats')}
            </li>
            <li>
              <Icon name="kanban" />
              {t('account:brand.pipeline')}
            </li>
            <li>
              <Icon name="users" />
              {t('account:brand.clients')}
            </li>
            <li>
              <Icon name="tasks" />
              {t('account:brand.tasks')}
            </li>
          </ul>
        </div>
        <div className="login-page__footer">{brand.name}</div>
      </aside>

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
          <div className="login-page__mobile-brand">
            <BrandMark />
          </div>
          <h1 id="login-title">{t('auth:login.title')}</h1>
          <p className="login-page__subtitle">{t('account:login.subtitle')}</p>
          {reason && (
            <div className="login-page__notice">
              <Banner tone="warning" role="alert">
                {t(`auth:reason.${reason}`)}
              </Banner>
            </div>
          )}
          <form className="login-page__form" noValidate onSubmit={(e) => void onSubmit(e)}>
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
          <p className="login-page__help">
            <Icon name="shield" size={14} />
            <span>{t('account:login.help')}</span>
          </p>
        </section>
      </div>
    </div>
  );
}

function isBlockMessage(e: unknown): boolean {
  return isApiError(e) && e.code === 'AUTH_TOO_MANY_ATTEMPTS';
}
