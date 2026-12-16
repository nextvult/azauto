import { useTranslation } from 'react-i18next';
import { usePipelineStagesQuery } from '@/app/bootQueries';
import { useSegment } from '@/app/segmentStore';
import { DashLayout } from '../components/DashLayout';
import { Funnel, TeamTable } from '../components/TeamAndFunnel';
import { useDashboardDemo, useDealBoard } from '../queries';
import { useDashClock } from '../useDashClock';

/**
 * `/dashboard/team` — Jamoa: «Jamoa holati» (namuna) va «Savdo voronkasi» (bosqich sonlari
 * haqiqiy, `GET /deals/board`).
 */
export default function DashboardTeamPage() {
  const { t } = useTranslation('dashboard');
  const segment = useSegment();
  const clock = useDashClock();
  const demo = useDashboardDemo().data;
  const dealBoard = useDealBoard();
  const stages = usePipelineStagesQuery(segment);

  const byStage = new Map(dealBoard.data?.stages.map((s) => [s.stageId, s.count]));
  const funnel =
    dealBoard.data && stages.data
      ? stages.data
          .filter((s) => byStage.has(s.id))
          .map((s) => ({
            id: s.id,
            name: clock.locale === 'ru' && s.nameRu ? s.nameRu : s.nameUz,
            count: byStage.get(s.id) ?? 0,
          }))
      : undefined;

  return (
    <DashLayout description={t('pages.teamHint')}>
      <div className="db-grid-12">
        <TeamTable team={demo.team} />
        <Funnel stages={funnel} conversion={demo.conversion} />
      </div>
    </DashLayout>
  );
}
