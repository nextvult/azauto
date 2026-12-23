import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input, Tabs, toast } from '@/ui';
import type { ScheduleDemo, ScheduleMember } from '../demo';
import { Ico } from '../icons';
import { staffKeys } from '../keys';
import { Avatar, LegendItem, Section } from './parts';

type Mode = 'week' | 'month';
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

const day0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a: Date, b: Date) => a.getTime() === day0(b).getTime();
const monday = (d: Date) => addDays(day0(d), -((d.getDay() + 6) % 7));
const minutes = (hm: string) => {
  const [h = 0, m = 0] = hm.split(':').map(Number);
  return h * 60 + m;
};

function isOff(x: ScheduleMember, d: Date, month: string): boolean {
  const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  if (ym === month && x.daysOff.includes(d.getDate())) return true;
  return x.sundayOff && d.getDay() === 0;
}

/** Maket «Ish jadvali»: hafta/oy to'ri + tanlangan xodim vaqti va okladi (namuna, faqat shu sahifada). */
export function ScheduleView({ demo }: { demo: ScheduleDemo }) {
  const { t } = useTranslation('staff');
  const today = new Date(`${demo.today}T00:00:00`);
  const [mode, setMode] = useState<Mode>('week');
  const [start, setStart] = useState(() => monday(today));
  const [selectedId, setSelectedId] = useState(demo.members[0]?.id ?? '');
  const selected = demo.members.find((m) => m.id === selectedId) ?? demo.members[0];

  const first = mode === 'week' ? start : new Date(start.getFullYear(), start.getMonth(), 1);
  const n = mode === 'week' ? 7 : new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: n }, (_, i) => addDays(first, i));
  const last = days[n - 1] ?? first;

  const range =
    mode === 'week'
      ? t('schedule.weekRange', {
          from: first.getDate(),
          fromMonth:
            first.getMonth() === last.getMonth() ? '' : ` ${t(`monthsGen.${first.getMonth()}`)}`,
          to: last.getDate(),
          month: t(`monthsGen.${last.getMonth()}`),
          year: last.getFullYear(),
        })
      : t('schedule.monthRange', {
          month: t(`months.${first.getMonth()}`),
          year: first.getFullYear(),
        });

  const shift = (dir: 1 | -1) =>
    setStart((s) =>
      mode === 'week' ? addDays(s, 7 * dir) : new Date(s.getFullYear(), s.getMonth() + dir, 1),
    );
  const toToday = (m: Mode = mode) =>
    setStart(m === 'week' ? monday(today) : new Date(today.getFullYear(), today.getMonth(), 1));

  return (
    <>
      <p className="st-hint">
        <Ico name="info" />
        <span>
          {t('schedule.help')} <b>{t('schedule.helpOff')}</b> {t('schedule.helpOffText')}
        </span>
      </p>
      <div className="st-joy">
        <Section
          icon="kalendar"
          title={t('schedule.title')}
          hint={t('schedule.hint')}
          actions={
            <Tabs
              variant="segment"
              label={t('schedule.period')}
              value={mode}
              onChange={(m) => {
                setMode(m);
                toToday(m);
              }}
              items={[
                { value: 'week', label: t('schedule.week') },
                { value: 'month', label: t('schedule.month') },
              ]}
            />
          }
          footer={
            <div className="st-legend">
              <LegendItem tone="work">{t('schedule.legendWork')}</LegendItem>
              <LegendItem tone="rest">{t('schedule.legendOff')}</LegendItem>
              <LegendItem tone="today">{t('schedule.legendToday')}</LegendItem>
            </div>
          }
        >
          <div className="st-tb">
            <Button
              className="st-icon-btn"
              aria-label={t('schedule.prev')}
              title={t('schedule.prev')}
              onClick={() => shift(-1)}
            >
              <Ico name="chevron-chap" />
            </Button>
            <Button
              className="st-icon-btn"
              aria-label={t('schedule.next')}
              title={t('schedule.next')}
              onClick={() => shift(1)}
            >
              <Ico name="chevron-ong" />
            </Button>
            <span className="st-range" aria-live="polite">
              {range}
            </span>
            <Button onClick={() => toToday()}>{t('schedule.today')}</Button>
          </div>
          <div className="st-xj-wrap">
            <table className="st-xj" data-mode={mode}>
              <caption className="st-sr">{t('schedule.title')}</caption>
              <thead>
                <tr>
                  <th scope="col" className="st-xj__who">
                    {t('schedule.employee')}
                  </th>
                  {days.map((d) => (
                    <th
                      key={d.getTime()}
                      scope="col"
                      data-today={sameDay(today, d) || undefined}
                      aria-current={sameDay(today, d) ? 'date' : undefined}
                    >
                      {mode === 'week' && t(`weekdays.${d.getDay()}`)}
                      <b>{d.getDate()}</b>
                    </th>
                  ))}
                  <th scope="col" className="st-xj__sum">
                    {t('schedule.total')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {demo.members.map((x) => {
                  let total = 0;
                  let work = 0;
                  // Kunlik me'yor (05-hujjat): berilgan bo'lsa shu, aks holda smena − 60 daq tushlik.
                  const shiftMin =
                    Number(x.norm) > 0
                      ? Number(x.norm)
                      : Math.max(0, minutes(x.end) - minutes(x.start) - 60);
                  const cells = days.map((d) => {
                    const off = isOff(x, d, demo.month);
                    if (!off) {
                      total += shiftMin;
                      work += 1;
                    }
                    const isToday = sameDay(today, d);
                    const past = d < today && !isToday;
                    return (
                      <td key={d.getTime()} data-today={isToday || undefined}>
                        <div
                          className="st-kat"
                          data-off={off || undefined}
                          data-past={(past && !off) || undefined}
                          title={
                            mode === 'month'
                              ? off
                                ? t('schedule.offTip')
                                : `${x.start}–${x.end}`
                              : undefined
                          }
                        >
                          {mode === 'week' ? (
                            off ? (
                              <span className="st-kat__time">{t('schedule.off')}</span>
                            ) : (
                              <>
                                <span className="st-kat__time">{x.start}</span>
                                <small>{t('schedule.until', { time: x.end })}</small>
                              </>
                            )
                          ) : (
                            <span className="st-kat__dot">
                              <span className="st-sr">
                                {off ? t('schedule.offTip') : `${x.start}–${x.end}`}
                              </span>
                            </span>
                          )}
                        </div>
                      </td>
                    );
                  });
                  const isSel = x.id === selected?.id;
                  return (
                    <tr
                      key={x.id}
                      data-selected={isSel || undefined}
                      onClick={() => setSelectedId(x.id)}
                    >
                      <th scope="row" className="st-xj__who">
                        <button
                          type="button"
                          className="st-xod"
                          aria-pressed={isSel}
                          onClick={() => setSelectedId(x.id)}
                        >
                          <Avatar name={x.name} size="sm" />
                          <span>
                            <b>{x.name}</b>
                            <span>{t(`roleShort.${x.role}`)}</span>
                          </span>
                        </button>
                      </th>
                      {cells}
                      <td className="st-xj__sum">
                        <span>
                          {t('schedule.hours', { h: Math.round(total / 60) })}
                          <small>{t('schedule.days', { count: work })}</small>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
        {selected && <MemberForm key={selected.id} member={selected} demo={demo} />}
      </div>
    </>
  );
}

function MemberForm({ member, demo }: { member: ScheduleMember; demo: ScheduleDemo }) {
  const { t } = useTranslation('staff');
  const qc = useQueryClient();
  const [start, setStart] = useState(member.start);
  const [end, setEnd] = useState(member.end);
  const [norm, setNorm] = useState(member.norm);
  const [oklad, setOklad] = useState(member.oklad);
  const [errors, setErrors] = useState<Partial<Record<'start' | 'end' | 'norm' | 'oklad', string>>>(
    {},
  );

  const todayDay = Number(demo.today.slice(8, 10));
  const [y, m] = demo.month.split('-').map(Number) as [number, number];
  const daysOff = [...member.daysOff].sort((a, b) => a - b).filter((d) => d >= todayDay);
  const defaultNorm = minutes(end) - minutes(start) - 60;

  function save() {
    const e: typeof errors = {};
    if (!HM.test(start)) e.start = t('schedule.form.badTime');
    if (!HM.test(end)) e.end = t('schedule.form.badTime');
    else if (HM.test(start) && minutes(end) <= minutes(start))
      e.end = t('schedule.form.endBeforeStart');
    if (norm !== '' && !/^\d{1,4}$/.test(norm)) e.norm = t('schedule.form.badNumber');
    if (!/^[\d\s]+$/.test(oklad.trim())) e.oklad = t('schedule.form.badNumber');
    setErrors(e);
    if (Object.keys(e).length) return;
    qc.setQueryData<ScheduleDemo>(staffKeys.schedule, (old) =>
      old
        ? {
            ...old,
            members: old.members.map((x) =>
              x.id === member.id ? { ...x, start, end, norm, oklad: oklad.trim() } : x,
            ),
          }
        : old,
    );
    toast.success(t('schedule.form.saved'));
  }

  return (
    <section className="st-sec st-form" aria-labelledby="st-form-name">
      <div className="st-sec__head">
        <span className="st-sec__icon">
          <Ico name="foydalanuvchi" />
        </span>
        <div className="st-sec__name">
          <h3 id="st-form-name">{member.name}</h3>
          <p>{t('schedule.form.hint')}</p>
        </div>
      </div>
      <form
        className="st-form__body"
        id="st-schedule-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="st-group">{t('schedule.form.time')}</div>
        <div className="st-pair">
          <Field label={t('schedule.form.start')} error={errors.start}>
            <Input
              className="st-numin"
              inputMode="numeric"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </Field>
          <Field label={t('schedule.form.end')} error={errors.end}>
            <Input
              className="st-numin"
              inputMode="numeric"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </Field>
        </div>
        <Field
          label={t('schedule.form.norm')}
          error={errors.norm}
          hint={t('schedule.form.normHint', { min: defaultNorm > 0 ? defaultNorm : 540 })}
        >
          <Input
            className="st-numin"
            inputMode="numeric"
            placeholder={String(defaultNorm > 0 ? defaultNorm : 540)}
            value={norm}
            onChange={(e) => setNorm(e.target.value)}
          />
        </Field>
        <div className="st-group">{t('schedule.form.pay')}</div>
        <Field label={t('schedule.form.oklad')} error={errors.oklad}>
          <Input
            className="st-numin"
            inputMode="numeric"
            value={oklad}
            onChange={(e) => setOklad(e.target.value)}
          />
        </Field>
        <div className="st-group">{t('schedule.form.daysOff')}</div>
        <div className="st-daysoff-wrap">
          <ul className="st-daysoff" aria-label={t('schedule.form.daysOff')}>
            {daysOff.length ? (
              daysOff.map((d) => {
                const date = new Date(y, m - 1, d);
                return (
                  <li key={d} className="st-chip st-chip--static">
                    {t('schedule.form.dayOff', {
                      day: d,
                      month: t(`monthsGen.${m - 1}`),
                      wd: t(`weekdays.${date.getDay()}`),
                    })}
                  </li>
                );
              })
            ) : (
              <li className="st-muted">{t('schedule.form.noDaysOff')}</li>
            )}
          </ul>
          <p className="st-field-hint">{t('schedule.form.daysOffHint')}</p>
        </div>
      </form>
      <div className="st-sec__foot">
        {/* Sozlamalarda oylik stavkalari bo'limi hali yo'q — noto'g'ri sahifaga olib bormaymiz. */}
        <span className="st-link" aria-disabled="true" title={t('schedule.form.ratesSoon')}>
          {t('schedule.form.rates')}
        </span>
        <Button variant="soft" className="st-ml-auto" type="submit" form="st-schedule-form">
          <Ico name="check" />
          {t('schedule.form.save')}
        </Button>
      </div>
    </section>
  );
}
