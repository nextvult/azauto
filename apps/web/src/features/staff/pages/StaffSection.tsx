import { useLocation } from 'react-router';
import { StaffLayout } from '../components/StaffLayout';
import { ScheduleTab, TeamTab } from '../components/StaffViews';
import { useStaffTeam } from '../queries';

/**
 * Xodimlar bo'limi (`/staff`, `/staff/schedule`) — ikkala marshrut SHU komponentni beradi
 * (`StaffPage`, `StaffSchedulePage` qayta eksport qiladi): tab almashganda sarlavha va tablar qayta
 * mount bo'lmaydi, faqat pastki mazmun almashadi. Jadval sahifasi `/users` ni so'ramaydi, lekin
 * keshda bo'lsa «Jamoa» tabidagi sanoq qoladi (tab kengligi sakramaydi).
 */
export default function StaffSection() {
  const schedule = /\/schedule\/?$/.test(useLocation().pathname);
  const team = useStaffTeam(!schedule);
  return (
    <StaffLayout demo={schedule ? 'demo' : 'demoTeam'} count={team.data?.length}>
      {(edit) => (schedule ? <ScheduleTab key="schedule" /> : <TeamTab key="team" onEdit={edit} />)}
    </StaffLayout>
  );
}
