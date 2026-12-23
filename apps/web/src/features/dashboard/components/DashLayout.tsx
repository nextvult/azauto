import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, PageHeader, PageTabs, toast } from '@/ui';
import { DashIcon } from '../icons';
import { useDashboardDemo } from '../queries';
import { CheckFinderDialog } from './Dialogs';
import '../dashboard.css';

/**
 * Ish stoli sahifalarining umumiy qobig'i: amallar qatori va ichki
 * sahifa tablari «Ish stoli | Jamoa | Statistika» (har biri o'z marshruti).
 */
export function DashLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation('dashboard');
  const demo = useDashboardDemo().data;
  const [checkOpen, setCheckOpen] = useState(false);

  return (
    <div className="db-page">
      <PageHeader
        actions={
          <>
            <Badge variant="outline">{t('demoBadge')}</Badge>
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
      >
        <PageTabs
          label={t('pages.label')}
          items={[
            { to: '/dashboard', label: t('pages.home'), icon: <DashIcon name="dashboard" /> },
            { to: '/dashboard/team', label: t('pages.team'), icon: <DashIcon name="staff" /> },
            { to: '/dashboard/stats', label: t('pages.stats'), icon: <DashIcon name="chart" /> },
          ]}
        />
      </PageHeader>

      {children}

      <CheckFinderDialog
        open={checkOpen}
        onClose={() => setCheckOpen(false)}
        checks={demo.checks}
      />
    </div>
  );
}
