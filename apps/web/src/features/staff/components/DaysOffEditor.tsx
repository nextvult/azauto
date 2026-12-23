import { settingDefault } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { Badge, Button, ErrorState, Input, Section, Select, SkeletonList, toast } from '@/ui';
import { useStaffFormat } from '../format';
import { Ico } from '../icons';
import { addDays, localDay } from '../month';
import { useAddDayOff, useCancelDayOff, useDaysOff } from '../queries';
import { TwoStepButton } from './parts';

/**
 * Dam olish sanalari (tz/07 5.4.3): xodim o'ziga ertadan `staff.dayOffHorizonDays` (14) kun ichida
 * qo'yadi va bekor qiladi; admin istalgan xodimga istalgan sanani (o'tgan sana ham). Haftalik dam
 * olish jadval formasida.
 */
export function DaysOffEditor({ userId, admin = false }: { userId: string; admin?: boolean }) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  const settings = usePublicSettingsQuery();
  const horizon =
    settings.data?.['staff.dayOffHorizonDays'] ?? settingDefault('staff.dayOffHorizonDays');
  const today = localDay();
  const from = admin ? addDays(today, -31) : addDays(today, 1);
  const to = admin ? addDays(today, 120) : addDays(today, horizon);
  const q = useDaysOff(userId, from, to);
  const add = useAddDayOff();
  const cancel = useCancelDayOff();
  const [date, setDate] = useState('');

  const rows = (q.data?.items ?? []).filter((d) => d.source !== 'WEEKLY' && d.id);
  const taken = new Set(rows.map((r) => r.date));
  const options = Array.from({ length: horizon }, (_, i) => addDays(today, i + 1)).filter(
    (d) => !taken.has(d),
  );

  const submit = () => {
    if (!date) return;
    add.mutate(
      { ...(admin ? { userId } : {}), date },
      {
        onSuccess: () => {
          toast.success(t('daysOff.added', { date: f.day(date) }));
          setDate('');
        },
      },
    );
  };

  return (
    <Section title={t('daysOff.title')}>
      <div className="st-dayoff__add">
        {admin ? (
          <Input
            type="date"
            aria-label={t('daysOff.date')}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        ) : (
          <Select
            aria-label={t('daysOff.date')}
            placeholder={t('daysOff.pick')}
            value={date}
            options={options.map((d) => ({
              value: d,
              label: `${f.day(d)}, ${t(`weekdaysLong.${new Date(`${d}T00:00:00Z`).getUTCDay() || 7}`)}`,
            }))}
            onChange={(e) => setDate(e.target.value)}
          />
        )}
        <Button disabled={!date || add.isPending} onClick={submit}>
          <Ico name="oy" />
          {t('daysOff.add')}
        </Button>
      </div>
      {q.isPending ? (
        <SkeletonList rows={2} label={t('loading')} />
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !rows.length ? (
        <p className="st-muted">{t('daysOff.empty')}</p>
      ) : (
        <ul className="st-dayoff">
          {rows.map((d) => (
            <li key={d.id}>
              <span>
                {f.day(d.date)}{' '}
                <span className="st-muted">
                  {t(`weekdaysLong.${new Date(`${d.date}T00:00:00Z`).getUTCDay() || 7}`)}
                </span>
              </span>
              <Badge>{t(`dayOffSource.${d.source}`)}</Badge>
              {(admin || d.date > today) && (
                <TwoStepButton
                  size="sm"
                  variant="ghost"
                  aria-label={t('daysOff.cancel', { date: f.day(d.date) })}
                  label="✕"
                  confirmLabel={t('daysOff.confirmCancel')}
                  disabled={cancel.isPending}
                  onConfirm={() => cancel.mutate(d.id!)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
