import { useTranslation } from 'react-i18next';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { EmptyState, ErrorState, SkeletonTable, Table } from '@/ui';
import { useExtensions, useTeam } from '../queries';
import { Avatar, TodayCell } from './parts';

type Member = NonNullable<ReturnType<typeof useTeam>['data']>['items'][number];

/**
 * «Jamoa» (manba 05 § 3.1): har xodimga bitta qator — ism, rol, ichki raqam, bugungi davomat va bugungi
 * javob / qo'ng'iroq / sotuv soni (7-modul `GET /dashboard/team`, 7.5.4). Qator (ism tugmasi) bosilsa —
 * shu xodimning «Oylik» tafsiloti. Telefonda — kartochka-qatorlar.
 */
export function TeamTab({ onOpen }: { onOpen: (userId: string) => void }) {
  const { t } = useTranslation('staff');
  const segment = useSegment();
  const team = useTeam();
  const ext = useExtensions(usePermission('users.read'));
  const canPayroll = usePermission('payroll.readAll');

  if (team.isPending) return <SkeletonTable rows={4} columns={5} label={t('loading')} />;
  if (team.isError) return <ErrorState onRetry={() => void team.refetch()} />;
  if (!team.data.items.length)
    return <EmptyState title={t(segment === 'WHOLESALE' ? 'team.emptyWholesale' : 'team.empty')} />;

  const who = (m: Member) => {
    const extension = ext.data?.get(m.userId);
    const body = (
      <>
        <Avatar name={m.name} />
        <span className="st-person__text">
          <span className="st-person__name">{m.name}</span>
          <span className="st-muted">
            {t(`roles.${m.role}`, { defaultValue: m.role })}
            {extension ? ` · ${t('team.ext', { n: extension })}` : ''}
          </span>
        </span>
      </>
    );
    return canPayroll ? (
      <button
        type="button"
        className="st-person st-person--link"
        onClick={(e) => {
          e.stopPropagation();
          onOpen(m.userId);
        }}
      >
        {body}
      </button>
    ) : (
      <span className="st-person">{body}</span>
    );
  };

  return (
    <Table<Member>
      aria-label={t('tabs.team')}
      rows={team.data.items}
      rowKey={(m) => m.userId}
      mobile="cards"
      {...(canPayroll ? { onRowClick: (m: Member) => onOpen(m.userId) } : {})}
      columns={[
        { key: 'name', header: t('team.employee'), primary: true, cell: who },
        {
          key: 'today',
          header: t('team.today'),
          cell: (m) => <TodayCell cell={m.attendance} />,
        },
        {
          key: 'replies',
          header: t('team.replies'),
          align: 'end',
          hideOnMobile: true,
          cell: (m) => m.replies,
        },
        {
          key: 'calls',
          header: t('team.calls'),
          align: 'end',
          hideOnMobile: true,
          cell: (m) => m.calls,
        },
        {
          key: 'sales',
          header: t('team.sales'),
          align: 'end',
          hideOnMobile: true,
          cell: (m) => m.salesCount,
        },
      ]}
    />
  );
}
