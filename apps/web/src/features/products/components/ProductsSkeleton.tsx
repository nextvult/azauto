import { Skeleton, SkeletonGroup, SkeletonTable } from '@/ui';

/**
 * `/products` yuklanayotganda: 4 ko'rsatkich (122 px), filtr qatori (56 px) va «Tovarlar ro'yxati»
 * jadvali (~725 px) — haqiqiy bloklar sinflari va balandligida, almashganda siljish yo'q.
 */
export function ProductsSkeleton() {
  return (
    <SkeletonGroup gap={0}>
      <div className="pd-stats">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="pd-stat" style={{ minHeight: 122, gap: 12 }}>
            <Skeleton width="55%" height={12} />
            <Skeleton width="40%" height={26} />
            <Skeleton width="70%" height={10} />
          </div>
        ))}
      </div>
      <div className="pd-filters" style={{ minHeight: 56 }}>
        <Skeleton width={260} height={32} />
        <Skeleton width={150} height={32} />
        <Skeleton width={150} height={32} />
      </div>
      <div className="pd-section" style={{ minHeight: 725, overflow: 'hidden' }}>
        <div style={{ height: 57, display: 'flex', alignItems: 'center', padding: '0 16px' }}>
          <Skeleton width={180} height={14} />
        </div>
        <SkeletonTable rows={12} columns={7} rowHeight={48} />
      </div>
    </SkeletonGroup>
  );
}
