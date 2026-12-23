import type { AttendanceDay, AttendanceMarksResponse } from '@azauto/shared';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, ErrorState, Refreshing, SkeletonTable } from '@/ui';
import { useStaffFormat } from '../format';
import { useAttendanceDays, useAttendanceMarks, useDeleteMark } from '../queries';
import { DayStatus, TwoStepButton } from './parts';

/**
 * «Kunma-kun» (manba 05 § 4.7, tz/07 5.10.1): jamlanma (Ishlagan kunlar · Jami vaqt · Kechikish ·
 * Kam ishlangan · Kelmagan), ish vaqti va kunlik me'yor, kunlar jadvali (yangisi tepada). Har kun
 * «⋯» — belgilar (5.10.2); admin belgini o'chiradi (5.8.6, ikki bosqichli tasdiq).
 * `userId: null` — xodimning o'zi (`attendance.self`).
 */
export function DaysView({
  userId,
  month,
  admin = false,
}: {
  userId: string | null;
  month: string;
  admin?: boolean;
}) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  const q = useAttendanceDays(userId, month);
  const [openDay, setOpenDay] = useState<string | null>(null);

  if (q.isPending) return <SkeletonTable rows={8} columns={5} label={t('loading')} />;
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  const d = q.data;
  const rows = d.days.filter((x) => !x.flags.includes('FUTURE'));
  return (
    <Refreshing busy={q.isPlaceholderData}>
      <dl className="st-summary">
        <div>
          <dt>{t('days.workedDays')}</dt>
          <dd>{d.totals.workedDays}</dd>
        </div>
        <div>
          <dt>{t('days.workedTime')}</dt>
          <dd>{f.duration(d.totals.workedMinutes)}</dd>
        </div>
        <div>
          <dt>{t('days.late')}</dt>
          <dd>
            {f.duration(d.totals.lateMinutes)}
            {d.totals.lateDays > 0 && (
              <small> · {t('days.lateDays', { n: d.totals.lateDays })}</small>
            )}
          </dd>
        </div>
        <div>
          <dt>{t('days.undertime')}</dt>
          <dd>{f.duration(d.totals.undertimeMinutes)}</dd>
        </div>
        <div>
          <dt>{t('days.absent')}</dt>
          <dd data-tone={d.totals.absentDays ? 'danger' : undefined}>{d.totals.absentDays}</dd>
        </div>
      </dl>
      <p className="st-muted st-days__schedule">
        {t('days.schedule', {
          start: d.schedule.start,
          end: d.schedule.end,
          norm: f.duration(d.schedule.dailyNormMinutes),
        })}
      </p>
      <div className="ui-table-scroll">
        <table className="ui-table st-days" data-density="compact">
          <thead>
            <tr>
              <th scope="col">{t('days.day')}</th>
              <th scope="col">{t('days.in')}</th>
              <th scope="col">{t('days.out')}</th>
              <th scope="col" data-align="end">
                {t('days.worked')}
              </th>
              <th scope="col">{t('days.status')}</th>
              <th scope="col" data-align="end">
                <span className="st-sr">{t('days.marks')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((day) => (
              <Fragment key={day.date}>
                <DayRow
                  day={day}
                  open={openDay === day.date}
                  onToggle={() => setOpenDay((v) => (v === day.date ? null : day.date))}
                />
                {openDay === day.date && (
                  <tr className="st-days__marks">
                    <td colSpan={6}>
                      <Marks userId={userId} date={day.date} admin={admin} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </Refreshing>
  );
}

function DayRow({
  day,
  open,
  onToggle,
}: {
  day: AttendanceDay;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  const hasPoints = !!day.firstAt;
  const off = day.flags.includes('DAY_OFF') || day.flags.includes('NOT_EMPLOYED');
  return (
    <tr data-off={off ? '' : undefined}>
      <td className="st-days__date">
        {f.day(day.date)} <span className="st-muted">{t(`weekdays.${day.weekday}`)}</span>
      </td>
      <td className="st-days__time">
        {day.firstAt ? f.time(day.firstAt) : <span className="st-muted">—</span>}
      </td>
      <td className="st-days__time">
        {day.open ? '…' : day.lastAt ? f.time(day.lastAt) : <span className="st-muted">—</span>}
      </td>
      <td data-align="end">
        {hasPoints ? f.duration(day.workedMinutes) : <span className="st-muted">—</span>}
      </td>
      <td>
        <DayStatus day={day} />
      </td>
      <td data-align="end">
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={open}
          aria-label={t('days.marksFor', { day: f.day(day.date) })}
          title={t('days.marks')}
          onClick={onToggle}
        >
          ⋯
        </Button>
      </td>
    </tr>
  );
}

type MarkItem = AttendanceMarksResponse['items'][number];

function Marks({ userId, date, admin }: { userId: string | null; date: string; admin: boolean }) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  const q = useAttendanceMarks(userId, date);
  const del = useDeleteMark();
  if (q.isPending) return <span className="st-muted">{t('loading')}</span>;
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  if (!q.data.items.length) return <span className="st-muted">{t('days.noMarks')}</span>;
  const detail = (m: MarkItem) =>
    [
      m.deviceType ? t(`device.${m.deviceType}`) : null,
      m.distanceM !== null ? t('days.distance', { n: m.distanceM }) : null,
      m.locationName,
      m.comment,
      m.createdByName,
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <ul className="st-marks">
      {q.data.items.map((m) => (
        <li key={m.id} data-deleted={m.deletedAt ? '' : undefined}>
          <Badge tone={m.kind === 'IN' ? 'success' : 'neutral'}>{t(`kind.${m.kind}`)}</Badge>
          <b>{f.time(m.at)}</b>
          <span>{t(`method.${m.method}`)}</span>
          {detail(m) && <span className="st-muted">{detail(m)}</span>}
          {m.deletedAt ? (
            <span className="st-muted">
              {t('days.deletedBy', { who: m.deletedByName ?? '—', at: f.dateTime(m.deletedAt) })}
            </span>
          ) : (
            admin && (
              <TwoStepButton
                size="sm"
                variant="ghost"
                aria-label={t('days.deleteMark')}
                label="✕"
                confirmLabel={t('days.confirmDelete')}
                disabled={del.isPending}
                onConfirm={() => del.mutate(m.id)}
              />
            )
          )}
        </li>
      ))}
    </ul>
  );
}
