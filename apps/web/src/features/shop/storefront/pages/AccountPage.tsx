import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, Field, Input, Spinner, Textarea } from '@/ui';
import { fetchBalance, patchMe, requestPhoneOtp, verifyPhoneOtp } from '../api';
import { SignInPrompt } from '../components/SignInPrompt';
import { useShop } from '../context';
import { absMoney, isNegative, usd, uzs } from '../format';
import { shopfrontKeys } from '../keys';
import { showNotice } from '../notice';
import { Link } from '../router';
import { useShopRouter } from '../routing';
import { deviceId, useErrorText, useShopLogout } from '../session';
import { useShopLocale } from '../useShopLocale';

/** Kabinet (8.3.6): ism, manzil, telefon almashtirish; optomga qoldiq va akt sverka. */
export default function AccountPage() {
  const { t } = useTranslation('shopfront');
  const { session } = useShop();
  const { navigate } = useShopRouter();
  const logout = useShopLogout();
  if (!session.signedIn) return <SignInPrompt next="account" />;
  if (!session.me) return <Spinner label={t('loading')} />;
  return (
    <div className="sf-stack sf-narrow">
      {session.wholesale && <BalanceBlock />}
      <ProfileForm key={session.me.id} />
      {!session.wholesale && <PhoneChange />}
      <Link to="orders">{t('nav.orders')}</Link>
      <Button
        variant="ghost"
        onClick={() => {
          void logout().finally(() => navigate('', { replace: true }));
        }}
      >
        {t('auth.signOut')}
      </Button>
    </div>
  );
}

function BalanceBlock() {
  const { t } = useTranslation('shopfront');
  const locale = useShopLocale();
  const errorText = useErrorText();
  const q = useQuery({
    queryKey: shopfrontKeys.balance,
    queryFn: ({ signal }) => fetchBalance(signal),
  });
  if (q.isPending) return <Spinner label={t('loading')} />;
  if (q.isError)
    return <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} />;
  const debt = isNegative(q.data.balanceUzs);
  return (
    <section className="sf-panel" aria-labelledby="sf-balance">
      <h2 id="sf-balance">{t('balance.title')}</h2>
      <p className="sf-balance" data-debt={debt || undefined}>
        {debt ? t('balance.debt') : t('balance.credit')}:{' '}
        <strong>
          {uzs(absMoney(q.data.balanceUzs), locale)}
          {q.data.balanceUsd ? ` / ${usd(absMoney(q.data.balanceUsd), locale)}` : ''}
        </strong>
      </p>
      <Link to="reconciliation">{t('reconciliation.title')}</Link>
    </section>
  );
}

function ProfileForm() {
  const { t } = useTranslation('shopfront');
  const qc = useQueryClient();
  const { session } = useShop();
  const errorText = useErrorText();
  const me = session.me!;
  const [name, setName] = useState(me.name ?? '');
  const [address, setAddress] = useState(me.address ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const next = await patchMe({
        ...(name.trim() ? { name: name.trim() } : {}),
        address: address.trim() || null,
      });
      qc.setQueryData(shopfrontKeys.me, next);
      showNotice(t('saved'));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="sf-panel sf-form" onSubmit={(e) => void submit(e)} noValidate>
      <Field label={t('auth.name')}>
        <Input value={name} maxLength={150} onChange={(e) => setName(e.target.value)} />
      </Field>
      {me.phone && (
        <p>
          {t('auth.phone')}: <span className="sf-strong">{me.phone}</span>
        </p>
      )}
      <Field label={t('checkout.address')}>
        <Textarea
          rows={2}
          maxLength={300}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </Field>
      {error && (
        <p className="sf-error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="primary" loading={busy}>
        {t('save')}
      </Button>
    </form>
  );
}

function PhoneChange() {
  const { t } = useTranslation('shopfront');
  const qc = useQueryClient();
  const errorText = useErrorText();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('+998 ');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open)
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t('account.changePhone')}
      </Button>
    );

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (!sent) {
        await requestPhoneOtp(phone.trim(), deviceId());
        setSent(true);
        return;
      }
      const me = await verifyPhoneOtp(phone.trim(), code.trim());
      qc.setQueryData(shopfrontKeys.me, me);
      showNotice(t('saved'));
      setOpen(false);
      setSent(false);
      setCode('');
    });
  };

  return (
    <form className="sf-panel sf-form" onSubmit={submit} noValidate>
      <Field label={t('account.newPhone')} required>
        <Input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={30}
          value={phone}
          disabled={sent}
          onChange={(e) => setPhone(e.target.value)}
        />
      </Field>
      {sent && (
        <Field label={t('auth.code')} required>
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
      )}
      {error && (
        <p className="sf-error" role="alert">
          {error}
        </p>
      )}
      <div className="sf-row">
        <Button type="submit" variant="primary" loading={busy} disabled={sent && code.length !== 4}>
          {sent ? t('account.confirm') : t('auth.sendCode')}
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setSent(false);
            setError(null);
          }}
        >
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
