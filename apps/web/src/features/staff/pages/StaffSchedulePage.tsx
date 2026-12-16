import { useTranslation } from 'react-i18next';
import { Spinner } from '@/ui';
import { ScheduleView } from '../components/ScheduleView';
import { StaffLayout } from '../components/StaffLayout';
import { useStaffSchedule } from '../queries';

/** Xodimlar › Ish jadvali (`/staff/schedule`): haftalik/oylik jadval — namuna ma'lumot. */
export default function StaffSchedulePage() {
  const { t } = useTranslation('staff');
  const schedule = useStaffSchedule();
  return (
    <StaffLayout demo="demo">
      {() =>
        schedule.data ? <ScheduleView demo={schedule.data} /> : <Spinner label={t('loading')} />
      }
    </StaffLayout>
  );
}
