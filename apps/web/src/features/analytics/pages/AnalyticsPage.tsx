import { ANALYTICS_PRESETS, settingDefault, type AnalyticsPreset } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { Can } from '@/auth/Can';
import { formatDate } from '@/lib/format';
import {
  Button,
  ErrorState,
  FilterBar,
  Input,
  PageHeader,
  Refreshing,
  Reveal,
  Segmented,
  Select,
  SkeletonCards,
  SkeletonGroup,
  Skeleton,
  toast,
} from '@/ui';
import {
  Advice,
  Employees,
  Funnel,
  Kpis,
  LostReasons,
  Payments,
  Sources,
} from '../components/Sections';
import { DEFAULT_PRESET, isRangeValid, useAnalyticsFilter } from '../filter';
import { useAnalyticsReport, useAnalyticsUsers, useRebuildAnalytics } from '../queries';
import '../analytics.css';

const RANGE = 'range';
type Period = AnalyticsPreset | typeof RANGE;

/**
 * `/analytics` — Analitika (manba 05: 8, tz/09 7.3; faqat admin). Bitta sahifa: filtrlar (davr,
 * sana oralig'i, xodim), 4 ko'rsatkich, «Xulosa va maslahat», voronka, manbalar, xodimlar,
 * to'lov usullari, «Nega olmadi». Ma'lumot rollup'dan; `asOf` — yangilangan vaqt.
 */
export default function AnalyticsPage() {
  const { t, i18n } = useTranslation('analytics');
  const { filter, setPreset, setRange, setUser } = useAnalyticsFilter();
  const report = useAnalyticsReport(filter);
  const users = useAnalyticsUsers();
  const rebuild = useRebuildAnalytics();
  const timeZone =
    usePublicSettingsQuery().data?.['company.timezone'] ?? settingDefault('company.timezone');
  const data = report.data;

  // Sana maydonlari: noto'g'ri oraliq so'rovga ketmaydi (7.3.1), maydon qizil bo'ladi.
  const key = `${filter.from ?? ''}|${filter.to ?? ''}|${data?.period.from ?? ''}|${data?.period.to ?? ''}`;
  const [draft, setDraft] = useState({ key, from: '', to: '' });
  const shown = {
    from: draft.key === key && draft.from ? draft.from : (filter.from ?? data?.period.from ?? ''),
    to: draft.key === key && draft.to ? draft.to : (filter.to ?? data?.period.to ?? ''),
  };
  const rangeInvalid = !!shown.from && !!shown.to && !isRangeValid(shown.from, shown.to);
  const setDate = (k: 'from' | 'to', value: string) => {
    const next = { ...shown, [k]: value };
    setDraft({ key, ...next });
    if (isRangeValid(next.from, next.to)) setRange(next.from, next.to);
  };
  // Davr: tayyor variant yoki «Oraliq» (sana maydonlari faqat shunda ko'rinadi).
  const [rangeOpen, setRangeOpen] = useState(false);
  const period: Period = filter.from || rangeOpen ? RANGE : (filter.preset ?? DEFAULT_PRESET);
  const onPeriod = (v: Period) => {
    if (v === RANGE) {
      setRangeOpen(true);
      return;
    }
    setRangeOpen(false);
    setPreset(v);
  };
  const asOf = data?.asOf
    ? t('asOf', {
        time: formatDate(data.asOf, { locale: i18n.language, timeZone, style: 'datetime' }),
      })
    : undefined;

  const onRebuild = () => {
    if (!data) return;
    rebuild.mutate(
      { from: data.period.from, to: data.period.to },
      {
        onSuccess: () => toast.success(t('rebuild.queued')),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <div className="an-page">
      <PageHeader
        actions={
          <Can permission="analytics.manage">
            <Button
              variant="secondary"
              size="sm"
              loading={rebuild.isPending}
              disabled={!data}
              onClick={onRebuild}
              {...(asOf ? { title: asOf } : {})}
            >
              {t('rebuild.button')}
            </Button>
          </Can>
        }
      >
        <FilterBar label={t('filters.label')} className="an-filters">
          <Segmented<Period>
            label={t('filters.period')}
            value={period}
            onChange={onPeriod}
            options={[
              ...ANALYTICS_PRESETS.map((p) => ({ value: p, label: t(`filters.presets.${p}`) })),
              { value: RANGE, label: t('filters.presets.range') },
            ]}
          />
          {period === RANGE && (
            <span className="an-range">
              <Input
                type="date"
                className="an-date"
                value={shown.from}
                aria-label={t('filters.from')}
                aria-invalid={rangeInvalid || undefined}
                onChange={(e) => setDate('from', e.target.value)}
              />
              <span aria-hidden="true">–</span>
              <Input
                type="date"
                className="an-date"
                value={shown.to}
                aria-label={t('filters.to')}
                aria-invalid={rangeInvalid || undefined}
                onChange={(e) => setDate('to', e.target.value)}
              />
            </span>
          )}
          <Select
            className="an-user"
            aria-label={t('filters.user')}
            value={filter.userId ?? ''}
            onChange={(e) => setUser(e.target.value)}
            options={[
              { value: '', label: t('filters.allUsers') },
              ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name })),
            ]}
          />
          {rangeInvalid && (
            <span className="an-error" role="alert">
              {t('filters.badRange')}
            </span>
          )}
        </FilterBar>
      </PageHeader>

      {report.isPending ? (
        <SkeletonGroup gap={16}>
          <SkeletonCards count={4} height={104} />
          <Skeleton shape="block" height={180} />
          <Skeleton shape="block" height={260} />
        </SkeletonGroup>
      ) : report.isError || !data ? (
        <ErrorState
          message={report.error ? errorMessage(report.error) : undefined}
          onRetry={() => void report.refetch()}
        />
      ) : (
        <Refreshing busy={report.isPlaceholderData}>
          <Reveal className="an-body">
            <Kpis report={data} />
            <Advice report={data} />
            <Funnel report={data} />
            <Sources report={data} />
            <Employees report={data} />
            <Payments report={data} />
            <LostReasons report={data} />
          </Reveal>
        </Refreshing>
      )}
    </div>
  );
}
