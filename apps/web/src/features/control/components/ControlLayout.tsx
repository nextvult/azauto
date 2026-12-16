import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { usePermission } from '@/auth/usePermission';
import {
  Badge,
  Button,
  ErrorState,
  Input,
  PageHeader,
  PageTabs,
  Refreshing,
  Reveal,
  Select,
} from '@/ui';
import { DEMO_CONTROL, type ControlPeriod, type ControlReport } from '../demo';
import { dayLabel } from '../helpers';
import { CtIcon } from '../icons';
import { useControlReport } from '../queries';
import { ControlSkeleton, type ControlSkeletonVariant } from './ControlSkeleton';
import { IncomingCallDemo } from './Overlays';
import { Segment } from './Segment';
import '../control.css';

const PERIODS: readonly ControlPeriod[] = ['today', 'yesterday', 'week'];
const DAY_MS = 86_400_000;

function shiftDay(day: string, delta: number): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + delta * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export type ControlView = {
  data: ControlReport;
  staffId: string;
  staffRows: ControlReport['staff'];
  alerts: ControlReport['alerts'];
  coach: ControlReport['coach'];
  warnCount: number;
};

/**
 * Filtr URL query'da (`?period=week`, `?date=2026-12-10`, `&staff=…`): ichki sahifalar orasida
 * o'tganda, F5 va «orqaga» da saqlanadi. Standart (bugun, hamma xodimlar) URL'ga yozilmaydi.
 */
function useControlFilter() {
  const [params, setParams] = useSearchParams();
  const today = DEMO_CONTROL.today;
  const rawDate = params.get('date');
  const rawPeriod = params.get('period');
  const date = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;
  const period: ControlPeriod | null = date
    ? null
    : (PERIODS.find((p) => p === rawPeriod) ?? 'today');
  const update = (patch: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );
  return {
    period,
    date: date ?? (period === 'yesterday' ? shiftDay(today, -1) : today),
    staffId: params.get('staff') ?? '',
    setPeriod: (p: ControlPeriod) => update({ period: p === 'today' ? null : p, date: null }),
    setDate: (d: string) => update({ period: null, date: d }),
    setStaff: (id: string) => update({ staff: id || null }),
  };
}

/**
 * Xodim nazorati ichki sahifalarining umumiy qobig'i: sarlavha (amallar), «Analitika | Xodim
 * nazorati» tablari, ichki sahifa tablari, filtr (`filters={false}` — filtrsiz sahifa).
 */
export function ControlLayout({
  filters = true,
  skeleton,
  children,
}: {
  filters?: boolean;
  /** Hisobot kelguncha qaysi joylashuv skeleti chizilsin (sahifa bloklariga mos). */
  skeleton: ControlSkeletonVariant;
  children: (view: ControlView) => ReactNode;
}) {
  const { t } = useTranslation('control');
  const navigate = useNavigate();
  const { search } = useLocation();
  const canReadLog = usePermission('interventions.read');
  const { period, date, staffId, setPeriod, setDate, setStaff } = useControlFilter();
  const [callOpen, setCallOpen] = useState(false);

  const query = useMemo(
    () => ({ period, date, staffId: staffId || null }),
    [period, date, staffId],
  );
  const report = useControlReport(query);
  const data = report.data;

  const view = useMemo<ControlView | null>(() => {
    if (!data) return null;
    const staffName = data.staffOptions.find((s) => s.id === staffId)?.name;
    return {
      data,
      staffId,
      staffRows: data.staff.filter((r) => !staffId || r.id === staffId),
      alerts: data.alerts.filter((a) => !staffName || a.staff === staffName),
      coach: {
        ...data.coach,
        calls: data.coach.calls.filter((c) => !staffName || c.staff === staffName),
      },
      warnCount: data.system.groups.flatMap((g) => g.checks).filter((c) => c.status === 'warning')
        .length,
    };
  }, [data, staffId]);

  const tab = (path: string) => `/control${path}${search}`;

  return (
    <div className="cn-page">
      <PageHeader
        icon={<CtIcon name="eye" />}
        title={
          <>
            {t('heading')}{' '}
            <span className="cn-demo" title={t('demoHint')}>
              <Badge tone="warning">{t('demoBadge')}</Badge>
            </span>
          </>
        }
        description={t('description')}
        actions={
          <>
            <Button onClick={() => navigate(tab('/system'))}>
              <CtIcon name="shield" />
              {t('actions.system')}
              {view && view.warnCount > 0 && (
                <span className="cn-btn-badge">
                  <Badge tone="warning" label={t('actions.systemCount', { count: view.warnCount })}>
                    {view.warnCount}
                  </Badge>
                </span>
              )}
            </Button>
            <Button
              title={t('actions.callDemoTip')}
              onClick={() => setCallOpen(true)}
              disabled={!data}
            >
              <CtIcon name="phoneIncoming" />
              {t('actions.callDemo')}
            </Button>
          </>
        }
      />

      <PageTabs
        label={t('sections.label')}
        items={[
          {
            to: '/analytics',
            end: false,
            label: t('sections.analytics'),
            icon: <CtIcon name="analytics" />,
          },
          { to: '/control', end: false, label: t('sections.control'), icon: <CtIcon name="eye" /> },
        ]}
      />
      <PageTabs
        label={t('pages.label')}
        items={[
          { to: tab(''), label: t('pages.overview'), icon: <CtIcon name="eye" /> },
          {
            to: tab('/staff'),
            label: t('pages.staff'),
            icon: <CtIcon name="staff" />,
            count: view?.staffRows.length,
          },
          {
            to: tab('/alerts'),
            label: t('pages.alerts'),
            icon: <CtIcon name="warning" />,
            count: view?.alerts.length || undefined,
            countTone: 'attention',
          },
          ...(canReadLog
            ? [
                {
                  to: tab('/interventions'),
                  label: t('pages.log'),
                  icon: <CtIcon name="history" />,
                },
              ]
            : []),
          { to: tab('/coach'), label: t('pages.coach'), icon: <CtIcon name="robot" /> },
          {
            to: tab('/system'),
            label: t('pages.system'),
            icon: <CtIcon name="shield" />,
            count: view?.warnCount || undefined,
          },
        ]}
      />

      {filters && (
        <div className="cn-filters" role="group" aria-label={t('filters.label')}>
          <span className="cn-filters__label">
            <CtIcon name="filter" />
            {t('filters.label')}
          </span>
          <span className="cn-filters__group">
            <span className="cn-filters__name" aria-hidden="true">
              {t('filters.period')}
            </span>
            <Segment
              label={t('filters.period')}
              items={PERIODS.map((p) => ({ value: p, label: t(`filters.${p}`) }))}
              value={period}
              onChange={setPeriod}
            />
          </span>
          <span className="cn-filters__group">
            <span className="cn-filters__name" aria-hidden="true">
              {t('filters.date')}
            </span>
            <Input
              type="date"
              className="cn-input-sm cn-filters__date"
              value={date}
              min="2000-01-01"
              max={DEMO_CONTROL.today}
              aria-label={t('filters.date')}
              onChange={(e) => {
                // Yozilayotgan yarim sana (yil `0002`) URL'ga yozilmaydi.
                if (/^20\d{2}-\d{2}-\d{2}$/.test(e.target.value)) setDate(e.target.value);
              }}
            />
          </span>
          <span className="cn-filters__sep" aria-hidden="true" />
          <span className="cn-filters__group">
            <span className="cn-filters__name" aria-hidden="true">
              {t('filters.staff')}
            </span>
            <Select
              className="cn-input-sm cn-filters__select"
              aria-label={t('filters.staff')}
              value={staffId}
              onChange={(e) => setStaff(e.target.value)}
              options={[
                { value: '', label: t('filters.allStaff') },
                ...(data?.staffOptions ?? []).map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
          </span>
          {data && (
            <span className="cn-filters__time">
              <CtIcon name="clock" />
              {t('filters.asOf', {
                date: dayLabel(t, date),
                time: data.asOf,
                hours: data.workHours,
              })}
            </span>
          )}
        </div>
      )}

      {report.isPending ? (
        <ControlSkeleton variant={skeleton} />
      ) : report.isError || !view ? (
        <ErrorState onRetry={() => void report.refetch()} />
      ) : (
        <>
          {/* Filtr almashganda eski raqamlar ko'rinib turadi, ustida yengil «yangilanmoqda» belgisi. */}
          <Refreshing busy={report.isPlaceholderData}>
            <Reveal key={skeleton}>{children(view)}</Reveal>
          </Refreshing>
          {callOpen && (
            <IncomingCallDemo call={view.data.incomingCall} onClose={() => setCallOpen(false)} />
          )}
        </>
      )}
    </div>
  );
}
