import { SkeletonGroup, SkeletonTable } from '@/ui';

/**
 * `/products` yuklanayotganda: «Tovarlar ro'yxati» jadvali (~520 px) — haqiqiy blok sinfi va
 * balandligida, almashganda siljish yo'q. Filtr qatori sarlavha bilan birga darhol chiziladi.
 */
export function ProductsSkeleton() {
  return (
    <SkeletonGroup gap={0}>
      <div className="pd-section">
        <SkeletonTable rows={10} columns={7} rowHeight={40} />
      </div>
    </SkeletonGroup>
  );
}
