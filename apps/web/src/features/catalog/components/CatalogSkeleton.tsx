import { Skeleton, SkeletonGroup } from '@/ui';

/**
 * Bo'lim skeleti (`.ct-section` ko'rinishida): bosh (ikonka + nom + izoh) va tana. `height` —
 * haqiqiy bo'lim balandligi (1440 px da o'lchangan): mazmun kelganda siljish bo'lmaydi.
 */
function SectionSkeleton({
  height,
  rows,
  className = 'ct-section',
}: {
  height: number;
  rows: number;
  className?: string;
}) {
  return (
    <div className={className} style={{ minHeight: height, overflow: 'hidden' }}>
      <div className="ct-section__head">
        <Skeleton shape="block" width={30} height={30} />
        <div style={{ display: 'grid', gap: 6, flex: 1 }}>
          <Skeleton width={140} height={14} />
          <Skeleton width="45%" height={10} />
        </div>
      </div>
      <div style={{ display: 'grid', gap: 18, padding: 16 }}>
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} width={i % 3 === 2 ? '60%' : '100%'} height={i === 0 ? 40 : 14} />
        ))}
      </div>
    </div>
  );
}

/** `/catalog`: «1. Qidiruv» (257 px) + «2. Natijalar» (jadval, ~442 px). */
export function CatalogSkeleton() {
  return (
    <SkeletonGroup gap={0}>
      <SectionSkeleton className="ct-section ct-mb" height={257} rows={3} />
      <SectionSkeleton height={442} rows={8} />
    </SkeletonGroup>
  );
}

/** `/catalog/item/:id`: «Tanlangan kolodka» (chizma, kodlar, narx; ~630 px). */
export function CatalogItemSkeleton() {
  return (
    <SkeletonGroup gap={0}>
      <SectionSkeleton className="ct-section ct-detail" height={630} rows={10} />
    </SkeletonGroup>
  );
}
