import type { AttendanceDay, AttendanceMarksResponse } from '@azauto/shared';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, ErrorState, Refreshing, SkeletonTable, StatCard } from '@/ui';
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
      <div className="st-stats">
        <StatCard label={t('days.workedDays')} value={d.totals.workedDays} />
        <StatCard label={t('days.workedTime')} value={f.duration(d.totals.workedMinutes)} />
        <StatCard
          label={t('days.late')}
          value={f.duration(d.totals.lateMinutes)}
          footer={t('days.lateDays', { n: d.totals.lateDays })}
        />
        <StatCard label={t('days.undertime')} value={f.duration(d.totals.undertimeMinutes)} />
        <StatCard
          label={t('days.absent')}
          value={d.totals.absentDays}
          {...(d.totals.absentDays ? { tone: 'attention' as const } : {})}
        />
      </div>
      <p className="st-muted st-days__schedule">
        {t('days.schedule', {
          start: d.schedule.start,
          end: d.schedule.end,
          norm: f.duration(d.schedule.dailyNormMinutes),
        })}
      </p>
      <table className="st-mini st-days">
        <thead>
          <tr>
            <th scope="col">{t('days.day')}</th>
            <th scope="col">{t('days.in')}</th>
            <th scope="col">{t('days.out')}</th>
            <th scope="col">{t('days.worked')}</th>
            <th scope="col">{t('days.status')}</th>
            <th scope="col">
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
  return (
    <tr>
      <td>
        {f.day(day.date)} <span className="st-muted">{t(`weekdays.${day.weekday}`)}</span>
      </td>
      <td>{day.firstAt ? f.time(day.firstAt) : <span className="st-muted">—</span>}</td>
      <td>
        {day.open ? '…' : day.lastAt ? f.time(day.lastAt) : <span className="st-muted">—</span>}
      </td>
      <td>{hasPoints ? f.duration(day.workedMinutes) : <span className="st-muted">—</span>}</td>
      <td>
        <DayStatus day={day} />
      </td>
      <td className="st-num">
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
