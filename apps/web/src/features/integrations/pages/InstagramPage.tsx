import { useTranslation } from 'react-i18next';
import { ChannelAccountsTable } from '../components/ChannelAccounts';
import { MetaAppCard } from '../components/MetaAppCard';
import { FacebookConnect } from '../components/MetaOauth';
import { ManualConnectCard, PermissionChecksCard } from '../components/MetaParts';
import { Card, IntegrationsTable, LoadError, PageSkeleton, Stack } from '../components/parts';
import { useIntegrations } from '../queries';
import { useFormat } from '../useFormat';

const INSTAGRAM_PATH = '/settings/channels/instagram';

/**
 * `/settings/channels/instagram` — Instagram Direct va izohlar (manba 4.15, tz/11 9.6):
 * «Facebook bilan ulash» yoki qo'lda (token), akkauntlar jadvali (@nom, token sanasi, «O'chirish»),
 * Meta App Review bloki.
 */
export default function InstagramPage() {
  const { t } = useTranslation('integrations');
  const fmt = useFormat();
  const list = useIntegrations('INSTAGRAM_ACCOUNT');
  if (list.isPending) return <PageSkeleton />;
  if (list.isError) return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <Stack>
      <MetaAppCard />
      <Card
        id="int-ig-connect"
        title={t('instagram.listTitle')}
        actions={<FacebookConnect pathname={INSTAGRAM_PATH} />}
        flush
      >
        <IntegrationsTable
          items={list.data.items}
          caption={t('instagram.listTitle')}
          extraColumns={[
            {
              key: 'token',
              header: t('col.tokenDate'),
              cell: (r) =>
                fmt.dateTime(
                  (r.config as { tokenIssuedAt?: string }).tokenIssuedAt ?? r.connectedAt,
                ),
            },
          ]}
        />
      </Card>
      <ManualConnectCard kind="INSTAGRAM_ACCOUNT" />
      <Card id="int-ig-accounts" title={t('section.accounts')} flush>
        <ChannelAccountsTable channels={['INSTAGRAM']} caption={t('section.accounts')} />
      </Card>
      <PermissionChecksCard />
    </Stack>
  );
}
