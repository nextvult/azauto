import type { CSSProperties } from 'react';
import type { PipelineStage } from '@/app/bootQueries';
import { Skeleton, SkeletonGroup } from '@/ui';

/** Kartochka skeletlari balandligi (px) — haqiqiy kartochkalar (2–3 qator, ~56–72) aralashmasi. */
const CARD_HEIGHTS = [72, 56, 72] as const;
const FALLBACK_COLUMNS = 4;

type Props = {
  /** Bosqichlar ma'lum bo'lsa ustunlar soni, nomi va rangi haqiqiy (siljish bo'lmaydi). */
  stages?: readonly PipelineStage[];
  stageName?: (s: PipelineStage) => string;
};

/**
 * Doska yuklanayotganda: haqiqiy `.deal-board`/`.deal-column` tuzilishi, kartochkalar o'rnida
 * skelet bloklari. Markazdagi spinner o'rniga — ma'lumot kelganda joylashuv sakramaydi.
 */
export function BoardSkeleton({ stages, stageName }: Props) {
  const cols: Array<{ id: string; title: string | null; color?: string }> =
    stages && stages.length > 0
      ? stages.map((s) => ({ id: s.id, title: stageName ? stageName(s) : null, color: s.color }))
      : Array.from({ length: FALLBACK_COLUMNS }, (_, i) => ({ id: String(i), title: null }));
  return (
    <SkeletonGroup className="deal-board deal-skeleton" gap={12} style={{ display: 'flex' }}>
      {cols.map((c, ci) => (
        <section
          key={c.id}
          className="deal-column"
          aria-hidden="true"
          style={c.color ? ({ '--stage-color': c.color } as CSSProperties) : undefined}
        >
          <header className="deal-column-head">
            <span className="deal-column-dot" />
            {c.title ? <h2>{c.title}</h2> : <Skeleton width="60%" height={14} />}
          </header>
          <div className="deal-list-scroll">
            <ul className="deal-list">
              {CARD_HEIGHTS.map((h, i) => (
                <li key={i}>
                  <Skeleton
                    shape="block"
                    height={CARD_HEIGHTS[(i + ci) % CARD_HEIGHTS.length] ?? h}
                    style={{ borderRadius: 'var(--radius-md)' }}
                  />
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}
    </SkeletonGroup>
  );
}

/** Ustun ichidagi qo'shimcha ro'yxat («Eskilar») yuklanayotganda — 2 ta kartochka skeleti. */
export function CardListSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup className="deal-list-scroll deal-skeleton" label={label} gap={6}>
      {CARD_HEIGHTS.slice(0, 2).map((h, i) => (
        <Skeleton key={i} shape="block" height={h} style={{ borderRadius: 'var(--radius-md)' }} />
      ))}
    </SkeletonGroup>
  );
}
