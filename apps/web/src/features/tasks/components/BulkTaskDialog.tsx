import { settingDefault, taskBulkBody } from '@azauto/shared';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, validationErrorFromZod } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { usePermission } from '@/auth/usePermission';
import { Banner, Button, Dialog, Field, Input, Textarea, toast } from '@/ui';
import { defaultDueAt } from '../due';
import { useBulkTask } from '../queries';
import type { TaskBulkResult } from '../types';
import { fromInputValue, toInputValue } from '../zoned';
import '../tasks.css';

export type BulkTaskDialogProps = {
  open: boolean;
  onClose: () => void;
  /** Tanlangan mijozlar (1–500, takrorsiz): mijozlar ro'yxatidan beriladi. */
  clientIds: readonly string[];
  onDone?: (r: TaskBulkResult) => void;
};

/** Ommaviy vazifa (3.9, `tasks.bulk`): bir matn va sana bilan bir nechta mijozga «Keyingi aloqa». */
export function BulkTaskDialog(props: BulkTaskDialogProps) {
  const allowed = usePermission('tasks.bulk');
  if (!props.open || !allowed) return null;
  return <BulkBody {...props} />;
}

function BulkBody({ onClose, clientIds, onDone }: BulkTaskDialogProps) {
  const { t } = useTranslation('tasks');
  const formId = useId();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const defaultTime =
    settings.data?.['tasks.defaultDueTime'] ?? settingDefault('tasks.defaultDueTime');
  const bulk = useBulkTask();
  const unique = useMemo(() => [...new Set(clientIds)], [clientIds]);
  const [text, setText] = useState('');
  const [due, setDue] = useState(() =>
    toInputValue(defaultDueAt({ now: new Date(), timeZone, defaultTime }), timeZone),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [result, setResult] = useState<TaskBulkResult | null>(null);

  const submit = async () => {
    setServerError(null);
    const dueAt = fromInputValue(due, timeZone);
    const body = { clientIds: unique, text: text.trim(), dueAt: dueAt ?? '' };
    const parsed = taskBulkBody.safeParse(body);
    if (!parsed.success) {
      const fields = (
        validationErrorFromZod(parsed.error).details as { fields: Record<string, string[]> }
      ).fields;
      const next: Record<string, string> = {};
      if ('text' in fields) next.text = t('validation.bulkTextRequired');
      if ('dueAt' in fields) next.dueAt = t('validation.dueRequired');
      if ('clientIds' in fields) setServerError(t('bulk.clientsInvalid'));
      setErrors(next);
      return;
    }
    setErrors({});
    try {
      const r = await bulk.mutateAsync({ ...body, dueAt: body.dueAt });
      toast.success(t('bulk.done', { created: r.created, updated: r.updated }));
      onDone?.(r);
      if (r.skipped.length === 0) onClose();
      else setResult(r);
    } catch (e) {
      setServerError(errorMessage(e));
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('bulk.title')}
      dismissOnOverlay={false}
      footer={
        result ? (
          <Button variant="primary" onClick={onClose}>
            {t('common:close')}
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>{t('common:cancel')}</Button>
            <Button type="submit" form={formId} variant="primary" loading={bulk.isPending}>
              {t('bulk.submit')}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="task-dialog-form">
          <Banner tone="info">
            {t('bulk.done', { created: result.created, updated: result.updated })}
          </Banner>
          <p>{t('bulk.skippedTitle', { n: result.skipped.length })}</p>
          <ul>
            {result.skipped.map((s) => (
              <li key={s.clientId}>
                <code>{s.clientId}</code> — {t(`bulk.reason.${s.reason}`)}
              </li>
            ))}
          </ul>
        </div>
      ) : (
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
          <p className="task-dialog-note">{t('bulk.info', { n: unique.length })}</p>
          <Field label={t('bulk.text')} error={errors.text} required>
            <Textarea
              rows={3}
              maxLength={2000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </Field>
          <Field label={t('dialog.dueAt')} error={errors.dueAt} required>
            <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </form>
      )}
    </Dialog>
  );
}
