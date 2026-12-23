import { useTranslation } from 'react-i18next';
import { ChannelAccountsTable } from '../components/ChannelAccounts';
import { MetaAppCard } from '../components/MetaAppCard';
import { FacebookConnect } from '../components/MetaOauth';
import { LeadFormsCard, ManualConnectCard } from '../components/MetaParts';
import { Card, IntegrationsTable, LoadError, PageSkeleton, Stack } from '../components/parts';
import { useIntegrations } from '../queries';

const MESSENGER_PATH = '/settings/channels/messenger';

/**
 * `/settings/channels/messenger` — Facebook sahifa (manba 4.16, tz/11 9.7): sahifa tokeni bilan
 * yangi sahifa, jadval (sahifa, ulangan sana, «O'chirish»). Reklama formalari (Lead Ads, 9.15)
 * shu ulanish orqali olinadi — forma → manba va maydonlar shu yerda.
 */
export default function MessengerPage() {
  const { t } = useTranslation('integrations');
  const list = useIntegrations('FACEBOOK_PAGE');
  if (list.isPending) return <PageSkeleton />;
  if (list.isError) return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  return (
    <Stack>
      <MetaAppCard />
      <Card
        id="int-fb-pages"
        title={t('messenger.listTitle')}
        actions={<FacebookConnect pathname={MESSENGER_PATH} />}
        flush
      >
        <IntegrationsTable items={list.data.items} caption={t('messenger.listTitle')} />
      </Card>
      <ManualConnectCard kind="FACEBOOK_PAGE" />
      <Card id="int-fb-accounts" title={t('section.accounts')} flush>
        <ChannelAccountsTable channels={['MESSENGER']} caption={t('section.accounts')} />
      </Card>
      <LeadFormsCard />
    </Stack>
  );
}
