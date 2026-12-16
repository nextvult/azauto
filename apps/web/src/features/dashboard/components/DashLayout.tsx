import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/auth/useAuth';
import { Badge, Button, PageHeader, PageTabs, toast } from '@/ui';
import { firstName, zonedParts } from '../format';
import { DashIcon } from '../icons';
import { useDashboardDemo } from '../queries';
import { useDashClock } from '../useDashClock';
import { CheckFinderDialog } from './Dialogs';
import '../dashboard.css';

/**
 * Ish stoli sahifalarining umumiy qobig'i: salomlashuv sarlavhasi (amallar bilan) va ichki
 * sahifa tablari «Ish stoli | Jamoa | Statistika» (har biri o'z marshruti).
 */
export function DashLayout({
  description,
  children,
}: {
  description: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation('dashboard');
  const { user } = useAuth();
  const clock = useDashClock();
  const demo = useDashboardDemo().data;
  const [checkOpen, setCheckOpen] = useState(false);

  const hour = zonedParts(new Date(clock.now), clock.timeZone).hour;
  const greetKey = hour < 12 ? 'greeting.morning' : hour < 18 ? 'greeting.day' : 'greeting.evening';

  return (
    <div className="db-page">
      <PageHeader
        icon={<DashIcon name="dashboard" />}
        title={
          <>
            {t(greetKey, { name: firstName(user?.name) })}{' '}
            <Badge variant="outline" label={t('demoHint')}>
              {t('demoBadge')}
            </Badge>
          </>
        }
        description={description}
        actions={
          <>
            <Button onClick={() => setCheckOpen(true)}>
              <DashIcon name="receipt" className="ui-icon" />
              {t('actions.findCheck')}
            </Button>
            <Button onClick={() => toast.info(t('actions.chatAnalysisSoon'))}>
              <DashIcon name="chart" className="ui-icon" />
              {t('actions.chatAnalysis')}
            </Button>
            {/* AI integratsiyasi oxirgi bosqichda: tugma o'chiq, soxta «bajarildi» xabari yo'q (F-11). */}
            <span title={t('actions.aiTasksSoon')}>
              <Button variant="primary" disabled aria-describedby="db-ai-soon">
                <DashIcon name="robot" className="ui-icon" />
                {t('actions.aiTasks')}
              </Button>
              <span id="db-ai-soon" className="ui-visually-hidden">
                {t('actions.aiTasksSoon')}
              </span>
            </span>
          </>
        }
      />

      <PageTabs
        label={t('pages.label')}
        items={[
          { to: '/dashboard', label: t('pages.home'), icon: <DashIcon name="dashboard" /> },
          { to: '/dashboard/team', label: t('pages.team'), icon: <DashIcon name="staff" /> },
          { to: '/dashboard/stats', label: t('pages.stats'), icon: <DashIcon name="chart" /> },
        ]}
      />

      {children}

      <CheckFinderDialog
        open={checkOpen}
        onClose={() => setCheckOpen(false)}
        checks={demo.checks}
      />
    </div>
  );
}
