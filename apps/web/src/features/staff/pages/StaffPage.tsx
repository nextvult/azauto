import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import { ErrorState, Spinner } from '@/ui';
import { StaffLayout } from '../components/StaffLayout';
import { TeamView } from '../components/TeamView';
import { useStaffSchedule, useStaffTeam } from '../queries';

/**
 * Xodimlar › Jamoa (maket 16, `#/xodimlar`): bugungi holat kartalari va xodim kartochkalari —
 * haqiqiy `/users`; davomat sanoqlari namuna. Ish jadvali — `/staff/schedule`.
 */
export default function StaffPage() {
  const { t } = useTranslation('staff');
  const canManage = usePermission('users.manage');
  const team = useStaffTeam();
  const schedule = useStaffSchedule();
  return (
    <StaffLayout demo="demoTeam" count={team.data?.length}>
      {(edit) =>
        team.isPending || schedule.isPending ? (
          <Spinner label={t('loading')} />
        ) : team.isError ? (
          <ErrorState
            message={team.error.status === 403 ? t('forbidden') : errorMessage(team.error)}
            {...(team.error.requestId ? { requestId: team.error.requestId } : {})}
            {...(team.error.status === 403 ? {} : { onRetry: () => void team.refetch() })}
          />
        ) : (
          schedule.data && (
            <TeamView users={team.data} demo={schedule.data} canManage={canManage} onEdit={edit} />
          )
        )
      }
    </StaffLayout>
  );
}
