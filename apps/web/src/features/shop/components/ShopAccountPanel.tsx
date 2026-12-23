import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { usePermission } from '@/auth/usePermission';
import { formatDate } from '@/lib/format';
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  ErrorState,
  Field,
  Input,
  Section,
  SkeletonSection,
  toast,
} from '@/ui';
import { useShopAccount, useShopAccountMutations } from '../queries';
import '../shop.css';

/**
 * tz/10 8.3.1: optom mijozning do'kon hisobi (login va parol) — mijoz kartasida, faqat `WHOLESALE`,
 * `shop.manage` va do'kon yoqilgan bo'lsa. Parol faqat yaratishda majburiy; o'zgartirish ixtiyoriy.
 */
export function ShopAccountPanel({
  clientId,
  segment,
}: {
  clientId: string;
  segment: 'RETAIL' | 'WHOLESALE';
}) {
  const allowed = usePermission('shop.manage');
  const settings = usePublicSettingsQuery();
  if (!allowed || segment !== 'WHOLESALE' || settings.data?.['shop.enabled'] !== true) return null;
  return <Panel clientId={clientId} />;
}

function Panel({ clientId }: { clientId: string }) {
  const { t } = useTranslation('shop');
  const { locale } = useLocale();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? 'Asia/Tashkent';
  const query = useShopAccount(clientId, true);
  const { save, remove } = useShopAccountMutations(clientId);
  const [login, setLogin] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ login?: string; password?: string }>({});
  const [confirm, setConfirm] = useState(false);

  if (query.isPending) return <SkeletonSection body={100} />;
  if (query.isError)
    return (
      <ErrorState
        message={errorMessage(query.error)}
        requestId={isApiError(query.error) ? query.error.requestId : undefined}
        onRetry={() => void query.refetch()}
      />
    );
  const account = query.data;
  const hasLogin = !!account?.login;
  const loginValue = login ?? account?.login ?? '';

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const bad: typeof errors = {};
    if (!loginValue.trim()) bad.login = t('account.required');
    if (!hasLogin && password.length < 8) bad.password = t('account.passwordMin');
    if (hasLogin && password && password.length < 8) bad.password = t('account.passwordMin');
    setErrors(bad);
    if (Object.keys(bad).length) return;
    save.mutate(
      { login: loginValue.trim(), ...(password ? { password } : {}) },
      {
        onSuccess: () => {
          setPassword('');
          setLogin(null);
          toast.success(t('account.saved'));
        },
        onError: (er) => {
          if (isApiError(er) && er.code === 'SHOP_LOGIN_TAKEN')
            setErrors({ login: errorMessage(er) });
          else toast.error(errorMessage(er));
        },
      },
    );
  };

  return (
    <Section title={t('account.title')} titleId={`shop-account-${clientId}`}>
      <form className="shop-form" onSubmit={onSubmit} noValidate aria-label={t('account.title')}>
        {account && (
          <p className="shop-account-state">
            {account.isBlocked ? (
              <Badge tone="danger">{t('account.blocked')}</Badge>
            ) : hasLogin ? (
              <Badge tone="success">{t('account.active')}</Badge>
            ) : null}{' '}
            {account.lastLoginAt && (
              <span>
                {t('account.lastLogin')}: {formatDate(account.lastLoginAt, { locale, timeZone })}
              </span>
            )}
          </p>
        )}
        <div className="shop-grid">
          <Field label={t('account.login')} error={errors.login}>
            <Input
              value={loginValue}
              autoComplete="off"
              maxLength={64}
              onChange={(e) => setLogin(e.target.value)}
            />
          </Field>
          <Field
            label={hasLogin ? t('account.newPassword') : t('account.password')}
            error={errors.password}
          >
            <Input
              type="password"
              value={password}
              autoComplete="new-password"
              maxLength={128}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
        </div>
        <div className="shop-actions">
          {account && hasLogin && (
            <Checkbox
              appearance="switch"
              label={t('account.block')}
              checked={account.isBlocked}
              disabled={save.isPending}
              onChange={(e) =>
                save.mutate(
                  { login: account.login ?? loginValue, isBlocked: e.target.checked },
                  { onError: (er) => toast.error(errorMessage(er)) },
                )
              }
            />
          )}
          {account && hasLogin && (
            <Button type="button" variant="danger-ghost" onClick={() => setConfirm(true)}>
              {t('account.remove')}
            </Button>
          )}
          <Button type="submit" variant="primary" loading={save.isPending}>
            {hasLogin ? t('account.save') : t('account.create')}
          </Button>
        </div>
      </form>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('account.remove')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {t('common:cancel')}
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    setConfirm(false);
                    setLogin(null);
                    toast.success(t('account.removed'));
                  },
                  onError: (er) => toast.error(errorMessage(er)),
                })
              }
            >
              {t('account.remove')}
            </Button>
          </>
        }
      >
        <p>{t('account.removeConfirm')}</p>
      </Dialog>
    </Section>
  );
}
