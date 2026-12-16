/**
 * Yuklanish skeletlari (silliqlik): haqiqiy mazmun tuzilishiga mos bo'sh shakllar. Guruh
 * (`ui-skeleton-group`) ~120 ms kechikib so'nib chiqadi — ma'lumot tez kelsa skelet miltillamaydi.
 * O'lchamlar inline (CSS byudjeti): mazmun bilan bir xil balandlik bering — almashganda siljish yo'q.
 * Guruh `role="status"` + `aria-busy`, ichidagi shakllar ekran o'qish moslamasidan yashirin.
 */
import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

type Size = number | string;

export type SkeletonProps = {
  width?: Size;
  /** Standart 12 px (matn qatori). */
  height?: Size;
  /** `circle` — avatar; `block` — karta/rasm (radius md). */
  shape?: 'line' | 'circle' | 'block';
  style?: CSSProperties;
};

/** Bitta shakl (bezak). Odatda guruh o'ramlari ichida ishlatiladi. */
export function Skeleton({ width, height, shape = 'line', style }: SkeletonProps) {
  const radius = shape === 'circle' ? '50%' : shape === 'block' ? 'var(--radius-md)' : undefined;
  return (
    <span
      className="ui-skeleton"
      aria-hidden="true"
      style={{
        width: shape === 'circle' ? (width ?? height ?? 32) : width,
        height: shape === 'circle' ? (height ?? width ?? 32) : height,
        borderRadius: radius,
        flex: 'none',
        ...style,
      }}
    />
  );
}

export type SkeletonGroupProps = {
  children: ReactNode;
  /** Ekran o'qish moslamasi matni (tarjima qilingan); berilmasa `common:loading`. */
  label?: string;
  /** Qatorlar orasidagi masofa (px). */
  gap?: number;
  className?: string;
  style?: CSSProperties;
};

/** Skeletlar guruhi: kechikib chiqish + `role="status"`. O'z shakllaringizni shu ichiga qo'ying. */
export function SkeletonGroup({ children, label, gap = 10, className, style }: SkeletonGroupProps) {
  const { t } = useTranslation('common');
  return (
    <div
      className={className ? `ui-skeleton-group ${className}` : 'ui-skeleton-group'}
      role="status"
      aria-busy="true"
      aria-label={label ?? t('loading')}
      style={{ gap, ...style }}
    >
      {children}
    </div>
  );
}

const WIDTHS = ['92%', '78%', '85%', '64%', '88%', '72%'];

export type SkeletonTextProps = { lines?: number; label?: string };
/** Matn paragrafi: `lines` qator, oxirgisi qisqaroq. */
export function SkeletonText({ lines = 3, label }: SkeletonTextProps) {
  return (
    <SkeletonGroup label={label} gap={8}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === lines - 1 ? '55%' : WIDTHS[i % WIDTHS.length]} />
      ))}
    </SkeletonGroup>
  );
}

export type SkeletonListProps = {
  rows?: number;
  /** Chapda avatar doirasi. */
  avatar?: boolean;
  /** Bitta qator balandligi (px) — haqiqiy qator bilan teng bering (virtual ro'yxat `estimateSize`). */
  rowHeight?: number;
  label?: string;
};
/** Ro'yxat (chat, vazifa, bildirishnoma qatorlari): [avatar] + ikki qator matn. */
export function SkeletonList({
  rows = 6,
  avatar = true,
  rowHeight = 56,
  label,
}: SkeletonListProps) {
  return (
    <SkeletonGroup label={label} gap={0}>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            height: rowHeight,
            padding: '0 12px',
          }}
        >
          {avatar && <Skeleton shape="circle" width={32} />}
          <div style={{ display: 'grid', gap: 6, flex: 1 }}>
            <Skeleton width={WIDTHS[i % WIDTHS.length]} height={12} />
            <Skeleton width="40%" height={10} />
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

export type SkeletonTableProps = {
  rows?: number;
  columns?: number;
  /** Qator balandligi (px) — `ui-table` qatori bilan teng (standart 44). */
  rowHeight?: number;
  /** Sarlavha qatori ham chizilsinmi. */
  header?: boolean;
  label?: string;
};
/** Jadval: sarlavha + `rows` qator, `columns` ustun. */
export function SkeletonTable({
  rows = 8,
  columns = 5,
  rowHeight = 44,
  header = true,
  label,
}: SkeletonTableProps) {
  const grid: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    alignItems: 'center',
    gap: 16,
    padding: '0 12px',
    borderBottom: '1px solid var(--color-border)',
  };
  return (
    <SkeletonGroup label={label} gap={0}>
      {header && (
        <div style={{ ...grid, height: 40 }}>
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} width="50%" height={10} />
          ))}
        </div>
      )}
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} style={{ ...grid, height: rowHeight }}>
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} width={WIDTHS[(r + c) % WIDTHS.length]} />
          ))}
        </div>
      ))}
    </SkeletonGroup>
  );
}

export type SkeletonCardsProps = {
  /** Kartalar soni (StatCard qatori, kanban kartalari). */
  count?: number;
  /** Karta balandligi (px). */
  height?: number;
  /** Ustunlar: son yoki CSS `grid-template-columns`. Standart — avtomatik (min 220 px). */
  columns?: number | string;
  label?: string;
};
/** Kartalar to'ri (`ui-card` ko'rinishida). */
export function SkeletonCards({ count = 4, height = 96, columns, label }: SkeletonCardsProps) {
  const template =
    typeof columns === 'number'
      ? `repeat(${columns}, minmax(0, 1fr))`
      : (columns ?? 'repeat(auto-fill, minmax(220px, 1fr))');
  return (
    <SkeletonGroup label={label} gap={12} style={{ gridTemplateColumns: template }}>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className="ui-card"
          style={{ height, padding: 16, display: 'grid', alignContent: 'start', gap: 10 }}
        >
          <Skeleton width="45%" height={10} />
          <Skeleton width="70%" height={18} />
          <Skeleton width="35%" height={10} />
        </div>
      ))}
    </SkeletonGroup>
  );
}

export type SkeletonPageProps = {
  /** Sahifa boshi (PageHeader) joyi. */
  header?: boolean;
  /** Asosiy qism: jadval (standart), ro'yxat yoki kartalar. */
  variant?: 'table' | 'list' | 'cards';
  label?: string;
};
/** Umumiy sahifa skeleti (marshrut kutilayotganda, sahifa birinchi so'rovi kelguncha). */
export function SkeletonPage({ header = true, variant = 'table', label }: SkeletonPageProps) {
  return (
    <SkeletonGroup label={label} gap={18}>
      {header && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 56 }}>
          <Skeleton shape="block" width={42} height={42} />
          <div style={{ display: 'grid', gap: 8, flex: 1 }}>
            <Skeleton width={220} height={18} />
            <Skeleton width={320} height={11} style={{ maxWidth: '70%' }} />
          </div>
        </div>
      )}
      <div className="ui-card" style={{ overflow: 'hidden' }}>
        {variant === 'cards' ? (
          <div style={{ padding: 16 }}>
            <SkeletonCards count={4} />
          </div>
        ) : variant === 'list' ? (
          <SkeletonList rows={7} />
        ) : (
          <SkeletonTable rows={8} />
        )}
      </div>
    </SkeletonGroup>
  );
}

export type SkeletonSectionProps = {
  /** Bosh qism balandligi (px): nom + izoh. Standart 72 (sozlama kartasi). */
  headHeight?: number;
  /** Qatorlar soni (yorliq + izoh + o'ngda boshqaruv). `body` berilsa e'tiborsiz. */
  rows?: number;
  /** Bitta qator balandligi (px). */
  rowHeight?: number;
  /** Qatorlar o'rniga yaxlit tana balandligi (px) — masalan forma yoki jadval bloki. */
  body?: number;
  /** Karta sinfi (feature ko'rinishi, masalan `settings-card`); standart `ui-card`. */
  className?: string;
};
/**
 * Bo'lim/karta skeleti: bosh (nom + izoh) va qatorlar yoki yaxlit tana. Bir nechtasini
 * `SkeletonGroup` ichiga qo'ying (`role="status"` guruhda). Balandliklarni haqiqiy kartaga teng bering.
 */
export function SkeletonSection({
  headHeight = 72,
  rows = 3,
  rowHeight = 56,
  body,
  className = 'ui-card',
}: SkeletonSectionProps) {
  const row: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    padding: '0 16px',
    borderTop: '1px solid var(--color-border)',
  };
  return (
    <div className={className} style={{ overflow: 'hidden' }}>
      <div style={{ ...row, borderTop: undefined, minHeight: headHeight }}>
        <div style={{ display: 'grid', gap: 8, flex: 1 }}>
          <Skeleton width={180} height={14} />
          <Skeleton width="55%" height={10} />
        </div>
      </div>
      {body !== undefined ? (
        <div style={{ height: body, padding: 16, borderTop: '1px solid var(--color-border)' }}>
          <Skeleton shape="block" width="100%" height="100%" />
        </div>
      ) : (
        Array.from({ length: rows }, (_, i) => (
          <div key={i} style={{ ...row, height: rowHeight }}>
            <div style={{ display: 'grid', gap: 6, flex: 1 }}>
              <Skeleton width={WIDTHS[i % WIDTHS.length]} height={12} style={{ maxWidth: 260 }} />
              <Skeleton width="35%" height={10} />
            </div>
            <Skeleton width={72} height={28} shape="block" />
          </div>
        ))
      )}
    </div>
  );
}
