import { Skeleton, SkeletonGroup } from '@/ui';

/** Ichki sahifa turlari: har biri o'z bloklari balandligida (1440 px da o'lchangan). */
export type ControlSkeletonVariant =
  'overview' | 'staff' | 'alerts' | 'interventions' | 'coach' | 'system';

const SECTION_HEIGHT: Record<Exclude<ControlSkeletonVariant, 'overview'>, number> = {
  staff: 517,
  alerts: 152,
  interventions: 316,
  coach: 559,
  system: 971,
};

/** `.cn-section` ko'rinishidagi bo'sh bo'lim: bosh (56 px) va qatorlar. */
function SectionSkeleton({ height }: { height: number }) {
  const rows = Math.max(1, Math.floor((height - 72) / 44));
  return (
    <div className="cn-section" style={{ minHeight: height, overflow: 'hidden' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '13px 16px' }}>
        <Skeleton shape="block" width={30} height={30} />
        <div style={{ display: 'grid', gap: 6, flex: 1 }}>
          <Skeleton width={160} height={14} />
          <Skeleton width="50%" height={10} />
        </div>
      </div>
      <div style={{ display: 'grid', gap: 28, padding: '12px 16px' }}>
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} width={i % 3 === 2 ? '75%' : '100%'} height={16} />
        ))}
      </div>
    </div>
  );
}

/** Hisobot kelguncha filtr ostidagi qism: sahifa turiga mos bloklar (CLS ≈ 0). */
export function ControlSkeleton({ variant }: { variant: ControlSkeletonVariant }) {
  if (variant !== 'overview') {
    return (
      <SkeletonGroup gap={0}>
        <SectionSkeleton height={SECTION_HEIGHT[variant]} />
      </SkeletonGroup>
    );
  }
  return (
    <SkeletonGroup gap={0}>
      <div className="cn-stats">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="cn-stat" style={{ minHeight: 124, gap: 12 }}>
            <Skeleton width="65%" height={12} />
            <Skeleton width="40%" height={26} />
            <Skeleton width="80%" height={10} />
          </div>
        ))}
      </div>
      <div className="cn-jumps">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="cn-stat" style={{ minHeight: 177, gap: 12 }}>
            <Skeleton shape="block" width={30} height={30} />
            <Skeleton width="60%" height={14} />
            <Skeleton width="90%" height={10} />
            <Skeleton width="70%" height={10} />
          </div>
        ))}
      </div>
    </SkeletonGroup>
  );
}
