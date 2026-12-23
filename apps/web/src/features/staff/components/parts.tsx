import type { AttendanceDay, TodayCell as TodayCellData } from '@azauto/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Select, type ButtonProps } from '@/ui';
import { initials, useStaffFormat } from '../format';
import { Ico } from '../icons';
import { currentMonth, monthRange } from '../month';

// Sahifa qismlari: avatar, «Bugun» katakchasi (5.10.3), kun holati (5.9.4), oy tanlash, ikki
// bosqichli o'chirish tugmasi (manba 5.9: 4 soniya).

export function Avatar({ name }: { name: string }) {
  return (
    <span className="st-avatar" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

/**
 * Ramkasiz bo'lim (dizayn: bitta sirt + 1 px ajratgich): sarlavha 13/600 va o'ngda amallar, ostida
 * mazmun (odatda jadval — u o'zi sirt). Sarlavha berilmasa faqat amallar qatori.
 */
export function Block({
  title,
  titleId,
  actions,
  children,
}: {
  title?: ReactNode;
  titleId?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const head = title !== undefined || actions !== undefined;
  return (
    <section className="st-block" aria-labelledby={title !== undefined ? titleId : undefined}>
      {head && (
        <header className="st-block__head">
          {title !== undefined && <h2 id={titleId}>{title}</h2>}
          {actions !== undefined && <div className="st-block__actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/** Xodim: avatar, ism, rol nomi. */
export function Person({ name, role }: { name: string; role: string }) {
  const { t } = useTranslation('staff');
  return (
    <span className="st-person">
      <Avatar name={name} />
      <span className="st-person__text">
        <span className="st-person__name">{name}</span>
        <span className="st-muted">{t(`roles.${role}`, { defaultValue: role })}</span>
      </span>
    </span>
  );
}

/** «Bugun» katakchasi (5.10.3): dam / ketdi 18:40 / ● 09:05 (kechikdi N) / kelmagan. */
export function TodayCell({ cell }: { cell: TodayCellData | null | undefined }) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  if (!cell) return <span className="st-muted">—</span>;
  switch (cell.state) {
    case 'DAY_OFF':
      return <Badge>{t('today.dayOff')}</Badge>;
    case 'LEFT':
      return <Badge>{t('today.left', { time: cell.leftAt ? f.time(cell.leftAt) : '' })}</Badge>;
    case 'AT_WORK':
      return cell.lateMinutes ? (
        <Badge tone="warning" dot>
          {t('today.late', { time: cell.firstAt ? f.time(cell.firstAt) : '', n: cell.lateMinutes })}
        </Badge>
      ) : (
        <Badge tone="success" dot>
          {cell.firstAt ? f.time(cell.firstAt) : t('today.atWork')}
        </Badge>
      );
    default:
      return <Badge tone="danger">{t('today.notArrived')}</Badge>;
  }
}

/** Kun holati belgilari (5.9.4, manba 4.7). */
export function DayStatus({ day }: { day: AttendanceDay }) {
  const { t } = useTranslation('staff');
  const out: ReactNode[] = [];
  const has = (f: AttendanceDay['flags'][number]) => day.flags.includes(f);
  if (has('FUTURE')) return <span className="st-muted">—</span>;
  if (has('NOT_COUNTED')) out.push(<Badge key="nc">{t('flags.notCounted')}</Badge>);
  if (has('NOT_EMPLOYED')) out.push(<Badge key="ne">{t('flags.notEmployed')}</Badge>);
  if (has('DAY_OFF')) out.push(<Badge key="off">{t('flags.dayOff')}</Badge>);
  if (has('ABSENT'))
    out.push(
      <Badge key="ab" tone="danger">
        {t('flags.absent')}
      </Badge>,
    );
  if (has('LATE'))
    out.push(
      <Badge key="late" tone="warning">
        {t('flags.late', { n: day.lateMinutes })}
      </Badge>,
    );
  if (has('UNDERTIME') && !has('ABSENT'))
    out.push(
      <Badge key="ut" tone="warning">
        {t('flags.undertime', { n: day.undertimeMinutes })}
      </Badge>,
    );
  if (has('AT_WORK'))
    out.push(
      <Badge key="aw" tone="success" dot>
        {t('flags.atWork')}
      </Badge>,
    );
  if (has('FULL'))
    out.push(
      <Badge key="full" tone="success">
        {t('flags.full')}
      </Badge>,
    );
  return out.length ? <span className="st-flags">{out}</span> : <span className="st-muted">—</span>;
}

/** Oy tanlash (manba 3: oldingi/keyingi va ro'yxat; 24 oy orqaga, 3 oy oldinga). */
export function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  const months = monthRange(currentMonth());
  const idx = months.indexOf(month);
  return (
    <div className="st-month" role="group" aria-label={t('month.label')}>
      <Button
        size="sm"
        aria-label={t('month.prev')}
        title={t('month.prev')}
        disabled={idx <= 0}
        onClick={() => onChange(months[idx - 1]!)}
      >
        <Ico name="chevron-chap" />
      </Button>
      <Select
        aria-label={t('month.label')}
        options={[...months].reverse().map((m) => ({ value: m, label: f.month(m) }))}
        value={month}
        onChange={(e) => onChange(e.target.value)}
      />
      <Button
        size="sm"
        aria-label={t('month.next')}
        title={t('month.next')}
        disabled={idx >= months.length - 1}
        onClick={() => onChange(months[idx + 1]!)}
      >
        <Ico name="chevron-ong" />
      </Button>
    </div>
  );
}

/**
 * Ikki bosqichli tasdiq (manba 5.9): birinchi bosishda «Ha, o'chirish» ga aylanadi, 4 soniya ichida
 * yana bosilsa amal bajariladi.
 */
export function TwoStepButton({
  label,
  confirmLabel,
  onConfirm,
  ...rest
}: Omit<ButtonProps, 'onClick' | 'children'> & {
  label: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <Button
      {...rest}
      variant={armed ? 'danger' : rest.variant}
      onClick={() => {
        if (armed) {
          if (timer.current) clearTimeout(timer.current);
          setArmed(false);
          onConfirm();
          return;
        }
        setArmed(true);
        timer.current = setTimeout(() => setArmed(false), 4000);
      }}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}
