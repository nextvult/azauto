import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import {
  Badge,
  Button,
  EmptyState,
  PageHeader,
  PageTabs,
  Refreshing,
  Reveal,
  Select,
  Skeleton,
  SkeletonGroup,
} from '@/ui';
import { PAYROLL_DEMO, PAYROLL_MONTHS } from '../demo';
import { CHRONO, usePayrollMonthParam } from '../monthParam';
import { monthName } from '../format';
import { Ico } from '../icons';
import { usePayrollMonth } from '../queries';
import type { PayrollData } from '../types';
import '../payroll.css';

/**
 * «Oylik va davomat» ichki sahifalarining umumiy qobig'i: sarlavha, sahifa tablari (Xodimlar
 * bo'limi bilan bitta qator), namuna belgisi va oy tanlash. `monthPicker={false}` — oyga bog'liq
 * bo'lmagan sahifa (Yopilgan oylar).
 */
export type PayrollTab = 'payroll' | 'attendance' | 'my' | 'closed';

export function PayrollLayout({
  tab,
  children,
}: {
  /** Ochiq ichki sahifa: skelet tuzilishi; «Yopilgan oylar» oyga bog'liq emas (oy tanlash yo'q). */
  tab: PayrollTab;
  children: (data: PayrollData) => ReactNode;
}) {
  const monthPicker = tab !== 'closed';
  const { t } = useTranslation('payroll');
  const [selected, setMonth] = usePayrollMonthParam();
  const month = monthPicker ? selected : PAYROLL_DEMO.month;
  const { data, isPending, isPlaceholderData } = usePayrollMonth(month);
  const tabs = usePayrollTabs(month);

  const months = PAYROLL_MONTHS.map((m, i) =>
    m === null
      ? { value: `sep-${i}`, label: t('month.next'), disabled: true }
      : { value: m, label: monthName(t, m) },
  );
  const idx = CHRONO.indexOf(month);
  const step = (d: 1 | -1) => {
    const next = CHRONO[idx + d];
    if (next) setMonth(next);
  };

  return (
    <div className="pr-page">
      <PageHeader
        icon={<Ico name="xodimlar" />}
        title={t('page.title')}
        description={t('page.description')}
      />
      <div className="pr-tabs">
        <PageTabs label={t('page.sections')} items={tabs} />
      </div>

      <div className="pr-toolbar">
        <Badge variant="outline">{t('demo')}</Badge>
        {monthPicker && (
          <div className="pr-month">
            <span className="pr-month__label" id="pr-month-label">
              {t('month.label')}
            </span>
            <Button
              className="pr-icon-btn"
              aria-label={t('month.prev')}
              title={t('month.prev')}
              disabled={idx <= 0}
              onClick={() => step(-1)}
            >
              <Ico name="chevron-chap" />
            </Button>
            <Select
              aria-labelledby="pr-month-label"
              options={months}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
            <Button
              className="pr-icon-btn"
              aria-label={t('month.nextOne')}
              title={t('month.nextOne')}
              disabled={idx >= CHRONO.length - 1}
              onClick={() => step(1)}
            >
              <Ico name="chevron-ong" />
            </Button>
          </div>
        )}
      </div>

      {isPending ? (
        <PayrollSkeleton tab={tab} label={t('loading')} />
      ) : !data ? (
        <div className="pr-empty-box">
          <EmptyState
            title={t('month.emptyTitle', { month: monthName(t, month) })}
            description={t('month.emptyText')}
            action={
              <Button onClick={() => setMonth(PAYROLL_DEMO.month)}>
                {t('month.backTo', { month: monthName(t, PAYROLL_DEMO.month) })}
              </Button>
            }
          />
        </div>
      ) : (
        // Oy almashganda eski hisob ko'rinib turadi (yengil «yangilanmoqda»), tab almashganda
        // mazmun yumshoq paydo bo'ladi.
        <Refreshing busy={isPlaceholderData}>
          <Reveal key={tab}>{children(data)}</Reveal>
        </Refreshing>
      )}
    </div>
  );
}

/**
 * Xodimlar ↔ Oylik bo'limi tablari (maket `.tabs-sahifa`). Ro'yxat `staff` feature'idagi bilan bir
 * xil (feature'lar bir-birini import qilmaydi); tanlangan oy (`?oy=`) oylik tablarida saqlanadi.
 */
function usePayrollTabs(month: string) {
  const { t } = useTranslation('payroll');
  const canStaff = usePermission('users.read');
  const canAll = usePermission('payroll.readAll');
  const canAttendance = usePermission('attendance.manage');
  const q = month === PAYROLL_DEMO.month ? '' : `?oy=${month}`;
  return [
    ...(canStaff
      ? [
          { to: '/staff', label: t('tabs.team'), icon: <Ico name="xodimlar" /> },
          { to: '/staff/schedule', label: t('tabs.schedule'), icon: <Ico name="kalendar" /> },
        ]
      : []),
    ...(canAll ? [{ to: `/payroll${q}`, label: t('tabs.payroll'), icon: <Ico name="pul" /> }] : []),
    ...(canAttendance
      ? [{ to: `/payroll/attendance${q}`, label: t('tabs.attendance'), icon: <Ico name="soat" /> }]
      : []),
    { to: `/payroll/my${q}`, label: t('tabs.mine'), icon: <Ico name="foydalanuvchi" /> },
    ...(canAll
      ? [{ to: '/payroll/closed', label: t('tabs.closed'), icon: <Ico name="arxiv" /> }]
      : []),
  ];
}

/** Ma'lumot kelguncha: haqiqiy bloklar klasslari va balandliklari (almashganda siljish yo'q). */
function PayrollSkeleton({ tab, label }: { tab: PayrollTab; label: string }) {
  const gap = { marginBottom: 'var(--space-4)' };
  return (
    <SkeletonGroup label={label} gap={0} style={{ display: 'block' }}>
      {tab === 'payroll' && (
        <>
          <Skeleton shape="block" height={138} style={gap} />
          <Skeleton shape="block" height={670} />
        </>
      )}
      {tab === 'attendance' && (
        <>
          <Skeleton shape="block" height={50} style={gap} />
          <Skeleton shape="block" height={586} />
        </>
      )}
      {tab === 'my' && (
        <>
          <Skeleton shape="block" height={39} style={gap} />
          <div className="pr-my">
            <Skeleton shape="block" height={640} />
            <Skeleton shape="block" height={640} />
          </div>
        </>
      )}
      {tab === 'closed' && <Skeleton shape="block" height={154} />}
    </SkeletonGroup>
  );
}
