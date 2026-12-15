import { DISTRIBUTION_MODES, type DistributionPutBody } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import {
  Badge,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  Select,
  Spinner,
  Table,
  toast,
  type TableColumn,
} from '@/ui';
import { SegmentTabs } from '../components/SegmentTabs';
import { useDistribution, useSaveDistribution, type DistributionChange } from '../queries';
import type { DistributionMember } from '../types';
import { useSettingsSegment } from '../useSettingsSegment';
import '../pipeline.css';

/** F.8.1 `/settings/distribution` — Murojaatlarni taqsimlash (`settings.manage`), manba 4.2. */
export default function DistributionPage() {
  const { t } = useTranslation('pipeline');
  const { segment, canSwitch, setSegment } = useSettingsSegment();
  const query = useDistribution(segment);
  const save = useSaveDistribution(segment);
  const canManageUsers = usePermission('users.manage');

  const change = (c: DistributionChange) => {
    save.mutate(c, { onError: (e) => toast.error(errorMessage(e)) });
  };

  const data = query.data;
  const lastAssigned = data?.members.find((m) => m.userId === data.lastAssignedUserId);

  const columns: TableColumn<DistributionMember>[] = [
    { key: 'name', header: t('members.name'), cell: (m) => m.name ?? t('members.unknown') },
    {
      key: 'shift',
      header: t('members.status'),
      cell: (m) =>
        !m.receivesLeads ? (
          <Badge tone="warning">{t('members.excluded')}</Badge>
        ) : m.onShiftNow ? (
          <Badge tone="success">{t('members.onShift')}</Badge>
        ) : (
          <Badge>{t('members.offShift')}</Badge>
        ),
    },
    {
      key: 'receives',
      header: t('members.receives'),
      cell: (m) => (
        <Checkbox
          label={t(m.receivesLeads ? 'members.receivesOn' : 'members.receivesOff')}
          aria-label={t('members.receivesFor', { name: m.name ?? t('members.unknown') })}
          checked={m.receivesLeads}
          onChange={(e) => change({ userId: m.userId, receivesLeads: e.target.checked })}
        />
      ),
    },
  ];

  return (
    <section className="pipeline-page" aria-labelledby="distribution-title">
      <h2 id="distribution-title">{t('distribution.title')}</h2>
      <p>{t('distribution.description')}</p>

      {canSwitch && <SegmentTabs value={segment} onChange={setSegment} />}

      {query.isPending ? (
        <Spinner label={t('loading')} />
      ) : query.isError ? (
        <ErrorState
          message={errorMessage(query.error)}
          requestId={isApiError(query.error) ? query.error.requestId : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (
        data && (
          <>
            <div className="distribution-card">
              <Field label={t('distribution.mode')} hint={t(`distribution.modeHint.${data.mode}`)}>
                <Select
                  value={data.mode}
                  options={DISTRIBUTION_MODES.map((m) => ({
                    value: m,
                    label: t(`distribution.modes.${m}`),
                  }))}
                  onChange={(e) => change({ mode: e.target.value as DistributionPutBody['mode'] })}
                />
              </Field>
              {data.mode === 'ROUND_ROBIN' && lastAssigned && (
                <p>
                  {t('distribution.lastAssigned', {
                    name: lastAssigned.name ?? t('members.unknown'),
                  })}
                </p>
              )}
            </div>

            <h3>{t('members.title')}</h3>
            {data.mode === 'FIRST_REPLY' && <p>{t('members.firstReplyNote')}</p>}
            <Table
              columns={columns}
              rows={data.members}
              rowKey={(m) => m.userId}
              caption={t('members.title')}
              empty={
                <EmptyState
                  title={t('members.empty')}
                  action={
                    canManageUsers ? (
                      <Link to="/settings/users">{t('members.openUsers')}</Link>
                    ) : undefined
                  }
                />
              }
            />
          </>
        )
      )}
    </section>
  );
}
