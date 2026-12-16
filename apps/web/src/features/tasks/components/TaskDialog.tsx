import {
  settingDefault,
  taskCreateBody,
  taskPatchBody,
  TASK_TYPES,
  type TaskType,
} from '@azauto/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { z } from 'zod';
import { errorMessage, isApiError, mapFieldErrors, validationErrorFromZod } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { useSegment } from '@/app/segmentStore';
import { i18n } from '@/i18n';
import { formatDate } from '@/lib/format';
import {
  Banner,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  usePresenceValue,
} from '@/ui';
import { defaultDueAt, presetDueAt } from '../due';
import { useClientTasks, useCreateTask, usePatchTask, useTask, useTaskOwners } from '../queries';
import type { ClientOption, TaskCardData, TaskDetail } from '../types';
import { fromInputValue, toInputValue } from '../zoned';
import { ClientPicker } from './ClientPicker';
import { CompleteTaskDialog } from './CompleteTaskDialog';
import { autoLineText } from './format';
import { IconCheck, IconClock, IconList, IconMessage, IconRobot } from './icons';
import { canOwnTasks } from './ownerOptions';
import { TaskFormSkeleton } from './TasksSkeletons';
import '../tasks.css';

export type TaskDialogProps = {
  open: boolean;
  onClose: () => void;
  /** Berilsa — tahrirlash; berilmasa — yaratish. */
  taskId?: string | undefined;
  /** Yaratishda oldindan to'ldiriladi (mijoz kartasi, savdo doskasi, chat). */
  defaults?: { clientId?: string | undefined; dealId?: string | undefined } | undefined;
  /** Saqlangach (yaratish yoki tahrir). */
  onSaved?: (task: TaskDetail) => void;
};

/**
 * Vazifa oynasi («Vazifa va keyingi aloqa», 3.7): yaratish, tahrirlash va bajarish. Boshqa
 * feature'lar (mijoz kartasi, doska, chat) shu komponentni to'g'ridan-to'g'ri ochadi.
 */
export function TaskDialog(props: TaskDialogProps) {
  // Yopilganda oyna darhol yo'qolmaydi: chiqish animatsiyasi davomida oxirgi mazmun bilan qoladi.
  const { value, open } = usePresenceValue(props.open ? props : null);
  if (!value) return null;
  return <TaskDialogOpen {...value} open={open} />;
}

function TaskDialogOpen({ open, onClose, taskId, defaults, onSaved }: TaskDialogProps) {
  const { t } = useTranslation('tasks');
  const detail = useTask(taskId);
  return (
    <TaskForm
      title={taskId ? t('dialog.editTitle') : t('dialog.createTitle')}
      open={open}
      taskId={taskId}
      task={detail.data ?? null}
      loadError={taskId && detail.isError ? detail.error : null}
      loading={!!taskId && detail.isPending}
      refetch={async () => (await detail.refetch()).data}
      defaults={defaults}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

/** Tezkor muddat chiplari (maket `.vz-tez`): «1 soatdan keyin» + «Ko'chirish» tanlovlari. */
const QUICK_DUE = ['inHour', 'today', 'tomorrow', 'in3days', 'nextWeek'] as const;

/** «Bitta murojaatga bitta aloqa vazifasi» (3.7.3) qoidasi ishlaydigan turlar. */
const CONTACT_TYPES: ReadonlySet<TaskType> = new Set<TaskType>(['FOLLOW_UP', 'REPLY']);

/**
 * Yangi aloqa vazifasi almashtiradigan mavjud ochiq aloqa vazifasi (3.7.3): avval berilgan
 * murojaatniki, keyin asosiy vazifa murojaatiniki, bo'lmasa birinchisi.
 */
function findOpenContactTask(
  open: readonly TaskCardData[],
  dealId: string | null | undefined,
): TaskCardData | null {
  const contact = open.filter((t) => CONTACT_TYPES.has(t.type));
  return (dealId ? contact.find((t) => t.dealId === dealId) : undefined) ?? contact[0] ?? null;
}

/** Forma maydonlari (matn qiymatlari). Xato matnlari i18n kaliti (`tasks:validation.*`). */
const formSchema = z.object({
  type: z.enum(TASK_TYPES),
  dueAt: z.string().min(1, 'tasks:validation.dueRequired'),
  ownerId: z.string(),
  text: z.string().max(2000, 'tasks:validation.textTooLong'),
});
type FormValues = z.infer<typeof formSchema>;

type FormProps = {
  /** `false` — oyna yopilmoqda (chiqish animatsiyasi). */
  open: boolean;
  title: string;
  taskId: string | undefined;
  /** Tahrirda yuklangan vazifa; yuklanguncha `null` (oyna bir xil qoladi, qayta chizilmaydi). */
  task: TaskDetail | null;
  loading: boolean;
  loadError: unknown;
  /** Vazifani qayta so'raydi va yangi holatini qaytaradi (409 dan keyin yangi tahrir asosi). */
  refetch: () => Promise<TaskDetail | undefined>;
  defaults: TaskDialogProps['defaults'];
  onClose: () => void;
  onSaved: TaskDialogProps['onSaved'];
};

function TaskForm({
  open,
  title,
  taskId,
  task,
  loading,
  loadError,
  refetch,
  defaults,
  onClose,
  onSaved,
}: FormProps) {
  const { t } = useTranslation('tasks');
  const formId = useId();
  const { locale } = useLocale();
  const segment = useSegment();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const defaultTime =
    settings.data?.['tasks.defaultDueTime'] ?? settingDefault('tasks.defaultDueTime');
  const owners = useTaskOwners();
  const create = useCreateTask();
  const patch = usePatchTask();

  const [client, setClient] = useState<ClientOption | null>(null);
  const [clientError, setClientError] = useState<string | undefined>();
  const [notice, setNotice] = useState<{ tone: 'warning' | 'danger'; text: string } | null>(null);
  const [completing, setCompleting] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);

  const editing = taskId !== undefined;
  const readOnly = task !== null && task.status !== 'OPEN';
  const pending = editing && !task;
  const presetClientId = defaults?.clientId;

  const valuesOf = (src: TaskDetail | null): FormValues => ({
    type: src?.type ?? 'FOLLOW_UP',
    dueAt: toInputValue(
      src?.dueAt ?? defaultDueAt({ now: new Date(), timeZone, defaultTime }),
      timeZone,
    ),
    ownerId: src?.owner?.id ?? '',
    text: src?.text ?? '',
  });
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: valuesOf(task),
  });
  const { register, handleSubmit, setError, formState, reset, control, setValue } = form;
  useEffect(() => {
    register('dueAt');
  }, [register]);
  const dueValue = useWatch({ control, name: 'dueAt' });
  const setDue = (value: string) =>
    setValue('dueAt', value, { shouldValidate: formState.isSubmitted, shouldDirty: true });
  const dueDate = dueValue.slice(0, 10);
  const dueTime = dueValue.slice(11, 16);
  const quick = useMemo(() => {
    const now = new Date();
    const ctx = { now, timeZone, defaultTime };
    return QUICK_DUE.map((key) => ({
      key,
      value: toInputValue(
        key === 'inHour'
          ? new Date(Math.floor(now.getTime() / 60_000) * 60_000 + 3_600_000).toISOString()
          : presetDueAt(key, ctx),
        timeZone,
      ),
    }));
  }, [timeZone, defaultTime]);

  // Tahrirda vazifa yuklangach forma to'ldiriladi (faqat birinchi marta: keyingi `refetch`
  // lar — socket yoki 409 — foydalanuvchi kiritganini bosib ketmaydi, F.6.2.6).
  const filledFor = useRef<string | null>(task?.id ?? null);
  // Tahrir asosi (A.5.4 optimistik qulf): forma to'ldirilgan paytdagi vazifa. Socket orqali kelgan
  // yangi versiya bu yerga YOZILMAYDI — aks holda boshqa tabdagi o'zgarish 409 siz jimgina bosib
  // ketiladi. Asos faqat 409 dan keyin (xodim ogohlantirishni ko'rgach) yangilanadi.
  const [base, setBase] = useState<TaskDetail | null>(task);
  useEffect(() => {
    if (task && filledFor.current !== task.id) {
      filledFor.current = task.id;
      setBase(task);
      reset(valuesOf(task));
    }
    // valuesOf har chizishda yangilanadi; faqat vazifa kelganda ishlaydi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id]);
  const { errors } = formState;

  const fieldError = (name: keyof FormValues): string | undefined => {
    const m = errors[name]?.message;
    if (!m) return undefined;
    return m.startsWith('tasks:') ? i18n.t(m) : m;
  };

  const ownerOptions = useMemo(() => {
    const list = (owners.query.data ?? [])
      .filter((o) => canOwnTasks(o, task?.segment ?? segment))
      .map((o) => ({ value: o.id, label: o.name }));
    // Joriy egasi ro'yxatda bo'lmasa ham ko'rinsin (masalan faolsizlantirilgan).
    if (task?.owner && !list.some((o) => o.value === task.owner?.id)) {
      list.unshift({ value: task.owner.id, label: task.owner.name });
    }
    return list;
  }, [owners.query.data, task, segment]);

  const busy = create.isPending || patch.isPending;
  const clientId = presetClientId ?? client?.id;

  // D-03: yangi aloqa vazifasi mavjud ochiq aloqa vazifasini YANGILAYDI (3.7.3) — oynada aytiladi
  // va mavjud matn hamda mas'ul formaga oldindan qo'yiladi (aks holda jimgina o'chib/almashib ketardi).
  const typeValue = useWatch({ control, name: 'type' });
  const clientTasks = useClientTasks(clientId, !editing);
  const existingContact = useMemo(
    () =>
      editing || !clientTasks.data
        ? null
        : findOpenContactTask(
            clientTasks.data.open,
            defaults?.dealId ?? clientTasks.data.primaryTask?.dealId,
          ),
    [editing, clientTasks.data, defaults?.dealId],
  );
  // Qoida faqat aloqa turlarida: boshqa tur tanlansa yangi vazifa yaratiladi (3.7.4).
  const replaced = existingContact && CONTACT_TYPES.has(typeValue) ? existingContact : null;
  const prefilled = useRef<{ text: string; ownerId: string }>({ text: '', ownerId: '' });
  useEffect(() => {
    if (editing) return;
    const p = prefilled.current;
    // Xodim o'zi o'zgartirgan maydonga tegilmaydi: faqat bo'sh yoki avval o'zimiz qo'ygan qiymat.
    const untouched = (name: 'text' | 'ownerId', prev: string) => {
      const cur = form.getValues(name);
      return cur === '' || cur === prev;
    };
    if (untouched('text', p.text)) {
      const next = replaced?.text ?? '';
      setValue('text', next);
      p.text = next;
    }
    const ownerId = replaced?.owner?.id ?? '';
    const known = ownerId !== '' && ownerOptions.some((o) => o.value === ownerId);
    if (owners.canPick && untouched('ownerId', p.ownerId)) {
      const next = known ? ownerId : '';
      setValue('ownerId', next);
      p.ownerId = next;
    }
    // `form` va `setValue` barqaror; mavjud vazifa yoki egalar ro'yxati kelganda ishlaydi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, replaced?.id, ownerOptions, owners.canPick]);
  const replaceWarning = replaced
    ? t(replaced.owner ? 'dialog.replaceWarningOwner' : 'dialog.replaceWarning', {
        text: replaced.text?.trim() || t('dialog.replaceNoText'),
        due: formatDate(replaced.dueAt, { locale, timeZone }),
        owner: replaced.owner?.name ?? '',
      })
    : null;

  const onApiError = (e: unknown) => {
    if (isApiError(e) && e.status === 409 && e.code === 'CONFLICT') {
      // F.11.5: forma yopilmaydi, kiritilgan qiymat saqlanadi; yangi versiya olinadi va qayta saqlanadi.
      void refetch().then((fresh) => {
        if (fresh) setBase(fresh);
      });
      setNotice({ tone: 'warning', text: errorMessage(e) });
      return;
    }
    if (isApiError(e) && e.code === 'TASK_NOT_OPEN') {
      void refetch();
      setNotice({ tone: 'danger', text: errorMessage(e) });
      return;
    }
    if (mapFieldErrors(e, setError)) return;
    if (isApiError(e) && e.code === 'TASK_OWNER_INVALID') {
      setError('ownerId', { type: 'server', message: errorMessage(e) });
      return;
    }
    setNotice({ tone: 'danger', text: errorMessage(e) });
  };

  const onSubmit = handleSubmit(async (v) => {
    setNotice(null);
    const dueAt = fromInputValue(v.dueAt, timeZone);
    if (!dueAt) {
      setError('dueAt', { type: 'validate', message: t('validation.dueInvalid') });
      return;
    }
    const text = v.text.trim();
    if (editing) {
      const from = base ?? task;
      if (!task || !from) return;
      const body: Record<string, unknown> = { version: from.version };
      if (v.type !== from.type) body.type = v.type;
      // Forma daqiqa aniqligida: asl muddat ham shu ko'rinishda solishtiriladi, aks holda soniyali
      // muddat (sudrash, API) faqat matn tahririda ham «o'zgargan» bo'lib yuborilardi (D-09).
      if (v.dueAt !== toInputValue(from.dueAt, timeZone)) body.dueAt = dueAt;
      if (text !== (from.text ?? '')) body.text = text;
      if (v.ownerId && v.ownerId !== from.owner?.id) body.ownerId = v.ownerId;
      if (Object.keys(body).length === 1) {
        onClose();
        return;
      }
      const parsed = taskPatchBody.safeParse(body);
      if (!parsed.success)
        return void mapFieldErrors(validationErrorFromZod(parsed.error), setError);
      try {
        const saved = await patch.mutateAsync({ id: task.id, body: body as never });
        toast.success(t('toast.saved'));
        onSaved?.(saved);
        onClose();
      } catch (e) {
        onApiError(e);
      }
      return;
    }
    if (!clientId) {
      setClientError(t('validation.clientRequired'));
      return;
    }
    const body = {
      clientId,
      type: v.type,
      dueAt,
      ...(text ? { text } : {}),
      ...(v.ownerId ? { ownerId: v.ownerId } : {}),
      ...(defaults?.dealId ? { dealId: defaults.dealId } : {}),
    };
    const parsed = taskCreateBody.safeParse(body);
    if (!parsed.success) return void mapFieldErrors(validationErrorFromZod(parsed.error), setError);
    try {
      const r = await create.mutateAsync(body);
      // Bitta murojaatga bitta aloqa vazifasi (3.7.3): mavjudi yangilanishi mumkin — aytib qo'yamiz.
      toast.success(t(r.action === 'UPDATED' ? 'toast.updatedExisting' : 'toast.created'));
      onSaved?.(r.task);
      onClose();
    } catch (e) {
      onApiError(e);
    }
  });

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title={title}
        description={taskId ? undefined : t('dialog.description')}
        width={520}
        dirty={!readOnly && (formState.isDirty || (!editing && client !== null))}
        closeRef={closeRef}
        footer={
          pending ? (
            <Button onClick={onClose}>{t('common:close')}</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => closeRef.current?.()}>
                {readOnly ? t('common:close') : t('common:cancel')}
              </Button>
              {editing && !readOnly && (
                <Button className="task-dialog__complete" onClick={() => setCompleting(true)}>
                  <IconCheck />
                  {t('dialog.complete')}
                </Button>
              )}
              {!readOnly && (
                <Button type="submit" form={formId} variant="primary" loading={busy}>
                  <IconCheck />
                  {t('dialog.save')}
                </Button>
              )}
            </>
          )
        }
      >
        {pending ? (
          loading ? (
            <TaskFormSkeleton />
          ) : (
            <ErrorState
              message={errorMessage(loadError)}
              requestId={isApiError(loadError) ? loadError.requestId : undefined}
              onRetry={() => void refetch()}
            />
          )
        ) : (
          <form id={formId} className="task-dialog-form" noValidate onSubmit={onSubmit}>
            {notice && (
              <Banner tone={notice.tone} role={notice.tone === 'danger' ? 'alert' : 'status'}>
                {notice.text}
              </Banner>
            )}
            {replaceWarning && (
              <Banner tone="warning" role="status">
                {replaceWarning}
              </Banner>
            )}
            {readOnly && task && (
              <Banner tone="info">
                {t(task.status === 'DONE' ? 'dialog.readonlyDone' : 'dialog.readonlyCancelled')}
              </Banner>
            )}
            <p className="task-dialog-section">
              <IconList />
              {t('dialog.sectionWhat')}
            </p>
            {task ? (
              <div className="task-dialog-client">
                <span className="task-dialog-client__label">{t('dialog.client')}</span>
                <Link to={`/clients/${task.client.id}`}>
                  {task.client.name
                    ? `#${task.client.number ?? ''} ${task.client.name}`.trim()
                    : t('dialog.openClient')}
                </Link>
              </div>
            ) : presetClientId ? null : (
              <ClientPicker
                value={client}
                onChange={(c) => {
                  setClient(c);
                  setClientError(undefined);
                }}
                error={clientError}
              />
            )}
            {task && task.autoLines.length > 0 && (
              <p className="task-dialog-note">
                <IconRobot />
                <span>{task.autoLines.map((l) => autoLineText(l, t)).join(' · ')}</span>
              </p>
            )}
            {task?.preparedMessage && (
              <p className="task-dialog-note">
                <IconMessage />
                <span>
                  <strong>{t('dialog.preparedMessage')}</strong> {task.preparedMessage}
                </span>
              </p>
            )}
            <Field label={t('dialog.type')} error={fieldError('type')} required>
              <Select
                disabled={readOnly}
                options={TASK_TYPES.map((v: TaskType) => ({ value: v, label: t(`types.${v}`) }))}
                {...register('type')}
              />
            </Field>
            <Field label={t('dialog.text')} error={fieldError('text')}>
              <Textarea rows={3} maxLength={2000} disabled={readOnly} {...register('text')} />
            </Field>
            <p className="task-dialog-section">
              <IconClock />
              {t('dialog.sectionWhen')}
            </p>
            <Field label={t('dialog.dueAt')} error={fieldError('dueAt')} required>
              {(control) => (
                <div className="task-dialog-due">
                  <div className="task-dialog-due__inputs">
                    <Input
                      {...control}
                      type="date"
                      disabled={readOnly}
                      value={dueDate}
                      onChange={(e) =>
                        setDue(e.target.value && dueTime ? `${e.target.value}T${dueTime}` : '')
                      }
                    />
                    <Input
                      type="time"
                      aria-label={t('dialog.dueTime')}
                      aria-invalid={control['aria-invalid']}
                      disabled={readOnly}
                      value={dueTime}
                      onChange={(e) =>
                        setDue(dueDate && e.target.value ? `${dueDate}T${e.target.value}` : '')
                      }
                    />
                  </div>
                  {!readOnly && (
                    <div
                      className="task-dialog-due__quick"
                      role="group"
                      aria-label={t('dialog.quick')}
                    >
                      {quick.map((q) => (
                        <button
                          key={q.key}
                          type="button"
                          className="tasks-chip"
                          aria-pressed={q.value === dueValue}
                          onClick={() => setDue(q.value)}
                        >
                          {t(`dialog.quickDue.${q.key}`, { time: q.value.slice(11, 16) })}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Field>
            {owners.canPick && (
              <Field label={t('dialog.owner')} error={fieldError('ownerId')}>
                <Select
                  disabled={readOnly}
                  placeholder={t(task && !task.owner ? 'dialog.ownerKeep' : 'dialog.ownerDefault')}
                  options={ownerOptions}
                  {...register('ownerId')}
                />
              </Field>
            )}
            {readOnly && task?.status === 'DONE' && (
              <div className="task-dialog-note task-dialog-note--result">
                {task.result && (
                  <p>
                    <strong>{t('dialog.result')}:</strong> {t(`results.${task.result}`)}
                  </p>
                )}
                {task.resultComment && <p>{task.resultComment}</p>}
                {task.completedAt && (
                  <p>
                    {t('dialog.completedAt', {
                      at: formatDate(task.completedAt, { locale, timeZone }),
                    })}
                  </p>
                )}
                {!task.result && !task.resultComment && <EmptyState title={t('dialog.noResult')} />}
              </div>
            )}
            {!readOnly && <p className="task-dialog-hint">{t('dialog.followUpHint')}</p>}
            {settings.isError && <Banner tone="warning">{t('dialog.settingsFailed')}</Banner>}
          </form>
        )}
      </Dialog>
      {task && (
        <CompleteTaskDialog
          open={completing}
          onClose={() => setCompleting(false)}
          task={{ id: task.id, version: task.version }}
          onDone={(r) => {
            onSaved?.(r.task);
            onClose();
          }}
        />
      )}
    </>
  );
}
