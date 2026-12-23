import { useTranslation } from 'react-i18next';
import { fixed1 } from '../helpers';

// Grafiklar kutubxonasiz — toza SVG (maket `18-analitika.html` skriptidagi o'lchamlar aynan).

type Point = readonly [number, number];

function linePath(points: readonly Point[]): string {
  return points.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('');
}

/** KPI kichik chizig'i: 96×34, ichki chet 3, oxirgi nuqta doirachasi. */
export function Sparkline({
  values,
  small = false,
}: {
  values: readonly number[];
  small?: boolean;
}) {
  const W = 96;
  const H = 34;
  const p = 3;
  const mn = Math.min(...values);
  let mx = Math.max(...values);
  if (mx === mn) mx = mn + 1;
  const n = Math.max(values.length - 1, 1);
  const pts = values.map<Point>((y, i) => [
    p + (i * (W - 2 * p)) / n,
    H - p - ((y - mn) / (mx - mn)) * (H - 2 * p),
  ]);
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return null;
  const d = linePath(pts);
  return (
    <svg
      className={small ? 'an-spark an-spark--sm' : 'an-spark'}
      viewBox={`0 0 ${W} ${H}`}
      aria-hidden="true"
      focusable="false"
    >
      <path className="an-spark__area" d={`${d}L${last[0]} ${H}L${first[0]} ${H}Z`} />
      <path className="an-spark__line" d={d} />
      <circle className="an-spark__dot" cx={last[0]} cy={last[1]} r={2.4} />
    </svg>
  );
}

/** `raw` dan katta eng kichik 1·2·4·5 × 10ⁿ qadam. */
function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 4, 5, 10].find((m) => m * p >= raw) ?? 10) * p;
}

type DailyChartProps = {
  current: readonly number[];
  previous: readonly number[];
  /** X o'qi belgilari (kun raqami yoki oy), har nuqtaga bittadan. */
  labels: readonly string[];
  /** Nuqta izohi (tooltip): «12-dekabr» kabi to'liq nom. */
  titles: readonly string[];
  axisLabel: string;
  /** Oxirgi nuqta — bugun (kun hali tugamagan): ajratib ko'rsatiladi. */
  lastIsToday: boolean;
};

/** Kunlik savdo: 760×300, Y 0–16 mln (4 qadam), joriy davr maydoni + oldingi davr uzuk chizig'i. */
export function DailyChart({
  current,
  previous,
  labels,
  titles,
  axisLabel,
  lastIsToday,
}: DailyChartProps) {
  const { t } = useTranslation('analytics');
  const W = 760;
  const H = 300;
  const L = 46;
  const R = 14;
  const T = 22;
  const B = 44;
  const peak = Math.max(...current, ...previous, 1);
  // Y o'qi: 4 ta «yumaloq» qadam (4, 5, 10, 20, 50, 100 …) — katta davrda ham to'r siyrak.
  const step = niceStep(Math.max(16, peak) / 4);
  const ymax = Math.ceil(Math.max(16, peak) / step) * step;
  const n = Math.max(current.length - 1, 1);
  // Bitta nuqta — o'rtada.
  const X = (i: number) => (current.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / n);
  // Ko'p nuqtada har belgi yozilmaydi (bir-biriga minmasin): ~16 tagacha.
  const every = Math.max(1, Math.ceil(current.length / 16));
  const Y = (v: number) => T + (1 - v / ymax) * (H - T - B);
  const grid: number[] = [];
  for (let g = 0; g <= ymax; g += step) grid.push(g);
  const toPts = (a: readonly number[]) => a.map<Point>((v, i) => [X(i), Y(v)]);
  const cur = toPts(current);
  const prev = toPts(previous);
  const lastIdx = current.length - 1;
  const best = current.indexOf(Math.max(...current));
  const bx = X(best);
  const by = Y(current[best] ?? 0);

  return (
    <svg
      className="an-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={t('daily.chartLabel')}
    >
      {grid.map((g) => (
        <g key={g}>
          <line
            className={g ? 'an-chart__grid' : 'an-chart__zero'}
            x1={L}
            x2={W - R}
            y1={Y(g)}
            y2={Y(g)}
          />
          <text x={L - 8} y={Y(g) + 4} textAnchor="end">
            {g}
          </text>
        </g>
      ))}
      <text className="an-chart__axis" x={4} y={10} textAnchor="start">
        {t('daily.unit')}
      </text>
      {current.map((_, i) =>
        i % every === 0 || i === lastIdx ? (
          <text
            key={i}
            className={lastIsToday && i === lastIdx ? 'an-chart__today' : undefined}
            x={X(i)}
            y={H - 26}
            textAnchor="middle"
          >
            {labels[i]}
          </text>
        ) : null,
      )}
      <text className="an-chart__axis" x={(L + W - R) / 2} y={H - 4} textAnchor="middle">
        {axisLabel}
      </text>
      <path
        className="an-chart__area"
        d={`${linePath(cur)}L${X(lastIdx)} ${Y(0)}L${X(0)} ${Y(0)}Z`}
      />
      <path className="an-chart__prev" d={linePath(prev)} />
      <path className="an-chart__line" d={linePath(cur)} />
      {current.map((v, i) => (
        <circle
          key={i}
          className={i === best ? 'an-chart__best' : 'an-chart__dot'}
          cx={X(i)}
          cy={Y(v)}
          r={i === best ? 5 : 3.4}
        />
      ))}
      {/* Izoh (tooltip) uchun kattaroq, ko'rinmas nishon: 3,4 px nuqtaga sichqonchani tekkizish qiyin. */}
      {current.map((v, i) => (
        <circle key={`hit-${i}`} className="an-chart__hit" cx={X(i)} cy={Y(v)} r={12}>
          <title>
            {t('daily.point', {
              day: titles[i] ?? '',
              value: fixed1(v),
              previous: fixed1(previous[i] ?? 0),
            })}
          </title>
        </circle>
      ))}
      <rect className="an-chart__label-bg" x={bx - 38} y={by - 28} width={76} height={19} rx={5} />
      <text className="an-chart__label" x={bx} y={by - 15} textAnchor="middle">
        {t('daily.mln', { value: fixed1(current[best] ?? 0) })}
      </text>
    </svg>
  );
}
