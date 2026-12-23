import { useTranslation } from 'react-i18next';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { EmptyState, ErrorState, SkeletonCards } from '@/ui';
import { useExtensions, useTeam } from '../queries';
import { Avatar, TodayCell } from './parts';

/**
 * «Jamoa» (manba 05 § 3.1): har xodimga kartochka — ism, rol, ichki raqam, bugungi davomat va bugungi
 * javob / qo'ng'iroq / sotuv soni (7-modul `GET /dashboard/team`, 7.5.4). Kartochka bosilsa — shu
 * xodimning «Oylik» tafsiloti.
 */
export function TeamTab({ onOpen }: { onOpen: (userId: string) => void }) {
  const { t } = useTranslation('staff');
  const segment = useSegment();
  const team = useTeam();
  const ext = useExtensions(usePermission('users.read'));
  const canPayroll = usePermission('payroll.readAll');

  if (team.isPending) return <SkeletonCards count={4} label={t('loading')} />;
  if (team.isError) return <ErrorState onRetry={() => void team.refetch()} />;
  if (!team.data.items.length)
    return <EmptyState title={t(segment === 'WHOLESALE' ? 'team.emptyWholesale' : 'team.empty')} />;

  return (
    <ul className="st-team" aria-label={t('tabs.team')}>
      {team.data.items.map((m) => {
        const extension = ext.data?.get(m.userId);
        const body = (
          <>
            <span className="st-team__head">
              <Avatar name={m.name} />
              <span className="st-team__who">
                <span className="st-team__name">{m.name}</span>
                <span className="st-muted">
                  {t(`roles.${m.role}`, { defaultValue: m.role })}
                  {extension ? ` · ${t('team.ext', { n: extension })}` : ''}
                </span>
              </span>
              <TodayCell cell={m.attendance} />
            </span>
            <span className="st-team__stats">
              <span>
                <b>{m.replies}</b> {t('team.replies')}
              </span>
              <span>
                <b>{m.calls}</b> {t('team.calls')}
              </span>
              <span>
                <b>{m.salesCount}</b> {t('team.sales')}
              </span>
            </span>
          </>
        );
        return (
          <li key={m.userId}>
            {canPayroll ? (
              <button type="button" className="st-team__card" onClick={() => onOpen(m.userId)}>
                {body}
              </button>
            ) : (
              <div className="st-team__card">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
