import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '@/auth/useAuth';
import { usePermission } from '@/auth/usePermission';
import { Attention } from './Attention';
import { NewTaskDialog, SystemStatusDialog } from './Dialogs';
import { KpiCards } from './KpiCards';
import { MyTasks } from './MyTasks';
import { dayIndex, zonedParts } from '../format';
import { DashIcon } from '../icons';
import {
  useClientCounts,
  useDashboardDemo,
  useDealBoard,
  useMyDoneTasks,
  useMyTaskBoard,
  useOpenComplaints,
  useUnsortedPreview,
} from '../queries';
import { useDashClock } from '../useDashClock';

type DialogKind = 'none' | 'system' | 'task';

/**
 * `/dashboard` mazmuni — Ish stoli (maket 01-ish-stoli): ko'rsatkichlar, mening vazifalarim va
 * «Hozir e'tibor kerak». Jamoa holati va statistika — `/dashboard/team`, `/dashboard/stats`.
 * Haqiqiy: vazifalar, navbat, shikoyatlar, doska. Sarlavha va tablar — `DashboardSection`.
 */
export function HomeView() {
  const { t } = useTranslation('dashboard');
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  // «Batafsil» — Tizim holati sahifasi (`/control/system`); ruxsat bo'lmasa oyna.
  const canSeeSystemPage = usePermission('analytics.read');
  const clock = useDashClock();
  const demo = useDashboardDemo().data;
  const taskBoard = useMyTaskBoard();
  const done = useMyDoneTasks();
  const dealBoard = useDealBoard();
  const unsorted = useUnsortedPreview();
  const complaints = useOpenComplaints();
  const counts = useClientCounts();
  const [dialog, setDialog] = useState<DialogKind>('none');
  const close = () => setDialog('none');

  // Yuqori paneldagi ogohlantirish belgisi `/dashboard#system-status` ga olib keladi.
  useEffect(() => {
    if (location.hash !== '#system-status') return;
    const el = document.getElementById('system-status');
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  }, [location.hash]);

  const nowParts = zonedParts(new Date(clock.now), clock.timeZone);
  const today = dayIndex(nowParts);
  const doneToday = (done.data?.items ?? []).filter(
    (x) =>
      x.status === 'DONE' &&
      x.completedAt &&
      dayIndex(zonedParts(new Date(x.completedAt), clock.timeZone)) === today,
  );

  const cols = taskBoard.data?.columns;
  const unsortedCount = dealBoard.data?.unsortedCount;
  const openDeals = dealBoard.data
    ? {
        count: dealBoard.data.stages.reduce((a, s) => a + s.count, 0),
        sum: dealBoard.data.stages.reduce((a, s) => a + (Number(s.sumUzs) || 0), 0),
      }
    : undefined;

  return (
    <>
      <KpiCards
        demo={demo}
        unsorted={unsortedCount}
        openDeals={openDeals}
        tasks={
          cols
            ? { overdue: cols.overdue.count, today: cols.today.count, doneToday: doneToday.length }
            : undefined
        }
      />

      <div className="db-grid-12">
        <MyTasks
          board={taskBoard}
          doneToday={doneToday}
          clock={clock}
          meName={user?.name}
          onNewTask={() => setDialog('task')}
        />
        <Attention
          unsorted={unsorted.data?.items}
          unsortedCount={unsortedCount}
          complaints={complaints.data?.items}
          complaintsCount={counts.data?.COMPLAINTS_OPEN}
          system={demo.system}
          clock={clock}
          onSystemDetails={() =>
            canSeeSystemPage ? navigate('/control/system') : setDialog('system')
          }
        />
      </div>

      <div className="db-section">
        <span>{t('team.section')}</span>
        <nav className="db-section__links" aria-label={t('pages.moreLabel')}>
          <Link to="/dashboard/team">
            {t('pages.teamMore')}
            <DashIcon name="chevronRight" />
          </Link>
          <Link to="/dashboard/stats">
            {t('pages.statsMore')}
            <DashIcon name="chevronRight" />
          </Link>
        </nav>
      </div>

      <SystemStatusDialog open={dialog === 'system'} onClose={close} system={demo.system} />
      <NewTaskDialog open={dialog === 'task'} onClose={close} />
    </>
  );
}

/** Ish stoli sarlavhasi ostidagi qisqa xulosa (sana, vazifalar, olinmaganlar). */
export function HomeSummary() {
  const { t } = useTranslation('dashboard');
  const clock = useDashClock();
  const cols = useMyTaskBoard().data?.columns;
  const unsortedCount = useDealBoard().data?.unsortedCount;
  const nowParts = zonedParts(new Date(clock.now), clock.timeZone);
  const weekdays = t('weekdays', { returnObjects: true }) as string[];
  const months = t('months', { returnObjects: true }) as string[];
  return t('summary', {
    date: t('dateLong', {
      weekday: weekdays[nowParts.weekday] ?? '',
      day: nowParts.day,
      month: months[nowParts.month - 1] ?? '',
    }),
    tasks: cols ? cols.today.count + cols.overdue.count : 0,
    unsorted: unsortedCount ?? 0,
  });
}
