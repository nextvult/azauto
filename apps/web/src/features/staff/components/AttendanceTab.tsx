import type { AttendanceSummaryItem } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSegment } from '@/app/segmentStore';
import {
  Button,
  Drawer,
  EmptyState,
  ErrorState,
  Refreshing,
  Section,
  SkeletonTable,
  Table,
} from '@/ui';
import { useStaffFormat } from '../format';
import { Ico } from '../icons';
import { useAttendanceSummary } from '../queries';
import { DaysView } from './DaysView';
import { MarkDialog } from './MarkDialog';
import { Person, TodayCell } from './parts';

/**
 * «Davomat» (manba 05 § 3.3, tz/07 5.10.4): Xodim · Bugun · Kunlar · Ishlagan vaqt · Kechikish ·
 * Kam ishlangan · Kelmagan · «Kunma-kun». Admin: «Qo'lda belgilash» (5.8.6).
 */
export function AttendanceTab({ month }: { month: string }) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  const segment = useSegment();
  const q = useAttendanceSummary(month);
  const [days, setDays] = useState<AttendanceSummaryItem | null>(null);
  const [mark, setMark] = useState(false);

  if (q.isPending) return <SkeletonTable rows={5} columns={8} label={t('loading')} />;
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  const items = q.data.items;

  return (
    <>
      <Section
        title={t('attendance.title', { month: f.month(month) })}
        flush
        actions={
          items.length ? (
            <Button size="sm" onClick={() => setMark(true)}>
              <Ico name="tahrir" />
              {t('attendance.manualMark')}
            </Button>
          ) : undefined
        }
      >
        {!items.length ? (
          <EmptyState title={t(segment === 'WHOLESALE' ? 'team.emptyWholesale' : 'team.empty')} />
        ) : (
          <Refreshing busy={q.isPlaceholderData}>
            <Table<AttendanceSummaryItem>
              aria-label={t('attendance.title', { month: f.month(month) })}
              rows={items}
              rowKey={(r) => r.userId}
              columns={[
                {
                  key: 'name',
                  header: t('attendance.employee'),
                  cell: (r) => <Person name={r.name} role={r.role} />,
                },
                {
                  key: 'today',
                  header: t('attendance.today'),
                  cell: (r) => <TodayCell cell={r.today} />,
                },
                { key: 'days', header: t('attendance.days'), cell: (r) => r.workedDays },
                {
                  key: 'worked',
                  header: t('attendance.worked'),
                  cell: (r) => f.duration(r.workedMinutes),
                },
                {
                  key: 'late',
                  header: t('attendance.late'),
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
      </Section>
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
      {mark && (
        <MarkDialog
          staff={items.map((i) => ({ id: i.userId, name: i.name }))}
          onClose={() => setMark(false)}
        />
      )}
    </>
  );
}
