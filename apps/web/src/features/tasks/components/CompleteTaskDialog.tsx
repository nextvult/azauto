import { TASK_RESULTS, taskCompleteBody, type TaskResult } from '@azauto/shared';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError, validationErrorFromZod } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import {
  Banner,
  Button,
  Dialog,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  usePresenceValue,
} from '@/ui';
import { settingDefault } from '@azauto/shared';
import { isStaleError, useCompleteTask } from '../queries';
import type { TaskCompleteResult } from '../types';
import { fromInputValue } from '../zoned';
import { IconCheck } from './icons';
import '../tasks.css';

export type CompleteTaskDialogProps = {
  open: boolean;
  onClose: () => void;
  /** Bajariladigan vazifa: `version` (A.5.4) kartochka yoki to'liq ko'rinishdan. */
  task: { id: string; version: number };
  onDone?: (r: TaskCompleteResult) => void;
};

/** «✓ Bajarildi» — natija oynasi (3.8.1): natija (majburiy), izoh va keyingi sana. */
export function CompleteTaskDialog(props: CompleteTaskDialogProps) {
  // Yopilganda chiqish animatsiyasi davomida oxirgi vazifa bilan qoladi.
  const { value, open } = usePresenceValue(props.open ? props : null);
  if (!value) return null;
  return <CompleteBody {...value} open={open} />;
}

function CompleteBody({ open, onClose, task, onDone }: CompleteTaskDialogProps) {
  const { t } = useTranslation('tasks');
  const formId = useId();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const complete = useCompleteTask();
  const [result, setResult] = useState<TaskResult | ''>('');
  const [comment, setComment] = useState('');
  const [nextDue, setNextDue] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const closeRef = useRef<(() => void) | null>(null);

  const submit = async () => {
    setServerError(null);
    const next: Record<string, string> = {};
    if (!result) next.result = t('validation.resultRequired');
    const nextDueAt = nextDue ? fromInputValue(nextDue, timeZone) : undefined;
    if (nextDue && !nextDueAt) next.nextDueAt = t('validation.dueInvalid');
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    const body = {
      result: result as TaskResult,
      ...(comment.trim() ? { comment: comment.trim() } : {}),
      ...(nextDueAt ? { nextDueAt } : {}),
      version: task.version,
    };
    // Shared sxema (3.8.1): izoh ≤ 1000, natija enum.
    const parsed = taskCompleteBody.safeParse(body);
    if (!parsed.success) {
      const e = validationErrorFromZod(parsed.error);
      const fields = (e.details as { fields: Record<string, string[]> }).fields;
      setErrors(Object.fromEntries(Object.keys(fields).map((k) => [k, t('validation.invalid')])));
      return;
    }
    setErrors({});
    try {
      const r = await complete.mutateAsync({ id: task.id, body });
      toast.success(t('toast.completed'));
      onDone?.(r);
      onClose();
    } catch (e) {
      // 409: kartochka allaqachon qaytdi va toast chiqdi; versiya eskirgan — oyna yopiladi.
      if (isStaleError(e)) {
        onClose();
        return;
      }
      if (isApiError(e) && e.code === 'VALIDATION_ERROR') {
        const fields = (e.details as { fields?: Record<string, unknown> } | undefined)?.fields;
        if (fields) {
          setErrors(
            Object.fromEntries(Object.keys(fields).map((k) => [k, t('validation.invalid')])),
          );
          return;
        }
      }
      setServerError(errorMessage(e));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('complete.title')}
      dirty={result !== '' || comment !== '' || nextDue !== ''}
      closeRef={closeRef}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('common:cancel')}
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={complete.isPending}>
            <IconCheck />
            {t('complete.submit')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="task-dialog-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {serverError && <Banner tone="danger">{serverError}</Banner>}
        <Field label={t('complete.result')} error={errors.result} required>
          <Select
            value={result}
            placeholder={t('complete.resultPlaceholder')}
            options={TASK_RESULTS.map((r) => ({ value: r, label: t(`results.${r}`) }))}
            onChange={(e) => setResult(e.target.value as TaskResult | '')}
          />
        </Field>
        <Field label={t('complete.comment')} error={errors.comment}>
          <Textarea
            rows={3}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </Field>
        <Field
          label={t('complete.nextDue')}
          hint={t('complete.nextDueHint')}
          error={errors.nextDueAt}
        >
          <Input
            type="datetime-local"
            value={nextDue}
            onChange={(e) => setNextDue(e.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
