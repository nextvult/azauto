import type { Segment } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input } from '@/ui';
import {
  deleteTelegramAccount,
  putTelegramApiApp,
  startTelegramAccount,
  submitTelegramCode,
  submitTelegramPassword,
} from '../api';
import { ChannelAccountsTable } from '../components/ChannelAccounts';
import { SegmentField } from '../components/fields';
import {
  Card,
  ErrorText,
  FullRow,
  IntegrationsTable,
  LoadError,
  PageSkeleton,
  Stack,
  StatusBadge,
} from '../components/parts';
import { useIntegrationMutation, useIntegrations } from '../queries';

type Step = { id: string; stage: 'code' | 'password'; hint?: string | null } | null;

/**
 * `/settings/channels/telegram-accounts` — Telegram akkaunt (manba 4.13, tz/11 9.5): bir marta
 * API ID/hash, so'ng raqam + bo'lim → «Kod yuborish» → kod (kerak bo'lsa ikki bosqichli parol).
 * Jadval: raqam, holat, bo'lim tanlagichi, «Uzish».
 */
export default function TelegramAccountsPage() {
  const { t } = useTranslation('integrations');
  const apiApp = useIntegrations('TELEGRAM_API_APP');
  const accounts = useIntegrations('TELEGRAM_ACCOUNT');
  const [apiId, setApiId] = useState('');
  const [apiHash, setApiHash] = useState('');
  const [phone, setPhone] = useState('');
  const [segment, setSegment] = useState<Segment>('RETAIL');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<Step>(null);

  const saveApp = useIntegrationMutation(putTelegramApiApp, {
    onSuccess: () => {
      setApiId('');
      setApiHash('');
    },
  });
  const start = useIntegrationMutation(startTelegramAccount, {
    onSuccess: (r) => setStep({ id: r.integration.id, stage: 'code' }),
  });
  const done = () => {
    setStep(null);
    setPhone('');
    setCode('');
    setPassword('');
  };
  const sendCode = useIntegrationMutation(
    (v: { id: string; code: string }) => submitTelegramCode(v.id, v.code),
    {
      onSuccess: (r, v) => {
        if (r.needPassword) setStep({ id: v.id, stage: 'password', hint: r.hint ?? null });
        else done();
      },
    },
  );
  const sendPassword = useIntegrationMutation(
    (v: { id: string; password: string }) => submitTelegramPassword(v.id, v.password),
    { onSuccess: (r) => (r.needPassword ? undefined : done()) },
  );

  if (apiApp.isPending || accounts.isPending) return <PageSkeleton />;
  if (apiApp.isError)
    return <LoadError error={apiApp.error} onRetry={() => void apiApp.refetch()} />;
  const app = apiApp.data.items[0] ?? null;
  const appCfg = (app?.config ?? {}) as { apiId?: number };

  return (
    <Stack>
      <Card
        id="int-tga-app"
        title={t('telegramAccounts.appTitle')}
        actions={<StatusBadge status={app?.status} />}
      >
        <Field label={t('telegramAccounts.apiId')}>
          <Input
            inputMode="numeric"
            value={apiId}
            placeholder={appCfg.apiId ? String(appCfg.apiId) : ''}
            onChange={(e) => setApiId(e.currentTarget.value)}
          />
        </Field>
        <Field label={t('telegramAccounts.apiHash')}>
          <Input
            type="password"
            autoComplete="off"
            value={apiHash}
            placeholder={app?.secrets.apiHash?.isSet ? t('secret.saved') : ''}
            onChange={(e) => setApiHash(e.currentTarget.value)}
          />
        </Field>
        <FullRow>
          <Button
            variant="primary"
            disabled={!(apiId || appCfg.apiId) || !apiHash.trim()}
            loading={saveApp.isPending}
            onClick={() =>
              saveApp.mutate({ apiId: Number(apiId || appCfg.apiId), apiHash: apiHash.trim() })
            }
          >
            {t('action.save')}
          </Button>
          <ErrorText error={saveApp.error} />
        </FullRow>
      </Card>

      <Card id="int-tga-connect" title={t('telegramAccounts.connectTitle')}>
        {!step && (
          <>
            <Field label={t('telegramAccounts.phone')}>
              <Input
                type="tel"
                value={phone}
                placeholder="+998"
                onChange={(e) => setPhone(e.currentTarget.value)}
              />
            </Field>
            <SegmentField value={segment} onChange={setSegment} />
            <FullRow>
              <Button
                variant="primary"
                disabled={!app || phone.trim().length < 5}
                loading={start.isPending}
                onClick={() => start.mutate({ phone: phone.trim(), segment })}
              >
                {t('telegramAccounts.sendCode')}
              </Button>
              <ErrorText error={start.error} />
            </FullRow>
          </>
        )}
        {step?.stage === 'code' && (
          <>
            <Field label={t('telegramAccounts.code')}>
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.currentTarget.value)}
              />
            </Field>
            <FullRow>
              <Button
                variant="primary"
                disabled={!/^\d{4,8}$/.test(code.trim())}
                loading={sendCode.isPending}
                onClick={() => sendCode.mutate({ id: step.id, code: code.trim() })}
              >
                {t('action.confirm')}
              </Button>
              <Button onClick={done}>{t('action.cancel')}</Button>
              <ErrorText error={sendCode.error} />
            </FullRow>
          </>
        )}
        {step?.stage === 'password' && (
          <>
            <Field label={t('telegramAccounts.password')} hint={step.hint ?? undefined}>
              <Input
                type="password"
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.currentTarget.value)}
              />
            </Field>
            <FullRow>
              <Button
                variant="primary"
                disabled={!password}
                loading={sendPassword.isPending}
                onClick={() => sendPassword.mutate({ id: step.id, password })}
              >
                {t('action.confirm')}
              </Button>
              <Button onClick={done}>{t('action.cancel')}</Button>
              <ErrorText error={sendPassword.error} />
            </FullRow>
          </>
        )}
      </Card>

      <Card id="int-tga-list" title={t('telegramAccounts.listTitle')} flush>
        {accounts.isError ? (
          <ErrorText error={accounts.error} />
        ) : (
          <IntegrationsTable
            items={accounts.data.items}
            caption={t('telegramAccounts.listTitle')}
            disconnect={deleteTelegramAccount}
          />
        )}
      </Card>

      <Card id="int-tga-accounts" title={t('section.accounts')} flush>
        <ChannelAccountsTable channels={['TELEGRAM']} caption={t('section.accounts')} />
      </Card>
    </Stack>
  );
}
