import type { ScheduleDetailResponse, ScheduleListItem } from '@azauto/shared';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { isApiError } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Section,
  SkeletonList,
  SkeletonSection,
  toast,
} from '@/ui';
import { staffErrorMessage } from '../errors';
import { useStaffFormat } from '../format';
import { Ico } from '../icons';
import { localDay } from '../month';
import { useSaveSchedule, useSchedule, useSchedules } from '../queries';
import { DaysOffEditor } from './DaysOffEditor';
import { Block, Person } from './parts';

/**
 * «Jadval va stavkalar» (manba 05 § 3.4, tz/07 5.3–5.4): chapda xodimlar (ish vaqti, me'yor,
 * oklad), o'ngda tanlangan xodim jadvali — boshlanish, tugash, kunlik me'yor, oklad, haftalik dam
 * olish kunlari (admin kiritadi, 5.25-5) va amal qilish sanasi (versiya, 5.3.2); dam olish sanalari
 * (admin istalgan sana, 5.4.3) va versiyalar tarixi.
 */
export function ScheduleTab({
  selected,
  onSelect,
}: {
  selected: string | null;
  onSelect: (userId: string) => void;
}) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  const navigate = useNavigate();
  const canSettings = usePermission('settings.manage');
  const list = useSchedules();
  const items = list.data?.items ?? [];
  const current = items.find((i) => i.userId === selected) ?? items[0] ?? null;

  if (list.isPending) return <SkeletonList rows={4} label={t('loading')} />;
  if (list.isError) return <ErrorState onRetry={() => void list.refetch()} />;
  if (!items.length) return <EmptyState title={t('team.empty')} />;

  return (
    <div className="st-schedule">
      <div className="st-pick-wrap">
        <ul className="st-pick" aria-label={t('schedule.staff')}>
          {items.map((i: ScheduleListItem) => (
            <li key={i.userId}>
              <button
                type="button"
                aria-pressed={current?.userId === i.userId}
                onClick={() => onSelect(i.userId)}
              >
                <Person name={i.name} role={i.role} />
                <span className="st-pick__meta">
                  <span>
                    {i.schedule.startTime}–{i.schedule.endTime} ·{' '}
                    {f.duration(i.schedule.effectiveNormMinutes)}
                  </span>
                  <span className="st-muted">
                    {i.schedule.salaryUzs && Number(i.schedule.salaryUzs) > 0
                      ? f.som(i.schedule.salaryUzs)
                      : t('schedule.noSalary')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {canSettings && (
          <div className="st-pick__foot">
            <Button size="sm" variant="ghost" onClick={() => void navigate('/settings/payroll')}>
              <Ico name="foiz" />
              {t('schedule.rates')}
            </Button>
          </div>
        )}
      </div>
      {current && <ScheduleEditor key={current.userId} userId={current.userId} />}
    </div>
  );
}

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function ScheduleEditor({ userId }: { userId: string }) {
  const { t } = useTranslation('staff');
  const q = useSchedule(userId);
  if (q.isPending) return <SkeletonSection body={480} />;
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  return (
    <div className="st-stack">
      <ScheduleForm key={q.data.current.version} data={q.data} />
      <DaysOffEditor userId={userId} admin />
      {!!q.data.versions?.length && (
        <Block title={t('schedule.versions')} titleId="st-versions">
          <VersionsTable versions={q.data.versions} />
        </Block>
      )}
    </div>
  );
}

function ScheduleForm({ data }: { data: ScheduleDetailResponse }) {
  const { t } = useTranslation('staff');
  const save = useSaveSchedule();
  const c = data.current;
  const [start, setStart] = useState(c.startTime);
  const [end, setEnd] = useState(c.endTime);
  const [norm, setNorm] = useState(c.dailyNormMinutes === null ? '' : String(c.dailyNormMinutes));
  const [salary, setSalary] = useState(c.salaryUzs ? String(Math.round(Number(c.salaryUzs))) : '0');
  const [days, setDays] = useState<number[]>(c.weeklyDaysOff);
  const [validFrom, setValidFrom] = useState(localDay());
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!start || !end) next.time = t('schedule.timeRequired');
    else if (start >= end) next.time = t('errors.SCHEDULE_INVALID');
    const normN = norm.trim() ? Number(norm) : null;
    if (normN !== null && (!Number.isInteger(normN) || normN < 1 || normN > 1440))
      next.norm = t('schedule.normInvalid');
    const salaryClean = salary.replace(/\s/g, '') || '0';
    if (!/^\d{1,12}$/.test(salaryClean)) next.salary = t('schedule.salaryInvalid');
    if (!validFrom) next.validFrom = t('schedule.validFromRequired');
    setErrors(next);
    if (Object.keys(next).length) return;
    save.mutate(
      {
        userId: data.userId,
        body: {
          startTime: start,
          endTime: end,
          dailyNormMinutes: normN,
          salaryUzs: salaryClean,
          weeklyDaysOff: [...days].sort(),
          validFrom,
          version: c.version,
        },
      },
      {
        onSuccess: () => toast.success(t('schedule.saved')),
        onError: (err) =>
          setErrors({
            form:
              isApiError(err) && err.code === 'CONFLICT'
                ? t('schedule.conflict')
                : staffErrorMessage(err),
          }),
      },
    );
  };

  return (
    <Section title={data.name} className="st-schedule__form">
      <form className="st-form st-form--grid" onSubmit={submit} noValidate>
        <Field label={t('schedule.start')} required error={errors.time}>
          <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label={t('schedule.end')} required>
          <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        <Field label={t('schedule.norm')} error={errors.norm}>
          <Input
            inputMode="numeric"
            value={norm}
            placeholder={String(c.effectiveNormMinutes)}
            onChange={(e) => setNorm(e.target.value)}
          />
        </Field>
        <Field label={t('schedule.salary')} error={errors.salary}>
          <Input inputMode="numeric" value={salary} onChange={(e) => setSalary(e.target.value)} />
        </Field>
        <fieldset className="st-weekdays">
          <legend>{t('schedule.weeklyOff')}</legend>
          {WEEKDAYS.map((d) => (
            <Checkbox
              key={d}
              label={t(`weekdays.${d}`)}
              checked={days.includes(d)}
              onChange={(e) =>
                setDays((v) => (e.target.checked ? [...v, d] : v.filter((x) => x !== d)))
              }
            />
          ))}
        </fieldset>
        <Field label={t('schedule.validFrom')} required error={errors.validFrom}>
          <Input type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
        </Field>
        {errors.form && (
          <p className="st-form__error" role="alert">
            {errors.form}
          </p>
        )}
        <div className="st-form__actions">
          <Button variant="primary" type="submit" disabled={save.isPending}>
            {t('form.save')}
          </Button>
        </div>
      </form>
    </Section>
  );
}

function VersionsTable({
  versions,
}: {
  versions: NonNullable<ScheduleDetailResponse['versions']>;
}) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  return (
    <div className="ui-table-scroll">
      <table className="ui-table" data-density="compact">
        <thead>
          <tr>
            <th scope="col">{t('schedule.validFrom')}</th>
            <th scope="col">{t('schedule.time')}</th>
            <th scope="col">{t('schedule.norm')}</th>
            <th scope="col">{t('schedule.salary')}</th>
            <th scope="col">{t('schedule.weeklyOff')}</th>
          </tr>
        </thead>
        <tbody>
          {versions.map((v) => (
            <tr key={v.id}>
              <td>
                {v.validFrom ? f.day(v.validFrom) : '—'}{' '}
                {!v.active && <span className="st-muted">{t('schedule.inactive')}</span>}
              </td>
              <td>
                {v.startTime}–{v.endTime}
              </td>
              <td>{f.duration(v.effectiveNormMinutes)}</td>
              <td>{v.salaryUzs ? f.som(v.salaryUzs) : '—'}</td>
              <td>
                {v.weeklyDaysOff.length
                  ? v.weeklyDaysOff.map((d) => t(`weekdays.${d}`)).join(', ')
                  : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
