import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { Reveal } from '@/ui';
import { DashLayout } from '../components/DashLayout';
import { HomeSummary, HomeView } from '../components/HomeView';
import { StatsView } from '../components/StatsView';
import { TeamView } from '../components/TeamView';

type View = 'home' | 'team' | 'stats';

/**
 * Ish stoli bo'limi (`/dashboard`, `/dashboard/team`, `/dashboard/stats`) — uchala marshrut SHU
 * komponentni beradi (`DashboardPage`, `DashboardTeamPage`, `DashboardStatsPage` uni qayta
 * eksport qiladi). Router bir xil komponentni qayta yaratmaydi: tab almashganda sarlavha va tablar
 * joyida qoladi (qayta mount yo'q), faqat pastki mazmun yumshoq almashadi (`Reveal`).
 */
export default function DashboardSection() {
  const { t } = useTranslation('dashboard');
  const { pathname } = useLocation();
  const view: View = /\/team\/?$/.test(pathname)
    ? 'team'
    : /\/stats\/?$/.test(pathname)
      ? 'stats'
      : 'home';
  return (
    <DashLayout
      description={
        view === 'home' ? (
          <HomeSummary />
        ) : (
          t(view === 'team' ? 'pages.teamHint' : 'pages.statsHint')
        )
      }
    >
      <Reveal key={view}>
        {view === 'home' ? <HomeView /> : view === 'team' ? <TeamView /> : <StatsView />}
      </Reveal>
    </DashLayout>
  );
}
