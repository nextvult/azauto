import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import { ErrorState, Reveal, Skeleton, SkeletonGroup } from '@/ui';
import { useStaffSchedule, useStaffTeam } from '../queries';
import type { StaffMember } from '../types';
import { ScheduleView } from './ScheduleView';
import { TeamView } from './TeamView';

/**
 * Xodimlar › Jamoa (maket 16, `#/xodimlar`): bugungi holat kartalari va xodim kartochkalari —
 * haqiqiy `/users`; davomat sanoqlari namuna.
 */
export function TeamTab({ onEdit }: { onEdit: (user: StaffMember) => void }) {
  const { t } = useTranslation('staff');
  const canManage = usePermission('users.manage');
  const team = useStaffTeam();
  const schedule = useStaffSchedule();
  if (team.isError)
    return (
      <ErrorState
        message={team.error.status === 403 ? t('forbidden') : errorMessage(team.error)}
        {...(team.error.requestId ? { requestId: team.error.requestId } : {})}
        {...(team.error.status === 403 ? {} : { onRetry: () => void team.refetch() })}
      />
    );
  if (!team.data || !schedule.data) return <StaffSkeleton view="team" label={t('loading')} />;
  return (
    <Reveal>
      <TeamView users={team.data} demo={schedule.data} canManage={canManage} onEdit={onEdit} />
    </Reveal>
  );
}

/** Xodimlar › Ish jadvali (`/staff/schedule`): haftalik/oylik jadval — namuna ma'lumot. */
export function ScheduleTab() {
  const { t } = useTranslation('staff');
  const schedule = useStaffSchedule();
  return schedule.data ? (
    <Reveal>
      <ScheduleView demo={schedule.data} />
    </Reveal>
  ) : (
    <StaffSkeleton view="schedule" label={t('loading')} />
  );
}

/** Ma'lumot kelguncha: haqiqiy bloklar klasslari va balandliklari (almashganda siljish yo'q). */
function StaffSkeleton({ view, label }: { view: 'team' | 'schedule'; label: string }) {
  const gap = { marginBottom: 'var(--space-4)' };
  return (
    <SkeletonGroup label={label} gap={0} style={{ display: 'block' }}>
      {view === 'team' ? (
        <>
          <div className="st-stats">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} shape="block" height={122} />
            ))}
          </div>
          <Skeleton shape="block" height={56} style={gap} />
          <Skeleton shape="block" height={640} />
        </>
      ) : (
        <>
          <Skeleton shape="block" height={39} style={gap} />
          <div className="st-joy">
            <Skeleton shape="block" height={640} />
            <Skeleton shape="block" height={640} />
          </div>
        </>
      )}
    </SkeletonGroup>
  );
}
