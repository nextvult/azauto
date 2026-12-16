import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import {
  Badge,
  ErrorState,
  Input,
  PageHeader,
  PageTabs,
  Refreshing,
  Reveal,
  Select,
  toast,
} from '@/ui';
import type { AnalyticsReport } from '../demo';
import { isValidRange, PERIODS, rangeLabel } from '../helpers';
import { AnIcon } from '../icons';
import { useAnalyticsReport } from '../queries';
import { SEGMENTS, useAnalyticsFilter, type AnalyticsFilter } from '../useAnalyticsFilter';
import { AnalyticsSkeleton, type AnalyticsSkeletonVariant } from './AnalyticsSkeleton';
import { Segment } from './Segment';
import '../analytics.css';

export type AnalyticsView = {
  data: AnalyticsReport;
  filter: AnalyticsFilter;
  /** «1–15 dekabr» */
  range: string;
  /** «1–15 dekabr, Dona · Bekzod Rahimov» */
  context: string;
};

/**
 * Analitika ichki sahifalarining umumiy qobig'i: sarlavha, «Analitika | Xodim nazorati»
 * tablari, ichki sahifa tablari va filtr (URL query'da — sahifadan sahifaga o'tganda saqlanadi).
 */
export function AnalyticsLayout({
  skeleton,
  children,
}: {
  /** Hisobot kelguncha qaysi joylashuv skeleti chizilsin (sahifa bloklariga mos). */
  skeleton: AnalyticsSkeletonVariant;
  children: (view: AnalyticsView) => ReactNode;
}) {
  const { t } = useTranslation('analytics');
  const { search } = useLocation();
  const { filter, setPeriod, setRange, setStaff, setSegment } = useAnalyticsFilter();

  // Sana maydonlari: noto'g'ri oraliq URL'ga yozilmaydi (oxirgi to'g'risi qoladi).
  const rangeKey = `${filter.from}|${filter.to}`;
  const [draft, setDraft] = useState({ key: rangeKey, from: filter.from, to: filter.to });
  if (draft.key !== rangeKey) setDraft({ key: rangeKey, from: filter.from, to: filter.to });

  const query = useMemo(
    () => ({
      from: filter.from,
      to: filter.to,
      staffId: filter.staffId || null,
      segment: filter.segment,
    }),
    [filter.from, filter.to, filter.staffId, filter.segment],
  );
  const report = useAnalyticsReport(query);
  const data = report.data;

  // Yozish paytida (har raqamda) xabar chiqmaydi: to'g'ri oraliq darhol qo'llanadi, noto'g'risi
  // maydon qizil bo'lib turadi va xabar faqat maydondan chiqqanda — bir marta.
  const draftValid = isValidRange(draft.from, draft.to);
  const setDate = (key: 'from' | 'to', value: string) => {
    const next = { ...draft, [key]: value };
    setDraft(next);
    if (isValidRange(next.from, next.to)) setRange(next.from, next.to);
  };
  const checkDates = () => {
    if (!draftValid) toast.error(t('filters.badRange'));
  };

  const range = rangeLabel(t, filter.from, filter.to);
  const staffName = data?.staff.find((s) => s.id === filter.staffId)?.name;
  const context = `${range}, ${t(`filters.${filter.segment}`)}${staffName ? ` · ${staffName}` : ''}`;

  return (
    <div className="an-page">
      <PageHeader
        icon={<AnIcon name="analytics" />}
        title={
          <>
            {t('title')}{' '}
            <span className="an-demo" title={t('demoHint')}>
              <Badge tone="warning">{t('demoBadge')}</Badge>
            </span>
          </>
        }
        description={t('description')}
        actions={
          data && (
            <span className="an-updated">
              <AnIcon name="clock" />
              {t('updated', { time: data.updatedAt })}
            </span>
          )
        }
      />

      <PageTabs
        label={t('sections.label')}
        items={[
          {
            to: '/analytics',
            end: false,
            label: t('sections.analytics'),
            icon: <AnIcon name="analytics" />,
          },
          { to: '/control', end: false, label: t('sections.control'), icon: <AnIcon name="eye" /> },
        ]}
      />
      <PageTabs
        label={t('pages.label')}
        items={[
          { to: `/analytics${search}`, label: t('pages.overview'), icon: <AnIcon name="chart" /> },
          {
            to: `/analytics/sales${search}`,
            label: t('pages.sales'),
            icon: <AnIcon name="money" />,
          },
          {
            to: `/analytics/funnel${search}`,
            label: t('pages.funnel'),
            icon: <AnIcon name="filter" />,
          },
          {
            to: `/analytics/staff${search}`,
            label: t('pages.staff'),
            icon: <AnIcon name="staff" />,
          },
        ]}
      />

      <div className="an-filters" role="group" aria-label={t('filters.label')}>
        <span className="an-filters__label">
          <AnIcon name="filter" />
          {t('filters.label')}
        </span>
        <span className="an-filters__group">
          <span className="an-filters__name" aria-hidden="true">
            {t('filters.period')}
          </span>
          <Segment
            label={t('filters.period')}
            items={PERIODS.map((p) => ({ value: p, label: t(`filters.${p}`) }))}
            value={filter.period}
            onChange={setPeriod}
          />
        </span>
        <span className="an-filters__dates">
          <span>{t('filters.from')}</span>
          <Input
            type="date"
            className="an-input-sm"
            value={draft.from}
            min="2000-01-01"
            max="2099-12-31"
            aria-label={t('filters.fromLabel')}
            aria-invalid={draftValid ? undefined : true}
            onChange={(e) => setDate('from', e.target.value)}
            onBlur={checkDates}
          />
          <span>{t('filters.to')}</span>
          <Input
            type="date"
            className="an-input-sm"
            value={draft.to}
            min="2000-01-01"
            max="2099-12-31"
            aria-label={t('filters.toLabel')}
            aria-invalid={draftValid ? undefined : true}
            onChange={(e) => setDate('to', e.target.value)}
            onBlur={checkDates}
          />
        </span>
        <span className="an-filters__sep" aria-hidden="true" />
        <span className="an-filters__group">
          <span className="an-filters__name" aria-hidden="true">
            {t('filters.staff')}
          </span>
          <Select
            className="an-input-sm an-filters__select"
            aria-label={t('filters.staff')}
            value={filter.staffId}
            onChange={(e) => setStaff(e.target.value)}
            options={[
              { value: '', label: t('filters.allStaff') },
              ...(data?.staff ?? []).map((s) => ({ value: s.id, label: s.name })),
            ]}
          />
        </span>
        <span className="an-filters__sep" aria-hidden="true" />
        <span className="an-filters__group">
          <span className="an-filters__name" aria-hidden="true">
            {t('filters.segment')}
          </span>
          <Segment
            label={t('filters.segment')}
            items={SEGMENTS.map((s) => ({ value: s, label: t(`filters.${s}`) }))}
            value={filter.segment}
            onChange={setSegment}
          />
        </span>
      </div>

      {report.isPending ? (
        <AnalyticsSkeleton variant={skeleton} />
      ) : report.isError || !data ? (
        <ErrorState onRetry={() => void report.refetch()} />
      ) : (
        // Filtr almashganda eski raqamlar ko'rinib turadi, ustida yengil «yangilanmoqda» belgisi.
        <Refreshing busy={report.isPlaceholderData}>
          {/* Kalit — ichki ko'rinish: tab almashganda yangi mazmun yumshoq kiradi, filtrda esa yo'q. */}
          <Reveal key={skeleton}>{children({ data, filter, range, context })}</Reveal>
        </Refreshing>
      )}
    </div>
  );
}
