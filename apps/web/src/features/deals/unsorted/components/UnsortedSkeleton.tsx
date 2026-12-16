import { Skeleton, SkeletonGroup } from '@/ui';

const ROWS = 8;

/**
 * «Yangi kelganlar» yuklanayotganda: haqiqiy `.unsorted-row` o'lchamidagi qatorlar (kanal doirasi,
 * ikki satr, amallar). Markazdagi spinner o'rniga — ro'yxat kelganda siljish bo'lmaydi.
 */
export function UnsortedSkeleton({ selectable }: { selectable: boolean }) {
  return (
    <SkeletonGroup gap={0}>
      {selectable && (
        <div className="unsorted-toolbar">
          <Skeleton width={16} height={16} />
          <Skeleton width={120} height={14} />
        </div>
      )}
      <ul className="unsorted-list">
        {Array.from({ length: ROWS }, (_, i) => (
          <li key={i} className="unsorted-list__item">
            <div className="unsorted-row">
              {selectable && <Skeleton width={16} height={16} />}
              <Skeleton shape="circle" width={30} />
              <div className="unsorted-row__main">
                <Skeleton width={i % 2 ? 180 : 220} height={14} style={{ maxWidth: '100%' }} />
                <Skeleton width={120} height={12} style={{ marginTop: 6 }} />
              </div>
              <div className="unsorted-row__actions">
                <Skeleton shape="block" width={260} height={28} />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </SkeletonGroup>
  );
}
