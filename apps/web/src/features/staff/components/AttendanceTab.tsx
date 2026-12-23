import type { AttendanceSummaryItem } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSegment } from '@/app/segmentStore';
import { Button, Drawer, EmptyState, ErrorState, Refreshing, SkeletonTable, Table } from '@/ui';
import { useStaffFormat } from '../format';
import { useAttendanceSummary } from '../queries';
import { DaysView } from './DaysView';
import { MarkDialog } from './MarkDialog';
import { Person, TodayCell } from './parts';

/**
 * «Davomat» (manba 05 § 3.3, tz/07 5.10.4): Xodim · Bugun · Kunlar · Ishlagan vaqt · Kechikish ·
 * Kam ishlangan · Kelmagan · «Kunma-kun». Admin: «Qo'lda belgilash» (5.8.6) — tugmasi sahifa
 * tepasida (`StaffPage`, tablar qatorida), oyna shu yerda (`mark`).
 */
export function AttendanceTab({
  month,
  mark,
  onMarkClose,
}: {
  month: string;
  mark: boolean;
  onMarkClose: () => void;
}) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  const segment = useSegment();
  const q = useAttendanceSummary(month);
  const [days, setDays] = useState<AttendanceSummaryItem | null>(null);

  if (q.isPending) return <SkeletonTable rows={5} columns={8} label={t('loading')} />;
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  const items = q.data.items;

  return (
    <>
      {!items.length ? (
        <EmptyState title={t(segment === 'WHOLESALE' ? 'team.emptyWholesale' : 'team.empty')} />
      ) : (
        <Refreshing busy={q.isPlaceholderData}>
          <Table<AttendanceSummaryItem>
            aria-label={t('attendance.title', { month: f.month(month) })}
            rows={items}
            rowKey={(r) => r.userId}
            density="compact"
            mobile="cards"
            columns={[
              {
                key: 'name',
                header: t('attendance.employee'),
                primary: true,
                cell: (r) => <Person name={r.name} role={r.role} />,
              },
              {
                key: 'today',
                header: t('attendance.today'),
                cell: (r) => <TodayCell cell={r.today} />,
              },
              {
                key: 'days',
                header: t('attendance.days'),
                align: 'end',
                hideOnMobile: true,
                cell: (r) => r.workedDays,
              },
              {
                key: 'worked',
                header: t('attendance.worked'),
                align: 'end',
                hideOnMobile: true,
                cell: (r) => f.duration(r.workedMinutes),
              },
              {
                key: 'late',
                header: t('attendance.late'),
                align: 'end',
                hideOnMobile: true,
                cell: (r) =>
                  r.lateMinutes ? (
                    t('attendance.lateValue', { m: r.lateMinutes, d: r.lateDays })
                  ) : (
                    <span className="st-muted">—</span>
                  ),
              },
              {
                key: 'under',
                header: t('attendance.undertime'),
                align: 'end',
                hideOnMobile: true,
                cell: (r) =>
                  r.undertimeMinutes ? (
                    f.duration(r.undertimeMinutes)
                  ) : (
                    <span className="st-muted">—</span>
                  ),
              },
              {
                key: 'absent',
                header: t('attendance.absent'),
                align: 'end',
                hideOnMobile: true,
                cell: (r) =>
                  r.absentDays ? (
                    <span className="st-neg">{r.absentDays}</span>
                  ) : (
                    <span className="st-muted">—</span>
                  ),
              },
              {
                key: 'open',
                header: <span className="st-sr">{t('attendance.byDay')}</span>,
                align: 'end',
                cell: (r) => (
                  <Button size="sm" onClick={() => setDays(r)}>
                    {t('attendance.byDay')}
                  </Button>
                ),
              },
            ]}
          />
        </Refreshing>
      )}
      {days && (
        <Drawer
          open
          onClose={() => setDays(null)}
          width={760}
          title={t('days.title', { name: days.name, month: f.month(month) })}
        >
          <DaysView userId={days.userId} month={month} admin />
        </Drawer>
      )}
      {mark && items.length > 0 && (
        <MarkDialog
          staff={items.map((i) => ({ id: i.userId, name: i.name }))}
          onClose={onMarkClose}
        />
      )}
    </>
  );
}
