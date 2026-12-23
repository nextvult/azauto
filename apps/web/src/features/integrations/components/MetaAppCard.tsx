import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input } from '@/ui';
import { connectMetaApp } from '../api';
import { useIntegrationMutation, useMetaApp } from '../queries';
import { Card, ErrorText, FullRow, Metric, Metrics, StatusBadge } from './parts';

/**
 * Meta ilovasi (9.6.1, `META_APP`): App ID, App Secret, Login configuration ID. Instagram,
 * Messenger va WhatsApp uchun bitta (manba 4.16: «App Secret WhatsApp'dagi bilan bir xil»).
 * Meta'ga kiritiladigan webhook manzili va verify kodi shu yerda (manba 4.14).
 */
export function MetaAppCard() {
  const { t } = useTranslation('integrations');
  const app = useMetaApp();
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [loginConfigId, setLoginConfigId] = useState('');
  const save = useIntegrationMutation(connectMetaApp, {
    onSuccess: () => {
      setAppSecret('');
    },
  });
  const data = app.data && 'webhookUrl' in app.data ? app.data : null;
  const secretSet = data?.integration.secrets.appSecret?.isSet ?? false;
  const cfg = (data?.integration.config ?? {}) as { appId?: string; loginConfigId?: string | null };
  return (
    <Card
      id="int-meta-app"
      title={t('meta.appTitle')}
      actions={<StatusBadge status={data?.integration.status} />}
    >
      {data && (
        <Metrics>
          <Metric label={t('meta.webhookUrl')} value={<code>{data.webhookUrl}</code>} />
          <Metric label={t('meta.verifyToken')} value={<code>{data.verifyToken ?? '—'}</code>} />
        </Metrics>
      )}
      <Field label={t('meta.appId')}>
        <Input
          value={appId}
          placeholder={cfg.appId ?? ''}
          inputMode="numeric"
          onChange={(e) => setAppId(e.currentTarget.value)}
        />
      </Field>
      <Field label={t('meta.appSecret')}>
        <Input
          type="password"
          autoComplete="off"
          value={appSecret}
          placeholder={secretSet ? t('secret.saved') : ''}
          onChange={(e) => setAppSecret(e.currentTarget.value)}
        />
      </Field>
      <Field label={t('meta.loginConfigId')}>
        <Input
          value={loginConfigId}
          placeholder={cfg.loginConfigId ?? ''}
          onChange={(e) => setLoginConfigId(e.currentTarget.value)}
        />
      </Field>
      <FullRow>
        <Button
          variant="primary"
          disabled={!(appId || cfg.appId) || !appSecret}
          loading={save.isPending}
          onClick={() =>
            save.mutate({
              appId: (appId || cfg.appId || '').trim(),
              appSecret: appSecret.trim(),
              loginConfigId: (loginConfigId || cfg.loginConfigId || '').trim() || null,
            })
          }
        >
          {t('action.save')}
        </Button>
        <ErrorText error={app.error ?? save.error} />
      </FullRow>
    </Card>
  );
}
