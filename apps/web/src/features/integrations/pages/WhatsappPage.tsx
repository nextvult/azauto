import type { Segment } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input } from '@/ui';
import { connectWhatsapp, registerWhatsapp, subscribeWhatsapp } from '../api';
import { ChannelAccountsTable } from '../components/ChannelAccounts';
import { SegmentField, YesNo } from '../components/fields';
import { MetaAppCard } from '../components/MetaAppCard';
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

type WaConfig = { registeredAt?: string; subscribedAt?: string };
/**
 * `/settings/channels/whatsapp` — WhatsApp Cloud API (manba 4.14, tz/11 9.8.1): Phone number ID,
 * WABA ID, doimiy token (System user), PIN; Meta'ga kiritiladigan webhook manzili va verify kodi
 * (Meta ilovasi kartochkasida), «akkaunt ilovaga obuna qilingan» belgisi. UI bitta raqamni ko'rsatadi.
 */
export default function WhatsappPage() {
  const { t } = useTranslation('integrations');
  const list = useIntegrations('WHATSAPP');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [token, setToken] = useState('');
  const [pin, setPin] = useState('');
  const [segment, setSegment] = useState<Segment>('RETAIL');
  const connect = useIntegrationMutation(connectWhatsapp, {
    onSuccess: () => {
      setToken('');
      setPin('');
    },
  });
  const register = useIntegrationMutation((v: { id: string; pin?: string }) =>
    registerWhatsapp(v.id, v.pin),
  );
  const subscribe = useIntegrationMutation(subscribeWhatsapp);

  if (list.isPending) return <PageSkeleton />;
  if (list.isError) return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  const wa = list.data.items[0] ?? null;
  const pinOk = pin === '' || /^\d{6}$/.test(pin);

  return (
    <Stack>
      <MetaAppCard />
      <Card id="int-wa" title={t('whatsapp.title')} actions={<StatusBadge status={wa?.status} />}>
        <Field label={t('whatsapp.phoneNumberId')}>
          <Input
            inputMode="numeric"
            value={phoneNumberId}
            onChange={(e) => setPhoneNumberId(e.currentTarget.value)}
          />
        </Field>
        <Field label={t('whatsapp.wabaId')}>
          <Input
            inputMode="numeric"
            value={wabaId}
            onChange={(e) => setWabaId(e.currentTarget.value)}
          />
        </Field>
        <Field label={t('whatsapp.token')}>
          <Input
            type="password"
            autoComplete="off"
            value={token}
            placeholder={wa?.secrets.systemUserToken?.isSet ? t('secret.saved') : ''}
            onChange={(e) => setToken(e.currentTarget.value)}
          />
        </Field>
        <Field label={t('whatsapp.pin')} error={pinOk ? undefined : t('whatsapp.pinFormat')}>
          <Input
            inputMode="numeric"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.currentTarget.value)}
          />
        </Field>
        <SegmentField value={segment} onChange={setSegment} />
        <FullRow>
          <Button
            variant="primary"
            disabled={!phoneNumberId.trim() || !wabaId.trim() || token.trim().length < 10 || !pinOk}
            loading={connect.isPending}
            onClick={() =>
              connect.mutate({
                phoneNumberId: phoneNumberId.trim(),
                wabaId: wabaId.trim(),
                systemUserToken: token.trim(),
                segment,
                ...(pin ? { pin } : {}),
              })
            }
          >
            {t('action.connect')}
          </Button>
          <ErrorText error={connect.error} />
        </FullRow>
      </Card>

      {wa && (
        <Card id="int-wa-list" title={t('section.connection')} flush>
          <IntegrationsTable
            items={list.data.items}
            caption={t('section.connection')}
            extraColumns={[
              {
                key: 'registered',
                header: t('whatsapp.registered'),
                cell: (r) => <YesNo value={!!(r.config as WaConfig).registeredAt} />,
              },
              {
                key: 'subscribed',
                header: t('whatsapp.subscribed'),
                cell: (r) => <YesNo value={!!(r.config as WaConfig).subscribedAt} />,
              },
            ]}
          />
          <FullRow>
            <Button
              size="sm"
              disabled={!pinOk}
              loading={register.isPending}
              onClick={() => register.mutate({ id: wa.id, ...(pin ? { pin } : {}) })}
            >
              {t('whatsapp.register')}
            </Button>
            <Button size="sm" loading={subscribe.isPending} onClick={() => subscribe.mutate(wa.id)}>
              {t('whatsapp.subscribe')}
            </Button>
            <ErrorText error={register.error ?? subscribe.error} />
          </FullRow>
        </Card>
      )}

      <Card id="int-wa-accounts" title={t('section.accounts')} flush>
        <ChannelAccountsTable channels={['WHATSAPP']} caption={t('section.accounts')} />
      </Card>
    </Stack>
  );
}
