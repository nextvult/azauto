import { settingDefault, taskBulkBody } from '@azauto/shared';
import { useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage, validationErrorFromZod } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { usePermission } from '@/auth/usePermission';
import { Banner, Button, Dialog, Field, Input, Textarea, toast, usePresenceValue } from '@/ui';
import { defaultDueAt } from '../due';
import { useBulkTask, useClientName } from '../queries';
import type { TaskBulkResult } from '../types';
import { fromInputValue, toInputValue } from '../zoned';
import { IconInfo } from './icons';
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
  // Yopilganda chiqish animatsiyasi davomida oxirgi mazmun bilan qoladi.
  const { value, open } = usePresenceValue(props.open ? props : null);
  if (!value || !allowed) return null;
  return <BulkBody {...value} open={open} />;
}

/** Nomi so'raladigan o'tkazib yuborilganlar soni (ko'pi bo'lsa qolgani — havola). */
const NAME_LOOKUPS = 50;

/** O'tkazib yuborilgan mijoz: javobda faqat `clientId` — nomi alohida so'raladi, havola kartaga. */
function SkippedClient({ clientId, lookup }: { clientId: string; lookup: boolean }) {
  const { t } = useTranslation('tasks');
  // «topilmadi» va boshqa bo'lim mijozini so'rash befoyda (404/403): faqat havola.
  const q = useClientName(clientId, lookup);
  const label = q.data?.name
    ? `#${q.data.number} ${q.data.name}`
    : t('bulk.clientFallback', { id: clientId.slice(-6) });
  return <Link to={`/clients/${clientId}`}>{label}</Link>;
}

function BulkBody({ open, onClose, clientIds, onDone }: BulkTaskDialogProps) {
  const { t } = useTranslation('tasks');
  const formId = useId();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const defaultTime =
    settings.data?.['tasks.defaultDueTime'] ?? settingDefault('tasks.defaultDueTime');
  const bulk = useBulkTask();
  const unique = useMemo(() => [...new Set(clientIds)], [clientIds]);
  const [text, setText] = useState('');
  const [initialDue] = useState(() =>
    toInputValue(defaultDueAt({ now: new Date(), timeZone, defaultTime }), timeZone),
  );
  const [due, setDue] = useState(initialDue);
  const closeRef = useRef<(() => void) | null>(null);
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
      open={open}
      onClose={onClose}
      title={t('bulk.title')}
      dirty={!result && (text.trim() !== '' || due !== initialDue)}
      closeRef={closeRef}
      footer={
        result ? (
          <Button variant="primary" onClick={onClose}>
            {t('common:close')}
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => closeRef.current?.()}>
              {t('common:cancel')}
            </Button>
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
          <p className="task-bulk__skipped-title">
            {t('bulk.skippedTitle', { n: result.skipped.length })}
          </p>
          <ul className="task-bulk__skipped">
            {result.skipped.map((s, i) => (
              <li key={s.clientId}>
                <SkippedClient
                  clientId={s.clientId}
                  lookup={
                    i < NAME_LOOKUPS && s.reason !== 'NOT_FOUND' && s.reason !== 'OTHER_SEGMENT'
                  }
                />{' '}
                — {t(`bulk.reason.${s.reason}`)}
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
          <p className="task-dialog-note">
            <IconInfo />
            <span>{t('bulk.info', { n: unique.length })}</span>
          </p>
          {/* D-03: mavjud aloqa vazifasi yangilanadi (3.7.3) — mas'ul almashishi oldindan aytiladi. */}
          <Banner tone="warning" role="status">
            {t('bulk.replaceNote')}
          </Banner>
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
