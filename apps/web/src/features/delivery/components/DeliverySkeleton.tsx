import { Skeleton, SkeletonGroup } from '@/ui';

/**
 * Ma'lumot kelguncha sahifa tuzilishi (haqiqiy bloklar klasslari va balandliklari bilan — almashganda
 * siljish yo'q). `works` — Usta ishlari, aks holda Yetkazishlar.
 */
export function DeliverySkeleton({ works, label }: { works: boolean; label: string }) {
  return (
    <SkeletonGroup label={label} gap={0} style={{ display: 'block' }}>
      {works ? (
        <>
          <Skeleton shape="block" height={330} style={{ marginBottom: 'var(--space-4)' }} />
          <Skeleton shape="block" height={92} style={{ marginBottom: 'var(--space-4)' }} />
          <Skeleton shape="block" height={593} />
        </>
      ) : (
        <>
          <div className="dl-grid4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} shape="block" height={124} />
            ))}
          </div>
          <Skeleton shape="block" height={56} style={{ marginBottom: 'var(--space-4)' }} />
          <Skeleton shape="block" height={39} style={{ marginBottom: 'var(--space-4)' }} />
          <div className="dl-two">
            <Skeleton shape="block" height={640} />
            <Skeleton shape="block" height={640} />
          </div>
        </>
      )}
    </SkeletonGroup>
  );
}
