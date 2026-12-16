import { Skeleton, SkeletonGroup } from '@/ui';

/** Ichki sahifa turlari: har biri o'z bloklari joylashuvida (1440 px da o'lchangan balandliklar). */
export type AnalyticsSkeletonVariant = 'overview' | 'sales' | 'funnel' | 'staff';

/** `.an-card` ko'rinishidagi bo'sh karta: bosh (ikonka + nom + izoh) va bir necha qator. */
function CardSkeleton({
  span,
  height,
  rows,
  className = '',
}: {
  span?: string;
  height: number;
  rows: number;
  className?: string;
}) {
  return (
    <div
      className={`an-card ${span ?? ''} ${className}`}
      style={{ minHeight: height, overflow: 'hidden' }}
    >
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 16 }}>
        <Skeleton shape="block" width={30} height={30} />
        <div style={{ display: 'grid', gap: 6, flex: 1 }}>
          <Skeleton width="35%" height={14} />
          <Skeleton width="60%" height={10} />
        </div>
      </div>
      <div style={{ display: 'grid', gap: 16, padding: '8px 16px 16px' }}>
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} width={i % 3 === 2 ? '70%' : '100%'} height={i % 3 === 0 ? 18 : 10} />
        ))}
      </div>
    </div>
  );
}

/** Hisobot kelguncha filtr ostidagi qism: sahifa turiga mos bloklar (CLS ≈ 0). */
export function AnalyticsSkeleton({ variant }: { variant: AnalyticsSkeletonVariant }) {
  if (variant === 'overview') {
    return (
      <SkeletonGroup gap={0}>
        <div className="an-kpis">
          {Array.from({ length: 4 }, (_, i) => (
            <CardSkeleton key={i} height={211} rows={3} />
          ))}
        </div>
        <CardSkeleton className="an-insights-card" height={243} rows={5} />
        <div className="an-jumps">
          {Array.from({ length: 3 }, (_, i) => (
            <CardSkeleton key={i} height={160} rows={2} />
          ))}
        </div>
      </SkeletonGroup>
    );
  }
  return (
    <SkeletonGroup gap={0}>
      <div className="an-grid">
        {variant === 'sales' && (
          <>
            <CardSkeleton span="an-span-8" height={457} rows={12} />
            <CardSkeleton span="an-span-4" height={457} rows={12} />
          </>
        )}
        {variant === 'funnel' && (
          <>
            <CardSkeleton span="an-span-5" height={517} rows={12} />
            <CardSkeleton span="an-span-7" height={517} rows={12} />
            <CardSkeleton span="an-span-12" height={431} rows={9} />
          </>
        )}
        {variant === 'staff' && <CardSkeleton span="an-span-12" height={442} rows={10} />}
      </div>
    </SkeletonGroup>
  );
}
