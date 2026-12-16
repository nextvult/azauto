import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input, Select, Textarea, toast } from '@/ui';
import { dailyNorm, lateness, replaceDay, toMin, workedFromSpan } from '../attendance';
import { dayLabel } from '../days';
import { usePayrollLocalUpdate } from '../queries';
import type { AttendanceDay, PayrollData } from '../types';

type Kind = 'ok' | 'kech' | 'yoq' | 'dam';
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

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
  const closeRef = useRef<(() => void) | null>(null);
  // Forma o'zgarganmi (saqlanmagan bo'lsa yopishda tasdiq); har ochilishda yangidan.
  const [dirty, setDirty] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setDirty(false);
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={dirty}
      closeRef={closeRef}
      title={t('mark.title')}
      description={t('mark.hint')}
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('cancel')}
          </Button>
          <Button type="submit" form={formId} variant="primary">
            {t('save')}
          </Button>
        </>
      }
    >
      {open && (
        <MarkForm formId={formId} data={data} onClose={onClose} onDirty={() => setDirty(true)} />
      )}
    </Dialog>
  );
}

function MarkForm({
  formId,
  data,
  onClose,
  onDirty,
}: {
  formId: string;
  data: PayrollData;
  onClose: () => void;
  onDirty: () => void;
}) {
  const { t } = useTranslation('payroll');
  const update = usePayrollLocalUpdate(data.month);
  const [who, setWho] = useState(data.employees[0]?.id ?? '');
  const [day, setDay] = useState(String(data.today));
  const [kind, setKind] = useState<Kind>('ok');
  const [tin, setIn] = useState(data.workStart);
  const [tout, setOut] = useState(data.workEnd);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{
    in?: string;
    out?: string;
    note?: string;
    kind?: string;
  }>({});
  const needsTime = kind === 'ok' || kind === 'kech';
  /** O'zgarish — forma «dirty» bo'ladi (yopishda tasdiq). */
  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      onDirty();
    };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (needsTime && !TIME.test(tin)) next.in = t('mark.badTime');
    if (needsTime && tout && !TIME.test(tout)) next.out = t('mark.badTime');
    // Tun smenasi manbada yo'q: ketish kelishdan keyin bo'lishi shart.
    if (needsTime && !next.in && !next.out && tout && toMin(tout) <= toMin(tin))
      next.out = t('mark.outBeforeIn');
    // Kechikish — kelish vaqtidan (10 daqiqa imtiyoz): turi vaqt bilan mos bo'lsin.
    const late = needsTime && !next.in ? lateness(tin, data.workStart) : 0;
    if (kind === 'kech' && !next.in && !late)
      next.kind = t('mark.notLate', { time: plusGrace(data.workStart) });
    if (kind === 'ok' && late) next.kind = t('mark.isLate', { m: late });
    if (!note.trim()) next.note = t('mark.noteRequired');
    setErrors(next);
    if (next.in || next.out || next.note || next.kind) return;
    const norm = dailyNorm(data.workStart, data.workEnd);
    const d: AttendanceDay = { mark: kind, via: 'manual', note: note.trim() };
    if (needsTime) {
      d.in = tin;
      if (tout) {
        d.out = tout;
        d.worked = workedFromSpan(tin, tout);
        const under = Math.max(0, norm - d.worked);
        if (under) d.under = under;
      }
      if (late) d.late = late;
    }
    if (kind === 'yoq') d.under = norm;
    update((draft) => {
      const row = draft.attendance.find((a) => a.id === who);
      if (row) replaceDay(row, Number(day) - 1, d);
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
          onChange={(e) => edit(setWho)(e.target.value)}
          options={data.employees.map((x) => ({ value: x.id, label: x.name }))}
        />
      </Field>
      <Field label={t('mark.day')} required>
        <Select
          value={day}
          onChange={(e) => edit(setDay)(e.target.value)}
          options={Array.from({ length: data.today }, (_, i) => ({
            value: String(i + 1),
            label: dayLabel(t, data.month, i + 1),
          }))}
        />
      </Field>
      <Field label={t('mark.kind')} required error={errors.kind}>
        <Select
          value={kind}
          onChange={(e) => edit(setKind)(e.target.value as Kind)}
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
            onChange={(e) => edit(setIn)(e.target.value)}
            placeholder="09:00"
          />
        </Field>
        <Field label={t('mark.out')} error={errors.out}>
          <Input
            className="pr-num"
            value={tout}
            disabled={!needsTime}
            onChange={(e) => edit(setOut)(e.target.value)}
            placeholder="19:00"
          />
        </Field>
      </div>
      <div className="pr-form__wide">
        <Field label={t('mark.note')} required error={errors.note} hint={t('mark.noteHint')}>
          <Textarea
            value={note}
            maxLength={300}
            onChange={(e) => edit(setNote)(e.target.value)}
            rows={2}
          />
        </Field>
      </div>
    </form>
  );
}

/** `09:00` → `09:10` (kechikish imtiyozi tugaydigan vaqt). */
function plusGrace(start: string): string {
  const m = toMin(start) + 10;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
