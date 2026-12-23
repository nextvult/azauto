import type { ChannelAccountView } from '@azauto/shared';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Checkbox, Select, Table } from '@/ui';
import { patchChannelAccount } from '../api';
import { useChannelAccounts, useIntegrationMutation, useLeadSourceOptions } from '../queries';
import { ErrorText } from './parts';

/**
 * Kanal akkauntlari (2-modul `ChannelAccount`, 9.2.1): «Bo'lim: Dona/Optom» tanlagichi —
 * akkaunt qaysi `CHANNEL` lid manbasiga bog'langani (`PATCH /channel-accounts/:id { leadSourceId }`,
 * 9.4.3), «Asosiy» — segmentdagi standart yuboruvchi (`isDefault`).
 */
export function ChannelAccountsTable({
  channels,
  caption,
  extraColumns = [],
}: {
  channels: readonly string[];
  caption: string;
  extraColumns?: Array<{
    key: string;
    header: ReactNode;
    cell: (a: ChannelAccountView) => ReactNode;
  }>;
}) {
  const { t } = useTranslation('integrations');
  const accounts = useChannelAccounts();
  const retail = useLeadSourceOptions('RETAIL');
  const wholesale = useLeadSourceOptions('WHOLESALE');
  const patch = useIntegrationMutation(
    (v: { id: string; body: Parameters<typeof patchChannelAccount>[1] }) =>
      patchChannelAccount(v.id, v.body),
  );
  const rows = (accounts.data?.items ?? []).filter((a) => channels.includes(a.channel));
  const sources = [...(retail.data?.items ?? []), ...(wholesale.data?.items ?? [])].filter(
    (s) => s.type === 'CHANNEL',
  );
  const optionsFor = (a: ChannelAccountView) => [
    ...sources
      .filter((s) => s.channel === a.channel || s.id === a.leadSourceId)
      .map((s) => ({ value: s.id, label: `${s.name} · ${t(`segment.${s.segment}`)}` })),
  ];
  return (
    <>
      <Table
        aria-label={caption}
        rows={rows}
        rowKey={(a) => a.id}
        empty={t('empty.accounts')}
        columns={[
          { key: 'name', header: t('col.account'), cell: (a) => a.name },
          ...extraColumns,
          {
            key: 'source',
            header: t('col.segment'),
            cell: (a) => (
              <Select
                aria-label={t('col.segment')}
                value={a.leadSourceId ?? ''}
                placeholder={t('segment.none')}
                options={optionsFor(a)}
                onChange={(e) =>
                  patch.mutate({ id: a.id, body: { leadSourceId: e.currentTarget.value || null } })
                }
              />
            ),
          },
          {
            key: 'default',
            header: t('col.default'),
            cell: (a) => (
              <Checkbox
                aria-label={t('col.default')}
                checked={a.isDefault}
                onChange={(e) =>
                  patch.mutate({ id: a.id, body: { isDefault: e.currentTarget.checked } })
                }
              />
            ),
          },
          {
            key: 'active',
            header: t('col.active'),
            cell: (a) => (
              <Checkbox
                appearance="switch"
                aria-label={t('col.active')}
                checked={a.isActive}
                onChange={(e) =>
                  patch.mutate({ id: a.id, body: { isActive: e.currentTarget.checked } })
                }
              />
            ),
          },
        ]}
      />
      <ErrorText error={accounts.error ?? patch.error} />
    </>
  );
}
