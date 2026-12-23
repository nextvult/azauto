import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input, Select, Textarea, toast } from '@/ui';
import { staffErrorMessage } from '../errors';
import { nowWallTime, useStaffFormat, wallTimeToIso } from '../format';
import { useAddMark } from '../queries';

/**
 * «Qo'lda belgilash» (manba 05 § 4.6, tz/07 5.8.6): xodim, sana va vaqt (majburiy, kompaniya
 * vaqtida), turi (Keldi / Ketdi), izoh (200 belgigacha). Belgi «qo'lda» (`ADMIN`) saqlanadi.
 */
export function MarkDialog({
  staff,
  onClose,
}: {
  staff: ReadonlyArray<{ id: string; name: string }>;
  onClose: () => void;
}) {
  const { t } = useTranslation('staff');
  const f = useStaffFormat();
  const add = useAddMark();
  const [userId, setUserId] = useState(staff[0]?.id ?? '');
  const [at, setAt] = useState(() => nowWallTime(f.timeZone));
  const [kind, setKind] = useState<'IN' | 'OUT'>('IN');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | undefined>();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const iso = wallTimeToIso(at, f.timeZone);
    if (!iso) return setError(t('mark.atRequired'));
    add.mutate(
      { userId, at: iso, kind, ...(comment.trim() ? { comment: comment.trim() } : {}) },
      {
        onSuccess: () => {
          toast.success(t('mark.saved'));
          onClose();
        },
        onError: (err) => setError(staffErrorMessage(err)),
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={t('mark.title')}
      footer={
        <>
          <Button onClick={onClose}>{t('form.cancel')}</Button>
          <Button variant="primary" type="submit" form="st-mark" disabled={add.isPending}>
            {t('form.save')}
          </Button>
        </>
      }
    >
      <form id="st-mark" className="st-form" onSubmit={submit} noValidate>
        <Field label={t('mark.employee')} required>
          <Select
            value={userId}
            options={staff.map((s) => ({ value: s.id, label: s.name }))}
            onChange={(e) => setUserId(e.target.value)}
          />
        </Field>
        <Field label={t('mark.at')} required error={error}>
          <Input
            type="datetime-local"
            value={at}
            onChange={(e) => {
              setAt(e.target.value);
              setError(undefined);
            }}
          />
        </Field>
        <Field label={t('mark.kind')} required>
          <Select
            value={kind}
            options={[
              { value: 'IN', label: t('kind.IN') },
              { value: 'OUT', label: t('kind.OUT') },
            ]}
            onChange={(e) => setKind(e.target.value as 'IN' | 'OUT')}
          />
        </Field>
        <Field label={t('mark.comment')}>
          <Textarea
            rows={2}
            maxLength={200}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
