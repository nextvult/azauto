import { usePipelineStagesQuery } from '@/app/bootQueries';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { Funnel, TeamTable } from './TeamAndFunnel';
import { useDashboardDemo, useDealBoard } from '../queries';
import { useDashClock } from '../useDashClock';

/**
 * `/dashboard/team` mazmuni — Jamoa: «Jamoa holati» (namuna) va «Savdo voronkasi» (bosqich sonlari
 * haqiqiy, `GET /deals/board`).
 */
export function TeamView() {
  const segment = useSegment();
  // «Jamoa holati» (xodimlar ish ko'rsatkichlari) — faqat xodimlarni ko'radigan rolga (`users.read`).
  const canSeeTeam = usePermission('users.read');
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
    <div className="db-grid-12">
      {canSeeTeam && <TeamTable team={demo.team} />}
      <Funnel stages={funnel} conversion={demo.conversion} wide={!canSeeTeam} />
    </div>
  );
}
