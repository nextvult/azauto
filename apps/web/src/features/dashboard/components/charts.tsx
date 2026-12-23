import type { ReactNode } from 'react';

// Kichik SVG grafiklar (maket `_oxir.html` dagi `sparkline()` va `donut()` algoritmi aynan).

/** Chiziqli mini-grafik: 100×32 viewBox, cho'zilgan (preserveAspectRatio none). Bezak. */
export function Sparkline({ values }: { values: readonly number[] }) {
  if (values.length < 2) return null;
  const w = 100;
  const h = 32;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const r = max - min || 1;
  const pts = values.map((y, i) => [
    (i / (values.length - 1)) * w,
    h - 2 - ((y - min) / r) * (h - 6),
  ]);
  const line = 'M' + pts.map(([x, y]) => `${x!.toFixed(2)} ${y!.toFixed(2)}`).join(' L');
  return (
    <svg
      className="db-spark"
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path className="db-spark__area" d={`${line} L100 32 L0 32Z`} />
      <path className="db-spark__line" d={line} />
    </svg>
  );
}

const DONUT_R = 15.9155;

/** Halqa diagramma: bo'laklar orasida 0,8 % tirqish (maket). Rang — CSS o'zgaruvchisi nomi. */
export function Donut({
  values,
  colors,
  children,
}: {
  values: readonly number[];
  colors: readonly string[];
  children?: ReactNode;
}) {
  const sum = values.reduce((a, b) => a + b, 0) || 1;
  const pcts = values.map((x) => (x / sum) * 100);
  const segs = pcts.map((p, i) => {
    const before = pcts.slice(0, i).reduce((a, b) => a + b, 0);
    const gap = p > 1.2 ? 0.8 : 0;
    return {
      key: i,
      color: colors[i % colors.length] ?? 'var(--color-chart-1)',
      dash: `${Math.max(p - gap, 0.1).toFixed(2)} ${(100 - p + gap).toFixed(2)}`,
      offset: (-before).toFixed(2),
    };
  });
  return (
    <div className="db-donut">
      <svg className="db-donut__svg" viewBox="0 0 36 36" aria-hidden="true" focusable="false">
        <circle className="db-donut__track" cx="18" cy="18" r={DONUT_R} />
        {segs.map((s) => (
          <circle
            key={s.key}
            cx="18"
            cy="18"
            r={DONUT_R}
            style={{ stroke: s.color }}
            strokeDasharray={s.dash}
            strokeDashoffset={s.offset}
          />
        ))}
      </svg>
      <div className="db-donut__center">{children}</div>
    </div>
  );
}
