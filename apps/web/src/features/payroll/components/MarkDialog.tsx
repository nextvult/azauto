import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input, Select, Textarea, toast } from '@/ui';
import { dayLabel } from '../days';
import { usePayrollLocalUpdate } from '../queries';
import type { AttendanceDay, PayrollData } from '../types';

type Kind = 'ok' | 'kech' | 'yoq' | 'dam';
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutes = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3));

/** Qo'lda belgilash (maket: sana, vaqt, turi, izoh). Namuna ustida — lokal kesh. */
export function MarkDialog({
  open,
  data,
  onClose,
}: {
  open: boolean;
  data: PayrollData;
  onClose: () => void;
}) {
  const { t } = useTranslation('payroll');
  const formId = useId();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('mark.title')}
      description={t('mark.hint')}
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" form={formId} variant="primary">
            {t('save')}
          </Button>
        </>
      }
    >
      {open && <MarkForm formId={formId} data={data} onClose={onClose} />}
    </Dialog>
  );
}

function MarkForm({
  formId,
  data,
  onClose,
}: {
  formId: string;
  data: PayrollData;
  onClose: () => void;
}) {
  const { t } = useTranslation('payroll');
  const update = usePayrollLocalUpdate(data.month);
  const [who, setWho] = useState(data.employees[0]?.id ?? '');
  const [day, setDay] = useState(String(data.today));
  const [kind, setKind] = useState<Kind>('ok');
  const [tin, setIn] = useState(data.workStart);
  const [tout, setOut] = useState(data.workEnd);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ in?: string; out?: string; note?: string }>({});
  const needsTime = kind === 'ok' || kind === 'kech';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (needsTime && !TIME.test(tin)) next.in = t('mark.badTime');
    if (needsTime && tout && !TIME.test(tout)) next.out = t('mark.badTime');
    if (needsTime && !next.in && !next.out && tout && minutes(tout) <= minutes(tin))
      next.out = t('mark.outBeforeIn');
    if (!note.trim()) next.note = t('mark.noteRequired');
    setErrors(next);
    if (next.in || next.out || next.note) return;
    const d: AttendanceDay = { mark: kind, via: 'manual', note: note.trim() };
    if (needsTime) {
      d.in = tin;
      if (tout) {
        d.out = tout;
        d.worked = minutes(tout) - minutes(tin) - 60;
      }
      if (kind === 'kech') d.late = Math.max(0, minutes(tin) - minutes(data.workStart));
    }
    update((draft) => {
      const row = draft.attendance.find((a) => a.id === who);
      if (row) row.days[Number(day) - 1] = d;
    });
    const name = data.employees.find((x) => x.id === who)?.name ?? '';
    toast.success(t('mark.done', { name, day: dayLabel(t, data.month, Number(day)) }));
    onClose();
  };

  return (
    <form id={formId} className="pr-form pr-form--grid" onSubmit={submit} noValidate>
      <Field label={t('mark.employee')} required>
        <Select
          value={who}
          onChange={(e) => setWho(e.target.value)}
          options={data.employees.map((x) => ({ value: x.id, label: x.name }))}
        />
      </Field>
      <Field label={t('mark.day')} required>
        <Select
          value={day}
          onChange={(e) => setDay(e.target.value)}
          options={Array.from({ length: data.today }, (_, i) => ({
            value: String(i + 1),
            label: dayLabel(t, data.month, i + 1),
          }))}
        />
      </Field>
      <Field label={t('mark.kind')} required>
        <Select
          value={kind}
          onChange={(e) => setKind(e.target.value as Kind)}
          options={(['ok', 'kech', 'yoq', 'dam'] as const).map((k) => ({
            value: k,
            label: t(`att.marks.${k}`),
          }))}
        />
      </Field>
      <div className="pr-form__pair">
        <Field label={t('mark.in')} required={needsTime} error={errors.in}>
          <Input
            className="pr-num"
            value={tin}
            disabled={!needsTime}
            onChange={(e) => setIn(e.target.value)}
            placeholder="09:00"
          />
        </Field>
        <Field label={t('mark.out')} error={errors.out}>
          <Input
            className="pr-num"
            value={tout}
            disabled={!needsTime}
            onChange={(e) => setOut(e.target.value)}
            placeholder="19:00"
          />
        </Field>
      </div>
      <div className="pr-form__wide">
        <Field label={t('mark.note')} required error={errors.note} hint={t('mark.noteHint')}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
        </Field>
      </div>
    </form>
  );
}
