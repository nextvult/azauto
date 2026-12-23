import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input } from '@/ui';
import { connectTelegramBot } from '../api';
import { ChannelAccountsTable } from '../components/ChannelAccounts';
import { YesNo } from '../components/fields';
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
import { SaveRow, numOrNull, useSettingsDraft } from '../components/settingsDraft';
import { useIntegrationMutation, useIntegrations } from '../queries';

const HANDOFF_KEYS = ['telegram.handoffText', 'telegram.handoffMinutes'] as const;

/**
 * `/settings/channels/telegram` — Telegram Business boti (manba 4.12, tz/11 9.4): bot tokeni
 * («Ulash»), ulangan biznes akkauntlari (faol, javob huquqi, «Bo'lim: Dona/Optom»).
 * 9.4.2 dagi «3 qadamli ko'rsatma» F.1.5 (toza interfeys) bo'yicha ko'rsatilmaydi.
 */
export default function TelegramPage() {
  const { t } = useTranslation('integrations');
  const bots = useIntegrations('TELEGRAM_BOT');
  const [token, setToken] = useState('');
  const connect = useIntegrationMutation(connectTelegramBot, { onSuccess: () => setToken('') });
  const draft = useSettingsDraft(HANDOFF_KEYS);

  if (bots.isPending) return <PageSkeleton />;
  if (bots.isError) return <LoadError error={bots.error} onRetry={() => void bots.refetch()} />;
  const bot = bots.data.items[0] ?? null;

  return (
    <Stack>
      <Card
        id="int-tg-bot"
        title={t('telegram.botTitle')}
        actions={<StatusBadge status={bot?.status} />}
      >
        <Field label={t('telegram.botToken')}>
          <Input
            type="password"
            autoComplete="off"
            value={token}
            placeholder={bot?.secrets.botToken?.isSet ? t('secret.saved') : '123456:ABC…'}
            onChange={(e) => setToken(e.currentTarget.value)}
          />
        </Field>
        <FullRow>
          <Button
            variant="primary"
            disabled={!token.trim()}
            loading={connect.isPending}
            onClick={() => connect.mutate(token.trim())}
          >
            {t('action.connect')}
          </Button>
          <ErrorText error={connect.error} />
        </FullRow>
      </Card>

      {bot && (
        <Card id="int-tg-bot-list" title={t('section.connection')} flush>
          <IntegrationsTable items={bots.data.items} caption={t('section.connection')} />
        </Card>
      )}

      <Card id="int-tg-business" title={t('telegram.businessTitle')} flush>
        <ChannelAccountsTable
          channels={['TELEGRAM_BUSINESS']}
          caption={t('telegram.businessTitle')}
          extraColumns={[
            {
              key: 'enabled',
              header: t('col.enabled'),
              cell: (a) => <YesNo value={a.config.isEnabled !== false} />,
            },
            {
              key: 'canReply',
              header: t('telegram.canReply'),
              cell: (a) => <YesNo value={a.config.canReply !== false} />,
            },
          ]}
        />
      </Card>

      <Card id="int-tg-handoff" title={t('telegram.handoffTitle')}>
        <Field label={t('telegram.handoffText')}>
          <Input
            value={draft.value<string>('telegram.handoffText')}
            onChange={(e) => draft.set('telegram.handoffText', e.currentTarget.value)}
          />
        </Field>
        <Field label={t('telegram.handoffMinutes')}>
          <Input
            type="number"
            inputMode="numeric"
            value={draft.value<number>('telegram.handoffMinutes')}
            onChange={(e) => draft.set('telegram.handoffMinutes', numOrNull(e.currentTarget.value))}
          />
        </Field>
        <SaveRow draft={draft} />
      </Card>
    </Stack>
  );
}
