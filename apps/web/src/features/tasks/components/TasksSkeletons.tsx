import { TASK_COLUMNS, type TaskColumn } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Skeleton, SkeletonGroup } from '@/ui';

/**
 * Vazifalar sahifalarining yuklanish skeletlari (silliqlik): haqiqiy ustun/qator klasslari bilan
 * chiziladi — ramka, chap rangli chiziq va balandliklar (ustun boshi 69 px, qator 63 px) mazmun
 * bilan bir xil, shuning uchun ma'lumot kelganda sahifa siljimaydi.
 */

const TEXT_WIDTHS = ['46%', '58%', '38%', '52%'];

function CardRow({ i }: { i: number }) {
  return (
    <div className="task-card" data-skeleton="" style={{ minHeight: 63 }}>
      <Skeleton shape="circle" width={20} />
      <div className="task-card__main" style={{ display: 'grid', gap: 8 }}>
        <Skeleton width={TEXT_WIDTHS[i % TEXT_WIDTHS.length]} height={13} />
        <Skeleton width="28%" height={10} />
      </div>
      <Skeleton width={64} height={12} />
      <Skeleton shape="circle" width={28} />
    </div>
  );
}

function ColumnShell({ column, rows }: { column?: TaskColumn; rows: number }) {
  return (
    <div className={column ? 'tasks-column' : 'tasks-column tasks-done'} data-column={column}>
      {column && (
        <div className="tasks-column__head">
          <Skeleton shape="block" width={30} height={30} />
          <div style={{ display: 'grid', gap: 8, flex: 1 }}>
            <Skeleton width={140} height={14} />
            <Skeleton width={220} height={10} />
          </div>
        </div>
      )}
      <div className="tasks-column__list">
        {Array.from({ length: rows }, (_, i) => (
          <CardRow key={i} i={i} />
        ))}
      </div>
    </div>
  );
}

/** `/tasks` doskasi: uch ustun (muddati o'tgan, bugun, keyingi). */
export function TaskBoardSkeleton() {
  const { t } = useTranslation('tasks');
  return (
    <SkeletonGroup label={t('common:loading')} gap={16} className="tasks-board">
      {TASK_COLUMNS.map((col, i) => (
        <ColumnShell key={col} column={col} rows={i === 1 ? 2 : 4} />
      ))}
    </SkeletonGroup>
  );
}

/** `/tasks/done`: bitta ustun, qatorlar. */
export function TaskDoneSkeleton() {
  const { t } = useTranslation('tasks');
  return (
    <SkeletonGroup label={t('common:loading')} gap={0}>
      <ColumnShell rows={6} />
    </SkeletonGroup>
  );
}

/** `/tasks/team`: «Xodimlar bo'yicha muddati o'tganlar» kartasi (qator 47 px). */
export function TaskTeamSkeleton() {
  const { t } = useTranslation('tasks');
  return (
    <SkeletonGroup label={t('common:loading')} gap={0}>
      <div className="tasks-side-card">
        <div className="tasks-side-card__head">
          <Skeleton width={18} height={18} />
          <Skeleton width={200} height={14} />
        </div>
        <div className="tasks-side-card__body tasks-owner-list">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="tasks-owner" style={{ minHeight: 47 }}>
              <Skeleton shape="circle" width={28} />
              <div className="tasks-owner__main" style={{ display: 'grid', gap: 6 }}>
                <Skeleton width={TEXT_WIDTHS[i % TEXT_WIDTHS.length]} height={12} />
                <Skeleton width="100%" height={4} />
              </div>
              <Skeleton width={20} height={14} />
            </div>
          ))}
        </div>
      </div>
    </SkeletonGroup>
  );
}

/** Vazifa oynasi (tahrir) vazifa yuklanguncha: forma maydonlari shaklida (yorliq + maydon). */
export function TaskFormSkeleton() {
  const { t } = useTranslation('tasks');
  return (
    <SkeletonGroup label={t('common:loading')} gap={16}>
      <Skeleton shape="block" width="100%" height={40} />
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ display: 'grid', gap: 6 }}>
          <Skeleton width={90} height={11} />
          <Skeleton shape="block" width="100%" height={42} />
        </div>
      ))}
      <div style={{ display: 'grid', gap: 6 }}>
        <Skeleton width={90} height={11} />
        <Skeleton shape="block" width="100%" height={84} />
      </div>
    </SkeletonGroup>
  );
}
