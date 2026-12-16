import { useTranslation } from 'react-i18next';
import { usePipelineStagesQuery } from '@/app/bootQueries';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { Funnel, TeamTable } from './TeamAndFunnel';
import { zonedParts } from '../format';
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
  const { t } = useTranslation('dashboard');
  const clock = useDashClock();
  // Sana — haqiqiy «bugun» (kompaniya vaqt zonasida), sarlavhadagi sana bilan bir xil (F-18).
  const months = t('months', { returnObjects: true }) as string[];
  const dayMonth = (ms: number) => {
    const p = zonedParts(new Date(ms), clock.timeZone);
    return t('dayMonth', { day: p.day, month: months[p.month - 1] ?? '' });
  };
  const dates = {
    today: dayMonth(clock.now),
    week: t('dateRange', { from: dayMonth(clock.now - 6 * 86_400_000), to: dayMonth(clock.now) }),
  };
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
      {canSeeTeam && <TeamTable team={demo.team} dates={dates} />}
      <Funnel stages={funnel} conversion={demo.conversion} wide={!canSeeTeam} />
    </div>
  );
}
