import { ANALYTICS_PRESETS, settingDefault } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { Can } from '@/auth/Can';
import { formatDate } from '@/lib/format';
import {
  Button,
  Chip,
  ErrorState,
  Input,
  PageHeader,
  Refreshing,
  Reveal,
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
  const activePreset = filter.from ? null : (filter.preset ?? DEFAULT_PRESET);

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
          <>
            {data?.asOf && (
              <span className="an-asof">
                {t('asOf', {
                  time: formatDate(data.asOf, {
                    locale: i18n.language,
                    timeZone,
                    style: 'datetime',
                  }),
                })}
              </span>
            )}
            <Can permission="analytics.manage">
              <Button
                variant="secondary"
                size="sm"
                loading={rebuild.isPending}
                disabled={!data}
                onClick={onRebuild}
              >
                {t('rebuild.button')}
              </Button>
            </Can>
          </>
        }
      >
        <div className="an-filters" role="group" aria-label={t('filters.label')}>
          <div className="ui-chips" role="group" aria-label={t('filters.period')}>
            {ANALYTICS_PRESETS.map((p) => (
              <Chip key={p} pressed={activePreset === p} onClick={() => setPreset(p)}>
                {t(`filters.presets.${p}`)}
              </Chip>
            ))}
          </div>
          <Input
            type="date"
            className="an-date"
            value={shown.from}
            aria-label={t('filters.from')}
            aria-invalid={rangeInvalid || undefined}
            onChange={(e) => setDate('from', e.target.value)}
          />
          <span aria-hidden="true">—</span>
          <Input
            type="date"
            className="an-date"
            value={shown.to}
            aria-label={t('filters.to')}
            aria-invalid={rangeInvalid || undefined}
            onChange={(e) => setDate('to', e.target.value)}
          />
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
        </div>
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
            <div className="an-grid">
              <Funnel report={data} />
              <Sources report={data} />
            </div>
            <Employees report={data} />
            <div className="an-grid">
              <Payments report={data} />
              <LostReasons report={data} />
            </div>
          </Reveal>
        </Refreshing>
      )}
    </div>
  );
}
