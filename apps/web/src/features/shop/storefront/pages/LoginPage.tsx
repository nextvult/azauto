import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@/api/errors';
import { Button, Field, Input } from '@/ui';
import { requestOtp, verifyOtp, wholesaleLogin } from '../api';
import { mergeGuestCartAfterLogin } from '../cart';
import { shopfrontKeys } from '../keys';
import { showNotice } from '../notice';
import { useShopRouter } from '../routing';
import { deviceId, useErrorText } from '../session';

type Mode = 'retail' | 'wholesale';
const PHONE_PREFIX = '+998 ';
/** `next` faqat do'kon ichidagi nisbiy yo'l (ochiq yo'naltirishga qarshi). */
const safeNext = (v: string | null) =>
  v && /^[a-z0-9/?=&%-]*$/i.test(v) && !v.startsWith('/') ? v : 'account';

/** Kirish (8.3.2): dona — telefon + SMS kod (yangi hisobga ism), optom — login + parol. */
export default function LoginPage() {
  const { t } = useTranslation('shopfront');
  const qc = useQueryClient();
  const { location, navigate } = useShopRouter();
  const errorText = useErrorText();
  const [mode, setMode] = useState<Mode>('retail');
  const [phone, setPhone] = useState(PHONE_PREFIX);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [needName, setNeedName] = useState(false);
  const [name, setName] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const done = async () => {
    try {
      const merged = await mergeGuestCartAfterLogin();
      if (merged) qc.setQueryData(shopfrontKeys.cart, merged);
    } catch (e) {
      showNotice(errorText(e), 'error');
    }
    await qc.invalidateQueries({ queryKey: shopfrontKeys.all });
    navigate(safeNext(location.search.get('next')), { replace: true });
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (isApiError(e) && e.code === 'SHOP_NAME_REQUIRED') {
        // Kod sarflanmaydi: ism yoziladi va o'sha kod bilan qayta yuboriladi.
        setNeedName(true);
      } else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = (e?: FormEvent) => {
    e?.preventDefault();
    void run(async () => {
      await requestOtp(phone.trim(), deviceId());
      setCodeSent(true);
      setCode('');
    });
  };

  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await verifyOtp({
        phone: phone.trim(),
        code: code.trim(),
        deviceId: deviceId(),
        ...(needName && name.trim() ? { name: name.trim() } : {}),
      });
      await done();
    });
  };

  const submitWholesale = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await wholesaleLogin({ login: login.trim(), password });
      await done();
    });
  };

  return (
    <div className="sf-panel sf-narrow">
      <div className="sf-tabs" role="tablist" aria-label={t('auth.signIn')}>
        {(['retail', 'wholesale'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            className="sf-tab"
            onClick={() => {
              setMode(m);
              setError(null);
            }}
          >
            {t(`auth.${m}`)}
          </button>
        ))}
      </div>

      {mode === 'retail' ? (
        !codeSent ? (
          <form className="sf-form" onSubmit={sendCode} noValidate>
            <Field label={t('auth.phone')} required>
              <Input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                maxLength={30}
                onChange={(e) => setPhone(e.target.value)}
              />
            </Field>
            {error && (
              <p className="sf-error" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" variant="primary" loading={busy}>
              {t('auth.sendCode')}
            </Button>
          </form>
        ) : (
          <form className="sf-form" onSubmit={verify} noValidate>
            <p className="sf-muted">{phone.trim()}</p>
            <Field label={t('auth.code')} required>
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            {needName && (
              <Field
                label={t('auth.name')}
                required
                error={name.trim() ? undefined : t('errors.SHOP_NAME_REQUIRED')}
              >
                <Input
                  autoComplete="name"
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
            )}
            {error && (
              <p className="sf-error" role="alert">
                {error}
              </p>
            )}
            <Button
              type="submit"
              variant="primary"
              loading={busy}
              disabled={code.length !== 4 || (needName && !name.trim())}
            >
              {t('auth.signIn')}
            </Button>
            <div className="sf-row">
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => sendCode()}>
                {t('auth.resend')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setCodeSent(false);
                  setNeedName(false);
                  setError(null);
                }}
              >
                {t('auth.changePhone')}
              </Button>
            </div>
          </form>
        )
      ) : (
        <form className="sf-form" onSubmit={submitWholesale} noValidate>
          <Field label={t('auth.login')} required>
            <Input
              autoComplete="username"
              maxLength={64}
              value={login}
              onChange={(e) => setLogin(e.target.value)}
            />
          </Field>
          <Field label={t('auth.password')} required>
            <Input
              type="password"
              autoComplete="current-password"
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {error && (
            <p className="sf-error" role="alert">
              {error}
            </p>
          )}
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            disabled={!login.trim() || !password}
          >
            {t('auth.signIn')}
          </Button>
        </form>
      )}
    </div>
  );
}
